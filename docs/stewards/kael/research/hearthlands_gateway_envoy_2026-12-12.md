# Envoy AI Gateway / Agent Router research memo

**Research date:** 2026-12-12<br />
**Scope:** Official project documentation, GitHub source, releases, issue tracking, and license.<br />
**Hearthlands commit context:** No Hearthlands repository or commit was inspected for this memo. The exact context available here is the request timestamp `2026-12-12T02:04:09-08:00`; this is context only, not a claim about a repository revision.

## Bottom line

Envoy AI Gateway is an open-source Kubernetes/Envoy extension for putting one consistent AI API in front of hosted providers and self-hosted inference. In 2026 it was renamed **Agent Router** under the Agentic AI Foundation, but the deployed identity remains compatible: the `AIGatewayRoute`, `AIServiceBackend`, `BackendSecurityPolicy`, `GatewayConfig`, and `MCPRoute` CRDs, `aigateway.envoyproxy.io` API group, `aigw` CLI, Helm/images, namespace, Go module path, and Apache 2.0 license remain in place. [1]

The relevant architecture is a Kubernetes control plane layered on CNCF Envoy Gateway, which in turn programs Envoy data-plane proxies. The AI-specific controller/resources add provider schemas, protocol translation, model routing, credentials, token-aware limits, and AI observability; Envoy Gateway supplies the ordinary Gateway API networking, TLS, security-policy, and traffic machinery. Kubernetes is therefore the production deployment substrate, although the standalone `aigw run` CLI can run locally without Kubernetes. [1][2][3]

For Hearthlands today, this is probably **not a direct replacement for project artifact review or authorization**. It becomes relevant if Hearthlands later needs shared, production inference infrastructure: several applications or tenants, multiple model/provider backends, centralized credentials, quotas, failover, consistent telemetry, or self-hosted model pools. It should be treated as an inference-traffic gateway, not as the system that decides whether a project artifact may be reviewed, approved, published, or accessed.

## Design and deployment

The Kubernetes path requires a cluster, the Envoy Gateway installation, and the Agent Router controller/CRDs. The documented production model is “Agent Router runs as a control plane on Envoy Gateway in your Kubernetes cluster.” The local path is a separate convenience mode: `OPENAI_API_KEY=... aigw run`, exposing an OpenAI-compatible endpoint on port 1975; the docs also describe fronting Ollama, vLLM, and MCP servers. [2]

The resource relationship is intentionally split:

- `AIServiceBackend` declares the provider/API schema and points to an Envoy Gateway `Backend`.
- `BackendSecurityPolicy` supplies upstream credentials and targets the backend.
- `AIGatewayRoute` attaches to a Gateway and selects backends using model/header matches and backend references.

The documented request path is client request → route match → backend resolution → upstream authentication → schema translation → provider → response translation. This is request/response mediation, not a business-domain authorization workflow. [3]

The project’s release policy makes Envoy Gateway a real operational dependency: each Agent Router minor is built on one Envoy Gateway minor, and the project follows Envoy Gateway releases closely. The project recommends upgrading no more than two Agent Router minor versions at a time. [4]

## Provider and API support

The v1.0 release notes claim a stable `v1beta1` control-plane surface and 16 named providers: OpenAI, Azure OpenAI, Google Gemini, Google Vertex AI, AWS Bedrock, Anthropic, Mistral, Cohere, Groq, Together AI, DeepInfra, DeepSeek, Hunyuan, SambaNova, Grok, and Tetrate Agent Router Service. The README/current provider list also shows additional OpenAI-compatible or community/provider integrations, so exact provider support should be checked against the chosen release rather than inferred from a marketing count. [1][5]

The project documents OpenAI-compatible endpoints including `/v1/chat/completions`, `/v1/completions`, `/v1/embeddings`, `/v1/images/generations`, `/v1/audio/transcriptions`, `/v1/audio/translations`, `/v1/audio/speech`, and `/v1/responses`, plus an Anthropic-compatible `/anthropic/v1/messages` family. It supports streaming where the endpoint/provider permits it, model selection by request model or `x-ai-eg-model`, token usage, fallback, and load balancing. [5][7]

Translation is useful but not transparent magic. For example, a Responses request can be bridged through Chat Completions for selected backends, but the source explicitly lists rejected or unavailable features such as hosted tools, `previous_response_id`, conversation/background execution, file inputs, some reasoning controls, and certain metadata/options. Bridged behavior is limited by the selected upstream API and model. [7]

## Routing, policies, auth, and secrets

Routing is configured declaratively with `AIGatewayRoute`. A representative rule matches a model header and selects an `AIServiceBackend`:

```yaml
apiVersion: aigateway.envoyproxy.io/v1beta1
kind: AIGatewayRoute
metadata:
  name: multi-provider
spec:
  parentRefs:
    - name: ai-gateway
  rules:
    - matches:
        - headers:
            - name: x-ai-eg-model
              type: Exact
              value: gpt-4o-mini
      backendRefs:
        - name: openai-backend
    - matches:
        - headers:
            - name: x-ai-eg-model
              type: Exact
              value: claude-sonnet
      backendRefs:
        - name: bedrock-backend
```

The release notes describe model virtualization (`modelNameOverride`), host-based multi-tenancy, provider fallback, and InferencePool support for self-hosted model endpoint selection. These are useful for keeping application-facing model names stable while changing providers or capacity. [5]

