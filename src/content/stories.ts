import type { Dialogue, Riddle, Story } from './types';

export const RIDDLES: Riddle[] = [
  { id: 'r_frog', answer: 'frog', en: 'I am green. I live in the lake. I can jump.', he: 'אני ירוקה. אני גרה באגם. אני יכולה לקפוץ.' },
  { id: 'r_cow', answer: 'cow', en: 'I live on the farm. I give you milk.', he: 'אני גרה בחווה. אני נותנת לך חלב.' },
  { id: 'r_bee', answer: 'bee', en: 'I am small. I can fly. I make honey.', he: 'אני קטנה. אני יכולה לעוף. אני מכינה דבש.' },
  { id: 'r_elephant', answer: 'elephant', en: 'I am big and gray. I have a long nose.', he: 'אני גדול ואפור. יש לי אף ארוך.' },
  { id: 'r_fish', answer: 'fish', en: 'I live in the water. I can swim. I can not walk.', he: 'אני גר במים. אני יכול לשחות. אני לא יכול ללכת.' },
  { id: 'r_owl', answer: 'owl', en: 'I am a bird. I do not sleep at night.', he: 'אני ציפור. אני לא ישן בלילה.' },
  { id: 'r_turtle', answer: 'turtle', en: 'I am very slow. My house is on my back.', he: 'אני איטי מאוד. הבית שלי על הגב שלי.' },
  { id: 'r_monkey', answer: 'monkey', en: 'I can climb a tree. I like bananas.', he: 'אני יכול לטפס על עץ. אני אוהב בננות.' },
  { id: 'r_dog', answer: 'dog', en: 'I am your friend. I say woof!', he: 'אני החבר שלך. אני אומר הב!' },
  { id: 'r_cat', answer: 'cat', en: 'I say meow. I like milk.', he: 'אני אומר מיאו. אני אוהב חלב.' },
  { id: 'r_banana', answer: 'banana', en: 'I am a fruit. I am long and yellow.', he: 'אני פרי. אני ארוך וצהוב.' },
  { id: 'r_apple', answer: 'apple', en: 'I am a fruit. I am red and round.', he: 'אני פרי. אני אדום ועגול.' },
  { id: 'r_carrot', answer: 'carrot', en: 'I am orange. Rabbits like me.', he: 'אני כתום. ארנבים אוהבים אותי.' },
  { id: 'r_sun', answer: 'sun', en: 'I am hot and yellow. I am in the sky in the day.', he: 'אני חם וצהוב. אני בשמיים ביום.' },
  { id: 'r_moon', answer: 'moon', en: 'I am in the sky at night. I am white.', he: 'אני בשמיים בלילה. אני לבן.' },
  { id: 'r_key', answer: 'key', en: 'I am small. I open the door.', he: 'אני קטן. אני פותח את הדלת.' },
  { id: 'r_bed', answer: 'bed', en: 'You sleep on me at night.', he: 'אתה ישן עליי בלילה.' },
  { id: 'r_book', answer: 'book', en: 'You can read me. I have a story.', he: 'אפשר לקרוא אותי. יש בי סיפור.' },
  { id: 'r_pickaxe', answer: 'pickaxe', en: 'You dig stone with me in the mine.', he: 'חופרים איתי אבן במכרה.' },
  { id: 'r_diamond', answer: 'diamond', en: 'I am blue and I shine. I am in the mine.', he: 'אני כחול ואני נוצץ. אני במכרה.' },
  { id: 'r_ice', answer: 'ice', en: 'I am very cold. I am water, but hard.', he: 'אני קר מאוד. אני מים, אבל קשה.' },
  { id: 'r_crown', answer: 'crown', en: 'The king has me on his head.', he: 'המלך שם אותי על הראש.' },
  { id: 'r_dragon', answer: 'dragon', en: 'I am big. I can fly. I live in the castle tower.', he: 'אני גדול. אני יכול לעוף. אני גר במגדל הטירה.' },
  { id: 'r_candle', answer: 'candle', en: 'I give light. I am hot on top.', he: 'אני נותן אור. אני חם למעלה.' },
];

