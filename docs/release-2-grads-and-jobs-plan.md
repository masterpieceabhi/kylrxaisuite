# Release 2: graduates, professionals, job posting, and the BeatTheDoor feed

Status: PLAN ONLY. Nothing here is built. Release 1 (Try Now, demo to live, self-employed, profile photos and banners) comes first.

## 1. Goal

1. Let graduates and professionals who have no job and no business yet sign up, build a profile, and get resources picked for their role and profile.
2. Let owners, HR, and managers at companies that are our customers post a job from inside the app, and see it go live straight away.
3. Send approved job postings to BeatTheDoor, so people outside Onn HR can find them.

Out of scope for release 2: matching engine, CV parsing, payments for job posts, and any employee data leaving Onn HR.

## 2. Who uses what

| Person | Signs up | Sees | Can do |
|---|---|---|---|
| Employee (customer company) | Invited by company (today) | Own profile, company banner, jobs from their company | Own photo, banner, profile |
| Self-employed (release 1) | Self sign-up | Own business, resources for owners | Business photo and banner |
| Graduate or professional (new) | Self sign-up, email verified | Own profile, resources for their role, public jobs they qualify for | Own profile, opt in to share with BeatTheDoor, apply later |
| Owner / HR / Manager | Company setup | Their company's jobs and applicants | Post, edit, close jobs |

A graduate who later joins a customer company keeps the same login. Their profile links to the company. This is a larger change (one person, several companies) and is planned in section 9.

## 3. Graduate and professional profile

- Fields: first name, last name, email (verified), country (US or CA), state, role or field of study, skills (short list), years of experience (band), a short headline, optional phone.
- Not collected: date of birth, SSN, government ID, bank details, or anything used for face matching.
- Photo and banner: the same rules as release 1 (`services/profile-images.js`).
- Resources: a list picked by a simple rule set on role and profile (for example "entry-level accountant" gets a certain set of guides). Start with a fixed table, not AI.

## 4. Job posting (customer companies)

### Model
- `jobs/{jobId}`: orgId, title, department, location (city, state), work type (on-site, hybrid, remote), employment type (full, part, contract), description, requirements (short list), pay range (min, max, period), status (draft, live, paused, closed), postedBy, postedAt, closesAt, updatedAt.
- Pay range is required for jobs in states that require it (decision needed, see section 10).

### Who can post
- New permission `jobs.post`, given to owner (super_admin), HR admin, and manager. Staff cannot post.
- Only for a company that is a paying customer (billing state trial or active). A demo company cannot post to the public boards.

### Realtime
- The jobs list uses a live listener (Firestore `onSnapshot`). A saved job appears on other screens within about a second.
- A closed or paused job disappears from the public side at once.

### Visibility
- `draft`: only the company sees it.
- `live`: company sees it; grads and professionals see it on Onn HR if it matches their country and field; it can be sent to BeatTheDoor if the company allows it.
- `paused` and `closed`: not shown anywhere.

### Applications
- Release 2 starts with "apply" as a link to the company's own careers page, or an email address the company gives. Full in-app applicant tracking is a later release.

## 5. BeatTheDoor feed

- One-way push. Onn HR sends a job to BeatTheDoor when it goes live, updates it when it changes, and tells BeatTheDoor when it closes. BeatTheDoor never writes back to Onn HR.
- Only company-approved postings are sent. The company ticks "show on BeatTheDoor" per job, off by default.
- Field allowlist: company name, company banner and logo, job title, location, work type, employment type, description, requirements, pay range, apply link or email, and the job's URL on Onn HR. Nothing about employees, applicants, or grads.
- Auth: a shared secret for the push, stored only in the server environment and rotatable. The secret is never pasted into chat or put in a repo.
- Each message carries a job ID and a version, so resends are safe and a stale update is ignored.
- BeatTheDoor's side (its own repo, `beatthedoor/`): a receive endpoint, a store for jobs, a page to list them, and a way to remove a job when Onn HR says it closed.
- Grad opt-in: a grad's profile is never sent to BeatTheDoor in release 2. Sharing a profile is a separate later step with its own consent wording (lawyer review first).

## 6. Privacy and legal

- Job postings are public company information, but pay ranges and descriptions still need a review for each state's rules. The lawyer reviews the wording.
- Grad profiles hold personal data. They are kept only while the account is active. A deletion option is needed before launch.
- Terms and Privacy pages need a grad section and a job-posting section. These are updated after the lawyer's review, like release 1.
- No biometric data is used. The profile photo is not used for any matching.
- Equal opportunity: the job form does not ask for age, race, gender, or other protected traits. Requirements are checked for wording that excludes people.

## 7. Build order

| Step | What | Why this order |
|---|---|---|
| 0 | Decisions in section 10 | Changes the data model and wording |
| 1 | Grad sign-up, profile, photo | Needed for everything else |
| 2 | Job model, post, edit, close, realtime list for owner, HR, managers | Core of the company side |
| 3 | Grads see live jobs that match country and field | Makes the grad side useful |
| 4 | Resources table by role and profile | Simple, no model needed |
| 5 | BeatTheDoor feed (push, field allowlist, update and close) | Needs a receiving endpoint in BeatTheDoor first |
| 6 | Lawyer review, then Terms and Privacy update, then release | Required before real grads sign up |

Each step is tested on the emulator with dummy companies and dummy grads before anything goes to staging. Deployment needs your approval each time, as before.

## 8. Testing

- Dummy companies from Try Now (with business types and sizes) to post jobs.
- Dummy grads with fake names and `example.com` addresses.
- Tests for: who can post, demo companies cannot post publicly, a closed job disappears at once, the BeatTheDoor payload has only allowlisted fields, a resent update is ignored, a grad's data never appears in the feed.
- Browser checks for the job list (realtime update between two windows).

## 9. Later: one person, several companies

Needed when a graduate joins a customer company, or a self-employed person hires staff. The sign-in claim holds one `orgId` today. This becomes a person record with links to each company and business, and each link has its own role. Not in release 2, but release 2 must not block it.

## 10. Decisions needed before step 1

1. Are graduates and professionals free, or paid? (Affects billing and the plan table.)
2. Which countries first? (Plan assumes US and Canada only.)
3. Pay range: required on every job, or only where a state requires it?
4. Should a job from a company with no paid plan be shown on Onn HR at all?
5. What does "resources" mean in practice: our own guides, links to partners, or both?
6. Who approves a grad's share to BeatTheDoor later: the grad only, or also the company?
7. Name for the job board on Onn HR (for the screen and for BeatTheDoor).

## 11. Risks

- **Scope creep:** the job board can grow into applicant tracking. Keep release 2 to posting and listing.
- **Data leaving Onn HR:** the BeatTheDoor feed is the only outbound path for job data. Its allowlist is tested in code.
- **Fake job posts:** a company must be a paying customer and verified before its jobs go public. Report button for grads, reviewed by staff.
- **Realtime cost:** live listeners are per screen. Keep each listener to one company's jobs.
