// AI Control Center – vanilla JS, no build step. Every value shown comes from the studio API/SSE.
// All model-produced text is inserted as text nodes (never as HTML).

const $ = (s) => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = tag === 'svg' || attrs.svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false || k === 'svg') continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'value') el.value = v;
    else if (k === 'style') el.style.cssText = v; // CSSOM: allowed under the strict CSP (style attributes are not)
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const s = (tag, attrs = {}, ...kids) => h(tag, { ...attrs, svg: true }, ...kids);

const api = {
  async get(path) {
    const r = await fetch(path, { credentials: 'same-origin' });
    if (r.status === 401) { showLogin(); throw new Error('unauthorized'); }
    return r.json();
  },
  async post(path, body) {
    const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Studio': '1' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 && path !== '/api/login') { showLogin(); throw new Error('unauthorized'); }
    return { status: r.status, ...j };
  },
};

const ST_LABEL = { idle: 'פנוי', waiting: 'ממתין', active: 'פעיל', running_tool: 'מריץ כלי', done: 'סיים', stopped: 'נעצר', error: 'שגיאה' };
const TASK_LABEL = { Backlog: 'Backlog', Assigned: 'Assigned · הוקצה', 'In Progress': 'In Progress · בביצוע', Reviewing: 'Reviewing · בביקורת', 'CEO Review': 'CEO Review', Approved: 'Approved · אושר', Completed: 'Completed · הושלם', Blocked: 'Blocked · חסום' };
const fmtTime = (t) => (t ? new Date(t).toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', second: '2-digit', day: '2-digit', month: '2-digit' }) : '—');
const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('he-IL'));
const fmtUsd = (n) => (n == null ? 'לא דווח' : `$${Number(n).toFixed(4)}`);
const fmtDur = (sec) => (sec == null ? '—' : sec < 60 ? `${Math.round(sec)} ש'` : sec < 3600 ? `${Math.round(sec / 60)} דק'` : `${(sec / 3600).toFixed(1)} שע'`);
const agentName = (id) => state.snap?.agents.find((a) => a.id === id)?.name || (id === 'admin' ? 'אתה (מנהל)' : id === 'system' ? 'מערכת' : id);

const state = { snap: null, messages: [], live: [], route: 'overview', es: null, refreshTimer: null, audit: { q: '', sort: 'at', dir: 'desc' }, comms: { agent: '', task: '', q: '', type: '', recent: false, tools: true } };

const ROUTES = [
  { id: 'overview', label: 'Overview · סקירה', icon: '◎', render: viewOverview },
  { id: 'agents', label: 'Agents · סוכנים', icon: '☷', render: viewAgents },
  { id: 'comms', label: 'Live Communication', icon: '✉', render: viewComms },
  { id: 'graph', label: 'Agent Network', icon: '✳', render: viewGraph },
  { id: 'tasks', label: 'Task Manager', icon: '▦', render: viewTasks },
  { id: 'dev', label: 'Development Activity', icon: '⎇', render: viewDev },
  { id: 'resources', label: 'Resource Monitor', icon: '◔', render: viewResources },
  { id: 'command', label: 'Command Center', icon: '⌘', render: viewCommand },
  { id: 'audit', label: 'Audit Log', icon: '☰', render: viewAudit },
];

// ---------------- boot / auth ----------------
function showLogin() {
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  state.es?.close();
}
$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await api.post('/api/login', { token: $('#token').value.trim() });
  if (r.ok) { $('#login').classList.add('hidden'); boot(); } else $('#loginErr').textContent = r.error || 'שגיאה';
});
$('#logout').addEventListener('click', async () => { await api.post('/api/logout'); showLogin(); });
$('#btnPause').addEventListener('click', () => control({ action: 'pauseAll' }));
$('#btnResume').addEventListener('click', () => control({ action: 'resumeAll' }));
$('#modalClose').addEventListener('click', closeModal);
$('#modal').addEventListener('click', (e) => e.target.id === 'modal' && closeModal());

async function boot() {
  try {
    state.snap = await api.get('/api/state');
  } catch { return; }
  state.messages = await api.get('/api/messages?limit=2000');
  $('#app').classList.remove('hidden');
  buildNav();
  connectSse();
  window.addEventListener('hashchange', () => go(location.hash.slice(1)));
  go(location.hash.slice(1) || 'overview');
}

function buildNav() {
  const nav = $('#nav');
  nav.replaceChildren(...ROUTES.map((r) => h('a', { href: `#${r.id}`, 'data-id': r.id }, h('span', {}, r.icon), r.label)));
}

function go(id) {
  const r = ROUTES.find((x) => x.id === id) || ROUTES[0];
  state.route = r.id;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.dataset.id === r.id));
  $('#title').textContent = r.label;
  render();
}

function render() {
  chrome();
  const r = ROUTES.find((x) => x.id === state.route);
  const keepScroll = window.scrollY;
  Promise.resolve(r.render()).then((node) => {
    if (node) $('#view').replaceChildren(node);
    window.scrollTo(0, keepScroll);
  });
}

function chrome() {
  const sn = state.snap;
  $('#pausedBadge').classList.toggle('hidden', !sn.paused);
  $('#providerBox').textContent = sn.provider ? `ספק: ${sn.provider.name}${sn.provider.version ? ' · ' + sn.provider.version : ''}` : 'ספק: אין';
  const b = $('#banner');
  if (!sn.provider) {
    b.className = 'banner bad';
    b.replaceChildren(h('b', {}, 'אין ספק מודל פעיל. הסוכנים לא יכולים לרוץ. '), sn.providerError || '', ' המערכת לא מציגה נתוני דמה. היא תציג פעילות רק אחרי שספק אמיתי יוגדר (ראו studio/README.md).');
  } else b.className = 'banner hidden';
}

function scheduleRefresh() {
  clearTimeout(state.refreshTimer);
  state.refreshTimer = setTimeout(async () => {
    try { state.snap = await api.get('/api/state'); } catch { return; }
    if (!['command', 'comms'].includes(state.route) || !document.activeElement?.matches('input,textarea,select')) render();
    else chrome();
  }, 450);
}

