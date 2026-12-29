// Keeps the library ahead of the listener: plans albums, writes tracks, renders them, curates playlists.
import { chart, CHART } from './chart.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { Worker } from 'node:worker_threads';
import { db, changed, id, track, album, dir, cover } from './store.mjs';
import { ask, LimitError } from './claude.mjs'; import { COMPOSER, PLANNER, TALK, CURATOR, INTERVIEW, ALBUM_TALK, NOTES, NAMES } from './prompts.mjs';
import { parseScore, countNotes } from './score.mjs'; import { GENRES } from './genres.mjs';

export const live = { listeners: 0, jobs: {}, pausedUntil: 0, note: '', auth: { installed: true, signedIn: false, account: null, plan: null }, step: null, problem: '' };
let emit = () => {}; export const setEmit = f => emit = f;
const WRITERS = 2, wanted = [], controllers = new Map(); let backoff = 0;
const onUsage = u => { db.usage = u; changed(); };
export const usedNow = () => { const f = db.usage?.five; return !f || f.resetsAt < Date.now() ? 0 : f.used; };
// Console accounts pay per use, so they get a daily budget instead of a share of the 5-hour limit.
const today = () => new Date().toLocaleDateString('sv');
export const spentToday = () => db.spend?.day === today() ? db.spend.usd : 0;
const onCost = usd => { if (live.auth.account === 'console') { db.spend = { day: today(), usd: spentToday() + usd }; changed(); } };
const weekSpent = () => { const w = db.usage?.week; return w && w.resetsAt > Date.now() && w.used >= .97; };

