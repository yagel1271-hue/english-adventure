// World (3D) progress: quests, gear, bosses. Pure functions on the Profile, no rendering.
import { ITEM, ZONE_BY_ID } from '../content';
import { GEAR_BY_ID, WORLDS, WORLD_BY_ID, type QuestDef, type QuestStep, type Slot, type WorldDef } from '../content/worlds';
import type { Profile } from './model';
import { maxBox } from './srs';

export interface QuestState { status: 'active' | 'done'; progress: number[] }
export interface WorldState {
  current: string;
  unlocked: string[];
  bossDone: string[];
  quests: Record<string, QuestState>;
  chests: string[]; // opened chest ids (per world, persistent)
  gearOwned: string[];
  equipped: Partial<Record<Slot, string>>;
  dailyDone?: string; // date of the last daily treasure
  visits: number;
}

export function ensureWorld(p: Profile): WorldState {
  const anyP = p as Profile & { world?: WorldState };
  if (!anyP.world) {
    anyP.world = { current: 'w1', unlocked: ['w1'], bossDone: [], quests: {}, chests: [], gearOwned: ['sword_wood'], equipped: { sword: 'sword_wood' }, visits: 0 };
  }
  return anyP.world;
}

/** Items a world teaches: all items of its classic zones (stories/dialogues are separate). */
export function worldPool(w: WorldDef): string[] {
  const ids = new Set<string>();
  for (const z of w.zones) for (const u of ZONE_BY_ID[z].units) for (const id of u.items) if (ITEM[id]) ids.add(id);
  return [...ids];
}
export function worldStories(w: WorldDef) {
  return w.zones.flatMap((z) => ZONE_BY_ID[z].units.flatMap((u) => u.stories ?? []));
}
export function worldDialogues(w: WorldDef) {
  return w.zones.flatMap((z) => ZONE_BY_ID[z].units.flatMap((u) => u.dialogues ?? []));
}

/** Share of the world's items the child has learned (box 2+). Gates the boss: progress by mastery, not points. */
export function mastery(p: Profile, w: WorldDef): number {
  const pool = worldPool(w);
  if (!pool.length) return 1;
  return pool.filter((id) => maxBox(p, id) >= 2).length / pool.length;
}

export function questAvailable(p: Profile, q: QuestDef): boolean {
  const ws = ensureWorld(p);
  if (ws.quests[q.id]) return false;
  return !q.requires || ws.quests[q.requires]?.status === 'done';
}

export function startQuest(p: Profile, q: QuestDef) {
  ensureWorld(p).quests[q.id] = { status: 'active', progress: q.steps.map(() => 0) };
}

export function questReady(p: Profile, q: QuestDef): boolean {
  const s = ensureWorld(p).quests[q.id];
  return !!s && s.status === 'active' && q.steps.every((st, i) => s.progress[i] >= st.count);
}

export function activeQuests(p: Profile, w: WorldDef): QuestDef[] {
  const ws = ensureWorld(p);
  return w.quests.filter((q) => ws.quests[q.id]?.status === 'active');
}

/** The current step of a quest (first not finished). */
export function currentStep(p: Profile, q: QuestDef): { step: QuestStep; index: number } | null {
  const s = ensureWorld(p).quests[q.id];
  if (!s) return null;
  for (let i = 0; i < q.steps.length; i++) if (s.progress[i] < q.steps[i].count) return { step: q.steps[i], index: i };
  return null;
}

export type WorldEvent =
  | { type: 'learn'; itemId: string; kind: string; correct: boolean }
  | { type: 'speak' }
  | { type: 'collect'; tag: string }
  | { type: 'game'; game: string; questId: string }
  | { type: 'chest' };

/** Feed an event to all active quests of the world. Steps are done in order (only the current step advances). */
export function questEvent(p: Profile, w: WorldDef, ev: WorldEvent): string[] {
  const touched: string[] = [];
  for (const q of activeQuests(p, w)) {
    const cur = currentStep(p, q);
    if (!cur) continue;
    const st = cur.step;
    let hit = false;
    if (ev.type === 'learn' && st.type === 'learn' && ev.correct) {
      const it = ITEM[ev.itemId];
      hit = (!st.cats || (!!it && st.cats.includes(it.cat))) && (!st.kinds || st.kinds.includes(ev.kind)) && (!st.items || st.items.includes(ev.itemId));
    }
    if (ev.type === 'speak' && st.type === 'speak') hit = true;
    if (ev.type === 'collect' && st.type === 'collect') hit = st.tag === ev.tag;
    if (ev.type === 'game' && st.type === 'game') hit = ev.questId === q.id && st.game === ev.game;
    if (ev.type === 'chest' && st.type === 'chest') hit = true;
    if (hit) {
      const s = ensureWorld(p).quests[q.id];
      s.progress[cur.index] = Math.min(st.count, s.progress[cur.index] + 1);
      touched.push(q.id);
    }
  }
  return touched;
}

