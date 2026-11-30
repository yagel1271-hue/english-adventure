import { describe, expect, it } from 'vitest';
import { validateContent, ZONES, ITEM, ALL_ITEMS, findUnit } from '../content';
import { newProfile } from './model';
import { record, maxBox, DAY, unitProgress, learningLoad, dueReviewItems } from './srs';
import { checkSpeech, checkOrder, checkSpelling, checkSteps } from './checker';
import { planUnitRun, planBoss, planReview, distractors, makeMissing, makeInstruction, gameFor } from './generator';
import { applyResult, finishRun, buy, placeBlock, bossUnlocked } from './progress';
import { applyPlacement, placementQuestions } from './placement';

function seeded(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}
const avatar = { skin: '#f1c27d', hair: '#4a2c0f', shirt: '#2e86de', pants: '#34495e' };

describe('content', () => {
  it('is valid', () => {
    expect(validateContent()).toEqual([]);
  });
  it('has 10 zones (with the Sound Cave) and enough items', () => {
    expect(ZONES.length).toBe(10);
    expect(ALL_ITEMS.length).toBeGreaterThan(300);
  });
});

describe('srs', () => {
  it('moves up on correct, back to 1 on wrong, schedules', () => {
    const p = newProfile('t', avatar, 'x');
    const now = 1_000_000;
    record(p, 'cat', 'listen', true, now);
    record(p, 'cat', 'listen', true, now);
    expect(maxBox(p, 'cat')).toBe(2);
    expect(p.progress.cat.listen!.due).toBe(now + DAY);
    record(p, 'cat', 'listen', false, now);
    expect(maxBox(p, 'cat')).toBe(1);
    expect(p.progress.cat.listen!.due).toBe(now);
  });
});

describe('checker', () => {
  it('speech is lenient', () => {
    expect(checkSpeech(['cat'], 'cat')).toBe('match');
    expect(checkSpeech(['cut'], 'cat')).toBe('close');
    expect(checkSpeech(['the cow is brown'], 'The cow is brown.')).toBe('match');
    expect(checkSpeech(['the cow brown'], 'The cow is brown.')).toBe('match');
    expect(checkSpeech(['i have 2 cats'], 'I have two cats.')).toBe('match');
    expect(checkSpeech(['banana'], 'The cow is brown.')).toBe('miss');
  });
  it('spelling, order, steps', () => {
    expect(checkSpelling('Apple', 'apple')).toBe(true);
    expect(checkOrder(['I', 'can', 'run'], ['I', 'can', 'run'])).toBe(true);
    expect(checkOrder(['can', 'I', 'run'], ['I', 'can', 'run'])).toBe(false);
    expect(checkSteps(['apple', 'box'], ['apple', 'box'])).toBe(true);
  });
});

describe('generator', () => {
  it('distractors are distinct and never the answer', () => {
    const rng = seeded(3);
    for (const it of ALL_ITEMS) {
      const d = distractors(it, 3, rng);
      expect(d.length).toBe(3);
      const icons = new Set([it.icon, ...d.map((x) => x.icon)]);
      expect(icons.size).toBe(4);
      expect(d.find((x) => x.id === it.id)).toBeUndefined();
    }
  });
  it('missing letters contain the needed letters', () => {
    const rng = seeded(5);
    for (const id of ['watermelon', 'cat', 'thank_you', 'n13']) {
      const t = makeMissing(ITEM[id], 4, rng);
      if (t.kind !== 'missing') throw new Error();
      for (const b of t.blanks) expect(t.letters).toContain(ITEM[id].en[b].toLowerCase());
    }
  });
  it('every unit produces a playable first run that respects the pace', () => {
    const rng = seeded(7);
    for (const z of ZONES)
      for (const u of z.units) {
        const p = newProfile('t', avatar, 'x');
        const plan = planUnitRun(p, u, rng);
        expect(plan.tasks.length, u.id).toBeGreaterThan(0);
        const intros = plan.tasks.filter((t) => t.kind === 'intro').length;
        expect(intros).toBeLessThanOrEqual(p.settings.pace);
      }
  });
  it('limits new words when many are being learned', () => {
    const p = newProfile('t', avatar, 'x');
    const ids = ALL_ITEMS.filter((i) => i.kind === 'word').slice(0, 20).map((i) => i.id);
    for (const id of ids) record(p, id, 'listen', false);
    expect(learningLoad(p)).toBe(20);
    const { unit } = findUnit('l1');
    const plan = planUnitRun(p, unit, seeded(1));
    expect(plan.tasks.filter((t) => t.kind === 'intro').length).toBeLessThanOrEqual(2);
  });
  it('bosses and instructions build', () => {
    const p = newProfile('t', avatar, 'x');
    for (const z of ZONES) expect(planBoss(p, z, seeded(2)).tasks.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 20; i++) {
      const t = makeInstruction(seeded(i + 1));
      if (t.kind !== 'instruction') throw new Error();
      for (const s of t.steps) expect(t.scene.map((o) => o.id)).toContain(s);
    }
  });
  it('gameFor never gives build/missing to letters', () => {
    const rng = seeded(9);
    for (let i = 0; i < 50; i++) {
      const t = gameFor(ITEM.L_a, 3, ['listen', 'caseMatch', 'firstLetter', 'memory', 'speak'], rng);
      expect(['listen', 'firstLetter']).toContain(t!.kind);
    }
  });
});

