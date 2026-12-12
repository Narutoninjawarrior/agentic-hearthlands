# Portkey AI Gateway: technical findings for Hearthlands

**Research date:** 2026-12-12 (UTC-08:00)<br />
**Scope:** Open-source gateway versus hosted/control-plane behavior; protocol compatibility; routing and reliability; caching; keys, guardrails, limits; observability; self-hosting; security, data handling, license; and implications for local-first Hearthlands handoffs and trustworthy review.

## Bottom line

Portkey is best understood as two layers rather than one equivalent product. The runnable open-source gateway is a local HTTP gateway that can normalize provider APIs and execute request-time behaviors such as provider selection, retries, fallbacks, load balancing, caching, timeouts, and configured guardrail hooks. Portkey Cloud and enterprise deployments add a managed control plane for organization/workspace administration, credential and model provisioning, dashboard analytics, and hosted log/observability workflows. Portkey’s own deployment guide explicitly separates “Managed Deployment,” “Local Deployment,” and “Enterprise Deployment,” while its README calls the enterprise 2.0 line a pre-release at the repository snapshot used here. [1] [2]

That distinction matters for Hearthlands. A gateway can provide useful transport telemetry and policy enforcement, but a gateway log is not by itself approval evidence, a signed provenance record, or proof that a human reviewed an agent handoff. Hearthlands should keep its local handoff envelope, authorization decision, review record, and immutable event chain as the source of truth, and treat gateway telemetry as one correlated observation stream.

## What the open-source gateway actually exposes

The repository documents a local start path (`npx @portkey-ai/gateway`) and a local endpoint at `http://localhost:8787/v1`, with a local console for logs. It also documents Node, Bun, Docker, Docker Compose, Cloudflare Workers, and other deployment paths. The deployment file describes the same gateway as the managed service’s runtime, but does not establish that every hosted control-plane feature is present in a standalone process. [2] [3]

The README describes an OpenAI-compatible client path and provider selection through a `provider` option or provider-qualified model names. The official Universal API documentation is more explicit about the supported wire formats: OpenAI Chat Completions (`POST /v1/chat/completions`), OpenAI Responses (`POST /v1/responses`), and Anthropic Messages (`POST /v1/messages`). It says Portkey translates among these formats and shows OpenAI and Anthropic SDKs pointed at Portkey. This is compatibility at the gateway API and translation layer; it does not imply perfect feature equivalence for every provider-specific parameter, streaming mode, tool schema, media endpoint, or model behavior. Those cases must be tested per provider/model. [4]

The gateway documentation also advertises multimodal, audio, image, rerank, and other provider paths, plus an experimental gRPC path in the hosted docs. The safe engineering interpretation is “supported endpoints and adapters vary by release and provider,” not “all providers implement one identical semantic contract.” A Hearthlands adapter should preserve the original provider request/response and record any translation or parameter dropping.

## Routing, retries, fallbacks, and caching

Portkey configs support strategy modes named `single`, `loadbalance`, `fallback`, and `conditional`. The config schema includes targets, status-code conditions, request timeouts, retry attempts, retry-trigger status codes, and an option to honor provider `Retry-After` headers. The same schema supports simple or semantic cache modes and a maximum cache age. [5]

The README gives concrete examples for automatic retries, exponential backoff, fallback to another provider/model, weighted load balancing, and timeouts. These are request reliability mechanisms, not workflow-level guarantees. A retry can duplicate a non-idempotent upstream side effect; a fallback can change model/provider semantics; and a cache hit can return an earlier model response. Hearthlands should therefore classify each handoff operation as read-only/idempotent or side-effecting, attach an operation identity, and require an explicit policy for whether retry, fallback, and caching are legal.

Caching is especially important for reviewability. A cache hit may avoid a provider call, so gateway telemetry must distinguish `cache_hit`, `cache_miss`, and the cache key/policy version. Hearthlands should include the effective model/provider, config hash, cache mode, cache age, and response hash in its own event record. Do not treat a cache hit as fresh independent evidence.

