import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import os from 'node:os';
export const DATA = process.env.MUSIQUE_DATA || (process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Musique') : path.join(os.homedir(), 'Library/Application Support/Musique'));
const FILE = path.join(DATA, 'library.json');
for (const d of ['tracks', 'covers']) fs.mkdirSync(path.join(DATA, d), { recursive: true });
const blank = { settings: { genres: [], onboarded: false, model: 'opus', ahead: 8, cap: .8, budget: 5, paused: false }, taste: '', usage: null, albums: [], tracks: [], playlists: [], chat: [], pending: null, asks: [], closed: [] };
let saved = {}; if (fs.existsSync(FILE)) saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
export const db = { ...blank, ...saved, settings: { ...blank.settings, ...saved.settings } };
for (const t of db.tracks) if (t.status === 'writing') t.status = 'planned';
/** Puts a finished file in place. On Windows a virus scanner can hold on to the old one for a moment. */
export function swap(from, to) { for (let i = 0; ; i++) try { return fs.renameSync(from, to); } catch (e) { if (i > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } }
let timer; const subs = new Set(); export const onChange = f => subs.add(f);
export function flush() { clearTimeout(timer); timer = null; const tmp = FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db, null, 1)); swap(tmp, FILE); }
export function changed() { timer ??= setTimeout(() => { flush(); subs.forEach(f => f()); }, 120); }
export const id = () => crypto.randomBytes(5).toString('hex');
export const track = i => db.tracks.find(t => t.id === i); export const album = i => db.albums.find(a => a.id === i);
export const dir = i => path.join(DATA, 'tracks', i); export const cover = i => path.join(DATA, 'covers', i + '.svg');
