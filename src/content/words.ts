import type { Item } from './types';

// Word lists. One line per word: id|english|hebrew|icon   (empty id = english in lowercase with _ for spaces)
// To add a word: add a line here and put its id in a unit in zones.ts.

const RAW: Record<string, string> = {
  nature: `
|tree|עץ|🌳
|leaf|עלה|🍃
|flower|פרח|🌸
|sun|שמש|☀️
|moon|ירח|🌙
|star|כוכב|⭐
|cloud|ענן|☁️
|rain|גשם|🌧️
|mushroom|פטרייה|🍄
|grass|דשא|block:grass`,

  numbers: `
n1|one|אחת|num:1
n2|two|שתיים|num:2
n3|three|שלוש|num:3
n4|four|ארבע|num:4
n5|five|חמש|num:5
n6|six|שש|num:6
n7|seven|שבע|num:7
n8|eight|שמונה|num:8
n9|nine|תשע|num:9
n10|ten|עשר|num:10
n11|eleven|אחת עשרה|num:11
n12|twelve|שתים עשרה|num:12
n13|thirteen|שלוש עשרה|num:13
n14|fourteen|ארבע עשרה|num:14
n15|fifteen|חמש עשרה|num:15
n16|sixteen|שש עשרה|num:16
n17|seventeen|שבע עשרה|num:17
n18|eighteen|שמונה עשרה|num:18
n19|nineteen|תשע עשרה|num:19
n20|twenty|עשרים|num:20`,

  colors: `
c_red|red|אדום|color:#e53935
c_blue|blue|כחול|color:#1e6fd9
c_green|green|ירוק|color:#3fa83f
c_yellow|yellow|צהוב|color:#fdd835
c_orange|orange|כתום|color:#fb8c00
c_purple|purple|סגול|color:#8e24aa
c_pink|pink|ורוד|color:#f48fb1
c_brown|brown|חום|color:#795548
c_black|black|שחור|color:#212121
c_white|white|לבן|color:#fafafa
c_gray|gray|אפור|color:#9e9e9e`,

  objects: `
|house|בית|🏠
|door|דלת|🚪
|window|חלון|🪟
|bed|מיטה|🛏️
|chair|כיסא|🪑
|ball|כדור|⚽
|book|ספר|📖
|cup|כוס|☕
|bag|תיק|🎒
|hat|כובע|🎩
|box|קופסה|📦
|key|מפתח|🔑
|clock|שעון|⏰
|lamp|מנורה|💡
|pen|עט|🖊️
|phone|טלפון|📱
|car|מכונית|🚗
|bike|אופניים|🚲
|shoe|נעל|👟
|shirt|חולצה|👕`,

  farm: `
|cow|פרה|🐄
|pig|חזיר|🐖
|sheep|כבשה|🐑
|horse|סוס|🐴
|chicken|תרנגולת|🐔
|duck|ברווז|🦆
|dog|כלב|🐕
|cat|חתול|🐈
|rabbit|ארנב|🐇
|goat|עז|🐐
|bee|דבורה|🐝
|mouse|עכבר|🐭`,

  fruit: `
|apple|תפוח|🍎
|banana|בננה|🍌
|orange|תפוז|🍊
|grapes|ענבים|🍇
|strawberry|תות|🍓
|cherry|דובדבן|🍒
|pear|אגס|🍐
|watermelon|אבטיח|🍉
|lemon|לימון|🍋
|peach|אפרסק|🍑`,

  food: `
|bread|לחם|🍞
|cheese|גבינה|🧀
|egg|ביצה|🥚
|milk|חלב|🥛
|water|מים|💧
|cake|עוגה|🍰
|carrot|גזר|🥕
|corn|תירס|🌽
|potato|תפוח אדמה|🥔
|cookie|עוגייה|🍪
|pizza|פיצה|🍕
|juice|מיץ|🧃
|honey|דבש|🍯
|soup|מרק|🍲`,

  tools: `
|pickaxe|מכוש|⛏️
|axe|גרזן|🪓
|hammer|פטיש|🔨
|sword|חרב|🗡️
|shield|מגן|🛡️
|bow|קשת|🏹
|saw|מסור|🪚
|bucket|דלי|🪣
|ladder|סולם|🪜
|rope|חבל|🪢
|lantern|פנס|🏮
|magnet|מגנט|🧲
|map|מפה|🗺️
|compass|מצפן|🧭`,

  materials: `
|stone|אבן|block:stone
|wood|עץ (חומר)|block:wood
|dirt|אדמה|block:dirt
|sand|חול|block:sand
|coal|פחם|block:coal
|iron|ברזל|block:iron
|gold|זהב|block:gold
|diamond|יהלום|💎
|brick|לבנה|block:brick
|glass|זכוכית|block:glass
|wool|צמר|block:wool
|ice|קרח|block:ice`,

  verbs: `
|run|לרוץ|🏃
|jump|לקפוץ|🤸
|swim|לשחות|🏊
|eat|לאכול|😋
|drink|לשתות|🥤
|sleep|לישון|😴
|walk|ללכת|🚶
|fly|לעוף|🕊️
|climb|לטפס|🧗
|read|לקרוא|📚
|write|לכתוב|✍️
|sing|לשיר|🎤
|dance|לרקוד|💃
|sit|לשבת|💺
|stand|לעמוד|🧍
|build|לבנות|🏗️
|dig|לחפור|🕳️
|cook|לבשל|🍳
|play|לשחק|🎮
|look|להסתכל|👀
|listen|להקשיב|🎧
|throw|לזרוק|🤾
|ride|לרכוב|🚴
|laugh|לצחוק|😂
|wash|לרחוץ|🧼`,

  places: `
|lake|אגם|🏞️
|forest|יער|🌲
|village|כפר|🏘️
|farm|חווה|🚜
|mountain|הר|⛰️
|castle|טירה|🏰
|sea|ים|🌊
|beach|חוף|🏖️
|school|בית ספר|🏫
|island|אי|🏝️
|bridge|גשר|🌉
|road|כביש|🛣️
|city|עיר|🏙️
|shop|חנות|🏪`,

  wild: `
|fish|דג|🐟
|frog|צפרדע|🐸
|fox|שועל|🦊
|bear|דוב|🐻
|wolf|זאב|🐺
|owl|ינשוף|🦉
|turtle|צב|🐢
|snake|נחש|🐍
|lion|אריה|🦁
|monkey|קוף|🐒
|elephant|פיל|🐘
|butterfly|פרפר|🦋
|spider|עכביש|🕷️
|bat|עטלף|🦇
|whale|לווייתן|🐳
|bird|ציפור|🐦`,

  family: `
|mom|אמא|👩
|dad|אבא|👨
|brother|אח|👦
|sister|אחות|👧
|baby|תינוק|👶
|grandma|סבתא|👵
|grandpa|סבא|👴
|friend|חבר|🤝
|family|משפחה|👨‍👩‍👧`,

  adjectives: `
|big|גדול|size:big
|small|קטן|size:small
|hot|חם|🔥
|cold|קר|🥶
|happy|שמח|😀
|sad|עצוב|😞
|fast|מהיר|⚡
|slow|איטי|🐌
|new|חדש|✨
|old|ישן|🏚️
|tall|גבוה|🦒`,

  body: `
|head|ראש|🙂
|eye|עין|👁️
|ear|אוזן|👂
|nose|אף|👃
|mouth|פה|👄
|hand|יד|✋
|foot|כף רגל|🦶
|leg|רגל|🦵
|arm|זרוע|💪
|tooth|שן|🦷`,

  preps: `
|in|בתוך|prep:in
|on|על|prep:on
|under|מתחת|prep:under
next_to|next to|ליד|prep:next`,

  castle: `
|king|מלך|🤴
|queen|מלכה|👸
|knight|אביר|⚔️
|crown|כתר|👑
|dragon|דרקון|🐉
|tower|מגדל|🗼
|treasure|אוצר|💰
|ring|טבעת|💍
|letter|מכתב|✉️
|candle|נר|🕯️
|ghost|רוח רפאים|👻
|magic|קסם|🪄
|flag|דגל|🚩`,

  talk: `
|hello|שלום|🙋
|goodbye|להתראות|👋
|please|בבקשה|🙏
thank_you|thank you|תודה|💝
|yes|כן|✅
|no|לא|❌
|sorry|סליחה|😔
|help|עזרה|🆘
|name|שם|🏷️
|what|מה|❓
|where|איפה|📍
|who|מי|🕵️
|how|איך|🤔`,
};

