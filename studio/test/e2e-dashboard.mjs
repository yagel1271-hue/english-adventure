// Browser E2E for the Control Center (Playwright). TEST-ONLY: drives the real server + orchestrator with the
// ScriptedProvider (shown in the UI as provider "scripted-test"), so every screen is exercised with real pipeline data.
// Usage: node studio/test/e2e-dashboard.mjs [screenshotDir]
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from '@playwright/test';
import { createServer } from '../server/http.mjs';
import { setup, until, json } from './helpers.mjs';

const outDir = process.argv[2] || path.join(process.cwd(), 'studio-e2e-shots');
fs.mkdirSync(outDir, { recursive: true });

let n = 0;
const { orch, store, cfg, repo } = setup(async ({ prompt, cwd }) => {
  await new Promise((r) => setTimeout(r, 250)); // let the UI observe live states
  if (prompt.includes('The owner (admin) gave you')) return json({ reply: 'קיבלתי. פירקתי לשתי משימות: מימוש ובדיקות.', decision: 'פיצול למימוש ובדיקות', rationale: 'תלות ברורה', tasks: [
    { key: 'a', title: 'הוספת מודול חשבון דטרמיניסטי', description: 'src/math/checker.ts', assignee: 'math', participants: ['qa', 'pedagogy'], priority: 1, acceptance: 'בודק דטרמיניסטי' },
    { key: 'b', title: 'בדיקות למודול החשבון', description: 'tests', assignee: 'qa', priority: 2, dependsOn: ['a'], acceptance: 'כיסוי מלא' },
    { key: 'c', title: 'סקירת פרטיות לקול', description: 'review', assignee: 'security', priority: 3, acceptance: 'רשימת ממצאים' }],
    messages: [{ to: 'pedagogy', type: 'Request', content: 'אנא אשר את רמות הקושי לגילאי 8–12' }] });
  if (prompt.includes('You are assigned task')) {
    n++;
    if (cwd.includes('worktrees')) { fs.mkdirSync(path.join(cwd, 'src/math'), { recursive: true }); fs.appendFileSync(path.join(cwd, `src/math/file${n}.ts`), `export const v${n} = ${n};\n`); }
    return json({ status: 'done', summary: 'בוצע ונבדק', artifacts: [], messages: [{ to: 'reviewer', type: 'Request', content: 'מוכן לביקורת' }] });
  }
  if (prompt.includes('Independent review')) return json({ verdict: n === 1 ? 'reject' : 'approve', summary: n === 1 ? 'חסר טיפול בחלוקה באפס' : 'מאושר', findings: n === 1 ? [{ severity: 'medium', file: 'src/math/file1.ts', description: 'division by zero' }] : [] });
  if (prompt.includes('Final CEO review')) return json({ verdict: 'approve', rationale: 'עומד בקריטריונים' });
  if (prompt.includes('status report')) return json({ reply: 'דוח מצב: 2 משימות הושלמו.' });
  return json({ reply: 'טופל', tasks: [] });
});
orch.start(150);
const token = 'e2e-token';
const server = createServer({ cfg, store, orch, repo, token });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch(process.env.STUDIO_E2E_CHROME ? { executablePath: process.env.STUDIO_E2E_CHROME } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'he-IL' });
const errors = [];
// 401 (before login / wrong token) and 409 (confirmation round-trip) are expected protocol responses.
page.on('console', (m) => m.type() === 'error' && !/status of (401|409)/.test(m.text()) && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
const results = [];
const check = (name, ok) => { results.push({ name, ok: !!ok }); console.log(`${ok ? '✔' : '✘'} ${name}`); };

await page.goto(base);
await page.fill('#token', 'wrong');
await page.click('#loginForm button');
await page.waitForSelector('#loginErr:text("קוד מנהל שגוי")');
check('wrong admin token rejected', true);
await page.fill('#token', token);
await page.click('#loginForm button');
await page.waitForSelector('#app:not(.hidden)');
await page.waitForSelector('#conn.live');
check('login + live SSE connection', true);
await page.screenshot({ path: path.join(outDir, '01_overview_empty.png'), fullPage: true });

// send a real command through the UI and watch it flow live
await page.goto(`${base}/#command`);
await page.fill('#cmdBox', 'הוסף מערכת חשבון והפעל בדיקות');
await page.click('text=שליחה למנכ"ל');
await page.waitForSelector('.bubble.ceo', { timeout: 15000 });
check('CEO reply arrives live in Command Center', true);
await until(() => store.tasks().length === 3 && store.tasks().every((t) => ['Completed'].includes(t.status)), { timeout: 60000 });
await page.waitForTimeout(800);
await page.screenshot({ path: path.join(outDir, '08_command_center.png'), fullPage: true });

const shots = [['overview', '01_overview'], ['agents', '02_agents'], ['comms', '03_live_communication'], ['graph', '04_network_graph'], ['tasks', '05_task_manager'], ['dev', '06_dev_activity'], ['resources', '07_resources'], ['audit', '09_audit_log']];
for (const [route, file] of shots) {
  await page.goto(`${base}/#${route}`);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(outDir, `${file}.png`), fullPage: true });
}
await page.goto(`${base}/#overview`);
await page.waitForTimeout(500);
check('overview shows 3 completed tasks', (await page.textContent('.grid.cols-4')).includes('3'));
await page.goto(`${base}/#comms`);
await page.waitForTimeout(500);
const commsText = await page.textContent('#view');
check('live communication shows Rejection + Approval + Task Assignment', ['Rejection', 'Approval', 'Task Assignment'].every((t) => commsText.includes(t)));
await page.goto(`${base}/#tasks`);
await page.waitForTimeout(500);
await page.click('.tcard >> nth=0');
await page.waitForSelector('#modal:not(.hidden)');
await page.screenshot({ path: path.join(outDir, '05b_task_detail.png'), fullPage: true });
check('task detail shows history + full conversation', (await page.textContent('#modalBody')).includes('השיחה המלאה'));
await page.click('#modalClose');
await page.goto(`${base}/#agents`);
await page.waitForTimeout(400);
page.once('dialog', (d) => d.accept());
await page.click('.agent-card >> nth=1');
await page.waitForSelector('#modal:not(.hidden)');
await page.screenshot({ path: path.join(outDir, '02b_agent_card.png'), fullPage: true });
await page.click('text=■ Stop Agent');
await page.waitForTimeout(600);
check('stop agent (with confirmation) works', store.agent(store.agents()[1].id).status === 'stopped');
await page.click('text=↻ Restart Agent');
await page.waitForTimeout(400);
check('restart agent works', store.agent(store.agents()[1].id).status !== 'stopped');
await page.click('#modalClose');
await page.click('#btnPause');
await page.waitForSelector('#pausedBadge:not(.hidden)');
check('Pause All reflected in UI', store.getKv('paused') === true);
await page.click('#btnResume');
await page.waitForSelector('#pausedBadge.hidden', { state: 'attached' });
check('Resume All', store.getKv('paused') === false);
await page.goto(`${base}/#audit`);
await page.fill('.toolbar input', 'merge');
await page.press('.toolbar input', 'Enter');
await page.waitForTimeout(500);
check('audit search works', (await page.textContent('#view')).includes('merge'));
// tablet layout
await page.setViewportSize({ width: 820, height: 1180 });
await page.goto(`${base}/#tasks`);
await page.waitForTimeout(500);
await page.screenshot({ path: path.join(outDir, '10_tablet_tasks.png') });
check('no console errors', errors.length === 0);
if (errors.length) console.log(errors);

await browser.close();
server.closeAllConnections?.();
server.close();
await orch.stop();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed. Screenshots: ${outDir}`);
process.exit(failed.length ? 1 : 0);
