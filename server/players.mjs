// The musicians. A recording is one note, played once; these decide how the next one is approached, leaned on and left.
// Winds, brass, voice and bowed strings play in phrases; fingers pluck, hammer and bend; hands voice chords and pedal; a drummer has two hands.
import { svf } from './synth.mjs';
const TAU = 2 * Math.PI, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function noise(seed) { let s = seed | 0 || 1; return () => { s = Math.imul(s, 1664525) + 1013904223 | 0; return s / 2147483648; }; }

// vib: vibrato added to long notes, in semitones, for recordings that have none. rate: its speed. slur: how slowly pitch slides between joined notes.
// dark, open, top: how the tone opens from soft to loud. edge: brightness when pushed. reed: how much it saturates. air: breath or bow noise. lean: how much long notes swell.
// growl: speed of the throat or flutter tongue, 0 for none. bow: strings, which can tremolo. many: may play chords, each voice led to the next.
const W = { vib: 0, rate: 5, slur: 1, dark: 2000, open: 3, top: 15000, edge: .5, reed: .15, air: .5, lean: 1, growl: 0, from: .26 };
export const STYLES = {
  sax: { ...W, vib: .1, rate: 4.9, dark: 1100, open: 3.4, top: 7000, edge: 1.25, reed: 1, air: 1, growl: 88 },
  trumpet: { ...W, vib: .13, rate: 5.3, dark: 1500, open: 3.2, top: 13000, edge: 1.1, reed: .5, air: .25, growl: 24 },
  mute: { ...W, vib: .12, rate: 4.9, dark: 2400, open: 2.6, edge: .5, reed: .2, air: .5, growl: 24 },
  trombone: { ...W, vib: .1, rate: 4.8, slur: 2.6, dark: 900, open: 3.5, top: 9000, edge: 1, reed: .5, air: .3, growl: 22 },
  flute: { ...W, dark: 2600, edge: .3, reed: 0, air: 1.5, growl: 26 },
  clarinet: { ...W, vib: .035, rate: 4.6, dark: 1700, edge: .5, air: .4, growl: 80 },
  oboe: { ...W, dark: 2400, edge: .5, air: .2 }, bassoon: { ...W, dark: 1300, edge: .6, air: .3 },
  recorder: { ...W, vib: .05, rate: 4.8, dark: 3500, edge: .1, reed: 0, air: 1.2, lean: .5, growl: 26 },
  harmonica: { ...W, vib: .06, rate: 5.4, slur: 1.6, dark: 1900, edge: .7, reed: .4, air: .9 },
  violin: { ...W, slur: 1.7, dark: 2200, edge: .7, air: .3, bow: true, lean: 1.15, from: .3 },
  section: { ...W, slur: 2.2, dark: 1500, edge: .5, reed: 0, air: 0, bow: true, lean: 1.3, from: .45, many: true },
  voice: { ...W, vib: .07, rate: 5.1, slur: 2, dark: 1500, edge: .4, reed: 0, air: .9, from: .3 },
  bellows: { ...W, slur: 0, dark: 2200, edge: .3, reed: 0, air: 0, lean: .8, many: true },
};
const BLOWN = ['cry', 'scoop', 'fall', 'bend', 'slide', 'swell', 'vib', 'shake', 'breath', 'tongue'], BOWED = ['cry', 'scoop', 'fall', 'bend', 'slide', 'swell', 'vib', 'shake', 'trem', 'tongue'];
/** The ways of playing an instrument understands, as marks in the score. */
export function marksOf(def) {
  const y = STYLES[def?.by]; if (y) return def.by === 'bellows' ? ['swell', 'shake'] : y.bow ? BOWED : y.growl ? [...BLOWN, 'growl'] : BLOWN;
  return { fingers: ['slide', 'bend', 'hammer', 'vib', 'mute', 'dead', 'fall', 'roll', 'ring'], keys: ['roll', 'pedal', 'lift'], mallets: ['roll', 'trem', 'pedal', 'lift', 'mute'] }[def?.by] || [];
}
export const MARKS = [...new Set([...BLOWN, ...BOWED, 'growl', 'hammer', 'mute', 'dead', 'roll', 'ring', 'pedal', 'lift'])];

