import { execFile } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fetch as undiciFetch } from 'undici';
import { BadRequestError } from '../errors/HttpError.js';
import { interpolateString } from '../variables.js';
import { projectService } from './ProjectService.js';

interface PkceSession {
  codeVerifier: string;
  tokenUrl: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  status: 'pending' | 'success' | 'error';
  accessToken?: string;
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function openExternalUrl(url: string): void {
  if (process.env.DEV_FORGE_NO_OPEN === '1') return;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
  const safeUrl = parsed.toString();
  if (process.platform === 'win32') {
    execFile('rundll32', ['url.dll,FileProtocolHandler', safeUrl], () => {});
  } else if (process.platform === 'darwin') {
    execFile('open', [safeUrl], () => {});
  } else {
    execFile('xdg-open', [safeUrl], () => {});
  }
}

export class AuthService {
  private readonly pkceSessions = new Map<string, PkceSession>();

  async fetchClientCredentialsToken(payload: {
    folderPath?: string;
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    scope?: string;
  }) {
    const vars = await projectService.resolveProjectVars(payload.folderPath);
    const tokenUrl = interpolateString(payload.tokenUrl, vars);
    const clientId = interpolateString(payload.clientId, vars);
    const clientSecret = interpolateString(payload.clientSecret, vars);
    const scope = interpolateString(payload.scope ?? '', vars);

    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    });
    if (scope.trim()) params.set('scope', scope.trim());

    const res = await undiciFetch(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok || !data.access_token) {
      throw new BadRequestError(
        String(data.error_description ?? data.error ?? `HTTP ${res.status}`)
      );
    }
    return {
      accessToken: String(data.access_token),
      tokenType: String(data.token_type ?? 'Bearer'),
      expiresIn: data.expires_in,
    };
  }

  async startPkce(
    payload: {
      folderPath?: string;
      authUrl: string;
      tokenUrl: string;
      clientId: string;
      clientSecret?: string;
      scope?: string;
    },
    hostHeader: string
  ) {
    const vars = await projectService.resolveProjectVars(payload.folderPath);
    const authUrl = interpolateString(payload.authUrl, vars);
    const tokenUrl = interpolateString(payload.tokenUrl, vars);
    const clientId = interpolateString(payload.clientId, vars);
    const clientSecret = payload.clientSecret
      ? interpolateString(payload.clientSecret, vars)
      : undefined;
    const scope = interpolateString(payload.scope ?? '', vars);

    const state = randomUUID();
    const codeVerifier = randomBytes(32).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    const redirectUri = `http://${hostHeader}/api/auth/oauth2-callback`;

    this.pkceSessions.set(state, {
      codeVerifier,
      tokenUrl,
      clientId,
      clientSecret,
      redirectUri,
      status: 'pending',
    });

    const urlObj = new URL(authUrl);
    urlObj.searchParams.set('response_type', 'code');
    urlObj.searchParams.set('client_id', clientId);
    urlObj.searchParams.set('redirect_uri', redirectUri);
    urlObj.searchParams.set('state', state);
    urlObj.searchParams.set('code_challenge', codeChallenge);
    urlObj.searchParams.set('code_challenge_method', 'S256');
    if (scope.trim()) urlObj.searchParams.set('scope', scope.trim());

    const authorizeUrl = urlObj.toString();
    openExternalUrl(authorizeUrl);
    return { state, authorizeUrl, redirectUri };
  }

  async handlePkceCallback(query: {
    code?: string;
    state?: string;
    error?: string;
    error_description?: string;
  }): Promise<string> {
    const state = query.state ?? '';
    const sess = this.pkceSessions.get(state);
    if (!sess) {
      return '<h3>Invalid or expired OAuth2 state.</h3>';
    }
    if (query.error || !query.code) {
      sess.status = 'error';
      sess.error =
        query.error_description || query.error || 'Missing authorization code';
      return `<h3>OAuth 2.0 Failed: ${escapeHtml(sess.error)}</h3><script>window.close();</script>`;
    }
    try {
      const params = new URLSearchParams({
        grant_type: 'authorization_code',
        code: query.code,
        redirect_uri: sess.redirectUri,
        client_id: sess.clientId,
        code_verifier: sess.codeVerifier,
      });
      if (sess.clientSecret) params.set('client_secret', sess.clientSecret);
      const res = await undiciFetch(sess.tokenUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok || !data.access_token) {
        sess.status = 'error';
        sess.error = String(data.error_description ?? data.error ?? `HTTP ${res.status}`);
        return `<h3>Token Exchange Failed: ${escapeHtml(sess.error)}</h3>`;
      }
      sess.status = 'success';
      sess.accessToken = String(data.access_token);
      return '<h3>OAuth 2.0 Authorization Complete! You may close this tab and return to DevForgeWorkbench.</h3><script>setTimeout(()=>window.close(),1000);</script>';
    } catch (err) {
      sess.status = 'error';
      sess.error = err instanceof Error ? err.message : 'Token exchange failed';
      return `<h3>Error: ${escapeHtml(sess.error)}</h3>`;
    }
  }

  getPkceStatus(state: string) {
    const sess = this.pkceSessions.get(state);
    if (!sess) return { status: 'error', error: 'Session not found' };
    return { status: sess.status, accessToken: sess.accessToken, error: sess.error };
  }
}

export const authService = new AuthService();
