# Krikbuzz Live

AI-powered real-time cricket match centre with live scoring, predictions and fan engagement.

## Phase 2

Phase 2 adds the PostgreSQL/Prisma data model, password-based authentication, JWT bearer middleware, protected match listing, centralized errors, rate limiting, and automated tests. The simulator, WebSocket hub, predictions, chat, and AI features remain intentionally out of scope.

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

The seed uses upserts, requires an admin password of at least 12 characters, always creates/updates the configured account as `ADMIN`, and ensures the permanent `demo` match exists. Public signup always creates `FAN` users.

## Verification

```bash
npm run lint
npm run type-check
npm run build
npm test
```
