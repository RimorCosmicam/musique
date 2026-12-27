// The electronic side: oscillators through moving filters, and drum machines built from sine sweeps and noise.
// Everything here is computed, so there are no samples to load.
export const SYNTHS = {
  sine:     { range: [24, 100], gain: 0.6, attack: .005, decay: .3, sustain: .8, release: .08, osc: 'sine', cutoff: 18000, hint: 'pure tone; deep sub bass' },
  triangle: { range: [24, 100], gain: 0.5, attack: .004, decay: .3, sustain: .7, release: .1, osc: 'tri', cutoff: 9000, hint: 'soft, flute-like; mellow leads' },
  square:   { range: [24, 100], gain: 0.32, attack: .003, decay: .25, sustain: .6, release: .08, osc: 'square', cutoff: 5000, hint: 'hollow; chip leads, organ bass' },
  saw:      { range: [24, 100], gain: 0.6, attack: .003, decay: .3, sustain: .6, release: .1, osc: 'saw', cutoff: 3500, env: .25, hint: 'bright; leads, brassy stabs' },
  supersaw: { range: [36, 96], gain: 0.48, attack: .01, decay: .5, sustain: .8, release: .3, osc: 'saw', voices: 5, detune: .3, cutoff: 6000, hint: 'wide stacked saws; rave stabs, trance chords' },
  acid:     { range: [28, 72], gain: .8, attack: .002, decay: .2, sustain: .35, release: .04, osc: 'saw', cutoff: 380, res: .8, env: .55, glide: .05, mono: true, hint: 'squelching 303-style line; joined notes slide' },
  reese:    { range: [24, 60], gain: 0.42, attack: .01, decay: .5, sustain: 1, release: .09, osc: 'saw', voices: 3, detune: .38, cutoff: 650, res: .15, sub: .6, glide: .04, mono: true, hint: 'growling detuned jungle bass' },
  fm:       { range: [28, 100], gain: 0.6, attack: .002, decay: .5, sustain: .25, release: .2, osc: 'fm', fm: 2.5, ratio: 2, cutoff: 14000, hint: 'digital bells, electric piano, metallic bass; shape with fm and ratio' },
  pluck:    { range: [36, 96], gain: .8, attack: .001, decay: .16, sustain: 0, release: .1, osc: 'square', cutoff: 900, env: .5, res: .3, hint: 'short filtered blip; arpeggios' },
  pad:      { range: [36, 90], gain: .5, attack: .5, decay: 1, sustain: .9, release: 1.2, osc: 'saw', voices: 5, detune: .2, cutoff: 1400, verb: .5, hint: 'slow warm wash' },
  noise:    { range: [24, 108], gain: .4, attack: .01, decay: .5, sustain: .8, release: .2, osc: 'noise', cutoff: 3000, res: .5, hint: 'filtered noise; risers and sweeps, pitch sets nothing' },
};
export const MACHINES = {
  kick808: { gain: 0.85, len: 1.1 }, snare808: { gain: .8, len: .3 }, clap808: { gain: .7, len: .4, pan: .05 }, hat808: { gain: .3, len: .07, pan: .15, choke: 'machine' }, hat808_open: { gain: 0.4, len: .45, pan: .15, choke: 'machine' }, cowbell808: { gain: .35, len: .4, pan: -.2 }, tom808: { gain: 0.7, len: .45, pan: -.1 },
  kick909: { gain: 0.8, len: .42 }, snare909: { gain: .85, len: .28 }, clap909: { gain: .7, len: .3, pan: .05 }, hat909: { gain: .32, len: .06, pan: .18, choke: 'machine' }, hat909_open: { gain: 0.42, len: .32, pan: .18, choke: 'machine' }, ride909: { gain: .3, len: .9, pan: -.2 }, rim909: { gain: .5, len: .06, pan: .1 },
  gabber: { gain: 0.36, len: .36 }, zap: { gain: 0.35, len: .2 }, glitch: { gain: 0.2, len: .05 },
};
const TAU = 2 * Math.PI;
function noiseGen(seed) { let s = seed | 0 || 1; return () => { s = Math.imul(s, 1664525) + 1013904223 | 0; return s / 2147483648; }; }
/** Two-pole state variable filter that stays stable while its cutoff moves. */
export function svf() {
  let a = 0, b = 0, g = 0, k = 1, a1 = 0, a2 = 0, a3 = 0;
  return { set(hz, res, sr) { g = Math.tan(Math.PI * Math.min(.45, Math.max(16, hz) / sr)); k = 2 - 1.92 * Math.min(1, Math.max(0, res)); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }, lp(x) { const v3 = x - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; return v2; }, hp(x) { const v3 = x - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3; a = 2 * v1 - a; b = 2 * v2 - b; return x - k * v1 - v2; } };
}
const blep = (p, dp) => { if (p < dp) { const t = p / dp; return t + t - t * t - 1; } if (p > 1 - dp) { const t = (p - 1) / dp; return t * t + t + t + 1; } return 0; };