const label = t => `"${t.title}" (${album(t.albumId)?.genre}${t.key ? `, ${t.key}` : ''}${t.bpm ? `, ${t.bpm} bpm` : ''}${t.insts ? `, ${t.insts.slice(0, 5).join(' ')}` : ''})`;
export function guidance() {
  const loved = db.tracks.filter(t => t.rating === 1).slice(-14), no = db.tracks.filter(t => t.rating === -1).slice(-10), skipped = db.tracks.filter(t => !t.rating && t.skips > 0 && !t.plays).slice(-8), again = db.tracks.filter(t => t.plays >= 3 && t.rating !== -1).slice(-8);
  return [`The listener's genres: ${db.settings.genres.join(', ')}.`, db.taste && `Taste notes, in force for everything: ${db.taste}`, loved.length && `Loved: ${loved.map(label).join('; ')}.`, again.length && `Played again and again: ${again.map(label).join('; ')}.`, no.length && `Disliked, steer away from what these share: ${no.map(label).join('; ')}.`, skipped.length && `Skipped early: ${skipped.map(label).join('; ')}.`, (loved.length || no.length) && 'Treat likes as a direction, not a template: take what they have in common and go somewhere new with it.'].filter(Boolean).join('\n');
}
const OK = new Set('svg rect circle ellipse path polygon polyline line g defs pattern clippath lineargradient radialgradient stop use text tspan title'.split(' '));
export function cleanSvg(s) {
  const m = /<svg[\s\S]*<\/svg>/i.exec(s || ''); if (!m || m[0].length > 20000) return null; let svg = m[0];
  if (/<!|<\?/.test(svg)) return null;
  for (const [, t] of svg.matchAll(/<\/?\s*([\w:-]+)/g)) if (!OK.has(t.toLowerCase())) return null;
  svg = svg.replace(/\son\w+\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/\s(?:xlink:)?href\s*=\s*(?!["']#)("[^"]*"|'[^']*')/gi, '').replace(/&(?!(?:\w+|#\d+|#x[\da-f]+);)/gi, '&amp;');
  if (/url\(\s*["']?(?!#)/i.test(svg)) return null;
  if (!/xmlns=/.test(svg)) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'); return svg;
}
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
function plainCover(a) { const [b, c, d] = a.palette; const words = a.title.split(' '); return `<svg viewBox="0 0 600 600" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="600" fill="${b}"/><path d="M600 0V600H240Z" fill="${c}"/><g font-family="Futura" font-weight="700" font-size="58" fill="${d}">${words.slice(0, 6).map((w, i) => `<text x="36" y="${90 + i * 62}">${esc(w.slice(0, 14))}</text>`).join('')}</g></svg>`; }
const jsonIn = s => { const a = s.indexOf('{'), b = s.lastIndexOf('}'); return JSON.parse(s.slice(a, b + 1)); };
const str = (v, n) => String(v ?? '').trim().slice(0, n);

/** Everything on record about one of the library's bands. */
export const bandAlbums = name => db.albums.filter(a => a.artist === name).sort((a, b) => a.at - b.at);
function bandFile(name) {
  const own = bandAlbums(name), who = own.findLast(a => a.band)?.band;
  return own.length ? `${name}${who ? `: ${who}` : ''}\n${own.map(a => `Album "${a.title}" (${a.genre}). ${a.about}\n${db.tracks.filter(t => t.albumId === a.id).map(t => `  "${t.title}"${t.key ? `, ${t.key}, ${t.bpm} bpm, ${(t.insts || []).join(' ')}` : ''}${t.rating === 1 ? ', loved' : t.rating === -1 ? ', disliked' : ''}. ${t.about || t.brief}`).join('\n')}`).join('\n')}` : '';
}
async function planAlbum(job, { genre, brief, artist }) {
  const known = GENRES.find(g => g.name === genre), about = known?.how || known?.about; const own = artist ? bandAlbums(artist) : [], recent = db.albums.filter(a => a.artist !== artist).slice(-14).map(a => `"${a.title}" by ${a.artist}, ${a.genre}, background ${a.palette[0]}`);
  const prompt = [genre ? `Plan an album. Genre: ${genre}${about ? ` (${about})` : ''}.` : 'Plan an album.', own.length && `This is the next record by a band already in the library. Keep the name exactly "${artist}". A listener should know them within ten seconds: same line-up at the core, same habits, same sense of humour. Give them a new subject, new hooks and one thing they haven't tried.\n${bandFile(artist)}\n\nTheir last sleeve is below. Design the new one as its sibling, by the same hand: the same tradition, lettering and way of using shapes, with a different subject, composition and background colour.\n${fs.readFileSync(cover(own.at(-1).id), 'utf8').slice(0, 6000)}`, !own.length && brief && !genre && 'This is a new band, unlike the others in the library. Pick one genre, from the listener\'s list unless their request points elsewhere, and name it plainly.', brief && `The listener asked for: ${brief}`, guidance(), recent.length && `Already in the library, so make this one clearly different in idea and sleeve. Don't take these as a model for names, which follow your own rules: ${recent.join('; ')}.`].filter(Boolean).join('\n\n');
  const r = await ask({ system: PLANNER, prompt, model: db.settings.model, effort: 'medium', onUsage, onCost, signal: job.ctl.signal });
  const j = jsonIn(/<album>([\s\S]*?)<\/album>/.exec(r.text)?.[1] || ''); if (!j.title || !Array.isArray(j.tracks) || !j.tracks.length) throw new Error('The album plan came back incomplete');
  const hex = (j.palette || []).filter(c => /^#[\da-f]{6}$/i.test(c)); while (hex.length < 3) hex.push(['#20242c', '#e9e4da', '#e2552b'][hex.length]);
  const a = { id: id(), title: str(j.title, 80), artist: own.length ? artist : str(j.artist, 60), band: str(j.band, 400) || null, genre: genre || str(j.genre, 30).toLowerCase(), about: str(j.about, 240), palette: hex.slice(0, 3), at: Date.now(), asked: brief || null };
  fs.writeFileSync(cover(a.id), cleanSvg(/<cover>([\s\S]*?)<\/cover>/.exec(r.text)?.[1]) || plainCover(a));
  db.albums.push(a); j.tracks.slice(0, 8).forEach((t, n) => db.tracks.push({ id: id(), albumId: a.id, n: n + 1, title: str(t.title, 80), brief: str(t.brief, 600), status: 'planned', plays: 0, skips: 0, rating: 0, at: Date.now() }));
  if (brief) wanted.push(...db.tracks.filter(t => t.albumId === a.id).slice(0, 2).map(t => t.id)); changed(); return a;
}
const renderScore = (text, out, only) => new Promise((ok, no) => { const w = new Worker(new URL('./render.mjs', import.meta.url), { workerData: { text, out, only } }); w.once('message', m => m.error ? no(new Error(m.error)) : ok(m)); w.once('error', no); w.once('exit', c => c && no(new Error('Rendering stopped'))); });
async function writeTrack(job, t) {
  const a = album(t.albumId), from = t.from && track(t.from), gone = t.replaces && track(t.replaces); t.status = 'writing'; changed();
  const sibs = db.tracks.filter(s => s.albumId === a.id && s.key && s.id !== t.id).map(label), last = db.tracks.filter(s => s.status === 'ready').slice(-10).map(label);
  let prompt = [from ? 'Rework this existing track. Keep its identity, change what is asked, and output the whole new score.' : 'Write this track.', `Album: "${a.title}" by ${a.artist}. ${a.about}`, a.band && `The band: ${a.band}`, bandAlbums(a.artist).length > 1 && `Their other tracks, so it sounds like the same band without repeating a tune: ${db.tracks.filter(s => s.key && s.albumId !== a.id && album(s.albumId)?.artist === a.artist).slice(-8).map(label).join('; ')}.`, `Genre: ${a.genre}${GENRES.find(g => g.name === a.genre)?.how ? `. ${GENRES.find(g => g.name === a.genre).how}` : ''}`, t.open ? `This is a new song for a finished album. Decide its idea and its title yourself, and put the title on the title line. It belongs with the others but takes a role none of them has: another tempo, key, groove, lead instrument and hook.${gone ? ` It takes the place of ${label(gone)}, which the listener didn't want to keep, so share nothing with that one.` : ''}\n${NAMES}\nNames already used: ${db.tracks.filter(x => x !== t && !x.open).slice(-40).map(x => x.title).join('; ')}.` : `Title: ${t.title}\nBrief: ${t.brief}`, guidance(), !from && last.length && `Recent tracks, so find a different key, groove and hook: ${last.join('; ')}.`, sibs.length && `Already on this album: ${sibs.join('; ')}.`, from && `The existing score:\n${fs.readFileSync(path.join(dir(from.id), 'score.txt'), 'utf8')}`].filter(Boolean).join('\n\n');
  let sent = 0;
  const onText = text => { const now = Date.now(); if (now - sent < 350) return; sent = now; const s = parseScore(text, { partial: true }); job.view = { ...job.view, stage: 'writing', notes: countNotes(s), code: text.split('\n').slice(-9).join('\n').slice(-900) }; emit('job', job.view); };
  let text, score, first;
  for (let go = 0; ; go++) {
    const r = await ask({ system: COMPOSER, prompt, model: db.settings.model, effort: 'medium', onText, onUsage, onCost, signal: job.ctl.signal });
    text = r.text.replace(/^```\w*\n?|```\s*$/g, '').trim(); score = parseScore(text); t.model = r.model; t.tokens = (t.tokens || 0) + (r.tokens || 0);
    const fine = score.duration > 45 && score.duration < 480 && countNotes(score) > 80, lost = score.warnings.filter(w => /can't read|divide the bar|too long|unknown note/.test(w));
    if (fine && (go || lost.length <= 6)) break; if (go && first) { ({ text, score } = first); break; }
    if (fine) { first = { text, score }; prompt += `\n\nYour last attempt had bars that don't add up, so notes were lost and parts fell out of time:\n${lost.slice(0, 14).join('\n')}\nHere it is. Output the whole score again with every bar counted out correctly.\n${text}`; continue; }
    if (go) throw new Error(`The score wasn't playable (${countNotes(score)} notes, ${Math.round(score.duration)} seconds)`);
    prompt += `\n\nYour last attempt came to ${countNotes(score)} notes over ${Math.round(score.duration)} seconds. Problems: ${score.warnings.slice(0, 8).join('; ') || 'length'}. Write the full score again, two to three and a half minutes long.`;
  }
  if (!track(t.id)) return; job.view = { ...job.view, stage: 'recording' }; emit('job', job.view);
  fs.mkdirSync(dir(t.id), { recursive: true }); fs.writeFileSync(path.join(dir(t.id), 'score.txt'), text);
  const r = await renderScore(text, path.join(dir(t.id), 'audio.m4a')); if (!track(t.id)) return fs.rmSync(dir(t.id), { recursive: true, force: true }); fs.writeFileSync(path.join(dir(t.id), 'timeline.json'), JSON.stringify(r.timeline)); saveChart(t, r.timeline);
  Object.assign(t, { status: 'ready', duration: r.timeline.duration, bpm: score.meta.bpm, key: score.meta.key, meter: score.meta.meter, about: score.meta.about, insts: [...new Set(score.tracks.filter(x => !x.drum).map(x => x.inst))], drums: score.tracks.some(x => x.drum), warnings: r.warnings.length, readyAt: Date.now() });
  if (t.open) { t.title = str(score.meta.title, 80) || 'Untitled'; delete t.open; } if (gone && track(gone.id)) { for (const p of db.playlists) p.tracks = p.tracks.map(i => i === gone.id ? t.id : i); t.n = gone.n; removeTrack(gone.id); } changed();
  emit('ready', { id: t.id });
}
/** A song Claude makes up from scratch for an album that already exists: one more, or one in place of another, which stays until the new one is ready. */
export function another(a, gone) {
  const waiting = gone && db.tracks.find(x => x.replaces === gone.id); if (waiting) { if (waiting.status === 'failed') { waiting.status = 'planned'; waiting.tries = 0; } want(waiting.id); return waiting; }
  const x = { id: id(), albumId: a.id, n: gone ? gone.n + .01 : Math.floor(Math.max(0, ...db.tracks.filter(t => t.albumId === a.id).map(t => t.n))) + 1, title: gone ? `Replacing ${gone.title}` : 'New song', brief: '', open: true, ...(gone && { replaces: gone.id }), status: 'planned', plays: 0, skips: 0, rating: 0, at: Date.now() };
  db.tracks.push(x); changed(); want(x.id); return x;
}
/** Deletes a song for good, stopping it first if it's being written. An album goes with its last song. */
export function removeTrack(i) {
  const t = track(i); if (!t) return; live.jobs[i]?.ctl.abort(); db.tracks = db.tracks.filter(x => x !== t); for (const p of db.playlists) p.tracks = p.tracks.filter(x => x !== i);
  db.playlists = db.playlists.filter(p => p.tracks.length || p.by === 'you'); fs.rmSync(dir(i), { recursive: true, force: true }); if (!db.tracks.some(x => x.albumId === t.albumId)) removeAlbum(t.albumId); changed();
}
/** Deletes an album, its songs and its sleeve. Its genre isn't planned again straight away, as a missing one would be. */
export function removeAlbum(i) {
  const a = album(i); if (!a) return; db.albums = db.albums.filter(x => x !== a); if (!db.closed.includes(a.genre)) db.closed.push(a.genre);
  for (const t of db.tracks.filter(x => x.albumId === i)) removeTrack(t.id); fs.rmSync(cover(i), { force: true }); changed();
}
const saveChart = (t, timeline) => { fs.writeFileSync(path.join(dir(t.id), 'chart.json'), JSON.stringify(chart(timeline))); t.keys = CHART; delete t.keysFailed; };
/** Makes the keys, and the separate drums, for tracks written before there were any. One at a time, from the saved score, so it never uses Claude. */
let filling = false; const soon = [];
export async function fillKeys(first) {
  if (first) { delete first.keysFailed; soon.unshift(first); } if (filling) return; filling = true;
  const needs = t => t?.status === 'ready' && t.keys !== CHART && !t.keysFailed;
  try {
    for (let t; (t = soon.shift() || db.tracks.find(needs));) {
      if (!needs(t)) continue; const f = n => path.join(dir(t.id), n), read = n => JSON.parse(fs.readFileSync(f(n), 'utf8'));
      try {
        const parts = fs.existsSync(f('band.m4a')) && (!t.drums || fs.existsSync(f('drums.m4a')));
        if (parts && fs.existsSync(f('chart.json')) && read('chart.json').version === CHART) t.keys = CHART;
        else saveChart(t, parts ? read('timeline.json') : (await renderScore(fs.readFileSync(f('score.txt'), 'utf8'), f('audio.m4a'), 'parts')).timeline);
      } catch (e) { t.keysFailed = true; console.error('keys', t.title, e.message); }
      changed();
    }
  } finally { filling = false; }
}
async function curate(job) {
  const ready = db.tracks.filter(t => t.status === 'ready' && t.rating !== -1);
  const r = await ask({ system: CURATOR, model: db.settings.model, effort: 'low', onUsage, onCost, signal: job.ctl.signal, prompt: `Make ${ready.length < 14 ? 2 : 4} playlists of ${ready.length < 14 ? '4 to 6' : '6 to 12'} tracks.\n${guidance()}\n\nLibrary:\n${ready.map(t => `${t.id} ${label(t)} ${t.about || ''}`).join('\n')}` });
  const lists = jsonIn(r.text).playlists.map(p => ({ id: id(), by: 'claude', name: str(p.name, 50), about: str(p.about, 160), tracks: [...new Set(p.tracks)].filter(i => track(i)?.status === 'ready'), at: Date.now() })).filter(p => p.tracks.length > 2);
  if (lists.length) db.playlists = [...lists, ...db.playlists.filter(p => p.by !== 'claude' || p.keep)]; db.curatedAt = ready.length; changed();
}
const affinity = a => { const ts = db.tracks.filter(t => t.albumId === a.id); return ts.reduce((s, t) => s + (t.rating || 0) * 2 + Math.min(2, t.plays) * .3 - (t.skips && !t.plays ? .5 : 0), 0) - .7 * ts.filter(t => t.status === 'ready' || t.status === 'writing').length; };
function nextGenre() { const by = g => db.tracks.filter(t => album(t.albumId)?.genre === g).reduce((s, t) => s + (t.rating || 0) + (t.plays ? .2 : 0), 0) - 1.5 * db.albums.filter(a => a.genre === g).length; return [...db.settings.genres].sort((x, y) => by(y) - by(x))[0]; }
export const why = () => { const s = db.settings; return !live.auth.signedIn ? 'signin' : !s.onboarded ? 'onboarding' : s.paused ? 'paused' : live.auth.account === 'console' && spentToday() >= s.budget ? 'budget' : live.pausedUntil > Date.now() ? 'limit' : weekSpent() ? 'week' : usedNow() >= s.cap ? 'cap' : backoff > Date.now() ? 'retry' : null; };
/** The next picked genre that has no album yet. The first five are planned at once; the rest open one by one, as two songs an album get written. */
export function unopened(picked, albums, planning, songs) {
  const left = picked.filter(g => !albums.some(a => a.genre === g) && !planning.includes(g)), begun = picked.length - left.length;
  return left.length && (begun < 5 || !planning.length && songs >= 2 * albums.length) ? left[0] : null;
}
function pick() {
  const jobs = Object.values(live.jobs), writing = jobs.filter(j => j.view.kind === 'track');
  const next = db.asks.find(a => !live.jobs[a.id]); if (next) return ['album', next];
  while (wanted.length) { const t = track(wanted[0]); if (t?.status === 'planned') { wanted.shift(); return ['track', t]; } wanted.shift(); }
  const ready = db.tracks.filter(t => t.status === 'ready'), genre = unopened(db.settings.genres, [...db.albums, ...db.closed.map(genre => ({ genre }))], jobs.filter(j => j.view.kind === 'album').map(j => j.genre), ready.length + writing.length); if (genre) return ['album', { genre }];
  const fresh = ready.filter(t => !t.plays && !t.skips && !t.last && t.rating !== -1).length;
  if (ready.length >= 6 && ready.length - (db.curatedAt || 0) >= (db.curatedAt ? 10 : 6) && !jobs.some(j => j.view.kind === 'playlists')) return ['playlists'];
  if (fresh + writing.length >= db.settings.ahead) return null;
  const open = db.albums.filter(a => db.tracks.some(t => t.albumId === a.id && t.status === 'planned')).sort((a, b) => affinity(b) - affinity(a))[0];
  if (open && affinity(open) > -3) return ['track', db.tracks.find(t => t.albumId === open.id && t.status === 'planned')];
  return jobs.some(j => j.view.kind === 'album') ? null : ['album', { genre: nextGenre() }];
}
export function pump() {
  if (!live.listeners || why()) return;
  while (Object.keys(live.jobs).length < WRITERS) {
    const p = pick(); if (!p) return; const [kind, arg] = p, jid = arg?.id || id(), ctl = new AbortController();
    const job = live.jobs[jid] = { ctl, genre: kind === 'album' ? arg.genre : null, view: { id: jid, kind, genre: arg?.genre, brief: arg?.brief, artist: arg?.artist, stage: kind === 'track' ? 'writing' : 'planning', trackId: kind === 'track' ? arg.id : null, notes: 0, code: '', at: Date.now() } };
    changed(); emit('job', job.view);
    (kind === 'album' ? planAlbum(job, arg) : kind === 'track' ? writeTrack(job, arg) : curate(job)).then(() => { live.note = ''; if (kind === 'album') db.asks = db.asks.filter(a => a !== arg); }, e => {
      if (kind === 'track') { if (e instanceof LimitError || ctl.signal.aborted) arg.status = 'planned'; else { arg.tries = (arg.tries || 0) + 1; arg.status = arg.tries > 1 ? 'failed' : 'planned'; arg.error = e.message; } }
      if (kind === 'album' && arg.id && !(e instanceof LimitError) && !ctl.signal.aborted && (arg.tries = (arg.tries || 0) + 1) > 2) db.asks = db.asks.filter(a => a !== arg);
      if (kind === 'playlists') db.curatedAt = db.tracks.filter(t => t.status === 'ready').length;
      if (e instanceof LimitError) live.pausedUntil = e.resetsAt || Date.now() + 9e5; else if (!ctl.signal.aborted) { live.note = e.message; backoff = Date.now() + 20000; console.error(kind, e.message); }
    }).finally(() => { delete live.jobs[jid]; emit('jobdone', { id: jid }); changed(); pump(); });
  }
}
setInterval(pump, 5000).unref();
export function want(x) { wanted.unshift(x); pump(); }
/** An album the listener asked for. It's kept until it has been planned, even if Musique quits first. */
function askFor(a) { db.asks.push({ id: id(), ...a }); changed(); pump(); }
export const stopAll = () => Object.values(live.jobs).forEach(j => j.ctl.abort());
export function remake(t, brief) { const base = t.title.replace(/ \(take \d+\)$/, ''), n = db.tracks.filter(x => x.albumId === t.albumId && x.title.replace(/ \(take \d+\)$/, '') === base).length + 1; const x = { id: id(), albumId: t.albumId, n: t.n + .1 * (n - 1), title: `${base} (take ${n})`, brief: `${brief}. Original brief: ${t.brief}`, from: t.id, status: 'planned', plays: 0, skips: 0, rating: 0, at: Date.now() }; db.tracks.push(x); changed(); want(x.id); return x; }
// Nothing the listener asks for is written before they've answered at least three questions about it.
const PLAIN = [{ q: 'Where should this music take you?', options: ['somewhere warm and slow', 'a city at full speed', 'a strange, half-lit place'] }, { q: 'What should you notice first?', options: ['a tune you can hum', 'the rhythm', 'the sound itself'] }, { q: 'What would spoil it?', options: ['too sweet', 'too busy', 'too predictable'] }];
export function tidy(list) { const q = (Array.isArray(list) ? list : []).map(x => ({ q: str(x?.q, 160), options: [...new Set((Array.isArray(x?.options) ? x.options : []).map(o => str(o, 60)).filter(Boolean))].slice(0, 4) })).filter(x => x.q && x.options.length > 1).slice(0, 5); return [...q, ...PLAIN.filter(p => !q.some(x => x.q === p.q)).slice(0, Math.max(0, 3 - q.length))]; }
const said = (p, answers) => p.questions.map((x, i) => `${x.q} ${str(answers?.[i], 200) || 'You decide'}`).join('\n');
/** After the genres: questions first, albums after. */
export async function interview(genres) {
  live.step = 'asking'; changed(); let list;
  try { if (why() === 'budget') throw new Error('budget'); list = jsonIn((await ask({ system: INTERVIEW, model: 'sonnet', effort: 'low', onUsage, onCost, timeout: 60000, prompt: `Their genres: ${genres.map(g => `${g} (${GENRES.find(x => x.name === g)?.about})`).join('; ')}.${db.taste ? `\nTaste notes so far: ${db.taste}` : ''}` })).text).questions; } catch (e) { console.error('interview', e.message); }
  db.pending = { id: id(), kind: 'genres', request: '', genres, questions: tidy(list) }; live.step = null; changed();
}
/** New Album: by one of the library's bands, or by a new one. Questions first, as always. */
export async function newAlbum(artist) {
  const own = artist ? bandAlbums(artist) : []; if (artist && !own.length) throw new Error("That band isn't in your library"); if (live.asking) return;
  live.asking = true; db.pending = null; changed(); let list;
  try {
    if (why() === 'budget') throw new Error('budget');
    const others = [...new Set(db.albums.map(a => a.artist))].map(n => `${n} (${bandAlbums(n).at(-1).genre})`).join(', ');
    list = jsonIn((await ask({ system: ALBUM_TALK, model: 'sonnet', effort: 'low', onUsage, onCost, timeout: 60000, prompt: [own.length ? `They want a new album by this band:\n${bandFile(artist)}` : `They want an album by a new band. Bands they already have: ${others || 'none'}.`, guidance()].join('\n\n') })).text).questions;
  } catch (e) { console.error('album questions', e.message); } finally { live.asking = false; }
  db.pending = { id: id(), kind: 'album', request: '', artist: artist || null, questions: tidy(list) }; changed();
}
export async function answer(answers) {
  const p = db.pending; if (!p) return; const text = said(p, answers); if (p.kind === 'talk') return talk(text, p.now, true);
  if (p.kind === 'album') { db.pending = null; askFor({ artist: p.artist, genre: p.artist ? bandAlbums(p.artist).at(-1)?.genre : undefined, brief: str(`${p.artist ? `A new album by ${p.artist}` : 'An album by a new band'}. Their answers:\n${text}`, 1600) }); return; }
  db.pending = null; db.settings.genres = p.genres; db.closed = []; db.taste = str(`${db.taste ? db.taste + '\n' : ''}${text}`, 900); // good enough to start from; tidied below
  live.step = 'noting'; changed(); const raw = db.taste;
  try { const r = await ask({ system: NOTES, model: 'sonnet', effort: 'low', onUsage, onCost, timeout: 60000, prompt: `Genres: ${p.genres.join(', ')}\nNotes so far: ${raw}\nTheir answers:\n${text}` }); if (db.taste === raw) db.taste = str(r.text, 900) || raw; } catch (e) { console.error('notes', e.message); }
  live.step = null; db.settings.onboarded = true; changed(); pump();
}
export async function talk(message, nowId, picked = false) {
  const open = db.pending?.kind === 'talk' ? db.pending : null, now = track(open?.now || nowId);
  db.chat.push({ who: 'you', text: picked ? message.split('\n').map(l => l.replace(/^.*?\? /, '')).join(', ') : message, at: Date.now() }); if (open) db.pending = null; changed();
  const prompt = [`Conversation so far:\n${db.chat.slice(-9, -1).map(c => `${c.who === 'you' ? 'Listener' : 'You'}: ${c.text}`).join('\n') || '(none)'}`, `Current taste notes: ${db.taste || '(empty)'}`, guidance(), now ? `Playing now: ${now.id} ${label(now)}. ${now.about || ''}` : 'Nothing is playing.', `Library:\n${db.tracks.filter(t => t.status === 'ready').slice(-80).map(t => `${t.id} ${label(t)}${t.rating === 1 ? ' loved' : ''}`).join('\n')}`, `Bands: ${[...new Set(db.albums.map(a => a.artist))].join(', ')}`,
    open && `They asked for: ${open.request}\nYou asked:\n${open.questions.map(q => `- ${q.q} (${q.options.join(' / ')})`).join('\n')}`, picked ? `Their answers, so now make it:\n${message}` : `Listener: ${message}`, open && !picked && 'If that answers your questions, even loosely, make it now. If they want something else instead, start over with new questions.'].filter(Boolean).join('\n\n');
  let did = null, j;
  try {
    if (why() === 'budget') throw new Error('budget');
    const go = extra => ask({ system: TALK, prompt: prompt + extra, model: 'sonnet', effort: 'low', onUsage, onCost, timeout: 90000 }).then(r => jsonIn(r.text)), creates = x => ['album', 'remake'].includes(x?.make?.kind);
    j = await go(''); if (creates(j) && !open) { const q = j.questions; j = Array.isArray(q) && q.length ? j : await go('\n\nYou have not asked your questions about this yet. Ask them now, with make null.'); j.make = null; j.questions = tidy(j.questions); }
    if (picked && !creates(j)) { const again = await go('\n\nThey have answered. Set make now.').catch(() => null); j = creates(again) ? again : { ...j, make: { kind: 'album', brief: open.request } }; }
    if (typeof j.taste === 'string') db.taste = str(j.taste, 900); const m = j.make;
    const brief = m && str(`${m.brief}${open ? `\nThey asked for: ${open.request}\nTheir answers: ${message}` : ''}`, 1600);
    if (m?.kind === 'album') { const by = bandAlbums(m.band).at(-1); askFor({ brief, artist: by?.artist, genre: by?.genre }); did = 'planning an album'; }
    else if (m?.kind === 'remake' && now) { const x = remake(now, brief); did = `rewriting as ${x.title}`; }
    else if (m?.kind === 'playlist') { const ids = (m.tracks || []).filter(i => track(i)?.status === 'ready'); if (ids.length) { db.playlists.unshift({ id: id(), by: 'claude', keep: true, name: str(m.name, 50), about: str(m.about, 160), tracks: ids, at: Date.now() }); did = `made ${str(m.name, 50)}`; } }
    else if (Array.isArray(j.questions) && j.questions.length) db.pending = { id: id(), kind: 'talk', request: str(open && !picked ? `${open.request} ${message}` : message, 600), now: now?.id || null, questions: tidy(j.questions) };
  } catch (e) { if (open) db.pending = open; if (e instanceof LimitError) live.pausedUntil = e.resetsAt; j = { reply: e instanceof LimitError ? 'Your 5-hour limit is used up, so I can\'t answer until it resets. Everything already written still plays.' : e.message === 'budget' ? 'Today\'s budget is used up, so I can\'t answer until tomorrow. You can raise it in Settings.' : 'I couldn\'t answer that just now. Try again in a moment.' }; }
  db.chat.push({ who: 'claude', text: str(j.reply, 700), did, at: Date.now() }); db.chat = db.chat.slice(-60); changed();
}