/** Hand in a finished quest: rewards go to the wallet and gear. */
export function completeQuest(p: Profile, q: QuestDef) {
  const ws = ensureWorld(p);
  ws.quests[q.id] = { status: 'done', progress: q.steps.map((s) => s.count) };
  p.wallet.coins += q.reward.coins;
  p.wallet.diamonds += q.reward.diamonds;
  if (q.reward.gear && !ws.gearOwned.includes(q.reward.gear)) {
    ws.gearOwned.push(q.reward.gear);
    ws.equipped[GEAR_BY_ID[q.reward.gear].slot] = q.reward.gear;
  }
}

export function bossOpen(p: Profile, w: WorldDef): { open: boolean; mainDone: boolean; mastery: number; need: number } {
  const ws = ensureWorld(p);
  const main = w.quests.find((q) => q.kind === 'main');
  const mainDone = !main || ws.quests[main.id]?.status === 'done';
  const m = mastery(p, w);
  return { open: mainDone && m >= w.boss.mastery, mainDone, mastery: m, need: w.boss.mastery };
}

export function winBoss(p: Profile, w: WorldDef): WorldDef | undefined {
  const ws = ensureWorld(p);
  if (!ws.bossDone.includes(w.id)) {
    ws.bossDone.push(w.id);
    p.wallet.coins += 100;
    p.wallet.diamonds += 8;
  }
  const idx = WORLDS.findIndex((x) => x.id === w.id);
  const next = WORLDS[idx + 1];
  if (next && !ws.unlocked.includes(next.id)) ws.unlocked.push(next.id);
  return next;
}

// ---------- gear ----------
export function buyGear(p: Profile, id: string): boolean {
  const g = GEAR_BY_ID[id];
  const ws = ensureWorld(p);
  if (!g || g.special || ws.gearOwned.includes(id)) return false;
  if (p.wallet.coins < g.coins || p.wallet.diamonds < g.diamonds) return false;
  p.wallet.coins -= g.coins;
  p.wallet.diamonds -= g.diamonds;
  ws.gearOwned.push(id);
  ws.equipped[g.slot] = id;
  return true;
}

export function equip(p: Profile, id: string | null, slot: Slot) {
  const ws = ensureWorld(p);
  if (id === null) delete ws.equipped[slot];
  else if (ws.gearOwned.includes(id)) ws.equipped[slot] = id;
}

/** Small, non-learning abilities from gear (speed, pickup range, jump). */
export function abilities(p: Profile) {
  const e = ensureWorld(p).equipped;
  const boots = e.boots ? GEAR_BY_ID[e.boots] : null;
  const pack = e.backpack ? GEAR_BY_ID[e.backpack] : null;
  const shield = e.shield ? GEAR_BY_ID[e.shield] : null;
  return {
    block: shield ? Math.min(0.5, shield.tier * 0.1) : 0, // chance that a shield blocks a Muddle's bump
    speed: (1 + (boots ? boots.tier * 0.06 : 0)) * (powersOf(p).swift ? 1.15 : 1),
    pickup: pack ? (pack.tier >= 3 ? 3 : 2) : 1.2,
    jump: e.backpack === 'backpack_wings' ? 1.35 : 1,
  };
}

export { WORLD_BY_ID };

// ---------- what appears in the world ----------
import { ALL_ITEMS, DIALOGUE, RIDDLES_BY_ANSWER, STORY, DIALOGUES, STORIES, type GameType, type Skill } from '../content';
import { gameFor, makeBuild, makeInstruction, makeTask, shuffle, skillBoxes, type Rng, type Task } from './generator';
import { isSeen, learningLoad, minDue, MAX_LEARNING } from './srs';

/**
 * Choose items for learning objects in the world: words due for review first, then words being learned,
 * then a limited number of new words (never flooding the child), then known words in new places.
 */
