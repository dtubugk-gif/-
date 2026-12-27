/* Curriculum. Each word: [id/english, hebrew, picture, level 1-3].
   picture: an emoji, "#hex" for a paint blob, or "=N" for a numeral.
   Each sentence: [english, hebrew, picture]. Read by the app and by tools/make_audio.py */
var DATA = {
  "worlds": [
    { "id": "animals", "he": "חיות", "pic": "🦁", "color": "#2FA84F", "deep": "#12612B", "soft": "#DDF5DC",
      "words": [["dog","כלב","🐶",1],["cat","חתול","🐱",1],["fish","דג","🐟",1],["bird","ציפור","🐦",1],["cow","פרה","🐮",1],["horse","סוס","🐴",1],["lion","אריה","🦁",2],["monkey","קוף","🐵",2],["rabbit","ארנב","🐰",2],["frog","צפרדע","🐸",2],["elephant","פיל","🐘",3],["butterfly","פרפר","🦋",3]],
      "sentences": [["The dog is big","הכלב גדול","🐶"],["I have a cat","יש לי חתול","🐱"],["The bird can fly","הציפור יכולה לעוף","🐦"],["I see a green frog","אני רואה צפרדע ירוקה","🐸"]] },
    { "id": "colors", "he": "צבעים", "pic": "🎨", "color": "#E2478F", "deep": "#8C1450", "soft": "#FFE0EE",
      "words": [["red","אדום","#E5372F",1],["blue","כחול","#2467E0",1],["green","ירוק","#2FA84F",1],["yellow","צהוב","#FFD21F",1],["black","שחור","#20201F",1],["white","לבן","#FFFFFF",1],["pink","ורוד","#FF8FC2",2],["orange","כתום","#FF8A1E",2],["purple","סגול","#8B46D9",2],["brown","חום","#8A5630",2],["gray","אפור","#9AA0A6",3],["rainbow","קשת בענן","🌈",3]],
      "sentences": [["The sky is blue","השמיים כחולים","🌤️"],["I like the color pink","אני {אוהב|אוהבת} את הצבע ורוד","#FF8FC2"],["The sun is yellow","השמש צהובה","☀️"],["My ball is red","הכדור שלי אדום","🔴"]] },
    { "id": "numbers", "he": "מספרים", "pic": "🔢", "color": "#2E7BE6", "deep": "#0F3F8A", "soft": "#DCEBFF",
      "words": [["one","אחת","=1",1],["two","שתיים","=2",1],["three","שלוש","=3",1],["four","ארבע","=4",1],["five","חמש","=5",1],["six","שש","=6",1],["seven","שבע","=7",2],["eight","שמונה","=8",2],["nine","תשע","=9",2],["ten","עשר","=10",2],["eleven","אחת עשרה","=11",3],["twelve","שתים עשרה","=12",3]],
      "sentences": [["I have two eyes","יש לי שתי עיניים","👀"],["I see three stars","אני רואה שלושה כוכבים","✨"],["She is seven years old","היא בת שבע","👧"],["We have five apples","יש לנו חמישה תפוחים","🍎"]] },
    { "id": "food", "he": "אוכל", "pic": "🍕", "color": "#F0692B", "deep": "#8F330A", "soft": "#FFE6D8",
      "words": [["apple","תפוח","🍎",1],["banana","בננה","🍌",1],["milk","חלב","🥛",1],["egg","ביצה","🥚",1],["pizza","פיצה","🍕",1],["water","מים","💧",1],["bread","לחם","🍞",2],["cheese","גבינה","🧀",2],["cake","עוגה","🎂",2],["carrot","גזר","🥕",2],["ice cream","גלידה","🍦",3],["strawberry","תות","🍓",3]],
      "sentences": [["I like ice cream","אני {אוהב|אוהבת} גלידה","🍦"],["The apple is red","התפוח אדום","🍎"],["I want some water","אני רוצה מים","💧"],["The rabbit eats a carrot","הארנב אוכל גזר","🥕"]] },
    { "id": "people", "he": "אנשים", "pic": "👪", "color": "#8B46D9", "deep": "#4A1786", "soft": "#EFE2FF",
      "words": [["mother","אמא","👩",1],["father","אבא","👨",1],["baby","תינוק","👶",1],["boy","ילד","👦",1],["girl","ילדה","👧",1],["family","משפחה","👪",2],["grandmother","סבתא","👵",2],["grandfather","סבא","👴",2],["teacher","מורה","👩‍🏫",2],["doctor","רופא","👨‍⚕️",2],["cook","טבח","👨‍🍳",3],["astronaut","אסטרונאוט","👨‍🚀",3]],
      "sentences": [["I love my family","אני {אוהב|אוהבת} את המשפחה שלי","👪"],["The baby is happy","התינוק שמח","👶"],["She is my teacher","היא המורה שלי","👩‍🏫"],["My father is tall","אבא שלי גבוה","👨"]] },
    { "id": "body", "he": "הגוף", "pic": "✋", "color": "#D9403A", "deep": "#871812", "soft": "#FFE1DE",
      "words": [["eye","עין","👁️",1],["ear","אוזן","👂",1],["nose","אף","👃",1],["mouth","פה","👄",1],["hand","יד","✋",1],["leg","רגל","🦵",1],["foot","כף רגל","🦶",2],["tooth","שן","🦷",2],["heart","לב","❤️",2],["finger","אצבע","☝️",2],["tongue","לשון","👅",3],["brain","מוח","🧠",3]],
      "sentences": [["Wash your hands please","לשטוף ידיים בבקשה","✋"],["I have a small nose","יש לי אף קטן","👃"],["My tooth is white","השן שלי לבנה","🦷"],["Open your mouth","לפתוח את הפה","👄"]] },
    { "id": "home", "he": "בבית", "pic": "🏠", "color": "#0E9AA7", "deep": "#06525A", "soft": "#D5F3F5",
      "words": [["house","בית","🏠",1],["door","דלת","🚪",1],["bed","מיטה","🛏️",1],["key","מפתח","🔑",1],["phone","טלפון","📱",1],["clock","שעון","⏰",1],["chair","כיסא","🪑",2],["light","אור","💡",2],["window","חלון","🪟",2],["spoon","כף","🥄",2],["bath","אמבטיה","🛁",3],["sofa","ספה","🛋️",3]],
      "sentences": [["Close the door please","לסגור את הדלת בבקשה","🚪"],["This is my house","זה הבית שלי","🏠"],["The cat is on the sofa","החתול על הספה","🛋️"],["I am in my bed","אני במיטה שלי","🛏️"]] },
    { "id": "school", "he": "בית ספר", "pic": "🎒", "color": "#C98A00", "deep": "#6B4700", "soft": "#FFF0C7",
      "words": [["book","ספר","📖",1],["pen","עט","🖊️",1],["bag","תיק","🎒",1],["school","בית ספר","🏫",1],["pencil","עיפרון","✏️",1],["paper","נייר","📄",2],["music","מוזיקה","🎵",2],["ruler","סרגל","📏",2],["computer","מחשב","💻",2],["question","שאלה","❓",3],["crayon","צבע פנדה","🖍️",3],["scissors","מספריים","✂️",3]],
      "sentences": [["I read a book","אני {קורא|קוראת} ספר","📖"],["My bag is heavy","התיק שלי כבד","🎒"],["We go to school","אנחנו הולכים לבית הספר","🏫"],["I have a question","יש לי שאלה","❓"]] },
    { "id": "clothes", "he": "בגדים", "pic": "👕", "color": "#3F6BD8", "deep": "#1B347A", "soft": "#E0E8FF",
      "words": [["hat","כובע","👒",1],["shirt","חולצה","👕",1],["shoe","נעל","👟",1],["dress","שמלה","👗",1],["pants","מכנסיים","👖",1],["socks","גרביים","🧦",2],["coat","מעיל","🧥",2],["ring","טבעת","💍",2],["crown","כתר","👑",2],["glasses","משקפיים","👓",3],["gloves","כפפות","🧤",3],["scarf","צעיף","🧣",3]],
      "sentences": [["I like your hat","אהבתי את הכובע שלך","👒"],["My shirt is blue","החולצה שלי כחולה","👕"],["Where are my shoes","איפה הנעליים שלי","👟"],["She has a new dress","יש לה שמלה חדשה","👗"]] },
    { "id": "nature", "he": "טבע", "pic": "🌳", "color": "#5B9A12", "deep": "#2F5400", "soft": "#E9F6D0",
      "words": [["sun","שמש","☀️",1],["moon","ירח","🌙",1],["star","כוכב","⭐",1],["tree","עץ","🌳",1],["sea","ים","🌊",1],["rain","גשם","🌧️",1],["flower","פרח","🌸",2],["cloud","ענן","☁️",2],["snow","שלג","❄️",2],["fire","אש","🔥",2],["leaf","עלה","🍃",3],["mountain","הר","⛰️",3]],
      "sentences": [["I see the moon","אני רואה את הירח","🌙"],["The snow is cold","השלג קר","❄️"],["The tree is very tall","העץ גבוה מאוד","🌳"],["Look at the stars","תסתכלו על הכוכבים","⭐"]] },
    { "id": "transport", "he": "בדרכים", "pic": "🚀", "color": "#00917A", "deep": "#004D40", "soft": "#D3F5EE",
      "words": [["car","מכונית","🚗",1],["bus","אוטובוס","🚌",1],["train","רכבת","🚂",1],["bike","אופניים","🚲",1],["boat","סירה","⛵",1],["taxi","מונית","🚕",1],["truck","משאית","🚚",2],["rocket","חללית","🚀",2],["airplane","מטוס","✈️",2],["tractor","טרקטור","🚜",2],["helicopter","מסוק","🚁",3],["motorcycle","אופנוע","🏍️",3]],
      "sentences": [["The car is fast","המכונית מהירה","🚗"],["I ride my bike","אני {רוכב|רוכבת} על האופניים שלי","🚲"],["The bus is yellow","האוטובוס צהוב","🚌"],["The rocket flies to the moon","החללית טסה לירח","🚀"]] },
    { "id": "actions", "he": "פעולות", "pic": "🏃", "color": "#D4600A", "deep": "#7A3300", "soft": "#FFE8D2",
      "words": [["run","לרוץ","🏃",1],["eat","לאכול","🍽️",1],["sleep","לישון","😴",1],["swim","לשחות","🏊",1],["drink","לשתות","🥤",1],["walk","ללכת","🚶",1],["sing","לשיר","🎤",2],["dance","לרקוד","💃",2],["read","לקרוא","📚",2],["write","לכתוב","✍️",2],["laugh","לצחוק","😂",3],["cry","לבכות","😭",3]],
      "sentences": [["I can swim","אני {יודע|יודעת} לשחות","🏊"],["She likes to dance","היא אוהבת לרקוד","💃"],["The baby wants to sleep","התינוק רוצה לישון","😴"],["We run in the park","אנחנו רצים בפארק","🏃"]] },
    { "id": "feelings", "he": "הרגשות", "pic": "😄", "color": "#B8449C", "deep": "#6A1655", "soft": "#FBE1F5",
      "words": [["happy","שמח","😄",1],["sad","עצוב","😢",1],["hot","חם","🥵",1],["cold","קר","🥶",1],["angry","כועס","😡",1],["cool","מגניב","😎",1],["sick","חולה","🤒",2],["tired","עייף","🥱",2],["hungry","רעב","🤤",2],["silly","שטותי","🤪",2],["scared","מפוחד","😱",3],["surprised","מופתע","😮",3]],
      "sentences": [["I am very happy","אני {שמח|שמחה} מאוד","😄"],["Why are you sad","למה {אתה עצוב|את עצובה}","😢"],["My brother is tired","אח שלי עייף","🥱"],["Are you hungry now","{אתה רעב|את רעבה} עכשיו","🤤"]] }
  ],
  "phrases": { "good1": "Great!", "good2": "Yes!", "good3": "Well done!", "good4": "Awesome!", "good5": "You did it!", "good6": "Super!", "oops1": "Try again!", "oops2": "Almost!", "yum": "Yummy!", "hello": "Hello! I am Ziki.", "ready": "Ready? Go!", "wow": "Wow! New word!", "bye": "See you soon!" }
};
if (typeof module !== "undefined") module.exports = DATA;
