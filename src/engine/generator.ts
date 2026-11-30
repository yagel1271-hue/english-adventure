import type { Dialogue, GameType, Item, Riddle, Skill, Story, Unit, Zone } from '../content';
import { ALL_ITEMS, DIALOGUE, ITEM, RHYME, RIDDLES_BY_ANSWER, STORY, tokenize } from '../content';
import type { Profile } from './model';
import { dueReviewItems, isHard, isSeen, learningLoad, maxBox, minDue, MAX_LEARNING } from './srs';

export type Rng = () => number;

export interface SceneObj { id: string; icon: string; label: string }

export type Task =
  | { kind: 'intro'; item: Item }
  | { kind: 'listen'; item: Item; options: Item[] }
  | { kind: 'picture'; item: Item; options: Item[] }
  | { kind: 'firstLetter'; item: Item; options: Item[] }
  | { kind: 'caseMatch'; items: Item[] }
  | { kind: 'match'; items: Item[] }
  | { kind: 'memory'; items: Item[] }
  | { kind: 'missing'; item: Item; blanks: number[]; letters: string[] }
  | { kind: 'build'; item: Item; tokens: string[] }
  | { kind: 'sentenceChoice'; item: Item; options: Item[] }
  | { kind: 'speak'; item: Item }
  | { kind: 'riddle'; item: Item; riddle: Riddle; options: Item[] }
  | { kind: 'rhyme'; item: Item; partner: Item; options: Item[] }
  | { kind: 'instruction'; scene: SceneObj[]; text: string; he: string; steps: string[] }
  | { kind: 'story'; story: Story }
  | { kind: 'dialogue'; dialogue: Dialogue }
  | { kind: 'soundIntro'; item: Item } // a new letter SOUND (phonics), no answer
  | { kind: 'sound'; item: Item; options: Item[] } // hear a sound, pick the letter
  | { kind: 'blend'; item: Item; options: Item[] } // blend c-a-t, pick the picture
  | { kind: 'decode'; item: Item; options: Item[] } // read the word (no picture, no sound), pick the picture
  | { kind: 'spell'; item: Item }; // type the word from memory

/** One answer the runner records: which item, which skill, right or wrong. */
export interface Result { id: string; skill: Skill; correct: boolean }

export const SKILL_OF: Record<Task['kind'], Skill> = {
  intro: 'meaning', soundIntro: 'phonics', listen: 'listen', picture: 'meaning', firstLetter: 'phonics', caseMatch: 'read',
  match: 'meaning', memory: 'meaning', missing: 'write', build: 'use', sentenceChoice: 'listen', speak: 'speak',
  riddle: 'use', instruction: 'use', story: 'use', dialogue: 'use', rhyme: 'phonics',
  sound: 'phonics', blend: 'phonics', decode: 'read', spell: 'write',
};

/** Consonant-vowel-consonant words that can be read by blending letter sounds (cat, sun, pig). */
export function isCVC(item: Item) {
  return item.kind === 'word' && /^[bcdfghjklmnprstvwz][aeiou][bcdfgklmnpstxz]$/.test(item.en);
}
const spellable = (item: Item) => item.kind === 'word' && /^[a-z]{2,6}$/.test(item.en);

// ---------- helpers ----------
export function shuffle<T>(arr: T[], rng: Rng = Math.random): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = <T,>(arr: T[], rng: Rng) => arr[Math.floor(rng() * arr.length)];

/** Distractors: same category first, never the same icon or text as the answer or each other. */
export function distractors(item: Item, n: number, rng: Rng, pool?: Item[]): Item[] {
  const candidates = (pool ?? ALL_ITEMS).filter((x) => x.kind === item.kind && x.id !== item.id);
  const sameCat = shuffle(candidates.filter((x) => x.cat === item.cat), rng);
  const other = shuffle(candidates.filter((x) => x.cat !== item.cat), rng);
  const out: Item[] = [];
  const icons = new Set([item.icon]);
  const texts = new Set([item.en.toLowerCase()]);
  for (const x of [...sameCat, ...other]) {
    if (out.length >= n) break;
    if (icons.has(x.icon) || texts.has(x.en.toLowerCase())) continue;
    icons.add(x.icon);
    texts.add(x.en.toLowerCase());
    out.push(x);
  }
  return out;
}

