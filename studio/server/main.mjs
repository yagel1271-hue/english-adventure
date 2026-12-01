#!/usr/bin/env node
// AI Game Studio – entry point.  Usage:  npm run studio
import path from 'node:path';
import { loadConfig } from './config.mjs';
import { Store } from './db.mjs';
import { Repo } from './git.mjs';
import { createProvider, killAllChildren } from './providers.mjs';
import { Orchestrator } from './orchestrator.mjs';
import { createServer, loadOrCreateAdminToken } from './http.mjs';

const cfg = loadConfig();
const store = new Store(path.join(cfg.dataDir, 'studio.db'));
const repo = new Repo({ root: cfg.repoRoot, devBranch: cfg.devBranch, worktreesDir: path.join(cfg.dataDir, 'worktrees') });

let provider = null;
try {
  provider = await createProvider(cfg);
  store.setKv('providerError', provider ? null : 'לא נמצא ספק מודל: התקינו Claude Code (הפקודה claude) והתחברו, או הגדירו ANTHROPIC_API_KEY.');
} catch (e) {
  store.setKv('providerError', e.message);
}

const orch = new Orchestrator({ store, repo, provider, cfg });
orch.init();
orch.start();

try {
  await repo.assertOnDevBranch();
} catch (e) {
  store.issue({ severity: 'high', title: 'המאגר לא נמצא על ענף revolution', description: `${e.message}. שילוב משימות מושהה עד שהמאגר יחזור ל-revolution.` });
}

const token = loadOrCreateAdminToken(cfg);
const server = createServer({ cfg, store, orch, repo, token });
server.listen(cfg.port, cfg.host, () => {
  console.log(`\nAI Game Studio – Control Center:  http://${cfg.host}:${cfg.port}/`);
  console.log(`Provider: ${provider ? `${provider.name}${provider.version ? ' ' + provider.version : ''}` : 'NONE – agents cannot run (see studio/README.md)'}`);
  console.log(`Admin token: ${cfg.adminToken ? '(from STUDIO_ADMIN_TOKEN)' : path.join(cfg.dataDir, 'admin-token')}`);
  console.log(`Data: ${cfg.dataDir}\n`);
});

async function shutdown() {
  killAllChildren();
  await orch.stop();
  server.close();
  store.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('exit', killAllChildren);
process.on('uncaughtException', (e) => { try { store.event('studio.error', { error: `uncaught: ${e.message}` }); } catch { /* closed */ } console.error(e); });
