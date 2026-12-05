/* ==========================================================================
   ألعاب الطاولة — واجهة المكتبة وتشغيل الألعاب
   ========================================================================== */
(function () {
  "use strict";

  const BG = window.BG;
  const U = BG.util;

  const els = {};
  let currentGame = null;
  let instance = null;
  let lastSetup = null;
  let currentApi = null;
  let currentNet = null;
  let gameMount = null;
  let currentOptions = null;
  let gameOverHandle = null;
  let saveTimer = null;
  let lastFatal = 0;
  let stopPieceObserver = null;
  let fsScrollY = 0;
  let fsReturnFocus = null;
  let fsLayoutFrame = 0;
  let fsHudObserver = null;
  let fsWakeLock = null;

  const EMBLEMS = {
    monopoly: "g-monopoly",
    catan: "g-catan",
    "ticket-to-ride": "g-ttr",
    carcassonne: "g-carcassonne",
    risk: "g-risk",
    scrabble: "g-scrabble",
    cluedo: "g-cluedo",
    uno: "g-uno",
    "love-letter": "g-cards",
    splendor: "g-cards",
    pandemic: "g-pandemic",
    tavla: "g-tavla",
    waraq: "g-cards",
    kootbositta: "g-cards",
    domino: "g-domino",
    ludo: "g-ludo",
    snakes: "g-snakes",
    checkers: "g-checkers",
    mancala: "g-mancala",
    chess: "i-chess",
    yahtzee: "i-dice",
    rummikub: "g-domino",
    othello: "g-checkers",
    "connect-four": "g-checkers",
    stratego: "g-risk",
    parcheesi: "g-ludo",
    sorry: "g-ludo",
    battleship: "g-risk",
    "seven-wonders": "g-cards",
    azul: "g-carcassonne",
    wingspan: "g-cards",
    dominion: "g-cards",
    "terraforming-mars": "g-pandemic",
    "no-thanks": "g-cards",
    coup: "g-cluedo",
    "for-sale": "g-monopoly",
    skull: "g-cards",
    "king-of-tokyo": "g-risk",
    codenames: "g-scrabble",
    takenoko: "g-carcassonne",
  };

  // ألوان دافئة موحّدة تحفظ هوية كل بطاقة داخل المكتبة الفاخرة.
  const TONES = {
    chess: "#d9bd86",
    monopoly: "#e0b05f",
    catan: "#d9a65a",
    "ticket-to-ride": "#d98a63",
    carcassonne: "#c9a76a",
    risk: "#cf7358",
    scrabble: "#c5a66a",
    cluedo: "#c08a78",
    uno: "#d9695f",
    "love-letter": "#cf7a78",
    splendor: "#c9a45c",
    pandemic: "#c08f63",
    tavla: "#cf9f68",
    waraq: "#cc7e60",
    kootbositta: "#d08a5b",
    domino: "#c3a575",
    ludo: "#d2a15c",
    snakes: "#b49a63",
    checkers: "#bd9270",
    mancala: "#d4a55e",
    yahtzee: "#c98a55",
    rummikub: "#c77c64",
    othello: "#759b7c",
    "connect-four": "#d88355",
    stratego: "#a8755f",
    parcheesi: "#c8895d",
    sorry: "#cf796c",
    battleship: "#7391a8",
    "seven-wonders": "#c8a05f",
    azul: "#5f8ca3",
    wingspan: "#9a8a58",
    dominion: "#b88a58",
    "terraforming-mars": "#c96f4d",
    "no-thanks": "#b98a5c",
    coup: "#a86a63",
    "for-sale": "#c9915e",
    skull: "#8f7b6d",
    "king-of-tokyo": "#c45f52",
    codenames: "#c77c64",
    takenoko: "#6f9b6e",
  };

  function icon(id, cls) {
    return '<svg class="ic' + (cls ? " " + cls : "") + '" aria-hidden="true" focusable="false"><use href="#' + id + '"/></svg>';
  }

  function emblem(game) {
    return icon(EMBLEMS[game.id] || "i-dice");
  }

  // أسماء المقاعد التلقائية لا تُعد اختيارًا شخصيًا، لذا يمكن استبدالها باسم ملف اللاعب.
  function isGenericSeatName(value, index) {
    const text = String(value == null ? "" : value).trim();
    if (!text) return true;
    if (/^(ال)?لاعب\s*\d+$/.test(text)) return true;
    if (/^(ال)?كمبيوتر\s*\d+$/.test(text)) return true;
    return text === "الكمبيوتر " + (index + 1) || text === "اللاعب " + (index + 1);
  }

  function isOnlineGame() {
    return !!(currentNet && BG.online && BG.online.active);
  }

  document.addEventListener("DOMContentLoaded", init);

  function syncProfileChip() {
    if (!els.btnProfile || !BG.playerProfile) return;
    const profile = BG.playerProfile.get();
    const name = BG.playerProfile.displayName(profile);
    els.btnProfile.style.setProperty("--profile-color", profile.color);
    els.btnProfile.setAttribute("aria-label", "ملفي — " + name);
    els.btnProfile.title = "ملفي — " + name;
    const avatar = els.btnProfile.querySelector("[data-profile-chip-avatar]");
    if (avatar) avatar.innerHTML = BG.playerProfile.avatarSVG(profile.avatar);
    const nameNode = els.btnProfile.querySelector("[data-profile-chip-name]");
    if (nameNode) nameNode.textContent = name;
  }

  function init() {
    els.libraryView = document.getElementById("libraryView");
    els.gameView = document.getElementById("gameView");
    els.libraryGrid = document.getElementById("libraryGrid");
    els.stage = document.getElementById("gameStage");
    els.gameTitle = document.getElementById("gameTitle");
    els.gameSub = document.getElementById("gameSub");
    els.gameCrest = document.getElementById("gameCrest");
    els.gameStatus = document.getElementById("gameStatus");
    els.gameTurnBeacon = document.getElementById("gameTurnBeacon");
    els.gameTurnBeaconText = document.getElementById("gameTurnBeaconText");
    els.gameLog = document.getElementById("gameLogList");
    els.gameLogCard = document.getElementById("gameLogCard");
    els.btnRules = document.getElementById("btnGameRules");
    els.btnNew = document.getElementById("btnGameNew");
    els.btnBack = document.getElementById("btnGameBack");
    els.btnSettings = document.getElementById("btnSettings");
    els.btnProfile = document.getElementById("btnProfile");
    els.btnSearch = document.getElementById("btnSearch");
    els.btnFullscreen = document.getElementById("btnGameFullscreen");
    els.btnExitFullscreen = document.getElementById("btnExitFullscreen");
    els.fsHud = document.getElementById("fsHud");
    els.fsHudCrest = document.getElementById("fsHudCrest");
    els.fsHudTitle = document.getElementById("fsHudTitle");
    els.fsHudStatus = document.getElementById("fsHudStatus");
    els.heroBrowse = document.getElementById("heroBrowse");
    els.heroRandom = document.getElementById("heroRandom");

    const skipToContent = document.getElementById("skipToContent");
    if (skipToContent) {
      skipToContent.addEventListener("click", () => {
        const main = document.getElementById("mainContent");
        if (!main) return;
        main.focus({ preventScroll: true });
        const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        main.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      });
    }

    renderLibrary();
    bindLibraryFilters();

    if (els.heroBrowse) {
      els.heroBrowse.addEventListener("click", () => {
        const head = document.getElementById("libraryHead");
        if (head && head.scrollIntoView) head.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
    if (els.heroRandom) {
      els.heroRandom.addEventListener("click", () => {
        if (!BG.games.length) return;
        const game = BG.games[Math.floor(Math.random() * BG.games.length)];
        openGame(game);
      });
    }
    if (els.btnSearch) els.btnSearch.addEventListener("click", openLibrarySearch);
    document.addEventListener("keydown", (event) => {
      const key = String(event.key || "").toLowerCase();
      const withModifier = event.ctrlKey || event.metaKey;
      if (!withModifier && key !== "/") return;
      if (withModifier && key !== "k") return;
      if (event.defaultPrevented || event.altKey) return;
      const target = event.target;
      const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      openLibrarySearch();
    });

    els.btnRules.addEventListener("click", () => { if (currentGame) BG.openRules(currentGame, currentOptions); });
    if (els.btnFullscreen) els.btnFullscreen.addEventListener("click", toggleGameFullscreen);
    if (els.btnExitFullscreen) els.btnExitFullscreen.addEventListener("click", () => exitGameFullscreen());
    bindFullscreenEvents();
    els.btnNew.addEventListener("click", () => {
      if (!currentGame) return;
      if (isOnlineGame()) {
        BG.online.returnToLobby();
        return;
      }
      openSetup(currentGame, lastSetup);
    });
    els.btnBack.addEventListener("click", () => goLibrary());
    if (els.btnSettings) els.btnSettings.addEventListener("click", () => BG.openFxSettings());
    if (els.btnProfile) els.btnProfile.addEventListener("click", () => BG.openFxSettings("profile"));
    document.addEventListener("bgprofilechange", (event) => {
      syncProfileChip();
      const detail = event.detail || {};
      const previousName = BG.playerProfile.cleanName(detail.previous && detail.previous.name);
      const nextName = BG.playerProfile.cleanName(detail.name);
      if (previousName && nextName && previousName !== nextName) {
        const saved = BG.store.get("playerNames", []);
        if (Array.isArray(saved) && saved.some((name) => String(name == null ? "" : name).trim() === previousName)) {
          BG.store.set("playerNames", saved.map((name) => (String(name == null ? "" : name).trim() === previousName ? nextName : name)));
        }
        if (lastSetup && Array.isArray(lastSetup.names)) {
          lastSetup.names = lastSetup.names.map((name) => (String(name == null ? "" : name).trim() === previousName ? nextName : name));
        }
      }
      if (!currentApi || !Array.isArray(currentApi.players)) return;
      const index = currentApi.net && currentApi.net.enabled
        ? Number(currentApi.net.seat)
        : currentApi.players.findIndex((player) => !player.isCpu);
      if (Number.isInteger(index) && index >= 0) updatePlayerProfile(index, detail);
    });
    document.addEventListener("bgprefschange", () => {
      if (!isOnlineGame() || !instance) return;
      if (typeof instance.netResume !== "function") return;
      try { instance.netResume(); } catch (err) { console.warn(err); }
    });

    installErrorHandling();
    syncProfileChip();
    window.addEventListener("pagehide", () => saveProgress());
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") saveProgress();
    });
    window.addEventListener("hashchange", routeFromHash);
    routeFromHash();
  }

  /* ------------------------------ الأخطاء والاتصال ------------------------------ */

  function installErrorHandling() {
    window.addEventListener("error", (event) => {
      reportFatal(event && event.message ? event.message : "خطأ غير معروف");
    });
    window.addEventListener("unhandledrejection", (event) => {
      const reason = event && event.reason;
      reportFatal(reason && reason.message ? reason.message : String(reason || "وعد مرفوض"));
    });

    const sync = () => {
      const offline = navigator.onLine === false;
      document.body.classList.toggle("is-offline", offline);
      if (offline) BG.toast("انقطع الاتصال بالإنترنت — اللعب المحلي يعمل كما هو.", "warn");
    };
    window.addEventListener("offline", sync);
    window.addEventListener("online", () => {
      sync();
      BG.toast("عاد الاتصال بالإنترنت.", "good");
    });
    sync();
  }

  function reportFatal(message) {
    const now = Date.now();
    console.error("[bg]", message);
    if (now - lastFatal < 4000) return;
    lastFatal = now;
    BG.toast("حدث خطأ غير متوقع، لكن بقية الألعاب تعمل. جرّب «لعبة جديدة» إن لزم.", "warn");
    if (currentApi) {
      try { appendLog("⚠️ " + U.escape(String(message).slice(0, 180)), "warn"); } catch (err) { /* ignore */ }
    }
  }

  /* ------------------------------ المكتبة ------------------------------ */

  let libraryBuilt = false;
  let sceneObserver = null;
  const LIBRARY_FAVORITES_KEY = "libraryFavorites.v1";
  const LIBRARY_SORT_KEY = "librarySort.v1";
  const storedFavorites = BG.store.get(LIBRARY_FAVORITES_KEY, []);
  const favoriteGameIds = new Set(Array.isArray(storedFavorites)
    ? storedFavorites.filter((id) => typeof id === "string" && BG.byId[id])
    : []);

  /* مشاهد البطاقات (SVG ثقيلة) تُدرَج عند اقتراب البطاقة من الشاشة فقط */
  function fillScene(node) {
    if (!node || !node.__scene) return;
    node.innerHTML = node.__scene;
    node.__scene = null;
  }

  function updateFavoriteButton(button, game) {
    if (!button || !game) return false;
    const isFavorite = favoriteGameIds.has(game.id);
    button.textContent = isFavorite ? "★" : "☆";
    button.classList.toggle("is-favorite", isFavorite);
    button.setAttribute("aria-pressed", isFavorite ? "true" : "false");
    button.setAttribute("aria-label", (isFavorite ? "إزالة " : "إضافة ") + game.name + " " + (isFavorite ? "من" : "إلى") + " المفضلة");
    button.title = isFavorite ? "إزالة من المفضلة" : "إضافة إلى المفضلة";
    return isFavorite;
  }

  function observeScene(node) {
    if (!("IntersectionObserver" in window)) { fillScene(node); return; }
    if (!sceneObserver) {
      sceneObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          fillScene(entry.target);
          sceneObserver.unobserve(entry.target);
        });
      }, { rootMargin: "500px 0px" });
    }
    sceneObserver.observe(node);
  }

  /* تنظيف شامل عند دخول المكتبة: يزيل أي قفل تمرير أو طبقة عائمة خلّفها وضع اللعب،
     حتى لو عاد المستخدم عبر زر «المكتبة» أو زر الرجوع أو تغيير الهاش. */
  function resetPageShell() {
    const body = document.body;
    if (body.classList.contains("board-only") && BG.fx && typeof BG.fx.setBoardOnly === "function") {
      try { BG.fx.setBoardOnly(false, false); } catch (err) { /* لا يهم */ }
    }
    ["game-mode", "is-immersive", "board-only", "bo-drawer-open", "net-locked", "fullscreen-game", "fullscreen-native", "fullscreen-fallback"].forEach((name) => {
      body.classList.remove(name);
    });
    setImmersiveStyles(false);
    [body, document.documentElement].forEach((node) => {
      ["overflow", "overflow-x", "overflow-y", "height", "pointer-events"].forEach((prop) => {
        node.style.removeProperty(prop);
      });
    });
    body.style.removeProperty("--bo-tray-h");
    document.querySelectorAll(".bo-tray, .bo-scrim, .bo-drawer-bar").forEach((node) => node.remove());
    if (BG.closeDialogs) BG.closeDialogs();
  }

  function renderLibrary() {
    resetPageShell();
    document.body.classList.add("library-mode");
    document.body.classList.remove("game-mode");
    if (libraryBuilt && els.libraryGrid.querySelector(".game-card")) {
      /* المكتبة مبنيّة مسبقًا: نحدّث بطاقة «متابعة» فقط بدل إعادة بناء البطاقات الخمس والأربعين */
      const old = els.libraryGrid.querySelector(".resume-card");
      if (old) old.remove();
      renderResumeCard();
      applyLibraryFilters();
      return;
    }
    BG.clear(els.libraryGrid);
    const count = BG.games.length;
    const countLabel = formatGameCount(count);
    const countEl = document.getElementById("libraryCount");
    if (countEl) countEl.textContent = countLabel + " · جميعها جاهزة للعب";
    updateHeroCounts(count);

    renderResumeCard();

    BG.games.forEach((game, index) => {
      const tone = TONES[game.id] || game.accent || "#d9a441";
      const shell = BG.el("div", {
        class: "game-card-shell",
        dataset: { gameShell: game.id },
      });
      const card = BG.el("button", {
        type: "button",
        class: "game-card " + (game.cardClass || ""),
        style: { "--accent": tone, "--delay": index * 35 + "ms" },
        dataset: { gameId: game.id },
        "aria-label": "افتح لعبة " + game.name,
      });

      const scene = (BG.libraryArt && BG.libraryArt[game.id]) || "";
      const art = BG.el("span", { class: "game-art" });
      art.innerHTML =
        '<span class="game-art-glow" aria-hidden="true"></span>' +
        '<span class="game-scene" aria-hidden="true"></span>' +
        '<span class="game-art-shade" aria-hidden="true"></span>' +
        '<span class="game-num" aria-hidden="true">' + String(index + 1).padStart(2, "0") + "</span>" +
        '<span class="game-en-badge">' + U.escape(game.en || "") + "</span>" +
        '<span class="game-players">' + icon("i-users") + U.escape(game.players || "—") + "</span>";

      const body = BG.el("span", { class: "game-card-body" });
      body.innerHTML =
        '<span class="game-card-title">' +
          '<strong class="game-name">' + U.escape(game.name) + "</strong>" +
          '<span class="game-card-badges">' +
            (game.coop ? '<span class="game-coop-tag">' + icon("i-users") + "تعاونية</span>" : "") +
            '<span class="game-complexity">' + U.escape(game.complexity || "") + "</span>" +
          "</span>" +
        "</span>" +
        '<span class="game-meta">' +
          '<span class="game-meta-item">' + icon("i-clock") + U.escape(game.duration || "—") + "</span>" +
          '<span class="game-open">افتح اللعبة' + icon("i-arrow") + "</span>" +
        "</span>";

      card.appendChild(art);
      card.appendChild(body);
      const sceneNode = art.querySelector(".game-scene");
      if (sceneNode && scene) { sceneNode.__scene = scene; observeScene(sceneNode); }
      card.addEventListener("click", () => openGame(game));
      const favorite = BG.el("button", { type: "button", class: "game-favorite" });
      updateFavoriteButton(favorite, game);
      favorite.addEventListener("click", () => {
        const wasFavorite = favoriteGameIds.has(game.id);
        if (wasFavorite) favoriteGameIds.delete(game.id);
        else favoriteGameIds.add(game.id);
        BG.store.set(LIBRARY_FAVORITES_KEY, Array.from(favoriteGameIds));
        updateFavoriteButton(favorite, game);
        applyLibraryFilters();
        if (wasFavorite && document.getElementById("libraryFavoritesOnly").getAttribute("aria-pressed") === "true") {
          const panel = document.getElementById("libraryFilters");
          const target = panel && panel.hidden ? document.getElementById("libraryFiltersToggle") : document.getElementById("libraryFavoritesOnly");
          if (target) target.focus();
        }
      });
      shell.appendChild(card);
      shell.appendChild(favorite);
      els.libraryGrid.appendChild(shell);
    });
    libraryBuilt = true;
    applyLibraryFilters();

  }

  function formatGameCount(count) {
    const n = Number(count) || 0;
    const digits = n.toLocaleString("ar-EG");
    if (n === 0) return "لا توجد ألعاب";
    if (n === 1) return "لعبة واحدة";
    if (n === 2) return "لعبتان";
    if (n >= 3 && n <= 10) return digits + " ألعاب";
    return digits + " لعبة";
  }

  function updateHeroCounts(count) {
    const n = Number(count) || 0;
    const label = n.toLocaleString("ar-EG", { useGrouping: false });
    document.querySelectorAll("[data-hero-count]").forEach((node) => {
      node.textContent = label;
    });
    const seal = document.getElementById("heroGameCount");
    if (seal) seal.textContent = label;
  }

  function openLibrarySearch() {
    const reveal = () => {
      const panel = document.getElementById("libraryFilters");
      const toggle = document.getElementById("libraryFiltersToggle");
      if (panel && panel.hidden) {
        panel.hidden = false;
        if (toggle) toggle.setAttribute("aria-expanded", "true");
      }
      const head = document.getElementById("libraryHead");
      if (head && head.scrollIntoView) {
        const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        head.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      }
      const input = document.getElementById("librarySearch");
      if (input) {
        window.setTimeout(() => input.focus({ preventScroll: true }), 260);
      }
    };
    if (!els.libraryView || els.libraryView.hidden) {
      goLibrary(false);
      window.setTimeout(reveal, 60);
      return;
    }
    reveal();
  }

  function durationMinutes(game) {
    const text = String(game.duration || "").replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
    const values = (text.match(/\d+/g) || []).map(Number).filter(Number.isFinite);
    if (!values.length) return 0;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function complexityGroup(game) {
    const value = U.normalizeArabic(game.complexity || "");
    if (value.includes("مرتفع") || value.includes("عالي") || value.includes("متقدم")) return "advanced";
    if (value.includes("متوسطه")) return "medium";
    if (value.includes("سهله") || value.includes("خفيفه")) return "easy";
    return "advanced";
  }

  function sortLibraryCards(sortBy) {
    if (!els.libraryGrid) return;
    const games = BG.games.map((game, index) => ({ game, index }));
    const complexityRank = { easy: 0, medium: 1, advanced: 2 };
    if (sortBy === "name") {
      games.sort((a, b) => U.normalizeArabic(a.game.name).localeCompare(U.normalizeArabic(b.game.name), "ar") || a.index - b.index);
    } else if (sortBy === "duration") {
      games.sort((a, b) => durationMinutes(a.game) - durationMinutes(b.game) || a.index - b.index);
    } else if (sortBy === "complexity") {
      games.sort((a, b) => complexityRank[complexityGroup(a.game)] - complexityRank[complexityGroup(b.game)] || a.index - b.index);
    }
    games.forEach(({ game }) => {
      const card = els.libraryGrid.querySelector('[data-game-id="' + game.id + '"]');
      const shell = card && card.closest(".game-card-shell");
      if (shell) els.libraryGrid.appendChild(shell);
    });
  }

  function supportsPlayerCount(game, count) {
    if (Array.isArray(game.counts) && game.counts.length) return game.counts.map(Number).includes(count);
    return count >= (game.minPlayers || 2) && count <= (game.maxPlayers || 6);
  }

  function isPressed(element) {
    return !!element && element.getAttribute("aria-pressed") === "true";
  }

  function setPressed(element, active) {
    if (!element) return;
    element.setAttribute("aria-pressed", active ? "true" : "false");
    element.classList.toggle("is-active", active);
  }

  function arabicDigits(value) {
    return (Number(value) || 0).toLocaleString("ar-EG", { useGrouping: false });
  }

  function syncLibraryCounts() {
    const total = BG.games.length;
    const coop = BG.games.filter((game) => game.coop).length;
    document.querySelectorAll("[data-total-count]").forEach((node) => {
      node.textContent = arabicDigits(total);
    });
    document.querySelectorAll("[data-coop-count]").forEach((node) => {
      node.textContent = arabicDigits(coop);
    });
  }

  function quickFilterState() {
    const search = document.getElementById("librarySearch");
    const players = document.getElementById("libraryPlayers");
    const duration = document.getElementById("libraryDuration");
    const complexity = document.getElementById("libraryComplexity");
    const favoritesOnly = document.getElementById("libraryFavoritesOnly");
    const coopOnly = document.getElementById("libraryCoopOnly");
    const favoritesActive = isPressed(favoritesOnly);
    const coopActive = isPressed(coopOnly);
    return {
      all: !(search && search.value) &&
        !(players && players.value) &&
        !(duration && duration.value) &&
        !(complexity && complexity.value) &&
        !favoritesActive && !coopActive,
      coop: coopActive,
      short: !!duration && duration.value === "short",
      two: !!players && players.value === "2",
      easy: !!complexity && complexity.value === "easy",
      favorites: favoritesActive,
    };
  }

  function syncQuickFilters() {
    const state = quickFilterState();
    document.querySelectorAll("[data-quick-filter]").forEach((button) => {
      const key = button.getAttribute("data-quick-filter");
      button.setAttribute("aria-pressed", state[key] ? "true" : "false");
    });
  }

  function resetLibraryFilters(focusSearch) {
    const search = document.getElementById("librarySearch");
    const players = document.getElementById("libraryPlayers");
    const duration = document.getElementById("libraryDuration");
    const complexity = document.getElementById("libraryComplexity");
    const sort = document.getElementById("librarySort");
    const favoritesOnly = document.getElementById("libraryFavoritesOnly");
    const coopOnly = document.getElementById("libraryCoopOnly");
    if (search) search.value = "";
    if (players) players.value = "";
    if (duration) duration.value = "";
    if (complexity) complexity.value = "";
    setPressed(favoritesOnly, false);
    setPressed(coopOnly, false);
    if (sort) {
      sort.value = "featured";
      BG.store.set(LIBRARY_SORT_KEY, "featured");
      sortLibraryCards("featured");
    }
    applyLibraryFilters();
    if (focusSearch && search) search.focus();
  }

  function bindQuickFilters() {
    const group = document.getElementById("libraryQuickFilters");
    if (!group) return;
    group.addEventListener("click", (event) => {
      const button = event.target.closest("[data-quick-filter]");
      if (!button || !group.contains(button)) return;
      const key = button.getAttribute("data-quick-filter");
      if (key === "all") {
        resetLibraryFilters(false);
        return;
      }
      const players = document.getElementById("libraryPlayers");
      const duration = document.getElementById("libraryDuration");
      const complexity = document.getElementById("libraryComplexity");
      const favoritesOnly = document.getElementById("libraryFavoritesOnly");
      const coopOnly = document.getElementById("libraryCoopOnly");
      if (key === "coop") setPressed(coopOnly, !isPressed(coopOnly));
      else if (key === "short" && duration) duration.value = duration.value === "short" ? "" : "short";
      else if (key === "two" && players) players.value = players.value === "2" ? "" : "2";
      else if (key === "easy" && complexity) complexity.value = complexity.value === "easy" ? "" : "easy";
      else if (key === "favorites") setPressed(favoritesOnly, !isPressed(favoritesOnly));
      applyLibraryFilters();
    });
  }

  function bindLibraryFilters() {
    const search = document.getElementById("librarySearch");
    const players = document.getElementById("libraryPlayers");
    const duration = document.getElementById("libraryDuration");
    const complexity = document.getElementById("libraryComplexity");
    const sort = document.getElementById("librarySort");
    const favoritesOnly = document.getElementById("libraryFavoritesOnly");
    const coopOnly = document.getElementById("libraryCoopOnly");
    const reset = document.getElementById("libraryReset");
    const toggle = document.getElementById("libraryFiltersToggle");
    const panel = document.getElementById("libraryFilters");
    if (toggle && panel) {
      toggle.addEventListener("click", () => {
        const open = panel.hidden;
        panel.hidden = !open;
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
          const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          window.requestAnimationFrame(() => {
            panel.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
          });
        } else {
          toggle.focus();
        }
      });
      panel.addEventListener("keydown", (event) => {
        if (event.key !== "Escape" || panel.hidden) return;
        panel.hidden = true;
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      });
    }
    if (sort) {
      const savedSort = BG.store.get(LIBRARY_SORT_KEY, "featured");
      sort.value = ["featured", "name", "duration", "complexity"].includes(savedSort) ? savedSort : "featured";
      sortLibraryCards(sort.value);
      sort.addEventListener("change", () => {
        BG.store.set(LIBRARY_SORT_KEY, sort.value);
        sortLibraryCards(sort.value);
      });
    }
    if (favoritesOnly) {
      favoritesOnly.addEventListener("click", () => {
        setPressed(favoritesOnly, !isPressed(favoritesOnly));
        applyLibraryFilters();
      });
    }
    if (coopOnly) {
      coopOnly.addEventListener("click", () => {
        setPressed(coopOnly, !isPressed(coopOnly));
        applyLibraryFilters();
      });
    }
    [search, players, duration, complexity].forEach((control) => {
      if (!control) return;
      control.addEventListener(control === search ? "input" : "change", applyLibraryFilters);
    });
    if (reset) reset.addEventListener("click", () => resetLibraryFilters(true));
    bindQuickFilters();
    syncLibraryCounts();
  }

  function applyLibraryFilters() {
    if (!els.libraryGrid) return;
    const query = U.normalizeArabic((document.getElementById("librarySearch") || {}).value || "").toLowerCase();
    const playerCount = Number((document.getElementById("libraryPlayers") || {}).value) || 0;
    const durationFilter = (document.getElementById("libraryDuration") || {}).value || "";
    const complexityFilter = (document.getElementById("libraryComplexity") || {}).value || "";
    const favoritesOnly = document.getElementById("libraryFavoritesOnly");
    const favoritesActive = isPressed(favoritesOnly);
    const coopOnly = document.getElementById("libraryCoopOnly");
    const coopActive = isPressed(coopOnly);
    let visible = 0;
    BG.games.forEach((game) => {
      const card = els.libraryGrid.querySelector('[data-game-id="' + game.id + '"]');
      if (!card) return;
      const searchable = U.normalizeArabic([game.name, game.en, game.id, game.tagline, game.players, game.duration, game.complexity].join(" ")).toLowerCase();
      const minutes = durationMinutes(game);
      const matchesDuration = !durationFilter ||
        (durationFilter === "short" && minutes <= 30) ||
        (durationFilter === "medium" && minutes > 30 && minutes <= 60) ||
        (durationFilter === "long" && minutes > 60);
      const show = (!query || searchable.includes(query)) &&
        (!playerCount || supportsPlayerCount(game, playerCount)) &&
        matchesDuration &&
        (!complexityFilter || complexityGroup(game) === complexityFilter) &&
        (!favoritesActive || favoriteGameIds.has(game.id)) &&
        (!coopActive || !!game.coop);
      const shell = card.closest(".game-card-shell") || card;
      shell.hidden = !show;
      card.hidden = !show;
      if (show) visible += 1;
    });
    const countEl = document.getElementById("libraryCount");
    const empty = document.getElementById("libraryEmpty");
    const filtered = !!(query || playerCount || durationFilter || complexityFilter || favoritesActive || coopActive);
    const badge = document.getElementById("libraryFilterBadge");
    const toggle = document.getElementById("libraryFiltersToggle");
    const activeFilterCount = [query, playerCount, durationFilter, complexityFilter, favoritesActive, coopActive].filter(Boolean).length;
    const favoriteCount = document.getElementById("libraryFavoriteCount");
    if (favoriteCount) {
      favoriteCount.textContent = String(favoriteGameIds.size);
      favoriteCount.hidden = favoriteGameIds.size === 0;
    }
    if (badge) {
      badge.textContent = String(activeFilterCount);
      badge.hidden = activeFilterCount === 0;
    }
    if (toggle) toggle.classList.toggle("has-active-filters", activeFilterCount > 0);
    if (favoritesOnly) favoritesOnly.classList.toggle("is-active", favoritesActive);
    if (coopOnly) coopOnly.classList.toggle("is-active", coopActive);
    syncQuickFilters();
    const resume = els.libraryGrid.querySelector(".resume-card");
    if (resume) resume.hidden = filtered;
    if (countEl) {
      countEl.textContent = filtered
        ? (visible ? formatGameCount(visible) : "لا توجد ألعاب مطابقة") + " من " + formatGameCount(BG.games.length)
        : formatGameCount(BG.games.length) + " · جاهزة للعب";
    }
    if (empty) {
      empty.hidden = visible > 0;
      empty.textContent = favoritesActive && favoriteGameIds.size === 0
        ? "لم تضف ألعابًا إلى المفضلة بعد. استخدم نجمة البطاقة لحفظ ألعابك المفضلة."
        : "لا توجد ألعاب تطابق اختياراتك. غيّر الفلاتر أو امسحها لعرض الألعاب.";
    }
  }

  /* ------------------------------ حفظ ومتابعة ------------------------------ */

  const SAVE_KEY = "save.v1";
  const SAVE_TTL = 7 * 24 * 60 * 60 * 1000;

  function readSave() {
    const save = BG.store.get(SAVE_KEY, null);
    if (!save || !save.gameId || !save.state || !BG.byId[save.gameId]) return null;
    if (save.at && Date.now() - save.at > SAVE_TTL) {
      BG.store.set(SAVE_KEY, null);
      return null;
    }
    return save;
  }

  function renderResumeCard() {
    const save = readSave();
    if (!save) return;
    const game = BG.byId[save.gameId];
    const when = save.at ? new Date(save.at).toLocaleString("ar-EG", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "";
    const card = BG.el("button", {
      type: "button",
      class: "resume-card",
      style: { "--accent": game.accent || "#e1b45c" },
      "aria-label": "متابعة " + game.name,
    });
    card.innerHTML =
      '<span class="resume-crest" aria-hidden="true">' + emblem(game) + "</span>" +
      '<span class="resume-copy"><small>لعبتك المحفوظة</small><strong>' + U.escape(game.name) + "</strong>" +
      "<span>" + U.escape((save.seats || []).map((seat) => seat.name).filter(Boolean).join(" · ") || "متابعة من حيث توقفت") + "</span></span>" +
      '<span class="resume-meta"><b>' + U.escape(when) + "</b><em>متابعة ←</em></span>";
    card.addEventListener("click", () => resumeSaved(save));
    els.libraryGrid.insertBefore(card, els.libraryGrid.firstChild);
  }

  function fullSnapshot() {
    if (!instance) return null;
    try {
      if (typeof instance.saveSnapshot === "function") return instance.saveSnapshot();
      if (typeof instance.netSnapshot === "function") return instance.netSnapshot();
    } catch (err) {
      console.warn(err);
    }
    return null;
  }

  function saveProgress() {
    if (!currentGame || !instance || isOnlineGame() || (currentApi && currentApi.finished)) return;
    if (typeof instance.netSnapshot !== "function" && typeof instance.saveSnapshot !== "function") return;
    try {
      const state = fullSnapshot();
      if (!state) return;
      BG.store.set(SAVE_KEY, {
        gameId: currentGame.id,
        options: currentOptions || null,
        seats: (currentApi && currentApi.players ? currentApi.players : []).map((seat) => ({
          name: seat.name,
          type: seat.type,
          level: seat.level,
          profile: seat.profile,
          profileColor: seat.profileColor,
        })),
        state,
        at: Date.now(),
      });
    } catch (err) {
      /* الحفظ التلقائي لا يجب أن يعطّل اللعب */
    }
  }

  function startSaveTimer() {
    stopSaveTimer();
    saveTimer = setInterval(() => { if (!document.hidden) saveProgress(); }, 8000);
  }

  function stopSaveTimer() {
    if (saveTimer) clearInterval(saveTimer);
    saveTimer = null;
  }

  function clearSave() {
    BG.store.set(SAVE_KEY, null);
  }

  function resumeSaved(save) {
    const data = save || readSave();
    if (!data) return false;
    const game = BG.byId[data.gameId];
    if (!game) { clearSave(); return false; }
    if (isOnlineGame()) BG.online.shutdown();
    destroyInstance();
    currentNet = null;
    currentOptions = data.options || null;
    prepareGameView(game);
    els.gameStatus.textContent = "جارٍ الاستئناف";
    els.gameStatus.className = "game-status live";
    els.gameLogCard.hidden = false;
    BG.clear(els.gameLog);
    history.replaceState(null, "", "#" + game.id);
    const seats = (data.seats && data.seats.length ? data.seats : [{ name: "اللاعب 1", type: "human" }]).map((seat, index) => ({
      name: seat.name || "اللاعب " + (index + 1),
      type: seat.type === "cpu" ? "cpu" : "human",
      level: seat.level || "normal",
    }));
    lastSetup = {
      count: seats.length,
      names: seats.map((seat) => seat.name),
      types: seats.map((seat) => seat.type),
      level: seats[0] ? seats[0].level : "normal",
      options: data.options || null,
    };
    const built = startGame(game, seats, seats.filter((seat) => seat.type === "cpu").length, {
      options: data.options || null,
      importState: data.state,
      fromSave: true,
    });
    if (!built) return false;
    appendLog("استُئنفت اللعبة المحفوظة.", "accent");
    BG.toast("تابعت " + game.name + " من حيث توقفت.", "good");
    return true;
  }

  /* ------------------------------ ملء الشاشة ------------------------------ */

  function nativeFullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement || null;
  }

  function nativeExitFullscreen() {
    const fn = document.exitFullscreen || document.webkitExitFullscreen || document.msExitFullscreen;
    if (!fn) return null;
    try { return fn.call(document); } catch (err) { return null; }
  }

  function requestNativeFullscreen() {
    const target = document.documentElement;
    if (!target) return;
    try {
      if (typeof target.requestFullscreen === "function") {
        let result;
        try { result = target.requestFullscreen({ navigationUI: "hide" }); }
        catch (err) { result = target.requestFullscreen(); }
        if (result && typeof result.then === "function") result.catch(() => {});
        return;
      }
      if (typeof target.webkitRequestFullscreen === "function") { target.webkitRequestFullscreen(); return; }
      if (typeof target.msRequestFullscreen === "function") target.msRequestFullscreen();
    } catch (err) {
      /* يبقى وضع ملء الشاشة الداخلي كبديل آمن على المتصفحات التي ترفض الطلب. */
    }
  }

  function updateFullscreenHud() {
    if (els.fsHudTitle) els.fsHudTitle.textContent = els.gameTitle ? els.gameTitle.textContent.trim() : "";
    if (els.fsHudStatus) {
      const node = els.gameStatus;
      const text = node ? node.textContent.trim() : "";
      els.fsHudStatus.textContent = text;
      els.fsHudStatus.className = "fs-hud-status" +
        (node && node.classList.contains("live") ? " live" : "") +
        (node && node.classList.contains("over") ? " over" : "");
      els.fsHudStatus.hidden = !text;
    }
    if (els.fsHudCrest) {
      els.fsHudCrest.innerHTML = currentGame ? emblem(currentGame) : "";
      els.fsHudCrest.hidden = !currentGame;
    }
    syncTurnBeacon();
  }

  // الواجهة الغامرة محصورة في ألعاب اللوحات/الشبكات الخالصة التي لا تعتمد
  // على نوافذ جانبية أو دفاتر أو حزم بطاقات لإدارة اللعب.
  const IMMERSIVE_GAMES = {
    chess: true,
    checkers: true,
    domino: true,
    othello: true,
    tavla: true,
    "connect-four": true,
    mancala: true,
    parcheesi: true,
    sorry: true,
    ludo: true,
    snakes: true,
  };

  function isImmersiveGame(game) {
    return !!(game && IMMERSIVE_GAMES[game.id]);
  }

  function setImmersiveStyles(on) {
    const link = document.getElementById("immersiveStyles");
    if (link) {
      link.media = on ? "all" : "not all";
      link.disabled = !on;
    }
    document.body.classList.toggle("is-immersive", !!on);
  }

  // الألعاب التي تملك مؤشر دور مخصصًا داخل اللوحة لا تحتاج الشارة العامة.
  const TURN_BEACON_SKIP = { ludo: true, snakes: true, uno: true, kootbositta: true, domino: true };

  function syncTurnBeacon() {
    const node = els.gameTurnBeacon;
    if (!node) return;
    const status = els.gameStatus;
    const text = status ? status.textContent.trim() : "";
    const live = !!(status && (status.classList.contains("live") || status.classList.contains("over")));
    const skip = !isImmersiveGame(currentGame) || !!(currentGame && TURN_BEACON_SKIP[currentGame.id]);
    const visible = !!gameMount && !!text && live && !skip;
    node.hidden = !visible;
    if (!visible) return;
    if (els.gameTurnBeaconText) els.gameTurnBeaconText.textContent = text;
    node.classList.toggle("is-over", !!(status && status.classList.contains("over")));
  }

  function syncFullscreenUi() {
    const active = document.body.classList.contains("fullscreen-game");
    const native = !!nativeFullscreenElement();
    document.body.classList.toggle("fullscreen-native", active && native);
    document.body.classList.toggle("fullscreen-fallback", active && !native);
    if (els.btnFullscreen) {
      els.btnFullscreen.setAttribute("aria-pressed", active ? "true" : "false");
      els.btnFullscreen.setAttribute("aria-label", active ? "إنهاء ملء الشاشة (F)" : "ملء الشاشة (F)");
      els.btnFullscreen.title = active ? "إنهاء ملء الشاشة (F)" : "ملء الشاشة (F)";
      const span = els.btnFullscreen.querySelector("span");
      if (span) span.textContent = active ? "إنهاء ملء الشاشة" : "ملء الشاشة";
      const use = els.btnFullscreen.querySelector("use");
      if (use) use.setAttribute("href", active ? "#i-compress" : "#i-expand");
    }
    if (els.fsHud) els.fsHud.hidden = !active;
    updateFullscreenHud();
    scheduleFullscreenLayout();
  }

  function scheduleFullscreenLayout() {
    if (fsLayoutFrame) cancelAnimationFrame(fsLayoutFrame);
    fsLayoutFrame = requestAnimationFrame(() => {
      fsLayoutFrame = 0;
      applyGameScale();
      try { window.dispatchEvent(new Event("resize")); } catch (err) { /* ignore */ }
    });
  }

  function releaseFullscreenWakeLock() {
    if (!fsWakeLock) return;
    try { fsWakeLock.release(); } catch (err) { /* ignore */ }
    fsWakeLock = null;
  }

  function requestFullscreenWakeLock() {
    if (fsWakeLock || !navigator.wakeLock || typeof navigator.wakeLock.request !== "function") return;
    if (!document.body.classList.contains("fullscreen-game")) return;
    if (document.visibilityState && document.visibilityState !== "visible") return;
    try {
      navigator.wakeLock.request("screen").then((lock) => {
        if (!document.body.classList.contains("fullscreen-game")) {
          try { lock.release(); } catch (err) { /* ignore */ }
          return;
        }
        fsWakeLock = lock;
        lock.addEventListener("release", () => { fsWakeLock = null; });
      }).catch(() => {});
    } catch (err) { /* ignore */ }
  }

  function finishFullscreenExit(options) {
    const opts = options || {};
    const wasActive = document.body.classList.contains("fullscreen-game");
    document.body.classList.remove("fullscreen-game", "fullscreen-native", "fullscreen-fallback");
    syncFullscreenUi();
    releaseFullscreenWakeLock();
    const top = fsScrollY;
    const focusTarget = fsReturnFocus;
    fsScrollY = 0;
    fsReturnFocus = null;
    if (!wasActive) return;
    requestAnimationFrame(() => {
      if (top) {
        const root = document.documentElement;
        const previous = root.style.scrollBehavior;
        root.style.scrollBehavior = "auto";
        window.scrollTo(0, top);
        if (previous) root.style.scrollBehavior = previous;
        else root.style.removeProperty("scroll-behavior");
      }
      if (opts.restoreFocus === false) return;
      const target = focusTarget && document.contains(focusTarget) && focusTarget !== document.body
        ? focusTarget
        : els.btnFullscreen;
      if (target && !target.hidden && typeof target.focus === "function") {
        try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
      }
    });
  }

  function enterGameFullscreen() {
    if (!currentGame || !els.gameView || els.gameView.hidden) return false;
    if (document.body.classList.contains("fullscreen-game")) return true;
    fsScrollY = window.scrollY || window.pageYOffset || 0;
    fsReturnFocus = document.activeElement;
    document.body.classList.add("fullscreen-game", "fullscreen-fallback");
    syncFullscreenUi();
    requestNativeFullscreen();
    requestFullscreenWakeLock();
    if (els.btnExitFullscreen) {
      setTimeout(() => {
        if (els.fsHud && !els.fsHud.hidden) {
          try { els.btnExitFullscreen.focus({ preventScroll: true }); } catch (err) { /* ignore */ }
        }
      }, 0);
    }
    return true;
  }

  function exitGameFullscreen(options) {
    const opts = options || {};
    const native = nativeFullscreenElement();
    if (native) {
      const out = nativeExitFullscreen();
      if (out && typeof out.then === "function") {
        out.catch(() => {}).then(() => {
          if (!nativeFullscreenElement()) finishFullscreenExit(opts);
        });
      } else {
        setTimeout(() => {
          if (!nativeFullscreenElement()) finishFullscreenExit(opts);
        }, 80);
      }
      return;
    }
    finishFullscreenExit(opts);
  }

  function toggleGameFullscreen() {
    if (!currentGame || !els.gameView || els.gameView.hidden) return;
    if (document.body.classList.contains("fullscreen-game")) exitGameFullscreen();
    else enterGameFullscreen();
  }

  function onFullscreenChange() {
    if (nativeFullscreenElement()) {
      /* نتجاهل ملء الشاشة الأصلي خارج اللعبة كي لا تختفي واجهة المكتبة. */
      if (currentGame && els.gameView && !els.gameView.hidden) {
        document.body.classList.add("fullscreen-game");
        syncFullscreenUi();
      } else {
        syncFullscreenUi();
      }
      return;
    }
    if (document.body.classList.contains("fullscreen-game")) finishFullscreenExit();
    else syncFullscreenUi();
  }

  function onFullscreenKeydown(event) {
    if (!currentGame || !els.gameView || els.gameView.hidden) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
    const target = event.target;
    const tag = target && target.tagName ? target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "textarea" || tag === "select" || (target && target.isContentEditable)) return;
    if (target && target.closest && target.closest("dialog[open]")) return;
    if (document.querySelector("dialog[open]")) return;
    const active = document.body.classList.contains("fullscreen-game");
    if (event.key === "Escape" && event.shiftKey) {
      if (!active) return;
      event.preventDefault();
      exitGameFullscreen();
      return;
    }
    if (event.code === "KeyF" && !event.shiftKey) {
      event.preventDefault();
      if (active) exitGameFullscreen();
      else enterGameFullscreen();
    }
  }

  function bindFullscreenEvents() {
    document.addEventListener("fullscreenchange", onFullscreenChange);
    document.addEventListener("webkitfullscreenchange", onFullscreenChange);
    document.addEventListener("MSFullscreenChange", onFullscreenChange);
    document.addEventListener("fullscreenerror", syncFullscreenUi);
    document.addEventListener("webkitfullscreenerror", syncFullscreenUi);
    document.addEventListener("keydown", onFullscreenKeydown);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") requestFullscreenWakeLock();
    });
    if (window.MutationObserver) {
      fsHudObserver = new MutationObserver(updateFullscreenHud);
      if (els.gameTitle) fsHudObserver.observe(els.gameTitle, { childList: true, characterData: true, subtree: true });
      if (els.gameStatus) {
        fsHudObserver.observe(els.gameStatus, {
          childList: true,
          characterData: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["class"],
        });
      }
    }
  }

  /* ------------------------------ التنقل ------------------------------ */

  function routeFromHash() {
    const id = decodeURIComponent((location.hash || "").replace(/^#\/?/, "").trim());
    if (!id) {
      if (currentGame) {
        goLibrary(true);
        return;
      }
      els.libraryView.hidden = false;
      els.gameView.hidden = true;
      if (document.body.classList.contains("fullscreen-game")) finishFullscreenExit({ restoreFocus: false });
      currentGame = null;
      if (els.btnNew) els.btnNew.hidden = true;
      if (els.btnRules) els.btnRules.hidden = true;
      if (els.btnFullscreen) els.btnFullscreen.hidden = true;
      syncFullscreenUi();
      delete els.gameView.dataset.game;
      els.gameView.style.removeProperty("--accent");
      document.title = "ألعاب الطاولة — نُبلاء";
      renderLibrary();
      return;
    }
    const game = BG.byId[id];
    if (game) {
      if (currentGame !== game) openGame(game, true);
      return;
    }
    if (!game && !currentGame) {
      history.replaceState(null, "", location.pathname + location.search);
      els.libraryView.hidden = false;
      els.gameView.hidden = true;
      renderLibrary();
    }
  }

  function prepareGameView(game) {
    currentGame = game;
    setImmersiveStyles(isImmersiveGame(game));
    document.body.classList.remove("library-mode");
    document.body.classList.add("game-mode");
    els.libraryView.hidden = true;
    els.gameView.hidden = false;
    els.gameTitle.textContent = game.name;
    els.gameSub.textContent = game.en || "";
    els.gameView.dataset.game = game.id;
    els.gameView.style.setProperty("--accent", game.accent || "#f2b45e");
    if (els.gameCrest) els.gameCrest.innerHTML = emblem(game);
    els.btnRules.hidden = false;
    if (els.btnFullscreen) els.btnFullscreen.hidden = false;
    syncFullscreenUi();
    els.btnNew.hidden = true;
    document.title = game.name + " — ألعاب الطاولة";
    if (BG.fx) BG.fx.screenEnter(els.gameView);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openGame(game, fromHash) {
    if (BG.closeDialogs) BG.closeDialogs();
    if (isOnlineGame()) BG.online.shutdown();
    destroyInstance();
    currentNet = null;
    lastSetup = null;
    currentOptions = null;
    prepareGameView(game);
    els.gameStatus.textContent = "الإعداد";
    els.gameStatus.className = "game-status";
    els.gameLogCard.hidden = true;
    BG.clear(els.gameLog);
    if (!fromHash) history.pushState(null, "", "#" + game.id);
    openSetup(game);
  }

  function goLibrary(fromHash) {
    if (BG.closeDialogs) BG.closeDialogs();
    if (isOnlineGame()) BG.online.shutdown();
    saveProgress();
    destroyInstance();
    currentGame = null;
    currentNet = null;
    lastSetup = null;
    currentOptions = null;
    exitGameFullscreen({ restoreFocus: false });
    if (document.body.classList.contains("fullscreen-game")) finishFullscreenExit({ restoreFocus: false });
    document.body.classList.remove("game-mode");
    els.gameView.hidden = true;
    els.libraryView.hidden = false;
    els.btnNew.hidden = true;
    els.btnRules.hidden = true;
    if (els.btnFullscreen) els.btnFullscreen.hidden = true;
    syncFullscreenUi();
    delete els.gameView.dataset.game;
    els.gameView.style.removeProperty("--accent");
    document.title = "ألعاب الطاولة — نُبلاء";
    if (!fromHash) history.pushState(null, "", location.pathname + location.search);
    renderLibrary();
    if (BG.fx) BG.fx.screenEnter(els.libraryView);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function destroyInstance() {
    stopSaveTimer();
    if (stopPieceObserver) { stopPieceObserver(); stopPieceObserver = null; }
    if (instance && typeof instance.destroy === "function") {
      try { instance.destroy(); } catch (err) { console.warn(err); }
    }
    instance = null;
    if (BG.windows) BG.windows.detach();
    if (gameMount) {
      gameMount.hidden = true;
      gameMount = null;
    }
    syncTurnBeacon();
  }

  /* ------------------------------ الإعداد ------------------------------ */

  function normalizeChoices(list) {
    return (list || []).map((item) => (item && typeof item === "object" ? item : { value: item, label: String(item) }));
  }

  function buildOptionsPanel(game, state) {
    const spec = game.options;
    if (!spec || !Array.isArray(spec.fields) || !spec.fields.length) return null;
    const wrap = BG.el("div", { class: "setup-field setup-options" });
    const head = BG.el("div", { class: "setup-options-head" });
    head.innerHTML =
      "<label>خيارات اللعبة</label><small>" +
      U.escape(spec.hint || "تُطبَّق هذه الخيارات على اللعب المحلي والجماعي معًا.") +
      "</small>";
    wrap.appendChild(head);

    const grid = BG.el("div", { class: "setup-option-grid" });
    wrap.appendChild(grid);

    const summary = BG.el("p", { class: "setup-option-summary" });
    wrap.appendChild(summary);

    function visibleFields() {
      return spec.fields.filter((field) => typeof field.when !== "function" || field.when(state.options));
    }

    function refreshSummary() {
      const text = typeof spec.summary === "function" ? spec.summary(state.options) : "";
      summary.textContent = text || "";
      summary.hidden = !text;
    }

    function setValue(key, value) {
      state.options[key] = value;
      if (typeof spec.onChange === "function") spec.onChange(state.options, key);
      if (BG.fx) BG.fx.sound("select");
      build();
      refreshSummary();
    }

    function build() {
      BG.clear(grid);
      visibleFields().forEach((field) => {
        const box = BG.el("div", { class: "setup-option" + (field.wide ? " wide" : "") });
        const label = BG.el("label", { text: field.label || field.key });
        box.appendChild(label);

        if (field.type === "seg") {
          const seg = BG.el("div", { class: "seg seg-compact" });
          normalizeChoices(field.choices).forEach((choice) => {
            const active = String(state.options[field.key]) === String(choice.value);
            const btn = BG.el("button", {
              type: "button",
              class: "seg-btn" + (active ? " active" : ""),
              text: choice.label,
              "aria-pressed": active ? "true" : "false",
            });
            btn.addEventListener("click", () => setValue(field.key, choice.value));
            seg.appendChild(btn);
          });
          box.appendChild(seg);
        } else if (field.type === "toggle") {
          const btn = BG.el("button", {
            type: "button",
            class: "fx-switch" + (state.options[field.key] ? " on" : ""),
            role: "switch",
            "aria-checked": state.options[field.key] ? "true" : "false",
            html: "<span></span>",
          });
          btn.addEventListener("click", () => setValue(field.key, !state.options[field.key]));
          box.appendChild(btn);
        } else {
          const select = BG.el("select", { class: "setup-select" });
          normalizeChoices(field.choices).forEach((choice) => {
            const opt = BG.el("option", { value: String(choice.value), text: choice.label });
            if (String(state.options[field.key]) === String(choice.value)) opt.selected = true;
            select.appendChild(opt);
          });
          select.addEventListener("change", () => {
            const choice = normalizeChoices(field.choices).find((item) => String(item.value) === select.value);
            setValue(field.key, choice ? choice.value : select.value);
          });
          box.appendChild(select);
        }
        if (field.hint) box.appendChild(BG.el("small", { class: "setup-option-hint", text: field.hint }));
        grid.appendChild(box);
      });
    }

    build();
    refreshSummary();
    return wrap;
  }

  function openSetup(game, previous) {
    if (isOnlineGame()) BG.online.shutdown();
    destroyInstance();
    currentNet = null;
    currentOptions = Object.assign({}, (game.options && game.options.defaults) || {}, (previous && previous.options) || {});
    const savedSetup = BG.store.get("setup.v1", {}) || {};
    const allowedCounts = Array.isArray(game.counts) && game.counts.length
      ? game.counts
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= (game.minPlayers || 2) && n <= (game.maxPlayers || 6))
          .sort((a, b) => a - b)
      : null;
    const wantedCount = (previous && previous.count) || game.defaultPlayers || 2;
    let defaultCount = Math.min(
      game.maxPlayers || 4,
      Math.max(game.minPlayers || 2, wantedCount)
    );
    if (allowedCounts && allowedCounts.length) {
      defaultCount = allowedCounts.reduce(
        (best, n) => (Math.abs(n - wantedCount) < Math.abs(best - wantedCount) ? n : best),
        allowedCounts[0]
      );
    }
    const state = {
      count: defaultCount,
      names: ((previous && previous.names) || BG.store.get("playerNames", [])).slice(0, game.maxPlayers || 6),
      types: ((previous && previous.types) || savedSetup.types || []).slice(0, game.maxPlayers || 6),
      level: BG.ai.level((previous && previous.level) || savedSetup.level || "normal"),
      options: Object.assign({}, (game.options && game.options.defaults) || {}, (previous && previous.options) || {}),
    };
    while (state.names.length < (game.maxPlayers || 6)) state.names.push("اللاعب " + (state.names.length + 1));
    while (state.types.length < (game.maxPlayers || 6)) state.types.push("human");
    for (let i = 0; i < state.types.length; i++) {
      state.types[i] = state.types[i] === "cpu" ? "cpu" : "human";
    }
    const activeProfile = BG.playerProfile.get();
    const profileName = BG.playerProfile.cleanName(activeProfile.name);
    const firstHumanSeat = () => state.types.slice(0, state.count).findIndex((type) => type !== "cpu");
    const initialFirstHuman = firstHumanSeat();
    if (profileName && initialFirstHuman >= 0 && isGenericSeatName(state.names[initialFirstHuman], initialFirstHuman)) {
      state.names[initialFirstHuman] = profileName;
    }
    const defaultSeatName = (index, type) => {
      if (type !== "cpu" && profileName && index === firstHumanSeat()) return profileName;
      return type === "cpu" ? "الكمبيوتر " + (index + 1) : "اللاعب " + (index + 1);
    };

    els.btnNew.hidden = true;
    els.gameStatus.textContent = "الإعداد";
    els.gameStatus.className = "game-status";
    els.gameLogCard.hidden = true;
    if (BG.windows) BG.windows.detach();
    BG.clear(els.stage);
    gameMount = null;
    syncTurnBeacon();

    const panel = BG.el("div", { class: "setup-panel", style: { "--accent": game.accent || "#f2b45e" } });
    const hero = BG.el("div", { class: "setup-hero" });
    hero.innerHTML =
      '<span class="setup-crest" aria-hidden="true">' + emblem(game) + "</span>" +
      '<div class="setup-hero-copy">' +
      "<h2>إعداد " + BG.util.escape(game.name) + "</h2>" +
      "</div>";
    panel.appendChild(hero);

    const counts = [];
    if (Array.isArray(game.counts) && game.counts.length) {
      game.counts
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n))
        .forEach((n) => { if (counts.indexOf(n) === -1) counts.push(n); });
      counts.sort((a, b) => a - b);
    } else {
      for (let n = game.minPlayers || 2; n <= (game.maxPlayers || 4); n++) counts.push(n);
    }
    if (counts.length > 1) {
      const countBox = BG.el("div", { class: "setup-field" }, [BG.el("label", { text: "عدد اللاعبين" })]);
      const seg = BG.el("div", { class: "seg" });
      counts.forEach((n) => {
        const b = BG.el("button", {
          type: "button",
          class: "seg-btn" + (n === state.count ? " active" : ""),
          text: String(n),
          "aria-pressed": n === state.count ? "true" : "false",
        });
        b.addEventListener("click", () => {
          state.count = n;
          seg.querySelectorAll(".seg-btn").forEach((x) => {
            const on = Number(x.textContent) === n;
            x.classList.toggle("active", on);
            x.setAttribute("aria-pressed", on ? "true" : "false");
          });
          renderNames();
        });
        seg.appendChild(b);
      });
      countBox.appendChild(seg);
      panel.appendChild(countBox);
    }

    const namesTitle = BG.el("div", { class: "setup-block-title" });
    namesTitle.innerHTML = "<span>المقاعد واللاعبون</span>";
    panel.appendChild(namesTitle);

    const quick = BG.el("div", { class: "setup-quick" });
    const quickHuman = BG.el("button", { type: "button", class: "setup-chip", html: icon("i-users") + "<span>الجميع بشر</span>" });
    const quickCpu = BG.el("button", { type: "button", class: "setup-chip", html: "🤖<span>ضد الكمبيوتر</span>" });
    quick.appendChild(quickHuman);
    quick.appendChild(quickCpu);
    panel.appendChild(quick);

    const namesWrap = BG.el("div", { class: "setup-names" });
    panel.appendChild(namesWrap);

    const levelBox = BG.el("div", { class: "setup-field setup-level" });
    levelBox.innerHTML = '<label>مستوى الكمبيوتر</label>';
    const levelSeg = BG.el("div", { class: "seg" });
    Object.values(BG.ai.LEVELS).forEach((spec) => {
      const isChess = game.id === "chess";
      const label = BG.ai.levelLabel(spec.id, game.id);
      const b = BG.el("button", {
        type: "button",
        class: "seg-btn level-btn" + (spec.id === state.level ? " active" : ""),
        text: label,
        "aria-pressed": spec.id === state.level ? "true" : "false",
        title: isChess ? "تصنيف إيلو: " + label : "مستوى الكمبيوتر: " + label,
        "aria-label": isChess ? "تصنيف إيلو: " + label : "مستوى الكمبيوتر: " + label,
      });
      b.addEventListener("click", () => {
        state.level = spec.id;
        levelSeg.querySelectorAll(".seg-btn").forEach((x) => {
          const on = x.getAttribute("data-level") === spec.id;
          x.classList.toggle("active", on);
          x.setAttribute("aria-pressed", on ? "true" : "false");
        });
      });
      b.setAttribute("data-level", spec.id);
      levelSeg.appendChild(b);
    });
    levelBox.appendChild(levelSeg);

    /* «المزيد»: مستوى الكمبيوتر وخيارات اللعبة وملاحظة اللعب المحلي مخفيّة افتراضيًا تحت زر واحد
       (القيم الافتراضية تبقى مطبّقة حتى لو لم تفتحها). */
    const more = BG.el("div", { class: "setup-more" });
    const moreBtn = BG.el("button", { type: "button", class: "setup-more-btn", "aria-expanded": "false", "aria-controls": "setupMoreBody" });
    moreBtn.innerHTML = '<span class="setup-more-label">المزيد</span><span class="setup-more-chev" aria-hidden="true">⌄</span>';
    const moreBody = BG.el("div", { class: "setup-more-body", id: "setupMoreBody" });
    moreBody.hidden = true;
    moreBody.appendChild(levelBox);
    const optionsView = buildOptionsPanel(game, state);
    if (optionsView) moreBody.appendChild(optionsView);
    more.appendChild(moreBtn);
    more.appendChild(moreBody);
    panel.appendChild(more);
    moreBtn.addEventListener("click", () => {
      const open = moreBody.hidden;
      moreBody.hidden = !open;
      moreBtn.setAttribute("aria-expanded", String(open));
      moreBtn.classList.toggle("is-open", open);
      moreBtn.querySelector(".setup-more-label").textContent = open ? "إخفاء" : "المزيد";
    });

    function syncLevelVisibility() {
      const seats = state.types.slice(0, state.count);
      const anyCpu = seats.some((type) => type === "cpu");
      const humans = seats.filter((type) => type !== "cpu").length;
      levelBox.classList.toggle("is-hidden", !anyCpu);
      quickHuman.classList.toggle("active", humans === seats.length && seats.length > 0);
      quickCpu.classList.toggle("active", seats.length > 1 && humans === 1 && seats[0] !== "cpu");
    }

    function renderNames() {
      BG.clear(namesWrap);
      for (let i = 0; i < state.count; i++) {
        if (!state.types[i]) state.types[i] = "human";
        const isCpu = state.types[i] === "cpu";
        const row = BG.el("div", { class: "name-row p" + (i % 6) + (isCpu ? " is-cpu" : "") });
        row.appendChild(BG.el("span", { class: "pdot", text: String(i + 1) }));

        const input = BG.el("input", {
          type: "text",
          maxlength: "18",
          value: state.names[i] || defaultSeatName(i, isCpu ? "cpu" : "human"),
          placeholder: isCpu ? "الكمبيوتر " + (i + 1) : "اسم اللاعب " + (i + 1),
          "aria-label": "اسم اللاعب " + (i + 1),
        });
        input.addEventListener("input", () => { state.names[i] = input.value; });
        row.appendChild(input);

        const typeBtn = BG.el("button", {
          type: "button",
          class: "seat-type" + (isCpu ? " is-cpu" : ""),
          "aria-pressed": isCpu ? "true" : "false",
          title: isCpu ? "تحويل المقعد إلى بشري" : "تحويل المقعد إلى كمبيوتر",
          html: '<span class="seat-icon" aria-hidden="true">' + (isCpu ? "🤖" : "👤") + "</span><span>" + (isCpu ? "كمبيوتر" : "بشري") + "</span>",
        });
        typeBtn.addEventListener("click", () => {
          const next = state.types[i] === "cpu" ? "human" : "cpu";
          state.types[i] = next;
          if (isGenericSeatName(state.names[i], i)) {
            state.names[i] = defaultSeatName(i, next);
          }
          renderNames();
        });
        row.appendChild(typeBtn);
        namesWrap.appendChild(row);
      }
      syncLevelVisibility();
    }

    quickHuman.addEventListener("click", () => {
      state.types = state.types.map(() => "human");
      for (let i = 0; i < state.count; i++) {
        if (isGenericSeatName(state.names[i], i)) state.names[i] = defaultSeatName(i, "human");
      }
      renderNames();
    });
    quickCpu.addEventListener("click", () => {
      for (let i = 0; i < state.count; i++) {
        state.types[i] = i === 0 ? "human" : "cpu";
        if (isGenericSeatName(state.names[i], i)) {
          state.names[i] = defaultSeatName(i, state.types[i]);
        }
      }
      renderNames();
    });
    renderNames();

    const note = BG.el("div", { class: "setup-note" }, [
      BG.el("span", { class: "note-icon", html: icon("i-lock") }),
      BG.el("p", { text: "اللعب محلي على نفس الجهاز، ويمكنك مزج البشر والكمبيوتر في أي مقعد. للعب مع أصدقائك في أي مكان استخدم زر «لعب جماعي» واختر الغرفة العالمية. في الألعاب ذات المعلومات السرّية يبقى المحتوى مخفيًا حتى تضغط زر «إظهار»." }),
    ]);
    moreBody.appendChild(note);

    const actions = BG.el("div", { class: "setup-actions" }, [
      BG.el("button", { type: "button", class: "bg-btn", html: icon("i-book") + "<span>دليل القواعد</span>" }),
      BG.el("button", { type: "button", class: "bg-btn primary big", html: icon("i-dice") + "<span>ابدأ اللعبة</span>" }),
    ]);
    actions.children[0].addEventListener("click", () => BG.openRules(game, state.options));
    actions.children[1].addEventListener("click", () => {
      const players = [];
      let cpuCount = 0;
      const firstHumanIndex = state.types.slice(0, state.count).findIndex((type) => type !== "cpu");
      for (let i = 0; i < state.count; i++) {
        const raw = (state.names[i] || "").trim();
        const type = state.types[i] === "cpu" ? "cpu" : "human";
        const ownsProfile = type === "human" && i === firstHumanIndex;
        const profile = ownsProfile ? BG.playerProfile.get() : BG.playerProfile.defaultFor(i, type === "cpu");
        const chosenName = ownsProfile && profile.name && isGenericSeatName(raw, i)
          ? profile.name
          : raw || (type === "cpu" ? "الكمبيوتر " + (i + 1) : "اللاعب " + (i + 1));
        if (type === "cpu") {
          cpuCount += 1;
          players.push({
            name: chosenName,
            type,
            level: state.level,
            isCpu: true,
            profile,
          });
        } else {
          players.push({
            name: chosenName,
            type: "human",
            level: state.level,
            isCpu: false,
            profile,
            profileColor: ownsProfile ? profile.color : "",
          });
        }
      }
      lastSetup = {
        count: state.count,
        names: players.map((player) => player.name),
        types: players.map((player) => player.type),
        level: state.level,
        options: Object.assign({}, state.options),
      };
      BG.store.set("playerNames", players.map((player) => player.name));
      BG.store.set("setup.v1", { types: state.types.slice(0, state.count), level: state.level });
      startGame(game, players, cpuCount, { options: Object.assign({}, state.options) });
    });
    panel.appendChild(actions);

    els.stage.appendChild(panel);
  }

  /* ------------------------------ السجل ------------------------------ */

  function appendLog(message, kind) {
    const item = BG.el("li", { class: "log-item" + (kind ? " " + kind : "") });
    const time = new Date();
    item.appendChild(BG.el("span", { class: "log-time", text: time.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }) }));
    item.appendChild(BG.el("span", { class: "log-text", html: message }));
    els.gameLog.appendChild(item);
    while (els.gameLog.children.length > 120) els.gameLog.removeChild(els.gameLog.firstChild);
    if (els.gameLog.parentElement) els.gameLog.parentElement.scrollTop = els.gameLog.parentElement.scrollHeight;
  }

  /* ------------------------------ بدء اللعبة ------------------------------ */

  function buildRoster(seats) {
    const sourceSeats = seats || [];
    const firstHumanIndex = sourceSeats.findIndex((seat) => !BG.ai.isCpu(typeof seat === "string" ? null : seat));
    return sourceSeats.map((seat, index) => {
      const item = typeof seat === "string" ? { name: seat } : Object.assign({}, seat);
      const cpu = BG.ai.isCpu(item);
      const profile = BG.playerProfile.normalize(item.profile || (index === firstHumanIndex && !cpu
        ? BG.playerProfile.get()
        : BG.playerProfile.defaultFor(index, cpu)));
      return {
        name: item.name || (cpu ? "الكمبيوتر " + (index + 1) : "اللاعب " + (index + 1)),
        type: cpu ? "cpu" : "human",
        level: BG.ai.level(item.level),
        isCpu: cpu,
        peerId: item.peerId || null,
        profile,
        avatar: BG.playerProfile.avatarEmoji(profile.avatar),
        profileColor: item.profileColor || (!cpu && index === firstHumanIndex ? profile.color : ""),
      };
    });
  }

  function makeNetApi(ctx) {
    return {
      enabled: true,
      boot: false,
      isHost: !!ctx.isHost,
      seat: ctx.seat,
      seats: ctx.seats,
      roomCode: ctx.roomCode || "",
      isCpuSeat(index) {
        const seat = ctx.seats[index];
        return !!(seat && seat.type === "cpu");
      },
      isRemoteSeat(index) {
        const seat = ctx.seats[index];
        if (!seat || seat.type === "cpu") return false;
        return index !== ctx.seat;
      },
      sendState() {
        if (BG.online) BG.online.coopUpdate();
      },
      askRefutation(seat, combo, suggesterName) {
        return BG.online.askRefutation(seat, combo, suggesterName);
      },
      confirmTrade(seat, text) {
        return BG.online.confirmTrade(seat, text);
      },
      auctionBid(seat, payload) {
        return BG.online.auctionBid(seat, payload);
      },
    };
  }

  function startGame(game, seats, cpuCount, options) {
    const opts = options || {};
    const roster = buildRoster(seats);
    BG.playerProfile.setRoster(roster);
    const bots = typeof cpuCount === "number" ? cpuCount : roster.filter((seat) => seat.isCpu).length;
    currentOptions = Object.assign({}, (game.options && game.options.defaults) || {}, opts.options || {});
    destroyInstance();
    BG.clear(els.stage);
    BG.clear(els.gameLog);
    els.btnNew.hidden = false;
    els.gameStatus.textContent = "جارٍ اللعب";
    els.gameStatus.className = "game-status live";
    updateFullscreenHud();
    els.gameLogCard.hidden = false;

    gameMount = BG.el("div", { class: "game-mount", hidden: !!opts.skipCreate });
    els.stage.appendChild(gameMount);
    if (BG.fx) BG.fx.screenEnter(gameMount);
    applyGameScale();
    syncTurnBeacon();

    // في وضع المشاهدة تبقى اللوحة مرئية لكن بلا أي تفاعل.
    // بعد نهاية اللعبة نسمح بالتفاعل مع أزرار النتيجة (مثل تفاصيل الحساب).
    const guardSpectate = (event) => {
      if (!currentNet || !currentNet.spectate) return;
      if (netOver()) return;
      event.stopPropagation();
      if (event.cancelable && event.type !== "pointerdown" && event.type !== "wheel" && event.type !== "touchstart" && event.type !== "touchmove") {
        event.preventDefault();
      }
    };
    gameMount.addEventListener("click", guardSpectate, true);
    gameMount.addEventListener("dblclick", guardSpectate, true);
    gameMount.addEventListener("keydown", guardSpectate, true);
    gameMount.addEventListener("pointerdown", guardSpectate, true);
    gameMount.addEventListener("submit", guardSpectate, true);

    const netCtx = opts.net || null;
    currentNet = netCtx;
    let instanceLog = true;

    const api = {
      stage: gameMount,
      players: roster.map((seat) => Object.assign({}, seat)),
      cpuCount: bots,
      options: currentOptions,
      toast: BG.toast,
      log(message, kind) {
        if (!instanceLog) return;
        if (currentApi && currentApi.net && currentApi.net.boot) return;
        appendLog(message, kind);
        if (netCtx && BG.online && BG.online.active) BG.online.relayLog(message, kind);
      },
      rules: () => BG.openRules(game, currentOptions),
      setStatus(text, tone) {
        els.gameStatus.textContent = text;
        els.gameStatus.className = "game-status" + (tone ? " " + tone : " live");
      },
      gameOver(o) {
        if (netCtx) {
          BG.online.gameOver(o || {});
          return;
        }
        showGameOver(o || {}, false);
      },
      newGame() {
        if (isOnlineGame()) BG.online.returnToLobby();
        else openSetup(game, lastSetup);
      },
      back: goLibrary,
      finished: false,
    };
    api.net = netCtx ? makeNetApi(netCtx) : null;
    currentApi = api;

    if (!opts.skipCreate) {
      if (opts.importState) instanceLog = false;
      createInstance(game, netCtx, opts.importState || null);
      instanceLog = true;
      if (!netCtx) startSaveTimer();
    }

    // تحريك القطع في الألعاب التي لا تدير حركتها بنفسها.
    if (stopPieceObserver) { stopPieceObserver(); stopPieceObserver = null; }
    if (BG.fx && BG.fx.observePieces) {
      const own = { ludo: 1, snakes: 1, checkers: 1, mancala: 1, monopoly: 1, cluedo: 1, uno: 1, pandemic: 1 };
      stopPieceObserver = BG.fx.observePieces(gameMount, { skip: !!own[game.id] });
    }
    if (BG.windows) BG.windows.attach(gameMount, game.id);

    return { api, mount: gameMount, roster };
  }

  function createInstance(game, netCtx, importState) {
    if (!currentApi || !gameMount) return null;
    if (instance && typeof instance.destroy === "function") {
      try { instance.destroy(); } catch (err) { console.warn(err); }
    }
    instance = null;
    BG.clear(gameMount);
    if (currentApi.net && importState) currentApi.net.boot = true;
    const wasActive = BG.online && BG.online.active;
    try {
      instance = game.create(gameMount, currentApi) || null;
      if (instance && importState && typeof instance.netLoad === "function") {
        BG.closeDialogs();
        instance.netLoad(importState);
        /* نُطفئ boot قبل netResume كي تسمح autoAllowed للذكاء بجدولة دوره فورًا. */
        if (currentApi.net) currentApi.net.boot = false;
        if (typeof instance.netResume === "function" && !(netCtx && netCtx.spectate)) instance.netResume();
      }
    } catch (err) {
      console.error(err);
      gameMount.innerHTML = '<div class="fatal-error">حدث خطأ أثناء تشغيل اللعبة. <button class="bg-btn" onclick="location.reload()">إعادة التحميل</button></div>';
      BG.toast("تعذّر تشغيل اللعبة", "warn");
      instance = null;
    }
    if (currentApi.net) currentApi.net.boot = false;
    if (!wasActive && BG.online && BG.online.active && netCtx) {
      // لا شيء: الإدارة عبر online
    }
    gameMount.hidden = false;
    if (BG.windows) BG.windows.refresh();
    return instance;
  }

  function applyRosterProfile(player, seat) {
    if (!player || !seat || !BG.playerProfile) return;
    const profile = BG.playerProfile.normalize(seat.profile);
    player.profile = profile;
    player.avatar = BG.playerProfile.avatarEmoji(profile.avatar);
    player.profileColor = seat.profileColor || "";
    if (!seat.profileColor) return;
    if (typeof player.color === "string") player.color = seat.profileColor;
    else if (player.color && typeof player.color === "object" && typeof player.color.css === "string") {
      player.color.css = seat.profileColor;
    }
  }


  function showGameOver(o, online) {
    const data = Object.assign({ title: "انتهت اللعبة", text: "", winner: "", standings: [] }, o || {});
    const finished = currentApi;
    if (finished) finished.finished = true;
    if (!online) clearSave();
    if (BG.fx) {
      const won = data.tone !== "lose";
      BG.fx.result({
        icon: data.icon || "🏆",
        title: data.title,
        text: data.winner || "",
        tone: won ? "win" : "lose",
      });
      if (won) BG.fx.win();
      else BG.fx.lose();
    }
    const body = BG.el("div", { class: "gameover-wrap" });
    body.appendChild(BG.el("div", { class: "gameover-icon", text: data.icon || "🏆" }));
    body.appendChild(BG.el("h3", { text: data.title }));
    if (data.text) body.appendChild(BG.el("p", { class: "gameover-text", html: data.text }));
    if (data.winner) body.appendChild(BG.el("div", { class: "gameover-winner", text: data.winner }));
    if (data.standings && data.standings.length) {
      const list = BG.el("ol", { class: "gameover-list" });
      data.standings.forEach((s) => {
        list.appendChild(BG.el("li", {}, [
          BG.el("span", { text: s.name }),
          BG.el("strong", { text: String(s.value) }),
        ]));
      });
      body.appendChild(list);
    }
    els.gameStatus.textContent = "انتهت";
    els.gameStatus.className = "game-status over";
    const rematchLabel = BG.online && BG.online.isHost ? "🔄 إعادة اللعبة" : "🔄 طلب إعادة";
    const actions = online
      ? [{ label: "المكتبة", value: "library" }, { label: "الغرفة", value: "lobby" }, { label: rematchLabel, value: "rematch", primary: true }]
      : [{ label: "المكتبة", value: "library" }, { label: "لعبة جديدة", value: "new", primary: true }];
    const handle = BG.openDialog({
      title: data.title,
      body,
      actions,
    });
    gameOverHandle = handle;
    handle.promise.then((value) => {
      if (gameOverHandle === handle) gameOverHandle = null;
      if (value === "new") openSetup(currentGame, lastSetup);
      else if (value === "lobby") { if (BG.online) BG.online.returnToLobby(); }
      else if (value === "rematch") { if (BG.online) BG.online.requestRematch(); }
      else if (value === "library") goLibrary();
    });
  }

  function closeGameOver() {
    const handle = gameOverHandle;
    gameOverHandle = null;
    if (!handle) return;
    try { handle.close(); } catch (err) { /* ignore */ }
  }

  /* ------------------------------ الشبكة ------------------------------ */

  function findLocalSeat(seats) {
    const self = BG.net ? BG.net.selfId : "";
    if (!self) return -1;
    return (seats || []).findIndex((seat) => seat && seat.peerId && seat.peerId === self);
  }

  function startNetworkGame(payload) {
    const game = BG.byId[payload.gameId];
    if (!game) {
      BG.toast("اللعبة المطلوبة غير متاحة.", "warn");
      return null;
    }
    closeGameOver();
    const seats = payload.seats || [];
    const localSeat = findLocalSeat(seats);
    destroyInstance();
    currentOptions = Object.assign({}, (game.options && game.options.defaults) || {}, payload.options || {});
    prepareGameView(game);
    els.gameStatus.textContent = "غرفة " + (payload.roomCode || (BG.net && BG.net.roomCode) || "");
    els.gameStatus.className = "game-status live";
    els.gameLogCard.hidden = false;
    BG.clear(els.gameLog);
    history.replaceState(null, "", "#" + game.id);

    const ctx = {
      isHost: !!(BG.net && BG.net.isHost),
      seat: localSeat,
      seats,
      roomCode: payload.roomCode || (BG.net && BG.net.roomCode) || "",
    };
    const result = startGame(game, seats, seats.filter((seat) => seat.type === "cpu").length, {
      net: ctx,
      skipCreate: true,
      options: payload.options || null,
    });
    currentNet = ctx;
    if (BG.online) {
      BG.online.begin({
        game,
        seats,
        localSeat,
        isHost: ctx.isHost,
        api: result && result.api,
        mount: result && result.mount,
        options: currentOptions,
      });
    }
    return ctx;
  }

  function netBeginHost() {
    if (!isOnlineGame() || !currentNet || !currentNet.isHost) return false;
    if (instance) return true;
    const created = createInstance(currentGame, currentNet, null);
    if (created && BG.online) BG.online.hostStarted(created);
    return !!created;
  }

  function applyGameScale() {
    try {
      if (!gameMount) return;
      const id = currentGame ? currentGame.id : "";
      const w = window.innerWidth;
      if (w < 980) {
        gameMount.classList.add("is-mobile-scaled");
      } else {
        gameMount.classList.remove("is-mobile-scaled");
      }
      if (id === "monopoly") {
        // لوحة مونوبولي مربعة ومكتفية بعرضها؛ نفعّل نمط الهاتف فقط على الشاشات الضيقة.
        if (w < 700) gameMount.classList.add("is-mono-mobile");
        else gameMount.classList.remove("is-mono-mobile");
      } else if ((id === "catan" || id === "risk" || id === "ttr" || id === "carcassonne" || id === "scrabble" || id === "cluedo" || id === "pandemic" || id === "uno" || id === "tavla" || id === "waraq") && w < 1100) {
        gameMount.classList.add("is-mono-mobile");
      } else {
        gameMount.classList.remove("is-mono-mobile");
      }
    } catch (e) {}
  }

  window.addEventListener("resize", applyGameScale);
  window.addEventListener("orientationchange", applyGameScale);

  function netActivate(state) {
    if (!currentGame || !currentNet) return false;
    if (!state) return false;
    if (currentNet) currentNet.spectate = false;
    if (gameMount) gameMount.removeAttribute("data-spectate");
    if (!instance) {
      const created = createInstance(currentGame, currentNet, state);
      if (!created) return false;
    } else {
      BG.closeDialogs({ keep: "[data-sync-keep]" });
      if (typeof instance.netLoad !== "function") return false;
      instance.netLoad(state);
      if (typeof instance.netResume === "function") instance.netResume();
    }
    if (gameMount) gameMount.hidden = false;
    if (BG.online) BG.online.showWaiting(false);
    return true;
  }

  /**
   * وضع المشاهدة: يُحمَّل أحدث snapshot للوحة لكن يبقى الجهاز بلا صلاحية لعب.
   * لا تُعرض معلومات اللاعب النشط السرّية لأن كل لعبة تعرض أوراق المقعد المحلي فقط.
   */
  function netSpectate(state) {
    if (!currentGame || !currentNet) return false;
    if (!state) return false;
    currentNet.spectate = true;
    BG.closeDialogs({ keep: "[data-sync-keep]" });
    if (!instance) {
      const created = createInstance(currentGame, currentNet, state);
      if (!created) return false;
    } else if (typeof instance.netLoad === "function") {
      instance.netLoad(state);
    } else {
      return false;
    }
    if (gameMount) {
      gameMount.hidden = false;
      gameMount.setAttribute("data-spectate", "1");
    }
    return true;
  }

  function netSetSpectate(on) {
    if (!currentNet) return;
    currentNet.spectate = !!on;
    if (gameMount) {
      if (on) gameMount.setAttribute("data-spectate", "1");
      else gameMount.removeAttribute("data-spectate");
    }
  }

  function netDeactivate() {
    if (instance && typeof instance.destroy === "function") {
      try { instance.destroy(); } catch (err) { console.warn(err); }
    }
    instance = null;
    // أبقِ حاوية اللعبة موجودة كي يمكن إعادة بنائها عند عودة الدور لهذا الضيف.
    if (gameMount) {
      BG.clear(gameMount);
      gameMount.hidden = true;
    }
    if (BG.online) BG.online.showWaiting(true);
  }

  function netReceiveState(payload) {
    if (!instance || !payload || !payload.state) return false;
    if (typeof instance.netLoad !== "function") return false;
    BG.closeDialogs({ keep: "[data-sync-keep]" });
    instance.netLoad(payload.state);
    return true;
  }

  function netSnapshot() {
    if (!instance || typeof instance.netSnapshot !== "function") return null;
    try { return instance.netSnapshot(); } catch (err) { console.warn(err); return null; }
  }

  function netSeat() {
    if (!instance || typeof instance.netSeat !== "function") return -1;
    try { return instance.netSeat(); } catch (err) { return -1; }
  }

  function netOver() {
    if (!instance || typeof instance.netOver !== "function") return false;
    try { return !!instance.netOver(); } catch (err) { return false; }
  }

  function netResume() {
    if (instance && typeof instance.netResume === "function") instance.netResume();
  }

  /* إعادة تشغيل مؤقّتات الكمبيوتر بعد تحميل لقطة شبكية. المضيف مسؤول عن مقاعد
     الكمبيوتر دائمًا، حتى إن كان مقعده هو نفسه مستبدلًا (وضع المشاهدة بعد الغياب). */
  function netResumeAI() {
    if (!instance || !currentNet || !currentNet.isHost) return false;
    if (typeof instance.netResume !== "function") return false;
    try {
      instance.netResume();
      return true;
    } catch (err) {
      console.warn(err);
      return false;
    }
  }

  function setMountVisible(visible) {
    if (gameMount) gameMount.hidden = !visible;
  }

  function getLogCount() {
    return els.gameLog ? els.gameLog.children.length : 0;
  }

  /* تبديل متحكّم مقعد أثناء اللعب (بشري ↔ كمبيوتر): نعدّل لقطة الحالة نفسها، فيعمل مع كل الألعاب
     لأنها تخزّن players[i].isCpu/type/level/name في حالتها. */
  function netPatchPlayer(index, patch) {
    if (!instance || (typeof instance.netSnapshot !== "function" && typeof instance.saveSnapshot !== "function") || typeof instance.netLoad !== "function") return false;
    const snap = fullSnapshot();
    if (!snap || !Array.isArray(snap.players) || !snap.players[index]) return false;
    const p = snap.players[index];
    if (patch.cpu !== undefined) {
      p.isCpu = !!patch.cpu;
      p.type = patch.cpu ? "cpu" : "human";
    }
    if (patch.level) p.level = patch.level;
    if (patch.name) p.name = patch.name;
    try {
      BG.closeDialogs({ keep: "[data-sync-keep]" });
      instance.netLoad(snap);
      /* المضيف يجب أن يستأنف الكمبيوتر حتى وهو مشاهد بعد استبدال مقعده مؤقتًا. */
      const hostRunsAi = !!(currentNet && currentNet.isHost);
      if (typeof instance.netResume === "function" && (hostRunsAi || !(currentNet && currentNet.spectate))) {
        instance.netResume();
      }
    } catch (err) {
      console.warn(err);
      return false;
    }
    if (currentApi && currentApi.players && currentApi.players[index]) {
      const roster = currentApi.players[index];
      if (patch.cpu !== undefined) { roster.isCpu = !!patch.cpu; roster.type = patch.cpu ? "cpu" : "human"; }
      if (patch.level) roster.level = patch.level;
      if (patch.name) roster.name = patch.name;
    }
    return true;
  }

  function updatePlayerProfile(index, value) {
    if (!currentApi || !currentApi.players || !currentApi.players[index]) return false;
    const profile = BG.playerProfile.normalize(value);
    const roster = currentApi.players[index];
    roster.profile = profile;
    roster.avatar = BG.playerProfile.avatarEmoji(profile.avatar);
    roster.profileColor = profile.color;
    const hostRunsAi = !!(currentNet && currentNet.isHost);
    if (instance && (typeof instance.netSnapshot === "function" || typeof instance.saveSnapshot === "function") && typeof instance.netLoad === "function" && (hostRunsAi || !(currentNet && currentNet.spectate))) {
      try {
        const snapshot = fullSnapshot();
        const player = snapshot && snapshot.players && snapshot.players[index];
        if (player) applyRosterProfile(player, roster);
        if (snapshot) {
          instance.netLoad(snapshot);
          if (typeof instance.netResume === "function") instance.netResume();
        }
      } catch (err) { /* يظل الملف محفوظًا حتى لو لم تدعم اللعبة تحديثًا فوريًا. */ }
    }
    return true;
  }

  /* إعادة بناء نسخة اللعبة لمقعد محلي جديد (تبديل مواقع اللاعبين أثناء اللعب) */
  function netRebuild(newSeat) {
    if (!currentGame || !currentNet) return false;
    const snap = fullSnapshot();
    currentNet.seat = newSeat;
    if (currentApi && currentApi.net) currentApi.net.seat = newSeat;
    if (!snap) return false;
    return !!createInstance(currentGame, currentNet, snap);
  }

  /* ترقية هذا الجهاز إلى مضيف أثناء اللعب (نقل الاستضافة) من آخر حالة معروفة */
  function netPromoteToHost(snapshot) {
    if (!currentGame || !currentNet) return false;
    currentNet.isHost = true;
    currentNet.spectate = false;
    if (currentApi && currentApi.net) currentApi.net.isHost = true;
    if (gameMount) gameMount.removeAttribute("data-spectate");
    const state = snapshot || fullSnapshot();
    const created = createInstance(currentGame, currentNet, state);
    if (!created) return false;
    if (gameMount) gameMount.hidden = false;
    return true;
  }

  function netSetRole(isHost, seat) {
    if (!currentNet) return;
    currentNet.isHost = !!isHost;
    if (Number.isInteger(seat)) currentNet.seat = seat;
    if (currentApi && currentApi.net) {
      currentApi.net.isHost = !!isHost;
      if (Number.isInteger(seat)) currentApi.net.seat = seat;
    }
  }

  BG.app = {
    netPatchPlayer,
    updatePlayerProfile,
    netRebuild,
    netPromoteToHost,
    netSetRole,
    showGameOver,
    closeGameOver,
    startNetworkGame,
    netBeginHost,
    netActivate,
    netSpectate,
    netSetSpectate,
    netDeactivate,
    netReceiveState,
    netSnapshot,
    netFullSnapshot: fullSnapshot,
    netSeat,
    netOver,
    netResume,
    netResumeAI,
    setMountVisible,
    appendLog,
    goLibrary,
    openSetup,
    resumeSaved,
    readSave,
    saveProgress,
    clearSave,
    getLogCount,
    get instance() { return instance; },
    get game() { return currentGame; },
    get net() { return currentNet; },
    get api() { return currentApi; },
    get options() { return currentOptions; },
    get online() { return isOnlineGame(); },
  };
})();
