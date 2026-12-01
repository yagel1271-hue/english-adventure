// The orchestrator: a durable, stage-driven scheduler around real model sessions.
// Pipeline per task: Assigned → In Progress (agent works in its own worktree) → objective checks →
// Reviewing (independent reviewer) → CEO Review → Approved → merged into local `revolution` → Completed.
// Rejections loop back with feedback; repeated failure → Blocked + Escalation to the CEO.
import { spawn } from 'node:child_process';
import { ROSTER, modelFor, systemPromptFor } from './agents.mjs';
import { extractStudioJson, ceoCommandPrompt, ceoTriagePrompt, ceoReportPrompt, workPrompt, reviewPrompt, ceoReviewPrompt } from './protocol.mjs';
import { MESSAGE_TYPES } from './db.mjs';
import { agentEnv } from './sandbox.mjs';

const REPORT_TAG = '#report';
const MAX_CEO_RETRIES = 2; // finding 9: bounded fail → escalate → unblock loops
const MAX_FOLLOWUPS_PER_TASK = 5;

export function runChecksIn(dir, checks, env = process.env) {
  return Promise.all(checks.map((c) => new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn(c.cmd, c.args, { cwd: dir, env: { ...env, CI: '1', FORCE_COLOR: '0' }, shell: process.platform === 'win32' });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', (e) => resolve({ name: c.name, command: [c.cmd, ...c.args].join(' '), ok: false, passed: null, failed: null, durationMs: Date.now() - t0, output: e.message }));
    p.on('close', (code) => {
      const m = /Tests\s+(?:(\d+)\s+failed\s*\|\s*)?(\d+)\s+passed/.exec(out);
      resolve({ name: c.name, command: [c.cmd, ...c.args].join(' '), ok: code === 0, passed: m ? Number(m[2]) : null, failed: m ? Number(m[1] || 0) : null, durationMs: Date.now() - t0, output: out });
    });
  })));
}

export class Orchestrator {
  constructor({ store, repo, provider, cfg, runChecks }) {
    this.store = store;
    this.repo = repo;
    this.provider = provider;
    this.cfg = cfg;
    this.runChecks = runChecks || ((dir) => runChecksIn(dir, cfg.checks, agentEnv(cfg.dataDir)));
    this.jobs = new Map(); // key -> { agent, task, kind, handle }
    this.roster = ROSTER;
    this.timer = null;
    this.ticking = false;
  }

  // ---------------- lifecycle ----------------
  init() {
    for (const a of this.roster) this.store.upsertAgent({ ...a, model: modelFor(a, this.cfg) });
    this.recover();
    this.store.setKv('provider', this.provider ? { name: this.provider.name, version: this.provider.version || null } : null);
    this.store.event('studio.started', { provider: this.provider?.name || null, paused: this.paused });
  }
  start(intervalMs = 1000) {
    this.timer = setInterval(() => this.tick(), intervalMs);
    this.timer.unref?.();
  }
  async stop() {
    clearInterval(this.timer);
    for (const j of this.jobs.values()) j.handle?.kill();
  }
  get paused() {
    return !!this.store.getKv('paused', false);
  }
  /** After a crash/restart: nothing is running anymore, so put interrupted work back into the queue. */
  recover() {
    const s = this.store;
    let n = 0;
    for (const r of s.all("SELECT id FROM runs WHERE status = 'running'")) {
      s.finishRun(r.id, { status: 'interrupted', error: 'studio restarted while this run was active' });
      n++;
    }
    for (const t of s.all("SELECT id FROM tasks WHERE status = 'In Progress'")) {
      s.updateTask(t.id, { status: 'Assigned' }, 'system', 'recovered after restart: work will be retried');
      n++;
    }
    for (const a of s.agents()) if (['active', 'running_tool'].includes(a.status)) s.setAgentStatus(a.id, 'idle', null);
    if (n) s.event('studio.recovered', { interrupted: n });
  }

