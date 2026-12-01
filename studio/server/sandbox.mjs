// Defense in depth for code that agents can influence (agent sessions and the checks that run their code).
// It is NOT a full sandbox: for untrusted workloads run the studio inside a container/VM (see studio/README.md).
import fs from 'node:fs';
import path from 'node:path';

const SECRET_KEYS = /^(GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GITHUB_PAT|SSH_AUTH_SOCK|SSH_AGENT_PID|GIT_ASKPASS|SSH_ASKPASS|GIT_SSH|GIT_SSH_COMMAND|GIT_CREDENTIAL_HELPER|NPM_TOKEN|NODE_AUTH_TOKEN|AWS_.*|GOOGLE_APPLICATION_CREDENTIALS|STUDIO_ADMIN_TOKEN)$/;

/** Hooks dir with a pre-push hook that always refuses. Used only for studio processes, not for the owner's own git. */
export function noPushHooksDir(dataDir) {
  const dir = path.join(dataDir, 'no-push-hooks');
  fs.mkdirSync(dir, { recursive: true });
  const hook = path.join(dir, 'pre-push');
  fs.writeFileSync(hook, '#!/bin/sh\necho "AI Game Studio: push is disabled for agents" >&2\nexit 1\n', { mode: 0o755 });
  return dir;
}

/** Environment for agent sessions and checks: secrets removed, pushes broken three ways (pushurl, hooks, no credentials). */
export function agentEnv(dataDir, { keepAnthropicKey = false } = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) if (!SECRET_KEYS.test(k) && (keepAnthropicKey || k !== 'ANTHROPIC_API_KEY')) env[k] = v;
  const cfg = [['remote.origin.pushurl', 'studio-push-disabled://blocked'], ['remote.pushDefault', 'studio-no-remote'], ['core.hooksPath', noPushHooksDir(dataDir)], ['credential.helper', '']];
  env.GIT_CONFIG_COUNT = String(cfg.length);
  cfg.forEach(([k, v], i) => { env[`GIT_CONFIG_KEY_${i}`] = k; env[`GIT_CONFIG_VALUE_${i}`] = v; });
  env.GIT_TERMINAL_PROMPT = '0';
  return env;
}
