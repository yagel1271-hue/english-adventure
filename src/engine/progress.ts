import { ITEM, RANKS, SHOP, ZONES, findUnit } from '../content';
import type { Unit, Zone } from '../content';
import type { Profile, SessionLog } from './model';
import { today } from './model';
import type { Result } from './generator';
import { KNOWN_BOX, isHard, learnedCount, record, unitMastery, unitProgress } from './srs';

export interface Gain { coins: number; diamonds: number; xp: number }
export const zeroGain = (): Gain => ({ coins: 0, diamonds: 0, xp: 0 });

/** Record one answer and give the rewards that belong to it. Rewards come only from learning. */
export function applyResult(p: Profile, r: Result, now = Date.now()): Gain {
  const g = zeroGain();
  const real = !!ITEM[r.id] || r.id.startsWith('st_') || r.id.startsWith('d_');
  const wasHard = ITEM[r.id] ? isHard(p, r.id) : false;
  const { before, after } = real ? record(p, r.id, r.skill, r.correct, now) : { before: 0, after: 0 };
  const day = (p.daily[today(now)] ??= { sec: 0, correct: 0, total: 0 });
  day.total++;
  if (r.correct) {
    day.correct++;
    g.coins += before >= 5 ? 1 : 2; // well-known items give less, so farming easy content does not pay
    g.xp += wasHard ? 10 : 5;
    if (before < KNOWN_BOX && after >= KNOWN_BOX && ITEM[r.id]) g.diamonds += 1;
  }
  addGain(p, g);
  return g;
}

export function addGain(p: Profile, g: Gain) {
  p.wallet.coins += g.coins;
  p.wallet.diamonds += g.diamonds;
  p.wallet.xp += g.xp;
}

export function rankIndex(xp: number) {
  let i = 0;
  RANKS.forEach((r, k) => { if (xp >= r.xp) i = k; });
  return i;
}

export function stars(correct: number, total: number) {
  if (!total) return 1;
  const a = correct / total;
  return a >= 0.9 ? 3 : a >= 0.7 ? 2 : 1;
}

export interface RunOutcome {
  gain: Gain;
  stars: number;
  unitJustDone?: Unit;
  unitJustMastered?: Unit;
  bossPassed?: boolean;
  zoneUnlocked?: Zone;
  newAchievements: string[];
  rankUp?: number;
}

/** Call when a run finishes. Handles unit completion, rewards for the world, logging and achievements. */
export function finishRun(
  p: Profile,
  log: Omit<SessionLog, 'end'>,
  xpBefore: number,
  now = Date.now(),
): RunOutcome {
  const out: RunOutcome = { gain: zeroGain(), stars: stars(log.correct, log.total), newAchievements: [] };
  const passed = log.total > 0 && log.correct / log.total >= 0.7;

  if (log.kind === 'unit' && log.unit) {
    const { unit } = findUnit(log.unit);
    const u = (p.units[unit.id] ??= { runs: 0, stars: 0, done: false });
    u.runs++;
    u.stars = Math.max(u.stars, out.stars);
    out.gain.coins += 10;
    if (!u.done && unitProgress(p, unit) >= 1) {
      u.done = true;
      out.unitJustDone = unit;
      out.gain.coins += 20;
      if (!p.gear.includes(unit.id)) p.gear.push(unit.id);
    }
    // proven mastery: remembered on another day in two skills -> a crown and diamonds
    if (u.done && !u.mastered && unitMastery(p, unit) >= 1) {
      u.mastered = true;
      out.unitJustMastered = unit;
      out.gain.diamonds += 3;
    }
  }

  if (log.kind === 'boss' && log.zone) {
    const z = (p.zones[log.zone] ??= { unlocked: true, bossDone: false, bossBest: 0 });
    z.bossBest = Math.max(z.bossBest, Math.round((100 * log.correct) / Math.max(1, log.total)));
    if (passed) {
      out.bossPassed = true;
      if (!z.bossDone) {
        z.bossDone = true;
        out.gain.coins += 50;
        out.gain.diamonds += 5;
        const idx = ZONES.findIndex((x) => x.id === log.zone);
        const next = ZONES[idx + 1];
        if (next && !p.zones[next.id]?.unlocked) {
          p.zones[next.id] = { unlocked: true, bossDone: false, bossBest: 0 };
          out.zoneUnlocked = next;
        }
      }
    }
  }
  if (log.kind === 'review') out.gain.coins += 10;

  addGain(p, out.gain);
  p.sessions.unshift({ ...log, end: now, passed: log.kind === 'boss' ? passed : undefined });
  p.sessions = p.sessions.slice(0, 300);
  if (log.total && log.correct === log.total && log.total >= 5) award(p, 'perfect', out);
  out.newAchievements.push(...checkAchievements(p));
  const r0 = rankIndex(xpBefore), r1 = rankIndex(p.wallet.xp);
  if (r1 > r0) out.rankUp = r1;
  return out;
}

