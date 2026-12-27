// Talks to Claude through the user's own installed, unmodified Claude Code.
// Musique never sees or stores a credential: sign-in happens in Anthropic's own flow.
import { spawn, execFile } from 'node:child_process';
import { DATA } from './store.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const DIRS = [path.join(os.homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', ...(process.env.PATH || '').split(':')];
// Looked up every time, because it may be installed while Musique is running.
const FOUND = () => process.env.MUSIQUE_CLAUDE ? (fs.existsSync(process.env.MUSIQUE_CLAUDE) ? process.env.MUSIQUE_CLAUDE : null) : DIRS.map(d => path.join(d, 'claude')).find(p => fs.existsSync(p));
const BIN = () => FOUND() || process.env.MUSIQUE_CLAUDE || 'claude';
const CWD = fs.mkdtempSync(path.join(os.tmpdir(), 'musique-'));
// Drop API keys and the variables of any surrounding Claude Code session, so songs always use the account the user signed in with.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC_|CLAUDE)/.test(k))); env.PATH = DIRS.join(':');
// A copy given to other people accepts only Claude Console accounts, and keeps its sign-in apart from the person's own Claude Code.
export const SHARED = process.env.MUSIQUE_SHARED === '1'; if (SHARED) { env.CLAUDE_CONFIG_DIR = path.join(DATA, 'claude'); fs.mkdirSync(env.CLAUDE_CONFIG_DIR, { recursive: true }); }
const live = new Set(); process.on('exit', () => live.forEach(p => p.kill()));

export class LimitError extends Error { constructor(resetsAt) { super('The 5-hour limit is used up'); this.resetsAt = resetsAt; } }
export function ask({ system, prompt, model = 'sonnet', effort = 'medium', onText, onUsage, onCost, signal, timeout = 600000 }) {
  return new Promise((ok, no) => {
    const p = spawn(BIN(), ['-p', '--model', model, '--effort', effort, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--system-prompt', system], { cwd: CWD, env });
    live.add(p); let buf = '', text = '', err = '', result = null, limited = null; const kill = () => p.kill(); signal?.addEventListener('abort', kill); const timer = setTimeout(kill, timeout);
    p.stdout.setEncoding('utf8'); p.stdout.on('data', d => {
      buf += d; let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1); let e; try { e = JSON.parse(line); } catch { continue; }
        if (e.type === 'stream_event' && e.event.delta?.type === 'text_delta') { text += e.event.delta.text; onText?.(text); }
        else if (e.type === 'rate_limit_event') { const r = e.rate_limit_info; if (r.status === 'rejected') limited = r.resetsAt * 1000; const w = r.unifiedWindows || {}; onUsage?.({ five: w.five_hour && { used: w.five_hour.utilization, resetsAt: w.five_hour.resetsAt * 1000 }, week: w.seven_day && { used: w.seven_day.utilization, resetsAt: w.seven_day.resetsAt * 1000 }, at: Date.now() }); }
        else if (e.type === 'result') { result = e; if (e.total_cost_usd > 0) onCost?.(e.total_cost_usd); }
      }
    });
    p.stderr.on('data', d => err += d); p.on('error', e => { clearTimeout(timer); live.delete(p); no(e); });
    p.on('close', () => {
      clearTimeout(timer); live.delete(p); signal?.removeEventListener('abort', kill);
      if (signal?.aborted) return no(new Error('Stopped'));
      if (result && !result.is_error) return ok({ text: result.result || text, tokens: result.usage?.output_tokens, ms: result.duration_ms, model: Object.keys(result.modelUsage || {})[0] });
      if (limited) return no(new LimitError(limited));
      no(new Error((result?.result || err || 'Claude stopped without an answer').slice(0, 300)));
    });
    p.stdin.on('error', () => {}); p.stdin.end(prompt);
  });
}
/** Who is signed in. account is "plan" (a Claude subscription) or "console" (billed per use). */
export const authStatus = () => new Promise(ok => execFile(BIN(), ['auth', 'status'], { env, cwd: CWD, timeout: 20000 }, (e, out) => {
  const none = { installed: e?.code !== 'ENOENT', signedIn: false, account: null, plan: null };
  try { const j = JSON.parse(out), plan = j.authMethod === 'claude.ai'; if (!j.loggedIn || SHARED && plan) return ok(none); if (plan && j.subscriptionType === 'free') return ok({ ...none, plan: 'free' }); ok({ installed: true, signedIn: true, account: plan ? 'plan' : 'console', plan: plan ? j.subscriptionType || null : null }); } catch { ok(none); }
}));
let signing = null;
export function cancelLogin() { signing?.kill(); signing = null; }
/** Starts Claude Code's own sign-in, which finishes in the browser on Anthropic's pages. Musique only learns whether it worked. */
export function login(account) {
  cancelLogin(); const p = signing = spawn(BIN(), ['auth', 'login', SHARED || account === 'console' ? '--console' : '--claudeai'], { env, cwd: CWD, stdio: 'ignore' }); live.add(p);
  return new Promise(ok => { const end = r => { live.delete(p); if (signing === p) signing = null; ok(r); }; p.on('close', (c, sig) => end(c === 0 ? 'ok' : sig ? 'cancelled' : 'failed')); p.on('error', () => end('failed')); });
}
const run = (cmd, args, timeout) => new Promise((ok, no) => execFile(cmd, args, { env, cwd: CWD, timeout, maxBuffer: 1e7 }, (e, out, err) => e ? no(new Error((err || e.message).trim().split('\n').at(-1).slice(0, 200))) : ok(out)));
/** Is this file Claude Code as Anthropic signed it? */
export const genuine = f => run('/usr/bin/codesign', ['--verify', '-R=anchor apple generic and certificate leaf[subject.OU] = "Q6L2SF6YDW"', fs.realpathSync(f)], 60000).then(() => true, () => false);
// macOS's own curl, because it trusts the certificates this Mac trusts; the bundled Node has no list of its own.
export const fetchInstaller = () => run('/usr/bin/curl', ['-fsSL', '--proto', '=https', '--max-time', '60', 'https://claude.ai/install.sh'], 70000).catch(() => '');
/** Runs Anthropic's official installer, unchanged. It checks its own download and installs in the home folder, without admin rights. */
export async function install() {
  let file = process.env.MUSIQUE_INSTALLER;
  if (!file) { const text = await fetchInstaller(); if (!text.startsWith('#!')) throw new Error("Couldn't reach Anthropic's installer. Check your connection and try again"); file = path.join(CWD, 'install.sh'); fs.writeFileSync(file, text); }
  await run('/bin/bash', [file], 900000); if (!FOUND()) throw new Error("The installer finished, but Claude Code isn't where it should be");
  if (!process.env.MUSIQUE_INSTALLER && !await genuine(FOUND())) throw new Error("The installed Claude Code isn't signed by Anthropic, so Musique won't use it");
}