/** Adds one synth note to L/R. `cut(t)` gives the part's cutoff in Hz at a moment, `from` a pitch to slide from. */
export function synthVoice(L, R, SR, note, o, gain, pan, cut, from) {
  const start = Math.round(note.t * SR), hold = Math.max(1, Math.round(note.d * SR)), rel = Math.max(40, o.release * SR), end = Math.min(L.length - start, Math.ceil(hold + rel)); if (end <= 0) return;
  const V = o.voices || 1, ph = [], dt = [], pl = [], pr = [], rnd = noiseGen(start * 31 + note.p * 977 + 1);
  for (let i = 0; i < V; i++) { const x = V > 1 ? i / (V - 1) * 2 - 1 : 0, w = Math.max(-1, Math.min(1, pan + x * .7)); ph.push(V > 1 ? (rnd() + 1) / 2 : 0); dt.push(2 ** (x * (o.detune || 0) / 12)); pl.push(Math.cos((w + 1) * Math.PI / 4) * 1.414); pr.push(Math.sin((w + 1) * Math.PI / 4) * 1.414); }
  const fl = svf(), fr = svf(), f0 = 440 * 2 ** ((note.p - 69) / 12), slide = from == null ? 0 : (from - note.p) / 12, gl = Math.max(1, (o.glide || 0) * SR), g = .32 * gain * note.v ** 1.3 / Math.sqrt(V), att = Math.max(20, o.attack * SR), dec = Math.max(40, o.decay * SR);
  const level = i => i < att ? i / att : o.sustain + (1 - o.sustain) * Math.exp(-3 * (i - att) / dec), top = level(hold); let sp = 0, mp = 0, f = f0;
  for (let i = 0; i < end; i++) {
    if (i % 16 === 0) { if (slide) f = f0 * 2 ** (slide * Math.exp(-4 * i / gl)); const e = Math.exp(-3 * Math.max(0, i - att) / dec), c = cut((start + i) / SR) * 2 ** ((o.env || 0) * 7 * e * (.45 + .55 * note.v)); fl.set(Math.min(19000, c), o.res || 0, SR); fr.set(Math.min(19000, c), o.res || 0, SR); }
    let l = 0, r = 0;
    for (let k = 0; k < V; k++) {
      const d = f * dt[k] / SR; let p = ph[k] + d; p -= p | 0; ph[k] = p; let y;
      switch (o.osc) {
        case 'saw': y = 2 * p - 1 - blep(p, d); break;
        case 'square': { let q = p + .5; q -= q | 0; y = (p < .5 ? 1 : -1) + blep(p, d) - blep(q, d); break; }
        case 'tri': y = 1 - 4 * Math.abs(p - .5); break;
        case 'fm': mp += d * o.ratio; mp -= mp | 0; y = Math.sin(TAU * p + o.fm * Math.exp(-2.2 * i / dec) * Math.sin(TAU * mp)); break;
        case 'noise': y = rnd(); break;
        default: y = Math.sin(TAU * p);
      }
      l += y * pl[k]; r += y * pr[k];
    }
    if (o.sub) { sp += f / SR; sp -= sp | 0; const y = Math.sin(TAU * sp) * o.sub * Math.sqrt(V); l += y; r += y; }
    let e = i < hold ? level(i) : top * (1 - (i - hold) / rel) ** 2;
    L[start + i] += fl.lp(l) * g * e; R[start + i] += fr.lp(r) * g * e;
  }
}

