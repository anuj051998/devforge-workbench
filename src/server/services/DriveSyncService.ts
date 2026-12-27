import crypto from 'node:crypto';
import {
  archDesignRepository,
  checklistRepository,
  collectionRepository,
  diagramRepository,
  driveSyncRepository,
  environmentRepository,
  flowRepository,
  monitorRepository,
  smartNoteRepository,
  tableSchemaRepository,
} from '../repository/index.js';

const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

const BACKUP_FILE_NAME = 'devforge-workbench-backup.json';

export interface DriveSyncStatus {
  connected: boolean;
  clientId: string;
  hasClientSecret: boolean;
  userEmail?: string;
  userName?: string;
  userPicture?: string;
  lastSyncAt?: string;
  lastBackupFileId?: string;
  lastBackupSize?: number;
  backgroundSyncActive?: boolean;
}

export interface WorkspaceBackupSnapshot {
  version: 1;
  exportedAt: string;
  folderPath: string;
  data: {
    collections: Awaited<ReturnType<typeof collectionRepository.findByFolder>>;
    environments: Awaited<ReturnType<typeof environmentRepository.findByFolder>>;
    flows: Awaited<ReturnType<typeof flowRepository.findByFolder>>;
    monitors: Awaited<ReturnType<typeof monitorRepository.findByFolder>>;
    diagrams: Awaited<ReturnType<typeof diagramRepository.findByFolder>>;
    archDesigns: Awaited<ReturnType<typeof archDesignRepository.findByFolder>>;
    smartNotes: Awaited<ReturnType<typeof smartNoteRepository.findByFolder>>;
    checklists: Awaited<ReturnType<typeof checklistRepository.findByFolder>>;
    tableSchemas: Awaited<ReturnType<typeof tableSchemaRepository.findByFolder>>;
  };
}

const pendingStates = new Map<string, { origin: string; codeVerifier: string; createdAt: number }>();