// ---------------- realtime ----------------
function connectSse() {
  state.es?.close();
  const es = new EventSource(`/api/events?since=${state.snap.lastEventId}`);
  state.es = es;
  const conn = $('#conn');
  es.onopen = () => { conn.className = 'conn live'; conn.textContent = 'מחובר · זמן אמת'; };
  es.onerror = () => { conn.className = 'conn down'; conn.textContent = 'מנותק · מתחבר מחדש…'; };
  es.addEventListener('studio', (e) => onEvent(JSON.parse(e.data)));
}

function onEvent(ev) {
  if (ev.kind === 'message') {
    const m = { id: ev.data.id, at: ev.at, sender: ev.data.from, recipient: ev.data.to, task_id: ev.task_id, type: ev.data.type, content: ev.data.content, reply_to: ev.data.replyTo, _new: true };
    if (!state.messages.some((x) => x.id === m.id)) state.messages.push(m);
    if (state.route === 'graph') pulseEdge(m.sender, m.recipient);
  }
  if (ev.kind.startsWith('agent.') || ev.kind.startsWith('run.')) {
    state.live.push(ev);
    if (state.live.length > 600) state.live.splice(0, 200);
  }
  if (ev.kind === 'run.finished' && ev.data.error) toast(`${agentName(ev.agent)}: ${ev.data.error.slice(0, 160)}`);
  scheduleRefresh();
}

async function control(body) {
  let r = await api.post('/api/control', body);
  if (r.status === 409 && r.needsConfirm) {
    if (!confirm(r.message)) return;
    r = await api.post('/api/control', { ...body, confirm: true });
  }
  if (r.error) toast(r.error); else toast('בוצע');
  scheduleRefresh();
  return r;
}

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.add('hidden'), 4000);
}
function openModal(node) { $('#modalBody').replaceChildren(node); $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }

const statusBadge = (st) => h('span', { class: `st-${st}` }, h('span', { class: 'dot' }), ST_LABEL[st] || st);
const typeBadge = (t) => h('span', { class: `badge t-${String(t).replace(/ /g, '-')}` }, t);
const empty = (text) => h('div', { class: 'empty' }, text);
const kpi = (label, value, cls = '') => h('div', { class: `card kpi ${cls}` }, h('div', { class: 'v' }, value ?? '—'), h('div', { class: 'l' }, label));

// ---------------- Overview ----------------
function viewOverview() {
  const { metrics: m, decisions, ceoActivity, issues } = state.snap;
  return h('div', { class: 'grid' },
    h('div', { class: 'grid cols-4' },
      kpi('סוכנים פעילים', m.agentsActive, 'ok'), kpi('סוכנים ממתינים', m.agentsWaiting, 'warn'), kpi('משימות פעילות', m.tasksActive, 'acc'),
      kpi('משימות שהושלמו', m.tasksCompleted, 'ok'), kpi('משימות שנכשלו (ריצה)', m.tasksFailed, 'bad'), kpi('משימות חסומות', m.tasksBlocked, 'bad'), kpi('בעיות פתוחות', m.openIssues, 'warn'),
      h('div', { class: 'card kpi' }, h('div', { class: 'v' }, m.progress == null ? '—' : `${m.progress}%`), h('div', { class: 'l' }, 'התקדמות כוללת (משימות שהושלמו)'), h('div', { class: 'bar' }, h('i', { style: `width:${m.progress || 0}%` })))),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'card' }, h('h3', {}, 'פעילות המנכ"ל'), ceoActivity.length ? h('div', { class: 'feed tall' }, ceoActivity.map(evLine)) : empty('המנכ"ל עדיין לא פעל. שלחו לו הנחיה ב-Command Center.')),
      h('div', { class: 'card' }, h('h3', {}, 'החלטות אחרונות'), decisions.length ? h('table', {}, h('tbody', {}, decisions.map((d) => h('tr', {}, h('td', { class: 'muted' }, fmtTime(d.at)), h('td', {}, agentName(d.by)), h('td', {}, h('b', {}, d.decision), d.rationale ? h('div', { class: 'muted small' }, d.rationale) : null))))) : empty('אין החלטות עדיין')),
      h('div', { class: 'card' }, h('h3', {}, 'בעיות פתוחות'), issues.filter((i) => i.status === 'open').length ? issuesTable(issues.filter((i) => i.status === 'open').slice(0, 12)) : empty('אין בעיות פתוחות'))));
}

function evLine(ev) {
  const d = ev.data || {};
  const text = {
    'run.started': `התחיל ריצה (${d.job || ''}) · ${d.model || ''}`,
    'run.finished': `סיים ריצה · ${d.status}${d.error ? ' · ' + d.error : ''}`,
    message: `[${d.type}] → ${agentName(d.to)}: ${d.content || ''}`,
    'task.created': `יצר משימה: ${d.title}`,
    decision: `החלטה: ${d.decision}`,
    'agent.tool': `כלי ${d.tool}: ${d.input || ''}`,
    'agent.text': d.text,
    'agent.tool_result': `${d.isError ? '⚠ ' : ''}תוצאת כלי: ${d.output || ''}`,
    'agent.session': `סשן נפתח · ${d.model || ''}`,
    'agent.status': `סטטוס: ${ST_LABEL[d.status] || d.status}`,
  }[ev.kind] ?? ev.kind;
  return h('div', { class: 'msg ev' }, h('div', { class: 'meta' }, fmtTime(ev.at), h('span', { class: 'badge' }, agentName(ev.agent)), ev.task_id ? h('span', { class: 'badge acc' }, ev.task_id) : null, ev.kind === 'agent.tool' ? h('span', { class: 'badge tool' }, 'tool') : null), h('div', { class: 'body clip' }, text));
}

