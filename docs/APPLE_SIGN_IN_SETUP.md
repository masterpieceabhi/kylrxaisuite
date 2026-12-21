# Sign in with Apple: setup steps

Firebase project: **`onnhr-production`** (US). Staging: **`onnhr-staging`**. Not `kylrxai`, which is India (Mumbai) and is only the code's fallback when `FIREBASE_WEB_CONFIG` is missing.

## Before you start (confirm these first)

- [x] `onnhr-production` > Firestore Database location is `nam5 (United States)` or `us-central1`. It cannot be changed later. (Confirmed: `gcloud firestore databases describe --project=onnhr-production` returns `nam5`.)
- [x] Production's `FIREBASE_WEB_CONFIG` has `"projectId":"onnhr-production"`. Confirmed on the live site: `https://app.onnhr.com/login.html` logs "Firebase connected to project: onnhr-production". Note: `firebase-config.js` still hardcodes `kylrxai` as a fallback, used only if the server config is missing. Don't remove the server setting.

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
