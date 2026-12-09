/* ==========================================================================
   MONOPOLY PLUS - rules engine
   Exact 40-square economy, 16+16 cards, 2-6 seats, auctions, trading,
   mortgages, bankruptcy, Classic/Speed Die and the six source house rules.
   Pure state: no DOM is created here. The view only reads this module.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const AI = BG.ai;
  const D = window.MonoData;
  const A = window.MonoArt;
  const {
    SPACES, CHANCE, CHEST, BANK, GO_SALARY, GO_BONUS, JAIL_FINE,
    PLAYER_COLORS, DEFAULT_OPTIONS, BOARDS,
  } = D;

  const CARDS = {};
  CHANCE.concat(CHEST).forEach((card) => { CARDS[card.id] = card; });
  const OWN_TYPES = { prop: 1, rail: 1, utility: 1 };

  let state = null;
  let apiRef = null;
  let rootRef = null;
  let aiRunner = null;
  let auctionSerial = 0;
  let tradeResponder = null;
  let gameOverSent = false;
  let preparedRoll = null;

  /* ------------------------------ helpers ------------------------------ */

  function money(value) { return A.money(value); }
  function esc(value) { return U.escape(String(value == null ? "" : value)); }
  function net() { return apiRef && apiRef.net && apiRef.net.enabled ? apiRef.net : null; }
  function netMode() { return !!net(); }
  function isNetBoot() { return !!(net() && net().boot); }
  function localSeatIndex() {
    const n = net();
    if (!n) return null;
    return Number.isInteger(n.seat) ? n.seat : -1;
  }
  function controlsSeat(index) {
    if (!state || state.over) return false;
    const player = state.players[index];
    if (!player || player.bankrupt) return false;
    if (AI.isCpu(player)) return AI.autoAllowed(apiRef, player);
    const local = localSeatIndex();
    return local == null || local === index;
  }
  function canActNow() {
    return !!(state && !state.over && cur() && !cur().bankrupt && controlsSeat(state.current));
  }
  function cur() { return state ? state.players[state.current] : null; }
  function playerAt(index) { return state ? state.players[index] : null; }
  function activePlayers() { return state ? state.players.filter((p) => !p.bankrupt) : []; }
  function isOwnable(space) { return !!(space && OWN_TYPES[space.type]); }
  function recAt(idx) { return state && state.props ? state.props[idx] : null; }
  function ownerOf(idx) {
    const rec = recAt(idx);
    return rec && rec.owner != null ? state.players[rec.owner] : null;
  }
  function groupSpaces(group) {
    const list = [];
    SPACES.forEach((space, idx) => { if (space.group === group) list.push({ space, idx }); });
    return list;
  }
  function groupRecords(player, group) {
    return groupSpaces(group).map(({ idx }) => ({ idx, rec: recAt(idx) })).filter((item) => item.rec);
  }
  function ownsGroup(player, group) {
    if (!player) return false;
    const list = groupRecords(player, group);
    return list.length > 0 && list.every(({ rec }) => rec.owner === player.index);
  }
  function groupComplete(idx) {
    const space = SPACES[idx];
    if (!space || !space.group || space.type !== "prop") return false;
    return ownsGroup(ownerOf(idx), space.group);
  }
  function countType(player, type) {
    if (!player) return 0;
    return state.props.reduce((sum, rec, idx) => {
      return sum + (rec && rec.owner === player.index && SPACES[idx].type === type ? 1 : 0);
    }, 0);
  }
  function ownedList(player) {
    const list = [];
    if (!player || !state) return list;
    state.props.forEach((rec, idx) => {
      if (rec && rec.owner === player.index) list.push({ idx, rec, space: SPACES[idx] });
    });
    return list;
  }
  function netWorth(player) {
    if (!player) return 0;
    let total = player.money || 0;
    ownedList(player).forEach(({ space, rec }) => {
      total += rec.mortgaged ? (space.mortgage || 0) : (space.price || 0);
      if (!rec.mortgaged && space.type === "prop" && rec.houses > 0) {
        total += rec.houses === 5
          ? (space.hotelCost || 0) + (space.houseCost || 0) * 4
          : (space.houseCost || 0) * rec.houses;
      }
    });
    return total;
  }
  function cashValue(player) { return player ? player.money : 0; }
  function jailFineValue() { return JAIL_FINE; }

  function log(text, kind) {
    if (!state) return;
    state.log.unshift({ text: String(text || ""), kind: kind || "", at: Date.now() });
    if (state.log.length > 36) state.log.length = 36;
    if (apiRef && typeof apiRef.log === "function" && !isNetBoot()) {
      try { apiRef.log(text, kind); } catch (err) { /* host log must never break play */ }
    }
  }

  function setStatus(text, tone) {
    if (apiRef && typeof apiRef.setStatus === "function" && !isNetBoot()) {
      try { apiRef.setStatus(text, tone); } catch (err) { /* noop */ }
    }
  }

  function moneyText(value) { return money(value); }

  function shuffle(list) {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  function sanitizeOptions(raw) {
    const opts = Object.assign({}, DEFAULT_OPTIONS, raw || {});
    opts.board = BOARDS[opts.board] ? opts.board : "classic";
    opts.rules = opts.rules === "speed" ? "speed" : "classic";
    [
      "houseFreeParking", "houseGo", "houseSnakeEyes",
      "houseAuctions", "houseWealth", "houseImprovements",
    ].forEach((key) => { opts[key] = !!opts[key]; });
    return opts;
  }

  /* ------------------------------ boot / restore ------------------------------ */

  function init(root, api, options) {
    rootRef = root || null;
    apiRef = api || null;
    if (aiRunner) aiRunner.clear();
    aiRunner = AI.runner();
    gameOverSent = false;
    auctionSerial = 0;
    preparedRoll = null;

    const opts = sanitizeOptions(options || (api && api.options) || {});
    const roster = (api && api.players ? api.players : []).slice(0, 6);
    if (roster.length < 2) {
      roster.push({ name: "لاعب 2", type: "human", level: "normal" });
    }

    const players = roster.map((item, index) => {
      const profile = item && item.profile && typeof item.profile === "object" ? item.profile : null;
      return {
        index,
        name: (item && item.name) || "لاعب " + (index + 1),
        type: item && item.type === "cpu" ? "cpu" : "human",
        level: AI.level(item && item.level),
        isCpu: !!(item && (item.type === "cpu" || item.isCpu)),
        /* Keep the avatar id separate from the emoji fallback: the host roster
           exposes `avatar` as an emoji, while site art is rendered from the id. */
        avatar: (item && item.avatar) || "",
        avatarId: (item && (item.avatarId || (profile && profile.avatar))) || "",
        profile: profile ? { avatar: profile.avatar || "", color: profile.color || "", name: profile.name || "" } : null,
        profileColor: (item && (item.profileColor || (profile && profile.color))) || "",
        color: PLAYER_COLORS[index % PLAYER_COLORS.length],
        token: index % 6,
        money: BANK.startCash,
        pos: 0,
        inJail: false,
        jailTurns: 0,
        jailCards: 0,
        jailCardIds: [],
        bankrupt: false,
      };
    });

    state = {
      version: 2,
      config: opts,
      players,
      current: 0,
      turn: 1,
      round: 1,
      phase: "roll",
      dice: null,
      speedTotal: null,
      lastMove: null,
      doubles: 0,
      bonusRoll: false,
      pendingBuy: null,
      props: SPACES.map((space) => (OWN_TYPES[space.type]
        ? { owner: null, houses: 0, mortgaged: false }
        : null)),
      bank: { houses: BANK.houses, hotels: BANK.hotels },
      pot: opts.houseFreeParking ? BANK.freeParkingPot : 0,
      decks: {
        chance: shuffle(CHANCE.map((card) => card.id)),
        chest: shuffle(CHEST.map((card) => card.id)),
      },
      discard: { chance: [], chest: [] },
      notice: "مرحبًا في مونوبولي. ارمِ النرد لتبدأ.",
      lastRent: 0,
      lastCard: null,
      taxChoice: null,
      goChoice: null,
      chanceOffer: null,
      auction: null,
      over: false,
      winner: null,
      overReason: "",
      log: [],
      startedAt: Date.now(),
    };

    log("بدأت اللعبة بـ<strong>" + players.length + "</strong> لاعبين — رصيد البداية <strong>" + money(BANK.startCash) + "</strong>.", "good");
    setStatus("دور " + players[0].name, "live");
    commit();
  }

  function restore(saved) {
    if (!saved || typeof saved !== "object") return;
    if (aiRunner) aiRunner.clear();
    auctionSerial++;
    preparedRoll = null;
    state = saved;
    state.config = sanitizeOptions(state.config);
    state.players = (state.players || []).slice(0, 6).map((p, index) => Object.assign({
      index, name: "لاعب " + (index + 1), type: "human", level: "normal",
      isCpu: false, color: PLAYER_COLORS[index % PLAYER_COLORS.length], token: index,
      money: BANK.startCash, pos: 0, inJail: false, jailTurns: 0,
      jailCards: 0, jailCardIds: [], bankrupt: false,
    }, p, { index }));
    state.props = (state.props || []).slice(0, 40);
    while (state.props.length < 40) {
      const space = SPACES[state.props.length];
      state.props.push(OWN_TYPES[space.type] ? { owner: null, houses: 0, mortgaged: false } : null);
    }
    state.bank = Object.assign({ houses: BANK.houses, hotels: BANK.hotels }, state.bank || {});
    state.decks = Object.assign({ chance: [], chest: [] }, state.decks || {});
    state.discard = Object.assign({ chance: [], chest: [] }, state.discard || {});
    state.log = Array.isArray(state.log) ? state.log.slice(0, 36) : [];
    state.dice = Array.isArray(state.dice) ? state.dice : null;
    state.lastMove = null;
    state.lastCard = null;
    state.taxChoice = null;
    state.goChoice = null;
    state.chanceOffer = null;
    if (state.auction) {
      state.auction.asking = null;
      state.auction.awaiting = null;
    }
    state.phase = state.phase || "roll";
    state.current = Math.max(0, Math.min(state.players.length - 1, Number(state.current) || 0));
    gameOverSent = !!state.over;
    render();
  }

  function destroy() {
    if (aiRunner) aiRunner.clear();
    aiRunner = null;
    tradeResponder = null;
    preparedRoll = null;
    state = null;
    apiRef = null;
    rootRef = null;
  }

  function render() {
    if (window.MonoView && typeof window.MonoView.render === "function") {
      try { window.MonoView.render(); } catch (err) { console.warn(err); }
    }
    syncCpu();
  }

  function commit() {
    if (!state) return;
    render();
    const n = net();
    if (n && !isNetBoot() && typeof n.sendState === "function") {
      try { n.sendState(); } catch (err) { /* the host retries on its own tick */ }
    }
  }

  /* ------------------------------ movement ------------------------------ */

  function assignProperty(idx, player, cost) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!space || !rec) return;
    if (cost != null) player.money -= cost;
    rec.owner = player.index;
    rec.houses = 0;
    rec.mortgaged = false;
    log("<strong>" + esc(player.name) + "</strong> اشترى <strong>" + esc(space.name) + "</strong> مقابل " + money(cost || 0) + ".", "good");
  }

  function moveTo(player, target, options) {
    const opts = options || {};
    if (!player || player.bankrupt) return;
    const old = player.pos;
    const dest = ((Number(target) % 40) + 40) % 40;
    if (opts.collectGo !== false && dest < old && !opts.noSalary) {
      player.money += GO_SALARY;
      log("<strong>" + esc(player.name) + "</strong> مرّ بنقطة البداية وقبض " + money(GO_SALARY) + ".", "good");
    }
    if (state) {
      state.lastMove = {
        player: player.index,
        from: old,
        to: dest,
        dir: opts.dir === 0 ? 0 : (opts.dir === -1 ? -1 : 1),
        kind: opts.kind || "",
        at: Date.now(),
      };
    }
    player.pos = dest;
  }

  function sendToJail(player, reason) {
    if (!player) return;
    const from = player.pos;
    if (state) {
      state.lastMove = {
        player: player.index,
        from,
        to: 10,
        dir: 0,
        kind: "jail",
        at: Date.now(),
      };
    }
    player.pos = 10;
    player.inJail = true;
    player.jailTurns = 0;
    state.doubles = 0;
    state.bonusRoll = false;
    state.phase = "end";
    state.notice = esc(player.name) + " في السجن" + (reason ? " — " + reason : ".");
    log("<strong>" + esc(player.name) + "</strong> انتقل إلى السجن.", "warn");
    setStatus("السجن: " + player.name, "warn");
  }

  /* ------------------------------ dice ------------------------------ */

  function rollDie() { return 1 + Math.floor(Math.random() * 6); }

  function weightedTotal(spec) {
    const total = spec.weights.reduce((sum, weight) => sum + weight, 0);
    let roll = Math.random() * total;
    for (let i = 0; i < spec.weights.length; i++) {
      roll -= spec.weights[i];
      if (roll < 0) return spec.min + i;
    }
    return spec.max;
  }

  function rollPair() {
    if (state.config.rules === "speed") {
      const total = weightedTotal(D.DICE.speed);
      const d1 = Math.max(1, Math.min(6, total - 6));
      const d2 = Math.max(1, Math.min(9, total - d1));
      return { d1, d2, total, speed: true };
    }
    const d1 = rollDie();
    const d2 = rollDie();
    return { d1, d2, total: d1 + d2, speed: false };
  }

  /* The view needs the settled dice faces before it tumbles them. prepareRoll
     fixes the pair without touching the board; applyRoll commits the move once
     the animation finishes (see MonoView.animateRoll). */
  function prepareRoll() {
    if (!state || state.over) return null;
    const player = cur();
    if (!player || player.bankrupt || state.phase !== "roll") return null;
    if (!AI.isCpu(player) && !controlsSeat(player.index)) return null;
    if (!preparedRoll) preparedRoll = rollPair();
    return preparedRoll;
  }

  function applyRoll(pair) {
    if (!state || state.over) return false;
    const player = cur();
    if (!player || player.bankrupt || state.phase !== "roll") return false;
    const data = pair || preparedRoll;
    if (!data) return false;
    preparedRoll = null;
    state.dice = [data.d1, data.d2];
    state.speedTotal = data.speed ? data.total : null;

    if (player.inJail) {
      rollInJail(player, data);
      return true;
    }

    state.doubles = data.speed ? 0 : (data.d1 === data.d2 ? state.doubles + 1 : 0);
    if (!data.speed && state.doubles >= 3) {
      state.doubles = 0;
      state.dice = [data.d1, data.d2];
      state.notice = "ثلاثة أزواج متتالية! إلى السجن مباشرة.";
      sendToJail(player, "ثلاثة أزواج");
      commit();
      return true;
    }

    if (!data.speed && data.d1 === data.d2) {
      if (state.config.houseSnakeEyes && data.d1 === 1 && data.d2 === 1) {
        player.money += BANK.snakeEyes;
        log("<strong>" + esc(player.name) + "</strong> رمى عنكبوتين وقبض " + money(BANK.snakeEyes) + " (قاعدة العنكبوت).", "good");
      }
      state.bonusRoll = true;
    }

    state.phase = "moving";
    state.notice = esc(player.name) + " رمى " + data.total + ".";
    moveTo(player, player.pos + data.total, { collectGo: true });
    log("<strong>" + esc(player.name) + "</strong> رمى النرد: <strong>" + data.d1 + " + " + data.d2 + " = " + data.total + "</strong>.", "");
    resolveLanding(player, {});
    return true;
  }

  function onRoll() {
    const pair = prepareRoll();
    if (!pair) return false;
    const apply = () => applyRoll(pair);
    if (window.MonoView && typeof window.MonoView.animateRoll === "function") {
      window.MonoView.animateRoll(pair, apply);
    } else {
      apply();
    }
    return true;
  }

  function rollInJail(player, pair) {
    const isDouble = !pair.speed && pair.d1 === pair.d2;
    if (isDouble) {
      player.inJail = false;
      player.jailTurns = 0;
      state.doubles = 0;
      state.bonusRoll = false;
      state.phase = "moving";
      state.notice = esc(player.name) + " خرج من السجن بزوج " + pair.total + ".";
      log("<strong>" + esc(player.name) + "</strong> خرج من السجن برمي زوج.", "good");
      moveTo(player, player.pos + pair.total, { collectGo: true });
      resolveLanding(player, {});
      return;
    }

    player.jailTurns += 1;
    if (player.jailTurns >= 3) {
      const fine = JAIL_FINE;
      if (player.money < fine) {
        if (!raiseFunds(player, fine)) {
          bankrupt(player, null, "تعذّر دفع كفالة الخروج من السجن");
          commit();
          return;
        }
      }
      payBank(player, fine, "كفالة السجن", true);
      player.inJail = false;
      player.jailTurns = 0;
      state.phase = "moving";
      state.notice = esc(player.name) + " دفع كفالة " + money(fine) + " بعد ثلاث محاولات.";
      log("<strong>" + esc(player.name) + "</strong> دفع كفالة السجن " + money(fine) + ".", "warn");
      moveTo(player, player.pos + pair.total, { collectGo: true });
      resolveLanding(player, {});
      return;
    }

    state.phase = "end";
    state.notice = "محاولة فاشلة (" + player.jailTurns + "/3). يمكنك دفع الكفالة أو استخدام بطاقة.";
    commit();
  }

  /* ------------------------------ landing ------------------------------ */

  function resolveLanding(player, options, depth) {
    if (!state || state.over || !player || player.bankrupt) return;
    const opts = options || {};
    const guard = depth || 0;
    if (guard > 12) { state.phase = "end"; commit(); return; }
    const idx = player.pos;
    const space = SPACES[idx];
    state.pendingBuy = null;

    if (!space) { finishResolution(); return; }

    if (isOwnable(space)) {
      const rec = recAt(idx);
      if (!rec || rec.owner == null) {
        if (state.config.houseAuctions) {
          log("<strong>" + esc(space.name) + "</strong> تُطرح في مزاد (قاعدة الإيجارات والمزادات).", "");
          startAuction(idx, "قاعدة الإيجارات والمزادات");
          return;
        }
        state.phase = "buy";
        state.pendingBuy = idx;
        state.notice = "يمكنك شراء " + space.name + " مقابل " + money(space.price) + ".";
        setStatus("فرصة شراء: " + space.name, "live");
        commit();
        return;
      }
      if (rec.owner === player.index) {
        state.notice = "هذه الملكية لك: " + space.name + ".";
        finishResolution();
        return;
      }
      const owner = state.players[rec.owner];
      if (owner && owner.inJail && state.config.houseAuctions) {
        state.notice = "المالك في السجن — لا إيجار بموجب قاعدة الإيجارات والمزادات.";
        log("<strong>" + esc(owner.name) + "</strong> في السجن؛ لا إيجار على " + esc(space.name) + ".", "");
        finishResolution();
        return;
      }
      if (rec.mortgaged) {
        state.notice = "العقار مرهون — لا إيجار.";
        finishResolution();
        return;
      }
      let rent = rentFor(idx, opts.rollTotal || state.dice ? (opts.rollTotal || (state.dice ? state.dice[0] + state.dice[1] : 0)) : 0, opts);
      if (rent <= 0) { finishResolution(); return; }
      if (opts.doubleRent) rent *= 2;
      state.lastRent = rent;
      state.notice = "إيجار " + space.name + ": " + money(rent) + " لصالح " + owner.name + ".";
      log("<strong>" + esc(player.name) + "</strong> دفع إيجار <strong>" + money(rent) + "</strong> إلى <strong>" + esc(owner.name) + "</strong> على " + esc(space.name) + ".", "warn");
      const paid = payPlayer(player, rent, owner, "إيجار " + space.name);
      if (paid) setStatus("إيجار " + money(rent), "warn");
      finishResolution();
      return;
    }

    if (space.type === "tax") {
      if (space.percent > 0) {
        state.phase = "tax";
        state.taxChoice = {
          player: player.index,
          flat: space.tax,
          percent: space.percent,
          percentValue: Math.round(netWorth(player) * space.percent / 100),
          name: space.name,
        };
        state.notice = "اختر طريقة دفع " + space.name + ".";
        commit();
        return;
      }
      state.notice = "دفع " + space.name + ": " + money(space.tax) + ".";
      log("<strong>" + esc(player.name) + "</strong> دفع " + esc(space.name) + " " + money(space.tax) + ".", "warn");
      payBank(player, space.tax, space.name, true);
      finishResolution();
      return;
    }

    if (space.type === "chance" || space.type === "chest") {
      if (space.type === "chance" && state.config.houseGo) {
        state.phase = "chanceOffer";
        state.chanceOffer = { player: player.index };
        state.notice = "قاعدة انطلق والحركة: يمكنك اختيار عدم سحب بطاقة فرصة.";
        commit();
        return;
      }
      drawCard(space.type, player);
      return;
    }

    if (space.type === "go") {
      if (state.config.houseGo) {
        state.phase = "goChoice";
        state.goChoice = { player: player.index };
        state.notice = "قاعدة انطلق والحركة: اقبض 400 أو انتقل إلى أي مربع.";
        commit();
        return;
      }
      if (opts.fromCard) {
        state.notice = "وصلت إلى نقطة البداية.";
        finishResolution();
        return;
      }
      player.money += GO_BONUS;
      log("<strong>" + esc(player.name) + "</strong> هبط على نقطة البداية وقبض مكافأة " + money(GO_BONUS) + ".", "good");
      state.notice = "هبطت على نقطة البداية: مكافأة " + money(GO_BONUS) + ".";
      finishResolution();
      return;
    }

    if (space.type === "free") {
      if (state.config.houseFreeParking && state.pot > 0) {
        const jackpot = state.pot;
        state.pot = 0;
        player.money += jackpot;
        log("<strong>" + esc(player.name) + "</strong> جمع صندوق الموقف المجاني: " + money(jackpot) + ".", "good");
        state.notice = "الموقف المجاني: قبضت " + money(jackpot) + ".";
      } else {
        state.notice = "الموقف المجاني — استرح هنا.";
      }
      finishResolution();
      return;
    }

    if (space.type === "gotojail") {
      sendToJail(player, "الهبوط على اذهب إلى السجن");
      commit();
      return;
    }

    if (space.type === "jail") {
      state.notice = "زيارة فقط — أنت حر.";
      finishResolution();
      return;
    }

    finishResolution();
  }

  function rentFor(idx, roll, options) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!space || !rec || rec.owner == null || rec.mortgaged) return 0;
    const owner = state.players[rec.owner];
    if (!owner) return 0;
    if (space.type === "prop") {
      let rent = space.rent[rec.houses] || 0;
      if (rec.houses === 0 && ownsGroup(owner, space.group)) rent *= 2;
      return rent;
    }
    if (space.type === "rail") {
      return space.rent[Math.max(0, countType(owner, "rail") - 1)] || 0;
    }
    if (space.type === "utility") {
      const factor = countType(owner, "utility") >= 2 ? 10 : 4;
      if (options && options.utilityTen) return 10 * (roll || 7);
      return factor * (roll || 7);
    }
    return 0;
  }

  function finishResolution() {
    if (!state || state.over) return;
    const player = cur();
    if (!player || player.bankrupt) { advanceTurn(); return; }
    maybeWealthWin();
    if (state.over) { commit(); return; }
    if (state.bonusRoll) {
      state.bonusRoll = false;
      state.phase = "roll";
      state.notice = "زهر مزدوج: لك دور إضافي.";
      setStatus("دور إضافي: " + player.name, "live");
    } else {
      state.phase = "end";
      setStatus("دور " + player.name + " — أنهِ الدور", "live");
    }
    commit();
  }

  /* ------------------------------ cards ------------------------------ */

  function drawCard(deckName, player) {
    if (!state || !player) return null;
    const deckKey = deckName === "chest" ? "chest" : "chance";
    let list = state.decks[deckKey];
    if (!list.length) {
      list = shuffle(state.discard[deckKey].slice());
      state.discard[deckKey] = [];
      state.decks[deckKey] = list;
    }
    if (!list.length) return null;
    const id = list.shift();
    const card = CARDS[id];
    if (!card) return null;
    state.lastCard = { deck: deckKey, id, text: card.text, en: card.en, player: player.index, at: Date.now() };
    log("<strong>" + esc(player.name) + "</strong> سحب بطاقة " + (deckKey === "chance" ? "فرصة" : "صندوق المجتمع") + ".", "");
    applyCard(card, player, deckKey);
    if (card.kind !== "jailCard") state.discard[deckKey].push(id);
    return card;
  }

  function applyCard(card, player, deckKey) {
    if (!card || !player) return;
    const resolve = (options) => resolveLanding(player, options || {}, 1);

    if (card.kind === "jailCard") {
      player.jailCards += 1;
      player.jailCardIds.push(card.id);
      state.notice = "حصلت على بطاقة الخروج من السجن.";
      finishResolution();
      return;
    }

    if (card.kind === "advance") {
      moveTo(player, card.to, { collectGo: !!card.collectGo });
      resolve({ fromCard: true });
      return;
    }

    if (card.kind === "jail") {
      sendToJail(player, "بطاقة");
      commit();
      return;
    }

    if (card.kind === "back") {
      moveTo(player, player.pos - (card.steps || 3), { collectGo: false, dir: -1 });
      resolve({ fromCard: true });
      return;
    }

    if (card.kind === "nearest") {
      let dest = player.pos;
      for (let step = 1; step <= 40; step++) {
        const idx = (player.pos + step) % 40;
        if (SPACES[idx].type === card.target) { dest = idx; break; }
      }
      moveTo(player, dest, { collectGo: true });
      resolve({
        doubleRent: !!card.doubleRent,
        utilityTen: !!card.utilityTen,
        rollTotal: state.dice ? state.dice[0] + state.dice[1] : 7,
        fromCard: true,
      });
      return;
    }

    if (card.kind === "gain") {
      player.money += card.amount;
      state.notice = "قبضت " + money(card.amount) + " من البنك.";
      log("<strong>" + esc(player.name) + "</strong> قبض " + money(card.amount) + " من البنك.", "good");
      finishResolution();
      return;
    }

    if (card.kind === "fine") {
      state.notice = "غرامة " + money(card.amount) + ".";
      log("<strong>" + esc(player.name) + "</strong> دفع غرامة " + money(card.amount) + ".", "warn");
      payBank(player, card.amount, "غرامة", true);
      finishResolution();
      return;
    }

    if (card.kind === "repairs") {
      let houses = 0;
      let hotels = 0;
      ownedList(player).forEach(({ rec, space }) => {
        if (space.type !== "prop") return;
        if (rec.houses === 5) hotels += 1;
        else houses += rec.houses;
      });
      const bill = houses * card.house + hotels * card.hotel;
      state.notice = "إصلاحات: " + houses + " منازل و" + hotels + " فنادق — " + money(bill) + ".";
      log("<strong>" + esc(player.name) + "</strong> دفع إصلاحات " + money(bill) + ".", "warn");
      payBank(player, bill, "إصلاحات", true);
      finishResolution();
      return;
    }

    if (card.kind === "payEach") {
      const others = activePlayers().filter((p) => p.index !== player.index);
      log("<strong>" + esc(player.name) + "</strong> يدفع " + money(card.amount) + " لكل لاعب.", "warn");
      for (const other of others) {
        if (player.bankrupt) break;
        payPlayer(player, card.amount, other, "بطاقة");
      }
      state.notice = "دفعت " + money(card.amount) + " لكل لاعب.";
      finishResolution();
      return;
    }

    if (card.kind === "collectEach") {
      const others = activePlayers().filter((p) => p.index !== player.index);
      log("<strong>" + esc(player.name) + "</strong> يقبض " + money(card.amount) + " من كل لاعب.", "good");
      for (const other of others) {
        if (other.bankrupt) continue;
        payPlayer(other, card.amount, player, "عيد ميلاد");
      }
      state.notice = "قبضت " + money(card.amount) + " من كل لاعب.";
      finishResolution();
      return;
    }

    finishResolution();
  }

  function dismissCard() {
    if (!state) return;
    state.lastCard = null;
    commit();
  }

  /* ------------------------------ payments ------------------------------ */

  function payBank(player, amount, reason, toPot) {
    if (!player || player.bankrupt || amount <= 0) return true;
    if (player.money < amount) raiseFunds(player, amount);
    if (player.money < amount) {
      bankrupt(player, null, reason || "عجز عن الدفع");
      return false;
    }
    player.money -= amount;
    if (toPot && state.config.houseFreeParking && amount > 0) {
      state.pot += amount;
    }
    return true;
  }

  function payPlayer(player, amount, creditor, reason) {
    if (!player || player.bankrupt || amount <= 0) return true;
    if (player.money < amount) raiseFunds(player, amount);
    if (player.money < amount) {
      bankrupt(player, creditor, reason || "عجز عن الدفع");
      return false;
    }
    player.money -= amount;
    if (creditor && !creditor.bankrupt) creditor.money += amount;
    else if (state.config.houseFreeParking) state.pot += amount;
    return true;
  }

  function raiseFunds(player, target) {
    if (!player || player.bankrupt) return false;
    let guard = 0;
    while (player.money < target && guard++ < 240) {
      const own = ownedList(player);
      const withHouses = own.filter(({ rec }) => rec.houses > 0);
      if (withHouses.length) {
        withHouses.sort((a, b) => b.rec.houses - a.rec.houses || (b.space.houseCost || 0) - (a.space.houseCost || 0));
        const sellable = withHouses.find(({ rec }) => rec.houses < 5 || state.bank.houses >= 4);
        if (sellable && sellBuilding(sellable.idx, true)) continue;
      }
      const mortgageable = own.filter(({ rec }) => !rec.mortgaged && rec.houses === 0);
      if (mortgageable.length) {
        mortgageable.sort((a, b) => (a.space.mortgage || 0) - (b.space.mortgage || 0));
        mortgageProperty(mortgageable[0].idx, true);
        continue;
      }
      break;
    }
    return player.money >= target;
  }

  function maybeWealthWin() {
    if (!state || state.over || !state.config.houseWealth) return;
    const contender = activePlayers().find((p) => netWorth(p) >= BANK.wealthTarget);
    if (contender) {
      state.over = true;
      state.winner = contender.index;
      state.phase = "over";
      state.overReason = "بلغ " + contender.name + " هدف الثروة " + money(BANK.wealthTarget) + ".";
      log("<strong>" + esc(contender.name) + "</strong> بلغ هدف الثروة وفاز!", "good");
      announceOver();
    }
  }

  function checkGameOver() {
    if (!state || state.over) return false;
    const alive = activePlayers();
    if (alive.length <= 1) {
      state.over = true;
      state.phase = "over";
      state.winner = alive.length ? alive[0].index : null;
      state.overReason = alive.length ? "آخر لاعب صامد في اللعبة." : "انتهت اللعبة.";
      log("<strong>" + esc(alive.length ? alive[0].name : "لا أحد") + "</strong> فاز باللعبة!", "good");
      announceOver();
      return true;
    }
    return false;
  }

  function announceOver() {
    if (gameOverSent) return;
    gameOverSent = true;
    const winner = state.winner != null ? state.players[state.winner] : null;
    const standings = state.players
      .slice()
      .sort((a, b) => Number(a.bankrupt) - Number(b.bankrupt) || netWorth(b) - netWorth(a))
      .map((p) => ({ name: p.name + (p.bankrupt ? " (مفلس)" : ""), value: money(netWorth(p)) }));
    setStatus("انتهت اللعبة", "over");
    if (apiRef && typeof apiRef.gameOver === "function" && !isNetBoot()) {
      try {
        apiRef.gameOver({
          title: "انتهت لعبة مونوبولي",
          text: state.overReason || "",
          winner: winner ? "الفائز: " + winner.name : "",
          icon: "🎩",
          tone: "win",
          standings,
        });
      } catch (err) { /* noop */ }
    }
  }

  function bankrupt(player, creditor, reason) {
    if (!state || !player || player.bankrupt) return;
    ownedList(player).forEach(({ rec }) => {
      if (!rec.houses) return;
      if (rec.houses === 5) {
        state.bank.hotels += 1;
        state.bank.houses = Math.min(BANK.houses, state.bank.houses + 4);
      } else {
        state.bank.houses = Math.min(BANK.houses, state.bank.houses + rec.houses);
      }
      rec.houses = 0;
    });
    player.bankrupt = true;
    player.inJail = false;
    player.jailTurns = 0;
    const cash = player.money;
    player.money = 0;

    const ownAfter = ownedList(player);
    if (creditor && !creditor.bankrupt) {
      creditor.money += cash;
      ownAfter.forEach(({ rec }) => { rec.owner = creditor.index; rec.houses = 0; });
      if (player.jailCardIds && player.jailCardIds.length) {
        creditor.jailCards += player.jailCardIds.length;
        creditor.jailCardIds = creditor.jailCardIds.concat(player.jailCardIds);
        player.jailCardIds = [];
      }
      log("<strong>" + esc(player.name) + "</strong> أفلس لصالح <strong>" + esc(creditor.name) + "</strong>.", "warn");
    } else {
      ownAfter.forEach(({ rec }) => { rec.owner = null; rec.houses = 0; rec.mortgaged = false; });
      (player.jailCardIds || []).forEach((id) => state.discard.chance.push(id));
      player.jailCardIds = [];
      log("<strong>" + esc(player.name) + "</strong> أفلس وأُخرج من اللعبة.", "warn");
    }
    player.jailCards = 0;
    state.notice = player.name + " أفلس" + (reason ? " (" + reason + ")" : "") + ".";
    if (checkGameOver()) return;
    if (state.current === player.index) {
      state.phase = "end";
      commit();
      setTimeout(() => { if (state && !state.over && state.current === player.index) advanceTurn(); }, 650);
    } else {
      commit();
    }
  }

  /* ------------------------------ build / mortgage ------------------------------ */

  function canBuildOn(player, idx, ignoreMoney) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!state || !player || !space || !rec || rec.owner !== player.index) return false;
    if (space.type !== "prop" || rec.houses >= 5 || rec.mortgaged) return false;
    if (state.config.houseImprovements) {
      if (rec.houses === 4 && state.bank.hotels <= 0) return false;
      if (rec.houses < 4 && state.bank.houses <= 0) return false;
      return ignoreMoney || player.money >= (space.houseCost || 0);
    }
    if (!ownsGroup(player, space.group)) return false;
    const group = groupRecords(player, space.group);
    if (group.some(({ rec: item }) => item.mortgaged || item.owner !== player.index)) return false;
    const minHouses = Math.min.apply(null, group.map(({ rec: item }) => item.houses || 0));
    if (rec.houses > minHouses) return false;
    if (rec.houses === 4) {
      if (state.bank.hotels <= 0) return false;
    } else if (state.bank.houses <= 0) return false;
    return ignoreMoney || player.money >= (space.houseCost || 0);
  }

  function canBuild(recOrIdx, idxMaybe) {
    let idx = typeof recOrIdx === "number" ? recOrIdx : idxMaybe;
    const player = state ? cur() : null;
    return canBuildOn(player, idx, true);
  }

  function buildHouse(idx) {
    if (!state || state.over) return false;
    const player = cur();
    if (!canActNow() || !canBuildOn(player, idx, false)) return false;
    const space = SPACES[idx];
    const rec = recAt(idx);
    const cost = space.houseCost || 0;
    if (player.money < cost) return false;
    if (rec.houses === 4) {
      if (state.bank.hotels <= 0) return false;
      state.bank.hotels -= 1;
      state.bank.houses += 4;
      rec.houses = 5;
      log("<strong>" + esc(player.name) + "</strong> بنى فندقًا على <strong>" + esc(space.name) + "</strong> مقابل " + money(cost) + ".", "good");
    } else {
      if (state.bank.houses <= 0) return false;
      state.bank.houses -= 1;
      rec.houses += 1;
      log("<strong>" + esc(player.name) + "</strong> بنى منزلًا على <strong>" + esc(space.name) + "</strong> مقابل " + money(cost) + ".", "good");
    }
    player.money -= cost;
    state.notice = "بناء على " + space.name + ".";
    commit();
    return true;
  }

  function balancedForSell(player, idx) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!space || !rec || rec.houses <= 0) return false;
    if (state.config.houseImprovements) return true;
    const group = groupRecords(player, space.group);
    const maxHouses = Math.max.apply(null, group.map(({ rec: item }) => item.houses || 0));
    return rec.houses >= maxHouses;
  }

  function sellBuilding(idx, silent) {
    const rec = recAt(idx);
    const space = SPACES[idx];
    if (!rec || !space || rec.houses <= 0) return false;
    const player = state.players[rec.owner];
    if (!player) return false;
    if (!silent && !canActNow()) return false;
    if (!silent && !balancedForSell(player, idx)) return false;
    if (rec.houses === 5) {
      if (state.bank.houses < 4) return false;
      state.bank.hotels += 1;
      state.bank.houses -= 4;
      player.money += Math.floor((space.hotelCost || space.houseCost || 0) / 2);
      rec.houses = 4;
      if (!silent) log("<strong>" + esc(player.name) + "</strong> باع فندق <strong>" + esc(space.name) + "</strong>.", "warn");
    } else {
      state.bank.houses = Math.min(BANK.houses, state.bank.houses + 1);
      player.money += Math.floor((space.houseCost || 0) / 2);
      rec.houses -= 1;
      if (!silent) log("<strong>" + esc(player.name) + "</strong> باع منزلًا من <strong>" + esc(space.name) + "</strong>.", "warn");
    }
    if (!silent) { state.notice = "بيع مبنى من " + space.name + "."; commit(); }
    return true;
  }

  function sellHouse(idx) { return sellBuilding(idx, false); }

  function canMortgageOn(player, idx) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!state || !player || !space || !rec || rec.owner !== player.index || rec.mortgaged) return false;
    if (space.type === "prop" && !state.config.houseImprovements) {
      const group = groupRecords(player, space.group);
      if (group.some(({ rec: item }) => item.houses > 0)) return false;
    }
    return rec.houses === 0;
  }

  function canMortgage(recOrIdx, idxMaybe) {
    return canMortgageOn(cur(), typeof recOrIdx === "number" ? recOrIdx : idxMaybe);
  }

  function mortgageProperty(idx, silent) {
    const rec = recAt(idx);
    const space = SPACES[idx];
    if (!rec || !space) return false;
    const player = state.players[rec.owner];
    if (!player || !canMortgageOn(player, idx)) return false;
    if (!silent && !canActNow()) return false;
    rec.mortgaged = true;
    player.money += space.mortgage || 0;
    if (!silent) {
      log("<strong>" + esc(player.name) + "</strong> رهن <strong>" + esc(space.name) + "</strong> مقابل " + money(space.mortgage || 0) + ".", "warn");
      state.notice = "رهن " + space.name + ".";
      commit();
    }
    return true;
  }

  function mortgage(idx) { return mortgageProperty(idx, false); }

  function unmortgageCost(space) {
    return Math.round((space.mortgage || 0) * 1.1);
  }

  function canUnmortgageOn(player, idx) {
    const rec = recAt(idx);
    const space = SPACES[idx];
    return !!(state && player && rec && space && rec.owner === player.index && rec.mortgaged && player.money >= unmortgageCost(space));
  }

  function canUnmortgage(recOrIdx, idxMaybe) {
    return canUnmortgageOn(cur(), typeof recOrIdx === "number" ? recOrIdx : idxMaybe);
  }

  function unmortgageProperty(idx, silent) {
    const rec = recAt(idx);
    const space = SPACES[idx];
    if (!rec || !space) return false;
    const player = state.players[rec.owner];
    if (!player || !canUnmortgageOn(player, idx)) return false;
    if (!silent && !canActNow()) return false;
    player.money -= unmortgageCost(space);
    rec.mortgaged = false;
    if (!silent) {
      log("<strong>" + esc(player.name) + "</strong> فك رهن <strong>" + esc(space.name) + "</strong>.", "good");
      state.notice = "فك رهن " + space.name + ".";
      commit();
    }
    return true;
  }

  function unmortgage(idx) { return unmortgageProperty(idx, false); }

  /* ------------------------------ buy / end turn ------------------------------ */

  function buyProperty() {
    if (!state || state.over || state.phase !== "buy") return false;
    const player = cur();
    const idx = state.pendingBuy;
    const space = idx != null ? SPACES[idx] : null;
    if (!player || !space || !controlsSeat(player.index)) return false;
    if (player.money < space.price) {
      if (apiRef && apiRef.toast) apiRef.toast("لا يوجد نقد كافٍ لشراء " + space.name, "warn");
      return false;
    }
    assignProperty(idx, player, space.price);
    state.pendingBuy = null;
    state.notice = "تم شراء " + space.name + ".";
    finishResolution();
    return true;
  }

  function skipBuy() {
    if (!state || state.over || state.phase !== "buy") return false;
    const player = cur();
    const idx = state.pendingBuy;
    if (!player || idx == null || !controlsSeat(player.index)) return false;
    state.pendingBuy = null;
    log("<strong>" + esc(player.name) + "</strong> رفض شراء <strong>" + esc(SPACES[idx].name) + "</strong> — إلى المزاد.", "");
    startAuction(idx, "رفض الشراء المباشر");
    return true;
  }

  function zoneFor(idx) {
    if (idx === 10) return "jail";
    if (idx === 30) return "gotojail";
    return null;
  }

  function advanceTurn() {
    if (!state || state.over) return;
    let next = state.current;
    for (let step = 1; step <= state.players.length; step++) {
      const candidate = (state.current + step) % state.players.length;
      if (!state.players[candidate].bankrupt) { next = candidate; break; }
    }
    if (next <= state.current) state.round += 1;
    state.current = next;
    state.turn += 1;
    state.phase = "roll";
    state.doubles = 0;
    state.bonusRoll = false;
    state.pendingBuy = null;
    state.taxChoice = null;
    state.goChoice = null;
    state.chanceOffer = null;
    state.lastCard = null;
    state.auction = null;
    state.dice = null;
    state.speedTotal = null;
    state.lastMove = null;
    state.lastRent = 0;
    state.notice = "دور " + state.players[next].name + ". ارمِ النرد.";
    log("دور <strong>" + esc(state.players[next].name) + "</strong>.", "");
    setStatus("دور " + state.players[next].name, "live");
    commit();
  }

  function endTurn() {
    if (!state || state.over) return false;
    if (state.phase !== "end") return false;
    const player = cur();
    if (player && player.inJail && state.phase === "end") {
      /* A failed jail attempt still ends the turn. */
    }
    if (player && !AI.isCpu(player) && !controlsSeat(player.index)) return false;
    advanceTurn();
    return true;
  }

  /* ------------------------------ tax / go / chance offers ------------------------------ */

  function chooseTax(percent) {
    if (!state || state.phase !== "tax" || !state.taxChoice) return;
    const info = state.taxChoice;
    const player = state.players[info.player];
    const amount = percent ? info.percentValue : info.flat;
    state.taxChoice = null;
    state.notice = "ضريبة " + (percent ? info.percent + "%" : "ثابتة") + ": " + money(amount) + ".";
    log("<strong>" + esc(player.name) + "</strong> دفع " + money(amount) + " ضريبة دخل.", "warn");
    payBank(player, amount, "ضريبة الدخل", true);
    finishResolution();
  }

  function chooseGo(collect) {
    if (!state || state.phase !== "goChoice" || !state.goChoice) return;
    const player = state.players[state.goChoice.player];
    state.goChoice = null;
    if (collect) {
      player.money += GO_SALARY + GO_BONUS;
      state.notice = "اخترت 400 من نقطة البداية.";
      log("<strong>" + esc(player.name) + "</strong> قبض 400 من نقطة البداية (قاعدة انطلق والحركة).", "good");
      finishResolution();
      return;
    }
    state.phase = "goMove";
    state.notice = "اختر أي مربع للانتقال إليه.";
    commit();
  }

  function chooseGoSquare(idx) {
    if (!state || state.phase !== "goMove") return;
    const player = cur();
    if (!player || (!controlsSeat(player.index) && !AI.isCpu(player))) return;
    const target = Math.max(0, Math.min(39, Number(idx) || 0));
    state.goChoice = null;
    state.phase = "moving";
    state.notice = "انتقلت إلى " + SPACES[target].name + ".";
    moveTo(player, target, { collectGo: false, noSalary: true, dir: 0 });
    log("<strong>" + esc(player.name) + "</strong> استخدم قاعدة انطلق وانتقل إلى <strong>" + esc(SPACES[target].name) + "</strong>.", "");
    resolveLanding(player, {});
  }

  function resolveChanceOffer(draw) {
    if (!state || state.phase !== "chanceOffer" || !state.chanceOffer) return;
    const player = state.players[state.chanceOffer.player];
    state.chanceOffer = null;
    if (draw) { drawCard("chance", player); return; }
    state.notice = "تخطيت سحب بطاقة الفرصة (قاعدة انطلق والحركة).";
    log("<strong>" + esc(player.name) + "</strong> اختار عدم سحب بطاقة فرصة.", "");
    finishResolution();
  }

  /* ------------------------------ jail actions ------------------------------ */

  function payJail() {
    if (!state || state.over) return false;
    const player = cur();
    if (!player || !player.inJail || !controlsSeat(player.index) && !AI.isCpu(player)) return false;
    if (player.money < JAIL_FINE) {
      if (!raiseFunds(player, JAIL_FINE)) {
        bankrupt(player, null, "عجز عن دفع كفالة السجن");
        commit();
        return false;
      }
    }
    payBank(player, JAIL_FINE, "كفالة السجن", true);
    player.inJail = false;
    player.jailTurns = 0;
    state.phase = "roll";
    state.notice = "دفعت كفالة " + money(JAIL_FINE) + " — يمكنك رمي النرد الآن.";
    log("<strong>" + esc(player.name) + "</strong> دفع كفالة السجن " + money(JAIL_FINE) + ".", "warn");
    commit();
    return true;
  }

  function useJailCard() {
    if (!state || state.over) return false;
    const player = cur();
    if (!player || !player.inJail || !player.jailCards) return false;
    if (!controlsSeat(player.index) && !AI.isCpu(player)) return false;
    const id = player.jailCardIds.pop();
    if (id) state.discard[id.indexOf("CC") === 0 ? "chest" : "chance"].push(id);
    player.jailCards = Math.max(0, player.jailCards - 1);
    player.inJail = false;
    player.jailTurns = 0;
    state.phase = "roll";
    state.notice = "استخدمت بطاقة الخروج من السجن.";
    log("<strong>" + esc(player.name) + "</strong> استخدم بطاقة الخروج من السجن.", "good");
    commit();
    return true;
  }

  /* ------------------------------ auctions ------------------------------ */

  function startAuction(idx, cause) {
    const space = SPACES[idx];
    if (!space || !state) return;
    const active = activePlayers().map((p) => p.index);
    if (!active.length) { finishResolution(); return; }
    const order = [];
    for (let step = 0; step < state.players.length; step++) {
      const seat = (state.current + step) % state.players.length;
      if (active.includes(seat)) order.push(seat);
    }
    state.auction = {
      idx,
      cause: cause || "",
      high: 0,
      highSeat: null,
      active,
      passed: [],
      order,
      turn: 0,
      round: 1,
      bidThisRound: false,
      awaiting: null,
      serial: ++auctionSerial,
      closed: false,
    };
    state.phase = "auction";
    state.pendingBuy = null;
    state.notice = "مزاد على " + space.name + " — أعلى مزايدة حالية 0.";
    log("بدأ مزاد على <strong>" + esc(space.name) + "</strong>.", "");
    setStatus("مزاد: " + space.name, "live");
    commit();
  }

  function canDriveAuction() {
    const n = net();
    return !n || n.isHost;
  }

  function auctionNextRound(a) {
    a.active = a.active.filter((seat) => {
      const p = state.players[seat];
      return p && !p.bankrupt;
    });
    if (!a.active.length) {
      finishAuction(null, 0);
      return;
    }
    if (a.highSeat != null && a.active.length === 1 && a.active[0] === a.highSeat) {
      finishAuction(a.highSeat, a.high);
      return;
    }
    if (a.highSeat == null && a.active.length === 1) {
      const seat = a.active[0];
      a.highSeat = seat;
      a.high = 10;
      finishAuction(seat, 10);
      return;
    }
    a.round += 1;
    a.turn = 0;
    a.bidThisRound = false;
    a.order = a.active.slice();
    auctionStep();
  }

  function auctionStep() {
    const a = state && state.auction;
    if (!a || a.closed) return;
    if (!canDriveAuction()) return;
    if (a.awaiting != null) return;

    if (a.turn >= a.order.length) {
      if (!a.bidThisRound && a.highSeat != null) { finishAuction(a.highSeat, a.high); return; }
      if (!a.bidThisRound && a.highSeat == null) { finishAuction(null, 0); return; }
      auctionNextRound(a);
      return;
    }

    const seat = a.order[a.turn];
    const player = state.players[seat];
    if (!player || player.bankrupt || !a.active.includes(seat) || seat === a.highSeat) {
      a.turn += 1;
      auctionStep();
      return;
    }

    const space = SPACES[a.idx];
    if (AI.isCpu(player)) {
      a.awaiting = null;
      const serial = a.serial;
      const delay = AI.delay(player.level, 1.1);
      if (aiRunner) {
        aiRunner.later(() => {
          if (!state || !state.auction || state.auction.serial !== serial) return;
          const bid = cpuAuctionBid(player, space, a);
          applyAuctionBid(seat, bid);
        }, delay);
      }
      return;
    }

    const n = net();
    if (n && n.isRemoteSeat(seat) && !n.isCpuSeat(seat)) {
      a.awaiting = seat;
      const serial = a.serial;
      const payload = {
        spaceIdx: a.idx,
        spaceName: space.name,
        highest: a.high,
        cash: player.money,
        name: player.name,
        seat,
        round: a.round,
      };
      state.notice = "بانتظار مزايدة " + player.name + " — أعلى مزايدة " + money(a.high) + ".";
      commit();
      Promise.resolve(n.auctionBid(seat, payload)).then((raw) => {
        if (!state || !state.auction || state.auction.serial !== serial) return;
        applyAuctionBid(seat, Number(raw) || 0);
      }).catch(() => {
        if (state && state.auction && state.auction.serial === serial) applyAuctionBid(seat, 0);
      });
      return;
    }

    a.awaiting = seat;
    state.notice = "دور " + player.name + " في المزاد — أعلى مزايدة " + money(a.high) + ".";
    commit();
  }

  function cpuAuctionBid(player, space, a) {
    const strength = AI.strength(player.level);
    let value = (space.price || 0) * (0.85 + strength * 0.55);
    const group = space.type === "prop" ? groupRecords(player, space.group) : [];
    const owned = group.filter(({ rec }) => rec.owner === player.index).length;
    if (group.length) value += (owned / group.length) * (space.price || 0) * 0.5;
    if (player.money < a.high) return 0;
    const max = Math.min(player.money, Math.round(value));
    if (max <= a.high) return 0;
    const increment = a.high === 0 ? 10 : (max - a.high > 60 ? 50 : 10);
    const bid = Math.min(max, a.high + increment);
    if (bid < 10) return 0;
    if (Math.random() < 0.06 + (1 - strength) * 0.12) return 0;
    return bid;
  }

  function applyAuctionBid(seat, amount) {
    const a = state && state.auction;
    if (!a || a.closed) return;
    const player = state.players[seat];
    if (!player) return;
    const bid = Math.max(0, Math.floor(Number(amount) || 0));
    const currentTurnSeat = a.order[a.turn];
    if (currentTurnSeat !== seat && a.awaiting !== seat) return;

    if (bid >= a.high + 10 && bid <= player.money) {
      a.high = bid;
      a.highSeat = seat;
      a.bidThisRound = true;
      a.awaiting = null;
      state.notice = "أعلى مزايدة: " + money(bid) + " من " + player.name + ".";
      log("<strong>" + esc(player.name) + "</strong> زايد " + money(bid) + " على " + esc(SPACES[a.idx].name) + ".", "");
    } else {
      if (!a.passed.includes(seat)) a.passed.push(seat);
      a.active = a.active.filter((item) => item !== seat);
      a.awaiting = null;
      log("<strong>" + esc(player.name) + "</strong> انسحب من المزاد.", "");
    }
    a.turn += 1;
    commit();
    auctionStep();
  }

  function submitAuctionBid(amount) {
    const a = state && state.auction;
    if (!a) return false;
    const n = net();
    const seat = a.awaiting;
    if (seat == null) return false;
    if (n && n.seat !== seat) return false;
    if (amount > 0) {
      const player = state.players[seat];
      if (!player || amount > player.money || amount < a.high + 10) return false;
    }
    applyAuctionBid(seat, amount);
    return true;
  }

  function finishAuction(winnerSeat, amount) {
    const a = state && state.auction;
    if (!a) return;
    a.closed = true;
    const space = SPACES[a.idx];
    state.auction = null;
    state.phase = "end";
    if (winnerSeat != null && amount > 0) {
      const winner = state.players[winnerSeat];
      if (winner && !winner.bankrupt) {
        if (winner.money < amount) raiseFunds(winner, amount);
        if (winner.money >= amount) {
          assignProperty(a.idx, winner, amount);
          state.notice = "فاز " + winner.name + " بمزاد " + space.name + " مقابل " + money(amount) + ".";
          log("<strong>" + esc(winner.name) + "</strong> فاز بمزاد <strong>" + esc(space.name) + "</strong> مقابل " + money(amount) + ".", "good");
        } else {
          state.notice = "تعذّر على الفائز دفع قيمة المزاد — بقي العقار حرًا.";
        }
      }
    } else {
      state.notice = "لم يتلقَّ المزاد أي مزايدة — بقي " + space.name + " حرًا.";
      log("انتهى مزاد <strong>" + esc(space.name) + "</strong> دون بيع.", "");
    }
    finishResolution();
  }

  function auctionLimit(player, space) {
    if (!player || !space) return 0;
    return Math.min(player.money, Math.round((space.price || 0) * (0.8 + AI.strength(player.level) * 0.7)));
  }

  function askAuctionBid(bidder, space, highest) {
    if (window.MonoView && typeof window.MonoView.promptBid === "function") {
      return window.MonoView.promptBid({
        spaceIdx: space ? space.i : null,
        spaceName: space ? space.name : "",
        highest: highest || 0,
        cash: bidder ? bidder.money : 0,
        name: bidder ? bidder.name : "لاعب",
        seat: bidder ? bidder.index : -1,
      });
    }
    return Promise.resolve(0);
  }

  function runAuction(idx) { startAuction(idx, "طلب مباشر"); }

  /* ------------------------------ trading ------------------------------ */

  function setTradeResponder(fn) { tradeResponder = typeof fn === "function" ? fn : null; }

  function tradePropertyValue(player, idx) {
    const space = SPACES[idx];
    const rec = recAt(idx);
    if (!space || !rec) return 0;
    let value = rec.mortgaged ? (space.mortgage || 0) * 0.8 : (space.price || 0);
    if (space.type === "prop" && ownsGroup(player, space.group)) value += (space.price || 0) * 0.35;
    return value;
  }

  function tradeBundleValue(player, bundle) {
    const items = bundle || {};
    let total = Math.max(0, Number(items.cash) || 0);
    (items.props || []).forEach((idx) => { total += tradePropertyValue(player, Number(idx)); });
    total += Math.max(0, Number(items.cards) || 0) * 75;
    return Math.round(total);
  }

  function validateTrade(payload) {
    if (!state || state.over || !payload) return false;
    const from = state.players[payload.from];
    const to = state.players[payload.to];
    if (!from || !to || from.bankrupt || to.bankrupt || from.index === to.index) return false;
    const give = payload.give || {};
    const get = payload.get || {};
    if ((Number(give.cash) || 0) > from.money || (Number(get.cash) || 0) > to.money) return false;
    if ((Number(give.cards) || 0) > from.jailCards || (Number(get.cards) || 0) > to.jailCards) return false;
    const allProps = (give.props || []).concat(get.props || []);
    for (const raw of allProps) {
      const idx = Number(raw);
      const rec = recAt(idx);
      if (!rec || rec.owner == null) return false;
      if (rec.houses > 0) return false;
      const expected = (give.props || []).map(Number).includes(idx) ? from : to;
      if (rec.owner !== expected.index) return false;
    }
    return true;
  }

  function transferBundle(from, to, bundle) {
    const items = bundle || {};
    const cash = Math.max(0, Number(items.cash) || 0);
    const cards = Math.max(0, Number(items.cards) || 0);
    if (cash) { from.money -= cash; to.money += cash; }
    if (cards) {
      const moving = from.jailCardIds.splice(0, cards);
      to.jailCards += moving.length;
      to.jailCardIds = to.jailCardIds.concat(moving);
      from.jailCards = Math.max(0, from.jailCards - moving.length);
    }
    (items.props || []).forEach((raw) => {
      const idx = Number(raw);
      const rec = recAt(idx);
      if (rec && rec.owner === from.index) rec.owner = to.index;
    });
  }

  function tradeText(payload) {
    const from = state.players[payload.from];
    const to = state.players[payload.to];
    const label = (bundle) => {
      const parts = [];
      (bundle.props || []).forEach((idx) => parts.push(SPACES[Number(idx)].name));
      if (Number(bundle.cash) > 0) parts.push(money(Number(bundle.cash)));
      if (Number(bundle.cards) > 0) parts.push(Number(bundle.cards) + " بطاقة خروج");
      return parts.length ? parts.join("، ") : "لا شيء";
    };
    return from.name + " يعرض على " + to.name + ":\n" +
      "تعطيه: " + label(payload.give || {}) + "\n" +
      "وتأخذ منه: " + label(payload.get || {});
  }

  function cpuAcceptsTrade(target, payload) {
    if (!target) return false;
    const receives = tradeBundleValue(target, payload.give);
    const gives = tradeBundleValue(target, payload.get);
    const strength = AI.strength(target.level);
    const threshold = 0.88 + strength * 0.22;
    if (gives > 0 && receives < gives * threshold) return false;
    const cashOut = Math.max(0, Number((payload.get || {}).cash) || 0);
    const reserve = 80 + strength * 220;
    if (target.money - cashOut < reserve) return false;
    if ((payload.get || {}).props && (payload.get || {}).props.length) {
      const ownLeft = ownedList(target).length - (payload.get.props || []).length;
      if (ownLeft < 2 && target.money + receives < 500) return false;
    }
    return true;
  }

  function proposeTradeSync(payload) {
    if (!validateTrade(payload)) return false;
    const from = state.players[payload.from];
    const to = state.players[payload.to];
    transferBundle(from, to, payload.give || {});
    transferBundle(to, from, payload.get || {});
    state.notice = "تم تبادل الأصول بين " + from.name + " و" + to.name + ".";
    log("<strong>" + esc(from.name) + "</strong> و<strong>" + esc(to.name) + "</strong> أبرما صفقة تبادل.", "good");
    maybeWealthWin();
    commit();
    return true;
  }

  function proposeTrade(payload) {
    if (!state || state.over || !validateTrade(payload)) return Promise.resolve(false);
    const from = state.players[payload.from];
    const to = state.players[payload.to];
    if (AI.isCpu(to)) {
      const ok = cpuAcceptsTrade(to, payload);
      if (ok) proposeTradeSync(payload);
      else {
        state.notice = to.name + " رفض عرض التبادل.";
        log("<strong>" + esc(to.name) + "</strong> رفض عرض تبادل.", "");
        commit();
      }
      return Promise.resolve(ok);
    }
    const n = net();
    if (n && n.isRemoteSeat(to.index)) {
      const text = tradeText(payload);
      return Promise.resolve(n.confirmTrade(to.index, text)).then((ok) => {
        if (ok) proposeTradeSync(payload);
        else {
          state.notice = to.name + " رفض عرض التبادل.";
          commit();
        }
        return !!ok;
      }).catch(() => false);
    }
    if (tradeResponder) {
      return Promise.resolve(tradeResponder(payload)).then((ok) => {
        if (ok) proposeTradeSync(payload);
        else {
          state.notice = to.name + " رفض عرض التبادل.";
          commit();
        }
        return !!ok;
      }).catch(() => false);
    }
    return Promise.resolve(false);
  }

  function openTrade() {
    if (window.MonoView && typeof window.MonoView.openTrade === "function") window.MonoView.openTrade();
  }

  /* ------------------------------ AI turn ------------------------------ */

  function aiBuildOnce(player) {
    if (!player || player.bankrupt) return false;
    const reserve = 180 + AI.strength(player.level) * 260;
    if (player.money < reserve) return false;
    const options = ownedList(player)
      .filter(({ idx }) => canBuildOn(player, idx, false))
      .sort((a, b) => (b.space.price || 0) - (a.space.price || 0));
    if (!options.length) return false;
    return buildHouse(options[0].idx);
  }

  function canAutoDrive(player) {
    if (!player || player.bankrupt) return false;
    if (!AI.isCpu(player)) return false;
    return AI.autoAllowed(apiRef, player);
  }

  function syncCpu() {
    if (!state || state.over || isNetBoot() || !apiRef) return;
    if (preparedRoll) return;
    if (aiRunner) aiRunner.clear();

    const auction = state.auction;
    if (auction) {
      if (canDriveAuction()) {
        if (aiRunner) aiRunner.later(() => { if (state && state.auction) auctionStep(); }, 40);
      }
      return;
    }

    const player = cur();
    if (!player || player.bankrupt) return;
    if (!canAutoDrive(player)) return;

    if (state.lastCard) {
      const cardOwner = state.players[state.lastCard.player];
      if (cardOwner && AI.isCpu(cardOwner)) {
        const cardAt = state.lastCard.at;
        if (aiRunner) aiRunner.later(() => {
          if (!state || !state.lastCard || state.lastCard.at !== cardAt) return;
          dismissCard();
        }, 1900);
        return;
      }
    }

    const delay = AI.delay(player.level, 1.15);
    const phase = state.phase;

    if (phase === "tax" && state.taxChoice) {
      if (state.taxChoice.player !== player.index) return;
      if (aiRunner) aiRunner.later(() => {
        if (!state || state.phase !== "tax" || !state.taxChoice) return;
        chooseTax(state.taxChoice.percentValue < state.taxChoice.flat);
      }, delay);
      return;
    }

    if (phase === "buy" && state.pendingBuy != null) {
      if (aiRunner) aiRunner.later(() => {
        if (!state || state.phase !== "buy") return;
        const space = SPACES[state.pendingBuy];
        if (cpuShouldBuy(player, space)) buyProperty();
        else skipBuy();
      }, delay);
      return;
    }

    if (phase === "chanceOffer") {
      if (aiRunner) aiRunner.later(() => {
        if (state && state.phase === "chanceOffer") resolveChanceOffer(AI.strength(player.level) > 0.4);
      }, delay);
      return;
    }

    if (phase === "goChoice") {
      if (aiRunner) aiRunner.later(() => {
        if (state && state.phase === "goChoice") chooseGo(true);
      }, delay);
      return;
    }

    if (phase === "roll") {
      if (aiRunner) aiRunner.later(() => {
        if (!state || state.phase !== "roll") return;
        if (player.inJail && player.jailCards > 0) useJailCard();
        else if (player.inJail && player.money >= JAIL_FINE + 120) payJail();
        if (state && state.phase === "roll" && !player.inJail) {
          aiBuildOnce(player);
          if (state && state.phase === "roll") onRoll();
        } else if (state && state.phase === "roll" && player.inJail) {
          onRoll();
        }
      }, delay);
      return;
    }

    if (phase === "end") {
      if (aiRunner) aiRunner.later(() => {
        if (!state || state.phase !== "end") return;
        aiBuildOnce(player);
        if (state && state.phase === "end") endTurn();
      }, Math.max(260, delay * 0.8));
      return;
    }

    if (phase === "goMove") {
      if (aiRunner) aiRunner.later(() => {
        if (state && state.phase === "goMove") chooseGoSquare((player.pos + 10) % 40);
      }, delay);
    }
  }

  function cpuShouldBuy(player, space) {
    if (!player || !space) return false;
    if (player.money < (space.price || 0)) return false;
    const strength = AI.strength(player.level);
    const reserve = 40 + strength * 220;
    if (player.money - (space.price || 0) < reserve) return false;
    if (space.type === "prop") {
      const group = groupSpaces(space.group);
      const owned = group.filter(({ idx }) => (recAt(idx).owner === player.index)).length;
      if (owned / group.length >= 0.66) return true;
      if (player.money > (space.price || 0) * 1.8) return true;
      return Math.random() < 0.55 + strength * 0.4;
    }
    return player.money > (space.price || 0) * 1.35 || Math.random() < 0.35 + strength * 0.5;
  }

  function cpuUnmortgageOnce(player) {
    const options = ownedList(player).filter(({ idx }) => canUnmortgageOn(player, idx));
    if (!options.length) return false;
    return unmortgageProperty(options[0].idx, false);
  }

  /* ------------------------------ view-facing glue ------------------------------ */

  function chooseGoFromView(idx) { chooseGoSquare(idx); }
  function auctionBidFromView(amount) { return submitAuctionBid(amount); }
  function setStatusText() {
    if (!state) return;
    const player = cur();
    if (state.over) setStatus("انتهت اللعبة", "over");
    else if (player) setStatus("دور " + player.name, "live");
  }

  function openTradeForCurrent(target) {
    if (window.MonoView && typeof window.MonoView.openTrade === "function") {
      window.MonoView.openTrade(target);
    }
  }

  window.MonoEngine = {
    init, restore, destroy, render, commit, resetCpuBuild: () => {},
    get state() { return state; },
    get api() { return apiRef; },
    get root() { return rootRef; },
    cur, activePlayers, ownerOf, groupSpaces, ownsGroup, groupComplete, countType,
    netWorth, ownedList, netMode, isNetBoot, localSeatIndex, controlsSeat, canActNow,
    rebuildBankStock: () => {},
    sellBuilding, addMoney: (p, amount) => { if (p) p.money += amount; commit(); },
    liquidate: raiseFunds, charge: payPlayer, payBank, bankrupt, checkGameOver, maybeWealthWin,
    passGo: (p) => { p.money += GO_SALARY; log("<strong>" + esc(p.name) + "</strong> قبض راتب المرور.", "good"); commit(); },
    moveTo, moveBy: (p, steps) => { moveTo(p, p.pos + steps, { collectGo: true }); resolveLanding(p, {}); },
    sendToJail, rentFor, offerPurchase: () => { state.phase = "buy"; commit(); }, resolveLanding,
    drawCard, finishStep: finishResolution, onRoll, prepareRoll, applyRoll,
    rollInJail: () => rollInJail(cur(), rollPair()), applyJailRoll: () => onRoll(),
    payJail, useJailCard, endTurn, buyProperty, skipBuy, startAuction, runAuction,
    settleBankQueue: () => {}, canBuild, canBuildOn, buildHouse, sellHouse, canSell: balancedForSell,
    canMortgage, mortgage, canUnmortgage, unmortgage, openTrade, openTradeForCurrent,
    tradeAssetValue: (bundle) => tradeBundleValue(cur(), bundle),
    tradePropertyValue, tradeBundleValue, cpuAcceptsTrade, proposeTrade, proposeTradeSync,
    setTradeResponder, auctionLimit, askAuctionBid, submitAuctionBid, applyAuctionBid,
    auctionBidFromView, chooseGoFromView, chooseTax, chooseGo, chooseGoSquare,
    resolveChanceOffer, dismissCard, setStatusText,
    cpuReserve: (p) => 40 + AI.strength(p && p.level) * 220,
    propertyBuyValue: (p, s) => (s ? (s.price || 0) * (1 + AI.strength(p && p.level) * 0.2) : 0),
    cpuShouldBuy, cpuUnmortgageOnce, aiBuildOnce, jailFine: jailFineValue,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), syncCpu,
  };
})();
