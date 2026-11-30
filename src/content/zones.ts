import type { Unit, Zone } from './types';
import { LETTER_ORDER, RHYMES, WORDS } from './words';
import { SENTENCE_GROUPS } from './sentences';
import { STORIES, DIALOGUES, RIDDLES } from './stories';

const W = ['listen', 'picture', 'decode', 'match', 'memory', 'missing', 'spell', 'speak'] as const;
const L = ['listen', 'caseMatch', 'firstLetter', 'sound', 'memory', 'speak'] as const;
const S = ['sentenceChoice', 'decode', 'build', 'speak'] as const;
const P = ['sound', 'firstLetter', 'caseMatch', 'speak'] as const; // letter sounds
const B = ['blend', 'decode', 'listen', 'spell', 'speak'] as const; // blending CVC words

/** Word ids by their English text (for the phonics units). */
const byEn = (s: string) => s.trim().split(/\s+/).map((en) => {
  const w = WORDS.find((x) => x.en === en);
  if (!w) throw new Error('no word ' + en);
  return w.id;
});

const ids = (s: string) => s.trim().split(/\s+/);
const letters = (s: string) => s.split('').map((l) => `L_${l}`);
const sents = (g: string) => SENTENCE_GROUPS[g].map((x) => x.id);
const riddleAnswers = (...ans: string[]) => RIDDLES.filter((r) => ans.includes(r.answer)).map((r) => r.answer);

function unit(id: string, title: string, goal: string, icon: string, items: string[], games: readonly Unit['games'][number][], reward: Unit['reward'], extra: Partial<Unit> = {}): Unit {
  return { id, title, goal, icon, items, games: [...games], reward, ...extra };
}

const lo = LETTER_ORDER.join('');

