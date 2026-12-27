#!/usr/bin/env node
// Stands in for Claude Code in tests: same output shape, no cost. Behaviour is read from FAKE_FILE.
import fs from 'node:fs';
const mode = fs.readFileSync(new URL(process.env.HOME_FAKE || './.mode', import.meta.url), 'utf8').trim(), a = process.argv.slice(2), say = o => console.log(JSON.stringify(o));
const who = new URL('./.account', import.meta.url), acc = fs.existsSync(who) ? fs.readFileSync(who, 'utf8') : 'claude.ai';
if (a[1] === 'login') { if (mode === 'slow') setTimeout(() => {}, 60000); else if (mode === 'refuse') process.exit(1); else { fs.writeFileSync(who, a.includes('--console') ? 'console' : 'claude.ai'); process.exit(0); } await new Promise(() => {}); }
if (a[0] === 'auth') { say({ loggedIn: mode !== 'out', authMethod: acc, subscriptionType: mode === 'free' ? 'free' : 'pro' }); process.exit(0); }
const sys = a[a.indexOf('--system-prompt') + 1], used = mode === 'high' ? .85 : .2, resetsAt = Math.floor(Date.now() / 1000) + 3600, windows = { five_hour: { utilization: used, resetsAt }, seven_day: { utilization: .3, resetsAt } };
const answer = t => { say({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } }); say({ type: 'rate_limit_event', rate_limit_info: { status: 'allowed', unifiedWindows: windows } }); say({ type: 'result', is_error: false, result: t, total_cost_usd: 0.6, usage: { output_tokens: 9 }, modelUsage: { fake: {} } }); };
if (mode === 'limit') { say({ type: 'rate_limit_event', rate_limit_info: { status: 'rejected', resetsAt, unifiedWindows: windows } }); say({ type: 'result', is_error: true, result: 'limit reached' }); process.exit(1); }
if (/plan albums/.test(sys)) { const q = fs.readFileSync(0, 'utf8'), kin = /Keep the name exactly "A"/.test(q) && /sibling/.test(q) && /<svg/.test(q); answer('<album>{"title":"T' + process.pid + '","artist":"' + (kin ? 'Somebody Else' : /This is a new band/.test(q) ? 'New Band' : 'A') + '","genre":"x","about":"b","band":"' + (kin ? 'kin' : 'first') + '","palette":["#112233","#ffffff","#ff0000"],"tracks":[{"title":"One","brief":"b"},{"title":"Two","brief":"b"}]}</album><cover><svg viewBox="0 0 600 600"><script>bad</script></svg></cover>'); }
else if (/composer inside/.test(sys)) answer(mode === 'bad' ? 'sorry, no' : 'title: One\nbpm: 120\nkey: C\n[A 30]\npiano: C4:1 E4 G4 C5\nkick: x...x...\nform: A');
else if (/interview a new listener/.test(sys)) answer('{"questions":[{"q":"Where?","options":["sea","city"]},{"q":"When?","options":["dawn","night"]},{"q":"Who?","options":["you","nobody"]}]}');
else if (/before a new album is written/.test(sys)) answer(JSON.stringify({ questions: [{ q: /new album by this band:\nA/.test(fs.readFileSync(0, 'utf8')) ? 'Where does A go?' : 'Who are they?', options: ['up', 'down'] }] }));
else if (/keep the taste notes/.test(sys)) answer('wants the sea at night');
// Forgets to ask on purpose: the engine has to insist.
else if (/voice of Musique/.test(sys)) { const said = fs.readFileSync(0, 'utf8'); answer(/not asked your questions/.test(said) ? '{"reply":"First, a few things.","taste":"likes brushes","questions":[{"q":"How soft?","options":["very","barely"]}],"make":null}' : '{"reply":"Noted.","taste":"likes brushes","make":{"kind":"album","brief":"brushes"}}'); }
else answer('{"playlists":[]}');
