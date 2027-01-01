# Release checklist (production and live Stripe)

Written 2026-11-29. Work through the steps in order. Never paste real keys or secrets into chat, a file in this folder, or a commit. Put them only in the host's environment.

## Gusto route (decided by owner)
- Gusto Partnerships declined the Embedded partnership request. We do not pursue Embedded.
- We continue with the App Integration route only: `GUSTO_INTEGRATION=app`, each customer connects its own Gusto account.
- Gusto's App Integration production approval is not given. The owner emailed partnerships@gusto.com on 2026-12-21 (the email went from Jagdish Patel's account). Gusto replied with an automatic message that points to its Partners page and gives no decision. The application at dev.gusto.com has not been submitted yet. Record Gusto's decision here when it arrives.
- Decided 2027-01-01: launch WITHOUT Gusto. Production runs with `GUSTO_ENABLED=off`: Gusto payroll routes answer 503 `gusto_off`, the OAuth return address is refused, the Gusto background jobs do not start, and the payroll page shows a notice instead of the Gusto panels. Customers export approved hours from Reports > Hours by day and run payroll in their own payroll tool. Gusto becomes a later add-on: set `GUSTO_ENABLED=on` only after Gusto approves.
- If Gusto closes App Integration as well, launch with the CSV hours export (no payroll partner). BUILT: `GET /api/us/reports/hours-export?start=&end=` (services/hours-csv.js, tests/hours-csv.test.mjs). Approved W-2 hourly days only; counts of skipped days come back in the X-Hours-Export-Counts header.

## 1. Code
- [x] PR #2 (test line endings) merged into `main`: https://github.com/masterpieceabhi/kylrxaisuite/pull/2
- [x] `npm run test:main` passes on `main` (1,342 of 1,350 pass, 0 fail; the 8 others are skipped, not failing). `npm run test:servers` passes (55 of 55).

## 2. Production server (app.onnhr.com)
Set these in the host's environment (names only; values stay on the server):

Required:
- [x] `NODE_ENV=production`
- [x] `JWT_SECRET`, `REFRESH_SECRET` (two different random values, 32+ characters)
- [x] `PII_ENCRYPTION_KEY` (32 random bytes, base64). Keep a copy somewhere safe, separate from backups.
- [x] `AUDIT_CHAIN_KEY`
- [x] `FIREBASE_SERVICE_ACCOUNT` or `FIREBASE_SERVICE_ACCOUNT_PATH` (production Firebase project, US region)
- [x] `SMTP_USER` and `SMTP_PASS`, or `RESEND_API_KEY` (Resend key set; SMTP not used); `EMAIL_SENDER_NAME`, `EMAIL_FROM`
- [x] `FIREBASE_WEB_CONFIG` (web app settings from the production Firebase console, one line of JSON)
- [x] Leave `TENANT_READ_SCOPING` unset

Decide:
- [x] `APP_URL=https://app.onnhr.com`
- [x] `SERVED_COUNTRIES=US`
- [x] `VAULT_DIR` (folder exists, owned by the app user; confirm backup coverage) on a disk kept across restarts and backed up
- [x] `LOG_DIR`
- [x] `BACKUP_DIR` or Google's scheduled Firestore backups (`docs/BACKUP.md`)
- [x] `MONITORING_TOKEN`
- [ ] `SENTRY_DSN` (optional)
- [x] `PHONE_SIGNIN_CODES` left unset (text and WhatsApp sign-in codes off). Set to `on` only after those channels are live. (Release c369ab3, 2026-12-17.)
- [ ] `RETENTION_AUTO=on` only after the retention periods are confirmed

Then:
- [x] Run `npm run check:production` on the server. It must show nothing under "Must fix".
- [x] Install the release from `main` (`git archive`, per `docs/DEPLOY.md`). Run one copy only.
- [x] Check `https://app.onnhr.com/api/health` responds.
- [x] (N/A while Gusto is off) Confirm the Gusto return address `https://app.onnhr.com/api/us/gusto/oauth/callback` is still registered in the Gusto developer portal.

## 3. Stripe, test keys first (staging)

Status 2026-12-16: staging is set up for Stripe test mode and the webhook rejects unsigned calls. The three card checks below are still open.
- [x] Set `BILLING_PROVIDER=stripe`, `STRIPE_SECRET_KEY` (a **test** key, `sk_test_…`), `STRIPE_WEBHOOK_SECRET` on staging. (Checked 2026-12-17.)
- [x] Add the staging webhook in Stripe's test mode and copy its signing secret. (Signing secret is set on staging.)
- [ ] Owner page: add a card with Stripe test card `4242 4242 4242 4242`. Confirm it saves and nothing is charged.
- [ ] (Waiting for the staging trial to end, about 14 days after it started. Do not re-enter the decline card before then.) Trigger a failed payment with a decline test card (`4000 0000 0000 0002`). Confirm it is recorded as a failed payment and the company moves to grace.
- [ ] Confirm the webhook events arrive and are verified.
- [x] Sales tax decided by the owner: prices include any sales tax; no tax added on top. CPA to confirm the wording.

## 4. Before live Stripe

