# Next release: internal openings (decided scope)

Status: PLAN ONLY. Nothing here is built.

## Decision

Onn HR does not do public job posting, job-seeker listings, or referrals to companies. Those would fall under state employment-agency rules, so they are out of scope. The earlier release 2 plan (`docs/release-2-grads-and-jobs-plan.md`) is replaced by this document.

## What the next release does

Owners, general managers, HR admins, and admins can create an **opening** in advance and share it with their own team inside Onn HR. An opening is internal to the company. Nothing is posted to the public, to BeatTheDoor, or to any outside board.

## Who can do what

| Role | Create and edit an opening | See openings | Share inside the team |
|---|---|---|---|
| Owner (super_admin) | Yes | All | Yes |
| HR admin | Yes | All | Yes |
| Admin | Yes | All | Yes |
| General manager / manager | Yes | Their team's and company-wide ones shared with them | Yes, to their team |
| Employee | No | Only openings shared with them | No |
| Demo company | Yes, but marked demo and not shared outside the demo | Demo only | Demo only |

Permission name: `openings.manage` (create, edit, close). Viewing follows the share.

## What an opening holds

- Title, department, location, work type (on-site, hybrid, remote), start date (planned), number of openings.
- Description and requirements (short list), written by the company.
- Pay range (optional, company decision).
- Status: draft, open, filled, closed.
- Created by, created at, updated at. Every change is in the audit log.

## Sharing inside the team

- A creator shares an opening with people, teams, or departments inside the company. The share is internal only.
- Sharing sends an in-app notice to the people named. Email is off by default for openings.
- A shared opening can be unshared at any time. People who lose access stop seeing it at once.
- No link works outside the company. Opening pages require sign-in.

## Realtime

- The openings list updates on screen as soon as an opening is saved or shared, using the same live listener pattern planned before.
- A closed opening disappears from every team list at once.

## Not in this release

- Public job board, BeatTheDoor feed, job-seeker profiles or listings, referrals.
- Applicant tracking, candidate messages, interview scheduling.
- Any opening visible to someone outside the company.

## Build order

1. Permission `openings.manage` and the opening record (create, edit, close), owner, HR, admin, and manager only.
2. Share inside the company, with in-app notice and unshare.
3. Realtime list for the sharing side.
4. Demo companies: openings stay inside the demo.
5. Terms and Privacy: one line in the company section about openings holding personal data of the team. Lawyer review, as with release 1.

## Testing

- Dummy company from Try Now, with owner, manager, and staff from its team.
- Staff cannot create an opening. Manager can share only with their own team.
- Unshared opening disappears for the person at once.
- Demo opening is not visible to a non-demo company.
- Realtime update between two windows.

## Decisions to confirm before step 1

1. Should a manager be able to share company-wide, or only to their own team?
2. Is a pay range shown to the whole team, or only to owner, HR, and admin?
3. Should an opening expire, and after how many days?
