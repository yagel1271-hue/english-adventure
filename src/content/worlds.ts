// 3D worlds: content only (layout, characters, quests). The engine in src/world3d reads this.
// To add a world: add a WorldDef here. To add a quest: add it to a world's quests list.

export type QuestKind = 'main' | 'side' | 'daily';

export type QuestStep =
  | { type: 'learn'; count: number; cats?: string[]; kinds?: string[]; items?: string[]; he: string } // correct encounters
  | { type: 'speak'; count: number; he: string } // speaking tasks (said out loud)
  | { type: 'collect'; tag: string; count: number; spawn: { model: string; n: number; decoys?: string[] }; he: string; en: string }
  | { type: 'game'; game: 'match' | 'memory' | 'instruction' | 'story' | 'dialogue' | 'build' | 'riddle'; count: number; he: string }
  | { type: 'chest'; count: number; he: string };

export interface QuestDef {
  id: string;
  kind: QuestKind;
  giver: string; // npc id
  title: string; // Hebrew
  titleEn: string;
  offer: { en: string; he: string };
  done: { en: string; he: string };
  steps: QuestStep[];
  reward: { coins: number; diamonds: number; gear?: string };
  requires?: string; // quest id that must be finished first
}

export interface NpcDef {
  id: string;
  name: string; // Hebrew
  nameEn: string;
  role: 'guide' | 'quest' | 'shop' | 'boss';
  look: { skin: string; shirt: string; pants: string; hair: string; hat?: 'straw' | 'helmet' | 'wizard' | 'crown' | 'cap' | 'hood' | 'goggles' | 'apron' };
  voice: { pitch: number; rate: number };
  pos: [number, number];
  hello: { en: string; he: string };
}

export type WorldTheme = 'meadow' | 'mine' | 'peaks' | 'castle' | 'sky';

export interface WorldDef {
  id: string;
  /** How the kingdom looks and feels (decorations, light, weather). */
  theme: WorldTheme;
  /** The kingdom's part of the main story (the Knowledge Stones), shown on the first visit. */
  story: { he: string; en: string };
  /** Monsters ("Muddles") that guard words in this kingdom. */
  enemy: { name: string; nameEn: string; color: string; count: number };
  name: string;
  nameEn: string;
  stage: number;
  zones: string[]; // classic zones whose items are learned here
  sky: { day: string; night: string; fog?: number };
  palette: { grass: string; ground: string; rock: string; water: string; leaves: string; flowers: string[] };
  layout: {
    hills: number; // 0..1 how hilly
    lake?: [number, number, number]; // x, z, radius
    village?: [number, number];
    farm?: [number, number];
    forest?: [number, number, number];
    mountains?: boolean;
    mine?: [number, number];
    castle?: [number, number];
    islands?: boolean;
    arena: [number, number];
    spawn: [number, number];
  };
  animals: string[]; // item ids with a 3D animal model
  npcs: NpcDef[];
  quests: QuestDef[];
  boss: { name: string; nameEn: string; he: string; color: string; mastery: number };
}

const V = (pitch: number, rate = 0.85) => ({ pitch, rate });

