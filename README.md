# Incident Tracker

Incident Tracker turns monitoring alerts into trackable incidents. It deduplicates repeated alerts, assigns an on-call engineer, escalates unacknowledged incidents, and records the path through acknowledgement and resolution.

## Features

- JWT sign-in with bcrypt-hashed passwords and `admin` / `engineer` roles.
- API-key-protected alert intake with one active incident per fingerprint.
- Atomic alert counting and deduplication; new alerts after resolution open a new incident.
- On-call assignment with escalation deadlines stored in MongoDB; escalation stops at the last on-call level.
- Incident timeline, filtering, pagination, details, and mean time to acknowledge and resolve.
- React dashboard for login, filtering, incident details, acknowledgement, and resolution.
- Backend tests with Jest, Supertest and `mongodb-memory-server`, including 50 concurrent duplicate alerts.

## Tech stack

MongoDB and Mongoose, Express, React 18, Node.js, Vite, Jest, Supertest, `mongodb-memory-server`.

## Architecture

```mermaid
flowchart TD
    A[Monitoring sender] -->|API key| R[Express routes]
    B[React + Vite client] -->|JWT| R
    R --> C[Controllers]
    C --> S[Services]
    S --> M[Mongoose models]
    M --> D[(MongoDB)]
```

Middleware handles authentication, request validation and error responses. Incident logic lives in services, so controllers only deal with HTTP input and output.

## Requirements

- Node.js 20.19 or newer (tested on Node 24)
- npm
- MongoDB (local or Atlas) to run the app. Tests use their own in-memory MongoDB.

## Setup

1. Install dependencies from the repository root:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `server/.env`. Set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and a separate random `ALERT_API_KEY`. This file is ignored by git.

3. Seed the demo accounts:

   ```sh
   npm run seed --workspace server
   ```

   | Role | Email | Password |
   | --- | --- | --- |
   | Admin | `admin@example.com` | `Admin123!ChangeMe` |
   | Level 1 engineer | `engineer@example.com` | `Engineer123!ChangeMe` |
   | Level 2 engineer | `engineer2@example.com` | `Engineer123!ChangeMe` |

   These are for local assessment only. Running the seed script resets these passwords.

## Run locally

Start the API:

```sh
npm run dev --workspace server
```

In a second terminal, start the client:

```sh
npm run dev --workspace client
```

Open the URL printed by Vite. The dev server proxies `/api` requests to `http://127.0.0.1:5000` (change this in `client/vite.config.js` if needed). For a non-proxied deployment, set `VITE_API_BASE_URL` when building the client.

To send sample alerts while the API is running:

```sh
npm run send-fake-alerts --workspace server
```

This sends three distinct alerts and 50 concurrent alerts with one shared fingerprint.

## Tests and build

```sh
npm test --workspaces
npm run build --workspace client
```

The 12 backend tests cover authentication, validation, parallel deduplication, status transitions, escalation, alerts arriving after resolution, and the fake-alert sender. The client has no automated tests yet.

The server test script uses `--experimental-vm-modules` so that the MongoDB driver works under Jest.

## API

Success responses use `{ "success": true, "data": ... }`. Failures use `{ "success": false, "error": { "message": ... } }`.

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | Public | Sign in; returns a JWT and user summary |
| `POST` | `/api/alerts` | `x-api-key` | Create or deduplicate an incident. Body: `title`, `service`, `severity` (`low`, `medium`, `high`, `critical`), `fingerprint` |
| `GET` | `/api/incidents` | Bearer JWT | List active incidents. Filters: `status`, `severity`, `service`, `page`, `limit` |
| `GET` | `/api/incidents/stats` | Bearer JWT | Mean acknowledgement and resolution time in ms, or `null` without data |
| `GET` | `/api/incidents/:id` | Bearer JWT | Incident details and timeline |
| `POST` | `/api/incidents/:id/acknowledge` | Bearer JWT | Acknowledge an open incident and stop escalation |
| `POST` | `/api/incidents/:id/resolve` | Bearer JWT | Resolve an open or acknowledged incident |
| `GET` | `/api/health` | Public | Health check |

## Screenshots

![Login](docs/ui-login.png)
![Incident list](docs/ui-list.png)
![Incident detail](docs/ui-detail.png)
![50 alerts, one incident](docs/dedup-50-alerts.png)

## Known limitations

- Escalation runs on a one-second in-process timer. Deadlines survive restarts, but this is not a distributed job queue, so multiple API instances may compete for due items.
- On-call levels are set on user records by the seed script. At the last level, the incident stays open with that engineer and is marked as escalation exhausted.
- No refresh tokens or password reset. The UI stores the JWT in browser local storage.
- No screens for managing users or on-call schedules.

## Code0 experience

I used the Code0 (CodeZero) VS Code extension with GitHub Copilot CLI.

| Task | How Code0 helped | What I did and verified | Outcome |
| --- | --- | --- | --- |
| Planning | Produced a phased plan | Asked for last-level escalation handling, an in-memory test database, npm workspaces and an early `.gitignore` | Updated plan approved |
| Authentication | Built the server structure and JWT login | Installed dependencies and ran the tests | 3/3 tests passed |
| Incidents | Built deduplication, escalation and tests | Sent 50 concurrent alerts to Atlas | One incident with `alertCount` 50 |
| React client | Built login, list, detail and statistics screens | Built the client and ran it in the browser | UI works with the API |

