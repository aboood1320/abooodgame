/* ==========================================================================
   دومينو — دومينو الستة المزدوجة
   سلسلة أحجار، سوق للسحب، جولات حتى هدف النقاط، وذكاء بثلاثة مستويات.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const FX = BG.fx;
  const AI = BG.ai;

  const NAMES = ["الأحمر", "الأزرق", "الأخضر", "الذهبي"];
  const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

  function ar(value) {
    return String(value).replace(/[0-9]/g, (d) => AR_DIGITS[Number(d)]);
  }
  const esc = (value) => U.escape(value);

  let rootRef = null;
  let apiRef = null;
  let state = null;
  let aiRunner = null;
  let roundTimer = null;
  let passTimer = null;

  /* ------------------------------ الأحجار ------------------------------ */

  function buildSet() {
    const tiles = [];
    let n = 0;
    for (let a = 0; a <= 6; a++) {
      for (let b = a; b <= 6; b++) {
        tiles.push({ id: "d" + n++, a, b });
      }
    }
    return tiles;
  }

  const pipsFor = (value) => ({
    0: [],
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  }[value] || []);

  function pips(n) {
    return n + (n === 1 ? " نقطة" : " نقاط");
  }

  function faceHTML(value, extra) {
    const on = new Set(pipsFor(value));
    let cells = "";
    for (let i = 0; i < 9; i++) {
      cells += '<i class="dm-dot' + (on.has(i) ? " is-on" : "") + '"></i>';
    }
    return '<span class="dm-face' + (extra ? " " + extra : "") + '">' + cells + "</span>";
  }

  function tileHTML(tile, opts) {
    const o = opts || {};
    const vertical = o.vertical || tile.a === tile.b;
    const classes = ["dm-tile"];
    if (vertical) classes.push("is-double");
    if (o.interactive) classes.push("is-playable");
    if (o.small) classes.push("is-small");
    if (o.selected) classes.push("is-selected");
    if (o.dim) classes.push("is-dim");
    const tag = o.interactive ? "button" : "span";
    const attrs = o.interactive
      ? ' type="button" data-dm-tile="' + esc(tile.id) + '"'
      : "";
    const pieceAttr = o.piece
      ? ' data-fx-piece="' + esc(o.piece) + '" data-fx-enter="' + (o.enter || "pop") + '"'
      : "";
    const a = o.flip ? tile.b : tile.a;
    const b = o.flip ? tile.a : tile.b;
    return (
      "<" + tag + attrs + ' class="' + classes.join(" ") + '"' + pieceAttr +
      ' aria-label="' + esc(pips(a) + " و" + pips(b)) + '">' +
      faceHTML(a) + faceHTML(b) +
      "</" + tag + ">"
    );
  }

  function handPips(player) {
    return player.hand.reduce((sum, tile) => sum + tile.a + tile.b, 0);
  }

  /* ------------------------------ الحالة ------------------------------ */

  function makePlayers() {
    return (apiRef.players || []).slice(0, 4).map((player, index) => ({
      index,
      name: player.name || "اللاعب " + (index + 1),
      color: NAMES[index],
      type: player.type === "cpu" ? "cpu" : "human",
      level: AI.level(player.level),
      isCpu: AI.isCpu(player),
      hand: [],
      passed: false,
    }));
  }

  function newState(options) {
    const opts = Object.assign({ handSize: 7, target: 100 }, options || {});
    return {
      handSize: U.clamp(Number(opts.handSize) || 7, 5, 7),
      target: [100, 150, 200].indexOf(Number(opts.target)) >= 0 ? Number(opts.target) : 100,
      players: makePlayers(),
      boneyard: [],
      chain: [],
      ends: [null, null],
      current: 0,
      round: 1,
      passes: 0,
      phase: "play",
      notice: "",
      last: null,
      scores: [],
      roundOver: false,
      over: false,
      winner: null,
      standings: [],
      busy: false,
    };
  }

  function activePlayers() {
    return state.players;
  }

  function cur() {
    return state.players[state.current];
  }

  function localSeat() {
    if (apiRef && apiRef.net && apiRef.net.enabled) return apiRef.net.seat;
    return state.current;
  }

  function isOnline() {
    return !!(apiRef && apiRef.net && apiRef.net.enabled);
  }

  function viewerSeat() {
    if (isOnline()) return Number.isInteger(apiRef.net.seat) ? apiRef.net.seat : -1;
    if (!state) return -1;
    /* في اللعب المحلي نعرض يد اللاعب الحالي إن كان بشريًا (تبادل الأدوار)،
       وإلا نعود لأول لاعب بشري كي لا تُكشف أحجار الكمبيوتر. */
    const current = state.players[state.current];
    if (current && !current.isCpu) return current.index;
    return state.players.findIndex((player) => !player.isCpu);
  }

  function viewerPlayer() {
    const index = viewerSeat();
    return state && index >= 0 && state.players[index] ? state.players[index] : null;
  }

  function humanCanAct(player) {
    if (!state || !player || state.over || state.roundOver || state.busy) return false;
    if (state.current !== player.index) return false;
    if (state.phase !== "play") return false;
    if (isOnline()) return apiRef.net.seat === player.index && !apiRef.net.isCpuSeat(player.index);
    return !player.isCpu;
  }

  function cpuCanAct(player) {
    return !!player && player.isCpu && AI.autoAllowed(apiRef, player) && state.current === player.index;
  }

  /* ------------------------------ القانون ------------------------------ */

  function canPlay(tile) {
    if (!tile) return false;
    if (!state.chain.length) return true;
    return tile.a === state.ends[0] || tile.b === state.ends[0] || tile.a === state.ends[1] || tile.b === state.ends[1];
  }

  function legalTiles(player) {
    return (player.hand || []).filter(canPlay);
  }

  function anyMove() {
    return state.players.some((player) => (player.hand || []).some(canPlay));
  }

  function sideFor(tile) {
    if (!state.chain.length) return "first";
    if (tile.a === state.ends[1] || tile.b === state.ends[1]) return "right";
    if (tile.a === state.ends[0] || tile.b === state.ends[0]) return "left";
    return null;
  }

  function place(player, tile, side) {
    const idx = player.hand.findIndex((item) => item.id === tile.id);
    if (idx < 0) return false;
    if (!canPlay(tile)) return false;
    const chosen = side || sideFor(tile);
    player.hand.splice(idx, 1);
    player.passed = false;
    state.passes = 0;

    if (chosen === "first" || !state.chain.length) {
      state.chain.push({ id: tile.id, a: tile.a, b: tile.b });
      state.ends = [tile.a, tile.b];
      state.last = { seat: player.index, tile, side: "first" };
      apiRef.log("<strong>" + esc(player.name) + "</strong> بدأ السلسلة بالحجر " + esc(tile.a + "–" + tile.b) + ".", "accent");
      if (FX) FX.sound("place");
      return finishTurn(player, false);
    }

    if (chosen === "right") {
      const match = tile.a === state.ends[1] ? tile.a : tile.b;
      const other = match === tile.a ? tile.b : tile.a;
      state.chain.push({ id: tile.id, a: match, b: other });
      state.ends[1] = other;
    } else {
      const match = tile.a === state.ends[0] ? tile.a : tile.b;
      const other = match === tile.a ? tile.b : tile.a;
      state.chain.unshift({ id: tile.id, a: other, b: match });
      state.ends[0] = other;
    }
    state.last = { seat: player.index, tile, side: chosen };
    const pipsGain = tile.a + tile.b;
    apiRef.log(
      "<strong>" + esc(player.name) + "</strong> لعب " + esc(tile.a + "–" + tile.b) +
      " على " + (chosen === "right" ? "الطرف الأيمن" : "الطرف الأيسر") + " (+" + ar(pipsGain) + ").",
      "accent"
    );
    if (FX) FX.sound("place");
    return finishTurn(player, false);
  }

  function finishTurn(player, extra) {
    if (player.hand.length === 0) {
      endRound(player);
      return true;
    }
    if (!anyMove() && state.boneyard.length === 0) {
      const allStuck = state.players.every((item) => !legalTiles(item).length);
      if (allStuck) {
        endRound(null);
        return true;
      }
    }
    if (extra) {
      state.phase = "play";
      render();
      settle();
      return true;
    }
    advance();
    return true;
  }

  function advance() {
    state.awaiting = null;
    state.current = (state.current + 1) % state.players.length;
    state.phase = "play";
    state.busy = false;
    render();
    settle();
  }

  function settle() {
    if (!state || state.over || state.roundOver) return;
    const player = cur();
    if (!player) return;
    if (!legalTiles(player).length) {
      handleStuck(player);
      return;
    }
    updateStatus();
    if (player.isCpu && cpuCanAct(player)) scheduleAuto(player);
  }

  function handleStuck(player) {
    if (!state || state.over) return;
    /* لاعب بشري على جهازه (دون أونلاين): لا حجر مطابق — ننتظر ضغطه على زر منتصف الطاولة
       لسحب حجر من السوق، أو لتمرير الدور إن لم يبق في السوق شيء. */
    if (!player.isCpu && !isOnline() && humanCanAct(player)) {
      state.awaiting = state.boneyard.length ? "draw" : "pass";
      state.notice = state.awaiting === "draw"
        ? "لا يوجد حجر مطابق — اضغط «اسحب حجرًا» في منتصف الطاولة."
        : "لا يوجد حجر مطابق ولا حجارة في السوق — اضغط «مرّر الدور» في منتصف الطاولة.";
      render();
      updateStatus();
      return;
    }
    autoStuck(player);
  }

  /* ضغطة اللاعب على زر منتصف الطاولة: نفس مسار السحب/التمرير الذي يسلكه الكمبيوتر */
  function humanStuckAction(kind) {
    if (!state || state.over || state.roundOver || state.busy || state.awaiting !== kind) return;
    const player = cur();
    if (!player || !humanCanAct(player)) return;
    state.awaiting = null;
    autoStuck(player);
  }

  function autoStuck(player) {
    if (!state || state.over) return;
    if (state.boneyard.length) {
      state.busy = true;
      state.notice = player.name + " لا يملك حجرًا مطابقًا — يسحب من السوق…";
      render();
      clearTimeout(passTimer);
      passTimer = setTimeout(() => {
        if (!state || state.over) return;
        const tile = state.boneyard.pop();
        player.hand.push(tile);
        state.busy = false;
        if (apiRef) {
          apiRef.log(
            "<strong>" + esc(player.name) + "</strong> سحب حجرًا من السوق" +
            (canPlay(tile) ? " ويمكنه لعبه." : " ولا يطابق أطراف السلسلة."),
            canPlay(tile) ? "good" : "warn"
          );
        }
        if (FX) FX.sound("flip");
        state.notice = canPlay(tile)
          ? "سحب " + player.name + " الحجر " + tile.a + "–" + tile.b + " ويمكنه لعبه."
          : "سحب " + player.name + " حجرًا غير مطابق، وسيتخطى دوره.";
        if (canPlay(tile)) {
          render();
          if (player.isCpu && cpuCanAct(player)) scheduleAuto(player);
          else updateStatus();
          return;
        }
        passTurn(player, true);
      }, 620);
      return;
    }
    passTurn(player, false);
  }

  function passTurn(player, afterDraw) {
    player.passed = true;
    state.passes += 1;
    if (apiRef) {
      apiRef.log("<strong>" + esc(player.name) + "</strong> مرّر دوره" + (afterDraw ? " بعد السحب" : " — لا حجر مطابق."), "warn");
    }
    if (FX) FX.sound("error");
    state.notice = player.name + " مرّر الدور.";
    if (state.passes >= state.players.length && !state.boneyard.length) {
      endRound(null);
      return;
    }
    render();
    clearTimeout(passTimer);
    passTimer = setTimeout(() => {
      if (!state || state.over) return;
      advance();
    }, afterDraw ? 420 : 640);
  }

  function endRound(winner) {
    if (!state || state.roundOver) return;
    state.awaiting = null;
    state.roundOver = true;
    state.phase = "roundEnd";
    state.busy = true;
    clearTimeout(passTimer);
    if (aiRunner) aiRunner.clear();

    const pipsMap = state.players.map((player) => handPips(player));
    if (!winner) {
      const min = Math.min.apply(null, pipsMap);
      const lows = state.players.filter((player, i) => pipsMap[i] === min);
      if (lows.length === 1) winner = lows[0];
    }
    if (winner) {
      const gain = state.players.reduce((sum, player) => (player === winner ? sum : sum + handPips(player)), 0);
      state.scores[winner.index] = (state.scores[winner.index] || 0) + gain;
      if (apiRef) {
        apiRef.log(
          "انتهت الجولة — <strong>" + esc(winner.name) + "</strong> يفوز ويجمع " + ar(gain) + " نقطة من أحجار الخصوم.",
          "good"
        );
      }
      if (FX) FX.win();
    } else if (apiRef) {
      apiRef.log("انتهت الجولة بالتعادل — لا نقاط لأحد.", "warn");
    }

    const reached = state.players.filter((player) => (state.scores[player.index] || 0) >= state.target);
    if (reached.length) {
      const champion = reached.reduce((best, player) =>
        (state.scores[player.index] || 0) > (state.scores[best.index] || 0) ? player : best, reached[0]);
      finishGame(champion);
      return;
    }
    state.notice = winner
      ? "فاز " + winner.name + " بالجولة. الجولة التالية بعد لحظات…"
      : "تعادل في الجولة. الجولة التالية بعد لحظات…";
    state.standings = state.players.slice().sort((a, b) => (state.scores[b.index] || 0) - (state.scores[a.index] || 0))
      .map((player) => ({ name: player.name, value: ar(state.scores[player.index] || 0) + " نقطة" }));
    render();
    clearTimeout(roundTimer);
    roundTimer = setTimeout(() => {
      if (!state || state.over) return;
      state.round += 1;
      deal();
    }, 2400);
  }

  function finishGame(winner) {
    state.over = true;
    state.winner = winner;
    state.standings = state.players.slice()
      .sort((a, b) => (state.scores[b.index] || 0) - (state.scores[a.index] || 0))
      .map((player) => ({
        name: player.name + (player === winner ? " · فائز" : ""),
        value: ar(state.scores[player.index] || 0) + " نقطة",
      }));
    if (apiRef) {
      apiRef.gameOver({
        icon: "🁣",
        title: "فاز " + winner.name + "!",
        text: "بلغ <strong>" + ar(state.scores[winner.index] || 0) + "</strong> نقطة قبل الجميع في الدومينو.",
        winner: winner.name,
        standings: state.standings,
        tone: "win",
      });
    }
    render();
  }

  function deal() {
    const set = U.shuffle(buildSet());
    state.boneyard = set;
    state.chain = [];
    state.ends = [null, null];
    state.players.forEach((player) => {
      player.hand = [];
      player.passed = false;
    });
    state.scores = state.scores.length ? state.scores : state.players.map(() => 0);
    state.passes = 0;
    state.phase = "play";
    state.roundOver = false;
    state.busy = false;
    state.last = null;
    for (let r = 0; r < state.handSize; r++) {
      state.players.forEach((player) => {
        if (state.boneyard.length) player.hand.push(state.boneyard.pop());
      });
    }

    let starter = 0;
    let best = -1;
    state.players.forEach((player) => {
      player.hand.forEach((tile) => {
        if (tile.a === tile.b && tile.a > best) { best = tile.a; starter = player.index; }
      });
    });
    if (best < 0) {
      state.players.forEach((player) => {
        player.hand.forEach((tile) => {
          if (tile.a + tile.b > best) { best = tile.a + tile.b; starter = player.index; }
        });
      });
    }
    state.current = starter;
    state.notice = "دور " + state.players[starter].name + " — ابدأ بالسلسلة أو طابق أحد الطرفين.";
    if (apiRef) {
      apiRef.log(
        "بدأت جولة دومينو " + ar(state.round) + " — " + ar(state.handSize) + " أحجار لكل لاعب و" +
        ar(state.boneyard.length) + " في السوق. يبدأ " + esc(state.players[starter].name) + ".",
        "accent"
      );
      apiRef.log("الهدف: " + ar(state.target) + " نقطة.", "accent");
      if (FX) FX.sound("shuffle");
    }
    render();
    settle();
  }

  /* ------------------------------ الذكاء ------------------------------ */

  function scheduleAuto(player) {
    if (!aiRunner) return;
    clearTimeout(passTimer);
    const delay = AI.delay(player.level);
    aiRunner.later(() => {
      if (!state || state.over || state.roundOver || state.current !== player.index) return;
      cpuTurn(player);
    }, delay);
  }

  function cpuTurn(player) {
    if (!state || state.current !== player.index) return;
    const tiles = legalTiles(player);
    if (!tiles.length) {
      handleStuck(player);
      return;
    }
    const ends = state.chain.length ? state.ends : null;
    const myHand = player.hand || [];
    const countByNumber = {};
    for (let n = 0; n <= 6; n++) countByNumber[n] = 0;
    myHand.forEach((t) => { countByNumber[t.a] += 1; countByNumber[t.b] += 1; });
    const pick = AI.chooseMulti(
      tiles,
      [
        {
          weight: 3,
          scoreFn: (tile) => {
            /* تخلص من النقاط العالية مبكراً لتقليل خسارتك إن خسرت الجولة. */
            return tile.a + tile.b;
          },
        },
        {
          weight: 2.5,
          scoreFn: (tile) => {
            /* المزدوجة تمنحك دوراً إضافياً. */
            return tile.a === tile.b ? 12 : 0;
          },
        },
        {
          weight: 2,
          scoreFn: (tile) => {
            /* حجريّن تنتهيان بنفس الرقم الذي في طرف السلسلة — يتحكم في السلسلة. */
            let score = 0;
            if (ends) {
              if (tile.a === ends[0] || tile.b === ends[0]) score += 8;
              if (tile.a === ends[1] || tile.b === ends[1]) score += 8;
            }
            return score;
          },
        },
        {
          weight: 1.5,
          scoreFn: (tile) => {
            /* أرقام نادرة في يدك — لعبها الآن يقلل خيارات الخصم لاحقاً. */
            let score = 0;
            [tile.a, tile.b].forEach((n) => {
              if (countByNumber[n] <= 2) score += 6;
            });
            return score;
          },
        },
        {
          weight: 1,
          scoreFn: (tile) => {
            /* commencer بالحجر الأول: مكافأة لبدء السلسلة. */
            return !state.chain.length ? 10 : 0;
          },
        },
      ],
      player.level
    );
    state.busy = false;
    place(player, pick || tiles[0]);
  }

  function updateStatus() {
    if (!apiRef || !state || state.over) return;
    const player = cur();
    if (player) apiRef.setStatus("دور " + player.name, "live");
  }

  /* ------------------------------ الواجهة ------------------------------ */

  const SEAT_SPOTS = {
    1: ["pos-top"],
    2: ["pos-top-left", "pos-top-right"],
    3: ["pos-left", "pos-top", "pos-right"],
    4: ["pos-left", "pos-top-left", "pos-top-right", "pos-right"],
  };

  function seatHTML(player, slot, total) {
    const active = player.index === state.current && !state.roundOver && !state.over;
    const classes = ["dm-seat", "dm-p" + (player.index % 4), SEAT_SPOTS[total][slot] || "pos-top"];
    if (active) classes.push("is-active");
    if (player.passed) classes.push("is-passed");
    if (player.isCpu) classes.push("is-cpu");
    return (
      '<div class="' + classes.join(" ") + '" role="listitem">' +
      BG.playerProfile.playerHTML(player, "dm-seat-avatar") +
      '<span class="dm-seat-copy"><strong>' + esc(player.name) +
      (player.isCpu ? ' <i class="dm-cpu-mark" aria-hidden="true">🤖</i>' : "") + "</strong>" +
      "<small>" + ar(player.hand.length) + " أحجار · " + ar(state.scores[player.index] || 0) + " نقطة</small></span>" +
      "</div>"
    );
  }

  function seatsHTML() {
    const anchor = viewerSeat();
    const list = state.players.filter((player) => player.index !== anchor);
    const total = Math.max(1, Math.min(4, list.length));
    return '<div class="dm-seats" role="list" aria-label="اللاعبون حول الطاولة">' +
      list.map((player, index) => seatHTML(player, index, total)).join("") + "</div>";
  }

  function handTileWidth() {
    const vw = Math.max(320, window.innerWidth || 1280);
    const hw = vw <= 700
      ? Math.max(42, Math.min(52, vw * 0.11))
      : Math.max(44, Math.min(58, vw * 0.065));
    return hw * 2.02;
  }

  function handFanStyle(index, total) {
    const mid = (total - 1) / 2;
    const step = total > 1 ? Math.min(4.4, 28 / (total - 1)) : 0;
    const tileW = handTileWidth();
    const avail = Math.max(260, Math.min((window.innerWidth || 1280) - 36, 1000));
    const fit = (avail - tileW) / Math.max(1, (total - 1) * tileW);
    const gap = Math.max(0.07, Math.min(0.52, fit));
    const lift = Math.min(Math.abs(index - mid) * (total > 9 ? 0.045 : 0.07), 0.28);
    return "--i:" + index + ";--mid:" + mid.toFixed(2) + ";" +
      "--fan-step:" + step.toFixed(2) + "deg;--fan-gap:" + gap.toFixed(3) + ";" +
      "--fan-y:calc(var(--dm-hw) * " + lift.toFixed(3) + ");--z:" + (10 + index);
  }

  function chainHTML() {
    if (!state.chain.length) {
      return '<div class="dm-chain-empty">' +
        '<span>السلسلة فارغة</span><small>العب أي حجر لبدء السلسلة. بعدها طابق أحد الطرفين.</small></div>';
    }
    return state.chain.map((tile, index) => {
      const first = index === 0;
      const last = index === state.chain.length - 1;
      return '<span class="dm-link' + (first ? " is-left" : "") + (last ? " is-right" : "") + '">' +
        tileHTML({ id: tile.id, a: tile.a, b: tile.b }, { piece: "dm-chain-" + tile.id, enter: "drop" }) + "</span>";
    }).join("");
  }

  function handHTML() {
    const player = viewerPlayer();
    if (!player) {
      return '<div class="dm-hand is-watch"><span class="dm-empty">👁 مشاهدة — أحجار اللاعبين مخفية</span></div>';
    }
    if (!player.hand.length) {
      return '<div class="dm-hand is-watch"><span class="dm-empty">لا أحجار في اليد — انتهت الجولة.</span></div>';
    }
    const mine = humanCanAct(player);
    const legal = new Set(legalTiles(player).map((tile) => tile.id));
    const total = player.hand.length;
    const tiles = player.hand.map((tile, index) => {
      const isLegal = mine && legal.has(tile.id);
      return '<span class="dm-hand-slot" style="' + handFanStyle(index, total) + '">' +
        tileHTML(tile, {
          piece: "dm-hand-" + tile.id,
          enter: "deal",
          interactive: isLegal,
          dim: mine && !isLegal,
          selected: state.last && state.last.tile && state.last.tile.id === tile.id && state.last.seat === player.index,
        }) + "</span>";
    }).join("");
    return '<div class="dm-hand' + (mine ? " is-active" : "") + (total > 9 ? " is-tight" : "") + '">' + tiles + "</div>";
  }

  function controlsHTML(mine) {
    const canAct = mine && !state.busy && !state.roundOver && !state.over;
    const drawLive = canAct && state.awaiting === "draw";
    const passLive = canAct && state.awaiting === "pass";
    return (
      '<div class="dm-controls">' +
      '<button type="button" class="dm-draw' + (drawLive ? " is-live" : "") + '" data-dm-action="draw"' +
      (drawLive ? "" : " disabled") +
      ' aria-label="السوق — ' + ar(state.boneyard.length) + ' حجرًا' + (drawLive ? "، اسحب حجرًا" : "") + '">' +
      '<span class="dm-draw-stack" aria-hidden="true"><i></i><i></i><i></i><b>' + ar(state.boneyard.length) + "</b></span>" +
      '<span class="dm-draw-label">' + (drawLive ? "اسحب حجرًا" : "السوق") + "</span>" +
      "</button>" +
      (passLive
        ? '<button type="button" class="dm-pass" data-dm-action="pass"><span aria-hidden="true">⏭</span><b>مرّر الدور</b></button>'
        : "") +
      "</div>"
    );
  }

  function syncChainScroll() {
    const zone = rootRef && rootRef.querySelector(".dm-chain-zone");
    if (!zone) return;
    if (zone.scrollWidth > zone.clientWidth + 4) {
      zone.scrollLeft = state && state.last && state.last.side === "left" ? 0 : zone.scrollWidth;
    }
  }

  function render() {
    if (!rootRef || !state) return;
    const player = cur();
    const mine = humanCanAct(player);
    const who = state.over && state.winner ? state.winner : player;
    const ends = state.ends[0] == null ? "—" : ar(state.ends[0]) + " / " + ar(state.ends[1]);
    let notice = state.notice || "";
    if (state.over) {
      notice = state.winner ? "انتهت المباراة — فاز " + state.winner.name + "." : "انتهت المباراة.";
    } else if (state.roundOver) {
      notice = state.notice || "انتهت الجولة.";
    } else if (mine) {
      notice = state.awaiting === "draw"
        ? "لا يوجد حجر مطابق — اسحب حجرًا من السوق."
        : state.awaiting === "pass"
          ? "لا يوجد حجر مطابق ولا حجارة في السوق — مرّر الدور."
          : state.chain.length
            ? "دورك — العب حجرًا متوهجًا يطابق أحد الطرفين."
            : "دورك — ابدأ السلسلة بأي حجر.";
    }
    const topbar =
      '<div class="dm-topbar">' +
      '<div class="dm-chip dm-chip-round"><span>جولة</span><b>' + ar(state.round) + '</b><small>هدف ' + ar(state.target) + "</small></div>" +
      '<div class="dm-turn-badge" role="status" aria-live="polite">' +
      '<span class="dm-turn-label">' + (state.over ? "الفائز" : state.roundOver ? "الجولة" : "دور") + "</span>" +
      (FX && FX.diceWhoHTML ? FX.diceWhoHTML(who, "dm-who-pill dm-p" + (who && Number.isInteger(who.index) ? who.index % 4 : 0)) : "") +
      "</div>" +
      '<div class="dm-chip dm-chip-market"><span>السوق</span><b>' + ar(state.boneyard.length) + '</b><small>الأطراف ' + ends + "</small></div>" +
      "</div>";
    const chainClass = state.chain.length > 14 ? " is-long" : state.chain.length > 8 ? " is-mid" : "";
    const chainCount = Math.max(1, state.chain.length);
    rootRef.innerHTML =
      '<div class="cg-game dm-game' + (state.over ? " is-over" : "") + (state.roundOver ? " is-round-over" : "") + '">' +
      '<section class="dm-layout seats-' + state.players.length + '">' +
      topbar +
      '<div class="dm-stage">' +
      '<div class="dm-table-wrap" aria-hidden="true"><div class="dm-table"><div class="dm-felt"></div></div></div>' +
      '<div class="dm-chain-zone"><div class="dm-chain' + chainClass + '" style="--dm-count:' + chainCount + '">' +
      chainHTML() + "</div></div>" +
      seatsHTML() +
      "</div>" +
      '<div class="dm-hand-dock">' +
      '<p class="dm-notice" aria-live="polite">' + esc(notice) + "</p>" +
      controlsHTML(mine) +
      handHTML() +
      "</div>" +
      "</section></div>";
    if (FX) FX.screenEnter(rootRef.firstElementChild);
    requestAnimationFrame(syncChainScroll);
  }

  /* ------------------------------ الأحداث ------------------------------ */

  function onClick(event) {
    if (!state || state.over || state.roundOver) return;
    const actionNode = event.target.closest ? event.target.closest("[data-dm-action]") : null;
    if (actionNode) {
      const kind = actionNode.getAttribute("data-dm-action");
      if (kind === "draw" || kind === "pass") humanStuckAction(kind);
      return;
    }
    const tileNode = event.target.closest ? event.target.closest("[data-dm-tile]") : null;
    if (!tileNode) return;
    const player = cur();
    if (!humanCanAct(player)) return;
    const tile = player.hand.find((item) => item.id === tileNode.getAttribute("data-dm-tile"));
    if (!tile) return;
    if (!canPlay(tile)) {
      if (FX) FX.sound("error");
      return;
    }
    place(player, tile);
  }

  /* ------------------------------ التسجيل ------------------------------ */

  const OPTIONS = { handSize: 7, target: 100 };

  const game = {
    id: "domino",
    name: "دومينو",
    en: "DOMINOES",
    icon: "🁣",
    accent: "#7fb6e8",
    cardClass: "card-domino",
    tagline: "سلسلة من الأحجار المزدوجة: طابق الأطراف، اسحب من السوق، وأفرغ يدك قبل خصومك.",
    players: "2–4",
    duration: "15–30 دقيقة",
    complexity: "سهلة",
    minPlayers: 2,
    maxPlayers: 4,
    defaultPlayers: 2,

    options: {
      hint: "اختر عدد أحجار اليد وهدف النقاط. تُطبَّق الخيارات نفسها في الغرفة الجماعية.",
      defaults: OPTIONS,
      fields: [
        {
          key: "handSize", label: "أحجار اليد", type: "seg",
          choices: [{ value: 5, label: "٥" }, { value: 6, label: "٦" }, { value: 7, label: "٧" }],
        },
        {
          key: "target", label: "هدف النقاط", type: "seg",
          choices: [{ value: 100, label: "١٠٠" }, { value: 150, label: "١٥٠" }, { value: 200, label: "٢٠٠" }],
        },
      ],
      summary(options) {
        return "دومينو الستة المزدوجة · " + ar(options.handSize) + " أحجار لكل لاعب · حتى " + ar(options.target) + " نقطة";
      },
    },

    rules: {
      goal: "تخلّص من أحجارك قبل الجميع، واجمع نقاط أحجار الخصوم المتبقية. أول لاعب يبلغ هدف النقاط المختار يفوز باللعبة.",
      facts: [["الأحجار", "٢٨ حجرًا (٠–٦)"], ["اليد", "٥–٧ أحجار"], ["اللاعبون", "٢–٤"], ["الهدف", "١٠٠ / ١٥٠ / ٢٠٠"]],
      components: [
        "٢٨ حجرًا مزدوجًا من ستة: كل حجر يحمل رقمين من ٠ إلى ٦، ويشمل ذلك الأحجار المزدوجة مثل ٦–٦.",
        "كومة السوق التي تُسحب منها الأحجار عند عدم وجود مطابق.",
        "سلسلة مكشوفة على الطاولة يلعب عليها الجميع.",
      ],
      setup: [
        "تُخلط الأحجار وتُوزّع ٧ أحجار لكل لاعب في لعبة لاعبين، أو ٥ في لعبة ثلاثة أو أربعة (قابل للتعديل).",
        "تُترك بقية الأحجار في السوق مقلوبة.",
        "يبدأ صاحب أكبر حجر مزدوج في يده، وإن لم يوجد يبدأ صاحب أعلى مجموع نقاط في حجر واحد.",
      ],
      steps: [
        "<strong>البدء:</strong> أول حجر يُلعب يبدأ السلسلة، ويصبح طرفاه هما الرقمان الظاهران.",
        "<strong>المطابقة:</strong> في دورك العب حجرًا يحمل رقمًا يطابق أحد طرفي السلسلة، ويُوضع بحيث يلامس الطرف المطابق.",
        "<strong>السحب:</strong> إذا لم تملك حجرًا مطابقًا، اسحب حجرًا من السوق. إن كان مطابقًا يمكنك لعبه، وإلا مرّر الدور.",
        "<strong>التمرير:</strong> إذا كان السوق فارغًا ولا تملك حجرًا مطابقًا، مرّر الدور.",
        "<strong>نهاية الجولة:</strong> تنتهي الجولة عندما يفرغ أحد اللاعبين يده، أو عندما يتوقف الجميع عن اللعب والسوق فارغ.",
      ],
      winning: "من يفرغ يده أولًا يجمع مجموع نقاط أحجار جميع الخصوم المتبقية. إذا توقفت الجولة، يفوز صاحب أقل مجموع نقاط في يده ويجمع نقاط الآخرين. تُلعب جولات حتى يبلغ أحد اللاعبين هدف النقاط.",
      notes: [
        "الحجر المزدوج يُقرأ برقمين متساويين، ويمكن لعبه على أي طرف يحمل الرقم نفسه.",
        "لا يوجد اتجاه إجباري للسلسلة؛ يمكن اللعب على الطرفين الأيمن والأيسر.",
        "السوق يُسحب منه تلقائيًا في النسخة الرقمية عند الحاجة.",
        "يد اللاعب الحالي فقط ظاهرة؛ تُعرض أيدي الخصوم كأعداد.",
        "الأحجار مرسومة بالكامل بـ CSS، بلا أصول خارجية.",
      ],
    },

    create(root, api) {
      rootRef = root;
      apiRef = api;
      aiRunner = AI.runner();
      clearTimeout(roundTimer);
      clearTimeout(passTimer);
      state = newState(api.options || {});
      state.scores = state.players.map(() => 0);
      apiRef.log("بدأت لعبة الدومينو مع " + ar(state.players.length) + " لاعبين.", "accent");
      deal();

      if (new URLSearchParams(location.search).has("bgdebug")) {
        window.__bgDebug = {
          get state() { return state; },
          get players() { return state.players; },
          render,
          place,
          deal,
          canPlay,
          legalTiles,
          sideFor,
          handPips,
          setCurrent(index) {
            if (!state) return;
            state.current = U.clamp(Number(index) || 0, 0, state.players.length - 1);
            render();
          },
          give(index, values) {
            if (!state || !state.players[index]) return;
            const tiles = (values || []).map((pair, i) => ({ id: "x" + index + "_" + i + "_" + Date.now(), a: pair[0], b: pair[1] }));
            state.players[index].hand = tiles;
            render();
          },
          setChain(values) {
            if (!state) return;
            state.chain = (values || []).map((pair, i) => ({ id: "ch" + i, a: pair[0], b: pair[1] }));
            state.ends = state.chain.length ? [state.chain[0].a, state.chain[state.chain.length - 1].b] : [null, null];
            render();
          },
        };
      }

      rootRef.addEventListener("click", onClick);
      return {
        netSnapshot() { return state ? BG.netCodec.encode(state) : null; },
        netLoad(data) {
          if (!data) return;
          BG.closeDialogs();
          if (aiRunner) aiRunner.clear();
          clearTimeout(roundTimer);
          clearTimeout(passTimer);
          state = BG.netCodec.decode(data);
          state.players.forEach((player) => { player.hand = Array.isArray(player.hand) ? player.hand : []; });
          state.boneyard = Array.isArray(state.boneyard) ? state.boneyard : [];
          state.chain = Array.isArray(state.chain) ? state.chain : [];
          state.scores = Array.isArray(state.scores) ? state.scores : state.players.map(() => 0);
          state.busy = false;
          render();
        },
        netSeat() { return state ? state.current : -1; },
        netOver() { return !!(state && state.over); },
        netResume() {
          if (!state) return;
          state.busy = false;
          render();
          if (!state.over) settle();
        },
        destroy() {
          if (aiRunner) aiRunner.clear();
          aiRunner = null;
          clearTimeout(roundTimer);
          clearTimeout(passTimer);
          roundTimer = null;
          passTimer = null;
          if (rootRef) rootRef.removeEventListener("click", onClick);
          rootRef = null;
          apiRef = null;
          state = null;
        },
      };
    },
  };

  BG.register(game);
})();
