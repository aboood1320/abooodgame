/* ==========================================================================
   أوتيلو / ريفيرسي — ثمانية على ثمانية
   قواعد قفل الخطوط، تمرير تلقائي، وتقييم أركان مع بحث ألفا-بيتا.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const AI = BG.ai;
  const XG = BG.xg;
  const ar = XG.ar;
  const esc = XG.esc;

  const N = 8;
  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const CORNERS = new Set([0, 7, 56, 63]);
  const WEIGHTS = [
    120, -20, 20, 5, 5, 20, -20, 120,
    -20, -40, -5, -5, -5, -5, -40, -20,
    20, -5, 15, 3, 3, 15, -5, 20,
    5, -5, 3, 3, 3, 3, -5, 5,
    5, -5, 3, 3, 3, 3, -5, 5,
    20, -5, 15, 3, 3, 15, -5, 20,
    -20, -40, -5, -5, -5, -5, -40, -20,
    120, -20, 20, 5, 5, 20, -20, 120,
  ];

  const NEIGHBORS = (function () {
    const list = new Array(64);
    for (let i = 0; i < 64; i++) {
      const r = Math.floor(i / N);
      const c = i % N;
      const cells = [];
      for (const [dr, dc] of DIRS) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= 0 && rr < N && cc >= 0 && cc < N) cells.push(rr * N + cc);
      }
      list[i] = cells;
    }
    return list;
  })();

  let rootRef = null;
  let apiRef = null;
  let state = null;
  let aiRunner = null;
  let timer = null;

  const other = (seat) => (seat === 0 ? 1 : 0);

  function initialBoard() {
    const board = new Array(64).fill(null);
    board[27] = 0; board[28] = 1; board[35] = 1; board[36] = 0;
    return board;
  }

  function flipsFor(board, seat, index) {
    if (index < 0 || index > 63 || board[index] != null) return [];
    const r = Math.floor(index / N);
    const c = index % N;
    const flips = [];
    for (const [dr, dc] of DIRS) {
      let rr = r + dr;
      let cc = c + dc;
      const line = [];
      while (rr >= 0 && rr < N && cc >= 0 && cc < N) {
        const at = rr * N + cc;
        if (board[at] == null) break;
        if (board[at] === seat) {
          if (line.length) flips.push(...line);
          break;
        }
        line.push(at);
        rr += dr;
        cc += dc;
      }
    }
    return flips;
  }

  function legalMoves(board, seat) {
    const moves = [];
    for (let i = 0; i < 64; i++) {
      const flips = flipsFor(board, seat, i);
      if (flips.length) moves.push({ index: i, flips });
    }
    return moves;
  }

  function count(board) {
    let black = 0;
    let white = 0;
    board.forEach((cell) => { if (cell === 0) black += 1; else if (cell === 1) white += 1; });
    return { black, white };
  }

  function makePlayers() {
    return XG.players(apiRef, 2, ["#cf9f68", "#e7e2d1"]).map((player, index) => {
      if (index === 0 && !player.name) player.name = "الأسود";
      if (index === 1 && !player.name) player.name = "الأبيض";
      player.color = index === 0 ? "#202926" : "#efe4c8";
      return player;
    });
  }

  function newState() {
    return {
      board: initialBoard(),
      players: makePlayers(),
      current: 0,
      last: null,
      fx: null,
      notice: "الدور للأسود — اختر خانة مضيئة لوضع قطعة.",
      over: false,
    };
  }

  function cur() { return state.players[state.current]; }

  /* byAi: حركة الكمبيوتر تمرّ من هذه الدالة نفسها فلا تُفحص ب«هل يستطيع البشري التصرف» (كان يرفضها فلا يتحرك الكمبيوتر) */
  function play(index, byAi) {
    if (!state || state.over) return false;
    if (!byAi && !XG.canAct(apiRef, state, state.current, state.over)) return false;
    const flips = flipsFor(state.board, state.current, index);
    if (!flips.length) {
      apiRef.toast("هذه الخانة غير قانونية.", "warn");
      return false;
    }
    const seat = state.current;
    const flippedFrom = flips.length ? state.board[flips[0]] : null;
    state.board[index] = seat;
    flips.forEach((at) => { state.board[at] = seat; });
    state.last = { index, flips, seat };
    /* حركة قلب الأقراص تُستهلك في الرسم التالي فقط، فلا تتكرر مع كل تحديث */
    state.fx = { placed: index, flips: flips.slice(), from: flippedFrom };
    apiRef.log(
      "<strong>" + esc(cur().name) + "</strong> وضع قطعة في " + esc(cellName(index)) + " وقلب " + ar(flips.length) + " قطعة.",
      "accent"
    );
    afterMove(seat);
    return true;
  }

  function cellName(index) {
    const rows = "ABCDEFGH";
    return rows[Math.floor(index / N)] + String((index % N) + 1);
  }

  function afterMove(seat) {
    const opp = other(seat);
    if (legalMoves(state.board, opp).length) {
      state.current = opp;
      state.notice = "الدور لـ" + cur().name + " — اختر حركة قانونية.";
      finishTurn();
      return;
    }
    if (legalMoves(state.board, seat).length) {
      state.notice = "لا حركة لـ" + state.players[opp].name + " — يمرّ الدور ويعود لـ" + state.players[seat].name + ".";
      apiRef.log("لا توجد حركة لـ<strong>" + esc(state.players[opp].name) + "</strong>؛ تمرير تلقائي.", "warn");
      finishTurn();
      return;
    }
    finish();
  }

  function finishTurn() {
    apiRef.setStatus("دور " + cur().name);
    render();
    settle();
  }

  function finish() {
    state.over = true;
    const score = count(state.board);
    const players = state.players;
    const scores = players.map((p) => (p.index === 0 ? score.black : score.white));
    const ranking = players.map((p, index) => ({ name: p.name, value: scores[index] })).sort((a, b) => b.value - a.value);
    const winner = ranking[0];
    const tie = ranking[0].value === ranking[1].value;
    state.notice = tie ? "انتهت اللعبة بالتعادل " + ar(winner.value) + " — " + ar(ranking[1].value) + "." : "فاز " + winner.name + " بـ" + ar(winner.value) + " مقابل " + ar(ranking[1].value) + ".";
    apiRef.setStatus("انتهت اللعبة", "over");
    apiRef.log(state.notice, "accent");
    render();
    apiRef.gameOver({
      title: tie ? "تعادل في أوتيلو" : "انتهت أوتيلو",
      text: "اللوح ممتلئ أو لا توجد حركات لأي طرف. الفائز صاحب أكبر عدد قطع.",
      winner: tie ? "تعادل " + ar(winner.value) + " — " + ar(ranking[1].value) : winner.name + " — " + ar(winner.value) + " قطعة",
      icon: "⚫",
      standings: ranking,
    });
  }

  /* ------------------------------ الذكاء ------------------------------ */

  function evaluate(board, seat) {
    const opp = other(seat);
    let score = 0;
    let empties = 0;
    let myDiscs = 0;
    let theirDiscs = 0;

    for (let i = 0; i < 64; i++) {
      const cell = board[i];
      if (cell == null) { empties += 1; continue; }
      if (cell === seat) { score += WEIGHTS[i]; myDiscs += 1; }
      else { score -= WEIGHTS[i]; theirDiscs += 1; }
    }

    const myMoves = legalMoves(board, seat).length;
    const theirMoves = legalMoves(board, opp).length;
    const discDiff = myDiscs - theirDiscs;

    /* الحدود (القطع الملاصقة للخانات الفارغة) خطر في بداية اللعب. */
    let myFrontier = 0;
    let theirFrontier = 0;
    for (let i = 0; i < 64; i++) {
      const cell = board[i];
      if (cell == null) continue;
      const touchesEmpty = NEIGHBORS[i].some((at) => board[at] == null);
      if (!touchesEmpty) continue;
      if (cell === seat) myFrontier += 1;
      else theirFrontier += 1;
    }

    if (empties > 18) {
      score += (myMoves - theirMoves) * 12;
      score += (theirFrontier - myFrontier) * 2;
      score += discDiff * 0.5;
    } else if (empties > 8) {
      score += (myMoves - theirMoves) * 6;
      score += (theirFrontier - myFrontier);
      score += discDiff * 3;
    } else {
      score += (myMoves - theirMoves) * 2;
      score += discDiff * 14;
    }
    return score;
  }

  function finalScore(board, seat) {
    const tally = count(board);
    const mine = seat === 0 ? tally.black : tally.white;
    const theirs = seat === 0 ? tally.white : tally.black;
    return (mine - theirs) * 10000 + (mine > theirs ? 1000 : mine < theirs ? -1000 : 0);
  }

  function search(board, seat, depth, alpha, beta, turn) {
    if (depth === 0) return evaluate(board, seat);
    const moves = legalMoves(board, turn);
    if (!moves.length) {
      if (!legalMoves(board, other(turn)).length) return finalScore(board, seat);
      return search(board, seat, depth - 1, alpha, beta, other(turn));
    }
    const maximizing = turn === seat;
    let best = maximizing ? -Infinity : Infinity;
    const ordered = moves.slice().sort((a, b) => {
      const cornerA = CORNERS.has(a.index) ? 1 : 0;
      const cornerB = CORNERS.has(b.index) ? 1 : 0;
      return cornerB - cornerA || WEIGHTS[b.index] - WEIGHTS[a.index];
    });
    for (const move of ordered) {
      const next = board.slice();
      next[move.index] = turn;
      move.flips.forEach((at) => { next[at] = turn; });
      const value = search(next, seat, depth - 1, alpha, beta, other(turn));
      if (maximizing) {
        best = Math.max(best, value);
        alpha = Math.max(alpha, value);
      } else {
        best = Math.min(best, value);
        beta = Math.min(beta, value);
      }
      if (beta <= alpha) break;
    }
    return best;
  }

  function bestMove(seat) {
    const moves = legalMoves(state.board, seat);
    if (!moves.length) return null;
    const level = state.players[seat].level;
    const empties = state.board.filter((cell) => cell == null).length;

    if (level === "easy" && Math.random() < 0.45) return U.pick(moves);

    let depth = level === "easy" ? 2 : level === "normal" ? 4 : level === "hard" ? 5 : 8;
    if (moves.length <= 4) depth += 1;
    /* نهاية اللعب: ابحث حتى النتيجة النهائية إن أمكن. */
    if (empties <= 10) depth = Math.max(depth, Math.min(12, empties + 2));

    const noise = level === "easy" ? 25 : level === "normal" ? 6 : 0;
    let best = moves[0];
    let bestValue = -Infinity;
    for (const move of moves) {
      const next = state.board.slice();
      next[move.index] = seat;
      move.flips.forEach((at) => { next[at] = seat; });
      const value = search(next, seat, depth - 1, -Infinity, Infinity, other(seat)) +
        (noise ? Math.random() * noise : 0);
      if (value > bestValue) { bestValue = value; best = move; }
    }

    if (level === "normal" && moves.length > 1 && Math.random() < 0.08) return U.pick(moves);
    return best;
  }

  function aiStep() {
    if (!state || state.over) return;
    if (!XG.cpuTurn(apiRef, state, state.current)) return;
    const move = bestMove(state.current);
    if (!move) { afterMove(state.current); return; }
    play(move.index, true);
  }

  function settle() {
    if (!state || state.over) return;
    if (XG.cpuTurn(apiRef, state, state.current)) {
      clearTimeout(timer);
      timer = setTimeout(aiStep, AI.delay(cur().level, 0.9));
    }
  }

  /* ------------------------------ العرض ------------------------------ */

  function render() {
    if (!rootRef || !state) return;
    const score = count(state.board);
    const moves = legalMoves(state.board, state.current);
    const moveSet = new Set(moves.map((m) => m.index));
    const can = XG.canAct(apiRef, state, state.current, state.over);
    const fx = state.fx || null;
    state.fx = null;
    const cells = state.board.map((cell, index) => {
      const cls = "ot-cell" + (moveSet.has(index) && can ? " is-move" : "") + (state.last && state.last.index === index ? " is-last" : "");
      const flipAt = fx && fx.flips ? fx.flips.indexOf(index) : -1;
      const flipping = flipAt >= 0;
      const oldSeat = flipping ? fx.from : null;
      /* مفتاح ثابت لكل خانة: القرص الجديد يدخل مرة واحدة، والقرص المقلوب
         يبقى في مكانه ويلتف حول نفسه بدل أن يطير من خانة أخرى. */
      const piece = cell == null ? "" :
        '<span class="ot-piece ' + (cell === 0 ? "black" : "white") +
        (flipping ? " is-flipping was-" + (oldSeat === 0 ? "black" : "white") : "") +
        '" data-fx-piece="ot-' + index + '" data-fx-enter="drop"' +
        (flipping ? ' style="--ot-delay:' + (flipAt * 26) + 'ms"' : "") +
        '><span class="ot-disc"></span></span>';
      return '<button type="button" class="' + cls + '" data-ot-cell="' + index + '" ' +
        (cell == null && can && moveSet.has(index) ? "" : "disabled") +
        ' aria-label="خانة ' + cellName(index) + (cell == null ? " فارغة" : cell === 0 ? " سوداء" : " بيضاء") + '">' + piece + "</button>";
    }).join("");

    const playerRows = state.players.map((player) => {
      const value = player.index === 0 ? score.black : score.white;
      return (
        '<div class="ot-score ' + (state.current === player.index ? "is-current" : "") + '" style="--pc:' + player.color + '">' +
        '<span class="xg-row">' + BG.playerProfile.playerHTML(player, "ot-player-avatar") + "<span>" + esc(player.name) + "</span></span>" +
        "<strong>" + ar(value) + "</strong></div>"
      );
    }).join("");

    rootRef.innerHTML =
      '<div class="xg ot">' +
      XG.bar("أوتيلو", "اقلب أكبر عدد من القطع · ثمانية على ثمانية", [
        XG.chip("الدور", esc(cur().name), "is-live"),
        XG.chip("الحركات", ar(moves.length)),
      ].join("")) +
      '<div class="ot-layout"><div class="ot-board" role="grid" aria-label="لوح أوتيلو">' + cells + "</div>" +
      '<aside class="ot-side"><div class="xg-panel"><h3>النتيجة</h3>' + playerRows +
      '<p class="ot-note">' + esc(state.notice) + "</p></div>" +
      '<div class="xg-panel"><h3>كيف تلعب</h3><p class="ot-note">اختر خانة مضيئة. تُقلب كل القطع المحصورة بين قطعتك الجديدة وأقرب قطعة لك في أي اتجاه. إن لم يجد الخصم حركة يمرّ دوره تلقائيًا.</p></div>' +
      "</aside></div></div>";
  }

  function onClick(event) {
    if (!state || state.over) return;
    const cell = event.target.closest("[data-ot-cell]");
    if (!cell) return;
    play(Number(cell.dataset.otCell));
  }

  const game = {
    id: "othello",
    name: "أوتيلو",
    en: "OTHELLO",
    icon: "⚫",
    accent: "#759b7c",
    cardClass: "card-othello",
    tagline: "اقلب خطوط الخصم بين قطعتيك، وأمسك الأركان لتسيطر على اللوح.",
    players: "2",
    duration: "15–30 دقيقة",
    complexity: "سهلة",
    minPlayers: 2,
    maxPlayers: 2,
    defaultPlayers: 2,

    options: {
      hint: "لعبة لاعبين على لوح 8×8. البداية أربع قطع في المنتصف.",
      defaults: {},
      fields: [],
      summary() { return "8×8 · لاعبين · قلب الخطوط"; },
    },

    rules: {
      goal: "امتلك أكبر عدد من القطع عند نهاية اللعبة. تقلب كل حركة جميع قطع الخصم المحصورة أفقيًا أو عموديًا أو قطريًا بين قطعتك الجديدة وقطعة أخرى لك.",
      facts: [["اللوح", "8×8"], ["اللاعبون", "2"], ["البداية", "4 قطع"], ["الفوز", "أكثر قطع"]],
      components: [
        "لوح 8×8 بخانات خضراء.",
        "64 قطعة ذات وجهين: أسود وأبيض.",
        "اللاعب الأول يلعب بالأسود والثاني بالأبيض.",
      ],
      setup: [
        "توضع أربع قطع في وسط اللوح: أبيض في D4 وE5، أسود في E4 وD5 (أو العكس حسب الدور).",
        "الأسود يبدأ أولًا في النسخة الافتراضية.",
        "الحركة الأولى يجب أن تكون محاذية لقطعة خصم بحيث تُحصر بين قطعتين لك.",
      ],
      steps: [
        "<strong>الحركة:</strong> ضع قطعة على خانة مضيئة. يجب أن تحصر صفًا متصلًا من قطع الخصم بين قطعتك الجديدة وقطعة لك.",
        "<strong>القلب:</strong> تنقلب كل القطع المحصورة إلى لونك.",
        "<strong>التمرير:</strong> إذا لم تملك حركة قانونية يمرّ دورك تلقائيًا.",
        "<strong>النهاية:</strong> تنتهي اللعبة عند امتلاء اللوح أو عندما لا يملك أي لاعب حركة.",
        "<strong>الفوز:</strong> صاحب أكبر عدد قطع على اللوح يفوز. التعادل ممكن.",
      ],
      winning: "عند نهاية اللعبة تُعدّ القطع. الفائز من يملك العدد الأكبر، ويفوز الأبيض عند التعادل في بعض البطولات لكن هذه النسخة تعلن التعادل.",
      notes: [
        "الأركان قوية جدًا لأنها لا تُقلب أبدًا؛ الخانات الملاصقة للأركان خطرة في بداية اللعبة.",
        "تقييم الذكاء الاصطناعي يوازن بين الأركان والحركة المتاحة وعدد القطع.",
        "الخانات المضيئة تُظهر الحركات القانونية فقط.",
      ],
    },

    create(root, api) {
      rootRef = root;
      apiRef = api;
      aiRunner = AI.runner();
      clearTimeout(timer);
      state = newState();
      apiRef.log("بدأت أوتيلو. الأسود يبدأ، والفوز بأكبر عدد قطع.", "accent");
      apiRef.setStatus("دور " + cur().name);
      render();
      settle();

      if (new URLSearchParams(location.search).has("bgdebug")) {
        window.__bgDebug = {
          get state() { return state; },
          render,
          legalMoves: () => legalMoves(state.board, state.current),
          play,
          aiStep,
          bestMove,
          count: () => count(state.board),
          setCurrent(index) {
            if (!state) return;
            state.current = index === 1 ? 1 : 0;
            render();
            settle();
          },
        };
      }

      rootRef.addEventListener("click", onClick);
      return {
        netSnapshot() { return state ? BG.netCodec.encode(state) : null; },
        netLoad(data) {
          if (!data) return;
          BG.closeDialogs();
          clearTimeout(timer);
          state = BG.netCodec.decode(data);
          render();
        },
        netSeat() { return state ? state.current : -1; },
        netOver() { return !!(state && state.over); },
        netResume() { if (state) { render(); settle(); } },
        destroy() {
          if (aiRunner) aiRunner.clear();
          aiRunner = null;
          clearTimeout(timer);
          timer = null;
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
