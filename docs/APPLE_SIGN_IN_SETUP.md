# Sign in with Apple: setup steps

Firebase project: **`onnhr-production`** (US). Staging: **`onnhr-staging`**. Not `kylrxai`, which is India (Mumbai) and is only the code's fallback when `FIREBASE_WEB_CONFIG` is missing.

## Before you start (confirm these first)

- [x] `onnhr-production` > Firestore Database location is `nam5 (United States)` or `us-central1`. It cannot be changed later. (Confirmed: `gcloud firestore databases describe --project=onnhr-production` returns `nam5`.)
- [x] Production's `FIREBASE_WEB_CONFIG` has `"projectId":"onnhr-production"`. Confirmed on the live site: `https://app.onnhr.com/login.html` logs "Firebase connected to project: onnhr-production". Note: `firebase-config.js` still hardcodes `kylrxai` as a fallback, used only if the server config is missing. Don't remove the server setting.

## Status (Apple Developer portal)

- [x] App ID `com.onnhr.app` created, Sign in with Apple enabled.
- [x] Services ID `com.onnhr.web` created, primary App ID `com.onnhr.app`. Domain and return URL saved for production only: `onnhr-production.firebaseapp.com`.
- [x] Key created: name `Onn HR Sign in with Apple`, Key ID `6CKR8MTDKM`. The `.p8` file was downloaded; keep it out of the repo and out of chat.
- [x] Team ID: `CJJ98L25J7`.
- [x] Staging Services ID `com.onnhr.web.staging` created (name `Onn HR web sign-in staging`).
- [x] Staging Services ID configuration: primary App ID `com.onnhr.app`, domain `onnhr-staging.firebaseapp.com`, return URL `https://onnhr-staging.firebaseapp.com/__/auth/handler`. Apple accepted the entries and the Services ID was saved. Apple had rejected this domain under the production Services ID earlier; cause unknown.
- [x] Staging Firebase Apple provider (`onnhr-staging`): Services ID `com.onnhr.web.staging`, Team ID, Key ID `6CKR8MTDKM` and the `.p8` contents. Status shows Enabled.
- [x] Production Firebase Apple provider (`onnhr-production`): Services ID `com.onnhr.web`, same Team ID and Key ID. Status shows Enabled. One key serves both environments, because both Services IDs use the App ID `com.onnhr.app`. Keep the `.p8` private.
- [x] Staging deployed: release `onnhr-2714a5c` (commit `2714a5c`) installed on `onnhr-staging-1`. The Apple button shows on `app-staging.onnhr.com/login.html`. Production was not changed.
- [x] Apple sign-in uses a popup, not a full-page redirect. The redirect returned to the page without the result (Chrome blocks the handler's storage across sites), so the page saw nothing. With the popup, the Apple email fills the login field when no Kylrx account matches, and the error says "No Onn HR account exists".
- [x] Apple uses Firebase's default handler (`onnhr-staging.firebaseapp.com/__/auth/handler`) through its own auth instance. Google keeps the app's auth domain. The custom auth domain idea was dropped: Apple's forum reports rejected custom-domain return URLs.
- [x] Tested Apple sign-in on staging with an Apple ID whose real email has a staging account (a "hide my email" address won't match). Confirmed working. Production stays hidden until it is switched on deliberately.
- [x] Firebase Apple provider on `onnhr-production`: Services ID `com.onnhr.web`, Team ID, Key ID `6CKR8MTDKM` and the `.p8` contents. Status shows Enabled.
- [x] Production deployed: release `onnhr-bc65e40` (commit `bc65e40`) on `onnhr-production-1`, replacing `onnhr-44e1630`. Apple is switched on for `onnhr-production` in `login.js`. Rollback: `sudo ln -sfn '/srv/onnhr/releases/onnhr-44e1630' /srv/onnhr/app && sudo systemctl restart onnhr`.
- [x] Production `FIREBASE_WEB_CONFIG` fix: the value in `/etc/onnhr/onnhr.env` was bare JSON, which the shell strips of its double quotes, so the settings check failed ("not readable"). It is now wrapped in single quotes. Backup: `/etc/onnhr/onnhr.env.bak-before-bc65e40`. Delete the backup once production is confirmed.
- [x] Production Apple sign-in tested with the Apple ID for `jay@promptaiusa.com`. Signed in and the workspace opened. Before this worked, `app.onnhr.com` had to be added to the production Firebase authorized domains (it was refused with `auth/unauthorized-domain`). It is now listed as `app.onnhr.com`.
- [ ] Open: `STORE_REVIEW_DEMO` is still off on production. Turn it on only when App Store review starts.
- [x] Decided: keep the production account `jignesh@fargohospitali…`. The owner is onboarding Fargo Hospitality's company (Motel Fargo group) on this system soon. Do not disable or remove it.
- [x] Native iOS Sign in with Apple is built (checked 2027-01-01): `login.js` `nativeAppleSignIn()` calls the Firebase Authentication plugin with the `apple.com` provider, and `ios/App/App/App.entitlements` has the Sign in with Apple entitlement. Still open: test it on a real iPhone through TestFlight. The iOS build runs on a cloud Mac (Codemagic, `mac_mini_m2`; GitHub Actions `macos-15`), so no local Mac is needed.

## Web sign-in

1. **Apple Developer portal, Services ID.** Create a Services ID, for example `com.onnhr.web`. Enable Sign in with Apple on it.
   - Domain: `onnhr-production.firebaseapp.com`
   - Return URL: `https://onnhr-production.firebaseapp.com/__/auth/handler`
   - Add the staging domain and return URL too, for `onnhr-staging.firebaseapp.com`.
2. **Apple Developer portal, key.** Create a Sign in with Apple key. Download the `.p8` file once, and note the **Key ID** and **Team ID**.
3. **Firebase console, `onnhr-staging` first.** Authentication > Sign-in method > Apple. Enter the Services ID, Team ID, Key ID and the `.p8` key. Enable it.
4. **Test on staging.** In `login.js`, set `APPLE_SIGNIN_ON` to `true` for the test build, then sign in with a test account.
5. **Repeat step 3 on `onnhr-production`**, then set `APPLE_SIGNIN_ON` to `true` for production and deploy.

## iOS app (built in the cloud)

6. Done: the native Sign in with Apple plugin is in `mobile/ios-shell` (`@capacitor-firebase/authentication`, providers `apple.com` and `google.com` in `capacitor.config.json`), and `login.js` uses it.
7. Done: the Sign in with Apple entitlement is set in `App.entitlements`. Builds run on the cloud Mac (`codemagic.yaml`, and `onnhr-ios-release.yml` on GitHub Actions). Next: test Apple sign-in on a TestFlight build.

## Reviewer login (App Review)

8. On `onnhr-production`, create "Onn HR Review Co." with Alex Demo and Sam Demo. Sign-up codes go to `jay@promptaiusa.com`.
9. Set the server secrets `STORE_REVIEW_EMAIL`, `STORE_REVIEW_CODE_SHA256` and `STORE_REVIEW_DEMO=on`, only when Apple is about to test.
10. Put the review code in the App Review notes only. Afterwards, set `STORE_REVIEW_DEMO` to off and rotate the code.

## Known risk

- Google sign-in may not work inside the iOS WebView. Check it before submitting, because Apple may reject the app for that as well.
