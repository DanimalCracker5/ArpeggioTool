# Optional Google Drive backup

The app is local-first: everything is stored in the browser (IndexedDB) and the
**Download full backup** button in *My Progress → Data & backup* works with no
setup at all. Google Drive backup is an optional extra that the person hosting
the app can switch on.

Until it is configured, the Data page says “Not set up in this copy of the app”
and no Google code is loaded.

## What it does

- Uses Google Identity Services' token flow in the browser. No server, no
  client secret.
- Asks only for the `https://www.googleapis.com/auth/drive.file` scope. With it,
  the app can see and change **only files it created**. It cannot read the
  rest of the user's Drive.
- Uploads the same `.zip` as the full-backup download (resumable upload, so
  large audio backups work), lists the backups it made, and downloads one for
  restore. The restore dialog then lets the user pick what to bring back.
- The access token is kept in memory only and expires after about an hour.
  Nothing is uploaded unless the user presses a button.

## Setup (for whoever hosts the app)

1. In the [Google Cloud console](https://console.cloud.google.com/), create a
   project (or reuse one).
2. *APIs & Services → Library*: enable **Google Drive API**.
3. *APIs & Services → OAuth consent screen*: choose *External*, fill in the app
   name and contact email, and add the scope `.../auth/drive.file`. While the
   app is in *Testing*, add the Google accounts that may use it as test users.
4. *APIs & Services → Credentials → Create credentials → OAuth client ID*:
   - Application type: **Web application**.
   - Authorized JavaScript origins: every origin the app is served from, e.g.
     `https://your-domain.example` and, for development, `http://localhost:5173`.
   - No redirect URIs are needed for the token flow.
5. Copy the client ID (it ends in `.apps.googleusercontent.com`) into a file
   named `.env.local` in the project root:

   ```
   VITE_GOOGLE_CLIENT_ID=1234567890-abc123.apps.googleusercontent.com
   ```

   The client ID is public configuration, not a secret: it is visible in any
   web page that uses Google sign-in. Never put a *client secret* in this app.
6. Rebuild (`npm run build`) or restart the dev server.

## Verification status

The Drive code path (`src/storage/drive.ts`) has been typechecked but **has not
been tested against a real Google account** while building this feature,
because no client ID was available. Test upload, list and restore with a test
account before relying on it.