export function pickItems(p: Profile, w: WorldDef, n: number, exclude: Set<string>, rng: Rng = Math.random, now = Date.now()): string[] {
  const pool = shuffle(worldPool(w).filter((id) => !exclude.has(id)), rng);
  const due = pool.filter((id) => isSeen(p, id) && maxBox(p, id) >= 2 && minDue(p, id) <= now);
  const learning = pool.filter((id) => isSeen(p, id) && maxBox(p, id) < 2);
  const fresh = pool.filter((id) => !isSeen(p, id));
  const known = pool.filter((id) => isSeen(p, id) && maxBox(p, id) >= 2 && minDue(p, id) > now);
  const newAllowed = Math.max(learningLoad(p) > MAX_LEARNING ? 1 : 3, Math.ceil(n / 2));
  const out = [...due.slice(0, Math.ceil(n / 3)), ...learning.slice(0, Math.ceil(n / 3)), ...fresh.slice(0, newAllowed)];
  for (const id of [...learning, ...due, ...known, ...fresh]) {
    if (out.length >= n) break;
    if (!out.includes(id)) out.push(id);
  }
  return out.slice(0, n);
}

const WORLD_GAMES: GameType[] = ['listen', 'picture', 'firstLetter', 'sound', 'sentenceChoice', 'decode', 'riddle', 'rhyme', 'blend', 'missing', 'build', 'spell'];

/** Is a "say words out loud" step waiting in one of the world's active quests? */
export function speakNeeded(p: Profile, w: WorldDef): boolean {
  return activeQuests(p, w).some((q) => currentStep(p, q)?.step.type === 'speak');
}

/**
 * One encounter task for an item. Never left to luck when a quest needs something:
 * if a quest step asks to speak, the encounter IS a speaking task. Otherwise the task trains the
 * item's weakest skill (adaptive), with an occasional speaking task for words the child has met.
 */
export function encounterTask(p: Profile, itemId: string, rng: Rng = Math.random, opts: { speak?: boolean } = {}): Task {
  const item = ITEM[itemId];
  const level = Math.max(0, maxBox(p, itemId));
  if (opts.speak) return { kind: 'speak', item };
  const speakChance = p.settings.speech ? 0.25 : 0.12;
  if (level >= 1 && rng() < speakChance) return { kind: 'speak', item };
  return gameFor(item, level, WORLD_GAMES, rng, skillBoxes(p, itemId)) ?? makeTask('listen', item, 0, rng);
}

// ---------- the Muddles (enemies) ----------
/** Words carried by the Muddles: words the child is learning or should review first, then new ones. */
export function enemyWords(p: Profile, w: WorldDef, n: number, exclude: Set<string>, rng: Rng = Math.random): string[] {
  const pool = shuffle(worldPool(w).filter((id) => !exclude.has(id) && ITEM[id].kind !== 'sentence'), rng);
  const met = pool.filter((id) => isSeen(p, id));
  return [...met, ...pool.filter((id) => !isSeen(p, id))].slice(0, n);
}

// ---------- powers that grow from knowledge ----------
export type PowerId = 'echo' | 'swift' | 'wings' | 'heart' | 'spark' | 'rune';
export interface PowerDef { id: PowerId; icon: string; he: string; en: string; skill: Skill; need: number; what: string }
/** Each power opens when enough words reach "learned" (box 2+) in ONE skill. Learning shows as new abilities. */
export const POWERS: PowerDef[] = [
  { id: 'echo', icon: '👂', he: 'אוזן ההד', en: 'Echo Ear', skill: 'listen', need: 10, what: 'החץ מראה גם את תיבת האוצר הקרובה' },
  { id: 'spark', icon: '🔤', he: 'חרב הצלילים', en: 'Sound Sword', skill: 'phonics', need: 8, what: 'כל ניצחון על בלבול נותן כפול מטבעות' },
  { id: 'swift', icon: '✍️', he: 'רגלי הרוח', en: 'Wind Feet', skill: 'write', need: 6, what: 'הליכה וריצה מהירות יותר' },
  { id: 'rune', icon: '📖', he: 'עין הרונות', en: 'Rune Eye', skill: 'read', need: 10, what: 'תיבות אוצר שואלות רק 2 שאלות' },
  { id: 'heart', icon: '💬', he: 'לב אמיץ', en: 'Brave Heart', skill: 'use', need: 6, what: 'שני לבבות נוספים' },
  { id: 'wings', icon: '🦋', he: 'כנפי הפרפר', en: 'Butterfly Wings', skill: 'meaning', need: 25, what: 'קפיצה כפולה (לוחצים קפיצה פעמיים)' },
];