export const STORIES: Story[] = [
  {
    id: 'st_cat', title: 'The Little Cat', icon: '🐈',
    lines: ['I have a little cat.', 'The cat is black.', 'The cat likes milk.', 'The cat sleeps on my bed.'],
    he: 'יש לי חתול קטן. החתול שחור. החתול אוהב חלב. החתול ישן על המיטה שלי.',
    questions: [
      { q: 'What color is the cat?', he: 'באיזה צבע החתול?', options: ['black', 'white', 'red'], answer: 0 },
      { q: 'Where does the cat sleep?', he: 'איפה החתול ישן?', options: ['on my bed', 'in the box', 'on the tree'], answer: 0 },
    ],
  },
  {
    id: 'st_farm', title: 'On the Farm', icon: '🚜',
    lines: ['Tom lives on a farm.', 'He has a cow and two pigs.', 'The cow is brown.', 'Tom gives the pigs corn.'],
    he: 'תום גר בחווה. יש לו פרה ושני חזירים. הפרה חומה. תום נותן לחזירים תירס.',
    questions: [
      { q: 'How many pigs does Tom have?', he: 'כמה חזירים יש לתום?', options: ['two', 'one', 'five'], answer: 0 },
      { q: 'What does Tom give the pigs?', he: 'מה תום נותן לחזירים?', options: ['corn', 'milk', 'cake'], answer: 0 },
    ],
  },
  {
    id: 'st_mine', title: 'The Blue Diamond', icon: '💎',
    lines: ['Mia goes to the mine.', 'She has a pickaxe and a lantern.', 'She digs and digs.', 'She finds a blue diamond!'],
    he: 'מיה הולכת למכרה. יש לה מכוש ופנס. היא חופרת וחופרת. היא מוצאת יהלום כחול!',
    questions: [
      { q: 'Where does Mia go?', he: 'לאן מיה הולכת?', options: ['to the mine', 'to the lake', 'to school'], answer: 0 },
      { q: 'What does Mia find?', he: 'מה מיה מוצאת?', options: ['a diamond', 'a cat', 'a cookie'], answer: 0 },
    ],
  },
  {
    id: 'st_rain', title: 'A Rainy Day', icon: '🌧️',
    lines: ['It is a rainy day.', 'Dan can not play outside.', 'He reads a book.', 'Then he builds a house with blocks.'],
    he: 'זה יום גשום. דן לא יכול לשחק בחוץ. הוא קורא ספר. אחר כך הוא בונה בית מקוביות.',
    questions: [
      { q: 'What is the weather?', he: 'מה מזג האוויר?', options: ['rainy', 'hot', 'sunny'], answer: 0 },
      { q: 'What does Dan build?', he: 'מה דן בונה?', options: ['a house', 'a car', 'a boat'], answer: 0 },
    ],
  },
  {
    id: 'st_frog', title: 'The Frog and the Fish', icon: '🐸',
    lines: ['A green frog lives in the lake.', 'A fish swims in the lake too.', 'The frog can jump.', 'The fish can not jump, but it can swim fast.'],
    he: 'צפרדע ירוקה גרה באגם. גם דג שוחה באגם. הצפרדע יכולה לקפוץ. הדג לא יכול לקפוץ, אבל הוא יכול לשחות מהר.',
    questions: [
      { q: 'What color is the frog?', he: 'באיזה צבע הצפרדע?', options: ['green', 'pink', 'yellow'], answer: 0 },
      { q: 'What can the fish do?', he: 'מה הדג יכול לעשות?', options: ['swim fast', 'jump', 'fly'], answer: 0 },
    ],
  },
  {
    id: 'st_party', title: 'The Birthday', icon: '🎂',
    lines: ['Today is my birthday.', 'Mom makes a big cake.', 'My friends come to my house.', 'We sing and dance.'],
    he: 'היום יום ההולדת שלי. אמא מכינה עוגה גדולה. החברים שלי באים לבית שלי. אנחנו שרים ורוקדים.',
    questions: [
      { q: 'What does mom make?', he: 'מה אמא מכינה?', options: ['a cake', 'soup', 'pizza'], answer: 0 },
      { q: 'Who comes to the house?', he: 'מי בא לבית?', options: ['my friends', 'a lion', 'the king'], answer: 0 },
    ],
  },
  {
    id: 'st_dog', title: 'Where Is Rex?', icon: '🐕',
    lines: ['Rex is my dog.', 'Where is Rex?', 'He is not in the house.', 'He is under the tree!'],
    he: 'רקס הוא הכלב שלי. איפה רקס? הוא לא בבית. הוא מתחת לעץ!',
    questions: [
      { q: 'Who is Rex?', he: 'מי זה רקס?', options: ['a dog', 'a cat', 'a boy'], answer: 0 },
      { q: 'Where is Rex?', he: 'איפה רקס?', options: ['under the tree', 'in the house', 'on the bed'], answer: 0 },
    ],
  },
  {
    id: 'st_snow', title: 'The Cold Mountain', icon: '⛰️',
    lines: ['We climb the big mountain.', 'It is very cold.', 'I have a hat and a coat.', 'At the top we see the village.'],
    he: 'אנחנו מטפסים על ההר הגדול. קר מאוד. יש לי כובע ומעיל. בפסגה אנחנו רואים את הכפר.',
    questions: [
      { q: 'Is it hot or cold?', he: 'חם או קר?', options: ['cold', 'hot', 'wet'], answer: 0 },
      { q: 'What do we see at the top?', he: 'מה רואים בפסגה?', options: ['the village', 'the sea', 'a whale'], answer: 0 },
    ],
  },
  {
    id: 'st_king', title: 'The Sad King', icon: '🤴',
    lines: ['The king is sad.', 'He can not find his crown.', 'A little girl helps him.', 'The crown is in the box. Now the king is happy.'],
    he: 'המלך עצוב. הוא לא מוצא את הכתר שלו. ילדה קטנה עוזרת לו. הכתר בתוך הקופסה. עכשיו המלך שמח.',
    questions: [
      { q: 'Why is the king sad?', he: 'למה המלך עצוב?', options: ['He can not find his crown.', 'He is hungry.', 'He is cold.'], answer: 0 },
      { q: 'Where is the crown?', he: 'איפה הכתר?', options: ['in the box', 'on the tree', 'under the bed'], answer: 0 },
    ],
  },
  {
    id: 'st_dragon', title: 'The Little Dragon', icon: '🐉',
    lines: ['A little dragon lives in the tower.', 'He is not bad. He is very nice.', 'He can fly over the castle.', 'He likes apples and cookies.'],
    he: 'דרקון קטן גר במגדל. הוא לא רע. הוא נחמד מאוד. הוא יכול לעוף מעל הטירה. הוא אוהב תפוחים ועוגיות.',
    questions: [
      { q: 'Where does the dragon live?', he: 'איפה הדרקון גר?', options: ['in the tower', 'in the lake', 'on the farm'], answer: 0 },
      { q: 'What does the dragon like?', he: 'מה הדרקון אוהב?', options: ['apples and cookies', 'fish and rice', 'milk'], answer: 0 },
    ],
  },
  {
    id: 'st_school', title: 'My School', icon: '🏫',
    lines: ['I go to school every day.', 'I have a bag and a pen.', 'My teacher is very nice.', 'I like to read and to write.'],
    he: 'אני הולך לבית הספר כל יום. יש לי תיק ועט. המורה שלי נחמדה מאוד. אני אוהב לקרוא ולכתוב.',
    questions: [
      { q: 'What does the child have?', he: 'מה יש לילד?', options: ['a bag and a pen', 'a sword', 'a cat'], answer: 0 },
      { q: 'What does the child like?', he: 'מה הילד אוהב?', options: ['to read and to write', 'to sleep', 'to cook'], answer: 0 },
    ],
  },
  {
    id: 'st_beach', title: 'At the Beach', icon: '🏖️',
    lines: ['We go to the beach.', 'The sun is hot.', 'I swim in the sea with dad.', 'My sister builds a castle of sand.'],
    he: 'אנחנו הולכים לחוף. השמש חמה. אני שוחה בים עם אבא. אחותי בונה טירה מחול.',
    questions: [
      { q: 'Who swims with me?', he: 'מי שוחה איתי?', options: ['dad', 'mom', 'grandma'], answer: 0 },
      { q: 'What does my sister build?', he: 'מה אחותי בונה?', options: ['a sand castle', 'a house of wood', 'a bridge'], answer: 0 },
    ],
  },
  {
    id: 'st_owl', title: 'The Owl at Night', icon: '🦉',
    lines: ['It is night. The moon is big.', 'The owl is on the tree.', 'The owl looks and listens.', 'He sees a little mouse.'],
    he: 'לילה. הירח גדול. הינשוף על העץ. הינשוף מסתכל ומקשיב. הוא רואה עכבר קטן.',
    questions: [
      { q: 'Where is the owl?', he: 'איפה הינשוף?', options: ['on the tree', 'in the sea', 'in the house'], answer: 0 },
      { q: 'What does the owl see?', he: 'מה הינשוף רואה?', options: ['a mouse', 'a lion', 'a car'], answer: 0 },
    ],
  },
  {
    id: 'st_garden', title: 'Grandma\'s Garden', icon: '🌸',
    lines: ['Grandma has a garden.', 'There are red flowers and a big tree.', 'We pick strawberries.', 'Then we eat them with milk.'],
    he: 'לסבתא יש גינה. יש בה פרחים אדומים ועץ גדול. אנחנו קוטפים תותים. אחר כך אנחנו אוכלים אותם עם חלב.',
    questions: [
      { q: 'What color are the flowers?', he: 'באיזה צבע הפרחים?', options: ['red', 'blue', 'black'], answer: 0 },
      { q: 'What do we pick?', he: 'מה אנחנו קוטפים?', options: ['strawberries', 'potatoes', 'apples'], answer: 0 },
    ],
  },
  {
    id: 'st_bridge', title: 'The Old Bridge', icon: '🌉',
    lines: ['There is an old bridge over the river.', 'A big bear wants to cross.', 'The bridge is small and the bear is big.', 'The bear swims in the river!'],
    he: 'יש גשר ישן מעל הנהר. דוב גדול רוצה לעבור. הגשר קטן והדוב גדול. הדוב שוחה בנהר!',
    questions: [
      { q: 'Who wants to cross?', he: 'מי רוצה לעבור?', options: ['a bear', 'a bee', 'a king'], answer: 0 },
      { q: 'What does the bear do?', he: 'מה הדוב עושה?', options: ['He swims.', 'He flies.', 'He sleeps.'], answer: 0 },
    ],
  },
  {
    id: 'st_robot', title: 'The Block House', icon: '🧱',
    lines: ['I want to build a house.', 'I need wood, stone and glass.', 'The door is wood. The window is glass.', 'Now I have a new house!'],
    he: 'אני רוצה לבנות בית. אני צריך עץ, אבן וזכוכית. הדלת מעץ. החלון מזכוכית. עכשיו יש לי בית חדש!',
    questions: [
      { q: 'What is the window made of?', he: 'ממה עשוי החלון?', options: ['glass', 'wood', 'gold'], answer: 0 },
      { q: 'What does the child build?', he: 'מה הילד בונה?', options: ['a house', 'a boat', 'a car'], answer: 0 },
    ],
  },
];

