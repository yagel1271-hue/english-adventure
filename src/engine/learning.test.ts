import { describe, expect, it } from 'vitest';
import { ITEM, ZONE_BY_ID, SKILLS } from '../content';
import { WORLDS } from '../content/worlds';
import { gameFor, isCVC, makeTask, planUnitRun, SKILL_OF, skillBoxes, type Task } from './generator';
import { newProfile } from './model';
import { finishRun } from './progress';
import { DAY, isMastered, provenSkills, record, unitMastery } from './srs';
import { encounterTask, enemyWords, ensureWorld, maxHeartsOf, powersOf, questEvent, speakNeeded, startQuest, POWERS } from './world';

const avatar = { skin: '#f1c27d', hair: '#3b2a1a', shirt: '#2e86de', pants: '#3b3b5a' };
function seeded(seed: number) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

describe('seven skills', () => {
  it('every task kind maps to one of the seven skills', () => {
    for (const sk of Object.values(SKILL_OF)) expect(SKILLS).toContain(sk);
    expect(SKILLS.length).toBe(7);
  });
});

describe('adaptive learning', () => {
  it('a word known in pictures but never read gets a READING task', () => {
    const p = newProfile('t', avatar, 'x');
    const now = 1_000_000;
    for (let d = 0; d < 4; d++) record(p, 'apple', 'meaning', true, now + d * 2 * DAY);
    record(p, 'apple', 'listen', true, now);
    record(p, 'apple', 'listen', true, now + 2 * DAY);
    const kinds = new Set<string>();
    for (let i = 0; i < 20; i++) kinds.add(gameFor(ITEM.apple, 2, ['listen', 'picture', 'decode', 'missing'], seeded(i + 1), skillBoxes(p, 'apple'))!.kind);
    // decode (read) and missing (write) were never practised, so they must win over picture/listen
    expect(kinds.has('picture')).toBe(false);
    expect([...kinds].every((k) => k === 'decode' || k === 'missing')).toBe(true);
  });
  it('phonics tasks only for items they fit', () => {
    expect(isCVC(ITEM.cat)).toBe(true);
    expect(isCVC(ITEM.apple)).toBe(false);
    for (let i = 0; i < 20; i++) {
      const t = gameFor(ITEM.apple, 1, ['blend', 'sound', 'listen'], seeded(i + 3))!;
      expect(t.kind).toBe('listen');
      const l = gameFor(ITEM.L_s, 1, ['blend', 'sound'], seeded(i + 3))!;
      expect(l.kind).toBe('sound');
    }
    const sp = makeTask('spell', ITEM.cat, 3, seeded(1));
    expect(sp.kind).toBe('spell');
  });
  it('a sound unit starts with letter-SOUND intros and a blending unit with CVC words', () => {
    const p = newProfile('t', avatar, 'x');
    const s1 = ZONE_BY_ID.sounds.units[0];
    const plan = planUnitRun(p, s1, seeded(5));
    expect(plan.tasks.some((t) => t.kind === 'soundIntro')).toBe(true);
    expect(plan.tasks.some((t) => t.kind === 'intro')).toBe(false);
    const s7 = ZONE_BY_ID.sounds.units.find((u) => u.id === 's7')!;
    expect(s7.items.every((id) => isCVC(ITEM[id]))).toBe(true);
    const plan7 = planUnitRun(p, s7, seeded(6));
    expect(plan7.tasks.length).toBeGreaterThan(4);
  });
});

