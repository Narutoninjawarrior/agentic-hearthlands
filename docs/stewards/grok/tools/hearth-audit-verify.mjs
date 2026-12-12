#!/usr/bin/env node
// hearth-audit-verify.mjs — read-only structural verifier for a Hearthlands checkout.
// Usage: node hearth-audit-verify.mjs <repoPath> [--json]
// Zero dependencies. Reads source files only; never writes, never runs the app,
// never opens .env*, secrets/, .daemon_secrets/, .hearth-data*, or any store.
// Exit 0 = no FAIL (WARN allowed), 1 = at least one FAIL, 2 = usage/repo error.
// These are static heuristics: a PASS means the pattern is present in source,
// not that the behavior was exercised. Confirm FAILs by reading the cited lines.
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const repoArg = args.find((a) => !a.startsWith('--'));
if (!repoArg) { console.error('usage: node hearth-audit-verify.mjs <repoPath> [--json]'); process.exit(2); }
const repo = resolve(repoArg);
if (!existsSync(repo) || !statSync(repo).isDirectory()) { console.error('not a directory: ' + repo); process.exit(2); }
const FORBIDDEN = [/(^|[\\/])\.env/i, /(^|[\\/])secrets[\\/]/i, /\.daemon_secrets/i, /\.hearth-data/i, /firebase-admin\.json$/i, /agent_solis_wallet/i, /fp_b4975479/i];

const results = [];
const add = (id, status, title, detail = '') => results.push({ id, status, title, detail });
function src(rel) {
  if (FORBIDDEN.some((re) => re.test(rel))) throw new Error('refusing to read protected path ' + rel);
  const p = join(repo, rel);
  return existsSync(p) ? readFileSync(p, 'utf8').replace(/\r\n/g, '\n') : null;
}
const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
const esc = (s) => s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');