STORIES.push(
  {
    id: 'st_tom', title: 'Tom and His Dog', icon: '🐶',
    lines: ['Tom has a dog.', 'The dog is brown.', 'Tom likes his dog.', 'Every morning they run in the park.'],
    he: 'לתום יש כלב. הכלב חום. תום אוהב את הכלב שלו. כל בוקר הם רצים בפארק.',
    questions: [
      { q: 'What color is the dog?', he: 'באיזה צבע הכלב?', options: ['brown', 'green', 'pink'], answer: 0 },
      { q: 'When do they run?', he: 'מתי הם רצים?', options: ['every morning', 'at night', 'on Friday'], answer: 0 },
    ],
  },
  {
    id: 'st_week', title: 'My Week', icon: '📅',
    lines: ['On Sunday I go to school.', 'On Monday I play football.', 'On Friday we eat dinner with grandma.', 'On Saturday I sleep late!'],
    he: 'ביום ראשון אני הולך לבית הספר. ביום שני אני משחק כדורגל. ביום שישי אנחנו אוכלים ארוחת ערב עם סבתא. בשבת אני ישן עד מאוחר!',
    questions: [
      { q: 'When do I play football?', he: 'מתי אני משחק כדורגל?', options: ['on Monday', 'on Saturday', 'on Friday'], answer: 0 },
      { q: 'Who do we eat dinner with?', he: 'עם מי אנחנו אוכלים ארוחת ערב?', options: ['grandma', 'the king', 'a dog'], answer: 0 },
    ],
  },
  {
    id: 'st_snowman', title: 'The Snowman', icon: '☃️',
    lines: ['It is winter. It is very cold.', 'There is snow in the garden.', 'Dana and her brother make a snowman.', 'The snowman has a carrot nose and a red scarf.'],
    he: 'חורף. קר מאוד. יש שלג בגינה. דנה ואחיה בונים איש שלג. לאיש השלג יש אף מגזר וצעיף אדום.',
    questions: [
      { q: 'What season is it?', he: 'איזו עונה עכשיו?', options: ['winter', 'summer', 'spring'], answer: 0 },
      { q: 'What color is the scarf?', he: 'באיזה צבע הצעיף?', options: ['red', 'blue', 'yellow'], answer: 0 },
    ],
  },
  {
    id: 'st_shop', title: 'At the Fruit Shop', icon: '🍎',
    lines: ['Mom and I go to the shop.', 'We want five apples and three bananas.', 'The man gives us the fruit.', 'Mom says: Thank you!'],
    he: 'אמא ואני הולכים לחנות. אנחנו רוצים חמישה תפוחים ושלוש בננות. האיש נותן לנו את הפירות. אמא אומרת: תודה!',
    questions: [
      { q: 'How many apples do we want?', he: 'כמה תפוחים אנחנו רוצים?', options: ['five', 'three', 'ten'], answer: 0 },
      { q: 'What does mom say?', he: 'מה אמא אומרת?', options: ['Thank you!', 'Goodbye, cat!', 'I am cold.'], answer: 0 },
    ],
  },
);

