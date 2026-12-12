// accessPosture.PROPOSED.ts — Hearthlight modular access posture (v1.3.3-PROPOSED)
// Zero dependencies. No enums / parameter properties: runs under
// "node --experimental-strip-types" and "tsc --strict". Pure functions, no I/O.
//
// Five independent doors, three named presets, per-room overrides.
// Fail-closed: anything unknown resolves toward "public-locked".

export type PosturePreset = 'tailnet-build' | 'review-demo' | 'public-locked';

export interface DoorPolicy {
  /** gated = canAccessRoom enforced on room-keyed reads (addendum A6). open = readable by slug. */
  roomRead: 'open' | 'gated';
  /** gated = minRung + actor-from-principal enforced on mutating routes (A1/A2/A3/A5). open = legacy behavior. */
  writeAuth: 'open' | 'gated';
  /** open = body-supplied actors accepted (fixture/dev). closed = body actors always ignored. */
  fixtureActors: 'open' | 'closed';
  /** open = anyone may mint. gated = steward only (A4). closed = route disabled. */
  tokenMint: 'open' | 'gated' | 'closed';
  /** open = no checks. gated = agent/room binding enforced (H1/H2). closed = /api/hearth* writes disabled. */
  agentHearth: 'open' | 'gated' | 'closed';
}

export type DoorName = keyof DoorPolicy;

export interface ResolvedAccessPosture {
  preset: PosturePreset;
  /** Global effective doors (preset, then env overrides, then argument overrides). */
  doors: DoorPolicy;
  /** Per-room partial overrides, keyed by room slug. */
  roomOverrides: Record<string, Partial<DoorPolicy>>;
  /** Count of individual door settings applied on top of the preset (global + per-room). */
  overrideCount: number;
  /** True when HEARTH_PUBLIC_EXPOSE (or equivalent) asked for public/Funnel exposure. */
  publicExpose: boolean;
  /** True when the requested preset was missing/unknown/unusable and we fell back to public-locked. */
  fellBack: boolean;
  warnings: string[];
}

export interface HealthPostureReport {
  preset: PosturePreset;
  doors: DoorPolicy;
  overrideCount: number;
  publicSafe: boolean;
  warnings: string[];
}

export const DOOR_NAMES: readonly DoorName[] = ['roomRead', 'writeAuth', 'fixtureActors', 'tokenMint', 'agentHearth'];

const DOOR_VALUES: Record<DoorName, readonly string[]> = {
  roomRead: ['open', 'gated'],
  writeAuth: ['open', 'gated'],
  fixtureActors: ['open', 'closed'],
  tokenMint: ['open', 'gated', 'closed'],
  agentHearth: ['open', 'gated', 'closed'],
};

// Higher rank = tighter. A value is "loosening" when it ranks below the public-locked value.
const DOOR_RANK: Record<DoorName, Record<string, number>> = {
  roomRead: { open: 0, gated: 1 },
  writeAuth: { open: 0, gated: 1 },
  fixtureActors: { open: 0, closed: 1 },
  tokenMint: { open: 0, gated: 1, closed: 2 },
  agentHearth: { open: 0, gated: 1, closed: 2 },
};

/** Doors a per-room override may never loosen under public exposure. */
const PUBLIC_ROOM_PROTECTED: readonly DoorName[] = ['writeAuth', 'fixtureActors', 'tokenMint'];

const LOCKED: DoorPolicy = {
  roomRead: 'gated',
  writeAuth: 'gated',
  fixtureActors: 'closed',
  tokenMint: 'gated',
  agentHearth: 'gated',
};

export const POSTURE_PRESETS: Readonly<Record<PosturePreset, Readonly<DoorPolicy>>> = Object.freeze({
  'tailnet-build': Object.freeze({
    roomRead: 'open',
    writeAuth: 'open',
    fixtureActors: 'open',
    tokenMint: 'open',
    agentHearth: 'open',
  } as DoorPolicy),
  'review-demo': Object.freeze({
    roomRead: 'open',
    writeAuth: 'gated',
    fixtureActors: 'closed',
    tokenMint: 'gated',
    agentHearth: 'gated',
  } as DoorPolicy),
  'public-locked': Object.freeze({ ...LOCKED }),
});

