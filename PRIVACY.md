# Privacy Policy — DevForge Workbench

**Last updated:** December 27, 2026

DevForge Workbench (`devforge-workbench`) is an open-source, local-first developer workbench.

## 1. Local-First Data Storage
- All workspaces, API collections, environments, flows, database table diagrams, notes, checklists, and tool history are stored **locally on your machine** in `./devforge-data/devforge.db` (SQLite).
- DevForge Workbench does **not** collect analytics, telemetry, crash reports, or usage tracking, and does not operate any central backend server.

## 2. Optional Google Drive Sync
If you choose to click **Sign in with Google** in **Settings → Google Drive Sync**:
- **Scopes requested**:
  - `https://www.googleapis.com/auth/drive.appdata` — store and restore your workspace backup (`devforge-workbench-backup.json`) inside your private application data folder in Google Drive.
  - `https://www.googleapis.com/auth/drive.file` — manage backup files created by DevForge Workbench.
  - `https://www.googleapis.com/auth/userinfo.email` and `https://www.googleapis.com/auth/userinfo.profile` — display your name, email address, and profile picture in the local DevForge Workbench UI.
- **Token storage**: Your OAuth access and refresh tokens are stored **only locally** on your machine inside `./devforge-data/devforge.db` and are transmitted directly between your local server and Google's official OAuth/Drive APIs (`oauth2.googleapis.com` and `www.googleapis.com/drive/v3`).
- **No third-party sharing**: Your data is never sold, shared, or sent to any third party.

## 3. Revoking Access & Deleting Data
- Click **Disconnect** in **Settings → Google Drive Sync** at any time to clear stored OAuth tokens from your local database.
- You can also revoke DevForge Workbench's access at any time from your [Google Account Permissions](https://myaccount.google.com/permissions).

## 4. Contact
For questions or issues, please open an issue at:
https://github.com/anuj051998/devforge-workbench/issues
