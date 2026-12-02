/* ==========================================================================
   أونو — تخلّص من بطاقاتك أولًا (نسخة رقمية محلية كاملة)
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const FX = BG.fx;
  const AI = BG.ai;

  const COLORS = {
    red: { name: "أحمر", hex: "#d95356" },
    yellow: { name: "أصفر", hex: "#e3ae38" },
    green: { name: "أخضر", hex: "#4aa87b" },
    blue: { name: "أزرق", hex: "#4d83c4" },
  };
  const COLOR_KEYS = ["red", "yellow", "green", "blue"];
  const PCOLORS = ["#ef8074", "#5fa8f5", "#f2c75c", "#69cd8d", "#b98cd9", "#f0a35e"];
  const UNO_PENALTY = 2;

  /* ------------------------------ البطاقات ------------------------------ */

  function buildDeck() {
    const deck = [];
    let serial = 0;
    COLOR_KEYS.forEach((color) => {
      const add = (type, value, count) => {
        for (let i = 0; i < count; i++) {
          deck.push({ id: color + "-" + type + "-" + (value == null ? "x" : value) + "-" + serial++, color, type, value: value == null ? null : value });
        }
      };
      add("number", 0, 1);
      for (let value = 1; value <= 9; value++) add("number", value, 2);
      add("skip", null, 2);
      add("reverse", null, 2);
      add("draw2", null, 2);
    });
    for (let i = 0; i < 4; i++) deck.push({ id: "wild-0-" + serial++, color: "wild", type: "wild", value: null });
    for (let i = 0; i < 4; i++) deck.push({ id: "wild4-0-" + serial++, color: "wild", type: "wild4", value: null });
    return deck;
  }

  function cardLabel(card) {
    if (!card) return "";
    const color = COLORS[card.color] ? COLORS[card.color].name : "";
    if (card.type === "number") return color + " " + card.value;
    if (card.type === "skip") return color + " تخطٍّ";
    if (card.type === "reverse") return color + " عكس";
    if (card.type === "draw2") return color + " +2";
    if (card.type === "wild") return "بطاقة برّية";
    return "بطاقة برّية +4";
  }

  function cardPoints(card) {
    if (card.type === "number") return card.value;
    if (card.type === "wild" || card.type === "wild4") return 50;
    return 20;
  }

  function cardFace(card) {
    if (card.type === "number") return String(card.value);
    if (card.type === "skip") return "⊘";
    if (card.type === "reverse") return "⇄";
    if (card.type === "draw2") return "+2";
    if (card.type === "wild") return "★";
    return "+4";
  }

  /* ------------------------------ الحالة ------------------------------ */

  let rootRef = null;
  let apiRef = null;
  let state = null;
  let aiRunner = null;
  let unoTimer = null;
  let unoFlashTimer = null;
  const UNO_GRACE_MS = 2800;
  const UNO_FLASH_MS = 2600;

  function cur() {
    return state.players[state.current];
  }

  function isOnline() {
    return !!(apiRef && apiRef.net && apiRef.net.enabled);
  }

  function unoOption(key) {
    const opts = (apiRef && apiRef.options) || {};
    const defaults = { drawUntilPlayable: false, stackDraw: false, challengeWild4: true, matchTo500: true, requireUnoCallout: true };
    if (Object.prototype.hasOwnProperty.call(opts, key)) return !!opts[key];
    return !!defaults[key];
  }


  /** المقعد الذي يجلس عليه هذا الجهاز (أو -1 للمشاهد).
      في اللعب المحلي مع لاعب بشري واحد تبقى يده هي المعروضة دائمًا،
      وفي اللعب التبادلي (أكثر من بشري) تُعرض يد صاحب الدور. */
  function viewerIndex() {
    if (isOnline()) return Number.isInteger(apiRef.net.seat) ? apiRef.net.seat : -1;
    if (!state) return -1;
    const humans = state.players.filter((player) => !player.isCpu);
    if (humans.length === 1) return humans[0].index;
    return state.current;
  }

  function viewerPlayer() {
    const index = viewerIndex();
    return state && index >= 0 && state.players[index] ? state.players[index] : null;
  }

  /** المقعد البشري الذي تُمثّله اليد السفلية. لا يُرسم له مقعد منفصل.
      في الشبكة: مقعد اللاعب أو -1 للمشاهد. محليًا: اللاعب البشري الوحيد،
      أو صاحب الدور في اللعب التبادلي. */
  function heroIndex() {
    if (isOnline()) {
      const seat = apiRef && apiRef.net ? apiRef.net.seat : -1;
      return Number.isInteger(seat) && seat >= 0 ? seat : -1;
    }
    if (!state) return 0;
    const humans = state.players.filter((player) => !player.isCpu);
    if (humans.length === 1) return humans[0].index;
    return state.players[state.current] && !state.players[state.current].isCpu ? state.current : 0;
  }

  /** هل يحق لهذا الجهاز رؤية يد اللاعب النشط الآن؟ */
  function canSeeActiveHand() {
    return !isOnline() || viewerIndex() === state.current;
  }

  function topCard() {
    return state.discard[state.discard.length - 1] || null;
  }

  function nextIndex(step) {
    const n = state.players.length;
    const offset = (state.dir * (step || 1)) % n;
    return ((state.current + offset) % n + n) % n;
  }

  function nextFrom(index, step) {
    const n = state.players.length;
    const offset = (state.dir * (step || 1)) % n;
    return ((index + offset) % n + n) % n;
  }

  function matches(card) {
    const top = topCard();
    if (!top) return true;
    if (card.color === "wild") return true;
    if (card.color === state.color) return true;
    if (card.type === "number") return top.type === "number" && card.value === top.value;
    if (card.type === "skip" || card.type === "reverse" || card.type === "draw2") return top.type === card.type;
    return false;
  }

  function isPlayable(card, playerIndex) {
    if (!state || state.over) return false;
    if (playerIndex !== state.current) return false;
    if (state.phase !== "play" && state.phase !== "drawn") return false;
    if (state.phase === "drawn" && card.id !== state.drawnCard) return false;
    if (state.pendingDraw > 0) {
      const top = topCard();
      if (card.type === "draw2" && top && top.type === "draw2") return true;
      if (card.type === "wild4" && top && (top.type === "wild4" || top.type === "draw2")) return true;
      return false;
    }
    return matches(card);
  }

  function sortHand(hand) {
    const order = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
    const typeOrder = { number: 0, skip: 1, reverse: 2, draw2: 3, wild: 4, wild4: 5 };
    return hand.slice().sort((a, b) => {
      if (order[a.color] !== order[b.color]) return order[a.color] - order[b.color];
      if (typeOrder[a.type] !== typeOrder[b.type]) return typeOrder[a.type] - typeOrder[b.type];
      return (a.value || 0) - (b.value || 0);
    });
  }

  /* ------------------------------ السحب ------------------------------ */

  function refillDeck() {
    if (state.deck.length) return true;
    if (state.discard.length <= 1) return false;
    const top = state.discard.pop();
    state.deck = U.shuffle(state.discard);
    state.discard = [top];
    if (FX) FX.sound("shuffle");
    if (apiRef) apiRef.log("نفدت كومة السحب، فأُعيد خلط البطاقات المكشوفة مع الاحتفاظ بالبطاقة العليا.", "");
    return true;
  }

  function drawInto(playerIndex, count) {
    let got = 0;
    for (let i = 0; i < count; i++) {
      if (!state.deck.length && !refillDeck()) break;
      state.players[playerIndex].hand.push(state.deck.shift());
      got += 1;
    }
    if (got && state.players[playerIndex].hand.length > 1) {
      if (Array.isArray(state.unoCalled)) state.unoCalled[playerIndex] = false;
      if (state.unoPending && state.unoPending.player === playerIndex) state.unoPending = null;
    }
    return got;
  }

  function drawPhrase(count) {
    if (count === 0) return "لم يسحب أي بطاقة";
    if (count === 1) return "سحب بطاقة واحدة";
    if (count === 2) return "سحب بطاقتين";
    return "سحب " + count + " بطاقات";
  }

  /** صياغة عدد البطاقات بصيغة عربية سليمة (مفرد/مثنى/جمع). */
  function cardCountText(count) {
    if (count === 0) return "لا بطاقات";
    if (count === 1) return "بطاقة واحدة";
    if (count === 2) return "بطاقتان";
    return count + (count >= 3 && count <= 10 ? " بطاقات" : " بطاقة");
  }

  function setTurnNotice(extra) {
    const player = cur();
    const pendingUno = state.unoPending && state.players[state.unoPending.player]
      ? "أونو! على " + state.players[state.unoPending.player].name + " الضغط الآن وإلا سحب بطاقتين. "
      : "";
    state.notice =
      (extra ? extra + ". " : "") +
      pendingUno +
      (state.pendingDraw > 0
        ? "دور " + player.name + " — عليه سحب " + state.pendingDraw + " بطاقات: كدّس +2/+4 مماثلة أو اسحب العقوبة."
        : "دور " + player.name + " — العب بطاقة مطابقة أو اسحب بطاقة.");
    if (apiRef) apiRef.setStatus("دور " + AI.statusName(player));
  }

  /* ------------------------------ إعلان أونو ------------------------------ */

  function clearUnoTimers() {
    if (unoTimer) { clearTimeout(unoTimer); unoTimer = null; }
    if (unoFlashTimer) { clearTimeout(unoFlashTimer); unoFlashTimer = null; }
  }

  /** مهلة سماح قصيرة بعد الوصول لبطاقة واحدة قبل تطبيق عقوبة النسيان. */
  function scheduleUnoPenalty() {
    if (unoTimer) { clearTimeout(unoTimer); unoTimer = null; }
    if (!state || !state.unoPending) return;
    const playerIndex = state.unoPending.player;
    unoTimer = setTimeout(() => {
      unoTimer = null;
      if (!state || !state.unoPending || state.unoPending.player !== playerIndex) return;
      if (unoCalledFor(playerIndex)) { state.unoPending = null; return; }
      if (resolveUnoPending()) render();
    }, UNO_GRACE_MS);
  }

  function unoCalledFor(playerIndex) {
    return !!(state && Array.isArray(state.unoCalled) && state.unoCalled[playerIndex]);
  }

  /** يزيل لافتة الإعلان بعد مدتها، سواء وُلدت محليًا أو وصلت من الشبكة. */
  function scheduleUnoFlashClear(flashId) {
    if (unoFlashTimer) clearTimeout(unoFlashTimer);
    unoFlashTimer = setTimeout(() => {
      unoFlashTimer = null;
      if (!state || !state.unoFlash || state.unoFlash.id !== flashId) return;
      state.unoFlash = null;
      if (rootRef) render();
    }, UNO_FLASH_MS);
  }

  /** حدث مرئي قصير لكل إعلان أو عقوبة؛ التكرار يُدار عبر المعرّف في العرض. */
  function flashUno(playerIndex, kind) {
    if (!state) return;
    const player = state.players[playerIndex];
    state.unoFlashSeq = (Number(state.unoFlashSeq) || 0) + 1;
    const flashId = state.unoFlashSeq;
    state.unoFlash = {
      id: flashId,
      player: playerIndex,
      name: player ? player.name : "",
      kind: kind || "call",
    };
    scheduleUnoFlashClear(flashId);
  }

  /** تسجيل إعلان «أونو» مع منع التكرار. automatic للكمبيوتر أو الوضع التلقائي. */
  function declareUno(playerIndex, opts) {
    const o = opts || {};
    if (!state || state.over || state.phase === "roundover") return false;
    const player = state.players[playerIndex];
    if (!player || player.hand.length < 1 || player.hand.length > 2) return false;
    if (player.isCpu && !o.automatic) return false;
    state.unoCalled = Array.isArray(state.unoCalled) ? state.unoCalled : state.players.map(() => false);
    state.unoCalled[playerIndex] = true;
    if (state.unoPending && state.unoPending.player === playerIndex) {
      state.unoPending = null;
      if (unoTimer) { clearTimeout(unoTimer); unoTimer = null; }
    }
    const oneLeft = player.hand.length === 1;
    flashUno(playerIndex, o.kind || (o.automatic ? "auto" : "call"));
    state.notice = oneLeft
      ? "أونو! " + player.name + " أعلن بقاء بطاقة واحدة."
      : "أونو! " + player.name + " أعلن مسبقًا أنه سيبقى ببطاقة واحدة.";
    if (apiRef) {
      apiRef.log("🔥 <strong>" + U.escape(player.name) + "</strong> أعلن «أونو!» — " +
        (oneLeft ? "بقيت بطاقة واحدة." : "استعد لإعلانها قبل بطاقته الأخيرة."), "good");
    }
    if (FX) FX.sound("point");
    if (o.render !== false) render();
    return true;
  }

  /** إن نسي اللاعب الإعلان قبل أن يتحرك اللاعب التالي، يسحب بطاقتين عقوبة. */
  function resolveUnoPending() {
    if (!state || !state.unoPending) return false;
    if (unoTimer) { clearTimeout(unoTimer); unoTimer = null; }
    const playerIndex = Number(state.unoPending.player);
    const player = state.players[playerIndex];
    state.unoPending = null;
    if (!player || unoCalledFor(playerIndex) || player.hand.length !== 1) return false;
    if (!unoOption("requireUnoCallout")) return false;
    const got = drawInto(playerIndex, UNO_PENALTY);
    state.unoCalled[playerIndex] = false;
    flashUno(playerIndex, "penalty");
    state.notice = "نسي " + player.name + " إعلان أونو! — سحب " + drawPhrase(got) + " كعقوبة.";
    if (apiRef) {
      apiRef.log("⚠️ <strong>" + U.escape(player.name) + "</strong> نسي إعلان «أونو!» فسحب " +
        got + " بطاقات عقوبة.", "warn");
    }
    if (FX) FX.sound("error");
    return true;
  }

  /* ------------------------------ سير الدور ------------------------------ */

  function playCard(card, chosenColor) {
    if (!state || state.over) return false;
    resolveUnoPending();
    const player = cur();
    const actual = player.hand.find((item) => item.id === card.id);
    if (!actual || !isPlayable(actual, state.current)) return false;

    player.hand = player.hand.filter((item) => item.id !== actual.id);
    state.discard.push(actual);
    state.lastCard = actual;
    state.drawnCard = null;

    const previousColor = state.color;
    let color = actual.color;
    if (actual.type === "wild" || actual.type === "wild4") {
      color = COLORS[chosenColor] ? chosenColor : U.pick(COLOR_KEYS);
    }
    state.color = color;

    if (apiRef) {
      apiRef.log(
        "<strong>" + U.escape(player.name) + "</strong> لعب " + U.escape(cardLabel(actual)) +
        ((actual.type === "wild" || actual.type === "wild4") ? " واختار اللون " + U.escape(COLORS[color].name) : "") + ".",
        "accent"
      );
    }
    if (FX) FX.sound("card");

    if (player.hand.length === 0) {
      endGame(state.current);
      return true;
    }

    if (player.hand.length === 1) {
      const requireCall = unoOption("requireUnoCallout");
      if (!requireCall) {
        /* الوضع التلقائي: يظهر الاحتفال فورًا دون مطالبة اللاعب بالضغط. */
        declareUno(state.current, { automatic: true, kind: "auto", render: false });
      } else if (player.isCpu) {
        /* الكمبيوتر لا ينسى الإعلان؛ البشر فقط يطالبون بالزر. */
        declareUno(state.current, { automatic: true, kind: "auto", render: false });
      } else if (!unoCalledFor(state.current)) {
        state.unoPending = { player: state.current };
        state.notice = "بقيت بطاقة واحدة لـ" + player.name + " — اضغط «أونو!» الآن وإلا سحب بطاقتين عقوبة.";
        if (apiRef) {
          apiRef.log("⚠️ <strong>" + U.escape(player.name) + "</strong> على بطاقة واحدة — يجب إعلان «أونو!» الآن.", "warn");
        }
        if (FX) FX.sound("point");
      }
    }

    let skip = false;
    let keepPending = false;
    let effect = "";

    if (actual.type === "reverse") {
      if (state.players.length === 2) {
        skip = true;
        effect = "عكس الاتجاه مع لاعبين — يعود الدور إلى " + player.name;
      } else {
        state.dir *= -1;
        effect = "انعكس اتجاه اللعب";
      }
    } else if (actual.type === "skip") {
      const target = nextIndex(1);
      skip = true;
      effect = "تخطّى دور " + state.players[target].name;
    } else if (actual.type === "draw2" || actual.type === "wild4") {
      const count = actual.type === "draw2" ? 2 : 4;
      const target = nextIndex(1);
      if (actual.type === "wild4" && unoOption("challengeWild4") && !unoOption("stackDraw")) {
        state.challenge = {
          offender: state.current,
          target,
          previousColor,
        };
        state.current = target;
        state.turn += 1;
        state.phase = "challenge";
        state.handRevealed = !BG.prefs.hideSecrets || isOnline();
        state.pendingDraw = 0;
        state.notice = "لعب " + player.name + " بطاقة +4. على " + state.players[target].name +
          " أن يتحدى البطاقة أو يقبل سحب أربع بطاقات.";
        if (apiRef) {
          apiRef.log("<strong>" + U.escape(player.name) + "</strong> لعب +4. القرار الآن لـ<strong>" +
            U.escape(state.players[target].name) + "</strong>: تحدٍّ أم سحب؟", "accent");
        }
        render();
        return true;
      }
      if (unoOption("stackDraw")) {
        state.pendingDraw = (state.pendingDraw || 0) + count;
        keepPending = true;
        effect = state.players[target].name + " " + state.pendingDraw + " بطاقات متراكمة (العقوبة تتزايد)";
      } else {
        const got = drawInto(target, count);
        skip = true;
        effect = state.players[target].name + " " + drawPhrase(got) + " وفقد دوره";
      }
    }

    if (effect && apiRef) apiRef.log(U.escape(effect) + ".", actual.type === "wild" || actual.type === "wild4" ? "accent" : "");

    state.current = nextIndex(skip ? 2 : 1);
    state.turn += 1;
    state.phase = "play";
    state.handRevealed = !BG.prefs.hideSecrets || isOnline();
    if (!keepPending) state.pendingDraw = 0;
    setTurnNotice(effect);
    render();
    if (state.unoPending) scheduleUnoPenalty();

    if (FX) {
      FX.after(() => {
        const discard = rootRef && rootRef.querySelector(".uno-card.is-discard");
        if (discard) FX.pop(discard);
      }, 30);
    }
    return true;
  }

  /** تحدي بطاقة +4: النجاح يعاقب صاحب البطاقة، والفشل يكلّف المتحدّي 6 بطاقات. */
  function resolveChallenge(accept) {
    if (!state || state.over || state.phase !== "challenge" || !state.challenge) return;
    resolveUnoPending();
    const challenge = state.challenge;
    const offender = state.players[challenge.offender];
    const target = state.players[challenge.target];
    if (!offender || !target) { state.challenge = null; state.phase = "play"; return; }
    const guilty = offender.hand.some((card) => card.color === challenge.previousColor);
    state.challenge = null;
    let effect = "";

    if (!accept) {
      const got = drawInto(challenge.target, 6);
      state.current = nextFrom(challenge.target, 1);
      effect = target.name + " قبل +4 وسحب " + drawPhrase(got) + " (العقوبة الكاملة) وفقد دوره";
      if (apiRef) apiRef.log("قبل <strong>" + U.escape(target.name) + "</strong> بطاقة +4 وسحب " + got + " بطاقات.", "");
    } else if (guilty) {
      const got = drawInto(challenge.offender, 4);
      state.current = challenge.target;
      effect = "نجح التحدي — " + offender.name + " كان يملك لونًا مطابقًا، فسحب " + drawPhrase(got) + ". دور " + target.name;
      if (apiRef) {
        apiRef.log("🎯 <strong>" + U.escape(target.name) + "</strong> تحدّى +4 بنجاح! كان لدى <strong>" +
          U.escape(offender.name) + "</strong> لون مطابق، فسحب " + got + " بطاقات.", "good");
      }
      if (FX) FX.sound("point");
    } else {
      const got = drawInto(challenge.target, 6);
      state.current = nextFrom(challenge.target, 1);
      effect = "فشل التحدي — " + target.name + " سحب " + drawPhrase(got) + " وفقد دوره";
      if (apiRef) {
        apiRef.log("❌ فشل تحدّي <strong>" + U.escape(target.name) + "</strong> — لم يكن لدى <strong>" +
          U.escape(offender.name) + "</strong> لون مطابق، فسحب " + got + " بطاقات.", "warn");
      }
      if (FX) FX.sound("error");
    }

    state.phase = "play";
    state.turn += 1;
    state.handRevealed = !BG.prefs.hideSecrets || isOnline();
    state.pendingDraw = 0;
    setTurnNotice(effect);
    render();
  }

  function drawCard() {
    if (!state || state.over || state.phase !== "play") return;
    resolveUnoPending();
    if (state.pendingDraw > 0) {
      const n = state.pendingDraw;
      state.pendingDraw = 0;
      drawInto(state.current, n);
      state.current = nextIndex(1);
      state.turn += 1;
      state.phase = "play";
      state.drawnCard = null;
      state.handRevealed = !BG.prefs.hideSecrets || isOnline();
      setTurnNotice("");
      render();
      if (FX) FX.sound("card");
      return;
    }
    if (!state.handRevealed && !AI.isCpu(cur())) {
      BG.toast("أظهر يدك أولًا لتعرف ما لديك قبل السحب.", "warn");
      if (FX) FX.sound("error");
      return;
    }
    if (!state.deck.length && !refillDeck()) {
      state.phase = "drawn";
      state.drawnCard = null;
      state.notice = "لا توجد بطاقات متاحة للسحب. يمكنك إنهاء الدور.";
      if (FX) FX.sound("error");
      render();
      return;
    }
    let drawnCount = 0;
    let lastCard = null;
    let playable = false;
    do {
      if (!state.deck.length && !refillDeck()) break;
      const c = state.deck.shift();
      cur().hand.push(c);
      drawnCount += 1;
      lastCard = c;
      playable = matches(c);
    } while (unoOption("drawUntilPlayable") && !playable && state.deck.length);

    state.phase = "drawn";
    state.drawnCard = (playable && lastCard) ? lastCard.id : null;

    const player = cur();
    if (apiRef) apiRef.log("<strong>" + U.escape(player.name) + "</strong> سحب بطاقة من كومة السحب.", "");
    state.notice = playable
      ? "سحبت بطاقة قابلة للعب. يمكنك لعبها الآن أو إنهاء الدور."
      : "سحبت بطاقة غير مطابقة. يمكنك إنهاء الدور.";
    if (FX) FX.sound("card");
    render();
  }

  function passTurn() {
    if (!state || state.over || state.phase !== "drawn") return;
    resolveUnoPending();
    const player = cur();
    if (apiRef) apiRef.log("<strong>" + U.escape(player.name) + "</strong> أنهى دوره بعد السحب.", "");
    if (FX) FX.sound("pass");
    state.current = nextIndex(1);
    state.turn += 1;
    state.phase = "play";
    state.drawnCard = null;
    state.handRevealed = !BG.prefs.hideSecrets || isOnline();
    state.pendingDraw = 0;
    setTurnNotice("");
    render();
  }

  function openColorPicker(card) {
    const body = document.createElement("div");
    body.className = "uno-color-picker";
    body.innerHTML = '<p class="uno-color-hint">اختر اللون الذي سيسري على الدور التالي. البطاقة البرّية تُلعب على أي لون.</p>';
    const grid = document.createElement("div");
    grid.className = "uno-color-grid";
    body.appendChild(grid);

    const dialog = BG.openDialog({
      title: "اختر لونًا",
      body,
      actions: [{ label: "إلغاء", value: "" }],
      className: "uno-dialog",
    });

    COLOR_KEYS.forEach((key) => {
      const button = BG.el("button", {
        type: "button",
        class: "uno-color-choice is-" + key,
        style: { "--cc": COLORS[key].hex },
      });
      button.innerHTML = '<span class="uno-color-dot"></span><strong>' + COLORS[key].name + "</strong>";
      button.addEventListener("click", () => dialog.close(key));
      grid.appendChild(button);
    });

    dialog.promise.then((value) => {
      if (value && COLORS[value]) playCard(card, value);
    });
  }

  function handleCard(cardId) {
    if (!state || state.over || !state.handRevealed) return;
    const card = cur().hand.find((item) => item.id === cardId);
    if (!card) return;
    if (!isPlayable(card, state.current)) {
      BG.toast(
        state.phase === "drawn"
          ? "بعد السحب يمكنك لعب البطاقة المسحوبة فقط، أو إنهاء الدور."
          : "هذه البطاقة لا تطابق اللون أو الرقم أو الرمز الحالي.",
        "warn"
      );
      if (FX) FX.sound("error");
      return;
    }
    if (card.color === "wild") {
      openColorPicker(card);
      return;
    }
    playCard(card, null);
  }

  /* ------------------------------ النهاية ------------------------------ */

  function bestColorFor(hand) {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    (hand || []).forEach((card) => {
      if (counts[card.color] != null) counts[card.color] += 1;
    });
    return COLOR_KEYS.slice().sort((a, b) => counts[b] - counts[a])[0] || "red";
  }

  /** توزيع جولة جديدة وتطبيق تأثير أول بطاقة مكشوفة وفق القواعد الرسمية. */
  function newDeal(startIndex) {
    state.deck = U.shuffle(buildDeck());
    state.discard = [];
    state.players.forEach((player) => { player.hand = []; });
    for (let round = 0; round < 7; round++) {
      state.players.forEach((player) => { player.hand.push(state.deck.shift()); });
    }

    let first = null;
    let guard = state.deck.length;
    while (guard-- > 0 && state.deck.length) {
      const card = state.deck.shift();
      if (card.type === "wild4") {
        state.deck.push(card);
        continue;
      }
      first = card;
      state.discard.push(card);
      break;
    }
    if (!first) {
      first = state.deck.shift();
      state.discard.push(first);
    }

    state.dir = 1;
    state.drawnCard = null;
    state.pendingDraw = 0;
    state.challenge = null;
    clearUnoTimers();
    state.unoCalled = state.players.map(() => false);
    state.unoPending = null;
    state.unoFlash = null;
    state.unoFlashSeq = 0;
    state.phase = "play";
    state.current = startIndex;
    state.lastCard = first;
    let effect = "";

    if (first.color === "wild") {
      state.color = bestColorFor(state.players[startIndex].hand);
      effect = "أول بطاقة برّية؛ اختير اللون " + COLORS[state.color].name;
    } else {
      state.color = first.color;
    }

    if (first.type === "skip") {
      state.current = nextFrom(startIndex, 1);
      effect = "أول بطاقة تخطٍّ؛ خسر " + state.players[startIndex].name + " دوره";
    } else if (first.type === "reverse") {
      if (state.players.length === 2) {
        state.current = nextFrom(startIndex, 1);
        effect = "أول بطاقة عكس مع لاعبين؛ تعمل كتخطٍّ";
      } else {
        state.dir = -1;
        effect = "أول بطاقة عكس؛ بدأ اللعب بعكس عقارب الساعة";
      }
    } else if (first.type === "draw2") {
      const got = drawInto(startIndex, 2);
      state.current = nextFrom(startIndex, 1);
      effect = "أول بطاقة +2؛ سحب " + state.players[startIndex].name + " " + drawPhrase(got) + " وفقد دوره";
    } else if (first.type === "number") {
      effect = "أول بطاقة: " + cardLabel(first);
    }

    state.notice = "دور " + state.players[state.current].name + " — " + effect + ".";
    return first;
  }

  function startNextRound() {
    if (!state || state.over || state.phase !== "roundover") return;
    const previousWinner = Number.isInteger(state.winner) ? state.winner : 0;
    state.round += 1;
    state.roundOver = false;
    state.winner = null;
    state.gained = 0;
    state.roundPoints = 0;
    state.turn = 1;
    const start = (previousWinner + 1) % state.players.length;
    const first = newDeal(start);
    state.handRevealed = !BG.prefs.hideSecrets || isOnline();
    if (apiRef) {
      apiRef.log("بدأت الجولة " + state.round + " — البطاقة المكشوفة: " + U.escape(cardLabel(first)) +
        ". يبدأ " + U.escape(state.players[start].name) + ".", "accent");
    }
    if (FX) FX.sound("shuffle");
    render();
  }

  function endMatch(winnerIndex) {
    state.over = true;
    state.phase = "over";
    state.roundOver = false;
    state.winner = winnerIndex;
    state.handRevealed = false;
    const winner = state.players[winnerIndex];
    const ranking = state.players.slice().sort((a, b) => (state.scores[b.index] || 0) - (state.scores[a.index] || 0));

    if (winner) {
      state.notice = "فاز " + winner.name + " بالمباراة — وصل إلى " + state.scores[winnerIndex] + " نقطة.";
      if (apiRef) {
        apiRef.log("🏆 <strong>" + U.escape(winner.name) + "</strong> فاز بالمباراة بعد وصوله إلى " +
          state.scores[winnerIndex] + " نقطة.", "good");
        apiRef.setStatus("فاز " + winner.name);
      }
    }

    render();
    if (FX) FX.after(() => FX.win(), 140);

    if (apiRef) {
      apiRef.gameOver({
        icon: "🏆",
        title: winner ? "فاز " + winner.name + " بالمباراة!" : "انتهت المباراة",
        text: winner
          ? "وصل <strong>" + U.escape(winner.name) + "</strong> إلى هدف <strong>" +
            (unoOption("matchTo500") ? "500" : "الجولة الواحدة") + "</strong> نقطة. الترتيب النهائي حسب مجموع النقاط."
          : "لم يتبقَّ لاعب قادر على المتابعة.",
        winner: winner ? winner.name : "لا فائز",
        standings: ranking.map((player, place) => ({
          name: player.name + (player.index === winnerIndex ? " · الفائز" : ""),
          value: (state.scores[player.index] || 0) + " نقطة · المركز " + (place + 1),
        })),
      });
    }
  }

  function endGame(winnerIndex) {
    if (!state || state.over || state.roundOver) return;
    const winner = winnerIndex != null ? state.players[winnerIndex] : null;
    let points = 0;
    state.players.forEach((player) => {
      if (player.index !== winnerIndex) points += player.hand.reduce((sum, card) => sum + cardPoints(card), 0);
    });
    state.gained = points;
    state.roundPoints = points;
    state.winner = winnerIndex;
    state.handRevealed = false;
    if (winner) state.scores[winnerIndex] = (state.scores[winnerIndex] || 0) + points;

    const target = unoOption("matchTo500") ? 500 : 0;
    if (!winner || (target && state.scores[winnerIndex] < target)) {
      state.roundOver = true;
      state.phase = "roundover";
      state.current = Number.isInteger(winnerIndex) ? winnerIndex : state.current;
      state.notice = winner
        ? "فاز " + winner.name + " بالجولة (+" + points + " نقطة). مجموعه الآن " +
          state.scores[winnerIndex] + " نقطة من هدف " + target + "."
        : "انتهت الجولة دون فائز.";
      if (apiRef && winner) {
        apiRef.log("<strong>" + U.escape(winner.name) + "</strong> فاز بالجولة (+" + points +
          " نقطة). المجموع: " + state.scores[winnerIndex] + "/" + target + ".", "good");
        apiRef.setStatus("فاز " + winner.name + " بالجولة");
      }
      if (FX) FX.after(() => FX.sound("win"), 140);
      render();
      return;
    }

    endMatch(winnerIndex);
  }

  /* ------------------------------ الكمبيوتر ------------------------------ */

  function cpuColor(player) {
    const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
    player.hand.forEach((card) => {
      if (counts[card.color] != null) counts[card.color] += 1;
    });
    return COLOR_KEYS.slice().sort((a, b) => counts[b] - counts[a])[0] || "red";
  }

  function cpuCardScore(card, player) {
    const next = state.players[nextIndex(1)];
    const pressure = next && next.hand.length === 1;
    let score = 0;
    if (card.type === "wild4") score += pressure ? 95 : 18;
    else if (card.type === "wild") score += pressure ? 80 : 26;
    else if (card.type === "draw2") score += pressure ? 90 : 55;
    else if (card.type === "skip") score += pressure ? 85 : 50;
    else if (card.type === "reverse") score += pressure ? 70 : 42;
    else score += 30 + (card.value || 0);
    if (state.players.length === 2 && card.type !== "number") score += 5;
    return score;
  }

  function pickCpuCard(seat, choices) {
    const player = cur();
    const pressure = state.players[nextIndex(1)] && state.players[nextIndex(1)].hand.length === 1;
    const myColor = cpuColor(player);
    return AI.chooseMulti(choices, [
      {
        weight: 3,
        scoreFn: (card) => {
          /* بطاقات الإجبار والتأثير لها أولوية أعلى حين يكون الخصم على بطاقة واحدة. */
          if (card.type === "wild4") return pressure ? 100 : 22;
          if (card.type === "wild") return pressure ? 85 : 30;
          if (card.type === "draw2") return pressure ? 95 : 60;
          if (card.type === "skip") return pressure ? 90 : 55;
          if (card.type === "reverse") return pressure ? 75 : 45;
          return 18 + (card.value || 0);
        },
      },
      {
        weight: 2,
        scoreFn: (card) => {
          /* البطاقات العددية العالية تُلعب أولًا لتقليل النقاط التي قد ت給 الخصم. */
          return card.type === "number" ? card.value : 0;
        },
      },
      {
        weight: 1.5,
        scoreFn: (card) => {
          /* تفضيل اللون الأكثر في يد الكمبيوتر للحفاظ على خيارات اللعب مستقبلًا. */
          return card.color === myColor || card.color === "wild" ? 10 : 0;
        },
      },
    ], seat.level) || choices[0];
  }

  function syncCpu() {
    if (!aiRunner) return;
    aiRunner.clear();
    if (!state || state.over) return;
    /* نمنح اللاعب البشري مهلة إعلان «أونو» قبل أن يتحرك الكمبيوتر. */
    if (state.unoPending && state.players[state.unoPending.player] && !state.players[state.unoPending.player].isCpu) return;
    const seat = cur();
    if (!AI.isCpu(seat)) return;
    if (!AI.autoAllowed(apiRef, seat)) return;
    const wait = AI.delay(seat.level, 1.2);

    if (state.phase === "challenge") {
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "challenge") return;
        const chance = seat.level === "hard" ? 0.68 : seat.level === "easy" ? 0.22 : 0.46;
        resolveChallenge(Math.random() < chance);
      }, Math.max(520, wait));
      return;
    }

    if (state.phase === "roundover") {
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "roundover") return;
        startNextRound();
      }, Math.max(900, wait + 500));
      return;
    }

    if (state.phase === "play") {
      const choices = seat.hand.filter((card) => isPlayable(card, state.current));
      if (choices.length) {
        const card = pickCpuCard(seat, choices);
        aiRunner.later(() => {
          if (!state || state.over || state.phase !== "play") return;
          const actual = cur().hand.find((item) => item.id === card.id);
          if (actual && isPlayable(actual, state.current)) playCard(actual, cpuColor(cur()));
        }, wait);
      } else {
        aiRunner.later(() => {
          if (!state || state.over || state.phase !== "play") return;
          drawCard();
        }, wait);
      }
      return;
    }

    if (state.phase === "drawn") {
      aiRunner.later(() => {
        if (!state || state.over || state.phase !== "drawn") return;
        const drawn = cur().hand.find((item) => item.id === state.drawnCard);
        if (drawn && isPlayable(drawn, state.current)) playCard(drawn, cpuColor(cur()));
        else passTurn();
      }, wait);
    }
  }

  /* ------------------------------ العرض ------------------------------ */

  function cardHTML(card, opts) {
    const o = opts || {};
    const wild = card.color === "wild";
    const classes = ["uno-card", "is-" + card.color];
    if (o.hand) classes.push("is-hand");
    if (o.discard) classes.push("is-discard");
    if (o.drawn) classes.push("is-drawn");
    if (o.blocked) classes.push("is-blocked");
    const tag = o.hand ? "button" : "div";
    const attrs = o.hand
      ? ' type="button" data-card="' + U.escape(card.id) + '" aria-label="' + U.escape(cardLabel(card)) + '"'
      : ' aria-label="' + U.escape(cardLabel(card)) + '"';
    const pieceAttr = o.piece
      ? ' data-fx-piece="' + U.escape(o.piece) + '" data-fx-enter="' + (o.enter || "pop") + '"'
      : "";
    const styleAttr = o.style ? ' style="' + o.style + '"' : "";
    const face = cardFace(card);
    const corner = wild ? (card.type === "wild4" ? "+4" : "★") : face;
    return (
      "<" + tag + ' class="' + classes.join(" ") + '"' + attrs + pieceAttr + styleAttr + ">" +
      '<span class="uno-card-corner tl" aria-hidden="true">' + U.escape(corner) + "</span>" +
      '<span class="uno-card-face" aria-hidden="true">' + U.escape(face) + "</span>" +
      '<span class="uno-card-corner br" aria-hidden="true">' + U.escape(corner) + "</span>" +
      (wild ? '<span class="uno-card-wild-tag">' + (card.type === "wild4" ? "برّي +4" : "برّي") + "</span>" : "") +
      "</" + tag + ">"
    );
  }

  function canDrawNow() {
    if (state.over || state.phase !== "play" || !state.handRevealed) return false;
    if (isOnline()) return viewerIndex() === state.current;
    return !AI.isCpu(cur());
  }

  /** مقاعد الخصوم: صور وأسماء وعدادات فقط على حواف المسرح، منفصلة عن الأيدي. */
  const SEAT_SPOTS = {
    1: [[50, 6.5]],
    2: [[1.5, 36], [98.5, 36]],
    3: [[1.5, 36], [50, 6.5], [98.5, 36]],
    4: [[1.5, 36], [25, 6.5], [75, 6.5], [98.5, 36]],
    5: [[1.5, 42], [13, 6.5], [50, 6.5], [87, 6.5], [98.5, 42]],
  };

  /** مواقع مراوح الأيدي على سطح الطاولة أمام كل مقعد. */
  const HAND_SPOTS = {
    1: [[50, 15.5]],
    2: [[8.8, 60], [91.2, 60]],
    3: [[8.8, 60], [50, 15.5], [91.2, 60]],
    4: [[8.8, 59], [23, 15.5], [77, 15.5], [91.2, 59]],
    5: [[8.8, 60], [8.8, 15.5], [50, 15.5], [91.2, 15.5], [91.2, 60]],
  };

  function tableSpot(spots, slot, total) {
    const list = spots[total] || spots[1];
    return list[Math.min(slot, list.length - 1)];
  }

  function seatHTML(player, slot, total) {
    const active = !state.over && player.index === state.current;
    const uno = player.hand.length === 1;
    const place = tableSpot(SEAT_SPOTS, slot, total);
    const score = unoOption("matchTo500") ? (state.scores[player.index] || 0) + " نقطة" : "";
    const countLabel = cardCountText(player.hand.length);
    const label = player.name + " — " + countLabel + (active ? " — الدور الحالي" : "");
    return (
      '<div class="uno-seat' + (active ? " is-active" : "") +
      (player.isCpu ? " is-cpu" : "") + (uno ? " is-uno" : "") +
      '" data-seat="' + player.index + '"' +
      ' style="--p:' + player.color + ';--sx:' + place[0] + '%;--sy:' + place[1] +
      '%;--sy-m:' + (place[1] <= 10 ? 10 : place[1]) + '%;--seat-delay:' + (slot * 55) +
      'ms" role="listitem" aria-label="' + U.escape(label) + '"' + (active ? ' aria-current="true"' : "") + ">" +
      '<span class="uno-seat-avatar-wrap">' +
      BG.playerProfile.playerHTML(player, "uno-seat-avatar") +
      '<b class="uno-seat-count" aria-hidden="true">' + player.hand.length + "</b>" +
      "</span>" +
      '<span class="uno-seat-copy"><strong>' + U.escape(player.name) + "</strong>" +
      (score ? "<small>" + U.escape(score) + "</small>" : "") + "</span>" +
      (active && !state.over ? '<b class="uno-seat-turn">▶ الدور الآن</b>' : "") +
      (uno ? '<b class="uno-seat-uno">أونو!</b>' : "") +
      "</div>"
    );
  }

  /** مروحة يد خصم مقلوبة على الطاولة: خمس بطاقات كحد أقصى، مع انعكاس خفيف. */
  function opponentHandHTML(player, slot, total) {
    const visible = Math.min(player.hand.length, 5);
    if (!visible) return "";
    const place = tableSpot(HAND_SPOTS, slot, total);
    const step = total >= 5 ? 0.15 : total === 4 ? 0.2 : total === 3 ? 0.24 : total <= 2 ? 0.28 : 0.24;
    const turn = total >= 5 ? 4 : total === 4 ? 5 : 6;
    const mid = (visible - 1) / 2;
    /* اليد تميل نحو مركز الطاولة: يسارها للأمام يمينًا، ويمينها للأمام يسارًا،
       بينما أيدي أعلى الطاولة تبقى مستقيمة. */
    const tilt = place[1] < 30 ? 0 : place[0] < 50 ? 8 : place[0] > 50 ? -8 : 0;
    /* زاوية Y توجّه المروحة نحو مركز الطاولة كي تبدو ممسوكة في فضاء ثلاثي
       الأبعاد، لا ملصقة بشكل مسطح على السطح. الحافة الداخلية تقترب من المشاهد،
       وهو ما يجعل أيدي الجانبين تبدو ملتفّة حول الطاولة. */
    const faceY = Math.max(-24, Math.min(24, Math.round((place[0] - 50) * 0.8)));
    const fanScale = 1 + (visible - 1) * step;
    const mobileY = place[1] >= 50 ? 61 : 20;
    /* على الشاشات المتوسطة القصيرة تكبر يد اللاعب، فنرفع أيدي الجانبين قليلًا
       كي تبقى منفصلة عنها تمامًا. */
    const mediumY = place[1] >= 50 ? 55 : place[1];
    const cards = Array.from({ length: visible }, (_, index) => {
      const offset = index - mid;
      return '<span class="opponent-card" style="--ci:' + index +
        ";--mid:" + mid.toFixed(2) + ";--dx:" + (offset * step * 100).toFixed(2) + "%;--rot:" + (offset * turn).toFixed(1) +
        "deg;--lift:" + (Math.abs(offset) * 0.04).toFixed(3) + '"></span>';
    }).join("");
    return (
      '<div class="opponent-hand' + (!state.over && player.index === state.current ? " is-active" : "") +
      '" aria-hidden="true" data-hand="' + player.index + '"' +
      ' style="--hx:' + place[0] + '%;--hy:' + place[1] + '%;--hy-m:' + mobileY +
      '%;--hy-md:' + mediumY + '%;--fan-w:' + (fanScale * 100).toFixed(1) +
      '%;--fan-scale:' + fanScale.toFixed(3) +
      ';--tilt:' + tilt + 'deg;--ry:' + faceY + 'deg;--hand-delay:' + (slot * 55) + 'ms">' +
      '<span class="opponent-fan">' + cards + "</span></div>"
    );
  }

  function tableHTML() {
    const top = topCard();
    const player = cur();
    const hero = heroIndex();
    const opponents = state.players.filter((item) => item.index !== hero);
    const total = opponents.length;
    const seats = opponents.map((item, slot) => seatHTML(item, slot, total)).join("");
    const hands = opponents.map((item, slot) => opponentHandHTML(item, slot, total)).join("");
    const dirLabel = state.dir > 0 ? "مع عقارب الساعة" : "عكس عقارب الساعة";
    const dirIcon = state.dir > 0 ? "↻" : "↺";
    const dirClass = state.dir > 0 ? "is-cw" : "is-ccw";
    const playerColor = player ? player.color : PCOLORS[0];
    const arrows = Array(4).fill("<i>" + dirIcon + "</i>").join("");
    const pending = state.pendingDraw > 0
      ? '<span class="uno-core-pending">عقوبة +' + state.pendingDraw + "</span>"
      : "";
    const canDraw = canDrawNow();
    const mustDraw = canDraw && (state.pendingDraw > 0 || !player.hand.some((card) => isPlayable(card, state.current)));
    const drawLabel = state.pendingDraw > 0 ? "اسحب +" + state.pendingDraw : "اسحب بطاقة";
    const kicker = state.over
      ? "انتهت المباراة"
      : state.phase === "roundover"
        ? "نهاية الجولة"
        : state.phase === "challenge"
          ? "تحدي +4"
          : "دور";
    const turnName = state.over ? (state.players[state.winner] || player).name : player.name;
    /* آخر ثلاث بطاقات لُعبت تظهر كطبقات مائلة تحت البطاقة العليا، بألوانها الحقيقية. */
    const previousDiscard = state.discard.slice(-4, -1);
    const underCards = Array.from({ length: 3 }, (_, index) => {
      const card = previousDiscard[index];
      return '<span class="uno-discard-under' + (card ? " is-" + card.color : "") +
        '" aria-hidden="true"></span>';
    }).join("");
    return (
      '<div class="uno-table ' + dirClass + (state.over ? " is-over" : "") +
      '" data-players="' + state.players.length +
      '" style="--uc:' + COLORS[state.color].hex + ';--pc:' + playerColor + '">' +
      '<div class="uno-table-plane" aria-hidden="true">' +
      '<div class="uno-ring ' + dirClass + '" aria-hidden="true">' + arrows + "</div>" +
      "</div>" +
      '<div class="uno-opponent-hands" aria-hidden="true">' + hands + "</div>" +
      '<div class="uno-center">' +
      '<div class="uno-turn-badge" role="status" aria-live="polite" style="--p:' + playerColor + '">' +
      '<span class="uno-core-kicker">' + kicker + "</span>" +
      '<span class="uno-turn"><strong class="uno-core-name">' + U.escape(turnName) + "</strong></span>" +
      '<span class="uno-core-meta">' +
      '<i class="uno-color-dot is-' + state.color + '"></i>' +
      U.escape(COLORS[state.color].name) +
      '<span class="uno-core-dir" title="' + U.escape(dirLabel) + '" aria-label="' + U.escape(dirLabel) + '">' + dirIcon + "</span>" +
      "</span>" +
      pending +
      "</div>" +
      '<div class="uno-pile uno-pile-draw' + (mustDraw ? " is-hint" : "") + '">' +
      '<span class="uno-draw-glow" aria-hidden="true"></span>' +
      '<button type="button" class="uno-card uno-card-back" data-act="draw" aria-label="اسحب بطاقة من كومة السحب — ' + state.deck.length + ' بطاقة متبقية"' + (canDraw ? "" : " disabled") + ">" +
      '<span class="uno-back-oval" aria-hidden="true"><b>أونو</b></span>' +
      '<span class="uno-back-shine" aria-hidden="true"></span>' +
      '<span class="uno-draw-cta" aria-hidden="true">' + (state.pendingDraw > 0 ? "اسحب +" + state.pendingDraw : "اسحب") + "</span>" +
      "</button>" +
      '<span class="uno-pile-label">' +
      (mustDraw ? '<b class="uno-draw-label">' + drawLabel + "</b>" : "السحب <b>" + state.deck.length + "</b>") +
      "</span>" +
      "</div>" +
      '<div class="uno-pile uno-pile-discard">' +
      '<div class="uno-discard-stack">' +
      underCards +
      (top ? cardHTML(top, { discard: true, piece: "uno-top-" + top.id, enter: "deal" }) : "") +
      "</div>" +
      '<span class="uno-pile-label">المكشوفة <b>' + state.discard.length + "</b></span>" +
      "</div>" +
      "</div>" +
      "</div>" +
      '<div class="uno-seats" role="list" aria-label="اللاعبون حول الطاولة">' + seats + "</div>"
    );
  }

  function actionsHTML() {
    const local = !isOnline();
    const canAct = local
      ? !AI.isCpu(state.players[state.current])
      : viewerIndex() === state.current;
    if (state.over) return "";
    if (state.phase === "challenge" && canAct) {
      return (
        '<div class="uno-actions">' +
        '<button type="button" class="bg-btn small primary" data-act="challenge"><span>🎯 تحدَّ +4</span></button>' +
        '<button type="button" class="bg-btn small" data-act="accept4"><span>🂠 اقبل واسحب ٤</span></button>' +
        "</div>"
      );
    }
    if (state.phase === "roundover" && (local || viewerIndex() === state.current)) {
      return (
        '<div class="uno-actions">' +
        '<button type="button" class="bg-btn small primary" data-act="next-round"><span>🔄 الجولة التالية</span></button>' +
        "</div>"
      );
    }
    if (state.phase === "drawn" && canAct) {
      return (
        '<div class="uno-actions">' +
        '<button type="button" class="bg-btn small" data-act="pass"><span>⏭ أنهِ الدور</span></button>' +
        "</div>"
      );
    }
    return "";
  }

  /** زر «أونو!» يظهر عند بطاقتين (إعلان مسبق) أو عند بطاقة واحدة قبل انتهاء المهلة. */
  function unoButtonVisible(player) {
    if (!state || !player || state.over || state.phase === "roundover") return false;
    if (!unoOption("requireUnoCallout") || player.isCpu) return false;
    if (unoCalledFor(player.index)) return false;
    if (player.hand.length < 1 || player.hand.length > 2) return false;
    if (player.index === state.current && (state.phase === "play" || state.phase === "drawn")) return true;
    return !!(state.unoPending && state.unoPending.player === player.index);
  }

  function unoCallHTML(player) {
    if (!unoButtonVisible(player)) return "";
    return (
      '<div class="uno-call-row">' +
      '<button type="button" class="uno-call-btn" data-act="call-uno" aria-label="أعلن أونو الآن — بقيت بطاقة واحدة">' +
      '<span class="uno-call-word">أونو!</span>' +
      '<span class="uno-call-en">UNO!</span>' +
      "</button>" +
      "</div>"
    );
  }

  /** لافتة احتفال/عقوبة فوق مقعد صاحب الإعلان أو فوق يد اللاعب. */
  function unoFlashHTML(docked) {
    const flash = state && state.unoFlash;
    if (!flash || !flash.name) return "";
    const hero = heroIndex();
    const isHero = flash.player === hero;
    let x = 50;
    let yStyle = "42%";
    if (!isHero) {
      const opponents = state.players.filter((item) => item.index !== hero);
      const slot = opponents.findIndex((item) => item.index === flash.player);
      const place = tableSpot(SEAT_SPOTS, Math.max(0, slot), opponents.length);
      x = place[0];
      yStyle = (place[1] < 20 ? place[1] + 17 : place[1] - 6) + "%";
    }
    const style = docked ? "" : "--fx-x:" + x + "%;--fx-y:" + yStyle + ";";
    const penalty = flash.kind === "penalty";
    return (
      '<div class="uno-callout' + (penalty ? " is-penalty" : "") + (isHero ? " is-hero" : "") +
      (docked ? " is-docked" : "") +
      '" data-flash="' + flash.id + '" style="' + style + '" role="status" aria-live="assertive">' +
      '<span class="uno-callout-word">' + (penalty ? "نسي أونو! 💥" : "أونو! 🔥") + "</span>" +
      '<span class="uno-callout-name">' + U.escape(flash.name) + "</span>" +
      "</div>"
    );
  }

  /** ارتفاع قوس المروحة (بمضاعفات عرض البطاقة) لضبط ارتفاع حاوية اليد. */
  function fanDrop(total) {
    return Math.min(((total - 1) / 2) * (total > 9 ? 0.075 : 0.12), 0.36);
  }

  /** متغيرات مروحة اليد: رقم البطاقة ومركزها، وتتولى CSS حساب الإزاحة والدوران. */
  function fanStyle(index, total) {
    const mid = (total - 1) / 2;
    const step = total > 1 ? Math.min(10, 54 / (total - 1)) : 0;
    const gap = total > 9 ? 0.5 : total > 7 ? 0.54 : 0.56;
    const d = index - mid;
    const lift = Math.min(Math.abs(d) * (total > 9 ? 0.085 : 0.145), 0.44);
    return "--i:" + index + ";--mid:" + mid.toFixed(2) + ";" +
      "--fan-step:" + step.toFixed(2) + "deg;--fan-gap:" + gap.toFixed(3) + ";" +
      "--fan-y:calc(var(--cw) * " + lift.toFixed(3) + ");--z:" + (10 + index);
  }

  function handHTML(flashHTML) {
    const flash = flashHTML || "";
    const player = viewerPlayer();
    if (!player) {
      return (
        '<div class="uno-hand-dock is-spectator">' +
        '<p class="uno-empty">👁 وضع المشاهدة — أوراق اللاعبين مخفية.</p>' +
        "</div>"
      );
    }
    const canHide = !!BG.prefs.hideSecrets && !isOnline();
    const revealed = !!state.handRevealed;
    const myTurn = !state.over && player.index === state.current;
    const turnBadge = myTurn ? '<b class="uno-hand-turn">▶ دورك الآن</b>' : "";
    const toggle = canHide
      ? '<button type="button" class="bg-btn small secret-toggle uno-secret-toggle" data-act="toggle-hand" aria-pressed="' +
        (revealed ? "true" : "false") + '"><span>' + (revealed ? "🙈 إخفاء" : "👁 إظهار") + "</span></button>"
      : "";
    const actionRow = actionsHTML();
    const tools = actionRow ? '<div class="uno-hand-tools">' + actionRow + "</div>" : "";

    if (!revealed) {
      const veils = Math.max(3, Math.min(player.hand.length || 3, 6));
      const maxDrop = fanDrop(veils);
      const veil = Array.from({ length: veils }, (_, index) =>
        '<span class="uno-card uno-card-back is-hand-veil" style="' + fanStyle(index, veils) + '"></span>'
      ).join("");
      return (
        '<div class="uno-hand-dock is-veiled">' +
        flash +
        '<div class="uno-hand-meta"><span>' + U.escape(player.name) + "</span><b>يدك مخفية</b>" + turnBadge + toggle + "</div>" +
        unoCallHTML(player) +
        '<div class="uno-hand uno-hand-veiled" style="--fan-drop:calc(var(--fan-cw) * ' + maxDrop.toFixed(3) + ')" aria-hidden="true">' + veil + "</div>" +
        '<p class="uno-hand-hint">أظهر يدك لتتمكن من اللعب أو السحب.</p>' +
        tools +
        "</div>"
      );
    }

    if (!player.hand.length) {
      return (
        '<div class="uno-hand-dock">' +
        flash +
        '<div class="uno-hand-meta"><b>لا بطاقات في يدك</b>' + toggle + "</div>" +
        tools +
        "</div>"
      );
    }

    const cards = sortHand(player.hand);
    const active = player.index === state.current && !state.over;
    const playable = cards.filter((card) => isPlayable(card, player.index)).length;
    const size = cards.length > 9 ? " is-crowded" : cards.length > 7 ? " is-tight" : "";
    const maxDrop = fanDrop(cards.length);
    const drawn = state.drawnCard && canSeeActiveHand() ? cards.find((card) => card.id === state.drawnCard) : null;
    const status = state.over
      ? '<span class="uno-hand-drawn">انتهت المباراة</span>'
      : active
        ? state.phase === "challenge"
          ? '<span class="uno-hand-drawn">اختر التحدي أو القبول</span>'
          : state.phase === "drawn"
            ? '<span class="uno-hand-drawn">' +
              (drawn ? U.escape(cardLabel(drawn)) + (matches(drawn) ? " · قابلة للعب" : " · غير مطابقة") : "بعد السحب") +
              "</span>"
            : state.pendingDraw > 0
              ? '<span class="uno-hand-drawn is-draw">اسحب +' + state.pendingDraw + (playable ? " أو كدّس" : "") + "</span>"
              : playable
                ? "<b>" + playable + " قابلة للعب</b>"
                : '<span class="uno-hand-drawn is-draw">لا حركة — اسحب بطاقة</span>'
        : '<span class="uno-hand-drawn">' + (AI.isCpu(state.players[state.current]) ? "دور الكمبيوتر" : "بانتظار دورك") + "</span>";
    const cardsHTML = cards.map((card, index) => {
      return cardHTML(card, {
        piece: "uno-hand-" + card.id,
        enter: "deal",
        hand: true,
        blocked: !isPlayable(card, player.index),
        drawn: card.id === state.drawnCard,
        style: fanStyle(index, cards.length),
      });
    }).join("");
    return (
      '<div class="uno-hand-dock">' +
      flash +
      '<div class="uno-hand-meta"><span>' + cardCountText(cards.length) + "</span>" + status + turnBadge + toggle + "</div>" +
      unoCallHTML(player) +
      '<div class="uno-hand' + size + '" style="--fan-drop:calc(var(--fan-cw) * ' + maxDrop.toFixed(3) + ')">' + cardsHTML + "</div>" +
      '<p class="uno-hand-hint">البطاقات الباهتة غير مطابقة · البرّية تلعب دائمًا.</p>' +
      tools +
      "</div>"
    );
  }

  /* ------------------------------ حركة الأوراق ------------------------------ */

  /* لقطة من الحالة عند آخر رسم، ونقارنها بالحالة الجديدة: إن تغيّرت الورقة العليا طارت ورقة من مصدرها،
     وإن زاد عدد أوراق لاعب طارت أوراق من كومة السحب. هذا يعمل للاعب والكمبيوتر والأونلاين
     دون أن يؤخّر شيئًا من منطق اللعبة. */
  let lastSnap = null;

  function fxSnapshot() {
    const viewer = viewerPlayer();
    const top = topCard();
    return {
      round: state.round,
      top: top ? top.id : null,
      counts: state.players.map((player) => player.hand.length),
      mine: viewer ? viewer.hand.map((card) => card.id) : [],
      mineIndex: viewer ? viewer.index : -1,
    };
  }

  /* تُستدعى قبل استبدال الـ DOM القديم حتى يمكن التقاط ورقة اللاعب من يده */
  function planFlights(snap) {
    const jobs = [];
    if (!FX || !FX.cardFlight || !FX.motionEnabled() || !rootRef) return jobs;
    const prev = lastSnap;
    if (!prev || prev.round !== snap.round) {
      if (state.turn <= 1) jobs.push({ kind: "deal" });
      return jobs;
    }
    let who = -1;
    if (snap.top && snap.top !== prev.top) {
      snap.counts.forEach((count, i) => { if (count < prev.counts[i]) who = i; });
      if (who >= 0) {
        const fromHand = who === snap.mineIndex && prev.mineIndex === who
          ? rootRef.querySelector('[data-card="' + snap.top + '"]')
          : null;
        const seat = rootRef.querySelector('[data-seat="' + who + '"]');
        if (fromHand) jobs.push({ kind: "play", flight: FX.cardFlight(fromHand), face: "source" });
        else if (seat) jobs.push({ kind: "play", flight: FX.cardFlight(seat, { center: true }), face: "target" });
      }
    }
    snap.counts.forEach((count, i) => {
      const gained = count - prev.counts[i] + (i === who ? 1 : 0);
      if (gained <= 0) return;
      const ids = i === snap.mineIndex && prev.mineIndex === i
        ? snap.mine.filter((id) => prev.mine.indexOf(id) < 0)
        : [];
      jobs.push({ kind: "draw", player: i, count: Math.min(gained, 5), ids });
    });
    return jobs;
  }

  /* تُستدعى بعد بناء الـ DOM الجديد لتطير الأوراق إلى مواضعها النهائية */
  function runFlights(jobs) {
    if (!jobs.length || !rootRef) return;
    const deck = rootRef.querySelector(".uno-card-back");
    const seats = Array.prototype.slice.call(rootRef.querySelectorAll(".uno-seat"));
    const hand = rootRef.querySelector(".uno-hand");
    jobs.forEach((job) => {
      if (job.kind === "deal") {
        if (!deck) return;
        const targets = seats.concat(hand ? [hand] : []);
        if (!targets.length) return;
        const rounds = Math.min(3, Math.max(1, Math.ceil(12 / targets.length)));
        for (let r = 0; r < rounds; r++) {
          targets.forEach((target, i) => {
            FX.cardFlight(deck).land(target, { mode: "point", delay: (r * targets.length + i) * 75, duration: 420 });
          });
        }
      } else if (job.kind === "play") {
        const discard = rootRef.querySelector(".uno-card.is-discard");
        if (discard) job.flight.land(discard, { face: job.face, onDone: () => { if (FX.pop) FX.pop(discard); } });
      } else if (job.kind === "draw" && deck) {
        for (let k = 0; k < job.count; k++) {
          const own = job.ids[k] ? rootRef.querySelector('[data-card="' + job.ids[k] + '"]') : null;
          const target = own || rootRef.querySelector('[data-seat="' + job.player + '"]') || hand;
          if (!target) continue;
          FX.cardFlight(deck).land(target, own ? { delay: k * 110 } : { mode: "point", delay: k * 110 });
        }
      }
    });
  }

  function render() {
    if (!rootRef || !state) return;
    const player = cur();
    const stage = document.createElement("div");
    stage.className = "uno-stage" + (state.over ? " is-over" : "");
    stage.style.setProperty("--uc", COLORS[state.color].hex);
    stage.style.setProperty("--pc", player ? player.color : PCOLORS[0]);
    const heroFlash = state.unoFlash && state.unoFlash.player === heroIndex() ? unoFlashHTML(true) : "";
    stage.innerHTML =
      '<p class="uno-notice" role="status" aria-live="polite">' + U.escape(state.notice) + "</p>" +
      tableHTML() +
      (heroFlash ? "" : unoFlashHTML()) +
      handHTML(heroFlash);
    const snap = fxSnapshot();
    const jobs = planFlights(snap);
    rootRef.innerHTML = "";
    rootRef.appendChild(stage);
    lastSnap = snap;
    runFlights(jobs);
    syncCpu();
  }

  /* ------------------------------ الأحداث ------------------------------ */

  function toggleHand() {
    if (!state) return;
    state.handRevealed = !state.handRevealed;
    if (FX) FX.sound(state.handRevealed ? "card" : "pass");
    render();
  }

  function handleClick(event) {
    const action = event.target.closest("[data-act]");
    const act = action ? action.getAttribute("data-act") : "";
    if (act === "toggle-hand") {
      toggleHand();
      return;
    }
    if (act === "call-uno") {
      if (!state) return;
      const caller = viewerPlayer();
      if (!caller) return;
      if (caller.index === state.current || (state.unoPending && state.unoPending.player === caller.index)) {
        declareUno(caller.index, { kind: "call" });
      }
      return;
    }
    if (state && !state.over && state.phase !== "roundover" && AI.isCpu(cur())) return;
    if (isOnline() && viewerIndex() !== state.current) return;
    let card = event.target.closest("[data-card]");
    /* البطاقات تتداخل في المروحة؛ نختار الأقرب لمركز نقرة الإصبع بدل أعلى طبقة فقط. */
    const hand = event.target.closest(".uno-hand");
    if (hand && event.detail > 0 && Number.isFinite(event.clientX)) {
      let nearest = null;
      let best = Infinity;
      hand.querySelectorAll("[data-card]").forEach((element) => {
        const rect = element.getBoundingClientRect();
        const distance = Math.abs(rect.left + rect.width / 2 - event.clientX);
        if (distance < best) {
          best = distance;
          nearest = element;
        }
      });
      if (nearest) card = nearest;
    }
    if (card) {
      handleCard(card.getAttribute("data-card"));
      return;
    }
    if (!action) return;
    if (act === "draw") drawCard();
    else if (act === "pass") passTurn();
    else if (act === "challenge") resolveChallenge(true);
    else if (act === "accept4") resolveChallenge(false);
    else if (act === "next-round") startNextRound();
  }

  /* ------------------------------ التسجيل ------------------------------ */

  const game = {
    id: "uno",
    name: "أونو",
    en: "UNO",
    icon: "🃏",
    accent: "#e94f64",
    cardClass: "card-uno",
    tagline: "طابق الألوان والأرقام، وألقِ البطاقات العقابية، وكن أول من يفرغ يده.",
    players: "2–6",
    duration: "15–30 دقيقة",
    complexity: "سهلة",
    minPlayers: 2,
    maxPlayers: 6,
    defaultPlayers: 4,

    options: {
      hint: "خيارات قوانين إضافية. يمكن تخصيصها قبل بدء المباراة.",
      defaults: { drawUntilPlayable: false, stackDraw: false, challengeWild4: true, matchTo500: true, requireUnoCallout: true },
      fields: [
        { key: "matchTo500", label: "مباراة كاملة حتى 500 نقطة", type: "toggle", hint: "جولات متتالية حتى يبلغ أحد اللاعبين 500 نقطة، كما في القواعد الرسمية." },
        { key: "requireUnoCallout", label: "قاعدة قول أونو / Require UNO Callout", type: "toggle", hint: "عند التفعيل يظهر زر «أونو!» عند بقاء بطاقتين أو بطاقة، ومن ينسى الإعلان يسحب بطاقتين عقوبة. عند التعطيل يُعلن أونو تلقائيًا للجميع." },
        { key: "challengeWild4", label: "السماح بتحدي بطاقة +4", type: "toggle", hint: "المستهدف يقرر التحدي أو القبول؛ النجاح يعاقب صاحب البطاقة." },
        { key: "drawUntilPlayable", label: "سحب حتى الحصول على بطاقة قابلة للعب", type: "toggle", hint: "قاعدة منزلية: السحب يستمر حتى تظهر بطاقة قابلة للعب." },
        { key: "stackDraw", label: "تكديس +2/+4", type: "toggle", hint: "قاعدة منزلية: السماح بتكديس +2 على +2 و+4 على +4." },
      ],
      summary(options) {
        const parts = [];
        if (options.matchTo500 !== false) parts.push("حتى 500 نقطة");
        if (options.challengeWild4 !== false) parts.push("تحدي +4");
        if (options.drawUntilPlayable) parts.push("سحب متكرر");
        if (options.stackDraw) parts.push("تكديس +2/+4");
        if (options.requireUnoCallout !== false) parts.push("إعلان أونو يدوي");
        return parts.join(", ") || "القواعد القياسية";
      },
    },
    rules: {
      goal: "تخلّص من جميع بطاقاتك قبل الجميع. في كل دور العب بطاقة تطابق لون البطاقة المكشوفة أو رقمها أو رمزها، واستخدم البطاقات الخاصة لتخطّي الخصوم أو عكس اتجاه اللعب أو إجبارهم على السحب. أول لاعب تفرغ يده يفوز بالجولة.",
      facts: [["البطاقات", "١٠٨ بطاقات"], ["الألوان", "٤ ألوان + برّي"], ["اليد", "٧ بطاقات"], ["اللاعبون", "٢–٦"]],
      components: [
        "١٠٨ بطاقات: لكل لون بطاقة صفر واحدة، وبطاقتان من كل رقم من ١ إلى ٩، وبطاقتان تخطٍّ، وبطاقتان عكس، وبطاقتان +2.",
        "٤ بطاقات برّية، و٤ بطاقات برّية +4.",
        "أربعة ألوان: أحمر، أصفر، أخضر، أزرق، إضافة إلى البطاقات البرّية متعددة الألوان.",
        "كومة سحب وكومة بطاقات مكشوفة، ويد سرّية لكل لاعب.",
      ],
      setup: [
        "تُخلط البطاقات الـ108 جيدًا وتُوزع ٧ بطاقات لكل لاعب، وتبقى البطاقات الأخرى في كومة السحب.",
        "تُكشف البطاقة العليا لتكون أول بطاقة مكشوفة. تُطبَّق بطاقات الحركة في البداية وفق القواعد الرسمية: +2 يسحبها اللاعب الأول ويُتخطّى، والتخطي يتخطّاه، والعكس يقلب الاتجاه، والبرّية يختار لها اللاعب الأول لونًا. بطاقة +4 الأولى تعود إلى الكومة وتُسحب بدلها بطاقة أخرى.",
        "يبدأ اللاعب الأول وفق ترتيب اللاعبين، ويكون اتجاه اللعب في البداية مع عقارب الساعة.",
        "لا يرى أي لاعب بطاقات الآخرين. كل لاعب يظهر يده فقط عند دوره ثم يخفيها.",
      ],
      steps: [
        "<strong>اللعب:</strong> في دورك العب بطاقة واحدة تطابق اللون الحالي، أو تحمل الرقم نفسه، أو تحمل الرمز نفسه، أو بطاقة برّية. بعد لعبها تصبح هي البطاقة المكشوفة الجديدة، ويصبح لونها هو اللون الحالي، ثم ينتقل الدور.",
        "<strong>البطاقات الرقمية:</strong> من ٠ إلى ٩. يمكن لعب الرقم نفسه بلون مختلف ما دام مطابقًا للرقم المكشوف، أو أي رقم من اللون الحالي.",
        "<strong>تخطٍّ (⊘):</strong> يخسر اللاعب التالي دوره كاملًا. مع لاعبين اثنين يعود الدور إليك مباشرة.",
        "<strong>عكس (⇄):</strong> يقلب اتجاه اللعب. مع لاعبين اثنين يعمل كتخطٍّ، فيلعب صاحب البطاقة مرة أخرى.",
        "<strong>+2:</strong> يسحب اللاعب التالي بطاقتين ويخسر دوره. لا تُراكم بطاقات +2 فوق بعضها في القواعد الرسمية (التكديس قاعدة منزلية اختيارية).",
        "<strong>برّية (★):</strong> تُلعب على أي بطاقة، ويختار لاعبها اللون الجديد من الألوان الأربعة. لا يمكن ردّها ببطاقة عادية.",
        "<strong>برّية +4:</strong> تُلعب على أي بطاقة، ويختار لاعبها اللون الجديد. يحق للاعب التالي أن يتحدى: إن كان صاحب البطاقة يملك لونًا مطابقًا للون السابق يسحب هو ٤ بطاقات، وإن فشل التحدي يسحب المتحدّي ٦ بطاقات (٤ + عقوبة ٢) ويخسر دوره. القبول يعني سحب ٤ بطاقات فقط وخسارة الدور.",
        "<strong>السحب:</strong> إن لم تملك بطاقة مطابقة، اسحب بطاقة واحدة. إن كانت قابلة للعب يمكنك لعبها فورًا، وإلا فأنهِ دورك. لا يُسمح بسحب أكثر من بطاقة في الدور نفسه.",
        "<strong>أونو:</strong> عند بقاء بطاقتين يمكنك الإعلان مسبقًا، وعند وصولك لبطاقة واحدة اضغط زر «أونو!» قبل أن يلعب التالي. من ينسى الإعلان يسحب بطاقتين عقوبة عند تفعيل الخيار، وعند تعطيله يُعلن أونو تلقائيًا للجميع.",
        "<strong>نفاد كومة السحب:</strong> تُخلط البطاقات المكشوفة ما عدا البطاقة العليا لتشكيل كومة سحب جديدة، ثم يستمر اللعب.",
      ],
      winning: "يفوز أول لاعب يتخلّص من كل بطاقاته في الجولة. تُحسب نقاط الجولة للفائز من أيدي الخصوم: البطاقات الرقمية بقيمتها، وبطاقات تخطٍّ وعكس و+2 بعشرين نقطة لكل بطاقة، والبرّية والبرّية +4 بخمسين نقطة. تُلعب جولات متتالية حتى يبلغ أحد اللاعبين 500 نقطة (أو حتى نهاية الجولة الواحدة إذا عُطّل الخيار).",
      notes: [
        "الهدف الرسمي 500 نقطة عبر جولات متتالية؛ الفائز بالجولة يبدأ الجولة التالية من الجهة التالية له.",
        "لا تُراكم بطاقات +2 أو +4 افتراضيًا: كل بطاقة عقابية تُطبّق على اللاعب التالي فقط. التكديس قاعدة منزلية اختيارية.",
        "بطاقة +4 قابلة للتحدي افتراضيًا: يتحقق التحدي من وجود لون مطابق في يد صاحب البطاقة وقت لعبها.",
        "أول بطاقة مكشوفة تُطبَّق قواعدها الرسمية، بما فيها +2 والتخطي والعكس والبرّية، وتُعاد +4 إلى الكومة.",
        "إعلان «أونو» يدوي افتراضيًا عبر زر يظهر قرب اليد عند بطاقتين أو بطاقة واحدة، مع عقوبة سحب بطاقتين عند النسيان؛ يمكن تعطيل الخيار لجعله تلقائيًا.",
        "يد اللاعب الحالي مخفية حتى يضغط «إظهار»، وتُخفى تلقائيًا عند انتقال الدور.",
      ],
    },

    create(root, api) {
      rootRef = root;
      apiRef = api;
      aiRunner = AI.runner();

      const players = api.players.map((player, index) => ({
        index,
        name: player.name,
        type: player.type === "cpu" ? "cpu" : "human",
        level: AI.level(player.level),
        isCpu: AI.isCpu(player),
        color: player.profileColor || PCOLORS[index % PCOLORS.length],
        hand: [],
      }));

      state = {
        players,
        deck: [],
        discard: [],
        current: 0,
        dir: 1,
        turn: 1,
        round: 1,
        roundOver: false,
        roundPoints: 0,
        scores: players.map(() => 0),
        color: "red",
        phase: "play",
        drawnCard: null,
        handRevealed: !BG.prefs.hideSecrets || isOnline(),
        pendingDraw: 0,
        challenge: null,
        unoCalled: players.map(() => false),
        unoPending: null,
        unoFlash: null,
        unoFlashSeq: 0,
        lastCard: null,
        notice: "",
        over: false,
        winner: null,
        gained: 0,
      };

      lastSnap = null;
      const firstCard = newDeal(0);
      state.notice = "دور " + players[state.current].name + " — " +
        (state.handRevealed ? "العب بطاقة مطابقة أو اسحب بطاقة." : "أظهر يدك ثم العب بطاقة مطابقة أو اسحب بطاقة.");
      apiRef.log(
        "بدأت أونو — " + players.length + " لاعبين، ٧ بطاقات لكل لاعب. البطاقة المكشوفة: " + U.escape(cardLabel(firstCard || topCard())) + ".",
        "accent"
      );
      if (FX) FX.sound("shuffle");
      render();

      if (new URLSearchParams(location.search).has("bgdebug")) {
        window.__bgDebug = {
          get state() { return state; },
          get players() { return state.players; },
          render, playCard, drawCard, passTurn, endGame, startNextRound, resolveChallenge, newDeal, setTurnNotice,
          topCard, buildDeck, cardLabel, cardPoints, matches, sortHand,
          isPlayable: (cardId) => {
            const card = cur().hand.find((item) => item.id === cardId);
            return card ? isPlayable(card, state.current) : false;
          },
          handOf: (index) => state.players[index].hand,
          COLORS, COLOR_KEYS,
        };
      }

      rootRef.addEventListener("click", handleClick);
      return {
        netSnapshot() {
          return state ? BG.netCodec.encode(state) : null;
        },
        netLoad(data) {
          if (!data) return;
          BG.closeDialogs();
          state = BG.netCodec.decode(data);
          state.handRevealed = !BG.prefs.hideSecrets || isOnline();
          state.pendingDraw = Number(state.pendingDraw) || 0;
          state.challenge = state.challenge || null;
          state.round = state.round || 1;
          state.roundOver = !!state.roundOver;
          state.players.forEach((player) => {
            player.hand = Array.isArray(player.hand) ? player.hand : [];
          });
          state.scores = Array.isArray(state.scores) ? state.scores : state.players.map(() => 0);
          state.deck = Array.isArray(state.deck) ? state.deck : [];
          state.discard = Array.isArray(state.discard) ? state.discard : [];
          state.unoCalled = state.players.map((_, index) =>
            !!(Array.isArray(state.unoCalled) && state.unoCalled[index]));
          state.unoPending = state.unoPending && state.players[state.unoPending.player] ? state.unoPending : null;
          state.unoFlash = state.unoFlash && state.players[state.unoFlash.player] ? state.unoFlash : null;
          state.unoFlashSeq = Number(state.unoFlashSeq) || 0;
          if (state.unoFlash) scheduleUnoFlashClear(state.unoFlash.id);
          render();
        },
        netSeat() {
          return state ? state.current : -1;
        },
        netOver() {
          return !!(state && state.over);
        },
        netResume() {
          if (!state) return;
          state.handRevealed = !BG.prefs.hideSecrets || isOnline();
          render();
        },
        destroy() {
          if (FX && FX.cancelFlights) FX.cancelFlights();
          clearUnoTimers();
          lastSnap = null;
          if (aiRunner) aiRunner.clear();
          aiRunner = null;
          if (rootRef) rootRef.removeEventListener("click", handleClick);
          rootRef = null;
          apiRef = null;
          state = null;
        },
      };
    },
  };

  BG.register(game);
})();
