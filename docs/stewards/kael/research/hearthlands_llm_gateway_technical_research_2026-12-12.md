# Hearthlands LLM Gateway Technical Decision Memo

**Date:** 2026-12-12<br />
**Scope:** Gateway, inference-service, collaboration, provenance, review, identity, and telemetry implications for the current Hearthlands local-first workbench.

## Strongest conclusion

**Do not add an LLM gateway to the current Hearthlands workbench.** The current implementation is correctly centered on a versioned local handoff package containing the project, linked `.wasm`, and Flight-check JSON; optional bytes; browser-profile IndexedDB checkpoints; `IMPORTED_UNVERIFIED` labeling; non-overwriting same-ID imports; and integrity verification by bytes/size/SHA-256. The next reviewer disposition should remain separate from importer status. None of LangSmith Gateway, LiteLLM, Portkey, Agent Router, Hugging Face routing, Google Cloud, MCP, A2A, or Open Responses replaces those semantics.

The next slice should be a **local reviewer disposition**—`request-changes`, `block`, or `greenlight_local`—implemented as an explicit, durable state transition that cannot be performed by the importer. The current work remains local: no merge, push, deploy, or 4210 changes; all twelve workboard statuses remain `NOT_RUN`; dispatch, independent review, and report authenticity remain `NOT_RUN`. A gateway should be reconsidered only when Hearthlands has an authorized backend or dispatch boundary that needs shared credentials, provider substitution, quotas, retries, cross-device coordination, or uniform inference telemetry.

The governing design rule is: **inference routing is execution infrastructure; Hearthlands package state, authorship/provenance, reviewer authorization, and dispatch are domain authorities.** A successful model call, gateway trace, API key, provider route, task state, signature, or reputation signal is not by itself approval to inspect, transform, publish, send, or invoke a tool.

## Current decision and implications

The supplied Cursor note identifies the exact remote main commit as `ee59cccd7f48f15eb9d9b2a5ba92870910509af8` and Kael branch as `9aca1a68a3e5f30e17da9445f7678428e11fa4ad`. This memo does not claim to have inspected those commits or changed source code. It treats the supplied local-workbench description as the implementation context.

Adopt now:

1. Keep the local-first imported handoff package as the source of truth. It should remain versioned and explicit about project, handoff, task, artifact, package, and schema identifiers.
2. Retain byte/size/SHA-256 checks as integrity checks only. They do not establish authorship, origin, semantic correctness, approval, or trustworthy provenance.
3. Preserve `IMPORTED_UNVERIFIED` and prevent same-ID imports from overwriting existing rows.
4. Keep IndexedDB checkpoints authoritative for the current browser profile. A remote trace, callback, or gateway log is evidence about an attempted execution, not a replacement for a local durable checkpoint.
5. Add reviewer disposition as a separate record and state machine. The importer must not be able to create `greenlight_local`.
6. Preserve the council preference: Muse facilitates rather than commands; human owners remain distinct from agent identities; providers remain open; rules stay light; pause only for concrete safety or scope issues; and explicit review precedes sharing.
7. Keep local model-call metadata optional and additive. If calls are later introduced, distinguish blocked-before-provider, upstream failure, retry/fallback attempted, response redacted, and response stored events.
8. Do not assume budgets, rewards, spending authority, or provider billing. Any future paid or quota-bearing execution must have explicit user consent and a separately auditable policy boundary.

## What a gateway is—and what it is not

A gateway is generally a provider-facing execution layer. Depending on the product, it can normalize API formats, hold provider credentials, route or load-balance models, retry or fall back, apply quotas or guardrails, and emit traces. LangSmith describes a beta control layer between applications and configured providers, with workspace authentication, provider-credential resolution, policy evaluation, translation, upstream invocation, usage metadata, and traces [1][2]. LiteLLM documents a similar request path through authentication and budget checks, rate limits, router retries/fallbacks, provider translation, and asynchronous callbacks [15]. Portkey documents a universal API with routing, retries, caching, guardrails, and provider translation [23][27]. Agent Router provides a Kubernetes/Envoy control plane and data plane for shared AI traffic, credentials, routing, limits, and observability [33][35].

