// Prompt builders and the structured output contract between the orchestrator and the agents.
// Every agent ends its answer with one fenced ```studio-json block; the orchestrator parses only that.
import { MESSAGE_TYPES } from './db.mjs';

export function extractStudioJson(text) {
  if (!text) return null;
  const re = /```studio-json\s*([\s\S]*?)```/g;
  let m;
  let last = null;
  while ((m = re.exec(text))) last = m[1];
  if (last == null) {
    const t = text.trim();
    if (t.startsWith('{') && t.endsWith('}')) last = t;
  }
  if (last == null) return null;
  try {
    return JSON.parse(last);
  } catch {
    return null;
  }
}

const MSG_SHAPE = `"messages": [{"to": "<agent id or admin>", "type": "${MESSAGE_TYPES.join('|')}", "content": "<Hebrew>", "task": {"title": "...", "description": "..."} /* optional: only for type Request, creates a follow-up task for the recipient */}]`;

function inbox(msgs) {
  if (!msgs?.length) return '';
  return `\nUNREAD MESSAGES FOR YOU:\n${msgs.map((m) => `- [${m.type}] from ${m.sender}${m.task_id ? ` (task ${m.task_id})` : ''}: ${m.content}`).join('\n')}\n`;
}

function taskBoard(tasks) {
  if (!tasks.length) return '(no tasks yet)';
  return tasks.slice(-60).map((t) => `- ${t.id} [${t.status}] (${t.assignee || '-'}) ${t.title}${t.depends_on?.length ? ` deps:${t.depends_on.join(',')}` : ''}`).join('\n');
}

export function ceoCommandPrompt({ instruction, tasks, agents, unread }) {
  return `The owner (admin) gave you this instruction:
"""${instruction}"""

CURRENT TASK BOARD:
${taskBoard(tasks)}

AGENT STATUS:
${agents.map((a) => `- ${a.id}: ${a.status}${a.current_task ? ` on ${a.current_task}` : ''}`).join('\n')}
${inbox(unread)}
Inspect the repository as needed (read-only) to ground your plan in the real code. Then decide.
Create only tasks that are concrete, verifiable and sized for one agent session. Use dependsOn (by key) for ordering.
For pure status questions you may create zero tasks and just answer in "reply".
End with exactly one block:
\`\`\`studio-json
{"reply": "<Hebrew answer to the owner>", "decision": "<one-line decision>", "rationale": "<why>",
 "tasks": [{"key": "a", "title": "<Hebrew>", "description": "<precise instructions, files, constraints>", "assignee": "<agent id>",
            "participants": ["<agent ids>"], "priority": 1, "dependsOn": [], "acceptance": "<testable acceptance criteria>"}],
 ${MSG_SHAPE}}
\`\`\``;
}

export function ceoTriagePrompt({ tasks, unread }) {
  return `Escalations or requests arrived for you. Triage them.
CURRENT TASK BOARD:
${taskBoard(tasks)}
${inbox(unread)}
You may: create new tasks, reassign blocked tasks, or reply. End with exactly one block:
\`\`\`studio-json
{"reply": "<Hebrew summary>", "decision": "...", "rationale": "...", "tasks": [...same shape as before...],
 "reassign": [{"taskId": "...", "assignee": "..."}], "unblock": ["<task ids to retry>"], ${MSG_SHAPE}}
\`\`\``;
}

export function ceoReportPrompt({ tasks, issues, runsSummary }) {
  return `Write a short, honest status report for the owner in Hebrew: progress, completed tasks, active agents, problems, blockers,
tests, decisions needed, next step. Distinguish implemented / tested / approved / deployed. Do not invent anything.
TASK BOARD:
${taskBoard(tasks)}
OPEN ISSUES:
${issues.map((i) => `- ${i.id} [${i.severity}] ${i.title}`).join('\n') || '(none)'}
MODEL USAGE: ${runsSummary}
End with: \`\`\`studio-json
{"reply": "<the report>"}
\`\`\``;
}

export function workPrompt({ task, feedback, unread, worktree }) {
  return `You are assigned task ${task.id}: "${task.title}"
DESCRIPTION:
${task.description}
ACCEPTANCE CRITERIA:
${task.acceptance || '(none given – use professional judgement)'}
${task.participants?.length ? `COLLABORATORS: ${task.participants.join(', ')}` : ''}
${worktree ? `You work in an isolated git worktree on branch ${worktree.branch}. Edit files directly; the orchestrator commits and runs the checks.` : 'You have read-only access.'}
${feedback ? `\nFEEDBACK FROM THE PREVIOUS ROUND (must be addressed):\n${feedback}\n` : ''}${inbox(unread)}
Do the work for real. Run the relevant tests yourself when you can. Keep existing behaviour intact.
End with exactly one block:
\`\`\`studio-json
{"status": "done|blocked", "summary": "<Hebrew: what you did and how you verified it>", "artifacts": ["<paths>"],
 "issues": [{"severity": "low|medium|high|critical", "title": "...", "description": "..."}],
 ${MSG_SHAPE}}
\`\`\``;
}

export function reviewPrompt({ task, diff, checks, workSummary }) {
  return `Independent review of task ${task.id}: "${task.title}"
ACCEPTANCE CRITERIA: ${task.acceptance || '(none)'}
AUTHOR (${task.assignee}) SUMMARY: ${workSummary || '(none)'}
OBJECTIVE CHECKS RUN BY THE ORCHESTRATOR:
${checks.map((c) => `- ${c.name}: ${c.ok ? 'PASS' : 'FAIL'}${c.passed != null ? ` (${c.passed} passed, ${c.failed} failed)` : ''}`).join('\n') || '(none)'}
DIFF vs revolution:
\`\`\`diff
${diff || '(no code changes)'}
\`\`\`
You may read files in the worktree for context. Reject if acceptance criteria are not met, existing capabilities regress, or there are real bugs.
End with exactly one block:
\`\`\`studio-json
{"verdict": "approve|reject", "summary": "<Hebrew>", "findings": [{"severity": "low|medium|high|critical", "file": "...", "description": "..."}]}
\`\`\``;
}

export function ceoReviewPrompt({ task, workSummary, review, checks, files }) {
  return `Final CEO review of task ${task.id}: "${task.title}" (assignee ${task.assignee}).
ACCEPTANCE: ${task.acceptance || '(none)'}
WORK SUMMARY: ${workSummary || '(none)'}
FILES CHANGED: ${files.map((f) => `${f.status} ${f.file}`).join(', ') || '(none)'}
CHECKS: ${checks.map((c) => `${c.name}=${c.ok ? 'PASS' : 'FAIL'}`).join(', ') || '(none)'}
INDEPENDENT REVIEW: ${review ? `${review.verdict} – ${review.summary}` : '(not required: no code changes)'}
Approve only if the result really meets the acceptance criteria. Approval merges it into the local revolution branch (never main, never pushed).
End with exactly one block:
\`\`\`studio-json
{"verdict": "approve|reject", "rationale": "<Hebrew>", ${MSG_SHAPE}}
\`\`\``;
}
