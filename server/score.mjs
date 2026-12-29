// The Musique score language: parses the code Claude writes into timed notes.
// Forgiving by design: a mistake costs one bar, never the song. Everything odd becomes a warning.
import { MELODIC as PLAYED, DRUMS as KIT, noteToMidi } from './instruments.mjs'; import { SYNTHS, MACHINES } from './synth.mjs'; import { MARKS, marksOf } from './players.mjs';
const MELODIC = { ...PLAYED, ...SYNTHS }, DRUMS = { ...KIT, ...MACHINES };
// Extra settings a part can take in the mix. Those marked true can also move inside a section: "bass.cutoff: 200>3000".
const KNOBS = { vol: 1, pan: 0, verb: 0, drive: 0, crush: 0, echo: 0, tune: 0, cutoff: 1, hp: 1, res: 0, env: 0, attack: 0, decay: 0, sustain: 0, release: 0, detune: 0, glide: 0, fm: 0, ratio: 0, duck: 0, arp: 0, rate: 0, rev: 0 };

const num = s => { const m = /^(\d*\.?\d+)(?:\/(\d+))?$/.exec(s); return m ? m[1] / (m[2] || 1) : NaN; };
// Steps that don't fill the bar evenly are taken as plain note lengths, in time with everyone else, and never squeezed to fit.
const fits = (len, n) => [1, 2, 3, 4, 6, 8, 12, 16].some(k => Math.round(len * k) === n && Math.abs(len * k - n) < .001) || Math.abs(len / n * 4 % 1) < .001;
const inTime = (len, n) => Math.round(len / (fits(4, n) ? 4 / n : [1, .5, .25, .125, .0625].reduce((a, b) => Math.abs(Math.log(b * n / len)) < Math.abs(Math.log(a * n / len)) ? b : a))); // most such bars were counted in 4/4
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const ROOMS = ['dry', 'room', 'hall', 'cathedral'];

function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0; const t = Math.imul(h ^ (h >>> 13), 3266489909); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; }; }

