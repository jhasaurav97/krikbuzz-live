# AI Usage Disclosure

Phase 3 was implemented with AI assistance for repository inspection, deterministic engine design, code generation, review, and verification planning.

The final frontend phase used AI assistance for responsive match-centre composition and client contract wiring. Smart Catch-Up is deterministic client logic over recovered persisted deliveries and does not consume AI credits. The Match AI UI calls the existing grounded `/api/matches/:id/ask` endpoint and displays provider-unavailable/error responses rather than inventing an answer.

Human-review points before merge:

- Review Prisma schema semantics and migration SQL against the intended cricket domain.
- Supply Neon connection strings and secrets outside the repository.
- Review password policy, JWT lifetime, rate-limit thresholds, and operational logging for deployment.
- Run migrations against a disposable Neon branch before applying them to any shared environment.
- Add product-specific authorization rules before introducing admin mutations or match data ingestion.
- Review cricket rules and the deterministic delivery distribution before production use.
- The server uses an OpenAI-compatible provider configured with `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_TIMEOUT_MS`; credentials are never sent to the client.
- Moderation failures fail closed with HTTP 503. Abusive messages receive HTTP 422. Provider timeouts, rate limits, and other failures never delay scoring.
- Commentary is cached by delivery facts, concurrent duplicate requests are coalesced, and background generation is bounded to one request at a time. If the provider is unavailable, the persisted/broadcast line is explicitly labeled `Deterministic fallback:` and never presented as AI-generated.
- Q&A constructs answers from deterministic current-cycle stored data: team scores, overs, run rates, target, player runs, wickets, and top scorer. It does not ask the LLM to calculate or supply facts, and refuses unsupported questions. It is not a substitute for a full statistical query engine.

## Current Gemini free-tier limitations

Google evaluates Gemini limits per project and model across requests per minute (RPM), input tokens per minute (TPM), and requests per day (RPD); the active values can change and must be checked in AI Studio. Free-tier requests and tokens are free, but access is limited to eligible models and capacity is not guaranteed. A 429 `RESOURCE_EXHAUSTED` response can therefore occur even when the application has made few requests. This application uses a two-request provider queue, prioritizes moderation, serializes background commentary, coalesces identical deliveries, applies bounded backoff after 429 responses, and fails closed for chat moderation. See the [official rate-limit documentation](https://ai.google.dev/gemini-api/docs/rate-limits) and [pricing/free-tier documentation](https://ai.google.dev/gemini-api/docs/pricing) for the live project-specific limits.

- Provider calls are intentionally conservative (temperature 0, short outputs, timeout); commentary caching and request coalescing are implemented in-process for this single server instance.
- Run the WebSocket load test against a real seeded server and inspect p95 latency, sequence gaps, and reconnect behavior.
- Confirm the new JSONB migration on a disposable branch before deployment; it was not executed by this implementation.

No external database was provisioned, no secrets were requested or exposed, and no production data was accessed during implementation.