function issuesTable(list) {
  return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['מזהה', 'חומרה', 'תיאור', 'סוכן', 'משימה', 'סטטוס', 'תוצאת תיקון', 'אימות'].map((x) => h('th', {}, x)))),
    h('tbody', {}, list.map((i) => h('tr', {}, h('td', { class: 'mono' }, i.id), h('td', {}, h('span', { class: `badge ${['high', 'critical'].includes(i.severity) ? 'bad' : 'warn'}` }, i.severity)), h('td', {}, h('b', {}, i.title), h('div', { class: 'muted small clip' }, i.description)), h('td', {}, agentName(i.agent) || '—'), h('td', { class: 'mono' }, i.task_id || '—'), h('td', {}, i.status), h('td', {}, i.fix_result || '—'), h('td', {}, i.verification || '—'))))));
}

// ---------------- Agents ----------------
function viewAgents() {
  return h('div', { class: 'grid cols-3' }, state.snap.agents.map((a) => {
    const task = a.current_task && state.snap.tasks.find((t) => t.id === a.current_task);
    return h('div', { class: 'card agent-card', onclick: () => agentModal(a.id) },
      h('div', { class: 'head' }, h('div', {}, h('div', { class: 'name' }, a.name), h('div', { class: 'role' }, a.role)), statusBadge(a.status)),
      h('dl', { class: 'kv' },
        h('dt', {}, 'מודל'), h('dd', { class: 'mono' }, a.model),
        h('dt', {}, 'הרשאות'), h('dd', {}, a.permissions?.mode === 'write' ? 'כתיבה ב-worktree' : a.permissions?.mode === 'lead' ? 'ניהול (קריאה)' : 'קריאה בלבד'),
        h('dt', {}, 'משימה נוכחית'), h('dd', {}, task ? task.title : '—'),
        h('dt', {}, 'זמן פעילות'), h('dd', {}, fmtDur(a.activeSeconds)),
        h('dt', {}, 'הושלמו'), h('dd', {}, `${a.tasksCompleted} / ${a.tasksTotal}`),
        h('dt', {}, 'תקלות פתוחות'), h('dd', {}, a.openIssues),
        h('dt', {}, 'הודעה אחרונה'), h('dd', { class: 'clip' }, a.lastMessage ? `[${a.lastMessage.type}] ${a.lastMessage.content}` : '—'),
        h('dt', {}, 'תוצר אחרון'), h('dd', { class: 'mono clip' }, a.lastArtifact ? a.lastArtifact.items.join(', ') : '—')),
      h('div', { class: 'bar' }, h('i', { style: `width:${a.progress || 0}%` })));
  }));
}

async function agentModal(id) {
  const d = await api.get(`/api/agents/${encodeURIComponent(id)}`);
  const a = d.agent;
  openModal(h('div', { class: 'grid' },
    h('h2', {}, `${a.name} · `, h('span', { class: 'muted' }, a.role)),
    h('div', { class: 'toolbar' }, statusBadge(a.status), h('span', { class: 'badge mono' }, a.model), h('span', { class: 'badge' }, `id: ${a.id}`),
      h('button', { class: 'btn danger small', onclick: async () => { await control({ action: 'stopAgent', agent: id }); agentModal(id); } }, '■ Stop Agent'),
      h('button', { class: 'btn small', onclick: async () => { await control({ action: 'restartAgent', agent: id }); agentModal(id); } }, '↻ Restart Agent')),
    h('div', { class: 'card' }, h('h3', {}, 'תחום אחריות'), a.responsibility),
    h('div', { class: 'card' }, h('h3', {}, 'משימות'), d.tasks.length ? h('table', {}, h('tbody', {}, d.tasks.map((t) => h('tr', { onclick: () => taskModal(t.id), style: 'cursor:pointer' }, h('td', { class: 'mono' }, t.id), h('td', {}, t.title), h('td', {}, TASK_LABEL[t.status]))))) : empty('אין משימות')),
    h('div', { class: 'card' }, h('h3', {}, 'ריצות מודל (מדידה אמיתית)'), runsTable(d.runs)),
    h('div', { class: 'card' }, h('h3', {}, 'היסטוריית פעילות'), d.events.length ? h('div', { class: 'feed scroll' }, d.events.map(evLine)) : empty('אין פעילות')),
    h('div', { class: 'card' }, h('h3', {}, 'הודעות'), d.messages.length ? h('div', { class: 'feed scroll' }, d.messages.slice(-80).reverse().map(msgNode)) : empty('אין הודעות'))));
}

function runsTable(runs) {
  if (!runs.length) return empty('אין ריצות');
  return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['התחלה', 'סוכן', 'עבודה', 'משימה', 'סטטוס', 'קלט', 'פלט', 'משך', 'עלות'].map((x) => h('th', {}, x)))),
    h('tbody', {}, runs.map((r) => h('tr', {}, h('td', {}, fmtTime(r.started_at)), h('td', {}, agentName(r.agent)), h('td', {}, r.job), h('td', { class: 'mono' }, r.task_id || '—'),
      h('td', {}, h('span', { class: `badge ${r.status === 'ok' ? 'ok' : r.status === 'running' ? 'acc' : 'bad'}`, title: r.error || '' }, r.status)), h('td', {}, fmtNum(r.input_tokens)), h('td', {}, fmtNum(r.output_tokens)),
      h('td', {}, r.ended_at ? fmtDur((r.ended_at - r.started_at) / 1000) : '…'), h('td', {}, fmtUsd(r.cost_usd)))))));
}

// ---------------- Live Communication ----------------
function msgNode(m) {
  const node = h('div', { class: `msg${m._new ? ' new' : ''}` },
    h('div', { class: 'meta' }, fmtTime(m.at), typeBadge(m.type), h('b', {}, agentName(m.sender)), '→', h('b', {}, agentName(m.recipient)),
      m.task_id ? h('a', { href: '#', class: 'badge acc', onclick: (e) => { e.preventDefault(); taskModal(m.task_id); } }, `${m.task_id} · שיחה מלאה`) : null),
    h('div', { class: 'body' }, m.content));
  m._new = false;
  return node;
}

