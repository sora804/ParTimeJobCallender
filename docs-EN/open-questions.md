# Open and Unclear Points

As of 2026-12-06. Once something is decided, write it with its reason in the relevant document and remove it from here.

Already decided: the store manager and the administrator have the same role and permissions.

Related: [overview.md](overview.md) / [backend/tech-stack.md](backend/tech-stack.md) / [frontend/tech-stack.md](frontend/tech-stack.md)

The numbers match the Japanese original ([../docs-JA/未決定.md](../docs-JA/未決定.md)); numbers of resolved items are skipped.

## Architecture (decide first)

- **2. Hosting**
  - The backend plan is a free, always-on VM. A free place for Next.js has not been checked.
  - We need to confirm where to put both and whether it stays at 0 yen.

## Features

- **3. Random selection for simultaneous submissions**
  - Serializing writes with a lock is not enough to pick randomly among requests made at the same instant. The implementation is undecided.
  - To be decided in the backend architecture design.
- **4. Calendar integration method**
  - Option A: get calendar permission consent from each user and create events in their own calendars.
  - Option B: create events in the administrator's calendar and invite users.

## Operations

- **5. Backup**: how to copy DB backups to a personal PC, how many generations to keep, how to restore.
- **6. Email delivery**: Gmail SMTP is the plan, not final.
- **7. Blocking access from outside Japan**: need to check whether Cloudflare's free plan can do it.
- **8. Weekly log review**: how to have AI review the logs every week.
- **9. Missed scheduled jobs**: how to make up for jobs that should have run while the app was down.

## Frontend

- **10. UI component library**: none at the moment (the monthly calendar etc. are hand-built). Whether to adopt one.
- **12. Google sign-in in LINE's in-app browser**: Google sometimes refuses it; needs testing on a real device.
- **13. Linking LINE bot users with web authentication**
- **14. How to show full slots**: gray them out, or label them as full.

## Decided (for reference)

- **API boundary**: option B (Next.js only forwards `/api/*` to FastAPI). [api-boundary.md](api-boundary.md).
- **Sessions**: server-side (DB). Tokens are stored as hashes.
- **State management**: no library (standard React and shared parts).

## State of the documents

- [backend/architecture.md](backend/architecture.md) points to [../backend/README.md](../backend/README.md). Items 3 and 9 are expected to be solved by adding processing to the service layer.
