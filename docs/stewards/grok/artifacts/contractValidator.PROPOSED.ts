// contractValidator.PROPOSED.ts — Grok Bot proposal, 2026-12-11. NOT applied to any checkout.
// Drop-in replacement candidate for shared/contractValidator.ts in hearthlands-f88.
// Why: the current validator only checks format/version/rooms-non-empty/roomContract-present, so
// modular-rooms-v1.3.1.json passes even though all 16 rooms omit 7 of the 13 fields its own
// roomContract.requiredFields declares. This version enforces the contract against itself.

export interface ContractValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const ROOM_STATUSES = ['live-here', 'external', 'on-the-site', 'designed', 'catalogued'] as const;
const NEVER_GRANTED_REQUIRED = ['accept', 'grant', 'spend', 'speak_as', 'invite'] as const;

function fieldKey(spec: unknown): string {
  // requiredFields entries look like "slug (stable, unique — ...)"; the key is the first token.
  return String(spec ?? '').trim().split(/\s+/)[0] ?? '';
}

export function validateModularRoomsContract(raw: unknown, opts: { strictRooms?: boolean } = {}): ContractValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Contract must be an object.'], warnings };
  const obj = raw as Record<string, unknown>;
  if (obj.format !== 'hearthlands-room-contract/1') errors.push('format must be hearthlands-room-contract/1');
  if (typeof obj.version !== 'string' || !obj.version.trim()) errors.push('version is required');
  const rc = obj.roomContract as { requiredFields?: unknown[] } | undefined;
  if (!rc || typeof rc !== 'object') errors.push('roomContract is required');
  const required = Array.isArray(rc?.requiredFields) ? rc!.requiredFields.map(fieldKey).filter(Boolean) : [];
  if (rc && !required.length) errors.push('roomContract.requiredFields must be a non-empty array');
  if (!Array.isArray(obj.rooms) || obj.rooms.length === 0) {
    errors.push('rooms must be a non-empty array');
  } else {
    const seen = new Set<string>();
    const missingByField: Record<string, number> = {};
    obj.rooms.forEach((room, i) => {
      const r = (room ?? {}) as Record<string, unknown>;
      const slug = typeof r.slug === 'string' ? r.slug.trim() : '';
      if (!slug) errors.push('rooms[' + i + '].slug is required');
      else if (seen.has(slug)) errors.push('duplicate room slug "' + slug + '" (registry dedupe key)');
      else seen.add(slug);
      if (r.status !== undefined && !(ROOM_STATUSES as readonly string[]).includes(String(r.status))) {
        errors.push('rooms[' + i + '] (' + slug + ') has unknown status "' + String(r.status) + '"');
      }
      for (const k of required) {
        const v = r[k];
        if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) missingByField[k] = (missingByField[k] ?? 0) + 1;
      }
    });
    for (const [k, n] of Object.entries(missingByField)) {
      const msg = n + '/' + obj.rooms.length + ' rooms are missing required field "' + k + '"';
      (opts.strictRooms === false ? warnings : errors).push(msg);
    }
  }
  if (!obj.authority) warnings.push('no authority section: contract does not state who may mutate rooms, decide applications, or read room-scoped work');
  return { ok: errors.length === 0, errors, warnings };
}

export function validateAgentHearthContract(raw: unknown): ContractValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!raw || typeof raw !== 'object') return { ok: false, errors: ['Contract must be an object.'], warnings };
  const obj = raw as Record<string, unknown>;
  if (obj.name !== 'agent-hearth-interface') errors.push('name must be agent-hearth-interface');
  if (typeof obj.contract_version !== 'string' || !obj.contract_version.trim()) errors.push('contract_version is required');
  const verbs = Array.isArray(obj.verbs) ? obj.verbs.map(String) : [];
  const never = Array.isArray(obj.never_granted) ? obj.never_granted.map(String) : [];
  if (!verbs.length) errors.push('verbs must be a non-empty array');
  for (const v of NEVER_GRANTED_REQUIRED) if (!never.includes(v)) errors.push('never_granted must include ' + v);
  const overlap = verbs.filter((v) => never.includes(v));
  if (overlap.length) errors.push('verbs and never_granted overlap: ' + overlap.join(', '));
  if (!Array.isArray(obj.routes) || !obj.routes.includes('/hearth')) errors.push('routes must include /hearth');
  if (!obj.authority) warnings.push('no authority section: contract does not bind session agentId to the signed-in owner or roomSlug to canAccessRoom');
  return { ok: errors.length === 0, errors, warnings };
}
