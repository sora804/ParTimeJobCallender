# Backend Tech Stack

**Language, framework, DB, authentication and sessions are implemented. Hosting, scheduled jobs, email, calendar integration, backup etc. are still proposals.** For proposals, check the "to verify" points before deciding.
See [features.md](features.md) for features and [../../backend/README.md](../../backend/README.md) for the design.

## Selection conditions

Conditions from the requirements that affect the choice.

| Condition | Content |
| --- | --- |
| Budget | 0 yen |
| Scale | About 20 users, 1 store, about 3 concurrent users |
| Scheduled jobs | Required (reminders, shortage notices). No Lambda |
| Operator | One administrator; little operational effort |
| Concurrency | Never confirm beyond the limit, even with simultaneous submissions |
| Backup | Copy the DB to a personal PC |
| Foreign access | Block it |
| Existing | `backend/` already started with Python 3.13 + uv |

The scale is small, so keep the setup as simple as possible.

## Summary

| Area | Choice | Reason |
| --- | --- | --- |
| Language | Python 3.13 | Many job openings; no compile step; lots of information |
| Package management | uv | Same as above |
| Web framework | FastAPI | Fewer changes and dependencies than Django; unlike Flask, generates the specification |
| DB | SQLite | No need for concurrent writes; no dedicated or managed server. Compared with PostgreSQL and MySQL |
| Scheduled jobs | APScheduler (in-app) | No extra process. cron plus scripts has many parts; cloud schedulers have free-tier limits |
| Authentication | Google OpenID Connect + `google-auth` | Effectively the only option for Google sign-in; no hand-written token verification |
| Calendar | Google Calendar API | It is the easy way |
| Email | Gmail SMTP (app password); Resend etc. as an alternative | The free quota is enough |
| Hosting | Free always-on VM (e.g. Oracle Cloud Always Free) | A resident process is needed; no Lambda |
| Front layer | Cloudflare (free) | Handles HTTPS and foreign-access blocking |
| Logs | Standard `logging` to files | Files are easy for AI to read weekly |

## Details

### Language: Python

**Three reasons:** many job openings, no compile step, lots of information. The project already started with Python 3.13 + uv.

### Web framework: FastAPI

**Two deciding points:**

1. **Fewer changes and dependencies than Django.**
2. **Unlike Flask, the API documentation is generated automatically.**

| Compared with | Why FastAPI |
| --- | --- |
| Django | Django ships authentication, ORM, admin etc. as a set and requires following its conventions. FastAPI lets us pick only the parts we need |
| Flask | Flask cannot generate the specification without extensions or hand-writing. FastAPI generates OpenAPI from type definitions |

- A generated specification does not drift from the code. Frontend and backend are designed separately, so it is used to align them.
- Type definitions also validate requests. This is a side benefit, not the deciding point.
- Django's admin would go largely unused, because the admin screen is built to fit these requirements.
- Flask is weaker on the specification but otherwise sufficient at this scale. If a generated specification were not needed, Flask would also do.

### DB: SQLite

**Two deciding points, after comparing with PostgreSQL and MySQL:**

1. **Concurrent writes are not needed.**
2. **No dedicated DB server or managed service is required.**

| Aspect | SQLite | PostgreSQL | MySQL |
| --- | --- | --- | --- |
| Dedicated / managed server | Not needed (runs in the app process) | Needed (self-hosted or managed) | Needed (same) |
| Concurrent writes | One at a time | Strong | Strong |
| Operational effort | Almost none (one file) | Startup, updates, connections, permissions | Same |
| Backup | Copy the file | Set up `pg_dump` etc. | Set up `mysqldump` etc. |

- With about 20 users and 3 concurrent, the concurrent-write strength of PostgreSQL and MySQL brings no benefit.
- Both need a server or managed service. With a 0-yen budget and one operator, the extra effort and failure points should be avoided. Free managed services may come with restrictive terms (to verify).
- Backup to a personal PC is just a file copy.
- Serialized writes make "never exceed the limit" easy to guarantee.
- With more users or stores, or multiple servers, PostgreSQL would be better.
- **The implementation uses the standard `sqlite3` without an ORM.** Reason: an ORM is excessive for about 20 users, and we want to control `BEGIN IMMEDIATE` ourselves. SQL is confined to `infrastructure/` and `repositories/`, so a migration would touch limited places ([../../backend/README.md](../../backend/README.md)).
- Concurrency control is implemented as a single `BEGIN IMMEDIATE` transaction. In a test where 6 requests hit a slot with capacity 3 at once, exactly 3 are confirmed.
- Note: picking one at random among submissions at the same millisecond needs more than serialized writes, such as waiting briefly and selecting in a batch. To be decided in architecture design. This applies to any DB.

