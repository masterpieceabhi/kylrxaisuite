# DRAFT — email to Gusto (not sent)

Send from: [YOU — the sender, e.g. jay@promptaiusa.com]
To: Gusto developer / partnerships contact [YOU — confirm the address on dev.gusto.com]
Subject: Onn HR — App Integration production approval request

Hello,

Prompt AI Ethical Solutions USA LLC is requesting production access for Onn HR, a software product for small US
businesses, through Gusto's App Integration route. Each customer connects its own Gusto account and runs payroll in
Gusto. Onn HR does not run payroll, hold money or move money.

What Onn HR does with Gusto:
- Reads the company and token information on connect, and the employees and jobs used to match people.
- Writes approved hours as Gusto time sheets (one per local day), and updates or removes them when hours change.
- Asks Gusto to put a pay period's hours on that period's payroll, when the customer presses the button.
- Reads pay periods and payroll results for reports.
- It does not create companies, onboard employees, run or submit payroll, or fetch pay stubs or tax forms.

Testing so far (Gusto demo): connect, token renewal and disconnect; matching of demo employees; time sheet send,
change and removal; a payroll sync accepted by Gusto (status success) on 2026-11-22; and a full mock run of every module.

Company and contacts:
- Applicant: Prompt AI Ethical Solutions USA LLC, 5096 W Berkshire Dr, Franklin, WI 53132.
- Websites: https://promptaiusa.com and https://onnhr.com (privacy policy published at https://onnhr.com/privacy).
- Primary, security and incident contact: Jagdish (Jay) Patel, jay@promptaiusa.com, [YOU — title and phone].
- Second security and incident contact: [YOU — name, title, email].
- General and privacy contact: support@promptaiusa.com.
- Customers today: none (pre-launch). Expected companies in year one: [YOU]. Launch date: [YOU].

Security summary (full answers attached or available on request):
- Hosting: United States only (Google Cloud us-central1 and Firebase Firestore in a US location), behind Cloudflare.
- Encryption in transit: HTTPS; TLS to Google and Gusto. At rest: Google encryption plus app-level AES-256-GCM for
  SSNs, bank account numbers and I-9 document numbers. Gusto tokens are stored encrypted and never reach the browser.
- Access control: eight roles with named permissions; per-company data separation enforced in the server and in
  database rules; second step on new devices for privileged roles.
- Vulnerability management: dependency audit in CI with 0 known vulnerabilities on 2026-11-22.
- Policies: information security, incident response, and data retention and destruction policies. [YOU — confirm
  adopted and the adoption date before sending.]
- Penetration test: [YOU — booked with ______ for ______, or remove this line].
- SOC 2 / ISO 27001: not yet.

Please tell us what else you need for production approval. We will reply within [YOU — days].

Thank you,

Jagdish (Jay) Patel
[YOU — title]
Prompt AI Ethical Solutions USA LLC
[YOU — phone]

---
Before sending (remove this section):
- Fill every [YOU]. Do not send with brackets left in.
- Confirm with Gusto that App Integration production approval is still open. docs/RELEASE_CHECKLIST.md records it as
  both "not yet asked" (section 1) and "owner confirmed 2026-12-17" (section 4). Those disagree; check before sending.
- Adopt the three policies, and book or remove the penetration test line.
- Do not paste any key, token, or secret into this email.
