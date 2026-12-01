// Real model providers. There is intentionally NO demo/fake provider here: if no real provider is available the
// studio refuses to run agents and says so. (A scripted provider exists only under studio/test for automated tests.)
import { spawn, execFile } from 'node:child_process';
import { toolsFor, DISALLOWED_TOOLS } from './agents.mjs';
import { agentEnv } from './sandbox.mjs';

export const liveChildren = new Set();

export class ProviderUnavailable extends Error {}

function short(v, n = 400) {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s && s.length > n ? s.slice(0, n) + '…' : s;
}

/**
 * Claude Code CLI in headless mode. Each run is a real agentic session with real tools inside the given cwd.
 * Streams every assistant message / tool call / tool result as an event.
 */
export class ClaudeCodeProvider {
  constructor(cfg) {
    this.name = 'claude-code';
    this.bin = cfg.claudeBin;
    this.maxBudget = cfg.maxBudgetUsdPerRun;
    this.timeoutMs = cfg.runTimeoutMs;
    this.dataDir = cfg.dataDir;
  }
  start({ prompt, system, model, mode, cwd, addDirs = [], onEvent }) {
    const tools = toolsFor(mode);
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, '--append-system-prompt', system,
      '--allowedTools', tools.allowed.join(','), '--disallowedTools', DISALLOWED_TOOLS.join(','),
      '--permission-mode', tools.permissionMode];
    if (this.maxBudget > 0) args.push('--max-budget-usd', String(this.maxBudget));
    for (const d of addDirs) args.push('--add-dir', d);
    // own process group (detached) so the whole tree can be paused/killed; scrubbed env (no git credentials, push disabled)
    const env = { ...agentEnv(this.dataDir, { keepAnthropicKey: true }), CLAUDE_CODE_ENTRYPOINT: 'english-adventure-studio' };
    const child = spawn(this.bin, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    liveChildren.add(child);
    const sig = (signal) => { try { if (process.platform !== 'win32') process.kill(-child.pid, signal); else child.kill(signal); return true; } catch { return false; } };
    child.stdin.end(prompt);
    let buf = '';
    let stderr = '';
    let final = null;
    let lastText = '';
    let toolCalls = 0;
    let sessionId = null;
    const handle = (line) => {
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        return;
      }
      if (m.type === 'system' && m.subtype === 'init') {
        sessionId = m.session_id;
        onEvent?.('agent.session', { sessionId, model: m.model, tools: m.tools?.length ?? null });
      } else if (m.type === 'assistant' && m.message?.content) {
        for (const b of m.message.content) {
          if (b.type === 'text' && b.text?.trim()) {
            lastText = b.text;
            onEvent?.('agent.text', { text: short(b.text, 3000) });
          } else if (b.type === 'tool_use') {
            toolCalls++;
            onEvent?.('agent.tool', { tool: b.name, input: short(b.input, 600) });
          }
        }
      } else if (m.type === 'user' && Array.isArray(m.message?.content)) {
        for (const b of m.message.content) if (b.type === 'tool_result') onEvent?.('agent.tool_result', { isError: !!b.is_error, output: short(typeof b.content === 'string' ? b.content : b.content?.map?.((c) => c.text).join('\n'), 600) });
      } else if (m.type === 'result') {
        final = m;
      }
    };
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) handle(line);
      }
    });
    child.stderr.on('data', (d) => { stderr += d; if (stderr.length > 20000) stderr = stderr.slice(-20000); });
    // timeout counts only running time: suspended while paused
    let remaining = this.timeoutMs;
    let armedAt = Date.now();
    let timer = setTimeout(() => sig('SIGTERM'), remaining);
    const promise = new Promise((resolve) => {
      child.on('error', (e) => resolve({ status: 'error', error: `cannot start ${this.bin}: ${e.message}`, text: '' }));
      child.on('close', (code, signal) => {
        clearTimeout(timer);
        liveChildren.delete(child);
        if (buf.trim()) handle(buf.trim());
        const u = final?.usage || {};
        const isError = !final || final.is_error || (code !== 0 && code !== null);
        resolve({
          status: signal === 'SIGKILL' || signal === 'SIGTERM' ? 'killed' : isError ? 'error' : 'ok',
          text: final?.result ?? lastText,
          sessionId: final?.session_id ?? sessionId,
          usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
          costUsd: typeof final?.total_cost_usd === 'number' ? final.total_cost_usd : null,
          costSource: typeof final?.total_cost_usd === 'number' ? 'provider-reported' : null,
          numTurns: final?.num_turns ?? null,
          toolCalls,
          error: isError ? (final?.result || stderr.trim() || `exit ${code ?? signal}`).slice(0, 2000) : null,
        });
      });
    });
    return {
      promise,
      pid: child.pid,
      pause: () => { clearTimeout(timer); remaining = Math.max(1000, remaining - (Date.now() - armedAt)); return sig('SIGSTOP'); },
      resume: () => { armedAt = Date.now(); clearTimeout(timer); timer = setTimeout(() => sig('SIGTERM'), remaining); return sig('SIGCONT'); },
      kill: () => { sig('SIGCONT'); sig('SIGTERM'); setTimeout(() => sig('SIGKILL'), 4000).unref(); },
    };
  }
}

