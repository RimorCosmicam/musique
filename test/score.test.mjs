import test from 'node:test'; import assert from 'node:assert/strict';
import { parseScore, countNotes } from '../server/score.mjs'; import { MELODIC } from '../server/instruments.mjs'; import { cleanSvg, unopened } from '../server/engine.mjs'; import { phrase, bend, touch, drummer, marksOf, MARKS } from '../server/players.mjs';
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

// Saxophones
test('marks tell the sax how to play a note', () => { const s = one('tenor_sax: A4:3!^cry^growl G4:1@.4^fall | %'); assert.deepEqual(s.warnings, []); const n = s.tracks[0].notes; assert.deepEqual(n[0].m, ['cry', 'growl']); assert.deepEqual(n[1].m, ['fall']); near(n[0].d, 3, .03); assert.ok(n[0].v > n[1].v); });
test('unknown marks, and marks on other instruments, only warn', () => { const s = one('tenor_sax: A4:4^honk\norgan: C4:4^cry'); assert.equal(s.warnings.length, 2); assert.equal(countNotes(s), 4); });
test('touching sax notes are slurred, breaths and repeats are not', () => { const n = phrase(one('tenor_sax: C4:1 D4 D4 -:1 | F4:1 G4^tongue -:2').tracks[0].notes); assert.deepEqual(n.map(x => !!x.slur), [false, true, false, false, false]); });
test('a cry starts under the note, reaches it, then gives way', () => { const [n] = phrase([{ t: 0, d: 3, p: 69, v: .8, m: ['cry'] }]); assert.ok(bend(n, 0, 3, 0) < -1.5); assert.ok(Math.abs(bend(n, .52, 3, 0)) < .3); assert.ok(bend(n, 2.99, 3, 0) < -.25); });

// Everyone else
test('each instrument only takes the marks its player knows', () => { assert.deepEqual(one('piano: C4:4^pedal\nviolins: C4+E4:4^trem\njazz_guitar: E4:4^bend^vib').warnings, []); assert.match(one('piano: C4:4^bend').warnings[0], /piano can't play \^bend/); for (const d of Object.values(MELODIC)) for (const k of marksOf(d)) assert.ok(MARKS.includes(k), k); });
test('the pedal holds until it changes, and lift ends it', () => { const n = touch(one('piano: C4:1^pedal E4 G4 -:1 | F4:1^pedal A4 C5:1^lift -:1').tracks[0].notes, MELODIC.piano, 1); near(n[0].d, 4.05, .05); near(n[2].d, 2.05, .05); near(n[3].d, 2.05, .05); near(n[5].d, 1, .05); });
test('quick steps on a string are hammered, repeats change recording', () => { const n = touch(one('nylon_guitar: C4:.125@.8 D4@.6 -:.75 E4:.5 E4 E4 -:1.5').tracks[0].notes, MELODIC.nylon_guitar, 1).slice(0, 5); assert.deepEqual(n.map(x => x.soft), [0, 1, 0, 0, 0]); assert.deepEqual(n.slice(2).map(x => x.again), [false, true, false]); });
test('string chords are led voice by voice', () => { const n = phrase(one('violins: C4+E4+G4:4 | C4+F4+A4:4').tracks[0].notes, true); assert.deepEqual(n.slice(3).map(x => x.slur), [0, -1, -2]); });
test('strums come down on the beat and up off it', () => { const n = one('nylon_guitar: C3+G3+C4+E4:.5 C3+G3+C4+E4 -:3').tracks[0].notes; assert.ok(n.slice(0, 4).every((x, i, a) => !i || x.p > a[i - 1].p)); assert.ok(n.slice(4, 8).every((x, i, a) => !i || x.p < a[i - 1].p)); });
test('flams, drags and buzz rolls add strokes, and nothing else does', () => { const n = one('snare: x...f...d...z...').tracks[0].notes; assert.equal(n.length, 8); const h = drummer(n.slice(0, 4), 'snare'); assert.equal(h.length, 1 + 2 + 3 + 7); assert.ok(h.every(x => x.t >= 0 && x.v > 0 && x.v <= 1.1)); });
test('the first five genres open at once, the rest as songs get written', () => {
  const g = ['a', 'b', 'c', 'd', 'e', 'f', 'g'], have = n => g.slice(0, n).map(genre => ({ genre }));
  assert.equal(unopened(g, have(2), ['c'], 0), 'd'); assert.equal(unopened(g, have(4), ['e'], 0), null); assert.equal(unopened(g, have(5), [], 9), null);
  assert.equal(unopened(g, have(5), [], 10), 'f'); assert.equal(unopened(g, have(6), [], 11), null); assert.equal(unopened(g, have(7), [], 99), null);
});
test('breaks stay on the beat in odd meters', () => {
  const song = (meter, brk, own = '') => parseScore(`title: x\nbpm: 180\nmeter: ${meter}\n[mix]\nbrk = amen\n[loop amen 2]\nbpm: 150\n${own}kick: x.x.......xx.... | x.x.......xx....\nsnare: ....x..o.o..x..o | ....x..o.o..x..o\n[A 1]\nbrk: ${brk}\nform: A`);
  for (const [meter, brk] of [['7/8', '0-1-2-3-4-5-6-'], ['3/4', '0-2-46'], ['4/4', '0-2-4-6-']]) { const s = song(meter, brk), l = s.loops.amen; assert.deepEqual(l.warnings.filter(x => /divide/.test(x)), []); assert.equal(l.slices, 16); near(l.duration * 150 / 60 / l.slices, .5, 1e-6); }
  const n = song('7/8', '0-1-2-3-4-5-6-').tracks[0].notes; assert.equal(n.length, 7); near(n[6].t, 6 * .5 / 3, .02); near(n[0].bpm, 180, .5);
  const w = song('3/4', '0-234-67').tracks[0].notes; near(w[1].t, 1 / 3, .02); assert.ok(w.every(x => x.t < 1), 'eight characters in three beats keep time instead of squeezing');
});
test('the genre list is broad and complete', async () => { const { GENRES } = await import('../server/genres.mjs'); assert.equal(GENRES.length, 150); assert.equal(new Set(GENRES.map(g => g.name)).size, 150); assert.ok(GENRES.every(g => g.about && g.group)); });
test('marks can come before the length', () => { const n = one("piano: C4':.5@.5 D4'?:.5 -:3").tracks[0].notes; near(n[1].t, .5, .02); });