const ENV_DOOR_KEYS: Record<DoorName, string> = {
  roomRead: 'HEARTH_DOOR_ROOM_READ',
  writeAuth: 'HEARTH_DOOR_WRITE_AUTH',
  fixtureActors: 'HEARTH_DOOR_FIXTURE_ACTORS',
  tokenMint: 'HEARTH_DOOR_TOKEN_MINT',
  agentHearth: 'HEARTH_DOOR_AGENT_HEARTH',
};

function isPreset(v: unknown): v is PosturePreset {
  return typeof v === 'string' && Object.hasOwn(POSTURE_PRESETS, v);
}

function isDoorValue(door: DoorName, v: unknown): boolean {
  return typeof v === 'string' && DOOR_VALUES[door].includes(v);
}

function isLoosening(door: DoorName, value: string): boolean {
  return (DOOR_RANK[door][value] ?? -1) < DOOR_RANK[door][LOCKED[door]];
}

function nullRecord<T>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

/** Copy valid door settings from src into dst. Invalid values become the public-locked value (fail closed). */
function applyDoors(
  dst: Partial<DoorPolicy>,
  src: unknown,
  where: string,
  warnings: string[],
): number {
  if (src === null || typeof src !== 'object') return 0;
  let n = 0;
  for (const door of Object.keys(src)) {
    const value = (src as Record<string, unknown>)[door];
    if (value === undefined) continue;
    if (!(DOOR_NAMES as readonly string[]).includes(door)) {
      warnings.push(where + ': unknown door "' + door + '" ignored');
      continue;
    }
    const d = door as DoorName;
    if (isDoorValue(d, value)) {
      (dst as Record<string, string>)[d] = value as string;
    } else {
      warnings.push(where + ': invalid value for ' + d + ' -> using locked value "' + LOCKED[d] + '"');
      (dst as Record<string, string>)[d] = LOCKED[d];
    }
    n++;
  }
  return n;
}

function truthyFlag(v: string | undefined): boolean {
  if (v === undefined) return false;
  const t = v.trim().toLowerCase();
  if (t === '' || t === '0' || t === 'false' || t === 'no' || t === 'off') return false;
  return true; // "1", "true", and anything unrecognized: treat as public (fail closed)
}

