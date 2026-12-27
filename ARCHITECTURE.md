# Krikbuzz Live Architecture

## Phase 3 boundaries

The repository is an npm workspace with a browser client and an HTTP API server:

```text
client (React/Vite/Tailwind)
        │ /api and /ws development proxy
server (Express/TypeScript)
        │ controllers → services → repositories
        │
Prisma ORM → Neon-compatible PostgreSQL
```

Authentication is deliberately implemented in the Express server. Password hashes stay in PostgreSQL and are never copied into API response DTOs. JWTs carry the user id, email, and role; bearer authentication validates the signature, expiry, and role claim before protected routes run.

The browser client is a Vite-built React application. It keeps the JWT in session storage, sends it only as a bearer token to protected routes, and never receives provider credentials. In production Express serves `client/dist`, keeping REST and WebSocket traffic same-origin; in development Vite proxies `/api` and `/ws` to port 3000. The client starts each WebSocket at the last accepted sequence, rejects duplicate/stale balls, replays missed balls in order, and reconnects with bounded exponential backoff plus jitter. Smart Catch-Up derives its summary from recovered deliveries without an AI call.

## Server modules

- `routes/` defines HTTP paths and middleware composition.
- `controllers/` validates request bodies and maps service results to HTTP responses.
- `services/` owns authentication, match use cases, and the single-process simulator loop.
- `domain/cricket.ts` is a pure deterministic scoring state machine; the delivery generator is replaceable.
- `realtime/websocket-hub.ts` owns rooms, replay buffering, heartbeats, backpressure, and post-commit broadcasts.
- `repositories/` is the database boundary and can be replaced by in-memory fakes in tests.
- `middleware/` contains async error forwarding, centralized error formatting, authentication, and role authorization.
- `lib/prisma.ts` owns the process-level Prisma client.
- `prisma/schema.prisma` and `prisma/migrations/` are the database source of truth.

`GET /api/matches` and `GET /api/matches/:id/balls?since=<seq>` are public. `POST /api/matches/:id/simulate` requires `ADMIN`.

## Data model decisions

- `Match.id` is a stable string so the permanent demo match can use the exact id `demo`.
- `Match.ballSequence` stores the last committed global ball sequence for that match. `currentInnings` and `currentOver` persist the restart point; `currentOver` is zero-based and represents the active over index.
- `Match.simulationState` stores a compact JSONB continuation snapshot so the simulator does not full-scan history after every delivery.
- `Ball.sequence` remains unique per match through `@@unique([matchId, sequence])`. `batterRuns` and `extraRuns` are separate, `isLegalDelivery` distinguishes legal balls from wides/no-balls, `extraType` records the extra category, and `aiCommentary` is nullable for future AI enrichment.
- Public prediction buckets are exactly `0-5`, `6-10`, and `11+`. Prisma stores these through the mapped `PredictionBucket` enum, while `server/src/domain/prediction.ts` is the shared API-value contract.
- `Prediction` is over-based: it records `cycle`, `innings`, `over`, `bucket`, required `predictedById`, `awardedPoints`, and nullable `resolvedAt`.
- `@@unique([matchId, cycle, innings, over, predictedById])` prevents one user from submitting more than one prediction for an over while allowing the same user to predict the same over in a later cycle.
- `MatchPlayer` models the many-to-many relationship between reusable players and matches.
- UUIDs are used for users, players, balls, predictions, and chat messages; PostgreSQL enums preserve role, status, extra type, and bucket constraints.
- Indexes cover match restart state, replay by match/cycle/sequence, current-innings legal-delivery statistics, over traversal, prediction settlement by unresolved over, prediction points by match/user, and chronological chat retrieval.

## Simulator transaction protocol

Each ball commit uses one serializable transaction:

1. Lock the `Match` row for the active `id` and `cycle` with `SELECT ... FOR UPDATE`.
2. Read `ballSequence`, increment it, and use the returned value for the new `Ball.sequence`. Advance `currentInnings`/`currentOver` in the same transaction when the delivery changes state.
3. Insert the ball with the locked cycle/state and update the match row before committing. The `@@unique([matchId, sequence])` constraint is the final duplicate-sequence guard during retries or unexpected concurrent writers.
4. The unique sequence constraint is the final duplicate guard; bounded retries handle transient serialization/unique conflicts.

On restart, the simulator reads the persisted snapshot and sequence rather than relying on process memory. WebSocket replay buffers live events while history is replayed, then flushes ordered events above the last sent sequence. `MatchService` serializes publication after commit, so automatic and admin-triggered deliveries cannot broadcast out of sequence. Replay events are explicitly marked. Historical scoreboards still require a scan because no applied migration stores per-ball state snapshots; reconnects already at the current sequence return without scanning.

## Database workflow

Neon application traffic uses the pooled `DATABASE_URL`. Prisma migrations should use the direct `DATABASE_URL_UNPOOLED`. The checked-in migration is generated from the Prisma schema and should be reviewed/applied on a disposable or feature branch before production. No database connection, migration, reset, or destructive operation is performed as part of this Phase 2 setup.

## Current limitations

The UI renders the public match list returned by the API and defaults to the live match; it does not include an admin scoring console. Browser session storage is used for the short-lived access token; production should use HTTPS, a strict CSP, and appropriate reverse-proxy security headers.

Predictions lock on the match row before the first delivery of an over, including illegal deliveries, and fans may target the immediately upcoming over while the current over is active. Settlement is idempotent, retried for serialization failures, and recovered on startup for completed overs/innings. Chat is persisted only after provider moderation approves it and is rate-limited per user. `LlmProvider` keeps credentials server-side and isolates moderation, commentary, and grounded Q&A from scoring. AI commentary is best-effort and asynchronous: provider failures do not block scoring; cached duplicate facts are coalesced and unavailable commentary uses an explicitly labeled deterministic fallback. Q&A answers are constructed from current-cycle deterministic facts (team scores, overs, rates, target, player runs, and top scorer); unsupported questions are refused.

The load test keeps a separate sequence set for every client and reconnects every second client from its last sequence. Replay and live latency are reported separately. A real PostgreSQL database is required to verify transaction isolation, row locks, and concurrent prediction races; those database tests are documented but not executed in the local unit suite.
