# LangSmith LLM Gateway: verified findings and Hearthlands implications

**Research date:** 2026-12-12<br />
**Primary subject:** LangSmith LLM Gateway<br />
**Scope:** Current official LangChain/LangSmith documentation and an official LangChain source file. The gateway is explicitly documented as **beta**, so behavior and pricing may change before GA.

## What the gateway is

The LLM Gateway is a control/proxy layer between an application or agent and model providers configured for a LangSmith workspace. It is not merely a tracing switch. A standard request is authenticated and authorized, routed from endpoint plus model ID (including configured fallbacks), resolved to an upstream credential, checked against spend/rate/model-access/data policies, translated if the client format differs from the provider’s native format, sent upstream, translated back, and returned with usage/cost/routing/policy metadata plus a LangSmith trace. Direct model access keeps the provider-native format but still authenticates, resolves credentials, evaluates policies, and traces the call. [1]

The docs describe three standard request/response protocols: OpenAI Chat Completions, Anthropic Messages, and OpenAI Responses. The endpoint format and provider are independent; for example, a Chat Completions request can target Anthropic and be translated. Embeddings are a separate provider-specific direct-access path for OpenAI, Azure Foundry, and Gemini Enterprise Agent Platform (Vertex AI). Translation can reject fields that cannot be represented; direct model access is the documented choice when native provider behavior is required. [2]

Provider selection is encoded in model IDs. A provider-prefixed ID such as `openai/<model>` or `anthropic/<model>` uses the corresponding workspace provider secret; `custom/<name>` uses a saved model configuration; and hosted slugs such as `moonshotai/kimi-k3` use Gateway Credits. `GET /v1/models` returns the model IDs visible to the calling workspace, omitting providers without configured keys and models blocked by model-access policy. [2] [3]

## Request path, authentication, and credential handling

There are two credential hops. The client sends a workspace-scoped LangSmith API key (`lsv2_pt_...` personal access token or `lsv2_sk_...` service key), never a provider key. The gateway then uses a provider key held by LangSmith as a workspace secret, a saved model configuration secret, Gateway Credits, or (for Claude Code’s documented subscription flow) the user’s subscription credential. Provider credentials are therefore not copied into application code. [4] [5]

A gateway-calling key needs `gateway:invoke` and `workspaces:read` in its workspace. Organization-scoped keys are not supported for gateway requests. The key can be sent as `Authorization: Bearer`, `X-Api-Key`, or `X-Goog-Api-Key`, matching the client’s convention. LangChain/Deep Agents support `LANGSMITH_GATEWAY`; `LANGSMITH_GATEWAY_API_KEY` overrides the normal `LANGSMITH_API_KEY` when needed. [4]

The official LangChain helper source at ref `3579fe93` documents the client-side precedence rule: explicit `base_url` wins over provider base-URL environment variables, which win over the LangSmith gateway setting; an explicit API key wins, while gateway-derived URLs prefer `LANGSMITH_GATEWAY_API_KEY` and then `LANGSMITH_API_KEY`, and non-gateway URLs prefer the provider key. The file labels these helpers private and unstable. This commit/ref is context for the source page, not a claim about inspecting an entire repository or a particular Hearthlands commit. [6]

“Virtual keys” is not the terminology used by the current gateway docs reviewed here. The documented equivalents are personal access tokens and service keys, with spend attribution and policies scoped to a key, user, workspace, group, organization, or custom `X-Gateway-*` header. Do not describe a separate virtual-key product unless a future official source names one.

## Routing, fallback, budgets, limits, and caching

Fallback chains are configured once in LangSmith and apply to requests using the primary model ID in that workspace. A chain has one primary and one to five ordered fallbacks, configurable trigger status codes, an optional time-to-first-output timeout, and optional model cooldown. Defaults include common overload, server, rate-limit, and timeout statuses such as 408, 429, 500, and 503. Each attempt receives the original request. The gateway does not shorten the conversation for a smaller fallback context window. Once a stream has begun emitting output, it commits to that model and does not fall back if the stream later fails. All attempts appear under one gateway trace. [7]

Spend policies are caps over hourly, daily, weekly, or monthly windows at organization, user group, workspace, user, or API-key scope. The request that crosses a cap can still succeed because cost is recorded after completion; later requests are blocked with HTTP 402, so the cap is not a strict per-request transactional ceiling. Rate policies limit requests or tokens in minute/hour rolling windows and block in real time with HTTP 429 and `Retry-After`; a policy-generated 429 does not trigger a provider fallback because the provider was never called. Model-access policies allow or deny providers/models at the same scopes and return HTTP 403 when blocked. [8] [9] [10]