function viewComms() {
  const c = state.comms;
  const tasks = state.snap.tasks;
  let list = state.messages.filter((m) => (!c.agent || m.sender === c.agent || m.recipient === c.agent) && (!c.task || m.task_id === c.task) && (!c.type || m.type === c.type) && (!c.q || (m.content || '').includes(c.q)));
  if (c.recent) list = list.slice(-40);
  const agentsOpts = [h('option', { value: '' }, 'כל הסוכנים'), ...state.snap.agents.map((a) => h('option', { value: a.id, selected: c.agent === a.id }, a.name)), h('option', { value: 'admin', selected: c.agent === 'admin' }, 'מנהל')];
  const set = (k) => (e) => { c[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; render(); };
  const active = activeProcesses();
  const toolsFeed = c.tools ? state.live.filter((e) => ['agent.tool', 'agent.text', 'run.started', 'run.finished'].includes(e.kind) && (!c.agent || e.agent === c.agent) && (!c.task || e.task_id === c.task)).slice(-30).reverse() : [];
  return h('div', { class: 'grid' },
    h('div', { class: 'toolbar' },
      h('select', { onchange: set('agent') }, agentsOpts),
      h('select', { onchange: set('task') }, h('option', { value: '' }, 'כל המשימות'), tasks.map((t) => h('option', { value: t.id, selected: c.task === t.id }, `${t.id} · ${t.title}`))),
      h('select', { onchange: set('type') }, h('option', { value: '' }, 'כל הסוגים'), ['Task Assignment', 'Request', 'Response', 'Review', 'Feedback', 'Disagreement', 'Approval', 'Rejection', 'Escalation', 'Status Update'].map((t) => h('option', { value: t, selected: c.type === t }, t))),
      h('input', { placeholder: 'חיפוש הודעות…', value: c.q, onchange: set('q') }),
      h('label', { style: 'display:flex;gap:6px;align-items:center' }, h('input', { type: 'checkbox', checked: c.recent, onchange: set('recent') }), 'אחרונות בלבד'),
      h('label', { style: 'display:flex;gap:6px;align-items:center' }, h('input', { type: 'checkbox', checked: c.tools, onchange: set('tools') }), 'פעולות סוכנים חיות')),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'card' }, h('h3', {}, `הודעות (${list.length})`), list.length ? h('div', { class: 'feed' }, list.slice(-300).reverse().map(msgNode)) : empty(state.snap.provider ? 'אין עדיין הודעות. שלחו הנחיה למנכ"ל.' : 'אין הודעות. אין ספק מודל פעיל.')),
      h('div', { class: 'grid', style: 'align-content:start' },
        h('div', { class: 'card' }, h('h3', {}, `תהליכים פעילים (${active.length})`), active.length ? h('div', { class: 'feed' }, active.map((r) => h('div', { class: 'msg ev' }, h('div', { class: 'meta' }, h('b', {}, agentName(r.agent)), h('span', { class: 'badge' }, r.job), r.task ? h('span', { class: 'badge acc' }, r.task) : null, fmtTime(r.at)), h('div', { class: 'body clip' }, r.last || '…')))) : empty('אין ריצות פעילות')),
        c.tools ? h('div', { class: 'card' }, h('h3', {}, 'פעולות אחרונות של סוכנים'), toolsFeed.length ? h('div', { class: 'feed scroll' }, toolsFeed.map(evLine)) : empty('אין פעולות מאז שנפתח הדשבורד')) : null)));
}

function activeProcesses() {
  const runs = new Map();
  for (const e of state.live) {
    if (e.kind === 'run.started') runs.set(e.run_id, { agent: e.agent, task: e.task_id, job: e.data.job, at: e.at, last: '' });
    else if (e.kind === 'run.finished') runs.delete(e.run_id);
    else if (runs.has(e.run_id)) runs.get(e.run_id).last = e.kind === 'agent.tool' ? `🔧 ${e.data.tool}: ${e.data.input || ''}` : e.data.text || e.data.output || runs.get(e.run_id).last;
  }
  // runs that started before the page was opened
  for (const a of state.snap.agents) if (['active', 'running_tool'].includes(a.status) && ![...runs.values()].some((r) => r.agent === a.id)) runs.set(a.id, { agent: a.id, task: a.current_task, job: 'ריצה', at: a.status_since, last: '' });
  return [...runs.values()];
}

