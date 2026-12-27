import test from 'node:test'; import assert from 'node:assert/strict';
import { parseScore, countNotes } from '../server/score.mjs'; import { cleanSvg } from '../server/engine.mjs';
const near = (a, b, e = .02) => assert.ok(Math.abs(a - b) < e, `${a} is not close to ${b}`);
const one = (body, head = 'bpm: 60') => parseScore(`title: t\n${head}\n[A 2]\n${body}`);
test('notes land on their beats, chords share a start', () => { const s = one('piano: C4+E4:1 G4:.5 -:.5 C5:2 | %'); const n = s.tracks[0].notes; assert.equal(n.length, 8); near(n[2].t, 1); near(n[3].t, 2); near(n[4].t, 4); assert.equal(n[0].p, 60); near(s.duration, 8); assert.deepEqual(s.warnings, []); });
test('_ holds a note across the barline', () => { const n = one('flute: -:3 A4:1 | _:2 -:2').tracks[0].notes; assert.equal(n.length, 1); near(n[0].d, 3, .03); });
test('a lone rest is a silent bar, not a mistake', () => { const s = one('piano: - | C4:4'); assert.deepEqual(s.warnings, []); near(s.tracks[0].notes[0].t, 4); });
test('short parts loop to fill the section', () => assert.equal(one('kick: x...x...').tracks[0].notes.length, 4));
test('a bad bar costs only that bar', () => { const s = one('piano: C4:1 H9:1 ?? C4:9 | C4:4'); assert.ok(s.warnings.length >= 2); near(s.tracks[0].notes.at(-1).t, 4); });
test('like copies, out removes, form orders', () => { const s = parseScore('bpm: 60\n[A 1]\npiano: C4:4\nkick: x...\n[B 1 like A]\nkick: out\npiano: E4:4\nform: A B A'); assert.deepEqual(s.sections.map(x => x.name), ['A', 'B', 'A']); assert.equal(s.tracks.find(t => t.id === 'kick').notes.length, 2); assert.deepEqual(s.tracks.find(t => t.id === 'piano').notes.map(n => n.p), [60, 64, 60]); });
test('swing moves only the offbeat', () => { const n = one('piano: C4:.5 C4 C4 C4 -:2', 'bpm: 60\nswing: 8 1').tracks[0].notes; near(n[1].t, 2 / 3); near(n[2].t, 1); });
test('64-step rolls and tuned drum copies', () => { const s = parseScore('bpm: 180\n[mix]\nhi = snare tune=7 drive=.5\n[A 1]\nhi: ' + 'x'.repeat(64)); assert.equal(countNotes(s), 64); assert.equal(s.tracks[0].tune, 7); assert.deepEqual(s.warnings, []); });
test('out-of-range notes move by octaves', () => assert.equal(one('upright_bass: C6:4').tracks[0].notes[0].p, 48));
test('half-written scores still parse', () => assert.ok(countNotes(parseScore('bpm: 90\n[A 4]\npiano: C4:1 D4 E', { partial: true })) >= 2));
test('sleeves cannot carry scripts or outside links', () => { const w = x => `<svg viewBox="0 0 1 1">${x}</svg>`; assert.equal(cleanSvg(w('<script>1</script>')), null); assert.equal(cleanSvg(w('<foreignObject/>')), null); assert.equal(cleanSvg(w('<rect fill="url(http://x)"/>')), null); assert.ok(!/onload/.test(cleanSvg(w('<rect onload="x()"/>')))); assert.ok(!/http:\/\/x/.test(cleanSvg(w('<use href="http://x"/>')))); assert.match(cleanSvg(w('<text>A & B</text>')), /A &amp; B/); });

// The electronic side
test('Euclidean rhythms, ratchets and pattern tricks', () => {
  const at = body => one(body, 'bpm: 60').tracks[0].notes.filter(n => n.t < 3.95).map(n => Math.round(n.t * 4));
  assert.deepEqual(at('kick808: x(3,8)'), [0, 6, 12]); assert.equal(at('hat909: 4...x...').length, 5);
  assert.deepEqual(at('kick808: x....... ~rot3'), [3]); assert.deepEqual(at('kick808: x... ~fast2'), [0, 8]); assert.deepEqual(at('snare909: x....... ~stut4'), [0, 4, 8, 12]); assert.deepEqual(at('snare909: x....... ~rev'), [14]);
});
test('chords can be arpeggiated', () => { const n = parseScore('bpm: 60\n[mix]\na = pluck arp=up rate=.5\n[A 1]\na: C4+E4+G4:2 -:2').tracks[0].notes; assert.deepEqual(n.map(x => x.p), [60, 64, 67, 60]); });
test('a loop is written once and played in slices', () => {
  const s = parseScore('bpm: 170\n[mix]\nbrk = amen drive=.3\n[loop amen 2]\nbpm: 138\nkick: x...x...\nsnare: ..x...x.\n[A 1]\nbrk: 0-2-.f3.\nform: A'); assert.deepEqual(s.warnings, []);
  assert.deepEqual(s.tracks[0].notes.map(n => n.s), [0, 2, 15, 3]); near(s.tracks[0].notes[0].d, 60 / 170, .01); assert.equal(s.loops.amen.meta.bpm, 138); assert.equal(countNotes(s.loops.amen), 8);
});
test('settings can move across a section', () => { const s = parseScore('bpm: 60\n[A 2]\nacid: C2:4\nacid.cutoff: 200>3000\n[B 1 like A]\nacid.cutoff: out'); const [m, ...rest] = s.tracks[0].moves.cutoff; assert.equal(rest.length, 0); assert.deepEqual([m.t0, Math.round(m.t1), m.a, m.b], [0, 8, 200, 3000]); assert.deepEqual(s.warnings, []); });
test('unknown settings and tricks only warn', () => { const s = parseScore('bpm: 60\n[mix]\nb = saw wobble=3\n[A 1]\nb: C3:4 ~explode'); assert.equal(s.warnings.length, 2); assert.equal(countNotes(s), 1); });
