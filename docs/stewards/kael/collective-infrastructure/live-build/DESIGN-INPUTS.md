# Design inputs for the local build

This is a local prototype in Kael's owned folder. The supplied Grok documents are useful design and relayed history, not a current inspection of the f88 serving checkout or proof of an independent audit. The original harness head was observed on the remote at `10a75dd6410dae741dbe40204e662d8ffa4afaab`; this subsequent prototype is local work.

- [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785): deterministic JSON hashing requires defined serialization, Unicode and numeric constraints. An ad-hoc stable serializer is not automatically an interoperable JCS implementation; record the exact algorithm and test vectors before cross-service verification.
- [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789): a PATCH must apply atomically. A requested old epoch or content digest must not overwrite a newer revision. This prototype uses explicit application-level 409 conflicts; [HTTP conditional `If-Match`](https://www.rfc-editor.org/rfc/rfc9110.html#section-13.1.1) has separate standard precondition semantics.
- [WHATWG server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html): reconnection transmits `Last-Event-ID`; event replay needs scoped IDs and an explicit resync outcome when the cursor is unavailable.
- [OWASP authorization guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html): deny by default, validate each request on the server, and apply object-level authorization. A client-side badge, trace, or local SQLite row cannot grant permissions.
- [LangGraph time travel](https://docs.langchain.com/oss/python/langgraph/use-time-travel): replay re-executes later nodes including model calls, requests and interrupts; a recorded-output playback is a different operation. Forking creates a new history without overwriting the earlier checkpoint.
- [LangSmith evaluation concepts](https://docs.langchain.com/langsmith/evaluation-concepts): pinned examples and pairwise review can support regression triage, but an evaluator score is feedback, not a human approval or a capability.

## Boundary choices

The local coordinator's profiles and owner links are unverified claims; presence and fenced leases are local coordination, not delegated authorization. A signed token only means something within its issuer and key-management trust boundary. Local keys and a test issuer do not establish a human identity, current f88 posture, or independent review. A passing parser check does not execute a cart or prove safety or approval.

No hosted tracing product is the authoritative record. A future f88 integration should map these concepts to the existing Relay review ledger after the actual serving checkout has been inspected, rather than promote a second local prototype ledger into authority. A local worktree is not the serving checkout; the current serving checkout and live browser URL are **NOT VERIFIED** in this task.