export const WORLDS: WorldDef[] = [
  {
    id: 'w1', name: 'העמק הירוק', nameEn: 'Green Valley', stage: 1, zones: ['forest', 'sounds', 'village', 'farm'],
    theme: 'meadow',
    story: { he: 'העמק הירוק איבד את אבן הידע הירוקה! בלי האבן, אנשי הכפר שוכחים מילים, ויצורי הבלבול הסגולים מסתובבים בעמק. עזרו לכפר, נצחו את הבלבולים, והחזירו את האבן מידי שומר היער!', en: 'The Green Stone of Knowledge is lost! Help the village and bring it back!' },
    enemy: { name: 'בלבול סגול', nameEn: 'Purple Muddle', color: '#8e44ad', count: 6 },
    sky: { day: '#8fd3ff', night: '#1b2350' },
    palette: { grass: '#62b043', ground: '#8b5a2b', rock: '#8a8a8a', water: '#3c8ce8', leaves: '#3f8f2f', flowers: ['#e53935', '#1e6fd9', '#fdd835', '#f48fb1', '#8e24aa'] },
    layout: { hills: 0.5, lake: [58, 22, 9], village: [40, 52], farm: [20, 30], forest: [16, 58, 13], arena: [40, 12], spawn: [40, 68] },
    animals: ['cow', 'pig', 'sheep', 'chicken', 'horse', 'duck', 'dog', 'cat', 'rabbit', 'goat'],
    npcs: [
      { id: 'pixi', name: 'פיקסי', nameEn: 'Pixi', role: 'guide', look: { skin: '#9b59d0', shirt: '#9b59d0', pants: '#6b3fa0', hair: '#bfe9ff' }, voice: V(1.6, 0.9), pos: [43, 66], hello: { en: 'Hi! I am Pixi. Let\'s explore! Walk to the animals and the glowing crystals.', he: 'היי! אני פיקסי. בוא נחקור! לכו אל החיות ואל הקריסטלים הזוהרים.' } },
      { id: 'elder', name: 'ראש הכפר טוֹבִי', nameEn: 'Elder Toby', role: 'quest', look: { skin: '#f1c27d', shirt: '#7d5ba6', pants: '#3b3b5a', hair: '#e8e8e8', hat: 'hood' }, voice: V(0.8, 0.8), pos: [44, 48], hello: { en: 'Hello, adventurer! Can you help my village?', he: 'שלום, הרפתקן! תוכל לעזור לכפר שלי?' } },
      { id: 'farmer', name: 'האיכר בֶּן', nameEn: 'Farmer Ben', role: 'quest', look: { skin: '#d9a066', shirt: '#2e86de', pants: '#795548', hair: '#6b3b1f', hat: 'straw' }, voice: V(0.9), pos: [24, 34], hello: { en: 'Hello! I love my farm and my animals!', he: 'שלום! אני אוהב את החווה ואת החיות שלי!' } },
      { id: 'luna', name: 'לוּנָה הגננת', nameEn: 'Luna', role: 'quest', look: { skin: '#f7d7b5', shirt: '#f48fb1', pants: '#8e24aa', hair: '#d9a441', hat: 'cap' }, voice: V(1.3), pos: [52, 40], hello: { en: 'Hi! Flowers make me happy!', he: 'היי! פרחים משמחים אותי!' } },
      { id: 'owl', name: 'הינשוף ספרון', nameEn: 'Professor Owl', role: 'quest', look: { skin: '#a1887f', shirt: '#6d4c41', pants: '#4e342e', hair: '#d7ccc8', hat: 'goggles' }, voice: V(1.1, 0.75), pos: [20, 54], hello: { en: 'Hoo! Letters are everywhere in the forest!', he: 'הוּ! יש אותיות בכל מקום ביער!' } },
      { id: 'merchant', name: 'הסוחר מֶרְק', nameEn: 'Merchant Mark', role: 'shop', look: { skin: '#a86b3c', shirt: '#f39c12', pants: '#2c3e50', hair: '#111111', hat: 'cap' }, voice: V(1.0), pos: [36, 46], hello: { en: 'Welcome to my shop! Swords, shields and more!', he: 'ברוכים הבאים לחנות! חרבות, מגנים ועוד!' } },
    ],
    quests: [
      {
        id: 'w1_main', kind: 'main', giver: 'elder', title: 'הכפר האבוד', titleEn: 'The Lost Village',
        offer: { en: 'Oh no! The villagers forgot the names of the animals in English. Can you help us?', he: 'אוי לא! אנשי הכפר שכחו את שמות החיות באנגלית. תעזור לנו?' },
        done: { en: 'Thank you, hero! Take this sword. Now you can face the Forest Guardian!', he: 'תודה, גיבור! קח את החרב הזאת. עכשיו אתה יכול לפגוש את שומר היער!' },
        steps: [
          { type: 'learn', count: 5, kinds: ['animal'], he: 'זהו 5 חיות בעולם' },
          { type: 'speak', count: 3, he: 'אמרו 3 מילים בקול' },
          { type: 'game', game: 'match', count: 1, he: 'התאימו מילים לתמונות אצל ראש הכפר' },
          { type: 'game', game: 'instruction', count: 1, he: 'בצעו הוראה באנגלית אצל ראש הכפר' },
        ],
        reward: { coins: 60, diamonds: 3, gear: 'sword_valley' },
      },
      {
        id: 'w1_apples', kind: 'side', giver: 'farmer', title: 'חמישה תפוחים', titleEn: 'Five Apples',
        offer: { en: 'My horse is hungry. Collect five apples, please!', he: 'הסוס שלי רעב. תאספו חמישה תפוחים, בבקשה!' },
        done: { en: 'Five apples! Thank you! Here are new boots for you.', he: 'חמישה תפוחים! תודה! הנה מגפיים חדשים בשבילך.' },
        steps: [{ type: 'collect', tag: 'apple', count: 5, spawn: { model: 'apple', n: 7 }, he: 'אספו 5 תפוחים', en: 'Collect five apples.' }],
        reward: { coins: 30, diamonds: 1, gear: 'boots_leather' },
      },
      {
        id: 'w1_flowers', kind: 'side', giver: 'luna', title: 'שלושה פרחים אדומים', titleEn: 'Red Flowers',
        offer: { en: 'Find three red flowers for my garden, please.', he: 'תמצאו לי שלושה פרחים אדומים לגינה, בבקשה.' },
        done: { en: 'Beautiful red flowers! Thank you!', he: 'פרחים אדומים יפים! תודה!' },
        steps: [{ type: 'collect', tag: 'flower_red', count: 3, spawn: { model: 'flower_red', n: 4, decoys: ['flower_blue', 'flower_yellow', 'flower_pink'] }, he: 'מצאו 3 פרחים אדומים', en: 'Find three red flowers.' }],
        reward: { coins: 30, diamonds: 1 },
      },
      {
        id: 'w1_letters', kind: 'side', giver: 'owl', title: 'ציד אותיות', titleEn: 'Letter Hunt',
        offer: { en: 'Can you find the letters C, A and T? Together they make a word!', he: 'תמצאו את האותיות C, A ו-T? ביחד הן יוצרות מילה!' },
        done: { en: 'C, A, T: cat! You can read! Take this helmet.', he: 'C, A, T: cat! אתה יודע לקרוא! קח את הקסדה.' },
        steps: [
          { type: 'collect', tag: 'letter_cat', count: 3, spawn: { model: 'letters:CAT', n: 3, decoys: ['letter:B', 'letter:M', 'letter:S'] }, he: 'אספו את האותיות C, A, T', en: 'Find the letters C, A, T.' },
          { type: 'game', game: 'memory', count: 1, he: 'שחקו משחק זיכרון אצל הינשוף' },
        ],
        reward: { coins: 40, diamonds: 2, gear: 'helmet_leather' },
      },
      {
        id: 'w1_chests', kind: 'side', giver: 'farmer', title: 'תיבות האוצר', titleEn: 'Treasure Chests', requires: 'w1_apples',
        offer: { en: 'There are treasure chests in the valley. Open two of them!', he: 'יש תיבות אוצר בעמק. פתחו שתיים מהן!' },
        done: { en: 'Wow, you are a real treasure hunter!', he: 'וואו, אתה צייד אוצרות אמיתי!' },
        steps: [{ type: 'chest', count: 2, he: 'פתחו 2 תיבות אוצר' }],
        reward: { coins: 40, diamonds: 2 },
      },
    ],
    boss: { name: 'שומר היער', nameEn: 'Forest Guardian', he: 'שומר היער הזקן חוסם את השער. ענו על השאלות שלו, וכל תשובה נכונה מחלישה את הקסם שלו!', color: '#3f8f2f', mastery: 0.15 },
  },
  {
    id: 'w2', name: 'מכרות הקריסטל', nameEn: 'Crystal Mines', stage: 2, zones: ['mine', 'lake'],
    theme: 'mine',
    story: { he: 'במכרות הקריסטל מסתתרת אבן הידע הכחולה. הקריסטלים נשמעים רק למי שמבין הוראות ויודע לחבר אותיות למילים. היזהרו מבלבולי האבן!', en: 'The Blue Stone is hidden deep in the Crystal Mines!' },
    enemy: { name: 'בלבול אבן', nameEn: 'Rock Muddle', color: '#607d8b', count: 7 },
    sky: { day: '#8f7fc4', night: '#1a1236', fog: 0.02 },
    palette: { grass: '#6f8f3a', ground: '#5d4037', rock: '#a7a3b8', water: '#2f7fd8', leaves: '#2e6b32', flowers: ['#e53935', '#1e6fd9', '#fdd835', '#fafafa'] },
    layout: { hills: 0.8, lake: [24, 24, 12], mine: [58, 30], village: [44, 56], arena: [40, 10], spawn: [40, 68] },
    animals: ['frog', 'fox', 'bear', 'wolf', 'turtle', 'duck', 'penguin', 'crab', 'rabbit'],
    npcs: [
      { id: 'pixi', name: 'פיקסי', nameEn: 'Pixi', role: 'guide', look: { skin: '#9b59d0', shirt: '#9b59d0', pants: '#6b3fa0', hair: '#bfe9ff' }, voice: V(1.6, 0.9), pos: [43, 66], hello: { en: 'The mines are full of treasure words!', he: 'המכרות מלאים במילים-אוצר!' } },
      { id: 'smith', name: 'הנפח גְּרִיט', nameEn: 'Grit the Smith', role: 'quest', look: { skin: '#d9a066', shirt: '#5d4037', pants: '#3e2723', hair: '#2b1a0e', hat: 'apron' }, voice: V(0.7, 0.8), pos: [54, 38], hello: { en: 'Hello, adventurer! Can you help me?', he: 'שלום, הרפתקן! תוכל לעזור לי?' } },
      { id: 'marin', name: 'הדייגת מָרִין', nameEn: 'Marin', role: 'quest', look: { skin: '#f1c27d', shirt: '#16a085', pants: '#1e3a8a', hair: '#c0392b', hat: 'cap' }, voice: V(1.25), pos: [32, 32], hello: { en: 'I love the lake! Can you swim?', he: 'אני אוהבת את האגם! אתה יודע לשחות?' } },
      { id: 'merchant', name: 'הסוחר מֶרְק', nameEn: 'Merchant Mark', role: 'shop', look: { skin: '#a86b3c', shirt: '#f39c12', pants: '#2c3e50', hair: '#111111', hat: 'cap' }, voice: V(1.0), pos: [40, 52], hello: { en: 'Stronger swords for stronger heroes!', he: 'חרבות חזקות לגיבורים חזקים!' } },
    ],
    quests: [
      {
        id: 'w2_main', kind: 'main', giver: 'smith', title: 'הכלים של הנפח', titleEn: 'The Smith\'s Tools',
        offer: { en: 'I lost the names of my tools! Find the hammer, the sword and the pickaxe crystals.', he: 'שכחתי את שמות הכלים שלי! מצאו את הקריסטלים של הפטיש, החרב והמכוש.' },
        done: { en: 'You know all my tools! Here is a crystal sword for you.', he: 'אתה מכיר את כל הכלים שלי! הנה חרב קריסטל בשבילך.' },
        steps: [
          { type: 'learn', count: 3, items: ['hammer', 'sword', 'pickaxe'], he: 'זהו פטיש, חרב ומכוש' },
          { type: 'learn', count: 5, cats: ['materials', 'tools', 'tens'], he: 'זהו 5 חומרים או כלים' },
          { type: 'speak', count: 3, he: 'אמרו 3 מילים בקול' },
          { type: 'game', game: 'memory', count: 1, he: 'משחק זיכרון אצל הנפח' },
        ],
        reward: { coins: 80, diamonds: 4, gear: 'sword_crystal' },
      },
      {
        id: 'w2_fish', kind: 'side', giver: 'marin', title: 'דגים לארוחה', titleEn: 'Fish for Dinner',
        offer: { en: 'Please collect four fish near the lake.', he: 'בבקשה תאספו ארבעה דגים ליד האגם.' },
        done: { en: 'Four fish! Thank you! Take this shield.', he: 'ארבעה דגים! תודה! קחו את המגן.' },
        steps: [
          { type: 'collect', tag: 'fish', count: 4, spawn: { model: 'fish', n: 6 }, he: 'אספו 4 דגים', en: 'Collect four fish.' },
          { type: 'learn', count: 4, cats: ['verbs', 'verbs2', 'wild', 'sea', 'birds', 'insects'], he: 'זהו 4 פעולות או חיות' },
        ],
        reward: { coins: 50, diamonds: 2, gear: 'shield_wood' },
      },
      {
        id: 'w2_gems', kind: 'side', giver: 'smith', title: 'יהלומים כחולים', titleEn: 'Blue Gems', requires: 'w2_main',
        offer: { en: 'Find three blue gems in the mine. Not the red ones!', he: 'מצאו שלוש אבני חן כחולות במכרה. לא את האדומות!' },
        done: { en: 'Perfect blue gems! You are a great miner.', he: 'אבני חן כחולות מושלמות! אתה כורה מעולה.' },
        steps: [{ type: 'collect', tag: 'gem_blue', count: 3, spawn: { model: 'gem_blue', n: 4, decoys: ['gem_red', 'gem_green'] }, he: 'מצאו 3 אבני חן כחולות', en: 'Find three blue gems.' }, { type: 'chest', count: 1, he: 'פתחו תיבת אוצר' }],
        reward: { coins: 60, diamonds: 3, gear: 'armor_iron' },
      },
    ],
    boss: { name: 'גולם הסלע', nameEn: 'Rock Golem', he: 'גולם הסלע שומר על השער. כל מילה נכונה מפרקת עוד אבן ממנו!', color: '#8a8a8a', mastery: 0.15 },
  },
  {
    id: 'w3', name: 'הרי ההד', nameEn: 'Echo Mountains', stage: 3, zones: ['cave', 'mountains'],
    theme: 'peaks',
    story: { he: 'בהרי ההד כל מילה חוזרת כהד. אבן הידע הלבנה שומעת רק את מי שמקשיב היטב ואומר מילים בקול. הבלבולים הקפואים מנסים לבלבל את ההד!', en: 'In the Echo Mountains, listen well and speak out loud!' },
    enemy: { name: 'בלבול קרח', nameEn: 'Ice Muddle', color: '#4fc3f7', count: 7 },
    sky: { day: '#d6e8f5', night: '#1a2440', fog: 0.012 },
    palette: { grass: '#9ccc65', ground: '#6d4c41', rock: '#b0bec5', water: '#4a90e2', leaves: '#2e5d2a', flowers: ['#ffffff', '#e53935', '#8e24aa'] },
    layout: { hills: 1, mountains: true, lake: [56, 50, 7], village: [30, 50], mine: [60, 24], arena: [40, 10], spawn: [40, 68] },
    animals: ['goat', 'eagle', 'bat', 'owl', 'wolf', 'bear', 'sheep'],
    npcs: [
      { id: 'pixi', name: 'פיקסי', nameEn: 'Pixi', role: 'guide', look: { skin: '#9b59d0', shirt: '#9b59d0', pants: '#6b3fa0', hair: '#bfe9ff' }, voice: V(1.6, 0.9), pos: [43, 66], hello: { en: 'In the mountains we speak in sentences!', he: 'בהרים מדברים במשפטים!' } },
      { id: 'sky', name: 'המטפסת סְקַיי', nameEn: 'Sky', role: 'quest', look: { skin: '#f1c27d', shirt: '#e74c3c', pants: '#34495e', hair: '#d9a441', hat: 'goggles' }, voice: V(1.2), pos: [36, 40], hello: { en: 'Hi! I can climb! Can you?', he: 'היי! אני יכולה לטפס! גם אתה?' } },
      { id: 'doc', name: 'המדענית ד"ר נוֹגָה', nameEn: 'Doctor Noga', role: 'quest', look: { skin: '#a86b3c', shirt: '#fafafa', pants: '#1e3a8a', hair: '#111111', hat: 'goggles' }, voice: V(1.1), pos: [28, 56], hello: { en: 'Hello! I am a scientist. I study the body and the weather!', he: 'שלום! אני מדענית. אני חוקרת את הגוף ואת מזג האוויר!' } },
      { id: 'merchant', name: 'הסוחר מֶרְק', nameEn: 'Merchant Mark', role: 'shop', look: { skin: '#a86b3c', shirt: '#f39c12', pants: '#2c3e50', hair: '#111111', hat: 'cap' }, voice: V(1.0), pos: [46, 52], hello: { en: 'Mountain gear for brave climbers!', he: 'ציוד הרים למטפסים אמיצים!' } },
    ],
    quests: [
      {
        id: 'w3_main', kind: 'main', giver: 'sky', title: 'הטיפוס לפסגה', titleEn: 'Climb to the Top',
        offer: { en: 'To climb the mountain we need to talk in sentences. Can you build sentences?', he: 'כדי לטפס על ההר צריך לדבר במשפטים. אתה יודע לבנות משפטים?' },
        done: { en: 'Great sentences! Take my mountain shield.', he: 'משפטים מעולים! קח את מגן ההרים שלי.' },
        steps: [
          { type: 'game', game: 'build', count: 3, he: 'בנו 3 משפטים אצל סקיי' },
          { type: 'learn', count: 6, he: 'זהו 6 מילים או משפטים בעולם' },
          { type: 'speak', count: 3, he: 'אמרו 3 מילים או משפטים בקול' },
        ],
        reward: { coins: 100, diamonds: 5, gear: 'shield_mountain' },
      },
      {
        id: 'w3_doc', kind: 'side', giver: 'doc', title: 'הגוף ומזג האוויר', titleEn: 'Body and Weather',
        offer: { en: 'Help me with my research! Find body words and weather words.', he: 'עזרו לי במחקר! מצאו מילים של חלקי גוף ומזג אוויר.' },
        done: { en: 'Excellent research! Here is a helmet for you.', he: 'מחקר מצוין! הנה קסדה בשבילך.' },
        steps: [
          { type: 'learn', count: 5, cats: ['body', 'body2', 'weather', 'seasons', 'emotions'], he: 'זהו 5 מילים של גוף, רגשות או מזג אוויר' },
          { type: 'game', game: 'instruction', count: 2, he: 'בצעו 2 הוראות באנגלית אצל ד"ר נוגה' },
        ],
        reward: { coins: 60, diamonds: 3, gear: 'helmet_iron' },
      },
    ],
    boss: { name: 'דרקון ההד', nameEn: 'Echo Dragon', he: 'דרקון ההד חוזר על כל מילה. ענו נכון והוא יירדם וייתן לכם לעבור!', color: '#5c6bc0', mastery: 0.15 },
  },
  {
    id: 'w4', name: 'טירת הספרים', nameEn: 'Castle of Books', stage: 4, zones: ['castle'],
    theme: 'castle',
    story: { he: 'בטירת הספרים האותיות התפזרו מהספרים! אבן הידע הסגולה תחזור רק כשתקראו משפטים וסיפורים. רוחות הדיו מסתובבות במסדרונות.', en: 'In the Castle of Books, read sentences and stories!' },
    enemy: { name: 'רוח דיו', nameEn: 'Ink Muddle', color: '#37474f', count: 8 },
    sky: { day: '#f2c88f', night: '#2a1a3a' },
    palette: { grass: '#8db255', ground: '#6d4c41', rock: '#a59fb0', water: '#3f7fe0', leaves: '#5b8c2a', flowers: ['#ffd54f', '#e53935', '#8e24aa'] },
    layout: { hills: 0.3, castle: [40, 30], lake: [16, 50, 8], village: [56, 54], arena: [40, 8], spawn: [40, 68] },
    animals: ['horse', 'cat', 'dog', 'owl', 'dragon', 'mouse'],
    npcs: [
      { id: 'pixi', name: 'פיקסי', nameEn: 'Pixi', role: 'guide', look: { skin: '#9b59d0', shirt: '#9b59d0', pants: '#6b3fa0', hair: '#bfe9ff' }, voice: V(1.6, 0.9), pos: [43, 66], hello: { en: 'Welcome to the castle! Can you read?', he: 'ברוכים הבאים לטירה! אתה יודע לקרוא?' } },
      { id: 'queen', name: 'המלכה אִירִיס', nameEn: 'Queen Iris', role: 'quest', look: { skin: '#f7d7b5', shirt: '#8e24aa', pants: '#4a148c', hair: '#d9a441', hat: 'crown' }, voice: V(1.15, 0.8), pos: [40, 44], hello: { en: 'Welcome to my castle, young hero!', he: 'ברוך הבא לטירה שלי, גיבור צעיר!' } },
      { id: 'wizard', name: 'הקוסם זִיגִי', nameEn: 'Ziggy the Wizard', role: 'quest', look: { skin: '#f1c27d', shirt: '#3949ab', pants: '#1a237e', hair: '#e8e8e8', hat: 'wizard' }, voice: V(0.85, 0.75), pos: [26, 40], hello: { en: 'Hello! I love riddles. Do you?', he: 'שלום! אני אוהב חידות. גם אתה?' } },
      { id: 'guard', name: 'שומר הטירה', nameEn: 'Castle Guard', role: 'quest', look: { skin: '#d9a066', shirt: '#607d8b', pants: '#37474f', hair: '#2b1a0e', hat: 'helmet' }, voice: V(0.75, 0.8), pos: [52, 40], hello: { en: 'Halt! Only good readers can pass!', he: 'עצור! רק קוראים טובים יכולים לעבור!' } },
      { id: 'merchant', name: 'הסוחר מֶרְק', nameEn: 'Merchant Mark', role: 'shop', look: { skin: '#a86b3c', shirt: '#f39c12', pants: '#2c3e50', hair: '#111111', hat: 'cap' }, voice: V(1.0), pos: [56, 58], hello: { en: 'Royal gear for royal heroes!', he: 'ציוד מלכותי לגיבורים מלכותיים!' } },
    ],
    quests: [
      {
        id: 'w4_main', kind: 'main', giver: 'queen', title: 'הספרים של המלכה', titleEn: 'The Queen\'s Books',
        offer: { en: 'My library is in danger! Read two stories and answer the questions.', he: 'הספרייה שלי בסכנה! קראו שני סיפורים וענו על השאלות.' },
        done: { en: 'You are a wonderful reader! Take this royal crown.', he: 'אתה קורא נפלא! קח את הכתר המלכותי.' },
        steps: [
          { type: 'game', game: 'story', count: 2, he: 'קראו 2 סיפורים אצל המלכה' },
          { type: 'learn', count: 5, he: 'זהו 5 מילים או משפטים בטירה' },
          { type: 'game', game: 'instruction', count: 1, he: 'בצעו הוראה באנגלית' },
        ],
        reward: { coins: 120, diamonds: 6, gear: 'helmet_crown' },
      },
      {
        id: 'w4_riddles', kind: 'side', giver: 'wizard', title: 'חידות הקוסם', titleEn: 'Wizard Riddles',
        offer: { en: 'Solve three of my riddles!', he: 'פתרו שלוש מהחידות שלי!' },
        done: { en: 'Magic! You solved them all.', he: 'קסם! פתרתם את כולן.' },
        steps: [{ type: 'game', game: 'riddle', count: 3, he: 'פתרו 3 חידות אצל הקוסם' }],
        reward: { coins: 70, diamonds: 4, gear: 'armor_gold' },
      },
      {
        id: 'w4_guard', kind: 'side', giver: 'guard', title: 'אוצרות הטירה', titleEn: 'Castle Treasure',
        offer: { en: 'The castle chests are locked with English words. Open two!', he: 'תיבות הטירה נעולות במילים באנגלית. פתחו שתיים!' },
        done: { en: 'Well done, knight!', he: 'כל הכבוד, אביר!' },
        steps: [{ type: 'chest', count: 2, he: 'פתחו 2 תיבות אוצר' }],
        reward: { coins: 60, diamonds: 3, gear: 'boots_gold' },
      },
    ],
    boss: { name: 'רוח הספרייה', nameEn: 'Library Ghost', he: 'רוח הספרייה החביבה שואלת שאלות קריאה. ענו נכון והשער ייפתח!', color: '#b39ddb', mastery: 0.15 },
  },
  {
    id: 'w5', name: 'איי השמיים', nameEn: 'Sky Islands', stage: 5, zones: ['sky'],
    theme: 'sky',
    story: { he: 'באיי השמיים מחכה אבן הידע האחרונה, הזהובה. כאן משתמשים בכל מה שלמדתם: משפטים, שיחות והוראות. אחרי חמש האבנים, הממלכות יחזרו לזרוח!', en: 'The last Golden Stone waits in the Sky Islands!' },
    enemy: { name: 'בלבול סערה', nameEn: 'Storm Muddle', color: '#5c6bc0', count: 8 },
    sky: { day: '#5ec8ff', night: '#1c2a6a' },
    palette: { grass: '#a5e07e', ground: '#a1887f', rock: '#eceff1', water: '#64b5f6', leaves: '#66bb6a', flowers: ['#f48fb1', '#fff176', '#ce93d8'] },
    layout: { hills: 0.4, islands: true, village: [40, 50], arena: [40, 10], spawn: [40, 68] },
    animals: ['bird', 'parrot', 'flamingo', 'eagle', 'butterfly', 'rabbit'],
    npcs: [
      { id: 'pixi', name: 'פיקסי', nameEn: 'Pixi', role: 'guide', look: { skin: '#9b59d0', shirt: '#9b59d0', pants: '#6b3fa0', hair: '#bfe9ff' }, voice: V(1.6, 0.9), pos: [43, 66], hello: { en: 'We are in the sky! Here we talk in English!', he: 'אנחנו בשמיים! כאן מדברים אנגלית!' } },
      { id: 'cloud', name: 'שומר העננים', nameEn: 'Cloud Keeper', role: 'quest', look: { skin: '#e3f2fd', shirt: '#90caf9', pants: '#5c6bc0', hair: '#ffffff', hat: 'wizard' }, voice: V(0.9, 0.8), pos: [40, 40], hello: { en: 'Hello, hero! Can you speak English?', he: 'שלום, גיבור! אתה יודע לדבר אנגלית?' } },
      { id: 'merchant', name: 'הסוחר מֶרְק', nameEn: 'Merchant Mark', role: 'shop', look: { skin: '#a86b3c', shirt: '#f39c12', pants: '#2c3e50', hair: '#111111', hat: 'cap' }, voice: V(1.0), pos: [50, 56], hello: { en: 'The best gear in the sky!', he: 'הציוד הכי טוב בשמיים!' } },
    ],
    quests: [
      {
        id: 'w5_main', kind: 'main', giver: 'cloud', title: 'שיחה בעננים', titleEn: 'Talk in the Clouds',
        offer: { en: 'To reach the highest island, talk with me in English three times.', he: 'כדי להגיע לאי הגבוה ביותר, דברו איתי אנגלית שלוש פעמים.' },
        done: { en: 'You speak English like a hero! Take the sky wings.', he: 'אתה מדבר אנגלית כמו גיבור! קח את כנפי השמיים.' },
        steps: [
          { type: 'game', game: 'dialogue', count: 3, he: 'נהלו 3 שיחות עם שומר העננים' },
          { type: 'speak', count: 4, he: 'אמרו 4 משפטים או מילים בקול' },
          { type: 'learn', count: 5, he: 'זהו 5 מילים או משפטים' },
        ],
        reward: { coins: 150, diamonds: 8, gear: 'backpack_wings' },
      },
    ],
    boss: { name: 'מלך הסערה', nameEn: 'Storm King', he: 'מלך הסערה החביב רוצה לשוחח. ענו נכון והסערה תיגמר!', color: '#5c6bc0', mastery: 0.15 },
  },
];