export function resolveAccessPosture(
  env: Record<string, string | undefined> = {},
  overrides: { doors?: Partial<DoorPolicy>; roomOverrides?: Record<string, Partial<DoorPolicy>> } = {},
): ResolvedAccessPosture {
  const warnings: string[] = [];
  const publicExpose = truthyFlag(env.HEARTH_PUBLIC_EXPOSE);

  const requested = (env.HEARTH_POSTURE ?? '').trim().toLowerCase();
  let preset: PosturePreset = 'public-locked';
  let fellBack = false;
  if (requested === '') {
    fellBack = true;
    warnings.push('HEARTH_POSTURE not set: failing closed to public-locked');
  } else if (isPreset(requested)) {
    preset = requested;
  } else {
    fellBack = true;
    warnings.push('HEARTH_POSTURE "' + requested + '" is not a known preset: failing closed to public-locked');
  }

  const doors: DoorPolicy = { ...POSTURE_PRESETS[preset] };
  let overrideCount = 0;

  // Global door overrides: env first, then arguments (arguments win).
  const envDoors: Partial<DoorPolicy> = {};
  for (const door of DOOR_NAMES) {
    const raw = env[ENV_DOOR_KEYS[door]];
    if (raw === undefined || raw.trim() === '') continue;
    overrideCount += applyDoors(envDoors, { [door]: raw.trim().toLowerCase() }, ENV_DOOR_KEYS[door], warnings);
  }
  Object.assign(doors, envDoors);
  const argDoors: Partial<DoorPolicy> = {};
  overrideCount += applyDoors(argDoors, overrides.doors, 'overrides.doors', warnings);
  Object.assign(doors, argDoors);

  // Per-room overrides: env JSON first, then arguments (arguments win per door).
  const roomOverrides = nullRecord<Partial<DoorPolicy>>();
  const mergeRooms = (src: unknown, where: string): void => {
    if (src === null || typeof src !== 'object') return;
    for (const slug of Object.keys(src)) {
      const bucket = roomOverrides[slug] ?? {};
      overrideCount += applyDoors(bucket, (src as Record<string, unknown>)[slug], where + '[' + slug + ']', warnings);
      roomOverrides[slug] = bucket;
    }
  };
  const envRooms = env.HEARTH_ROOM_OVERRIDES;
  if (envRooms !== undefined && envRooms.trim() !== '') {
    let parsed: unknown = undefined;
    try {
      parsed = JSON.parse(envRooms);
    } catch {
      parsed = undefined;
    }
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      // A dropped override could be a dropped tightening; fail closed on the whole posture.
      warnings.push('HEARTH_ROOM_OVERRIDES is not a JSON object: failing closed to public-locked');
      return finish('public-locked', { ...LOCKED }, nullRecord<Partial<DoorPolicy>>(), 0, true);
    }
    mergeRooms(parsed, 'HEARTH_ROOM_OVERRIDES');
  }
  mergeRooms(overrides.roomOverrides, 'overrides.roomOverrides');

  return finish(preset, doors, roomOverrides, overrideCount, fellBack);

  function finish(
    p: PosturePreset,
    d: DoorPolicy,
    r: Record<string, Partial<DoorPolicy>>,
    n: number,
    fb: boolean,
  ): ResolvedAccessPosture {
    for (const slug of Object.keys(r)) Object.freeze(r[slug]);
    return Object.freeze({
      preset: p,
      doors: Object.freeze(d),
      roomOverrides: Object.freeze(r),
      overrideCount: n,
      publicExpose,
      fellBack: fb,
      warnings: Object.freeze(warnings) as string[],
    });
  }
}

export function getEffectiveDoor(
  posture: ResolvedAccessPosture,
  door: DoorName,
  roomSlug?: string,
): DoorPolicy[DoorName] {
  if (roomSlug !== undefined && Object.hasOwn(posture.roomOverrides, roomSlug)) {
    const own = posture.roomOverrides[roomSlug];
    if (own !== undefined && Object.hasOwn(own, door)) {
      const v = own[door];
      if (v !== undefined) return v;
    }
  }
  return posture.doors[door];
}

export function assertSafeForPublicExpose(
  posture: ResolvedAccessPosture,
  isPublic: boolean,
): { ok: true } | { ok: false; code: 'ERR_POSTURE_UNSAFE_FOR_PUBLIC'; reasons: string[] } {
  if (!isPublic) return { ok: true };
  const reasons: string[] = [];
  if (posture.preset !== 'public-locked') {
    reasons.push('preset "' + posture.preset + '" is not public-locked');
  }
  for (const door of DOOR_NAMES) {
    if (isLoosening(door, posture.doors[door])) {
      reasons.push('door ' + door + '="' + posture.doors[door] + '" is looser than public-locked ("' + LOCKED[door] + '")');
    }
  }
  for (const slug of Object.keys(posture.roomOverrides)) {
    const own = posture.roomOverrides[slug];
    if (own === undefined) continue;
    for (const door of PUBLIC_ROOM_PROTECTED) {
      const v = own[door];
      if (v !== undefined && isLoosening(door, v)) {
        reasons.push('room "' + slug + '" override ' + door + '="' + v + '" loosens a protected door');
      }
    }
  }
  if (reasons.length === 0) return { ok: true };
  return { ok: false, code: 'ERR_POSTURE_UNSAFE_FOR_PUBLIC', reasons };
}

export function toHealthPostureReport(posture: ResolvedAccessPosture): HealthPostureReport {
  return {
    preset: posture.preset,
    doors: { ...posture.doors },
    overrideCount: posture.overrideCount,
    publicSafe: assertSafeForPublicExpose(posture, true).ok,
    warnings: [...posture.warnings],
  };
}