/** How every note is approached and left, worked out from its neighbours. Chords are led voice by voice where that's possible. */
export function phrase(notes, many) {
  const out = notes.map((n, i) => ({ ...n, i, m: new Set(n.m || []), slur: 0 })), at = [];
  for (const n of out) { const c = at.at(-1); if (c && n.t - c[0].t < .02) c.push(n); else at.push([n]); }
  at.forEach((c, i) => {
    const q = at[i - 1], z = at[i + 1], gap = q ? c[0].t - Math.max(...q.map(x => x.t + x.d)) : 9, chord = c.length > 1; c.sort((a, b) => a.p - b.p);
    for (const n of c) { n.chord = chord; n.opens = gap > .2; n.closes = !z || z[0].t - (n.t + n.d) > .2; }
    if (!q || gap > .045 || gap < -.1 || q.length !== c.length || chord && !many) return;
    c.forEach((n, k) => { const o = q[k], step = o.p - n.p; if (step && Math.abs(step) <= (chord ? 5 : 12) && !n.m.has('tongue')) { n.slur = step; o.into = true; } });
  });
  return out;
}
const glide = (n, y) => clamp((.022 + .004 * Math.abs(n.slur)) * y.slur, .012, .13);
/** Pitch in semitones around the written note, at u seconds into a note of d seconds. */
export function bend(n, u, d, wander, y = STYLES.sax) {
  const m = n.m, big = m.has('cry'); let c = 0;
  if (m.has('slide')) { const from = n.slur || -5; c += from * (1 - ease(u / clamp(d * .4, .08, .3))); }
  else if (n.slur) c += n.slur * (1 - ease(u / glide(n, y)));
  if (big) { // starts under the note, is pushed up into it, goes a hair past, then gives way
    const up = clamp(d * .32, .1, .5); c -= (n.slur ? 1 : 1.9) * (1 - ease(u / up)); c += .16 * ease((u - up) / .15) * (1 - ease((u - d * .6) / (d * .25))); if (!m.has('fall')) c -= .75 * ease((u - d * .74) / (d * .26));
  } else if (m.has('scoop')) c -= 1.7 * (1 - ease(u / clamp(d * .35, .07, .17)));
  else if (n.opens && d > .4 && !n.slur && !n.chord) c -= .4 * y.reed * Math.exp(-u / .045);
  if (m.has('bend')) c -= 1.15 * Math.sin(Math.PI * clamp((u - d * .22) / (d * .5), 0, 1)) ** 2;
  if (m.has('fall')) { const w = clamp(d * .45, .1, .45), k = clamp((u - d + w) / w, 0, 1.4); c -= 6 * k ** 1.8; }
  if (m.has('shake')) c += 1.5 * (.5 - .5 * Math.cos(TAU * 6.4 * Math.max(0, u - .05)));
  const wide = m.has('vib'), late = big ? clamp(d * .34, .12, .55) : wide ? .1 : .34, grow = ease((u - late) / (big ? .35 : wide ? .25 : .6)), depth = m.has('shake') || m.has('fall') && u > d * .6 ? 0 : big ? .42 : wide ? .32 : d > .7 && !n.chord ? y.vib : 0;
  c += depth * grow * Math.sin(TAU * ((y.rate + (big ? .3 : 0)) * (u - late) + .28 * Math.max(0, u - late) ** 2 / Math.max(.6, d)));
  return c + .05 * Math.min(1, y.reed + .3) * wander;
}
// A recorded note fades as the breath runs out. Knowing how it fades lets a held note keep its strength, or grow.
function strength(s, x) {
  if (s.env) return s.env; const H = 1024, n = Math.ceil(s.frames / H), e = new Float32Array(n + 1);
  for (let b = 0; b < n; b++) { let q = 0, c = 0; for (let i = b * H; i < Math.min(s.frames, (b + 2) * H); i += 3) { q += x[2 * i] ** 2 + x[2 * i + 1] ** 2; c++; } e[b] = Math.sqrt(q / Math.max(1, c) / 2) / (s.rms * 32768); } e[n] = e[n - 1];
  const from = Math.min(n, 8); for (let b = 0; b <= n; b++) e[b] = b < from ? 1 : clamp(e[b], .12, 1.5) ** -.85; const first = e[from] || 1; for (let b = 0; b < from; b++) e[b] = 1 + (first - 1) * b / from; return s.env = e;
}
/** Plays a whole blown, sung or bowed part into L/R. pick(midi, velocity) returns { s, x }: a recording and its samples. */
export function sing(L, R, notes, def, pick, gain, pan, SR, target) {
  const y = STYLES[def.by], list = phrase(notes, y.many), pl = Math.cos((pan + 1) * Math.PI / 4) * 1.414, pr = Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  for (const n of list) {
    const m = n.m, cry = m.has('cry'), swell = m.has('swell'), trem = m.has('trem'), growl = !y.growl ? 0 : (m.has('growl') ? 1 : 0) + (y.reed < 1 ? 0 : (cry ? .4 : 0) + (n.v > .85 && n.d > .3 ? .18 : 0)), airy = m.has('breath') ? 1 : 0;
    // Air and bows take a moment to speak, so the player starts early and the note lands on the beat. Quick notes start sharper instead.
    const quick = n.d < .24, lead = Math.min(n.t, n.slur ? glide(n, y) / 2 : quick ? .018 : def.lag || 0); n.t -= lead; n.d += lead;
    const { s, x } = pick(n.p, n.v), env = strength(s, x), frames = s.frames, base = n.p - s.midi - s.tune, start = Math.round(n.t * SR), hold = Math.round(n.d * SR), rnd = noise(n.i * 7919 + n.p * 31 + 5), hiss = noise(n.i * 104729 + 11);
    const rel = Math.round((n.into ? y.many ? .12 : .04 : m.has('fall') ? .11 : n.closes && n.d > .5 ? Math.max(.24, def.release) : def.release) * SR), att = Math.round((n.slur ? y.many ? .09 : .03 : airy ? .07 : m.has('tongue') || n.v > .8 ? def.attack * .4 : def.attack * (1.5 - .7 * n.v)) * SR * (quick && !n.slur ? .4 : 1)), end = Math.min(L.length - start, hold + rel);
    const ls = Math.floor(frames * .4), le = Math.floor(frames * .82), xf = Math.floor((le - ls) * .3), fa = svf(), fb = svf(), ha = svf(), hb = svf(), na = svf(), nb = svf(), sa = svf(), sb = svf(), raw = 1 / (s.rms * 32768); let unit = raw, edge = 0;
    ha.set(75, 0, SR); hb.set(75, 0, SR); nb.set(900, 0, SR); sa.set(1700, 0, SR); sb.set(1700, 0, SR);
    let pos = n.slur || quick && y.from ? Math.min(y.from * SR, frames * .3) : Math.min((def.skip || 0) * SR, frames * .2), rate = 1, k = 1, norm = 1, amp = 0, hum = 0, humHz = 100, wander = 0, aim = 0, shiver = 1, stroke = 0, strokes = 0, turned = 0, bowing = 1, bias = 0, off = 0, g = 0, air = 0;
    const body = target * gain * n.v ** 1.35 * (airy ? .72 : 1);
    for (let i = 0; i < end; i++, pos += rate) {
      if (i % 16 === 0) {
        const u = i / SR; if (i % 4096 === 0) aim = rnd(); wander += .006 * (aim - wander);
        // Pressure: long notes lean in and relax; a cry keeps pushing until it breaks.
        const w = u / n.d, push = cry ? .62 + .5 * ease(w / .55) - .3 * ease((w - .72) / .28) : swell ? .4 + .75 * Math.sin(Math.PI * clamp(w, 0, 1)) ** 1.3 : n.d > .7 ? 1 - y.lean * (.16 - .2 * ease(w / .45) + .22 * ease((w - .6) / .4)) : 1;
        const hot = clamp(n.v * push + (cry ? .18 : 0) + growl * .12 * y.reed - airy * .35, .05, 1.25); amp = push;
        g = growl * (cry && !m.has('growl') ? ease((w - .25) / .3) : ease(u / .09)); humHz = y.growl + .16 * y.growl * wander + .11 * y.growl * hot; if (trem) { if (u >= stroke) { strokes++; turned = stroke; stroke = u + (1 + .22 * rnd()) / 13.5; } bowing = .42 + .7 * Math.sin(Math.PI * clamp((u - turned) / (stroke - turned), 0, 1)) * (strokes & 1 ? 1 : .86); }
        rate = 2 ** ((base + bend(n, u, n.d, wander, y) + g * .1 * Math.sin(hum)) / 12);
        const at = pos / 1024, ei = at | 0; unit = raw * (env[ei] + (env[ei + 1] - env[ei]) * (at - ei)); edge = y.edge * (.1 + hot ** 2); const cut = Math.min(y.top, y.dark * 2 ** (y.open * hot)); fa.set(cut, .12, SR); fb.set(cut, .12, SR); na.set(2600 + 3200 * hot, .1, SR);
        k = .2 + y.reed * .62 * hot ** 2.2 + .12 * g; bias = .22 * hot * y.reed; off = Math.tanh(bias); norm = 1 / (Math.tanh(k * 1.05) / 1.05 * (1 - .3 * bias)); air = y.air * (.01 + .03 * (1 - Math.min(1, hot)) + .11 * airy + .03 * g);
      }
      if (pos >= le) pos -= le - ls - xf; const q = pos | 0; if (q + 2 >= frames) break;
      const f = pos - q, j = q * 2, p = j ? j - 2 : 0;
      let l = x[j] + .5 * f * (x[j + 2] - x[p] + f * (2 * x[p] - 5 * x[j] + 4 * x[j + 2] - (x[j + 4] || 0) + f * (3 * (x[j] - x[j + 2]) + (x[j + 4] || 0) - x[p])));
      let r = x[j + 1] + .5 * f * (x[j + 3] - x[p + 1] + f * (2 * x[p + 1] - 5 * x[j + 1] + 4 * x[j + 3] - (x[j + 5] || 0) + f * (3 * (x[j + 1] - x[j + 3]) + (x[j + 5] || 0) - x[p + 1])));
      if (q > le - xf) { const w = (pos - (le - xf)) / xf, z = (q - (le - xf) + ls) * 2, a = Math.cos(w * Math.PI / 2), b = Math.sin(w * Math.PI / 2); l = l * a + x[z] * b; r = r * a + x[z + 1] * b; }
      // Growl: the player hums against the reed, so the two tones beat inside the horn before it saturates.
      hum += TAU * humHz / SR; const beat = 1 + g * .4 * (Math.sin(hum) + .3 * Math.sin(2.03 * hum));
      l = (Math.tanh(l * unit * beat * k + bias) - off) * norm; r = (Math.tanh(r * unit * beat * k + bias) - off) * norm;
      const rasp = 1 + g * .26 * Math.sin(hum - .9); l = fa.lp(ha.hp(l) + edge * sa.hp(l)) * rasp; r = fb.lp(hb.hp(r) + edge * sb.hp(r)) * rasp; const h = nb.hp(na.lp(hiss())) * air * 3;
      let e = i < att ? n.slur ? Math.sin(i / att * Math.PI / 2) : i / att : 1; if (i > hold) { const v = 1 - (i - hold) / rel; e *= n.into ? Math.sin(v * Math.PI / 2) : v * v; }
      shiver += .004 * (bowing - shiver); e *= amp * body * shiver; L[start + i] += (l + h) * pl * e; R[start + i] += (r + h) * pr * e;
    }
  }
}

