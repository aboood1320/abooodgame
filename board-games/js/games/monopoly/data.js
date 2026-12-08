/* ==========================================================================
   MONOPOLY PLUS - source-faithful rulebook data
   Values recovered from All.psc (BANK_CLASSIC) and the 40 SQUARE records.
   Arabic strings are authored: the retail build ships no Arabic pack or RTL.
   ========================================================================== */
(function () {
  "use strict";

  /* Exact ARGB colours from the square records (alpha FF). */
  const GROUP_COLORS = {
    brown: "#944b24",
    lightblue: "#bde4f7",
    pink: "#d62f87",
    orange: "#f29400",
    red: "#e2001a",
    yellow: "#ffed00",
    green: "#009036",
    blue: "#006ab3",
    rail: "#22303a",
    utility: "#7c8d96",
    special: "#c9a227",
  };

  const GROUP_ON_COLOR = {
    brown: "#fff8ef",
    lightblue: "#0b2434",
    pink: "#fff8ef",
    orange: "#201400",
    red: "#fff8ef",
    yellow: "#201400",
    green: "#fff8ef",
    blue: "#fff8ef",
  };

  const GROUP_NAMES = {
    brown: "بني",
    lightblue: "أزرق فاتح",
    pink: "وردي",
    orange: "برتقالي",
    red: "أحمر",
    yellow: "أصفر",
    green: "أخضر",
    blue: "أزرق داكن",
  };

  const GROUP_EN = {
    brown: "BROWN",
    lightblue: "LIGHT BLUE",
    pink: "PINK",
    orange: "ORANGE",
    red: "RED",
    yellow: "YELLOW",
    green: "GREEN",
    blue: "DARK BLUE",
  };

  /* Token palette follows the six PlayerInfoHUD slots. */
  const PLAYER_COLORS = ["#e2504c", "#3f8cff", "#36b37e", "#f2c14e", "#9b6bff", "#ff8c42"];
  const PLAYER_COLORS_DARK = ["#7d1f1c", "#16457d", "#145c40", "#7a5c0c", "#43227d", "#7d3c14"];

  const TOKENS = [
    { id: "tophat", name: "القبعة", en: "TOP HAT" },
    { id: "car", name: "السيارة", en: "CAR" },
    { id: "dog", name: "الكلب", en: "DOG" },
    { id: "ship", name: "السفينة", en: "SHIP" },
    { id: "cat", name: "القط", en: "CAT" },
    { id: "boot", name: "الحذاء", en: "BOOT" },
  ];

  /* SQUARE records: 40 entries, index 0 = GO. */
  const SPACES = [
    {
      i: 0, type: "go", group: null, name: "انطلق", en: "GO",
      icon: "go", text: "اجمع 200 عند المرور",
    },
    {
      i: 1, type: "prop", group: "brown", name: "جادة البحر المتوسط", short: "البحر المتوسط",
      en: "MEDITERRANEAN AVENUE", price: 60, rent: [2, 10, 30, 90, 160, 250],
      mortgage: 30, houseCost: 50, hotelCost: 50,
    },
    {
      i: 2, type: "chest", group: null, name: "صندوق المجتمع", en: "COMMUNITY CHEST", icon: "chest",
    },
    {
      i: 3, type: "prop", group: "brown", name: "جادة البلطيق", short: "البلطيق",
      en: "BALTIC AVENUE", price: 60, rent: [4, 20, 60, 180, 320, 450],
      mortgage: 30, houseCost: 50, hotelCost: 50,
    },
    {
      i: 4, type: "tax", group: null, name: "ضريبة الدخل", en: "INCOME TAX", icon: "tax",
      tax: 200, percent: 10, text: "ادفع 200 أو 10% من ثروتك",
    },
    {
      i: 5, type: "rail", group: "rail", name: "سكة حديد ريدينغ", short: "ريدينغ",
      en: "READING RAILROAD", price: 200, rent: [25, 50, 100, 200], mortgage: 100,
    },
    {
      i: 6, type: "prop", group: "lightblue", name: "جادة الشرق", short: "الشرق",
      en: "ORIENTAL AVENUE", price: 100, rent: [6, 30, 90, 270, 400, 550],
      mortgage: 50, houseCost: 50, hotelCost: 50,
    },
    { i: 7, type: "chance", group: null, name: "فرصة", en: "CHANCE", icon: "chance" },
    {
      i: 8, type: "prop", group: "lightblue", name: "جادة فيرمونت", short: "فيرمونت",
      en: "VERMONT AVENUE", price: 100, rent: [6, 30, 90, 270, 400, 550],
      mortgage: 50, houseCost: 50, hotelCost: 50,
    },
    {
      i: 9, type: "prop", group: "lightblue", name: "جادة كونيتيكت", short: "كونيتيكت",
      en: "CONNECTICUT AVENUE", price: 120, rent: [8, 40, 100, 300, 450, 600],
      mortgage: 60, houseCost: 50, hotelCost: 50,
    },
    {
      i: 10, type: "jail", group: null, name: "السجن / زيارة", en: "IN JAIL / JUST VISITING", icon: "jail",
    },
    {
      i: 11, type: "prop", group: "pink", name: "ساحة سان تشارلز", short: "سان تشارلز",
      en: "ST. CHARLES PLACE", price: 140, rent: [10, 50, 150, 450, 625, 750],
      mortgage: 70, houseCost: 100, hotelCost: 100,
    },
    {
      i: 12, type: "utility", group: "utility", name: "شركة الكهرباء", short: "الكهرباء",
      en: "ELECTRIC COMPANY", price: 150, rent: [4, 10], mortgage: 75, icon: "bulb",
    },
    {
      i: 13, type: "prop", group: "pink", name: "جادة ستيتس", short: "ستيتس",
      en: "STATES AVENUE", price: 140, rent: [10, 50, 150, 450, 625, 750],
      mortgage: 70, houseCost: 100, hotelCost: 100,
    },
    {
      i: 14, type: "prop", group: "pink", name: "جادة فرجينيا", short: "فرجينيا",
      en: "VIRGINIA AVENUE", price: 160, rent: [12, 60, 180, 500, 700, 900],
      mortgage: 80, houseCost: 100, hotelCost: 100,
    },
    {
      i: 15, type: "rail", group: "rail", name: "سكة حديد بنسلفانيا", short: "بنسلفانيا",
      en: "PENNSYLVANIA RAILROAD", price: 200, rent: [25, 50, 100, 200], mortgage: 100,
    },
    {
      i: 16, type: "prop", group: "orange", name: "ساحة سانت جيمس", short: "سانت جيمس",
      en: "ST. JAMES PLACE", price: 180, rent: [14, 70, 200, 550, 750, 950],
      mortgage: 90, houseCost: 100, hotelCost: 100,
    },
    {
      i: 17, type: "chest", group: null, name: "صندوق المجتمع", en: "COMMUNITY CHEST", icon: "chest",
    },
    {
      i: 18, type: "prop", group: "orange", name: "جادة تينيسي", short: "تينيسي",
      en: "TENNESSEE AVENUE", price: 180, rent: [14, 70, 200, 550, 750, 950],
      mortgage: 90, houseCost: 100, hotelCost: 100,
    },
    {
      i: 19, type: "prop", group: "orange", name: "جادة نيويورك", short: "نيويورك",
      en: "NEW YORK AVENUE", price: 200, rent: [16, 80, 220, 600, 800, 1000],
      mortgage: 100, houseCost: 100, hotelCost: 100,
    },
    {
      i: 20, type: "free", group: null, name: "موقف مجاني", en: "FREE PARKING", icon: "parking",
    },
    {
      i: 21, type: "prop", group: "red", name: "جادة كنتاكي", short: "كنتاكي",
      en: "KENTUCKY AVENUE", price: 220, rent: [18, 90, 250, 700, 875, 1050],
      mortgage: 110, houseCost: 150, hotelCost: 150,
    },
    { i: 22, type: "chance", group: null, name: "فرصة", en: "CHANCE", icon: "chance" },
    {
      i: 23, type: "prop", group: "red", name: "جادة إنديانا", short: "إنديانا",
      en: "INDIANA AVENUE", price: 220, rent: [18, 90, 250, 700, 875, 1050],
      mortgage: 110, houseCost: 150, hotelCost: 150,
    },
    {
      i: 24, type: "prop", group: "red", name: "جادة إلينوي", short: "إلينوي",
      en: "ILLINOIS AVENUE", price: 240, rent: [20, 100, 300, 750, 925, 1100],
      mortgage: 120, houseCost: 150, hotelCost: 150,
    },
    {
      i: 25, type: "rail", group: "rail", name: "سكة حديد بالتيمور وأوهايو", short: "بالتيمور",
      en: "B & O RAILROAD", price: 200, rent: [25, 50, 100, 200], mortgage: 100,
    },
    {
      i: 26, type: "prop", group: "yellow", name: "جادة الأطلسي", short: "الأطلسي",
      en: "ATLANTIC AVENUE", price: 260, rent: [22, 110, 330, 800, 975, 1150],
      mortgage: 130, houseCost: 150, hotelCost: 150,
    },
    {
      i: 27, type: "prop", group: "yellow", name: "جادة فينتنور", short: "فينتنور",
      en: "VENTNOR AVENUE", price: 260, rent: [22, 110, 330, 800, 975, 1150],
      mortgage: 130, houseCost: 150, hotelCost: 150,
    },
    {
      i: 28, type: "utility", group: "utility", name: "محطة المياه", short: "المياه",
      en: "WATER WORKS", price: 150, rent: [4, 10], mortgage: 75, icon: "water",
    },
    {
      i: 29, type: "prop", group: "yellow", name: "حدائق مارفن", short: "مارفن",
      en: "MARVIN GARDENS", price: 280, rent: [24, 120, 360, 850, 1025, 1200],
      mortgage: 140, houseCost: 150, hotelCost: 150,
    },
    {
      i: 30, type: "gotojail", group: null, name: "اذهب إلى السجن", en: "GO TO JAIL", icon: "gotojail",
    },
    {
      i: 31, type: "prop", group: "green", name: "جادة الهادئ", short: "الهادئ",
      en: "PACIFIC AVENUE", price: 300, rent: [26, 130, 390, 900, 1100, 1275],
      mortgage: 150, houseCost: 200, hotelCost: 200,
    },
    {
      i: 32, type: "prop", group: "green", name: "جادة كارولينا الشمالية", short: "كارولينا",
      en: "NORTH CAROLINA AVENUE", price: 300, rent: [26, 130, 390, 900, 1100, 1275],
      mortgage: 150, houseCost: 200, hotelCost: 200,
    },
    {
      i: 33, type: "chest", group: null, name: "صندوق المجتمع", en: "COMMUNITY CHEST", icon: "chest",
    },
    {
      i: 34, type: "prop", group: "green", name: "جادة بنسلفانيا", short: "بنسلفانيا",
      en: "PENNSYLVANIA AVENUE", price: 320, rent: [28, 150, 450, 1000, 1200, 1400],
      mortgage: 160, houseCost: 200, hotelCost: 200,
    },
    {
      i: 35, type: "rail", group: "rail", name: "خط شورت", short: "شورت",
      en: "SHORT LINE", price: 200, rent: [25, 50, 100, 200], mortgage: 100,
    },
    { i: 36, type: "chance", group: null, name: "فرصة", en: "CHANCE", icon: "chance" },
    {
      i: 37, type: "prop", group: "blue", name: "ساحة بارك", short: "بارك",
      en: "PARK PLACE", price: 350, rent: [35, 175, 500, 1100, 1300, 1500],
      mortgage: 175, houseCost: 200, hotelCost: 200,
    },
    {
      i: 38, type: "tax", group: null, name: "ضريبة الرفاهية", en: "LUXURY TAX", icon: "tax",
      tax: 100, percent: 0, text: "ادفع 100",
    },
    {
      i: 39, type: "prop", group: "blue", name: "كورنيش بوردووك", short: "بوردووك",
      en: "BOARDWALK", price: 400, rent: [50, 200, 600, 1400, 1700, 2000],
      mortgage: 200, houseCost: 200, hotelCost: 200,
    },
  ];

  /* Exact CHANCE deck, All.psc:24206-24236. Two nearest-railroad cards. */
  const CHANCE = [
    { id: "CH1", deck: "chance", kind: "advance", to: 0, collectGo: true,
      text: "تقدّم إلى نقطة البداية. اقبض 200.",
      en: "Advance to GO. Collect 200." },
    { id: "CH2", deck: "chance", kind: "advance", to: 5, collectGo: true,
      text: "سافر إلى سكة حديد ريدينغ. إذا مررت بنقطة البداية اقبض 200.",
      en: "Take a trip to Reading Railroad." },
    { id: "CH3", deck: "chance", kind: "advance", to: 11, collectGo: true,
      text: "تقدّم إلى ساحة سان تشارلز. إذا مررت بنقطة البداية اقبض 200.",
      en: "Advance to St. Charles Place." },
    { id: "CH4", deck: "chance", kind: "advance", to: 24, collectGo: true,
      text: "تقدّم إلى جادة إلينوي. إذا مررت بنقطة البداية اقبض 200.",
      en: "Advance to Illinois Avenue." },
    { id: "CH5", deck: "chance", kind: "jail", to: 30,
      text: "اذهب مباشرة إلى السجن. لا تمر بنقطة البداية ولا تقبض 200.",
      en: "Go to Jail. Do not pass GO." },
    { id: "CH6", deck: "chance", kind: "advance", to: 39, collectGo: true,
      text: "تقدّم إلى كورنيش بوردووك.",
      en: "Advance to Boardwalk." },
    { id: "CH7", deck: "chance", kind: "back", steps: 3,
      text: "تراجع 3 خطوات.", en: "Go back 3 spaces." },
    { id: "CH8", deck: "chance", kind: "nearest", target: "rail", doubleRent: true,
      text: "تقدّم إلى أقرب سكة حديد. إذا كانت مملوكة ادفع ضعف الإيجار.",
      en: "Advance to the nearest railroad. Pay twice the rent." },
    { id: "CH9", deck: "chance", kind: "nearest", target: "rail", doubleRent: true,
      text: "تقدّم إلى أقرب سكة حديد. إذا كانت مملوكة ادفع ضعف الإيجار.",
      en: "Advance to the nearest railroad. Pay twice the rent." },
    { id: "CH10", deck: "chance", kind: "nearest", target: "utility", utilityTen: true,
      text: "تقدّم إلى أقرب مرفق. إذا كان مملوكًا ارمِ النرد وادفع عشرة أضعاف الرقم.",
      en: "Advance to the nearest utility. Pay 10 times the dice." },
    { id: "CH11", deck: "chance", kind: "gain", amount: 50,
      text: "البنك يدفع لك أرباحًا بقيمة 50.", en: "Bank pays you a dividend of 50." },
    { id: "CH12", deck: "chance", kind: "gain", amount: 150,
      text: "حان موعد قرض البناء. اقبض 150.", en: "Your building loan matures. Collect 150." },
    { id: "CH13", deck: "chance", kind: "fine", amount: 15,
      text: "غرامة سرعة: ادفع 15.", en: "Speeding fine. Pay 15." },
    { id: "CH14", deck: "chance", kind: "repairs", house: 25, hotel: 100,
      text: "أجرِ إصلاحات عامة: ادفع 25 لكل منزل و100 لكل فندق.",
      en: "Make general repairs: 25 per house, 100 per hotel." },
    { id: "CH15", deck: "chance", kind: "payEach", amount: 50,
      text: "انتُخبت رئيسًا للمجلس. ادفع 50 لكل لاعب.",
      en: "Elected chairman of the board. Pay each player 50." },
    { id: "CH16", deck: "chance", kind: "jailCard",
      text: "بطاقة خروج من السجن مجانًا. احتفظ بها حتى تحتاجها.",
      en: "Get out of Jail free. Keep until needed." },
  ];

  /* Exact COMMUNITY CHEST deck, All.psc:24238-24268. */
  const CHEST = [
    { id: "CC1", deck: "chest", kind: "advance", to: 0, collectGo: true,
      text: "تقدّم إلى نقطة البداية. اقبض 200.", en: "Advance to GO. Collect 200." },
    { id: "CC2", deck: "chest", kind: "jail", to: 30,
      text: "اذهب مباشرة إلى السجن. لا تمر بنقطة البداية ولا تقبض 200.",
      en: "Go to Jail. Do not pass GO." },
    { id: "CC3", deck: "chest", kind: "gain", amount: 100,
      text: "حصلت على ميراث بقيمة 100.", en: "You inherit 100." },
    { id: "CC4", deck: "chest", kind: "gain", amount: 10,
      text: "فزت بالجائزة الثانية في مسابقة جمال. اقبض 10.",
      en: "Second prize in a beauty contest. Collect 10." },
    { id: "CC5", deck: "chest", kind: "gain", amount: 25,
      text: "اقبض أتعاب استشارة بقيمة 25.", en: "Receive a consultancy fee of 25." },
    { id: "CC6", deck: "chest", kind: "gain", amount: 100,
      text: "نضج صندوق الإجازات. اقبض 100.", en: "Holiday fund matures. Receive 100." },
    { id: "CC7", deck: "chest", kind: "gain", amount: 20,
      text: "استرداد ضريبة الدخل. اقبض 20.", en: "Income tax refund. Collect 20." },
    { id: "CC8", deck: "chest", kind: "gain", amount: 200,
      text: "خطأ مصرفي لصالحك. اقبض 200.", en: "Bank error in your favour. Collect 200." },
    { id: "CC9", deck: "chest", kind: "gain", amount: 50,
      text: "من بيع الأسهم تحصل على 50.", en: "From sale of stock you get 50." },
    { id: "CC10", deck: "chest", kind: "gain", amount: 100,
      text: "نضج تأمين الحياة. اقبض 100.", en: "Life insurance matures. Collect 100." },
    { id: "CC11", deck: "chest", kind: "collectEach", amount: 10,
      text: "إنه عيد ميلادك. اقبض 10 من كل لاعب.", en: "It is your birthday. Collect 10 from every player." },
    { id: "CC12", deck: "chest", kind: "fine", amount: 50,
      text: "أتعاب الطبيب: ادفع 50.", en: "Doctor's fees. Pay 50." },
    { id: "CC13", deck: "chest", kind: "fine", amount: 100,
      text: "ادفع رسوم المستشفى بقيمة 100.", en: "Pay hospital fees of 100." },
    { id: "CC14", deck: "chest", kind: "fine", amount: 50,
      text: "ادفع رسوم المدرسة بقيمة 50.", en: "Pay school fees of 50." },
    { id: "CC15", deck: "chest", kind: "repairs", house: 40, hotel: 115,
      text: "أعمال إصلاح الشوارع: ادفع 40 لكل منزل و115 لكل فندق.",
      en: "Street repairs: 40 per house, 115 per hotel." },
    { id: "CC16", deck: "chest", kind: "jailCard",
      text: "بطاقة خروج من السجن مجانًا. احتفظ بها حتى تحتاجها.",
      en: "Get out of Jail free. Keep until needed." },
  ];

  /* MONOPOLY_BANK BANK_CLASSIC 1500 32 12 2500 1000 3000 */
  const BANK = {
    startCash: 1500,
    houses: 32,
    hotels: 12,
    freeParkingPot: 2500,
    snakeEyes: 1000,
    wealthTarget: 3000,
  };

  const GO_SALARY = 200;
  const GO_BONUS = 200;
  const JAIL_FINE = 50;

  /* Probabilities recovered from All.psc:24270-24273.
     First two entries are the inclusive range. */
  const DICE = {
    classic: { min: 2, max: 12, weights: [2.8, 5.6, 8.3, 11.1, 13.9, 16.7, 13.9, 11.1, 8.3, 5.6, 2.8] },
    speed: { min: 2, max: 15, weights: [1, 3.5, 5.5, 7, 9.5, 11, 12.5, 12.5, 11, 9.5, 7, 5.5, 3.5, 1] },
  };

  const HOUSE_RULES = [
    {
      id: "freeParking", option: "houseFreeParking", art: "parking",
      name: "نقد الموقف المجاني", en: "FREE PARKING CASH",
      text: "كل غرامة أو ضريبة تُدفع توضع في صندوق الموقف المجاني، ومن يهبط على الموقف يأخذ الصندوق كاملًا.",
    },
    {
      id: "go", option: "houseGo", art: "go",
      name: "انطلق والحركة", en: "GO AND MOVEMENT",
      text: "عند الهبوط على نقطة البداية اختر بين قبض 400 أو الانتقال إلى أي مربع. وعند الهبوط على فرصة يمكنك اختيار عدم سحب بطاقة.",
    },
    {
      id: "snakeEyes", option: "houseSnakeEyes", art: "dice",
      name: "عنكبوت النرد", en: "SNAKE EYES",
      text: "عند رمي واحدين (عنكبوتين) تقبض 1000.",
    },
    {
      id: "auctions", option: "houseAuctions", art: "auction",
      name: "الإيجارات والمزادات", en: "RENTS AND AUCTIONS",
      text: "لا يمكن الشراء المباشر: أي عقار حر يُطرح في مزاد. كما لا تُحصّل إيجارات أثناء وجودك في السجن.",
    },
    {
      id: "wealth", option: "houseWealth", art: "wealth",
      name: "حكم الثروة", en: "WEALTH RULE",
      text: "أول لاعب تبلغ ثروته 3000 يفوز باللعبة فورًا.",
    },
    {
      id: "improvements", option: "houseImprovements", art: "build",
      name: "تحسين العقارات", en: "PROPERTY IMPROVEMENTS",
      text: "يمكنك البناء دون امتلاك المجموعة كاملة، وبناء فندق دون أربعة منازل.",
    },
  ];

  const BOARDS = {
    classic: {
      id: "classic", name: "الكلاسيكية", en: "CLASSIC",
      subtitle: "CLASSIC EDITION", note: "اللوحة الكلاسيكية الافتراضية",
    },
    living: {
      id: "living", name: "المدينة الحية", en: "LIVING",
      subtitle: "LIVING CITY", note: "لوحة المدينة الحية",
    },
    rabbids: {
      id: "rabbids", name: "الأرانب", en: "RABBIDS",
      subtitle: "RABBIDS EDITION", note: "لوحة الأرانب",
    },
  };

  const DEFAULT_OPTIONS = {
    board: "classic",
    rules: "classic",
    houseFreeParking: false,
    houseGo: false,
    houseSnakeEyes: false,
    houseAuctions: false,
    houseWealth: false,
    houseImprovements: false,
  };

  const CHANCE_KEYS = CHANCE.map((card) => card.id);
  const CHEST_KEYS = CHEST.map((card) => card.id);

  window.MonoData = {
    GROUP_COLORS, GROUP_ON_COLOR, GROUP_NAMES, GROUP_EN,
    PLAYER_COLORS, PLAYER_COLORS_DARK, TOKENS,
    SPACES, CHANCE, CHEST, CHANCE_KEYS, CHEST_KEYS,
    BANK, GO_SALARY, GO_BONUS, JAIL_FINE, DICE,
    HOUSE_RULES, BOARDS, DEFAULT_OPTIONS,
  };
})();