function options(item: Item, n: number, rng: Rng): Item[] {
  return shuffle([item, ...distractors(item, n - 1, rng)], rng);
}

const LETTERS_AZ = 'abcdefghijklmnopqrstuvwxyz';

export function makeMissing(item: Item, level: number, rng: Rng): Task {
  const word = item.en;
  const positions = [...word].map((ch, i) => (/[a-z]/i.test(ch) ? i : -1)).filter((i) => i >= 0);
  const want = positions.length <= 3 ? 1 : level >= 4 && positions.length >= 6 ? 3 : 2;
  const blanks = shuffle(positions, rng).slice(0, want).sort((a, b) => a - b);
  const needed = blanks.map((i) => word[i].toLowerCase());
  const extra = shuffle([...LETTERS_AZ].filter((l) => !needed.includes(l)), rng).slice(0, Math.max(2, 5 - needed.length));
  return { kind: 'missing', item, blanks, letters: shuffle([...needed, ...extra], rng) };
}

export function makeBuild(item: Item, rng: Rng): Task {
  const { tokens } = tokenize(item.en);
  let sh = shuffle(tokens, rng);
  for (let k = 0; k < 5 && sh.join(' ') === tokens.join(' ') && tokens.length > 1; k++) sh = shuffle(tokens, rng);
  return { kind: 'build', item, tokens: sh };
}

/**
 * Pick a game for one item. The level (0..5, the item's best box) decides which games fit;
 * among them the game that trains the item's WEAKEST skill is preferred (adaptive learning),
 * so a word the child recognises in pictures but cannot read yet gets a reading task, and so on.
 */
export function gameFor(item: Item, level: number, allowed: GameType[], rng: Rng, skillBox?: Partial<Record<Skill, number>>): Task | null {
  const can = (g: GameType) => allowed.includes(g);
  const byLevel: GameType[][] = [
    ['listen', 'picture', 'firstLetter', 'sentenceChoice', 'sound', 'blend'],
    ['listen', 'picture', 'firstLetter', 'sentenceChoice', 'riddle', 'rhyme', 'sound', 'blend', 'decode', 'caseMatch'],
    ['picture', 'riddle', 'rhyme', 'sentenceChoice', 'missing', 'build', 'listen', 'decode', 'blend', 'sound', 'spell'],
    ['missing', 'build', 'riddle', 'decode', 'sentenceChoice', 'spell', 'sound'],
  ];
  const wanted = byLevel[Math.min(3, Math.max(0, level))];
  const fits = (g: GameType) =>
    can(g) &&
    (g !== 'riddle' || !!RIDDLES_BY_ANSWER[item.id]) &&
    (g !== 'rhyme' || !!RHYME[item.id]) &&
    (g !== 'firstLetter' || item.kind === 'letter') &&
    (g !== 'sound' || item.kind === 'letter') &&
    (g !== 'caseMatch' || false) && // caseMatch is a group game, never a single-item task
    (g !== 'blend' || isCVC(item)) &&
    (g !== 'decode' || item.kind !== 'letter') &&
    (g !== 'spell' || spellable(item)) &&
    (g !== 'sentenceChoice' || item.kind === 'sentence') &&
    (g !== 'build' || item.kind === 'sentence') &&
    (g !== 'missing' || item.kind === 'word') &&
    (g !== 'picture' || item.kind !== 'sentence');
  let choices = wanted.filter(fits);
  if (!choices.length) choices = (['listen', 'picture', 'firstLetter', 'sound', 'sentenceChoice', 'decode', 'riddle', 'rhyme', 'blend', 'missing', 'build', 'spell'] as GameType[]).filter(fits);
  if (!choices.length) return null;
  let g: GameType;
  if (skillBox) {
    // weakest skill first, with some randomness so play stays varied
    const scored = choices.map((c) => ({ c, s: (skillBox[SKILL_OF[c as Task['kind']]] ?? -1) + rng() * 1.6 }));
    scored.sort((a, b) => a.s - b.s);
    g = scored[0].c;
  } else g = pick(choices, rng);
  return makeTask(g, item, level, rng);
}

