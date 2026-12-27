// Turns a finished track into something to play: falling keys for 4, 5, 6 and 8 fingers, and the special keys that hold the drums up.
// Every key sits on a note you can hear. Nothing here asks Claude, so any track can have its keys made at any time.
export const CHART = 1, MODES = { 4: { gap: .17, rate: 3.4, holds: 1 }, 5: { gap: .15, rate: 4.2, holds: 1 }, 6: { gap: .13, rate: 5.2, holds: 2 }, 8: { gap: .11, rate: 6.6, holds: 2 } };
const TICK = /hat|ride|shaker|stir|tick|tambourine|maraca|swell|ped/, KICK = /kick|gab|bass_drum/, ms = x => +x.toFixed(3);

// Notes that start together, as one moment.
function moments(notes) { const out = []; for (const [t, d, p, v] of [...notes].sort((a, b) => a[0] - b[0])) { const m = out.at(-1); if (m && t - m.t < .03) { m.d = Math.max(m.d, d); m.v = Math.max(m.v, v); if (p != null) m.p.push(p); } else out.push({ t, d, v, p: p == null ? [] : [p] }); } return out; }
function barsOf(tl) { const end = Math.max(0, ...tl.tracks.flatMap(t => t.notes.map(n => n[0] + n[1]))); return tl.sections.flatMap((s, i) => { const to = tl.sections[i + 1]?.t ?? Math.max(s.t + .1, Math.min(end, tl.duration)), len = (to - s.t) / s.bars; return Array.from({ length: s.bars }, (_, k) => ({ t: s.t + k * len, len, phrase: k % 4 === 0 })); }); }

/** The special keys: strong drum hits, mostly where a phrase begins, seven seconds or more apart, and only where drums follow. */
function specials(bars, drums, all, duration) {
  const out = []; let last = -9;
  for (const b of bars) {
    if (b.t < 2.5 || b.t > duration - 5 || b.t - last < 7 || (!b.phrase && b.t - last < 14)) continue;
    const near = list => list.filter(m => m.t > b.t - .03 && m.t < b.t + b.len / 2).sort((x, y) => (y.v - (y.t - b.t) / b.len) - (x.v - (x.t - b.t) / b.len))[0], hit = near(drums) || near(all);
    if (hit && all.filter(m => m.t > hit.t && m.t < hit.t + 6).length >= 4) { out.push(ms(hit.t)); last = hit.t; }
  }
  return out;
}
export function chart(tl) {
  const beat = 60 / tl.meta.bpm, bars = barsOf(tl); let hand = 0; const parts = tl.tracks.filter(t => !t.drum).map(t => ({ id: t.id, m: moments(t.notes) })), kit = tl.tracks.filter(t => t.drum);
  const name = t => `${t.id} ${t.inst}`, strong = kit.filter(t => !TICK.test(name(t))), every = moments(kit.flatMap(t => t.notes)), main = moments(strong.flatMap(t => t.notes)), kicks = moments(strong.filter(t => KICK.test(name(t))).flatMap(t => t.notes)).map(m => m.t);
  const special = specials(bars, main, every, tl.duration), moves = []; let was;
  // Phrase by phrase, follow the part that's carrying the tune, with the drums filling in.
  for (let i = 0; i < bars.length;) {
    let j = i + 1; while (j < bars.length && !bars[j].phrase) j++; const a = bars[i].t - .02, b = (bars[j]?.t ?? tl.duration) - .02; i = j;
    const lead = parts.map(p => { const m = p.m.filter(x => x.t >= a && x.t < b), rate = m.length / (b - a), avg = f => m.reduce((s, x) => s + f(x), 0) / m.length; return { id: p.id, m, w: m.length < 2 ? 0 : avg(x => x.v) * (.5 + Math.min(rate, 5) / 5) * (1 + (avg(x => Math.max(...x.p, 0)) - 48) / 60) * (avg(x => x.p.length) < 1.5 ? 1.2 : 1) * (p.id === was ? 1.25 : 1) * (rate > 10 ? .6 : 1) }; }).sort((x, y) => y.w - x.w)[0];
    const tune = lead?.w > 0 ? lead.m : [], tops = tune.map(m => Math.max(...m.p)), lo = Math.min(...tops), hi = Math.max(...tops); was = lead?.id; const here = [];
    for (const m of tune) { const k = (m.t - bars[0].t) / beat, on = Math.abs(k - Math.round(k)) < .08; here.push({ t: m.t, d: m.d, w: 1 + m.v + (on ? .3 : 0), at: hi > lo ? (Math.max(...m.p) - lo) / (hi - lo) : .5, many: m.p.length > 1, tune: true }); }
    for (const m of (main.length ? main : every)) { if (m.t < a || m.t >= b) continue; const same = here.find(x => x.tune && Math.abs(x.t - m.t) < .04); if (same) { same.w += .4 * m.v; same.hit = true; } else here.push({ t: m.t, d: 0, w: .3 + m.v * .8, at: kicks.some(k => Math.abs(k - m.t) < .03) ? [0, .3][hand++ % 2] : [.7, 1, .85, .6][hand++ % 4] }); }
    moves.push(...here);
  }
  const best = [...moves].sort((x, y) => y.w - x.w || x.t - y.t), keys = {};
  for (const [n, o] of Object.entries(MODES)) {
    const K = +n, kept = [];
    for (const m of best) { let ok = m.t > .05, near = 0; if (K < 6 && special.some(s => Math.abs(s - m.t) < .12)) ok = false; for (const x of kept) { const d = Math.abs(x.t - m.t); if (d < o.gap) { ok = false; break; } if (d < 1) near++; } if (ok && near < o.rate * 2) kept.push(m); }
    kept.sort((x, y) => x.t - y.t); const last = Array(K).fill(-9), busy = Array(K).fill(-9), out = [];
    const put = (m, want, len) => { const free = [...last.keys()].filter(l => busy[l] + .12 < m.t && m.t - last[l] > (len ? .12 : .19)).sort((x, y) => Math.abs(x - want) - Math.abs(y - want) || last[x] - last[y]); if (!free.length) return -1; const l = free[0]; last[l] = m.t; if (len) busy[l] = m.t + len; else busy[l] = m.t; out.push([ms(m.t), l, len ? ms(len) : 0]); return l; };
    kept.forEach((m, i) => {
      const held = busy.filter(b => b > m.t).length, long = m.tune && m.d >= .55 && held < o.holds ? Math.min(m.d - .06, 3) : 0, l = put(m, m.at * (K - 1), long); if (l < 0) return;
      const room = Math.min(m.t - (kept[i - 1]?.t ?? -9), (kept[i + 1]?.t ?? 1e9) - m.t); const lately = out.filter(x => x[0] > m.t - 1).length; if (room > .24 && lately < o.rate && !held && m.hit && m.many && m.w > (K > 4 ? 1.9 : 2.2)) put(m, K - 1 - l === l ? 0 : K - 1 - l, 0);
    });
    keys[n] = out;
  }
  return { version: CHART, special, keys };
}
