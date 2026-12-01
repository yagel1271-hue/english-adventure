// HTTP API + SSE + static dashboard. Admin-only: every /api route except /api/login requires a session cookie
// or a Bearer admin token. POSTs also require the X-Studio header (blocks cross-site form posts).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { STUDIO_DIR } from './config.mjs';
import { TASK_STATUSES } from './db.mjs';

const DASH = path.join(STUDIO_DIR, 'dashboard');
const SESSION_TTL_MS = 14 * 24 * 3600 * 1000;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
};

export function loadOrCreateAdminToken(cfg) {
  if (cfg.adminToken) return cfg.adminToken;
  const f = path.join(cfg.dataDir, 'admin-token');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8').trim();
  const t = crypto.randomBytes(24).toString('base64url');
  fs.writeFileSync(f, t + '\n', { mode: 0o600 });
  return t;
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function send(res, code, body, headers = {}) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...headers });
  res.end(data);
}

function readBody(req, limit = 256 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('body too large'), { code: 413 })); req.destroy(); }
      else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('invalid JSON'), { code: 400 })); }
    });
  });
}

function cookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));
}

export function createServer({ cfg, store, orch, repo, token }) {
  const attempts = new Map();

  function authed(req) {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ') && safeEqual(h.slice(7), token)) return true;
    const sid = cookies(req).studio_sid;
    if (!sid) return false;
    const row = store.get('SELECT * FROM sessions WHERE id = ?', sid);
    if (!row) return false;
    if (Date.now() - row.created_at > SESSION_TTL_MS) { store.run('DELETE FROM sessions WHERE id = ?', sid); return false; }
    store.run('UPDATE sessions SET last_seen = ? WHERE id = ?', Date.now(), sid);
    return true;
  }

  function snapshot() {
    const tasks = store.tasks();
    const agents = store.agents().map((a) => {
      const mine = tasks.filter((t) => t.assignee === a.id);
      const done = mine.filter((t) => t.status === 'Completed').length;
      const lastMsg = store.get('SELECT * FROM messages WHERE sender = ? ORDER BY at DESC LIMIT 1', a.id);
      const lastArt = mine.filter((t) => t.artifacts?.length || t.files?.length).sort((x, y) => y.updated_at - x.updated_at)[0];
      const busySec = store.get("SELECT COALESCE(SUM(COALESCE(ended_at, ?) - started_at), 0) ms FROM runs WHERE agent = ?", Date.now(), a.id).ms / 1000;
      return {
        ...a,
        tasksTotal: mine.length,
        tasksCompleted: done,
        progress: mine.length ? Math.round((done / mine.length) * 100) : null,
        openIssues: store.get("SELECT COUNT(*) n FROM issues WHERE agent = ? AND status = 'open'", a.id).n,
        lastMessage: lastMsg ? { at: lastMsg.at, type: lastMsg.type, to: lastMsg.recipient, content: lastMsg.content.slice(0, 300) } : null,
        lastArtifact: lastArt ? { task: lastArt.id, items: [...(lastArt.files || []).map((f) => f.file), ...(lastArt.artifacts || [])].slice(0, 5) } : null,
        activeSeconds: Math.round(busySec),
      };
    });
    const by = (s) => tasks.filter((t) => t.status === s).length;
    const counted = tasks.length;
    return {
      now: Date.now(),
      paused: !!store.getKv('paused', false),
      provider: store.getKv('provider', null),
      providerError: store.getKv('providerError', null),
      lastEventId: store.get('SELECT COALESCE(MAX(id), 0) id FROM events').id,
      agents,
      tasks,
      metrics: {
        agentsActive: agents.filter((a) => ['active', 'running_tool'].includes(a.status)).length,
        agentsWaiting: agents.filter((a) => a.status === 'waiting').length,
        tasksActive: tasks.filter((t) => ['Assigned', 'In Progress', 'Reviewing', 'CEO Review', 'Approved'].includes(t.status)).length,
        tasksCompleted: by('Completed'),
        tasksFailed: store.get("SELECT COUNT(DISTINCT task_id) n FROM runs WHERE status = 'error' AND task_id IS NOT NULL").n,
        tasksBlocked: by('Blocked'),
        progress: counted ? Math.round((by('Completed') / counted) * 100) : null,
        openIssues: store.get("SELECT COUNT(*) n FROM issues WHERE status = 'open'").n,
      },
      decisions: store.all('SELECT * FROM decisions ORDER BY id DESC LIMIT 15'),
      issues: store.all('SELECT * FROM issues ORDER BY at DESC LIMIT 100'),
      ceoActivity: store.all("SELECT * FROM events WHERE agent = 'ceo' AND kind IN ('run.started','run.finished','message','task.created','decision','agent.tool') ORDER BY id DESC LIMIT 25"),
      statuses: TASK_STATUSES,
    };
  }

  function resources() {
    const byAgent = store.all(`SELECT agent, model, provider, COUNT(*) calls, SUM(input_tokens) input, SUM(output_tokens) output,
      SUM(cache_read_tokens) cache_read, SUM(cache_write_tokens) cache_write, SUM(tool_calls) tools,
      SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) errors, AVG(ended_at - started_at) avg_ms,
      SUM(cost_usd) cost, SUM(CASE WHEN cost_usd IS NULL AND status != 'running' THEN 1 ELSE 0 END) unpriced
      FROM runs GROUP BY agent, model, provider ORDER BY input DESC`);
    const totals = store.get(`SELECT COUNT(*) calls, SUM(input_tokens) input, SUM(output_tokens) output, SUM(cost_usd) cost,
      SUM(CASE WHEN cost_usd IS NULL AND status != 'running' THEN 1 ELSE 0 END) unpriced, SUM(CASE WHEN status='error' THEN 1 ELSE 0 END) errors FROM runs`);
    const running = store.get("SELECT COUNT(*) n FROM runs WHERE status = 'running'").n;
    const recent = store.all('SELECT id, agent, task_id, job, model, status, started_at, ended_at, input_tokens, output_tokens, cost_usd, cost_source, error FROM runs ORDER BY started_at DESC LIMIT 60');
    const errors = store.all("SELECT id, agent, task_id, job, error, ended_at FROM runs WHERE status IN ('error','interrupted') ORDER BY started_at DESC LIMIT 30");
    return { byAgent, totals, running, maxParallel: cfg.maxParallel, budgetPerRun: cfg.maxBudgetUsdPerRun, recent, errors,
      quotas: null, quotaNote: 'מכסות ספק אינן נחשפות דרך Claude Code CLI או ה-API. מוצגות רק שגיאות מכסה (429) אם מתרחשות.' };
  }

  async function route(req, res, url) {
    const p = url.pathname;
    const q = Object.fromEntries(url.searchParams);
    if (req.method === 'POST' && p === '/api/login') {
      const ip = req.socket.remoteAddress;
      const now = Date.now();
      const list = (attempts.get(ip) || []).filter((t) => now - t < 60_000);
      if (list.length >= 10) return send(res, 429, { error: 'יותר מדי ניסיונות. נסו שוב בעוד דקה.' });
      list.push(now);
      attempts.set(ip, list);
      const body = await readBody(req);
      if (!safeEqual(body.token || '', token)) return send(res, 401, { error: 'קוד מנהל שגוי' });
      const sid = crypto.randomBytes(24).toString('base64url');
      store.run('INSERT INTO sessions (id, created_at, last_seen) VALUES (?,?,?)', sid, now, now);
      store.audit({ actor: 'admin', action: 'login' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': `studio_sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${60 * 60 * 24 * 14}` });
    }
    if (!authed(req)) return send(res, 401, { error: 'נדרשת הרשאת מנהל' });
    if (req.method === 'POST' && req.headers['x-studio'] !== '1') return send(res, 403, { error: 'missing X-Studio header' });

    if (req.method === 'POST' && p === '/api/logout') {
      store.run('DELETE FROM sessions WHERE id = ?', cookies(req).studio_sid || '');
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'studio_sid=; Path=/; Max-Age=0' });
    }
    if (req.method === 'GET' && p === '/api/state') return send(res, 200, snapshot());
    if (req.method === 'GET' && p === '/api/events') return sse(req, res, url);
    if (req.method === 'GET' && p === '/api/messages') return send(res, 200, store.messages(q));
    if (req.method === 'GET' && p === '/api/resources') return send(res, 200, resources());
    if (req.method === 'GET' && p.startsWith('/api/tasks/')) {
      const id = decodeURIComponent(p.slice('/api/tasks/'.length));
      const task = store.task(id);
      if (!task) return send(res, 404, { error: 'not found' });
      return send(res, 200, { task, history: store.taskHistory(id), messages: store.messages({ task: id, limit: 500 }), runs: store.all('SELECT * FROM runs WHERE task_id = ? ORDER BY started_at', id), tests: store.all('SELECT * FROM test_runs WHERE task_id = ? ORDER BY id', id), review: store.getKv(`review:${id}`, null) });
    }
    if (req.method === 'GET' && p.startsWith('/api/agents/')) {
      const id = decodeURIComponent(p.slice('/api/agents/'.length));
      const agent = store.agent(id);
      if (!agent) return send(res, 404, { error: 'not found' });
      return send(res, 200, { agent, tasks: store.all('SELECT * FROM tasks WHERE assignee = ? ORDER BY updated_at DESC', id), runs: store.all('SELECT * FROM runs WHERE agent = ? ORDER BY started_at DESC LIMIT 50', id), messages: store.messages({ agent: id, limit: 200 }), events: store.all('SELECT * FROM events WHERE agent = ? ORDER BY id DESC LIMIT 200', id), issues: store.all('SELECT * FROM issues WHERE agent = ? ORDER BY at DESC', id) });
    }
    if (req.method === 'GET' && p === '/api/audit') {
      const where = [];
      const args = [];
      if (q.q) { where.push('(actor LIKE ? OR action LIKE ? OR file LIKE ? OR detail LIKE ? OR task_id LIKE ?)'); for (let i = 0; i < 5; i++) args.push(`%${q.q}%`); }
      const sortCol = { at: 'at', actor: 'actor', action: 'action', file: 'file', task: 'task_id' }[q.sort] || 'at';
      const dir = q.dir === 'asc' ? 'ASC' : 'DESC';
      return send(res, 200, store.all(`SELECT * FROM audit ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${sortCol} ${dir}, id ${dir} LIMIT 1000`, ...args));
    }
    if (req.method === 'GET' && p === '/api/dev') {
      let git = { branches: [], commits: [], error: null };
      try { git = { ...(await repo.log(60)), error: null }; } catch (e) { git.error = e.message; }
      return send(res, 200, {
        git,
        files: store.all("SELECT * FROM audit WHERE action IN ('file.change','merge') ORDER BY id DESC LIMIT 300"),
        tests: store.all('SELECT id, at, task_id, name, command, ok, passed, failed, duration_ms FROM test_runs ORDER BY id DESC LIMIT 200'),
        issues: store.all('SELECT * FROM issues ORDER BY at DESC LIMIT 200'),
        decisions: store.all('SELECT * FROM decisions ORDER BY id DESC LIMIT 100'),
        deployments: [], deployNote: 'הסטודיו לא מבצע פריסות. פריסה לאתר החי מתבצעת רק מ-main, ורק באישור הבעלים.',
        pullRequests: [], prNote: 'כל משימה מקבלת ענף studio/<task> עם ביקורת עצמאית ואישור מנכ"ל (PR פנימי). לא נפתחים PR ב-GitHub אוטומטית.',
      });
    }
    if (req.method === 'POST' && p === '/api/command') {
      const b = await readBody(req);
      const text = String(b.text || '').trim();
      if (!text) return send(res, 400, { error: 'empty command' });
      if (!orch.provider) return send(res, 409, { error: 'אין ספק מודל פעיל. הסוכנים לא יכולים לרוץ. ראו studio/README.md.' });
      const id = orch.command(text.slice(0, 8000));
      store.audit({ actor: 'admin', action: 'command', detail: text.slice(0, 500) });
      orch.tick();
      return send(res, 200, { ok: true, messageId: id });
    }
    if (req.method === 'POST' && p === '/api/provider/check') {
      if (!orch.provider) return send(res, 409, { ok: false, error: store.getKv('providerError', 'no provider configured') });
      const r = await orch.runAgent({ agentId: 'ceo', job: 'ping', prompt: 'Health check of the studio runtime. Reply with exactly the word PONG and nothing else.', mode: 'lead' });
      const ok = r.status === 'ok' && /PONG/.test(r.text || '');
      store.audit({ actor: 'admin', action: 'provider.check', detail: ok ? 'ok' : r.error || r.text });
      return send(res, ok ? 200 : 502, { ok, runId: r.runId, text: (r.text || '').slice(0, 200), error: r.error, usage: r.usage, costUsd: r.costUsd });
    }
    if (req.method === 'POST' && p === '/api/control') {
      const b = await readBody(req);
      try {
        switch (b.action) {
          case 'pauseAll': orch.pauseAll(); break;
          case 'resumeAll': orch.resumeAll(); break;
          case 'stopAgent':
            if (b.confirm !== true) return send(res, 409, { needsConfirm: true, message: `עצירת ${b.agent} תפסיק את העבודה הנוכחית שלו, והמשימה תסומן כחסומה. להמשיך?` });
            orch.stopAgent(b.agent); break;
          case 'restartAgent': orch.restartAgent(b.agent); break;
          case 'assignTask': case 'reassignTask': orch.assignTask(b.task, b.agent); break;
          case 'requestReview': orch.requestReview(b.task); break;
          case 'ceoReport':
            if (!orch.provider) return send(res, 409, { error: 'אין ספק מודל פעיל' });
            orch.requestReport(); orch.tick(); break;
          case 'createTask': return send(res, 200, { ok: true, id: orch.createManualTask(b) });
          default: return send(res, 400, { error: 'unknown action' });
        }
      } catch (e) {
        return send(res, 400, { error: e.message });
      }
      return send(res, 200, { ok: true });
    }
    return send(res, 404, { error: 'not found' });
  }

  function sse(req, res, url) {
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', ...SECURITY_HEADERS });
    const write = (ev) => res.write(`id: ${ev.id}\nevent: studio\ndata: ${JSON.stringify(ev)}\n\n`);
    // Resume after a disconnect: replay everything after Last-Event-ID (or ?since=).
    let since = Number(req.headers['last-event-id'] || url.searchParams.get('since') || 0);
    for (;;) {
      const batch = store.eventsSince(since, 1000);
      batch.forEach(write);
      if (batch.length < 1000) break;
      since = batch[batch.length - 1].id;
    }
    res.write('retry: 2000\n\n');
    const onEvent = (ev) => write(ev);
    store.bus.on('event', onEvent);
    const hb = setInterval(() => res.write(': hb\n\n'), 15000);
    req.on('close', () => {
      clearInterval(hb);
      store.bus.off('event', onEvent);
    });
  }

  function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(DASH, rel));
    if (!file.startsWith(DASH + path.sep)) return send(res, 403, 'forbidden');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'not found');
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...SECURITY_HEADERS });
      res.end(data);
    });
  }

  return http.createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      decodeURIComponent(url.pathname); // malformed escapes → 400 instead of crashing the process
      if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url);
      route(req, res, url).catch((e) => { if (!res.headersSent) send(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message }); });
    } catch (e) {
      if (!res.headersSent) send(res, 400, { error: `bad request: ${e.message}` });
    }
  });
}