// ---------------- Agent Network Graph ----------------
const G = { w: 900, h: 640, cx: 450, cy: 320, r: 250, pos: {} };
function viewGraph() {
  const agents = state.snap.agents;
  const others = agents.filter((a) => a.id !== 'ceo');
  G.pos = { ceo: [G.cx, G.cy], admin: [G.w - 50, 40] };
  others.forEach((a, i) => { const ang = (i / others.length) * Math.PI * 2 - Math.PI / 2; G.pos[a.id] = [G.cx + G.r * Math.cos(ang), G.cy + G.r * 0.9 * Math.sin(ang)]; });
  const key = (a, b) => [a, b].sort().join('|');
  const counts = new Map();
  const recent = new Set();
  const now = Date.now();
  for (const m of state.messages) {
    if (!G.pos[m.sender] || !G.pos[m.recipient] || m.sender === m.recipient) continue;
    const k = key(m.sender, m.recipient);
    counts.set(k, (counts.get(k) || 0) + 1);
    if (now - m.at < 120_000) recent.add(k);
  }
  const collab = new Set();
  const deps = new Set();
  const live = state.snap.tasks.filter((t) => !['Completed', 'Backlog'].includes(t.status));
  for (const t of live) {
    for (const p of t.participants || []) if (t.assignee && p !== t.assignee) collab.add(key(t.assignee, p));
    for (const d of t.depends_on || []) { const dt = state.snap.tasks.find((x) => x.id === d); if (dt && dt.status !== 'Completed' && dt.assignee && t.assignee && dt.assignee !== t.assignee) deps.add(key(t.assignee, dt.assignee)); }
  }
  const max = Math.max(1, ...counts.values());
  const edges = [];
  const line = (k, cls, width) => { const [a, b] = k.split('|'); const [x1, y1] = G.pos[a]; const [x2, y2] = G.pos[b]; return s('line', { x1, y1, x2, y2, class: `edge ${cls}`, 'stroke-width': width, 'data-k': k }, s('title', {}, `${agentName(a)} ↔ ${agentName(b)}: ${counts.get(k) || 0} הודעות`)); };
  for (const [k, n] of counts) edges.push(line(k, recent.has(k) ? 'active' : '', 1 + (n / max) * 7));
  for (const k of collab) edges.push(line(k, 'collab', 2));
  for (const k of deps) edges.push(line(k, 'dep', 2));
  const node = (id, a) => { const [x, y] = G.pos[id]; const r = id === 'ceo' ? 46 : id === 'admin' ? 22 : 32; const sent = state.messages.filter((m) => m.sender === id).length;
    return s('g', { class: `node ${id === 'ceo' ? 'ceo ' : ''}${a?.status || ''}`, transform: `translate(${x},${y})`, style: 'cursor:pointer', onclick: () => a && agentModal(id) },
      s('circle', { class: 'body', r }), s('text', { y: id === 'ceo' ? -4 : -2 }, a ? a.name.split(' ').slice(0, 2).join(' ') : 'מנהל'),
      s('text', { class: 'sub', y: 13 }, a ? `${ST_LABEL[a.status]} · ${sent} הודעות` : ''), s('title', {}, a ? `${a.role}\n${ST_LABEL[a.status]}` : 'מנהל')); };
  const svg = s('svg', { class: 'graph', viewBox: `0 0 ${G.w} ${G.h}`, id: 'graphSvg' }, s('g', { id: 'edges' }, edges), node('admin', null), agents.map((a) => node(a.id, a)));
  return h('div', { class: 'grid' },
    h('div', { class: 'graph-wrap' }, svg,
      h('div', { class: 'legend' }, h('span', {}, '— עובי הקו = כמות ההודעות'), h('span', { style: 'color:var(--accent)' }, '— תקשורת ב-2 הדקות האחרונות'), h('span', { style: 'color:var(--ok)' }, '- - עובדים יחד על משימה פעילה'),
        h('span', { style: 'color:var(--warn)' }, '··· תלות: ממתין לסוכן אחר'), h('span', {}, 'מסגרת ירוקה = פעיל · כתומה = ממתין · אדומה = נעצר/שגיאה'))),
    counts.size ? null : empty('עדיין אין תקשורת אמיתית בין סוכנים. הקווים יופיעו עם ההודעות הראשונות.'));
}

function pulseEdge(a, b) {
  const svg = document.getElementById('graphSvg');
  if (!svg || !G.pos[a] || !G.pos[b]) return;
  const [x1, y1] = G.pos[a];
  const [x2, y2] = G.pos[b];
  const c = s('circle', { r: 6, class: 'pulse', cx: x1, cy: y1 });
  svg.append(c);
  const t0 = performance.now();
  const step = (t) => { const p = Math.min(1, (t - t0) / 900); c.setAttribute('cx', x1 + (x2 - x1) * p); c.setAttribute('cy', y1 + (y2 - y1) * p); if (p < 1) requestAnimationFrame(step); else c.remove(); };
  requestAnimationFrame(step);
}

// ---------------- Task Manager ----------------
function viewTasks() {
  const tasks = state.snap.tasks;
  const cols = state.snap.statuses.map((st) => {
    const list = tasks.filter((t) => t.status === st);
    return h('div', { class: 'col' }, h('h4', {}, TASK_LABEL[st], h('span', { class: 'badge' }, list.length)),
      list.map((t) => h('div', { class: `tcard p${t.priority}`, onclick: () => taskModal(t.id) },
        h('div', { class: 'tt' }, t.title), h('div', { class: 'muted small mono' }, t.id),
        h('div', {}, t.assignee ? h('span', { class: 'badge' }, agentName(t.assignee)) : h('span', { class: 'badge warn' }, 'לא הוקצה'), ' ',
          t.depends_on?.length ? h('span', { class: 'badge warn' }, `תלויות ${t.depends_on.length}`) : null, ' ', t.files?.length ? h('span', { class: 'badge acc' }, `${t.files.length} קבצים`) : null, ' ',
          t.review_round ? h('span', { class: 'badge bad' }, `סבב ${t.review_round + 1}`) : null),
        t.block_reason ? h('div', { class: 'small', style: 'color:var(--bad)' }, t.block_reason) : null)));
  });
  return h('div', { class: 'grid' }, h('div', { class: 'toolbar' }, h('button', { class: 'btn primary', onclick: newTaskModal }, '+ משימה חדשה (ידנית)')),
    tasks.length ? null : empty('אין משימות. המשימות נוצרות על ידי המנכ"ל מהנחיות שלך, או ידנית.'), h('div', { class: 'kanban' }, cols));
}

function newTaskModal() {
  const f = { title: h('input', { required: true }), description: h('textarea'), acceptance: h('textarea', { style: 'min-height:60px' }), priority: h('select', {}, [1, 2, 3].map((p) => h('option', { value: p, selected: p === 2 }, `עדיפות ${p}`))),
    assignee: h('select', {}, h('option', { value: '' }, '— Backlog —'), state.snap.agents.map((a) => h('option', { value: a.id }, a.name))) };
  openModal(h('form', { class: 'grid', onsubmit: async (e) => { e.preventDefault(); const r = await control({ action: 'createTask', title: f.title.value, description: f.description.value, acceptance: f.acceptance.value, priority: Number(f.priority.value), assignee: f.assignee.value }); if (r?.ok) closeModal(); } },
    h('h2', {}, 'משימה חדשה'), h('label', {}, 'כותרת', f.title), h('label', {}, 'תיאור', f.description), h('label', {}, 'קריטריון קבלה', f.acceptance), h('div', { class: 'toolbar' }, f.priority, f.assignee), h('button', { class: 'btn primary', type: 'submit' }, 'יצירה')));
}

