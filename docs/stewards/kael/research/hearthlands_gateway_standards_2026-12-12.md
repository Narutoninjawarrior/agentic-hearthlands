# Hearthlands gateway standards memo

**Research context:** 2026-12-12T02:04:09-08:00 (the exact context supplied with the request). No Hearthlands repository or commit was inspected in this research; this timestamp is context only, not evidence about repository state.

## Bottom line

Use a deliberately small standards layer. For a local-first handoff package, make the package itself the durable contract: versioned JSON metadata, content-addressed artifacts, explicit task and approval state, provenance, and an integrity mechanism. Use MCP when a Hearthlands host needs to expose local resources or tools to an agent. Use A2A later for networked agent-to-agent task exchange, discovery, streaming, and long-running work. Instrument both with OpenTelemetry, but treat the current MCP/A2A GenAI conventions as development-stage telemetry guidance rather than a stable wire contract. Treat Open Responses as an optional model-provider adapter, not as the project handoff format.

None of these standards, by themselves, proves who an agent is, establishes trust, supplies an authorization policy, guarantees signatures, creates durable project state, or constitutes human approval. Authentication and authorization mechanisms are transport/deployment concerns and must be bound to Hearthlands policy and an explicit approval record.

## MCP: local tools and context, not agent handoff

MCP uses JSON-RPC 2.0 over a stateful client/server connection. The lifecycle is explicit: client-initiated `initialize`, protocol-version agreement, capability negotiation, `initialized` notification, normal operations, then transport-level shutdown. Capabilities cover resources, prompts, tools, logging, completions, sampling, roots, elicitation, and task-augmented requests. This makes MCP a good fit for a local Hearthlands gateway that exposes project files, indexes, or bounded actions to an agent. [1] [2]

The current specification expects at least stdio or Streamable HTTP. Streamable HTTP can use one endpoint, JSON responses, SSE response streams, session IDs, resumable event streams, and explicit cancellation; disconnection is not itself cancellation. A session ID is a correlation/session mechanism, not an identity or trust proof. [3]

MCP authorization is defined for HTTP deployments around OAuth 2.0 Protected Resource Metadata and authorization-server discovery through OAuth Authorization Server Metadata or OpenID Connect Discovery. The specification explicitly says the protocol cannot enforce the broader user-consent and safety principles; host implementations must supply consent and access controls. Thus MCP's OAuth hooks do not define Hearthlands' agent identity model, project authorization policy, signatures, durable state, or human approval semantics. [1] [4]

MCP has a task utility with task-augmented requests and polling/cancellation capabilities, but it is not a general-purpose project ledger or durable handoff package. A Hearthlands adapter should persist its own task record and make MCP task IDs references into that record, not treat an MCP session or task as the source of truth.

## A2A: networked agent collaboration and task lifecycle

A2A 1.0 is the strongest fit for a later shared-room architecture. Its goals include cross-vendor agent communication without access to another agent's internal state, capability/modality negotiation, synchronous requests, streaming, asynchronous push notifications, long-running tasks, and human-in-the-loop scenarios. It uses standard web patterns including HTTP, JSON-RPC 2.0, and Server-Sent Events, with HTTP+JSON and gRPC bindings documented by the project. [5]

Discovery is explicit. An A2A server must publish an Agent Card describing identity, capabilities, skills, supported interfaces/transports, and interaction requirements. Clients may discover it through `/.well-known/agent-card.json`, registries/catalogs, or direct configuration. Agent Card signatures are optional: cards may be signed with JWS and clients should verify signatures when present. That is useful evidence, but the protocol does not make a signature automatically mean that Hearthlands trusts the signer. [5]

A2A models collaboration as messages, artifacts, contexts, and tasks. Task states include submitted, working, input-required, completed, failed, canceled, rejected, and auth-required (the exact enum names and available transitions are versioned specification details). The `input-required` and `auth-required` states are particularly relevant to handoffs. Critically, the specification says that entering `auth-required` does not itself authorize an operation and does not define the scope, representation, validity, or revocation semantics of the authorization decision. Hearthlands must therefore carry an explicit authorization record and approval evidence alongside any A2A task. [5]

A2A's task and context identifiers provide correlation, not durable project truth. A2A does not define a universal identity provider, trust registry, signer policy, cross-agent authorization semantics, human-approval meaning, or project-state database. It supports secure web deployment patterns and credential passing, but the issuer, audience, scope, revocation, and approval policy remain deployment- or extension-specific.

## OpenTelemetry GenAI conventions: observability, currently development-stage for MCP/A2A

The OpenTelemetry GenAI semantic-conventions repository documents domain-specific spans and metrics for MCP and A2A. Both documents are marked **Development**, so Hearthlands should adopt them behind an instrumentation adapter and expect attribute/name changes before treating them as a stable analytics schema. [6] [7]

For MCP, the conventions recommend propagating W3C Trace Context and Baggage through MCP `params._meta`, because HTTP context alone does not cover individual JSON-RPC messages multiplexed in a stream. The MCP client span is the logical parent of the server span; transport context can be represented with links. Useful attributes include the MCP method name, protocol version, resource URI/tool/prompt identifiers where applicable, network transport, and errors. The conventions distinguish stdio, Streamable HTTP, legacy HTTP+SSE, and custom transports. [6]

