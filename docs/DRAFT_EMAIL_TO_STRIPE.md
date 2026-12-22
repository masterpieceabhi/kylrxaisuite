# DRAFT — email to Stripe support (not sent)

Send from: [YOU — the sender, e.g. jay@promptaiusa.com]
To: Stripe support, through the Stripe Dashboard support form (preferred) [YOU — confirm the channel]
Subject: Onn HR — request for review before live payments

Hello,

We are preparing to take live subscription payments for Onn HR, a software product for small US businesses, from our
Stripe account for Prompt AI Ethical Solutions USA LLC. Before we switch from test mode to live keys, we would like
confirmation of anything still open on the account.

What we have set up:
- Business details, tax information and payout bank account are entered; payments and payouts are active.
- Payout bank: USD account ending 5071, set as default.
- Test mode: subscriptions and webhooks are running in test mode on our staging environment. The webhook verifies
  each event's signature and the app handles invoice.paid, invoice.payment_failed, checkout.session.completed,
  customer.subscription.deleted and subscription_schedule.updated.
- Cartes Bancaires is paused on the account; we do not need it for US cards.

Test results on our side (test mode, staging):
- A successful card payment and a declined card payment have been tested.
- Webhook events arrive and are verified.

Remaining before going live: we will confirm webhook events in production once live keys are set.

Questions for Stripe:
1. Is anything still pending for live payments on the account? If so, what, and who must provide it?
2. Is there any restriction on a subscription product for small-business software that we should know about before going live?
3. Please confirm the process for switching from test keys to live keys, including the live webhook endpoint setup.

Company contact:
- Prompt AI Ethical Solutions USA LLC, 5096 W Berkshire Dr, Franklin, WI 53132.
- Website: https://onnhr.com (privacy policy: https://onnhr.com/privacy).
- Primary contact: Jagdish (Jay) Patel, Owner and CEO, jay@promptaiusa.com, 414-213-4642.

Thank you,

Jagdish (Jay) Patel
Owner and CEO
Prompt AI Ethical Solutions USA LLC
414-213-4642

---
Before sending (remove this section):
- Fill every [YOU]. Do not paste any key (test or live), webhook secret, or card number into this message.
- Do not send until the three staging test-card checks are done in docs/RELEASE_CHECKLIST.md section 3, or remove
  item 1 and say the test is pending.
- The Stripe checklist item "Stripe account verified for live payments" is not confirmed in the docs. Check the
  Dashboard first; if it shows open tasks, ask about those specifically.