### Scheduled jobs: APScheduler

**The deciding point is that no extra process is needed.** APScheduler runs inside the app.

| Method | Content | Why not |
| --- | --- | --- |
| APScheduler (chosen) | Scheduled execution inside the app | - |
| OS cron + separate script | Run scripts with cron, apart from the app | Many parts and hard to operate (cron settings, scripts, shared DB and settings, more log locations) |
| Cloud scheduler | Run with a scheduler in the cloud | Free-tier limits (conflicts with the 0-yen budget) |

- With one operator, fewer parts is better.
- Jobs: reminders at 17:00 the day before and 8:00 on the day, shortage notices at each deadline, weekly log review, backup.
- Drawback: jobs do not run while the app is down. A way to catch missed jobs is needed (such as checking recent unrun jobs at startup).

### Authentication: Google OpenID Connect

**Reason: there is effectively no other option for Google sign-in.**

- Google sign-in is fixed by the requirements.
- OpenID Connect is effectively the only method Google offers for sign-in, so it was not chosen by comparison.
- Details follow the authentication section of [../../backend/README.md](../../backend/README.md).

**Library: `google-auth` (ID token verification)**

- No need to implement signature verification (Google's public keys) or `iss`, `aud`, `exp` checks.
- Hand-written verification risks gaps that open holes in authentication.

**Sessions: stored server-side (DB). Implemented**

- Reason: at this scale, keeping them in the DB is simple, and removal from the allow-list or a role change takes effect reliably from the next request.
- Only a hash of the token is stored; the token is held in a cookie (`HttpOnly`, `SameSite=Lax`, `Secure`) (`services/auth_service.py`).
- FastAPI owns authentication and sessions. Next.js only forwards ([../api-boundary.md](../api-boundary.md)).

### Calendar integration: Google Calendar API

**Reason: it is the easy way.**

- The requirements say to create events in Google Calendar, and this API is the official way to do it.
- How to "create an event based on the registered email address" must be decided.
  - Option A: get OAuth consent for calendar access from each user and create events in their calendars.
  - Option B: create events in the administrator's calendar and invite users.
- A requires consent but puts events directly in the user's calendar. B needs no consent but sends invitation emails. To be decided.
- Failures are covered by manual adding on the frontend.

### Email
- Gmail SMTP: free. There is a sending limit, but it is enough for 20 users. Uses an app password.
- Alternative: free tiers such as Resend, with better deliverability.
- Logging send failures and notifying the administrator go into a shared sending component.

### Hosting
- A resident process for scheduled jobs is needed, so serverless cannot be used.
- Candidates: Oracle Cloud Always Free (has a Japan region), Google Cloud free-tier VM.
- Free-tier terms, regions and reclaim rules can change. **To verify.**
- Fallback if no free tier works: the administrator's home PC or a Raspberry Pi, with the risk of stopping on power or network failure.

### Blocking foreign access
- Put Cloudflare in front and reject non-Japan traffic with country firewall rules.
- Whether the free plan supports country rules: **to verify.**
- Also close direct access to the VM except from Cloudflare.

### Backup
- A job creates an SQLite backup file.
- How to bring it to a personal PC is undecided (pulling from the PC is safer, as no extra port is opened).
- The number of generations and the restore procedure also need deciding.

### Logs and weekly review
- Keep app logs and email failure logs in files.
- How AI reviews them weekly is undecided (for example, the administrator hands the logs over manually).

## Development tools

| Purpose | Candidate |
| --- | --- |
| Tests | pytest (in use: `uv run pytest`) |
| Lint / format | Ruff |
| Type checking | mypy or Pyright |
| CI | GitHub Actions (`.github/workflows/ci.yml`). CD is only a manual template (`cd.yml`) |
| Environment variables / secrets | `.env` (not committed), loaded with `uvicorn --env-file .env` (`python-dotenv`). Sample: `backend/.env.example`. Reason: no retyping at each startup, and secrets stay out of Git |

## Open / to verify

- Terms and region of free VMs (Oracle Cloud etc.)
- Blocking foreign access on Cloudflare's free plan
- Calendar integration method (option A or B)
- How to bring SQLite backups to a personal PC
- Implementation of random selection (decide in architecture design)
- How to have AI review logs weekly
