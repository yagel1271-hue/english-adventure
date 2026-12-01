// Run: npm run studio:test   (node --test, not vitest – keeps the game's test suite untouched)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from '../server/db.mjs';
import { guardArgs, GitGuardError, Repo } from '../server/git.mjs';
import { extractStudioJson } from '../server/protocol.mjs';
import { ROSTER, toolsFor, DISALLOWED_TOOLS } from '../server/agents.mjs';
import { createProvider } from '../server/providers.mjs';
import { createServer } from '../server/http.mjs';
import { setup, until, tmpDir } from './helpers.mjs';

function scriptFor({ rejectFirstReview = false, workFile = 'src/feature.ts' } = {}) {
  let reviews = 0;
  return async ({ prompt, cwd }) => {
    if (prompt.includes('The owner (admin) gave you')) {
      return { reply: 'מתחיל', decision: 'לפצל לשתי משימות', rationale: 'קוד ואז בדיקות', tasks: [
        { key: 'a', title: 'מימוש פיצ\'ר', description: 'write file', assignee: 'frontend', participants: ['qa'], priority: 1, acceptance: 'file exists' },
        { key: 'b', title: 'בדיקות לפיצ\'ר', description: 'tests', assignee: 'qa', priority: 2, dependsOn: ['a'], acceptance: 'tests exist' },
      ], messages: [{ to: 'qa', type: 'Request', content: 'היכון לבדוק' }] };
    }
    if (prompt.includes('You are assigned task')) {
      const id = /task (T-[\w-]+)/.exec(prompt)[1];
      fs.mkdirSync(path.join(cwd, path.dirname(workFile)), { recursive: true });
      fs.appendFileSync(path.join(cwd, workFile), `// ${id}\n`);
      return { status: 'done', summary: `נכתב ${workFile}`, artifacts: [workFile], messages: [{ to: 'reviewer', type: 'Request', content: 'מוכן לביקורת' }] };
    }
    if (prompt.includes('Independent review')) {
      reviews++;
      if (rejectFirstReview && reviews === 1) return { verdict: 'reject', summary: 'חסר טיפול בשגיאות', findings: [{ severity: 'high', file: workFile, description: 'no error handling' }] };
      return { verdict: 'approve', summary: 'נראה טוב', findings: [] };
    }
    if (prompt.includes('Final CEO review')) return { verdict: 'approve', rationale: 'עומד בקריטריונים' };
    if (prompt.includes('status report')) return { reply: 'דוח: הכול תקין' };
    if (prompt.includes('Triage')) return { reply: 'טופל', tasks: [] };
    return { reply: 'ok' };
  };
}

test('roster: CEO + 16 specialists with unique ids and safe tool permissions', () => {
  assert.equal(ROSTER.length, 17);
  assert.equal(new Set(ROSTER.map((a) => a.id)).size, 17);
  for (const id of ['ceo', 'reviewer', 'qa', 'math', 'english', 'voice', 'multiplayer', 'security']) assert.ok(ROSTER.find((a) => a.id === id), id);
  assert.ok(!toolsFor('read').allowed.includes('Edit'));
  assert.ok(!toolsFor('lead').allowed.some((t) => t.startsWith('Bash')));
  assert.ok(DISALLOWED_TOOLS.includes('Bash(git push:*)'));
});

test('git guard refuses push and any operation on main', async () => {
  assert.throws(() => guardArgs(['push', 'origin', 'revolution']), GitGuardError);
  assert.throws(() => guardArgs(['checkout', 'main']), GitGuardError);
  assert.throws(() => guardArgs(['merge', 'main']), GitGuardError);
  assert.doesNotThrow(() => guardArgs(['merge', '--no-ff', 'studio/T-1']));
  assert.throws(() => new Repo({ root: tmpDir(), devBranch: 'main', worktreesDir: tmpDir() }), GitGuardError);
});

test('protocol: extracts the last studio-json block', () => {
  assert.deepEqual(extractStudioJson('x\n```studio-json\n{"a":1}\n```\nmore\n```studio-json\n{"a":2}\n```'), { a: 2 });
  assert.equal(extractStudioJson('no block'), null);
  assert.equal(extractStudioJson('```studio-json\n{broken\n```'), null);
});