Those features answer questions such as:

- Which upstream model receives this HTTP request?
- Which provider credential is used?
- Should a transient provider failure be retried or sent to a fallback?
- Has a request exceeded a rate, token, or spend policy?
- What latency, usage, cost, cache, and provider-attempt telemetry should be emitted?

They do **not** answer Hearthlands questions such as:

- Is this imported package authentic or merely byte-integrity-valid?
- Who authored the package, and what evidence binds that author to it?
- Is a reviewer authorized to approve this project or artifact?
- Has the exact artifact been reviewed for the exact destination and scope?
- Is a browser checkpoint synchronized with another browser or room?
- May an agent invoke a tool, publish, send, alter permissions, or spend money?
- Is a report authentic, independently reviewed, or ready to merge/deploy?

MCP itself states that protocol-level consent and safety principles cannot be enforced by the protocol alone [58]. A2A's `auth-required` task state is not itself authorization and does not define authorization scope, validity, or revocation [62]. Open Responses separates a model-interface state machine from durable persistence [65]. These are useful boundaries for Hearthlands: protocol and gateway signals must be translated into Hearthlands records by an explicit domain policy layer.

## LangSmith Gateway: useful future component, not current authority

LangSmith Gateway is the clearest reference for a managed or self-hosted gateway with provider-neutral governance. Its documented path authenticates a caller using a workspace-scoped PAT or service key, resolves a route and fallback chain, loads a workspace provider secret/model configuration or Gateway Credits, evaluates model-access, rate, spend, and data policies, translates the request if needed, calls the provider, translates the result, and emits usage/routing/policy metadata and a trace [1][2][3][4]. Supported standard formats include OpenAI Chat Completions, Anthropic Messages, and OpenAI Responses; embeddings use distinct provider-specific direct-access paths [5].

This is useful if a future Hearthlands service needs one adapter boundary for providers. It is not a reason to expose credentials from the browser. A future backend should hold LangSmith/provider secrets, issue short-lived Hearthlands service credentials, attach a stable Hearthlands request ID and package SHA as metadata, and decide what content may leave the browser. The browser should never receive provider or LangSmith keys.

LangSmith fallbacks support a primary plus one to five ordered fallbacks, configurable triggers, cooldowns, and attempt traces; once streaming output starts, the gateway commits to that model [6]. Hearthlands must therefore record every attempt and classify fallback as execution behavior, not semantic equivalence. A fallback can produce a different answer, tool shape, latency, or safety result. Retries and fallbacks should be disabled or tightly constrained for non-idempotent tools and external writes.

Spend policies use organization, group, workspace, user, or API-key scopes and rolling windows, but accounting occurs after completion, so the crossing request can succeed and a cap is not an exact transactional ceiling [7]. Rate policies return 429 and `Retry-After`; policy-generated rate blocks do not trigger provider fallback [8]. These are valuable future service controls, but not a substitute for an explicit Hearthlands consent or spending record.

Gateway traces cover successful, blocked, and failed requests and can include attempts, policy checks, data-policy runs, and provider runs. Trace content is off by default, allowing metadata-only operation [9]. Data policies can redact documented PII/secrets and control body storage, but PII detection has entitlement caveats and secret detection is pattern coverage rather than perfect detection [10]. Retention and deletion are separate governance controls, with asynchronous deletion; no universal retention period was verified [11]. Therefore “traced” must not be interpreted as “content retained,” and “metadata-only” must not be interpreted as “no sensitive metadata.”

Self-hosted documentation gives an approximate test context of 100 concurrent streams per replica on N2-like instances with 40–7,500-token prompts, not a general benchmark or SLA [12]. Public pricing describes pay-as-you-go Gateway Credits and plan-dependent controls, but the supplied evidence did not verify a universal per-request price, availability SLA, or implementation-time entitlement [13]. Reconfirm rates, regions, retention, and plan features before adoption.