export const WORLD_BY_ID = Object.fromEntries(WORLDS.map((w) => [w.id, w]));

// ---------- gear ----------
export type Slot = 'sword' | 'shield' | 'helmet' | 'armor' | 'boots' | 'backpack';
export interface GearDef { id: string; slot: Slot; en: string; he: string; color: string; tier: number; coins: number; diamonds: number; special?: boolean; ability?: string }

function tierSet(slot: Slot, enName: string, heName: string, base: number): GearDef[] {
  const t = [
    { k: 'wood', en: 'wooden', he: 'מעץ', c: '#a0703a', coins: base, d: 0 },
    { k: 'stone', en: 'stone', he: 'מאבן', c: '#8a8a8a', coins: base * 2, d: 0 },
    { k: 'iron', en: 'iron', he: 'מברזל', c: '#d9d9d9', coins: base * 4, d: 0 },
    { k: 'gold', en: 'golden', he: 'מזהב', c: '#f2c94c', coins: base * 6, d: 3 },
    { k: 'diamond', en: 'diamond', he: 'מיהלום', c: '#5fe0d9', coins: base * 8, d: 8 },
  ];
  return t.map((x, i) => ({ id: `${slot}_${x.k}`, slot, en: `${x.en} ${enName}`, he: `${heName} ${x.he}`, color: x.c, tier: i + 1, coins: x.coins, diamonds: x.d }));
}