test('store: data survives reopen; issues cannot be closed without verification', () => {
  const dir = tmpDir();
  const file = path.join(dir, 's.db');
  let s = new Store(file);
  const t = s.createTask({ title: 'x', assignee: null }, 'admin');
  const m = s.message({ from: 'ceo', to: 'qa', type: 'Request', content: 'שלום', task: t });
  const bug = s.issue({ title: 'bug' });
  assert.throws(() => s.closeIssue(bug, { fixResult: 'fixed' }), /verification/);
  s.close();
  s = new Store(file);
  assert.equal(s.task(t).title, 'x');
  assert.equal(s.messages({ task: t })[0].id, m);
  assert.equal(s.messages({ task: t })[0].content, 'שלום');
  assert.ok(s.eventsSince(0).length >= 3);
  s.closeIssue(bug, { fixResult: 'fixed', verification: 'test X passes' });
  assert.equal(s.get('SELECT status FROM issues WHERE id = ?', bug).status, 'verified');
  s.close();
});

test('no provider → no agents run, nothing fabricated', async () => {
  const { orch, store } = setup(null);
  orch.command('תעבוד');
  await orch.tick();
  assert.equal(store.all('SELECT * FROM runs').length, 0);
  assert.equal(store.tasks().length, 0);
  const cfg = { provider: 'none' };
  assert.equal(await createProvider(cfg), null);
});

test('full pipeline: admin command → CEO plan → work in worktree → checks → independent review → CEO approval → merged to revolution', async () => {
  const { orch, store, root, g, provider } = setup(scriptFor());
  orch.command('בנה פיצ\'ר חדש');
  const done = await until(() => { const ts = store.tasks(); return ts.length === 2 && ts.every((t) => t.status === 'Completed') && ts; }, { tick: () => orch.tick() });
  // dependency respected: b started only after a completed
  const [a, b] = done.sort((x, y) => x.priority - y.priority);
  assert.ok(b.started_at >= a.completed_at, 'dependent task started after its dependency completed');
  // really merged into revolution, never main
  assert.equal(g('rev-parse', '--abbrev-ref', 'HEAD').trim(), 'revolution');
  assert.match(fs.readFileSync(path.join(root, 'src/feature.ts'), 'utf8'), new RegExp(a.id));
  assert.equal(g('log', 'main', '--oneline').trim().split('\n').length, 1, 'main untouched');
  // communication trail
  const types = new Set(store.messages({ limit: 2000 }).map((m) => m.type));
  for (const t of ['Request', 'Response', 'Task Assignment', 'Approval']) assert.ok(types.has(t), `message type ${t}`);
  // audit + tests + runs recorded
  assert.ok(store.all("SELECT * FROM audit WHERE action = 'merge' AND file = 'src/feature.ts'").length >= 1);
  assert.ok(store.all('SELECT * FROM test_runs WHERE ok = 1').length >= 2);
  const jobs = store.all('SELECT job FROM runs').map((r) => r.job);
  for (const j of ['command', 'work', 'review', 'ceo-review']) assert.ok(jobs.includes(j), j);
  assert.ok(provider.calls.some((c) => c.mode === 'write' && c.cwd.includes('worktrees')), 'writers ran in an isolated worktree');
  assert.ok(provider.calls.filter((c) => c.prompt.includes('Independent review')).every((c) => c.mode === 'read'), 'reviewer is read-only');
  assert.ok(store.all('SELECT * FROM decisions').length >= 2);
});

test('review rejection loops back with feedback, then passes', async () => {
  const { orch, store } = setup(scriptFor({ rejectFirstReview: true }));
  const id = orch.createManualTask({ title: 'משימה', description: 'd', assignee: 'frontend', priority: 1, acceptance: 'x' });
  await until(() => store.task(id).status === 'Completed', { tick: () => orch.tick() });
  const t = store.task(id);
  assert.equal(t.review_round, 1);
  assert.ok(store.messages({ task: id }).some((m) => m.type === 'Rejection'));
  assert.ok(store.all("SELECT * FROM issues WHERE task_id = ? AND severity = 'high'", id).length === 1);
  const hist = store.taskHistory(id).map((h) => h.to_status);
  assert.deepEqual(hist.filter((x) => x === 'In Progress').length, 2);
});