/** The box of every skill of an item (missing skill = -1, never practised). */
export function skillBoxes(p: Profile, id: string): Partial<Record<Skill, number>> {
  const e = p.progress[id] ?? {};
  const out: Partial<Record<Skill, number>> = {};
  for (const [k, v] of Object.entries(e)) out[k as Skill] = v!.box;
  return out;
}

export function makeTask(g: GameType, item: Item, level: number, rng: Rng): Task {
  switch (g) {
    case 'listen': return { kind: 'listen', item, options: options(item, level <= 0 ? 3 : 4, rng) };
    case 'picture': return { kind: 'picture', item, options: options(item, level <= 0 ? 3 : 4, rng) };
    case 'firstLetter': return { kind: 'firstLetter', item, options: options(item, 3, rng) };
    case 'sentenceChoice': return { kind: 'sentenceChoice', item, options: options(item, 3, rng) };
    case 'riddle': return { kind: 'riddle', item, riddle: pick(RIDDLES_BY_ANSWER[item.id], rng), options: options(item, 3, rng) };
    case 'rhyme': {
      const partner = ITEM[RHYME[item.id]];
      const rhymeWords = new Set(Object.values(RHYME));
      const others = distractors(partner, 6, rng).filter((x) => x.kind === 'word' && !rhymeWords.has(x.id) && x.id !== item.id).slice(0, 2);
      return { kind: 'rhyme', item, partner, options: shuffle([partner, ...others], rng) };
    }
    case 'missing': return makeMissing(item, level, rng);
    case 'build': return makeBuild(item, rng);
    case 'speak': return { kind: 'speak', item };
    case 'sound': return { kind: 'sound', item, options: soundOptions(item, rng) };
    case 'blend': return { kind: 'blend', item, options: options(item, 3, rng) };
    case 'decode': return { kind: 'decode', item, options: options(item, level <= 1 ? 3 : 4, rng) };
    case 'spell': return { kind: 'spell', item };
    default: return { kind: 'listen', item, options: options(item, 3, rng) };
  }
}

/** Letters whose sounds are easy to tell apart from the target sound. */
function soundOptions(item: Item, rng: Rng): Item[] {
  const same: Record<string, string> = { c: 'k', k: 'c' };
  const others = shuffle(ALL_ITEMS.filter((x) => x.kind === 'letter' && x.id !== item.id && x.en !== same[item.en]), rng).slice(0, 2);
  return shuffle([item, ...others], rng);
}

// ---------- instructions (castle) ----------
const COLOR_IDS = ['c_red', 'c_blue', 'c_green', 'c_yellow', 'c_purple', 'c_orange'];
const ANIMALS = ['cow', 'pig', 'dog', 'cat', 'horse', 'duck', 'rabbit', 'sheep'];
const FOODS = ['apple', 'banana', 'carrot', 'cookie', 'bread', 'cheese', 'corn', 'egg'];
const he = (id: string) => ITEM[id].he;

