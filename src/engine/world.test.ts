import { describe, expect, it } from 'vitest';
import { WORLDS, GEAR_BY_ID } from '../content/worlds';
import { ITEM } from '../content';
import { newProfile } from './model';
import { record } from './srs';
import {
  abilities, bossOpen, bossTasks, buyGear, chestTasks, completeQuest, currentStep, encounterTask, ensureWorld, pickItems,
  questAvailable, questEvent, questGameTask, questReady, startQuest, winBoss, worldPool,
} from './world';

const avatar = { skin: '#f1c27d', hair: '#4a2c0f', shirt: '#2e86de', pants: '#34495e' };
function seeded(seed = 1) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

describe('worlds content', () => {
  it('every world has npcs for its quests, gear rewards exist and pools are not empty', () => {
    for (const w of WORLDS) {
      expect(worldPool(w).length, w.id).toBeGreaterThan(10);
      for (const q of w.quests) {
        expect(w.npcs.some((n) => n.id === q.giver), q.id).toBe(true);
        if (q.reward.gear) expect(GEAR_BY_ID[q.reward.gear], q.id).toBeTruthy();
        for (const s of q.steps) if (s.type === 'learn' && s.items) s.items.forEach((id) => expect(ITEM[id], id).toBeTruthy());
      }
      for (const a of w.animals) expect(ITEM[a], a).toBeTruthy();
    }
  });
});

describe('quests', () => {
  it('a main quest goes step by step and gives its reward', () => {
    const p = newProfile('t', avatar, 'x');
    const w = WORLDS[0];
    const q = w.quests.find((x) => x.kind === 'main')!;
    expect(questAvailable(p, q)).toBe(true);
    startQuest(p, q);
    // speaking does not count before the first step is done
    questEvent(p, w, { type: 'speak' });
    expect(ensureWorld(p).quests[q.id].progress[1]).toBe(0);
    for (let i = 0; i < 5; i++) questEvent(p, w, { type: 'learn', itemId: 'cow', kind: 'animal', correct: true });
    questEvent(p, w, { type: 'learn', itemId: 'cow', kind: 'animal', correct: false });
    expect(currentStep(p, q)?.index).toBe(1);
    for (let i = 0; i < 3; i++) questEvent(p, w, { type: 'speak' });
    questEvent(p, w, { type: 'game', game: 'match', questId: q.id });
    questEvent(p, w, { type: 'game', game: 'instruction', questId: q.id });
    expect(questReady(p, q)).toBe(true);
    const coins = p.wallet.coins;
    completeQuest(p, q);
    expect(p.wallet.coins).toBe(coins + q.reward.coins);
    expect(ensureWorld(p).equipped.sword).toBe('sword_valley');
  });
  it('quests with requirements open only after the required quest', () => {
    const p = newProfile('t', avatar, 'x');
    const q = WORLDS[0].quests.find((x) => x.requires)!;
    expect(questAvailable(p, q)).toBe(false);
    const req = WORLDS[0].quests.find((x) => x.id === q.requires)!;
    startQuest(p, req);
    completeQuest(p, req);
    expect(questAvailable(p, q)).toBe(true);
  });
});

describe('boss and mastery', () => {
  it('the boss opens only with the main quest and enough mastery', () => {
    const p = newProfile('t', avatar, 'x');
    const w = WORLDS[0];
    expect(bossOpen(p, w).open).toBe(false);
    const main = w.quests.find((q) => q.kind === 'main')!;
    startQuest(p, main); completeQuest(p, main);
    expect(bossOpen(p, w).open).toBe(false);
    const pool = worldPool(w);
    for (const id of pool.slice(0, Math.ceil(pool.length * w.boss.mastery))) { record(p, id, 'read', true); record(p, id, 'read', true); }
    expect(bossOpen(p, w).open).toBe(true);
    const next = winBoss(p, w);
    expect(next?.id).toBe('w2');
    expect(ensureWorld(p).unlocked).toContain('w2');
  });
});

describe('gear', () => {
  it('buying needs coins; boots make you faster', () => {
    const p = newProfile('t', avatar, 'x');
    p.wallet.coins = 10;
    expect(buyGear(p, 'boots_iron')).toBe(false);
    p.wallet.coins = 500;
    expect(buyGear(p, 'boots_iron')).toBe(true);
    expect(abilities(p).speed).toBeGreaterThan(1);
    expect(buyGear(p, 'sword_valley')).toBe(false); // quest-only
  });
});

describe('what appears in the world', () => {
  it('picks items, builds encounters, chests, quest games and bosses for every world', () => {
    const rng = seeded(3);
    for (const w of WORLDS) {
      const p = newProfile('t', avatar, 'x');
      const items = pickItems(p, w, 14, new Set(), rng);
      expect(items.length, w.id).toBe(14);
      expect(new Set(items).size).toBe(14);
      for (const id of items) expect(encounterTask(p, id, rng)).toBeTruthy();
      expect(chestTasks(p, w, rng).length).toBe(3);
      for (const g of ['match', 'memory', 'instruction', 'story', 'dialogue', 'build', 'riddle']) expect(questGameTask(p, w, g, rng), g).toBeTruthy();
      expect(bossTasks(p, w, rng).length).toBeGreaterThanOrEqual(8);
    }
  });
  it('new words are limited when the child is already learning many', () => {
    const p = newProfile('t', avatar, 'x');
    const w = WORLDS[0];
    for (const id of worldPool(w).slice(0, 20)) record(p, id, 'listen', false);
    const items = pickItems(p, w, 10, new Set(), seeded(5));
    const fresh = items.filter((id) => !p.progress[id]);
    expect(fresh.length).toBeLessThanOrEqual(5);
  });
});
