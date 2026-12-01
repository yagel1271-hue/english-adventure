// Studio configuration. Everything can be overridden with env vars or studio/studio.config.json.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const STUDIO_DIR = path.resolve(here, '..');
export const REPO_ROOT = path.resolve(STUDIO_DIR, '..');

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

export function loadConfig(overrides = {}) {
  const file = readJson(path.join(STUDIO_DIR, 'studio.config.json'));
  const env = process.env;
  const cfg = {
    host: env.STUDIO_HOST || file.host || '127.0.0.1',
    port: Number(env.STUDIO_PORT || file.port || 4317),
    // Data lives OUTSIDE the repo so worktrees never get picked up by vitest/vite.
    dataDir: env.STUDIO_DATA_DIR || file.dataDir || path.join(os.homedir(), '.english-adventure-studio'),
    repoRoot: env.STUDIO_REPO_ROOT || file.repoRoot || REPO_ROOT,
    devBranch: 'revolution', // fixed on purpose: all studio work lands on revolution only
    // provider: 'auto' | 'claude-code' | 'anthropic-api' | 'none'
    provider: env.STUDIO_PROVIDER || file.provider || 'auto',
    claudeBin: env.STUDIO_CLAUDE_BIN || file.claudeBin || 'claude',
    anthropicBaseUrl: env.STUDIO_ANTHROPIC_BASE_URL || file.anthropicBaseUrl || 'https://api.anthropic.com',
    anthropicKey: env.ANTHROPIC_API_KEY || '',
    maxParallel: Number(env.STUDIO_MAX_PARALLEL || file.maxParallel || 3),
    maxBudgetUsdPerRun: Number(env.STUDIO_MAX_BUDGET_USD || file.maxBudgetUsdPerRun || 3),
    maxReviewRounds: Number(file.maxReviewRounds || 3),
    runTimeoutMs: Number(env.STUDIO_RUN_TIMEOUT_MS || file.runTimeoutMs || 30 * 60_000),
    models: { lead: 'claude-opus-5-5', engineer: 'claude-sonnet-5-5', ...(file.models || {}) },
    // Objective checks run by the orchestrator (not by a model) on every change.
    checks: file.checks || [
      { name: 'vitest', cmd: 'npx', args: ['vitest', 'run'] },
      { name: 'typecheck', cmd: 'npx', args: ['tsc', '-p', 'tsconfig.app.json', '--noEmit'] },
    ],
    // Optional per-model price table (USD per 1M tokens). Without it, cost is shown only when the provider reports it.
    pricing: file.pricing || null,
    adminToken: env.STUDIO_ADMIN_TOKEN || '',
    ...overrides,
  };
  fs.mkdirSync(cfg.dataDir, { recursive: true });
  return cfg;
}
