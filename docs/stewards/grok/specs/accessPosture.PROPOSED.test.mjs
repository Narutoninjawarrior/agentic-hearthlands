// node --test --experimental-strip-types accessPosture.PROPOSED.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  POSTURE_PRESETS,
  resolveAccessPosture,
  getEffectiveDoor,
  assertSafeForPublicExpose,
  toHealthPostureReport,
} from './accessPosture.PROPOSED.ts';

const EXPECT = {
  'tailnet-build': { roomRead: 'open', writeAuth: 'open', fixtureActors: 'open', tokenMint: 'open', agentHearth: 'open' },
  'review-demo': { roomRead: 'open', writeAuth: 'gated', fixtureActors: 'closed', tokenMint: 'gated', agentHearth: 'gated' },
  'public-locked': { roomRead: 'gated', writeAuth: 'gated', fixtureActors: 'closed', tokenMint: 'gated', agentHearth: 'gated' },
};

test('missing, empty, and unknown HEARTH_POSTURE fail closed to public-locked', () => {
  for (const env of [undefined, {}, { HEARTH_POSTURE: '' }, { HEARTH_POSTURE: '  ' }, { HEARTH_POSTURE: 'wide-open' }, { HEARTH_POSTURE: 'tailnet_build' }, { HEARTH_POSTURE: 'constructor' }, { HEARTH_POSTURE: '__proto__' }]) {
    const p = resolveAccessPosture(env);
    assert.equal(p.preset, 'public-locked', JSON.stringify(env));
    assert.deepEqual(p.doors, EXPECT['public-locked']);
    assert.equal(p.fellBack, true);
    assert.ok(p.warnings.length >= 1);
  }
});

test('each preset sets the exact expected doors', () => {
  for (const name of Object.keys(EXPECT)) {
    const p = resolveAccessPosture({ HEARTH_POSTURE: name });
    assert.equal(p.preset, name);
    assert.deepEqual(p.doors, EXPECT[name]);
    assert.deepEqual(POSTURE_PRESETS[name], EXPECT[name]);
    assert.equal(p.fellBack, false);
    assert.equal(p.overrideCount, 0);
    assert.deepEqual(p.warnings, []);
  }
  assert.equal(resolveAccessPosture({ HEARTH_POSTURE: ' Review-Demo ' }).preset, 'review-demo');
});

test('presets are frozen and resolved posture cannot mutate a preset', () => {
  assert.throws(() => { 'use strict'; POSTURE_PRESETS['public-locked'].roomRead = 'open'; });
  const p = resolveAccessPosture({ HEARTH_POSTURE: 'review-demo' });
  assert.throws(() => { 'use strict'; p.doors.writeAuth = 'open'; });
  assert.equal(POSTURE_PRESETS['review-demo'].writeAuth, 'gated');
});

test('env door overrides apply on top of the preset', () => {
  const p = resolveAccessPosture({
    HEARTH_POSTURE: 'review-demo',
    HEARTH_DOOR_ROOM_READ: 'gated',
    HEARTH_DOOR_TOKEN_MINT: 'closed',
    HEARTH_DOOR_AGENT_HEARTH: 'open',
  });
  assert.deepEqual(p.doors, { roomRead: 'gated', writeAuth: 'gated', fixtureActors: 'closed', tokenMint: 'closed', agentHearth: 'open' });
  assert.equal(p.overrideCount, 3);
  const q = resolveAccessPosture({ HEARTH_POSTURE: 'public-locked', HEARTH_DOOR_ROOM_READ: 'open' });
  assert.equal(q.doors.roomRead, 'open');
  assert.equal(q.preset, 'public-locked');
});

test('argument door overrides beat env overrides', () => {
  const p = resolveAccessPosture(
    { HEARTH_POSTURE: 'tailnet-build', HEARTH_DOOR_WRITE_AUTH: 'gated' },
    { doors: { writeAuth: 'open', fixtureActors: 'closed' } },
  );
  assert.equal(p.doors.writeAuth, 'open');
  assert.equal(p.doors.fixtureActors, 'closed');
  assert.equal(p.overrideCount, 3);
});

test('invalid door values fail closed to the locked value and warn', () => {
  const p = resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build', HEARTH_DOOR_TOKEN_MINT: 'banana', HEARTH_DOOR_FIXTURE_ACTORS: 'gated' });
  assert.equal(p.doors.tokenMint, 'gated');
  assert.equal(p.doors.fixtureActors, 'closed');
  assert.equal(p.warnings.length, 2);
  const a = resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build' }, { doors: { roomRead: 'wide' } });
  assert.equal(a.doors.roomRead, 'gated');
  const u = resolveAccessPosture({ HEARTH_POSTURE: 'review-demo' }, { doors: { nonsense: 'open' } });
  assert.deepEqual(u.doors, EXPECT['review-demo']);
  assert.equal(u.overrideCount, 0);
});

