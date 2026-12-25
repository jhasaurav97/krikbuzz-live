# Krikbuzz Live

AI-powered real-time cricket match centre with live scoring, predictions and fan engagement.

## Phase 3

Phase 3 adds a restart-safe deterministic T20 simulator, persistent deliveries, public match/ball reads, admin-only manual simulation, and native WebSockets. The demo match is seeded LIVE with two stable fictional 11-player teams and runs one delivery every 2.5 seconds when the server is running. Predictions, chat, AI, and frontend live-score UI remain deferred.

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

## Database configuration

1. Create or select a Neon PostgreSQL project yourself; this repository does not provision paid resources.
2. Copy the pooled connection string to `DATABASE_URL` and the direct, non-pooled connection string to `DATABASE_URL_UNPOOLED` in `.env`.
3. Set `JWT_SECRET` to a random value with at least 32 characters.
4. Generate the Prisma client with `npm run db:generate`.
5. Apply the checked-in migration with `npm run db:deploy`.
6. Provision the demo match and admin account with the secure seed command below.

Prisma application queries use `DATABASE_URL`; migrations use `DATABASE_URL_UNPOOLED` so PgBouncer is not used for session-sensitive schema work. Do not commit `.env` or seed credentials.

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
- WebSocket clients connect to `/ws?matchId=demo&since=<seq>`. Messages have `type: "ball"`, an increasing `seq`, delivery/player details, and a scoreboard snapshot.

Apply the checked-in Phase 3 migration with `npm run db:deploy` only after reviewing it in the target environment. The server takes a row lock, writes the delivery and continuation snapshot in one transaction, and broadcasts only after commit.

### WebSocket load test

With a running server and seeded database:

```bash
npm run ws:load-test -- ws://localhost:3000/ws?matchId=demo&since=0 50 15000
```

The script reports received/unique sequences, duplicates, missing sequence gaps, reconnects, and measured p50/p95 delivery latency. It is an integration tool and must be run against a real server; it is not a mocked test.

## Verification

```bash
npm run lint
npm run type-check
npm run build
npm test
```