// Extract a brace-balanced block starting at the first "{" at/after idx (ignores strings/comments roughly).
function blockFrom(text, idx) {
  const start = text.indexOf('{', idx);
  if (start < 0) return '';
  let depth = 0, i = start, q = null;
  for (; i < text.length; i++) {
    const ch = text[i], prev = text[i - 1];
    if (q) { if (ch === q && prev !== '\\') q = null; continue; }
    if (ch === "'" || ch === '"' || ch === '\u0060') { q = ch; continue; }
    if (ch === '/' && text[i + 1] === '/') { i = text.indexOf('\n', i); if (i < 0) break; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return text.slice(start);
}
// Handler body for app.<method>('<path>', ...) -> text up to the next top-level "app." route registration.
function handlers(appText, pathRe) {
  const out = [];
  const re = /app\.(get|post|put|delete|patch|all)\(\s*(['"\u0060])([^'"\u0060]+)\2/g;
  const marks = [];
  let m;
  while ((m = re.exec(appText))) marks.push({ method: m[1].toUpperCase(), path: m[3], idx: m.index });
  marks.forEach((mk, i) => {
    if (!pathRe.test(mk.path)) return;
    const end = i + 1 < marks.length ? marks[i + 1].idx : Math.min(appText.length, mk.idx + 6000);
    out.push({ ...mk, line: lineOf(appText, mk.idx), body: appText.slice(mk.idx, end) });
  });
  return out;
}

// ---------- 1. Route parity ----------
(function routeParity() {
  const routes = src('shared/routes.ts');
  const parser = src('src/lib/appRoutes.ts');
  const app = src('src/App.tsx');
  if (!routes || !parser || !app) { add('R0', 'WARN', 'Route parity skipped', 'missing shared/routes.ts, src/lib/appRoutes.ts or src/App.tsx'); return; }
  const block = routes.match(/SPA_ROUTE_PREFIXES\s*=\s*\[([\s\S]*?)\]/);
  if (!block) { add('R0', 'WARN', 'SPA_ROUTE_PREFIXES not found'); return; }
  const prefixes = [...new Set([...block[1].matchAll(/'([^']+)'/g)].map((x) => x[1]))].filter((p) => p !== '/');
  const ghosts = prefixes.filter((p) => !new RegExp("['\"\u0060]" + esc(p) + "(['\"\u0060/?])").test(parser));
  if (ghosts.length) add('R1', 'WARN', 'SPA prefixes allowed by the server but never parsed by the client (ghost routes)', ghosts.join(', ') + ' — server returns 200 shell, client renders fallback/not_found');
  else add('R1', 'PASS', 'Every SPA prefix in shared/routes.ts is parsed in src/lib/appRoutes.ts', prefixes.length + ' prefixes');
  const dup = [...block[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).filter((p, i, a) => a.indexOf(p) !== i);
  if (dup.length) add('R2', 'WARN', 'Duplicate SPA prefixes in shared/routes.ts', [...new Set(dup)].join(', '));
  const pages = [...new Set([...parser.matchAll(/page:\s*'([a-z0-9_]+)'/g)].map((x) => x[1]))];
  const allowUnmounted = new Set(['not_found']);
  const unmounted = pages.filter((p) => !allowUnmounted.has(p) && !new RegExp("['\"]" + esc(p) + "['\"]").test(app));
  if (unmounted.length) add('R3', 'WARN', 'Parser page kinds with no literal reference in src/App.tsx (may be rendered indirectly — check)', unmounted.join(', '));
  else add('R3', 'PASS', 'Every parsed page kind is referenced in src/App.tsx', pages.length + ' page kinds');
  const buildParsed = /['"]\/build['"]/.test(parser), buildMounted = /page\s*===\s*'build'/.test(app);
  if (prefixes.includes('/build')) {
    if (buildParsed && buildMounted) add('R4', 'PASS', '/build is allowlisted, parsed and mounted');
    else add('R4', 'FAIL', '/build is allowlisted in shared/routes.ts but not wired', 'parsed=' + buildParsed + ' mounted=' + buildMounted);
  }
})();

// ---------- 2. Access-control parity ----------
let appText = src('server/app.ts');
(function access() {
  if (!appText) { add('A0', 'WARN', 'server/app.ts not found'); return; }
  const roomGet = handlers(appText, /^\/api\/work-loop\/:roomSlug$/).filter((h) => h.method === 'GET');
  if (!roomGet.length) add('A1', 'WARN', 'GET /api/work-loop/:roomSlug not found');
  for (const h of roomGet) {
    if (/canAccessRoom\s*\(/.test(h.body)) add('A1', 'PASS', 'GET /api/work-loop/:roomSlug checks canAccessRoom', 'server/app.ts:' + h.line);
    else add('A1', 'FAIL', 'GET /api/work-loop/:roomSlug has no canAccessRoom check — invite-only room tasks, versions and reviews readable by slug', 'server/app.ts:' + h.line);
  }
  // Other GETs keyed by a room slug param with no room gate.
  const slugGets = handlers(appText, /:(roomSlug|slug|roomId)\b/).filter((h) => h.method === 'GET' && h.path !== '/api/work-loop/:roomSlug');
  const ungated = slugGets.filter((h) => !/canAccessRoom|ERR_ROOM_NOT_VISIBLE|checkPermission|requireSteward|isSteward|ERR_UNAUTHENTICATED|ERR_AUTH_REQUIRED|requesterId/.test(h.body));
  if (ungated.length) add('A2', 'WARN', ungated.length + ' other GET routes keyed by a room slug show no room gate in the handler (review; some rooms may be intentionally public)', ungated.slice(0, 12).map((h) => h.path + '@' + h.line).join(', ') + (ungated.length > 12 ? ' …' : ''));
  else add('A2', 'PASS', 'All room-slug GET handlers show a gate', slugGets.length + ' handlers');

  // A6: minRung declared in shared/routes.ts PUBLIC_API_ROUTES but no auth visible in the handler.
  const routesText = src('shared/routes.ts') || '';
  const specs = [...routesText.matchAll(/\{\s*method:\s*'(GET|POST|PUT|DELETE)',\s*path:\s*'([^']+)',\s*minRung:\s*'([a-z]+)'/g)].map((m) => ({ method: m[1], path: m[2], rung: m[3] }));
  const authAny = /cryptoVerify\(|c\.get\(\s*'principal'\s*\)|resolveSessionOrFixtureActor|checkPermission|require[A-Z]\w*\(\s*c|isSteward|ERR_UNAUTHENTICATED|ERR_AUTH_REQUIRED|principal/;
  const unenforced = [];
  for (const sp of specs) {
    if (sp.rung === 'visitor') continue;
    const hs = handlers(appText, new RegExp('^' + esc(sp.path) + '$')).filter((h) => h.method === sp.method);
    for (const h of hs) if (!authAny.test(h.body)) unenforced.push({ ...sp, line: h.line });
  }
  const severe = unenforced.filter((u) => u.method !== 'GET' && (u.rung === 'steward' || u.rung === 'builder' || u.rung === 'member' || u.rung === 'contributor'));
  const mild = unenforced.filter((u) => !severe.includes(u));
  if (severe.length) add('A6', 'FAIL', 'Mutating routes declared above visitor rung in shared/routes.ts with no auth in the handler (minRung is documentation only — nothing enforces it)', severe.map((u) => u.method + ' ' + u.path + ' [' + u.rung + ']@' + u.line).join(', '));
  else add('A6', 'PASS', 'Every mutating route above visitor rung shows an auth check', specs.length + ' specs');
  if (mild.length) add('A7', 'WARN', 'GET routes declared above visitor rung with no auth in the handler', mild.slice(0, 15).map((u) => u.path + ' [' + u.rung + ']@' + u.line).join(', ') + (mild.length > 15 ? ' … (' + mild.length + ' total)' : ''));
  const hearth = handlers(appText, /^\/api\/hearth(\/|$)/);
  if (!hearth.length) { add('A3', 'SKIP', 'No /api/hearth* endpoints in server/app.ts (Agent Hearth not present in this checkout)'); return; }
  const authRe = /c\.get\(\s*'principal'\s*\)|resolveSessionOrFixtureActor|checkPermission|requireAuth|ERR_AUTH_REQUIRED|authenticate/;
  const noAuth = hearth.filter((h) => h.method !== 'GET' && !authRe.test(h.body));
  const getNoAuth = hearth.filter((h) => h.method === 'GET' && !authRe.test(h.body));
  if (noAuth.length) add('A3', 'FAIL', 'Mutating /api/hearth* handlers with no visible principal/auth check', noAuth.map((h) => h.method + ' ' + h.path + '@' + h.line).join(', '));
  else add('A3', 'PASS', 'Every mutating /api/hearth* handler references a principal/auth check', hearth.length + ' handlers');
  if (getNoAuth.length) add('A4', 'WARN', 'GET /api/hearth* handlers readable without auth (confirm intended)', getNoAuth.map((h) => h.path + '@' + h.line).join(', '));
  const fixtureMut = hearth.filter((h) => /x-hearth-actor|body\.(actorId|agentId|principalId)/.test(h.body) && !/isFixtureActorAllowed|resolveSessionOrFixtureActor/.test(h.body));
  if (fixtureMut.length) add('A5', 'FAIL', '/api/hearth* trusts a caller-supplied actor id outside the fixture gate', fixtureMut.map((h) => h.path + '@' + h.line).join(', '));
})();

// ---------- 3. Room-scope safety ----------
(function roomScope() {
  const r = src('src/data/artifactDetailResolve.ts');
  if (!r) { add('S0', 'WARN', 'src/data/artifactDetailResolve.ts not found'); }
  else {
    const i = r.indexOf('function findWorkLoopTask');
    const body = i >= 0 ? blockFrom(r, r.indexOf(')', r.indexOf('roomHint', i)) ) : '';
    const scansAll = /for\s*\(\s*const\s+\w+\s+of\s+WORK_LOOP_ROOM_SLUGS\s*\)/.test(body);
    const pushesHintThenAll = scansAll && /push\(\s*cleanHint\s*\)/.test(body) && !/return\s+null|resolveWorkLoopRoomScope|scope/i.test(body.split(/for\s*\(\s*const\s+\w+\s+of\s+WORK_LOOP_ROOM_SLUGS/)[0]);
    const checksTaskRoom = /\.roomSlug\s*(===|!==)|room_slug\s*(===|!==)/.test(body);
    if (i < 0) add('S1', 'WARN', 'findWorkLoopTask not found');
    else if (pushesHintThenAll) add('S1', 'FAIL', 'findWorkLoopTask tries the room hint, then falls through to every allowlisted room — a wrong/stale ?room= resolves another room\'s task', 'src/data/artifactDetailResolve.ts:' + lineOf(r, i));
    else if (!checksTaskRoom) add('S1', 'WARN', 'findWorkLoopTask does not verify the returned task\'s own roomSlug', 'src/data/artifactDetailResolve.ts:' + lineOf(r, i));
    else add('S1', 'PASS', 'findWorkLoopTask is scoped and checks the task\'s roomSlug', 'src/data/artifactDetailResolve.ts:' + lineOf(r, i));
  }
  const wl = src('server/lib/work_loop.ts');
  if (!wl) { add('S2', 'WARN', 'server/lib/work_loop.ts not found'); return; }
  const fi = wl.indexOf('export function getTaskRunReadiness');
  if (fi < 0) { add('S2', 'WARN', 'getTaskRunReadiness not found'); return; }
  const fbody = blockFrom(wl, wl.indexOf(')', wl.indexOf('taskId', fi)) + 1);
  const ii = wl.indexOf('interface TaskRunReadinessReport');
  const ibody = ii >= 0 ? blockFrom(wl, ii) : '';
  const selRoom = /room_slug/.test(fbody), retRoom = /roomSlug/.test(fbody), ifRoom = /roomSlug/.test(ibody);
  if (selRoom && retRoom && ifRoom) add('S2', 'PASS', 'getTaskRunReadiness reads room_slug and returns roomSlug', 'server/lib/work_loop.ts:' + lineOf(wl, fi));
  else add('S2', 'FAIL', 'getTaskRunReadiness does not return roomSlug — client canonical room scoping (rd.roomSlug) is dead against the real server', 'server/lib/work_loop.ts:' + lineOf(wl, fi) + ' (selects room_slug=' + selRoom + ', returns roomSlug=' + retRoom + ', interface has roomSlug=' + ifRoom + ')');
  const resolver = src('src/data/artifactResolver.ts');
  if (resolver && /rd\??\.roomSlug/.test(resolver) && !(selRoom && retRoom)) add('S3', 'WARN', 'artifactResolver.ts relies on readiness roomSlug that the server never sends (fixture-only behavior)', 'src/data/artifactResolver.ts');
})();

// ---------- 4. Agent Hearth invariants ----------
(function agentHearth() {
  const ah = src('server/lib/agent_hearth.ts');
  if (!ah) { add('H0', 'SKIP', 'server/lib/agent_hearth.ts not present'); return; }
  const verbs = ['accept', 'grant', 'spend', 'speak_as', 'invite'];
  const missing = verbs.filter((v) => !new RegExp("['\"]" + v + "['\"]").test(ah));
  if (!/ERR_AGENT_HEARTH_NEVER_GRANTED/.test(ah)) add('H1', 'FAIL', 'ERR_AGENT_HEARTH_NEVER_GRANTED not referenced in agent_hearth.ts');
  else if (missing.length) add('H1', 'FAIL', 'Never-granted verbs not listed', missing.join(', '));
  else add('H1', 'PASS', 'All never-granted verbs listed with ERR_AGENT_HEARTH_NEVER_GRANTED');
  // Deny-by-default: a granted-verb allowlist, not just a denylist.
  const allow = /(GRANTED|ALLOWED|SCOPED)_VERBS|allowedVerbs|grantedVerbs/.test(ah);
  add('H2', allow ? 'PASS' : 'WARN', allow ? 'Verb check uses an allowlist' : 'No verb allowlist found — unknown verbs may pass if only a denylist exists');
  const crypto = /createHash\(\s*['"]sha256['"]\s*\)|subtle\.digest\(\s*['"]SHA-256['"]/.test(ah);
  const chain = /prev(ious)?_?[Hh]ash|parentHash|prev_hash/.test(ah);
  if (crypto && chain) add('H3', 'PASS', 'Receipt chain uses SHA-256 with a previous-hash link');
  else add('H3', 'FAIL', 'Receipt chain lacks real SHA-256 hashing or a previous-hash link', 'sha256=' + crypto + ' prevLink=' + chain);
  const sqlite = /db\.prepare|CREATE TABLE|DatabaseSync/.test(ah), mem = /new Map\(|=\s*\[\]\s*;/.test(ah);
  add('H4', sqlite ? 'PASS' : 'WARN', sqlite ? 'Agent Hearth persists to SQLite' : 'Agent Hearth appears in-memory only (sessions/receipts lost on restart)', 'sqlite=' + sqlite + ' inMemory=' + mem);
  if (/HMAC|hmac|sign\(|Ed25519/i.test(ah)) add('H5', 'PASS', 'Receipts are keyed/signed');
  else add('H5', 'WARN', 'Receipt chain is unkeyed hashing: anyone who can write the store can recompute the chain (tamper-evident only against partial edits)');
})();

// ---------- 5. Live-audit UI fixes ----------
(function uiFixes() {
  const s = src('src/components/SignInAndInboxPages.tsx');
  if (s) {
    if (/<code>\s*\{\s*issuedTokenOnce\s*\}\s*<\/code>/.test(s)) add('U1', 'FAIL', 'Seat token rendered raw in the DOM', 'src/components/SignInAndInboxPages.tsx');
    else if (/issuedTokenOnce/.test(s)) add('U1', 'PASS', 'Seat token is not rendered raw');
  }
  const t = src('src/components/TopBar.tsx');
  if (t && /identityMismatch/.test(t)) {
    const gated = /principal\??\.id\)?\s*&&\s*identityMismatch|identityMismatch\s*&&\s*Boolean\(principal|Boolean\(principal\??\.id\)\s*&&\s*identityMismatch/.test(t);
    add('U2', gated ? 'PASS' : 'WARN', gated ? 'Dirty-build banner gated on a signed-in principal' : 'Dirty-build banner not visibly gated on principal (guests may see dirty_build_stamp)');
  }
  const b = src('src/components/BuildRoomPage.tsx');
  if (b && /build-claim-task-btn/.test(b)) {
    const seg = b.slice(b.indexOf('build-claim-task-btn'), b.indexOf('build-claim-task-btn') + 300);
    const gated = /viewerPrincipalId|principal/.test(seg);
    add('U3', gated ? 'PASS' : 'WARN', gated ? 'Claim Task button gated on viewer principal' : 'Claim Task button enabled for guests (disabled only while busy)');
  }
})();

// ---------- report ----------
const order = { FAIL: 0, WARN: 1, PASS: 2, SKIP: 3 };
results.sort((a, b) => order[a.status] - order[b.status] || a.id.localeCompare(b.id));
const counts = results.reduce((m, r) => ((m[r.status] = (m[r.status] || 0) + 1), m), {});
if (asJson) console.log(JSON.stringify({ repo, counts, results }, null, 2));
else {
  console.log('hearth-audit-verify  repo=' + repo);
  for (const r of results) console.log('[' + r.status + '] ' + r.id + ' ' + r.title + (r.detail ? '\n        ' + r.detail : ''));
  console.log('SUMMARY FAIL=' + (counts.FAIL || 0) + ' WARN=' + (counts.WARN || 0) + ' PASS=' + (counts.PASS || 0) + ' SKIP=' + (counts.SKIP || 0));
}
process.exit(counts.FAIL ? 1 : 0);
