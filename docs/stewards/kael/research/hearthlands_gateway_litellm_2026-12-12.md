# LiteLLM Proxy / AI Gateway technical reference

**Research date:** 2026-12-12<br />
**Scope:** Official LiteLLM documentation, repository pages, one official issue, release metadata, and the current license file. This memo treats source pages as the authority for behavior. The repository commit identifiers below are source-page context only; this review did not claim to clone or inspect a local LiteLLM checkout.

## Bottom line

LiteLLM Proxy is a useful reference for a Hearthlands gateway boundary, not a replacement for Hearthlands’ local-first handoff ledger. Its strongest reusable ideas are an OpenAI-compatible request contract, explicit provider/model adapters, router-level retry/fallback, stable request/call identifiers, scoped credentials, and post-request observability. Its key architectural assumption is a service with a database and usually Redis: virtual-key validation, spend, teams, budgets, and shared rate limits are control-plane/stateful features. A single-process, local-first Hearthlands installation can borrow the contract and failure semantics, but should not claim multi-tenant budgets or cross-device enforcement without durable shared state.

## 1. Data plane and control plane

The documented request path is: client (OpenAI SDK, LangChain, or curl) → LiteLLM gateway → credential/budget checks → rate limiting → router load balancing/retries/fallbacks → provider translation → upstream provider. The gateway returns the provider result in an OpenAI-shaped format. Key validation is cache-first (Redis or in-memory), with a database lookup on cache miss. Spend logging, rate-limit accounting, and logging callbacks run asynchronously after the response, so the database is not normally on the synchronous completion path. [1]

The current repository source page exposes separate modules for chat endpoints, common request processing, callback lifecycle, config synchronization, credential hydration/encryption, route registration, and proxy state. It also includes explicit config-sync and cache-invalidation subscribers. That is consistent with a control plane that manages models/credentials/config and a data plane that handles completions, but the source page is used here only as a code-landmark reference, not as a claim of locally inspected code. [6]

The Helm documentation describes both a monolith and separate gateway/backend/UI services. It also documents a migration job with data-plane versus control-plane modes, shared PostgreSQL, shared Redis, and per-component secrets. The separate mode is therefore an operational deployment topology, not merely a logical diagram. [5]

**Hearthlands:** Useful now: keep a narrow, provider-neutral data-plane interface and a separate review/control surface in the local app. Backend-only: shared team state, central config propagation, and cross-instance counters require a durable service boundary.

## 2. OpenAI-compatible endpoints and provider adapters

The official provider catalog says providers are called through one OpenAI-format API, with provider/model names expressed as `<prefix>/<model-name>` in the SDK and gateway. The catalog includes hosted providers such as OpenAI, Anthropic, Google/Vertex, Azure, Bedrock, Mistral, xAI, Groq, and self-hosted/local endpoints such as Ollama, vLLM, LM Studio, Llamafile, and custom servers. [8]

The quickstart gives a verifiable `POST /v1/chat/completions` example with `Authorization: Bearer <virtual-key>` and a JSON body containing `model` and `messages`. It also shows OpenAI Python and JavaScript clients pointed at the gateway base URL. [4] The architecture page explicitly names `/chat/completions` and `/embeddings`; the gateway docs and release notes show a broader evolving surface, so Hearthlands should implement only the subset it can preserve and review reliably rather than mirror every endpoint. [1] [7]

Provider adapters translate common request fields to provider-native formats and map responses/errors back. The architecture page documents image URL handling as an example: if a provider cannot accept URLs, LiteLLM may download and convert images to base64, with a configurable per-download limit and an in-memory cache. This demonstrates that adapters can have side effects and resource limits beyond simple field renaming. [1]

**Hearthlands:** Useful now: define a stable internal `ModelCall` envelope with provider/model, messages or task input, timeout, attempt number, and normalized result/error. Preserve the original provider error and the normalized public error. Backend-only: broad provider coverage, credential vaulting, and a gateway-compatible public API.

## 3. Routing, retries, fallbacks, and failure boundaries

LiteLLM’s documented router sequence is: fallback wrapper first, retry wrapper second, provider call last. Retries stay within a model group (multiple deployments sharing one model name); fallbacks move to another configured model group. [1] The router source page shows configurable `num_retries`, `max_fallbacks`, fallback lists, timeout, routing strategy, per-model success/failure counters, and fallback-depth metadata. [7]

This layering matters: failures raised inside the provider/router path can participate in retry/fallback, while checks performed earlier in proxy middleware may terminate the request before routing. The official issue #24152 reports exactly this boundary for key-level per-model RPM/TPM limits: the middleware returns 429 and the configured fallback is not attempted. The issue was closed as “not planned” on 2026-11-01; treat it as a documented limitation of the cited version/behavior, not as proof that every current release behaves identically. [9]