export const DIALOGUES: Dialogue[] = [
  {
    id: 'd_meet', title: 'Nice to meet you', npcIcon: '🧚',
    turns: [
      { npc: 'Hello! What is your name?', npcHe: 'שלום! איך קוראים לך?', options: ['My name is {name}.', 'I am a cow.', 'Good night.'], he: 'קוראים לי {name}.' },
      { npc: 'How old are you?', npcHe: 'בן כמה אתה?', options: ['I am eight.', 'I am a book.', 'Yes, please.'], he: 'אני בן שמונה.' },
      { npc: 'Nice to meet you!', npcHe: 'נעים להכיר!', options: ['Nice to meet you too!', 'I am hungry.', 'Where is the cat?'], he: 'נעים להכיר גם אותך!' },
    ],
  },
  {
    id: 'd_help', title: 'Can you help me?', npcIcon: '👵',
    turns: [
      { npc: 'Hello! Can you help me?', npcHe: 'שלום! אתה יכול לעזור לי?', options: ['Yes, I can help you.', 'I like pizza.', 'It is cold.'], he: 'כן, אני יכול לעזור לך.' },
      { npc: 'I can not find my cat.', npcHe: 'אני לא מוצאת את החתול שלי.', options: ['Look! The cat is on the tree.', 'I have a sword.', 'Goodbye.'], he: 'תראי! החתול על העץ.' },
      { npc: 'Thank you very much!', npcHe: 'תודה רבה!', options: ['You are welcome!', 'I am sad.', 'Where is my bag?'], he: 'בשמחה!' },
    ],
  },
  {
    id: 'd_shop', title: 'At the shop', npcIcon: '🧑‍🌾',
    turns: [
      { npc: 'Hello! What do you want?', npcHe: 'שלום! מה אתה רוצה?', options: ['I want two apples, please.', 'I am a frog.', 'The sun is hot.'], he: 'אני רוצה שני תפוחים, בבקשה.' },
      { npc: 'Here you are.', npcHe: 'בבקשה, הנה.', options: ['Thank you!', 'Where is mom?', 'I can jump.'], he: 'תודה!' },
      { npc: 'Goodbye!', npcHe: 'להתראות!', options: ['Goodbye!', 'Hello!', 'Is it a fox?'], he: 'להתראות!' },
    ],
  },
  {
    id: 'd_feel', title: 'How are you?', npcIcon: '🧙',
    turns: [
      { npc: 'Good morning! How are you?', npcHe: 'בוקר טוב! מה שלומך?', options: ['I am fine, thank you.', 'I am a table.', 'It is a dog.'], he: 'אני בסדר, תודה.' },
      { npc: 'Are you hungry?', npcHe: 'אתה רעב?', options: ['Yes, I want to eat.', 'Yes, I am blue.', 'No, I am a fish.'], he: 'כן, אני רוצה לאכול.' },
      { npc: 'Here is some bread.', npcHe: 'הנה קצת לחם.', options: ['Thank you!', 'Sorry, I am a cat.', 'Where is the moon?'], he: 'תודה!' },
    ],
  },
  {
    id: 'd_play', title: 'Let\'s play', npcIcon: '🧒',
    turns: [
      { npc: 'Hi! Do you want to play?', npcHe: 'היי! אתה רוצה לשחק?', options: ['Yes! Let\'s play!', 'No, I am a house.', 'I have a nose.'], he: 'כן! בוא נשחק!' },
      { npc: 'What do you want to play?', npcHe: 'מה אתה רוצה לשחק?', options: ['Let\'s play ball.', 'I want soup.', 'It is under the bed.'], he: 'בוא נשחק בכדור.' },
      { npc: 'Great! You are fast!', npcHe: 'מעולה! אתה מהיר!', options: ['You are fast too!', 'I am a tree.', 'Good night, king.'], he: 'גם אתה מהיר!' },
    ],
  },
  {
    id: 'd_lost', title: 'I am lost', npcIcon: '💂',
    turns: [
      { npc: 'Hello. Can I help you?', npcHe: 'שלום. אפשר לעזור לך?', options: ['Yes, please. Where is the castle?', 'I like milk.', 'The cow is brown.'], he: 'כן, בבקשה. איפה הטירה?' },
      { npc: 'The castle is next to the mountain.', npcHe: 'הטירה ליד ההר.', options: ['Thank you very much!', 'I am eight.', 'I want a cookie.'], he: 'תודה רבה!' },
      { npc: 'Have a nice day!', npcHe: 'שיהיה לך יום נעים!', options: ['You too! Goodbye!', 'I can swim.', 'Is it hot?'], he: 'גם לך! להתראות!' },
    ],
  },
  {
    id: 'd_family', title: 'My family', npcIcon: '👩‍🏫',
    turns: [
      { npc: 'Do you have a brother or a sister?', npcHe: 'יש לך אח או אחות?', options: ['I have a sister.', 'I have a pickaxe.', 'I am cold.'], he: 'יש לי אחות.' },
      { npc: 'What is her name?', npcHe: 'איך קוראים לה?', options: ['Her name is Noa.', 'Her name is apple.', 'It is on the box.'], he: 'קוראים לה נועה.' },
      { npc: 'Is she big or small?', npcHe: 'היא גדולה או קטנה?', options: ['She is small.', 'She is a frog.', 'She is a door.'], he: 'היא קטנה.' },
    ],
  },
  {
    id: 'd_pet', title: 'My pet', npcIcon: '🧑‍⚕️',
    turns: [
      { npc: 'Do you have a pet?', npcHe: 'יש לך חיית מחמד?', options: ['Yes, I have a dog.', 'Yes, I have a bed.', 'No, I am a king.'], he: 'כן, יש לי כלב.' },
      { npc: 'What color is your dog?', npcHe: 'באיזה צבע הכלב שלך?', options: ['My dog is brown.', 'My dog is a cake.', 'My dog can fly.'], he: 'הכלב שלי חום.' },
      { npc: 'What does your dog like?', npcHe: 'מה הכלב שלך אוהב?', options: ['He likes to run and play.', 'He likes to read books.', 'He likes to swim in soup.'], he: 'הוא אוהב לרוץ ולשחק.' },
    ],
  },
  {
    id: 'd_weather', title: 'The weather', npcIcon: '🧑‍🚀',
    turns: [
      { npc: 'Look outside! Is it sunny?', npcHe: 'תסתכל החוצה! שמשי?', options: ['No, it is rainy.', 'No, it is a pig.', 'Yes, I am a cloud.'], he: 'לא, גשום.' },
      { npc: 'Do you have a coat?', npcHe: 'יש לך מעיל?', options: ['Yes, I have a coat and a hat.', 'Yes, I have a dragon.', 'No, I am water.'], he: 'כן, יש לי מעיל וכובע.' },
      { npc: 'Good! Let\'s go!', npcHe: 'יופי! יוצאים!', options: ['Let\'s go!', 'Good night!', 'I am a fish.'], he: 'יוצאים!' },
    ],
  },
  {
    id: 'd_guard', title: 'The Cloud Guard', npcIcon: '🛡️',
    turns: [
      { npc: 'Stop! Who are you?', npcHe: 'עצור! מי אתה?', options: ['I am {name}. I am a hero.', 'I am a potato.', 'It is cold.'], he: 'אני {name}. אני גיבור.' },
      { npc: 'Why are you here?', npcHe: 'למה אתה כאן?', options: ['I want to help the sky islands.', 'I want to sleep.', 'I like cheese.'], he: 'אני רוצה לעזור לאיי השמיים.' },
      { npc: 'Can you speak English?', npcHe: 'אתה יודע לדבר אנגלית?', options: ['Yes, I can speak English!', 'No, I am a bird.', 'Where is the bread?'], he: 'כן, אני יודע לדבר אנגלית!' },
      { npc: 'You are a true hero! Come in!', npcHe: 'אתה גיבור אמיתי! היכנס!', options: ['Thank you!', 'Goodbye, cow!', 'I am under the bed.'], he: 'תודה!' },
    ],
  },
];