function parseBar(src, len, warn) {
  const out = []; let pos = 0, last = 1; if (/^\s*[-r]?\s*$/.test(src)) return out; // a lone rest is a silent bar
  for (const raw of src.trim().replace(/\s+:\s*(?=[\d.])/g, ':').split(/\s+/)) {
    if (!raw) continue; const tok = raw.replace(/^([^:!?'@^]+)((?:[!?']|@\d*\.?\d+|\^[a-z]+)+):([\d./]+)/, '$1:$3$2'); // marks may come before the length too
    const m = /^([^:!?'@^]+)(?::([\d./]+))?((?:[!?']|@\d*\.?\d+|\^[a-z]+)*)$/.exec(tok);
    if (!m) { warn(`can't read "${tok}"`); continue; }
    const dur = m[2] ? num(m[2]) : last; if (!(dur > 0)) { warn(`bad length in "${tok}"`); continue; }
    last = dur; const at = pos; pos += dur;
    if (at >= len - 1e-6) { warn('bar too long, extra notes dropped'); break; }
    const d = Math.min(dur, len - at), f = m[3] || '';
    if (m[1] === '-' || m[1] === 'r') continue;
    if (m[1] === '_') { out.push({ at, d, hold: true }); continue; }
    const pitches = m[1].split('+').map(noteToMidi);
    if (pitches.some(p => p === null)) { warn(`unknown note in "${tok}"`); if (pitches.every(p => p === null)) continue; }
    const v = /@(\d*\.?\d+)/.exec(f);
    const marks = [...f.matchAll(/\^([a-z]+)/g)].map(x => x[1]).filter(k => MARKS.includes(k) || warn(`no way of playing called ^${k}`));
    out.push({ at, d, ...(marks.length && { m: marks }), p: pitches.filter(p => p !== null), v: v ? clamp(+v[1], .05, 1) : f.includes('!') ? .92 : f.includes('?') ? .45 : .7, st: f.includes("'") });
  }
  if (pos < len - .02 && pos > 0) warn(`bar is ${+pos.toFixed(2)} beats, expected ${len}`);
  return out;
}
function parseSteps(src, len, warn) {
  let s = src.replace(/\s/g, ''); if (!s) return [];
  const eu = /^([xXo])\((\d+),(\d+)(?:,(-?\d+))?\)$/.exec(s); // x(5,16) spreads 5 hits evenly over 16 steps, as Strudel does
  if (eu) { const n = clamp(+eu[3], 1, 64), k = Math.min(+eu[2], n), r = +(eu[4] || 0); s = Array.from({ length: n }, (_, i) => ((((i + r) % n + n) % n) * k) % n < k ? eu[1] : '.').join(''); return [...s].flatMap((c, i) => c === '.' ? [] : [{ at: i * len / n, d: len / n, v: c === 'X' ? 1 : c === 'o' ? .36 : .72 }]); }
  let n = s.length;
  if (!fits(len, n)) { const g = inTime(len, n); warn(`${n} steps doesn't divide the bar, read as ${g}`); n = g; }
  const V = { x: .72, X: 1, o: .36 }, out = [];
  for (let i = 0; i < Math.min(n, s.length); i++) {
    if (V[s[i]]) out.push({ at: i * len / n, d: len / n, v: V[s[i]] });
    else if ('fdz'.includes(s[i])) out.push({ at: i * len / n, d: len / n, v: .78, r: s[i] }); // flam, drag, buzz roll
    else if (/[2-8]/.test(s[i])) for (let j = 0, c = +s[i]; j < c; j++) out.push({ at: (i + j / c) * len / n, d: len / n / c, v: .5 + .3 * (j + 1) / c }); // a digit is a ratchet
  }
  return out;
}
// Steps for a sliced loop: 0-9 a-f pick one of its 16 slices, "-" lets the last one run on, "." cuts it.
function parseSlices(src, len, warn) {
  const s = src.replace(/\s/g, '').toLowerCase(), out = []; let n = s.length; if (!n) return out;
  if (!fits(len, n)) { const g = inTime(len, n); warn(`${n} slices doesn't divide the bar, read as ${g}`); n = g; }
  for (let i = 0; i < Math.min(n, s.length); i++) { const k = '0123456789abcdef'.indexOf(s[i]); if (k >= 0) out.push({ at: i * len / n, d: len / n, v: .8, s: k }); else if (s[i] === '-' && out.length && Math.abs(out.at(-1).at + out.at(-1).d - i * len / n) < 1e-6) out.at(-1).d += len / n; }
  return out;
}
// Pattern tricks after a bar: ~rev ~fast2 ~stut4 ~rot3 ~thin.4
function twist(ev, list, len, rand, warn) {
  for (const w of list) {
    const m = /^([a-z]+)(\d*\.?\d*)$/.exec(w), a = m && m[2] ? +m[2] : NaN, tile = (part, n, span) => Array.from({ length: n }, (_, i) => part.map(e => ({ ...e, at: e.at + i * span }))).flat();
    if (m?.[1] === 'rev') ev = ev.map(e => ({ ...e, at: Math.max(0, len - e.at - e.d) }));
    else if (m?.[1] === 'fast') { const n = clamp(Math.round(a || 2), 1, 8); ev = tile(ev.map(e => ({ ...e, at: e.at / n, d: e.d / n })), n, len / n); }
    else if (m?.[1] === 'stut') { const n = clamp(Math.round(a || 2), 1, 32), span = len / n; ev = tile(ev.filter(e => e.at < span - 1e-6).map(e => ({ ...e, d: Math.min(e.d, span - e.at) })), n, span); }
    else if (m?.[1] === 'rot') ev = ev.map(e => { const at = (e.at + (a || 1) * .25) % len; return { ...e, at, d: Math.min(e.d, len - at) }; });
    else if (m?.[1] === 'thin') ev = ev.filter(() => rand() >= (a || .5));
    else warn(`no pattern trick called ~${w}`);
  }
  return ev.sort((x, y) => x.at - y.at);
}