LiteLLM has per-deployment hooks distinct from logical request callbacks. The callback documentation says deployment hooks fire once for every actual attempt, including retries and fallbacks, while request-level success/failure hooks are intended to fire once per logical request. [10] This distinction is valuable for Hearthlands audit records: one handoff should have one logical outcome plus an attempt ledger.

**Hearthlands:** Useful now: model retries as bounded attempts with an explicit retry budget; distinguish retry-in-same-route from fallback-to-alternate-route; never silently retry a side-effecting tool/action; record why an attempt was skipped or rejected. Useful now: keep preflight policy/budget failures outside provider fallback unless the policy explicitly allows alternate execution. Backend-only: health/cooldown state shared across multiple gateway instances.

## 4. Virtual keys, teams, budgets, rate limits, and multi-tenancy

Virtual keys are proxy credentials created through management APIs such as `/key/generate`. The official setup requires PostgreSQL, `DATABASE_URL`, and a master key; spend is tracked per key and, when linked, per user and team. [2] The quickstart says a key can carry model access, budget, and rate limits and that the key is shown only once. [4]

The identity model distinguishes internal users, teams, team members, organizations, customers/end users, virtual keys, service accounts, and proxy admins. A customer ID in a request is for attribution/budgeting and does not become the authenticated internal user. Service accounts are team-owned keys with no personal owner, intended for production workloads that should not depend on an employee lifecycle. [3] [11]

Budget semantics are conjunctive: every applicable hard cap must pass. A team-scoped request may involve key, team, member, organization, and optionally personal caps; increasing one allowance does not bypass another. In the open-source tenancy documentation, teams/users/keys/service accounts/customers are available, while organizations and projects require Enterprise. [3] [11]

Rate limits include RPM, TPM, max parallel requests, and per-model limits on keys/teams. The documented multi-instance implementation shares counters through Redis. If Redis is unavailable, the default behavior is per-instance in-memory enforcement, which can multiply the effective limit across N instances. `fail_closed_rate_limit_enforcement: true` instead rejects requests with 503 when counters cannot be verified; already-admitted requests remain best-effort for post-request accounting. [12]

**Hearthlands:** Useful now: represent actor, workspace/party, and capability scope explicitly; make budgets/quotas visible policy decisions, not hidden side effects. Useful now: service-account-like machine identity for unattended local jobs, but bind it to a local device or encrypted profile. Backend-only: authoritative virtual-key revocation, team/org hierarchy, shared quota enforcement, and cross-device tenancy.

## 5. Logging, callbacks, and reviewability

LiteLLM supports pre-call, post-call, success, and failure callbacks, plus proxy-only hooks that can modify requests before dispatch or responses before return. The documented per-attempt deployment hooks provide a precise signal for each retry/fallback attempt. Callback payloads can include model, messages, calculated response cost, cache-hit state, and custom metadata. [10]

Production guidance recommends alerting for provider exceptions, slow/hanging requests, budget crossings, database exceptions, and outages. It recommends batching spend writes, bounding database connections, disabling error-log writes to the database under sustained provider errors, setting request timeouts, emitting structured logs, and keeping prompt/message storage off for sensitive workloads unless deliberately required. [13]

The post-response asynchronous design improves latency but creates a continuity caveat: a response can reach the caller before spend/logging persistence completes. For Hearthlands handoff continuity, the user-visible review record must not depend only on an asynchronous callback. Persist the minimal handoff decision, attempt outcome, and artifact reference before declaring a side effect complete; optional telemetry can remain asynchronous.

**Hearthlands:** Useful now: a callback-like event stream for local audit/review, with redaction and explicit “logical request” versus “attempt” events. Useful now: retain prompt/tool payloads only when the review policy allows it. Backend-only: external analytics, centralized alerting, and fleet-wide log correlation.

## 6. Persistence, deploy modes, secrets, and license

The database-backed proxy uses PostgreSQL for keys, teams, spend, and management state; Redis is used for cache/rate-limit coordination and, in production guidance, high-throughput spend buffering/config synchronization. A no-database mode exists for config-file model access and master-key authentication, but the official quickstart states that virtual keys and database-backed budget enforcement do not work without a database; `max_budget` will not be enforced as intended. [4]

The Docker quickstart generates `LITELLM_MASTER_KEY` and `LITELLM_SALT_KEY`. The master key authorizes management APIs and serves as the Admin UI password. The salt key encrypts provider credentials stored through the UI, has no in-place rotation, and changing it makes existing stored credentials unreadable until re-entered. Provider keys can instead remain in environment variables and be referenced from config. [4]

