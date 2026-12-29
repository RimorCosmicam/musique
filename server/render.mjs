// Renders a parsed score to stereo audio using the real recordings. Runs in a worker thread.
import { parentPort, workerData, isMainThread } from 'node:worker_threads';
import fs from 'node:fs'; import path from 'node:path'; import { loudness, glue, limit, encode, decode } from './audio.mjs';
import { MELODIC as PLAYED, DRUMS as KIT } from './instruments.mjs'; import { SYNTHS, MACHINES, synthVoice, machineHit, svf } from './synth.mjs'; import { parseScore, countNotes } from './score.mjs'; import { STYLES, sing, pluck, drummer } from './players.mjs';
const MELODIC = { ...PLAYED, ...SYNTHS }, DRUMS = { ...KIT, ...MACHINES };
const SR = 44100, PACKED = path.resolve(import.meta.dirname, '../data/sounds'), DIR = fs.existsSync(path.join(PACKED, 'manifest.json')) ? PACKED : path.resolve(import.meta.dirname, '../data/instruments');
let manifest; const TARGET = .1;

function fft(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const h = len >> 1, a = 2 * Math.PI / len * (inv ? 1 : -1), cs = new Float64Array(h), sn = new Float64Array(h);
    for (let k = 0; k < h; k++) { cs[k] = Math.cos(a * k); sn[k] = Math.sin(a * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < h; k++) { const p = i + k, q = p + h, xr = re[q] * cs[k] - im[q] * sn[k], xi = re[q] * sn[k] + im[q] * cs[k]; re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi; }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
function impulse(room, seed) {
  const [rt, pre, bright] = { dry: [.35, .004, .5], room: [.9, .01, .42], hall: [2.1, .022, .34], cathedral: [4.2, .035, .26] }[room];
  const n = Math.floor(rt * 1.1 * SR), out = new Float32Array(n), p = Math.floor(pre * SR); let s = seed, lp = 0, hp = 0, e = 0;
  const r = () => { s = Math.imul(s, 1664525) + 1013904223 | 0; return s / 2147483648; };
  for (let i = p; i < n; i++) { const t = (i - p) / SR, c = bright * Math.exp(-1.6 * t / rt) + .03; lp += c * (r() - lp); hp += .012 * (lp - hp); out[i] = (lp - hp) * Math.exp(-6.9 * t / rt) * Math.min(1, t / .012); }
  for (let k = 0; k < 7; k++) { const i = p + Math.floor((.004 + .011 * k + .004 * (r() + 1)) * SR); if (i < n) out[i] += r() * .16 / (k + 1); }
  for (const v of out) e += v * v; e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) out[i] *= e; return out;
}
function convolve(x, h) {
  let N = 1; while (N < h.length * 2) N <<= 1; N = Math.max(N, 65536); const B = N - h.length + 1, out = new Float32Array(x.length);
  const hr = new Float64Array(N), hi = new Float64Array(N); hr.set(h); fft(hr, hi);
  for (let o = 0; o < x.length; o += B) {
    const re = new Float64Array(N), im = new Float64Array(N); re.set(x.subarray(o, Math.min(x.length, o + B))); fft(re, im);
    for (let i = 0; i < N; i++) { const a = re[i] * hr[i] - im[i] * hi[i]; im[i] = re[i] * hi[i] + im[i] * hr[i]; re[i] = a; }
    fft(re, im, true); for (let i = 0; i < N && o + i < x.length; i++) out[o + i] += re[i];
  }
  return out;
}
const pcm = new Map();
// Shipped sounds are one compressed file per instrument; raw ones, straight from prepare, are a file per note.
function load(s, id) {
  if (s.at === undefined) { let x = pcm.get(s.file); if (!x) { const b = fs.readFileSync(path.join(DIR, s.file)); x = new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); pcm.set(s.file, x); } return x; }
  let all = pcm.get(id); if (!all) pcm.set(id, all = decode(path.join(DIR, id + '.m4a'))); return s.cut ??= all.subarray(s.at * 2, (s.at + s.frames) * 2);
}
const rr = new Map();
function choose(id, midi, vel, other) {
  const all = manifest[id]; const layers = [...new Set(all.map(s => s.layer))].sort((a, b) => a - b), want = layers[Math.min(layers.length - 1, Math.floor(vel ** 1.1 * layers.length))];
  let best = Infinity, c = [];
  for (const s of all) { const cost = (midi === null ? 0 : Math.abs(midi - s.midi - s.tune)) + Math.abs(layers.indexOf(s.layer) - layers.indexOf(want)) * 1.4; if (cost < best - .3) { best = cost; c = [s]; } else if (cost < best + .3) c.push(s); }
  // Played twice in a row, a note comes from the recording next door rather than the very same one.
  if (other && c.length < 2) { const n = all.filter(s => s !== c[0] && s.layer === c[0].layer && Math.abs(midi - s.midi) <= 3).sort((a, b) => Math.abs(midi - a.midi) - Math.abs(midi - b.midi))[0]; if (n) return n; }
  if (midi === null && c.length < 2) { const w = layers.indexOf(c[0].layer), near = all.filter(s => Math.abs(layers.indexOf(s.layer) - w) <= Math.floor(layers.length / 10)); if (near.length > 1) { const i = rr.get(id) || 0; rr.set(id, i + 1); return near[(i * 2 + 1) % near.length]; } }
  const k = id + midi + want, i = rr.get(k) || 0; rr.set(k, i + 1); return c[i % c.length];
}
// Mixes one note into L/R. `stop` cuts a choked cymbal short.
function voice(L, R, note, def, id, drum, gain, pan, stop) {
  const s = choose(id, note.p, note.v), x = load(s, id), rate = note.p === null ? 2 ** ((note.tune || 0) / 12) : 2 ** ((note.p - s.midi - s.tune) / 12);
  const layered = new Set(manifest[id].map(q => q.layer)).size > 1;
  const g = TARGET / s.rms * gain * note.v ** 1.55 / 32768, gl = g * Math.cos((pan + 1) * Math.PI / 4) * 1.414, gr = g * Math.sin((pan + 1) * Math.PI / 4) * 1.414;
  let start = Math.max(0, Math.round((note.t - (drum ? 0 : def.lag || 0)) * SR)); const sustain = def.kind === 'sustain', att = Math.max(1, (def.attack || .001) * SR), rel = (def.release || .05) * SR;
  if (id === 'cymbal_swell') { let pk = 0, at = 0; for (let i = 0; i < x.length; i += 64) if (Math.abs(x[i]) > pk) { pk = Math.abs(x[i]); at = i >> 1; } start = Math.max(0, start - at); }
  let hold = drum ? Infinity : note.d * SR; if (stop !== undefined) hold = Math.max(400, stop * SR - start);
  const relN = drum ? 700 : rel, frames = s.frames, ls = Math.floor(frames * .4), le = Math.floor(frames * .82), xf = Math.floor((le - ls) * .3);
  const a = (layered ? 1 : Math.min(1, .12 + 1.1 * note.v)) * (note.tone ?? 1), end = Math.min(L.length - start, hold === Infinity ? Math.ceil(frames / rate) : Math.ceil(hold + relN));
  let pos = Math.min((def.skip || 0) * SR, frames * .2), fl = 0, fr = 0;
  for (let i = 0; i < end; i++, pos += rate) {
    if (sustain && pos >= le) pos -= le - ls - xf;
    const k = pos | 0; if (k + 2 >= frames) break; const f = pos - k, j = k * 2, m = j ? j - 2 : 0;
    const cub = (p0, p1, p2, p3) => p1 + .5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
    let l = cub(x[m], x[j], x[j + 2], x[j + 4] || 0), r = cub(x[m + 1], x[j + 1], x[j + 3], x[j + 5] || 0);
    if (sustain && k > le - xf) { const w = (pos - (le - xf)) / xf, q = (k - (le - xf) + ls) * 2, wa = Math.cos(w * Math.PI / 2), wb = Math.sin(w * Math.PI / 2); l = l * wa + x[q] * wb; r = r * wa + x[q + 1] * wb; }
    fl += a * (l - fl); fr += a * (r - fr);
    let e = i < att ? i / att : 1; if (i > hold) { const u = 1 - (i - hold) / relN; if (u <= 0) break; e *= u * u; }
    L[start + i] += fl * gl * e; R[start + i] += fr * gr * e;
  }
}
// Tape-style abuse for a whole part: drive saturates, crush lowers the sample rate and depth, echo repeats on dotted eighths.
function effects(L, R, t, beat) {
  const loud = () => { let e = 0, n = 0; for (let i = 0; i < L.length; i += 3) { const q = L[i] * L[i] + R[i] * R[i]; if (q > 1e-7) { e += q; n++; } } return Math.sqrt(e / Math.max(1, n) / 2); };
  const before = loud(); if (!before) return;
  if (t.drive) { const k = (.6 + 7 * t.drive ** 1.5) / (before * 4); for (let i = 0; i < L.length; i++) { L[i] = Math.tanh(L[i] * k); R[i] = Math.tanh(R[i] * k); } }
  if (t.crush) { let pk = 0; for (let i = 0; i < L.length; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(R[i])); const hold = 1 + Math.round(t.crush * 11), q = pk / 2 ** (11 - 7 * t.crush); let a = 0, b = 0; for (let i = 0; i < L.length; i++) { if (i % hold === 0) { a = Math.round(L[i] / q) * q; b = Math.round(R[i] / q) * q; } L[i] = a; R[i] = b; } }
  const g = before / loud(); if (t.drive || t.crush) for (let i = 0; i < L.length; i++) { L[i] *= g; R[i] *= g; }
  if (t.echo) { const D = Math.round(beat * .75 * SR), wl = new Float32Array(L.length), wr = new Float32Array(L.length); let a = 0, b = 0; for (let i = D; i < L.length; i++) { a += .35 * (L[i - D] + wr[i - D] * .5 - a); b += .35 * (R[i - D] + wl[i - D] * .5 - b); wl[i] = b; wr[i] = a; } for (let i = 0; i < L.length; i++) { L[i] += wl[i] * t.echo; R[i] += wr[i] * t.echo; } }
}
const spread = (g, pan) => [g * Math.cos((pan + 1) * Math.PI / 4) * 1.414, g * Math.sin((pan + 1) * Math.PI / 4) * 1.414];
// A setting's value over time: its mix value, or what a section says ("bass.cutoff: 200>3000"), moving smoothly in between.
function moving(t, k, base) { const m = t.moves[k]; if (!m) return () => base; let i = 0; return s => { if (i >= m.length || s < m[i].t0) i = 0; while (i < m.length && s >= m[i].t1) i++; const q = m[i]; if (!q || s < q.t0) return base; const u = (s - q.t0) / (q.t1 - q.t0); return k === 'vol' ? q.a + (q.b - q.a) * u : Math.max(20, q.a) * (Math.max(20, q.b) / Math.max(20, q.a)) ** u; }; }
const hits = new Map();
function machine(L, R, n, t, gain, pan, stop) {
  const k = `${t.inst}|${t.tune}|${t.set.decay || 1}`; let x = hits.get(k); if (!x) hits.set(k, x = machineHit(t.inst, SR, t.tune, Math.min(4, Math.max(.1, t.set.decay || 1))));
  const [gl, gr] = spread(.42 * gain * n.v ** 1.4, pan), s = Math.round(n.t * SR), cut = stop === undefined ? Infinity : Math.max(200, stop * SR - s), end = Math.min(x.length, L.length - s, cut + 300);
  for (let i = 0; i < end; i++) { const e = i > cut ? 1 - (i - cut) / 300 : 1; L[s + i] += x[i] * gl * e; R[s + i] += x[i] * gr * e; }
}
// Plays a slice of a recorded loop at the song's speed, so a faster song pitches the break up as old samplers did.
function slice(L, R, n, t, loop, bpm, gain, pan) {
  const [gl, gr] = spread(gain * n.v ** 1.2, pan), len = loop.l.length, s = Math.round(n.t * SR), rate = (n.bpm || bpm) / loop.bpm * 2 ** (t.tune / 12), from = n.s % loop.slices * len / loop.slices, size = Math.floor(n.d * SR), end = Math.min(size + 130, L.length - s), back = t.set.rev ? -1 : 1; let p = back < 0 ? from + len / loop.slices - 1 : from;
  for (let i = 0; i < end; i++, p += rate * back) { const j = ((Math.floor(p) % len) + len) % len, f = p - Math.floor(p), q = (j + 1) % len, e = Math.min(1, i / 60) * (i > size ? 1 - (i - size) / 130 : 1); L[s + i] += (loop.l[j] * (1 - f) + loop.l[q] * f) * gl * e; R[s + i] += (loop.r[j] * (1 - f) + loop.r[q] * f) * gr * e; }
}
// One whole part on its own, with its effects.
function stem(t, score, N, loops) {
  const L = new Float32Array(N), R = new Float32Array(N), def = t.loop ? { gain: 1 } : t.drum ? DRUMS[t.inst] : MELODIC[t.inst], g = def.gain * Math.min(2, Math.max(0, t.vol)), pan = Math.max(-1, Math.min(1, t.pan)), bpm = score.meta.bpm;
  const synth = !t.drum && SYNTHS[t.inst], cut = moving(t, 'cutoff', t.set.cutoff || synth?.cutoff || 20000);
  if (t.loop) for (const n of t.notes) slice(L, R, n, t, loops[t.loop], bpm, g, pan);
  else if (synth) { const o = { ...def, ...Object.fromEntries(Object.entries(t.set).filter(([k, v]) => k in { res: 1, env: 1, attack: 1, decay: 1, sustain: 1, release: 1, detune: 1, glide: 1, fm: 1, ratio: 1 } && v >= 0)) }; if (o.detune && !o.voices) o.voices = 2; o.attack = Math.min(8, o.attack); o.release = Math.min(8, o.release); let prev; for (const n of t.notes) { const joined = o.glide && prev && n.t - prev.t > .02 && n.t < prev.t + prev.d + .03; synthVoice(L, R, SR, n, o, g, pan, cut, joined ? prev.p : null); prev = n; } }
  else if (def.by) {
    const id = def.from || t.inst, layered = new Set(manifest[id].map(q => q.layer)).size > 1, pick = (p, v, other) => { const s = choose(id, p + (def.shift || 0), v, other); return { s, x: load(s, id), layered }; };
    if (STYLES[def.by]) sing(L, R, t.notes, def, pick, g, pan, SR, TARGET); else pluck(L, R, t.notes, def, pick, g, pan, SR, TARGET, 60 / bpm);
  }
  else { const c = t.drum && score.chokes[def.choke], m = t.drum && MACHINES[t.inst]; for (const n of t.drum && !m ? drummer(t.notes, t.inst, t.id.length) : t.notes) { const stop = c ? c.find(x => x > n.t + .02) : undefined; if (m) machine(L, R, n, t, g, pan, stop); else voice(L, R, t.tune ? { ...n, tune: (n.tune || 0) + t.tune } : n, def, t.inst, t.drum, g, pan, stop); } }
  if (t.drive || t.crush || t.echo) effects(L, R, t, 60 / bpm);
  const wide = !synth && (t.set.cutoff || t.moves.cutoff), hp = moving(t, 'hp', t.set.hp || 0), thin = t.set.hp || t.moves.hp, vol = t.moves.vol && moving(t, 'vol', 1);
  if (wide || thin || vol) { const a = svf(), b = svf(), c = svf(), d = svf(), q = t.set.res || .1; let v = 1; for (let i = 0; i < N; i++) { if (i % 32 === 0) { const s = i / SR; if (wide) { const f = cut(s); a.set(f, q, SR); b.set(f, q, SR); } if (thin) { const f = hp(s); c.set(f, .2, SR); d.set(f, .2, SR); } } if (vol) v += .002 * (Math.min(2, vol(i / SR)) - v); let l = L[i], r = R[i]; if (wide) { l = a.lp(l); r = b.lp(r); } if (thin) { l = c.hp(l); r = d.hp(r); } L[i] = l * v; R[i] = r * v; } }
  if (t.set.duck > 0) { const ks = score.kicks, amt = Math.min(1, t.set.duck), back = Math.min(.3, 45 / bpm) * SR; let k = -1, e = 1; for (let i = 0; i < N; i++) { while (k + 1 < ks.length && ks[k + 1] * SR <= i) k++; const u = k < 0 ? 1 : Math.min(1, (i - ks[k] * SR) / back); e += .01 * (1 - amt * (1 - u * u) - e); L[i] *= e; R[i] *= e; } }
  return [L, R];
}
function prepare(score) {
  score.chokes = {}; for (const t of score.tracks) { const c = DRUMS[t.inst]?.choke; if (c) for (const n of t.notes) (score.chokes[c] ??= []).push(n.t); } for (const c of Object.values(score.chokes)) c.sort((a, b) => a - b);
  score.kicks = score.tracks.filter(t => t.drum && /kick|gabber|bass_drum/.test(t.inst)).flatMap(t => t.notes.map(n => n.t)).sort((a, b) => a - b); return score;
}
// Records a written break once, folding its ringing tail back to the start, ready for slicing.
function record(loop) {
  prepare(loop); const len = Math.round(loop.duration * SR), N = len + SR, l = new Float32Array(len), r = new Float32Array(len); let e = 0;
  for (const t of loop.tracks) { const [a, b] = stem(t, loop, N, {}); for (let i = 0; i < N; i++) { l[i % len] += a[i]; r[i % len] += b[i]; } }
  for (let i = 0; i < len; i++) e += l[i] ** 2 + r[i] ** 2; const g = e ? .13 / Math.sqrt(e / len / 2) : 0; for (let i = 0; i < len; i++) { l[i] = Math.tanh(l[i] * g * 1.6) / 1.6; r[i] = Math.tanh(r[i] * g * 1.6) / 1.6; }
  return { l, r, bpm: loop.meta.bpm, slices: loop.slices };
}
/** Saves the track, and beside it the band and the drums on their own (band.m4a, drums.m4a), which add up to it. */
export async function render(text, outFile, { only } = {}) {
  manifest ??= JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json')));
  const score = parseScore(text); if (!countNotes(score)) throw new Error('The score has no playable notes');
  const tail = { dry: 1.6, room: 2.4, hall: 3.6, cathedral: 5 }[score.meta.room], N = Math.ceil((score.duration + tail) * SR);
  const bus = () => ({ L: new Float32Array(N), R: new Float32Array(N), SL: new Float32Array(N), SR: new Float32Array(N) }), over = new Float32Array(N), band = bus(), kit = score.tracks.some(t => t.drum) ? bus() : null, levels = {};
  prepare(score); const loops = Object.fromEntries(Object.entries(score.loops).map(([k, l]) => [k, record(l)]));
  for (const t of score.tracks) {
    const [tl, tr] = stem(t, score, N, loops);
    let e = 0, act = 0; for (let i = 0; i < N; i += 4) { const q = tl[i] ** 2 + tr[i] ** 2; e += q; if (q > 1e-6) act++; } levels[t.id] = +(10 * Math.log10(e / Math.max(1, act) / 2 + 1e-12)).toFixed(1);
    const sv = Math.min(1, Math.max(0, t.verb)), b = t.drum ? kit : band; for (let i = 0; i < N; i++) { b.L[i] += tl[i]; b.R[i] += tr[i]; b.SL[i] += tl[i] * sv; b.SR[i] += tr[i] * sv; }
    if (t.drum && !t.loop && !MACHINES[t.inst]) for (let i = 0; i < N; i++) over[i] += tl[i] + tr[i];
  }
  if (kit && score.meta.room !== 'dry') { // the kit as the room hears it: one pair of far microphones, squeezed, tucked underneath
    const near = impulse('dry', 4242), far = impulse('dry', 2424); let pk = 0, e = 0; for (const h of [near, far]) for (let i = 1; i < h.length; i++) h[i] = .6 * h[i] + .4 * h[i - 1]; const a = convolve(over, near), b = convolve(over, far);
    for (let i = 0; i < N; i++) { e = Math.max(Math.abs(a[i]), Math.abs(b[i]), e * .9997); pk = Math.max(pk, e); } e = 0;
    if (pk) for (let i = 0; i < N; i++) { e = Math.max(Math.abs(a[i]), Math.abs(b[i]), e * .9997); const g = .16 * (pk / (e + pk * .12)) ** .45; kit.L[i] += a[i] * g; kit.R[i] += b[i] * g; }
  }
  const wet = b => { const wl = convolve(b.SL, impulse(score.meta.room, 12345)), wr = convolve(b.SR, impulse(score.meta.room, 67891)), x = new Float32Array(N * 2); for (let i = 0; i < N; i++) { x[2 * i] = b.L[i] + wl[i] * .9; x[2 * i + 1] = b.R[i] + wr[i] * .9; } return x; };
  const alone = [wet(band), kit && wet(kit)].filter(Boolean), out = new Float32Array(N * 2); let last = 0;
  for (let i = 0; i < N; i++) { let a = 0, b = 0; for (const x of alone) { a += x[2 * i]; b += x[2 * i + 1]; } out[2 * i] = a; out[2 * i + 1] = b; if (Math.abs(a) + Math.abs(b) > 6e-4) last = i; }
  const n = Math.min(N, last + Math.floor(.25 * SR)); for (let i = Math.max(0, n - SR); i < n; i++) { const f = (n - i) / SR; for (const x of [out, ...alone]) { x[2 * i] *= f; x[2 * i + 1] *= f; } }
  const x = out.subarray(0, n * 2), lufs = loudness(x, SR), own = alone.map(y => y.subarray(0, n * 2)); glue(x, SR, lufs, own); limit(x, SR, 10 ** (Math.min(24, -14.5 - loudness(x, SR)) / 20), own);
  const beside = f => path.join(path.dirname(outFile), f); await Promise.all([only !== 'parts' && encode(x, SR, outFile, 192000), encode(own[0], SR, beside('band.m4a'), 160000), own[1] && encode(own[1], SR, beside('drums.m4a'), 160000)]);
  const timeline = { duration: n / SR, meta: score.meta, sections: score.sections, tracks: score.tracks.map(t => ({ id: t.id, inst: t.inst, drum: t.drum, notes: t.notes.map(q => [+q.t.toFixed(3), +q.d.toFixed(3), q.p, +q.v.toFixed(2)]) })) };
  return { timeline, warnings: score.warnings, levels, lufs };
}
if (!isMainThread) render(workerData.text, workerData.out, { only: workerData.only }).then(r => parentPort.postMessage(r), e => parentPort.postMessage({ error: e.message }));