export function bossUnlocked(p: Profile, zone: Zone) {
  return zone.units.every((u) => p.units[u.id]?.done);
}

export function unitUnlocked(p: Profile, zone: Zone, index: number) {
  if (!p.zones[zone.id]?.unlocked) return false;
  return index === 0 || !!p.units[zone.units[index - 1].id]?.done;
}

// ---------- achievements ----------
export const ACHIEVEMENTS: Record<string, { icon: string; he: string; en: string }> = {
  first_word: { icon: '🌟', en: 'First Word', he: 'המילה הראשונה' },
  words_10: { icon: '🔟', en: '10 Words', he: '10 מילים' },
  words_50: { icon: '📚', en: '50 Words', he: '50 מילים' },
  words_100: { icon: '💯', en: '100 Words', he: '100 מילים' },
  words_200: { icon: '🏆', en: '200 Words', he: '200 מילים' },
  letters: { icon: '🔤', en: 'All Letters', he: 'כל האותיות' },
  first_boss: { icon: '⚔️', en: 'First Boss', he: 'ניצחון ראשון על בוס' },
  all_zones: { icon: '🌍', en: 'World Hero', he: 'גיבור העולם' },
  perfect: { icon: '🎯', en: 'Perfect!', he: 'שיעור מושלם' },
  speaker: { icon: '🎤', en: 'Speaker', he: 'דיברתי אנגלית' },
  builder: { icon: '🧱', en: 'Builder', he: 'בנאי: 30 קוביות בבית' },
  days_5: { icon: '📅', en: '5 Days', he: 'למדתי 5 ימים' },
  first_quest: { icon: '📜', en: 'Helper', he: 'המשימה הראשונה בעולם' },
  treasure: { icon: '🧰', en: 'Treasure Hunter', he: 'פתחתי 5 תיבות אוצר' },
  knight: { icon: '🗡️', en: 'Knight', he: 'ציוד מיהלום או ציוד מיוחד' },
  explorer: { icon: '🌍', en: 'World Explorer', he: 'הגעתי לעולם השני' },
};

function award(p: Profile, id: string, out?: RunOutcome) {
  if (p.achievements.includes(id)) return false;
  p.achievements.push(id);
  out?.newAchievements.push(id);
  return true;
}

export function checkAchievements(p: Profile): string[] {
  const got: string[] = [];
  const add = (id: string) => { if (award(p, id)) got.push(id); };
  const n = learnedCount(p);
  if (n >= 1) add('first_word');
  if (n >= 10) add('words_10');
  if (n >= 50) add('words_50');
  if (n >= 100) add('words_100');
  if (n >= 200) add('words_200');
  if (['f1', 'f2', 'f3', 'f4'].every((u) => p.units[u]?.done)) add('letters');
  if (Object.values(p.zones).some((z) => z.bossDone) || (p.world?.bossDone.length ?? 0) > 0) add('first_boss');
  if (p.world) {
    if (Object.values(p.world.quests).some((q) => q.status === 'done')) add('first_quest');
    if (p.world.chests.length >= 5) add('treasure');
    if (Object.values(p.world.equipped).some((id) => id && (id.endsWith('_diamond') || ['sword_valley', 'sword_crystal', 'shield_mountain', 'helmet_crown', 'backpack_wings'].includes(id)))) add('knight');
    if (p.world.unlocked.length >= 2) add('explorer');
  }
  if (ZONES.every((z) => p.zones[z.id]?.bossDone)) add('all_zones');
  if (p.house.filter(Boolean).length >= 30) add('builder');
  if (Object.values(p.daily).filter((d) => d.total > 0).length >= 5) add('days_5');
  return got;
}

export function awardSpeaker(p: Profile) {
  return award(p, 'speaker');
}

// ---------- shop ----------
export function shopAvailable(p: Profile, id: string) {
  const s = SHOP.find((x) => x.id === id)!;
  return !s.needsZone || !!p.zones[s.needsZone]?.unlocked;
}

export function buy(p: Profile, id: string): boolean {
  const s = SHOP.find((x) => x.id === id);
  if (!s || !shopAvailable(p, id)) return false;
  if (p.wallet.coins < s.coins || p.wallet.diamonds < s.diamonds) return false;
  p.wallet.coins -= s.coins;
  p.wallet.diamonds -= s.diamonds;
  p.owned[id] = (p.owned[id] ?? 0) + 1;
  return true;
}

export function placeBlock(p: Profile, cell: number, id: string | null): boolean {
  const cur = p.house[cell];
  if (id === null) {
    if (cur) p.owned[cur] = (p.owned[cur] ?? 0) + 1;
    p.house[cell] = null;
    return true;
  }
  if ((p.owned[id] ?? 0) <= 0) return false;
  if (cur) p.owned[cur] = (p.owned[cur] ?? 0) + 1;
  p.owned[id]--;
  p.house[cell] = id;
  return true;
}
