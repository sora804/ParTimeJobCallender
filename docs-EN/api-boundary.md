# The Boundary between Next.js and Python (FastAPI): Options Compared

Design memo on the API boundary between Next.js and FastAPI. **Decided: option B (transparent proxy) was adopted and implemented.** Evidence: `rewrites` in `frontend/next.config.ts` forwards `/api/*` to FastAPI. FastAPI paths have no `/api` prefix ([../backend/README.md](../backend/README.md)).

What follows is the record of the comparison made when option B was chosen. The "Recommendation" and "To check" sections, and the other statements written before the decision, are kept as they were. Unverified items remain under "To check before deciding".

## What had to be decided

Already decided (fixed assumptions):

- Language, scheduled jobs, email and DB live on the Python (FastAPI) side.
- Next.js handles page routing and rendering.
- The DB is PostgreSQL, accessed by the Python server. Next.js cannot access it directly.

Not yet decided at the time:

1. **Where the browser sends** API calls such as shift submission (Next.js or FastAPI).
2. **Which side owns** Google sign-in and the session (cookie).
3. **Which side produces** the API specification.

## A contradiction to resolve first

At the time, the frontend tech-stack document said "Next.js also handles the API, so there is no need to write a specification". But because the DB is on the Python side, **putting business logic in Next.js would require another API from Next.js to Python**. The specification could not be skipped, and the API would be duplicated.

So every option keeps one rule: **business logic (submission rules, concurrency control, confirmation, notification) lives in one place, FastAPI**. The options differ only in **whether Next.js sits between the browser and FastAPI, and if so, how**.

## Criteria

| Criterion | Why it matters |
| --- | --- |
| Ease of handling cookies and sessions | Authentication is Google sign-in plus sessions. Separate domains mean more settings and more mistakes |
| CORS | Needed when the browser calls an API on another origin. Missing or overly permissive settings become vulnerabilities |
| Number of public servers | Fewer is better for blocking foreign access (Cloudflare) and for a small attack surface |
| Consistency of specification and types | The project is small, but frontend and backend are designed separately, so drift should be prevented |
| Can it be hosted for 0 yen | The budget is 0 yen. Hosting for Next.js is unverified (open question 2) |
| Implementation and operation effort | There is one operator. Fewer parts is better |
| Effect on concurrency control | Simultaneous submissions are judged by the time the server receives them. Extra hops shift that time |

## Option A: the browser calls FastAPI directly (Next.js serves pages only)

```
Browser ─┬─ pages ─────────→ Next.js
         └─ API (/api/*) → FastAPI ── PostgreSQL
```

- Next.js only displays pages. It has no API.
- The browser calls FastAPI directly. FastAPI also owns Google sign-in and session issuing.
- To show a single domain, a front layer (such as Cloudflare) routes `/api/*` to FastAPI.

| Pros | Cons |
| --- | --- |
| Simplest structure with no extra hop | Both Next.js and FastAPI are exposed to browsers |
| FastAPI's generated specification (OpenAPI) can be used as is | Separate domains need CORS and cookie settings (`SameSite`, `Domain`). A single domain needs routing in the front layer |
| The receive time used for concurrency control is the direct arrival time from the browser | Front-layer path routing is added to the setup |

**Fits when:** the front layer (Cloudflare) can route paths and FastAPI may be public.

## Option B: Next.js as a transparent proxy (`rewrites`)

```
Browser ── Next.js ─┬─ returns pages
                    └─ forwards /api/* unchanged ── FastAPI ── PostgreSQL
```

- The browser connects to **Next.js only**. `rewrites` in `next.config` forwards `/api/*` to FastAPI.
- It only forwards; no API logic is written in Next.js.
- FastAPI owns Google sign-in, session issuing and business logic.

| Pros | Cons |
| --- | --- |
| Same origin for the browser, so **no CORS and the simplest cookie settings** | If Next.js is down, the API is unavailable too (one more single point of failure) |
| FastAPI need not be public (only Next.js has to reach it). Small public surface; foreign access is blocked in one place | One extra forwarding hop, negligible at this scale (3 concurrent users) |
| No API logic in Next.js, so no extra code | FastAPI and Next.js must be able to reach each other. Hosting Next.js on a separate free service would force FastAPI to be public |
| FastAPI's OpenAPI specification can be used as is | Need to verify on a real setup that headers such as `Set-Cookie` pass through correctly |

**Fits when:** Next.js and FastAPI can run on the same VM, or FastAPI should stay private.

## Option C: a thin API layer in Next.js (BFF)

```
Browser ── Next.js (Route Handlers) ── FastAPI ── PostgreSQL
                │
                └─ page rendering
```

- The browser calls only the Next.js API (Route Handlers / Server Actions).
- The Next.js API **checks the session, shapes input and prepares data for screens**, and calls FastAPI for business logic.
- The session could be owned by either Next.js or FastAPI.

