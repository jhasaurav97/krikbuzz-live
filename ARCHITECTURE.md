# Krikbuzz Live Architecture

## Phase 2 boundaries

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

## Server modules

- `routes/` defines HTTP paths and middleware composition.
- `controllers/` validates request bodies and maps service results to HTTP responses.
- `services/` owns authentication and match-listing use cases.
- `repositories/` is the database boundary and can be replaced by in-memory fakes in tests.
- `middleware/` contains async error forwarding, centralized error formatting, authentication, and role authorization.
- `lib/prisma.ts` owns the process-level Prisma client.
- `prisma/schema.prisma` and `prisma/migrations/` are the database source of truth.

`GET /api/matches` requires a valid bearer token and a recognized `FAN` or `ADMIN` role. The `requireRole` middleware is ready for future admin-only routes; no business/admin mutation route is added in Phase 2.

## Data model decisions

- `Match.id` is a stable string so the permanent demo match can use the exact id `demo`.
- `Match.ballSequence` stores the last committed global ball sequence for that match. `currentInnings` and `currentOver` persist the restart point; `currentOver` is zero-based and represents the active over index.
- `Ball.sequence` remains unique per match through `@@unique([matchId, sequence])`. `batterRuns` and `extraRuns` are separate, `isLegalDelivery` distinguishes legal balls from wides/no-balls, `extraType` records the extra category, and `aiCommentary` is nullable for future AI enrichment.
- Public prediction buckets are exactly `0-5`, `6-10`, and `11+`. Prisma stores these through the mapped `PredictionBucket` enum, while `server/src/domain/prediction.ts` is the shared API-value contract.
- `Prediction` is over-based: it records `cycle`, `innings`, `over`, `bucket`, required `predictedById`, `awardedPoints`, and nullable `resolvedAt`.
- `@@unique([matchId, cycle, innings, over, predictedById])` prevents one user from submitting more than one prediction for an over while allowing the same user to predict the same over in a later cycle.
- `MatchPlayer` models the many-to-many relationship between reusable players and matches.
- UUIDs are used for users, players, balls, predictions, and chat messages; PostgreSQL enums preserve role, status, extra type, and bucket constraints.
- Indexes cover match restart state, replay by match/cycle/sequence, current-innings legal-delivery statistics, over traversal, prediction settlement by unresolved over, prediction points by match/user, and chronological chat retrieval.

## Future simulator transaction protocol

The simulator is intentionally not implemented yet. When it is added, each ball commit should use one database transaction:

1. Lock the `Match` row for the active `id` and `cycle` with `SELECT ... FOR UPDATE`.
2. Read `ballSequence`, increment it, and use the returned value for the new `Ball.sequence`. Advance `currentInnings`/`currentOver` in the same transaction when the delivery changes state.
3. Insert the ball with the locked cycle/state and update the match row before committing. The `@@unique([matchId, sequence])` constraint is the final duplicate-sequence guard during retries or unexpected concurrent writers.
4. Prediction submission must lock the same match row, verify that the requested `cycle`, `innings`, and `over` are still open, then insert under the prediction unique constraint. A concurrent duplicate request therefore fails atomically instead of creating two predictions.

On restart, the simulator reads `Match.ballSequence`, `currentInnings`, and `currentOver` rather than relying on process memory. Prediction settlement can query unresolved rows by the settlement indexes, calculate `awardedPoints`, and set `resolvedAt` in a transaction.

## Database workflow

Neon application traffic uses the pooled `DATABASE_URL`. Prisma migrations should use the direct `DATABASE_URL_UNPOOLED`. The checked-in migration is generated from the Prisma schema and should be reviewed/applied on a disposable or feature branch before production. No database connection, migration, reset, or destructive operation is performed as part of this Phase 2 setup.

## Deliberately deferred

The schema anticipates balls, predictions, and chat, but Phase 2 does not add simulator logic, WebSocket handling, prediction endpoints, chat endpoints, AI calls, or authentication UI.