async function taskModal(id) {
  const d = await api.get(`/api/tasks/${encodeURIComponent(id)}`);
  const t = d.task;
  const sel = h('select', {}, state.snap.agents.map((a) => h('option', { value: a.id, selected: a.id === t.assignee }, a.name)));
  openModal(h('div', { class: 'grid' },
    h('h2', {}, t.title), h('div', { class: 'toolbar' }, h('span', { class: 'badge mono' }, t.id), h('span', { class: 'badge acc' }, TASK_LABEL[t.status]), h('span', { class: 'badge' }, `עדיפות ${t.priority}`), t.branch ? h('span', { class: 'badge mono' }, t.branch) : null),
    h('div', { class: 'toolbar' }, sel, h('button', { class: 'btn small', onclick: async () => { await control({ action: 'reassignTask', task: id, agent: sel.value }); taskModal(id); } }, 'Assign / Reassign'),
      h('button', { class: 'btn small', onclick: async () => { await control({ action: 'requestReview', task: id }); taskModal(id); } }, 'Request Review')),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'card' }, h('h3', {}, 'פרטים'), h('dl', { class: 'kv' }, h('dt', {}, 'אחראי'), h('dd', {}, agentName(t.assignee) || '—'), h('dt', {}, 'משתתפים'), h('dd', {}, (t.participants || []).map(agentName).join(', ') || '—'),
        h('dt', {}, 'תלויות'), h('dd', { class: 'mono' }, (t.depends_on || []).join(', ') || '—'), h('dt', {}, 'נוצר'), h('dd', {}, `${fmtTime(t.created_at)} · ${agentName(t.created_by)}`), h('dt', {}, 'התחלה'), h('dd', {}, fmtTime(t.started_at)), h('dt', {}, 'סבב'), h('dd', {}, (t.review_round || 0) + 1)),
        h('h3', {}, 'תיאור'), h('div', { class: 'body', style: 'white-space:pre-wrap' }, t.description || '—'), h('h3', {}, 'קריטריון קבלה'), h('div', { style: 'white-space:pre-wrap' }, t.acceptance || '—'),
        t.summary ? [h('h3', {}, 'סיכום הסוכן'), h('div', { style: 'white-space:pre-wrap' }, t.summary)] : null),
      h('div', { class: 'card' }, h('h3', {}, 'תוצרים וקבצים'), (t.files || []).length || (t.artifacts || []).length ? h('ul', {}, (t.files || []).map((f) => h('li', { class: 'mono' }, `${f.status} ${f.file}`)), (t.artifacts || []).map((a) => h('li', { class: 'mono' }, a))) : empty('אין עדיין'),
        h('h3', {}, 'בדיקות'), d.tests.length ? h('table', {}, h('tbody', {}, d.tests.map((x) => h('tr', {}, h('td', {}, fmtTime(x.at)), h('td', {}, x.name), h('td', {}, h('span', { class: `badge ${x.ok ? 'ok' : 'bad'}` }, x.ok ? 'PASS' : 'FAIL')), h('td', {}, x.passed != null ? `${x.passed}✓ ${x.failed}✗` : ''))))) : empty('לא הורצו בדיקות'),
        d.review ? [h('h3', {}, 'ביקורת עצמאית'), h('div', {}, h('span', { class: `badge ${d.review.verdict === 'approve' ? 'ok' : 'bad'}` }, d.review.verdict), ' ', d.review.summary)] : null)),
    h('div', { class: 'card' }, h('h3', {}, 'היסטוריית שינויים'), h('table', {}, h('tbody', {}, d.history.map((x) => h('tr', {}, h('td', {}, fmtTime(x.at)), h('td', {}, agentName(x.actor)), h('td', {}, `${x.from_status || '∅'} → ${x.to_status}`), h('td', { class: 'muted' }, x.note || '')))))),
    h('div', { class: 'card' }, h('h3', {}, 'השיחה המלאה על המשימה'), d.messages.length ? h('div', { class: 'feed' }, d.messages.map(msgNode)) : empty('אין הודעות')),
    h('div', { class: 'card' }, h('h3', {}, 'ריצות מודל'), runsTable(d.runs))));
}