/** Prepares a part for fingers on strings, hands on keys or mallets: which strings ring on, where the pedal is, how each note is touched. */
export function touch(notes, def, beat) {
  const out = notes.map((n, i) => ({ ...n, i, m: new Set(n.m || []) })), strings = def.by === 'fingers', last = new Map(); let foot = null;
  const change = out.filter(n => n.m.has('pedal') || n.m.has('lift')).map(n => n.t).filter((t, i, a) => !i || t - a[i - 1] > .03);
  for (let i = 0; i < out.length; i++) {
    const n = out[i], near = out[i - 1], rnd = noise(i * 7919 + n.p * 13 + 3), group = out.slice(Math.max(0, i - 7), i + 8).filter(x => Math.abs(x.t - n.t) < .06); n.tilt = rnd();
    if (n.m.has('pedal')) foot = n.t; if (n.m.has('lift')) foot = null;
    if (foot !== null) { const next = change.find(t => t > n.t + .03); n.d = Math.max(n.d, next === undefined ? n.d : Math.min(12, next + .05 - n.t)); n.ped = true; }
    if (n.m.has('ring')) n.d = Math.max(n.d, beat * 4);
    // Fingers: a quick step up or down on one string is hammered or pulled off, not plucked again.
    n.soft = 0; if (strings && group.length === 1 && near && Math.abs(near.p - n.p) <= 4 && near.p !== n.p) { const gap = n.t - (near.t + near.d); if (n.m.has('hammer') || gap < .03 && gap > -.05 && near.d < .22 && n.v < near.v * .97) { n.soft = 1; near.cut = true; } }
    if (n.m.has('slide')) n.from = near && Math.abs(near.p - n.p) <= 7 && near.p !== n.p && n.t - near.t - near.d < .06 && group.length === 1 ? near.p - n.p : -2;
    const q = last.get(n.p); n.again = q && n.t - q.t < .8 ? !q.again : false; last.set(n.p, n); // the same note twice comes from another recording
    if (n.m.has('roll')) n.t += group.filter(x => x.p < n.p).length * clamp(beat * .07, .025, .06);
  }
  if (def.by === 'mallets') return out.flatMap(n => { if (!n.m.has('trem')) return [n]; const step = 1 / 13, k = Math.max(1, Math.round(n.d / step)); return Array.from({ length: k }, (_, j) => ({ ...n, t: n.t + j * n.d / k, d: j === k - 1 ? n.d / k : .25, v: n.v * (.62 + .3 * Math.sin(Math.PI * (j + .5) / k)) * (j & 1 ? .9 : 1), again: !!(j & 1), tilt: ((j * 37) % 17) / 8.5 - 1 })); });
  return out;
}
/** Pitch of a plucked string, in semitones around the note. Hard plucks start a touch sharp, as real strings do. */
export function string(n, u, d) {
  const m = n.m; let c = .11 * n.v ** 2 * Math.exp(-u / .06) + .025 * n.tilt;
  if (m.has('slide')) c += n.from * (1 - ease(u / clamp(Math.abs(n.from) * .022, .05, .14)));
  if (m.has('bend')) { const up = clamp(d * .28, .07, .22); c += -2 * (1 - ease((u - .02) / up)); }
  if (m.has('fall')) c -= 7 * clamp((u - d * .55) / (d * .45), 0, 1.2) ** 1.5;
  if (m.has('vib') || m.has('bend') && d > .5) c += .17 * ease((u - .18) / .3) * (1 - Math.cos(TAU * 5.2 * Math.max(0, u - .18)));
  return c;
}
/** A plucked or struck part. Loudness sets how bright the touch is, not only how loud. */
export function pluck(L, R, notes, def, pick, gain, pan, SR, target, beat) {
  const bent = ['slide', 'bend', 'fall', 'vib'];
  for (const n of touch(notes, def, beat)) {
    const m = n.m, { s, x, layered } = pick(n.p, n.v, n.again), frames = s.frames, base = n.p - s.midi - s.tune, start = Math.round(n.t * SR), dead = m.has('dead'), mute = m.has('mute') || dead, moves = bent.some(k => m.has(k)), strings = def.by === 'fingers';
    const hold = (dead ? .035 : n.d) * SR, rel = (dead ? .03 : n.cut ? .02 : n.ped ? .5 : def.release * (def.by === 'keys' ? 1.35 : 1)) * SR, g = target / s.rms * gain * n.v ** 1.5 * (n.soft ? .8 : 1) * (dead ? 1.1 : 1) / 32768, side = pan + .035 * n.tilt, gl = g * Math.cos((side + 1) * Math.PI / 4) * 1.414, gr = g * Math.sin((side + 1) * Math.PI / 4) * 1.414;
    const fa = svf(), fb = svf(), top = (layered ? 5200 : 2600) * 2 ** ((layered ? 2 : 2.9) * n.v + .12 * n.tilt) * (n.soft ? .6 : 1) * (dead ? .3 : 1), att = n.soft ? .006 * SR : 40; if (!mute) { fa.set(top, .03, SR); fb.set(top, .03, SR); }
    const end = Math.min(L.length - start, Math.ceil(hold + rel)); let pos = n.soft ? Math.min(.028 * SR, frames * .1) : 0, rate = 2 ** ((base + string(n, 0, n.d)) / 12);
    for (let i = 0; i < end; i++, pos += rate) {
      if (i % 32 === 0 && (moves || strings && i < 12000)) rate = 2 ** ((base + string(n, i / SR, n.d)) / 12);
      if (mute && i % 32 === 0) { const c = Math.max(180, top * .5 * Math.exp(-i / SR / .05)); fa.set(c, .05, SR); fb.set(c, .05, SR); }
      const q = pos | 0; if (q + 2 >= frames) break; const f = pos - q, j = q * 2, p = j ? j - 2 : 0;
      const l = x[j] + .5 * f * (x[j + 2] - x[p] + f * (2 * x[p] - 5 * x[j] + 4 * x[j + 2] - (x[j + 4] || 0) + f * (3 * (x[j] - x[j + 2]) + (x[j + 4] || 0) - x[p])));
      const r = x[j + 1] + .5 * f * (x[j + 3] - x[p + 1] + f * (2 * x[p + 1] - 5 * x[j + 1] + 4 * x[j + 3] - (x[j + 5] || 0) + f * (3 * (x[j + 1] - x[j + 3]) + (x[j + 5] || 0) - x[p + 1])));
      let e = i < att ? i / att : 1; if (i > hold) { const v = 1 - (i - hold) / rel; if (v <= 0) break; e *= v * v; }
      if (mute) e *= Math.exp(-i / SR / (dead ? .03 : .16));
      L[start + i] += fa.lp(l) * gl * e; R[start + i] += fb.lp(r) * gr * e;
    }
  }
}
/** A drummer's hands: which hand strikes, how it leans on the time, grace notes before a flam or drag, and pressed rolls. */
export function drummer(notes, inst, seed = 1) {
  const out = [], rnd = noise(seed * 104729 + inst.length * 31), snare = /snare|rim|side/.test(inst), light = /hat|ride|shaker|cabasa|tambourine/.test(inst); let left = false, was = -9, drift = 0;
  for (const n of notes) {
    const gap = n.t - was, quick = gap < .24; left = quick ? !left : false; was = n.t; drift = .92 * drift + .0009 * rnd();
    const weak = left ? 1 : 0, late = (snare ? n.v > .55 ? .005 : .003 : light ? -.001 : 0) + drift, hit = { ...n, t: Math.max(0, n.t + late), v: n.v * (/kick/.test(inst) || !quick ? 1 : weak ? .95 : 1.04), tone: clamp(.62 + .5 * n.v - .07 * weak, .3, 1), tune: (n.tune || 0) + .1 * rnd() + (weak ? -.06 : .04) };
    if (n.r === 'f') out.push({ ...hit, t: Math.max(0, hit.t - .027 - .004 * rnd()), v: hit.v * .38, tone: .7, tune: hit.tune - .15 });
    if (n.r === 'd') for (const k of [2, 1]) out.push({ ...hit, t: Math.max(0, hit.t - k * .034), v: hit.v * (.36 - .04 * k), tone: .68, tune: hit.tune + (k & 1 ? .1 : -.12) });
    if (n.r === 'z') { const k = Math.max(3, Math.round(n.d * 27)); for (let j = 0; j < k; j++) out.push({ ...hit, t: hit.t + j * n.d / k + .002 * rnd(), v: hit.v * (.5 + .12 * rnd()) * (j ? .85 : 1.1), tone: .72, tune: hit.tune + .1 * rnd() }); } else out.push(hit);
  }
  return out;
}