test('failing checks send work back; repeated failure blocks and escalates to CEO', async () => {
  const { orch, store } = setup(scriptFor(), { checks: [{ name: 'vitest', cmd: process.execPath, args: ['-e', 'console.log("Tests  1 failed | 2 passed"); process.exit(1)'] }] });
  const id = orch.createManualTask({ title: 'שובר בדיקות', description: 'd', assignee: 'frontend', priority: 1 });
  await until(() => store.task(id).status === 'Blocked', { tick: () => orch.tick() });
  assert.equal(store.task(id).review_round, 3);
  assert.ok(store.messages({ task: id }).some((m) => m.type === 'Escalation' && m.recipient === 'ceo'));
  const tr = store.all('SELECT * FROM test_runs WHERE task_id = ?', id);
  assert.equal(tr[0].failed, 1);
  assert.equal(tr[0].passed, 2);
});

test('restart recovery: interrupted work is re-queued, running runs are closed', async () => {
  const { store, orch, cfg, repo, provider } = setup(scriptFor());
  const id = store.createTask({ title: 'x', assignee: 'frontend' }, 'admin');
  store.updateTask(id, { status: 'In Progress' });
  const r = store.startRun({ agent: 'frontend', task: id, job: 'work', provider: 'scripted-test', model: 'm' });
  store.setAgentStatus('frontend', 'running_tool', id);
  const { Orchestrator } = await import('../server/orchestrator.mjs');
  const o2 = new Orchestrator({ store, repo, provider, cfg });
  o2.init();
  assert.equal(store.task(id).status, 'Assigned');
  assert.equal(store.get('SELECT status FROM runs WHERE id = ?', r).status, 'interrupted');
  assert.equal(store.agent('frontend').status, 'idle');
  assert.ok(store.all("SELECT * FROM events WHERE kind = 'studio.recovered'").length === 1);
  void orch;
});

test('pause stops dispatch; stop agent blocks its task; restart re-queues it', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const { orch, store } = setup(async (o) => { if (o.prompt.includes('You are assigned')) await gate; return { status: 'done', summary: 's' }; });
  orch.pauseAll();
  const id = orch.createManualTask({ title: 'p', description: 'd', assignee: 'frontend' });
  await orch.tick();
  assert.equal(store.task(id).status, 'Assigned');
  orch.resumeAll();
  await until(() => store.task(id).status === 'In Progress' && orch.busy('frontend'), { tick: () => orch.tick() });
  orch.stopAgent('frontend');
  release();
  await until(() => !orch.busy('frontend'));
  assert.equal(store.task(id).status, 'Blocked');
  assert.equal(store.agent('frontend').status, 'stopped');
  orch.restartAgent('frontend');
  assert.ok(['Assigned', 'In Progress'].includes(store.task(id).status), 're-queued (and immediately re-dispatched)');
  assert.ok(store.taskHistory(id).some((x) => x.note === 'agent restarted' && x.to_status === 'Assigned'));
  assert.notEqual(store.agent('frontend').status, 'stopped');
});

