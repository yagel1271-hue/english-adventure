import type { Item, Skill, Unit } from '../content';
import { ITEM } from '../content';
import type { Profile, SkillState } from './model';

export const DAY = 24 * 60 * 60 * 1000;
/** Days until next review for each box. Boxes 0-1 are "learning" and come back in the same session. */
export const INTERVAL_DAYS = [0, 0, 1, 3, 7, 21];
export const KNOWN_BOX = 3; // "known" from this box up
export const MAX_LEARNING = 15; // stop adding new words above this many in learning boxes

export function getState(p: Profile, id: string, skill: Skill): SkillState | undefined {
  return p.progress[id]?.[skill];
}

/** Record one answer. Returns the box before and after. Wrong answers go back to box 1 (never below). */
export function record(p: Profile, id: string, skill: Skill, correct: boolean, now = Date.now()) {
  const entry = (p.progress[id] ??= {});
  const s: SkillState = entry[skill] ?? { box: 0, due: now, c: 0, w: 0, last: 0 };
  const before = s.box;
  if (correct) {
    // boxes 0-1 move up right away; from box 2 up, only an answer on or after the due date counts,
    // so "known" really means remembered on different days
    if (s.box < 2 || now >= s.due) s.box = Math.min(5, s.box + 1);
    s.c++;
  } else {
    s.box = 1;
    s.w++;
  }
  s.due = now + INTERVAL_DAYS[s.box] * DAY;
  s.last = now;
  entry[skill] = s;
  return { before, after: s.box };
}

export function maxBox(p: Profile, id: string): number {
  const e = p.progress[id];
  if (!e) return -1; // never seen
  return Math.max(0, ...Object.values(e).map((s) => s!.box));
}

export function boxOf(p: Profile, id: string, skill: Skill): number {
  return p.progress[id]?.[skill]?.box ?? 0;
}

export function minDue(p: Profile, id: string): number {
  const e = p.progress[id];
  if (!e) return Infinity;
  return Math.min(...Object.values(e).map((s) => s!.due));
}

export function totals(p: Profile, id: string) {
  const e = p.progress[id];
  let c = 0, w = 0;
  if (e) for (const s of Object.values(e)) { c += s!.c; w += s!.w; }
  return { c, w };
}

export function isSeen(p: Profile, id: string) {
  return !!p.progress[id];
}

export function isKnown(p: Profile, id: string) {
  return maxBox(p, id) >= KNOWN_BOX;
}

/** A word is "hard" after 3+ mistakes when mistakes are at least half of the answers. */
export function isHard(p: Profile, id: string) {
  const { c, w } = totals(p, id);
  return w >= 3 && w * 2 >= c;
}

/** How many seen items are still in learning boxes (0-1). Used to avoid flooding the child. */
export function learningLoad(p: Profile): number {
  let n = 0;
  for (const id of Object.keys(p.progress)) if (ITEM[id] && maxBox(p, id) <= 1) n++;
  return n;
}

export function knownItems(p: Profile): Item[] {
  return Object.keys(p.progress).filter((id) => ITEM[id] && isKnown(p, id)).map((id) => ITEM[id]);
}

/** Items the child has learned (box 2+ in some skill) - shown to parents as "learned". */
export function learnedCount(p: Profile): number {
  return Object.keys(p.progress).filter((id) => ITEM[id] && maxBox(p, id) >= 2).length;
}

export function dueReviewItems(p: Profile, now = Date.now()): string[] {
  return Object.keys(p.progress)
    .filter((id) => ITEM[id] && maxBox(p, id) >= 2 && minDue(p, id) <= now)
    .sort((a, b) => minDue(p, a) - minDue(p, b));
}

/** Unit progress 0..1. Word units: share of items that reached box 2. Story/dialogue units: share completed. */
export function unitProgress(p: Profile, u: Unit): number {
  const doneText = (s: string) => ((p.progress[s]?.use?.c ?? 0) + (p.progress[s]?.read?.c ?? 0)) > 0;
  if (u.stories?.length) return u.stories.filter(doneText).length / u.stories.length;
  if (u.dialogues?.length) return u.dialogues.filter(doneText).length / u.dialogues.length;
  if (u.instructions) return Math.min(1, (p.units[u.id]?.runs ?? 0) / 2);
  if (!u.items.length) return 0;
  return u.items.filter((id) => maxBox(p, id) >= 2).length / u.items.length;
}

// ---------- proven mastery ----------
/** Skills of an item that reached the "known" box. Box 3+ is only reachable with a correct answer on a later day. */
export function provenSkills(p: Profile, id: string): Skill[] {
  const e = p.progress[id];
  if (!e) return [];
  return (Object.entries(e) as [Skill, SkillState][]).filter(([, s]) => s.box >= KNOWN_BOX).map(([k]) => k);
}

/**
 * Proven mastery of an item: remembered on different days, in at least two different skills
 * (for example: recognised by ear AND read without a picture). One skill is not enough.
 */
export function isMastered(p: Profile, id: string): boolean {
  return provenSkills(p, id).length >= 2;
}

/** Share of a unit's items with proven mastery (0..1). Story, dialogue and instruction units use their own rule. */
export function unitMastery(p: Profile, u: Unit): number {
  if (u.stories?.length || u.dialogues?.length || u.instructions) {
    const runs = p.units[u.id]?.runs ?? 0;
    return unitProgress(p, u) >= 1 && runs >= 3 ? 1 : 0;
  }
  if (!u.items.length) return 0;
  return u.items.filter((id) => isMastered(p, id)).length / u.items.length;
}

export function masteredCount(p: Profile): number {
  return Object.keys(p.progress).filter((id) => ITEM[id] && isMastered(p, id)).length;
}
