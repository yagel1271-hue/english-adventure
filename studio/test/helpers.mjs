// TEST-ONLY helpers. The ScriptedProvider below is never imported by the server; it exists so the orchestration
// pipeline (git worktrees, checks, review loops, merges, persistence, HTTP) can be verified deterministically.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Store } from '../server/db.mjs';
import { Repo } from '../server/git.mjs';
import { Orchestrator } from '../server/orchestrator.mjs';
import { loadConfig } from '../server/config.mjs';

export function tmpDir(prefix = 'studio-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

export function makeRepo() {
  const root = tmpDir('studio-repo-');
  const g = (...a) => execFileSync('git', a, { cwd: root, stdio: 'pipe' }).toString();
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t');
  g('config', 'user.name', 't');
  fs.writeFileSync(path.join(root, 'README.md'), '# test\n');
  g('add', '-A');
  g('commit', '-qm', 'init');
  g('checkout', '-qb', 'revolution');
  return { root, g };
}

export class ScriptedProvider {
  constructor(script) {
    this.name = 'scripted-test';
    this.script = script;
    this.calls = [];
  }
  start(opts) {
    this.calls.push(opts);
    let killed = false;
    const promise = (async () => {
      await new Promise((r) => setTimeout(r, 5));
      if (killed) return { status: 'killed', text: '' };
      opts.onEvent?.('agent.tool', { tool: 'Edit', input: '{}' });
      const out = await this.script(opts);
      if (killed) return { status: 'killed', text: '' };
      const text = typeof out === 'string' ? out : '```studio-json\n' + JSON.stringify(out) + '\n```';
      opts.onEvent?.('agent.text', { text });
      return { status: 'ok', text, usage: { input: 100, output: 20, cacheRead: 0, cacheWrite: 0 }, costUsd: null, numTurns: 1, toolCalls: 1 };
    })();
    return { promise, pause: () => true, resume: () => true, kill: () => { killed = true; } };
  }
}

export function setup(script, { checks } = {}) {
  const { root, g } = makeRepo();
  const dataDir = tmpDir('studio-data-');
  const cfg = loadConfig({ dataDir, repoRoot: root, provider: 'none', maxParallel: 3, checks: checks || [{ name: 'unit', cmd: process.execPath, args: ['-e', 'console.log("Tests  3 passed")'] }] });
  const store = new Store(path.join(dataDir, 'studio.db'));
  const repo = new Repo({ root, devBranch: 'revolution', worktreesDir: path.join(dataDir, 'worktrees') });
  const provider = script ? new ScriptedProvider(script) : null;
  const orch = new Orchestrator({ store, repo, provider, cfg });
  orch.init();
  return { root, g, dataDir, cfg, store, repo, provider, orch };
}

export async function until(fn, { timeout = 15000, tick, every = 20 } = {}) {
  const t0 = Date.now();
  for (;;) {
    if (tick) await tick();
    const v = await fn();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('timeout waiting for condition');
    await new Promise((r) => setTimeout(r, every));
  }
}

export const json = (o) => '```studio-json\n' + JSON.stringify(o) + '\n```';