The documented caching is provider prompt caching behavior, not a general gateway response cache. OpenAI caching is controlled by OpenAI fields; Anthropic caching uses `cache_control` in Messages format or gateway-supported cache fields in Chat Completions/Responses, with documented limitations on lifetime/breakpoint propagation. The sources reviewed do not document a gateway-wide semantic/result cache, IndexedDB cache, or cache-consistency protocol. [2]

## Tracing, observability, and data handling

Every gateway request, including blocked or failed requests, produces one LangSmith trace rooted at `gateway.request`; attempts, policy checks, data-policy runs, and provider LLM runs appear beneath it. Metadata includes outcome, served model, upstream status, API-key ID, user ID where applicable, token usage, latency, cost, credential source, and policy outcomes. The gateway sets gateway-specific metadata itself, so clients cannot override it through request headers. Gateway monitoring exposes request volume, latency, errors, cost, and tokens, but the Monitoring/Usage/Alerts tabs require Plus or Enterprise permissions. [11] [12]

Trace request/response content is off by default. Metadata-only gateway traces still record operational information and are not billed against the LangSmith trace quota; enabling “Store trace content” through a data policy makes content logging apply to matching requests and counts a content-logged request once toward trace volume regardless of fallback attempts. Data policies can redact documented PII and secrets before upstream transmission, restore placeholders in successful responses, and independently control trace-content storage. PII detection has a separate entitlement; secrets redaction is documented as pattern-based coverage for common tokens/credentials, not a guarantee of perfect detection. [13]

Retention is a LangSmith data-governance concern, not an IndexedDB guarantee. Official retention docs describe base/extended trace retention, Enterprise/workspace controls, and trace deletion APIs; retention changes apply to new traces and deletion is asynchronous, with most deletes hardened within about six hours or sooner. The gateway docs do not establish a single universal retention period for all plans/hosting modes. [14]

## Hosting, availability, latency, pricing, and security boundaries

The gateway is documented on LangSmith Cloud in every LangSmith region, BYOC inside the customer data plane/VPC, and self-hosted LangSmith. The formats, model IDs, policies, and tracing model are intended to be the same, while hostname/path differ. Regional keys are not interchangeable. BYOC data-plane endpoints are private by default and need private connectivity. [1]

Self-hosted uses the `agent-gateway` service enabled through the Helm chart. The documented minimum is Helm chart 0.17.1 (LangSmith 0.17.30); the service needs Postgres, Redis, and network access to LangSmith pods. The docs report an implementation test of approximately 100 concurrent streams per replica on N2-like instances with roughly 40–7,500-token prompts, but this is not a general SaaS latency/SLA benchmark. The same page warns that directly exposing port 8083 can bypass frontend TLS/auth/rate-limit controls; the intended external route is the frontend `/gateway/` path. Custom provider URLs are subject to SSRF protection and egress-policy considerations. [15]

The public pricing page lists the LLM Gateway as pay-as-you-go model usage via Gateway Credits on Developer and Plus, with gateway controls included on Plus; Enterprise is custom-priced and offers advanced hosting/security options. Gateway Credits are currently documented as available on paid non-Enterprise plans and consume LangChain Standard Units based on token usage. The sources reviewed do not provide a universal gateway per-request price, latency guarantee, or availability SLA. [3] [16]

## Concrete Hearthlands lessons

### Adopt now in the local-first workflow

1. **Keep the import contract independent of gateway infrastructure.** Preserve the local imported handoff package, byte/SHA integrity checks, `IMPORTED_UNVERIFIED`, IndexedDB checkpoints per browser, and a local reviewer disposition distinct from importer status. A gateway can govern model calls, but it does not validate Hearthlands package bytes, establish provenance, or replace the importer/reviewer state machine.
2. **Use gateway concepts as future-compatible vocabulary, not as current dependencies.** If Hearthlands later calls an LLM, model a request envelope with provider/model ID, request ID, attempt records, policy outcome, and usage metadata. Keep these additive and optional so current no-backend operation remains intact.
3. **Mirror the useful safety distinctions locally.** Record “blocked before provider,” “upstream/provider error,” “fallback attempted,” and “content stored/redacted” as separate local event types if LLM calls are ever added. Do not collapse an importer’s `IMPORTED_UNVERIFIED` state into an LLM gateway success or trace state.
4. **Keep integrity claims narrow.** A gateway trace or policy record could attest to what a shared service observed, but it would not prove the original package was authentic. Continue to claim only byte/SHA integrity unless Hearthlands adds a separately designed signature/provenance system.
5. **Design browser checkpoints for offline replay.** IndexedDB remains the source of truth for local checkpointing. Gateway traces are remote observability records and should never be treated as the authoritative checkpoint store for a browser-local workflow.