Helm requires Kubernetes 1.25+ and Helm 3.8+, private PostgreSQL and Redis, Kubernetes Secrets for master key, database writer credentials, Redis password, salt key, and provider credentials. It supports monolith and separate gateway/backend/UI modes, HPA/KEDA, migration jobs, connection pools, and immutable image digests. [5] Production guidance recommends disabling automatic `.env` loading, pinning/verifying images, keeping provider egress controlled, and using one worker per Kubernetes pod as a starting point. [13]

The fetched repository license file states that content outside `litellm/enterprise/` is MIT-licensed, while the enterprise directory, if present, is governed by its own license. The same file includes the standard MIT warranty/disclaimer. This is a source-level license statement, not legal advice; check the exact release artifacts and enterprise directory before redistribution. [14]

The fetched GitHub releases page displayed `v1.113.0` as “Latest,” with signed commit `b9004d743bf0c20355f864104bae2796ebd491c1`, and listed `1.108.28 (LTS)` in the release index. Release notes included deployment fixes, rate-limiter features, logging/Prometheus fixes, and action-required endpoint changes. This is release-page context captured on the research date, not a claim that a local repository was inspected or that the page cannot change later. [15]

## Hearthlands design mapping

### Useful now, even local-first

1. **Stable gateway contract:** expose a small OpenAI-shaped adapter or an internal equivalent, but keep Hearthlands’ task/handoff schema authoritative.
2. **Attempt ledger:** one logical request ID, multiple attempt IDs, route/model, timestamps, timeout, normalized error, retry/fallback reason, and final disposition.
3. **Explicit policy gate:** check authorization, review requirement, budget/consent, and side-effect status before provider calls; do not rely on post-call logging to reconstruct decisions.
4. **Failure taxonomy:** separate provider timeout/5xx/429, local policy rejection, credential failure, malformed request, and persistence failure. Make retryability explicit.
5. **Redaction-aware events:** store hashes/metadata by default; retain content only under a review-approved policy.
6. **Graceful handoff:** if connectivity or a provider fails, produce a durable pending/needs-review record that another local session can resume without repeating unsafe work.

### Only with a backend or shared durable service

1. Virtual-key issuance/revocation with authoritative online checks.
2. Cross-device user/team/org membership and delegated administration.
3. Fleet-wide RPM/TPM/max-parallel enforcement and fail-closed Redis coordination.
4. Central spend accounting, monthly budgets, customer caps, and auditable admin changes.
5. Shared model/credential/config updates converging across gateway replicas.
6. Centralized callbacks, alerts, metrics, retention, and backup/restore guarantees.

### Review constraints to preserve

LiteLLM’s asynchronous spend/logging path is acceptable for observability but not sufficient as the source of truth for Hearthlands continuity. Treat external model output as untrusted until the local review gate accepts it. Treat a retried or fallback call as a new external attempt with cost and privacy implications. Treat a completed network response as distinct from a completed Hearthlands action: action completion requires a durable artifact/reference and an idempotency key, not merely a 200 response.

## References

[1]: https://docs.litellm.ai/docs/proxy/architecture "LiteLLM Life of a Request"
[2]: https://docs.litellm.ai/docs/proxy/virtual_keys "LiteLLM Virtual Keys"
[3]: https://docs.litellm.ai/docs/proxy/identities_and_budgets "LiteLLM Identities and budgets"
[4]: https://docs.litellm.ai/docs/proxy/docker_quick_start "LiteLLM Quickstart"
[5]: https://docs.litellm.ai/docs/proxy/deploy/helm "LiteLLM Deploy with Helm"
[6]: https://github.com/BerriAI/litellm/blob/main/litellm/proxy/proxy_server.py "LiteLLM proxy_server.py source page"
[7]: https://github.com/BerriAI/litellm/blob/e285e2b9/litellm/router.py "LiteLLM router.py source page at commit context e285e2b9"
[8]: https://docs.litellm.ai/docs/providers "LiteLLM AI Providers"
[9]: https://github.com/BerriAI/litellm/issues/24152 "LiteLLM issue #24152: key-level rate limits do not trigger fallbacks"
[10]: https://docs.litellm.ai/docs/observability/custom_callback "LiteLLM Custom Callbacks"
[11]: https://docs.litellm.ai/docs/proxy/multi_tenant_architecture "LiteLLM Identities and tenancy"
[12]: https://docs.litellm.ai/docs/proxy/rate_limits "LiteLLM Rate limits"
[13]: https://docs.litellm.ai/docs/proxy/prod "LiteLLM Production Best Practices"
[14]: https://github.com/BerriAI/litellm/blob/main/LICENSE "LiteLLM LICENSE"
[15]: https://github.com/BerriAI/litellm/releases "LiteLLM GitHub Releases"
