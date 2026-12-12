# Hearthlands future Google Cloud LLM gateway

**Research date:** 2026-12-12<br />
**Scope:** Vertex AI Gemini/model APIs, gateway/proxy choices, Cloud Run/IAM/Secret Manager, Model Armor, and the minimum plausible hosted architecture.

## Recommendation in one paragraph

For the first hosted version, deploy a small HTTPS gateway on Cloud Run and have it call Vertex AI Gemini through the official client library or REST API using Application Default Credentials (ADC) and a dedicated runtime service account. Give that account only the Vertex AI permissions it needs, and attribute all inference to a dedicated Hearthlands service project for quota, billing, and IAM separation. Add Model Armor as an explicit prompt/response screening step once the gateway accepts untrusted or user-generated content. Do not introduce Apigee or API Gateway model routing merely because they exist: use Apigee when Hearthlands needs enterprise API products, policies, analytics, consumer keys, or multi-provider governance; consider API Gateway model routing only after validating its preview limitations, especially its OpenAI-compatible text request shape, MaaS-only routing, no VPC Service Controls, no request-side streaming, and gateway replacement requirement when changing routing mode.

## Request and authentication flow

A minimal request path is:

1. A Hearthlands client calls the Cloud Run HTTPS endpoint with the gateway's own client authentication.
2. The gateway validates the request, applies request size/time/rate limits, and emits a correlation ID. It should not forward arbitrary model names or provider URLs without an allowlist.
3. The Cloud Run runtime obtains Google credentials through ADC from its attached service account. Google documents attached service-account credentials as the preferred method for workloads running on Google Cloud; no long-lived service-account key needs to be placed in the container. Local development can use user ADC or service-account impersonation instead. [1]
4. The gateway calls Vertex AI using a regional endpoint such as `REGION-aiplatform.googleapis.com`, or the global endpoint when the selected model supports it and a global endpoint is acceptable. A representative REST shape is `POST https://aiplatform.googleapis.com/v1/projects/PROJECT_ID/locations/global/publishers/google/models/MODEL_ID:streamGenerateContent`. The project in this resource path is an important boundary for authorization, quota, and cost attribution. [2]
5. If enabled, Model Armor screens the prompt before the model call and the response after it. The application can block or sanitize based on the configured template. [7]
6. The gateway returns a stable Hearthlands response envelope and records structured, non-sensitive telemetry. Cloud Run automatically sends request, container, and system logs to Cloud Logging; structured JSON makes correlation and filtering practical. [5]

Use OAuth2/ADC and IAM for the Google-to-Google hop. API keys are supported for only selected Gemini methods and associate a call with a project for billing and quota without identifying the caller; they are therefore a poor default for a server-side gateway where workload identity and least privilege are available. [1]

## Gateway alternatives

### Cloud Run as the first gateway

Cloud Run is the lowest-complexity option when Hearthlands needs a small amount of application-specific behavior: authentication, model allowlisting, retries/backoff, request normalization, streaming adaptation, safety hooks, and a stable internal API. It also provides an uncomplicated deployment boundary and built-in Cloud Logging. The gateway's runtime service account should receive the minimum Vertex AI role/permissions required for prediction, and the deployer should separately receive `roles/iam.serviceAccountUser` on that service account. [1]

Use Secret Manager only for secrets that actually exist, such as a downstream non-Google provider key or a webhook secret. Cloud Run recommends Secret Manager; its service identity needs `roles/secretmanager.secretAccessor`. Mounted volumes follow the latest secret version and work well for rotation, while environment variables are resolved at instance startup and should normally pin a version. [6] A pure Vertex AI path should not need a Vertex API key or a downloaded service-account JSON key in Secret Manager.

### Apigee

Apigee is the best fit when the gateway becomes a governed API product rather than a thin adapter. Its LLM proxy flow can front Gemini/Claude through Agent Platform, use a deployment service account with `roles/aiplatform.user`, and expose an OpenAI-compatible chat-completions interface. Apigee policies can enforce quotas, spike arrest, authentication, transformations, and provider-shaped error responses; its LLM proxy documentation also shows deployment through an environment with a service account. [3]

