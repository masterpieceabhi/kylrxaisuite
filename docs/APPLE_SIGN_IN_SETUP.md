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
- [ ] Firebase Apple provider on `onnhr-production`: enter the Services ID `com.onnhr.web`, Team ID, Key ID `6CKR8MTDKM` and the `.p8` contents.

## Web sign-in

1. **Apple Developer portal, Services ID.** Create a Services ID, for example `com.onnhr.web`. Enable Sign in with Apple on it.
   - Domain: `onnhr-production.firebaseapp.com`
   - Return URL: `https://onnhr-production.firebaseapp.com/__/auth/handler`
   - Add the staging domain and return URL too, for `onnhr-staging.firebaseapp.com`.
2. **Apple Developer portal, key.** Create a Sign in with Apple key. Download the `.p8` file once, and note the **Key ID** and **Team ID**.
3. **Firebase console, `onnhr-staging` first.** Authentication > Sign-in method > Apple. Enter the Services ID, Team ID, Key ID and the `.p8` key. Enable it.
4. **Test on staging.** In `login.js`, set `APPLE_SIGNIN_ON` to `true` for the test build, then sign in with a test account.
5. **Repeat step 3 on `onnhr-production`**, then set `APPLE_SIGNIN_ON` to `true` for production and deploy.

## iOS app (needs a Mac)

6. Add a native Sign in with Apple plugin to `mobile/ios-shell`. Apple requires it because the app also offers Google.
7. In Xcode, enable the Sign in with Apple capability on the App target, then build with `onnhr-ios-release.yml`.

## Reviewer login (App Review)

8. On `onnhr-production`, create "Onn HR Review Co." with Alex Demo and Sam Demo. Sign-up codes go to `jay@promptaiusa.com`.
9. Set the server secrets `STORE_REVIEW_EMAIL`, `STORE_REVIEW_CODE_SHA256` and `STORE_REVIEW_DEMO=on`, only when Apple is about to test.
10. Put the review code in the App Review notes only. Afterwards, set `STORE_REVIEW_DEMO` to off and rotate the code.

## Known risk

- Google sign-in may not work inside the iOS WebView. Check it before submitting, because Apple may reject the app for that as well.