### Requires a future shared service

A shared gateway deployment would be appropriate only after Hearthlands has an authorized backend/dispatch boundary. That service would need to hold provider credentials, issue workspace/service credentials, enforce quotas and model allowlists, coordinate retries/fallbacks, redact content if desired, and send traces to a shared observability workspace. It would also need explicit tenant/identity mapping, retention/deletion policy, and reconciliation between remote attempts and local browser checkpoints. None of those responsibilities exists in the current “no shared backend/dispatch” design.

If adopted later, start with a narrow server-side adapter rather than exposing provider or LangSmith keys to browsers. Use a stable Hearthlands request ID and package SHA as metadata, but treat remote traces as audit/diagnostic evidence, not as proof that a package was reviewed or accepted. Use service keys only for deliberately shared agents; use personal keys when user attribution is required. Apply model-access, spend, and rate policies to avoid turning retries into uncontrolled spend.

### Do not infer from a gateway

Do not infer that LangSmith Gateway provides Hearthlands package authentication, signature verification, reviewer authority, durable workflow state, cross-browser synchronization, offline operation, or a shared dispatch plane. Do not infer that “traced” means content was retained: content is off by default and metadata-only traces still exist. Do not infer that a budget cap is exact at the crossing request, that fallback removes latency, that fallback preserves semantics across providers, or that provider prompt caching is a gateway-wide cache. Do not infer a benchmark or SLA from the self-hosted concurrency example. Finally, do not conflate gateway traces/Engine policy triage with LangSmith’s broader tracing, evaluation, datasets, or annotation products; those adjacent products may be useful later, but the gateway-specific facts above are the ones verified here.

## Primary sources

[1] [LLM Gateway overview](https://docs.langchain.com/langsmith/llm-gateway) — beta status, control-layer role, formats, provider credentials, fallbacks/policies, tracing.

[2] [API formats](https://docs.langchain.com/langsmith/llm-gateway-api-formats) — Chat Completions, Messages, Responses, translation, model IDs, prompt-caching behavior, `/v1/models`.

[3] [Gateway Credits](https://docs.langchain.com/langsmith/llm-gateway-credits) — hosted models, paid-plan availability, LSU billing, spend-policy applicability.

[4] [Authenticate to the LLM Gateway](https://docs.langchain.com/langsmith/llm-gateway-authentication) — PAT/service keys, required permissions, headers, workspace scope, environment variables.

[5] [Provider authentication](https://docs.langchain.com/langsmith/llm-gateway-provider-authentication) — workspace secrets, credential sources, billing owner, provider secret handling.

[6] [LangChain gateway helper source at ref 3579fe93](https://github.com/langchain-ai/langchain/blob/3579fe93/libs/core/langchain_core/utils/_gateway.py) — private SDK environment/base-URL/API-key precedence; ref is included as source context only.

[7] [Model fallbacks](https://docs.langchain.com/langsmith/llm-gateway-fallbacks) — chain structure, triggers, cooldowns, streaming commitment, attempt traces.

[8] [Spend policies](https://docs.langchain.com/langsmith/llm-gateway-spend-policies) — scopes, time windows, HTTP 402 behavior, post-request accounting.

[9] [Rate-limit policies](https://docs.langchain.com/langsmith/llm-gateway-rate-limit-policies) — request/token windows, HTTP 429, `Retry-After`, no fallback for policy blocks.

[10] [Model-access policies](https://docs.langchain.com/langsmith/llm-gateway-model-access-policies) — provider/model allowlists and scopes.

[11] [View LLM Gateway traces](https://docs.langchain.com/langsmith/llm-gateway-traces) — trace tree, metadata, content defaults, visibility.

[12] [Monitor LLM Gateway activity](https://docs.langchain.com/langsmith/llm-gateway-monitoring) — usage, latency/error/cost/token monitoring and plan/permission requirements.

[13] [Data policies](https://docs.langchain.com/langsmith/llm-gateway-data-policy) — redaction and trace-content controls.

[14] [Data purging for compliance](https://docs.langchain.com/langsmith/data-purging-compliance) — retention tiers, deletion behavior, timing.

[15] [Enable the LLM Gateway on self-hosted LangSmith](https://docs.langchain.com/langsmith/llm-gateway-self-hosted) — Helm deployment, dependencies, concurrency test context, routing/security notes.

[16] [LangChain pricing](https://www.langchain.com/pricing) — public plan positioning and Gateway Credits/control availability.