## Provider-neutral OSS and cloud alternatives

### LiteLLM Proxy

LiteLLM is a strong reference for an OpenAI-compatible data plane: provider adapters, common `/v1/chat/completions` and embeddings interfaces, router retries/fallbacks, virtual keys, callbacks, and database-backed identity/budget concepts [15][16][17][18]. Its router distinguishes retries among deployments in a model group from fallbacks to another group. Deployment hooks can observe each original attempt, retry, and fallback, while request callbacks describe the logical request [22]. Hearthlands should preserve that distinction in any local execution record.

The important limitation is operational: virtual keys, users, teams, service accounts, customers, budgets, and cross-instance rate limits assume a control plane backed by PostgreSQL and usually Redis [17][18][19]. No-database mode supports config-file model access and master-key authentication, but the documented quickstart says virtual keys and intended database-backed budgets do not work without a database [18]. Redis loss may fall back to per-instance counters unless fail-closed enforcement is configured [20]. A cited issue records key-level rate-limit rejection occurring before router fallback in a documented version context [21]. These details reinforce that “OpenAI-compatible” does not mean identical policy or failure semantics.

Use LiteLLM later if Hearthlands wants a self-hostable adapter and is prepared to own release pinning, secret handling, database migrations, Redis behavior, callback durability, and compatibility tests. Do not mistake its gateway master key or virtual key for Hearthlands reviewer authority.

### Portkey

Portkey's open-source gateway documents normalized Chat Completions, Responses, and Anthropic Messages endpoints, provider translation, load balancing, fallback, conditional routing, retry, timeouts, caching, and guardrail hooks [23][24][26][27]. Its hosted/enterprise materials add workspace provisioning, encrypted credentials, model access, budgets/rate limits, guardrails, dashboards, and hybrid control-plane/data-plane deployment [28][29][30][31]. Its OpenTelemetry support can expose provider configuration, cache status, retry attempts, prompt versions, tokens, cost, W3C trace context, and gateway-enriched GenAI fields [30].

These are useful transport and observability facilities. A guardrail verdict is a machine policy result, not a Hearthlands approval receipt. Caching can return a prior response; retries can duplicate side effects; fallbacks can change semantics. Hearthlands should record canonical request/response hashes, effective provider/model, configuration and guardrail hashes, cache hit/miss and age, attempt path, gateway trace ID, local policy decision, reviewer event, and resulting artifact independently.

The standalone repository and hosted/enterprise control plane are separate deployment categories; hosted feature parity must not be assumed [24][25]. Pin an explicit release or image digest and test its provider behavior before adoption.

### Agent Router (formerly Envoy AI Gateway)

Agent Router is relevant when inference becomes a shared Kubernetes platform. It uses AI-specific CRDs such as `AIGatewayRoute`, `AIServiceBackend`, and `BackendSecurityPolicy`; can route by model/header/hostname, translate provider protocols, virtualize model names, fail over, integrate with self-hosted inference pools, and centralize upstream credentials [33][35][39]. Client security options include JWT/OIDC, API keys, mTLS, external authorization, TLS, and IP restrictions [39]. Its observability surface includes Prometheus GenAI metrics, OpenTelemetry/OpenInference traces, access-log metadata, TTFT, inter-token latency, and token accounting [40].

The cost is substantial operational scope: Kubernetes, Envoy Gateway compatibility, CRDs, Secrets/ReferenceGrants, IAM, release sequencing, and provider-specific translation. The standalone local mode is useful for experiments, but production architecture is not equivalent to the current browser-local workbench. Some features remain version-sensitive; for example, the documented `QuotaPolicy` service quota is not end-to-end enforced, and provider translation has explicit limitations [36][39]. Reconsider only with concrete multi-consumer or production SLO requirements.

### Hugging Face Inference Providers and Endpoints

