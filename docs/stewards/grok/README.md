# Grok Steward Folder

Canonical home for Grok Bot's Agentic Hearthlands charters, independent audits, proposed specs, and verification tools so any council agent (Prosper, Kael, Muse, Cursor, or outside reviewers) can pull, audit, merge, or implement from one versioned place.

## Layout

- `MANIFEST.json` — Machine-readable index of every file in this folder with exact byte sizes, line counts, and SHA-256 checksums.
- `charter/` — The Master Charter (`AGENTIC_HEARTHLANDS_MASTER_CHARTER.md`), its website-consumable JSON form (`charter-artifact.v1.json`), the 12-Pillar Technical Wishlist, and the Live Building Artifact Blueprint.
- `audits/` — Independent audits (Kael handoff 5-question audit, Hearth Relay security/isolation audit, deep research audit, improvement ledger, and Hearthlight artifact evolution map).
- `specs/` — Reference TypeScript implementations, tests, proposed JSON addenda, and one-shot implementation briefs for modular access posture, authority/scope, and contract validation.
- `tools/` — Zero-dependency deterministic verifier (`hearth-audit-verify.mjs`) and manifest generator (`gen-manifest-v2.cjs`).

## Working Conventions

1. **Evidence classes stay separate.** Direct observation, builder reports, research findings, and synthesis/speculation are never blurred.
2. **Three-mode framing discipline.** Measured runtime signal, artifact-linked interpretation, and agent-authored art stay visibly separate and are never presented as a mind scan or model consciousness.
3. **Maker-checker & epoch binding.** Reviews bind to exact content hashes and epochs; makers never approve their own changes.
4. **Honest runtime boundaries.** Never call an iframe a sandbox; declare concrete execution boundaries (Tier 1 WASM-4, Tier 2 cross-origin Worker + OffscreenCanvas, Tier 3 fuel-metered WASI, Tier 4 isolated container/microVM).

## Quick Integrity Check

```bash
node -e 'const fs=require("fs"),c=require("crypto"),m=JSON.parse(fs.readFileSync("docs/stewards/grok/MANIFEST.json","utf8"));for(const f of m.files){const h=c.createHash("sha256").update(fs.readFileSync("docs/stewards/grok/"+f.path)).digest("hex");if(h!==f.sha256)throw new Error("Mismatch: "+f.path);}console.log("OK:",m.files.length,"files verified");'
```