function base64UrlEncode(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class DriveSyncService {
  private bgTimer: ReturnType<typeof setInterval> | null = null;
  private activeFolderPath = 'default';
  private lastUploadedHash: string | null = null;
  private syncingBg = false;

  setActiveFolderPath(folderPath?: string): void {
    if (folderPath && folderPath.trim()) {
      this.activeFolderPath = folderPath.trim();
    }
  }

  startBackgroundSync(intervalMs = 60_000): void {
    if (this.bgTimer) return;
    this.bgTimer = setInterval(() => {
      void this.runBackgroundSyncTick();
    }, intervalMs);
    this.bgTimer.unref?.();
  }

  stopBackgroundSync(): void {
    if (this.bgTimer) {
      clearInterval(this.bgTimer);
      this.bgTimer = null;
    }
  }

  async runBackgroundSyncTick(): Promise<boolean> {
    if (this.syncingBg) return false;
    this.syncingBg = true;
    try {
      const rec = await driveSyncRepository.getOrInit();
      const isConnected = Boolean(rec.accessToken && rec.refreshToken) || Boolean(rec.accessToken);
      if (!isConnected) return false;

      const snapshot = await this.buildWorkspaceSnapshot(this.activeFolderPath);
      const hash = crypto
        .createHash('sha256')
        .update(JSON.stringify(snapshot.data))
        .digest('hex');

      if (hash === this.lastUploadedHash) {
        return false;
      }

      await this.syncUp(this.activeFolderPath);
      this.lastUploadedHash = hash;
      return true;
    } catch {
      return false;
    } finally {
      this.syncingBg = false;
    }
  }

  async getStatus(): Promise<DriveSyncStatus> {
    const rec = await driveSyncRepository.getOrInit();
    const connected = Boolean(rec.accessToken && rec.refreshToken) || Boolean(rec.accessToken);
    if (connected) {
      this.startBackgroundSync();
    }
    return {
      connected,
      clientId: rec.clientId,
      hasClientSecret: Boolean(rec.clientSecret),
      userEmail: rec.userEmail,
      userName: rec.userName,
      userPicture: rec.userPicture,
      lastSyncAt: rec.lastSyncAt,
      lastBackupFileId: rec.lastBackupFileId,
      lastBackupSize: rec.lastBackupSize,
      backgroundSyncActive: Boolean(this.bgTimer && connected),
    };
  }

  async saveConfig(input: { clientId: string; clientSecret?: string }): Promise<DriveSyncStatus> {
    const patch: { clientId: string; clientSecret?: string } = {
      clientId: input.clientId.trim(),
    };
    if (input.clientSecret && input.clientSecret.trim()) {
      patch.clientSecret = input.clientSecret.trim();
    }
    await driveSyncRepository.update(patch);
    return this.getStatus();
  }

  async getAuthUrl(origin: string): Promise<{ url: string; state: string }> {
    const rec = await driveSyncRepository.getOrInit();
    if (!rec.clientId) {
      throw new Error('Google OAuth Client ID is not configured');
    }
    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(crypto.createHash('sha256').update(codeVerifier).digest());
    pendingStates.set(state, { origin, codeVerifier, createdAt: Date.now() });

    // Clean up stale states (> 15 min)
    for (const [k, v] of pendingStates.entries()) {
      if (Date.now() - v.createdAt > 15 * 60_000) pendingStates.delete(k);
    }

    const redirectUri = `${origin.replace(/\/+$/, '')}/api/drive/callback`;
    const params = new URLSearchParams({
      client_id: rec.clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: DRIVE_SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state,
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      state,
    };
  }

  async handleCallback(
    code: string,
    state: string,
    fallbackOrigin: string
  ): Promise<{ email?: string; name?: string }> {
    const pending = pendingStates.get(state);
    if (!pending) {
      throw new Error('Invalid or expired OAuth state');
    }
    pendingStates.delete(state);

    const rec = await driveSyncRepository.getOrInit();
    const redirectUri = `${(pending.origin || fallbackOrigin).replace(/\/+$/, '')}/api/drive/callback`;

    const tokenParams: Record<string, string> = {
      code,
      client_id: rec.clientId,
      redirect_uri: redirectUri,
      code_verifier: pending.codeVerifier,
      grant_type: 'authorization_code',
    };
    if (rec.clientSecret) {
      tokenParams.client_secret = rec.clientSecret;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(tokenParams).toString(),
    });

    if (!tokenRes.ok) {
      throw new Error(`Google token exchange failed (${tokenRes.status}): ${await tokenRes.text()}`);
    }

    const tokenData = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in?: number;
    };

    let userEmail: string | undefined;
    let userName: string | undefined;
    let userPicture: string | undefined;
    try {
      const infoRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (infoRes.ok) {
        const info = (await infoRes.json()) as { email?: string; name?: string; picture?: string };
        userEmail = info.email;
        userName = info.name;
        userPicture = info.picture;
      }
    } catch {
      // optional profile fetch
    }

    await driveSyncRepository.update({
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token ?? rec.refreshToken,
      expiresAt: Date.now() + (tokenData.expires_in ?? 3600) * 1000,
      userEmail,
      userName,
      userPicture,
    });

    this.startBackgroundSync();
    return { email: userEmail, name: userName };
  }

  async ensureAccessToken(): Promise<string> {
    const rec = await driveSyncRepository.getOrInit();
    if (!rec.accessToken && !rec.refreshToken) {
      throw new Error('Not signed in to Google Drive');
    }

    if (rec.accessToken && rec.expiresAt && Date.now() < rec.expiresAt - 60_000) {
      return rec.accessToken;
    }

    if (!rec.refreshToken) {
      if (rec.accessToken) return rec.accessToken;
      throw new Error('Google Drive session expired; please sign in again');
    }

    const refreshParams: Record<string, string> = {
      client_id: rec.clientId,
      refresh_token: rec.refreshToken,
      grant_type: 'refresh_token',
    };
    if (rec.clientSecret) {
      refreshParams.client_secret = rec.clientSecret;
    }

    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(refreshParams).toString(),
    });

    if (!res.ok) {
      throw new Error(`Failed to refresh Google token (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as { access_token: string; expires_in?: number };
    await driveSyncRepository.update({
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    });
    return data.access_token;
  }

  async buildWorkspaceSnapshot(folderPath: string): Promise<WorkspaceBackupSnapshot> {
    const [
      collections,
      environments,
      flows,
      monitors,
      diagrams,
      archDesigns,
      smartNotes,
      checklists,
      tableSchemas,
    ] = await Promise.all([
      collectionRepository.findByFolder(folderPath),
      environmentRepository.findByFolder(folderPath),
      flowRepository.findByFolder(folderPath),
      monitorRepository.findByFolder(folderPath),
      diagramRepository.findByFolder(folderPath),
      archDesignRepository.findByFolder(folderPath),
      smartNoteRepository.findByFolder(folderPath),
      checklistRepository.findByFolder(folderPath),
      tableSchemaRepository.findByFolder(folderPath),
    ]);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      folderPath,
      data: {
        collections,
        environments,
        flows,
        monitors,
        diagrams,
        archDesigns,
        smartNotes,
        checklists,
        tableSchemas,
      },
    };
  }

  async syncUp(folderPath: string): Promise<DriveSyncStatus> {
    this.setActiveFolderPath(folderPath);
    const accessToken = await this.ensureAccessToken();
    const rec = await driveSyncRepository.getOrInit();
    const snapshot = await this.buildWorkspaceSnapshot(folderPath);
    this.lastUploadedHash = crypto
      .createHash('sha256')
      .update(JSON.stringify(snapshot.data))
      .digest('hex');
    const jsonBody = JSON.stringify(snapshot, null, 2);

    const boundary = `dfw_boundary_${Date.now()}`;
    const metadata = rec.lastBackupFileId
      ? { name: BACKUP_FILE_NAME }
      : { name: BACKUP_FILE_NAME, parents: ['appDataFolder'] };

    const multipartBody =
      `--${boundary}\r\n` +
      `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
      `${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\n` +
      `Content-Type: application/json\r\n\r\n` +
      `${jsonBody}\r\n` +
      `--${boundary}--`;

    const uploadUrl = rec.lastBackupFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(rec.lastBackupFileId)}?uploadType=multipart`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';

    const res = await fetch(uploadUrl, {
      method: rec.lastBackupFileId ? 'PATCH' : 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });

    if (!res.ok) {
      throw new Error(`Google Drive upload failed (${res.status}): ${await res.text()}`);
    }

    const uploaded = (await res.json()) as { id: string };
    await driveSyncRepository.update({
      lastSyncAt: new Date().toISOString(),
      lastBackupFileId: uploaded.id,
      lastBackupSize: Buffer.byteLength(jsonBody, 'utf8'),
    });

    return this.getStatus();
  }

  async listBackups(): Promise<Array<{ id: string; name: string; modifiedTime?: string; size?: string }>> {
    const accessToken = await this.ensureAccessToken();
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime%20desc',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      throw new Error(`Failed to list Drive backups (${res.status}): ${await res.text()}`);
    }
    const data = (await res.json()) as {
      files?: Array<{ id: string; name: string; modifiedTime?: string; size?: string }>;
    };
    return data.files ?? [];
  }

  async restoreFromDrive(
    folderPath: string,
    fileId?: string
  ): Promise<{ restoredCounts: Record<string, number>; exportedAt: string }> {
    const accessToken = await this.ensureAccessToken();
    let targetFileId = fileId;
    if (!targetFileId) {
      const rec = await driveSyncRepository.getOrInit();
      targetFileId = rec.lastBackupFileId;
      if (!targetFileId) {
        const files = await this.listBackups();
        targetFileId = files[0]?.id;
      }
    }
    if (!targetFileId) {
      throw new Error('No backup found in Google Drive');
    }

    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(targetFileId)}?alt=media`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) {
      throw new Error(`Failed to download Drive backup (${res.status}): ${await res.text()}`);
    }

    const snapshot = (await res.json()) as WorkspaceBackupSnapshot;
    const d = snapshot.data;

    for (const c of d.collections ?? []) {
      await collectionRepository.save(folderPath, c);
    }
    for (const env of d.environments ?? []) {
      await environmentRepository.save(folderPath, env);
    }
    if ((d.flows ?? []).length > 0) {
      await flowRepository.replaceForFolder(folderPath, d.flows);
    }
    if ((d.monitors ?? []).length > 0) {
      await monitorRepository.replaceForFolder(folderPath, d.monitors);
    }
    for (const n of d.smartNotes ?? []) {
      await smartNoteRepository.save(folderPath, n);
    }
    for (const chk of d.checklists ?? []) {
      await checklistRepository.save(folderPath, chk);
    }
    for (const ts of d.tableSchemas ?? []) {
      await tableSchemaRepository.save(folderPath, ts);
    }

    await driveSyncRepository.update({
      lastSyncAt: new Date().toISOString(),
      lastBackupFileId: targetFileId,
    });

    return {
      exportedAt: snapshot.exportedAt,
      restoredCounts: {
        collections: d.collections?.length ?? 0,
        environments: d.environments?.length ?? 0,
        flows: d.flows?.length ?? 0,
        monitors: d.monitors?.length ?? 0,
        smartNotes: d.smartNotes?.length ?? 0,
        checklists: d.checklists?.length ?? 0,
        tableSchemas: d.tableSchemas?.length ?? 0,
      },
    };
  }

  async disconnect(): Promise<DriveSyncStatus> {
    this.stopBackgroundSync();
    this.lastUploadedHash = null;
    await driveSyncRepository.update({
      accessToken: undefined,
      refreshToken: undefined,
      expiresAt: undefined,
      userEmail: undefined,
      userName: undefined,
      userPicture: undefined,
    });
    return this.getStatus();
  }
}

export const driveSyncService = new DriveSyncService();