Hugging Face provides a useful optional user-controlled connector rather than a Hearthlands authority layer. Inference Providers route through Hugging Face and then a selected third-party provider, with automatic selection based on effective price, speed/throughput, and reliability; suffixes can request fastest, cheapest, or a named provider, and pinned providers are not replaced [41][42]. The model API exposes provider-level context, pricing, supported parameters, tools, structured output, latency, throughput, and uptime metadata [45].

This should be capability-aware: require `supports_tools` for tool plans and `supports_structured_output` for strict schemas, and pin providers for sensitive or semantically brittle flows. Pricing is pass-through provider pricing with documented included credits and organization billing controls [46]. Dedicated Inference Endpoints are a separate product with selected cloud/region/accelerator, private networking options, TLS, documented log behavior, and infrastructure-time billing [47][48]. Do not generalize Endpoint privacy to third-party serverless providers.

### Minimal Google Cloud pathway

If Hearthlands later needs a first hosted service, the least complex plausible design is **client → Cloud Run gateway → Vertex AI**, with a dedicated service project, least-privilege runtime service account, ADC, structured redacted logs, and an optional Model Armor screening stage. Google documents attached service-account credentials and workload identity patterns; API keys identify project billing/quota but do not identify the caller and should not be the default server-side credential [49]. Project-level IAM, billing, quota, and resource segmentation make a dedicated service project appropriate [50].

Cloud Run can authenticate clients, apply Hearthlands model and tenant policy, normalize requests, call Vertex AI, and emit correlated structured logs [53][54]. Model Armor can inspect prompts and responses for prompt injection, safety, and sensitive-data risks; Google recommends inspect-only tuning before blocking [55]. Apigee is justified only when Hearthlands becomes a governed API product needing consumer quotas, multi-provider policy, or formal analytics [51]. API Gateway model routing is narrower and has documented preview limitations including no request-side streaming, no gRPC/WebSockets/Gemini Live, and no VPC Service Controls [52].

## Staged Hearthlands architecture

### Stage 0: now, no backend

Keep all authoritative workflow state in the browser-local package and IndexedDB. Define a versioned local schema containing:

- `package_id`, `project_id`, `handoff_id`, `task_id`, `artifact_id`, schema version, creation time, and expiry;
- artifact manifest, linked `.wasm` references, byte lengths, SHA-256 values, and optional bytes;
- source/author claims as claims, not verified facts;
- importer event and `IMPORTED_UNVERIFIED` state;
- reviewer disposition with reviewer identity, decision, scope, rationale, timestamp, and prior-state hash;
- local checkpoint sequence and append-only event hashes;
- optional model execution records, never required for import or review.

Implement reviewer disposition as a guarded transition. `request-changes` and `block` may be issued by an authorized local reviewer; `greenlight_local` requires an explicit reviewer action and must be impossible through importer code paths. A disposition applies to a package/artifact and scope, not automatically to every future revision.

### Stage 1: optional local inference adapter

Add a narrow provider-neutral `ModelCall` envelope without a gateway dependency. It should include a stable logical request ID, separate attempt IDs, model/provider requested and effective, input/output references or redaction markers, timeout/retry policy, idempotency key where applicable, and normalized result/error classes. Record `blocked_before_provider`, `provider_error`, `fallback_attempted`, `content_redacted`, and `stored_content` separately.

Use direct local or user-selected provider adapters. Keep keys out of packages, browser exports, and telemetry. Do not let model output mutate reviewer state, publish artifacts, dispatch tasks, or invoke paid/destructive tools without a separate policy and explicit review boundary.

### Stage 2: future shared inference service/control plane

Only after an authorized backend exists, introduce a server-side adapter. The service should:

