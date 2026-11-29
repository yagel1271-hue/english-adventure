// Content types. Content lives in data files only; the engine and the game read it through these types.

export type ItemKind = 'letter' | 'word' | 'sentence';
export type Skill = 'listen' | 'read' | 'write' | 'speak';

/** A learnable item: a letter, a word or a sentence. */
export interface Item {
  id: string;
  kind: ItemKind;
  en: string; // what is shown / checked
  say?: string; // what TTS says, if different from `en`
  he: string; // Hebrew translation
  icon: string; // emoji, or a special icon: letter:A | num:5 | color:#hex | block:stone | size:big | prep:in
  cat: string;
  example?: { en: string; icon: string }; // letters: an example word starting with the letter
}

export interface Riddle {
  id: string;
  answer: string; // item id
  en: string;
  he: string;
}

export interface StoryQuestion {
  q: string;
  he: string;
  options: string[];
  answer: number;
}

export interface Story {
  id: string;
  title: string;
  icon: string;
  lines: string[];
  he: string; // Hebrew translation of the whole story
  questions: StoryQuestion[];
}

export interface DialogueTurn {
  npc: string;
  npcHe: string;
  options: string[]; // option 0 is correct; options are shuffled on display. {name} = hero name
  he: string; // Hebrew meaning of the correct reply
}

export interface Dialogue {
  id: string;
  title: string;
  npcIcon: string;
  turns: DialogueTurn[];
}

export type GameType =
  | 'intro'
  | 'listen'
  | 'picture'
  | 'match'
  | 'missing'
  | 'build'
  | 'instruction'
  | 'riddle'
  | 'speak'
  | 'memory'
  | 'caseMatch'
  | 'firstLetter'
  | 'sentenceChoice'
  | 'story'
  | 'dialogue'
  | 'rhyme';

export interface Unit {
  id: string;
  title: string; // Hebrew
  goal: string; // Hebrew: what happens in the world when the unit is done
  icon: string;
  items: string[]; // item ids
  games: GameType[];
  stories?: string[];
  dialogues?: string[];
  instructions?: boolean;
  reward: { icon: string; en: string; he: string }; // tool/gear the child gets
}

export interface Zone {
  id: string;
  name: string; // Hebrew
  nameEn: string;
  stage: number; // 1..5
  stageName: string;
  icon: string;
  npc: { name: string; icon: string; hello: string; helloHe: string };
  boss: { name: string; he: string };
  units: Unit[];
  pos: { x: number; y: number }; // percent on the world map
  biome: string;
}
