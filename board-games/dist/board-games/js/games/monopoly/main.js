/* ==========================================================================
   MONOPOLY / CITY LEDGER - site integration
   Registers the rebuilt game with the board-games shell and wires the online,
   debug and lifecycle contracts expected by app.js and online.js.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const E = window.MonoEngine;
  const V = window.MonoView;
  const D = window.MonoData;
  const A = window.MonoArt;
  const { DEFAULT_OPTIONS, SPACES } = D;
  const { money } = A;

  const game = {
    id: "monopoly",
    name: "مونوبولي",
    en: "MONOPOLY",
    icon: "🎩",
    accent: "#e1b45c",
    cardClass: "card-monopoly",
    tagline: "اشترِ الشوارع، ابنِ الفنادق، وكن آخر من يملك المال.",
    players: "2–4",
    duration: "60–120 دقيقة",
    complexity: "متوسطة",
    minPlayers: 2,
    maxPlayers: 4,
    defaultPlayers: 2,

    options: {
      hint: "خيارات المباراة. تُطبَّق على اللعب المحلي والجماعي معًا.",
      defaults: DEFAULT_OPTIONS,
      fields: [
        {
          key: "startMoney",
          label: "رأس المال الابتدائي",
          type: "seg",
          choices: [
            { value: 1000, label: "M1000" },
            { value: 1500, label: "M1500" },
            { value: 2500, label: "M2500" },
          ],
          hint: "المبلغ الذي يبدأ به كل لاعب. اللعبة الأطول تمنح الجميع فرصة بناء مجموعات.",
        },
        {
          key: "jailFine",
          label: "غرامة الخروج من السجن",
          type: "seg",
          choices: [
            { value: 50, label: "M50" },
            { value: 100, label: "M100" },
          ],
          hint: "تُدفع عند اختيار الخروج من السجن أو بعد فشل المحاولة الثالثة.",
        },
        {
          key: "auction",
          label: "مزاد عند رفض الشراء (القاعدة الرسمية)",
          type: "toggle",
          hint: "إذا رفضت شراء العقار بالسعر الكامل يُطرح في مزاد بين جميع اللاعبين. فعّله دائمًا للعب بالقواعد الرسمية.",
        },
        {
          key: "freeParking",
          label: "جائزة الموقف المجاني",
          type: "toggle",
          hint: "عند تفعيله تتراكم الضرائب والغرامات في الموقف المجاني، ويأخذها أول لاعب يهبط عليه.",
        },
      ],
      summary(options) {
        return (
          money(Number(options.startMoney) || 1500) + " · غرامة " +
          money(Number(options.jailFine) === 100 ? 100 : 50) +
          (options.auction !== false ? " · مزاد" : "") +
          (options.freeParking ? " · موقف مجاني" : "")
        );
      },
    },

    rules: {
      goal: "إفلاس جميع الخصوم والبقاء آخر لاعب قادر على الدفع. الفائز هو آخر لاعب لم يُعلن إفلاسه، ويمكن في نهاية اللعبة ترتيب اللاعبين بحسب صافي الثروة.",
      facts: [["المال الابتدائي", "M1500 لكل لاعب"], ["راتب الانطلاق", "M200"], ["أجرة الخروج من السجن", "M50"]],
      components: [
        "رقعة من 40 مربعًا: شوارع، 4 سكك حديد، شركتا مرافق، ضرائب، فرص، صندوق المجتمع، سجن، وموقف مجاني.",
        "22 شارعًا قابلًا للشراء موزعة على 8 مجموعات لونية.",
        "نردان وقطع لاعبين ومال بنكي.",
        "بطاقات فرصة وبطاقات صندوق المجتمع وبطاقات الخروج من السجن.",
        "منازل وفنادق تُبنى على الشوارع بعد امتلاك المجموعة كاملة.",
      ],
      setup: [
        "يبدأ كل لاعب بـM1500، وتوضع جميع القطع على مربع الانطلاق.",
        "تُخلط بطاقات «فرصة» و«صندوق المجتمع» منفصلتين وتوضعان مقلوبتين.",
        "يُحدد اللاعب الأول بالاتفاق أو برمية نرد، ثم يتناوب اللاعبون باتجاه عقارب الساعة.",
      ],
      steps: [
        "<strong>ارمِ النرد:</strong> تحرّك بعدد النقاط. إذا مررت بمربع الانطلاق استلم M200. الرمية المزدوجة تمنحك رمية إضافية، لكن ثلاث رميات مزدوجة متتالية ترسلك إلى السجن.",
        "<strong>الشوارع:</strong> إذا وصلت إلى شارع غير مملوك يمكنك شراؤه بالسعر المكتوب. إذا كان مملوكًا لخصم فادفع الأجرة. الأجرة تتضاعف إذا كان المالك يملك المجموعة اللونية كاملة، وتزداد مع المنازل والفنادق.",
        "<strong>السكك والمرافق:</strong> أجرة السكة M25 للسكة الأولى، M50 للثانية، M100 للثالثة، وM200 للرابعة. أجرة المرافق = مجموع النرد × 4 إذا ملك لاعب مرفقًا واحدًا، و× 10 إذا ملك كليهما.",
        "<strong>البناء:</strong> بعد امتلاك مجموعة لونية كاملة يمكنك بناء منازل بالتساوي بين شوارع المجموعة، ثم فندق بدل أربعة منازل. البناء يتم من لوحة إدارة العقارات.",
        "<strong>فرصة وصندوق المجتمع:</strong> اسحب البطاقة العلوية ونفّذ تعليماتها فورًا. بطاقة الخروج من السجن تبقى معك حتى تستخدمها.",
        "<strong>السجن:</strong> عند دخولك السجن تتوقف عن الحركة. في دورك يمكنك دفع M50، أو استخدام بطاقة خروج، أو محاولة رمي المزدوج. بعد ثلاث محاولات فاشلة يجب أن تدفع الغرامة وتتحرك.",
        "<strong>الضرائب:</strong> ادفع المبلغ المكتوب على مربع الضريبة إلى البنك.",
        "<strong>الرهن والبيع:</strong> يمكنك رهن عقار مقابل نصف سعره، واستعادته مقابل 55% من السعر. لا يمكن رهن عقار عليه منازل.",
        "<strong>الإفلاس:</strong> إذا لم تستطع سداد ما عليك بعد بيع المنازل ورهن العقارات تُعلن مفلسًا وتنتقل أصولك إلى الدائن أو البنك.",
        "<strong>التبادل:</strong> يمكن للاعب الحالي تقديم عرض تبادل يشمل عقارًا أو أكثر ومالًا، ويوافق عليه اللاعب الآخر قبل التنفيذ.",
      ],
      winning: "يفوز آخر لاعب لم يُفلس. إذا انسحب لاعب أو أفلس، تُصفّى أصوله. في نهاية اللعبة يمكن الترتيب بصافي الثروة: المال + قيمة العقارات + قيمة المنازل.",
      notes: [
        "خيارات اللعبة: رأس مال M1000/M1500/M2500، غرامة سجن M50/M100، مزاد عند رفض الشراء (مفعّل افتراضيًا)، وجائزة موقف مجاني.",
        "عند رفض الشراء بالسعر الكامل يُطرح العقار في مزاد بين جميع اللاعبين النشطين، كما في القواعد الرسمية. يمكن تعطيل المزاد لخيار منزلي.",
        "البنك يبدأ بـ32 منزلًا و12 فندقًا. لا يمكن البناء إذا نفدت القطع، وتعود المنازل والفنادق إلى البنك عند البيع أو الإفلاس.",
        "عند ترقية أربعة منازل إلى فندق تعود المنازل الأربعة إلى البنك. وعند بيع فندق يجب توفر أربعة منازل في البنك لاستبداله بها.",
        "تُنفّذ صفقات التبادل بين اللاعبين على نفس الجهاز بموافقة الطرف الآخر، ويقرر الكمبيوتر قبول العرض أو رفضه تلقائيًا.",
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
        };
        window.__bgDebug = debugRef;
      }

      if (api && api.log) {
        api.log("افتُتحت مدينة مونوبولي — كل لاعب يملك <strong>" + money(E.state ? E.state.config.startMoney : 1500) + "</strong>.");
      }

      const instance = {
        netSnapshot() {
          return E.state ? BG.netCodec.encode(E.state) : null;
        },
        netLoad(data) {
          if (!data) return;
          const decoded = BG.netCodec.decode(data);
          if (V.resetTokens) V.resetTokens();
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
