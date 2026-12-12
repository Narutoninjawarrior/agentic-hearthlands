# Local Coordination Slice — Decision Log

1. **Keep Hearthlands-owned authority.** Adopt Abacus and other products as optional tools; do not make them the source of profile identity, artifact provenance, approval or publication state.
2. **Local data first.** Store records and event journal in SQLite for one host/local filesystem. Presence remains expiring and local-only. No remote sync or account model is implemented.
3. **Use typed records.** Versioned closed schemas cover profiles, all twenty wishlist items, presence, work contracts and artifact handoffs. Existing Wave 0 interfaces remain the canonical source for artifact resolution/provenance/build logs.
4. **Treat claims as claims.** Profile relationships and maker/checker identities are unverified labels. A SHA field is declared metadata; the prototype does not hash handoff bytes.
5. **Use leases only to coordinate.** `BEGIN IMMEDIATE`, TTL, and monotonic fencing token support local claim/reclaim/heartbeat/release. Leases are not authority, approval, or proof of completed external actions.
6. **Keep repo evidence read-only and bounded.** The repo stream executes fixed Git status/revision commands only. It does not run build/test scripts or read file contents beyond git metadata.
7. **No execution or provider integration.** No shell task runner, model call, Abacus API, visual workflow engine, browser, deployment, external call, or spend is enabled.
8. **Evidence stays honest.** Focused local test results are for this prototype only. f88’s reported PASS remains relayed and full/live remains NOT_RUN.