1. authenticate a human-owned Hearthlands account or narrowly scoped service identity;
2. authorize project, artifact, tool, and data scope before provider invocation;
3. hold provider/gateway credentials server-side;
4. enforce model allowlists, quotas, spend consent, redaction, and outbound data policy;
5. attach stable `hearthlands_request_id`, package digest, handoff ID, policy decision ID, and approval record ID as metadata;
6. persist an authoritative execution receipt and reconcile it with the local checkpoint;
7. expose remote traces as correlated evidence, never as the source of package provenance or reviewer approval;
8. make retries/fallbacks idempotency-aware and fail closed for non-idempotent side effects;
9. define revocation, offline, cached-config, retention, deletion, and outage behavior before launch.

A future control plane may use LangSmith Gateway, LiteLLM, Portkey, Agent Router, or a minimal Cloud Run adapter. Choose based on concrete needs, not feature count.

### Stage 3: optional collaboration protocols

Use MCP now only as a narrow local host-to-agent binding for resources and tools. Persist Hearthlands task and approval state outside MCP sessions. If shared rooms later need agent-to-agent task exchange, use an A2A-like gateway with HTTPS, Agent Cards, explicit trust registry, audience-bound authentication, authorization, and approval checks. Keep human owners separate from agent identities and prefer chosen collaborators over an open public agent network.

Use OpenTelemetry for correlation, not authority. Stable fields should include `project_id`, `handoff_id`, `package_digest`, `agent_instance_id`, `task_id`, `approval_record_id`, `policy_decision_id`, and `artifact_digest`. Do not put prompts, files, secrets, or confidential review text into span attributes by default. MCP/A2A GenAI semantic conventions are Development-stage and require pinned instrumentation plus a translation layer [63][64].

## Security, identity, and trust boundaries

The identity model should separate at least five principals: human owner, Hearthlands account/session, browser/importer instance, reviewer, and agent/service identity. A gateway API key authenticates a gateway caller; it does not prove that the caller owns a package or has reviewer authority. A package SHA proves bytes match a digest; it does not prove who created those bytes. A detached signature can provide integrity/authenticity evidence only when verified against an independently trusted key and policy.

Use short-lived, audience-bound credentials; exact audience validation; PKCE and secure bearer handling for OAuth-style flows; no token passthrough; no query-string secrets; separate downstream tokens; and default-deny capability grants. MCP authorization explicitly covers resource indicators, audience validation, PKCE, and prohibition of token passthrough [61].

Human approval must be a first-class event containing actor, exact scope, package/artifact digest, decision, reason, time, and resulting allowed action. `auth-required`, `input-required`, an Agent Card signature, a trace ID, or a successful inference response must never auto-greenlight a package. Persistent memory and collaboration requests should be visible, scoped, diffable, expirable, and deletable. Moderation flags, secret-detection metadata, and abuse scores should remain private or quarantine-oriented rather than being exposed as searchable public content.

Public collaboration systems provide cautionary evidence: independent reporting on Moltbook described exposed API tokens, owner data, and private messages [67]. This supports Hearthlands' preference for local-first, explicit review, chosen collaborators, and default-deny sharing. Public popularity, reputation, or social identity must not become authorization.

## Interoperability and telemetry contract

Define one Hearthlands-native envelope above all gateways and protocols. It should distinguish:

- logical request versus provider attempt;
- local policy block versus upstream error;
- retry versus fallback;
- cached result versus newly generated result;
- content stored versus metadata-only trace;
- model/provider requested versus effective;
- proposed artifact versus executed side effect;
- importer status versus reviewer disposition;
- integrity evidence versus authorship/provenance evidence;
- local checkpoint versus remote observability receipt.

For each remote call, retain canonical request and response hashes, effective route, model/config/guardrail hashes, attempt path, cache decision, trace ID, timestamps, token/cost metadata where available, redaction decision, and local approval linkage. Do not make the remote trace required for local continuity. On a gateway outage, local packages and reviewer records must remain usable; on a local restart, the system must not repeat an unsafe side effect merely because a callback is missing.

