# Frontend Tech Stack

See [features.md](features.md) for features and [../../frontend/README.md](../../frontend/README.md) for the design.
See [../backend/tech-stack.md](../backend/tech-stack.md) for the backend stack.

## Summary

| Area | Choice | Reason |
| --- | --- | --- |
| UI library | React | Many libraries available |
| Framework | Next.js (routing and rendering; `/api/*` is only forwarded to FastAPI) | Consistent page routing. No API logic, so the single specification is FastAPI's OpenAPI |
| State management | No library; standard React (`useState`, Context) | The project is small, and the shared parts `lib/useFetch.ts`, `lib/useApiAction.ts`, `lib/auth.tsx` are enough. No extra dependency |
| Tests | Vitest + Testing Library | Listed in `package.json`; run with `npm test` |

## Details

### UI library: React

**Reason: many libraries.**

- Parts this app needs, such as calendar display, date handling and forms, can easily come from existing libraries.
- Next.js is built on React, so using Next.js means using React.

### Framework: Next.js

**Role: routing and rendering.** It has no API logic.

**Reason: page routing is unified with the same mechanism as React.**

- Pages are routed by file layout under `app/` (`frontend/app/`).
- Most screens are `"use client"` components that fetch from the API and render (`lib/useFetch.ts`).

**Next.js does not handle the API (`rewrites` in `next.config.ts` forwards `/api/*` to FastAPI)**

- Reason: the DB is on the Python side. Putting business logic in Next.js would duplicate the API and spread out concurrency control.
- It is the same origin for the browser, so no CORS is needed and session cookie settings stay minimal.
- The specification is FastAPI's OpenAPI only. See the comparison in [../api-boundary.md](../api-boundary.md).

### Division of roles between Next.js and Python

| Side | Role |
| --- | --- |
| Next.js | Routing, rendering, forwarding `/api/*` |
| Python (FastAPI) | API, authentication and sessions, business logic, scheduled jobs, email, DB |

- The Google sign-in button is shown on the screen, but FastAPI verifies the ID token and issues the session.
- The backend stack ([../backend/tech-stack.md](../backend/tech-stack.md)) stays as it is.

### State management: no library

- Reason: the project is small, and the shared fetch and action parts (`lib/useFetch.ts`, `lib/useApiAction.ts`) plus the login Context (`lib/auth.tsx`) are enough.

## Open / to verify

- Free hosting for Next.js. Co-location on the VM is assumed ([../api-boundary.md](../api-boundary.md)).
- UI component library. None at the moment; the monthly calendar etc. are hand-built (`components/`).
- Google sign-in in LINE's in-app browser. Needs testing on a real device.
