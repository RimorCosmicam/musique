// Loudness, limiting and file formats, using what the system already has: afconvert on a Mac, Media Foundation on Windows, reached through Musique.exe.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto'; import { execFile, execFileSync } from 'node:child_process';
const WIN = process.platform === 'win32', CODEC = process.env.MUSIQUE_CODEC || '';
const tmp = ext => path.join(os.tmpdir(), `musique-${crypto.randomBytes(6).toString('hex')}.${ext}`);

/** Integrated loudness in LUFS (ITU-R BS.1770: K-weighting, 400 ms blocks, two gates). x is interleaved stereo. */
export function loudness(x, SR) {
  const n = x.length / 2, hop = Math.round(SR / 10), steps = Math.floor(n / hop), e = new Float64Array(steps);
  const shelf = (() => { const G = 3.999843853973347, Q = .7071752369554196, K = Math.tan(Math.PI * 1681.974450955533 / SR), Vh = 10 ** (G / 20), Vb = Vh ** .4996667741545416, a0 = 1 + K / Q + K * K; return [(Vh + Vb * K / Q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / Q + K * K) / a0, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]; })();
  const high = (() => { const Q = .5003270373238773, K = Math.tan(Math.PI * 38.13547087602444 / SR), a0 = 1 + K / Q + K * K; return [1, -2, 1, 2 * (K * K - 1) / a0, (1 - K / Q + K * K) / a0]; })();
  for (let c = 0; c < 2; c++) { let p1 = 0, p2 = 0, q1 = 0, q2 = 0; const [a, b, d, f, g] = shelf, [h, k, l, m, o] = high; for (let i = 0; i < steps * hop; i++) { const v = x[2 * i + c], y = a * v + p1; p1 = b * v - f * y + p2; p2 = d * v - g * y; const z = h * y + q1; q1 = k * y - m * z + q2; q2 = l * y - o * z; e[i / hop | 0] += z * z / hop; } }
  const blocks = []; for (let i = 0; i + 4 <= steps; i++) blocks.push((e[i] + e[i + 1] + e[i + 2] + e[i + 3]) / 4);
  const lufs = p => -.691 + 10 * Math.log10(p + 1e-15), mean = b => b.reduce((s, v) => s + v, 0) / Math.max(1, b.length), first = blocks.filter(p => lufs(p) > -70), gate = lufs(mean(first)) - 10; return first.length ? lufs(mean(first.filter(p => lufs(p) > gate))) : -70;
}
/** Glue: when the whole band swells it leans together, by 2 dB or so at most. Works in place, and moves `also` with it so parts still add up. */
export function glue(x, SR, lufs, also = []) {
  const n = x.length / 2, over = 10 ** ((lufs + 1) / 10) * 1.3, a = 1 - Math.exp(-1 / (.03 * SR)), up = 1 - Math.exp(-1 / (.012 * SR)), down = 1 - Math.exp(-1 / (.22 * SR)); let e = 0, g = 1;
  for (let i = 0; i < n; i++) { e += a * ((x[2 * i] ** 2 + x[2 * i + 1] ** 2) / 2 - e); const want = e > over ? Math.max(.75, (over / e) ** .2) : 1; g += (want < g ? up : down) * (want - g); x[2 * i] *= g; x[2 * i + 1] *= g; for (const y of also) { y[2 * i] *= g; y[2 * i + 1] *= g; } }
}
/** Applies gain in place, turning down for peaks a moment before they arrive. `also` gets the same changes, so parts still add up to the whole. */
export function limit(x, SR, gain, also = [], ceiling = .82) {
  const n = x.length / 2, W = Math.round(.004 * SR), back = 1 - Math.exp(-1 / (.09 * SR)), need = new Float32Array(n), q = new Int32Array(n); let head = 0, tail = 0, g = 1, sum = W; const ring = new Float32Array(W).fill(1);
  for (let i = 0; i < n; i++) { const p = Math.max(Math.abs(x[2 * i]), Math.abs(x[2 * i + 1])) * gain; need[i] = p > ceiling ? ceiling / p : 1; }
  for (let i = 0; i < n + W; i++) { // sliding minimum over the next W samples, recovering slowly, then smoothed over W
    if (i < n) { while (tail > head && need[q[tail - 1]] >= need[i]) tail--; q[tail++] = i; } const at = i - W; while (head < tail && q[head] < at) head++;
    const m = head < tail ? need[q[head]] : 1; g = m < g ? m : g + (m - g) * back; sum += g - ring[i % W]; ring[i % W] = g; if (at >= 0) { const v = gain * Math.min(1, sum / W); x[2 * at] *= v; x[2 * at + 1] *= v; for (const y of also) { y[2 * at] *= v; y[2 * at + 1] *= v; } }
  }
}
function wav(x, SR, bits) { const data = Buffer.from(x.buffer, x.byteOffset, x.byteLength), h = Buffer.alloc(44), f = bits / 8; h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(bits === 32 ? 3 : 1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2 * f, 28); h.writeUInt16LE(2 * f, 32); h.writeUInt16LE(bits, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40); return Buffer.concat([h, data]); }
/** Saves interleaved stereo (Float32Array or Int16Array) as AAC. */
export async function encode(x, SR, out, rate) {
  const w = tmp('wav'), part = out + '.part.m4a'; try { fs.writeFileSync(w, wav(x, SR, x instanceof Float32Array ? 32 : 16)); await new Promise((ok, no) => execFile(...(WIN ? [CODEC, ['--encode', w, part, String(rate)]] : ['/usr/bin/afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(rate), '-q', '127', '-s', '2', w, part]]), { windowsHide: true }, (e, _, err) => e ? no(new Error(`Couldn't save the audio: ${err || e.message}`)) : ok())); fs.renameSync(part, out); } finally { fs.rmSync(w, { force: true }); fs.rmSync(part, { force: true }); }
}
/** Where the music sits in an .m4a, from the note Apple's encoder leaves: frames to skip, then how many are real. afconvert heeds it by itself; Media Foundation doesn't. */
function span(file) { const b = fs.readFileSync(file), i = b.indexOf('iTunSMPB'), m = i < 0 ? null : / [0-9A-F]{8} ([0-9A-F]{8}) [0-9A-F]{8} ([0-9A-F]{16})/.exec(b.toString('latin1', i, i + 120)); return m ? [parseInt(m[1], 16), parseInt(m[2], 16)] : [0, Infinity]; }
/** Reads any audio file as interleaved 16-bit samples. */
export function decode(file) {
  const w = tmp('wav'); try { execFileSync(...(WIN ? [CODEC, ['--decode', file, w]] : ['/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16', file, w]]), { windowsHide: true }); const b = fs.readFileSync(w); let o = 12; while (b.toString('latin1', o, o + 4) !== 'data') o += 8 + b.readUInt32LE(o + 4) + (b.readUInt32LE(o + 4) & 1); const n = Math.min(b.readUInt32LE(o + 4), b.length - o - 8) & ~3; const at = b.byteOffset + o + 8, [skip, len] = WIN ? span(file) : [0, Infinity]; return new Int16Array(b.buffer.slice(at + Math.min(n, skip * 4), at + Math.min(n, (skip + len) * 4))); } finally { fs.rmSync(w, { force: true }); }
}
