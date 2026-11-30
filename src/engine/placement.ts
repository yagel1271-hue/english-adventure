import { ITEM, ZONES } from '../content';
import type { Item } from '../content';
import type { Profile } from './model';
import { record } from './srs';
import { distractors, shuffle, type Rng } from './generator';

/**
 * Friendly placement test. 5 levels, 4 questions each, 3 correct to go up a level.
 * Stops after a level with 2 mistakes. No score is shown to the child.
 */
export interface PlacementQ {
  level: number;
  mode: 'listen' | 'read';
  item: Item;
  options: Item[];
}

const LEVEL_ITEMS: string[][] = [
  ['L_a', 'L_s', 'L_m', 'L_b', 'L_d', 'L_t'], // 1 letters (listen)
  ['cat', 'dog', 'apple', 'c_red', 'n3', 'sun', 'ball', 'cow'], // 2 common words (listen)
  ['fish', 'house', 'book', 'milk', 'c_blue', 'egg', 'pig', 'car'], // 3 read a word
  ['pickaxe', 'swim', 'frog', 'bridge', 'jump', 'diamond'], // 4 harder words
  ['s_the_cow_is_brown', 's_i_can_swim', 's_where_is_the_cat', 's_i_want_water', 's_i_have_a_dog'], // 5 sentences
];

export function placementQuestions(rng: Rng = Math.random): PlacementQ[][] {
  return LEVEL_ITEMS.map((ids, li) =>
    shuffle(ids, rng)
      .slice(0, 4)
      .map((id) => {
        const item = ITEM[id];
        return { level: li + 1, mode: li <= 1 ? 'listen' : 'read', item, options: shuffle([item, ...distractors(item, 3, rng)], rng) } as PlacementQ;
      }),
  );
}

/** Zones considered "already known" for each placement level. */
const LEVEL_ZONES = [[], ['forest'], ['forest', 'village', 'farm'], ['forest', 'village', 'farm', 'mine', 'lake'], ['forest', 'village', 'farm', 'mine', 'lake', 'cave', 'mountains']];

/**
 * Apply the result: zones below the child's level are opened, their bosses counted as done,
 * and their items placed in box 2 (they will be checked again in tomorrow's review, so a wrong
 * guess fixes itself).
 */
export function applyPlacement(p: Profile, level: number, now = Date.now()) {
  p.placementDone = true;
  p.placementLevel = level;
  const known = LEVEL_ZONES[Math.min(level, 4)];
  for (const z of ZONES) {
    if (known.includes(z.id)) {
      p.zones[z.id] = { unlocked: true, bossDone: true, bossBest: 0 };
      for (const u of z.units) {
        p.units[u.id] = { runs: 0, stars: 1, done: true };
        for (const id of u.items) {
          record(p, id, 'listen', true, now);
          record(p, id, 'listen', true, now);
        }
      }
    }
  }
  // open the first zone that is not known yet
  // The placement test does not check letter SOUNDS, so the Sound Cave is never skipped: it opens
  // for everyone who knows the letters, next to the first new zone.
  const next = ZONES.find((z) => !known.includes(z.id) && (z.id !== 'sounds' || !known.length));
  if (next) p.zones[next.id] ??= { unlocked: true, bossDone: false, bossBest: 0 };
  if (known.length) p.zones.sounds ??= { unlocked: true, bossDone: false, bossBest: 0 };
}