Status 2026-12-16: payout bank set (PNC ending 5071, USD, default; personal account removed). Stripe business details, tax and account status are verified (no active tasks; payments and payouts active; Cartes Bancaires paused, not needed for US cards). Still open: CPA review, sales tax decision, and the three policies. Live keys stay off production until all of these are done and the owner gives a go-ahead.
- [x] CPA review done. Sales tax decision (2026-12-22): Onn HR is hosted software, so no sales tax is charged now. Wisconsin's economic nexus threshold is $100,000 in sales into the state (secondary sources; CPA to confirm). When sales approach that level, register for a sales tax ID and start collecting. Terms section 6 updated to match.
- [ ] Three policies adopted, [YOU] fields filled.
- [x] Stripe account verified for live payments. Checked on the Dashboard (Settings > Business > Account status) on 2026-12-22: no active tasks, payments and payouts active, Cartes Bancaires paused (not needed for US cards). The Stripe support form was not sent; the owner chose to skip it on 2026-12-22.
- [x] Gusto App Integration production approval confirmed (only if Gusto features are used at launch). (Owner confirmed 2026-12-17.)
- [x] Lawyer review done (owner confirmed 2026-12-22; lawyer's written sign-off to be kept with the owner's records).
- [x] Owner's explicit go-ahead for live keys and the production webhook (given 2026-12-22).

## 5. Live Stripe (only after section 4)
- [x] Replace `STRIPE_SECRET_KEY` with the live key (`sk_live_…`) and set the live webhook secret. Set on production only. Done 2026-12-22: live webhook endpoint `https://app.onnhr.com/api/billing/webhook` created in Stripe live mode with the five events (Snapshot payloads, default API version). `BILLING_PROVIDER=stripe` set. A first attempt put a wrong value (`mk_…`) in `STRIPE_SECRET_KEY`; it was replaced with the live secret key before the restart. Production settings check passed, service restarted, health check 200, unsigned webhook POST returns 400.
- [ ] Note: the Stripe account also has an existing live webhook, "creative-bliss" (https://biz.promptaiusa.com/api/biz/stripe/webhook), from another app. It was left unchanged. The live secret key shows "last used Nov 3, 2026", so another system may use it.
- [ ] Run `npm run check:production` again. It must warn nothing about test keys.
- [ ] Watch the first real subscription and the first webhook event.

## Done 2027-01-01 (for the record)
- [x] Production release `onnhr-2d566da` (main, includes PR #28 bottom tab bar on US pages and PR #29 `.env.example` and test fixes) installed on `onnhr-production-1` with `deploy/install-release.sh`. SHA-256 checked on the server before install. `/api/health` returned healthy after the restart. Previous release `onnhr-58fc63c` kept for rollback (`sudo ln -sfn /srv/onnhr/releases/onnhr-58fc63c /srv/onnhr/app && sudo systemctl restart onnhr`). No Firestore rules, indexes or dependency changes in this release.
- [ ] Browser check of the tab bar and clock button on production, signed in by the owner (not yet done).
- [x] Production release `onnhr-331972a` (main after PR #32 Gusto off switch and PR #33 approved-hours CSV export) installed on `onnhr-production-1`. SHA-256 checked before install. Health healthy. `GUSTO_ENABLED=off` set in `/etc/onnhr/onnhr.env` (backup `onnhr.env.bak-gusto-off`). Previous release `onnhr-2d566da` kept for rollback: `sudo ln -sfn /srv/onnhr/releases/onnhr-2d566da /srv/onnhr/app && sudo systemctl restart onnhr`.
- [ ] Browser check, signed in: Payroll page shows the "not run in this product yet" notice; Reports > Hours by day downloads a CSV for a chosen period (not yet done).
- [x] Sentry error reporting on production. Sentry project `onnhr-production` (organization `prompt-ai-ethical-solutions-sq`, US region). `SENTRY_DSN` set in `/etc/onnhr/onnhr.env` (previous file kept at `/etc/onnhr/onnhr.env.bak-sentry`). Service restarted, health healthy, settings check clean. A test event reached Sentry and was marked resolved. The DSN itself is not stored in this repo.

## Done 2026-12-17 (for the record)
- [x] Clock-in photo deletion job registered; default photo retention set to 90 days (release 0abd5b5).
- [x] Production web config (`FIREBASE_WEB_CONFIG`) points at `onnhr-production`; staging at `onnhr-staging`. Old settings file backed up on the server (`/etc/onnhr/onnhr.env.bak-20261217`).
- [x] Admin status labels show the right project name (release 10a61f6 on production and staging).
- [x] Text and WhatsApp sign-in codes off by default, behind `PHONE_SIGNIN_CODES` (release c369ab3 on production and staging).
- [x] Lawyer email draft updated (docs/EMAIL_TO_LAWYER.md). Owner sends it.
- [x] Staging Stripe test webhook subscribes to every event the app handles (invoice.paid, invoice.payment_failed, checkout.session.completed, customer.subscription.deleted, plus subscription_schedule.updated). Added 2026-12-17.
- [x] Website assistant daily clean-up is in code (C:\OnnHR\worker\wrangler.toml cron 08:17 UTC; purgeOld in src/learn.js: unanswered questions 180 days, requests 2 years). Confirm the worker is deployed with this cron.