// ---------------- Development Activity ----------------
async function viewDev() {
  const d = await api.get('/api/dev');
  return h('div', { class: 'grid' },
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'card' }, h('h3', {}, 'Commits'), d.git.error ? h('div', { class: 'err' }, d.git.error) : null, h('div', { class: 'muted small' }, 'ענפים: ', d.git.branches.join(', ') || '—'),
        h('div', { class: 'scroll' }, h('table', {}, h('tbody', {}, d.git.commits.map((c) => h('tr', {}, h('td', { class: 'mono' }, c.short), h('td', {}, c.subject), h('td', { class: 'muted' }, c.author), h('td', { class: 'muted' }, fmtTime(c.at)))))))),
      h('div', { class: 'card' }, h('h3', {}, 'קבצים שנוצרו או שונו'), d.files.length ? h('div', { class: 'scroll' }, h('table', {}, h('tbody', {}, d.files.map((f) => h('tr', {}, h('td', {}, fmtTime(f.at)), h('td', {}, agentName(f.actor)), h('td', { class: 'mono' }, f.file), h('td', { class: 'muted' }, `${f.action} · ${f.detail}`)))))) : empty('הסוכנים עדיין לא שינו קבצים'))),
    h('div', { class: 'grid cols-2' },
      h('div', { class: 'card' }, h('h3', {}, 'תוצאות בדיקות'), d.tests.length ? h('div', { class: 'scroll' }, h('table', {}, h('tbody', {}, d.tests.map((x) => h('tr', {}, h('td', {}, fmtTime(x.at)), h('td', { class: 'mono' }, x.task_id), h('td', {}, x.name), h('td', {}, h('span', { class: `badge ${x.ok ? 'ok' : 'bad'}` }, x.ok ? 'PASS' : 'FAIL')), h('td', {}, x.passed != null ? `${x.passed}✓ ${x.failed}✗` : ''), h('td', { class: 'muted' }, fmtDur(x.duration_ms / 1000))))))) : empty('לא הורצו בדיקות')),
      h('div', { class: 'card' }, h('h3', {}, 'החלטות טכנולוגיות'), d.decisions.length ? h('div', { class: 'scroll' }, h('table', {}, h('tbody', {}, d.decisions.map((x) => h('tr', {}, h('td', {}, fmtTime(x.at)), h('td', {}, agentName(x.by)), h('td', {}, x.decision, h('div', { class: 'muted small' }, x.rationale))))))) : empty('אין החלטות'))),
    h('div', { class: 'card' }, h('h3', {}, 'תקלות ותיקונים'), d.issues.length ? issuesTable(d.issues) : empty('לא נפתחו תקלות')),
    h('div', { class: 'grid cols-2' }, h('div', { class: 'card' }, h('h3', {}, 'Pull Requests'), h('div', { class: 'muted' }, d.prNote)), h('div', { class: 'card' }, h('h3', {}, 'Deployment History · שינויים במסד נתונים'), h('div', { class: 'muted' }, d.deployNote), h('div', { class: 'muted small' }, 'למשחק אין מסד נתונים בשרת. שינויי סכמה של שמירה מקומית יופיעו כקבצים שהשתנו ב-src/services/storage.ts.'))));
}

// ---------------- Resource Monitor ----------------
async function viewResources() {
  const r = await api.get('/api/resources');
  const t = r.totals || {};
  const rows = r.byAgent;
  const max = Math.max(1, ...rows.map((x) => (x.input || 0) + (x.output || 0)));
  const chart = rows.length ? s('svg', { viewBox: `0 0 600 ${rows.length * 28 + 10}`, class: 'graph' }, rows.map((x, i) => {
    const tot = (x.input || 0) + (x.output || 0); const wIn = ((x.input || 0) / max) * 380; const wOut = ((x.output || 0) / max) * 380; const y = i * 28 + 5;
    return s('g', {}, s('text', { x: 595, y: y + 14, 'text-anchor': 'start', fill: 'var(--text)', 'font-size': 12, direction: 'rtl' }, agentName(x.agent)),
      s('rect', { x: 10, y, width: wIn, height: 18, fill: 'var(--accent)', rx: 3 }, s('title', {}, `קלט ${fmtNum(x.input)}`)), s('rect', { x: 10 + wIn, y, width: wOut, height: 18, fill: 'var(--accent2)', rx: 3 }, s('title', {}, `פלט ${fmtNum(x.output)}`)),
      s('text', { x: 16 + wIn + wOut, y: y + 14, fill: 'var(--muted)', 'font-size': 11 }, fmtNum(tot)));
  })) : empty('אין עדיין ריצות מודל למדידה');
  return h('div', { class: 'grid' },
    h('div', { class: 'grid cols-4' }, kpi('קריאות למודלים', fmtNum(t.calls), 'acc'), kpi('טוקני קלט', fmtNum(t.input)), kpi('טוקני פלט', fmtNum(t.output)),
      kpi('עלות מדווחת', t.cost == null ? 'לא דווח' : `$${Number(t.cost).toFixed(2)}`, 'warn'), kpi('ריצות ללא נתון עלות', fmtNum(t.unpriced)), kpi('שגיאות', fmtNum(t.errors), 'bad'), kpi('מקביליות', `${r.running} / ${r.maxParallel}`, 'ok'), kpi('תקרת תקציב לריצה', `$${r.budgetPerRun}`)),
    h('div', { class: 'card' }, h('h3', {}, 'טוקנים לפי סוכן (כחול = קלט, סגול = פלט)'), chart),
    h('div', { class: 'card' }, h('h3', {}, 'מודלים בשימוש ופירוט לפי סוכן'), rows.length ? h('table', {}, h('thead', {}, h('tr', {}, ['סוכן', 'מודל', 'ספק', 'קריאות', 'קלט', 'פלט', 'Cache read', 'כלים', 'זמן תגובה ממוצע', 'שגיאות', 'עלות'].map((x) => h('th', {}, x)))),
      h('tbody', {}, rows.map((x) => h('tr', {}, h('td', {}, agentName(x.agent)), h('td', { class: 'mono' }, x.model), h('td', {}, x.provider), h('td', {}, x.calls), h('td', {}, fmtNum(x.input)), h('td', {}, fmtNum(x.output)), h('td', {}, fmtNum(x.cache_read)), h('td', {}, fmtNum(x.tools)), h('td', {}, x.avg_ms ? fmtDur(x.avg_ms / 1000) : '—'), h('td', {}, x.errors), h('td', {}, x.cost == null ? 'לא דווח' : `$${x.cost.toFixed(4)}${x.unpriced ? ` (+${x.unpriced} ללא נתון)` : ''}`))))) : empty('אין נתונים')),
    h('div', { class: 'card' }, h('h3', {}, 'מכסות ספקים'), h('div', { class: 'muted' }, r.quotaNote)),
    h('div', { class: 'card' }, h('h3', {}, 'שגיאות אחרונות'), r.errors.length ? h('table', {}, h('tbody', {}, r.errors.map((e) => h('tr', {}, h('td', {}, fmtTime(e.ended_at)), h('td', {}, agentName(e.agent)), h('td', {}, e.job), h('td', { class: 'mono' }, e.task_id || '—'), h('td', {}, e.error))))) : empty('אין שגיאות')),
    h('div', { class: 'card' }, h('h3', {}, 'ריצות אחרונות'), runsTable(r.recent)));
}

