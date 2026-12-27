# Krikbuzz Live

AI-powered real-time cricket match centre with live scoring, predictions and fan engagement.

## Current release

The release includes a mobile-first React/Tailwind match centre over the Phase 3 backend: live scoreboards, ball-by-ball AI commentary, reconnect-safe replay, deterministic Smart Catch-Up, predictions, leaderboard, moderated chat, grounded Match AI, and signup/login/logout.

## Requirements

- Node.js 24+
- npm 11+

## Development

```bash
npm install
copy .env.example .env
npm run dev
```

The client runs on `http://localhost:5173` and proxies `/api` and `/ws` to the server on `http://localhost:3000`.

For production, build both workspaces and start the compiled Express server from the repository root:

```bash
npm run build
npm start
```

Express serves `client/dist` and exposes REST, WebSocket upgrades, and `/api/health` on the same origin. Deploy behind HTTPS for secure `wss://` connections; the client selects `wss` automatically. Vite development proxy behavior is unchanged.

## Database configuration

1. Create or select a Neon PostgreSQL project yourself; this repository does not provision paid resources.
2. Copy the pooled connection string to `DATABASE_URL` and the direct, non-pooled connection string to `DATABASE_URL_UNPOOLED` in `.env`.
3. Set `JWT_SECRET` to a random value with at least 32 characters.
4. Generate the Prisma client with `npm run db:generate`.
5. Apply the checked-in migration with `npm run db:deploy`.
6. Provision the demo match and admin account with the secure seed command below.

Prisma application queries use `DATABASE_URL`; migrations use `DATABASE_URL_UNPOOLED` so PgBouncer is not used for session-sensitive schema work. Runtime and seed code explicitly resolve the repository-root `.env`; Prisma CLI commands should also be run from the repository root/workspace. Do not commit `.env` or seed credentials.

### Secure admin seed

Set `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` only in the local environment or a secret manager, then run:

```bash
npm run db:seed
```

The seed requires an admin password of at least 12 characters, creates the configured account on first use, preserves an existing `ADMIN` password, and refuses to promote an existing `FAN` account. It ensures the permanent `demo` match exists without resetting delivery history or an active score. Public signup always creates `FAN` users.

### Phase 3 contracts

- `GET /api/matches` is public and returns match summaries with a persisted scoreboard snapshot.
- `GET /api/matches/:id/balls?since=0` is public and returns `{ "balls": [...] }` in ascending `seq` order.
- `POST /api/matches/:id/simulate` requires an `ADMIN` bearer token.
- WebSocket clients connect to `/ws?matchId=demo&since=<seq>`. Messages have `type: "ball"`, an increasing `seq`, delivery/player details, a scoreboard snapshot, and `replay: true|false` for latency/reconnect diagnostics.

Apply checked-in migrations with `npm run db:deploy` only after reviewing them in the target environment. The server takes a row lock, writes the delivery and continuation snapshot in one transaction, and broadcasts only after commit. Do not reset the database or edit an applied migration.

### WebSocket load test

With a running server and seeded database:

```bash
npm run ws:load-test -- ws://localhost:3000/ws?matchId=demo&since=0 50 15000
```

The script reports per-client sequences, duplicates, gaps, selected-client reconnects, and separate replay/live p50/p95 latency. It is an integration tool and must be run against a real server; it is not a mocked test.

New API contracts are `POST /api/matches/:id/predictions` with `{ innings, over, bucket }`, `GET /api/matches/:id/leaderboard`, authenticated `POST /api/matches/:id/chat` with `{ text }`, and `POST /api/matches/:id/ask` with `{ question }`. Prediction buckets are exactly `0-5`, `6-10`, and `11+`.

Verification: use the fnm-managed Node 24.21.0, copy `.env.example` to the repository-root `.env`, run `npm install`, `npm run db:deploy`, `npm run db:seed`, `npm run lint`, `npm run type-check`, `npm test`, `npm run build`, and `npm run format:check`. Database-backed feature tests require a configured PostgreSQL database; the checked-in unit/API tests do not provision one.

## Verification

```bash
npm run lint
npm run type-check
npm run build
npm test
```