The tradeoff is operational and financial complexity: an Apigee organization/environment, proxy revisions, deployment service accounts, policies, and product/consumer governance are a much larger control plane than a single Cloud Run service. Apigee becomes plausible when Hearthlands has multiple clients/teams, external API consumers, formal quotas and plans, multiple model providers, or a need for centralized API analytics and policy administration. It is premature for a local-only workbench with no hosted consumers.

### API Gateway model routing

Google's API Gateway model-routing feature accepts OpenAI-compatible prompt requests, inspects the `model` field, transcodes the request, and routes to configured Gemini/Claude/OpenAI-family MaaS models in Agent Platform Model Garden. It can remove the need to host a routing proxy and provides standard gateway authentication/quota/observability features. [4]

It is not a general replacement for Cloud Run or Apigee. During the documented preview, routing is limited to pre-deployed MaaS models, models in one router must share a hostname, the OpenAPI specification must be 3.x, and a gateway cannot be switched between model-routing and ordinary routing without creating a new API config and gateway. It supports server-sent response streaming but not request-side streaming, gRPC, WebSockets, or Gemini Live. Most importantly for regulated/private deployments, model-routing gateways do not support VPC Service Controls. [4] Use it only if Hearthlands wants the standardized OpenAI-compatible interface and these constraints are acceptable.

## IAM, projects, quota, and billing

Create a dedicated service project for the hosted Hearthlands gateway and Vertex AI usage. Google documents quotas as generally applying at the Google Cloud project level; applications and IP addresses share a project's quota, while another project has separate available quota. [8] This makes the service project a practical unit for budget alerts, quota increases, incident isolation, and cost attribution.

The Cloud Run runtime service account should be distinct from the deployment identity. Grant it only the Vertex AI prediction permissions needed by the selected API, plus narrowly scoped access to any specific Secret Manager secrets. Avoid Owner, Editor, and Viewer for production service accounts; Google explicitly recommends predefined or custom least-privilege roles instead. [1] If local testing needs production-like authorization, use service-account impersonation rather than exporting a key file; the caller needs `iam.serviceAccounts.getAccessToken`, included in Service Account Token Creator. [1]

The project ID in the Vertex AI request path is not cosmetic. Google documents project-level IAM and billing/quota segmentation and states that the authenticated identity is checked against the project named in the request. [2] Keep model routing policy and project selection server-side so an untrusted client cannot redirect consumption to an unintended project.

## Regional, network, and data controls

Choose a regional Vertex AI endpoint when a model or feature is regional, or when Hearthlands has a clear location requirement. The global endpoint can simplify multi-region deployment and may distribute supported traffic to reduce localized 429s, but it is not a substitute for a regional data/location decision. [2]

For an initial public Cloud Run deployment, outbound HTTPS to the public Vertex AI endpoint is the simplest path. A later private-network posture can use Private Service Connect endpoints for Google APIs and VPC Service Controls where the chosen service path supports them. Google documents both public and private access methods for Agent Platform APIs. [2]

Vertex AI security controls vary by model and operation. The security-controls page enumerates availability of data residency at rest, CMEK, VPC Service Controls, and Access Transparency, and notes that prompt logging for Partner and Open Models (MaaS) is off by default and follows the documented zero-data-retention policy. Treat these as per-model/per-feature controls to verify before promising a compliance property; do not generalize from one Gemini model or operation to all models. [9]

## Safety and security hooks

Model Armor is directly pertinent once Hearthlands handles untrusted prompts, retrieved documents, tool outputs, or user-visible generated text. Its documented flow screens both the incoming prompt and generated response and can sanitize or block content. Templates configure thresholds for prompt injection/jailbreaks, responsible-AI categories, sensitive data, and related risks. Google recommends separating input and output templates, starting with inspect-only to measure false positives, enabling Cloud Logging for that evaluation, and moving to inspect-and-block after tuning. [7]