/** Anthropic Messages API – text only (no repository tools). Used for lead/read roles when Claude Code is not installed. */
export class AnthropicApiProvider {
  constructor(cfg) {
    this.name = 'anthropic-api';
    this.key = cfg.anthropicKey;
    this.base = cfg.anthropicBaseUrl.replace(/\/$/, '');
    this.pricing = cfg.pricing;
    this.timeoutMs = cfg.runTimeoutMs;
  }
  start({ prompt, system, model, mode, onEvent }) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    const promise = (async () => {
      if (mode === 'write') return { status: 'error', error: 'anthropic-api provider has no file tools; write roles need the claude-code provider', text: '' };
      try {
        const res = await fetch(`${this.base}/v1/messages`, {
          method: 'POST',
          signal: ctrl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': this.key, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: 8000, system, messages: [{ role: 'user', content: prompt }] }),
        });
        const j = await res.json();
        if (!res.ok) return { status: 'error', error: `${res.status}: ${j?.error?.message || JSON.stringify(j)}`.slice(0, 2000), text: '' };
        const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n');
        onEvent?.('agent.text', { text: short(text, 3000) });
        const u = j.usage || {};
        const usage = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
        const p = this.pricing?.[model];
        const costUsd = p ? (usage.input * p.input + usage.output * p.output + usage.cacheRead * (p.cacheRead ?? p.input) + usage.cacheWrite * (p.cacheWrite ?? p.input)) / 1e6 : null;
        return { status: 'ok', text, usage, costUsd, costSource: p ? 'price-table' : null, numTurns: 1, toolCalls: 0 };
      } catch (e) {
        return { status: ctrl.signal.aborted ? 'killed' : 'error', error: e.message, text: '' };
      } finally {
        clearTimeout(timer);
      }
    })();
    return { promise, pause: () => false, resume: () => false, kill: () => ctrl.abort() };
  }
}

function hasBinary(bin) {
  return new Promise((resolve) => execFile(bin, ['--version'], { timeout: 15000 }, (err, out) => resolve(err ? null : out.trim())));
}

/** Kill every agent process tree (used on shutdown so no orphan keeps editing a worktree). */
export function killAllChildren() {
  for (const c of liveChildren) { try { process.kill(process.platform !== 'win32' ? -c.pid : c.pid, 'SIGKILL'); } catch { /* gone */ } }
}

export async function createProvider(cfg) {
  const want = cfg.provider;
  if (want === 'none') return null;
  if (want === 'claude-code' || want === 'auto') {
    const v = await hasBinary(cfg.claudeBin);
    if (v) return Object.assign(new ClaudeCodeProvider(cfg), { version: v });
    if (want === 'claude-code') throw new ProviderUnavailable(`"${cfg.claudeBin}" not found`);
  }
  if (want === 'anthropic-api' || want === 'auto') {
    if (cfg.anthropicKey) return new AnthropicApiProvider(cfg);
    if (want === 'anthropic-api') throw new ProviderUnavailable('ANTHROPIC_API_KEY is not set');
  }
  return null;
}
