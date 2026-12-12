# Hugging Face Gateway Research Memo — 2026-12-12

## Scope and context

This memo evaluates current Hugging Face **Inference Providers**, the Hugging Face router, **Inference Endpoints**, and the Python/OpenAI-compatible integration surface for a multi-provider, model-portable agent product. It is based on the official documentation and current public SDK/source pages opened on 2026-12-12. The requested repository commit context is treated only as context; this research did not inspect or make claims about the Hearthlands repository itself.

## 1. Two materially different Hugging Face products

**Inference Providers** is serverless, routed access to models served by third-party providers. Requests pass through the Hugging Face router; one Hugging Face token supplies authentication and Hugging Face billing. For language-model chat, vision, agent, speech and embedding requests, Hugging Face documents routing through OpenRouter. The router chooses a provider serving the requested model and can retry on another provider when an unpinned request fails or is rate-limited. Hugging Face states that it passes through the provider price with no markup. [1] [2] [3]

**Inference Endpoints** is a separate dedicated deployment product. A customer deploys a Hub model on managed infrastructure, chooses a cloud/accelerator/region and replica policy, and receives a dedicated endpoint. It is appropriate when Hearthlands needs a stable service boundary, dedicated capacity, controlled deployment, or private networking rather than opportunistic serverless provider routing. [7] [8] [9]

The `huggingface_hub.InferenceClient` intentionally presents a unified interface for Inference Providers, dedicated Inference Endpoints, and local endpoints. A model argument can be a Hub model ID or an endpoint URL; when a URL/base URL is used, provider selection is not used. [5] [10]

## 2. Provider routing and selection behavior

With no provider suffix, the current router's default policy evaluates the serving providers using effective price, throughput/time-to-first-token, and reliability. These signals are updated in real time. A model suffix can request `:fastest` or `:cheapest`, or pin a provider such as `:novita` or `:together`. The exact provider must serve the model; a pinned provider is not replaced during failover. Automatic routing may fail over to another serving provider when an unpinned request fails. [2]

The routing layer is not a deterministic model identity guarantee. Even when the model ID is stable, automatic routing can change the underlying provider, provider-side configuration, latency, cache behavior, and response characteristics. Provider-specific request/response differences are normalized by official clients, but the docs explicitly note that the underlying HTTP request can vary by provider. For reproducible evaluations, reviewer evidence, or regulated workflows, Hearthlands should record model ID, provider actually used (if returned/available), route policy, request parameters, timestamp, and the provider/model capability snapshot.

Users can disable listed providers in Hugging Face Inference Providers settings. The router will not send requests to disabled providers, and pinning a disabled provider returns an error. Organization-billed requests use the organization's provider settings rather than the individual user's settings. The provider catalog is current and includes, among others, Amazon Bedrock, Baseten, Cerebras, Cohere, CoreWeave, DeepInfra, Fireworks, Mistral, Nebius, Novita, Perplexity, Together AI, Tencent, Zai and others; non-LLM tasks also expose providers such as `fal-ai`, `hf-inference`, `replicate` and `wavespeed`. Availability is model- and task-specific, not a universal provider matrix. [2] [3]

## 3. Model portability and capability constraints

Portability is at the API/client layer, not a promise that every provider supports every parameter. Hugging Face's OpenAI-compatible model listing endpoint, `GET https://router.huggingface.co/v1/models`, exposes per-provider metadata where available: context length, maximum completion tokens, input/output/cache pricing, supported parameters, tool support, structured-output support, first-token latency, throughput and recent uptime. Hub API model metadata can also expose provider mappings and provider-specific model IDs. Hearthlands should use this metadata as a preflight capability check instead of assuming that a model-level feature is portable. [6]

Tool use/function calling requires a chat model and provider that support tools. Structured output requires a chat model/provider supporting JSON Schema `response_format`. Hugging Face specifically recommends selecting a specific provider and model for structured-output workflows to avoid model/provider/schema incompatibility. Therefore, an agent gateway should maintain capability-aware routing policies: for example, exclude providers whose metadata says `supports_tools=false` for tool plans, and pin or restrict providers for strict JSON-schema decisions. [4] [6]

The OpenAI-compatible surface covers chat completions and, according to the routing documentation, speech-to-text, text-to-speech and embeddings. Other tasks such as text-to-image use the Hugging Face clients/task APIs rather than assuming universal OpenAI compatibility. The current docs also show OpenAI-compatible Responses API material, but Hearthlands should treat that as feature-specific and verify supported models/providers before depending on it in a portable contract. [1] [2]

## 4. Authentication, billing and optional user-controlled services

For Hugging Face-routed Inference Providers, the documented token should be a fine-grained Hugging Face token with **Make calls to Inference Providers** permission. The OpenAI-compatible client uses `base_url=https://router.huggingface.co/v1` and the Hugging Face token as `api_key`; the native Python and JavaScript clients use the same underlying service. [1] [5]

Hugging Face documents included monthly compute credits of $2 for PRO users and $2 per seat for Team/Enterprise organizations; free users have no included credits and must purchase credits or upgrade. Usage beyond credits is pay-as-you-go, with provider prices passed through without a Hugging Face markup. Team/Enterprise billing can be selected with `bill_to` or `X-HF-Bill-To`; organization provider settings and spending controls then apply. [3]

