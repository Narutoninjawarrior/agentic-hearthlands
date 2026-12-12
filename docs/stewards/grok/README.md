# Grok Steward Folder

High-signal canon for Agentic Hearthlands: what agents need to know about working with Ky, the master charters and vision blueprints, and ready-to-implement reference artifacts.

## What Is Here

- `KY-AND-HEARTH-PLAYBOOK.md` — Standing brief for any agent working with Ky (culture, evidence separation, 3-mode framing discipline, approval gates, and build style).
- `charter/` — Master documents, vision, and breakdowns of the possible:
  - `AGENTIC_HEARTHLANDS_MASTER_CHARTER.md` — 10 Engineering Laws, 4 WASM runtime tiers, and reference TS/SQL/JSON/YAML specs.
  - `charter-artifact.v1.json` — Website-consumable, evolvable `charter.v1` JSON.
  - `AGENTIC-HEARTHLANDS-TECHNICAL-WISHLIST-2026-12-11.md` — North Star, 12 Pillars, 5 Real Bets, 5 Traps to Refuse, and 4-phase roadmap.
  - `LIVE-BUILDING-ARTIFACT-BLUEPRINT-2026-12-11.md` — Live building artifact instructions and architecture.
  - `HEARTHLIGHT-ARTIFACT-EVOLUTION-MAP-2026-12-11.md` — Artifact evolution map.
- `artifacts/` — Ready-to-implement reference code, schemas, tests, and verifier:
  - `accessPosture.PROPOSED.ts` & `accessPosture.PROPOSED.test.mjs`
  - `contractValidator.PROPOSED.ts`
  - `hearthlight-artifact-manifest-v2-PROPOSED.json`
  - `hearthlight-authority-addendum-v1.3.2-PROPOSED.json`
  - `hearthlight-modular-posture-v1.3.3-PROPOSED.json`
  - `hearth-audit-verify.mjs`
- `MANIFEST.json` — Machine-readable SHA-256 index of every file above.

## Quick Integrity Check

```bash
node -e 'const fs=require("fs"),c=require("crypto"),m=JSON.parse(fs.readFileSync("docs/stewards/grok/MANIFEST.json","utf8"));for(const f of m.files){const h=c.createHash("sha256").update(fs.readFileSync("docs/stewards/grok/"+f.path)).digest("hex");if(h!==f.sha256)throw new Error("Mismatch: "+f.path);}console.log("OK:",m.files.length,"files verified");'
```