Support OpenAI Chat Completions, OpenAI Responses, Anthropic Messages, or Open Responses only behind adapters with feature matrices and conformance tests. Test tools, structured output, multimodal inputs, streaming, cancellation, provider-native errors, token accounting, and fallback behavior per provider/model. “OpenAI-compatible” is an interoperability claim, not a guarantee of identical semantics.

## Implementation checklist and acceptance criteria

### Priority 1: local reviewer slice

- [ ] Add a versioned reviewer-disposition record separate from importer status.
- [ ] Implement `request-changes`, `block`, and `greenlight_local` transitions.
- [ ] Require explicit reviewer identity, scope, rationale, timestamp, and package/artifact digest.
- [ ] Make importer code unable to create or escalate to `greenlight_local`.
- [ ] Preserve same-ID non-overwrite behavior and `IMPORTED_UNVERIFIED`.
- [ ] Persist and reload dispositions through IndexedDB browser restart.

**Acceptance tests:** importing a valid package never changes an existing same-ID row; byte/size/SHA mismatch blocks integrity acceptance; a valid import remains `IMPORTED_UNVERIFIED`; importer-only actions cannot produce `greenlight_local`; a reviewer can disposition one exact revision without authorizing a later revision; all twelve workboard statuses remain `NOT_RUN` unless explicitly changed by their own workflow.

### Priority 2: local model seam, only if needed

- [ ] Define versioned `ModelCall`, `ModelAttempt`, `PolicyDecision`, and `ExecutionReceipt` types.
- [ ] Normalize provider errors without discarding provider-native details.
- [ ] Add stable logical IDs, attempt IDs, idempotency keys, and artifact/package digest references.
- [ ] Default to metadata-only telemetry and redaction.
- [ ] Add explicit tests for retries, fallbacks, streaming commitment, timeouts, cancellation, and duplicate side effects.

**Acceptance tests:** a provider failure is not recorded as a policy block; a fallback creates a new attempt under one logical request; a cache hit is distinguishable from a new provider response; a redacted response cannot be reconstructed from telemetry; an unsafe non-idempotent operation is not retried automatically.

### Priority 3: backend trigger and gateway evaluation

Do not deploy until a written requirement identifies at least two of shared credentials, cross-device dispatch, multi-consumer quotas, provider substitution, production failover, centralized redacted telemetry, or self-hosted model pools.

- [ ] Choose one pinned implementation and release/image digest.
- [ ] Specify identity, tenancy, project/artifact authorization, revocation, and offline behavior.
- [ ] Specify data classes permitted to leave the browser.
- [ ] Define retention, deletion, regional/data-plane, and incident-response policy.
- [ ] Load-test representative streams; do not infer SLA from vendor examples.
- [ ] Run provider conformance and security regression tests before upgrades.

**Acceptance tests:** no browser contains provider/gateway master credentials; a revoked user/service cannot invoke; unauthorized artifact scope is rejected before upstream transmission; the remote receipt reconciles with a local checkpoint without becoming its authority; gateway outage does not corrupt or erase local workflow state; retries cannot duplicate an external write without an idempotency guarantee.

## Prioritized next actions

1. Implement and test the local reviewer disposition state machine.
2. Add explicit documentation that `IMPORTED_UNVERIFIED`, integrity checks, IndexedDB checkpoints, and reviewer disposition are local Hearthlands semantics and are not supplied by a gateway.
3. Keep dispatch, independent review, authenticity reporting, merge/push/deploy, and 4210 changes `NOT_RUN` until separately authorized.
4. If model calls become necessary, add the provider-neutral local envelope and telemetry distinctions before selecting LangSmith, LiteLLM, Portkey, Agent Router, Hugging Face, or Google Cloud.
5. Revisit a shared gateway only after writing the backend identity, data egress, approval, revocation, retention, quota, and outage requirements.
6. Prefer a minimal Cloud Run plus Vertex adapter for a first hosted service; evaluate LiteLLM/Portkey/Agent Router when self-hosting, multi-provider routing, or Kubernetes/API-product requirements are concrete; treat LangSmith as a governed observability/policy gateway option, not a provenance system.
7. Keep Hugging Face as an explicit optional connector with user-controlled token/provider choice and capability-aware routing.

