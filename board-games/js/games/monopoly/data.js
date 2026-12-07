/* ==========================================================================
   MONOPOLY / CITY LEDGER - shared rulebook data
   Original board, deed, card and token definitions used by the rebuilt game.
   ========================================================================== */
(function () {
  "use strict";

  const GROUP_COLORS = {
    brown: "#955436",
    lightblue: "#a9def2",
    pink: "#d93a96",
    orange: "#f28c28",
    red: "#e13b3b",
    yellow: "#f2d21d",
    green: "#25a45c",
    darkblue: "#2f6fce",
    rail: "#33464f",
    utility: "#9fb4bd",
  };

  const GROUP_NAMES = {
    brown: "بني",
    lightblue: "أزرق فاتح",
    pink: "وردي",
    orange: "برتقالي",
    red: "أحمر",
    yellow: "أصفر",
    green: "أخضر",
    darkblue: "أزرق داكن",
  };

  const GROUP_EN = {
    brown: "BROWN",
    lightblue: "LIGHT BLUE",
    pink: "PINK",
    orange: "ORANGE",
    red: "RED",
    yellow: "YELLOW",
    green: "GREEN",
    darkblue: "DARK BLUE",
    rail: "RAILROADS",
    utility: "UTILITIES",
  };

  const MONEY_BILLS = [1, 5, 10, 20, 50, 100, 500];

  const PLAYER_COLORS = ["#ef8074", "#5fa8f5", "#f2c75c", "#69cd8d", "#b47cf0", "#f09a52"];

  const DEFAULT_OPTIONS = {
    startMoney: 1500,
    jailFine: 50,
    auction: true,
    freeParking: false,
  };
  const BANK_HOUSES = 32;
  const BANK_HOTELS = 12;
  const GO_SALARY = 200;
  const JAIL_CARD_VALUE = 90;

  const SPACES = [
    { type: "go", name: "الانطلاق", short: "الانطلاق", icon: "➜" },
    { type: "prop", name: "شارع البحر المتوسط", short: "المتوسط", group: "brown", price: 60, house: 50, rent: [2, 10, 30, 90, 160, 250] },
    { type: "chest", name: "صندوق المجتمع", short: "صندوق", icon: "🎁" },
    { type: "prop", name: "شارع البلطيق", short: "البلطيق", group: "brown", price: 60, house: 50, rent: [4, 20, 60, 180, 320, 450] },
    { type: "tax", name: "ضريبة الدخل", short: "ضريبة", icon: "💸", amount: 200 },
    { type: "rail", name: "سكة حديد القراءة", short: "القراءة", price: 200, icon: "🚂" },
    { type: "prop", name: "شارع أورينتال", short: "أورينتال", group: "lightblue", price: 100, house: 50, rent: [6, 30, 90, 270, 400, 550] },
    { type: "chance", name: "فرصة", short: "فرصة", icon: "❓" },
    { type: "prop", name: "شارع فيرمونت", short: "فيرمونت", group: "lightblue", price: 100, house: 50, rent: [6, 30, 90, 270, 400, 550] },
    { type: "prop", name: "شارع كونيتيكت", short: "كونيتيكت", group: "lightblue", price: 120, house: 50, rent: [8, 40, 100, 300, 450, 600] },
    { type: "jail", name: "السجن / زيارة", short: "السجن", icon: "🔒" },
    { type: "prop", name: "سانت تشارلز", short: "سانت تشارلز", group: "pink", price: 140, house: 100, rent: [10, 50, 150, 450, 625, 750] },
    { type: "utility", name: "شركة الكهرباء", short: "الكهرباء", price: 150, icon: "💡" },
    { type: "prop", name: "شارع ستيتس", short: "ستيتس", group: "pink", price: 140, house: 100, rent: [10, 50, 150, 450, 625, 750] },
    { type: "prop", name: "شارع فرجينيا", short: "فرجينيا", group: "pink", price: 160, house: 100, rent: [12, 60, 180, 500, 700, 900] },
    { type: "rail", name: "سكة حديد بنسلفانيا", short: "بنسلفانيا", price: 200, icon: "🚂" },
    { type: "prop", name: "سانت جيمس", short: "سانت جيمس", group: "orange", price: 180, house: 100, rent: [14, 70, 200, 550, 750, 950] },
    { type: "chest", name: "صندوق المجتمع", short: "صندوق", icon: "🎁" },
    { type: "prop", name: "شارع تينيسي", short: "تينيسي", group: "orange", price: 180, house: 100, rent: [14, 70, 200, 550, 750, 950] },
    { type: "prop", name: "نيويورك", short: "نيويورك", group: "orange", price: 200, house: 100, rent: [16, 80, 220, 600, 800, 1000] },
    { type: "free", name: "موقف مجاني", short: "موقف", icon: "🅿️" },
    { type: "prop", name: "كنتاكي", short: "كنتاكي", group: "red", price: 220, house: 150, rent: [18, 90, 250, 700, 875, 1050] },
    { type: "chance", name: "فرصة", short: "فرصة", icon: "❓" },
    { type: "prop", name: "إنديانا", short: "إنديانا", group: "red", price: 220, house: 150, rent: [18, 90, 250, 700, 875, 1050] },
    { type: "prop", name: "إلينوي", short: "إلينوي", group: "red", price: 240, house: 150, rent: [20, 100, 300, 750, 925, 1100] },
    { type: "rail", name: "سكة حديد B&O", short: "B&O", price: 200, icon: "🚂" },
    { type: "prop", name: "شارع الأطلسي", short: "الأطلسي", group: "yellow", price: 260, house: 150, rent: [22, 110, 330, 800, 975, 1150] },
    { type: "prop", name: "فينتنور", short: "فينتنور", group: "yellow", price: 260, house: 150, rent: [22, 110, 330, 800, 975, 1150] },
    { type: "utility", name: "مياه المدينة", short: "المياه", price: 150, icon: "🚰" },
    { type: "prop", name: "حدائق مارفن", short: "مارفن", group: "yellow", price: 280, house: 150, rent: [24, 120, 360, 850, 1025, 1200] },
    { type: "gotojail", name: "اذهب إلى السجن", short: "إلى السجن", icon: "🚔" },
    { type: "prop", name: "شارع المحيط الهادئ", short: "الهادئ", group: "green", price: 300, house: 200, rent: [26, 130, 390, 900, 1100, 1275] },
    { type: "prop", name: "كارولينا الشمالية", short: "كارولينا", group: "green", price: 300, house: 200, rent: [26, 130, 390, 900, 1100, 1275] },
    { type: "chest", name: "صندوق المجتمع", short: "صندوق", icon: "🎁" },
    { type: "prop", name: "شارع بنسلفانيا", short: "بنسلفانيا", group: "green", price: 320, house: 200, rent: [28, 150, 450, 1000, 1200, 1400] },
    { type: "rail", name: "سكة الخط القصير", short: "الخط القصير", price: 200, icon: "🚂" },
    { type: "chance", name: "فرصة", short: "فرصة", icon: "❓" },
    { type: "prop", name: "بارك بليس", short: "بارك بليس", group: "darkblue", price: 350, house: 200, rent: [35, 175, 500, 1100, 1300, 1500] },
    { type: "tax", name: "ضريبة الرفاهية", short: "رفاهية", icon: "💎", amount: 100 },
    { type: "prop", name: "بوردووك", short: "بوردووك", group: "darkblue", price: 400, house: 200, rent: [50, 200, 600, 1400, 1700, 2000] },
  ];

  /* الأسماء الإنجليزية الرسمية — تظهر على الأصقاع وصكوك الملكية لتمنح الرقعة
     إحساس نسخة مونوبولي الأصلية بدل الأسماء العربية وحدها. */
  const SPACE_EN = [
    "GO", "Mediterranean Avenue", "Community Chest", "Baltic Avenue", "Income Tax",
    "Reading Railroad", "Oriental Avenue", "Chance", "Vermont Avenue", "Connecticut Avenue",
    "JAIL / JUST VISITING", "St. Charles Place", "Electric Company", "States Avenue", "Virginia Avenue",
    "Pennsylvania Railroad", "St. James Place", "Community Chest", "Tennessee Avenue", "New York Avenue",
    "FREE PARKING", "Kentucky Avenue", "Chance", "Indiana Avenue", "Illinois Avenue",
    "B&O Railroad", "Atlantic Avenue", "Ventnor Avenue", "Water Works", "Marvin Gardens",
    "GO TO JAIL", "Pacific Avenue", "North Carolina Avenue", "Community Chest", "Pennsylvania Avenue",
    "Short Line", "Chance", "Park Place", "Luxury Tax", "Boardwalk",
  ];
  SPACES.forEach((space, index) => { space.en = SPACE_EN[index] || ""; });

  const CHANCE = [
    { id: "go", title: "تقدّم إلى الانطلاق", text: "تحرّك إلى مربع الانطلاق واستلم M200." },
    { id: "illinois", title: "تقدّم إلى إلينوي", text: "تحرّك إلى شارع إلينوي. إذا مررت بالانطلاق استلم راتبك." },
    { id: "stcharles", title: "تقدّم إلى سانت تشارلز", text: "تحرّك إلى شارع سانت تشارلز. إذا مررت بالانطلاق استلم راتبك." },
    { id: "nearestRail", title: "أقرب سكة حديد", text: "تقدّم إلى أقرب سكة حديد وادفع الأجرة المعتادة إن كانت مملوكة." },
    { id: "nearestUtility", title: "أقرب مرفق", text: "تقدّم إلى أقرب مرفق وادفع عشرة أضعاف مجموع النرد إن كان مملوكًا." },
    { id: "boardwalk", title: "تقدّم إلى بوردووك", text: "تحرّك إلى بوردووك. إذا مررت بالانطلاق استلم راتبك." },
    { id: "reading", title: "تقدّم إلى سكة القراءة", text: "تحرّك إلى سكة حديد القراءة. إذا مررت بالانطلاق استلم راتبك." },
    { id: "dividend", title: "توزيعات أرباح", text: "البنك يدفع لك M50." },
    { id: "jailFree", title: "بطاقة خروج من السجن", text: "احتفظ بهذه البطاقة لاستخدامها عند دخولك السجن." },
    { id: "back3", title: "عُد ثلاث خطوات", text: "ارجع ثلاث خطوات ونفّذ تأثير المربع الذي تصل إليه." },
    { id: "goJail", title: "اذهب مباشرة إلى السجن", text: "انتقل إلى السجن دون المرور بالانطلاق." },
    { id: "repairs", title: "إصلاحات الشوارع", text: "ادفع M25 لكل منزل وM100 لكل فندق تملكه." },
    { id: "poorTax", title: "ضريبة الفقراء", text: "ادفع M15." },
    { id: "chairman", title: "رئيس مجلس الإدارة", text: "ادفع M50 لكل لاعب آخر." },
    { id: "loan", title: "قرض بناء", text: "استلم M150." },
    { id: "speeding", title: "مخالفة سرعة", text: "ادفع M15." },
  ];

  const CHEST = [
    { id: "go", title: "تقدّم إلى الانطلاق", text: "تحرّك إلى الانطلاق واستلم M200." },
    { id: "bankError", title: "خطأ مصرفي", text: "البنك يدفع لك M200." },
    { id: "doctor", title: "أتعاب الطبيب", text: "ادفع M50." },
    { id: "stock", title: "بيع أسهم", text: "استلم M50." },
    { id: "jailFree", title: "بطاقة خروج من السجن", text: "احتفظ بهذه البطاقة لاستخدامها عند دخولك السجن." },
    { id: "holiday", title: "صندوق العطلة", text: "استلم M100." },
    { id: "refund", title: "استرداد ضريبي", text: "استلم M20." },
    { id: "birthday", title: "عيد ميلاد سعيد", text: "كل لاعب آخر يدفع لك M10." },
    { id: "insurance", title: "تأمين على الحياة", text: "استلم M100." },
    { id: "hospital", title: "مصاريف المستشفى", text: "ادفع M100." },
    { id: "school", title: "رسوم مدرسية", text: "ادفع M50." },
    { id: "consult", title: "أتعاب استشارية", text: "استلم M25." },
    { id: "repairs", title: "أعمال صيانة", text: "ادفع M40 لكل منزل وM115 لكل فندق تملكه." },
    { id: "beauty", title: "مسابقة جمال", text: "استلم M10." },
    { id: "opera", title: "حفل الأوبرا", text: "كل لاعب آخر يدفع لك M50." },
    { id: "secondPrize", title: "الجائزة الثانية", text: "استلم M10." },
    { id: "inherit", title: "ميراث", text: "استلم M100." },
  ];


  window.MonoData = {
    GROUP_COLORS, GROUP_NAMES, GROUP_EN, MONEY_BILLS, PLAYER_COLORS,
    DEFAULT_OPTIONS, BANK_HOUSES, BANK_HOTELS, GO_SALARY, JAIL_CARD_VALUE,
    SPACES, SPACE_EN, CHANCE, CHEST,
  };
})();
