/* ==========================================================================
   MONOPOLY / CITY LEDGER - presentation layer
   A physical board-room scene built from original vector art. The view owns
   every pixel, transition and dialog presentation; the rules stay in engine.js.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const FX = BG.fx;
  const AI = BG.ai;
  const D = window.MonoData;
  const A = window.MonoArt;
  const E = window.MonoEngine;
  const {
    GROUP_COLORS, GROUP_NAMES, GROUP_EN, MONEY_BILLS, PLAYER_COLORS,
    GO_SALARY, JAIL_CARD_VALUE, SPACES,
  } = D;
  const {
    ICON_ART, CITY_ART, tokenArt, houseArt, dieMarkup,
    groupColor, groupLabel, money,
  } = A;

  const MOBILE_LAYOUT = 1180;
  const ROOM_MEDIA = "(min-width: 900px) and (min-height: 561px) and (min-aspect-ratio: 5/4)";
  const MIN_BOARD = 190;

  let rootRef = null;
  let apiRef = null;
  let tokenPositions = new Map();
  let tokenTimers = [];
  let uiTimers = [];
  let fitBound = null;
  let fitObserver = null;
  let fitRaf = 0;
  let lastBoardSize = 0;
  let deedHoverEl = null;
  let deedHoverIdx = -1;
  let keydownBound = null;
  let afterRender = null;
  let cityNight = false;

  const S = () => E.state;
  const cur = () => E.cur();

  function root() {
    return rootRef;
  }

  function setAfterRender(fn) {
    afterRender = typeof fn === "function" ? fn : null;
  }

  function mount(rootEl, api) {
    rootRef = rootEl;
    apiRef = api;
    tokenPositions = new Map();
    lastBoardSize = 0;
    clearTokenTimers();
    clearUiTimers();
    if (fitBound) {
      window.removeEventListener("resize", fitBound);
      window.removeEventListener("orientationchange", fitBound);
    }
    fitBound = onViewportChange;
    window.addEventListener("resize", fitBound, { passive: true });
    window.addEventListener("orientationchange", fitBound, { passive: true });
    render();
  }

  function destroy() {
    if (fitBound) {
      window.removeEventListener("resize", fitBound);
      window.removeEventListener("orientationchange", fitBound);
      fitBound = null;
    }
    if (fitObserver) {
      fitObserver.disconnect();
      fitObserver = null;
    }
    if (fitRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(fitRaf);
    fitRaf = 0;
    if (keydownBound) {
      document.removeEventListener("keydown", keydownBound);
      keydownBound = null;
    }
    hideDeedHover();
    if (deedHoverEl && deedHoverEl.parentNode) deedHoverEl.parentNode.removeChild(deedHoverEl);
    deedHoverEl = null;
    clearTokenTimers();
    clearUiTimers();
    tokenPositions = new Map();
    rootRef = null;
    apiRef = null;
  }

  /* ------------------------------ shell ------------------------------ */

  function render() {
    const state = S();
    if (!rootRef || !state) return;
    settleScreenMotion();
    clearUiTimers();
    hideDeedHover();

    const wrap = document.createElement("div");
    wrap.className = "mono-layout";
    wrap.innerHTML =
      '<div class="mono-set">' +
      sideHTML(state) +
      '<section class="mono-board-wrap" aria-label="لوحة مونوبولي">' +
      hudHTML(state) +
      '<div class="mono-board-stage">' +
      '<div class="mono-board-frame">' +
      '<span class="mono-frame-plaque"><i></i><span>CITY LEDGER</span><b>MONOPOLY</b><span>STEAM EDITION</span><i></i></span>' +
      '<div class="mono-board-rim">' + drawBoard(state) + "</div>" +
      "</div>" +
      floatMenuHTML(state) +
      "</div>" +
      captionHTML(state) +
      "</section>" +
      desksSideHTML(state) +
      "</div>";

    rootRef.innerHTML = "";
    rootRef.appendChild(wrap);

    bindBoard(wrap);
    bindActions(wrap);
    bindPropertyChips(wrap);
    fitBoard(wrap);
    scheduleBoardFit(wrap);
    watchBoardFit(wrap);
    animateBoardTokens(wrap);
    bindDeedHover(wrap);

    const p = cur();
    if (apiRef && !state.over && p) apiRef.setStatus("دور " + AI.statusName(p), "live");
    if (afterRender) afterRender();
  }

  function sideHTML(state) {
    const p = cur();
    const phase = phaseLabel(state);
    return (
      '<aside class="mono-side" aria-label="أوامر اللعبة">' +
      '<section class="mpanel action-panel">' +
      '<div class="mpanel-head"><span class="mpanel-kicker">COMMAND DECK</span><h2>لوحة التحكم</h2><span class="mono-phase-chip">' + phase + "</span></div>" +
      '<div class="mono-roundline"><span>الجولة <b>' + state.round + "</b></span><i></i><span>الدور <b>" + state.turn + "</b></span><i></i><span>" + (p ? U.escape(p.name) : "-") + "</span></div>" +
      actionHTML(state) +
      '<div class="mono-tools">' +
      '<button class="mono-tool-btn" data-act="trade" ' + (E.canActNow() ? "" : "disabled") + ">" + toolIcon("trade") + "<span>تبادل</span></button>" +
      '<button class="mono-tool-btn" data-act="toggleManage">' + toolIcon("briefcase") + "<span>" + (state.showManage ? "إغلاق" : "عقاراتي") + "</span></button>" +
      '<button class="mono-tool-btn" data-act="overview">' + toolIcon("grid") + "<span>نظرة عامة</span></button>" +
      "</div>" +
      "</section>" +
      (state.showManage ? propertyManagerPanelHTML(state) : "") +
      financePanelHTML(state) +
      "</aside>"
    );
  }

  function hudHTML(state) {
    const local = E.localSeatIndex();
    return (
      '<div class="mono-hud">' +
      state.players
        .map((pl) => {
          const art = tokenArt(pl.index);
          const owned = E.ownedList(pl);
          const active = state.current === pl.index && !state.over;
          const isYou = local != null && local === pl.index;
          const sets = Object.keys(GROUP_NAMES).filter((group) => E.ownsGroup(pl, group)).length;
          return (
            '<span class="mmh-chip p' + (pl.index % 6) + (active ? " active" : "") + (pl.bankrupt ? " bankrupt" : "") + '" style="--p:' + (pl.color || PLAYER_COLORS[pl.index % 6]) + '">' +
            '<span class="mmh-token">' + art.svg + "</span>" +
            '<span class="mmh-copy"><b>' + U.escape(pl.name) + (isYou ? ' <em class="mono-you">أنت</em>' : "") + "</b><small>" +
            (pl.bankrupt ? "مفلس" : '<span class="mmh-cash">' + money(pl.money) + "</span><i>·</i><span>" + owned.length + " عقار</span><i>·</i><span>" + sets + " مجموعات</span>") +
            "</small></span>" +
            (active ? '<span class="mmh-turn">دورك</span>' : "") +
            "</span>"
          );
        })
        .join("") +
      "</div>"
    );
  }

  function desksSideHTML(state) {
    return (
      '<aside class="mono-desks-side" aria-label="مكاتب اللاعبين">' +
      '<div class="mono-desks">' + state.players.map(playerDeskHTML).join("") + "</div>" +
      bankPanelHTML(state) +
      "</aside>"
    );
  }

  function captionHTML(state) {
    const p = cur();
    return (
      '<div class="mono-board-caption">' +
      '<span><i class="caption-dot"></i>' + (state.over ? "انتهت الجولة" : "السوق مفتوح") + "</span>" +
      "<span>اضغط على أي عقار لعرض سنده · المسافة أو النرد للرمي</span>" +
      '<span>بنك المدينة: <b>' + (state.bank ? state.bank.houses : 0) + "</b> منزل · <b>" + (state.bank ? state.bank.hotels : 0) + "</b> فندق</span>" +
      (p ? '<span class="caption-turn">' + U.escape(p.name) + " · " + money(p.money) + "</span>" : "") +
      "</div>"
    );
  }

  function pageWrap(state) {
    return state ? "" : "";
  }

  /* ------------------------------ action deck ------------------------------ */

  function phaseLabel(state) {
    if (state.over) return "النهاية";
    if (state.phase === "auction") return "مزاد";
    if (state.phase === "buy") return "شراء";
    if (state.phase === "roll") return "رمي النرد";
    if (state.phase === "moving") return "تحرك";
    return "إنهاء الدور";
  }

  function actionHTML(state) {
    const p = cur();
    if (!p) return "";
    if (state.over) {
      const winner = state.winner != null ? state.players[state.winner] : null;
      return (
        '<div class="mono-action-card is-over">' +
        '<span class="mono-kicker">FINALE</span>' +
        "<h3>" + (winner ? "فاز " + U.escape(winner.name) : "انتهت اللعبة") + "</h3>" +
        "<p>أغلق الدفاتر: المدينة كلها تعرف اسم الفائز الآن.</p></div>"
      );
    }

    if (state.phase === "auction") {
      return (
        '<div class="mono-action-card is-waiting">' +
        '<span class="mono-kicker">LIVE AUCTION</span><h3>المزايدة جارية</h3>' +
        "<p>" + U.escape(state.notice || "انتظر قرار المزايدين.") + "</p></div>"
      );
    }

    if (!E.controlsSeat(state.current)) {
      const waiting = E.netMode() && E.localSeatIndex() === state.current;
      return (
        '<div class="mono-action-card is-waiting">' +
        '<span class="mono-kicker">' + (waiting ? "SYNC" : "WATCHING") + "</span>" +
        "<h3>" + U.escape(p.name) + "</h3>" +
        "<p>" + (AI.isCpu(p) ? "الخصم الآلي يفكر في خطوته التالية." : "دور لاعب آخر — تابع المدينة من هنا.") + "</p></div>"
      );
    }

    if (state.phase === "buy") {
      const space = SPACES[state.pendingBuy];
      if (!space) return "";
      const can = p.money >= space.price;
      const color = space.group ? groupColor(space.group) : groupColor(space.type);
      const rentText = space.type === "prop"
        ? money(space.rent[0]) + " إيجار"
        : space.type === "rail" ? "M25–M200" : "4× أو 10×";
      return (
        '<div class="mono-action-card is-buy" style="--group:' + color + '">' +
        '<span class="mono-kicker">TITLE DEED ON THE TABLE</span>' +
        "<h3>" + U.escape(space.name) + "</h3>" +
        '<p class="mono-action-sub">' + U.escape(space.en || "") + "</p>" +
        '<div class="mono-action-meta"><span>السعر <b>' + money(space.price) + "</b></span><span>الإيجار <b>" + rentText + "</b></span></div>" +
        '<div class="maction-row">' +
        '<button class="bg-btn primary" data-act="buy" ' + (can ? "" : "disabled") + ">اشترِ · " + money(space.price) + "</button>" +
        '<button class="bg-btn" data-act="skipBuy">' + (state.config && state.config.auction ? "إلى المزاد" : "تخطَّ") + "</button>" +
        "</div>" +
        (can ? "" : '<p class="mono-warn">ينقصك ' + money(space.price - p.money) + " — يمكنك البيع أو الرهن من عقاراتي.</p>") +
        "</div>"
      );
    }

    if (p.inJail && state.phase !== "over") {
      if (state.phase === "end" || state.phase === "moving") {
        return (
          '<div class="mono-action-card is-jail">' +
          '<span class="mono-kicker">BEHIND BARS</span>' +
          "<p>" + U.escape(state.notice || "أنت في السجن. أنهِ دورك للمحاولة مرة أخرى.") + "</p>" +
          '<div class="maction-row"><button class="bg-btn primary" data-act="endTurn">إنهاء الدور</button></div></div>'
        );
      }
      return (
        '<div class="mono-action-card is-jail">' +
        '<span class="mono-kicker">COUNTY JAIL · ' + Math.min(p.jailTurns + 1, 3) + " / 3</span>" +
        "<h3>محاولة الخروج</h3>" +
        '<div class="maction-row">' +
        '<button class="bg-btn primary" data-act="roll">ارمِ الزهر</button>' +
        '<button class="bg-btn" data-act="payJail" ' + (p.money < E.jailFine() ? "disabled" : "") + ">ادفع " + money(E.jailFine()) + "</button>" +
        (p.jailCards > 0 ? '<button class="bg-btn" data-act="useJailCard">بطاقة (' + p.jailCards + ")</button>" : "") +
        "</div></div>"
      );
    }

    if (state.phase === "roll" || state.phase === "moving") {
      return (
        '<div class="mono-action-card is-roll">' +
        '<span class="mono-kicker">' + (state.extraRoll ? "DOUBLE · ROLL AGAIN" : "YOUR MOVE") + "</span>" +
        '<h3>' + U.escape(p.name) + "، حان وقت الحركة</h3>" +
        '<button class="mono-roll-btn" data-act="roll">' + dieMarkup(1) + "<span>" + (state.extraRoll ? "زهر إضافي" : "ارمِ النرد") + "</span>" + dieMarkup(6) + "</button>" +
        '<p class="mono-hint">' + (state.extraRoll ? "رميت زهرًا مزدوجًا — لك دور إضافي." : "اضغط النرد أو المسافة لتحريك القطعة.") + "</p></div>"
      );
    }

    return (
      '<div class="mono-action-card is-end">' +
      '<span class="mono-kicker">END OF TURN</span>' +
      "<p>" + U.escape(state.notice || "راجع ممتلكاتك ثم سلّم الدور.") + "</p>" +
      (state.lastRent ? '<div class="mono-action-meta"><span>الإيجار الأخير <b>' + money(state.lastRent) + "</b></span></div>" : "") +
      '<div class="maction-row"><button class="bg-btn primary" data-act="endTurn">إنهاء الدور</button></div></div>'
    );
  }

  function propertyManagerPanelHTML(state) {
    const p = cur();
    if (!p) return "";
    const list = E.ownedList(p);
    const bank = state.bank || { houses: 0, hotels: 0 };
    const stock =
      '<div class="mono-bank-stock">' +
      "<span>" + houseArt("house") + " " + bank.houses + " منزل</span>" +
      "<span>" + houseArt("hotel") + " " + bank.hotels + " فندق</span>" +
      "<span>السيولة <b>" + money(p.money) + "</b></span></div>";
    if (!list.length) {
      return (
        '<section class="mpanel manage-panel"><div class="mpanel-head"><span class="mpanel-kicker">PORTFOLIO</span><h2>عقاراتي</h2><button type="button" class="mono-panel-close" data-act="toggleManage" aria-label="إغلاق">×</button></div>' +
        stock + '<p class="mono-empty-note">لا توجد عقارات بعد — اشترِ أول قطعة في المدينة.</p></section>'
      );
    }
    return (
      '<section class="mpanel manage-panel"><div class="mpanel-head"><span class="mpanel-kicker">PORTFOLIO</span><h2>عقاراتي</h2><button type="button" class="mono-panel-close" data-act="toggleManage" aria-label="إغلاق">×</button></div>' +
      stock +
      '<div class="mprop-list">' +
      list.map(({ idx, rec, space }) => {
        const color = space.group ? groupColor(space.group) : groupColor(space.type);
        const houseLabel = rec.houses === 5 ? "فندق" : rec.houses > 0 ? rec.houses + " منازل" : "أرض فضاء";
        const bankOk = rec.houses === 4 ? bank.hotels > 0 : bank.houses > 0;
        const canB = space.type === "prop" && E.canBuild(rec, idx) && p.money >= (space.house || 0) && bankOk;
        const group = space.group ? E.groupSpaces(space.group).map((g) => state.props[g.idx]).filter(Boolean) : [];
        const balanced = !group.length || rec.houses >= Math.max(...group.map((g) => g.houses || 0));
        const canS = rec.houses > 0 && balanced;
        const canM = !rec.mortgaged && rec.houses === 0 && !group.some((g) => (g.houses || 0) > 0);
        const canU = rec.mortgaged && p.money >= Math.ceil((space.price || 0) * 0.55);
        return (
          '<div class="mprop-row' + (rec.mortgaged ? " mortgaged" : "") + '" style="--group:' + color + '">' +
          '<span class="mprop-band"></span>' +
          '<div class="mprop-main"><strong>' + U.escape(space.short || space.name) + "</strong><small>" +
          (rec.houses > 0 ? houseArt(rec.houses === 5 ? "hotel" : "house") : "") + houseLabel +
          (rec.mortgaged ? " · مرهون" : "") + " · " + money(space.price || 0) + "</small></div>" +
          '<div class="mprop-actions">' +
          (canB ? '<button class="mini-btn good" data-build="' + idx + '" title="ابنِ">ابنِ</button>' : "") +
          (canS ? '<button class="mini-btn warn" data-sell="' + idx + '" title="بِع منزلًا">بِع</button>' : "") +
          (canM ? '<button class="mini-btn" data-mortgage="' + idx + '" title="ارتهن">رهن</button>' : "") +
          (canU ? '<button class="mini-btn good" data-unmortgage="' + idx + '" title="فك الرهن">فك</button>' : "") +
          "</div></div>"
        );
      }).join("") +
      "</div></section>"
    );
  }

  function financePanelHTML(state) {
    const bank = state.bank || { houses: 0, hotels: 0 };
    return (
      '<section class="mpanel finance-panel">' +
      '<div class="mpanel-head"><span class="mpanel-kicker">CITY BANK</span><h2>دفتر المدينة</h2><span class="mono-bank-mark">M</span></div>' +
      '<div class="finance-grid">' +
      '<div><span>منازل</span><b>' + bank.houses + "</b></div>" +
      '<div><span>فنادق</span><b>' + bank.hotels + "</b></div>" +
      '<div><span>المجموعات</span><b>' + (cur() ? Object.keys(GROUP_NAMES).filter((group) => E.ownsGroup(cur(), group)).length : 0) + " / 8</b></div>" +
      (state.config && state.config.freeParking ? '<div><span>الموقف المجاني</span><b>' + money(state.pot || 0) + "</b></div>" : "") +
      "</div>" +
      '<div class="mono-legend">' +
      Object.keys(GROUP_NAMES).map((g) => '<span><i style="background:' + GROUP_COLORS[g] + '"></i>' + GROUP_NAMES[g] + "</span>").join("") +
      '<span><i style="background:' + GROUP_COLORS.rail + '"></i>سكك</span><span><i style="background:' + GROUP_COLORS.utility + '"></i>مرافق</span>' +
      "</div>" +
      '<p class="muted-note">مرّر على أي عقار لرؤية السند. أمر البناء متاح فقط عند امتلاك المجموعة كاملة.</p>' +
      "</section>"
    );
  }

  /* ------------------------------ player desks ------------------------------ */

  function banknoteFanHTML() {
    return MONEY_BILLS.map((value, i) => {
      const rot = ((i - (MONEY_BILLS.length - 1) / 2) * 4.6).toFixed(1);
      return '<span class="mdesk-bill b' + value + '" style="--i:' + i + ";--rot:" + rot + 'deg" aria-hidden="true"><b>' + value + "</b></span>";
    }).join("");
  }

  function miniDeedHTML(item) {
    const { idx, rec, space } = item;
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    const label = space.short || space.name;
    const badge = rec.houses === 5 ? "★" : rec.houses > 0 ? String(rec.houses) : rec.mortgaged ? "R" : "";
    return (
      '<button type="button" class="mdesk-deed" data-prop="' + idx + '" style="--group:' + color + '" title="' + U.escape(space.name) + '">' +
      '<i class="mdesk-deed-band"></i><span>' + U.escape(label) + "</span>" + (badge ? "<b>" + badge + "</b>" : "") + "</button>"
    );
  }

  function playerDeskHTML(pl) {
    const local = E.localSeatIndex();
    const isYou = local != null && local === pl.index;
    const active = S().current === pl.index && !S().over;
    const owned = E.ownedList(pl);
    const art = tokenArt(pl.index);
    const color = pl.color || PLAYER_COLORS[pl.index % 6];
    const shown = owned.slice(0, 3);
    const extra = owned.length - shown.length;
    return (
      '<article class="mono-desk p' + (pl.index % 6) + (active ? " is-active" : "") + (isYou ? " is-you" : "") + (pl.bankrupt ? " is-bankrupt" : "") + '" style="--p:' + color + '">' +
      '<header class="mdesk-head">' +
      '<span class="mdesk-avatar" title="' + U.escape(art.name) + '">' + art.svg + "<b>" + (pl.index + 1) + "</b></span>" +
      '<div class="mdesk-id"><strong>' + U.escape(pl.name) + (isYou ? ' <em class="mono-you">أنت</em>' : "") + "</strong><small>" +
      (pl.bankrupt ? "خارج اللعبة" : "صافي الثروة " + money(E.netWorth(pl))) + "</small></div>" +
      (active ? '<span class="mdesk-turn">دوره</span>' : "") +
      "</header>" +
      '<div class="mdesk-cash"><span>النقد</span><b>' + money(pl.money) + "</b></div>" +
      '<div class="mdesk-bills">' + banknoteFanHTML() + "</div>" +
      '<div class="mdesk-deeds">' +
      (shown.length ? shown.map(miniDeedHTML).join("") : '<span class="mdesk-nodeed">لا ملكيات بعد</span>') +
      (extra > 0 ? '<span class="mdesk-more">+' + extra + "</span>" : "") +
      (pl.inJail ? '<span class="mdesk-flag">سجن</span>' : "") +
      (pl.jailCards ? '<span class="mdesk-flag is-card">بطاقة ×' + pl.jailCards + "</span>" : "") +
      "</div></article>"
    );
  }

  function bankPanelHTML(state) {
    const bank = state.bank || { houses: 0, hotels: 0 };
    const alive = E.activePlayers().length;
    return (
      '<section class="mpanel desk-bank-panel">' +
      '<div class="mpanel-head"><span class="mpanel-kicker">BANK RESERVE</span><h2>بنك المدينة</h2><span class="mono-live-dot"></span></div>' +
      '<div class="desk-bank-rows">' +
      '<span><i class="res-icon house">' + houseArt("house") + "</i>منازل متاحة<b>" + bank.houses + " / 32</b></span>" +
      '<span><i class="res-icon hotel">' + houseArt("hotel") + "</i>فنادق متاحة<b>" + bank.hotels + " / 12</b></span>" +
      '<span><i class="res-icon coin">M</i>لاعبون نشطون<b>' + alive + " / " + state.players.length + "</b></span>" +
      "</div>" +
      '<p class="muted-note">' + (state.config && state.config.freeParking ? "الموقف المجاني يجمع " + money(state.pot || 0) + " حتى الآن." : "أموال الغرامات تعود إلى البنك ما لم يتم تفعيل الموقف المجاني.") + "</p>" +
      "</section>"
    );
  }

  /* ------------------------------ board ------------------------------ */

  function posToRC(i) {
    if (i === 0) return [11, 11];
    if (i <= 9) return [11, 11 - i];
    if (i === 10) return [11, 1];
    if (i <= 19) return [21 - i, 1];
    if (i === 20) return [1, 1];
    if (i <= 29) return [1, i - 19];
    if (i === 30) return [1, 11];
    return [i - 29, 11];
  }

  function edgeClass(i) {
    if ([0, 10, 20, 30].includes(i)) return "corner";
    if (i < 10) return "bottom";
    if (i < 20) return "left";
    if (i < 30) return "top";
    return "right";
  }

  function drawBoard(state) {
    const activePlayer = state.players[state.current];
    let cells = "";
    SPACES.forEach((space, i) => {
      const [row, col] = posToRC(i);
      const edge = edgeClass(i);
      const rec = state.props[i];
      const owner = rec && rec.owner != null ? state.players[rec.owner] : null;
      const isCurrent = !!(activePlayer && !activePlayer.bankrupt && activePlayer.pos === i);
      const color = space.group ? groupColor(space.group) : groupColor(space.type);
      const classes = "mcell " + edge + (owner ? " owned" : "") + (rec && rec.mortgaged ? " mortgaged" : "") + (space.type === "prop" ? " property" : " special") + (isCurrent ? " is-current" : "");
      const icon = space.type === "rail" ? ICON_ART.rail : space.type === "utility" ? (space.en && /water/i.test(space.en) ? ICON_ART.water : ICON_ART.utility) : ICON_ART[space.type] || "";
      let inner = "";
      if (space.group) inner += '<span class="mcolor" style="--group:' + color + '"></span>';
      if (owner) {
        inner += '<span class="mowner" style="--owner-color:' + (owner.color || PLAYER_COLORS[owner.index % 6]) + '"><i></i>' + U.escape(owner.name.slice(0, 2)) + "</span>";
      }
      if (edge === "corner") {
        inner += '<span class="mcorner-glow"></span><span class="micon mcorner-icon">' + icon + "</span>";
      } else if (icon) {
        inner += '<span class="micon">' + icon + "</span>";
      }
      inner += '<span class="mname">' + U.escape(space.short || space.name) + "</span>";
      if (edge === "corner" && space.en) inner += '<span class="men">' + U.escape(space.en) + "</span>";
      else if (space.en && (edge === "top" || edge === "bottom")) inner += '<span class="men is-small">' + U.escape(space.en) + "</span>";
      if (space.price) inner += '<span class="mprice">' + money(space.price) + "</span>";
      if (rec && rec.houses > 0) {
        if (rec.houses === 5) {
          inner += '<span class="mhouses is-hotel">' + houseArt("hotel") + '<b class="mhouse-count">★</b></span>';
        } else {
          inner += '<span class="mhouses">' + Array.from({ length: rec.houses }, () => houseArt("house")).join("") + '<b class="mhouse-count">' + rec.houses + "</b></span>";
        }
      }
      if (rec && rec.mortgaged) inner += '<span class="mmortgage">مرهون</span>';
      const tokens = state.players
        .map((p) => {
          if (p.bankrupt || p.pos !== i) return "";
          const art = tokenArt(p.index);
          return '<span class="mtoken p' + (p.index % 6) + (state.current === p.index ? " active" : "") + (p.inJail && i === 10 ? " jailed" : "") + '" data-fx-piece="mp-' + p.index + '" data-fx-enter="pop" aria-label="' + U.escape(p.name) + " - " + U.escape(art.name) + '" style="--profile-color:' + (p.color || PLAYER_COLORS[p.index % 6]) + '">' +
            '<span class="mtoken-art">' + art.svg + '</span><b class="mtoken-num">' + (p.index + 1) + "</b></span>";
        })
        .join("");
      if (tokens) inner += '<span class="mtokens">' + tokens + "</span>";
      cells +=
        '<div class="' + classes + '" data-space="' + i + '" data-edge="' + edge + '" role="gridcell" style="grid-row:' + row + ";grid-column:" + col + ";--group:" + color + '" title="' + U.escape(space.name) + (space.price ? " · " + money(space.price) : "") + (owner ? " · " + U.escape(owner.name) : "") + '">' +
        inner + "</div>";
    });

    return '<div class="mono-board" role="grid" aria-label="لوحة مونوبولي">' + cells + centerHTML(state) + "</div>";
  }

  function centerHTML(state) {
    const p = cur();
    const pot = Number(state.pot) || 0;
    const hour = new Date().getHours();
    cityNight = hour >= 18 || hour < 7;
    const isRollPhase = state.phase === "roll" && p && !AI.isCpu(p) && E.canActNow();
    const diceSum = state.dice ? state.dice[0] + state.dice[1] : 0;
    const completeSets = p ? Object.keys(GROUP_NAMES).filter((group) => E.ownsGroup(p, group)).length : 0;
    const art = p ? tokenArt(p.index) : null;
    const card = state.lastCard;
    const cardHTML = card
      ? '<div class="mcard is-drawn"><button type="button" class="mcard-close" data-act="dismissCard" aria-label="إغلاق البطاقة">×</button><span>' + U.escape(card.deck) + "</span><strong>" + U.escape(card.title) + "</strong><small>" + U.escape(card.text) + "</small></div>"
      : '<div class="mcard is-empty"><span>مدينة مونوبولي</span><strong>كل شارع له قصة</strong><small>امتلك المجموعات، ابنِ الأبراج، واجعل الخصوم يدفعون الإيجار.</small></div>';
    return (
      '<div class="mcenter" data-period="' + (cityNight ? "night" : "day") + '">' +
      '<div class="mcity" aria-hidden="true">' + CITY_ART + "</div>" +
      '<div class="mcity-glow"></div>' +
      '<div class="mcity-vignette"></div>' +
      '<div class="mcenter-content">' +
      '<div class="mcenter-brand"><span class="mcenter-star">★</span><div class="mlogo">MONOPOLY<span>CITY LEDGER · STEAM EDITION</span></div><span class="mcenter-star">★</span></div>' +
      (p ? '<div class="mturn">' + (art ? '<span class="mturn-token">' + art.svg + "</span>" : "") + '<span class="mturn-copy"><small>الدور الحالي</small><b>' + U.escape(p.name) + '</b></span><strong class="mturn-cash">' + money(p.money) + "</strong></div>" : "") +
      '<div class="mdice-block">' +
      '<div class="mdice' + (isRollPhase ? " mdice-action" : "") + '"' + (isRollPhase ? ' data-act="roll" role="button" tabindex="0" aria-label="ارمِ النرد" title="ارمِ النرد"' : "") + ">" +
      (state.dice ? dieMarkup(state.dice[0]) + dieMarkup(state.dice[1]) : dieMarkup(5) + dieMarkup(2)) +
      (state.dice ? '<span class="mdice-sum"><small>المجموع</small><b>' + diceSum + "</b></span>" : '<span class="mdice-empty">' + (isRollPhase ? "ارمِ النرد" : "نرد المدينة") + "</span>") +
      "</div>" +
      (isRollPhase ? '<div class="mdice-hints" aria-hidden="true"><span><kbd>↵</kbd> ارمِ</span><span><kbd>M</kbd> عقاراتي</span><span><kbd>R</kbd> سند</span></div>' : "") +
      "</div>" +
      '<div class="mnotice">' + U.escape(state.notice || "") + "</div>" +
      cardHTML +
      '<div class="mcenter-foot"><span>المجموعات <b>' + completeSets + " / 8</b></span>" +
      '<span>البنك <b>' + (state.bank ? state.bank.houses : 0) + "</b> منزل · <b>" + (state.bank ? state.bank.hotels : 0) + "</b> فندق</span>" +
      (state.config && state.config.freeParking ? "<span>الموقف <b>" + money(pot) + "</b></span>" : "") +
      "</div>" +
      "</div>" +
      '<div class="mdeck mdeck-chance" aria-hidden="true"><span>CHANCE</span><b>?</b></div>' +
      '<div class="mdeck mdeck-chest" aria-hidden="true"><span>COMMUNITY</span><b>▣</b></div>' +
      "</div>"
    );
  }

  /* ------------------------------ tools / float menu ------------------------------ */

  function toolIcon(kind) {
    const icons = {
      trade: '<path d="M4 8h13m0 0-3-3m3 3-3 3M20 16H7m0 0 3-3m-3 3 3 3"/>',
      briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18M10 12v2h4v-2"/>',
      grid: '<rect x="3" y="3" width="7" height="7" rx="1.2"/><rect x="14" y="3" width="7" height="7" rx="1.2"/><rect x="3" y="14" width="7" height="7" rx="1.2"/><rect x="14" y="14" width="7" height="7" rx="1.2"/>',
      buy: '<path d="M4 6h2l2.2 9.2A2 2 0 0 0 10.2 17h7.9a2 2 0 0 0 1.9-1.4L22 8H7"/><circle cx="10.5" cy="20" r="1.2"/><circle cx="18.5" cy="20" r="1.2"/>',
      gavel: '<path d="m5 19 7-7M13 5l6 6M9 9l4-4 6 6-4 4zM4 20h6"/>',
      eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/>',
    };
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (icons[kind] || "") + "</svg>";
  }

  function floatMenuHTML(state) {
    if (!state || state.over || state.phase !== "buy" || !E.controlsSeat(state.current)) return "";
    const idx = state.pendingBuy;
    const space = SPACES[idx];
    if (!space || space.price == null) return "";
    const rec = state.props[idx];
    if (rec && rec.owner != null) return "";
    const p = cur();
    const can = !!p && p.money >= space.price;
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    return (
      '<div class="mono-float-menu" role="toolbar" aria-label="خيارات العقار" style="--group:' + color + '">' +
      '<div class="mf-head"><span>PROPERTY</span><strong>' + U.escape(space.short || space.name) + "</strong><small>" + money(space.price) + "</small></div>" +
      '<button type="button" class="mf-btn is-primary" data-act="buy" ' + (can ? "" : "disabled") + ">" + toolIcon("buy") + "<span>اشترِ</span><b>" + money(space.price) + "</b></button>" +
      '<button type="button" class="mf-btn" data-act="skipBuy">' + toolIcon("gavel") + "<span>" + (state.config && state.config.auction ? "مزاد" : "تخطَّ") + "</span><b>›</b></button>" +
      '<button type="button" class="mf-btn" data-act="toggleManage">' + toolIcon("briefcase") + "<span>عقاراتي</span><b>›</b></button>" +
      '<button type="button" class="mf-btn" data-act="overview">' + toolIcon("grid") + "<span>نظرة عامة</span><b>›</b></button>" +
      '<button type="button" class="mf-btn" data-act="explore">' + toolIcon("eye") + "<span>استكشف</span><kbd>R</kbd></button>" +
      "</div>"
    );
  }

  /* ------------------------------ event wiring ------------------------------ */

  function bindBoard(wrap) {
    wrap.addEventListener("click", (event) => {
      const cell = event.target.closest(".mcell");
      if (!cell) return;
      const idx = Number(cell.dataset.space);
      if (!Number.isInteger(idx)) return;
      hideDeedHover();
      event.stopPropagation();
      event.preventDefault();
      E.showPropertyDetails(idx);
    }, true);
  }

  function bindActions(wrap) {
    wrap.querySelectorAll("[data-act]").forEach((btn) => {
      btn.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const state = S();
        if (!state) return;
        hideDeedHover();
        const act = btn.dataset.act;
        if (act === "toggleManage") { state.showManage = !state.showManage; render(); return; }
        if (act === "dismissCard") { state.lastCard = null; render(); return; }
        if (act === "overview") { showBoardOverview(); return; }
        if (act === "explore") {
          const idx = state.phase === "buy" && state.pendingBuy != null ? state.pendingBuy : (cur() ? cur().pos : null);
          if (idx != null) E.showPropertyDetails(idx);
          return;
        }
        if (!E.canActNow()) return;
        if (act === "roll") E.onRoll();
        else if (act === "endTurn") E.endTurn();
        else if (act === "buy") E.buyProperty();
        else if (act === "skipBuy") E.skipBuy();
        else if (act === "payJail") E.payJail();
        else if (act === "useJailCard") E.useJailCard();
        else if (act === "trade") E.openTrade();
      });
    });

    const dicePad = wrap.querySelector(".mdice-action");
    if (dicePad) {
      const stopShake = () => dicePad.classList.remove("is-shaking");
      dicePad.addEventListener("pointerdown", () => dicePad.classList.add("is-shaking"));
      dicePad.addEventListener("pointerup", stopShake);
      dicePad.addEventListener("pointercancel", stopShake);
      dicePad.addEventListener("pointerleave", stopShake);
      dicePad.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (E.canActNow()) E.onRoll();
      });
    }

    if (!keydownBound) {
      keydownBound = (event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
        const tag = (event.target && event.target.tagName) || "";
        if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag)) return;
        const key = String(event.key || "").toLowerCase();
        if (key === "escape") hideDeedHover();
        if (!E.canActNow()) return;
        if (key === " " || key === "enter") {
          event.preventDefault();
          E.onRoll();
        } else if (key === "m") {
          event.preventDefault();
          const state = S();
          if (state) { state.showManage = !state.showManage; render(); }
        } else if (key === "r" || key === "e") {
          event.preventDefault();
          const state = S();
          const idx = state && state.pendingBuy != null ? state.pendingBuy : (cur() ? cur().pos : null);
          if (idx != null) E.showPropertyDetails(idx);
        } else if (key === "t") {
          event.preventDefault();
          E.openTrade();
        }
      };
      document.addEventListener("keydown", keydownBound);
    }
  }

  function bindPropertyChips(wrap) {
    wrap.querySelectorAll("[data-prop]").forEach((chip) => {
      chip.addEventListener("click", (event) => {
        event.stopPropagation();
        E.showPropertyDetails(Number(chip.dataset.prop));
      });
    });
    wrap.querySelectorAll("[data-build]").forEach((btn) => btn.addEventListener("click", () => { if (E.canActNow()) E.buildHouse(Number(btn.dataset.build)); }));
    wrap.querySelectorAll("[data-sell]").forEach((btn) => btn.addEventListener("click", () => { if (E.canActNow()) E.sellHouse(Number(btn.dataset.sell)); }));
    wrap.querySelectorAll("[data-mortgage]").forEach((btn) => btn.addEventListener("click", () => { if (E.canActNow()) E.mortgage(Number(btn.dataset.mortgage)); }));
    wrap.querySelectorAll("[data-unmortgage]").forEach((btn) => btn.addEventListener("click", () => { if (E.canActNow()) E.unmortgage(Number(btn.dataset.unmortgage)); }));
  }

  /* ------------------------------ deed hover card ------------------------------ */

  function deedPreviewHTML(idx) {
    const space = SPACES[idx];
    if (!space || space.price == null) return "";
    const state = S();
    const rec = state.props[idx] || { owner: null, houses: 0, mortgaged: false };
    const owner = rec.owner != null ? state.players[rec.owner] : null;
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    const rents = [];
    if (space.type === "prop") {
      rents.push(["الإيجار الأساسي", space.rent[0], rec.houses === 0]);
      for (let i = 1; i <= 4; i++) rents.push([i === 1 ? "منزل واحد" : i + " منازل", space.rent[i], rec.houses === i]);
      rents.push(["فندق", space.rent[5], rec.houses === 5]);
    } else if (space.type === "rail") {
      [1, 2, 3, 4].forEach((n) => rents.push([n + " خطوط", [0, 25, 50, 100, 200][n], owner && E.countType(owner, "rail") === n]));
    } else {
      rents.push(["مرافق واحدة", "4 × النرد", owner && E.countType(owner, "utility") === 1]);
      rents.push(["مرافقان", "10 × النرد", owner && E.countType(owner, "utility") >= 2]);
    }
    return (
      '<article class="mono-deed mono-deed-hover" style="--deed-color:' + color + '">' +
      '<div class="mono-deed-top"><span>TITLE DEED</span><span>' + (GROUP_EN[space.group] || (space.type === "rail" ? "RAILROAD" : "UTILITY")) + "</span></div>" +
      '<div class="mono-deed-band"><span>' + (space.group ? groupLabel(space.group) : space.type === "rail" ? "خط سكة" : "مرافق") + "</span></div>" +
      "<h2>" + U.escape(space.short || space.name) + "</h2>" +
      '<p class="mono-deed-en">' + U.escape(space.en || "") + "</p>" +
      '<div class="mono-deed-price">سعر الشراء <strong>' + money(space.price || 0) + "</strong></div>" +
      '<table class="mono-deed-rents"><tbody>' +
      rents.map(([label, value, active]) => '<tr class="' + (active ? "is-active" : "") + '"><th scope="row">' + label + '</th><td>' + (typeof value === "number" ? money(value) : value) + "</td></tr>").join("") +
      "</tbody></table>" +
      '<div class="mono-deed-meta">' +
      (space.house ? "<div><span>منزل / فندق</span><strong>" + money(space.house) + "</strong></div>" : "") +
      "<div><span>قيمة الرهن</span><strong>" + money(Math.floor((space.price || 0) / 2)) + "</strong></div>" +
      "<div><span>فك الرهن</span><strong>" + money(Math.ceil((space.price || 0) * 0.55)) + "</strong></div>" +
      "</div>" +
      '<div class="mono-deed-owner">' +
      (owner
        ? '<span class="mono-owner-dot p' + (owner.index % 6) + '"></span><span>المالك: <strong>' + U.escape(owner.name) + "</strong></span>"
        : '<span class="mono-owner-dot bank"></span><span>المالك: <strong>البنك</strong></span>') +
      (rec.mortgaged ? '<em class="mono-badge warn">مرهون</em>' : "") +
      (rec.houses ? '<em class="mono-badge">' + (rec.houses === 5 ? "فندق" : rec.houses + " منازل") + "</em>" : "") +
      "</div></article>"
    );
  }

  function hideDeedHover() {
    deedHoverIdx = -1;
    if (!deedHoverEl) return;
    deedHoverEl.classList.remove("is-open");
    deedHoverEl.innerHTML = "";
  }

  function placeDeedHover(cell) {
    if (!deedHoverEl) return;
    const rect = cell.getBoundingClientRect();
    const width = deedHoverEl.offsetWidth || 252;
    const height = deedHoverEl.offsetHeight || 336;
    let left = rect.right + 12;
    if (left + width > window.innerWidth - 8) left = rect.left - width - 12;
    if (left < 8) left = 8;
    let top = rect.top + rect.height / 2 - height / 2;
    top = Math.max(54, Math.min(top, window.innerHeight - height - 8));
    deedHoverEl.style.left = Math.round(left) + "px";
    deedHoverEl.style.top = Math.round(top) + "px";
  }

  function bindDeedHover(wrap) {
    if (!wrap || typeof window.matchMedia !== "function") return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (!deedHoverEl) {
      deedHoverEl = document.createElement("div");
      deedHoverEl.className = "mono-deed-hover-layer";
      deedHoverEl.setAttribute("aria-hidden", "true");
      document.body.appendChild(deedHoverEl);
    }
    hideDeedHover();
    const boardWrap = wrap.querySelector(".mono-board-wrap");
    if (!boardWrap) return;
    boardWrap.addEventListener("pointerover", (event) => {
      const cell = event.target.closest(".mcell");
      if (!cell || !boardWrap.contains(cell)) return;
      const idx = Number(cell.dataset.space);
      if (!Number.isInteger(idx) || idx === deedHoverIdx) return;
      if (!SPACES[idx] || SPACES[idx].price == null) { hideDeedHover(); return; }
      deedHoverIdx = idx;
      deedHoverEl.innerHTML = deedPreviewHTML(idx);
      deedHoverEl.classList.add("is-open");
      placeDeedHover(cell);
    });
    boardWrap.addEventListener("pointerout", (event) => {
      const cell = event.target.closest(".mcell");
      if (!cell) return;
      const next = event.relatedTarget && event.relatedTarget.closest ? event.relatedTarget.closest(".mcell") : null;
      if (next && boardWrap.contains(next)) return;
      hideDeedHover();
    });
    boardWrap.addEventListener("pointerleave", hideDeedHover);
  }

  /* ------------------------------ board overview ------------------------------ */

  function showBoardOverview() {
    const state = S();
    if (!state) return;
    hideDeedHover();
    const body = BG.el("div", { class: "mono-overview" });
    const groups = Object.keys(GROUP_NAMES).map((group) => ({ group, label: groupLabel(group), color: GROUP_COLORS[group], items: E.groupSpaces(group) }));
    groups.push({ group: "rail", label: "خطوط السكك", color: GROUP_COLORS.rail, items: SPACES.map((space, idx) => ({ space, idx })).filter(({ space }) => space.type === "rail") });
    groups.push({ group: "utility", label: "المرافق", color: GROUP_COLORS.utility, items: SPACES.map((space, idx) => ({ space, idx })).filter(({ space }) => space.type === "utility") });
    body.innerHTML =
      '<p class="mono-overview-hint">خريطة سريعة لكل مجموعات المدينة. المالك الحالي يظهر أسفل كل عقار.</p>' +
      '<div class="mono-overview-grid">' +
      groups.map(({ group, label, color, items }) => {
        const complete = state.players.some((pl) => !pl.bankrupt && E.ownsGroup(pl, group));
        return (
          '<section class="mov-group" style="--group:' + color + '">' +
          '<header><i></i><strong>' + label + "</strong>" + (complete ? "<em>مجموعة مكتملة</em>" : "") + "</header>" +
          '<div class="mov-items">' +
          items.map(({ idx, space }) => {
            const rec = state.props[idx] || { owner: null, houses: 0, mortgaged: false };
            const owner = rec.owner != null ? state.players[rec.owner] : null;
            return (
              '<button type="button" class="mov-item" data-prop="' + idx + '" style="--owner:' + (owner ? owner.color || PLAYER_COLORS[owner.index % 6] : "transparent") + '">' +
              '<span class="mov-name">' + U.escape(space.short || space.name) + "</span>" +
              '<span class="mov-owner">' + (owner ? U.escape(owner.name) : "البنك") + "</span>" +
              '<span class="mov-house">' + (rec.mortgaged ? "رهن" : rec.houses === 5 ? "فندق" : rec.houses ? rec.houses + " منازل" : "") + "</span>" +
              "</button>"
            );
          }).join("") +
          "</div></section>"
        );
      }).join("") +
      "</div>";
    body.addEventListener("click", (event) => {
      const item = event.target.closest("[data-prop]");
      if (!item) return;
      const idx = Number(item.dataset.prop);
      BG.closeDialogs();
      setTimeout(() => {
        if (S() && !S().over) E.showPropertyDetails(idx);
      }, 40);
    });
    BG.openDialog({ title: "نظرة عامة على المدينة", body, actions: [{ label: "إغلاق", value: "close" }] });
  }

  /* ------------------------------ sizing + fitting ------------------------------ */

  function settleScreenMotion() {
    if (!rootRef) return;
    const nodes = [rootRef, rootRef.closest(".game-stage"), rootRef.closest("#gameView")];
    nodes.forEach((node) => {
      if (!node || typeof node.getAnimations !== "function") return;
      node.getAnimations().forEach((anim) => {
        try {
          const timing = anim.effect && anim.effect.getComputedTiming ? anim.effect.getComputedTiming() : null;
          if (timing && timing.iterations === Infinity) return;
          anim.cancel();
        } catch (err) { /* noop */ }
      });
    });
  }

  function positionFloatMenu(wrap) {
    const menu = wrap && wrap.querySelector(".mono-float-menu");
    const stage = wrap && wrap.querySelector(".mono-board-stage");
    const board = wrap && wrap.querySelector(".mono-board");
    if (!menu || !stage || !board) return;
    const roomLayout = window.matchMedia(ROOM_MEDIA).matches;
    if (!roomLayout && window.innerWidth < MOBILE_LAYOUT) {
      menu.style.left = "";
      menu.style.top = "";
      return;
    }
    const gap = 12;
    const boardRect = board.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const side = wrap.querySelector(".mono-side");
    const sideRect = side ? side.getBoundingClientRect() : null;
    if (roomLayout && sideRect) {
      const menuW = menu.offsetWidth;
      const menuH = menu.offsetHeight;
      const absLeft = sideRect.right - menuW - 8;
      const absTop = Math.max(stageRect.top + 4, sideRect.bottom - menuH - 8);
      menu.style.left = Math.round(absLeft - stageRect.left) + "px";
      menu.style.top = Math.round(absTop - stageRect.top + menuH / 2) + "px";
      return;
    }
    let left = boardRect.left - stageRect.left - menu.offsetWidth - gap;
    if (left < 2) left = boardRect.right - stageRect.left + gap;
    const top = boardRect.top - stageRect.top + boardRect.height / 2;
    menu.style.left = Math.round(left) + "px";
    menu.style.top = Math.round(Math.max(menu.offsetHeight, top)) + "px";
  }

  function fitBoard(wrap) {
    const state = S();
    if (!wrap || !state) return;
    const boardWrap = wrap.querySelector(".mono-board-wrap");
    const board = boardWrap && boardWrap.querySelector(".mono-board");
    const hud = boardWrap && boardWrap.querySelector(".mono-hud");
    const caption = boardWrap && boardWrap.querySelector(".mono-board-caption");
    const side = wrap.querySelector(".mono-side");
    if (!boardWrap || !board) return;

    const toolbar = document.querySelector(".game-toolbar");
    const toolbarRect = toolbar ? toolbar.getBoundingClientRect() : null;
    const toolbarBottom = toolbarRect && toolbarRect.height > 0 ? toolbarRect.bottom + 4 : 4;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 800;
    const mobile = window.innerWidth < MOBILE_LAYOUT;
    const roomLayout = window.matchMedia(ROOM_MEDIA).matches;
    const hudH = hud && getComputedStyle(hud).display !== "none" ? hud.getBoundingClientRect().height + 6 : 0;
    const captionH = caption && getComputedStyle(caption).display !== "none" ? caption.getBoundingClientRect().height + 4 : 0;
    const frameChrome = 28;
    let availW;
    let availH;
    if (roomLayout) {
      const stage = boardWrap.querySelector(".mono-board-stage");
      const stageRect = stage ? stage.getBoundingClientRect() : null;
      availW = stageRect && stageRect.width > 0 ? stageRect.width : boardWrap.clientWidth;
      availH = stageRect && stageRect.height > 0 ? stageRect.height : boardWrap.clientHeight - hudH - captionH;
    } else {
      const sideH = side ? side.getBoundingClientRect().height : 0;
      const bottomReserve = mobile ? sideH + 8 : 10;
      const top = Math.max(toolbarBottom, 4);
      availW = boardWrap.clientWidth || viewportH;
      availH = viewportH - top - hudH - captionH - bottomReserve - 10;
    }
    const size = Math.floor(Math.max(MIN_BOARD, Math.min(availW, availH) - frameChrome));
    if (Math.abs(size - lastBoardSize) > 0) lastBoardSize = size;
    boardWrap.style.setProperty("--mono-board-size", size + "px");
    boardWrap.style.setProperty("--mono-board-fs", Math.max(6.1, Math.min(13.4, size * 0.0208)).toFixed(2) + "px");
    board.dataset.scale = size < 340 ? "xs" : size < 470 ? "sm" : size < 620 ? "md" : "lg";
    positionFloatMenu(wrap);
  }

  function scheduleBoardFit(wrap) {
    [40, 180].forEach((delay) => {
      uiTimers.push(setTimeout(() => {
        if (!rootRef || !S()) return;
        const live = wrap && wrap.isConnected ? wrap : rootRef.querySelector(".mono-layout");
        fitBoard(live);
      }, delay));
    });
    if (typeof requestAnimationFrame === "function") {
      if (fitRaf) cancelAnimationFrame(fitRaf);
      fitRaf = requestAnimationFrame(() => {
        fitRaf = requestAnimationFrame(() => {
          fitRaf = 0;
          if (!rootRef || !S()) return;
          const live = wrap && wrap.isConnected ? wrap : rootRef.querySelector(".mono-layout");
          fitBoard(live);
        });
      });
    }
  }

  function watchBoardFit(wrap) {
    if (typeof ResizeObserver !== "function" || !wrap) return;
    if (fitObserver) fitObserver.disconnect();
    fitObserver = new ResizeObserver(() => {
      if (!rootRef || !S()) return;
      const live = rootRef.querySelector(".mono-layout");
      if (live) fitBoard(live);
    });
    const boardWrap = wrap.querySelector(".mono-board-wrap");
    const side = wrap.querySelector(".mono-side");
    if (boardWrap) fitObserver.observe(boardWrap);
    if (side) fitObserver.observe(side);
  }

  function onViewportChange() {
    if (!rootRef || !S()) return;
    clearUiTimers();
    hideDeedHover();
    const wrap = rootRef.querySelector(".mono-layout");
    if (wrap) {
      fitBoard(wrap);
      scheduleBoardFit(wrap);
    }
  }

  /* ------------------------------ token choreography ------------------------------ */

  function resetTokens() {
    clearTokenTimers();
    tokenPositions = new Map();
  }

  function clearTokenTimers() {
    tokenTimers.forEach((id) => clearTimeout(id));
    tokenTimers = [];
  }

  function clearUiTimers() {
    uiTimers.forEach((id) => clearTimeout(id));
    uiTimers = [];
  }

  function tokenPath(from, to) {
    const forward = (to - from + 40) % 40;
    const backward = (from - to + 40) % 40;
    const path = [];
    if (!forward) return path;
    if (forward <= backward) for (let i = 1; i <= forward; i++) path.push((from + i) % 40);
    else for (let i = 1; i <= backward; i++) path.push((from - i + 40) % 40);
    return path;
  }

  function animateBoardTokens(wrap) {
    const state = S();
    const board = wrap.querySelector(".mono-board");
    if (!board || !state) return;
    clearTokenTimers();
    const rects = new Map();
    board.querySelectorAll(".mcell[data-space]").forEach((cell) => rects.set(Number(cell.dataset.space), cell.getBoundingClientRect()));
    const tokens = Array.from(wrap.querySelectorAll(".mtoken[data-fx-piece]"));
    if (!tokens.length) {
      tokenPositions = new Map();
      return;
    }
    const seen = new Set();
    const flashLanding = (index) => {
      const cell = board.querySelector('.mcell[data-space="' + index + '"]');
      if (!cell) return;
      cell.classList.remove("is-landing");
      void cell.offsetWidth;
      cell.classList.add("is-landing");
      tokenTimers.push(setTimeout(() => cell.classList.remove("is-landing"), 680));
    };
    tokens.forEach((token) => {
      const key = token.getAttribute("data-fx-piece") || "";
      const index = Number(key.slice(3));
      if (!Number.isFinite(index) || !state.players[index]) return;
      const player = state.players[index];
      seen.add(index);
      const previous = tokenPositions.get(index);
      tokenPositions.set(index, player.pos);
      if (!FX) return;
      if (previous === undefined) {
        FX.pop(token, { duration: 260 });
        flashLanding(player.pos);
        return;
      }
      if (previous === player.pos) return;
      if (player.inJail && player.pos === 10) {
        FX.pop(token, { duration: 320 });
        FX.sound("token");
        flashLanding(player.pos);
        return;
      }
      const path = tokenPath(previous, player.pos);
      const startRect = rects.get(previous);
      const finalRect = rects.get(player.pos);
      if (!path.length || !startRect || !finalRect) {
        FX.pop(token, { duration: 260 });
        flashLanding(player.pos);
        return;
      }
      const fx = finalRect.left + finalRect.width / 2;
      const fy = finalRect.top + finalRect.height / 2;
      const sx = startRect.left + startRect.width / 2 - fx;
      const sy = startRect.top + startRect.height / 2 - fy;
      const count = path.length;
      const stepMs = Math.max(48, Math.min(110, Math.round(920 / count)));
      const duration = stepMs * count;
      const frames = [{ offset: 0, transform: "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) scale(1)" }];
      let fromRect = startRect;
      for (let i = 0; i < count; i++) {
        const toRect = rects.get(path[i]);
        if (!toRect) continue;
        const ax = (fromRect.left + fromRect.width / 2 + toRect.left + toRect.width / 2) / 2 - fx;
        const ay = (fromRect.top + fromRect.height / 2 + toRect.top + toRect.height / 2) / 2 - fy - 11;
        const tx = toRect.left + toRect.width / 2 - fx;
        const ty = toRect.top + toRect.height / 2 - fy;
        frames.push({ offset: (i + 0.5) / count, transform: "translate(" + ax.toFixed(1) + "px," + ay.toFixed(1) + "px) rotate(" + (i % 2 ? -7 : 7) + "deg) scale(1.16)" });
        const last = i === count - 1;
        frames.push({ offset: last ? (i + 0.88) / count : (i + 1) / count, transform: "translate(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px) rotate(0deg) scale(" + (last ? "1.05,.94" : "1") + ")" });
        if (last) frames.push({ offset: 1, transform: "translate(" + tx.toFixed(1) + "px," + ty.toFixed(1) + "px) rotate(0deg) scale(1)" });
        fromRect = toRect;
      }
      token.classList.add("fx-piece-moving");
      const anim = FX.animate(token, frames, { duration, easing: "linear" });
      const done = () => token.classList.remove("fx-piece-moving");
      if (anim) anim.finished.then(done).catch(done);
      else done();
      FX.sound("move");
      const every = count > 7 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        if (i % every && i !== count - 1) continue;
        const when = Math.round(stepMs * (i + 0.9));
        tokenTimers.push(setTimeout(() => { if (FX) FX.sound("step"); }, when));
      }
      tokenTimers.push(setTimeout(() => {
        if (!FX) return;
        FX.sound("token");
        FX.pop(token, { duration: 220 });
        flashLanding(player.pos);
      }, duration + 16));
    });
    tokenPositions.forEach((_, key) => {
      if (!seen.has(key)) tokenPositions.delete(key);
    });
  }

  window.MonoView = {
    mount, render, destroy, root, setAfterRender, resetTokens,
    fitBoard, scheduleBoardFit, showBoardOverview,
    get deedHover() { return deedHoverEl; },
  };
})();