export function makeInstruction(rng: Rng): Task {
  const t = Math.floor(rng() * 4);
  const obj = (id: string): SceneObj => ({ id, icon: ITEM[id].icon, label: ITEM[id].en });
  if (t === 0) {
    const cs = shuffle(COLOR_IDS, rng).slice(0, 4);
    const target = cs[0];
    return { kind: 'instruction', scene: shuffle(cs.map(obj), rng), text: `Tap the ${ITEM[target].en} block.`, he: `לחצו על הקובייה בצבע ${he(target)}.`, steps: [target] };
  }
  if (t === 1) {
    const as = shuffle(ANIMALS, rng).slice(0, 4);
    return { kind: 'instruction', scene: shuffle(as.map(obj), rng), text: `Tap the ${ITEM[as[0]].en}.`, he: `לחצו על ה${he(as[0])}.`, steps: [as[0]] };
  }
  if (t === 2) {
    const fs = shuffle(FOODS, rng).slice(0, 3);
    return { kind: 'instruction', scene: shuffle([...fs.map(obj), obj('box')], rng), text: `Put the ${ITEM[fs[0]].en} in the box.`, he: `שימו את ה${he(fs[0])} בקופסה. (קודם לוחצים על האוכל, אחר כך על הקופסה)`, steps: [fs[0], 'box'] };
  }
  const fs = shuffle(FOODS, rng).slice(0, 2);
  const as = shuffle(ANIMALS, rng).slice(0, 2);
  return { kind: 'instruction', scene: shuffle([...fs, ...as].map(obj), rng), text: `Give the ${ITEM[fs[0]].en} to the ${ITEM[as[0]].en}.`, he: `תנו את ה${he(fs[0])} ל${he(as[0])}. (קודם האוכל, אחר כך החיה)`, steps: [fs[0], as[0]] };
}

// ---------- runs ----------
export interface RunPlan { tasks: Task[] }

function levelOf(p: Profile, id: string) {
  return Math.max(0, maxBox(p, id));
}

/**
 * Build one run (a short lesson, ~8-10 tasks) for a unit.
 * New items get an intro card first. New items are limited by the pace setting and by how many
 * items are still being learned, so the child is never flooded.
 */
export function planUnitRun(p: Profile, unit: Unit, rng: Rng = Math.random): RunPlan {
  if (unit.stories?.length) {
    const todo = unit.stories.filter((s) => !(p.progress[s]?.use?.c || p.progress[s]?.read?.c));
    const ids = [...shuffle(todo, rng), ...shuffle(unit.stories.filter((s) => !todo.includes(s)), rng)].slice(0, 2);
    return { tasks: ids.map((id) => ({ kind: 'story', story: STORY[id] })) };
  }
  if (unit.dialogues?.length) {
    const todo = unit.dialogues.filter((s) => !(p.progress[s]?.use?.c || p.progress[s]?.read?.c));
    const ids = [...shuffle(todo, rng), ...shuffle(unit.dialogues.filter((s) => !todo.includes(s)), rng)].slice(0, 2);
    return { tasks: ids.map((id) => ({ kind: 'dialogue', dialogue: DIALOGUE[id] })) };
  }
  if (unit.instructions) return { tasks: Array.from({ length: 7 }, () => makeInstruction(rng)) };

  const items = unit.items.map((id) => ITEM[id]);
  const games = unit.games;

  // Single-game units (riddles, rhymes)
  if (games.length === 1 && (games[0] === 'riddle' || games[0] === 'rhyme')) {
    // least-known items first, so every item gets practised
    const sel = shuffle(items, rng).sort((a, b) => maxBox(p, a.id) - maxBox(p, b.id)).slice(0, 7);
    return { tasks: shuffle(sel, rng).map((it) => makeTask(games[0], it, 2, rng)) };
  }

  const unseen = items.filter((i) => !isSeen(p, i.id));
  const seen = items.filter((i) => isSeen(p, i.id));
  const load = learningLoad(p);
  let newCount = load > MAX_LEARNING ? 2 : p.settings.pace;
  if (seen.length < 3 && load <= MAX_LEARNING) newCount = Math.max(newCount, Math.min(4, unseen.length));
  const newItems = unseen.slice(0, Math.min(newCount, unseen.length));

  // review inside the unit: weakest and most overdue first
  const reviewSorted = [...seen].sort((a, b) => levelOf(p, a.id) - levelOf(p, b.id) || minDue(p, a.id) - minDue(p, b.id));
  const reviewItems = reviewSorted.slice(0, Math.max(3, 9 - newItems.length));

  const tasks: Task[] = [];
  const pending: Task[] = [];
  // intros interleaved with a first easy task for each new item
  const phonicsUnit = games.includes('sound') && !games.includes('listen');
  newItems.forEach((it, i) => {
    tasks.push(phonicsUnit && it.kind === 'letter' ? { kind: 'soundIntro', item: it } : { kind: 'intro', item: it });
    const first = gameFor(it, 0, games, rng);
    if (first) pending.push(first);
    if (i % 2 === 1) tasks.push(...pending.splice(0));
  });
  tasks.push(...pending.splice(0));

  const reviewTasks = reviewItems.map((it) => gameFor(it, levelOf(p, it.id), games, rng, skillBoxes(p, it.id))).filter(Boolean) as Task[];
  tasks.push(...shuffle(reviewTasks, rng));

  // one group game with 4-6 items the child has met
  const met = [...newItems, ...seen];
  const groupGames = (['match', 'memory', 'caseMatch'] as GameType[]).filter((g) => games.includes(g));
  if (groupGames.length && met.length >= 4) {
    const g = pick(groupGames, rng);
    const n = g === 'memory' ? 6 : 4;
    const groupItems = uniqueIcons(shuffle(met, rng)).slice(0, Math.min(n, met.length));
    if (groupItems.length >= 3) tasks.push({ kind: g as 'match', items: groupItems });
  }

  // one speaking task (listen and repeat, or recognition if enabled)
  if (games.includes('speak') && met.length) {
    const candidates = [...met].sort((a, b) => levelOf(p, b.id) - levelOf(p, a.id));
    tasks.push({ kind: 'speak', item: candidates[Math.floor(rng() * Math.min(3, candidates.length))] });
  }
  return { tasks };
}