describe('progress', () => {
  it('a child can finish a unit, pass a boss and open the next zone', () => {
    const p = newProfile('t', avatar, 'x');
    const forest = ZONES[0];
    for (const u of forest.units) {
      let guard = 0;
      while (!p.units[u.id]?.done && guard++ < 20) {
        const plan = planUnitRun(p, u, seeded(guard));
        let c = 0, t = 0;
        for (const task of plan.tasks) {
          const ids = 'items' in task ? task.items.map((i) => i.id) : 'item' in task ? [task.item.id] : [];
          for (const id of ids) { applyResult(p, { id, skill: 'read', correct: true }); c++; t++; }
        }
        finishRun(p, { start: 0, kind: 'unit', zone: forest.id, unit: u.id, correct: c, total: t }, p.wallet.xp);
      }
      expect(p.units[u.id]?.done, u.id).toBe(true);
      expect(unitProgress(p, u)).toBe(1);
    }
    expect(bossUnlocked(p, forest)).toBe(true);
    const out = finishRun(p, { start: 0, kind: 'boss', zone: 'forest', correct: 8, total: 10 }, p.wallet.xp);
    expect(out.bossPassed).toBe(true);
    expect(out.zoneUnlocked?.id).toBe('sounds');
    expect(p.wallet.diamonds).toBeGreaterThanOrEqual(5);
    expect(p.achievements).toContain('first_boss');
    expect(p.gear.length).toBe(forest.units.length);
  });
  it('boss below 70% does not open the zone', () => {
    const p = newProfile('t', avatar, 'x');
    const out = finishRun(p, { start: 0, kind: 'boss', zone: 'forest', correct: 6, total: 10 }, 0);
    expect(out.bossPassed).toBeFalsy();
    expect(p.zones.village).toBeUndefined();
  });
  it('shop and house', () => {
    const p = newProfile('t', avatar, 'x');
    p.wallet.coins = 10;
    expect(buy(p, 'b_wood')).toBe(true);
    expect(p.wallet.coins).toBe(7);
    expect(buy(p, 'd_cow')).toBe(false); // farm not open
    const before = p.owned.b_wood;
    expect(placeBlock(p, 0, 'b_wood')).toBe(true);
    expect(p.owned.b_wood).toBe(before - 1);
    placeBlock(p, 0, null);
    expect(p.owned.b_wood).toBe(before);
  });
  it('reviews come back the next day', () => {
    const p = newProfile('t', avatar, 'x');
    const now = Date.now();
    record(p, 'cat', 'read', true, now);
    record(p, 'cat', 'read', true, now);
    expect(dueReviewItems(p, now)).not.toContain('cat');
    expect(dueReviewItems(p, now + DAY + 1)).toContain('cat');
    expect(planReview(p, seeded(1), now + DAY + 1).tasks.length).toBe(1);
  });
  it('placement opens zones', () => {
    const p = newProfile('t', avatar, 'x');
    expect(placementQuestions(seeded(1)).length).toBe(5);
    applyPlacement(p, 2);
    expect(p.zones.farm.bossDone).toBe(true);
    expect(p.zones.mine.unlocked).toBe(true);
    expect(p.zones.lake).toBeUndefined();
    expect(p.zones.sounds.unlocked).toBe(true); // phonics is never skipped by placement
    expect(p.zones.sounds.bossDone).toBe(false);
  });
});
