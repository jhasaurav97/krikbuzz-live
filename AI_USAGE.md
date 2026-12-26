# AI Usage Disclosure

Phase 3 was implemented with AI assistance for repository inspection, deterministic engine design, code generation, review, and verification planning.

Human-review points before merge:

- Review Prisma schema semantics and migration SQL against the intended cricket domain.
- Supply Neon connection strings and secrets outside the repository.
- Review password policy, JWT lifetime, rate-limit thresholds, and operational logging for deployment.
- Run migrations against a disposable Neon branch before applying them to any shared environment.
- Add product-specific authorization rules before introducing admin mutations or match data ingestion.
- Review cricket rules and the deterministic delivery distribution before production use.
- The server uses an OpenAI-compatible provider configured with `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_TIMEOUT_MS`; credentials are never sent to the client.
- Moderation failures fail closed with HTTP 503. Abusive messages receive HTTP 422. Provider timeouts, rate limits, and other failures never delay scoring.
- Commentary is persisted/broadcast only when the provider returns a line. No fallback text is labeled as AI commentary.
- Q&A constructs answers from deterministic current-cycle stored data: team scores, overs, run rates, target, player runs, wickets, and top scorer. It does not ask the LLM to calculate or supply facts, and refuses unsupported questions. It is not a substitute for a full statistical query engine.
- Provider calls are intentionally conservative (temperature 0, short outputs, timeout). Safe caching/batching remains a production optimization rather than a completed guarantee.
- Run the WebSocket load test against a real seeded server and inspect p95 latency, sequence gaps, and reconnect behavior.
- Confirm the new JSONB migration on a disposable branch before deployment; it was not executed by this implementation.

No external database was provisioned, no secrets were requested or exposed, and no production data was accessed during implementation.
