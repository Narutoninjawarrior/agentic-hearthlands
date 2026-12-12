# PROSPER ONE-SHOT — Modular Access Posture (f88, local only)

Run this together with AUTHORITY-AND-SCOPE-ONE-SHOT-2026-12-11.md. That prompt builds the guards; this one makes each guard a switchable door.

Checkout: D:\Hearth\hearthlands-f88, branch main, HEAD d518daf, dirty — preserve every existing change, edit surgically, keep each file's CRLF/LF.
Fences: no commit, push, deploy, serve, seat issuance, real-data token minting, or 4210/4250/hearthlands-v1/.hearth-data*/secrets. Tests use createHonoApp(...).request() over temp SQLite only.

Inputs (read-only, in D:\Hearth\tmp\hearthlight-pack\grok-steward-2026-12-11\): hearthlight-modular-posture-v1.3.3-PROPOSED.json (spec), accessPosture.PROPOSED.ts (tested module, 17/17 passing with node --test), accessPosture.PROPOSED.test.mjs.

## Build
1. **Module.** Copy accessPosture.PROPOSED.ts to server/lib/access_posture.ts (drop the PROPOSED suffix; zero deps, keep it pure). Port the .test.mjs to src/data/accessPosture.test.ts (Vitest), unchanged in substance.
2. **Resolve once at boot.** In server/app.ts, call resolveAccessPosture(process.env) once when the app is created and hold it in the app context (c.get('posture') or a closure). Env: HEARTH_POSTURE=tailnet-build|review-demo|public-locked, optional HEARTH_DOOR_* overrides, HEARTH_ROOM_OVERRIDES JSON, HEARTH_PUBLIC_EXPOSE. Unset/unknown means public-locked.
3. **Refuse unsafe public exposure.** At startup, if posture.publicExpose (or the Funnel flag if source already has one) and assertSafeForPublicExpose(posture, true) is not ok, log the reasons and exit non-zero with ERR_POSTURE_UNSAFE_FOR_PUBLIC. Do not touch Tailscale Serve/Funnel config.
4. **Wire each door at the guard the authority one-shot adds.** Read the door with getEffectiveDoor(posture, door, roomSlug) where the route has a room, global otherwise:
   - roomRead: gated enforces canAccessRoom on room-keyed GETs (GET /api/work-loop/:roomSlug etc.); open skips it.
   - writeAuth: gated enforces requireRung and actor = principal.id on the 11 mutating routes; open keeps today's behavior.
   - fixtureActors: closed makes isFixtureActorAllowed always false; open leaves it as today.
   - tokenMint: open anonymous; gated steward only; closed returns 403 ERR_POSTURE_CLOSED for everyone.
   - agentHearth: gated binds agentId to the principal and roomSlug to canAccessRoom on /api/hearth/open; closed returns 403 ERR_POSTURE_CLOSED on state-changing /api/hearth* routes; read-only verb-check stays available.
   Do not add new visibility policy: reuse canAccessRoom, getPrincipalRung, isFixtureActorAllowed as-is.
5. **/api/health.** Add accessPosture: toHealthPostureReport(posture) to the existing /api/health payload. Do not remove or rename existing fields; update the health test.
6. **Default for local scripts.** Set HEARTH_POSTURE=tailnet-build only where the existing dev/tailnet start scripts and e2e harness already run open, so today's workflows and specs keep passing. Anything without it runs public-locked. Say in docs/BUILDER_ACCELERATORS.md (one short section) how to switch.

## Acceptance
- With no HEARTH_POSTURE, /api/health accessPosture is { preset: public-locked, publicSafe: true } and anonymous writes/mints/room reads of invite-only rooms are refused.
- HEARTH_POSTURE=tailnet-build reproduces today's open behavior; existing tests and e2e specs pass with it set.
- HEARTH_POSTURE=review-demo: anonymous browse works, anonymous POST to any of the 11 mutating routes is 401, mint-token anonymous is 401/403, fixture actors are ignored.
- HEARTH_PUBLIC_EXPOSE=1 with tailnet-build or review-demo (or public-locked with a loosened door, or a room override loosening writeAuth/fixtureActors/tokenMint) fails to boot with ERR_POSTURE_UNSAFE_FOR_PUBLIC; clean public-locked boots.
- Doors are independent: review-demo plus HEARTH_DOOR_TOKEN_MINT=open lets anonymous mint work while anonymous application-decide still returns 401.
- A per-room override opens or locks only that room (public-locked + commons roomRead open: anonymous GET /api/work-loop/commons 200, an invite-only room 404).
- Table-driven test over 5 doors x 3 presets proves /api/health doors equal what the guards actually apply.
- tsc --noEmit, touched Vitest files, and the full Vitest suite pass; node --test --experimental-strip-types on the original .mjs still passes against the copied module.

Open decisions left for Ky/Muse (do not decide silently): whether assertSafeForPublicExpose should also refuse per-room agentHearth loosening; whether tailnet-build should keep tokenMint open; whether /api/health stays unauthenticated under public-locked.