// Letters, taught in an order that lets children read short words early (s a t p i n ...).
export const LETTER_ORDER = 'satpinmdgockeurhbflwjvxyzq'.split('');
const LETTER_EXAMPLES: Record<string, [string, string]> = {
  a: ['apple', '🍎'], b: ['ball', '⚽'], c: ['cat', '🐈'], d: ['dog', '🐕'], e: ['egg', '🥚'],
  f: ['fish', '🐟'], g: ['grapes', '🍇'], h: ['hat', '🎩'], i: ['insect', '🐛'], j: ['juice', '🧃'],
  k: ['key', '🔑'], l: ['lion', '🦁'], m: ['moon', '🌙'], n: ['nose', '👃'], o: ['octopus', '🐙'],
  p: ['pig', '🐖'], q: ['queen', '👸'], r: ['rabbit', '🐇'], s: ['sun', '☀️'], t: ['tree', '🌳'],
  u: ['umbrella', '☂️'], v: ['van', '🚐'], w: ['water', '💧'], x: ['fox', '🦊'], y: ['yo-yo', '🪀'],
  z: ['zebra', '🦓'],
};
// How TTS should say the letter name (single letters are sometimes read as words).
const LETTER_SAY: Record<string, string> = { a: 'A.', i: 'I.', o: 'O.' };

function parse(cat: string, text: string): Item[] {
  return text
    .trim()
    .split('\n')
    .map((line) => {
      const [id, en, he, icon] = line.trim().split('|');
      return { id: id || en.toLowerCase().replace(/ /g, '_'), kind: 'word' as const, en, he, icon, cat };
    });
}

export const WORDS: Item[] = Object.entries(RAW).flatMap(([cat, text]) => parse(cat, text));

export const LETTERS: Item[] = LETTER_ORDER.map((l) => ({
  id: `L_${l}`,
  kind: 'letter' as const,
  en: l,
  say: LETTER_SAY[l] ?? l.toUpperCase(),
  he: `האות ${l.toUpperCase()}`,
  icon: `letter:${l.toUpperCase()}`,
  cat: 'letters',
  example: { en: LETTER_EXAMPLES[l][0], icon: LETTER_EXAMPLES[l][1] },
}));