  // ---------------- scheduling ----------------
  busy(agentId) {
    for (const j of this.jobs.values()) if (j.agent === agentId) return true;
    return false;
  }
  depsDone(t) {
    return (t.depends_on || []).every((d) => this.store.task(d)?.status === 'Completed');
  }
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const s = this.store;
      // Approved tasks are integrated even without a provider (pure git).
      for (const t of s.all("SELECT * FROM tasks WHERE status = 'Approved'")) if (!this.jobs.has(t.id)) this.guard(this.integrate(t));
      if (this.paused || !this.provider) return;
      const ceoQueue = s.all("SELECT * FROM messages WHERE recipient = 'ceo' AND status = 'sent' ORDER BY at");
      if (!this.busy('ceo') && this.agentUsable('ceo') && this.jobs.size < this.cfg.maxParallel) {
        const cmd = ceoQueue.find((m) => m.sender === 'admin' && m.type === 'Request');
        if (cmd) this.guard(this.runCommand(cmd));
        else if (ceoQueue.some((m) => ['Escalation', 'Request', 'Disagreement'].includes(m.type))) this.guard(this.runTriage());
      }
      for (const t of s.all("SELECT * FROM tasks WHERE status = 'In Progress'")) {
        if (!this.jobs.has(t.id)) s.updateTask(t.id, { status: 'Assigned' }, 'system', 'no live session for this task; re-queued');
      }
      for (const t of s.tasks()) {
        if (this.jobs.size >= this.cfg.maxParallel) break;
        if (this.jobs.has(t.id)) continue;
        if (t.status === 'Assigned' && t.assignee && this.depsDone(t) && this.agentUsable(t.assignee) && !this.busy(t.assignee)) this.guard(this.startWork(t));
        else if (t.status === 'Reviewing' && this.agentUsable('reviewer') && !this.busy('reviewer')) this.guard(this.startReview(t));
        else if (t.status === 'CEO Review' && this.agentUsable('ceo') && !this.busy('ceo')) this.guard(this.startCeoReview(t));
      }
      this.refreshWaiting();
    } catch (e) {
      this.store.event('studio.error', { error: e.message });
    } finally {
      this.ticking = false;
    }
  }
  guard(p) {
    p?.catch?.((e) => this.store.event('studio.error', { error: e.message }));
  }
  agentUsable(id) {
    const a = this.store.agent(id);
    return a && a.status !== 'stopped';
  }
  refreshWaiting() {
    const s = this.store;
    const tasks = s.tasks();
    for (const a of s.agents()) {
      if (this.busy(a.id) || a.status === 'stopped') continue;
      const mine = tasks.filter((t) => t.assignee === a.id && !['Completed', 'Blocked', 'Backlog'].includes(t.status));
      const next = mine.length ? 'waiting' : a.status === 'done' || a.status === 'idle' ? a.status : 'idle';
      s.setAgentStatus(a.id, next, mine[0]?.id ?? null);
    }
  }

  // ---------------- running one agent session ----------------
  async runAgent({ agentId, task = null, job, prompt, cwd, mode }) {
    const s = this.store;
    const a = this.roster.find((r) => r.id === agentId);
    const model = modelFor(a, this.cfg);
    const key = task ? task : `${job}:${agentId}`;
    if (s.agent(agentId)?.status === 'stopped') return { status: 'killed', text: '', error: 'agent is stopped', json: null };
    const runId = s.startRun({ agent: agentId, task, job, provider: this.provider.name, model });
    s.setAgentStatus(agentId, 'active', task);
    let handle;
    try {
      handle = this.provider.start({
      prompt, model, cwd: cwd || this.repo.root, mode: mode || a.permissions.mode,
      system: systemPromptFor(a, this.roster),
      onEvent: (kind, data) => {
        s.event(kind, { agent: agentId, task, run: runId, ...data });
        if (s.agent(agentId)?.status === 'stopped') return;
        if (kind === 'agent.tool') s.setAgentStatus(agentId, 'running_tool', task);
        else if (kind === 'agent.text' || kind === 'agent.tool_result') s.setAgentStatus(agentId, 'active', task);
      },
      });
    } catch (e) {
      const res = { status: 'error', error: `provider failed to start: ${e.message}`, text: '' };
      s.finishRun(runId, res);
      s.setAgentStatus(agentId, 'error', task);
      return { ...res, runId, json: null };
    }
    this.jobs.set(key, { agent: agentId, task, kind: job, handle, runId });
    if (this.paused) handle.pause();
    const res = await handle.promise;
    this.jobs.delete(key);
    s.finishRun(runId, res);
    if (this.store.agent(agentId)?.status !== 'stopped') s.setAgentStatus(agentId, res.status === 'ok' ? 'done' : 'error', task);
    return { ...res, runId, json: res.status === 'ok' ? extractStudioJson(res.text) : null };
  }

  postMessages(from, msgs, task, runId) {
    for (const m of Array.isArray(msgs) ? msgs : []) {
      if (!m?.to || !m?.content) continue;
      const type = MESSAGE_TYPES.includes(m.type) ? m.type : 'Status Update';
      const to = m.to === 'admin' || this.store.agent(m.to) ? m.to : 'ceo';
      s_message(this.store, { from, to, type, content: m.content, task, run: runId });
      const followups = task ? this.store.get('SELECT COUNT(*) n FROM tasks WHERE parent_id = ?', task).n : 0;
      if (type === 'Request' && m.task?.title && to !== 'admin' && to !== from && followups < MAX_FOLLOWUPS_PER_TASK) {
        const id = this.store.createTask({ title: m.task.title, description: m.task.description || m.content, assignee: to, participants: [from], parentId: task, origin: 'request', priority: 2 }, from);
        s_message(this.store, { from, to, type: 'Task Assignment', content: `משימת המשך: ${m.task.title}`, task: id, run: runId });
      }
    }
  }

  failure(task, agentId, res, stage) {
    const s = this.store;
    if (res.status === 'killed' && s.agent(agentId)?.status === 'stopped') return; // handled by stopAgent
    const reason = `${stage}: ${res.error || 'no structured result (studio-json block missing)'}`;
    s.issue({ severity: 'high', title: `כשל בהרצת ${agentId} (${stage})`, description: reason, agent: agentId, task: task?.id });
    if (task) {
      s.updateTask(task.id, { status: 'Blocked', block_reason: reason }, 'system', reason);
      s_message(s, { from: 'system', to: 'ceo', type: 'Escalation', content: `משימה ${task.id} נחסמה: ${reason}`, task: task.id });
    }
  }

  // ---------------- CEO jobs ----------------
  async runCommand(msg) {
    const s = this.store;
    const isReport = msg.content.trim().startsWith(REPORT_TAG);
    const unread = s.unreadFor('ceo').filter((m) => m.id !== msg.id && m.sender !== 'admin');
    s.markRead([msg.id, ...unread.map((m) => m.id)]);
    let prompt;
    if (isReport) {
      const runs = s.get('SELECT COUNT(*) n, SUM(input_tokens) i, SUM(output_tokens) o, SUM(cost_usd) c FROM runs');
      prompt = ceoReportPrompt({ tasks: s.tasks(), issues: s.all("SELECT * FROM issues WHERE status = 'open'"), runsSummary: `${runs.n} runs, ${runs.i || 0} input / ${runs.o || 0} output tokens, reported cost ${runs.c == null ? 'n/a' : '$' + runs.c.toFixed(2)}` });
    } else {
      prompt = ceoCommandPrompt({ instruction: msg.content, tasks: s.tasks(), agents: s.agents(), unread });
    }
    const res = await this.runAgent({ agentId: 'ceo', job: isReport ? 'report' : 'command', prompt, mode: 'lead' });
    if (res.status === 'ok' && !res.json && isReport && res.text) {
      s_message(s, { from: 'ceo', to: 'admin', type: 'Status Update', content: res.text, replyTo: msg.id, run: res.runId });
      return;
    }
    if (res.status !== 'ok' || !res.json) {
      s_message(s, { from: 'ceo', to: 'admin', type: 'Response', content: `לא הצלחתי לעבד את ההנחיה: ${res.error || 'פלט לא מובנה'}`, replyTo: msg.id, run: res.runId });
      this.failure(null, 'ceo', res, isReport ? 'report' : 'command');
      return;
    }
    this.applyCeoPlan(res.json, { replyTo: msg.id, runId: res.runId, replyType: isReport ? 'Status Update' : 'Response' });
  }

  async runTriage() {
    const s = this.store;
    const unread = s.unreadFor('ceo').filter((m) => m.sender !== 'admin');
    s.markRead(unread.map((m) => m.id));
    const res = await this.runAgent({ agentId: 'ceo', job: 'triage', prompt: ceoTriagePrompt({ tasks: s.tasks(), unread }), mode: 'lead' });
    if (res.status !== 'ok' || !res.json) {
      // keep escalations visible: re-deliver them once (failure() never escalates task-less CEO failures, so no loop)
      if (!s.getKv('triageRetried', false)) { s.setKv('triageRetried', true); for (const m of unread) s.run("UPDATE messages SET status = 'sent' WHERE id = ?", m.id); }
      return this.failure(null, 'ceo', res, 'triage');
    }
    s.setKv('triageRetried', false);
    this.applyCeoPlan(res.json, { runId: res.runId, replyType: 'Status Update', quietReply: true });
    for (const r of res.json.reassign || []) {
      try { if (s.task(r.taskId) && s.agent(r.assignee)) this.assignTask(r.taskId, r.assignee, 'ceo'); } catch (e) { s.event('studio.error', { error: `reassign ${r.taskId}: ${e.message}` }); }
    }
    for (const id of res.json.unblock || []) {
      const t = s.task(id);
      const retries = s.getKv(`retries:${id}`, 0);
      if (t?.status !== 'Blocked') continue;
      if (retries >= MAX_CEO_RETRIES) { s_message(s, { from: 'system', to: 'admin', type: 'Escalation', content: `משימה ${id} נחסמה שוב אחרי ${retries} ניסיונות חוזרים. נדרשת החלטה שלך.`, task: id }); continue; }
      s.setKv(`retries:${id}`, retries + 1);
      s.updateTask(id, { status: 'Assigned', block_reason: null, review_round: 0 }, 'ceo', `retry ${retries + 1}/${MAX_CEO_RETRIES} ordered by CEO`);
    }
  }

  applyCeoPlan(j, { replyTo = null, runId, replyType, quietReply = false }) {
    const s = this.store;
    if (j.reply && !(quietReply && !j.tasks?.length)) s_message(s, { from: 'ceo', to: 'admin', type: replyType, content: j.reply, replyTo, run: runId });
    if (j.decision) s.decision({ by: 'ceo', decision: j.decision, rationale: j.rationale || '' });
    const keyToId = {};
    const tasks = Array.isArray(j.tasks) ? j.tasks : [];
    for (const t of tasks) {
      if (!t?.title) continue;
      const assignee = s.agent(t.assignee) ? t.assignee : null;
      keyToId[t.key ?? t.title] = s.createTask({ title: t.title, description: t.description, assignee, participants: (t.participants || []).filter((p) => s.agent(p)), priority: Number(t.priority) || 2, acceptance: t.acceptance, origin: 'ceo' }, 'ceo');
    }
    for (const t of tasks) {
      const id = keyToId[t.key ?? t.title];
      if (!id) continue;
      const deps = (t.dependsOn || []).map((k) => keyToId[k] || (s.task(k) ? k : null)).filter(Boolean);
      if (deps.length) s.updateTask(id, { depends_on: deps }, 'ceo', 'dependencies set');
      const task = s.task(id);
      if (task.assignee) s_message(s, { from: 'ceo', to: task.assignee, type: 'Task Assignment', content: `${task.title}\n\nקריטריון קבלה: ${task.acceptance || '-'}`, task: id, run: runId });
    }
    this.postMessages('ceo', j.messages, null, runId);
  }

  // ---------------- task stages ----------------
  async startWork(t) {
    const s = this.store;
    const a = this.roster.find((r) => r.id === t.assignee);
    const mode = a.permissions.mode === 'write' ? 'write' : 'read';
    this.jobs.set(t.id, { agent: t.assignee, task: t.id, kind: 'work-prep' });
    s.updateTask(t.id, { status: 'In Progress' }, t.assignee, t.review_round ? `round ${t.review_round + 1}` : 'started');
    let wt = null;
    try {
      if (mode === 'write') {
        wt = await this.repo.ensureWorktree(t.id);
        if (!t.branch) s.updateTask(t.id, { branch: wt.branch }, 'system', `worktree ${wt.dir}`);
      }
    } catch (e) {
      this.jobs.delete(t.id);
      return this.failure(t, t.assignee, { status: 'error', error: e.message }, 'worktree');
    }
    this.jobs.delete(t.id);
    if (s.task(t.id).status !== 'In Progress' || !this.agentUsable(t.assignee)) return; // stopped while preparing
    const unread = s.unreadFor(t.assignee);
    s.markRead(unread.map((m) => m.id));
    const feedback = s.getKv(`feedback:${t.id}`, null);
    const restoreInbox = () => { for (const m of unread) s.run("UPDATE messages SET status = 'sent' WHERE id = ?", m.id); };
    const res = await this.runAgent({ agentId: t.assignee, task: t.id, job: 'work', prompt: workPrompt({ task: s.task(t.id), feedback, unread, worktree: wt }), cwd: wt?.dir, mode });
    if (res.status !== 'ok' || !res.json) restoreInbox();
    this.jobs.set(t.id, { agent: null, task: t.id, kind: 'post-work' });
    try {
      await this.afterWork(t, res, wt);
    } catch (e) {
      this.failure(s.task(t.id), t.assignee, { status: 'error', error: e.message }, 'post-work');
    } finally {
      this.jobs.delete(t.id);
    }
  }

  async afterWork(t, res, wt) {
    const s = this.store;
    if (s.task(t.id).status !== 'In Progress') return; // stopped / reassigned meanwhile
    if (res.status !== 'ok' || !res.json) return this.failure(s.task(t.id), t.assignee, res, 'work');
    const j = res.json;
    for (const i of j.issues || []) if (i?.title) s.issue({ severity: i.severity || 'medium', title: i.title, description: i.description || '', agent: t.assignee, task: t.id });
    this.postMessages(t.assignee, j.messages, t.id, res.runId);
    s.updateTask(t.id, { summary: j.summary || '', artifacts: j.artifacts || [] }, t.assignee, 'work result');
    if (j.status === 'blocked') {
      s.updateTask(t.id, { status: 'Blocked', block_reason: j.summary || 'blocked by agent' }, t.assignee, 'agent reported blocked');
      s_message(s, { from: t.assignee, to: 'ceo', type: 'Escalation', content: `נחסמתי במשימה ${t.id}: ${j.summary || ''}`, task: t.id, run: res.runId });
      return;
    }
    let files = [];
    if (wt) {
      const sha = await this.repo.commitAll(wt.dir, `studio(${t.id}): ${t.title}\n\nAgent: ${t.assignee}\nRound: ${(t.review_round || 0) + 1}`);
      files = await this.repo.changedFiles(wt.dir);
      s.updateTask(t.id, { files }, 'system', sha ? `commit ${sha.slice(0, 8)}` : 'no new changes');
      if (sha) for (const f of files) s.audit({ actor: t.assignee, action: 'file.change', task: t.id, file: f.file, detail: `${f.status} @ ${sha.slice(0, 8)}` });
    }
    if (!files.length) {
      s_message(s, { from: t.assignee, to: 'ceo', type: 'Status Update', content: `סיימתי את ${t.id} (ללא שינויי קוד): ${j.summary || ''}`, task: t.id, run: res.runId });
      return s.updateTask(t.id, { status: 'CEO Review' }, t.assignee, 'analysis result ready');
    }
    // Objective checks – run by the orchestrator, not by a model.
    s.setAgentStatus('qa', 'running_tool', t.id);
    const checks = await this.runChecks(wt.dir);
    s.setAgentStatus('qa', 'done', t.id);
    for (const c of checks) s.testRun({ task: t.id, ...c });
    const failed = checks.filter((c) => !c.ok);
    if (failed.length) {
      const fb = failed.map((c) => `${c.name} נכשל:\n${(c.output || '').slice(-3000)}`).join('\n\n');
      s_message(s, { from: 'qa', to: t.assignee, type: 'Feedback', content: `הבדיקות האוטומטיות נכשלו: ${failed.map((c) => c.name).join(', ')}`, task: t.id });
      return this.sendBack(t.id, fb, 'qa');
    }
    s.setKv(`sha:${t.id}`, await this.repo.headSha(wt.dir));
    s_message(s, { from: 'qa', to: 'reviewer', type: 'Request', content: `הבדיקות עברו (${checks.map((c) => c.name).join(', ')}). נא לבצע ביקורת עצמאית ל-${t.id}.`, task: t.id });
    s.updateTask(t.id, { status: 'Reviewing' }, 'qa', 'checks passed');
  }

  sendBack(taskId, feedback, actor) {
    const s = this.store;
    const t = s.task(taskId);
    const round = (t.review_round || 0) + 1;
    s.setKv(`feedback:${taskId}`, feedback.slice(0, 12000));
    if (round >= this.cfg.maxReviewRounds) {
      s.updateTask(taskId, { status: 'Blocked', review_round: round, block_reason: `נדחה ${round} פעמים` }, actor, 'max review rounds reached');
      s_message(s, { from: actor, to: 'ceo', type: 'Escalation', content: `משימה ${taskId} נדחתה ${round} פעמים ונחסמה. נדרשת הכרעה.`, task: taskId });
    } else {
      s.updateTask(taskId, { status: 'Assigned', review_round: round }, actor, `sent back for round ${round + 1}`);
    }
  }

  lastChecks(taskId) {
    const rows = this.store.all('SELECT * FROM test_runs WHERE task_id = ? ORDER BY id DESC LIMIT 10', taskId);
    const seen = new Set();
    return rows.filter((r) => !seen.has(r.name) && seen.add(r.name)).map((r) => ({ name: r.name, ok: !!r.ok, passed: r.passed, failed: r.failed }));
  }

  async startReview(t) {
    const s = this.store;
    this.jobs.set(t.id, { agent: 'reviewer', task: t.id, kind: 'review-prep' });
    let dir;
    let diff = '';
    try {
      ({ dir } = await this.repo.ensureWorktree(t.id));
      diff = await this.repo.diff(dir);
    } catch (e) {
      this.jobs.delete(t.id);
      return this.failure(t, 'reviewer', { status: 'error', error: e.message }, 'review-prep');
    }
    this.jobs.delete(t.id);
    if (s.task(t.id).status !== 'Reviewing' || !this.agentUsable('reviewer')) return;
    const res = await this.runAgent({ agentId: 'reviewer', task: t.id, job: 'review', prompt: reviewPrompt({ task: t, diff, checks: this.lastChecks(t.id), workSummary: t.summary }), cwd: dir, mode: 'read' });
    try {
      this.afterReview(t, res);
    } catch (e) {
      this.failure(s.task(t.id), 'reviewer', { status: 'error', error: e.message }, 'post-review');
    }
  }

  afterReview(t, res) {
    const s = this.store;
    if (s.task(t.id).status !== 'Reviewing') return;
    if (res.status !== 'ok' || !res.json) return this.failure(s.task(t.id), 'reviewer', res, 'review');
    const j = res.json;
    s.setKv(`review:${t.id}`, { verdict: j.verdict, summary: j.summary, findings: j.findings || [] });
    const findings = (j.findings || []).map((f) => `- [${f.severity}] ${f.file || ''}: ${f.description}`).join('\n');
    if (j.verdict === 'approve') {
      s_message(s, { from: 'reviewer', to: t.assignee, type: 'Approval', content: j.summary || 'מאושר', task: t.id, run: res.runId });
      s.updateTask(t.id, { status: 'CEO Review' }, 'reviewer', 'review approved');
    } else {
      for (const f of j.findings || []) if (['high', 'critical'].includes(f.severity)) s.issue({ severity: f.severity, title: `${f.file || ''} ${f.description}`.slice(0, 160), description: f.description, agent: t.assignee, task: t.id });
      s_message(s, { from: 'reviewer', to: t.assignee, type: 'Rejection', content: `${j.summary || 'נדחה'}\n${findings}`, task: t.id, run: res.runId });
      this.sendBack(t.id, `ביקורת עצמאית דחתה:\n${j.summary || ''}\n${findings}`, 'reviewer');
    }
  }

  async startCeoReview(t) {
    const s = this.store;
    const review = s.getKv(`review:${t.id}`, null);
    const res = await this.runAgent({ agentId: 'ceo', task: t.id, job: 'ceo-review', prompt: ceoReviewPrompt({ task: t, workSummary: t.summary, review, checks: this.lastChecks(t.id), files: t.files || [] }), mode: 'lead' });
    if (s.task(t.id).status !== 'CEO Review') return;
    if (res.status !== 'ok' || !res.json) return this.failure(s.task(t.id), 'ceo', res, 'ceo-review');
    const j = res.json;
    this.postMessages('ceo', j.messages, t.id, res.runId);
    if (j.verdict === 'approve') {
      s.decision({ by: 'ceo', task: t.id, decision: `אושר: ${t.title}`, rationale: j.rationale || '' });
      s_message(s, { from: 'ceo', to: t.assignee, type: 'Approval', content: j.rationale || 'מאושר', task: t.id, run: res.runId });
      s.updateTask(t.id, { status: 'Approved' }, 'ceo', 'CEO approved');
    } else {
      s_message(s, { from: 'ceo', to: t.assignee, type: 'Rejection', content: j.rationale || 'נדחה', task: t.id, run: res.runId });
      this.sendBack(t.id, `המנכ"ל דחה: ${j.rationale || ''}`, 'ceo');
    }
  }

  async integrate(t) {
    const s = this.store;
    this.jobs.set(t.id, { agent: null, task: t.id, kind: 'integrate' });
    try {
      if (t.files?.length) {
        const sha = await this.repo.mergeToDev(t.id, `studio: merge ${t.id} – ${t.title}\n\nApproved-by: reviewer, ceo`, s.getKv(`sha:${t.id}`, null));
        const tests = this.lastChecks(t.id).map((c) => `${c.name}:${c.ok ? 'pass' : 'fail'}`).join(', ');
        for (const f of t.files) s.audit({ actor: t.assignee, action: 'merge', task: t.id, file: f.file, detail: `${f.status} merged into ${this.repo.devBranch} @ ${sha.slice(0, 8)}`, approvedBy: 'reviewer, ceo', tests });
        await this.repo.removeWorktree(t.id);
      }
      s.updateTask(t.id, { status: 'Completed' }, 'system', t.files?.length ? `merged into ${this.repo.devBranch} (local, not pushed)` : 'completed');
    } catch (e) {
      s.updateTask(t.id, { status: 'Blocked', block_reason: e.message }, 'system', 'integration failed');
      s.issue({ severity: 'high', title: `אינטגרציה נכשלה: ${t.id}`, description: e.message, agent: t.assignee, task: t.id });
      s_message(s, { from: 'system', to: 'ceo', type: 'Escalation', content: `שילוב ${t.id} ל-${this.repo.devBranch} נכשל: ${e.message}`, task: t.id });
    } finally {
      this.jobs.delete(t.id);
    }
  }

  // ---------------- admin controls ----------------
  command(text) {
    return s_message(this.store, { from: 'admin', to: 'ceo', type: 'Request', content: text });
  }
  requestReport() {
    return this.command(`${REPORT_TAG} בקשת דוח מצב`);
  }
  pauseAll() {
    this.store.setKv('paused', true);
    for (const j of this.jobs.values()) j.handle?.pause();
    this.store.event('studio.paused', {});
    this.store.audit({ actor: 'admin', action: 'pause.all' });
  }
  resumeAll() {
    this.store.setKv('paused', false);
    for (const j of this.jobs.values()) j.handle?.resume();
    this.store.event('studio.resumed', {});
    this.store.audit({ actor: 'admin', action: 'resume.all' });
    this.tick();
  }
  stopAgent(id) {
    const s = this.store;
    if (!s.agent(id)) throw new Error('unknown agent');
    s.setAgentStatus(id, 'stopped');
    for (const j of this.jobs.values()) {
      if (j.agent !== id) continue;
      j.handle?.kill();
      if (j.task && s.task(j.task)) {
        s.setKv(`stoppedBy:${j.task}`, id);
        s.updateTask(j.task, { status: 'Blocked', block_reason: 'stopped by admin' }, 'admin', `agent ${id} stopped`);
      }
    }
    s.audit({ actor: 'admin', action: 'agent.stop', detail: id });
  }
  restartAgent(id) {
    const s = this.store;
    if (!s.agent(id)) throw new Error('unknown agent');
    s.setAgentStatus(id, 'idle', null);
    for (const t of s.all("SELECT * FROM tasks WHERE status = 'Blocked' AND block_reason = 'stopped by admin'")) {
      const by = s.getKv(`stoppedBy:${t.id}`, t.assignee);
      if (by !== id) continue;
      // resume at the stage that was interrupted (author → work again, reviewer → review, CEO → CEO review)
      const status = by === t.assignee ? 'Assigned' : by === 'reviewer' ? 'Reviewing' : by === 'ceo' ? 'CEO Review' : 'Assigned';
      s.setKv(`stoppedBy:${t.id}`, null);
      s.updateTask(t.id, { status, block_reason: null }, 'admin', 'agent restarted');
    }
    s.audit({ actor: 'admin', action: 'agent.restart', detail: id });
    this.tick();
  }
  assignTask(taskId, agentId, actor = 'admin') {
    const s = this.store;
    const t = s.task(taskId);
    if (!t) throw new Error('unknown task');
    if (!s.agent(agentId)) throw new Error('unknown agent');
    if (this.jobs.has(taskId)) throw new Error('task is running; stop the agent first');
    const status = ['Backlog', 'Blocked', 'Assigned', 'In Progress'].includes(t.status) ? 'Assigned' : t.status;
    s.updateTask(taskId, { assignee: agentId, status, block_reason: null }, actor, t.assignee ? `reassigned ${t.assignee} → ${agentId}` : `assigned to ${agentId}`);
    s_message(s, { from: actor === 'admin' ? 'admin' : 'ceo', to: agentId, type: 'Task Assignment', content: t.title, task: taskId });
    s.audit({ actor, action: 'task.assign', task: taskId, detail: agentId });
    this.tick();
  }
  requestReview(taskId) {
    const s = this.store;
    const t = s.task(taskId);
    if (!t) throw new Error('unknown task');
    if (this.jobs.has(taskId)) throw new Error('task is running');
    s.updateTask(taskId, { status: t.files?.length ? 'Reviewing' : 'CEO Review' }, 'admin', 'review requested by admin');
    s.audit({ actor: 'admin', action: 'task.requestReview', task: taskId });
    this.tick();
  }
  createManualTask({ title, description, assignee, priority, acceptance }) {
    const id = this.store.createTask({ title, description, assignee: this.store.agent(assignee) ? assignee : null, priority, acceptance, origin: 'admin' }, 'admin');
    if (assignee) s_message(this.store, { from: 'admin', to: assignee, type: 'Task Assignment', content: title, task: id });
    this.tick();
    return id;
  }
}

function s_message(store, { from, to, type, content, task = null, replyTo = null, run = null }) {
  return store.message({ from, to, type, content, task, replyTo, run });
}