## Virtual keys, guardrails, and limits

The config reference supports either direct provider credentials or a `virtual_key` identifier. Portkey’s hosted Model Catalog documentation describes organization-level integrations that store provider credentials, expose selected models to workspaces, and apply workspace-specific budgets and request/token rate limits. It states that provider keys are encrypted and not exposed to end users. This is a control-plane credential-management capability; a bare local gateway with direct environment/API-key configuration should not be assumed to provide the same multi-tenant provisioning, revocation, or audit UX. [5] [6]

The guardrails documentation describes input and output checks, synchronous or asynchronous execution, deny/pass-through behavior, sequential or parallel checks, feedback, retries, fallback, and custom/partner checks. It documents special 246/446 statuses for guardrail outcomes and says guardrail results appear in Portkey logs. These checks can enforce request-time policy, but they are not equivalent to a Hearthlands approval workflow: a guardrail verdict is a machine check on a request/response, while approval requires an actor, scope, decision, timestamp, reason, and binding to the exact handoff payload. [7]

Limits are documented in the hosted model/integration layer as cost-based or token-based budgets and request- or token-based rate limits by minute, hour, or day. The AI Gateway feature page also lists budget limits, rate limits, custom hosts, and circuit breakers. The sources do not establish that all of these administration surfaces are available in the same form in the MIT local package. Treat them as deployment-specific until verified in the exact version and deployment mode. [1] [6]

## Observability is telemetry, not provenance

Portkey’s OpenTelemetry page says gateway calls can be enriched with provider configuration, cache status, retry attempts, and prompt versions, and that Portkey can ingest application traces/logs through an OTLP endpoint. It also describes W3C `traceparent` and `baggage` support and GenAI semantic-convention fields such as model/provider and token counts. Enterprise/self-hosted deployments can experimentally push rich gateway logs to an external OTLP endpoint. [8]

This is valuable for latency, cost, errors, provider selection, and correlation. It is not sufficient to prove what Hearthlands authorized. Telemetry can be sampled, delayed, redacted, overwritten, emitted by a compromised gateway, or disconnected from the exact local state used to make an approval. Hearthlands should generate its own append-only handoff event before dispatch, include a canonical request hash and policy/config hash, record the gateway trace ID as a foreign correlation ID, and append the final response hash and reviewer decision after return. A gateway log should be admissible as supporting evidence only when its retention, access control, clock, and integrity guarantees are separately established.

## Self-hosting and data handling boundaries

The hybrid architecture documentation describes a customer-VPC data plane containing the gateway, cache, and log store, plus a Portkey-managed control plane. It says LLM traffic can remain in the customer network boundary, while configuration synchronization, anonymized operational metrics, and optionally logs cross the boundary. It documents local caching of configurations and provider credentials, one-minute heartbeat/delta sync, and two log-storage choices: customer blob storage or Portkey Cloud log storage. It also says the control plane maintains routing configs and provider integrations. [9]

This architecture is materially different from a completely disconnected local-first design. Even when prompts/responses stay in the VPC, a hybrid deployment can depend on outbound control-plane sync for current configuration, integrations, keys, guardrails, or metadata. Hearthlands should define an explicit “offline mode” contract: which cached configuration is allowed, how long it remains valid, how revocation is handled, and whether handoffs fail closed when control-plane freshness cannot be checked. For sensitive local-first workloads, use the standalone gateway only if its exact data paths are inspected and locked down; otherwise use a customer-controlled data plane with logs stored locally and outbound telemetry disabled or constrained.

## Security, license, maintenance, and version context

The repository `LICENSE` is the MIT license, with the usual permission to use, modify, distribute, and sublicense subject to retaining the notice and with no warranty. MIT licensing covers the repository code; it does not grant Portkey Cloud services, hosted data retention, enterprise support, proprietary control-plane components, or provider terms. [10]