This maps cleanly to Hearthlands' openness requirement if Hugging Face is implemented as an **optional user-enabled connector**, not as an implicit default. The product should let a user enter or connect their own Hugging Face token, choose automatic routing or a named provider, disable undesired providers, and see the resulting billing/data-flow implications. Hearthlands should not silently proxy user prompts through a shared platform token or silently enable third-party providers the user has not accepted.

If users supply a third-party provider key directly, the SDK source indicates that the request can be billed directly by that provider; Hugging Face `bill_to` is only applicable to Hugging Face billing. This distinction should be represented in connector state and user-facing disclosures. [10]

## 5. Privacy and data flow

Inference Providers are a proxy architecture: application payloads travel to Hugging Face's router and then to the selected third-party provider. The provider catalog links each provider's privacy policy, and provider selection therefore changes the data recipient. The docs describe provider opt-out settings, but this is not equivalent to a Hearthlands evidence or privacy guarantee. Hearthlands should show the possible provider set, honor user/org exclusions, and record which route policy was used.

Inference Endpoints have a different documented posture: Hugging Face says it does not store payloads or tokens passed to an endpoint, stores logs for 30 days, and encrypts transit with TLS/SSL. Public endpoints are internet-accessible; protected endpoints require a Hugging Face token; private endpoints use intra-region AWS or Azure PrivateLink and are not internet-accessible. Hugging Face recommends PrivateLink for organizations and offers an Enterprise GDPR DPA. [8]

The Endpoint security statement does not automatically apply to third-party Inference Providers. For sensitive Hearthlands material, a dedicated endpoint, local endpoint, or separately approved provider may be preferable. A gateway should classify prompt/evidence sensitivity before routing and avoid sending reviewer-confidential or user-private material to an unapproved provider.

## 6. Inference Endpoints: regions, options and billing

Endpoint configuration supports AWS, Azure and Google Cloud, CPU/GPU/Inferentia-style accelerators, a selected deployment region, curated instance types, and autoscaling. The current FAQ lists AWS `us-east-1` and `eu-west-1`, Azure `eastus`, and GCP `us-east4`; availability is a product constraint and can change, so deployments should validate the live configuration UI/API rather than hard-code a global availability claim. [9]

Endpoint cost is infrastructure time, not per-token serverless routing: the account is charged for selected replicas while they are initializing and running, with published hourly rates calculated/billed by the minute. Autoscaling can raise and lower replica counts; scale-to-zero reduces idle cost but introduces cold starts and temporary 503 behavior unless a scale-up timeout is used. Endpoint pricing varies by instance type and cloud; current published examples include AWS CPU and GPU, GCP GPU, AWS Inferentia2 and GCP TPU. [7] [9]

## 7. Rate limits and operational caveats

The opened official pages describe provider capacity/rate limiting as a reason automatic routing may move traffic and describe endpoint quotas and autoscaling, but they do not provide one universal Inference Providers request-per-minute limit. Limits are provider/model/account dependent. Hearthlands should therefore treat 429s, 5xxs, timeouts and malformed tool calls as normal gateway outcomes; implement bounded retries with idempotency awareness; surface route changes; and avoid claiming a single HF-wide rate limit. Endpoint instance quotas are account-specific and can require quota requests. [2] [7] [9]

## 8. Precise Hearthlands mapping

Hugging Face provider routing answers: **which serving provider should execute this inference request?** It can optimize cost, speed and reliability, and can fail over. It does not answer: **what evidence supports an answer, whether a reviewer authorized an action, whether a citation is valid, or whether an agent may mutate Hearthlands state.**

Hearthlands should keep four separate records:

1. **Execution record:** requested model, provider policy, provider selected/pinned, token/account mode, endpoint URL class, parameters, timestamps, latency, status and usage/cost metadata.
2. **Capability record:** provider/model snapshot for tools, structured outputs, context and token limits, plus any compatibility fallback.
3. **Evidence/provenance record:** source IDs, retrieval timestamps, hashes/URLs, transformations and citations. This must not be inferred from the model/provider route.
4. **Authorization/reviewer record:** user consent, optional-service enablement, reviewer identity/decision, tool-action scope, and whether an action was executed, proposed, or blocked.

The safest Hearthlands architecture is an explicit provider adapter contract. Hugging Face can be one optional adapter with native SDK and OpenAI-compatible modes; direct OpenAI-compatible providers, local endpoints and dedicated HF Endpoints can be other adapters. The core agent protocol should use portable messages/tools/schema but negotiate capabilities per request and preserve route/evidence/reviewer metadata outside the model output.

## References

[1]: https://huggingface.co/docs/inference-providers/index "Inference Providers"
[2]: https://huggingface.co/docs/inference-providers/routing "Routing and Providers"
[3]: https://huggingface.co/docs/inference-providers/providers "Providers"
[4]: https://huggingface.co/docs/inference-providers/guides/structured-output "Structured Outputs with Inference Providers"
[5]: https://huggingface.co/docs/huggingface_hub/package_reference/inference_client "InferenceClient reference"
[6]: https://huggingface.co/docs/inference-providers/hub-api "Hub API"
[7]: https://huggingface.co/docs/inference-endpoints/pricing "Inference Endpoints Pricing"
[8]: https://huggingface.co/docs/inference-endpoints/security "Inference Endpoints Security & Compliance"
[9]: https://huggingface.co/docs/inference-endpoints/guides/configuration "Inference Endpoints Configuration"
[10]: https://github.com/huggingface/huggingface_hub/blob/main/src/huggingface_hub/inference/_client.py "huggingface_hub InferenceClient source"