export function skillLearned(p: Profile, skill: Skill): number {
  let n = 0;
  for (const [id, e] of Object.entries(p.progress)) if (ITEM[id] && (e[skill]?.box ?? 0) >= 2) n++;
  return n;
}

export function powersOf(p: Profile): Record<PowerId, boolean> {
  const out = {} as Record<PowerId, boolean>;
  for (const pw of POWERS) out[pw.id] = skillLearned(p, pw.skill) >= pw.need;
  return out;
}

export function maxHeartsOf(p: Profile) {
  return 5 + (powersOf(p).heart ? 2 : 0);
}

/** Tasks for a quest step played at a character (match, memory, story, ...). */
export function questGameTask(p: Profile, w: WorldDef, game: string, rng: Rng = Math.random): Task {
  const pool = worldPool(w).map((id) => ITEM[id]);
  const seenFirst = [...pool.filter((i) => isSeen(p, i.id)), ...shuffle(pool, rng)];
  const uniq = (list: typeof pool, n: number) => {
    const icons = new Set<string>();
    const out: typeof pool = [];
    for (const i of list) if (i.kind === 'word' && !icons.has(i.icon) && !out.includes(i)) { icons.add(i.icon); out.push(i); if (out.length >= n) break; }
    return out;
  };
  switch (game) {
    case 'match': return { kind: 'match', items: uniq(seenFirst, 4) };
    case 'memory': return { kind: 'memory', items: uniq(seenFirst, 6) };
    case 'instruction': return makeInstruction(rng);
    case 'story': {
      const ids = worldStories(w);
      const id = (ids.length ? shuffle(ids, rng) : shuffle(STORIES.map((s) => s.id), rng))[0];
      return { kind: 'story', story: STORY[id] };
    }
    case 'dialogue': {
      const ids = worldDialogues(w);
      const id = (ids.length ? shuffle(ids, rng) : shuffle(DIALOGUES.map((d) => d.id), rng))[0];
      return { kind: 'dialogue', dialogue: DIALOGUE[id] };
    }
    case 'build': {
      const sents = pool.filter((i) => i.kind === 'sentence');
      const list = sents.length ? sents : ALL_ITEMS.filter((i) => i.kind === 'sentence');
      return makeBuild(shuffle(list, rng)[0], rng);
    }
    case 'riddle': {
      const withRiddle = pool.filter((i) => RIDDLES_BY_ANSWER[i.id]);
      const list = withRiddle.length ? withRiddle : Object.keys(RIDDLES_BY_ANSWER).map((id) => ITEM[id]);
      return makeTask('riddle', shuffle(list, rng)[0], 2, rng);
    }
  }
  return makeTask('listen', shuffle(pool, rng)[0], 0, rng);
}

/** A locked chest asks three questions about words the child has met (or new ones). */
export function chestTasks(p: Profile, w: WorldDef, rng: Rng = Math.random): Task[] {
  const n = powersOf(p).rune ? 2 : 3;
  return pickItems(p, w, n, new Set(), rng).map((id) => gameFor(ITEM[id], Math.max(0, maxBox(p, id)), WORLD_GAMES, rng, skillBoxes(p, id)) ?? makeTask('listen', ITEM[id], 0, rng));
}

/** Boss: 8 questions over the world, plus a story or dialogue in the reading/talking worlds. */
export function bossTasks(p: Profile, w: WorldDef, rng: Rng = Math.random): Task[] {
  const tasks: Task[] = [];
  if (worldStories(w).length) tasks.push(questGameTask(p, w, 'story', rng));
  if (worldDialogues(w).length) tasks.push(questGameTask(p, w, 'dialogue', rng));
  const pool = worldPool(w).filter((id) => isSeen(p, id));
  const list = shuffle(pool.length >= 8 ? pool : worldPool(w), rng).slice(0, 8 - tasks.length);
  for (const id of list) tasks.push(gameFor(ITEM[id], Math.max(1, maxBox(p, id)), WORLD_GAMES, rng, skillBoxes(p, id)) ?? makeTask('listen', ITEM[id], 0, rng));
  return shuffle(tasks, rng);
}