export function parseScore(text, { partial = false } = {}) {
  const warnings = [], warnAt = (w, m) => { if (warnings.length < 60) warnings.push(`${w}: ${m}`); };
  const meta = { title: '', bpm: 100, meter: '4/4', key: '', room: 'room', swing: '', about: '', form: '' }, mix = {}, sections = {}, loops = {}, mixLines = []; let cur = null, inMix = false;
  text = text.replace(/^```\w*\s*$/gm, '');
  for (const raw of text.split('\n')) {
    const line = raw.replace(/(^|\s)\/\/.*$/, '').trim(); if (!line) continue;
    let m = /^\[(.+?)\]$/.exec(line);
    if (m) {
      if (m[1].trim().toLowerCase() === 'mix') { inMix = true; cur = null; continue; }
      const lp = /^loop\s+(\w+)(?:\s+(\d+))?$/.exec(m[1].trim()); if (lp) { inMix = false; cur = loops[lp[1]] = { name: lp[1], bars: clamp(+(lp[2] || 2), 1, 4), parts: {}, energy: '.85' }; continue; }
      const h = /^(\S+)(?:\s+(\d+))?(?:\s+like\s+(\S+))?$/.exec(m[1].trim()); inMix = false;
      if (!h) { warnAt(line, 'unreadable section heading'); cur = null; continue; }
      const base = h[3] && sections[h[3]]; if (h[3] && !base) warnAt(h[1], `no section called ${h[3]} yet`);
      cur = sections[h[1]] = { name: h[1], bars: clamp(+(h[2] || base?.bars || 8), 1, 64), energy: base?.energy || '.75', rit: false, parts: { ...(base?.parts || {}) } }; continue;
    }
    if (inMix) {
      m = /^(\w+)\s*(?:=\s*(\w+))?((?:\s+\w+=[-\w.]+)*)$/.exec(line);
      if (!m) { if (!/^form:/.test(line)) { warnAt('mix', `can't read "${line}"`); continue; } }
      else {
        const inst = m[2] || m[1], o = {}; for (const [, k, v] of m[3].matchAll(/(\w+)=([-\w.]+)/g)) { if (!(k in KNOBS)) warnAt('mix', `no setting called ${k}`); else if (k === 'arp') o[k] = v; else if (Number.isFinite(+v)) o[k] = +v; else warnAt('mix', `${k} needs a number`); }
        mix[m[1]] = { inst, ...o }; mixLines.push(line); continue;
      }
    }
    m = /^([\w .]+?)\s*:\s*(.*)$/.exec(line); if (!m) { warnAt(cur?.name || 'top', `can't read "${line.slice(0, 40)}"`); continue; }
    const k = m[1].trim(), v = m[2].trim();
    if (k.toLowerCase() === 'form') { meta.form = v; continue; }
    if (cur) {
      if (k === 'energy') cur.energy = v; else if (k === 'rit') cur.rit = /y|true|1/i.test(v); else if (k === 'bpm') cur.bpm = +v; else if (k === 'meter') cur.meter = v;
      else if (v === 'out' || v === '') delete cur.parts[k]; else cur.parts[k] = v;
    } else if (k.toLowerCase() in meta) meta[k.toLowerCase()] = k.toLowerCase() === 'bpm' ? clamp(parseFloat(v) || 100, 30, 240) : v;
  }
  for (const [k, m] of Object.entries(mix)) if (!MELODIC[m.inst] && !DRUMS[m.inst] && !loops[m.inst]) { warnAt('mix', `no instrument called ${m.inst}`); delete mix[k]; }
  const [mn, md] = (/^(\d+)\/(\d+)/.exec(meta.meter) || [0, 4, 4]).slice(1).map(Number), barLen = (mn * 4 / md) || 4;
  if (!ROOMS.includes(meta.room)) meta.room = 'room';
  const sw = /^(8|16)\s+([\d.]+)/.exec(meta.swing), unit = sw ? (sw[1] === '8' ? 1 : .5) : 0, mid = sw ? .5 + clamp(+sw[2], 0, 1) / 6 : .5;
  const swing = b => { if (!unit) return b; const i = Math.floor(b / unit + 1e-9), f = b / unit - i; return (i + (f < .5 ? f / .5 * mid : mid + (f - .5) / .5 * (1 - mid))) * unit; };
  let form = meta.form.split(/[\s,>]+/).filter(Boolean); const known = form.filter(n => sections[n]);
  if (!partial) for (const n of form) if (!sections[n]) warnAt('form', `no section called ${n}`);
  form = partial && !known.length ? Object.keys(sections) : known.length ? known : Object.keys(sections);

  // Beat → seconds, honouring per-section tempo and ritardandos.
  const R = 24; const secs = [0]; const marks = []; let total = 0;
  form = form.slice(0, 40);
  for (const n of form) {
    const s = sections[n], L = s.bars * barLen, bpm = s.bpm > 30 ? clamp(s.bpm, 30, 240) : meta.bpm, rl = Math.min(L, 2 * barLen);
    marks.push({ name: n, beat: total, t: secs.at(-1), bars: s.bars });
    for (let i = 0; i < Math.round(L * R); i++) { const b = i / R, k = s.rit && b > L - rl ? 1 - .32 * (b - (L - rl)) / rl : 1; secs.push(secs.at(-1) + 60 / (bpm * k) / R); }
    total += L;
  }
  const T = b => { const x = clamp(b * R, 0, secs.length - 1), i = Math.floor(x); return secs[i] + (x - i) * ((secs[i + 1] ?? secs[i]) - secs[i]); };

  const tracks = {}, cache = new Map(); const rand = rng(meta.title + meta.bpm);
  for (const mk of marks) {
    const s = sections[mk.name], [e0, e1] = (() => { const p = s.energy.split('>').map(parseFloat); const a = clamp(p[0] || .75, .1, 1); return [a, clamp(p[1] || a, .1, 1)]; })();
    const until = marks[marks.indexOf(mk) + 1]?.t ?? secs.at(-1);
    for (const [id, src] of Object.entries(s.parts)) {
      if (id.includes('.')) { const [part, k] = id.split('.'); if (!KNOBS[k] && !cache.has('!' + id)) { cache.set('!' + id, 1); warnAt(mk.name, `${id} can't move; only vol, cutoff and hp can`); } continue; }
      const mx = mix[id] || (DRUMS[id] || MELODIC[id] || loops[id] ? { inst: id } : null);
      if (!mx) { if (!cache.has('!' + id)) { cache.set('!' + id, 1); warnAt(mk.name, `part "${id}" isn't in the mix`); } continue; }
      const loop = loops[mx.inst] && !DRUMS[mx.inst] && !MELODIC[mx.inst], drum = loop || !!DRUMS[mx.inst], def = loop ? { pan: 0, verb: .06 } : drum ? DRUMS[mx.inst] : MELODIC[mx.inst], key = mk.name + '|' + id;
      if (!cache.has(key)) {
        const bars = []; const list = src.replace(/\|\s*$/, '').replace(/^\s*\|/, '').split('|');
        if (list.length > s.bars) warnAt(key, `${list.length} bars written for a ${s.bars}-bar section`);
        list.slice(0, s.bars).forEach((b, i) => {
          const w = m => warnAt(`${key} bar ${i + 1}`, m), [head, ...tricks] = b.split(/\s*~(?=[a-z])/), h = head.trim(), ev = h === '%' ? bars[i - 1] || [] : (loop ? parseSlices : drum ? parseSteps : parseBar)(h, barLen, w); bars.push(tricks.length ? twist(ev, tricks.map(x => x.trim()), barLen, rand, w) : ev);
        });
        cache.set(key, bars);
      }
      const bars = cache.get(key); if (!bars.length) continue; if (!cache.has('^' + id)) { const can = marksOf(def), odd = [...new Set(bars.flat().flatMap(n => n.m || []))].filter(k => !can.includes(k)); if (odd.length) { cache.set('^' + id, 1); warnAt(key, `${mx.inst} can't play ${odd.map(k => '^' + k).join(' ')}`); } }
      const tr = tracks[id] ??= { id, inst: mx.inst, drum, vol: mx.vol ?? 1, pan: mx.pan ?? def.pan ?? 0, verb: mx.verb ?? def.verb ?? (drum ? .1 : .22), drive: clamp(mx.drive || 0, 0, 1), crush: clamp(mx.crush || 0, 0, 1), echo: clamp(mx.echo || 0, 0, 1), tune: drum ? clamp(mx.tune || 0, -24, 24) : 0, notes: [], loop: loop ? mx.inst : undefined, set: mx, moves: {} };
      for (const k of ['vol', 'cutoff', 'hp']) { const v = s.parts[`${id}.${k}`]; if (v) { const [a, b] = v.split('>').map(parseFloat); if (a >= 0) (tr.moves[k] ??= []).push({ t0: mk.t, t1: until, a, b: b >= 0 ? b : a }); else if (!cache.has('!' + mk.name + id + k)) { cache.set('!' + mk.name + id + k, 1); warnAt(mk.name, `can't read ${id}.${k}`); } } }
      let prev = [];
      for (let b = 0; b < s.bars; b++) for (const n of bars[b % bars.length]) {
        const beat = mk.beat + b * barLen + n.at, t = T(swing(beat)), end = T(swing(beat + n.d));
        if (n.hold) { for (const p of prev) p.d = end - p.t; continue; }
        const en = e0 + (e1 - e0) * (b * barLen + n.at) / (s.bars * barLen);
        const accent = Math.abs(n.at) < .01 ? 1.05 : n.at % 1 < .01 ? 1 : .94;
        const v = clamp(n.v * (.5 + .62 * en) * accent * (1 + (rand() - .5) * .1), .04, 1), j = (rand() - .5) * (drum ? .006 : .014);
        const mkNote = p => ({ t: Math.max(0, t + j), d: Math.max(.04, (end - t) * (n.st ? .45 : 1)), p, v, ...(n.m && { m: n.m }) });
        if (drum) { const x = mkNote(null); if (n.s !== undefined) { x.s = n.s; x.bpm = 30 / (T(beat + .5) - T(beat)) || meta.bpm; } if (n.r) x.r = n.r; tr.notes.push(x); }
        else if (mx.arp && n.p.length > 1) { // chords broken into steps: up, down, updown or random
          const up = [...n.p].sort((x, y) => x - y), seq = mx.arp === 'down' ? up.reverse() : mx.arp === 'updown' ? [...up, ...up.slice(1, -1).reverse()] : up, st = clamp(mx.rate || .25, .0625, 2); prev = [];
          for (let i = 0; i * st < n.d - 1e-6; i++) { const a = T(swing(beat + i * st)), z = T(swing(beat + Math.min(n.d, (i + 1) * st))); let p = seq[mx.arp === 'random' ? Math.floor(rand() * seq.length) : i % seq.length]; while (p < def.range[0]) p += 12; while (p > def.range[1]) p -= 12; tr.notes.push({ t: a, d: (z - a) * .9, p, v }); }
        }
        else {
          // Hands voice a chord: the top sings, the middle steps back. Strums fall on the beat and come up, quicker and lighter, off it.
          const N = n.p.length, up = def.strum && N > 2 && !(n.m || []).includes('roll') && Math.abs(n.at % 1 - .5) < .3 && n.d < 1.1;
          prev = n.p.map((p, i) => { while (p < def.range[0]) p += 12; while (p > def.range[1]) p -= 12; const x = mkNote(p); if (N > 2 && def.by) x.v = clamp(x.v * (i === N - 1 ? 1.05 : i ? .88 : .96) * (up ? .9 : 1), .04, 1); x.t += (up ? (N - 1 - i) * .65 : i) * (def.strum || 0) * (1.25 - .5 * v); tr.notes.push(x); return x; });
        }
      }
    }
  }
  const list = Object.values(tracks).filter(t => t.notes.length); for (const t of list) t.notes.sort((a, b) => a.t - b.t);
  return { meta: { ...meta, form: form.join(' ') }, sections: marks.map(({ name, t, bars }) => ({ name, t, bars })), tracks: list, duration: secs.at(-1), warnings, loops: Object.fromEntries(Object.values(loops).filter(l => list.some(t => t.loop === l.name)).map(l => {
    const bpm = l.bpm > 30 ? clamp(l.bpm, 30, 240) : 136, tape = meter => parseScore([`title: ${l.name}`, `bpm: ${bpm}`, `meter: ${meter}`, '[mix]', ...mixLines, `[L ${l.bars}]`, ...Object.entries(l.parts).filter(([k]) => !loops[k] && !loops[mix[k]?.inst]).map(([k, v]) => `${k}: ${v}`), 'form: L'].join('\n')), odd = x => x.warnings.filter(w => /divide the bar/.test(w)).length;
    // Breaks are nearly always written in 4/4, whatever the song is in. Then the cuts go where the hits are: in odd meters, every half beat.
    let own = l.meter || meta.meter, inner = tape(own); if (!l.meter && own !== '4/4' && odd(inner)) { const four = tape('4/4'); if (odd(four) < odd(inner)) { inner = four; own = '4/4'; } }
    const beats = inner.duration * bpm / 60, hits = inner.tracks.flatMap(t => t.notes.map(n => n.t * bpm / 60)), on = n => hits.filter(h => { const q = h / (beats / n); return Math.abs(q - Math.round(q)) * beats / n < .06; }).length;
    const halves = Math.round(beats * 2); inner.slices = own !== '4/4' && halves >= 4 && halves <= 32 && on(halves) > on(16) ? halves : 16;
    for (const w of inner.warnings) if (!/no instrument called/.test(w)) warnAt('loop ' + l.name, w); return [l.name, inner];
  })) };
}
export const countNotes = s => s.tracks.reduce((n, t) => n + t.notes.length, 0);
