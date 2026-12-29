import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { db, changed, flush, onChange, track, album, dir, cover, id } from './store.mjs'; import { live, pump, setEmit, why, want, talk, interview, newAlbum, answer, fillKeys, stopAll, usedNow, spentToday, another, removeTrack, removeAlbum } from './engine.mjs';
import { SHARED, authStatus, login, cancelLogin, install } from './claude.mjs'; import { GENRES } from './genres.mjs';
const PORT = +(process.env.PORT || 4747);
const TYPES = { svg: 'image/svg+xml', json: 'application/json', m4a: 'audio/mp4', txt: 'text/plain; charset=utf-8' };
const clients = new Set(); const send = (type, data) => { const s = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(s); };
const SHOWN = GENRES.map(({ how, ...g }) => g);
const state = () => ({ settings: db.settings, taste: db.taste, usage: db.usage && { ...db.usage, now: usedNow() }, albums: db.albums, tracks: db.tracks, playlists: db.playlists, chat: db.chat, pending: db.pending, auth: { ...live.auth, step: live.step, problem: live.problem, plans: !SHARED }, spent: spentToday(), why: why(), until: live.pausedUntil, note: live.note, jobs: Object.values(live.jobs).map(j => j.view), genres: SHOWN });
onChange(() => send('state', state())); setEmit(send);
async function checkAuth() {
  const was = live.auth.account; live.auth = await authStatus(); if (live.auth.plan === 'free') live.problem = "The free Claude plan doesn't include Claude Code. Use a paid plan or a Console account.";
  if (live.auth.account && live.auth.account !== db.account) { if (db.account) { db.usage = null; live.pausedUntil = 0; } db.account = live.auth.account; } // the old account's limits don't apply
  changed(); pump();
}
function file(req, res, f, extra = {}) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); return res.end(); }
    const h = { 'content-type': TYPES[f.split('.').pop()] || 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache', ...extra }, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) { const a = m[1] ? +m[1] : Math.max(0, st.size - +m[2]), b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1; if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); } res.writeHead(206, { ...h, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 }); return fs.createReadStream(f, { start: a, end: b }).pipe(res); }
    res.writeHead(200, { ...h, 'content-length': st.size }); fs.createReadStream(f).pipe(res);
  });
}
const post = {
  async install() {
    if (live.step) return; live.step = 'installing'; live.problem = ''; changed();
    try { await install(); } catch (e) { live.problem = e.message; } finally { live.step = null; await checkAuth(); }
  },
  async login({ account }) {
    if (live.step === 'installing') return; live.step = 'signing'; live.problem = ''; changed();
    const r = await login(account); if (r === 'cancelled') return { ok: false }; // cancelled, or replaced by a newer attempt
    live.step = null; await checkAuth(); if (r === 'failed' && !live.problem) live.problem = "Signing in didn't finish. Try again."; return { ok: r === 'ok' };
  },
  cancel() { if (live.step === 'signing') { live.step = null; cancelLogin(); } },
  async auth() { await checkAuth(); return live.auth; },
  async genres({ genres }) { const g = [...new Set(genres)].filter(x => GENRES.some(y => y.name === x)); if (g.length < 5) throw new Error('Pick at least five genres'); if (!live.step) await interview(g); },
  async answer({ answers }) { if (Array.isArray(answers) && !live.step) await answer(answers); },
  async album({ artist }) { await newAlbum(artist ? String(artist) : null); },
  // Windows can't ask a program to finish politely, so the app does it here.
  quit() { setTimeout(() => { stopAll(); flush(); process.exit(0); }, 50); },
  unask() { db.pending = null; },
  settings(b) { const s = db.settings; if (['opus', 'sonnet', 'haiku'].includes(b.model)) s.model = b.model; if (b.cap >= .1 && b.cap <= 1) s.cap = +b.cap; if (b.budget >= .5 && b.budget <= 100) s.budget = +b.budget; if (b.ahead >= 2 && b.ahead <= 20) s.ahead = Math.round(b.ahead); if (typeof b.paused === 'boolean') { s.paused = b.paused; if (b.paused) stopAll(); } if (typeof b.taste === 'string') db.taste = b.taste.slice(0, 900); },
  rate({ id, rating }) { const t = track(id); if (t && [-1, 0, 1].includes(rating)) t.rating = rating; },
  played({ id, done }) { const t = track(id); if (!t) return; t.last = Date.now(); if (done) t.plays++; else if (done === false) t.skips++; /* null: left partway, which says nothing either way */ },
  keys({ id }) { const t = track(id); if (t) fillKeys(t); },
  write({ id }) { const t = track(id); if (!t) return; if (t.status === 'failed') { t.status = 'planned'; t.tries = 0; } if (t.status === 'planned') want(t.id); },
  redo({ id }) { const t = track(id); if (t?.open) want(t.id); else if (t) another(album(t.albumId), t); },
  more({ album: i }) { const a = album(i); if (a) another(a); },
  remove({ id, album: i }) { if (id) removeTrack(id); else if (i) removeAlbum(i); },
  talk({ message, now }) { if (message?.trim()) return talk(String(message).slice(0, 1500), now).then(() => {}); },
  playlist(b) {
    let p = db.playlists.find(x => x.id === b.id); if (b.remove) { db.playlists = db.playlists.filter(x => x !== p); return; }
    if (!p) { p = { id: id(), by: 'you', name: 'new playlist', about: '', tracks: [], at: Date.now() }; db.playlists.unshift(p); }
    if (b.name?.trim()) p.name = String(b.name).slice(0, 50); if (b.add && track(b.add) && !p.tracks.includes(b.add)) p.tracks.push(b.add); if (Array.isArray(b.order)) p.tracks = [...b.order.filter(t => p.tracks.includes(t)), ...p.tracks.filter(t => !b.order.includes(t))]; if (b.drop) p.tracks = p.tracks.filter(t => t !== b.drop); if (p.by === 'claude' && (b.add || b.drop || b.name || b.order)) p.keep = true; return { id: p.id };
  },
};
http.createServer(async (req, res) => {
  // Local only: refuse other hostnames (DNS rebinding) and cross-site writes, since writes can spend the listener's limit.
  if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) { res.writeHead(403); return res.end(); }
  const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
  try {
    if (req.method === 'POST') {
      const f = p.startsWith('/api/') && Object.hasOwn(post, p.slice(5)) && post[p.slice(5)]; if (!f || req.headers['x-musique'] !== '1') { res.writeHead(f ? 403 : 404); return res.end(); }
      let b = ''; for await (const c of req) { b += c; if (b.length > 1e5) throw new Error('Too long'); }
      const out = await f(b ? JSON.parse(b) : {}); changed(); pump(); res.writeHead(200, { 'content-type': TYPES.json }); return res.end(JSON.stringify(out ?? { ok: true }));
    }
    if (p === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); res.write(`event: state\ndata: ${JSON.stringify(state())}\n\n`); clients.add(res); live.listeners = clients.size; pump(); const beat = setInterval(() => res.write(': hi\n\n'), 20000); req.on('close', () => { clearInterval(beat); clients.delete(res); live.listeners = clients.size; }); return; }
    if (p === '/api/state') { res.writeHead(200, { 'content-type': TYPES.json }); return res.end(JSON.stringify(state())); }
    let m = /^\/api\/track\/([0-9a-f]+)\/(audio\.m4a|timeline\.json|score\.txt)$/.exec(p); if (m) { const t = track(m[1]); const name = t && url.searchParams.has('save') ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${album(t.albumId)?.artist} - ${t.title}.m4a`)}` } : {}; return file(req, res, path.join(dir(m[1]), m[2]), name); }
    m = /^\/cover\/([0-9a-f]+)\.svg$/.exec(p); if (m) return file(req, res, cover(m[1]), { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'cache-control': 'max-age=86400' });
    res.writeHead(404); res.end();
  } catch (e) { res.writeHead(400, { 'content-type': TYPES.json }); res.end(JSON.stringify({ error: e.message })); }
}).listen(PORT, '127.0.0.1', () => { console.log(`Musique's writing engine is on port ${PORT}`); checkAuth(); setTimeout(() => fillKeys(), 1500); });
setInterval(() => { if (clients.size && !live.auth.signedIn && !live.step) checkAuth(); }, 15000).unref();
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stopAll(); flush(); process.exit(0); });
if (process.env.MUSIQUE_PARENT) setInterval(() => { try { process.kill(+process.env.MUSIQUE_PARENT, 0); } catch { stopAll(); flush(); process.exit(0); } }, 3000);