// ---------------- Command Center ----------------
function viewCommand() {
  const convo = state.messages.filter((m) => m.sender === 'admin' || m.recipient === 'admin');
  const box = h('textarea', { placeholder: 'כתבו הנחיה למנכ"ל… לדוגמה: "בדוק את איכות המשחק והצג את חמשת השיפורים החשובים ביותר."', id: 'cmdBox' });
  const examples = ['אני רוצה שהעולם יהיה הרבה יותר עשיר מבחינה גרפית. נהל את הסוכנים הרלוונטיים ובצע שדרוג.', 'בדוק את איכות המשחק והצג את חמשת השיפורים החשובים ביותר.', 'הפעל ביקורת עצמאית על כל הקוד החדש.', 'בדוק מדוע ה-Multiplayer אינו מסנכרן תנועות בצורה חלקה.'];
  const send = async () => {
    const text = box.value.trim();
    if (!text) return;
    if (/עצור את כל הסוכנים/.test(text)) { await control({ action: 'pauseAll' }); box.value = ''; return; }
    const r = await api.post('/api/command', { text });
    if (r.error) toast(r.error); else { box.value = ''; toast('ההנחיה נשלחה למנכ"ל'); }
  };
  const ceo = state.snap.agents.find((a) => a.id === 'ceo');
  const ceoLive = state.live.filter((e) => e.agent === 'ceo').slice(-1)[0];
  return h('div', { class: 'grid cols-2' },
    h('div', { class: 'card grid' }, h('h3', {}, 'שיחה ישירה עם המנכ"ל'),
      convo.length ? h('div', { class: 'chat', id: 'chat' }, convo.map((m) => h('div', { class: `bubble ${m.sender === 'admin' ? 'me' : 'ceo'}` }, h('div', { class: 'meta' }, `${agentName(m.sender)} · ${m.type} · ${fmtTime(m.at)}`), m.content.replace(/^#report\s*/, '📋 ')))) : empty('עדיין לא נשלחו הנחיות'),
      h('div', { class: 'muted small' }, 'מצב המנכ"ל: ', statusBadge(ceo?.status || 'idle'), ceoLive ? ` · ${(ceoLive.data.tool ? '🔧 ' + ceoLive.data.tool : ceoLive.data.text || '').slice(0, 140)}` : ''),
      box, h('div', { class: 'toolbar' }, h('button', { class: 'btn primary', onclick: send, disabled: !state.snap.provider }, 'שליחה למנכ"ל'), h('span', { class: 'muted small' }, '"עצור את כל הסוכנים…" מפעיל Pause All מיידי.')),
      h('div', { class: 'toolbar' }, examples.map((e) => h('button', { class: 'btn small ghost', onclick: () => { box.value = e; box.focus(); } }, e.slice(0, 42) + '…')))),
    h('div', { class: 'grid', style: 'align-content:start' },
      h('div', { class: 'card grid' }, h('h3', {}, 'פקודות ניהול'),
        h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: () => control({ action: 'pauseAll' }) }, '⏸ Pause All'), h('button', { class: 'btn', onclick: () => control({ action: 'resumeAll' }) }, '▶ Resume All'),
          h('button', { class: 'btn', onclick: () => control({ action: 'ceoReport' }), disabled: !state.snap.provider }, '📋 Request CEO Report')),
        h('div', { class: 'muted small' }, 'Stop / Restart Agent: במסך Agents. Assign / Reassign / Request Review: בכרטיס משימה ב-Task Manager. עצירת סוכן דורשת אישור.')),
      h('div', { class: 'card grid' }, h('h3', {}, 'בדיקת ספק המודל (הוכחת חיבור אמיתי)'),
        h('div', { class: 'muted small' }, 'שולח בקשה קצרה אמיתית למודל דרך הספק המוגדר ורושם את הריצה, הטוקנים והעלות המדווחת.'),
        h('button', { class: 'btn', disabled: !state.snap.provider, onclick: async (e) => { e.target.disabled = true; e.target.textContent = 'בודק…'; const r = await api.post('/api/provider/check'); e.target.disabled = false; e.target.textContent = 'הרץ בדיקה'; toast(r.ok ? `✅ המודל ענה: ${r.text} · ${fmtNum(r.usage?.input)}/${fmtNum(r.usage?.output)} טוקנים` : `❌ ${r.error || r.text}`); } }, 'הרץ בדיקה'))));
}

// ---------------- Audit Log ----------------
async function viewAudit() {
  const a = state.audit;
  const rows = await api.get(`/api/audit?q=${encodeURIComponent(a.q)}&sort=${a.sort}&dir=${a.dir}`);
  const th = (label, key) => h('th', { class: key ? 'sort' : '', onclick: key ? () => { a.dir = a.sort === key && a.dir === 'desc' ? 'asc' : 'desc'; a.sort = key; render(); } : null }, label, a.sort === key ? (a.dir === 'desc' ? ' ▼' : ' ▲') : '');
  return h('div', { class: 'grid' },
    h('div', { class: 'toolbar' }, h('input', { placeholder: 'חיפוש: סוכן, פעולה, קובץ, משימה…', value: a.q, onchange: (e) => { a.q = e.target.value; render(); } }), h('span', { class: 'muted small' }, `${rows.length} רשומות`)),
    h('div', { class: 'card' }, rows.length ? h('div', { class: 'scroll', style: 'max-height:70vh' }, h('table', {}, h('thead', {}, h('tr', {}, th('מתי', 'at'), th('מי', 'actor'), th('פעולה', 'action'), th('משימה', 'task'), th('קובץ', 'file'), th('מה השתנה'), th('אישר'), th('בדיקות'))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, fmtTime(r.at)), h('td', {}, agentName(r.actor)), h('td', {}, r.action), h('td', { class: 'mono' }, r.task_id || '—'), h('td', { class: 'mono' }, r.file || '—'), h('td', {}, r.detail || ''), h('td', {}, r.approved_by || '—'), h('td', {}, r.tests || '—')))))) : empty('אין רשומות')));
}

// ---------------- start ----------------
boot();
