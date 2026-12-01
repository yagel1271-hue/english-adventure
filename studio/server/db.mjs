// Durable store for the studio (node:sqlite, WAL). Every state change is also written as an event and
// broadcast on the bus, so the dashboard only ever shows things that really happened.
import { DatabaseSync } from 'node:sqlite';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY, name TEXT, role TEXT, responsibility TEXT, model TEXT, permissions TEXT,
  status TEXT NOT NULL DEFAULT 'idle', current_task TEXT, status_since INTEGER, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT, assignee TEXT, participants TEXT DEFAULT '[]',
  priority INTEGER DEFAULT 2, status TEXT NOT NULL, depends_on TEXT DEFAULT '[]', acceptance TEXT,
  artifacts TEXT DEFAULT '[]', files TEXT DEFAULT '[]', branch TEXT, parent_id TEXT, origin TEXT,
  review_round INTEGER DEFAULT 0, summary TEXT, block_reason TEXT,
  created_by TEXT, created_at INTEGER, started_at INTEGER, updated_at INTEGER, completed_at INTEGER);
CREATE TABLE IF NOT EXISTS task_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id TEXT, at INTEGER, actor TEXT, from_status TEXT, to_status TEXT, note TEXT);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY, at INTEGER, sender TEXT, recipient TEXT, task_id TEXT, type TEXT, content TEXT,
  status TEXT DEFAULT 'sent', reply_to TEXT, run_id TEXT);
CREATE INDEX IF NOT EXISTS messages_task ON messages(task_id);
CREATE INDEX IF NOT EXISTS messages_rcpt ON messages(recipient, status);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, agent TEXT, task_id TEXT, run_id TEXT, data TEXT);
CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, agent TEXT, task_id TEXT, job TEXT, provider TEXT, model TEXT, session_id TEXT,
  started_at INTEGER, ended_at INTEGER, status TEXT, input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0,
  cache_read_tokens INTEGER DEFAULT 0, cache_write_tokens INTEGER DEFAULT 0, cost_usd REAL, cost_source TEXT,
  num_turns INTEGER, tool_calls INTEGER DEFAULT 0, error TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, actor TEXT, action TEXT, task_id TEXT, file TEXT,
  detail TEXT, approved_by TEXT, tests TEXT);
CREATE TABLE IF NOT EXISTS issues (
  id TEXT PRIMARY KEY, at INTEGER, severity TEXT, title TEXT, description TEXT, agent TEXT, task_id TEXT,
  status TEXT DEFAULT 'open', fix_result TEXT, verification TEXT, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, by TEXT, task_id TEXT, decision TEXT, rationale TEXT);
CREATE TABLE IF NOT EXISTS test_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, task_id TEXT, name TEXT, command TEXT, ok INTEGER,
  passed INTEGER, failed INTEGER, duration_ms INTEGER, output TEXT);
CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created_at INTEGER, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
`;

export const TASK_STATUSES = ['Backlog', 'Assigned', 'In Progress', 'Reviewing', 'CEO Review', 'Approved', 'Completed', 'Blocked'];
export const MESSAGE_TYPES = ['Task Assignment', 'Request', 'Response', 'Review', 'Feedback', 'Disagreement', 'Approval', 'Rejection', 'Escalation', 'Status Update'];
export const AGENT_STATUSES = ['idle', 'waiting', 'active', 'running_tool', 'done', 'stopped', 'error'];

const JSON_COLS = { participants: 1, depends_on: 1, artifacts: 1, files: 1, permissions: 1, data: 1 };

function parseRow(row) {
  if (!row) return row;
  const out = { ...row };
  for (const k of Object.keys(out)) {
    if (JSON_COLS[k] && typeof out[k] === 'string') {
      try {
        out[k] = JSON.parse(out[k]);
      } catch {
        /* keep raw */
      }
    }
  }
  return out;
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

export class Store {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
    this.bus = new EventEmitter();
    this.bus.setMaxListeners(200);
    this.clock = () => Date.now();
  }
  close() {
    this.db.close();
  }
  all(sql, ...p) {
    return this.db.prepare(sql).all(...p).map(parseRow);
  }
  get(sql, ...p) {
    return parseRow(this.db.prepare(sql).get(...p));
  }
  run(sql, ...p) {
    return this.db.prepare(sql).run(...p);
  }
  tx(fn) {
    this.db.exec('BEGIN');
    try {
      const r = fn();
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  // ---------- events ----------
  event(kind, { agent = null, task = null, run = null, ...data } = {}) {
    const at = this.clock();
    const r = this.run('INSERT INTO events (at, kind, agent, task_id, run_id, data) VALUES (?,?,?,?,?,?)', at, kind, agent, task, run, JSON.stringify(data));
    const ev = { id: Number(r.lastInsertRowid), at, kind, agent, task_id: task, run_id: run, data };
    this.bus.emit('event', ev);
    return ev;
  }
  eventsSince(id, limit = 500) {
    return this.all('SELECT * FROM events WHERE id > ? ORDER BY id LIMIT ?', id, limit);
  }

  // ---------- kv ----------
  getKv(key, def = null) {
    const r = this.get('SELECT value FROM kv WHERE key = ?', key);
    return r ? JSON.parse(r.value) : def;
  }
  setKv(key, value) {
    this.run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
  }

  // ---------- agents ----------
  upsertAgent(a) {
    const now = this.clock();
    this.run(
      `INSERT INTO agents (id, name, role, responsibility, model, permissions, status, status_since, updated_at)
       VALUES (?,?,?,?,?,?, 'idle', ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, role=excluded.role, responsibility=excluded.responsibility,
         model=excluded.model, permissions=excluded.permissions, updated_at=excluded.updated_at`,
      a.id, a.name, a.role, a.responsibility, a.model, JSON.stringify(a.permissions), now, now,
    );
  }
  agent(id) {
    return this.get('SELECT * FROM agents WHERE id = ?', id);
  }
  agents() {
    return this.all('SELECT * FROM agents ORDER BY rowid');
  }
  setAgentStatus(id, status, currentTask) {
    const prev = this.agent(id);
    if (!prev) return;
    const task = currentTask === undefined ? prev.current_task : currentTask;
    if (prev.status === status && prev.current_task === task) return;
    const now = this.clock();
    this.run('UPDATE agents SET status = ?, current_task = ?, status_since = ?, updated_at = ? WHERE id = ?', status, task, now, now, id);
    this.event('agent.status', { agent: id, task, status, prev: prev.status });
  }

  // ---------- tasks ----------
  createTask(t, actor) {
    const now = this.clock();
    const id = t.id || newId('T');
    const status = t.status || (t.assignee ? 'Assigned' : 'Backlog');
    this.run(
      `INSERT INTO tasks (id, title, description, assignee, participants, priority, status, depends_on, acceptance,
        parent_id, origin, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, t.title, t.description || '', t.assignee || null, JSON.stringify(t.participants || []), t.priority ?? 2, status,
      JSON.stringify(t.dependsOn || []), t.acceptance || '', t.parentId || null, t.origin || null, actor, now, now,
    );
    this.run('INSERT INTO task_history (task_id, at, actor, from_status, to_status, note) VALUES (?,?,?,?,?,?)', id, now, actor, null, status, 'created');
    this.event('task.created', { task: id, agent: t.assignee || null, title: t.title, status, by: actor });
    this.audit({ actor, action: 'task.create', task: id, detail: t.title });
    return id;
  }
  task(id) {
    return this.get('SELECT * FROM tasks WHERE id = ?', id);
  }
  tasks() {
    return this.all('SELECT * FROM tasks ORDER BY priority, created_at');
  }
  updateTask(id, patch, actor = 'system', note = '') {
    const prev = this.task(id);
    if (!prev) throw new Error(`no task ${id}`);
    const now = this.clock();
    const cols = [];
    const vals = [];
    for (const [k, v] of Object.entries(patch)) {
      cols.push(`${k} = ?`);
      vals.push(JSON_COLS[k] ? JSON.stringify(v) : v);
    }
    cols.push('updated_at = ?');
    vals.push(now);
    if (patch.status === 'In Progress' && !prev.started_at) {
      cols.push('started_at = ?');
      vals.push(now);
    }
    if (patch.status === 'Completed') {
      cols.push('completed_at = ?');
      vals.push(now);
    }
    this.run(`UPDATE tasks SET ${cols.join(', ')} WHERE id = ?`, ...vals, id);
    if (patch.status && patch.status !== prev.status) {
      this.run('INSERT INTO task_history (task_id, at, actor, from_status, to_status, note) VALUES (?,?,?,?,?,?)', id, now, actor, prev.status, patch.status, note);
      this.event('task.status', { task: id, agent: patch.assignee ?? prev.assignee, from: prev.status, to: patch.status, by: actor, note });
    } else {
      this.event('task.updated', { task: id, by: actor, fields: Object.keys(patch), note });
    }
    return this.task(id);
  }
  taskHistory(id) {
    return this.all('SELECT * FROM task_history WHERE task_id = ? ORDER BY id', id);
  }

  // ---------- messages ----------
  message({ from, to, type, content, task = null, replyTo = null, run = null }) {
    if (!MESSAGE_TYPES.includes(type)) type = 'Status Update';
    const id = newId('M');
    const at = this.clock();
    this.run('INSERT INTO messages (id, at, sender, recipient, task_id, type, content, status, reply_to, run_id) VALUES (?,?,?,?,?,?,?,?,?,?)',
      id, at, from, to, task, type, String(content ?? ''), 'sent', replyTo, run);
    this.event('message', { agent: from, task, run, id, from, to, type, content: String(content ?? '').slice(0, 4000), replyTo });
    return id;
  }
  unreadFor(agentId) {
    return this.all("SELECT * FROM messages WHERE recipient = ? AND status = 'sent' ORDER BY at", agentId);
  }
  markRead(ids) {
    for (const id of ids) this.run("UPDATE messages SET status = 'read' WHERE id = ?", id);
  }
  messages({ agent, task, q, type, limit = 300, before } = {}) {
    const where = [];
    const p = [];
    if (agent) { where.push('(sender = ? OR recipient = ?)'); p.push(agent, agent); }
    if (task) { where.push('task_id = ?'); p.push(task); }
    if (type) { where.push('type = ?'); p.push(type); }
    if (q) { where.push('content LIKE ?'); p.push(`%${q}%`); }
    if (before) { where.push('at < ?'); p.push(Number(before)); }
    const sql = `SELECT * FROM messages ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY at DESC LIMIT ?`;
    return this.all(sql, ...p, Math.min(Number(limit) || 300, 2000)).reverse();
  }

  // ---------- runs ----------
  startRun({ agent, task, job, provider, model }) {
    const id = newId('R');
    this.run('INSERT INTO runs (id, agent, task_id, job, provider, model, started_at, status) VALUES (?,?,?,?,?,?,?,?)', id, agent, task, job, provider, model, this.clock(), 'running');
    this.event('run.started', { agent, task, run: id, job, provider, model });
    return id;
  }
  finishRun(id, r) {
    const now = this.clock();
    this.run(
      `UPDATE runs SET ended_at=?, status=?, session_id=?, input_tokens=?, output_tokens=?, cache_read_tokens=?, cache_write_tokens=?,
        cost_usd=?, cost_source=?, num_turns=?, tool_calls=?, error=?, result=? WHERE id = ?`,
      now, r.status, r.sessionId ?? null, r.usage?.input ?? 0, r.usage?.output ?? 0, r.usage?.cacheRead ?? 0, r.usage?.cacheWrite ?? 0,
      r.costUsd ?? null, r.costSource ?? null, r.numTurns ?? null, r.toolCalls ?? 0, r.error ?? null, (r.text || '').slice(0, 20000), id,
    );
    const run = this.get('SELECT * FROM runs WHERE id = ?', id);
    this.event('run.finished', { agent: run.agent, task: run.task_id, run: id, status: r.status, usage: r.usage, costUsd: r.costUsd ?? null, error: r.error ?? null });
    return run;
  }

  // ---------- audit / issues / decisions / tests ----------
  audit({ actor, action, task = null, file = null, detail = '', approvedBy = null, tests = null }) {
    this.run('INSERT INTO audit (at, actor, action, task_id, file, detail, approved_by, tests) VALUES (?,?,?,?,?,?,?,?)',
      this.clock(), actor, action, task, file, detail, approvedBy, tests);
  }
  issue({ severity = 'medium', title, description = '', agent = null, task = null }) {
    const id = newId('BUG');
    const now = this.clock();
    this.run('INSERT INTO issues (id, at, severity, title, description, agent, task_id, status, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', id, now, severity, title, description, agent, task, 'open', now);
    this.event('issue.opened', { agent, task, id, severity, title });
    return id;
  }
  /** Issues can only be closed with a verification record (rule: no closing without verification). */
  closeIssue(id, { fixResult, verification }) {
    if (!verification) throw new Error('cannot close an issue without verification');
    this.run("UPDATE issues SET status = 'verified', fix_result = ?, verification = ?, updated_at = ? WHERE id = ?", fixResult, verification, this.clock(), id);
    this.event('issue.closed', { id, verification });
  }
  decision({ by, task = null, decision, rationale = '' }) {
    this.run('INSERT INTO decisions (at, by, task_id, decision, rationale) VALUES (?,?,?,?,?)', this.clock(), by, task, decision, rationale);
    this.event('decision', { agent: by, task, decision, rationale });
  }
  testRun({ task, name, command, ok, passed, failed, durationMs, output }) {
    this.run('INSERT INTO test_runs (at, task_id, name, command, ok, passed, failed, duration_ms, output) VALUES (?,?,?,?,?,?,?,?,?)',
      this.clock(), task, name, command, ok ? 1 : 0, passed, failed, durationMs, (output || '').slice(-8000));
    this.event('test.run', { task, name, ok, passed, failed, durationMs });
  }
}
