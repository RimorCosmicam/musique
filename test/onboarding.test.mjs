// A new listener with nothing installed: install, sign in, be refused, cancel, and pay per use within a budget.
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const PORT = 4752, base = `http://localhost:${PORT}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'musique-new-')), WIN = process.platform === 'win32', bin = path.join(dir, 'claude.mjs'), installer = path.join(dir, WIN ? 'install.ps1' : 'install.sh'), fake = path.join(import.meta.dirname, 'fake-claude.mjs'), mode = m => fs.writeFileSync(path.join(dir, '.mode'), m);
const good = WIN ? `Copy-Item '${fake}' '${bin}'\n` : `cp "${fake}" "${bin}"\n`;
mode('out'); fs.writeFileSync(installer, WIN ? '[Console]::Error.WriteLine("no network"); exit 1\n' : 'echo "no network" >&2; exit 1\n');
const srv = spawn(process.execPath, ['server/index.mjs'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT, MUSIQUE_DATA: path.join(dir, 'data'), MUSIQUE_CLAUDE: bin, MUSIQUE_INSTALLER: installer }, stdio: 'ignore' }), ctl = new AbortController();
after(async () => { ctl.abort(); const gone = new Promise(r => srv.once('exit', r)); srv.kill(); await gone; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
const state = () => fetch(base + '/api/state').then(r => r.json()), post = (p, b = {}) => fetch(`${base}/api/${p}`, { method: 'POST', headers: { 'x-musique': '1' }, body: JSON.stringify(b) }).then(r => r.json());
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const s = await state().catch(() => null); if (s && f(s)) return s; if (Date.now() > end) throw new Error('Timed out: ' + JSON.stringify(s && { why: s.why, auth: s.auth, spent: s.spent })); await new Promise(r => setTimeout(r, 60)); } };
test('a new Mac: install, sign in, and stay within budget', async () => {
  let s = await until(s => s.auth.installed === false); assert.equal(s.auth.signedIn, false);
  await post('install'); s = await until(s => s.auth.problem); assert.match(s.auth.problem, /no network/); assert.equal(s.auth.step, null);
  fs.writeFileSync(installer, good); await post('install'); s = await until(s => s.auth.installed); assert.equal(s.auth.problem, '');
  mode('refuse'); assert.equal((await post('login', { account: 'plan' })).ok, false); s = await until(s => s.auth.problem); assert.equal(s.auth.step, null);
  mode('slow'); const waiting = post('login', { account: 'plan' }); await until(s => s.auth.step === 'signing'); await post('cancel'); assert.equal((await waiting).ok, false); s = await until(s => !s.auth.step); assert.equal(s.auth.problem, '');
  mode('free'); await post('login', { account: 'plan' }); s = await until(s => /free/.test(s.auth.problem)); assert.equal(s.auth.signedIn, false);
  mode('ok'); await post('login', { account: 'plan' }); s = await until(s => s.auth.signedIn); assert.equal(s.auth.account, 'plan'); assert.equal(s.why, 'onboarding');
  await post('login', { account: 'console' }); s = await until(s => s.auth.account === 'console'); await post('settings', { budget: 1 });
  fetch(base + '/api/events', { signal: ctl.signal }).then(async r => { for await (const _ of r.body); }).catch(() => {}); await post('genres', { genres: ['jungle', 'folk', 'blues', 'funk', 'soul'] }); s = await state(); assert.deepEqual(s.pending.questions.map(q => q.q), ['Where?', 'When?', 'Who?']); await post('answer', { answers: ['sea', 'night', 'nobody'] }); assert.equal((await state()).taste, 'wants the sea at night');
  s = await until(s => s.why === 'budget' && !s.jobs.length); assert.ok(s.spent >= 1 && s.spent < 2, `spent ${s.spent}`); assert.ok(s.albums.length < 5);
  await post('login', { account: 'plan' }); s = await until(s => s.why !== 'budget' && s.albums.length === 5); assert.ok(s.spent < 2, 'plan use is not billed');
});
test('only Claude Code signed by Anthropic is accepted', { skip: !['darwin', 'win32'].includes(process.platform) }, async () => {
  const { genuine } = await import('../server/claude.mjs'), real = path.join(os.homedir(), '.local', 'bin', WIN ? 'claude.exe' : 'claude'); assert.equal(await genuine(WIN ? 'C:\\Windows\\System32\\curl.exe' : '/bin/ls'), false); if (process.env.MUSIQUE_EXPECT_CLAUDE) assert.ok(fs.existsSync(real)); if (fs.existsSync(real)) assert.equal(await genuine(real), true);
});

test('a shared copy takes only Console accounts, with its own sign-in', async () => {
  const d = path.join(dir, 'shared'), port = 4753, b = `http://localhost:${port}`; mode('ok'); fs.writeFileSync(path.join(dir, '.account'), 'claude.ai');
  const p = spawn(process.execPath, ['server/index.mjs'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT: port, MUSIQUE_DATA: d, MUSIQUE_CLAUDE: bin, MUSIQUE_SHARED: '1' }, stdio: 'ignore' });
  try {
    const get = async f => { for (let i = 0; i < 150; i++) { const s = await fetch(b + '/api/state').then(r => r.json()).catch(() => null); if (s && f(s)) return s; await new Promise(r => setTimeout(r, 60)); } throw new Error('Timed out'); };
    let s = await get(s => s.auth.installed); await new Promise(r => setTimeout(r, 400)); s = await get(() => true); assert.equal(s.auth.plans, false); assert.equal(s.auth.signedIn, false, 'an existing plan sign-in is not used');
    await fetch(b + '/api/login', { method: 'POST', headers: { 'x-musique': '1' }, body: '{"account":"plan"}' }); s = await get(s => s.auth.signedIn); assert.equal(s.auth.account, 'console'); assert.ok(fs.existsSync(path.join(d, 'claude')));
  } finally { const gone = new Promise(r => p.once('exit', r)); p.kill(); await gone; }
});
