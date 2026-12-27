import { Cloud, CloudDownload, CloudUpload, LogIn, LogOut, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../ToastProvider';

interface DriveStatus {
  connected: boolean;
  userEmail?: string;
  userName?: string;
  userPicture?: string;
  lastSyncAt?: string;
  lastBackupFileId?: string;
  lastBackupSize?: number;
  backgroundSyncActive?: boolean;
}

export function GoogleDriveSyncCard({ folderPath = 'default' }: { folderPath?: string }) {
  const { notify } = useToast();
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [busy, setBusy] = useState<'auth' | 'sync' | 'restore' | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/status?folderPath=${encodeURIComponent(folderPath)}`);
      if (!res.ok) return;
      const data = (await res.json()) as DriveStatus;
      setStatus(data);
      window.dispatchEvent(new CustomEvent('devforge:drive-status-changed', { detail: data }));
    } catch {
      // ignore
    }
  }, [folderPath]);

  useEffect(() => {
    void loadStatus();
    const timer = setInterval(() => {
      void loadStatus();
    }, 30_000);
    return () => clearInterval(timer);
  }, [loadStatus]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (ev.data?.type === 'devforge-drive-connected') {
        notify(`Connected to Google Drive${ev.data.email ? ` (${ev.data.email})` : ''}`, 'success');
        void loadStatus();
      } else if (ev.data?.type === 'devforge-drive-error') {
        notify(`Google Sign-In failed: ${ev.data.error}`, 'error');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [loadStatus, notify]);

  const handleConnect = async () => {
    setBusy('auth');
    try {
      const apiOrigin =
        window.location.port === '5173'
          ? `http://${window.location.hostname || '127.0.0.1'}:4310`
          : window.location.origin;
      const res = await fetch(`/api/drive/auth-url?origin=${encodeURIComponent(apiOrigin)}`);
      const data = (await res.json()) as { url?: string; error?: string; message?: string };
      if (!res.ok || !data.url) {
        notify(data.message || data.error || 'Failed to generate Google OAuth URL', 'error');
        return;
      }
      const popup = window.open(data.url, 'dfw-gdrive-oauth', 'width=540,height=700');
      if (!popup) {
        window.location.href = data.url;
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'OAuth error', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleSyncUp = async () => {
    setBusy('sync');
    try {
      const res = await fetch('/api/drive/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath }),
      });
      const data = (await res.json()) as DriveStatus & { error?: string; message?: string };
      if (!res.ok) {
        notify(data.message || data.error || 'Sync failed', 'error');
        return;
      }
      setStatus(data);
      notify('Synced workspace backup to Google Drive', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    setBusy('restore');
    try {
      const res = await fetch('/api/drive/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folderPath }),
      });
      const data = (await res.json()) as {
        restoredCounts?: Record<string, number>;
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        notify(data.message || data.error || 'Restore failed', 'error');
        return;
      }
      const total = Object.values(data.restoredCounts ?? {}).reduce((a, b) => a + b, 0);
      notify(`Restored ${total} workspace items from Google Drive`, 'success');
      void loadStatus();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Restore failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/drive/disconnect', { method: 'POST' });
    await loadStatus();
    notify('Disconnected Google Drive', 'info');
  };

  return (
    <div className="space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5 [html.light_&]:border-slate-200 [html.light_&]:bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {status?.connected && status.userPicture ? (
            <img
              src={status.userPicture}
              alt={status.userName || status.userEmail || 'Google User'}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-full border border-zinc-700 object-cover [html.light_&]:border-slate-300"
            />
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 [html.light_&]:bg-sky-50 [html.light_&]:text-sky-600">
              <Cloud className="h-5 w-5" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100 [html.light_&]:text-slate-900">
              <span>Google Drive Workspace Sync</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  status?.connected
                    ? 'bg-emerald-500/15 text-emerald-400 [html.light_&]:text-emerald-700'
                    : 'bg-zinc-800 text-zinc-400 [html.light_&]:bg-slate-100 [html.light_&]:text-slate-600'
                }`}
              >
                {status?.connected ? 'Connected · Auto-Sync On' : 'Not Signed In'}
              </span>
            </div>
            <p className="text-xs text-zinc-400 [html.light_&]:text-slate-600">
              {status?.connected
                ? `Signed in as ${status.userEmail || status.userName || 'Google Account'} — syncing changes automatically in background`
                : 'Sign in with Google to back up and sync your collections, schemas, notes, and checklists.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!status?.connected ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void handleConnect()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign in with Google
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleSyncUp()}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {busy === 'sync' ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                Sync Now
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleRestore()}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 [html.light_&]:border-slate-300 [html.light_&]:bg-white [html.light_&]:text-slate-700"
              >
                {busy === 'restore' ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5" />}
                Restore
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20 [html.light_&]:border-rose-200 [html.light_&]:bg-rose-50 [html.light_&]:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" /> Disconnect
              </button>
            </>
          )}
        </div>
      </div>

      {status?.lastSyncAt && (
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-[11px] text-zinc-400 [html.light_&]:border-slate-200 [html.light_&]:bg-slate-50 [html.light_&]:text-slate-600">
          Last synced: <strong className="text-zinc-200 [html.light_&]:text-slate-800">{new Date(status.lastSyncAt).toLocaleString()}</strong>
          {status.lastBackupSize ? ` · ${(status.lastBackupSize / 1024).toFixed(1)} KB` : ''}
        </div>
      )}
    </div>
  );
}
