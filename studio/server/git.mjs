// Guarded git access for the studio. Hard rules enforced here, not only in prompts:
//  - never push to any remote
//  - never touch the `main` branch (checkout, merge into, reset, delete)
//  - all agent work happens in per-task worktrees on `studio/<task>` branches cut from `revolution`
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export class GitGuardError extends Error {}

export function guardArgs(args) {
  const a = args.map(String);
  if (a.includes('push')) throw new GitGuardError('studio is not allowed to push to any remote');
  const sub = a[0];
  const touchesMain = a.some((x) => x === 'main' || x === 'origin/main' || x === 'refs/heads/main');
  if (touchesMain && ['checkout', 'switch', 'merge', 'reset', 'branch', 'rebase', 'worktree', 'update-ref'].includes(sub)) {
    throw new GitGuardError(`studio is not allowed to run "git ${sub}" against main`);
  }
}

export function git(cwd, args, { allowFail = false } = {}) {
  guardArgs(args);
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err && !allowFail) return reject(Object.assign(new Error(`git ${args.join(' ')}: ${stderr || err.message}`), { stdout, stderr }));
      resolve({ ok: !err, stdout: stdout.trimEnd(), stderr: stderr.trimEnd() });
    });
  });
}

export class Repo {
  constructor({ root, devBranch, worktreesDir }) {
    if (devBranch === 'main') throw new GitGuardError('dev branch can never be main');
    this.root = root;
    this.devBranch = devBranch;
    this.worktreesDir = worktreesDir;
    fs.mkdirSync(worktreesDir, { recursive: true });
  }
  async currentBranch(cwd = this.root) {
    return (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).stdout;
  }
  async assertOnDevBranch() {
    const b = await this.currentBranch();
    if (b !== this.devBranch) throw new GitGuardError(`repo is on "${b}", expected "${this.devBranch}"`);
  }
  branchFor(taskId) {
    return `studio/${taskId}`;
  }
  dirFor(taskId) {
    return path.join(this.worktreesDir, taskId);
  }
  async ensureWorktree(taskId) {
    const dir = this.dirFor(taskId);
    const branch = this.branchFor(taskId);
    if (fs.existsSync(path.join(dir, '.git'))) return { dir, branch, base: (await git(dir, ['merge-base', 'HEAD', this.devBranch])).stdout };
    await git(this.root, ['worktree', 'prune'], { allowFail: true });
    const exists = (await git(this.root, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { allowFail: true })).ok;
    if (exists) await git(this.root, ['worktree', 'add', dir, branch]);
    else await git(this.root, ['worktree', 'add', '-b', branch, dir, this.devBranch]);
    // share installed deps so agents and checks can run tests without a fresh npm install
    const nm = path.join(this.root, 'node_modules');
    if (fs.existsSync(nm) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.symlinkSync(nm, path.join(dir, 'node_modules'), 'junction');
    const base = (await git(dir, ['rev-parse', this.devBranch])).stdout;
    return { dir, branch, base };
  }
  async commitAll(dir, message) {
    await git(dir, ['add', '-A', '--', '.', ':!node_modules']);
    const st = await git(dir, ['diff', '--cached', '--name-status']);
    if (!st.stdout) return null;
    await git(dir, ['-c', 'user.name=AI Game Studio', '-c', 'user.email=studio@localhost', 'commit', '-m', message]);
    return (await git(dir, ['rev-parse', 'HEAD'])).stdout;
  }
  async changedFiles(dir) {
    const r = await git(dir, ['diff', '--name-status', `${this.devBranch}...HEAD`], { allowFail: true });
    return r.stdout ? r.stdout.split('\n').map((l) => { const [s, ...f] = l.split('\t'); return { status: s, file: f.join('\t') }; }) : [];
  }
  async diff(dir, maxChars = 60_000) {
    const r = await git(dir, ['diff', `${this.devBranch}...HEAD`], { allowFail: true });
    return r.stdout.length > maxChars ? r.stdout.slice(0, maxChars) + '\n…[diff truncated]' : r.stdout;
  }
  /** Merge a reviewed task branch into the local dev branch. Never pushes. Aborts cleanly on conflict. */
  async headSha(dir) {
    return (await git(dir, ['rev-parse', 'HEAD'])).stdout;
  }
  async mergeToDev(taskId, message, approvedSha = null) {
    await this.assertOnDevBranch();
    if (approvedSha) {
      const tip = (await git(this.root, ['rev-parse', this.branchFor(taskId)])).stdout;
      if (tip !== approvedSha) throw new GitGuardError(`branch ${this.branchFor(taskId)} moved after review (${tip.slice(0, 8)} ≠ approved ${approvedSha.slice(0, 8)}); merge refused`);
    }
    const dirty = (await git(this.root, ['status', '--porcelain', '--untracked-files=no'])).stdout;
    if (dirty) throw new GitGuardError('working tree of the dev branch has uncommitted changes; merge postponed');
    const r = await git(this.root, ['-c', 'user.name=AI Game Studio', '-c', 'user.email=studio@localhost', 'merge', '--no-ff', '-m', message, approvedSha || this.branchFor(taskId)], { allowFail: true });
    if (!r.ok) {
      await git(this.root, ['merge', '--abort'], { allowFail: true });
      throw new GitGuardError(`merge conflict: ${r.stderr || r.stdout}`.slice(0, 2000));
    }
    return (await git(this.root, ['rev-parse', 'HEAD'])).stdout;
  }
  async removeWorktree(taskId) {
    await git(this.root, ['worktree', 'remove', '--force', this.dirFor(taskId)], { allowFail: true });
  }
  async log(limit = 40) {
    const fmt = '%H%x1f%h%x1f%an%x1f%at%x1f%s';
    const r = await git(this.root, ['log', '--all', `-n${limit}`, `--format=${fmt}`, '--', '.'], { allowFail: true });
    const branches = (await git(this.root, ['branch', '--list', 'studio/*', this.devBranch, '--format=%(refname:short)'], { allowFail: true })).stdout.split('\n').filter(Boolean);
    return {
      branches,
      commits: r.stdout.split('\n').filter(Boolean).map((l) => { const [hash, short, author, at, subject] = l.split('\x1f'); return { hash, short, author, at: Number(at) * 1000, subject }; }),
    };
  }
}