Model Armor is not a replacement for application authorization, tool permission checks, model safety settings, or output validation. The gateway should still enforce tenant/user authorization, model allowlists, maximum input/output sizes, timeout/retry rules, and explicit tool policies. If a private VPC posture is later required, account for Model Armor's regional endpoint networking requirements, including Private Service Connect in the documented cases. [7]

## Telemetry and operational controls

At minimum, emit structured logs containing request ID, tenant/user pseudonymous ID, selected model, project/location, latency, status class, token counts when available, retry count, safety decision, and gateway revision. Do not log raw prompts, retrieved private documents, or model responses by default. Cloud Run automatically collects request, container, and system logs, and structured JSON is parsed into `jsonPayload`; request/container correlation can be added through the documented trace field. [5]

Monitor request volume, 4xx/5xx rate, latency, timeouts, retries, model errors, quota responses, and estimated cost. Quota dashboards and alerts belong to the Vertex AI service project. If API Gateway model routing is later tested, its standard request logs include request URL/status/latency and backend hostname, but the documentation notes that preview routing logs may not identify the exact selected model when backends share a hostname. [4]

## What is premature for the current workbench

The local-only workbench does not yet justify Apigee organization/environment setup, API products and consumer plans, a multi-provider abstraction, Private Service Connect/VPC Service Controls, CMEK, global multi-region routing, semantic caching, provisioned throughput, or a production-grade cross-tenant quota system. It is also premature to store a Google service-account key in a local secret file or design around API keys when ADC and impersonation are available.

The useful near-term seam is a provider-neutral local interface with an explicit model allowlist, request/response types, timeout and retry policy, and an injectable safety/telemetry adapter. That lets the workbench remain local while preserving a clean later mapping to Cloud Run plus Vertex AI. Add Model Armor and a hosted gateway only when there is an actual untrusted-input or shared-service deployment requirement.

## Minimal plausible architecture

```text
Hearthlands client
        |
        | HTTPS + Hearthlands auth
        v
Cloud Run: hearthlands-llm-gateway
  - validate/authn/authz
  - model allowlist + request limits
  - optional Model Armor prompt scan
  - Vertex AI client using ADC
        |
        +--> Vertex AI Gemini endpoint (regional first; global only when chosen deliberately)
        |
        +--> optional Model Armor response scan
        |
        +--> Cloud Logging / Monitoring (structured, redacted telemetry)

Dedicated GCP service project:
  - Cloud Run runtime service account
  - Vertex AI API enabled
  - least-privilege IAM
  - quota/billing boundary
  - Secret Manager only for non-Google secrets
```

**Commit context:** This memo treats the current Hearthlands work as a local-only workbench, as stated in the research brief. No repository or commit was inspected, and no claim is made about the contents of any particular commit.

## References

[1]: https://cloud.google.com/vertex-ai/docs/authentication "Authenticate to Gemini platform"

[2]: https://cloud.google.com/vertex-ai/docs/general/googleapi-access-methods "About accessing the Agent Platform API"

[3]: https://docs.cloud.google.com/apigee/docs/api-platform/develop/create-llm-proxy "Create an LLM API proxy"

[4]: https://docs.cloud.google.com/api-gateway/docs/model-routing-overview "Overview of model routing"

[5]: https://docs.cloud.google.com/run/docs/logging "Logging and viewing logs in Cloud Run"

[6]: https://docs.cloud.google.com/run/docs/configuring/services/secrets "Configure secrets for services"

[7]: https://cloud.google.com/security-command-center/docs/model-armor-overview "Model Armor overview"

[8]: https://cloud.google.com/vertex-ai/generative-ai/docs/quotas "Generative AI on the Gemini quotas and system limits"

[9]: https://cloud.google.com/vertex-ai/generative-ai/docs/security-controls "Security controls for Generative AI"
