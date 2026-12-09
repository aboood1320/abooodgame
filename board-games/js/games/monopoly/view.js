/* ==========================================================================
   MONOPOLY PLUS - presentation layer
   One full board, one six-seat HUD, one contextual dock, one drawer at a time.
   The view reads MonoEngine state only; it never mutates rules on its own.
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;
  const AI = BG.ai;
  const D = window.MonoData;
  const A = window.MonoArt;
  const E = window.MonoEngine;
  const {
    SPACES, BOARDS, GROUP_COLORS, GROUP_NAMES, GROUP_EN, PLAYER_COLORS, BANK,
    GO_SALARY, GO_BONUS, JAIL_FINE, CHANCE, CHEST,
  } = D;
  const FX = BG.fx || null;
  const OWN_TYPES = { prop: 1, rail: 1, utility: 1 };
  const DIR_SIZE = 40;

  const CORNER = 13.795;
  const SIDE = (100 - CORNER * 2) / 9;

  const CARD_BY_ID = {};
  CHANCE.concat(CHEST).forEach((card) => { CARD_BY_ID[card.id] = card; });

  let rootRef = null;
  let apiRef = null;
  let scene = null;
  let boardEl = null;
  let drawerHost = null;
  let drawerState = null;
  let lastTokenPositions = new Map();
  let fitRaf = 0;
  let resizeBound = null;
  let fitObserver = null;
  let mounted = false;
  let lastFocus = null;
  let rolling = false;
  let tokensMoving = false;
  let cancelTumble = null;
  let rollTimer = 0;
  let tokenMoveSerial = 0;
  let selectedProp = null;
  let selectedPropTurn = null;
  let lastCardKey = null;
  let cardFlightSerial = 0;

  const esc = (value) => U.escape(String(value == null ? "" : value));

  /* ------------------------------ shell ------------------------------ */

  function mount(root, api) {
    rootRef = root;
    apiRef = api;
    mounted = true;
    lastTokenPositions = new Map();
    drawerState = null;
    selectedProp = null;
    selectedPropTurn = null;
    lastCardKey = null;
    cardFlightSerial = 0;
    rolling = false;
    tokensMoving = false;
    if (E && typeof E.setTradeResponder === "function") E.setTradeResponder(tradeResponder);
    buildShell();
    bindEvents();
    render();
    scheduleFit();
  }

  function buildShell() {
    if (!rootRef) return;
    rootRef.innerHTML =
      '<div class="mg-scene" dir="rtl" data-board="classic">' +
        '<header class="mg-topbar">' +
          '<div class="mg-brand">' +
            '<span class="mg-brand-word">MONOPOLY</span>' +
            '<span class="mg-brand-ar">مونوبولي</span>' +
            '<span class="mg-brand-meta" id="mgBrandMeta"></span>' +
          '</div>' +
          '<div class="mg-seats" id="mgSeats" role="list" aria-label="اللاعبون"></div>' +
          '<div class="mg-top-actions" id="mgTopActions">' +
            '<button type="button" class="mg-btn ghost" data-act="portfolio">عقاراتي</button>' +
            '<button type="button" class="mg-btn ghost" data-act="trade">تبادل</button>' +
          '</div>' +
        '</header>' +
        '<div class="mg-layout">' +
          '<div class="mg-board-wrap">' +
            '<div class="mg-board" id="mgBoard" role="group" aria-label="لوحة مونوبولي الكلاسيكية"></div>' +
          '</div>' +
          '<div class="mg-dock" role="complementary">' +
            '<section class="mg-panel mg-action" id="mgAction" aria-live="polite"></section>' +
          '</div>' +
        '</div>' +
        '<div class="mg-drawer" id="mgDrawer" hidden role="dialog" aria-modal="false" aria-label="تفاصيل اللعبة"></div>' +
      '</div>';
    scene = rootRef.querySelector(".mg-scene");
    boardEl = rootRef.querySelector("#mgBoard");
    drawerHost = rootRef.querySelector("#mgDrawer");
    if (fitObserver) fitObserver.disconnect();
    if (typeof ResizeObserver === "function") {
      fitObserver = new ResizeObserver(() => scheduleFit());
      const wrap = scene.querySelector(".mg-board-wrap");
      if (wrap) fitObserver.observe(wrap);
    }
  }

  function bindEvents() {
    if (!rootRef) return;
    rootRef.addEventListener("click", onClick);
    rootRef.addEventListener("change", onDrawerChange);
    rootRef.addEventListener("input", onDrawerInput);
    if (drawerHost) drawerHost.addEventListener("keydown", onDrawerKey);
    resizeBound = () => scheduleFit();
    window.addEventListener("resize", resizeBound, { passive: true });
    window.addEventListener("orientationchange", resizeBound, { passive: true });
  }

  function destroy() {
    mounted = false;
    if (fitObserver) {
      fitObserver.disconnect();
      fitObserver = null;
    }
    if (fitRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(fitRaf);
    fitRaf = 0;
    rolling = false;
    if (rollTimer) clearTimeout(rollTimer);
    rollTimer = 0;
    if (cancelTumble) {
      try { cancelTumble(); } catch (err) { /* optional */ }
      cancelTumble = null;
    }
    tokenMoveSerial++;
    cardFlightSerial++;
    tokensMoving = false;
    if (scene) scene.classList.remove("is-tokens-moving");
    selectedProp = null;
    selectedPropTurn = null;
    lastCardKey = null;
    if (resizeBound) {
      window.removeEventListener("resize", resizeBound);
      window.removeEventListener("orientationchange", resizeBound);
    }
    resizeBound = null;
    resolveDrawer(false);
    drawerState = null;
    lastTokenPositions = new Map();
    if (E && typeof E.setTradeResponder === "function") E.setTradeResponder(null);
    if (rootRef) {
      rootRef.removeEventListener("click", onClick);
      rootRef.removeEventListener("change", onDrawerChange);
      rootRef.removeEventListener("input", onDrawerInput);
      rootRef.innerHTML = "";
    }
    if (drawerHost) drawerHost.removeEventListener("keydown", onDrawerKey);
    rootRef = null;
    apiRef = null;
    scene = null;
    boardEl = null;
    drawerHost = null;
    lastFocus = null;
  }

  /* ------------------------------ sizing ------------------------------ */

  function scheduleFit() {
    if (!mounted || !scene) return;
    if (fitRaf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(fitRaf);
    const run = () => {
      fitRaf = 0;
      const wrap = scene && scene.querySelector(".mg-board-wrap");
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.width < 20 || rect.height < 20) return;
      const size = Math.max(180, Math.floor(Math.min(rect.width, rect.height)) - 2);
      scene.style.setProperty("--mg-board-size", size + "px");
      scene.classList.toggle("is-small-board", size < 590);
      scene.classList.toggle("is-tiny-board", size < 360);
    };
    if (typeof requestAnimationFrame === "function") fitRaf = requestAnimationFrame(run);
    else run();
  }

  /* ------------------------------ render ------------------------------ */

  function render() {
    const st = E.state;
    if (!mounted || !rootRef || !scene) return;
    if (!st) return;

    const scrollBid = document.getElementById("mgBidAmount");
    const bidValue = scrollBid ? scrollBid.value : "";
    const scrollAction = document.getElementById("mgAction");
    const actionScroll = scrollAction ? scrollAction.scrollTop : 0;
    const tokenStart = captureTokenState();
    normalizeSelection(st);
    const nextCardKey = cardKeyOf(st.lastCard);
    const incomingCard = st.lastCard && nextCardKey !== lastCardKey ? st.lastCard : null;
    lastCardKey = nextCardKey;

    scene.dataset.board = st.config.board || "classic";
    scene.dataset.rules = st.config.rules || "classic";

    const meta = rootRef.querySelector("#mgBrandMeta");
    if (meta) {
      const def = BOARDS[st.config.board] || BOARDS.classic;
      meta.innerHTML =
        '<span>' + esc(def.name) + '</span>' +
        '<i></i><span>الجولة <b>' + (st.round || 1) + '</b></span>' +
        '<i></i><span>البنك <b dir="ltr">' + (st.bank ? st.bank.houses : BANK.houses) + '</b> منزل</span>' +
        '<i></i><span><b dir="ltr">' + (st.bank ? st.bank.hotels : BANK.hotels) + '</b> فندق</span>';
    }

    const seats = rootRef.querySelector("#mgSeats");
    if (seats) seats.innerHTML = seatsHTML(st);

    if (boardEl) boardEl.innerHTML = boardHTML(st);

    const action = rootRef.querySelector("#mgAction");
    if (action) {
      action.innerHTML = actionHTML(st);
      action.scrollTop = actionScroll;
      if (bidValue) {
        const next = document.getElementById("mgBidAmount");
        if (next) next.value = bidValue;
      }
    }

    const tradeTop = rootRef.querySelector('[data-act="trade"]');
    if (tradeTop) tradeTop.disabled = !canTradeNow(st);

    const tokenEnd = new Map();
    const moves = [];
    st.players.forEach((p) => {
      tokenEnd.set(p.index, p.pos);
      const from = tokenStart.positions.get(p.index);
      if (from == null || from === p.pos) return;
      moves.push({ player: p, index: p.index, from: from, to: p.pos });
    });
    lastTokenPositions = tokenEnd;
    /* Hide the centre turn action for the whole token hop, including the
       frame between this render and animateTokenMoves taking over. */
    if (scene && moves.length) scene.classList.add("is-tokens-moving");
    const pop = boardEl ? boardEl.querySelector(".mg-board-card") : null;
    if (pop) pop.classList.add("is-waiting");

    syncStatus(st);
    scheduleFit();
    const reveal = () => {
      if (!mounted) return;
      const card = boardEl && boardEl.querySelector(".mg-board-card");
      if (card) card.classList.remove("is-waiting");
      if (incomingCard) animateCardDraw(incomingCard);
    };
    setTimeout(() => animateTokenMoves(moves, st.lastMove, reveal), 0);

    if (drawerState && (drawerState.kind === "deed" || drawerState.kind === "portfolio")) {
      renderDrawer(false);
    }
  }

  function syncStatus(st) {
    if (!apiRef || typeof apiRef.setStatus !== "function") return;
    if (st.over) {
      apiRef.setStatus("انتهت اللعبة", "over");
      return;
    }
    const p = E.cur();
    if (!p) return;
    const label = isMyTurn(st) ? "دورك — " + p.name : "دور " + p.name + (p.inJail ? " · في السجن" : "");
    try { apiRef.setStatus(label, p.inJail ? "warn" : "live"); } catch (err) { /* host status is cosmetic */ }
  }

  /* ------------------------------ board ------------------------------ */

  function cellBox(idx) {
    if (idx === 0) return { left: 100 - CORNER, top: 100 - CORNER, width: CORNER, height: CORNER, side: "corner" };
    if (idx === 10) return { left: 0, top: 100 - CORNER, width: CORNER, height: CORNER, side: "corner" };
    if (idx === 20) return { left: 0, top: 0, width: CORNER, height: CORNER, side: "corner" };
    if (idx === 30) return { left: 100 - CORNER, top: 0, width: CORNER, height: CORNER, side: "corner" };
    if (idx < 10) return { left: 100 - CORNER - idx * SIDE, top: 100 - CORNER, width: SIDE, height: CORNER, side: "bottom" };
    if (idx < 20) return { left: 0, top: 100 - CORNER - (idx - 10) * SIDE, width: CORNER, height: SIDE, side: "left" };
    if (idx < 30) return { left: CORNER + (idx - 21) * SIDE, top: 0, width: SIDE, height: CORNER, side: "top" };
    return { left: 100 - CORNER, top: CORNER + (idx - 31) * SIDE, width: CORNER, height: SIDE, side: "right" };
  }

  function boardHTML(st) {
    return SPACES.map((space, idx) => cellHTML(space, idx, st)).join("") + centerHTML(st) + boardOverlayHTML(st);
  }

  function cellHTML(space, idx, st) {
    const box = cellBox(idx);
    const rec = st.props ? st.props[idx] : null;
    const owner = rec && rec.owner != null ? st.players[rec.owner] : null;
    const onCell = st.players.filter((p) => !p.bankrupt && p.pos === idx);
    const isCorner = box.side === "corner";
    const group = space.group;
    const band = group ? GROUP_COLORS[group] : null;
    const isCurrent = st.players[st.current] && st.players[st.current].pos === idx && !st.players[st.current].bankrupt;
    const classes = [
      "mg-cell",
      "mg-cell-" + box.side,
      "mg-" + space.type,
      isCorner ? "is-corner" : "",
      rec && rec.owner != null ? "is-owned" : "",
      rec && rec.mortgaged ? "is-mortgaged" : "",
      isCurrent ? "is-current" : "",
      st.phase === "goMove" && isMyTurn(st) ? "is-pickable" : "",
    ].filter(Boolean).join(" ");

    const ownerColor = owner ? owner.color : null;
    const style = "left:" + box.left.toFixed(3) + "%;top:" + box.top.toFixed(3) + "%;width:" + box.width.toFixed(3) + "%;height:" + box.height.toFixed(3) + "%;" +
      (band ? "--band:" + band + ";" : "") +
      (ownerColor ? "--owner:" + ownerColor + ";" : "");

    const label = cellAriaLabel(space, owner, rec);

    let inner = "";
    if (band) inner += '<span class="mg-cell-band" aria-hidden="true"></span>';
    inner += '<span class="mg-cell-inner">';
    if (space.type === "go" || space.type === "jail" || space.type === "free" || space.type === "gotojail") {
      inner += '<span class="mg-cell-icon is-corner-icon">' + A.iconSVG(space.icon || space.type) + '</span>';
    } else if (space.type === "chance" || space.type === "chest" || space.type === "tax") {
      inner += '<span class="mg-cell-icon">' + A.iconSVG(space.icon || space.type) + '</span>';
    } else if (space.type === "rail" || space.type === "utility") {
      inner += '<span class="mg-cell-icon">' + A.iconSVG(space.icon || space.type) + '</span>';
    }
    inner += '<span class="mg-cell-name" title="' + esc(space.name) + '">' + esc(space.short || space.name) + '</span>';
    if (space.en) inner += '<span class="mg-cell-en" dir="ltr">' + esc(cellEnglish(space)) + '</span>';
    if (space.price) inner += '<span class="mg-cell-price" dir="ltr">' + space.price + '</span>';
    else if (space.type === "tax") inner += '<span class="mg-cell-price" dir="ltr">' + space.tax + '</span>';
    else if (space.type === "go") inner += '<span class="mg-cell-sub">+200</span>';
    else if (space.type === "gotojail") inner += '<span class="mg-cell-sub">←</span>';
    inner += "</span>";

    if (rec && rec.owner != null) {
      inner += '<span class="mg-cell-owner" aria-hidden="true"></span>';
      if (rec.houses > 0) inner += housesHTML(rec);
      if (rec.mortgaged) inner += '<span class="mg-cell-mort" aria-hidden="true"><b>رهن</b></span>';
    }

    if (onCell.length) {
      inner += '<span class="mg-cell-tokens">' + onCell.map((p) => tokenHTML(p, st)).join("") + "</span>";
    }

    return '<button type="button" class="' + classes + '" style="' + style + '" data-cell="' + idx + '" data-kind="' + space.type + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' + inner + "</button>";
  }

  function cellAriaLabel(space, owner, rec) {
    let extra = "";
    if (space.type === "go") extra = "اجمع " + A.money(GO_SALARY) + " عند المرور";
    else if (space.type === "jail") extra = "زيارة فقط أو سجن";
    else if (space.type === "free") extra = "استراحة آمنة";
    else if (space.type === "gotojail") extra = "انتقل إلى السجن";
    else if (space.type === "chance") extra = "اسحب بطاقة فرصة";
    else if (space.type === "chest") extra = "اسحب بطاقة صندوق المجتمع";
    else if (space.type === "tax") extra = "ادفع ضريبة";
    else if (space.type === "rail") extra = "سكة حديد";
    else if (space.type === "utility") extra = "مرافق";
    else if (space.type === "prop") extra = "عقار";
    const ownable = !!OWN_TYPES[space.type];
    const owned = owner && rec && rec.owner != null;
    const status = !owned
      ? ""
      : rec.mortgaged
        ? "مرهون"
        : rec.houses === 5
          ? "فندق"
          : rec.houses > 0
            ? rec.houses + (rec.houses === 1 ? " منزل" : " منازل")
            : "بدون مبانٍ";
    return [
      space.name,
      extra,
      space.price ? "السعر " + A.money(space.price) : "",
      ownable ? (owner ? "المالك " + owner.name : "غير مملوك") : "",
      status,
      "اضغط لعرض التفاصيل",
    ].filter(Boolean).join("، ");
  }

  function cellEnglish(space) {
    let text = String(space.en || "");
    if (space.type === "prop") {
      text = text.replace(/ AVENUE$/, "").replace(/ PLACE$/, "").replace(/ GARDENS$/, "");
    } else if (space.type === "rail") {
      text = text.replace(/ RAILROAD$/, "").replace(/^B & O /, "B&O ");
    } else if (space.type === "utility") {
      text = text.replace(/ COMPANY$/, "").replace(/ WORKS$/, "");
    } else if (space.type === "chest") {
      text = "CHEST";
    }
    return text;
  }

  function housesHTML(rec) {
    if (!rec || !rec.houses) return "";
    if (rec.houses === 5) {
      return '<span class="mg-cell-houses is-hotel" title="فندق">' + A.houseSVG("hotel") + "</span>";
    }
    let out = "";
    for (let i = 0; i < rec.houses; i++) out += A.houseSVG("house");
    return '<span class="mg-cell-houses" title="' + esc(housesLabel(rec.houses)) + '">' + out + "</span>";
  }

  function avatarProfile(player) {
    const p = player || {};
    const profile = p.profile && typeof p.profile === "object" ? p.profile : null;
    return {
      avatar: p.avatarId || (profile && profile.avatar) || p.avatar || "",
      color: p.profileColor || (profile && profile.color) || p.color || "",
      name: p.name || (profile && profile.name) || "",
    };
  }

  function avatarHTML(player, extraClass) {
    if (BG.playerProfile && typeof BG.playerProfile.avatarHTML === "function") {
      return BG.playerProfile.avatarHTML(avatarProfile(player), extraClass || "");
    }
    return "";
  }

  function tokenHTML(player, st) {
    const isCurrent = st.current === player.index && !player.bankrupt;
    const color = player.color || PLAYER_COLORS[player.index % PLAYER_COLORS.length];
    const art = avatarHTML(player, "mg-token-avatar") || A.tokenSVG(player.token);
    return '<i class="mg-token' + (isCurrent ? " is-current" : "") + '" data-token-player="' + player.index +
      '" style="--p:' + color + '" title="' + esc(player.name) + '" aria-label="' + esc(player.name) + '">' +
      '<span class="mg-token-base" aria-hidden="true"></span>' +
      '<span class="mg-token-3d" aria-hidden="true">' + art + "</span>" +
      "</i>";
  }

  function centerEndReady(st) {
    if (!st || st.over || st.lastCard || st.auction) return false;
    if (st.phase !== "end" || !isMyTurn(st)) return false;
    /* The selected-property card covers the centre; ending the turn is
       available again as soon as that card is closed. */
    const rec = selectedProp != null && st.props ? st.props[selectedProp] : null;
    return !(rec && rec.owner != null);
  }

  function centerHTML(st) {
    const def = BOARDS[st.config.board] || BOARDS.classic;
    const p = E.cur();
    const yourTurn = isMyTurn(st);
    const canRoll = st.phase === "roll" && yourTurn;
    const canEnd = centerEndReady(st);
    const faces = Array.isArray(st.dice)
      ? A.dieHTML(st.dice[0]) + A.dieHTML(st.dice[1]) + (st.speedTotal ? '<span class="mg-speed-total">سرعة ' + st.speedTotal + "</span>" : "")
      : A.dieHTML(1) + A.dieHTML(1);
    const dice = canRoll
      ? '<button type="button" class="mg-center-roll" data-act="toss" aria-label="ارمِ النرد" title="ارمِ النرد">' +
          '<span class="mg-center-cubes">' + faces + "</span>" +
          '<span class="mg-center-roll-label">' + A.iconSVG("dice") + "<span>" + (p && p.inJail ? "ارمِ للخروج" : "ارمِ النرد") + "</span></span>" +
        "</button>"
      : '<div class="mg-center-cubes">' + (Array.isArray(st.dice) ? faces : '<span class="mg-cubes-empty">النرد بانتظار الدور</span>') + "</div>";
    const centerAction = canEnd
      ? '<button type="button" class="mg-center-end" data-act="end" aria-label="إنهاء الدور والمتابعة إلى اللاعب التالي">' +
          '<span class="mg-center-end-icon" aria-hidden="true">' + A.iconSVG("check") + "</span>" +
          '<span class="mg-center-end-copy"><b>إنهاء الدور</b><small>دورك اكتمل · انتقل للاعب التالي</small></span>' +
        "</button>"
      : dice;
    const pot = st.config.houseFreeParking ? '<span class="mg-center-pot">الموقف <b dir="ltr">' + A.money(st.pot || 0) + "</b></span>" : "";
    return (
      '<div class="mg-center' + (yourTurn ? " is-my-turn" : "") + (canEnd ? " is-end-ready" : "") + '">' +
        '<span class="mg-center-glow" aria-hidden="true"></span>' +
        '<div class="mg-center-brand">' +
          '<span class="mg-logo-ar">مونوبولي</span>' +
          '<span class="mg-logo-en">MONOPOLY</span>' +
          '<span class="mg-logo-sub">' + esc(def.subtitle) + "</span>" +
        "</div>" +
        '<div class="mg-center-turn">' +
          (p ? '<span class="mg-center-avatar">' + avatarHTML(p, "mg-center-player-avatar") + "</span>" : "") +
          '<i style="--p:' + (p ? p.color : "#e1b45c") + '" aria-hidden="true"></i>' +
          '<span>دور <b>' + esc(p ? p.name : "—") + "</b></span>" +
          '<span class="mg-center-round">جولة ' + (st.round || 1) + "</span>" +
        "</div>" +
        centerAction +
        '<p class="mg-center-note">' + esc(st.notice || "اجمع المال وامتلك المدينة") + "</p>" +
        '<div class="mg-center-bank">' +
          '<span><b dir="ltr">' + (st.bank ? st.bank.houses : BANK.houses) + "</b> منزل</span>" +
          '<i></i><span><b dir="ltr">' + (st.bank ? st.bank.hotels : BANK.hotels) + "</b> فندق</span>" +
          pot +
        "</div>" +
        '<div class="mg-decks">' + deckStackHTML("chance", st) + deckStackHTML("chest", st) + "</div>" +
      "</div>"
    );
  }

  function deckStackHTML(deck, st) {
    const chance = deck === "chance";
    const list = st.decks && Array.isArray(st.decks[deck]) ? st.decks[deck] : [];
    const count = list.length;
    const name = chance ? "فرصة" : "صندوق المجتمع";
    return (
      '<button type="button" class="mg-deck deck-' + deck + '" data-act="deck" data-deck="' + deck + '" data-deckstack="' + deck +
        '" aria-label="' + esc(name) + " — " + count + ' بطاقة متبقية" title="' + esc(name) + ' · ' + count + ' بطاقة">' +
        '<span class="mg-deck-stack" aria-hidden="true"></span>' +
        '<span class="mg-deck-art" aria-hidden="true">' + A.iconSVG(chance ? "chance" : "chest") + "</span>" +
        '<span class="mg-deck-label">' + esc(name) + "</span>" +
        '<span class="mg-deck-count"><b dir="ltr">' + count + '</b><i>بطاقة</i></span>' +
      "</button>"
    );
  }

  /* ------------------------------ centre overlays ------------------------------ */

  function boardOverlayHTML(st) {
    if (st.lastCard) return drawnCardHTML(st);
    if (st.phase === "buy" && st.pendingBuy != null) return propertyPopHTML(st);
    const rec = selectedProp != null && st.props ? st.props[selectedProp] : null;
    if (rec && rec.owner != null) return ownedPropertyCardHTML(st);
    return "";
  }

  function cardKeyOf(card) {
    return card ? card.deck + ":" + card.id + ":" + card.at : null;
  }

  function normalizeSelection(st) {
    if (!st || selectedProp == null) return;
    const rec = st.props ? st.props[selectedProp] : null;
    if (st.over || !rec || rec.owner == null || selectedPropTurn !== st.current ||
        (st.phase !== "roll" && st.phase !== "end")) {
      selectedProp = null;
      selectedPropTurn = null;
    }
  }

  function selectProperty(idx) {
    const st = E.state;
    if (!st || st.over) return;
    if (drawerState && drawerState.kind === "bid") return;
    if (drawerState && drawerState.kind === "trade" && drawerState.mode === "decide") return;
    const space = SPACES[idx];
    const rec = st.props ? st.props[idx] : null;
    if (!space || !OWN_TYPES[space.type] || !rec || rec.owner == null) return;
    if (drawerState) closeDrawer();
    if (selectedProp === idx) {
      selectedProp = null;
      selectedPropTurn = null;
    } else {
      selectedProp = idx;
      selectedPropTurn = st.current;
    }
    render();
  }

  function canDismissCard(st, card) {
    if (!card || !st || !isMyTurn(st)) return false;
    return st.current === card.player && !!(st.players[card.player] && !AI.isCpu(st.players[card.player]));
  }

  function drawnCardHTML(st) {
    const card = st.lastCard;
    const deck = card.deck === "chest" ? "chest" : "chance";
    const chance = deck === "chance";
    const name = chance ? "فرصة" : "صندوق المجتمع";
    const en = chance ? "CHANCE" : "COMMUNITY CHEST";
    const owner = st.players ? st.players[card.player] : null;
    const effect = cardEffectInfo(card);
    const remaining = st.decks && Array.isArray(st.decks[deck]) ? st.decks[deck].length : 0;
    const active = canDismissCard(st, card);
    const action = active
      ? '<button type="button" class="mg-btn primary big" data-act="dismissCard">متابعة</button>'
      : '<span class="mg-draw-wait"><i class="mg-spinner"></i> بانتظار ' + esc(owner ? owner.name : "اللاعب") + "</span>";
    return (
      '<div class="mg-board-card is-draw-card" role="dialog" aria-modal="false" aria-label="بطاقة ' + esc(name) + '">' +
        '<article class="mg-draw-card deck-' + deck + '">' +
          '<header class="mg-draw-head">' +
            '<span class="mg-draw-kicker">' + A.iconSVG(chance ? "chance" : "chest") + "<span>بطاقة مسحوبة</span></span>" +
            "<h3>" + esc(name) + "</h3>" +
            '<span class="mg-draw-en" dir="ltr">' + en + "</span>" +
          "</header>" +
          '<div class="mg-draw-body">' +
            '<span class="mg-draw-mark" aria-hidden="true">' + A.iconSVG(chance ? "chance" : "chest") + "</span>" +
            '<p class="mg-draw-text">' + esc(card.text) + "</p>" +
            (card.en ? '<small class="mg-draw-text-en" dir="ltr">' + esc(card.en) + "</small>" : "") +
            '<span class="mg-draw-effect ' + effect.tone + '">' + esc(effect.label) + "</span>" +
            '<div class="mg-draw-meta">' +
              (owner
                ? '<span class="mg-draw-owner">' + avatarHTML(owner, "mg-draw-avatar") +
                  "<span>" + esc(owner.name) + '<b dir="ltr">' + A.money(owner.money) + "</b></span></span>"
                : "<span></span>") +
              '<span class="mg-draw-remaining">متبقي <b dir="ltr">' + remaining + "</b> بطاقة</span>" +
            "</div>" +
            '<p class="mg-draw-applied">طُبّق تأثير البطاقة فور سحبها.</p>' +
          "</div>" +
          '<div class="mg-draw-actions">' + action + "</div>" +
        "</article>" +
      "</div>"
    );
  }

  function cardEffectInfo(card) {
    const data = CARD_BY_ID[card.id];
    let label = "تم تنفيذ تأثير البطاقة.";
    let tone = "";
    if (data) {
      switch (data.kind) {
        case "advance": {
          const dest = SPACES[data.to];
          label = "انتقال إلى " + (dest ? dest.name : "الخانة " + data.to) + (data.collectGo ? " · مع راتب المرور" : "");
          tone = "is-neutral";
          break;
        }
        case "jail":
          label = "انتقال مباشر إلى السجن دون راتب المرور.";
          tone = "is-bad";
          break;
        case "back":
          label = "تراجع " + (data.steps || 3) + " خطوات إلى الوراء.";
          tone = "is-neutral";
          break;
        case "nearest":
          label = "انتقال إلى أقرب " + (data.target === "rail" ? "سكة حديد" : "مرفق") +
            (data.doubleRent ? " · إيجار مضاعف إن كانت مملوكة" : "") +
            (data.utilityTen ? " · إيجار 10× النرد" : "");
          tone = "is-neutral";
          break;
        case "gain":
          label = "+" + A.money(data.amount) + " من البنك.";
          tone = "is-good";
          break;
        case "fine":
          label = "−" + A.money(data.amount) + " للبنك.";
          tone = "is-bad";
          break;
        case "repairs":
          label = "إصلاحات: " + A.money(data.house) + " لكل منزل · " + A.money(data.hotel) + " لكل فندق.";
          tone = "is-bad";
          break;
        case "payEach":
          label = "−" + A.money(data.amount) + " لكل لاعب.";
          tone = "is-bad";
          break;
        case "collectEach":
          label = "+" + A.money(data.amount) + " من كل لاعب.";
          tone = "is-good";
          break;
        case "jailCard":
          label = "بطاقة خروج من السجن مجانًا؛ احتفظ بها حتى تحتاجها.";
          tone = "is-good";
          break;
        default:
          break;
      }
    }
    return { label: label, tone: tone };
  }

  function ownedPropertyCardHTML(st) {
    const idx = selectedProp;
    const space = SPACES[idx];
    const rec = st.props ? st.props[idx] : null;
    if (!space || !rec || rec.owner == null) return "";
    const owner = st.players[rec.owner];
    if (!owner) return "";
    const mine = owner.index === st.current && isMyTurn(st);
    const band = A.groupColor(space.group || space.type);
    const group = space.group ? GROUP_NAMES[space.group] : space.type === "rail" ? "سكك حديدية" : "مرافق";
    const stateLabel = rec.mortgaged ? "مرهون" : housesLabel(rec.houses);
    const stateClass = rec.mortgaged ? "is-mortgaged" : rec.houses > 0 ? "is-built" : "";
    const rent = currentRentLabel(space, rec, owner);
    const rents = space.type === "utility"
      ? [["مرفق واحد", "4× النرد"], ["مرافقان", "10× النرد"]]
      : A.rentRows(space);
    const activeRent = activeRentIndex(space, rec, owner);
    const rentRows = rents.map(([label, value], i) => {
      const shown = typeof value === "number" ? A.money(value) : esc(value);
      return '<div class="' + (i === activeRent ? "is-current" : "") + '"><dt>' + esc(label) + '</dt><dd dir="ltr">' + shown + "</dd></div>";
    }).join("");
    const hint = propertyActionHint(st, space, rec, owner, mine);
    const actions = ownedPropertyActions(st, space, rec, owner, mine, hint);
    return (
      '<div class="mg-board-card is-owned-card" role="dialog" aria-modal="false" aria-label="بطاقة عقار ' + esc(space.name) + '">' +
        '<article class="mg-prop-card mg-owned-card" style="--band:' + band + '">' +
          '<header class="mg-prop-head">' +
            '<span class="mg-prop-kicker">سند ملكية · ' + esc(group) + "</span>" +
            "<h3>" + esc(space.name) + "</h3>" +
            '<span class="mg-prop-en" dir="ltr">' + esc(space.en || "") + "</span>" +
            '<span class="mg-prop-owner' + (mine ? " is-you" : "") + '">' +
              avatarHTML(owner, "mg-prop-avatar") +
              "<span>" + esc(owner.name) + '<b dir="ltr">' + A.money(owner.money) + "</b></span>" +
              (mine ? "<em>أنت</em>" : "") +
            "</span>" +
          "</header>" +
          '<div class="mg-prop-body">' +
            '<div class="mg-own-top">' +
              '<span class="mg-own-rent"><small>الإيجار الحالي</small><b dir="ltr">' + rent + "</b></span>" +
              '<span class="mg-own-state ' + stateClass + '">' + esc(stateLabel) + "</span>" +
            "</div>" +
            groupStatusHTML(st, space, owner, rec) +
            '<dl class="mg-prop-facts mg-own-rents">' + rentRows + "</dl>" +
            '<div class="mg-own-costs">' +
              (space.type === "prop"
                ? "<span>منزل <b dir=\"ltr\">" + A.money(space.houseCost || 0) + "</b></span>" +
                  "<span>فندق <b dir=\"ltr\">" + A.money(space.hotelCost || 0) + "</b></span>"
                : "") +
              "<span>قيمة الرهن <b dir=\"ltr\">" + A.money(space.mortgage || 0) + "</b></span>" +
              "<span>فك الرهن <b dir=\"ltr\">" + A.money(unmortgageCost(space)) + "</b></span>" +
            "</div>" +
            '<p class="mg-own-note">' + esc(hint) + "</p>" +
          "</div>" +
          '<div class="mg-prop-actions mg-own-actions">' + actions + "</div>" +
        "</article>" +
      "</div>"
    );
  }

  function currentRentLabel(space, rec, owner) {
    if (rec.mortgaged) return "0 م";
    if (space.type === "prop") {
      let value = space.rent[rec.houses] || 0;
      if (rec.houses === 0 && E.ownsGroup(owner, space.group)) value *= 2;
      return A.money(value);
    }
    if (space.type === "rail") {
      const count = E.countType(owner, "rail");
      return A.money(space.rent[Math.max(0, count - 1)] || 0);
    }
    const count = E.countType(owner, "utility");
    return count >= 2 ? "10× النرد" : "4× النرد";
  }

  function activeRentIndex(space, rec, owner) {
    if (rec.mortgaged) return -1;
    if (space.type === "prop") return rec.houses;
    if (space.type === "rail") return Math.max(0, E.countType(owner, "rail") - 1);
    return E.countType(owner, "utility") >= 2 ? 1 : 0;
  }

  function groupStatusHTML(st, space, owner, rec) {
    if (!space.group) return "";
    let chips = "";
    let status = "";
    let complete = false;
    if (space.type === "prop") {
      const list = E.groupSpaces(space.group);
      let owned = 0;
      chips = list.map(({ space: mate, idx }) => {
        const mateRec = st.props[idx];
        const isOwner = !!(mateRec && mateRec.owner === owner.index);
        if (isOwner) owned += 1;
        return '<span class="mg-group-chip' + (isOwner ? " is-owned" : " is-other") +
          (mateRec && mateRec.mortgaged ? " is-mortgaged" : "") +
          '" style="--band:' + A.groupColor(mate.group || "special") + '" title="' + esc(mate.name) + '">' +
          esc(mate.short || mate.name) + "</span>";
      }).join("");
      complete = owned === list.length;
      status = owned + " / " + list.length + (complete ? " · مكتملة" : " · ناقصة");
    } else {
      const total = space.type === "rail" ? 4 : 2;
      const count = E.countType(owner, space.type);
      complete = count === total;
      chips = '<span class="mg-group-chip is-owned" style="--band:' + A.groupColor(space.type) + '">' +
        (space.type === "rail" ? "سكك" : "مرافق") + "</span>";
      status = count + " / " + total + (complete ? " · مكتملة" : " · ناقصة");
    }
    return (
      '<div class="mg-own-group">' + chips +
        '<span class="mg-own-group-state' + (complete ? "" : " is-incomplete") + '">' + esc(status) + "</span>" +
      "</div>"
    );
  }

  function propertyActionHint(st, space, rec, owner, mine) {
    if (!mine) return "يمكنك تصفح البطاقة فقط. إدارة البناء والرهن متاحة للمالك في دوره.";
    if (space.type === "prop") {
      if (rec.mortgaged) return "العقار مرهون: فك الرهن أولًا، ثم يمكنك البناء.";
      if (rec.houses >= 5) return "العقار مكتمل بفندق. بيع الفندق يعيد أربعة منازل.";
      if (st.config.houseImprovements) {
        if (rec.houses === 4 && st.bank.hotels <= 0) return "لا يوجد فندق متبقٍ في البنك.";
        if (rec.houses < 4 && st.bank.houses <= 0) return "لا يوجد منزل متبقٍ في البنك.";
        if (owner.money < (space.houseCost || 0)) return "النقد لا يكفي لبناء منزل (" + A.money(space.houseCost || 0) + ").";
        return "قاعدة التحسينات مفعّلة: يمكنك البناء دون اكتمال المجموعة، لكن بالتساوي.";
      }
      if (!E.ownsGroup(owner, space.group)) return "تحتاج المجموعة اللونية كاملة لبدء البناء.";
      const group = E.groupSpaces(space.group).map(({ idx }) => st.props[idx]).filter(Boolean);
      if (group.some((item) => item.mortgaged)) return "فك رهن كل عقارات المجموعة قبل البناء.";
      const minHouses = Math.min.apply(null, group.map((item) => item.houses || 0));
      if (rec.houses > minHouses) return "ابنِ بالتساوي: لا تتجاوز عقارًا أقل منازل في المجموعة.";
      if (rec.houses === 4 && st.bank.hotels <= 0) return "لا يوجد فندق متبقٍ في البنك.";
      if (rec.houses < 4 && st.bank.houses <= 0) return "لا يوجد منزل متبقٍ في البنك.";
      if (owner.money < (space.houseCost || 0)) return "النقد لا يكفي لبناء منزل (" + A.money(space.houseCost || 0) + ").";
      return "البناء متاح الآن. البيع يعيد نصف قيمة المبنى.";
    }
    if (rec.mortgaged) return "العقار مرهون. فك الرهن يكلف " + A.money(unmortgageCost(space)) + ".";
    return "يمكن رهن هذا العقار مقابل " + A.money(space.mortgage || 0) + " عندما تحتاج إلى نقد.";
  }

  function ownedPropertyActions(st, space, rec, owner, mine, hint) {
    const idx = space.i;
    let out = "";
    if (space.type === "prop") {
      const canBuild = mine && E.canBuildOn(owner, idx, false);
      const buildLabel = rec.houses === 4 ? "ابنِ فندقًا" : "ابنِ منزلًا";
      const buildShort = rec.houses === 4 ? "فندق" : "بناء";
      out += '<button type="button" class="mg-btn build" data-act="build" data-idx="' + idx + '"' +
        (canBuild ? "" : " disabled") + ' title="' + esc(canBuild ? "بناء على " + space.name : hint) + '">' +
        A.iconSVG("build") + '<span class="mg-act-long">' + buildLabel + '</span>' +
        '<span class="mg-act-short">' + buildShort + '</span><b dir="ltr">' + A.money(space.houseCost || 0) + "</b></button>";
      if (rec.houses > 0) {
        const canSell = mine && E.canSell(owner, idx);
        out += '<button type="button" class="mg-btn sell" data-act="sell" data-idx="' + idx + '"' +
          (canSell ? "" : " disabled") + ' title="' + esc(canSell ? "بيع مبنى من " + space.name : "لا يمكن البيع الآن") + '">' +
          '−<span class="mg-act-long">بِع مبنى</span><span class="mg-act-short">بيع</span></button>';
      }
    }
    if (rec.mortgaged) {
      const canUnmortgage = mine && E.canUnmortgage(idx);
      out += '<button type="button" class="mg-btn unmortgage" data-act="unmortgage" data-idx="' + idx + '"' +
        (canUnmortgage ? "" : " disabled") + ' title="' + esc(canUnmortgage ? "فك رهن " + space.name : "النقد لا يكفي لفك الرهن") + '">' +
        '↺<span class="mg-act-long">فكّ الرهن</span><span class="mg-act-short">فك الرهن</span><b dir="ltr">' + A.money(unmortgageCost(space)) + "</b></button>";
    } else {
      const canMortgage = mine && E.canMortgage(idx);
      out += '<button type="button" class="mg-btn mortgage" data-act="mortgage" data-idx="' + idx + '"' +
        (canMortgage ? "" : " disabled") + ' title="' + esc(canMortgage ? "رهن " + space.name : "لا يمكن الرهن الآن") + '">' +
        '⚑<span class="mg-act-long">ارهن العقار</span><span class="mg-act-short">رهن</span><b dir="ltr">+' + A.money(space.mortgage || 0) + "</b></button>";
    }
    out += '<button type="button" class="mg-btn ghost" data-act="closeProperty">إغلاق</button>';
    return out;
  }

  function unmortgageCost(space) {
    return Math.round((space.mortgage || 0) * 1.1);
  }

  function housesLabel(count) {
    if (count >= 5) return "فندق";
    if (count === 1) return "منزل واحد";
    if (count === 2) return "منزلان";
    if (count === 3) return "ثلاثة منازل";
    if (count === 4) return "أربعة منازل";
    return "أرض";
  }

  function propertyPopHTML(st) {
    if (!st || st.phase !== "buy" || st.pendingBuy == null) return "";
    const space = SPACES[st.pendingBuy];
    if (!space || !OWN_TYPES[space.type]) return "";
    const p = E.cur();
    const mine = isMyTurn(st);
    const cashOK = !!p && p.money >= space.price;
    const band = A.groupColor(space.group || space.type);
    const group = space.group ? GROUP_NAMES[space.group] : space.type === "rail" ? "سكك حديدية" : "مرافق";
    const facts = purchaseFactsHTML(space);
    const actions = mine
      ? '<div class="mg-prop-actions">' +
          '<button type="button" class="mg-btn primary" data-act="buy"' + (cashOK ? "" : " disabled") + ">اشترِ الآن</button>" +
          '<button type="button" class="mg-btn warn" data-act="skip">ابدأ المزاد</button>' +
          '<button type="button" class="mg-btn ghost" data-act="deed" data-idx="' + st.pendingBuy + '">السند الكامل</button>' +
        "</div>"
      : '<p class="mg-prop-wait"><i class="mg-spinner"></i> بانتظار قرار ' + esc(p ? p.name : "اللاعب") + "</p>";
    return (
      '<div class="mg-board-card" role="dialog" aria-label="بطاقة عقار ' + esc(space.name) + '">' +
        '<article class="mg-prop-card" style="--band:' + band + '">' +
          '<header class="mg-prop-head">' +
            '<span class="mg-prop-kicker">فرصة شراء · ' + esc(group) + "</span>" +
            "<h3>" + esc(space.name) + "</h3>" +
            '<span class="mg-prop-en" dir="ltr">' + esc(space.en || "") + "</span>" +
            (p ? '<span class="mg-prop-buyer">' + avatarHTML(p, "mg-prop-avatar") + "<span>" + esc(p.name) + "<b dir=\"ltr\">" + A.money(p.money) + "</b></span></span>" : "") +
          "</header>" +
          '<div class="mg-prop-body">' +
            '<div class="mg-prop-price" dir="ltr">' + A.money(space.price) + "</div>" +
            '<dl class="mg-prop-facts">' + facts + "</dl>" +
            '<p class="mg-prop-note">' +
              (cashOK
                ? "إن رفضت الشراء يُطرح العقار في مزاد فوري."
                : "لا يوجد نقد كافٍ للشراء بالسعر الكامل. يمكنك دخول المزاد.") +
            "</p>" +
          "</div>" +
          actions +
        "</article>" +
      "</div>"
    );
  }

  function purchaseFactsHTML(space) {
    const rows = [];
    if (space.type === "prop") {
      rows.push(["إيجار الأرض", space.rent[0]]);
      rows.push(["مع المجموعة", space.rent[0] * 2]);
      rows.push(["فندق", space.rent[5]]);
    } else if (space.type === "rail") {
      rows.push(["سكة واحدة", space.rent[0]]);
      rows.push(["أربع سكك", space.rent[3]]);
    } else if (space.type === "utility") {
      rows.push(["مرافق واحد", "4× النرد"]);
      rows.push(["مرافقان", "10× النرد"]);
    }
    rows.push(["قيمة الرهن", space.mortgage]);
    return rows.map(([label, value]) =>
      '<div><dt>' + esc(label) + '</dt><dd dir="ltr">' + (typeof value === "number" ? A.money(value) : esc(value)) + "</dd></div>"
    ).join("");
  }

  /* ------------------------------ seats ------------------------------ */

  function seatsHTML(st) {
    return st.players.map((p) => {
      const active = st.current === p.index && !st.over;
      const isMe = isLocalSeat(p.index);
      const status = playerStatus(p, st);
      const count = st.props ? st.props.reduce((sum, rec, idx) => sum + (rec && rec.owner === p.index ? 1 : 0), 0) : 0;
      return (
        '<button type="button" class="mg-seat' + (active ? " is-active" : "") + (isMe ? " is-me" : "") + (p.bankrupt ? " is-out" : "") +
          '" style="--p:' + (p.color || PLAYER_COLORS[p.index % PLAYER_COLORS.length]) + '" data-act="seat" data-seat="' + p.index +
          '" role="listitem" aria-label="' + esc(p.name + "، " + status + "، " + A.money(p.money)) + '">' +
          '<span class="mg-seat-token">' + (avatarHTML(p, "mg-seat-avatar") || A.tokenSVG(p.token)) + "</span>" +
          '<span class="mg-seat-main"><strong>' + esc(p.name) + "</strong><small>" + esc(status) + "</small></span>" +
          '<span class="mg-seat-cash" dir="ltr">' + A.money(p.money) + "</span>" +
          '<span class="mg-seat-count" title="العقارات" dir="ltr">' + count + "</span>" +
        "</button>"
      );
    }).join("");
  }

  function playerStatus(p, st) {
    if (p.bankrupt) return "مفلس";
    if (AI.isCpu(p)) return "كمبيوتر · " + AI.levelLabel(p.level).replace(/^[^\s]+\s/, "");
    const n = apiRef && apiRef.net;
    if (n && n.enabled && !isLocalSeat(p.index)) return "لاعب بعيد";
    if (p.inJail) return "في السجن · " + p.jailTurns + "/3";
    if (st.current === p.index) return "الدور الحالي";
    return "بانتظار الدور";
  }

  /* ------------------------------ dock ------------------------------ */

  function actionHTML(st) {
    const parts = [];
    if (st.over) {
      parts.push(overHTML(st));
      return parts.join("");
    }
    if (st.lastCard) parts.push(waitingHTML(st, "بطاقة مفتوحة — تابع من وسط اللوحة"));
    else if (st.auction) parts.push(auctionHTML(st));
    else if (st.phase === "buy") parts.push(buyHTML(st));
    else if (st.phase === "tax") parts.push(taxHTML(st));
    else if (st.phase === "chanceOffer") parts.push(chanceOfferHTML(st));
    else if (st.phase === "goChoice") parts.push(goChoiceHTML(st));
    else if (st.phase === "goMove") parts.push(goMoveHTML(st));
    else if (st.phase === "moving") parts.push(waitingHTML(st, "جارٍ تحريك القطعة…"));
    else parts.push(turnHTML(st));

    parts.push(
      '<div class="mg-quick">' +
        '<button type="button" class="mg-btn ghost" data-act="portfolio">' + A.iconSVG("info") + '<span>سنداتي</span></button>' +
        (canTradeNow(st) ? '<button type="button" class="mg-btn ghost" data-act="trade">' + A.iconSVG("auction") + "<span>تبادل</span></button>" : "") +
      "</div>"
    );
    return parts.join("");
  }

  function turnHTML(st) {
    const p = E.cur();
    if (!p) return "";
    if (!isMyTurn(st)) {
      return waitingHTML(st, "بانتظار " + p.name + (p.isCpu || AI.isCpu(p) ? " (الكمبيوتر)" : ""));
    }
    if (st.lastCard) {
      return waitingHTML(st, "بطاقة مفتوحة — تابع من وسط اللوحة");
    }
    if (drawerState && (drawerState.kind === "bid" || (drawerState.kind === "trade" && drawerState.mode === "decide"))) {
      return waitingHTML(st, "أكمل القرار المطلوب أولًا");
    }
    if (st.phase === "roll") {
      if (p.inJail) return jailHTML(st, p);
      return (
        '<div class="mg-turn">' +
          '<span class="mg-kicker">دورك · ' + esc(st.config.rules === "speed" ? "نرد السرعة" : "نرد كلاسيكي") + "</span>" +
          '<div class="mg-turn-head"><div><strong>' + esc(p.name) + "</strong><small>" + A.money(p.money) + " نقدًا</small></div>" +
            '<div class="mg-cube-mini">' + (Array.isArray(st.dice) ? A.dieHTML(st.dice[0], "is-mini") + A.dieHTML(st.dice[1], "is-mini") : "") + "</div>" +
          "</div>" +
          '<button type="button" class="mg-btn primary big" data-act="toss">' + A.iconSVG("dice") + "<span>ارمِ النرد</span></button>" +
          '<button type="button" class="mg-btn manage big" data-act="portfolio">' + A.iconSVG("build") + "<span>إدارة البناء والرهن</span></button>" +
          '<p class="mg-hint">الزهر المزدوج يمنحك رمية إضافية، وثلاثة أزواج ترسلك إلى السجن.</p>' +
        "</div>"
      );
    }
    return (
      '<div class="mg-turn">' +
        '<span class="mg-kicker">انتهى تحريكك</span>' +
        '<div class="mg-turn-head"><div><strong>' + esc(p.name) + "</strong><small>" + A.money(p.money) + " نقدًا</small></div>" +
          '<div class="mg-cube-mini">' + (Array.isArray(st.dice) ? A.dieHTML(st.dice[0], "is-mini") + A.dieHTML(st.dice[1], "is-mini") : "") + "</div>" +
        "</div>" +
        '<button type="button" class="mg-btn primary big" data-act="end">' + A.iconSVG("check") + "<span>إنهاء الدور</span></button>" +
        '<button type="button" class="mg-btn manage big" data-act="portfolio">' + A.iconSVG("build") + "<span>إدارة البناء والرهن</span></button>" +
        '<p class="mg-hint">اختر عقارًا من اللوحة أو من المحفظة لفتح بطاقته في وسط اللوحة.</p>' +
      "</div>"
    );
  }

  function jailHTML(st, p) {
    return (
      '<div class="mg-turn mg-jail">' +
        '<span class="mg-kicker">السجن · محاولة ' + (p.jailTurns + 1) + ' من 3</span>' +
        '<div class="mg-turn-head"><div><strong>أنت في السجن</strong><small>اقبض زهرًا مزدوجًا للخروج، أو ادفع الكفالة.</small></div></div>' +
        '<div class="mg-btn-row">' +
          '<button type="button" class="mg-btn primary" data-act="toss">ارمِ النرد</button>' +
          '<button type="button" class="mg-btn" data-act="jailPay">ادفع ' + A.money(E.jailFine()) + "</button>" +
          (p.jailCards > 0 ? '<button type="button" class="mg-btn good" data-act="jailCard">بطاقة خروج (' + p.jailCards + ")</button>" : "") +
        "</div>" +
        '<p class="mg-hint">بعد المحاولة الثالثة الفاشلة تُدفع الكفالة تلقائيًا وتتحرك.</p>' +
      "</div>"
    );
  }

  function waitingHTML(st, text) {
    const p = E.cur();
    const dice = Array.isArray(st.dice)
      ? A.dieHTML(st.dice[0], "is-mini") + A.dieHTML(st.dice[1], "is-mini")
      : "";
    return (
      '<div class="mg-wait">' +
        '<span class="mg-wait-dot" style="--p:' + (p ? p.color : "#e1b45c") + '"></span>' +
        '<div><span class="mg-kicker">اللعبة مستمرة</span><strong>' + esc(text) + "</strong>" +
          '<small>' + esc((p ? playerStatus(p, st) : "") + (p ? " · " + A.money(p.money) : "")) + "</small></div>" +
        '<span class="mg-wait-cubes">' + dice + "</span>" +
      "</div>"
    );
  }

  function buyHTML(st) {
    const idx = st.pendingBuy;
    const space = idx != null ? SPACES[idx] : null;
    const p = E.cur();
    if (!space || !p) return "";
    const mine = isMyTurn(st);
    return (
      '<div class="mg-buy mg-buy-dock">' +
        '<span class="mg-kicker">فرصة شراء · ' + esc(groupLabel(space)) + '</span>' +
        '<div class="mg-buy-head"><div><strong>' + esc(space.name) + '</strong><small dir="ltr">' + esc(space.en) + "</small></div>" +
          '<span class="mg-price-tag" dir="ltr">' + A.money(space.price) + "</span></div>" +
        '<p class="mg-hint">' +
          (mine
            ? "بطاقة العقار مفتوحة في وسط اللوحة: اشترِ الآن أو ابدأ المزاد من هناك."
            : "بانتظار قرار " + esc(p.name) + " على بطاقة العقار في وسط اللوحة.") +
        "</p>" +
        '<div class="mg-buy-pulse" aria-hidden="true">' + avatarHTML(p, "mg-buy-avatar") + "<span>" + esc(space.short || space.name) + "</span></div>" +
      "</div>"
    );
  }

  function groupLabel(space) {
    if (!space) return "";
    if (space.group && GROUP_NAMES[space.group]) return GROUP_NAMES[space.group];
    if (space.type === "rail") return "سكك حديدية";
    if (space.type === "utility") return "مرافق";
    return space.type === "prop" ? "عقار" : "";
  }

  function taxHTML(st) {
    const info = st.taxChoice;
    if (!info) return waitingHTML(st, "جارٍ حساب الضريبة…");
    const mine = isMyTurn(st);
    return (
      '<div class="mg-tax">' +
        '<span class="mg-kicker">' + esc(info.name) + '</span>' +
        '<strong>اختر طريقة الدفع</strong>' +
        '<div class="mg-choice-grid">' +
          '<button type="button" class="mg-choice" data-act="taxFlat"' + (mine ? "" : " disabled") + '><b>' + A.money(info.flat) + "</b><small>مبلغ ثابت</small></button>" +
          '<button type="button" class="mg-choice" data-act="taxPercent"' + (mine ? "" : " disabled") + '><b>' + A.money(info.percentValue) + "</b><small>" + info.percent + "% من صافي الثروة</small></button>" +
        "</div>" +
        (mine ? '<p class="mg-hint">تُحسب النسبة من النقد وقيمة العقارات والمباني.</p>' : '<p class="mg-hint">بانتظار ' + esc(E.cur().name) + ".</p>") +
      "</div>"
    );
  }

  function chanceOfferHTML(st) {
    const mine = isMyTurn(st);
    return (
      '<div class="mg-offer">' +
        '<span class="mg-kicker">قاعدة انطلق والحركة</span>' +
        '<strong>بطاقة فرصة</strong>' +
        '<p>يمكنك سحب بطاقة كالمعتاد أو تخطي السحب والاحتفاظ بالحركة.</p>' +
        '<div class="mg-btn-row"><button type="button" class="mg-btn primary" data-act="chanceDraw"' + (mine ? "" : " disabled") + ">اسحب</button>" +
        '<button type="button" class="mg-btn" data-act="chanceSkip"' + (mine ? "" : " disabled") + ">تخطَّ</button></div>" +
      "</div>"
    );
  }

  function goChoiceHTML(st) {
    const mine = isMyTurn(st);
    return (
      '<div class="mg-offer">' +
        '<span class="mg-kicker">قاعدة انطلق والحركة</span>' +
        '<strong>هبطت على نقطة البداية</strong>' +
        '<p>اقبض <b>400</b> نقدًا، أو انتقل إلى أي مربع على اللوحة دون قبض.</p>' +
        '<div class="mg-choice-grid">' +
          '<button type="button" class="mg-choice" data-act="goCollect"' + (mine ? "" : " disabled") + '><b>400</b><small>نقد فوري</small></button>' +
          '<button type="button" class="mg-choice" data-act="goChoose"' + (mine ? "" : " disabled") + "><b>انتقال</b><small>اختر أي مربع</small></button>" +
        "</div>" +
      "</div>"
    );
  }

  function goMoveHTML(st) {
    const mine = isMyTurn(st);
    return (
      '<div class="mg-offer">' +
        '<span class="mg-kicker">قاعدة انطلق والحركة</span>' +
        '<strong>اختر وجهتك</strong>' +
        '<label class="mg-field"><span>المربع</span><select id="mgGoSelect"' + (mine ? "" : " disabled") + ">" +
          SPACES.map((space, idx) => '<option value="' + idx + '">' + idx + " · " + esc(space.name) + "</option>").join("") +
        "</select></label>" +
        '<div class="mg-btn-row"><button type="button" class="mg-btn primary" data-act="goSelected"' + (mine ? "" : " disabled") + ">انتقل</button></div>" +
        '<p class="mg-hint">يمكنك أيضًا الضغط على أي مربع في اللوحة.</p>' +
      "</div>"
    );
  }

  function auctionHTML(st) {
    const a = st.auction;
    const space = SPACES[a.idx];
    const high = a.high || 0;
    const highPlayer = a.highSeat != null ? st.players[a.highSeat] : null;
    const awaiting = a.awaiting != null ? st.players[a.awaiting] : null;
    const canBid = a.awaiting != null && canClientBid(a.awaiting);
    const bidder = awaiting || highPlayer;
    const minimum = high + 10;
    const max = bidder ? bidder.money : 0;
    const order = (a.active || []).map((seat) => {
      const p = st.players[seat];
      return '<span class="mg-auction-seat' + (seat === a.highSeat ? " is-high" : "") + (seat === a.awaiting ? " is-turn" : "") +
        '" style="--p:' + p.color + '">' + esc(p.name) + "</span>";
    }).join("");
    return (
      '<div class="mg-auction">' +
        '<span class="mg-kicker">مزاد عام</span>' +
        '<div class="mg-auction-head"><div><strong>' + esc(space.name) + '</strong><small dir="ltr">' + esc(space.en) + "</small></div>" +
          '<span class="mg-price-tag">' + A.money(high) + "</span></div>" +
        '<div class="mg-auction-stats"><span>أعلى مزايدة <b>' + A.money(high) + "</b></span>" +
          '<span>المتصدر <b>' + esc(highPlayer ? highPlayer.name : "لا أحد") + "</b></span></div>" +
        '<div class="mg-auction-list">' + order + "</div>" +
        (canBid
          ? '<div class="mg-bid-box"><label class="mg-field"><span>مزايدتك (الحد الأدنى ' + A.money(minimum) + ")</span>" +
              '<input id="mgBidAmount" type="number" inputmode="numeric" min="' + minimum + '" max="' + max + '" step="10" value="' + Math.min(max, minimum) + '"></label>' +
              '<div class="mg-btn-row"><button type="button" class="mg-btn primary" data-act="auctionBid"' + (max < minimum ? " disabled" : "") + ">زايد</button>" +
              '<button type="button" class="mg-btn" data-act="auctionPass">انسحاب</button></div></div>'
          : '<p class="mg-hint">بانتظار ' + esc(awaiting ? awaiting.name : "المزايد التالي") + " — الأعلى الحالي " + A.money(high) + ".</p>") +
        '<p class="mg-hint">يزيد كل مزايدة 10 على الأقل. آخر متبقٍ يفوز حتى لو لم يزايد.</p>' +
      "</div>"
    );
  }

  function overHTML(st) {
    const winner = st.winner != null ? st.players[st.winner] : null;
    const standings = st.players.slice().sort((a, b) =>
      Number(a.bankrupt) - Number(b.bankrupt) || E.netWorth(b) - E.netWorth(a));
    return (
      '<div class="mg-over">' +
        '<span class="mg-kicker">انتهت اللعبة</span>' +
        '<strong>' + (winner ? "الفائز: " + esc(winner.name) : "انتهت المباراة") + "</strong>" +
        '<p>' + esc(st.overReason || "آخر لاعب صامد يفوز.") + "</p>" +
        '<ol class="mg-standings">' + standings.map((p) =>
          '<li><span class="mg-seat-dot" style="--p:' + p.color + '"></span><b>' + esc(p.name) + "</b><span dir=\"ltr\">" + A.money(E.netWorth(p)) + "</span><small>" + (p.bankrupt ? "مفلس" : (p === winner ? "فائز" : "")) + "</small></li>").join("") + "</ol>" +
        '<div class="mg-btn-row"><button type="button" class="mg-btn primary" data-act="newGame">لعبة جديدة</button></div>' +
      "</div>"
    );
  }

  /* ------------------------------ drawer ------------------------------ */

  function renderDrawer(focus) {
    if (!drawerHost || !drawerState) return;
    let title = "";
    let kicker = "";
    let body = "";
    if (drawerState.kind === "deed") {
      kicker = "سند ملكية";
      const space = SPACES[drawerState.idx];
      title = space ? space.name : "تفاصيل";
      body = deedDrawerHTML(drawerState.idx);
    } else if (drawerState.kind === "portfolio") {
      kicker = "المحفظة";
      const p = E.state.players[drawerState.seat];
      title = p ? p.name : "العقارات";
      body = portfolioDrawerHTML(drawerState.seat);
    } else if (drawerState.kind === "trade") {
      kicker = "تبادل";
      title = "عرض تبادل";
      body = tradeDrawerHTML();
    } else if (drawerState.kind === "bid") {
      kicker = "مزاد";
      title = "مزايدة مطلوبة";
      body = bidDrawerHTML();
    }
    drawerHost.hidden = false;
    if (scene) scene.classList.add("has-drawer");
    drawerHost.innerHTML =
      '<div class="mg-drawer-head"><div><span class="mg-kicker">' + esc(kicker) + "</span><h3>" + esc(title) + "</h3></div>" +
        '<button type="button" class="mg-x" data-act="closeDrawer" aria-label="إغلاق">✕</button></div>' +
      '<div class="mg-drawer-body">' + body + "</div>";
    if (focus) {
      const close = drawerHost.querySelector('[data-act="closeDrawer"]');
      if (close) close.focus({ preventScroll: true });
    }
  }

  function openDrawer(next, focus) {
    if (!canReplaceDrawer()) return false;
    if (drawerState && drawerState.kind === "trade" && drawerState.mode === "decide") return false;
    drawerState = next;
    renderDrawer(focus !== false);
    return true;
  }

  function closeDrawer() {
    if (!drawerState) return;
    const state = drawerState;
    drawerState = null;
    if (scene) scene.classList.remove("has-drawer");
    if (drawerHost) {
      drawerHost.hidden = true;
      drawerHost.innerHTML = "";
    }
    if (state.kind === "bid" && typeof state.resolve === "function") {
      state.resolve(0);
    } else if (state.kind === "trade" && state.mode === "decide" && typeof state.resolve === "function") {
      state.resolve(false);
    }
  }

  function resolveDrawer(value) {
    if (!drawerState) return;
    const state = drawerState;
    drawerState = null;
    if (scene) scene.classList.remove("has-drawer");
    if (drawerHost) {
      drawerHost.hidden = true;
      drawerHost.innerHTML = "";
    }
    if (state.kind === "bid" && typeof state.resolve === "function") state.resolve(value ? Number(value) || 0 : 0);
    else if (state.kind === "trade" && state.mode === "decide" && typeof state.resolve === "function") state.resolve(!!value);
  }

  function canReplaceDrawer() {
    if (!drawerState) return true;
    if (drawerState.kind === "bid") return false;
    if (drawerState.kind === "trade" && (drawerState.mode === "decide" || drawerState.mode === "waiting")) return false;
    return true;
  }

  function deedDrawerHTML(idx) {
    const st = E.state;
    const space = SPACES[idx];
    if (!space) return "";
    if (!OWN_TYPES[space.type]) return specialDrawerHTML(space, idx);
    const rec = st.props ? st.props[idx] : null;
    const owner = rec && rec.owner != null ? st.players[rec.owner] : null;
    let actions = "";
    const mine = owner && owner.index === st.current && isMyTurn(st);
    if (!space.price && !space.mortgage) {
      actions = '<button type="button" class="mg-btn ghost" data-act="closeDrawer">إغلاق</button>';
    } else if (st.phase === "buy" && st.pendingBuy === idx && isMyTurn(st)) {
      actions =
        '<button type="button" class="mg-btn primary" data-act="buy"' + (E.cur().money >= space.price ? "" : " disabled") + ">شراء</button>" +
        '<button type="button" class="mg-btn" data-act="skip">رفض · مزاد</button>';
    } else if (mine && rec) {
      const canBuild = space.type === "prop" && E.canBuildOn(owner, idx, false);
      const canSell = space.type === "prop" && rec.houses > 0 && E.canSell(owner, idx);
      actions += '<div class="mg-btn-row">';
      if (space.type === "prop") {
        actions += '<button type="button" class="mg-btn good" data-act="build" data-idx="' + idx + '"' + (canBuild ? "" : " disabled") + ">ابنِ</button>";
        actions += '<button type="button" class="mg-btn" data-act="sell" data-idx="' + idx + '"' + (canSell ? "" : " disabled") + ">بِع مبنى</button>";
      }
      if (rec.mortgaged) {
        actions += '<button type="button" class="mg-btn" data-act="unmortgage" data-idx="' + idx + '"' + (E.canUnmortgage(idx) ? "" : " disabled") + ">فك الرهن</button>";
      } else {
        actions += '<button type="button" class="mg-btn" data-act="mortgage" data-idx="' + idx + '"' + (E.canMortgage(idx) ? "" : " disabled") + ">رهن</button>";
      }
      actions += "</div>";
      actions += '<button type="button" class="mg-btn ghost" data-act="closeDrawer">إغلاق</button>';
    } else {
      actions = '<button type="button" class="mg-btn ghost" data-act="closeDrawer">إغلاق</button>';
    }
    const note = rec && rec.mortgaged
      ? "العقار مرهون: لا يُحصَّل إيجار، ويمكن فك الرهن مقابل 110% من قيمة الرهن."
      : owner
        ? "لا يمكن تبادل عقار عليه مبانٍ. يجب بيع المباني أولًا."
        : "العقار غير مملوك. لا يمكن شراؤه إلا عند الهبوط عليه أو عبر المزاد.";
    return A.deedHTML(space, rec, owner ? owner.name : null, { note: esc(note), actions: actions });
  }

  function specialDrawerHTML(space, idx) {
    const st = E.state;
    const pot = Number(st.pot) || 0;
    const inJail = st.players.filter((p) => p && p.inJail && !p.bankrupt);
    const rows = [];
    let kicker = "خانة خاصة";
    let note = "";
    if (space.type === "go") {
      kicker = "نقطة البداية";
      rows.push(["راتب المرور", A.money(GO_SALARY)]);
      rows.push(["مكافأة الهبوط", A.money(GO_BONUS)]);
      rows.push(["إجمالي الهبوط", A.money(GO_SALARY + GO_BONUS)]);
      note = "كل لاعب يمر بالخانة يأخذ راتب المرور، ومن يهبط عليها يحصل على المكافأة الإضافية.";
    } else if (space.type === "jail") {
      kicker = "السجن / زيارة";
      rows.push(["كفالة الخروج", A.money(JAIL_FINE)]);
      rows.push(["محاولات النرد", "3 أدوار"]);
      rows.push(["بطاقة الخروج", "فرصة أو صندوق المجتمع"]);
      note = inJail.length
        ? "المحتجزون الآن: " + inJail.map((p) => p.name).join("، ") + "."
        : "لا يوجد لاعب محتجز حاليًا. المرور من هنا زيارة فقط.";
    } else if (space.type === "free") {
      kicker = "موقف مجاني";
      rows.push(["المكافأة المتراكمة", A.money(pot)]);
      rows.push(["رصيد البنك الإضافي", st.config.houseFreeParking ? "مفعّل" : "غير مفعّل"]);
      note = st.config.houseFreeParking
        ? "الضرائب والغرامات غير المحصلة تتراكم هنا، ومن يهبط على الخانة يأخذها كاملة."
        : "خانة استراحة آمنة. لا مكافآت إضافية في هذه القواعد.";
    } else if (space.type === "gotojail") {
      kicker = "اذهب إلى السجن";
      rows.push(["الوجهة", "خانة السجن رقم 10"]);
      rows.push(["كفالة الخروج", A.money(JAIL_FINE)]);
      rows.push(["تجاوز الراتب", "لا تمر بخانة البداية"]) ;
      note = "الهبوط هنا ينقل اللاعب مباشرة إلى السجن دون تحصيل راتب المرور.";
    } else if (space.type === "chance") {
      kicker = "بطاقات الفرصة";
      rows.push(["بطاقات متبقية", String((st.decks && st.decks.chance ? st.decks.chance.length : 0))]);
      rows.push(["البطاقات المهملة", String((st.discard && st.discard.chance ? st.discard.chance.length : 0))]);
      rows.push(["نوع البطاقات", "حركة · نقد · خروج من السجن"]);
      note = st.config.houseGo
        ? "قاعدة الفرصة مفعّلة: يمكنك اختيار السحب أو الانتقال إلى خانة حرّة."
        : "اسحب بطاقة فرصة ونفّذ تأثيرها فورًا.";
    } else if (space.type === "chest") {
      kicker = "صندوق المجتمع";
      rows.push(["بطاقات متبقية", String((st.decks && st.decks.chest ? st.decks.chest.length : 0))]);
      rows.push(["البطاقات المهملة", String((st.discard && st.discard.chest ? st.discard.chest.length : 0))]);
      rows.push(["نوع البطاقات", "نقد · رسوم · خروج من السجن"]);
      note = "اسحب بطاقة صندوق المجتمع ونفّذ تأثيرها فورًا.";
    } else if (space.type === "tax") {
      kicker = "ضريبة";
      rows.push(["الضريبة الثابتة", A.money(space.tax || 0)]);
      if (space.percent > 0) rows.push(["أو نسبة من الثروة", space.percent + "%"]);
      note = space.text || "ادفع الضريبة المستحقة للبنك عند الهبوط على الخانة.";
    } else {
      rows.push(["النوع", space.type || "خانة"]);
      note = "خانة خاصة على لوحة مونوبولي.";
    }
    return (
      '<div class="mg-special mg-special-' + esc(space.type || "info") + '">' +
        '<div class="mg-special-art">' + A.iconSVG(space.icon || "info") + "</div>" +
        '<span class="mg-kicker">' + esc(kicker) + "</span>" +
        '<h2 class="mg-special-name">' + esc(space.name) + "</h2>" +
        '<span class="mg-special-en" dir="ltr">' + esc(space.en || "") + "</span>" +
        '<dl class="mg-special-facts">' + rows.map(([label, value]) =>
          "<div><dt>" + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>").join("") + "</dl>" +
        '<p class="mg-special-note">' + esc(note) + "</p>" +
        '<div class="mg-drawer-actions"><button type="button" class="mg-btn ghost" data-act="closeDrawer">إغلاق</button></div>' +
      "</div>"
    );
  }

  function portfolioDrawerHTML(seat) {
    const st = E.state;
    const p = st.players[seat];
    if (!p) return "";
    const own = E.ownedList(p);
    const mine = p.index === st.current && isMyTurn(st);
    const rows = own.map(({ idx, rec, space }) => {
      let status = rec.mortgaged ? "مرهون" : housesLabel(rec.houses);
      let acts = "";
      if (mine && space.type === "prop") {
        const canBuild = E.canBuildOn(p, idx, false);
        const buildLabel = rec.houses === 4 ? "فندق" : "منزل";
        acts += '<button type="button" class="mg-mini build" data-act="build" data-idx="' + idx + '" aria-label="' +
          esc("بناء " + (rec.houses === 4 ? "فندق" : "منزل") + " على " + space.name) + '" title="' +
          esc(canBuild ? "بناء " + (rec.houses === 4 ? "فندق" : "منزل") + " على " + space.name : "لا يمكن البناء الآن") + '"' +
          (canBuild ? "" : " disabled") + ">+ " + buildLabel + "</button>";
        acts += '<button type="button" class="mg-mini sell" data-act="sell" data-idx="' + idx + '" aria-label="' +
          esc("بيع مبنى من " + space.name) + '" title="' + esc(rec.houses > 0 && E.canSell(p, idx) ? "بيع مبنى من " + space.name : "لا يمكن البيع الآن") + '"' +
          (rec.houses > 0 && E.canSell(p, idx) ? "" : " disabled") + ">− بيع</button>";
      }
      if (mine) {
        if (rec.mortgaged) {
          acts += '<button type="button" class="mg-mini unmortgage" data-act="unmortgage" data-idx="' + idx + '" aria-label="' +
            esc("فك رهن " + space.name) + '" title="' + esc(E.canUnmortgage(idx) ? "فك رهن " + space.name : "النقد لا يكفي لفك الرهن") + '"' +
            (E.canUnmortgage(idx) ? "" : " disabled") + ">↺ فك</button>";
        } else {
          acts += '<button type="button" class="mg-mini mortgage" data-act="mortgage" data-idx="' + idx + '" aria-label="' +
            esc("رهن " + space.name) + '" title="' + esc(E.canMortgage(idx) ? "رهن " + space.name : "لا يمكن الرهن الآن") + '"' +
            (E.canMortgage(idx) ? "" : " disabled") + ">⚑ رهن</button>";
        }
      }
      return (
        '<li class="mg-port-row' + (rec.mortgaged ? " is-mortgaged" : "") + '">' +
          '<span class="mg-port-band" style="--band:' + A.groupColor(space.group || space.type) + '"></span>' +
          '<button type="button" class="mg-port-main" data-act="ownCard" data-idx="' + idx + '" title="افتح بطاقة العقار في وسط اللوحة">' +
            '<strong>' + esc(space.name) + '</strong><small dir="ltr">' + esc(space.en || "") + " · " + status + "</small>" +
          "</button>" +
          '<span class="mg-port-value" dir="ltr">' + A.money(rec.mortgaged ? space.mortgage : space.price) + "</span>" +
          (acts ? '<span class="mg-port-acts">' + acts + "</span>" : "") +
        "</li>"
      );
    }).join("");
    const trophies = p.jailCards > 0 ? '<span class="mg-pill">بطاقات خروج <b>' + p.jailCards + "</b></span>" : "";
    const trade = mine && canTradeNow(st)
      ? '<button type="button" class="mg-btn primary" data-act="trade">اقترح تبادلًا</button>'
      : "";
    return (
      '<div class="mg-portfolio">' +
        '<div class="mg-port-summary">' +
          '<span class="mg-seat-dot" style="--p:' + p.color + '"></span>' +
          '<div><strong>' + esc(p.name) + "</strong><small>" + esc(playerStatus(p, st)) + "</small></div>" +
          '<span class="mg-pill">نقد <b dir="ltr">' + A.money(p.money) + "</b></span>" +
          '<span class="mg-pill">ثروة <b dir="ltr">' + A.money(E.netWorth(p)) + "</b></span>" + trophies +
        "</div>" +
        (rows ? '<ul class="mg-port-list">' + rows + "</ul>" : '<p class="mg-empty">لا يملك هذا اللاعب عقارات بعد.</p>') +
        (trade ? '<div class="mg-drawer-actions">' + trade + "</div>" : "") +
      "</div>"
    );
  }

  function tradeDrawerHTML() {
    const st = E.state;
    const from = st.players[drawerState.from];
    const to = drawerState.to != null ? st.players[drawerState.to] : null;
    if (drawerState.mode === "decide") {
      return tradeDecisionHTML(drawerState.payload);
    }
    if (!from || !to) return '<p class="mg-empty">لا يوجد لاعب متاح للتبادل.</p>';
    if (drawerState.mode === "waiting") {
      return tradeSummaryHTML(drawerState.payload) +
        '<div class="mg-drawer-actions"><span class="mg-wait-line"><i class="mg-spinner"></i> بانتظار رد ' + esc(to.name) + "…</span></div>";
    }
    if (drawerState.mode === "result") {
      return tradeSummaryHTML(drawerState.payload) +
        '<div class="mg-drawer-actions"><p class="' + (drawerState.result ? "mg-good-text" : "mg-bad-text") + '">' +
          (drawerState.result ? "تمت الصفقة." : "رُفض العرض أو لم يكتمل.") + "</p>" +
          '<button type="button" class="mg-btn" data-act="closeDrawer">إغلاق</button></div>';
    }

    const targets = st.players.filter((p) => !p.bankrupt && p.index !== from.index);
    const giveProps = propertyChecklist(from, "give");
    const getProps = propertyChecklist(to, "get");
    return (
      '<div class="mg-trade">' +
        '<label class="mg-field"><span>اللاعب الآخر</span><select id="mgTradeTo">' +
          targets.map((p) => '<option value="' + p.index + '"' + (p.index === to.index ? " selected" : "") + ">" + esc(p.name) + "</option>").join("") +
        "</select></label>" +
        '<div class="mg-trade-grid">' +
          '<section class="mg-trade-side"><header><span>أنت تعطي</span><b dir="ltr">' + A.money(from.money) + "</b></header>" +
            '<label class="mg-cash"><span>نقد</span><input id="mgGiveCash" type="number" min="0" max="' + from.money + '" step="10" value="0"></label>' +
            '<label class="mg-cash"><span>بطاقات خروج</span><input id="mgGiveCards" type="number" min="0" max="' + from.jailCards + '" step="1" value="0"></label>' +
            giveProps +
          "</section>" +
          '<section class="mg-trade-side"><header><span>أنت تأخذ</span><b dir="ltr">' + A.money(to.money) + "</b></header>" +
            '<label class="mg-cash"><span>نقد</span><input id="mgGetCash" type="number" min="0" max="' + to.money + '" step="10" value="0"></label>' +
            '<label class="mg-cash"><span>بطاقات خروج</span><input id="mgGetCards" type="number" min="0" max="' + to.jailCards + '" step="1" value="0"></label>' +
            getProps +
          "</section>" +
        "</div>" +
        '<div class="mg-trade-summary" id="mgTradeSummary"></div>' +
        '<div class="mg-drawer-actions"><button type="button" class="mg-btn primary" data-act="tradePropose">أرسل العرض</button>' +
        '<button type="button" class="mg-btn ghost" data-act="closeDrawer">إلغاء</button></div>' +
      "</div>"
    );
  }

  function propertyChecklist(player, side) {
    const own = E.ownedList(player);
    if (!own.length) return '<p class="mg-empty small">لا عقارات.</p>';
    return '<div class="mg-check-list">' + own.map(({ idx, rec, space }) => {
      const blocked = rec.houses > 0;
      return '<label class="mg-check' + (blocked ? " is-disabled" : "") + '">' +
        '<input type="checkbox" data-prop-side="' + side + '" value="' + idx + '"' + (blocked ? " disabled" : "") + ">" +
        '<span class="mg-check-band" style="--band:' + A.groupColor(space.group || space.type) + '"></span>' +
        '<span class="mg-check-name">' + esc(space.short || space.name) + "</span>" +
        '<small dir="ltr">' + (rec.mortgaged ? "M" : rec.houses === 5 ? "H" : rec.houses > 0 ? rec.houses + "h" : space.price) + "</small>" +
      "</label>";
    }).join("") + "</div>";
  }

  function tradeDecisionHTML(payload) {
    const st = E.state;
    const from = st.players[payload.from];
    const to = st.players[payload.to];
    return tradeSummaryHTML(payload) +
      '<div class="mg-drawer-actions"><p class="mg-hint">' + esc(from.name) + " ينتظر قرارك. الصفقة نهائية بعد القبول.</p>" +
      '<button type="button" class="mg-btn primary" data-act="tradeAccept">قبول</button>' +
      '<button type="button" class="mg-btn" data-act="tradeReject">رفض</button></div>';
  }

  function tradeSummaryHTML(payload) {
    const st = E.state;
    const from = st.players[payload.from];
    const to = st.players[payload.to];
    const give = payload.give || {};
    const get = payload.get || {};
    return (
      '<div class="mg-trade-summary is-static">' +
        '<div class="mg-trade-col"><span class="mg-trade-who" style="--p:' + from.color + '">' + esc(from.name) + " يعطي</span>" + bundleHTML(give) + "</div>" +
        '<div class="mg-trade-col"><span class="mg-trade-who" style="--p:' + to.color + '">' + esc(to.name) + " يعطي</span>" + bundleHTML(get) + "</div>" +
      "</div>"
    );
  }

  function bundleHTML(bundle) {
    const parts = [];
    (bundle.props || []).forEach((idx) => {
      const space = SPACES[Number(idx)];
      if (space) parts.push('<li><span class="mg-check-band" style="--band:' + A.groupColor(space.group || space.type) + '"></span>' + esc(space.short || space.name) + "</li>");
    });
    if (Number(bundle.cash) > 0) parts.push("<li>نقد <b>" + A.money(Number(bundle.cash)) + "</b></li>");
    if (Number(bundle.cards) > 0) parts.push("<li>بطاقات خروج <b>" + Number(bundle.cards) + "</b></li>");
    return parts.length ? '<ul class="mg-bundle">' + parts.join("") + "</ul>" : '<p class="mg-empty small">لا شيء</p>';
  }

  function bidDrawerHTML() {
    const info = drawerState.payload || {};
    const highest = Math.max(0, Number(info.highest) || 0);
    const cash = Math.max(0, Number(info.cash) || 0);
    const minimum = highest > 0 ? highest + 10 : 10;
    const canBid = cash >= minimum;
    return (
      '<div class="mg-bid-prompt">' +
        '<p class="mg-hint">دعوة مزايدة على <b>' + esc(info.spaceName || "عقار") + "</b>. نقدك المتاح <b>" + A.money(cash) + "</b>.</p>" +
        '<div class="mg-stat-row"><span>أعلى مزايدة <b>' + A.money(highest) + "</b></span><span>الحد الأدنى <b>" + A.money(minimum) + "</b></span></div>" +
        '<label class="mg-field"><span>مزايدتك</span><input id="mgBidPrompt" type="number" inputmode="numeric" min="' + minimum + '" max="' + cash + '" step="10" value="' + Math.min(cash, minimum) + '"></label>' +
        '<div class="mg-drawer-actions"><button type="button" class="mg-btn primary" data-act="bidPromptSubmit"' + (canBid ? "" : " disabled") + ">زايد</button>" +
        '<button type="button" class="mg-btn" data-act="bidPromptPass">انسحاب</button></div>' +
        '<p class="mg-hint">إذا لم ترد خلال المهلة تُحتسب مزايدتك صفرًا.</p>' +
      "</div>"
    );
  }

  function refreshTradeSummary() {
    const el = drawerHost && drawerHost.querySelector("#mgTradeSummary");
    if (!el || !drawerState || drawerState.kind !== "trade" || drawerState.mode !== "compose") return;
    const bundle = collectTrade();
    const from = E.state.players[drawerState.from];
    const to = E.state.players[drawerState.to];
    if (!from || !to) return;
    const giveValue = E.tradeBundleValue(from, bundle.give);
    const getValue = E.tradeBundleValue(from, bundle.get);
    const targetValue = E.tradeBundleValue(to, bundle.give);
    const targetCost = E.tradeBundleValue(to, bundle.get);
    el.innerHTML =
      '<div class="mg-value-row"><span>قيمة ما تعطيه <b>' + A.money(giveValue) + "</b></span>" +
      '<span>قيمة ما تأخذه <b>' + A.money(getValue) + "</b></span></div>" +
      '<p class="mg-hint">تقدير الخصم: يعطيك ' + A.money(targetCost) + " ويأخذ " + A.money(targetValue) + " (يشمل مكافأة اكتمال المجموعة).</p>";
  }

  function collectTrade() {
    const cash = (id) => {
      const el = drawerHost.querySelector("#" + id);
      return Math.max(0, Math.floor(Number(el && el.value) || 0));
    };
    const cards = (id) => {
      const el = drawerHost.querySelector("#" + id);
      return Math.max(0, Math.floor(Number(el && el.value) || 0));
    };
    const props = (side) => Array.from(drawerHost.querySelectorAll('[data-prop-side="' + side + '"]:checked')).map((el) => Number(el.value)).filter(Number.isInteger);
    return {
      give: { cash: cash("mgGiveCash"), cards: cards("mgGiveCards"), props: props("give") },
      get: { cash: cash("mgGetCash"), cards: cards("mgGetCards"), props: props("get") },
    };
  }

  /* ------------------------------ actions ------------------------------ */

  function onClick(event) {
    const actEl = event.target.closest("[data-act]");
    if (actEl) {
      event.preventDefault();
      doAction(actEl.dataset.act, actEl);
      return;
    }
    const cell = event.target.closest("[data-cell]");
    if (!cell) return;
    const idx = Number(cell.dataset.cell);
    const st = E.state;
    if (!st) return;
    if (drawerState && drawerState.kind === "bid") return;
    if (drawerState && drawerState.kind === "trade" && drawerState.mode === "decide") return;
    if (st.phase === "goMove" && isMyTurn(st)) {
      E.chooseGoSquare(idx);
      return;
    }
    if (st.lastCard || st.phase === "buy") return;
    const space = SPACES[idx];
    const rec = st.props ? st.props[idx] : null;
    if (space && OWN_TYPES[space.type] && rec && rec.owner != null) {
      selectProperty(idx);
      return;
    }
    openDrawer({ kind: "deed", idx: idx }, true);
  }

  function doAction(act, el) {
    const st = E.state;
    if (!st) return;
    const idx = el && el.dataset && el.dataset.idx != null ? Number(el.dataset.idx) : null;
    switch (act) {
      case "toss":
        if (rolling || tokensMoving) break;
        E.onRoll();
        break;
      case "end":
        if (tokensMoving || st.lastCard || st.auction) break;
        if (drawerState && (drawerState.kind === "bid" || (drawerState.kind === "trade" && drawerState.mode === "decide"))) break;
        if (!E.endTurn()) toast("لا يمكن إنهاء الدور الآن.");
        break;
      case "buy":
        if (!E.buyProperty()) toast("لا يمكن تنفيذ الشراء.", "warn");
        break;
      case "skip":
        if (!E.skipBuy()) toast("لا يمكن بدء المزاد الآن.", "warn");
        break;
      case "taxFlat":
        E.chooseTax(false);
        break;
      case "taxPercent":
        E.chooseTax(true);
        break;
      case "chanceDraw":
        E.resolveChanceOffer(true);
        break;
      case "chanceSkip":
        E.resolveChanceOffer(false);
        break;
      case "goCollect":
        E.chooseGo(true);
        break;
      case "goChoose":
        E.chooseGo(false);
        break;
      case "goSelected": {
        const select = document.getElementById("mgGoSelect");
        if (select) E.chooseGoSquare(Number(select.value));
        break;
      }
      case "jailPay":
        if (!E.payJail()) toast("لا يمكن دفع الكفالة الآن.", "warn");
        break;
      case "jailCard":
        if (!E.useJailCard()) toast("لا توجد بطاقة خروج.", "warn");
        break;
      case "auctionBid": {
        const input = document.getElementById("mgBidAmount");
        if (!input) break;
        const amount = Math.max(0, Math.floor(Number(input.value) || 0));
        if (!E.submitAuctionBid(amount)) toast("مزايدة غير صالحة. الحد الأدنى " + A.money(st.auction ? st.auction.high + 10 : 10), "warn");
        break;
      }
      case "auctionPass":
        E.submitAuctionBid(0);
        break;
      case "dismissCard":
        if (!tokensMoving) E.dismissCard();
        break;
      case "deck":
        openDrawer({ kind: "deed", idx: el && el.dataset && el.dataset.deck === "chest" ? 2 : 7 }, true);
        break;
      case "ownCard":
        if (idx != null) selectProperty(idx);
        break;
      case "closeProperty":
        selectedProp = null;
        selectedPropTurn = null;
        render();
        break;
      case "portfolio":
        openPortfolio(Number(el && el.dataset && el.dataset.seat != null ? el.dataset.seat : localOrCurrentSeat()));
        break;
      case "seat":
        openPortfolio(Number(el.dataset.seat));
        break;
      case "trade":
        openTrade();
        break;
      case "deed":
        if (idx != null) openDrawer({ kind: "deed", idx: idx }, true);
        break;
      case "build":
        if (idx != null && !E.buildHouse(idx)) toast("لا يمكن البناء على هذا العقار.", "warn");
        refreshDrawer();
        break;
      case "sell":
        if (idx != null && !E.sellHouse(idx)) toast("لا يمكن بيع مبنى الآن.", "warn");
        refreshDrawer();
        break;
      case "mortgage":
        if (idx != null && !E.mortgage(idx)) toast("لا يمكن رهن هذا العقار.", "warn");
        refreshDrawer();
        break;
      case "unmortgage":
        if (idx != null && !E.unmortgage(idx)) toast("لا يمكن فك الرهن الآن.", "warn");
        refreshDrawer();
        break;
      case "closeDrawer":
        closeDrawer();
        break;
      case "newGame":
        if (apiRef && typeof apiRef.newGame === "function") apiRef.newGame();
        break;
      case "tradePropose":
        proposeTradeFromDrawer();
        break;
      case "tradeAccept":
        finishTradeDecision(true);
        break;
      case "tradeReject":
        finishTradeDecision(false);
        break;
      case "bidPromptSubmit": {
        const input = document.getElementById("mgBidPrompt");
        if (!input) break;
        const amount = Math.max(0, Math.floor(Number(input.value) || 0));
        const info = drawerState && drawerState.payload ? drawerState.payload : {};
        const highest = Math.max(0, Number(info.highest) || 0);
        const minimum = highest > 0 ? highest + 10 : 10;
        const cash = Math.max(0, Number(info.cash) || 0);
        if (amount < minimum || amount > cash) {
          toast("مزايدة غير صالحة. الحد الأدنى " + A.money(minimum) + " والحد الأقصى " + A.money(cash), "warn");
          break;
        }
        settleBid(amount);
        break;
      }
      case "bidPromptPass":
        settleBid(0);
        break;
      default:
        break;
    }
  }

  function settleBid(amount) {
    if (!drawerState || drawerState.kind !== "bid") return;
    const resolve = drawerState.resolve;
    drawerState = null;
    if (drawerHost) {
      drawerHost.hidden = true;
      drawerHost.innerHTML = "";
    }
    if (typeof resolve === "function") resolve(Number(amount) || 0);
  }

  function openPortfolio(seat) {
    const st = E.state;
    if (!st) return;
    let index = Number(seat);
    if (!Number.isInteger(index) || !st.players[index]) index = localOrCurrentSeat();
    if (!Number.isInteger(index) || !st.players[index]) return;
    openDrawer({ kind: "portfolio", seat: index }, true);
  }

  function canTradeNow(st) {
    if (!st || st.over) return false;
    if (!isMyTurn(st)) return false;
    return ["roll", "end", "buy"].indexOf(st.phase) >= 0;
  }

  function openTrade(target) {
    const st = E.state;
    if (!st || !canTradeNow(st)) {
      toast("لا يمكن فتح التبادل الآن.", "warn");
      return;
    }
    if (!canReplaceDrawer()) return;
    const from = st.players[st.current];
    const targets = st.players.filter((p) => !p.bankrupt && p.index !== from.index);
    if (!targets.length) {
      toast("لا يوجد لاعب آخر للتبادل.", "warn");
      return;
    }
    let to = null;
    if (target && typeof target === "object") to = targets.find((p) => p.index === target.index);
    else if (target != null) to = targets.find((p) => p.index === Number(target));
    if (!to) to = targets[0];
    drawerState = { kind: "trade", mode: "compose", from: from.index, to: to.index };
    renderDrawer(true);
    refreshTradeSummary();
  }

  function proposeTradeFromDrawer() {
    if (!drawerState || drawerState.kind !== "trade" || drawerState.mode !== "compose") return;
    const st = E.state;
    const bundle = collectTrade();
    const payload = { from: drawerState.from, to: drawerState.to, give: bundle.give, get: bundle.get };
    if (!payload.give.props.length && !payload.get.props.length && !payload.give.cash && !payload.get.cash && !payload.give.cards && !payload.get.cards) {
      toast("أضف عقارًا أو نقدًا إلى العرض.", "warn");
      return;
    }
    drawerState.mode = "waiting";
    drawerState.payload = payload;
    renderDrawer(false);
    Promise.resolve(E.proposeTrade(payload)).then((ok) => {
      if (!drawerState || drawerState.kind !== "trade") return;
      if (drawerState.mode === "decide") return;
      drawerState.mode = "result";
      drawerState.result = !!ok;
      drawerState.payload = payload;
      renderDrawer(false);
    }).catch(() => {
      if (drawerState && drawerState.kind === "trade" && drawerState.mode !== "decide") {
        drawerState.mode = "result";
        drawerState.result = false;
        renderDrawer(false);
      }
    });
  }

  function tradeResponder(payload) {
    return new Promise((resolve) => {
      if (!mounted) { resolve(false); return; }
      drawerState = { kind: "trade", mode: "decide", payload: payload, resolve: resolve };
      renderDrawer(true);
    });
  }

  function finishTradeDecision(accept) {
    if (!drawerState || drawerState.kind !== "trade" || drawerState.mode !== "decide") return;
    const resolve = drawerState.resolve;
    drawerState.mode = "waiting";
    drawerState.resolve = null;
    renderDrawer(false);
    if (typeof resolve === "function") resolve(!!accept);
  }

  function refreshDrawer() {
    if (!drawerState) return;
    if (drawerState.kind === "deed" || drawerState.kind === "portfolio") {
      renderDrawer(false);
    }
  }

  function onDrawerChange(event) {
    const target = event.target;
    if (!target || !drawerState || drawerState.kind !== "trade") return;
    if (target.id === "mgTradeTo") {
      const next = Number(target.value);
      if (E.state.players[next]) {
        drawerState.to = next;
        renderDrawer(false);
        refreshTradeSummary();
      }
      return;
    }
    if (target.matches("[data-prop-side]") || target.id === "mgGiveCash" || target.id === "mgGetCash" || target.id === "mgGiveCards" || target.id === "mgGetCards") {
      refreshTradeSummary();
    }
  }

  function onDrawerInput(event) {
    const target = event.target;
    if (!target || !drawerState || drawerState.kind !== "trade" || drawerState.mode !== "compose") return;
    if (target.id === "mgGiveCash" || target.id === "mgGetCash" || target.id === "mgGiveCards" || target.id === "mgGetCards") {
      refreshTradeSummary();
    }
  }

  function onDrawerKey(event) {
    if (event.key === "Escape" && drawerState) {
      event.preventDefault();
      closeDrawer();
    }
  }

  function onKeydown(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && drawerState) {
      event.preventDefault();
      closeDrawer();
      return;
    }
    if (event.key !== " " && event.key !== "Enter") return;
    const target = event.target;
    if (target && target.closest && target.closest("input, select, textarea, button, a, [contenteditable]")) return;
    const st = E.state;
    if (!st || st.over || drawerState) return;
    if (st.phase === "roll" && isMyTurn(st) && !E.cur().inJail && !rolling && !tokensMoving) {
      event.preventDefault();
      E.onRoll();
    }
  }

  /* ------------------------------ helpers ------------------------------ */

  function isMyTurn(st) {
    if (!st || st.over) return false;
    const p = st.players[st.current];
    if (!p || p.bankrupt || AI.isCpu(p)) return false;
    return isLocalSeat(p.index);
  }

  function isLocalSeat(index) {
    const n = apiRef && apiRef.net;
    if (!n || !n.enabled) return true;
    const seat = Number(n.seat);
    return Number.isInteger(seat) && seat >= 0 && seat === index;
  }

  function localOrCurrentSeat() {
    const n = apiRef && apiRef.net;
    if (n && n.enabled) {
      const seat = Number(n.seat);
      if (Number.isInteger(seat) && seat >= 0) return seat;
    }
    return E.state ? E.state.current : 0;
  }

  function canClientBid(seat) {
    const n = apiRef && apiRef.net;
    if (!n || !n.enabled) return true;
    const local = Number(n.seat);
    return Number.isInteger(local) && local === seat;
  }

  function toast(message, tone) {
    if (apiRef && typeof apiRef.toast === "function") apiRef.toast(message, tone || "");
    else if (BG.toast) BG.toast(message, tone || "");
  }

  function captureTokenState() {
    const positions = new Map();
    lastTokenPositions.forEach((pos, idx) => positions.set(idx, pos));
    return { positions: positions };
  }

  function cellAnchor(idx) {
    if (!boardEl) return null;
    const cell = boardEl.querySelector('[data-cell="' + idx + '"]');
    if (!cell) return null;
    const br = boardEl.getBoundingClientRect();
    const r = cell.getBoundingClientRect();
    const x = r.left - br.left - (boardEl.clientLeft || 0);
    const y = r.top - br.top - (boardEl.clientTop || 0);
    let ax = r.width / 2;
    let ay = r.height / 2;
    if (cell.classList.contains("mg-cell-bottom")) ay = r.height * 0.8;
    else if (cell.classList.contains("mg-cell-top")) ay = r.height * 0.2;
    if (cell.classList.contains("mg-cell-left")) ax = r.width * 0.2;
    else if (cell.classList.contains("mg-cell-right")) ax = r.width * 0.8;
    return { x: x + ax, y: y + ay };
  }

  function movePath(from, to, dir) {
    const path = [from];
    if (from === to) return path;
    if (dir === 0) {
      path.push(to);
      return path;
    }
    let cur = from;
    let guard = 0;
    while (cur !== to && guard++ < DIR_SIZE) {
      cur = (cur + dir + DIR_SIZE) % DIR_SIZE;
      path.push(cur);
    }
    if (path[path.length - 1] !== to) path.push(to);
    return path;
  }

  function animateCardDraw(card) {
    if (!mounted || !boardEl || !card) return;
    const deckKey = card.deck === "chest" ? "chest" : "chance";
    const deckEl = boardEl.querySelector('[data-deckstack="' + deckKey + '"]');
    const cardEl = boardEl.querySelector(".mg-board-card.is-draw-card .mg-draw-card");
    if (!deckEl || !cardEl) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const deckRect = deckEl.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const boardRect = boardEl.getBoundingClientRect();
    if (deckRect.width < 2 || cardRect.width < 2) return;
    const start = {
      x: deckRect.left + deckRect.width / 2 - boardRect.left,
      y: deckRect.top + deckRect.height / 2 - boardRect.top,
    };
    const end = {
      x: cardRect.left + cardRect.width / 2 - boardRect.left,
      y: cardRect.top + cardRect.height / 2 - boardRect.top,
    };
    const serial = ++cardFlightSerial;
    cardEl.classList.add("is-incoming");
    const clone = document.createElement("div");
    clone.className = "mg-card-flight deck-" + deckKey;
    clone.setAttribute("aria-hidden", "true");
    clone.style.left = start.x + "px";
    clone.style.top = start.y + "px";
    clone.innerHTML =
      '<span class="mg-card-flight-stack"></span>' +
      '<span class="mg-card-flight-mark">' + A.iconSVG(deckKey === "chest" ? "chest" : "chance") + "</span>" +
      '<span class="mg-card-flight-name">' + (deckKey === "chest" ? "صندوق المجتمع" : "فرصة") + "</span>";
    boardEl.appendChild(clone);
    const duration = 520;
    const startedAt = performance.now();
    let settled = false;
    let ticker = 0;
    let safety = 0;
    const cleanup = () => {
      if (settled) return;
      settled = true;
      if (ticker) clearInterval(ticker);
      if (safety) clearTimeout(safety);
      ticker = 0;
      safety = 0;
      if (clone.parentNode) clone.parentNode.removeChild(clone);
      if (serial === cardFlightSerial && cardEl.isConnected) {
        cardEl.classList.remove("is-incoming");
        cardEl.classList.add("is-arrived");
      }
    };
    const frame = () => {
      if (!mounted || !clone.parentNode) {
        cleanup();
        return;
      }
      const t = Math.max(0, Math.min(1, (performance.now() - startedAt) / duration));
      const eased = 1 - Math.pow(1 - t, 3);
      const x = start.x + (end.x - start.x) * eased;
      const y = start.y + (end.y - start.y) * eased - Math.sin(eased * Math.PI) * 18;
      const scale = 0.66 + 0.34 * eased;
      const rotate = -10 * (1 - eased);
      clone.style.transform =
        "translate(-50%,-50%) translate(" + (x - start.x).toFixed(2) + "px," + (y - start.y).toFixed(2) + "px) rotate(" +
        rotate.toFixed(2) + "deg) scale(" + scale.toFixed(3) + ")";
      if (t >= 1) cleanup();
    };
    ticker = setInterval(frame, 16);
    safety = setTimeout(() => {
      if (settled) return;
      cleanup();
    }, duration + 650);
  }

  function animateTokenMoves(moves, lastMove, done) {
    const finish = () => {
      tokensMoving = false;
      if (scene) scene.classList.remove("is-tokens-moving");
      if (typeof done === "function") done();
    };
    if (!mounted || !boardEl || !moves || !moves.length) {
      finish();
      return;
    }
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    const serial = ++tokenMoveSerial;
    tokensMoving = true;
    const jobs = moves.map((move) => new Promise((resolve) => {
      const dest = boardEl.querySelector('[data-token-player="' + move.index + '"]');
      if (!dest || typeof dest.animate !== "function") {
        resolve();
        return;
      }
      const info = lastMove && lastMove.player === move.index && lastMove.from === move.from && lastMove.to === move.to ? lastMove : null;
      /* Go-to-Jail overwrites lastMove.from with the landing square, while the
         render only knows the pre-roll square. Treat every jail move as the
         intended teleport arc instead of walking the token backwards. */
      const jail = !!(lastMove && lastMove.kind === "jail" && lastMove.player === move.index);
      const dir = info ? info.dir : (jail ? 0 : (move.from < move.to ? 1 : -1));
      const path = movePath(move.from, move.to, dir);
      const points = path.map(cellAnchor).filter(Boolean);
      if (points.length < 2) {
        resolve();
        return;
      }
      const start = points[0];
      const end = points[points.length - 1];
      const clone = dest.cloneNode(true);
      clone.classList.add("mg-token-flying");
      clone.classList.remove("is-current", "is-arrived");
      clone.removeAttribute("data-token-player");
      clone.removeAttribute("title");
      clone.setAttribute("aria-hidden", "true");
      clone.style.left = start.x + "px";
      clone.style.top = start.y + "px";
      clone.style.transform = "translate(-50%,-50%) translate(0px,0px) scale(1)";
      boardEl.appendChild(clone);
      dest.style.visibility = "hidden";

      const boardSize = boardEl.getBoundingClientRect().width || 640;
      const hopHeight = Math.max(5, boardSize * 0.016);
      const segments = Math.max(1, points.length - 1);
      const duration = dir === 0 ? 480 : Math.max(320, segments * 130 + 120);
      const startedAt = performance.now();
      let settled = false;
      let ticker = 0;
      let safety = 0;

      const place = (x, y, scale) => {
        clone.style.transform =
          "translate(-50%,-50%) translate(" +
          (x - start.x).toFixed(2) + "px," + (y - start.y).toFixed(2) + "px) scale(" + scale.toFixed(3) + ")";
      };

      const cleanup = (arrived) => {
        if (settled) return;
        settled = true;
        if (ticker) clearInterval(ticker);
        ticker = 0;
        if (safety) clearTimeout(safety);
        safety = 0;
        if (clone.parentNode) clone.parentNode.removeChild(clone);
        if (dest.parentNode) {
          dest.style.visibility = "";
          if (arrived) {
            dest.classList.add("is-arrived");
            setTimeout(() => { if (dest.parentNode) dest.classList.remove("is-arrived"); }, 520);
          }
        }
        resolve();
      };

      const frame = () => {
        if (settled) return;
        if (!mounted || !clone.parentNode) {
          cleanup(false);
          return;
        }
        const t = Math.max(0, Math.min(1, (performance.now() - startedAt) / duration));
        let x;
        let y;
        let scale = 1;
        if (dir === 0) {
          const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const arc = Math.sin(eased * Math.PI);
          x = start.x + (end.x - start.x) * eased;
          y = start.y + (end.y - start.y) * eased - arc * Math.max(26, boardSize * 0.055);
          scale = 1 + arc * 0.16;
        } else {
          const at = t * segments;
          const i = Math.min(segments - 1, Math.floor(at));
          const local = Math.max(0, Math.min(1, at - i));
          const from = points[i];
          const to = points[i + 1];
          const arc = Math.sin(local * Math.PI);
          x = from.x + (to.x - from.x) * local;
          y = from.y + (to.y - from.y) * local - arc * hopHeight;
          scale = 1 + arc * 0.14;
        }
        place(x, y, scale);
        if (t >= 1) cleanup(serial === tokenMoveSerial);
      };

      ticker = setInterval(frame, 16);
      safety = setTimeout(() => {
        if (settled) return;
        place(end.x, end.y, 1);
        cleanup(serial === tokenMoveSerial);
      }, duration + 700);
    }));
    Promise.all(jobs).then(() => {
      if (serial === tokenMoveSerial) finish();
    });
  }

  function animateRoll(pair, done) {
    const apply = typeof done === "function" ? done : function () {};
    if (!mounted || !pair) {
      apply();
      return;
    }
    if (rolling) return;
    rolling = true;
    if (scene) scene.classList.add("is-rolling");
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      rolling = false;
      cancelTumble = null;
      if (rollTimer) clearTimeout(rollTimer);
      rollTimer = 0;
      if (scene) scene.classList.remove("is-rolling");
      apply();
    };
    if (FX && typeof FX.sound === "function") {
      try { FX.sound("dice"); } catch (err) { /* sound is optional */ }
    }
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (FX && typeof FX.tumble === "function" && !reduced) {
      try {
        const cancel = FX.tumble(boardEl || rootRef, [pair.d1, pair.d2], finish, { hold: 520 });
        if (!settled) {
          cancelTumble = cancel;
          rollTimer = setTimeout(finish, 5000);
        }
      } catch (err) {
        finish();
      }
    } else {
      finish();
    }
  }

  window.addEventListener("keydown", onKeydown);

  window.MonoView = {
    mount,
    destroy,
    render,
    animateRoll,
    resetTokens() { lastTokenPositions = new Map(); },
    openTrade,
    promptBid(payload) {
      const info = payload || {};
      if (!mounted || !rootRef) return Promise.resolve(0);
      if (!canReplaceDrawer()) closeDrawer();
      return new Promise((resolve) => {
        drawerState = { kind: "bid", payload: info, resolve: resolve };
        renderDrawer(true);
      });
    },
    promptTrade: tradeResponder,
    openDeed(idx) { openDrawer({ kind: "deed", idx: Number(idx) }, true); },
    openPortfolio,
    close: closeDrawer,
    get drawer() { return drawerState; },
  };
})();
