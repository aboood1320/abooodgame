/* ==========================================================================
   MONOPOLY / CITY LEDGER - rules engine
   One authoritative, network-friendly state machine. The renderer talks to
   this module only through the public methods below; no DOM is built here.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const FX = BG.fx;
  const AI = BG.ai;
  const D = window.MonoData;
  const A = window.MonoArt;
  const {
    GROUP_COLORS, GROUP_NAMES, GROUP_EN, MONEY_BILLS, PLAYER_COLORS,
    DEFAULT_OPTIONS, BANK_HOUSES, BANK_HOTELS, GO_SALARY, JAIL_CARD_VALUE,
    SPACES, CHANCE, CHEST,
  } = D;
  const {
    TOKEN_ART, ICON_ART, CITY_ART, tokenArt, houseArt, dieMarkup,
    groupColor, groupLabel, money, moneySpan,
  } = A;

  let state = null;
  let apiRef = null;
  let rootRef = null;
  let aiRunner = null;
  let tokenPositions = new Map();
  let tokenTimers = [];
  let uiTimers = [];
  let fitBound = null;
  let fitObserver = null;
  let fitRaf = 0;
  let cpuBuildCount = 0;
  let deedHoverEl = null;
  let deedHoverIdx = -1;
  let cityNight = false;
  let keydownBound = null;

  const HOT_GROUPS = ["orange", "red", "yellow"];
  const JAIL_SPACE = 10;
  const GO_SPACE = 0;

  /* ------------------------------ lifecycle ------------------------------ */

  function init(root, api, options) {
    rootRef = root;
    apiRef = api;
    if (aiRunner) aiRunner.clear();
    aiRunner = AI.runner();
    if (cancelReveal) {
      try { cancelReveal(); } catch (err) { /* noop */ }
      cancelReveal = null;
    }
    clearRoll();
    cpuBuildCount = 0;
    const opts = Object.assign({}, DEFAULT_OPTIONS, (options || (api && api.options)) || {});
    const startMoney = [1000, 1500, 2500].indexOf(Number(opts.startMoney)) !== -1 ? Number(opts.startMoney) : 1500;
    const jailFine = Number(opts.jailFine) === 100 ? 100 : 50;
    const config = {
      startMoney,
      jailFine,
      auction: !!opts.auction,
      freeParking: !!opts.freeParking,
    };
    const players = (api.players || []).map((p, i) => ({
      index: i,
      name: p.name,
      type: p.type === "cpu" ? "cpu" : "human",
      level: AI.level(p.level),
      isCpu: AI.isCpu(p),
      profile: p.profile,
      avatar: p.avatar,
      profileColor: p.profileColor || "",
      color: p.profileColor || PLAYER_COLORS[i % PLAYER_COLORS.length],
      money: startMoney,
      pos: 0,
      inJail: false,
      jailTurns: 0,
      jailCards: 0,
      bankrupt: false,
    }));

    state = {
      players,
      props: {},
      config,
      bank: { houses: BANK_HOUSES, hotels: BANK_HOTELS },
      pot: 0,
      current: 0,
      phase: "roll",
      dice: null,
      doubles: 0,
      extraRoll: false,
      pendingBuy: null,
      pendingRent: 0,
      lastRent: 0,
      lastCard: null,
      notice: "مرحباً بك في مونوبولي. اضغط على النرد لبدء الدور.",
      over: false,
      winner: null,
      chanceDeck: U.shuffle(CHANCE.map((c) => c.id)),
      chestDeck: U.shuffle(CHEST.map((c) => c.id)),
      tradeOpen: false,
      showManage: false,
      round: 1,
      turn: 1,
      bankQueue: [],
    };

    if (apiRef) apiRef.log("بدأت اللعبة — كل لاعب يملك <strong>" + money(startMoney) + "</strong>.");
    return state;
  }

  function restore(saved) {
    if (!saved) return false;
    BG.closeDialogs({ keep: "[data-sync-keep]" });
    state = saved;
    state.tradeOpen = false;
    state.showManage = false;
    state.props = state.props || {};
    state.config = Object.assign({}, DEFAULT_OPTIONS, state.config || {});
    state.pot = Number(state.pot) || 0;
    state.pendingBuy = Number.isInteger(state.pendingBuy) ? state.pendingBuy : null;
    state.bankQueue = Array.isArray(state.bankQueue) ? state.bankQueue : [];
    state.round = Math.max(1, Number(state.round) || 1);
    state.turn = Math.max(1, Number(state.turn) || 1);
    state.lastRent = Number(state.lastRent) || 0;
    if (!Array.isArray(state.chanceDeck) || !state.chanceDeck.length) {
      state.chanceDeck = U.shuffle(CHANCE.map((c) => c.id));
    }
    if (!Array.isArray(state.chestDeck) || !state.chestDeck.length) {
      state.chestDeck = U.shuffle(CHEST.map((c) => c.id));
    }
    if (state.phase === "auction") {
      state.phase = state.pendingBuy == null ? "end" : "buy";
    }
    rebuildBankStock();
    state.players.forEach((player) => {
      player.bankrupt = !!player.bankrupt;
      player.inJail = !!player.inJail;
      player.jailTurns = Math.max(0, Number(player.jailTurns) || 0);
      player.jailCards = Math.max(0, Number(player.jailCards) || 0);
      player.money = Math.max(0, Number(player.money) || 0);
    });
    if (cancelReveal) {
      try { cancelReveal(); } catch (err) { /* noop */ }
      cancelReveal = null;
    }
    clearRoll();
    cpuBuildCount = 0;
    render();
    return true;
  }

  function destroy() {
    if (aiRunner) {
      aiRunner.clear();
      aiRunner = null;
    }
    if (cancelReveal) {
      try { cancelReveal(); } catch (err) { /* noop */ }
      cancelReveal = null;
    }
    clearRoll();
    state = null;
    apiRef = null;
    rootRef = null;
  }

  function render() {
    if (window.MonoView && typeof window.MonoView.render === "function") {
      window.MonoView.render();
    }
    syncCpu();
  }

  function resetCpuBuild() {
    cpuBuildCount = 0;
  }

  function netMode() {
    return !!(apiRef && apiRef.net && apiRef.net.enabled);
  }

  function isNetBoot() {
    return !!(apiRef && apiRef.net && apiRef.net.boot);
  }

  /** مقعد الجهاز المحلي: null في اللعب المحلي، أو رقم المقعد في الأونلاين. */
  function localSeatIndex() {
    if (!netMode() || !apiRef || !apiRef.net) return null;
    return Number.isInteger(apiRef.net.seat) ? apiRef.net.seat : -1;
  }

  /** هل يحق لهذا الجهاز التصرف باسم المقعد الحالي؟ */
  function controlsSeat(index) {
    if (!state || state.over) return false;
    const player = state.players[index];
    if (!player || player.bankrupt || AI.isCpu(player)) return false;
    const local = localSeatIndex();
    return local == null || local === index;
  }

  function canActNow() {
    return !!(state && !state.over && cur() && !cur().bankrupt && controlsSeat(state.current));
  }

  function cur() {
    return state.players[state.current];
  }

  function activePlayers() {
    return state.players.filter((p) => !p.bankrupt);
  }

  function ownerOf(idx) {
    const rec = state.props[idx];
    return rec && rec.owner != null ? state.players[rec.owner] : null;
  }

  function groupSpaces(group) {
    const list = [];
    SPACES.forEach((s, idx) => {
      if (s.group === group) list.push({ space: s, idx });
    });
    return list;
  }

  function ownsGroup(player, group) {
    const list = groupSpaces(group);
    return list.length > 0 && list.every(({ idx }) => state.props[idx] && state.props[idx].owner === player.index);
  }

  function countType(player, type) {
    return Object.entries(state.props).filter(([idx, rec]) => {
      const s = SPACES[Number(idx)];
      return s.type === type && rec.owner === player.index;
    }).length;
  }

  function netWorth(p) {
    let total = p.money;
    for (const [idx, rec] of Object.entries(state.props)) {
      if (!rec || rec.owner !== p.index) continue;
      const sp = SPACES[Number(idx)];
      if (!sp || sp.price == null) continue;
      total += rec.mortgaged ? Math.floor(sp.price / 2) : sp.price;
      if (rec.houses > 0) total += Math.min(5, rec.houses) * (sp.house || 0);
    }
    return total;
  }

  function ownedList(p) {
    return Object.entries(state.props)
      .filter(([, rec]) => rec.owner === p.index)
      .map(([idx, rec]) => ({ idx: Number(idx), rec, space: SPACES[Number(idx)] }))
      .sort((a, b) => a.idx - b.idx);
  }

  /** يعيد حساب مخزون البنك من القطع المبنية على الرقعة (للتحميل والحفظ). */
  function rebuildBankStock() {
    let houses = 0;
    let hotels = 0;
    Object.keys(state.props || {}).forEach((key) => {
      const rec = state.props[key];
      if (!rec || !rec.houses) return;
      if (rec.houses >= 5) hotels += 1;
      else houses += rec.houses;
    });
    state.bank = {
      houses: Math.max(0, BANK_HOUSES - houses),
      hotels: Math.max(0, BANK_HOTELS - hotels),
    };
  }

  /** يبيع مستوى بناء واحدًا ويعيد القطعة إلى البنك. يعيد false إذا نفدت القطع. */
  function sellBuilding(rec) {
    if (!rec || !state.bank) return false;
    if (rec.houses === 5) {
      if (state.bank.houses < 4) return false;
      state.bank.houses -= 4;
      state.bank.hotels += 1;
      rec.houses = 4;
      return true;
    }
    if (rec.houses > 0) {
      rec.houses -= 1;
      state.bank.houses += 1;
      return true;
    }
    return false;
  }

  /* ------------------------------ المال والإفلاس ------------------------------ */

  function addMoney(p, amount) {
    p.money += amount;
  }

  /** بيع البناء بالتساوي ثم رهن العقارات الفارغة. لا يبيع عقارًا نفسه أبدًا. */
  function liquidate(p, needed) {
    if (p.money >= needed) return true;
    if (!state.bank) rebuildBankStock();

    // 1) بيع المنازل والفنادق بالتساوي، من الأعلى بناءً أولًا.
    let guard = 0;
    while (p.money < needed && guard++ < 80) {
      const candidates = ownedList(p)
        .filter((item) => item.rec.houses > 0)
        .sort((a, b) => b.rec.houses - a.rec.houses || b.space.price - a.space.price);
      let sold = false;
      for (const item of candidates) {
        if (item.space.group) {
          const group = groupSpaces(item.space.group).map((g) => state.props[g.idx]).filter(Boolean);
          const max = Math.max(...group.map((g) => g.houses || 0));
          if (item.rec.houses < max) continue;
        }
        if (!sellBuilding(item.rec)) continue;
        p.money += Math.floor((item.space.house || 0) / 2);
        sold = true;
        apiRef.log("بيع <strong>" + U.escape(p.name) + "</strong> بناءً في " + U.escape(item.space.name) + " لتغطية الدين.", "warn");
        break;
      }
      if (!sold) break;
    }

    // 2) رهن العقارات التي لا تحمل بناءً. لا يُرهن عقار داخل مجموعة عليها بناء.
    if (p.money < needed) {
      const candidates = ownedList(p)
        .filter((item) => !item.rec.mortgaged && item.rec.houses === 0)
        .sort((a, b) => a.space.price - b.space.price);
      for (const item of candidates) {
        if (p.money >= needed) break;
        if (item.space.group) {
          const group = groupSpaces(item.space.group).map((g) => state.props[g.idx]).filter(Boolean);
          if (group.some((g) => (g.houses || 0) > 0)) continue;
        }
        item.rec.mortgaged = true;
        p.money += Math.floor(item.space.price / 2);
        apiRef.log("رهن <strong>" + U.escape(p.name) + "</strong> " + U.escape(item.space.name) + " مقابل " + money(Math.floor(item.space.price / 2)) + ".", "warn");
      }
    }
    return p.money >= needed;
  }

  function charge(p, amount, receiver, reason) {
    if (!p || amount <= 0) return true;
    const due = Math.max(0, Math.floor(Number(amount) || 0));
    if (p.money < due) liquidate(p, due);
    if (p.money < due) {
      state.pendingRent = due;
      bankrupt(p, receiver || null, reason);
      return false;
    }
    p.money -= due;
    if (p.money < 0) p.money = 0;
    if (receiver && receiver.index !== undefined && !receiver.bankrupt) {
      receiver.money += due;
    } else if (state.config && state.config.freeParking) {
      state.pot = (state.pot || 0) + due;
    }
    if (FX) FX.sound("coin");
    return true;
  }

  function bankrupt(p, creditor, reason) {
    if (!p || p.bankrupt) return;
    p.bankrupt = true;
    p.inJail = false;
    p.jailTurns = 0;
    state.extraRoll = false;
    const toPlayer = !!(creditor && !creditor.bankrupt && creditor.index !== p.index);
    let cash = p.money;
    p.money = 0;

    apiRef.log("<strong>" + U.escape(p.name) + "</strong> أعلن الإفلاس" + (reason ? " بسبب " + U.escape(reason) : "") + "!", "warn");
    if (toPlayer) {
      creditor.money += cash;
      apiRef.log("انتقل ما بحوزته من نقد <strong>" + money(cash) + "</strong> إلى <strong>" + U.escape(creditor.name) + "</strong>.");
    } else if (cash > 0 && state.config && state.config.freeParking) {
      state.pot = (state.pot || 0) + cash;
    }

    // بطاقات الخروج من السجن تنتقل إلى الدائن، أو تعود إلى البنك (الفرصة).
    if (p.jailCards > 0) {
      if (toPlayer) {
        creditor.jailCards = Math.max(0, Number(creditor.jailCards) || 0) + p.jailCards;
        apiRef.log("انتقلت بطاقة الخروج من السجن إلى <strong>" + U.escape(creditor.name) + "</strong>.");
      } else {
        if (!Array.isArray(state.chanceDeck)) state.chanceDeck = U.shuffle(CHANCE.map((c) => c.id));
        for (let i = 0; i < p.jailCards; i++) state.chanceDeck.push("jailFree");
      }
      p.jailCards = 0;
    }

    // تُعاد كل المباني إلى البنك قبل انتقال الملكية، ويُدفع ثمنها نقدًا للدائن.
    for (const item of ownedList(p)) {
      if (!item.rec.houses) continue;
      const refund = item.rec.houses === 5
        ? Math.floor((item.space.house || 0) / 2)
        : item.rec.houses * Math.floor((item.space.house || 0) / 2);
      if (state.bank) {
        if (item.rec.houses === 5) state.bank.hotels += 1;
        else state.bank.houses += item.rec.houses;
      }
      item.rec.houses = 0;
      if (toPlayer && refund > 0) {
        creditor.money += refund;
        apiRef.log("استلم <strong>" + U.escape(creditor.name) + "</strong> " + money(refund) + " قيمة مباني " + U.escape(item.space.name) + ".");
      }
    }

    for (const item of ownedList(p)) {
      if (toPlayer) {
        item.rec.owner = creditor.index;
        // رسم انتقال الرهن: 10% من قيمة الرهن، يُدفع للبنك إن أمكن.
        if (item.rec.mortgaged) {
          const fee = Math.ceil(Math.floor((item.space.price || 0) / 2) * 0.1);
          if (creditor.money >= fee) {
            creditor.money -= fee;
            apiRef.log("دفع <strong>" + U.escape(creditor.name) + "</strong> رسم رهن " + money(fee) + " للبنك.");
          } else {
            item.rec.owner = null;
            item.rec.mortgaged = false;
            if (!state.bankQueue) state.bankQueue = [];
            state.bankQueue.push(item.idx);
          }
        }
        apiRef.log("انتقل " + U.escape(item.space.name) + " إلى " + U.escape(creditor.name) + ".");
      } else {
        item.rec.owner = null;
        item.rec.mortgaged = false;
        if (!state.bankQueue) state.bankQueue = [];
        state.bankQueue.push(item.idx);
      }
    }

    checkGameOver();
    if (!state.over && p.index === state.current) {
      state.phase = "end";
      state.notice = "أفلس " + p.name + " — يُنهى دوره تلقائيًا.";
      setTimeout(() => {
        if (state && !state.over && state.current === p.index) endTurn();
      }, 850);
    }
  }

  function checkGameOver() {
    if (!state || state.over) return;
    const alive = activePlayers();
    if (alive.length > 1) return;
    state.over = true;
    state.phase = "over";
    const winner = alive[0] || null;
    state.winner = winner ? winner.index : null;
    const standings = state.players
      .slice()
      .sort((a, b) => (a.bankrupt === b.bankrupt ? netWorth(b) - netWorth(a) : a.bankrupt ? 1 : -1))
      .map((p) => ({ name: p.name, value: money(netWorth(p)) + (p.bankrupt ? " — مفلس" : "") }));
    apiRef.log("انتهت اللعبة" + (winner ? " بفوز <strong>" + U.escape(winner.name) + "</strong>!" : "."), "good");
    render();
    if (FX) FX.win();
    apiRef.gameOver({
      icon: "🎩",
      title: "انتهت مونوبولي",
      text: winner ? "آخر لاعب صامد في المدينة." : "انتهت اللعبة.",
      winner: winner ? winner.name : "",
      standings,
    });
  }

  /* ------------------------------ الحركة ------------------------------ */

  function passGo(p, amount) {
    const salary = amount == null ? GO_SALARY : amount;
    addMoney(p, salary);
    apiRef.log("استلم <strong>" + U.escape(p.name) + "</strong> راتب الانطلاق " + money(salary) + ".", "good");
    if (FX) FX.floatText(rootRef && rootRef.querySelector(".mrow.active"), "+" + money(salary), "good");
  }

  function moveTo(p, idx, collectGo) {
    const old = p.pos;
    let next = ((idx % 40) + 40) % 40;
    if (collectGo !== false && next < old) passGo(p);
    p.pos = next;
    return resolveLanding(p);
  }

  function moveBy(p, steps) {
    return moveTo(p, p.pos + steps, true);
  }

  function sendToJail(p, reason) {
    p.pos = 10;
    p.inJail = true;
    p.jailTurns = 0;
    state.extraRoll = false;
    state.doubles = 0;
    state.phase = "end";
    state.notice = "أنت في السجن. في دورك القادم يمكنك الدفع أو استخدام بطاقة أو رمي المزدوج.";
    apiRef.log("دخل <strong>" + U.escape(p.name) + "</strong> السجن" + (reason ? " — " + reason : "") + ".", "warn");
    if (FX) {
      FX.sound("error");
      FX.after(() => FX.shake(rootRef && rootRef.querySelector(".mono-board")), 55);
    }
  }

  function rentFor(space, rec, owner, diceSum) {
    if (!space || !rec || rec.owner == null || rec.mortgaged) return 0;
    if (space.type === "prop") {
      if (rec.houses > 0) return space.rent[Math.min(5, rec.houses)] || 0;
      return ownsGroup(owner, space.group) ? space.rent[0] * 2 : space.rent[0];
    }
    if (space.type === "rail") {
      const n = countType(owner, "rail");
      return [0, 25, 50, 100, 200][n] || 200;
    }
    if (space.type === "utility") {
      const n = countType(owner, "utility");
      return (Number(diceSum) || 7) * (n >= 2 ? 10 : 4);
    }
    return 0;
  }

  function offerPurchase(p, idx, note) {
    const space = SPACES[idx];
    state.pendingBuy = idx;
    state.phase = "buy";
    state.notice = note || ("يمكنك شراء " + space.name + " مقابل " + money(space.price) + ".");
    return "wait";
  }

  function resolveLanding(p) {
    if (!p || state.over) return "done";
    const idx = p.pos;
    const space = SPACES[idx];
    if (!space) return "done";
    state.pendingRent = 0;

    if (space.type === "go") {
      // الراتب يُمنح مرة واحدة في moveTo عند المرور أو الوصول.
      state.notice = "الانطلاق — استلمت راتبك.";
      return "done";
    }

    if (space.type === "free") {
      const pot = Number(state.pot) || 0;
      if (state.config && state.config.freeParking && pot > 0) {
        addMoney(p, pot);
        state.pot = 0;
        state.notice = "الموقف المجاني — استلمت الجائزة المتراكمة " + money(pot) + ".";
        apiRef.log("استلم <strong>" + U.escape(p.name) + "</strong> جائزة الموقف المجاني " + money(pot) + ".", "good");
        if (FX) FX.sound("coin");
      } else {
        state.notice = "الموقف المجاني — استراحة بلا رسوم.";
      }
      return "done";
    }

    if (space.type === "jail") {
      state.notice = "زيارة فقط للسجن — لا عقوبة.";
      return "done";
    }

    if (space.type === "gotojail") {
      sendToJail(p, "مربع اذهب إلى السجن");
      return "done";
    }

    if (space.type === "tax") {
      state.notice = "ضريبة " + money(space.amount) + ".";
      apiRef.log("دفع <strong>" + U.escape(p.name) + "</strong> ضريبة " + money(space.amount) + ".", "warn");
      charge(p, space.amount, null, "ضريبة");
      return "done";
    }

    if (space.type === "chance" || space.type === "chest") {
      return drawCard(p, space.type === "chance" ? "chance" : "chest");
    }

    if (space.type === "prop" || space.type === "rail" || space.type === "utility") {
      const rec = state.props[idx];
      if (!rec || rec.owner == null) return offerPurchase(p, idx);
      if (rec.owner === p.index) {
        state.notice = "وصلت إلى " + space.name + " — عقارك.";
        return "done";
      }
      if (rec.mortgaged) {
        state.notice = "وصلت إلى " + space.name + " المرهون — لا أجرة.";
        return "done";
      }
      const owner = state.players[rec.owner];
      const diceSum = state.dice ? state.dice[0] + state.dice[1] : 7;
      const rent = rentFor(space, rec, owner, diceSum);
      state.lastRent = rent;
      state.notice = "أجرة " + space.name + " لصالح " + owner.name + ": " + money(rent) + ".";
      apiRef.log("دفع <strong>" + U.escape(p.name) + "</strong> أجرة " + money(rent) + " إلى <strong>" + U.escape(owner.name) + "</strong>.", "warn");
      charge(p, rent, owner, "أجرة " + space.name);
      return "done";
    }

    return "done";
  }

  function drawCard(p, deckName) {
    const isChance = deckName === "chance";
    if (!Array.isArray(state.chanceDeck)) state.chanceDeck = U.shuffle(CHANCE.map((c) => c.id));
    if (!Array.isArray(state.chestDeck)) state.chestDeck = U.shuffle(CHEST.map((c) => c.id));
    const deck = isChance ? state.chanceDeck : state.chestDeck;
    if (!deck.length) deck.push(...U.shuffle((isChance ? CHANCE : CHEST).map((c) => c.id)));
    const id = deck.shift();
    if (id !== "jailFree") deck.push(id);

    const card = (isChance ? CHANCE : CHEST).find((c) => c.id === id) || (isChance ? CHANCE[0] : CHEST[0]);
    state.lastCard = { deck: isChance ? "فرصة" : "صندوق المجتمع", title: card.title, text: card.text, id: card.id };
    state.notice = card.title + " — " + card.text;
    apiRef.log("سحب <strong>" + U.escape(p.name) + "</strong> بطاقة " + state.lastCard.deck + ": <strong>" + U.escape(card.title) + "</strong>.", "accent");
    if (FX) {
      FX.sound("card");
      if (FX.revealCard && FX.motionEnabled()) {
        if (cancelReveal) cancelReveal();
        cancelReveal = FX.revealCard({
          kicker: state.lastCard.deck,
          title: card.title,
          text: card.text,
          tone: isChance ? "chance" : "chest",
          icon: isChance ? "❓" : "📦",
          to: () => rootRef && rootRef.querySelector(".mcard:not(.empty)"),
        });
      } else {
        FX.after(() => FX.deal(rootRef && rootRef.querySelector(".mcard:not(.empty)")), 55);
      }
    }

    switch (card.id) {
      case "go":
        return moveTo(p, 0, true);
      case "illinois":
        return moveTo(p, 24, true);
      case "stcharles":
        return moveTo(p, 11, true);
      case "nearestRail": {
        const rails = [5, 15, 25, 35];
        let target = rails.find((r) => r > p.pos);
        if (target == null) target = rails[0];
        if (target < p.pos) passGo(p);
        p.pos = target;
        const rec = state.props[target];
        if (!rec || rec.owner == null) {
          state.notice = "أقرب سكة حديد — " + SPACES[target].name + " متاحة للشراء.";
          return offerPurchase(p, target, "أقرب سكة حديد: يمكنك شراء " + SPACES[target].name + " مقابل " + money(SPACES[target].price) + ".");
        }
        if (rec.owner === p.index) {
          state.notice = "وصلت إلى سكة حديدك " + SPACES[target].name + ".";
          return "done";
        }
        if (rec.mortgaged) {
          state.notice = "أقرب سكة حديد مرهونة — لا أجرة.";
          return "done";
        }
        const railOwner = state.players[rec.owner];
        const railRent = rentFor(SPACES[target], rec, railOwner, 0) * 2;
        state.notice = "بطاقة الفرصة: أجرة مضاعفة " + money(railRent) + " إلى " + railOwner.name + ".";
        apiRef.log("دفع <strong>" + U.escape(p.name) + "</strong> أجرة مضاعفة " + money(railRent) + " إلى <strong>" + U.escape(railOwner.name) + "</strong>.", "warn");
        charge(p, railRent, railOwner, "أجرة سكة مضاعفة");
        return "done";
      }
      case "nearestUtility": {
        const utilities = [12, 28];
        let target = utilities.find((u) => u > p.pos);
        if (target == null) target = utilities[0];
        if (target < p.pos) passGo(p);
        p.pos = target;
        const rec = state.props[target];
        if (!rec || rec.owner == null) {
          state.notice = "أقرب مرفق — " + SPACES[target].name + " متاح للشراء.";
          return offerPurchase(p, target, "أقرب مرفق: يمكنك شراء " + SPACES[target].name + " مقابل " + money(SPACES[target].price) + ".");
        }
        if (rec.owner === p.index) {
          state.notice = "وصلت إلى مرفقك " + SPACES[target].name + ".";
          return "done";
        }
        state.dice = [U.roll(6), U.roll(6)];
        const total = state.dice[0] + state.dice[1];
        if (rec.mortgaged) {
          state.notice = "أقرب مرفق مرهون — لا أجرة.";
          return "done";
        }
        const utilityOwner = state.players[rec.owner];
        const utilityRent = total * 10;
        state.notice = "بطاقة الفرصة: رميت " + total + " — أجرة المرفق " + money(utilityRent) + ".";
        apiRef.log("دفع <strong>" + U.escape(p.name) + "</strong> أجرة مرفق " + money(utilityRent) + " إلى <strong>" + U.escape(utilityOwner.name) + "</strong>.", "warn");
        charge(p, utilityRent, utilityOwner, "أجرة مرفق");
        return "done";
      }
      case "boardwalk":
        return moveTo(p, 39, true);
      case "reading":
        return moveTo(p, 5, true);
      case "dividend":
        addMoney(p, 50);
        state.notice = "توزيعات أرباح: استلمت " + money(50) + ".";
        return "done";
      case "jailFree":
        p.jailCards++;
        state.notice = "احتفظت ببطاقة الخروج من السجن.";
        return "done";
      case "back3":
        return moveTo(p, p.pos - 3, false);
      case "goJail":
        sendToJail(p, "بطاقة فرصة");
        return "done";
      case "repairs": {
        let houses = 0;
        let hotels = 0;
        for (const item of ownedList(p)) {
          if (item.rec.houses === 5) hotels++;
          else houses += item.rec.houses || 0;
        }
        const cost = houses * (isChance ? 25 : 40) + hotels * (isChance ? 100 : 115);
        if (cost > 0) {
          state.notice = "إصلاحات: " + houses + " منزلًا و" + hotels + " فندقًا — " + money(cost) + ".";
          charge(p, cost, null, "إصلاحات");
        } else {
          state.notice = "لا تملك مباني — لا إصلاحات.";
        }
        return "done";
      }
      case "poorTax":
      case "speeding":
        state.notice = "غرامة " + money(15) + ".";
        charge(p, 15, null, "غرامة");
        return "done";
      case "chairman":
        for (const other of state.players) {
          if (other.index !== p.index && !other.bankrupt) {
            charge(p, 50, other, "رئاسة مجلس الإدارة");
            if (p.bankrupt) break;
          }
        }
        return "done";
      case "loan":
        addMoney(p, 150);
        state.notice = "قرض البناء: استلمت " + money(150) + ".";
        return "done";
      case "bankError":
        addMoney(p, 200);
        state.notice = "خطأ مصرفي لصالحك: " + money(200) + ".";
        return "done";
      case "doctor":
        state.notice = "أتعاب الطبيب: " + money(50) + ".";
        charge(p, 50, null, "أتعاب الطبيب");
        return "done";
      case "stock":
        addMoney(p, 50);
        state.notice = "بيع أسهم: " + money(50) + ".";
        return "done";
      case "holiday":
        addMoney(p, 100);
        state.notice = "صندوق العطلة: " + money(100) + ".";
        return "done";
      case "refund":
        addMoney(p, 20);
        state.notice = "استرداد ضريبي: " + money(20) + ".";
        return "done";
      case "birthday":
        for (const other of state.players) {
          if (other.index !== p.index && !other.bankrupt) charge(other, 10, p, "عيد ميلاد");
        }
        return "done";
      case "insurance":
        addMoney(p, 100);
        state.notice = "تأمين على الحياة: " + money(100) + ".";
        return "done";
      case "hospital":
        state.notice = "مصاريف المستشفى: " + money(100) + ".";
        charge(p, 100, null, "مصاريف المستشفى");
        return "done";
      case "school":
        state.notice = "رسوم مدرسية: " + money(50) + ".";
        charge(p, 50, null, "رسوم مدرسية");
        return "done";
      case "consult":
        addMoney(p, 25);
        state.notice = "أتعاب استشارية: " + money(25) + ".";
        return "done";
      case "beauty":
        addMoney(p, 10);
        state.notice = "مسابقة جمال: " + money(10) + ".";
        return "done";
      case "secondPrize":
        addMoney(p, 10);
        state.notice = "الجائزة الثانية: " + money(10) + ".";
        return "done";
      case "opera":
        for (const other of state.players) {
          if (other.index !== p.index && !other.bankrupt) {
            charge(other, 50, p, "حفل الأوبرا");
            if (state.over) break;
          }
        }
        return "done";
      case "inherit":
        addMoney(p, 100);
        state.notice = "ميراث: " + money(100) + ".";
        return "done";
      default:
        return "done";
    }
  }

  function finishStep() {
    if (state.over || !state || state.phase === "buy" || state.phase === "auction") return;
    const p = cur();
    if (p && p.bankrupt) { endTurn(); return; }
    if (state.extraRoll) {
      state.phase = "roll";
      state.notice = "رمية مزدوجة — لك رمية إضافية!";
    } else {
      state.phase = "end";
    }
    render();
  }

  /* تدحرج النرد: لا تتغيّر حالة اللعبة حتى يستقر النردان */
  let rolling = false;
  let cancelRoll = null;
  let cancelReveal = null;

  function clearRoll() {
    if (cancelRoll) cancelRoll();
    cancelRoll = null;
    rolling = false;
    if (cancelReveal) cancelReveal();
    cancelReveal = null;
  }

  function tumbleThen(values, apply) {
    rolling = true;
    const land = () => {
      cancelRoll = null;
      rolling = false;
      if (state && !state.over) apply();
    };
    if (FX && FX.tumble) cancelRoll = FX.tumble(rootRef && rootRef.querySelector(".mono-board"), values, land);
    else land();
  }

  function onRoll() {
    if (state.over || state.phase !== "roll" || rolling) return;
    const p = cur();
    if (!p || p.bankrupt) { endTurn(); return; }

    if (p.inJail) {
      return rollInJail(p);
    }

    const d1 = U.roll(6);
    const d2 = U.roll(6);
    if (FX) FX.sound("dice");
    tumbleThen([d1, d2], () => applyRoll(p, d1, d2));
  }

  function applyRoll(p, d1, d2) {
    if (state.phase !== "roll" || cur() !== p) return;
    state.dice = [d1, d2];
    if (FX) FX.after(() => FX.shake(rootRef && rootRef.querySelector(".mdice")), 35);
    const total = d1 + d2;
    apiRef.log("<strong>" + U.escape(p.name) + "</strong> رمى النرد: " + d1 + " + " + d2 + " = <strong>" + total + "</strong>.");

    if (d1 === d2) {
      state.doubles++;
      state.extraRoll = true;
      if (state.doubles >= 3) {
        state.extraRoll = false;
        sendToJail(p, "ثلاث رميات مزدوجة متتالية");
        state.phase = "end";
        render();
        return;
      }
    } else {
      state.extraRoll = false;
      state.doubles = 0;
    }

    state.phase = "moving";
    const result = moveBy(p, total);
    if (state.over) return;
    if (result === "wait") {
      // انتظار قرار الشراء
      render();
    } else {
      if (state.phase !== "end" && state.phase !== "roll") {
        finishStep();
      } else {
        render();
      }
    }
  }

  function jailFine() {
    return state && state.config ? Number(state.config.jailFine) || 50 : 50;
  }

  function rollInJail(p) {
    const d1 = U.roll(6);
    const d2 = U.roll(6);
    if (FX) FX.sound("dice");
    tumbleThen([d1, d2], () => applyJailRoll(p, d1, d2));
  }

  function applyJailRoll(p, d1, d2) {
    if (state.phase !== "roll" || !p.inJail) return;
    state.dice = [d1, d2];
    state.extraRoll = false;
    if (FX) FX.after(() => FX.shake(rootRef && rootRef.querySelector(".mdice")), 35);
    apiRef.log("<strong>" + U.escape(p.name) + "</strong> حاول الخروج من السجن: " + d1 + " + " + d2 + ".");

    if (d1 === d2) {
      p.inJail = false;
      p.jailTurns = 0;
      state.notice = "رمية مزدوجة! خرجت من السجن.";
      apiRef.log("خرج <strong>" + U.escape(p.name) + "</strong> من السجن برمية مزدوجة.", "good");
      const result = moveBy(p, d1 + d2);
      if (result !== "wait") finishStep();
      else render();
      return;
    }

    p.jailTurns++;
    if (p.jailTurns >= 3) {
      state.notice = "المحاولة الثالثة فشلت — ادفع الغرامة وتحرك.";
      apiRef.log("فشلت المحاولة الثالثة؛ دفع <strong>" + U.escape(p.name) + "</strong> غرامة السجن.", "warn");
      if (!charge(p, jailFine(), null)) return;
      p.inJail = false;
      p.jailTurns = 0;
      const result = moveBy(p, d1 + d2);
      if (result !== "wait") finishStep();
      else render();
      return;
    }

    state.phase = "end";
    state.notice = "لم ترمِ مزدوجًا. تبقى في السجن — المحاولة " + p.jailTurns + " من 3.";
    render();
  }

  function payJail() {
    const p = cur();
    if (!p.inJail || state.phase === "over") return;
    if (!charge(p, jailFine(), null)) return;
    p.inJail = false;
    p.jailTurns = 0;
    state.phase = "roll";
    state.notice = "دفعت " + money(jailFine()) + " وخرجت من السجن. يمكنك رمي النرد.";
    apiRef.log("دفع <strong>" + U.escape(p.name) + "</strong> " + money(jailFine()) + " للخروج من السجن.");
    if (FX) FX.sound("coin");
    render();
  }

  function useJailCard() {
    const p = cur();
    if (!p.inJail || p.jailCards <= 0) return;
    p.jailCards--;
    p.inJail = false;
    p.jailTurns = 0;
    state.phase = "roll";
    state.notice = "استخدمت بطاقة الخروج من السجن — ارمِ النرد.";
    apiRef.log("استخدم <strong>" + U.escape(p.name) + "</strong> بطاقة الخروج من السجن.", "good");
    if (!Array.isArray(state.chanceDeck)) state.chanceDeck = U.shuffle(CHANCE.map((c) => c.id));
    state.chanceDeck.push("jailFree");
    if (FX) FX.sound("card");
    render();
  }

  async function endTurn() {
    if (!state || state.over) return;
    state.extraRoll = false;
    state.doubles = 0;
    state.pendingBuy = null;
    state.pendingRent = 0;
    const alive = activePlayers();
    if (!alive.length) { checkGameOver(); return; }
    if (alive.length === 1) { checkGameOver(); return; }
    if (Array.isArray(state.bankQueue) && state.bankQueue.length) {
      await settleBankQueue();
      if (!state || state.over) return;
    }
    let next = state.current;
    for (let i = 0; i < state.players.length; i++) {
      next = (next + 1) % state.players.length;
      if (!state.players[next].bankrupt) break;
    }
    if (next <= state.current) state.round++;
    state.current = next;
    state.turn = (Number(state.turn) || 1) + 1;
    cpuBuildCount = 0;
    state.phase = "roll";
    state.dice = null;
    state.notice = "دور " + state.players[next].name + " — ارمِ النرد.";
    state.lastCard = null;
    if (FX) FX.sound("turn");
    render();
  }

  /* ------------------------------ الشراء والبناء ------------------------------ */

  function buyProperty() {
    const idx = state.pendingBuy;
    if (idx == null || state.phase !== "buy") return;
    const p = cur();
    const space = SPACES[idx];
    if (p.money < space.price) {
      BG.toast("لا تملك مالًا كافيًا لشراء " + space.name, "warn");
      return;
    }
    p.money -= space.price;
    state.props[idx] = { owner: p.index, houses: 0, mortgaged: false };
    state.pendingBuy = null;
    state.phase = "end";
    state.notice = "اشتريت " + space.name + ".";
    apiRef.log("اشترى <strong>" + U.escape(p.name) + "</strong> " + U.escape(space.name) + " مقابل " + money(space.price) + ".", "good");
    finishStep();
    if (FX) {
      FX.sound("coin");
      FX.after(() => {
        const row = rootRef && rootRef.querySelector(".mrow.active");
        if (row) { FX.pop(row); FX.floatText(row, "−" + money(space.price), "warn"); }
      }, 55);
    }
  }

  function skipBuy() {
    if (state.phase !== "buy") return;
    const idx = state.pendingBuy;
    const space = SPACES[idx];
    state.pendingBuy = null;
    state.notice = "تركت " + space.name + " للبنك.";
    apiRef.log("لم يشترِ <strong>" + U.escape(cur().name) + "</strong> " + U.escape(space.name) + ".");
    if (state.config && state.config.auction) {
      state.phase = "auction";
      render();
      runAuction(idx).catch((err) => {
        console.warn(err);
        if (state && state.phase === "auction") { state.phase = "end"; finishStep(); }
      });
      return;
    }
    state.phase = "end";
    finishStep();
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function auctionLimit(p, space) {
    const level = AI.level(p.level);
    const factor = level === "easy" ? 0.38 : level === "hard" ? 1.02 : 0.76;
    let limit = Math.floor((space.price || 0) * factor);
    if (space.type === "prop" && space.group) {
      const total = groupSpaces(space.group).length;
      const owned = groupSpaces(space.group).filter(({ idx }) => state.props[idx] && state.props[idx].owner === p.index).length;
      if (owned === total - 1) limit += Math.floor(space.price * 0.62);
      else if (owned >= 2) limit += Math.floor(space.price * 0.22);
      const opponents = activePlayers().filter((x) => x.index !== p.index);
      const block = opponents.some((x) => groupSpaces(space.group).filter(({ idx }) => state.props[idx] && state.props[idx].owner === x.index).length === total - 1);
      if (block) limit += Math.floor(space.price * 0.3);
    }
    if (space.type === "rail") limit += countType(p, "rail") * 55;
    if (space.type === "utility") limit += countType(p, "utility") * 35;
    const reserve = cpuReserve(level);
    limit = Math.min(limit, Math.max(0, p.money - Math.min(reserve, Math.floor(p.money * 0.25))));
    if (level === "easy") limit = Math.round(limit * (0.72 + Math.random() * 0.3));
    return Math.max(0, Math.min(p.money, limit));
  }

  function askAuctionBid(p, space, highest, context) {
    const ctx = context || {};
    const min = highest + 10;
    if (min > p.money) return Promise.resolve(0);
    const history = Array.isArray(ctx.history) ? ctx.history : [];
    const leader = ctx.leader || "";
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    const body = BG.el("div", { class: "mono-auction" });
    const heroIcon = space.type === "prop" ? houseArt("hotel") : (ICON_ART[space.type === "utility" ? "utility" : space.type] || ICON_ART.chance);
    const quick = [min, min + 20, min + 50, min + 100, p.money]
      .filter((v, i, arr) => v <= p.money && arr.indexOf(v) === i)
      .slice(0, 5);
    body.innerHTML =
      '<div class="mono-auction-hero" style="--group:' + color + '">' +
      '<span class="mono-auction-band"></span>' +
      '<div class="mono-auction-hero-copy"><span class="mono-kicker">مزاد علني · MONOPOLY</span>' +
      "<h3>" + U.escape(space.name) + "</h3><p>" + U.escape(space.en || "Title Deed") + " · السعر الأصلي " + money(space.price || 0) + "</p></div>" +
      '<span class="mono-auction-hero-icon">' + heroIcon + "</span>" +
      "</div>" +
      '<div class="mono-auction-board">' +
      '<div class="mono-auction-lead"><span>أعلى مزايدة</span><strong>' + (highest ? money(highest) : "—") + "</strong><small>" +
      (leader ? "بقيادة " + U.escape(leader) : "لم تبدأ المزايدة بعد") + "</small></div>" +
      '<div class="mono-auction-stats"><div><span>أقل مزايدة</span><strong>' + money(min) + "</strong></div>" +
      "<div><span>رصيدك</span><strong>" + money(p.money) + "</strong></div>" +
      "<div><span>المتنافسون</span><strong>" + Math.max(1, Number(ctx.contenders) || 1) + "</strong></div></div>" +
      "</div>" +
      (history.length
        ? '<div class="mono-auction-history" aria-label="سجل المزايدات">' + history.slice(-6).map((entry, i, arr) =>
            '<span class="mono-auction-bid' + (i === arr.length - 1 ? " is-latest" : "") + '"><b>' + U.escape(entry.name) + "</b><em>" + money(entry.amount) + "</em></span>"
          ).join("") + "</div>"
        : '<p class="mono-auction-prompt">بِدءًا من ' + money(min) + " — كل مزايدة ترفع السعر بمقدار M10 على الأقل.</p>") +
      '<label class="mono-field mono-auction-field"><span>مزايدتك يا ' + U.escape(p.name) + " <small>حتى " + money(p.money) + "</small></span>" +
      '<input name="bid" type="number" min="' + min + '" max="' + p.money + '" step="10" value="' + min + '" inputmode="numeric" /></label>' +
      '<div class="mono-quick-bids">' +
      quick.map((v) => '<button type="button" class="mini-chip" data-bid="' + v + '">' + (v === p.money ? "كل رصيدك · " : "") + money(v) + "</button>").join("") +
      "</div>" +
      '<p class="mono-fine">أعلى مزايدة تفوز وتدفع للبنك. الانسحاب نهائي في هذا المزاد — لا يمكن التراجع.</p>';
    const input = body.querySelector('[name="bid"]');
    body.querySelectorAll("[data-bid]").forEach((button) => {
      button.addEventListener("click", () => { input.value = button.dataset.bid; input.focus(); });
    });
    const dlg = BG.openDialog({
      title: "مزاد على " + space.name,
      body,
      actions: [
        { label: "انسحاب", value: "pass" },
        {
          label: "زايد الآن",
          primary: true,
          onClick: ({ close }) => {
            const value = Math.floor(Number(input.value) || 0);
            if (value < min) { BG.toast("أقل مزايدة مقبولة هي " + money(min) + ".", "warn"); return; }
            if (value > p.money) { BG.toast("لا تملك هذا المبلغ.", "warn"); return; }
            close("bid:" + value);
          },
        },
      ],
    });
    dlg.dialog.setAttribute("data-sync-keep", "1");
    return dlg.promise.then((value) => {
      if (typeof value !== "string" || value.indexOf("bid:") !== 0) return 0;
      return Math.max(min, Math.min(p.money, Math.floor(Number(value.slice(4)) || 0)));
    });
  }

  async function runAuction(idx, options) {
    const opts = options || {};
    const space = SPACES[idx];
    if (!space) { state.phase = "end"; if (!opts.fromQueue) finishStep(); return; }
    const bidders = activePlayers().filter((p) => p.money > 0);
    const out = new Set();
    const history = [];
    let highest = 0;
    let winner = null;
    let rounds = 0;
    state.phase = "auction";
    state.notice = "مزاد على " + space.name + " — تبدأ المزايدة من M10.";
    render();

    while (!state.over && rounds++ < 20) {
      const contenders = bidders.filter((p) => !out.has(p.index) && p.money >= highest + 10);
      if (!contenders.length) break;
      if (winner && contenders.length === 1 && contenders[0].index === winner.index) break;
      let any = false;
      for (const p of contenders) {
        if (!state || state.over || state.phase !== "auction") return;
        const min = highest + 10;
        if (p.money < min) { out.add(p.index); continue; }
        let bid = 0;
        const net = apiRef && apiRef.net;
        const remote = !!(net && net.enabled && net.isRemoteSeat(p.index));
        if (AI.isCpu(p)) {
          await wait(340);
          const limit = auctionLimit(p, space);
          if (limit >= min) bid = Math.min(limit, highest + Math.max(10, Math.round((space.price || 100) * (AI.level(p.level) === "hard" ? 0.2 : 0.13))));
        } else if (remote && net) {
          // اللاعب البشري البعيد يزايد من جهازه بدل أن يقرر عنه المضيف.
          const answer = typeof net.auctionBid === "function"
            ? await net.auctionBid(p.index, {
                spaceIdx: idx,
                highest,
                min,
                cash: p.money,
                name: p.name,
              })
            : 0;
          bid = Math.max(0, Math.min(p.money, Math.floor(Number(answer) || 0)));
          if (bid < min) bid = 0;
        } else {
          bid = await askAuctionBid(p, space, highest, {
            leader: winner ? winner.name : "",
            history,
            contenders: contenders.length,
          });
        }
        if (bid > highest) {
          highest = bid;
          winner = p;
          any = true;
          history.push({ name: p.name, amount: bid });
          state.notice = "أعلى مزايدة الآن " + money(highest) + " من " + p.name + " — المزاد مستمر.";
          render();
        } else {
          out.add(p.index);
        }
      }
      if (!any) break;
    }

    if (winner && highest > 0) {
      winner.money -= highest;
      state.props[idx] = { owner: winner.index, houses: 0, mortgaged: false };
      state.notice = "فاز " + winner.name + " بمزاد " + space.name + " مقابل " + money(highest) + ".";
      apiRef.log("فاز <strong>" + U.escape(winner.name) + "</strong> بمزاد " + U.escape(space.name) + " مقابل " + money(highest) + ".", "good");
      if (FX) {
        FX.sound("coin");
        FX.after(() => FX.pop(rootRef && rootRef.querySelector(".mrow.active")), 45);
      }
    } else {
      state.notice = "لم يتلقَّ " + space.name + " أي مزايدة — بقي للبنك.";
      apiRef.log("انتهى مزاد " + U.escape(space.name) + " دون مزايدات.", "warn");
    }
    state.phase = "end";
    if (!opts.fromQueue) finishStep();
    else render();
  }

  async function settleBankQueue() {
    while (state && !state.over && Array.isArray(state.bankQueue) && state.bankQueue.length) {
      const idx = state.bankQueue.shift();
      const space = SPACES[idx];
      if (!space || space.price == null || state.props[idx]) continue;
      state.notice = "البنك يطرح " + space.name + " في مزاد بعد إفلاس مالكه.";
      render();
      await runAuction(idx, { fromQueue: true });
    }
  }

  function canBuild(rec, idx) {
    const space = SPACES[idx];
    if (!space.group || !rec || rec.owner == null || rec.mortgaged || rec.houses >= 5) return false;
    const owner = state.players[rec.owner];
    if (!ownsGroup(owner, space.group)) return false;
    const group = groupSpaces(space.group).map((g) => state.props[g.idx]).filter(Boolean);
    if (group.some((g) => g.mortgaged)) return false;
    const minHouses = Math.min(...group.map((g) => g.houses));
    return rec.houses === minHouses;
  }

  function buildHouse(idx) {
    const rec = state.props[idx];
    const p = rec ? state.players[rec.owner] : null;
    if (!p || rec.owner !== state.current || !canBuild(rec, idx)) {
      BG.toast("لا يمكن البناء الآن — يجب امتلاك المجموعة كاملة والبناء بالتساوي.", "warn");
      return;
    }
    const space = SPACES[idx];
    if (p.money < space.house) {
      BG.toast("لا تملك مالًا كافيًا لبناء منزل.", "warn");
      return;
    }
    const upgrading = rec.houses === 4;
    if (!state.bank) rebuildBankStock();
    if (upgrading && state.bank.hotels <= 0) {
      BG.toast("لا توجد فنادق متبقية في البنك — انتظر عودة فندق من البيع أو الإفلاس.", "warn");
      return;
    }
    if (!upgrading && state.bank.houses <= 0) {
      BG.toast("لا توجد منازل متبقية في البنك — انتظر عودة منزل من البيع أو الإفلاس.", "warn");
      return;
    }
    p.money -= space.house;
    if (upgrading) {
      state.bank.hotels -= 1;
      state.bank.houses += 4;
      rec.houses = 5;
    } else {
      state.bank.houses -= 1;
      rec.houses += 1;
    }
    apiRef.log("بنى <strong>" + U.escape(p.name) + "</strong> " + (rec.houses === 5 ? "فندقًا" : "منزلًا") + " في " + U.escape(space.name) + ".", "good");
    render();
    if (FX) {
      FX.sound("build");
      FX.after(() => {
        const row = rootRef && rootRef.querySelector(".mrow.active");
        if (row) { FX.pop(row); FX.floatText(row, "+" + (rec.houses === 5 ? "فندق" : "منزل"), "good"); }
      }, 45);
    }
  }

  function sellHouse(idx) {
    const rec = state.props[idx];
    if (!rec || rec.owner !== state.current || rec.houses <= 0) return;
    const p = state.players[rec.owner];
    const space = SPACES[idx];
    if (space.group) {
      const group = groupSpaces(space.group).map((g) => state.props[g.idx]).filter(Boolean);
      const maxHouses = Math.max(...group.map((g) => g.houses || 0));
      if (rec.houses < maxHouses) {
        BG.toast("بع المنازل بالتساوي — لا يمكن البيع من عقار أقل بناءً من غيره.", "warn");
        return;
      }
    }
    if (!state.bank) rebuildBankStock();
    if (!sellBuilding(rec)) {
      BG.toast("لا توجد أربعة منازل في البنك لاستبدال الفندق بها. بِع منازل أخرى أولًا أو انتظر عودتها.", "warn");
      return;
    }
    p.money += Math.floor(space.house / 2);
    apiRef.log("باع <strong>" + U.escape(p.name) + "</strong> بناءً في " + U.escape(space.name) + " مقابل " + money(Math.floor(space.house / 2)) + ".");
    if (FX) FX.sound("coin");
    render();
  }

  function mortgage(idx) {
    const rec = state.props[idx];
    if (!rec || rec.owner !== state.current || rec.mortgaged) return;
    const space = SPACES[idx];
    if (space.group) {
      const group = groupSpaces(space.group).map((g) => state.props[g.idx]).filter(Boolean);
      if (group.some((g) => g.houses > 0)) {
        BG.toast("بيع المنازل في المجموعة أولًا قبل الرهن.", "warn");
        return;
      }
    }
    if (rec.houses > 0) {
      BG.toast("لا يمكن رهن عقار عليه منازل.", "warn");
      return;
    }
    rec.mortgaged = true;
    const p = state.players[rec.owner];
    p.money += Math.floor(space.price / 2);
    apiRef.log("رهن <strong>" + U.escape(p.name) + "</strong> " + U.escape(space.name) + " مقابل " + money(Math.floor(space.price / 2)) + ".");
    if (FX) FX.sound("coin");
    render();
  }

  function unmortgage(idx) {
    const rec = state.props[idx];
    if (!rec || rec.owner !== state.current || !rec.mortgaged) return;
    const space = SPACES[idx];
    const cost = Math.ceil(space.price * 0.55);
    const p = state.players[rec.owner];
    if (p.money < cost) {
      BG.toast("لا تملك " + money(cost) + " لفك الرهن.", "warn");
      return;
    }
    p.money -= cost;
    rec.mortgaged = false;
    apiRef.log("فك <strong>" + U.escape(p.name) + "</strong> رهن " + U.escape(space.name) + " مقابل " + money(cost) + ".");
    if (FX) FX.sound("coin");
    render();
  }

  /* ------------------------------ التبادل ------------------------------ */

  function tradeAssetValue(player, idx) {
    const space = SPACES[idx];
    if (!space || space.price == null) return 0;
    let value = space.price;
    if (space.group) {
      const total = groupSpaces(space.group).length;
      const owned = groupSpaces(space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === player.index).length;
      if (owned === total - 1) value += space.price * 0.92;
      else if (owned === total) value += space.price * 0.44;
    }
    if (space.type === "rail") value += countType(player, "rail") * 58;
    if (space.type === "utility") value += countType(player, "utility") * 42;
    return Math.round(value);
  }

  function tradePropertyValue(player, idx) {
    const rec = state.props[idx];
    const space = SPACES[idx];
    if (!rec || !space) return 0;
    let value = tradeAssetValue(player, idx);
    if (rec.mortgaged) value -= Math.ceil((space.price || 0) * 0.55);
    if (rec.houses > 0) value += rec.houses * (space.house || 0) * 0.7;
    return Math.max(0, Math.round(value));
  }

  function tradeBundleValue(player, indexes) {
    return (indexes || []).reduce((sum, idx) => sum + tradePropertyValue(player, idx), 0);
  }

  function cpuAcceptsTrade(target, offer) {
    const level = AI.level(target.level);
    const factor = level === "easy" ? 1.22 : level === "hard" ? 0.9 : 1.02;
    const gain = (offer.pay || 0) + (offer.giveCards || 0) * JAIL_CARD_VALUE + tradeBundleValue(target, offer.giveIdxs || []);
    const loss = (offer.receive || 0) + (offer.takeCards || 0) * JAIL_CARD_VALUE + tradeBundleValue(target, offer.takeIdxs || []);
    if (gain <= 0) return false;
    if (gain < loss * factor) return false;
    // الذكاء الصعب يرفض تمكين خصم من إكمال مجموعة لونية إلا مقابل علاوة واضحة.
    if (level === "hard" && (offer.giveIdxs || []).some((idx) => {
      const sp = SPACES[idx];
      if (!sp || !sp.group) return false;
      const current = groupSpaces(sp.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === target.index).length;
      return current === groupSpaces(sp.group).length - 1;
    })) return false;
    return true;
  }

  function tradeCardHTML(player, idx, side, selected) {
    const rec = state.props[idx] || {};
    const space = SPACES[idx];
    const blocked = rec.houses > 0;
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    return (
      '<button type="button" class="trade-asset mono-asset' + (selected ? " is-selected" : "") + (blocked ? " is-blocked" : "") + '"' +
      ' data-trade-pick="' + side + ":" + idx + '" draggable="' + (!blocked ? "true" : "false") + '" data-trade-drag="' + side + ":" + idx + '">' +
      '<span class="trade-asset-band" style="--group:' + color + '"></span>' +
      '<span class="trade-asset-name">' + U.escape(space.short || space.name) + "</span>" +
      '<small>' + (blocked ? "بيع البناء أولًا" : rec.mortgaged ? "مرهون" : money(space.price || 0)) + "</small>" +
      (selected ? '<i class="trade-check">✓</i>' : "") +
      "</button>"
    );
  }

  function openTrade() {
    if (!state || state.over) return;
    const p = cur();
    const others = activePlayers().filter((x) => x.index !== p.index);
    if (!others.length) { BG.toast("لا يوجد لاعب آخر للتبادل.", "warn"); return; }
    let target = others[0];
    const offer = { giveIdxs: [], takeIdxs: [], giveCards: 0, takeCards: 0, pay: 0, receive: 0 };
    const body = BG.el("div", { class: "mono-trade" });

    function valueOf(ids, player) {
      return tradeBundleValue(player, ids);
    }

    function summaryHTML() {
      const pay = Math.max(0, Math.min(p.money, Number(body.querySelector('[name="pay"]')?.value) || 0));
      const receive = Math.max(0, Math.min(target.money, Number(body.querySelector('[name="receive"]')?.value) || 0));
      const mineValue = valueOf(offer.giveIdxs, p) + pay + offer.giveCards * JAIL_CARD_VALUE;
      const theirValue = valueOf(offer.takeIdxs, target) + receive + offer.takeCards * JAIL_CARD_VALUE;
      const diff = mineValue - theirValue;
      const cpuEval = AI.isCpu(target) ? cpuAcceptsTrade(target, offer) : null;
      return (
        '<div class="mono-trade-summary">' +
        '<div><span>قيمة عرضك</span><strong>' + money(mineValue) + "</strong></div>" +
        '<div><span>قيمة طلبك</span><strong>' + money(theirValue) + "</strong></div>" +
        '<div class="' + (diff >= 0 ? "is-good" : "is-low") + '"><span>الفارق</span><strong>' + (diff >= 0 ? "+" : "") + money(diff) + "</strong></div>" +
        (cpuEval == null ? "" : '<div class="mono-trade-prob"><span>موقف الكمبيوتر</span><strong class="' + (cpuEval ? "good" : "warn") + '">' + (cpuEval ? "يميل للقبول" : "يميل للرفض") + "</strong></div>") +
        "</div>"
      );
    }

    function pane(side) {
      const owner = side === "give" ? p : target;
      const list = ownedList(owner);
      const ids = side === "give" ? offer.giveIdxs : offer.takeIdxs;
      const cards = side === "give" ? offer.giveCards : offer.takeCards;
      const cardStock = Math.max(0, Number(owner.jailCards) || 0);
      return (
        '<section class="mono-trade-pane" data-trade-pane="' + side + '">' +
        '<header><h3>' + (side === "give" ? "أنت تعرض" : "أنت تطلب من " + U.escape(target.name)) + "</h3><span>" + money(owner.money) + "</span></header>" +
        '<div class="mono-trade-drop" data-trade-drop="' + side + '">' +
        (ids.length || cards
          ? ids.map((idx) => {
              const sp = SPACES[idx];
              return '<span class="mono-trade-chip" style="--group:' + (sp.group ? groupColor(sp.group) : groupColor(sp.type)) + '">' + U.escape(sp.short || sp.name) + '<button type="button" data-trade-remove="' + side + ":" + idx + '" aria-label="إزالة">×</button></span>';
            }).join("") +
            (cards ? '<span class="mono-trade-chip is-jail">🎫 بطاقة خروج ×' + cards + '<button type="button" data-trade-card-remove="' + side + '" aria-label="إزالة">×</button></span>' : "")
          : '<span class="mono-trade-placeholder">اسحب العقارات هنا أو اضغط عليها لإضافتها</span>') +
        "</div>" +
        '<div class="mono-trade-jail"><span class="mono-trade-jail-label">🎫 بطاقة الخروج من السجن</span>' +
        '<div class="mono-trade-jail-ctl"><button type="button" data-trade-card-step="' + side + ':-1" ' + (cards <= 0 ? "disabled" : "") + ' aria-label="إنقاص البطاقات">−</button>' +
        "<b>" + cards + " / " + cardStock + "</b>" +
        '<button type="button" data-trade-card-step="' + side + ':1" ' + (cards >= cardStock ? "disabled" : "") + ' aria-label="زيادة البطاقات">+</button></div></div>' +
        '<div class="mono-trade-pool">' +
        (list.length ? list.map(({ idx }) => tradeCardHTML(owner, idx, side, ids.includes(idx))).join("") : '<p class="mono-fine">لا توجد عقارات.</p>') +
        "</div></section>"
      );
    }

    function renderTrade() {
      const targetOptions = others.map((o) => '<option value="' + o.index + '"' + (o.index === target.index ? " selected" : "") + ">" + U.escape(o.name) + "</option>").join("");
      body.innerHTML =
        '<div class="mono-trade-top">' +
        '<label class="mono-field"><span>اللاعب الآخر</span><select name="target">' + targetOptions + "</select></label>" +
        '<div class="mono-trade-hint">تبادل العقارات والمال. العقارات المبنية يجب بيع مبانيها أولًا.</div>' +
        "</div>" +
        '<div class="mono-trade-grid">' + pane("give") + pane("take") + "</div>" +
        '<div class="mono-trade-money">' +
        '<label class="mono-field"><span>تدفع أنت <small>حد أقصى ' + money(p.money) + "</small></span>" +
        '<input name="pay" type="number" min="0" max="' + Math.floor(p.money) + '" step="10" value="' + offer.pay + '" /></label>' +
        '<label class="mono-field"><span>يدفع لك <small>حد أقصى ' + money(target.money) + "</small></span>" +
        '<input name="receive" type="number" min="0" max="' + Math.floor(target.money) + '" step="10" value="' + offer.receive + '" /></label>' +
        "</div>" +
        '<div class="mono-quick-bids mono-trade-quick">' +
        [50, 100, 200, 500].map((v) => '<button type="button" class="mini-chip" data-trade-add="pay" data-amount="' + v + '">+ ' + money(v) + "</button>").join("") +
        '<button type="button" class="mini-chip" data-trade-clear="money">تصفير المال</button>' +
        "</div>" +
        summaryHTML();
    }

    function updateSummary() {
      const pay = body.querySelector('[name="pay"]');
      const receive = body.querySelector('[name="receive"]');
      if (pay) offer.pay = Math.max(0, Math.min(p.money, Number(pay.value) || 0));
      if (receive) offer.receive = Math.max(0, Math.min(target.money, Number(receive.value) || 0));
      const box = body.querySelector(".mono-trade-summary");
      if (box) box.outerHTML = summaryHTML();
    }

    function toggle(side, idx) {
      const list = side === "give" ? offer.giveIdxs : offer.takeIdxs;
      const rec = state.props[idx];
      if (!rec || rec.houses > 0) { BG.toast("بيع بناء هذا العقار قبل تبادله.", "warn"); return; }
      const pos = list.indexOf(idx);
      if (pos >= 0) list.splice(pos, 1);
      else list.push(idx);
      renderTrade();
    }

    body.addEventListener("click", (event) => {
      const cardRemove = event.target.closest("[data-trade-card-remove]");
      if (cardRemove) {
        if (cardRemove.dataset.tradeCardRemove === "give") offer.giveCards = 0;
        else offer.takeCards = 0;
        renderTrade();
        return;
      }
      const cardStep = event.target.closest("[data-trade-card-step]");
      if (cardStep) {
        const [side, step] = String(cardStep.dataset.tradeCardStep || "").split(":");
        const owner = side === "give" ? p : target;
        const max = Math.max(0, Number(owner.jailCards) || 0);
        if (side === "give") offer.giveCards = Math.max(0, Math.min(max, offer.giveCards + Number(step || 0)));
        else offer.takeCards = Math.max(0, Math.min(max, offer.takeCards + Number(step || 0)));
        renderTrade();
        return;
      }
      const remove = event.target.closest("[data-trade-remove]");
      if (remove) {
        const [side, idx] = remove.dataset.tradeRemove.split(":");
        toggle(side, Number(idx));
        return;
      }
      const pick = event.target.closest("[data-trade-pick]");
      if (pick) {
        const [side, idx] = pick.dataset.tradePick.split(":");
        toggle(side, Number(idx));
        return;
      }
      const add = event.target.closest("[data-trade-add]");
      if (add) {
        const which = add.dataset.tradeAdd;
        const input = body.querySelector('[name="' + which + '"]');
        if (input) {
          const max = which === "pay" ? p.money : target.money;
          input.value = String(Math.min(max, (Number(input.value) || 0) + Number(add.dataset.amount || 0)));
          updateSummary();
        }
        return;
      }
      if (event.target.closest("[data-trade-clear]")) {
        const pay = body.querySelector('[name="pay"]');
        const receive = body.querySelector('[name="receive"]');
        if (pay) pay.value = "0";
        if (receive) receive.value = "0";
        updateSummary();
      }
    });

    body.addEventListener("change", (event) => {
      if (event.target.name !== "target") return;
      target = state.players[Number(event.target.value)] || others[0];
      offer.giveIdxs = [];
      offer.takeIdxs = [];
      offer.giveCards = 0;
      offer.takeCards = 0;
      offer.pay = 0;
      offer.receive = 0;
      renderTrade();
    });

    body.addEventListener("input", (event) => {
      if (event.target.name === "pay" || event.target.name === "receive") updateSummary();
    });

    body.addEventListener("dragstart", (event) => {
      const card = event.target.closest("[data-trade-drag]");
      if (!card) return;
      event.dataTransfer.setData("text/plain", card.dataset.tradeDrag);
      event.dataTransfer.effectAllowed = "move";
      card.classList.add("is-dragging");
    });
    body.addEventListener("dragend", (event) => {
      const card = event.target.closest("[data-trade-drag]");
      if (card) card.classList.remove("is-dragging");
    });
    body.addEventListener("dragover", (event) => {
      if (event.target.closest("[data-trade-drop]")) event.preventDefault();
    });
    body.addEventListener("drop", (event) => {
      const zone = event.target.closest("[data-trade-drop]");
      if (!zone) return;
      event.preventDefault();
      const raw = event.dataTransfer.getData("text/plain");
      if (!raw) return;
      const [side, idx] = raw.split(":");
      if (side !== zone.dataset.tradeDrop) return;
      const list = side === "give" ? offer.giveIdxs : offer.takeIdxs;
      if (!list.includes(Number(idx))) toggle(side, Number(idx));
    });

    renderTrade();

    const dlg = BG.openDialog({
      title: "عرض تبادل ذكي",
      body,
      actions: [
        { label: "إلغاء", value: "cancel" },
        {
          label: "إرسال العرض",
          primary: true,
          onClick: ({ close }) => {
            offer.pay = Math.max(0, Math.min(p.money, Number(body.querySelector('[name="pay"]')?.value) || 0));
            offer.receive = Math.max(0, Math.min(target.money, Number(body.querySelector('[name="receive"]')?.value) || 0));
            if (!offer.giveIdxs.length && !offer.takeIdxs.length && !offer.giveCards && !offer.takeCards && !offer.pay && !offer.receive) {
              BG.toast("أضف عقارًا أو مبلغًا أو بطاقة إلى العرض.", "warn");
              return;
            }
            close("sent");
          },
        },
      ],
    });

    return dlg.promise.then(async (value) => {
      if (value !== "sent") return;
      const giveNames = offer.giveIdxs.map((idx) => SPACES[idx].name);
      const takeNames = offer.takeIdxs.map((idx) => SPACES[idx].name);
      const text = "<div class='trade-summary'>" +
        "<p><strong>" + U.escape(p.name) + "</strong> يعرض:</p><ul>" +
        (giveNames.length ? giveNames.map((n) => "<li>" + U.escape(n) + "</li>").join("") : "<li>لا عقارات</li>") +
        (offer.giveCards ? "<li>بطاقة خروج من السجن ×" + offer.giveCards + "</li>" : "") +
        (offer.pay ? "<li>" + money(offer.pay) + "</li>" : "") + "</ul>" +
        "<p>مقابل من <strong>" + U.escape(target.name) + "</strong>:</p><ul>" +
        (takeNames.length ? takeNames.map((n) => "<li>" + U.escape(n) + "</li>").join("") : "<li>لا عقارات</li>") +
        (offer.takeCards ? "<li>بطاقة خروج من السجن ×" + offer.takeCards + "</li>" : "") +
        (offer.receive ? "<li>" + money(offer.receive) + "</li>" : "") + "</ul>" +
        "<p>هل تقبل يا " + U.escape(target.name) + "؟</p></div>";
      const net = apiRef && apiRef.net;
      let ok = false;
      if (AI.isCpu(target)) {
        await wait(360);
        ok = cpuAcceptsTrade(target, offer);
      } else if (net && net.isRemoteSeat(target.index)) {
        ok = await net.confirmTrade(target.index, text);
      } else {
        ok = await BG.confirm("عرض تبادل جديد", text, "أوافق", "أرفض");
      }
      if (!ok) {
        apiRef.log("رفض <strong>" + U.escape(target.name) + "</strong> عرض التبادل من <strong>" + U.escape(p.name) + "</strong>.");
        BG.toast(AI.isCpu(target) ? "رفض الكمبيوتر العرض — جرّب مبلغًا أو عقارًا أفضل." : "رُفض العرض.");
        return;
      }
      for (const idx of offer.giveIdxs) {
        if (state.props[idx] && state.props[idx].owner === p.index) state.props[idx].owner = target.index;
      }
      for (const idx of offer.takeIdxs) {
        if (state.props[idx] && state.props[idx].owner === target.index) state.props[idx].owner = p.index;
      }
      const giveCards = Math.min(Math.max(0, offer.giveCards || 0), Math.max(0, p.jailCards || 0));
      const takeCards = Math.min(Math.max(0, offer.takeCards || 0), Math.max(0, target.jailCards || 0));
      p.jailCards -= giveCards;
      target.jailCards += giveCards;
      target.jailCards -= takeCards;
      p.jailCards += takeCards;
      p.money = Math.max(0, p.money - offer.pay + offer.receive);
      target.money = Math.max(0, target.money + offer.pay - offer.receive);
      apiRef.log("تم تبادل: <strong>" + U.escape(p.name) + "</strong> ↔ <strong>" + U.escape(target.name) + "</strong>." +
        (giveCards || takeCards ? " بطاقات خروج: " + giveCards + " / " + takeCards + "." : ""), "good");
      BG.toast("تم تنفيذ التبادل.", "good");
      if (FX) FX.sound("trade");
      render();
    });
  }

  /* ------------------------------ عرض تفاصيل العقار ------------------------------ */

  function showPropertyDetails(idx) {
    const space = SPACES[idx];
    if (!space || !state) return;
    const rec = state.props[idx] || { owner: null, houses: 0, mortgaged: false };
    const owner = rec.owner != null ? state.players[rec.owner] : null;
    const body = BG.el("div", { class: "mono-deed-wrap" });
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    const canControl = !!owner && state.current === owner.index && controlsSeat(owner.index);
    let html = "";

    if (space.type === "prop" || space.type === "rail" || space.type === "utility") {
      const rents = [];
      if (space.type === "prop") {
        rents.push(["الإيجار الأساسي", space.rent[0], rec.houses === 0]);
        for (let i = 1; i <= 4; i++) rents.push([i === 1 ? "منزل واحد" : i + " منازل", space.rent[i], rec.houses === i]);
        rents.push(["فندق", space.rent[5], rec.houses === 5]);
      } else if (space.type === "rail") {
        [1, 2, 3, 4].forEach((n) => rents.push([n + " سكة حديد", [0, 25, 50, 100, 200][n], owner && countType(owner, "rail") === n && rec.houses === 0]));
      } else {
        rents.push(["مرفق واحد", "4 × مجموع النرد", owner && countType(owner, "utility") === 1]);
        rents.push(["مرفقان", "10 × مجموع النرد", owner && countType(owner, "utility") >= 2]);
      }
      html =
        '<article class="mono-deed" style="--deed-color:' + color + '">' +
        '<div class="mono-deed-top"><span>TITLE DEED</span><span>MONOPOLY</span></div>' +
        '<div class="mono-deed-band"><span>' + (space.group ? groupLabel(space.group) : space.type === "rail" ? "سكك حديد" : "مرافق") + "</span></div>" +
        "<h2>" + U.escape(space.name) + "</h2>" +
        (space.en ? '<p class="mono-deed-en">' + U.escape(space.en) + "</p>" : "") +
        '<div class="mono-deed-price">سعر الشراء <strong>' + money(space.price || 0) + "</strong></div>" +
        '<table class="mono-deed-rents"><tbody>' +
        rents.map(([label, value, active]) => '<tr class="' + (active ? "is-active" : "") + '"><th scope="row">' + label + "</th><td>" + (typeof value === "number" ? money(value) : value) + "</td></tr>").join("") +
        "</tbody></table>" +
        '<div class="mono-deed-meta">' +
        (space.house ? "<div><span>تكلفة المنزل / الفندق</span><strong>" + money(space.house) + "</strong></div>" : "") +
        "<div><span>قيمة الرهن</span><strong>" + money(Math.floor((space.price || 0) / 2)) + "</strong></div>" +
        "<div><span>فك الرهن</span><strong>" + money(Math.ceil((space.price || 0) * 0.55)) + "</strong></div>" +
        (space.house ? "<div><span>كل مجموعة كاملة</span><strong>إيجار مضاعف</strong></div>" : "") +
        "</div>" +
        '<div class="mono-deed-owner">' +
        (owner
          ? '<span class="mono-owner-dot p' + (owner.index % 6) + '"></span><span>المالك: <strong>' + U.escape(owner.name) + "</strong></span>" +
            (rec.mortgaged ? '<em class="mono-badge warn">مرهون</em>' : "") +
            (rec.houses ? '<em class="mono-badge">' + (rec.houses === 5 ? "فندق" : rec.houses + " منازل") + "</em>" : "")
          : '<span class="mono-owner-dot bank"></span><span>المالك: <strong>البنك</strong></span>') +
        "</div></article>";

      if (canControl) {
        const buildable = space.type === "prop" && canBuild(rec, idx) && owner.money >= (space.house || 0);
        const sellable = rec.houses > 0;
        const mortgageable = rec.houses === 0 && !rec.mortgaged && (!space.group || !groupSpaces(space.group).some((g) => (state.props[g.idx]?.houses || 0) > 0));
        html += '<div class="mono-deed-actions">' +
          (buildable ? '<button class="bg-btn primary" data-deed-act="build">' + houseArt(rec.houses === 4 ? "hotel" : "house") + " ابنِ " + (rec.houses === 4 ? "فندقًا" : "منزلًا") + " · " + money(space.house) + "</button>" : "") +
          (sellable ? '<button class="bg-btn" data-deed-act="sell">' + houseArt("house") + " بِع بناءً · +" + money(Math.floor((space.house || 0) / 2)) + "</button>" : "") +
          (mortgageable ? '<button class="bg-btn" data-deed-act="mortgage">رهن العقار · +' + money(Math.floor((space.price || 0) / 2)) + "</button>" : "") +
          (rec.mortgaged ? '<button class="bg-btn primary" data-deed-act="unmortgage">فك الرهن · −' + money(Math.ceil((space.price || 0) * 0.55)) + "</button>" : "") +
          "</div>";
      }
      if (!owner && state.phase === "buy" && state.pendingBuy === idx && canActNow()) {
        html += '<div class="mono-deed-actions"><button class="bg-btn primary" data-deed-act="buy">شراء الآن · ' + money(space.price || 0) + "</button></div>";
      }
    } else {
      html =
        '<article class="mono-deed mono-deed-special">' +
        '<div class="mono-deed-top"><span>CITY SPACE</span><span>MONOPOLY</span></div>' +
        '<div class="mono-deed-special-icon">' + (ICON_ART[space.type === "utility" ? "utility" : space.type] || ICON_ART.chance) + "</div>" +
        "<h2>" + U.escape(space.name) + "</h2>" +
        '<p class="mono-deed-en">' + U.escape(space.en || "مساحة خاصة على الرقعة") + "</p>" +
        '<div class="mono-deed-meta"><div><span>النوع</span><strong>' +
        (space.type === "chance" ? "بطاقة فرصة" : space.type === "chest" ? "صندوق المجتمع" : space.type === "tax" ? "ضريبة" : space.type === "go" ? "راتب الانطلاق" : space.type === "jail" ? "زيارة / سجن" : space.type === "gotojail" ? "اذهب إلى السجن" : "موقف مجاني") +
        "</strong></div></div></article>";
    }

    body.innerHTML = html;
    body.querySelectorAll("[data-deed-act]").forEach((button) => {
      button.addEventListener("click", () => {
        const act = button.dataset.deedAct;
        if (act === "build") buildHouse(idx);
        else if (act === "sell") sellHouse(idx);
        else if (act === "mortgage") mortgage(idx);
        else if (act === "unmortgage") unmortgage(idx);
        else if (act === "buy") buyProperty();
        setTimeout(() => {
          if (!state || state.over) return;
          BG.closeDialogs();
          showPropertyDetails(idx);
        }, 60);
      });
    });
    BG.openDialog({
      title: "تفاصيل العقار",
      body,
      actions: [{ label: "إغلاق", value: "close" }],
    });
  }

  function cpuReserve(level) {
    if (level === "easy") return 250;
    if (level === "hard") return 150;
    if (level === "expert") return 120;
    return 200;
  }

  /** تقيّم قيمة شراء عقار للكمبيوتر بناءً على إكمال المجموعات، منع المنافسين، ونوع العقار. */
  function propertyBuyValue(p, idx) {
    const space = SPACES[idx];
    if (!space || space.price == null) return 0;
    const level = AI.level(p.level);
    let score = 0;

    score += space.price * 0.05;

    if (space.type === "prop" && space.group) {
      const total = groupSpaces(space.group).length;
      const mine = groupSpaces(space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === p.index).length;

      if (mine === total - 1) score += space.price * 3.5;
      else if (mine === total - 2) score += space.price * 1.8;
      else if (mine >= 1) score += space.price * 0.9;

      const blockingRival = activePlayers().some((x) =>
        x.index !== p.index &&
        groupSpaces(space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === x.index).length === total - 1
      );
      if (blockingRival && level !== "easy") score += space.price * 1.2;

      const hotGroups = ["orange", "red", "yellow"];
      if (hotGroups.indexOf(space.group) >= 0) score += space.price * 0.4;
    }

    if (space.type === "rail") {
      const owned = countType(p, "rail");
      score += owned * 60;
      if (owned >= 3) score += 120;
    }

    if (space.type === "utility") {
      const owned = countType(p, "utility");
      score += owned * 40;
      if (owned === 1) score += 30;
    }

    if (level === "easy") score *= 0.6;

    return score;
  }

  function cpuShouldBuy(p, idx) {
    const space = SPACES[idx];
    if (!space || space.price == null || p.money < space.price) return false;
    const level = AI.level(p.level);
    const reserve = cpuReserve(level);
    const after = p.money - space.price;

    if (after < reserve) return false;

    const earlyGame = state.round <= 3;
    if (earlyGame && level === "easy" && after < 150) return false;

    const value = propertyBuyValue(p, idx);
    if (value <= 0) return false;

    const threshold = level === "easy" ? space.price * 0.9 : level === "normal" ? space.price * 0.5 : space.price * 0.25;

    const critical = (space.type === "prop" && space.group &&
      groupSpaces(space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === p.index).length === groupSpaces(space.group).length - 1) ||
      activePlayers().some((x) => x.index !== p.index &&
        groupSpaces(space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === x.index).length === groupSpaces(space.group).length - 1);

    if (critical) return after >= Math.min(reserve, 60);

    return value >= threshold;
  }

  function cpuUnmortgageOnce(p) {
    const level = AI.level(p.level);
    const cost = (item) => Math.ceil((item.space.price || 0) * 0.55);
    const candidates = ownedList(p)
      .filter((item) => item.rec.mortgaged && p.money >= cost(item) + cpuReserve(level) * 2)
      .sort((a, b) => {
        // أولوية فك الرهن للعقارات التي تكمل مجموعات أو ذات قيمة إيجار عالية
        const groupA = a.space.group ? groupSpaces(a.space.group).length : 0;
        const groupB = b.space.group ? groupSpaces(b.space.group).length : 0;
        const ownedA = groupSpaces(a.space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === p.index).length;
        const ownedB = groupSpaces(b.space.group).filter(({ idx: i }) => state.props[i] && state.props[i].owner === p.index).length;
        const completeA = ownedA === groupA ? 1 : 0;
        const completeB = ownedB === groupB ? 1 : 0;
        if (completeB !== completeA) return completeB - completeA;
        return cost(b) - cost(a); // فك الرهن الأغلى أولاً إذا كانت القيم متشابهة
      });
    if (!candidates.length) return false;
    unmortgage(candidates[0].idx);
    return true;
  }

  function cpuBuildOnce(p) {
    const level = AI.level(p.level);
    const cap = level === "easy" ? 1 : level === "hard" ? 3 : 2;
    if (cpuBuildCount >= cap) return false;
    const reserve = cpuReserve(level);
    const bankOk = (rec) => (rec.houses === 4 ? (state.bank ? state.bank.hotels : 0) > 0 : (state.bank ? state.bank.houses : 0) > 0);
    const candidates = ownedList(p).filter(({ idx, rec }) =>
      rec && spaceCanBuild(rec, idx) && bankOk(rec) && p.money - (SPACES[idx].house || 0) >= reserve
    );
    if (!candidates.length) return false;
    // أولوية: المجموعات المكتملة، ثم أعلى زيادة في الإيجار، ثم بناء متوازن
    candidates.sort((a, b) => {
      const groupA = groupSpaces(a.space.group).map((g) => state.props[g.idx]).filter(Boolean);
      const groupB = groupSpaces(b.space.group).map((g) => state.props[g.idx]).filter(Boolean);
      const completeA = groupA.every((g) => g && g.owner === p.index) ? 1 : 0;
      const completeB = groupB.every((g) => g && g.owner === p.index) ? 1 : 0;
      if (completeB !== completeA) return completeB - completeA;
      if (b.rec.houses !== a.rec.houses) return b.rec.houses - a.rec.houses;
      const gainA = (a.space.rent[a.rec.houses + 1] || 0) - (a.space.rent[a.rec.houses] || 0);
      const gainB = (b.space.rent[b.rec.houses + 1] || 0) - (b.space.rent[b.rec.houses] || 0);
      return gainB - gainA;
    });
    buildHouse(candidates[0].idx);
    cpuBuildCount++;
    return true;
  }

  /** فحص بناء لا يغيّر الحالة ولا يعرض رسائل. */
  function spaceCanBuild(rec, idx) {
    const space = SPACES[idx];
    if (!space || !space.group || !rec || rec.owner == null || rec.mortgaged || rec.houses >= 5) return false;
    const owner = state.players[rec.owner];
    if (!owner || !ownsGroup(owner, space.group)) return false;
    const group = groupSpaces(space.group).map((g) => state.props[g.idx]).filter(Boolean);
    if (group.some((g) => g.mortgaged)) return false;
    return rec.houses === Math.min(...group.map((g) => g.houses || 0));
  }

  function syncCpu() {
    if (!aiRunner) return;
    aiRunner.clear();
    if (!state || state.over) return;
    const seat = cur();
    if (!seat || !AI.isCpu(seat)) return;
    if (!AI.autoAllowed(apiRef, seat)) return;
    const pause = AI.delay(seat.level, 1.15);

    if (state.phase === "roll") {
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "roll") return;
        const p = cur();
        if (!p || p.bankrupt) { endTurn(); return; }
        if (p.inJail) {
          if (p.jailCards > 0) { useJailCard(); return; }
          const level = AI.level(p.level);
          if (level === "expert" && p.money >= jailFine()) { payJail(); return; }
          if (level === "hard" && p.money >= jailFine() + 100 && p.jailTurns >= 1) { payJail(); return; }
          if (level === "normal" && p.money >= jailFine() + 200 && p.jailTurns >= 2) { payJail(); return; }
          if (level === "easy" && p.money >= jailFine() * 3 && p.jailTurns >= 3) { payJail(); return; }
        }
        onRoll();
      }, pause);
      return;
    }

    if (state.phase === "buy") {
      const idx = state.pendingBuy;
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "buy" || state.pendingBuy !== idx) return;
        if (cpuShouldBuy(cur(), idx)) buyProperty();
        else skipBuy();
      }, pause);
      return;
    }

    if (state.phase === "end") {
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "end") return;
        const p = cur();
        if (!p || p.bankrupt) { endTurn(); return; }
        if (cpuUnmortgageOnce(p)) return;
        if (cpuBuildOnce(p)) return;
        endTurn();
      }, pause);
    }
  }

  /* ------------------------------ public API ------------------------------ */

  window.MonoEngine = {
    init, restore, destroy, render, resetCpuBuild,
    get state() { return state; },
    get api() { return apiRef; },
    get root() { return rootRef; },
    cur, activePlayers, ownerOf, groupSpaces, ownsGroup, countType, netWorth, ownedList,
    netMode, isNetBoot, localSeatIndex, controlsSeat, canActNow,
    rebuildBankStock, sellBuilding, addMoney, liquidate, charge, bankrupt, checkGameOver,
    passGo, moveTo, moveBy, sendToJail, rentFor, offerPurchase, resolveLanding,
    drawCard, finishStep, onRoll, applyRoll, rollInJail, applyJailRoll, payJail,
    useJailCard, endTurn, buyProperty, skipBuy, runAuction, settleBankQueue,
    canBuild, buildHouse, sellHouse, mortgage, unmortgage,
    openTrade, showPropertyDetails, tradeAssetValue, tradePropertyValue, tradeBundleValue,
    cpuAcceptsTrade, tradeCardHTML,
    auctionLimit, askAuctionBid,
    cpuReserve, propertyBuyValue, cpuShouldBuy, cpuUnmortgageOnce, cpuBuildOnce, spaceCanBuild,
    jailFine, wait, syncCpu,
  };
})();
