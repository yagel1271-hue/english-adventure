// Content types. Content lives in data files only; the engine and the game read it through these types.

export type ItemKind = 'letter' | 'word' | 'sentence';
/**
 * Seven separately measured skills (the mastery profile of every item):
 * listen = recognise from sound, meaning = match word and meaning (with picture support),
 * phonics = letter sounds and blending, read = recognise written text without picture support,
 * speak = say it (measured only with speech recognition), write = produce the spelling,
 * use = use it in a new context (instructions, sentences, stories, dialogues).
 */
export type Skill = 'listen' | 'meaning' | 'phonics' | 'read' | 'speak' | 'write' | 'use';
export const SKILLS: Skill[] = ['listen', 'meaning', 'phonics', 'read', 'speak', 'write', 'use'];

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
  | 'rhyme'
  | 'sound' // phonics: hear a letter sound, pick the letter
  | 'blend' // phonics: tap letter sounds, blend them, pick the picture
  | 'decode' // reading: see only the written word, pick the picture
  | 'spell'; // writing: type the whole word from memory on a keyboard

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
