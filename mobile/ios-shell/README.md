# Onn HR iOS shell (Capacitor)

The iOS app loads the production web app at `https://app.onnhr.com` inside a native shell.
Web changes reach iPhone users without a new App Store build. A new build is needed only when this shell or its native settings change.

## What is here
- `capacitor.config.json`: app id `com.onnhr.app`, display name "Onn HR", loads `https://app.onnhr.com`. Cleartext is off.
- `www/index.html`: fallback page Capacitor requires. The app itself loads from the server above.
- `ios/App/`: the Xcode project, created by `npx cap add ios`.
  - `App/Info.plist`: camera and location permission text, written for the clock-in photo and the work-site check.
  - `App/PrivacyInfo.xcprivacy`: DRAFT privacy manifest. Not yet in the Xcode target.

## Known gaps (need a Mac or an Apple account)
1. **Sign in with Apple** is not built. The login page offers Google only. Apple requires an equivalent option when other sign-in is offered.
2. **Xcode target.** Add `PrivacyInfo.xcprivacy` to the App target. On Windows, Capacitor could not create the Swift Package symlink (needs Developer Mode), so run `npx cap sync ios` on the Mac first.
3. **Signing, bundle, TestFlight and App Store Connect**: needs the Apple Developer Program account (Phase 0 decision).
4. **Face check** (`punch.html`) stores a face pattern on the phone. Apple's App Privacy answers and the policy text must describe it accurately before submission.
5. **Account deletion** is in the app (My profile, `/api/me/account-deletion`) and documented on `/privacy.html`. Test it on a real iPhone.

## Mac steps (once the Apple account exists)
```
cd mobile/ios-shell
npm install
npx cap sync ios
npx cap open ios
```
Then in Xcode: set the Team, add `PrivacyInfo.xcprivacy` to the App target, archive, and upload to TestFlight.