export const ZONES: Zone[] = [
  {
    id: 'forest', name: 'היער', nameEn: 'Forest', stage: 1, stageName: 'יסודות', icon: '🌲', biome: 'forest',
    pos: { x: 13, y: 70 },
    npc: { name: 'היערן אוֹק', icon: '🧔', hello: 'Hello! Welcome to the forest!', helloHe: 'שלום! ברוכים הבאים ליער! העצים כאן מדברים באותיות.' },
    boss: { name: 'עץ האותיות', he: 'העץ הזקן נעול בערפל. רק מי שמכיר את כל האותיות יכול לפתוח אותו!' },
    units: [
      unit('f1', 'אותיות ראשונות', 'פותחים את השביל ליער', '🌱', letters(lo.slice(0, 6)), L, { icon: '🪵', en: 'stick', he: 'מקל' }),
      unit('f2', 'עוד אותיות', 'קוטפים פירות מהעץ', '🍃', letters(lo.slice(6, 12)), L, { icon: '🪓', en: 'axe', he: 'גרזן' }),
      unit('f3', 'אותיות היער', 'בונים גשר על הנחל', '🌿', letters(lo.slice(12, 18)), L, { icon: '🎒', en: 'bag', he: 'תיק' }),
      unit('f4', 'כל האותיות', 'מגיעים לעץ הזקן', '🌳', letters(lo.slice(18)), L, { icon: '🗝️', en: 'old key', he: 'מפתח עתיק' }),
      unit('f5', 'דברים ביער', 'מוצאים את שער הכפר', '🍄', ids('tree leaf flower sun moon star cloud rain mushroom grass'), W, { icon: '🔦', en: 'flashlight', he: 'פנס' }),
      unit('f6', 'חרוזים', 'שרים עם ציפורי היער', '🎵', RHYMES.map((r) => r[0]), ['rhyme'], { icon: '🎶', en: 'flute', he: 'חליל' }),
    ],
  },
  {
    id: 'sounds', name: 'מערת הצלילים', nameEn: 'Sound Cave', stage: 1, stageName: 'יסודות', icon: '🔊', biome: 'cave',
    pos: { x: 27, y: 62 },
    npc: { name: 'העטלפה אֶקוֹ', icon: '🦇', hello: 'Every letter has a sound! Listen: sss, aah, tuh!', helloHe: 'לכל אות יש צליל! אם מחברים צלילים, אפשר לקרוא כל מילה!' },
    boss: { name: 'הד המערה', he: 'ההד הגדול חוזר רק על מי שמכיר את הצלילים ויודע לחבר אותם למילים!' },
    units: [
      unit('s1', 'צלילים: s a t p', 'שומעים את ההד הראשון', '👂', letters('satp'), P, { icon: '🔔', en: 'bell', he: 'פעמון' }),
      unit('s2', 'צלילים: i n m d', 'מדליקים פנס במערה', '🕯️', letters('inmd'), P, { icon: '🕯️', en: 'candle', he: 'נר' }),
      unit('s3', 'צלילים: g o c k', 'מוצאים את השביל הנסתר', '🪨', letters('gock'), P, { icon: '🧭', en: 'compass', he: 'מצפן' }),
      unit('s4', 'צלילים: e u r h b', 'מעירים את העטלפים', '🦇', letters('eurhb'), P, { icon: '🪶', en: 'feather', he: 'נוצה' }),
      unit('s5', 'צלילים: f l j v w', 'שומעים את מפל המים', '💧', letters('fljvw'), P, { icon: '🐚', en: 'shell', he: 'צדף' }),
      unit('s6', 'צלילים: x y z q', 'מגיעים ללב המערה', '💎', letters('xyzq'), P, { icon: '💎', en: 'gem', he: 'אבן חן' }),
      unit('s7', 'מחברים צלילים: a', 'הקריסטלים מתחילים לשיר', '🎶', byEn('cat hat bat bag map dad sad'), B, { icon: '🎤', en: 'microphone', he: 'מיקרופון' }),
      unit('s8', 'מחברים צלילים: i o', 'פותחים את דלת הקריסטל', '🚪', byEn('pig big dig sit six dog box fox hot mom'), B, { icon: '🔑', en: 'crystal key', he: 'מפתח קריסטל' }),
      unit('s9', 'מחברים צלילים: e u', 'יוצאים מהמערה כקוראים!', '📖', byEn('bed red ten pen leg sun cup run'), B, { icon: '📜', en: 'scroll', he: 'מגילה' }),
    ],
  },
  {
    id: 'village', name: 'הכפר', nameEn: 'Village', stage: 1, stageName: 'יסודות', icon: '🏘️', biome: 'village',
    pos: { x: 25, y: 42 },
    npc: { name: 'הסוחרת לוּנָה', icon: '👩‍🌾', hello: 'Hi! Can you count with me?', helloHe: 'היי! תעזור לי לספור ולצבוע את הכפר?' },
    boss: { name: 'שוק הכפר', he: 'השוק סגור בערפל. צריך לספור את כל הסחורה ולזהות צבעים כדי לפתוח אותו!' },
    units: [
      unit('v1', 'מספרים 1-10', 'סופרים מטבעות בחנות', '🔢', ids('n1 n2 n3 n4 n5 n6 n7 n8 n9 n10'), W, { icon: '👛', en: 'purse', he: 'ארנק' }),
      unit('v2', 'מספרים 11-20', 'סופרים לבנים לבית', '🧮', ids('n11 n12 n13 n14 n15 n16 n17 n18 n19 n20'), W, { icon: '📏', en: 'ruler', he: 'סרגל' }),
      unit('v3', 'צבעים', 'צובעים את בתי הכפר', '🎨', ids('c_red c_blue c_green c_yellow c_orange c_purple c_pink c_brown c_black c_white c_gray'), W, { icon: '🖌️', en: 'paintbrush', he: 'מכחול' }),
      unit('v4', 'בבית', 'מרהטים את הבית של לונה', '🏠', ids('house door window bed chair ball book cup bag hat'), W, { icon: '🛋️', en: 'sofa', he: 'ספה' }),
      unit('v5', 'עוד חפצים', 'מתקנים את העגלה', '🚲', ids('box key clock lamp pen phone car bike shoe shirt'), W, { icon: '🛒', en: 'cart', he: 'עגלה' }),
      unit('v6', 'צורות', 'בונים שלטים לכפר', '🔺', ids('circle square triangle rectangle heart'), W, { icon: '🪧', en: 'sign', he: 'שלט' }),
      unit('v7', 'בגדים', 'מתלבשים לפסטיבל', '👗', ids('dress pants socks coat scarf gloves glasses'), W, { icon: '👒', en: 'sun hat', he: 'כובע שמש' }),
      unit('v8', 'צעצועים', 'מסדרים את חנות הצעצועים', '🧸', ids('doll teddy_bear kite yo-yo robot balloon puzzle drum'), W, { icon: '🪀', en: 'toy', he: 'צעצוע' }),
      unit('v9', 'בית הספר', 'עוזרים למורה בכיתה', '✏️', ids('pencil ruler scissors notebook crayon computer'), W, { icon: '🎓', en: 'cap', he: 'כובע סיום' }),
    ],
  },
  {
    id: 'farm', name: 'החווה', nameEn: 'Farm', stage: 1, stageName: 'יסודות', icon: '🚜', biome: 'farm',
    pos: { x: 39, y: 72 },
    npc: { name: 'האיכר בֶּן', icon: '👨‍🌾', hello: 'Hello! The animals are hungry!', helloHe: 'שלום! החיות רעבות! תעזור לי להאכיל אותן?' },
    boss: { name: 'ארוחת החווה', he: 'כל החיות רעבות! האכל את כולן כדי לפזר את הערפל!' },
    units: [
      unit('fa1', 'חיות החווה', 'החיות יוצאות מהאסם', '🐄', ids('cow pig sheep horse chicken duck dog cat rabbit goat bee mouse'), [...W, 'riddle'], { icon: '🐣', en: 'chick', he: 'אפרוח' }),
      unit('fa2', 'פירות', 'קוטפים פירות במטע', '🍎', ids('apple banana orange grapes strawberry cherry pear watermelon lemon peach'), [...W, 'riddle'], { icon: '🧺', en: 'basket', he: 'סל' }),
      unit('fa3', 'אוכל', 'מכינים ארוחה לחיות', '🍞', ids('bread cheese egg milk water cake carrot corn'), [...W, 'riddle'], { icon: '🥄', en: 'spoon', he: 'כף' }),
      unit('fa4', 'עוד אוכל', 'מאכילים את כל החווה', '🍕', ids('potato cookie pizza juice honey soup'), W, { icon: '🌾', en: 'wheat', he: 'חיטה' }),
      unit('fa5', 'ירקות', 'שותלים גינת ירק', '🥕', ids('tomato cucumber onion pepper lettuce broccoli'), W, { icon: '🌱', en: 'seeds', he: 'זרעים' }),
      unit('fa6', 'ארוחות ומשקאות', 'מכינים ארוחה לאיכר', '🥞', ids('tea rice ice_cream breakfast lunch dinner'), W, { icon: '🧺', en: 'picnic basket', he: 'סל פיקניק' }),
      unit('fa7', 'כלי מטבח', 'עורכים את השולחן', '🍽️', ids('spoon fork knife plate bowl bottle'), W, { icon: '🫖', en: 'teapot', he: 'קומקום' }),
    ],
  },
  {
    id: 'mine', name: 'המכרה', nameEn: 'Mine', stage: 2, stageName: 'אוצר מילים', icon: '⛏️', biome: 'mine',
    pos: { x: 53, y: 46 },
    npc: { name: 'הכורה גְּרִיט', icon: '👷', hello: 'Hello, miner! Take a pickaxe!', helloHe: 'שלום, כורה! קח מכוש, יש פה יהלומים!' },
    boss: { name: 'קיר הסלע', he: 'קיר סלע ענק חוסם את המכרה. כל מילה נכונה מנפצת עוד אבן!' },
    units: [
      unit('m1', 'כלי עבודה', 'מקבלים מכוש', '⛏️', ids('pickaxe axe hammer sword shield bow saw'), [...W, 'riddle'], { icon: '⛏️', en: 'pickaxe', he: 'מכוש' }),
      unit('m2', 'עוד כלים', 'מדליקים את המנהרה', '🏮', ids('bucket ladder rope lantern magnet map compass'), W, { icon: '🏮', en: 'lantern', he: 'פנס' }),
      unit('m3', 'חומרים', 'כורים אבנים ומתכות', '🪨', ids('stone wood dirt sand coal iron'), W, { icon: '⚒️', en: 'tools', he: 'כלים' }),
      unit('m4', 'אוצרות', 'מוצאים את היהלום הראשון', '💎', ids('gold diamond brick glass wool ice'), [...W, 'riddle'], { icon: '💎', en: 'diamond', he: 'יהלום' }),
      unit('m5', 'סופרים עד 100', 'סופרים את האוצר', '💯', ids('n30 n40 n50 n60 n70 n80 n90 n100'), W, { icon: '🪙', en: 'gold coin', he: 'מטבע זהב' }),
    ],
  },
  {
    id: 'lake', name: 'האגם', nameEn: 'Lake', stage: 2, stageName: 'אוצר מילים', icon: '🏞️', biome: 'lake',
    pos: { x: 40, y: 17 },
    npc: { name: 'הדייגת מָרִין', icon: '🧑‍🦰', hello: 'Hi! Can you swim?', helloHe: 'היי! אתה יודע לשחות? בוא נלמד פעולות!' },
    boss: { name: 'הסירה האבודה', he: 'הסירה נתקעה בערפל! עשה את הפעולות הנכונות כדי להחזיר אותה לחוף!' },
    units: [
      unit('l1', 'פעולות 1', 'לומדים לשחות', '🏊', ids('run jump swim eat drink sleep walk fly'), W, { icon: '🎣', en: 'fishing rod', he: 'חכה' }),
      unit('l2', 'פעולות 2', 'בונים סירה', '🏗️', ids('climb read write sing dance sit stand build dig'), W, { icon: '🛶', en: 'canoe', he: 'סירה' }),
      unit('l3', 'פעולות 3', 'משחקים על החוף', '🎮', ids('cook play look listen throw ride laugh wash'), W, { icon: '🏐', en: 'beach ball', he: 'כדור חוף' }),
      unit('l4', 'מקומות', 'מציירים מפה של העולם', '🗺️', ids('lake forest village farm mountain castle sea beach school island bridge road city shop'), W, { icon: '🧭', en: 'compass', he: 'מצפן' }),
      unit('l5', 'חיות הבר', 'פוגשים את חיות האגם', '🐸', ids('fish frog fox bear wolf owl turtle snake lion monkey elephant butterfly spider bat whale bird'), [...W, 'riddle'], { icon: '🔭', en: 'telescope', he: 'משקפת' }),
      unit('l6', 'חיות ים וציפורים', 'צוללים במפרץ', '🐬', ids('octopus crab shark dolphin seal parrot penguin eagle flamingo'), W, { icon: '🤿', en: 'diving mask', he: 'מסכת צלילה' }),
      unit('l7', 'חרקים ופעלים', 'עוזרים לנמלים', '🐜', ids('ant ladybug caterpillar hamster open close find take give draw clap'), W, { icon: '🔍', en: 'magnifier', he: 'זכוכית מגדלת' }),
    ],
  },
  {
    id: 'cave', name: 'המערה', nameEn: 'Cave', stage: 3, stageName: 'משפטים', icon: '🕯️', biome: 'cave',
    pos: { x: 64, y: 76 },
    npc: { name: 'העטלף בּוּ', icon: '🦇', hello: 'Hello! I have a map!', helloHe: 'שלום! במערה מדברים במשפטים. בוא נלמד!' },
    boss: { name: 'דלת המשפטים', he: 'דלת אבן ענקית נפתחת רק למי שבונה משפטים נכונים!' },
    units: [
      unit('c1', 'משפחה', 'מוצאים תמונה משפחתית', '👨‍👩‍👧', ids('mom dad brother sister baby grandma grandpa friend family'), W, { icon: '🖼️', en: 'picture', he: 'תמונה' }),
      unit('c2', 'תיאורים', 'מדליקים לפידים', '🔥', ids('big small hot cold happy sad fast slow new old tall'), W, { icon: '🔥', en: 'torch', he: 'לפיד' }),
      unit('c3', 'I have / I want', 'אוספים ציוד למסע', '🎒', [...sents('have'), ...sents('want')], S, { icon: '🥾', en: 'boots', he: 'מגפיים' }),
      unit('c4', 'The ... is ...', 'מתארים את יצורי המערה', '🐄', sents('is'), S, { icon: '🗺️', en: 'cave map', he: 'מפת מערה' }),
      unit('c5', 'This is / I like / I see', 'מוצאים את היציאה', '👀', sents('this'), S, { icon: '🪔', en: 'oil lamp', he: 'מנורת שמן' }),
      unit('c6', 'רגשות ומקצועות', 'פוגשים את אנשי המערה', '😮', ids('angry scared tired surprised hungry doctor teacher farmer police_officer firefighter chef pilot builder'), W, { icon: '🪪', en: 'badge', he: 'תג' }),
      unit('c7', 'I am / You are / He is', 'מציגים את עצמנו', '🙋', sents('am'), S, { icon: '🎭', en: 'mask', he: 'מסכה' }),
      unit('c8', "don't / can't / not", 'פותרים את חידת השלילה', '🚫', sents('neg'), S, { icon: '🧩', en: 'puzzle piece', he: 'חלק פאזל' }),
    ],
  },
  {
    id: 'mountains', name: 'ההרים', nameEn: 'Mountains', stage: 3, stageName: 'משפטים', icon: '⛰️', biome: 'mountains',
    pos: { x: 70, y: 22 },
    npc: { name: 'המטפסת סְקַיי', icon: '🧗‍♀️', hello: 'Hi! I can climb! Can you?', helloHe: 'היי! אני יכולה לטפס! גם אתה?' },
    boss: { name: 'הטיפוס לפסגה', he: 'הפסגה מכוסה ערפל. ענה על השאלות כדי לטפס עד למעלה!' },
    units: [
      unit('mo1', 'הגוף', 'מתכוננים לטיפוס', '💪', ids('head eye ear nose mouth hand foot leg arm tooth'), W, { icon: '🧤', en: 'gloves', he: 'כפפות' }),
      unit('mo2', 'איפה זה? in / on / under', 'מוצאים את החבל', '📦', [...ids('in on under next_to'), ...sents('prep')], ['listen', 'picture', 'sentenceChoice', 'build', 'speak'], { icon: '🪢', en: 'rope', he: 'חבל' }),
      unit('mo3', 'I can', 'מטפסים על הצוק', '🧗', sents('can'), S, { icon: '🥽', en: 'goggles', he: 'משקפי שלג' }),
      unit('mo4', 'Where is...?', 'מחפשים את הדגל', '📍', sents('where'), S, { icon: '🚩', en: 'flag', he: 'דגל' }),
      unit('mo5', 'Give me / Is it / Let\'s', 'מקימים מחנה', '⛺', sents('give'), S, { icon: '⛺', en: 'tent', he: 'אוהל' }),
      unit('mo6', 'מזג אוויר ועונות', 'מנבאים את מזג האוויר', '🌦️', ids('snow wind storm rainbow sunny winter spring summer autumn'), W, { icon: '🌡️', en: 'thermometer', he: 'מדחום' }),
      unit('mo7', 'ימי השבוע', 'מסמנים לוח שנה', '📅', ids('sunday monday tuesday wednesday thursday friday saturday'), W, { icon: '📆', en: 'calendar', he: 'לוח שנה' }),
      unit('mo8', 'חודשים', 'חוגגים ימי הולדת', '🎂', ids('january february march april may june july august september october november december'), W, { icon: '🎂', en: 'birthday cake', he: 'עוגת יום הולדת' }),
      unit('mo9', 'השעון', 'מכוונים את שעון ההר', '🕒', ids('t1 t2 t3 t4 t5 t6 t7 t8 t9 t10 t11 t12 t2h t4h t7h t9h'), W, { icon: '⌚', en: 'watch', he: 'שעון יד' }),
      unit('mo10', 'זמנים', 'יוצאים למסע ארוך', '🌅', ids('morning afternoon evening night today yesterday tomorrow'), W, { icon: '🧭', en: 'old compass', he: 'מצפן עתיק' }),
    ],
  },
  {
    id: 'castle', name: 'הטירה', nameEn: 'Castle', stage: 4, stageName: 'הבנת הנקרא', icon: '🏰', biome: 'castle',
    pos: { x: 85, y: 52 },
    npc: { name: 'המלכה אִירִיס', icon: '👸', hello: 'Welcome to my castle! Can you read?', helloHe: 'ברוכים הבאים לטירה שלי! אתה יודע לקרוא?' },
    boss: { name: 'ספר החידות של המלך', he: 'ספר החידות נעול. קרא, הבן וענה כדי לפתוח אותו!' },
    units: [
      unit('ca1', 'מילים בטירה', 'נכנסים בשער הטירה', '👑', ids('king queen knight crown dragon tower treasure ring letter candle ghost magic flag'), W, { icon: '🛡️', en: 'shield', he: 'מגן' }),
      unit('ca2', 'הוראות', 'עוזרים למשרתים', '📜', [], ['instruction'], { icon: '📜', en: 'scroll', he: 'מגילה' }, { instructions: true }),
      unit('ca3', 'סיפורים א', 'פותחים את הספרייה', '📗', [], ['story'], { icon: '📗', en: 'green book', he: 'ספר ירוק' }, { stories: STORIES.slice(0, 5).map((s) => s.id) }),
      unit('ca4', 'סיפורים ב', 'מוצאים חדר סודי', '📘', [], ['story'], { icon: '📘', en: 'blue book', he: 'ספר כחול' }, { stories: STORIES.slice(5, 10).map((s) => s.id) }),
      unit('ca5', 'חידות', 'פותרים את חידות המלך', '❓', riddleAnswers('elephant', 'owl', 'turtle', 'monkey', 'sun', 'moon', 'key', 'bed', 'book', 'crown', 'dragon', 'candle'), ['riddle'], { icon: '🔮', en: 'crystal ball', he: 'כדור בדולח' }),
      unit('ca6', 'סיפורים ג', 'מגיעים לחדר הכתר', '📙', [], ['story'], { icon: '📙', en: 'orange book', he: 'ספר כתום' }, { stories: STORIES.slice(10, 16).map((s) => s.id) }),
      unit('ca7', 'חדרים והגוף', 'מסיירים בחדרי הטירה', '🛋️', ids('kitchen bedroom bathroom living_room garden hair finger face'), W, { icon: '🗝️', en: 'castle key', he: 'מפתח הטירה' }),
      unit('ca8', 'has / likes / a / an', 'מסדרים את ספריית המלך', '📚', [...sents('has'), ...sents('an')], S, { icon: '🖋️', en: 'quill', he: 'נוצת כתיבה' }),
      unit('ca9', 'סיפורים ד', 'קוראים לילדי הטירה', '📕', [], ['story'], { icon: '📕', en: 'red book', he: 'ספר אדום' }, { stories: STORIES.slice(16).map((s) => s.id) }),
    ],
  },
  {
    id: 'sky', name: 'איי השמיים', nameEn: 'Sky Islands', stage: 5, stageName: 'שיחה', icon: '☁️', biome: 'sky',
    pos: { x: 89, y: 15 },
    npc: { name: 'שומר העננים', icon: '🧙‍♂️', hello: 'Hello, hero! Can you speak English?', helloHe: 'שלום, גיבור! כאן מדברים אנגלית. בוא נשוחח!' },
    boss: { name: 'השיחה עם שומר העננים', he: 'כדי להגיע לאי הגבוה ביותר, צריך לשוחח עם שומר העננים באנגלית!' },
    units: [
      unit('s1', 'מילות שיחה', 'עולים על ענן ראשון', '💬', ids('hello goodbye please thank_you yes no sorry help name what where who how'), W, { icon: '🎈', en: 'balloon', he: 'בלון' }),
      unit('s2', 'שיחות 1', 'מכירים את תושבי העננים', '🗣️', [], ['dialogue'], { icon: '🪁', en: 'kite', he: 'עפיפון' }, { dialogues: DIALOGUES.slice(0, 5).map((d) => d.id) }),
      unit('s3', 'שיחות 2', 'מגיעים לאי הגבוה', '🌈', [], ['dialogue'], { icon: '🌈', en: 'rainbow', he: 'קשת בענן' }, { dialogues: DIALOGUES.slice(5).map((d) => d.id) }),
      unit('s4', 'שאלות ופעולות', 'שואלים את תושבי העננים', '❔', [...sents('questions'), ...sents('present')], S, { icon: '🪽', en: 'wings', he: 'כנפיים' }),
    ],
  },
];