For version context only: the GitHub commit-history page reports the last `main` commit as merge commit `669825cbe89ee51569918b8f78a9db486fd69dd4`, dated 2026-05-25, with related commits including `c9ee943637580781c3990c112dc18d6ead101536` (“redact provider options in logs”) and `9bcaee4d6f34b7a6d6b80a0ca282b0740fd475ea` (“disable logs when admin token not set”). This is repository-history context, not a claim that this memo inspected the source tree at that commit. [11]

The latest release page available in the research snapshot is `v1.15.2`, published 2026-01-12. Its notes include guardrail updates, Azure batch/blob fixes, Anthropic beta-header consistency, and a behavior fix to execute only enabled checks when sequential guardrails are enabled. An open issue dated 2026-11-30 asks whether the project remains actively maintained and reports the release/commit/PR situation; that issue is evidence of community concern, not proof of abandonment. Pin and test a known release, monitor upstream security advisories, and do not silently float Hearthlands production to `latest`. [12] [13]

## Concrete lessons for Hearthlands

1. **Keep the gateway below the authority boundary.** Use it for provider normalization, routing, retries, limits, guardrails, caching, and trace correlation. Keep handoff authorization, identity, capability scope, human review, and provenance in Hearthlands.
2. **Bind policy to bytes.** Record canonical request and response hashes, model/provider, effective config hash, guardrail policy/version, cache decision, retry/fallback path, gateway trace ID, and timestamps in a local append-only event log.
3. **Make reliability behavior explicit.** Disable or constrain retries/fallbacks for side-effecting tools. Require idempotency keys where an upstream supports them. Record every attempt, not just the successful final response.
4. **Treat provider translation as a compatibility risk.** Preserve provider-native payloads and normalized payloads; test tool calls, structured outputs, streaming, multimodal inputs, and error/status mapping for each model used by Hearthlands.
5. **Separate telemetry from review evidence.** A Portkey trace answers “what request path and provider behavior were observed?” Hearthlands approval evidence must answer “who/what authorized this exact handoff under which policy, and was the returned artifact accepted?”
6. **Prefer local logs and fail-closed freshness rules.** If a hosted or hybrid control plane is used, define what data leaves the local boundary, how credentials/configs are cached, what happens after disconnection, and how revocation propagates.
7. **Pin the implementation.** Use an explicit gateway image/package version and maintain a compatibility test suite. Review release notes and open issues before upgrades.

## References

[1]: https://portkey.ai/docs/product/ai-gateway "Portkey AI Gateway feature documentation"
[2]: https://github.com/Portkey-AI/gateway/blob/main/README.md "Portkey AI Gateway repository README"
[3]: https://github.com/Portkey-AI/gateway/blob/main/docs/installation-deployments.md "Portkey Gateway deployment guide"
[4]: https://docs.portkey.ai/docs/product/ai-gateway/universal-api "Portkey Universal API documentation"
[5]: https://docs.portkey.ai/docs/api-reference/inference-api/config-object "Portkey Gateway Config Object reference"
[6]: https://docs.portkey.ai/docs/product/model-catalog/integrations "Portkey Model Catalog integrations, keys, budgets, and rate limits"
[7]: https://docs.portkey.ai/docs/product/guardrails "Portkey Guardrails documentation"
[8]: https://docs.portkey.ai/docs/product/observability/opentelemetry "Portkey OpenTelemetry observability documentation"
[9]: https://portkey.ai/docs/self-hosting/hybrid-deployments/architecture "Portkey hybrid deployment architecture"
[10]: https://github.com/Portkey-AI/gateway/blob/main/LICENSE "Portkey Gateway MIT License"
[11]: https://github.com/Portkey-AI/gateway/commits/main/ "Portkey Gateway main-branch commit history"
[12]: https://github.com/Portkey-AI/gateway/releases/tag/v1.15.2 "Portkey Gateway v1.15.2 release"
[13]: https://github.com/Portkey-AI/gateway/issues/1926 "Portkey Gateway maintenance-status issue"