function uniqueIcons(items: Item[]): Item[] {
  const seen = new Set<string>();
  return items.filter((i) => (seen.has(i.icon) ? false : (seen.add(i.icon), true)));
}

/** Boss challenge: 10 mixed tasks over the whole zone, no intros. */
export function planBoss(p: Profile, zone: Zone, rng: Rng = Math.random): RunPlan {
  const tasks: Task[] = [];
  const stories = zone.units.flatMap((u) => u.stories ?? []);
  const dialogues = zone.units.flatMap((u) => u.dialogues ?? []);
  if (stories.length) tasks.push({ kind: 'story', story: STORY[pick(stories, rng)] });
  if (dialogues.length) tasks.push(...shuffle(dialogues, rng).slice(0, 2).map((id) => ({ kind: 'dialogue' as const, dialogue: DIALOGUE[id] })));
  if (zone.units.some((u) => u.instructions)) for (let i = 0; i < 2; i++) tasks.push(makeInstruction(rng));

  const pool = zone.units.flatMap((u) => u.items.map((id) => ({ item: ITEM[id], games: u.games })));
  const want = Math.max(4, 10 - tasks.length);
  for (const { item, games } of shuffle(pool, rng).slice(0, want)) {
    const g = games.filter((x) => !['speak', 'match', 'memory', 'caseMatch'].includes(x));
    const t = gameFor(item, Math.max(1, levelOf(p, item.id)), g.length ? g : games, rng, skillBoxes(p, item.id));
    if (t) tasks.push(t);
  }
  return { tasks: shuffle(tasks, rng) };
}

/** Daily treasure chest: due reviews and hard words from anywhere. */
export function planReview(p: Profile, rng: Rng = Math.random, now = Date.now()): RunPlan {
  const due = dueReviewItems(p, now);
  const hard = Object.keys(p.progress).filter((id) => ITEM[id] && isHard(p, id) && !due.includes(id));
  const ids = [...due.slice(0, 6), ...shuffle(hard, rng).slice(0, 2)];
  const all: GameType[] = ['listen', 'picture', 'firstLetter', 'sound', 'sentenceChoice', 'decode', 'riddle', 'rhyme', 'blend', 'missing', 'build', 'spell'];
  const tasks = ids.map((id) => gameFor(ITEM[id], levelOf(p, id), all, rng, skillBoxes(p, id))).filter(Boolean) as Task[];
  return { tasks };
}

export function reviewCount(p: Profile, now = Date.now()) {
  return dueReviewItems(p, now).length;
}
