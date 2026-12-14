# Onn HR Android app (Trusted Web Activity)

Wraps the Onn HR web app in an Android shell for Google Play. The app name is **Onn HR** for now. The India name will be decided later.

## Files
- `twa-manifest.json`: settings for Bubblewrap. Package `com.onnhr.app`. Points at **staging** (`app-staging.onnhr.com`) until production is live.
- `assetlinks.template.json`: the Digital Asset Links file the web host must serve at `/.well-known/assetlinks.json`. Fill in the fingerprint after Play App Signing is set up.

## Before this can build
The web app is not ready for a TWA yet:
1. **Web app manifest** at `/manifest.webmanifest` (not there today, returns 404), with 512×512 PNG icons, a maskable icon, theme colour and `display: standalone`.
2. **Digital Asset Links** served at `/.well-known/assetlinks.json` (returns 404 today). The server's static setup ignores dot-folders, so this needs an explicit route.
3. **Production host** `app.onnhr.com` live with HTTPS.

## Build steps (run on your PC)
1. Install the Android SDK command-line tools and accept licences. Bubblewrap can do this for you on first run.
2. Create the upload key (keep a backup in two places, separate from the repo):
   ```
   keytool -genkeypair -v -keystore android.keystore -alias onnhr-upload -keyalg RSA -keysize 2048 -validity 10000
   ```
3. Build:
   ```
   npx @bubblewrap/cli build
   ```
   This produces an `.aab` for upload.
4. Upload the `.aab` to the Play Console (internal testing first).
5. In Play Console, copy the **App signing** SHA-256 certificate fingerprint into `assetlinks.template.json`, save it as the live `/.well-known/assetlinks.json` on the host, and confirm it passes the Digital Asset Links check.

## Before release
- Switch `host` and the icon URLs in `twa-manifest.json` from staging to `app.onnhr.com`.
- Raise `appVersionCode` for every upload. Play rejects a repeated version code.
- The package name `com.onnhr.app` is permanent once published. Confirm it before the first upload.
- Play needs an account-deletion route (in-app and a web link). The Onn HR app must provide this before submission.
- The app is in the Prompt AI Play account today. See the developer-account question in `docs/legal-india/README_CHECKLIST.md`.