Upstream credentials belong in `BackendSecurityPolicy`, not application manifests or client code. The provider guide documents API-key Secrets (the Secret key is `apiKey`), AWS credentials through EKS Pod Identity/IRSA or a credentials Secret, Azure client-secret references, and GCP ADC/Workload Identity, service-account files, or workload identity federation. Cross-namespace Secret references require a Gateway API `ReferenceGrant`. [3][7]

Client-side authentication is complementary rather than identical to upstream authentication. Envoy Gateway security policies cover JWT validation, JWT-claim authorization, mTLS, external authorization, OIDC, basic auth, API keys, IP restrictions, and TLS. AI Gateway’s backend policy handles the gateway-to-provider credential. [8]

## Rate limiting and observability

The v1.0 feature surface includes token- and quota-aware rate limiting, including `QuotaPolicy` and backend rate-limit filter injection. The release/support materials contain an important maturity caveat: `QuotaPolicy` is still `v1alpha1`-only, and its `serviceQuota` field is accepted but not enforced end-to-end. Do not treat every quota field as a guaranteed billing or enforcement primitive without testing the exact release. [4][5]

AI-specific observability builds on Envoy Gateway observability. The official docs describe Prometheus GenAI metrics for token usage and latency, OpenTelemetry tracing using OpenInference conventions, AI/LLM metadata in Envoy access logs, and per-gateway configuration for the external processor. The release notes additionally call out time-to-first-token, inter-token latency, reasoning-token accounting, and request/response body redaction. [5][9]

## Maturity, status, license, and limitations

Status is materially stronger than an early prototype: v1.0.0 was announced as General Availability on 2026-06-23, with `v1beta1` CRDs declared stable for the 1.x series and no breaking changes promised except for critical security issues with a migration path. The project’s GA tracking issue records the deliberate choice to stabilize at `v1beta1`, not `v1`; it also records that Envoy Gateway 1.8 was the target dependency for GA. [5][10]

The important caveats are:

1. The project has a moving product identity and repository location. Old Envoy AI Gateway URLs redirect to Agent Router, so pin release tags and verify image/chart names when automating.
2. Kubernetes production deployment brings Envoy Gateway, CRDs, Gateway API resources, Secrets/ReferenceGrants, upgrades, and provider IAM into the operational envelope.
3. API compatibility does not mean semantic parity across providers. Translation bridges and provider-specific features have explicit gaps. [7]
4. Stable core CRDs do not make all extensions stable; `QuotaPolicy` remains an alpha surface with an enforcement caveat. [4]
5. The gateway can authenticate callers and authorize network/provider/tool requests, but it does not know Hearthlands’ artifact state, review policy, project membership, approval workflow, or provenance unless Hearthlands builds a separate policy service and supplies the relevant identity/context.
6. The Apache 2.0 license is permissive, but it carries the standard warranty/liability disclaimer and does not grant trademark rights. [11]

## Gateway routing versus artifact review/authorization

**Gateway-level request routing** answers: “Given this HTTP request, hostname, model, headers, and configured policy, which AI backend should receive it, with which upstream credentials, protocol translation, quota, and telemetry?” It is optimized for traffic control and provider abstraction.

**Project artifact review/authorization** answers: “May this actor or workflow inspect, transform, approve, publish, or invoke this specific Hearthlands artifact, at this lifecycle state, under this project’s policy, with this audit/provenance requirement?” It requires domain objects, identities, roles, lifecycle state, review decisions, and durable audit records.

The two can be composed. Hearthlands could enforce artifact authorization first, issue a narrowly scoped identity/context to an inference service, and route the resulting model call through Agent Router. An Envoy external-authorization service might reject requests based on tenant or role, but that service—not the gateway route—would own the artifact decision. Avoid treating a model route or API key as proof that an artifact was reviewed.

## Recommendation for Hearthlands

Do not add Envoy AI Gateway merely to support a single internal model call. Use the application’s existing service boundary and provider client while inference is single-tenant, low-volume, and operationally simple.

Revisit it when Hearthlands needs a shared inference plane across services or environments, provider/model substitution without client rewrites, centralized secret/IAM handling, failover, model pools, token budgets, or uniform AI traces and cost attribution. At that point, deploy a pinned Agent Router release on Kubernetes/Envoy Gateway, keep artifact review and authorization in Hearthlands, and integrate them through an explicit authorization boundary rather than conflating route selection with approval.

## References

[1]: https://github.com/envoyproxy/ai-gateway/blob/main/README.md "Agent Router / formerly Envoy AI Gateway README"
[2]: https://aigateway.envoyproxy.io/docs/getting-started/ "Getting Started with Agent Router"
[3]: https://aigateway.envoyproxy.io/docs/capabilities/llm-integrations/connect-providers/ "Connecting to AI Providers"
[4]: https://github.com/theagentrouter/agent-router/blob/main/RELEASES.md "Agent Router release and support policy"
[5]: https://aigateway.envoyproxy.io/release-notes/v1.0/ "Envoy AI Gateway v1.0 release notes"
[6]: https://github.com/theagentrouter/agent-router/blob/main/site/docs/capabilities/llm-integrations/connect-providers.md "Provider schemas and Responses translation limitations"
[7]: https://aigateway.envoyproxy.io/docs/capabilities/security/ "Security capabilities"
[8]: https://aigateway.envoyproxy.io/docs/capabilities/observability/ "AI/LLM observability"
[9]: https://github.com/envoyproxy/ai-gateway/issues/2083 "Road to v1.0 GA tracking issue"
[10]: https://github.com/theagentrouter/agent-router/blob/main/LICENSE "Apache License 2.0"