test('per-room overrides apply only to the named room and never leak', () => {
  const p = resolveAccessPosture(
    { HEARTH_POSTURE: 'public-locked' },
    { roomOverrides: { 'arcade-lab': { roomRead: 'open', agentHearth: 'open' } } },
  );
  assert.equal(getEffectiveDoor(p, 'roomRead', 'arcade-lab'), 'open');
  assert.equal(getEffectiveDoor(p, 'agentHearth', 'arcade-lab'), 'open');
  assert.equal(getEffectiveDoor(p, 'writeAuth', 'arcade-lab'), 'gated'); // not overridden -> inherits
  assert.equal(getEffectiveDoor(p, 'roomRead', 'bench'), 'gated');
  assert.equal(getEffectiveDoor(p, 'roomRead'), 'gated');
  assert.equal(getEffectiveDoor(p, 'roomRead', 'arcade-lab-2'), 'gated');
  assert.equal(p.doors.roomRead, 'gated');
  assert.equal(p.overrideCount, 2);
  // a room can also be tightened inside an open site
  const t = resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build' }, { roomOverrides: { vault: { roomRead: 'gated' } } });
  assert.equal(getEffectiveDoor(t, 'roomRead', 'vault'), 'gated');
  assert.equal(getEffectiveDoor(t, 'roomRead', 'commons'), 'open');
});

test('room slugs like __proto__ / constructor cannot pollute or leak', () => {
  const p = resolveAccessPosture(
    { HEARTH_POSTURE: 'public-locked' },
    { roomOverrides: JSON.parse('{"__proto__":{"roomRead":"open"},"constructor":{"tokenMint":"open"}}') },
  );
  assert.equal(getEffectiveDoor(p, 'roomRead', 'toString'), 'gated');
  assert.equal(getEffectiveDoor(p, 'roomRead', 'other'), 'gated');
  assert.equal({}.roomRead, undefined);
  assert.equal(getEffectiveDoor(p, 'roomRead', '__proto__'), 'open'); // only that literal slug
  assert.equal(getEffectiveDoor(resolveAccessPosture({}), 'roomRead', '__proto__'), 'gated');
});

test('HEARTH_ROOM_OVERRIDES env JSON works; malformed JSON fails the whole posture closed', () => {
  const ok = resolveAccessPosture({ HEARTH_POSTURE: 'review-demo', HEARTH_ROOM_OVERRIDES: '{"bench":{"roomRead":"gated"}}' });
  assert.equal(getEffectiveDoor(ok, 'roomRead', 'bench'), 'gated');
  assert.equal(getEffectiveDoor(ok, 'roomRead', 'commons'), 'open');
  for (const bad of ['{nope', '[]', '"x"', 'null']) {
    const p = resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build', HEARTH_ROOM_OVERRIDES: bad });
    assert.equal(p.preset, 'public-locked', bad);
    assert.deepEqual(p.doors, EXPECT['public-locked']);
    assert.equal(p.fellBack, true);
  }
});

test('HEARTH_PUBLIC_EXPOSE parsing is fail-closed', () => {
  for (const v of ['1', 'true', 'TRUE', 'yes', 'whatever']) assert.equal(resolveAccessPosture({ HEARTH_PUBLIC_EXPOSE: v }).publicExpose, true, v);
  for (const v of [undefined, '', '0', 'false', 'off', 'no']) assert.equal(resolveAccessPosture({ HEARTH_PUBLIC_EXPOSE: v }).publicExpose, false, String(v));
});