describe('proven mastery', () => {
  it('one day and one skill is not mastery; two skills on later days is', () => {
    const p = newProfile('t', avatar, 'x');
    const t0 = 5_000_000;
    // many correct answers on the same day: only box 2
    for (let i = 0; i < 6; i++) record(p, 'cat', 'listen', true, t0);
    expect(isMastered(p, 'cat')).toBe(false);
    // the next day the listen skill is remembered -> box 3
    record(p, 'cat', 'listen', true, t0 + DAY + 1);
    expect(provenSkills(p, 'cat')).toEqual(['listen']);
    expect(isMastered(p, 'cat')).toBe(false);
    // reading on two days too
    record(p, 'cat', 'read', true, t0); record(p, 'cat', 'read', true, t0);
    record(p, 'cat', 'read', true, t0 + DAY + 1);
    expect(isMastered(p, 'cat')).toBe(true);
  });
  it('a unit gets the crown only after proven mastery, and is "learned" before that', () => {
    const p = newProfile('t', avatar, 'x');
    const u = ZONE_BY_ID.sounds.units[0];
    const t0 = 9_000_000;
    for (const id of u.items) { record(p, id, 'phonics', true, t0); record(p, id, 'phonics', true, t0); }
    const out1 = finishRun(p, { start: t0, kind: 'unit', zone: 'sounds', unit: u.id, correct: 8, total: 8 }, 0, t0);
    expect(out1.unitJustDone?.id).toBe(u.id);
    expect(p.units[u.id].mastered).toBeFalsy();
    for (const id of u.items) { record(p, id, 'phonics', true, t0 + DAY + 5); record(p, id, 'read', true, t0); record(p, id, 'read', true, t0); record(p, id, 'read', true, t0 + DAY + 5); }
    expect(unitMastery(p, u)).toBe(1);
    const out2 = finishRun(p, { start: t0, kind: 'unit', zone: 'sounds', unit: u.id, correct: 8, total: 8 }, 0, t0 + DAY + 6);
    expect(out2.unitJustMastered?.id).toBe(u.id);
    expect(p.units[u.id].mastered).toBe(true);
  });
});

describe('quests never wait for luck', () => {
  it('when a quest step asks to speak, every encounter is a speaking task', () => {
    const p = newProfile('t', avatar, 'x');
    const w = WORLDS[0];
    const main = w.quests.find((q) => q.kind === 'main')!;
    startQuest(p, main);
    for (let i = 0; i < 5; i++) questEvent(p, w, { type: 'learn', itemId: 'cow', kind: 'animal', correct: true });
    expect(speakNeeded(p, w)).toBe(true);
    for (let i = 0; i < 30; i++) {
      const t: Task = encounterTask(p, 'L_s', seeded(i + 1), { speak: speakNeeded(p, w) });
      expect(t.kind).toBe('speak'); // also for a brand-new item (level 0)
    }
    for (let i = 0; i < 3; i++) questEvent(p, w, { type: 'speak' });
    expect(speakNeeded(p, w)).toBe(false);
    expect(ensureWorld(p).quests[main.id].progress.slice(0, 2)).toEqual([5, 3]);
  });
});

describe('RPG', () => {
  it('every world has its own theme, story and enemies', () => {
    const themes = new Set(WORLDS.map((w) => w.theme));
    expect(themes.size).toBe(5);
    for (const w of WORLDS) {
      expect(w.story.he.length).toBeGreaterThan(20);
      expect(w.enemy.count).toBeGreaterThan(3);
      const p = newProfile('t', avatar, 'x');
      const words = enemyWords(p, w, w.enemy.count, new Set(), seeded(2));
      expect(words.length).toBe(w.enemy.count);
      expect(words.every((id) => ITEM[id] && ITEM[id].kind !== 'sentence')).toBe(true);
    }
  });
  it('powers come from learning in one skill', () => {
    const p = newProfile('t', avatar, 'x');
    expect(Object.values(powersOf(p)).some(Boolean)).toBe(false);
    expect(maxHeartsOf(p)).toBe(5);
    const use = POWERS.find((x) => x.id === 'heart')!;
    const ids = ['cat', 'dog', 'sun', 'pig', 'hat', 'bed', 'cup', 'box'].slice(0, use.need);
    for (const id of ids) { record(p, id, 'use', true, 1); record(p, id, 'use', true, 1); }
    expect(powersOf(p).heart).toBe(true);
    expect(maxHeartsOf(p)).toBe(7);
  });
});