export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z]));
export function findUnit(unitId: string) {
  for (const z of ZONES) for (const u of z.units) if (u.id === unitId) return { zone: z, unit: u };
  throw new Error('unknown unit ' + unitId);
}

export const RANKS = [
  { xp: 0, en: 'Explorer', he: 'חוקר' },
  { xp: 100, en: 'Builder', he: 'בנאי' },
  { xp: 250, en: 'Miner', he: 'כורה' },
  { xp: 500, en: 'Farmer', he: 'איכר' },
  { xp: 850, en: 'Ranger', he: 'שומר יער' },
  { xp: 1300, en: 'Climber', he: 'מטפס' },
  { xp: 1900, en: 'Knight', he: 'אביר' },
  { xp: 2600, en: 'Wizard', he: 'קוסם' },
  { xp: 3500, en: 'Hero', he: 'גיבור' },
  { xp: 4600, en: 'Legend', he: 'אגדה' },
];

/** Things for the house. icon may be a special block icon. */
export interface ShopItem { id: string; en: string; he: string; icon: string; coins: number; diamonds: number; needsZone?: string }
export const SHOP: ShopItem[] = [
  { id: 'b_grass', en: 'grass', he: 'דשא', icon: 'block:grass', coins: 2, diamonds: 0 },
  { id: 'b_dirt', en: 'dirt', he: 'אדמה', icon: 'block:dirt', coins: 2, diamonds: 0 },
  { id: 'b_wood', en: 'wood', he: 'עץ', icon: 'block:wood', coins: 3, diamonds: 0 },
  { id: 'b_stone', en: 'stone', he: 'אבן', icon: 'block:stone', coins: 3, diamonds: 0 },
  { id: 'b_sand', en: 'sand', he: 'חול', icon: 'block:sand', coins: 3, diamonds: 0 },
  { id: 'b_brick', en: 'brick', he: 'לבנה', icon: 'block:brick', coins: 4, diamonds: 0, needsZone: 'mine' },
  { id: 'b_glass', en: 'glass', he: 'זכוכית', icon: 'block:glass', coins: 4, diamonds: 0, needsZone: 'mine' },
  { id: 'b_wool', en: 'wool', he: 'צמר', icon: 'block:wool', coins: 4, diamonds: 0, needsZone: 'mine' },
  { id: 'b_ice', en: 'ice', he: 'קרח', icon: 'block:ice', coins: 5, diamonds: 0, needsZone: 'mine' },
  { id: 'b_water', en: 'water', he: 'מים', icon: 'block:water', coins: 3, diamonds: 0, needsZone: 'lake' },
  { id: 'b_gold', en: 'gold', he: 'זהב', icon: 'block:gold', coins: 0, diamonds: 1 },
  { id: 'b_diamond', en: 'diamond block', he: 'קוביית יהלום', icon: 'block:diamond', coins: 0, diamonds: 2 },
  { id: 'd_tree', en: 'tree', he: 'עץ', icon: '🌳', coins: 8, diamonds: 0 },
  { id: 'd_flower', en: 'flower', he: 'פרח', icon: '🌸', coins: 4, diamonds: 0 },
  { id: 'd_door', en: 'door', he: 'דלת', icon: '🚪', coins: 6, diamonds: 0, needsZone: 'village' },
  { id: 'd_window', en: 'window', he: 'חלון', icon: '🪟', coins: 6, diamonds: 0, needsZone: 'village' },
  { id: 'd_bed', en: 'bed', he: 'מיטה', icon: '🛏️', coins: 10, diamonds: 0, needsZone: 'village' },
  { id: 'd_chair', en: 'chair', he: 'כיסא', icon: '🪑', coins: 6, diamonds: 0, needsZone: 'village' },
  { id: 'd_lamp', en: 'lamp', he: 'מנורה', icon: '💡', coins: 6, diamonds: 0, needsZone: 'village' },
  { id: 'd_box', en: 'box', he: 'קופסה', icon: '📦', coins: 5, diamonds: 0, needsZone: 'village' },
  { id: 'd_cow', en: 'cow', he: 'פרה', icon: '🐄', coins: 15, diamonds: 0, needsZone: 'farm' },
  { id: 'd_pig', en: 'pig', he: 'חזיר', icon: '🐖', coins: 15, diamonds: 0, needsZone: 'farm' },
  { id: 'd_chicken', en: 'chicken', he: 'תרנגולת', icon: '🐔', coins: 12, diamonds: 0, needsZone: 'farm' },
  { id: 'd_dog', en: 'dog', he: 'כלב', icon: '🐕', coins: 15, diamonds: 0, needsZone: 'farm' },
  { id: 'd_cat', en: 'cat', he: 'חתול', icon: '🐈', coins: 15, diamonds: 0, needsZone: 'farm' },
  { id: 'd_lantern', en: 'lantern', he: 'פנס', icon: '🏮', coins: 8, diamonds: 0, needsZone: 'mine' },
  { id: 'd_fox', en: 'fox', he: 'שועל', icon: '🦊', coins: 20, diamonds: 0, needsZone: 'lake' },
  { id: 'd_turtle', en: 'turtle', he: 'צב', icon: '🐢', coins: 20, diamonds: 0, needsZone: 'lake' },
  { id: 'd_candle', en: 'candle', he: 'נר', icon: '🕯️', coins: 8, diamonds: 0, needsZone: 'cave' },
  { id: 'd_flag', en: 'flag', he: 'דגל', icon: '🚩', coins: 10, diamonds: 0, needsZone: 'mountains' },
  { id: 'd_crown', en: 'crown', he: 'כתר', icon: '👑', coins: 0, diamonds: 3, needsZone: 'castle' },
  { id: 'd_dragon', en: 'dragon', he: 'דרקון', icon: '🐉', coins: 0, diamonds: 5, needsZone: 'castle' },
  { id: 'd_rainbow', en: 'rainbow', he: 'קשת בענן', icon: '🌈', coins: 0, diamonds: 3, needsZone: 'sky' },
];
