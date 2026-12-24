# Krikbuzz Live

AI-powered real-time cricket match centre with live scoring, predictions and fan engagement.

## Phase 1

Phase 1 establishes the npm workspace, React/Vite client, Express/TypeScript server, shared development tooling, environment validation, and the health endpoint. Business features, authentication, persistence, simulation, AI, and WebSocket handlers are intentionally out of scope.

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

## Verification

```bash
npm run lint
npm run type-check
npm run build
```