/** One hit of a drum machine as mono samples. `tune` in semitones, `decay` scales its length. */
export function machineHit(name, SR, tune = 0, decay = 1) {
  const n = Math.ceil(MACHINES[name].len * decay * SR), out = new Float32Array(n), k = 2 ** (tune / 12), r = noiseGen(name.length * 7919 + 3), D = decay, ex = (t, d) => Math.exp(-t / (d * D)), a = svf(), b = svf(); let p = 0, q = 0;
  const metal = [205, 304, 370, 523, 540, 800], mp = metal.map(() => 0), clang = m => { let y = 0; for (let j = 0; j < 6; j++) { mp[j] += metal[j] * m * k / SR; mp[j] -= mp[j] | 0; y += mp[j] < .5 ? 1 : -1; } return y / 6; };
  const osc = hz => { p += hz * k / SR; return Math.sin(TAU * p); }, osc2 = hz => { q += hz * k / SR; return Math.sin(TAU * q); }, clapEnv = t => t < .03 ? 1 - (t % .01) / .01 * .8 : ex(t - .03, .075);
  const F = {
    kick808: t => osc(47 + 90 * Math.exp(-t / .018)) * ex(t, .34) * 1.1 + r() * .12 * Math.exp(-t / .002), kick909: t => Math.tanh(1.8 * osc(50 + 210 * Math.exp(-t / .022)) * ex(t, .13)) + r() * .3 * Math.exp(-t / .003), gabber: t => Math.tanh(9 * osc(52 + 260 * Math.exp(-t / .03)) * ex(t, .16)) * .8,
    snare808: t => (osc(180) * .6 + osc2(330) * .35) * ex(t, .055) + a.hp(r()) * .55 * ex(t, .075), snare909: t => osc(190 + 90 * Math.exp(-t / .012)) * .8 * ex(t, .05) + a.hp(r()) * .7 * ex(t, .08),
    clap808: t => b.lp(a.hp(r())) * 2 * clapEnv(t), clap909: t => a.hp(r()) * 1.3 * clapEnv(t), hat808: t => a.hp(clang(2)) * 1.6 * ex(t, .018), hat808_open: t => a.hp(clang(2)) * 1.6 * ex(t, .14), hat909: t => a.hp(clang(2.6) * .7 + r() * .7) * 1.3 * ex(t, .015), hat909_open: t => a.hp(clang(2.6) * .7 + r() * .7) * 1.3 * ex(t, .1), ride909: t => a.hp(clang(3.1) * .9 + r() * .25) * ex(t, .3),
    cowbell808: t => { p += 540 * k / SR; q += 800 * k / SR; return b.lp((p % 1 < .5 ? 1 : -1) + (q % 1 < .5 ? 1 : -1)) * .5 * (.6 * ex(t, .015) + .4 * ex(t, .1)); }, tom808: t => osc(105 + 60 * Math.exp(-t / .03)) * ex(t, .14), rim909: t => (osc(1700) + osc2(480)) * .6 * ex(t, .009),
    zap: t => osc(90 + 5200 * Math.exp(-t / .028)) * ex(t, .06), glitch: t => Math.sign(osc(2400 * (1 + r() * .8))) * .6 * ex(t, .014),
  }[name];
  a.set({ snare808: 1400, snare909: 1100, clap808: 700, clap909: 900, hat808: 7000, hat808_open: 7000, hat909: 7500, hat909_open: 7500, ride909: 5200 }[name] || 200, .1, SR); b.set(name === 'cowbell808' ? 2600 : 3200, .25, SR);
  let pk = 0; for (let i = 0; i < n; i++) { out[i] = F(i / SR) * Math.min(1, i / 24) * Math.min(1, (n - i) / 200); pk = Math.max(pk, Math.abs(out[i])); }
  for (let i = 0; i < n; i++) out[i] /= pk; return out;
}