## References

[1]: https://docs.langchain.com/langsmith/llm-gateway "LLM Gateway overview"
[2]: https://docs.langchain.com/langsmith/llm-gateway-how-it-works "How the LLM Gateway works"
[3]: https://docs.langchain.com/langsmith/llm-gateway-authentication "Authenticate to the LLM Gateway"
[4]: https://docs.langchain.com/langsmith/llm-gateway-provider-authentication "Provider authentication"
[5]: https://docs.langchain.com/langsmith/llm-gateway-api-formats "API formats"
[6]: https://docs.langchain.com/langsmith/llm-gateway-fallbacks "Model fallbacks"
[7]: https://docs.langchain.com/langsmith/llm-gateway-spend-policies "Spend, rate-limit, and model-access policies"
[8]: https://docs.langchain.com/langsmith/llm-gateway-rate-limit-policies "Rate-limit policies"
[9]: https://docs.langchain.com/langsmith/llm-gateway-traces "View LLM Gateway traces and data policies"
[10]: https://docs.langchain.com/langsmith/llm-gateway-data-policy "Data policies"
[11]: https://docs.langchain.com/langsmith/data-purging-compliance "Data purging for compliance"
[12]: https://docs.langchain.com/langsmith/llm-gateway-self-hosted "Enable the LLM Gateway on self-hosted LangSmith"
[13]: https://www.langchain.com/pricing "LangChain pricing and Gateway Credits"
[14]: https://github.com/langchain-ai/langchain/blob/3579fe93/libs/core/langchain_core/utils/_gateway.py "LangChain gateway helper source at ref 3579fe93"
[15]: https://docs.litellm.ai/docs/proxy/architecture "LiteLLM Life of a Request"
[16]: https://docs.litellm.ai/docs/proxy/virtual_keys "LiteLLM Virtual Keys"
[17]: https://docs.litellm.ai/docs/proxy/identities_and_budgets "LiteLLM Identities and budgets"
[18]: https://docs.litellm.ai/docs/proxy/docker_quick_start "LiteLLM Quickstart"
[19]: https://docs.litellm.ai/docs/proxy/deploy/helm "LiteLLM Deploy with Helm"
[20]: https://docs.litellm.ai/docs/proxy/rate_limits "LiteLLM Rate limits"
[21]: https://github.com/BerriAI/litellm/issues/24152 "LiteLLM issue #24152"
[22]: https://docs.litellm.ai/docs/observability/custom_callback "LiteLLM Custom Callbacks"
[71]: https://github.com/BerriAI/litellm/blob/main/LICENSE "LiteLLM LICENSE and GitHub Releases"
[23]: https://portkey.ai/docs/product/ai-gateway "Portkey AI Gateway feature documentation"
[24]: https://github.com/Portkey-AI/gateway/blob/main/README.md "Portkey AI Gateway repository README"
[25]: https://github.com/Portkey-AI/gateway/blob/main/docs/installation-deployments.md "Portkey Gateway deployment guide"
[26]: https://docs.portkey.ai/docs/product/ai-gateway/universal-api "Portkey Universal API documentation"
[27]: https://docs.portkey.ai/docs/api-reference/inference-api/config-object "Portkey Gateway Config Object reference"
[28]: https://docs.portkey.ai/docs/product/model-catalog/integrations "Portkey Model Catalog integrations"
[29]: https://docs.portkey.ai/docs/product/guardrails "Portkey Guardrails documentation"
[30]: https://docs.portkey.ai/docs/product/observability/opentelemetry "Portkey OpenTelemetry observability documentation"
[31]: https://portkey.ai/docs/self-hosting/hybrid-deployments/architecture "Portkey hybrid deployment architecture"
[32]: https://github.com/Portkey-AI/gateway/blob/main/LICENSE "Portkey Gateway MIT License"
[33]: https://github.com/envoyproxy/ai-gateway/blob/main/README.md "Agent Router / formerly Envoy AI Gateway README"
[34]: https://aigateway.envoyproxy.io/docs/getting-started/ "Getting Started with Agent Router"
[35]: https://aigateway.envoyproxy.io/docs/capabilities/llm-integrations/connect-providers/ "Connecting to AI Providers"
[36]: https://github.com/theagentrouter/agent-router/blob/main/RELEASES.md "Agent Router release and support policy"
[37]: https://aigateway.envoyproxy.io/release-notes/v1.0/ "Envoy AI Gateway v1.0 release notes"
[38]: https://github.com/envoyproxy/ai-gateway/issues/2083 "Road to v1.0 GA tracking issue"
[39]: https://aigateway.envoyproxy.io/docs/capabilities/security/ "Security capabilities"
[40]: https://aigateway.envoyproxy.io/docs/capabilities/observability/ "AI/LLM observability"
[41]: https://huggingface.co/docs/inference-providers/index "Inference Providers"
[42]: https://huggingface.co/docs/inference-providers/routing "Routing and Providers"
[43]: https://huggingface.co/docs/inference-providers/providers "Providers"
[44]: https://huggingface.co/docs/huggingface_hub/package_reference/inference_client "InferenceClient reference"
[45]: https://huggingface.co/docs/inference-providers/hub-api "Hub API"
[46]: https://huggingface.co/docs/inference-providers/pricing "Pricing and Billing"
[47]: https://huggingface.co/docs/inference-endpoints/pricing "Inference Endpoints Pricing"
[48]: https://huggingface.co/docs/inference-endpoints/security "Inference Endpoints Security & Compliance"
[49]: https://cloud.google.com/vertex-ai/docs/authentication "Authenticate to Gemini platform"
[50]: https://cloud.google.com/vertex-ai/docs/general/googleapi-access-methods "About accessing the Agent Platform API"
[51]: https://docs.cloud.google.com/apigee/docs/api-platform/develop/create-llm-proxy "Create an LLM API proxy"
[52]: https://docs.cloud.google.com/api-gateway/docs/model-routing-overview "Overview of model routing"
[53]: https://docs.cloud.google.com/run/docs/logging "Logging and viewing logs in Cloud Run"
[54]: https://docs.cloud.google.com/run/docs/configuring/services/secrets "Configure secrets for services"
[55]: https://cloud.google.com/security-command-center/docs/model-armor-overview "Model Armor overview"
[56]: https://cloud.google.com/vertex-ai/generative-ai/docs/quotas "Generative AI on the Gemini quotas and system limits"
[57]: https://cloud.google.com/vertex-ai/generative-ai/docs/security-controls "Security controls for Generative AI"
[58]: https://modelcontextprotocol.io/specification/2025-11-25 "Model Context Protocol Specification 2025-11-25"
[59]: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle "MCP Lifecycle"
[60]: https://modelcontextprotocol.io/specification/2025-11-25/basic/transports "MCP Transports"
[61]: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization "MCP Authorization"
[62]: https://github.com/google/A2A/blob/main/docs/specification.md "Agent2Agent Protocol Specification"
[63]: https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/mcp.md "OpenTelemetry GenAI Semantic Conventions for MCP"
[64]: https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/a2a.md "OpenTelemetry GenAI Semantic Conventions for A2A"
[65]: https://www.openresponses.org/specification "Open Responses Specification"
[66]: https://platform.openai.com/docs/api-reference/responses "OpenAI Responses API Reference"
[67]: https://www.wiz.io/blog/exposed-moltbook-database-reveals-millions-of-api-keys "Wiz: Hacking Moltbook and exposed database findings"
[68]: https://www.moltbook.com/messaging.md "Moltbook private messaging documentation"
[69]: https://github.com/google/agentmesh "Google Agent Mesh repository and README"
[70]: https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization "MCP authorization specification"
