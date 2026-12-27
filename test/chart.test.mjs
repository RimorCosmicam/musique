import test from 'node:test'; import assert from 'node:assert/strict';
import { parseScore } from '../server/score.mjs'; import { chart, MODES } from '../server/chart.mjs';
const score = parseScore(`bpm: 120
[A 16]
piano: C4:1 E4:.5 G4:.5 C5:2 | D4+F4+A4:1 F4:1 E4:2
bass: C2:4 | D2:4
kick: x...x...x...x...
snare: ....X.......X...
hat: x.x.x.x.x.x.x.x.
[B 8]
piano: C4:4 | E4:2 G4:2
[A2 16 like A]
form: A B A2`);
const tl = { duration: score.duration, meta: score.meta, sections: score.sections, tracks: score.tracks.map(t => ({ id: t.id, inst: t.inst, drum: t.drum, notes: t.notes.map(q => [q.t, q.d, q.p, q.v]) })) }, c = chart(tl);
const starts = tl.tracks.flatMap(t => t.notes.map(n => n[0])), drums = tl.tracks.filter(t => t.drum).flatMap(t => t.notes.map(n => n[0])), on = (list, t) => list.some(x => Math.abs(x - t) < .031);
test('every key sits on a note you can hear, in a lane that is free', () => {
  for (const n of Object.keys(MODES)) { const k = c.keys[n], ends = Array(+n).fill(-1); assert.ok(k.length > 40, `${n} keys`); for (const [t, lane, len] of k) { assert.ok(on(starts, t)); assert.ok(lane >= 0 && lane < +n); assert.ok(t > ends[lane], `lane ${lane} at ${t}`); ends[lane] = t + len; } }
  assert.deepEqual(chart(tl), c); // the same song always gets the same keys
});
test('special keys sit on drum hits, spaced out, and never where the drums are silent', () => {
  assert.ok(c.special.length >= 5); for (const [i, t] of c.special.entries()) { assert.ok(on(drums, t)); assert.ok(!i || t - c.special[i - 1] >= 6.9); assert.ok(t < 32 || t >= 47.9, `none in the section without drums (${t})`); }
  assert.deepEqual(chart({ ...tl, tracks: tl.tracks.filter(t => !t.drum) }).special, []);
});