| Pros | Cons |
| --- | --- |
| Data can be shaped per screen (e.g. slots and my shifts in one response for the calendar) | **The API is duplicated** (two specifications: browser→Next.js and Next.js→FastAPI) |
| Same origin for the browser | Most implementation work; types and specifications drift easily |
| FastAPI could be replaced more easily later | At this scale (20 users, 7 screens) nothing is complex enough to need shaping |
| | If authorization decisions are split in two places, gaps appear (FastAPI must always verify) |

**Fits when:** several APIs should be combined per screen, or secrets (such as an internal FastAPI key) must be hidden in Next.js. Unlikely here.

## Option D (reference, rejected): business logic in Next.js

Next.js API handles submission, change and confirmation; FastAPI only does scheduled jobs and email.

- Why rejected: the PostgreSQL DB is managed by the Python server and Next.js cannot read or write it directly. Moving the DB to Next.js contradicts the "DB on the Python side" decision. Writing to the same DB from both sides would break write concurrency control (never exceed the limit).
- Concurrency control is assumed to be in one place (FastAPI), so this option does not work.

## Comparison

| Criterion | A: direct | B: transparent proxy | C: BFF |
| --- | --- | --- | --- |
| Cookies / sessions | Depends on the front layer | **Simple (same origin)** | Simple (same origin) |
| CORS | Needed if domains differ | **Not needed** | Not needed |
| Public servers | 2 | **1 (Next.js)** | 1 (Next.js) |
| Specifications | **One OpenAPI** | **One OpenAPI** | Two |
| Implementation effort | Low | **Low** | High |
| Extra hops | **0** | 1 | 1 |
| API usable when Next.js is down | Yes | No | No |
| Freedom for 0-yen hosting | **High** (can be placed separately) | Low (co-location is almost assumed) | Low |

## Recommendation: option B (transparent proxy)

**Reasons:**

1. **Cookies and authentication are simplest, with the fewest mistakes.** Same origin means no CORS and minimal `SameSite` settings. Mistakes in authentication become vulnerabilities, so fewer settings come first.
2. **Only one public server.** Foreign-access blocking (Cloudflare) is configured in one place and FastAPI stays private. With a single operator, fewer places to protect is better.
3. **One specification.** FastAPI's OpenAPI can be the source of frontend types (for example, generating them with `openapi-typescript`). This keeps code and specification from drifting.
4. **No API logic in Next.js.** Business logic and concurrency control stay in FastAPI, so the judgment of simultaneous submissions is not spread out.

**Conditions and cautions:**

- It practically assumes Next.js and FastAPI **on the same VM** (FastAPI listening on localhost only). If Next.js is hosted on a separate free service, FastAPI must be public and the advantage weakens. Reconsider option A in that case.
- Terms of free Next.js hosting (such as commercial use) **need checking**. Co-locating on the VM removes this need.
- If Next.js stops, the API stops too. Expected to be acceptable for 1 store and about 20 users, but restarts should be automated (systemd).
- Verify the combination of `Set-Cookie` and `rewrites` on a real setup.

## Roles under option B

| Item | Next.js | FastAPI |
| --- | --- | --- |
| Page rendering and routing | Yes | - |
| `/api/*` | Forward only | **Handles** |
| Google sign-in, ID token verification | - (only shows the Google button) | **Yes** |
| Session issuing and verification | - (only forwards the cookie) | **Yes** |
| Authorization (role, allow-list) | **No final decision** (only redirects when not logged in) | **Yes (verified on every API)** |
| Submission rules, concurrency control, confirmation | - | **Yes** |
| Scheduled jobs, email, calendar, DB, backup | - | **Yes** |
| Specification | Consumer | **Generates OpenAPI** |

- Redirecting to the login screen in Next.js is only a UI convenience. **Authorization is always decided by FastAPI** (the same policy as [../backend/README.md](../backend/README.md): never rely on the frontend display alone).

## To check before deciding

1. Can Next.js and FastAPI **run on the same VM** (within the free tier's memory)?
2. If not, the terms of free Next.js hosting, and how to protect a public FastAPI.
3. Do cookies (`Set-Cookie`, `HttpOnly`, `Secure`) work as intended through `rewrites` (check with a small prototype)?
4. Are same-origin cookies kept in LINE's in-app browser (check together with open question 12)?

## How the decision was reflected

- [frontend/tech-stack.md](frontend/tech-stack.md): rewritten to say FastAPI handles the API and Next.js only forwards.
- [backend/tech-stack.md](backend/tech-stack.md): states that FastAPI owns authentication and sessions.
- [open-questions.md](open-questions.md): item 1 removed. Sessions are decided as server-side (DB).