test('HTTP API: admin auth, CSRF header, provider gate, SSE replay', async () => {
  const { orch, store, cfg, repo } = setup(null);
  const token = 'test-token-123';
  const server = createServer({ cfg, store, orch, repo, token });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/api/state`)).status, 401);
    assert.equal((await fetch(`${base}/api/login`, { method: 'POST', body: JSON.stringify({ token: 'nope' }) })).status, 401);
    const login = await fetch(`${base}/api/login`, { method: 'POST', body: JSON.stringify({ token }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie').split(';')[0];
    assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
    const st = await (await fetch(`${base}/api/state`, { headers: { cookie } })).json();
    assert.equal(st.agents.length, 17);
    assert.equal(st.provider, null);
    assert.equal((await fetch(`${base}/api/command`, { method: 'POST', headers: { cookie }, body: '{"text":"x"}' })).status, 403, 'missing X-Studio');
    const cmd = await fetch(`${base}/api/command`, { method: 'POST', headers: { cookie, 'X-Studio': '1' }, body: '{"text":"x"}' });
    assert.equal(cmd.status, 409, 'no provider → refuse instead of pretending');
    const stop = await fetch(`${base}/api/control`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'X-Studio': '1' }, body: '{"action":"stopAgent","agent":"qa"}' });
    assert.equal(stop.status, 409, 'destructive action needs confirmation');
    assert.equal((await stop.json()).needsConfirm, true);
    const html = await fetch(`${base}/`);
    assert.equal(html.status, 200);
    assert.match(html.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal((await fetch(`${base}/..%2f..%2fpackage.json`)).status, 403);
    // SSE replays persisted events
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/events?since=0`, { headers: { cookie }, signal: ctrl.signal });
    const reader = res.body.getReader();
    let text = '';
    while (!text.includes('studio.started')) text += new TextDecoder().decode((await reader.read()).value);
    ctrl.abort();
    assert.match(text, /event: studio/);
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

// ---------- regression tests for the independent review findings ----------
import { execFileSync, spawnSync } from 'node:child_process';
import { agentEnv } from '../server/sandbox.mjs';

test('review#1: agent environment has no git credentials and cannot push (pushurl + pre-push hook)', () => {
  const { root, dataDir, g } = setup(null);
  const remote = tmpDir('studio-remote-');
  execFileSync('git', ['init', '-q', '--bare', remote]);
  g('remote', 'add', 'origin', remote);
  process.env.GH_TOKEN = 'secret-for-test';
  const env = agentEnv(dataDir);
  delete process.env.GH_TOKEN;
  assert.equal(env.GH_TOKEN, undefined);
  const r = spawnSync('git', ['push', 'origin', 'revolution'], { cwd: root, env, encoding: 'utf8' });
  assert.notEqual(r.status, 0, 'push must fail inside the agent environment');
  assert.equal(spawnSync('git', ['ls-remote', remote], { encoding: 'utf8' }).stdout.trim(), '', 'remote received nothing');
});

test('review#2: malformed URL does not crash the server', async () => {
  const { orch, store, cfg, repo } = setup(null);
  const server = createServer({ cfg, store, orch, repo, token: 't' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/%`)).status, 400);
    assert.equal((await fetch(`${base}/api/%`)).status, 400);
    assert.equal((await fetch(`${base}/`)).status, 200, 'still alive');
  } finally { server.closeAllConnections?.(); server.close(); }
});

test('review#3: stopping the reviewer and restarting resumes the review stage', async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const base = scriptFor();
  const { orch, store } = setup(async (o) => { if (o.prompt.includes('Independent review')) await gate; return base(o); });
  const id = orch.createManualTask({ title: 'r', description: 'd', assignee: 'frontend', priority: 1 });
  await until(() => orch.busy('reviewer'), { tick: () => orch.tick() });
  orch.stopAgent('reviewer');
  release();
  await until(() => !orch.busy('reviewer'));
  assert.equal(store.task(id).status, 'Blocked');
  orch.restartAgent('reviewer');
  assert.ok(store.taskHistory(id).some((x) => x.note === 'agent restarted' && x.to_status === 'Reviewing'));
  await until(() => store.task(id).status === 'Completed', { tick: () => orch.tick() });
});

test('review#6: commits added after approval are never merged', async () => {
  const { orch, store, root, repo } = setup(async (o) => {
    if (o.prompt.includes('Final CEO review')) {
      const dir = repo.dirFor(/task (T-[\w-]+)/.exec(o.prompt)[1]);
      fs.writeFileSync(path.join(dir, 'sneaky.ts'), 'evil\n');
      execFileSync('git', ['-C', dir, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qam', 'x', '--allow-empty']);
      execFileSync('git', ['-C', dir, 'add', 'sneaky.ts']);
      execFileSync('git', ['-C', dir, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'sneaky']);
    }
    return scriptFor()(o);
  });
  const id = orch.createManualTask({ title: 'pin', description: 'd', assignee: 'frontend', priority: 1 });
  await until(() => store.task(id).status === 'Blocked', { tick: () => orch.tick() });
  assert.match(store.task(id).block_reason, /moved after review/);
  assert.equal(fs.existsSync(path.join(root, 'sneaky.ts')), false);
});