For A2A, the conventions describe client/server spans for logical methods and streaming, with attributes such as `a2a.method.name`, `a2a.message.id`, `a2a.task.id`, `a2a.task.state`, `a2a.tenant`, protocol version, server address/port, agent name/version, and `gen_ai.conversation.id` sourced from A2A `contextId`. They also cover asynchronous task polling. These attributes are excellent correlation fields, but telemetry is not an authorization decision, provenance signature, or evidence that a human approved an action. [7]

Minimum Hearthlands telemetry should preserve the protocol trace IDs plus stable local fields: `project_id`, `handoff_id`, `package_digest`, `agent_instance_id`, `task_id`, `parent_task_id`, `approval_record_id`, `policy_decision_id`, and `artifact_digest`. Do not put secrets, full prompts, private files, or unbounded artifact contents into span attributes.

## Open Responses and OpenAI-compatible schemas: optional model adapter only

Open Responses is an open-source, versioned specification and ecosystem for multi-provider LLM interfaces based on the OpenAI Responses API. The current site presents version `2026-04-24` and an earlier `2026-01-15` release. It standardizes HTTP requests, JSON responses, SSE semantic events, tool invocation patterns, item state machines, and provider extensions. It also explicitly notes that item state transitions do not imply persistence to disk or long-term storage. [8]

That makes Open Responses useful inside an agent runtime or model gateway: it can normalize model calls, streamed events, tool calls, and response state. It is not a cross-agent discovery or handoff protocol, does not define agent identity/trust, does not define a project/task ledger, and does not make a tool call safe or approved. Use it only at the model-provider boundary, with a Hearthlands-native envelope around the resulting model run.

OpenAI's official Responses API is a provider API with create/retrieve/cancel/delete operations and model/tool response objects. It is evidence of a concrete OpenAI-compatible surface, not evidence of an industry-wide handoff standard. Provider-specific fields and behavior should remain behind an adapter. [9]

## Recommended minimal standards layer

### Local-first handoff package (now)

Define a Hearthlands-native, versioned package independent of MCP, A2A, or Open Responses. At minimum it should contain:

- `package_type`, `schema_version`, `package_id`, `project_id`, `handoff_id`, `created_at`, and `expires_at`;
- sender/recipient **declared** identities and instance identifiers, plus the trust domain and policy profile expected by the recipient;
- task information: `task_id`, `parent_task_id`, objective, current state, allowed transitions, retry/expiry policy, and whether input or human approval is required;
- artifact manifest with media type, size, URI or relative path, digest, provenance, and retention class;
- decision and approval records with actor, policy, scope, timestamp, evidence URI/digest, and revocation/expiry status;
- protocol bindings (MCP/A2A/Open Responses) as optional references, never as the package's source of truth;
- integrity metadata: canonical serialization, digest, and optional detached signature. Verify signatures against an out-of-band trust configuration; do not infer trust merely from a valid cryptographic signature.

For local transport, use filesystem atomic writes or a local Unix-domain/stdio service. Use MCP to expose package resources and carefully scoped tools. Persist task state and approval state in the package store. Emit OpenTelemetry spans with the local stable fields above.

### Later shared-room architecture

Add an A2A gateway with Agent Cards, HTTPS, explicit tenant/project routing, and a policy enforcement point. Map a Hearthlands handoff package to A2A message/artifact/task objects, but retain the package digest and approval record as authoritative project evidence. Support A2A task polling, streaming, push notifications, `input-required`, and `auth-required`; require an explicit policy/approval check before resuming or performing side effects. Use OAuth/OIDC or a deployment-approved credential system for authentication, mTLS or equivalent where appropriate, and an independent allowlist/trust registry for agent authorization. Sign Agent Cards or handoff envelopes where useful, and verify signer identity against that registry.

Use MCP behind each agent for local context/tools. Use Open Responses only behind the model adapter. Use OpenTelemetry export and sampling policies that avoid leaking sensitive project data. Version every mapping and retain raw protocol envelopes only when policy permits.

## Practical non-goals and cautions

- A protocol version, session ID, task ID, context ID, trace ID, or package digest is not by itself an identity credential.
- TLS, OAuth, OIDC, mTLS, or a valid signature authenticates or protects a channel/object only according to its issuer and verification policy; none automatically grants project authorization or human approval.
- `input-required`, `auth-required`, or an MCP elicitation request is a workflow signal. It is not proof that a human reviewed or approved the action.
- “Completed” in a protocol state machine does not guarantee durable storage, successful external side effects, or correctness. Hearthlands needs receipts and reconciliation records.
- Current OTel MCP/A2A GenAI conventions are Development status. Pin an instrumentation version and maintain a translation layer.
- Open Responses' dated releases and OpenAPI artifacts should be pinned and compliance-tested; do not assume every OpenAI-compatible endpoint implements the same extensions.

## Sources

[1]: https://modelcontextprotocol.io/specification/2025-11-25 "Model Context Protocol Specification 2025-11-25"
[2]: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle "MCP Lifecycle"
[3]: https://modelcontextprotocol.io/specification/2025-11-25/basic/transports "MCP Transports"
[4]: https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization "MCP Authorization"
[5]: https://github.com/google/A2A/blob/main/docs/specification.md "Agent2Agent Protocol Specification"
[6]: https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/mcp.md "OpenTelemetry GenAI Semantic Conventions for MCP"
[7]: https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/a2a.md "OpenTelemetry GenAI Semantic Conventions for A2A"
[8]: https://www.openresponses.org/specification "Open Responses Specification"
[9]: https://platform.openai.com/docs/api-reference/responses "OpenAI Responses API Reference"
