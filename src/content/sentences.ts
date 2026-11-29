import type { Item } from './types';

// Sentences. One line per sentence: english|hebrew|icon. Grouped by pattern; each group is a unit's material.
const RAW: Record<string, string> = {
  have: `
I have a sword.|יש לי חרב.|🗡️
I have a dog.|יש לי כלב.|🐕
I have an apple.|יש לי תפוח.|🍎
I have a red ball.|יש לי כדור אדום.|⚽
I have two cats.|יש לי שני חתולים.|🐈
I have a big house.|יש לי בית גדול.|🏠`,
  want: `
I want an apple.|אני רוצה תפוח.|🍏
I want water.|אני רוצה מים.|💧
I want a cookie.|אני רוצה עוגייה.|🍪
I want to swim.|אני רוצה לשחות.|🩱
I want to play.|אני רוצה לשחק.|🎮
I want a new book.|אני רוצה ספר חדש.|📖`,
  is: `
The cow is brown.|הפרה חומה.|🐄
The frog is green.|הצפרדע ירוקה.|🐸
The sun is hot.|השמש חמה.|☀️
The ice is cold.|הקרח קר.|🧊
The elephant is big.|הפיל גדול.|🐘
The mouse is small.|העכבר קטן.|🐭
The baby is happy.|התינוק שמח.|👶`,
  this: `
This is my mom.|זאת אמא שלי.|👩
This is my house.|זה הבית שלי.|🏡
I like pizza.|אני אוהב פיצה.|🍕
I like dogs.|אני אוהב כלבים.|🐶
I see a bird.|אני רואה ציפור.|🐦
I see a star.|אני רואה כוכב.|⭐`,
  can: `
I can run.|אני יכול לרוץ.|🏃
I can swim.|אני יכול לשחות.|🏊‍♂️
I can jump.|אני יכול לקפוץ.|🤸
I can build a house.|אני יכול לבנות בית.|🏗️
I can read a book.|אני יכול לקרוא ספר.|📚
I can climb a mountain.|אני יכול לטפס על הר.|🧗`,
  where: `
Where is the diamond?|איפה היהלום?|💎
Where is the cat?|איפה החתול?|🐈‍⬛
Where is my bag?|איפה התיק שלי?|🎒
Where is mom?|איפה אמא?|👩‍🦰
Where is the key?|איפה המפתח?|🔑
Where is the castle?|איפה הטירה?|🏰`,
  prep: `
The cat is on the box.|החתול על הקופסה.|prep:on
The ball is under the bed.|הכדור מתחת למיטה.|prep:under
The key is in the box.|המפתח בתוך הקופסה.|prep:in
The bird is on the tree.|הציפור על העץ.|🐦
The dog is next to the house.|הכלב ליד הבית.|prep:next
The fish is in the water.|הדג בתוך המים.|🐟`,
  give: `
Give me the pickaxe.|תן לי את המכוש.|⛏️
Give me a cookie, please.|תן לי עוגייה, בבקשה.|🍪
Is it a fox?|האם זה שועל?|🦊
Is it hot?|האם זה חם?|🔥
Let's play!|בוא נשחק!|🎮
Let's build a house!|בוא נבנה בית!|🏠`,
  am: `
I am happy.|אני שמח.|😀
You are my friend.|אתה החבר שלי.|🤝
He is tall.|הוא גבוה.|🦒
She is my sister.|היא אחותי.|👧
It is a cat.|זה חתול.|🐱
We are a family.|אנחנו משפחה.|👨‍👩‍👦
They are happy.|הם שמחים.|🥳`,
  neg: `
I don't have a cat.|אין לי חתול.|🚫
I don't like soup.|אני לא אוהב מרק.|🙅
I can't fly.|אני לא יכול לעוף.|🪶
It is not cold.|לא קר.|🌡️
She does not like rain.|היא לא אוהבת גשם.|☔
He is not sad.|הוא לא עצוב.|🙂`,
  has: `
She likes apples.|היא אוהבת תפוחים.|🍏
He has a dog.|יש לו כלב.|🐶
The dog has a ball.|לכלב יש כדור.|🎾
She has long hair.|יש לה שיער ארוך.|👩
My mom likes tea.|אמא שלי אוהבת תה.|🍵
He plays ball.|הוא משחק בכדור.|⚽`,
  an: `
I have an egg.|יש לי ביצה.|🥚
I see an elephant.|אני רואה פיל.|🐘
I have two apples.|יש לי שני תפוחים.|🍎
Three cats are on the bed.|שלושה חתולים על המיטה.|🛏️
I have five pencils.|יש לי חמישה עפרונות.|✏️
Two boxes are in the room.|שתי קופסאות בחדר.|📦`,
  present: `
I eat breakfast in the morning.|אני אוכל ארוחת בוקר בבוקר.|🥞
She reads a book.|היא קוראת ספר.|📖
We swim in the sea.|אנחנו שוחים בים.|🌊
He goes to school.|הוא הולך לבית הספר.|🏫
They play in the park.|הם משחקים בפארק.|🌳
My dad cooks dinner.|אבא שלי מבשל ארוחת ערב.|🍝`,
  questions: `
What is your name?|איך קוראים לך?|🏷️
How are you?|מה שלומך?|🤔
Who is she?|מי היא?|🕵️
Where is my sword?|איפה החרב שלי?|🗡️
What color is the sky?|באיזה צבע השמיים?|🌌
Can you help me?|אתה יכול לעזור לי?|🆘`,
};

function slug(s: string) {
  return 's_' + s.toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/ +/g, '_');
}

export const SENTENCE_GROUPS: Record<string, Item[]> = Object.fromEntries(
  Object.entries(RAW).map(([cat, text]) => [
    cat,
    text
      .trim()
      .split('\n')
      .map((line) => {
        const [en, he, icon] = line.trim().split('|');
        return { id: slug(en), kind: 'sentence' as const, en, he, icon, cat: 's_' + cat };
      }),
  ]),
);

export const SENTENCES: Item[] = Object.values(SENTENCE_GROUPS).flat();

/** Split a sentence into word tiles: "Where is the cat?" -> ["Where","is","the","cat"] + "?" */
export function tokenize(en: string): { tokens: string[]; end: string } {
  const m = en.match(/^(.*?)([.?!]*)$/)!;
  return { tokens: m[1].replace(/,/g, '').split(/\s+/).filter(Boolean), end: m[2] };
}
