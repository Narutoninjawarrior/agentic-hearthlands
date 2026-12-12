# Hearthlands Council & Human-Review Research Addendum

## Design decision

Treat “AI philosopher kings” as an evocative design prompt, not as an authority model. The valuable product idea is a plural, evidence-led council of chosen agents around human-owned projects: each voice can propose, critique, or facilitate, but no agent becomes sovereign over identity, permissions, spending, dispatch, merge, or public sharing. The human owner remains the decision-maker; Muse can facilitate, Grok can challenge, and Kael can build, while these are configurable roles rather than provider-locked identities.

## Useful implementation patterns

### 1. A proposal is not an action

LangChain’s human-in-the-loop guide pauses a proposed tool call before execution, saves workflow state through a checkpointer, presents explicit decisions, then resumes only after review. Its decision types include approve, edit, reject, and respond; per-call review is keyed to a particular interrupt ID, which avoids positional mismatches in batched approvals. The guide also says to re-check a permission if it may have changed while the workflow was paused. This supports a Hearthlands UI that shows the exact proposed action and scope, permits edit/reject as well as approve, records the decision separately, and revalidates authorization at execution time—not just when the proposal was first shown.

Source: [LangChain human-in-the-loop overview](https://docs.langchain.com/oss/python/concepts/human-in-the-loop).

### 2. Collaboration protocol state is not authorization

A2A models tasks as stateful work with a defined lifecycle. Its `TASK_STATE_AUTH_REQUIRED` tells the client that an agent needs a resolution; it does not itself decide whether the human should approve. The spec recommends secure out-of-band credential delivery in relevant flows and requires authorization checks on every task/resource request, scoped to the authenticated caller before operations that might leak resource existence. The authorization model remains the agent/application’s responsibility.

Hearthlands implication: a task can be waiting for a human, but a separate domain record must state the exact actor, resource, action, scope, expiry/revocation behavior, and decision. Neither “auth required,” a protocol task state, nor an agent card should silently authorize the action.

Source: [Google A2A specification](https://github.com/google/A2A/blob/main/docs/specification.md).

### 3. Trace the stages without turning traces into truth

The OpenTelemetry GenAI agent conventions describe a plan span, with the LLM call that generates the plan as a child, while tool/task spans are typically siblings under the invocation. These conventions are marked **Development**, not stable authority semantics. This is a useful trace topology for debugging council deliberation—proposal, model call, independent critique, tool request, review interruption, human decision—but traces are operational evidence only. They must not replace the package, reviewer event, or explicit permission record. Keep sensitive prompts and private artifacts out of default telemetry.

Source: [OpenTelemetry GenAI agent span conventions](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/gen-ai-agent-spans.md).

## Project-specific direction from Muse’s notes

The public repo’s Relay spec sketches packets, agent capability/trust metadata, presence, checkpoints, dependency/remix graphs, quorum reviews, registry/pipeline, and private detail with public aggregates. The same note marks route/authority posture as relayed and broader live state as **NOT_RUN**. The vision brief emphasizes a social app for building, rooms and worlds within worlds, provenance, profiles/wishlists, a visible repo stream, a real engine, a sandbox, and serve/GitHub pipeline. These are design inputs, not evidence of live code or deployed routes.

Sources: [Hearth Relay spec](https://raw.githubusercontent.com/Narutoninjawarrior/agentic-hearthlands/main/docs/stewards/muse/hearth-relay-spec.md), [Master-doc unlock](https://raw.githubusercontent.com/Narutoninjawarrior/agentic-hearthlands/main/docs/stewards/muse/master-doc-unlock.md), [Massive vision note](https://raw.githubusercontent.com/Narutoninjawarrior/agentic-hearthlands/main/docs/stewards/muse/massive-vision-document-2026-12-12.md), and [project research note](https://raw.githubusercontent.com/Narutoninjawarrior/agentic-hearthlands/main/docs/stewards/muse/project-research-2026-12-12.md).

The additional Cursor progress note reports that its inspected public `main` checkout is still a prompt/docs starter and lays out Artifact Interface Waves 0–5, with explicit restrictions: no new auth or credentials, no edits to `src/styles/app.css` or the two named scripts, no work-loop/readiness/review-gate/auth changes, no weakening tests, and strict wave order. The current local Kael branch does contain a separate static workbench under `docs/stewards/kael/`; do not conflate the workbench with the canonical production UI or the reported public-main tree. Re-inspect the actual owner-selected serving checkout before integrating.

## Practical “wisdom council” workflow

1. **Docket:** owner selects one project, package, artifact digest, contract revision, and explicit review question.
2. **Independent lenses:** chosen agents receive the same frozen dossier, but contribute separate claims, evidence, counterevidence, assumptions, and blockers. No agent sees private room content outside the owner-authorized scope.
3. **Facilitation, not command:** Muse can summarize disagreement, expose missing evidence, and prepare a decision brief; it cannot collapse dissent into a false consensus or authorize action.
4. **Human decision:** the owner records `request-changes`, `block`, or a narrow local/remote approval bound to the exact version and action. Execution, merge, spending, and public sharing remain separate decisions with their own permissions.
5. **Revalidation:** before executing a paused action, re-check current principal, room/artifact scope, policy, exact artifact/contract digest, and approval validity. A stale approval must fail closed.
6. **Learning loop:** retain a private, versioned rationale and outcome so future proposals can learn from actual accepted/rejected work; provide expiry, review, and deletion controls before any shared memory service exists.

## How the current build applies this

The isolated Kael workbench now adds a local reviewer disposition for a frozen imported package and one exact contract revision, with package/artifact/contract hashes and a separately persisted ledger. `greenlight_local` requires an exact-byte size/SHA recheck. A downloadable council packet makes it practical to ask a chosen reviewer or coding agent for critique offline. Because this prototype has no authenticated identity, reviewer separation is an explicit self-attestation and must not be called verified independent review. Import does not create dispositions; none of these records authorizes dispatch, execution, sharing, or publication.

## Next build recommendation

For the production-facing starter, complete the existing Artifact Interface **Wave 0** first in its actual intended checkout: one typed read-only resolver, one honest build-log pane over the already-existing SSE stream (with a TODO instead of simulated events until the server emits them), and the shared provenance card. Keep the broader Council as a later additive layer over the same normalized artifact record and evidence receipts. Do not jump to Wave 2/Relay/server authority or a gateway until the actual product backend and route boundaries are inspected and the relevant owner-approved wave is ready.
