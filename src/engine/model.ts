import type { Skill } from '../content';

export interface SkillState {
  box: number; // 0..5
  due: number; // ms timestamp
  c: number; // correct
  w: number; // wrong
  last: number;
}

export interface SessionLog {
  start: number;
  end: number;
  kind: 'unit' | 'boss' | 'review' | 'placement';
  zone?: string;
  unit?: string;
  correct: number;
  total: number;
  passed?: boolean;
}

export interface Avatar {
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
}

export interface Settings {
  dailyMin: number; // 0 = no limit
  lockAtLimit: boolean;
  pace: number; // new words per run
  speech: boolean; // speech recognition allowed by parent
}

export interface Profile {
  id: string;
  name: string;
  avatar: Avatar;
  createdAt: number;
  placementDone: boolean;
  placementLevel: number;
  progress: Record<string, Partial<Record<Skill, SkillState>>>;
  units: Record<string, { runs: number; stars: number; done: boolean; mastered?: boolean }>;
  zones: Record<string, { unlocked: boolean; bossDone: boolean; bossBest: number }>;
  wallet: { coins: number; diamonds: number; xp: number };
  gear: string[]; // unit ids whose reward was received
  owned: Record<string, number>; // shop item id -> count not yet placed
  house: (string | null)[]; // 12x12 grid of shop item ids
  achievements: string[];
  daily: Record<string, { sec: number; correct: number; total: number }>;
  sessions: SessionLog[];
  settings: Settings;
  world?: import('./world').WorldState;
}

export const HOUSE_W = 12;
export const HOUSE_H = 10;

export function today(now = Date.now()): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function newProfile(name: string, avatar: Avatar, id: string = String(Date.now())): Profile {
  // a small starter house: grass floor row
  const house: (string | null)[] = Array(HOUSE_W * HOUSE_H).fill(null);
  for (let x = 0; x < HOUSE_W; x++) house[(HOUSE_H - 1) * HOUSE_W + x] = 'b_grass';
  return {
    id,
    name,
    avatar,
    createdAt: Date.now(),
    placementDone: false,
    placementLevel: 0,
    progress: {},
    units: {},
    zones: { forest: { unlocked: true, bossDone: false, bossBest: 0 } },
    wallet: { coins: 20, diamonds: 0, xp: 0 },
    gear: [],
    owned: { b_wood: 6, b_stone: 4 },
    house,
    achievements: [],
    daily: {},
    sessions: [],
    settings: { dailyMin: 15, lockAtLimit: false, pace: 6, speech: false },
  };
}