test('assertSafeForPublicExpose blocks tailnet-build and review-demo when public', () => {
  for (const name of ['tailnet-build', 'review-demo']) {
    const r = assertSafeForPublicExpose(resolveAccessPosture({ HEARTH_POSTURE: name }), true);
    assert.equal(r.ok, false);
    assert.equal(r.code, 'ERR_POSTURE_UNSAFE_FOR_PUBLIC');
    assert.ok(r.reasons.some((x) => x.includes('is not public-locked')));
  }
  // same postures are fine when not public
  assert.deepEqual(assertSafeForPublicExpose(resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build' }), false), { ok: true });
});

test('assertSafeForPublicExpose allows clean public-locked and tighter-than-locked', () => {
  assert.deepEqual(assertSafeForPublicExpose(resolveAccessPosture({ HEARTH_POSTURE: 'public-locked' }), true), { ok: true });
  assert.deepEqual(assertSafeForPublicExpose(resolveAccessPosture({}), true), { ok: true });
  const tighter = resolveAccessPosture({ HEARTH_POSTURE: 'public-locked', HEARTH_DOOR_TOKEN_MINT: 'closed', HEARTH_DOOR_AGENT_HEARTH: 'closed' });
  assert.deepEqual(assertSafeForPublicExpose(tighter, true), { ok: true });
});

test('assertSafeForPublicExpose blocks public-locked with any loosened global door', () => {
  const cases = [['HEARTH_DOOR_ROOM_READ', 'open'], ['HEARTH_DOOR_WRITE_AUTH', 'open'], ['HEARTH_DOOR_FIXTURE_ACTORS', 'open'], ['HEARTH_DOOR_TOKEN_MINT', 'open'], ['HEARTH_DOOR_AGENT_HEARTH', 'open']];
  for (const [k, v] of cases) {
    const r = assertSafeForPublicExpose(resolveAccessPosture({ HEARTH_POSTURE: 'public-locked', [k]: v }), true);
    assert.equal(r.ok, false, k);
    assert.equal(r.reasons.length, 1, k);
  }
  const viaArg = assertSafeForPublicExpose(resolveAccessPosture({ HEARTH_POSTURE: 'public-locked' }, { doors: { writeAuth: 'open' } }), true);
  assert.equal(viaArg.ok, false);
});

test('assertSafeForPublicExpose blocks room overrides that loosen writeAuth / fixtureActors / tokenMint', () => {
  for (const [door, v] of [['writeAuth', 'open'], ['fixtureActors', 'open'], ['tokenMint', 'open']]) {
    const p = resolveAccessPosture({ HEARTH_POSTURE: 'public-locked' }, { roomOverrides: { arcade: { [door]: v } } });
    const r = assertSafeForPublicExpose(p, true);
    assert.equal(r.ok, false, door);
    assert.ok(r.reasons[0].includes('room "arcade"'), door);
  }
  // tightening a room, or opening roomRead on a named public room, is allowed (documented)
  const okRooms = resolveAccessPosture({ HEARTH_POSTURE: 'public-locked' }, { roomOverrides: { arcade: { tokenMint: 'closed' }, commons: { roomRead: 'open' } } });
  assert.deepEqual(assertSafeForPublicExpose(okRooms, true), { ok: true });
});

test('toHealthPostureReport reports exact honest state', () => {
  assert.deepEqual(toHealthPostureReport(resolveAccessPosture({ HEARTH_POSTURE: 'public-locked' })), {
    preset: 'public-locked', doors: EXPECT['public-locked'], overrideCount: 0, publicSafe: true, warnings: [],
  });
  const tb = toHealthPostureReport(resolveAccessPosture({ HEARTH_POSTURE: 'tailnet-build' }));
  assert.equal(tb.publicSafe, false);
  assert.deepEqual(tb.doors, EXPECT['tailnet-build']);
  const rd = toHealthPostureReport(resolveAccessPosture({ HEARTH_POSTURE: 'review-demo' }));
  assert.equal(rd.publicSafe, false);
  const loosened = toHealthPostureReport(resolveAccessPosture({ HEARTH_POSTURE: 'public-locked', HEARTH_DOOR_WRITE_AUTH: 'open' }));
  assert.equal(loosened.preset, 'public-locked');
  assert.equal(loosened.doors.writeAuth, 'open');
  assert.equal(loosened.publicSafe, false);
  assert.equal(loosened.overrideCount, 1);
  const unset = toHealthPostureReport(resolveAccessPosture({}));
  assert.equal(unset.preset, 'public-locked');
  assert.equal(unset.publicSafe, true);
  assert.equal(unset.warnings.length, 1);
  assert.deepEqual(Object.keys(tb).sort(), ['doors', 'overrideCount', 'preset', 'publicSafe', 'warnings']);
});

test('health report is a copy: mutating it does not change the posture', () => {
  const p = resolveAccessPosture({ HEARTH_POSTURE: 'review-demo' });
  const r = toHealthPostureReport(p);
  r.doors.writeAuth = 'open';
  assert.equal(p.doors.writeAuth, 'gated');
});

test('JSON spec presets and door states match the TypeScript module', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const spec = JSON.parse(readFileSync(join(here, 'hearthlight-modular-posture-v1.3.3-PROPOSED.json'), 'utf8'));
  for (const name of Object.keys(EXPECT)) assert.deepEqual(spec.presets[name].doors, EXPECT[name], name);
  assert.deepEqual(Object.keys(spec.doors).sort(), Object.keys(EXPECT['public-locked']).sort());
  assert.deepEqual(spec.doors.roomRead.states, ['open', 'gated']);
  assert.deepEqual(spec.doors.fixtureActors.states, ['open', 'closed']);
  assert.deepEqual(spec.doors.tokenMint.states, ['open', 'gated', 'closed']);
  assert.deepEqual(spec.doors.agentHearth.states, ['open', 'gated', 'closed']);
  assert.deepEqual(spec.doors.writeAuth.states, ['open', 'gated']);
});
