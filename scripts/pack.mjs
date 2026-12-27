// Packs data/instruments into one small AAC file per instrument in data/sounds, for shipping inside the app.
import fs from 'node:fs'; import path from 'node:path'; import { encode } from '../server/audio.mjs'; import { DRUMS } from '../server/instruments.mjs';
const ROOT = path.resolve(import.meta.dirname, '..'), IN = path.join(ROOT, 'data/instruments'), OUT = path.join(ROOT, 'data/sounds'), m = JSON.parse(fs.readFileSync(path.join(IN, 'manifest.json'))), GAP = 2048 * 2;
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const todo = Object.entries(m);
await Promise.all(Array.from({ length: 4 }, async () => { for (let e; e = todo.pop();) { const [id, list] = e, parts = []; let at = GAP / 2;
  parts.push(Buffer.alloc(GAP * 2)); for (const s of list) { const b = fs.readFileSync(path.join(IN, s.file)); s.at = at; delete s.file; parts.push(b, Buffer.alloc(GAP * 2)); at += b.length / 4 + GAP / 2; }
  const all = Buffer.concat(parts); await encode(new Int16Array(all.buffer.slice(all.byteOffset, all.byteOffset + all.length)), 44100, path.join(OUT, id + '.m4a'), DRUMS[id] ? 256000 : 160000); } }));
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(m)); console.log('Packed', Object.keys(m).length, 'instruments,', Math.round(fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0) / 1e6), 'MB');
