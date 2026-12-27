// Shows where sounds begin after a trip through this system's codec, to compare one system with another.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { encode, decode } from '../server/audio.mjs';
const dir = path.resolve(import.meta.dirname, '../data/sounds'), m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
const onset = (x, from) => { let pk = 0; for (let i = from; i < from + 30000; i++) pk = Math.max(pk, Math.abs(x[2 * i] || 0)); for (let i = from; i < x.length / 2; i++) if (Math.abs(x[2 * i]) > pk * .3) return i; };
const t0 = Date.now(); decode(path.join(dir, 'piano.m4a')); console.log('piano decoded in', Date.now() - t0, 'ms');
for (const id of ['kick', 'snare', 'piano', 'vibraphone', 'hat'].filter(i => m[i])) { const x = decode(path.join(dir, id + '.m4a')), last = m[id].at(-1); console.log(id, 'frames', x.length / 2, 'first', onset(x, m[id][0].at - 1000), 'last', onset(x, last.at - 1000)); }
const n = 44100 * 3, x = new Float32Array(n * 2); for (const at of [0, 44100, 88200]) for (let i = 0; i < 400; i++) x[2 * (at + i)] = x[2 * (at + i) + 1] = .7 * Math.cos(i * .3) * Math.exp(-i / 90);
const f = path.join(os.tmpdir(), 'align.m4a'); await encode(x, 44100, f, 192000); const y = decode(f); console.log('trip', n, '->', y.length / 2, 'clicks at', [0, 43000, 87000].map(a => { let b = a, pk = 0; for (let i = a; i < a + 6000; i++) if (Math.abs(y[2 * i]) > pk) { pk = Math.abs(y[2 * i]); b = i; } return b; }).join(' '), 'channels', [0, 1].map(c => y[2 * 44100 + c]).join('/')); fs.rmSync(f);
