import type { Item } from './types';
import { WORDS, LETTERS, RHYMES } from './words';
import { SENTENCES } from './sentences';
import { STORIES, DIALOGUES, RIDDLES } from './stories';
import { ZONES } from './zones';

export * from './types';
export { ZONES, ZONE_BY_ID, findUnit, RANKS, SHOP } from './zones';
export { STORIES, DIALOGUES, RIDDLES } from './stories';
export { tokenize } from './sentences';

export const ALL_ITEMS: Item[] = [...LETTERS, ...WORDS, ...SENTENCES];
export const ITEM: Record<string, Item> = Object.fromEntries(ALL_ITEMS.map((i) => [i.id, i]));
export const STORY = Object.fromEntries(STORIES.map((s) => [s.id, s]));
export const DIALOGUE = Object.fromEntries(DIALOGUES.map((d) => [d.id, d]));
export const RIDDLES_BY_ANSWER: Record<string, typeof RIDDLES> = {};
for (const r of RIDDLES) (RIDDLES_BY_ANSWER[r.answer] ??= []).push(r);

/** Rhyme partner for each first word of a rhyming pair. */
export const RHYME: Record<string, string> = Object.fromEntries(RHYMES);

/** Which zone an item is taught in (first occurrence). */
export const ITEM_ZONE: Record<string, string> = {};
for (const z of ZONES) for (const u of z.units) for (const id of u.items) ITEM_ZONE[id] ??= z.id;

/** Content check: returns a list of problems (empty = valid). Run in tests. */
export function validateContent(): string[] {
  const errs: string[] = [];
  const seenIds = new Set<string>();
  for (const i of ALL_ITEMS) {
    if (seenIds.has(i.id)) errs.push('duplicate id ' + i.id);
    seenIds.add(i.id);
    if (!i.en || !i.he || !i.icon) errs.push('missing field in ' + i.id);
  }
  const wordIcons = new Map<string, string>();
  for (const i of [...WORDS]) {
    if (wordIcons.has(i.icon)) errs.push(`icon ${i.icon} used by ${wordIcons.get(i.icon)} and ${i.id}`);
    wordIcons.set(i.icon, i.id);
  }
  for (const z of ZONES)
    for (const u of z.units) {
      for (const id of u.items) if (!ITEM[id]) errs.push(`unit ${u.id}: unknown item ${id}`);
      for (const id of u.stories ?? []) if (!STORY[id]) errs.push(`unit ${u.id}: unknown story ${id}`);
      for (const id of u.dialogues ?? []) if (!DIALOGUE[id]) errs.push(`unit ${u.id}: unknown dialogue ${id}`);
      if (u.games.includes('riddle')) for (const id of u.items) if (u.games.length === 1 && !RIDDLES_BY_ANSWER[id]) errs.push(`unit ${u.id}: no riddle for ${id}`);
    }
  for (const r of RIDDLES) if (!ITEM[r.answer]) errs.push('riddle answer unknown ' + r.answer);
  for (const [a, b] of RHYMES) if (!ITEM[a] || !ITEM[b]) errs.push('rhyme unknown ' + a + '/' + b);
  for (const s of STORIES) for (const q of s.questions) if (q.answer >= q.options.length) errs.push('bad answer in ' + s.id);
  return errs;
}