export const GEAR: GearDef[] = [
  ...tierSet('sword', 'sword', 'חרב', 25),
  ...tierSet('shield', 'shield', 'מגן', 20),
  ...tierSet('helmet', 'helmet', 'קסדה', 20),
  ...tierSet('armor', 'armor', 'שריון', 30),
  ...tierSet('boots', 'boots', 'מגפיים', 15).map((g) => ({ ...g, ability: `מהירות +${g.tier * 6}%` })),
  { id: 'backpack_leather', slot: 'backpack', en: 'backpack', he: 'תרמיל', color: '#8d6e63', tier: 1, coins: 40, diamonds: 0, ability: 'אוסף חפצים ממרחק' },
  { id: 'backpack_explorer', slot: 'backpack', en: 'explorer backpack', he: 'תרמיל חוקרים', color: '#2e7d32', tier: 3, coins: 120, diamonds: 2, ability: 'אוסף חפצים ממרחק גדול' },
  // special rewards (quests only)
  { id: 'sword_valley', slot: 'sword', en: 'Valley Sword', he: 'חרב העמק', color: '#66ff88', tier: 3, coins: 0, diamonds: 0, special: true },
  { id: 'sword_crystal', slot: 'sword', en: 'Crystal Sword', he: 'חרב הקריסטל', color: '#b388ff', tier: 4, coins: 0, diamonds: 0, special: true },
  { id: 'shield_mountain', slot: 'shield', en: 'Mountain Shield', he: 'מגן ההרים', color: '#90a4ae', tier: 4, coins: 0, diamonds: 0, special: true },
  { id: 'helmet_crown', slot: 'helmet', en: 'Royal Crown', he: 'הכתר המלכותי', color: '#ffd54f', tier: 5, coins: 0, diamonds: 0, special: true },
  { id: 'backpack_wings', slot: 'backpack', en: 'Sky Wings', he: 'כנפי השמיים', color: '#e1f5fe', tier: 5, coins: 0, diamonds: 0, special: true, ability: 'קפיצה גבוהה' },
  { id: 'boots_leather', slot: 'boots', en: 'leather boots', he: 'מגפי עור', color: '#795548', tier: 1, coins: 0, diamonds: 0, special: true, ability: 'מהירות +6%' },
  { id: 'helmet_leather', slot: 'helmet', en: 'leather helmet', he: 'קסדת עור', color: '#8d6e63', tier: 1, coins: 0, diamonds: 0, special: true },
];
export const GEAR_BY_ID = Object.fromEntries(GEAR.map((g) => [g.id, g]));
export const SLOT_HE: Record<Slot, string> = { sword: 'חרב', shield: 'מגן', helmet: 'קסדה', armor: 'שריון', boots: 'מגפיים', backpack: 'גב' };
