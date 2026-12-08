/* ==========================================================================
   MONOPOLY PLUS - site integration
   Registers the source-faithful game with the board-games shell and keeps the
   online, debug and lifecycle contracts expected by app.js and online.js.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const E = window.MonoEngine;
  const V = window.MonoView;
  const D = window.MonoData;
  const A = window.MonoArt;
  const { DEFAULT_OPTIONS, SPACES, BANK } = D;
  const { money } = A;

  const game = {
    id: "monopoly",
    name: "مونوبولي",
    en: "MONOPOLY",
    icon: "🎩",
    accent: "#d9b45b",
    cardClass: "card-monopoly",
    tagline: "امتلك الشوارع، ابنِ الفنادق، وأفلِس الجميع.",
    players: "2–6",
    duration: "45–120 دقيقة",
    complexity: "متوسطة",
    minPlayers: 2,
    maxPlayers: 6,
    counts: [2, 3, 4, 5, 6],
    defaultPlayers: 4,

    options: {
      hint: "نسخة كلاسيكية مطابقة للقواعد الرسمية. القواعد المنزلية اختيارية وتُطبَّق محليًا وعلى الشبكة.",
      defaults: DEFAULT_OPTIONS,
      fields: [
        {
          key: "board",
          label: "طراز اللوحة",
          type: "seg",
          choices: [
            { value: "classic", label: "كلاسيك" },
            { value: "living", label: "المدينة الحية" },
            { value: "rabbids", label: "رابيدز" },
          ],
          hint: "الهيكل والاقتصاد ثابتان. الطراز يغيّر الحس البصري والزخارف فقط.",
        },
        {
          key: "rules",
          label: "النرد",
          type: "seg",
          choices: [
            { value: "classic", label: "نردان كلاسيكيان" },
            { value: "speed", label: "نرد السرعة" },
          ],
          hint: "نرد السرعة يخرج نتيجة موزونة من 2 إلى 12 ويترك الزوج المزدوج للوضع الكلاسيكي.",
        },
        { key: "houseFreeParking", label: "صندوق الموقف المجاني", type: "toggle", hint: "تتراكم الضرائب والغرامات في الموقف المجاني ويأخذها أول لاعب يهبط عليه. يبدأ الصندوق بـ2500." },
        { key: "houseGo", label: "انطلق والحركة", type: "toggle", hint: "عند الهبوط على نقطة البداية تختار بين قبض 400 أو الانتقال إلى أي مربع. كما يمكنك تخطي سحب بطاقة فرصة." },
        { key: "houseSnakeEyes", label: "عنكبوتان", type: "toggle", hint: "رمي 1+1 يمنحك 1000 إضافة إلى الرمية الإضافية المعتادة." },
        { key: "houseAuctions", label: "إيجارات ومزادات", type: "toggle", hint: "يُطرح العقار في مزاد عند رفض الشراء، ويجوز لمالك العقار المرهون أو المسجون المشاركة في المزاد." },
        { key: "houseWealth", label: "حكم الثروة", type: "toggle", hint: "أول لاعب يصل بصافي ثروته إلى 3000 يفوز فورًا." },
        { key: "houseImprovements", label: "تحسينات العقار", type: "toggle", hint: "يمكن البناء قبل امتلاك المجموعة كاملة، ويُسمح برهن العقار حتى مع وجود مبانٍ عليه." },
      ],
      summary(options) {
        const board = D.BOARDS[options.board] || D.BOARDS.classic;
        const extras = ["houseFreeParking", "houseGo", "houseSnakeEyes", "houseAuctions", "houseWealth", "houseImprovements"]
          .filter((key) => options[key]).length;
        return board.name + " · " + (options.rules === "speed" ? "نرد السرعة" : "نرد كلاسيكي") +
          (extras ? " · " + extras + " قاعدة منزلية" : " · القواعد الرسمية");
      },
    },

    rules: {
      goal: "أفلِس جميع الخصوم وابقَ آخر لاعب قادر على الدفع. عند تطبيق حكم الثروة يفوز أول لاعب تبلغ ثروته الصافية 3000.",
      facts: [
        ["المال الابتدائي", "1500 لكل لاعب"],
        ["راتب الانطلاق", "200 + مكافأة 200"],
        ["أجرة الخروج من السجن", "50"],
        ["البنك", "32 منزلًا و12 فندقًا"],
      ],
      components: [
        "لوحة من 40 مربعًا: 22 شارعًا، 4 سكك حديد، شركتا مرافق، ضريبتان، فرص، صندوق المجتمع، سجن، انطلق إلى السجن، موقف مجاني، ونقطة بداية.",
        "16 بطاقة فرصة و16 بطاقة صندوق مجتمع مطابقة للنصوص الأصلية.",
        "نردان كلاسيكيان أو نرد السرعة الموزون، وقطع لاعبين لستة مقاعد.",
        "منازل وفنادق تُبنى على المجموعات اللونية المكتملة.",
      ],
      setup: [
        "يبدأ كل لاعب بـ1500 نقدًا، وتوضع جميع القطع على مربع الانطلاق.",
        "تُخلط بطاقات فرصة وصندوق المجتمع في رزمتين منفصلتين.",
        "يُحدد اللاعب الأول ثم يتناوب اللاعبون بترتيب المقاعد.",
        "يبدأ البنك بـ32 منزلًا و12 فندقًا. نفاد المخزون يمنع البناء.",
      ],
      steps: [
        "<strong>الحركة:</strong> ارمِ النرد وتحرّك بعدد النقاط. المرور على الانطلاق يمنح 200 راتبًا و200 مكافأة. الزهر المزدوج يمنح رمية إضافية، وثلاثة أزواج متتالية ترسلك إلى السجن.",
        "<strong>الشراء:</strong> عند الهبوط على عقار غير مملوك يمكنك شراؤه بالسعر المكتوب. الرفض يطرحه في مزاد بين اللاعبين النشطين.",
        "<strong>الإيجار:</strong> ادفع الأجرة لمالك العقار. تتضاعف أجرة الأرض عند اكتمال المجموعة اللونية، وترتفع مع المنازل والفنادق. لا يُحصَّل إيجار من عقار مرهون.",
        "<strong>السكك والمرافق:</strong> أجرة السكة 25/50/100/200 حسب عدد السكك المملوكة. أجرة المرفق = مجموع النرد × 4 لمرفق واحد و× 10 للمرفقين.",
        "<strong>البناء:</strong> بعد امتلاك المجموعة كاملة يمكنك بناء المنازل بالتساوي، ثم ترقية أربعة منازل إلى فندق. البيع يعيد نصف التكلفة.",
        "<strong>الرهن:</strong> ارهن عقارًا مقابل نصف سعره، وفكّ الرهن مقابل 110% من قيمة الرهن. لا يمكن رهن عقار عليه مبانٍ في القواعد الرسمية.",
        "<strong>الضرائب:</strong> ضريبة الدخل 200 أو 10% من صافي الثروة، وضريبة الرفاهية 100.",
        "<strong>السجن:</strong> اخرج بزوج، أو ادفع 50، أو استخدم بطاقة خروج. بعد ثلاث محاولات فاشلة تُدفع الكفالة تلقائيًا وتتحرك.",
        "<strong>الإفلاس:</strong> إذا لم تكفِ الأصول بعد بيع المباني ورهن العقارات تُعلن مفلسًا وتنتقل أصولك إلى الدائن أو البنك.",
        "<strong>التبادل:</strong> يمكنك عرض عقارات ونقد وبطاقات خروج على لاعب آخر. لا تُنقل العقارات التي عليها مبانٍ.",
      ],
      winning: "يفوز آخر لاعب لم يُفلس. تُرتَّب النتائج بصافي الثروة: النقد + قيمة العقارات غير المرهونة + قيمة المباني. مع حكم الثروة تنتهي اللعبة فور بلوغ 3000.",
      notes: [
        "الاقتصاد مطابق لبيانات اللعبة الأصلية: أسعار الشوارع 60–400، الرهن نصف السعر، وفك الرهن 110%.",
        "المزاد يبدأ من 10 ويُزاد بعشرة على الأقل. آخر لاعب متبقٍ يفوز حتى لو لم يزايد أعلى من الصفر.",
        "مهل الشبكة: 60 ثانية للمزايدة، 90 ثانية للاعتراض، و120 ثانية لتأكيد التبادل.",
        "قاعدة انطلق والحركة تسمح باختيار أي مربع بعد الهبوط على البداية، أو قبض 400 بدلًا من ذلك.",
        "تحسينات العقار تسمح بالبناء قبل اكتمال المجموعة ورهن العقارات المبنية. تُطبَّق القواعد المنزلية على الجميع بالتساوي.",
      ],
    },

    create(root, api) {
      E.init(root, api, api && api.options);
      V.mount(root, api);
      E.syncCpu();

      const debug = new URLSearchParams(location.search).has("bgdebug");
      let debugRef = null;
      if (debug) {
        debugRef = {
          get state() { return E.state; },
          render() { E.render(); },
          buyProperty: E.buyProperty,
          skipBuy: E.skipBuy,
          buildHouse: E.buildHouse,
          sellHouse: E.sellHouse,
          mortgage: E.mortgage,
          unmortgage: E.unmortgage,
          moveTo: E.moveTo,
          sendToJail: E.sendToJail,
          endTurn: E.endTurn,
          charge: E.charge,
          ownsGroup: E.ownsGroup,
          canBuild: E.canBuild,
          groupSpaces: E.groupSpaces,
          onRoll: E.onRoll,
          payJail: E.payJail,
          useJailCard: E.useJailCard,
          resolveLanding: E.resolveLanding,
          drawCard: E.drawCard,
          runAuction: E.runAuction,
          applyRoll: E.applyRoll,
          applyJailRoll: E.applyJailRoll,
          openTrade: E.openTrade,
          cpuAcceptsTrade: E.cpuAcceptsTrade,
          jailFine: E.jailFine,
          netWorth: E.netWorth,
        };
        window.__bgDebug = debugRef;
      }

      if (api && api.log) {
        api.log("افتُتحت مدينة مونوبولي — كل لاعب يملك <strong>" + money(BANK.startCash) + "</strong> نقدًا.");
      }

      const instance = {
        netSnapshot() {
          return E.state ? BG.netCodec.encode(E.state) : null;
        },
        netLoad(data) {
          if (!data) return;
          const decoded = BG.netCodec.decode(data);
          if (V && typeof V.close === "function") V.close();
          if (V && V.resetTokens) V.resetTokens();
          E.restore(decoded);
        },
        netSeat() {
          return E.state ? E.state.current : -1;
        },
        netOver() {
          return !!(E.state && E.state.over);
        },
        netResume() {
          if (!E.state) return;
          E.render();
          E.syncCpu();
        },
        netAuctionPrompt(payload) {
          const info = payload || {};
          const space = SPACES[info.spaceIdx];
          if (!space) return Promise.resolve(0);
          const bidder = {
            index: Number.isInteger(info.seat) ? info.seat : -1,
            name: info.name || "لاعب",
            money: Math.max(0, Number(info.cash) || 0),
          };
          return E.askAuctionBid(bidder, space, Math.max(0, Number(info.highest) || 0));
        },
        destroy() {
          V.destroy();
          E.destroy();
          if (debugRef && window.__bgDebug === debugRef) {
            try { delete window.__bgDebug; } catch (err) { window.__bgDebug = null; }
          }
          if (window.__bgInstance === instance) {
            try { delete window.__bgInstance; } catch (err) { window.__bgInstance = null; }
          }
          debugRef = null;
        },
      };
      if (debug) window.__bgInstance = instance;
      return instance;
    },
  };

  BG.register(game);
})();
