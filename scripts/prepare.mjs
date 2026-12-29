// Turns the raw recordings into trimmed, levelled, tuned PCM the renderer can read directly.
// Reads from MUSIQUE_SAMPLES (default ../Music) and never writes there.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { MELODIC, DRUMS, noteToMidi, midiToNote } from '../server/instruments.mjs';
const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = process.env.MUSIQUE_SAMPLES || path.resolve(ROOT, '../Music');
const OUT = path.join(ROOT, 'data/instruments');
const SR = 44100;

const DYN = { pp: 1, p: 2, soft: 2, mp: 3, med: 3, medium: 3, mf: 4, f: 5, loud: 5, ff: 6, fff: 7 };
function layerOf(name) {
  const base = name.replace(/\.\w+$/, '');
  let m = /_vl?(\d+)(?=_|$)/i.exec(base); if (m) return +m[1];
  m = /v([LH])$/.exec(base); if (m) return m[1] === 'L' ? 1 : 2;
  m = /_(pp|p|soft|mp|med|medium|mf|f|loud|ff|fff)(?=_|$|\d)/.exec(base); if (m) return DYN[m[1]];
  return 5;
}
const noteOf = n => { const m = /(?:^|[_ -])([A-Ga-g][#b]?-?\d)(?=[_ .v])/.exec(n); return m && noteToMidi(m[1]); };

function decode(file, maxSec) {
  return new Promise((ok, no) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-t', String(maxSec), '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-']);
    const c = []; let err = '';
    p.stdout.on('data', d => c.push(d)); p.stderr.on('data', d => err += d);
    p.on('close', code => { if (code) return no(new Error(file + ': ' + err)); const b = Buffer.concat(c); ok(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length >> 3 << 3)))); });
  });
}
// McLeod-style pitch: first strong peak of the normalised autocorrelation.
function pitch(x, n) {
  const W = 4096, start = Math.min(Math.floor(.18 * SR), Math.max(0, n - 2 * W)); if (n < 2 * W) return null;
  const m = new Float32Array(2 * W); for (let i = 0; i < 2 * W; i++) m[i] = x[(start + i) * 2] + x[(start + i) * 2 + 1];
  const maxLag = 2000, nsdf = new Float32Array(maxLag + 1);
  for (let l = 8; l <= maxLag; l++) { let a = 0, e = 0; for (let i = 0; i < W; i++) { a += m[i] * m[i + l]; e += m[i] * m[i] + m[i + l] * m[i + l]; } nsdf[l] = e ? 2 * a / e : 0; }
  let l = 8; while (l < maxLag && nsdf[l] > 0) l++;
  const peaks = []; let best = -1;
  for (; l < maxLag; l++) { if (nsdf[l] > 0 && (best < 0 || nsdf[l] > nsdf[best])) best = l; if (nsdf[l] <= 0 && best > 0) { peaks.push(best); best = -1; } }
  if (!peaks.length) return null;
  const top = Math.max(...peaks.map(p => nsdf[p])); const pk = peaks.find(p => nsdf[p] >= .9 * top);
  const at = p => { const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1]; return p + ((a - c) / (2 * (a - 2 * b + c)) || 0); };
  // Refine over many periods: one period of a high note is only a dozen samples long.
  let per = at(pk);
  for (let k = 2; k * per < Math.min(maxLag - 3, 600); k++) {
    let c = Math.round(k * per), b = c; for (let i = Math.max(1, c - 2); i <= c + 2; i++) if (nsdf[i] > nsdf[b]) b = i;
    if (nsdf[b] < .8 * nsdf[pk]) break; per = at(b) / k;
  }
  return { midi: 69 + 12 * Math.log2(SR / per / 440), clarity: nsdf[pk] };
}
async function convert(file, dst, kind) {
  let x = await decode(file, kind === 'sustain' ? 10 : 9); let n = x.length / 2, peak = 0;
  for (const v of x) if (Math.abs(v) > peak) peak = Math.abs(v);
  if (peak < 1e-4) return null;
  let s = 0; const th = peak * (kind === 'sustain' ? .03 : .015);
  while (s < n && Math.abs(x[2 * s]) < th && Math.abs(x[2 * s + 1]) < th) s++;
  s = Math.max(0, s - 66); let e = n; const te = peak * .002;
  while (e > s && Math.abs(x[2 * e - 2]) < te && Math.abs(x[2 * e - 1]) < te) e--;
  x = x.subarray(2 * s, 2 * e); n = e - s; peak = 0;
  // loudest 120 ms: a fair "how loud does this feel" for plucks, hits and held notes alike
  const win = Math.min(n, Math.floor(.12 * SR)); let sum = 0, max = 0;
  for (let i = 0; i < n; i++) { sum += x[2 * i] ** 2 + x[2 * i + 1] ** 2; if (i >= win) sum -= x[2 * (i - win)] ** 2 + x[2 * (i - win) + 1] ** 2; if (sum > max) max = sum; }
  for (const v of x) if (Math.abs(v) > peak) peak = Math.abs(v);
  const out = new Int16Array(n * 2), g = .98 / peak; const fade = Math.min(n, 1500);
  for (let i = 0; i < n; i++) { const f = i > n - fade ? (n - i) / fade : 1; out[2 * i] = x[2 * i] * g * f * 32767; out[2 * i + 1] = x[2 * i + 1] * g * f * 32767; }
  await fs.promises.writeFile(dst, Buffer.from(out.buffer));
  return { frames: n, rms: Math.sqrt(max / win / 2) * g, pitch: kind === 'drum' ? null : pitch(x, n) };
}
const jobs = [];
for (const [id, d] of [...Object.entries(MELODIC), ...Object.entries(DRUMS).map(([k, v]) => [k, { ...v, kind: 'drum' }])]) {
  if (d.from) continue; // plays another instrument's recordings
  const files = fs.readdirSync(path.join(SRC, d.dir)).filter(f => /\.(wav|flac)$/i.test(f) && (!d.match || d.match.test(f))).sort();
  if (!files.length) { console.error('NO FILES', id); continue; }
  fs.mkdirSync(path.join(OUT, id), { recursive: true });
  files.forEach((f, i) => jobs.push({ id, d, f, i }));
}
console.log(jobs.length, 'recordings from', SRC);
const manifest = {}; let done = 0;
await Promise.all(Array.from({ length: Math.min(6, os.cpus().length) }, async () => {
  for (let j; (j = jobs.shift());) {
    const r = await convert(path.join(SRC, j.d.dir, j.f), path.join(OUT, j.id, j.i + '.pcm'), j.d.kind);
    if (++done % 200 === 0) console.log(done);
    if (!r) continue;
    const named = j.d.kind === 'drum' ? null : noteOf(j.f); if (named === null && j.d.kind !== 'drum') { console.error('no note in', j.id, j.f); continue; }
    (manifest[j.id] ??= []).push({ file: `${j.id}/${j.i}.pcm`, src: j.f, frames: r.frames, rms: r.rms, layer: layerOf(j.f), midi: named === null ? null : named + 12 * j.d.oct, heard: r.pitch });
  }
}));
// Check names against measured pitch; keep small tuning corrections, report anything odd.
for (const [id, list] of Object.entries(manifest)) {
  list.sort((a, b) => a.midi - b.midi || a.layer - b.layer || (a.file < b.file ? -1 : 1));
  if (!MELODIC[id]) { for (const s of list) delete s.heard; continue; }
  const offs = list.filter(s => s.heard?.clarity > .85).map(s => s.heard.midi - s.midi).sort((a, b) => a - b);
  const med = offs[offs.length >> 1]; const odd = [], d = MELODIC[id];
  for (const s of list) {
    const o = s.heard && s.heard.clarity > .85 ? s.heard.midi - s.midi : null;
    s.tune = o !== null && Math.abs(o) < 1.6 ? +o.toFixed(3) : 0;
    // Hearing a harmonic or sub-harmonic is the detector's mistake; anything else is a bad recording.
    const harmonic = o !== null && [12, 19, 24, 28, 31, 34, 36, -12, -19, -24].some(h => Math.abs(o - h) < .6);
    if (o !== null && Math.abs(o) >= 1.6 && !harmonic && !d.inharmonic) s.drop = true;
    if (o !== null && Math.abs(o) >= .7) odd.push((s.drop ? 'DROPPED ' : '') +`${s.src}: heard ${midiToNote(Math.round(s.heard.midi))} named ${midiToNote(s.midi)}`);
    delete s.heard;
  }
  manifest[id] = list.filter(s => !s.drop);
  console.log(id.padEnd(16), String(list.length).padStart(3), `${midiToNote(list[0].midi)}..${midiToNote(list.at(-1).midi)}`.padEnd(10), 'layers', [...new Set(list.map(s => s.layer))].join(','), 'median offset', med?.toFixed(2), odd.length ? `ODD ${odd.length}: ${odd.slice(0, 4).join(' | ')}` : '');
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest));
