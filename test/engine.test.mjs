import test, { after } from 'node:test'; import assert from 'node:assert/strict';
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const PORT = 4751, base = `http://localhost:${PORT}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'musique-test-')), modeFile = new URL('./.mode', import.meta.url), mode = m => fs.writeFileSync(modeFile, m);
mode('out');
const srv = spawn(process.execPath, ['server/index.mjs'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT, MUSIQUE_DATA: dir, MUSIQUE_CLAUDE: path.join(import.meta.dirname, 'fake-claude.mjs') }, stdio: 'ignore' });
const ctl = new AbortController(); after(() => { ctl.abort(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); fs.rmSync(modeFile, { force: true }); fs.rmSync(new URL('./.account', import.meta.url), { force: true }); });
const state = () => fetch(base + '/api/state').then(r => r.json()), post = (p, b = {}, h = { 'x-musique': '1' }) => fetch(`${base}/api/${p}`, { method: 'POST', headers: h, body: JSON.stringify(b) });
const until = async (f, ms = 40000) => { const end = Date.now() + ms; for (;;) { const s = await state().catch(() => null); if (s && f(s)) return s; if (Date.now() > end) throw new Error('Timed out: ' + JSON.stringify(s && { why: s.why, note: s.note, t: s.tracks.map(t => t.status) })); await new Promise(r => setTimeout(r, 80)); } };
test('from signed out to a filled library, through every kind of stop', async () => {
  await until(s => s.why === 'signin'); fetch(base + '/api/events', { signal: ctl.signal }).then(async r => { for await (const _ of r.body); }).catch(() => {});
  assert.equal((await post('genres', {}, {})).status, 403); assert.equal((await post('genres', { genres: ['jungle'] })).status, 400);
  mode('limit'); await post('auth'); await until(s => s.why === 'onboarding'); await post('settings', { ahead: 3 });
  await post('genres', { genres: ['jungle', 'folk', 'blues', 'funk', 'soul', 'swing', 'tango'] }); let s = await state(); assert.equal(s.settings.onboarded, false); assert.ok(s.pending.questions.length >= 3, 'asks even when Claude is unreachable'); await post('answer', { answers: ['the sea', '', 'nobody'] }); assert.match((await state()).taste, /the sea/); s = await until(s => s.why === 'limit'); assert.ok(s.until > Date.now()); assert.equal(s.albums.length, 0);
});
test('the share you allow is respected, and raising it resumes', async () => {
  srv.kill(); await new Promise(r => srv.once('exit', r)); mode('high');
  const again = spawn(process.execPath, ['server/index.mjs'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT, MUSIQUE_DATA: dir, MUSIQUE_CLAUDE: path.join(import.meta.dirname, 'fake-claude.mjs') }, stdio: 'ignore' }); after(() => again.kill());
  await until(s => s.auth.signedIn); fetch(base + '/api/events', { signal: ctl.signal }).then(async r => { for await (const _ of r.body); }).catch(() => {});
  let s = await until(s => s.why === 'cap' && !s.jobs.length); assert.ok(s.albums.length < 5, 'stopped early'); const n = s.albums.length;
  mode('ok'); await post('settings', { cap: 1 }); s = await until(s => s.albums.length === 5 && s.tracks.filter(t => t.status === 'ready').length >= 3 && !s.jobs.length, 120000); assert.ok(n < 5);
  assert.deepEqual([...new Set(s.albums.map(a => a.genre))].sort(), ['blues', 'folk', 'funk', 'jungle', 'soul']);
  const svg = await (await fetch(`${base}/cover/${s.albums[0].id}.svg`)).text(); assert.ok(!svg.includes('script'), 'unsafe sleeve replaced');
  const t = s.tracks.find(t => t.status === 'ready'), a = await fetch(`${base}/api/track/${t.id}/audio.m4a`, { headers: { range: 'bytes=0-99' } }); assert.equal(a.status, 206); assert.equal((await a.arrayBuffer()).byteLength, 100);
  // Every new track comes with its keys and its drums apart. One from before there were any gets them from its score.
  const lone = f => fs.existsSync(path.join(dir, 'tracks', t.id, f)); assert.equal(t.keys, 1); assert.ok(lone('chart.json') && lone('band.m4a') && lone('drums.m4a'));
  const two = s.tracks.filter(t => t.status === 'ready').slice(0, 2).map(t => t.id), pl = await (await fetch(base + '/api/playlist', { method: 'POST', headers: { 'x-musique': '1' }, body: '{}' })).json(); for (const add of two) await post('playlist', { id: pl.id, add });
  await post('playlist', { id: pl.id, order: [two[1], 'nope', two[0]] }); assert.deepEqual((await state()).playlists.find(p => p.id === pl.id).tracks, [two[1], two[0]], 'reordered, strangers ignored');
  await post('talk', { message: 'brushes please' }); s = await state(); assert.equal(s.albums.length, 5, 'nothing is made before the questions'); assert.ok(!s.jobs.length); assert.equal(s.pending.questions.length, 3, 'topped up to three'); assert.equal(s.pending.questions[0].q, 'How soft?');
  await post('answer', { answers: ['very', 'You decide', 'too busy'] }); s = await until(s => s.albums.length === 6); assert.equal(s.pending, null); assert.equal(s.taste, 'likes brushes'); assert.match(s.albums.at(-1).asked, /How soft\? very/);
  // Another song for an album, one in place of another, and deleting both kinds.
  await post('settings', { paused: true }); await until(s => !s.jobs.length); s = await state(); const gone = s.tracks.find(t => t.id === two[0]), al = gone.albumId, count = s.tracks.filter(t => t.albumId === al).length;
  await post('more', { album: al }); await post('redo', { id: gone.id }); await post('redo', { id: gone.id }); s = await state(); assert.equal(s.tracks.filter(t => t.albumId === al).length, count + 2, 'asking twice makes one'); assert.ok(s.tracks.find(t => t.id === gone.id), 'the old one stays until the new one is ready');
  const made = s.tracks.find(t => t.replaces === gone.id), extra = s.tracks.find(t => t.open && !t.replaces); await post('settings', { paused: false }); s = await until(s => [made, extra].every(x => s.tracks.find(t => t.id === x.id)?.status === 'ready') && !s.jobs.length);
  const now = s.tracks.find(t => t.id === made.id); assert.equal(now.title, 'One', 'it names itself'); assert.equal(now.n, gone.n, 'in the same place'); assert.ok(!s.tracks.some(t => t.id === gone.id)); assert.ok(!fs.existsSync(path.join(dir, 'tracks', gone.id))); assert.deepEqual(s.playlists.find(p => p.id === pl.id).tracks, [two[1], made.id], 'playlists follow');
  await post('settings', { paused: true }); await post('remove', { id: extra.id }); s = await state(); assert.ok(!s.tracks.some(t => t.id === extra.id)); assert.equal(s.tracks.filter(t => t.albumId === al).length, count);
  const n5 = s.albums.length; await post('remove', { album: al }); s = await state(); assert.equal(s.albums.length, n5 - 1); assert.ok(!s.tracks.some(t => t.albumId === al)); assert.ok(!s.playlists.some(p => p.tracks.includes(made.id))); assert.ok(!fs.existsSync(path.join(dir, 'covers', al + '.svg')));
  await post('album', { artist: 'A' }); await post('unask'); await post('settings', { paused: false });
  // New Album: a band that exists, then one that doesn't.
  assert.equal((await post('album', { artist: 'Nobody' })).status, 400); const n6 = s.albums.length; await post('album', { artist: 'A', brief: 'sneaking past' }); s = await state();
  assert.equal(s.pending.kind, 'album'); assert.equal(s.pending.artist, 'A'); assert.equal(s.pending.questions[0].q, 'Where does A go?'); assert.equal(s.pending.questions.length, 3); assert.equal(s.albums.length, n6, 'questions first');
  await post('answer', { answers: ['up', 'x', 'y'] }); s = await until(s => s.albums.length === n6 + 1); let a7 = s.albums.at(-1); assert.equal(a7.artist, 'A', 'the band keeps its name'); assert.equal(a7.band, 'kin', 'planned from its past records and sleeve'); assert.match(a7.asked, /Where does A go\? up/);
  await post('album', {}); s = await state(); assert.equal(s.pending.artist, null); assert.equal(s.pending.questions[0].q, 'Who are they?'); await post('settings', { paused: true }); await post('answer', { answers: ['down', '', ''] });
  await new Promise(r => setTimeout(r, 400)); assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'library.json'))).asks.length, 1, 'a waiting request is saved'); await post('settings', { paused: false }); s = await until(s => s.albums.some(a => a.artist === 'New Band')); await until(() => !JSON.parse(fs.readFileSync(path.join(dir, 'library.json'))).asks.length);
  await until(s => !s.jobs.length); mode('bad'); const w = (await state()).tracks.find(t => t.status === 'planned'); await post('write', { id: w.id }); await until(s => ['planned', 'failed'].includes(s.tracks.find(t => t.id === w.id).status) && s.why === 'retry');
});
test('tracks written before there were keys get them, without Claude', async () => {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'musique-old-')); after(() => fs.rmSync(old, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })); fs.cpSync(dir, old, { recursive: true });
  const f = path.join(old, 'library.json'), d = JSON.parse(fs.readFileSync(f)), [a, b] = d.tracks.filter(t => t.status === 'ready'), at = (t, n) => path.join(old, 'tracks', t.id, n), song = fs.readFileSync(at(a, 'audio.m4a')); delete a.keys; delete b.keys;
  for (const n of ['chart.json', 'band.m4a', 'drums.m4a']) { fs.rmSync(at(a, n)); fs.rmSync(at(b, n)); } fs.writeFileSync(at(b, 'score.txt'), 'nothing'); fs.writeFileSync(f, JSON.stringify(d)); const port = +PORT + 7;
  const p = spawn(process.execPath, ['server/index.mjs'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT: port, MUSIQUE_DATA: old, MUSIQUE_CLAUDE: '/nonexistent' }, stdio: 'ignore' }); after(() => p.kill());
  let x; for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 150)); x = await fetch(`http://localhost:${port}/api/state`).then(r => r.json()).catch(() => null); if (x?.tracks.find(t => t.id === a.id).keys && x.tracks.find(t => t.id === b.id).keysFailed) break; }
  assert.equal(x.tracks.find(t => t.id === a.id).keys, 1); assert.ok(x.tracks.find(t => t.id === b.id).keysFailed, 'a broken one is set aside'); assert.ok(fs.existsSync(at(a, 'drums.m4a'))); assert.ok(JSON.parse(fs.readFileSync(at(a, 'chart.json'))).keys[8]); assert.ok(song.equals(fs.readFileSync(at(a, 'audio.m4a'))), 'the song itself is untouched');
});
