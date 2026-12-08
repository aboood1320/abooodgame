/* ==========================================================================
   ألعاب الطاولة — اللعب الجماعي
   لوبي الغرف، تبادل الدور بين الأجهزة، وشاشات الانتظار
   ========================================================================== */
(function () {
  "use strict";

  const BG = (window.BG = window.BG || {});
  const U = BG.util;
  const esc = (value) => U.escape(value);

  const state = {
    inRoom: false,
    inGame: false,
    hostReady: false,
    busy: false,
    name: "",
    lobbyGame: "",
    seatCount: 0,
    level: "normal",
    config: null,
    game: null,
    seats: [],
    localSeat: -1,
    isHost: false,
    api: null,
    mount: null,
    overlay: null,
    waiting: null,
    hud: null,
    hostTimer: null,
    guestTimer: null,
    readyTimer: null,
    pendingReady: new Set(),
    lastSeat: -1,
    lastHash: "",
    lastGuestHash: "",
    lastGuestSeat: -1,
    lastGuestOver: false,
    activeGuest: false,
    spectating: false,
    coopMode: false,
    spectateSeat: -1,
    spectateAt: 0,
    spectateTimer: null,
    pendingSpectate: null,
    initialized: false,
    overShown: false,
    synced: Object.create(null),
    askSeq: 0,
    pendingAsks: new Map(),
    pendingRefutes: new Map(),
    pendingTrades: new Map(),
    pendingAuctions: new Map(),
    starting: false,
    pendingInvite: "",
    inviteTried: false,
    autoCreateLanRoom: false,
    optionsByGame: Object.create(null),
    away: Object.create(null),
    lastJoin: null,
    chipKey: "",
    reclaimId: "",
    wake: null,
    lastAlertSeat: -1,
    titleTimer: null,
    baseTitle: "",
    connState: "online",
    notify: false,
    rematchStarting: false,
    rematchPending: null,
    rematchTimer: null,
    inviteFromUrl: false,
    lastOverPayload: null,
    startPayload: null,
    startPayloadAt: 0,
    lastStartPing: 0,
    startRetryCount: 0,
    lastTurnPulse: 0,
    syncSentAt: 0,
    lastActiveStateAt: 0,
    needSyncAt: 0,
    needSyncTimer: null,
    guestWatchTimer: null,
    hostSaveAt: 0,
    hostAway: false,
    msgWindows: Object.create(null),
    afk: {
      running: false,
      bound: false,
      tickTimer: null,
      returnTimer: null,
      lastActivityAt: 0,
      lastMoveAt: 0,
      warning: false,
      replaced: false,
      returning: false,
      deadline: 0,
      lastLeft: 10,
      seat: -1,
      dialog: null,
      icon: null,
      title: null,
      text: null,
      meter: null,
      number: null,
      note: null,
      button: null,
    },
  };

  const HOST_SAVE_KEY = "bg.netHostSave";
  const HOST_SAVE_TTL = 2 * 60 * 60 * 1000;
  const HOST_SAVE_EVERY_MS = 3000;
  const TURN_PULSE_MS = 8000;
  const SYNC_RESEND_MS = 12000;
  const NEED_SYNC_COOLDOWN = 2500;
  const START_GRACE_MS = 20000;
  const MSG_WINDOW_MS = 1000;
  const MSG_LIMIT = 60;
  const MSG_TYPE_LIMIT = 24;
  const MAX_LOG_CHARS = 500;
  const AFK_IDLE_MS = 20000;
  const AFK_WARN_MS = 10000;
  const AFK_TICK_MS = 250;
  let msgPruneAt = 0;

  /** نص قصير آمن للاستخدام داخل HTML أو السمات. */
  function cleanText(value, max) {
    return String(value == null ? "" : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
      .slice(0, max || 120);
  }

  /** سجلّ اللعبة يسمح بالتنسيق البسيط فقط، مع منع أي وسوم أو سمات خطرة. */
  function safeLogHTML(value) {
    return cleanText(value, MAX_LOG_CHARS)
      .replace(/<(\/?)(b|strong|em|i|br|span)\b[^>]*>/gi, (match, close, tag) => "<" + close + tag.toLowerCase() + ">")
      .replace(/<(?!\/?(?:b|strong|em|i|br|span)>)[^>]*>/gi, "")
      .replace(/javascript\s*:/gi, "");
  }

  function safeLogKind(value) {
    const kind = cleanText(value, 16).toLowerCase();
    return kind === "good" || kind === "warn" || kind === "accent" ? kind : "";
  }

  /** حدّ رسائل لكل مرسل: يمنع طرفًا واحدًا من إغراق الغرفة أو تعطيل الواجهة. */
  function allowMessage(from, type) {
    if (!from) return true;
    const now = Date.now();
    if (now - msgPruneAt > 30000) {
      msgPruneAt = now;
      Object.keys(state.msgWindows).forEach((key) => {
        if (!state.msgWindows[key] || now - state.msgWindows[key].at > 30000) delete state.msgWindows[key];
      });
    }
    let bucket = state.msgWindows[from];
    if (!bucket || now - bucket.at > MSG_WINDOW_MS) {
      bucket = state.msgWindows[from] = { at: now, count: 0, types: Object.create(null) };
    }
    bucket.count += 1;
    bucket.types[type] = (bucket.types[type] || 0) + 1;
    if (bucket.count > MSG_LIMIT) return false;
    if ((type === "state" || type === "need-sync" || type === "log") && bucket.types[type] > MSG_TYPE_LIMIT) return false;
    return true;
  }

  /* منع انطفاء الشاشة أثناء اللعب الجماعي: انطفاء الجوال هو أكثر أسباب انقطاع الاتصال */
  async function acquireWake() {
    try {
      if (!navigator.wakeLock || state.wake || document.visibilityState !== "visible") return;
      state.wake = await navigator.wakeLock.request("screen");
      state.wake.addEventListener("release", () => { state.wake = null; });
    } catch (err) { state.wake = null; }
  }

  function releaseWake() {
    try { if (state.wake) state.wake.release(); } catch (err) { /* ignore */ }
    state.wake = null;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.inGame) acquireWake();
  });

  function clearAway() {
    Object.keys(state.away).forEach((key) => {
      clearTimeout(state.away[key].timer);
      delete state.away[key];
    });
  }

  function netActive() {
    return !!(BG.net && BG.net.role);
  }

  function gameDef(id) {
    return BG.byId[id] || null;
  }

  function currentGameDef() {
    return gameDef(state.lobbyGame) || BG.games[0] || null;
  }

  function isCoopGame() {
    const game = currentGameDef();
    return !!(game && game.coop);
  }

  /* ------------------------------ خيارات اللعبة ------------------------------ */

  function optionsFor(gameId) {
    const game = gameDef(gameId);
    const defaults = Object.assign({}, (game && game.options && game.options.defaults) || {});
    const saved = state.optionsByGame[gameId];
    return Object.assign(defaults, saved || {});
  }

  function rememberOptions(gameId, values) {
    if (!gameId) return;
    state.optionsByGame[gameId] = Object.assign(optionsFor(gameId), values || {});
  }

  function optionsSummary(game, values) {
    if (!game || !game.options) return "";
    const opts = values || optionsFor(game.id);
    try {
      return typeof game.options.summary === "function" ? String(game.options.summary(opts) || "") : "";
    } catch (err) {
      return "";
    }
  }

  function normalizeChoices(list) {
    return (list || []).map((item) => (item && typeof item === "object" ? item : { value: item, label: String(item) }));
  }

  function coerceChoice(field, raw) {
    const list = normalizeChoices(field.choices);
    for (let i = 0; i < list.length; i++) {
      if (String(list[i].value) === String(raw)) {
        const value = list[i].value;
        return typeof value === "string" && /^-?\d+$/.test(value) ? Number(value) : value;
      }
    }
    if (raw === "true") return true;
    if (raw === "false") return false;
    return raw;
  }

  function optionsPanelHTML(game) {
    const spec = game && game.options;
    if (!spec || !Array.isArray(spec.fields) || !spec.fields.length) {
      return '<p class="net-note net-options-empty">هذه اللعبة تُلعب بقواعدها القياسية بلا خيارات إضافية.</p>';
    }
    const values = optionsFor(game.id);
    const fields = spec.fields.filter((field) => typeof field.when !== "function" || field.when(values));
    const rows = fields.map((field) => {
      const key = field.key;
      const label = '<span class="net-option-label">' + esc(field.label || key) + "</span>";
      const hint = field.hint ? '<small class="net-option-hint">' + esc(field.hint) + "</small>" : "";
      if (field.type === "toggle") {
        const on = !!values[key];
        return (
          '<div class="net-option is-toggle">' + label +
          '<button type="button" class="fx-switch' + (on ? " on" : "") + '" role="switch" aria-checked="' + (on ? "true" : "false") +
          '" aria-label="' + esc(field.label || key) + '" data-net-option="' + esc(key) + '" data-net-toggle="1"><span></span></button>' +
          hint + "</div>"
        );
      }
      const choices = normalizeChoices(field.choices);
      if (field.type === "seg") {
        return (
          '<div class="net-option is-wide">' + label +
          '<div class="net-seg" role="group" aria-label="' + esc(field.label || key) + '">' +
          choices.map((choice) => {
            const active = String(values[key]) === String(choice.value);
            return '<button type="button" class="' + (active ? "is-active" : "") + '" aria-pressed="' + (active ? "true" : "false") +
              '" data-net-option="' + esc(key) + '" data-net-value="' + esc(String(choice.value)) + '">' + esc(choice.label) + "</button>";
          }).join("") +
          "</div>" + hint + "</div>"
        );
      }
      return (
        '<div class="net-option">' + label +
        '<select data-net-option="' + esc(key) + '">' +
        choices.map((choice) =>
          '<option value="' + esc(String(choice.value)) + '"' + (String(values[key]) === String(choice.value) ? " selected" : "") + ">" + esc(choice.label) + "</option>"
        ).join("") +
        "</select>" + hint + "</div>"
      );
    });
    const summary = optionsSummary(game, values);
    return (
      '<div class="net-options-head"><span class="net-kicker">خيارات اللعبة</span>' +
      '<small>' + esc(spec.hint || "تُطبَّق على كل اللاعبين في هذه الغرفة.") + "</small></div>" +
      '<div class="net-options-grid">' + rows.join("") + "</div>" +
      (summary ? '<p class="net-option-summary">' + esc(summary) + "</p>" : "")
    );
  }

  function bindOptionsPanel(box) {
    if (!box) return;
    const game = currentGameDef();
    const spec = game && game.options;
    if (!spec) return;

    function apply(key, raw, toggle) {
      const values = optionsFor(game.id);
      const candidates = (spec.fields || []).filter((item) =>
        item.key === key && (typeof item.when !== "function" || item.when(values))
      );
      const field = candidates.find((item) =>
        normalizeChoices(item.choices).some((choice) => String(choice.value) === String(raw))
      ) || candidates[0];
      if (!field) return;
      if (toggle || field.type === "toggle") values[key] = !values[key];
      else values[key] = coerceChoice(field, raw);
      if (typeof spec.onChange === "function") {
        try { spec.onChange(values, key); } catch (err) { /* تجاهل */ }
      }
      rememberOptions(game.id, values);
      box.innerHTML = optionsPanelHTML(game);
      if (BG.fx) BG.fx.sound("select");
      broadcastConfig();
    }

    box.addEventListener("click", (event) => {
      const btn = event.target.closest ? event.target.closest("[data-net-option]") : null;
      if (!btn) return;
      const key = btn.getAttribute("data-net-option");
      if (btn.hasAttribute("data-net-toggle")) apply(key, null, true);
      else if (btn.hasAttribute("data-net-value")) apply(key, btn.getAttribute("data-net-value"), false);
    });
    box.addEventListener("change", (event) => {
      const sel = event.target.closest ? event.target.closest("select[data-net-option]") : null;
      if (!sel) return;
      apply(sel.getAttribute("data-net-option"), sel.value, false);
    });
  }

  function seatName(index) {
    const seat = state.seats[index];
    return seat ? seat.name : "لاعب";
  }

  function isCpuSeat(index) {
    const seat = state.seats[index];
    return !!(seat && seat.type === "cpu");
  }

  function localName() {
    return seatName(state.localSeat);
  }

  function savedName() {
    let netName = "";
    try {
      netName = localStorage.getItem("bg.netName") || "";
    } catch (err) { /* ignore */ }
    if (netName) return netName;
    return BG.playerProfile ? BG.playerProfile.cleanName(BG.playerProfile.get().name) : "";
  }

  function saveName() {
    try { localStorage.setItem("bg.netName", state.name); } catch (err) { /* ignore */ }
  }

  /* ------------------------------ استئناف الجلسة ------------------------------ */

  const RESUME_KEY = "bg.netResume";
  const RESUME_TTL = 2 * 60 * 60 * 1000;
  const RESUME_RELOAD_MS = 120000;

  function saveResume(overrides) {
    if (!BG.net || !BG.net.roomCode) return;
    const data = {
      code: String(BG.net.roomCode || "").toUpperCase(),
      name: state.name || savedName() || "اللاعب",
      mode: BG.net.mode || "cloud",
      inGame: !!(state.inGame || (overrides && overrides.inGame)),
      host: !!(state.isHost || (overrides && overrides.host)),
      /* نحتفظ بالمعرّف القديم حتى يثبت استرداد المقعد، كي تنجح إعادة المحاولة بعد تحديث آخر. */
      peerId: state.reclaimId || (BG.net && BG.net.selfId) || "",
      at: Date.now(),
    };
    try { localStorage.setItem(RESUME_KEY, JSON.stringify(data)); } catch (err) { /* ignore */ }
  }

  /** لقطة المضيف تبقى على جهازه فقط، وتسمح له باستعادة الغرفة/الطاولة بعد إعادة تحميل الصفحة. */
  function readHostSave() {
    try {
      const raw = localStorage.getItem(HOST_SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const code = String((data && data.code) || "").toUpperCase();
      const inGame = !data || data.inGame !== false;
      if (!/^[A-Z0-9]{4,8}$/.test(code) || !data.gameId || (inGame && !data.snap)) {
        localStorage.removeItem(HOST_SAVE_KEY);
        return null;
      }
      if (!Number.isFinite(data.at) || Date.now() - data.at > HOST_SAVE_TTL || !gameDef(data.gameId)) {
        localStorage.removeItem(HOST_SAVE_KEY);
        return null;
      }
      return Object.assign({}, data, { code, inGame });
    } catch (err) {
      return null;
    }
  }

  function clearHostSave() {
    try { localStorage.removeItem(HOST_SAVE_KEY); } catch (err) { /* ignore */ }
    state.hostSaveAt = 0;
  }

  function saveHostSnapshot(force) {
    if (!state.isHost || !state.inRoom || state.overShown || !BG.net || !BG.net.roomCode) return false;
    const now = Date.now();
    if (!force && now - state.hostSaveAt < HOST_SAVE_EVERY_MS) return false;
    const inGame = !!(state.inGame && state.game);
    const gameId = inGame ? state.game.id : (state.lobbyGame || (state.config && state.config.gameId) || "");
    if (!gameId || !gameDef(gameId)) return false;
    const snapshot = inGame && BG.app && BG.app.netSnapshot ? BG.app.netSnapshot() : null;
    if (inGame && !snapshot) return false;
    const sourceSeats = inGame ? state.seats : buildSeats(gameId, state.seatCount, state.level);
    if (!sourceSeats || !sourceSeats.length) return false;
    state.hostSaveAt = now;
    const seats = sourceSeats.map((seat) => ({
      name: seat && seat.name ? String(seat.name).slice(0, 24) : "لاعب",
      type: seat && seat.type === "cpu" ? "cpu" : "human",
      isCpu: !!(seat && seat.type === "cpu"),
      level: seat && seat.level ? String(seat.level) : "normal",
      peerId: seat && seat.peerId ? String(seat.peerId) : null,
      profile: seat && seat.profile ? seat.profile : null,
      proxyFor: seat && seat.proxyFor ? String(seat.proxyFor).slice(0, 24) : null,
    }));
    const localSeat = inGame
      ? state.localSeat
      : seats.findIndex((seat) => seat.peerId && seat.peerId === BG.net.selfId);
    const data = {
      code: String(BG.net.roomCode || "").toUpperCase(),
      at: now,
      inGame,
      gameId,
      seats,
      localSeat: localSeat >= 0 ? localSeat : 0,
      level: state.level,
      seatCount: state.seatCount || seats.length,
      lobbyGame: state.lobbyGame || gameId,
      owner: state.owner || state.name || "",
      options: inGame ? ((state.config && state.config.options) || null) : optionsFor(gameId),
      snap: inGame ? snapshot : null,
    };
    try {
      localStorage.setItem(HOST_SAVE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      /* قد تمتلئ مساحة التخزين في لقطات ضخمة؛ نكتفي بالاستئناف من الغرفة دون اللعبة. */
      return false;
    }
  }

  function readResume() {
    try {
      const raw = localStorage.getItem(RESUME_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const code = String((data && data.code) || "").toUpperCase();
      if (!/^[A-Z0-9]{4,8}$/.test(code)) {
        localStorage.removeItem(RESUME_KEY);
        return null;
      }
      if (!Number.isFinite(data.at) || Date.now() - data.at > RESUME_TTL) {
        localStorage.removeItem(RESUME_KEY);
        return null;
      }
      return Object.assign({}, data, { code });
    } catch (err) { return null; }
  }

  function clearResume() {
    try { localStorage.removeItem(RESUME_KEY); } catch (err) { /* ignore */ }
    clearHostSave();
  }

  function clearInviteParam() {
    if (!state.inviteFromUrl) return;
    state.inviteFromUrl = false;
    try {
      const url = new URL(location.href);
      if (!url.searchParams.has("join")) return;
      url.searchParams.delete("join");
      url.searchParams.delete("autocreate");
      history.replaceState(history.state, "", url.toString());
    } catch (err) { /* ignore */ }
  }

  function pageWasReloaded() {
    try {
      const nav = performance.getEntriesByType("navigation")[0];
      return !!(nav && nav.type === "reload");
    } catch (err) { return false; }
  }

  function resumeBannerHTML() {
    const saved = readResume();
    if (!saved) return "";
    const canHost = !!(saved.host && readHostSave());
    const mins = Math.max(0, Math.round((Date.now() - saved.at) / 60000));
    const when = mins < 1 ? "قبل لحظات" : mins === 1 ? "قبل دقيقة" : "قبل " + mins + " دقيقة";
    return (
      '<section class="net-resume" role="status">' +
      '<span class="net-resume-icon" aria-hidden="true">↩️</span>' +
      '<div class="net-resume-copy"><strong>' + (canHost ? "غرفتك السابقة " : "لديك جلسة سابقة في الغرفة ") + '<b dir="ltr">' + esc(saved.code) + "</b></strong>" +
      "<small>" + (saved.inGame ? (canHost ? "لعبة جارية — ستُستعاد الطاولة على هذا الجهاز." : "لعبة جارية — يمكنك العودة إلى مقعدك.") : "غرفة انتظار ما زالت مفتوحة.") + " · " + when + "</small></div>" +
      '<div class="net-resume-actions">' +
      '<button type="button" class="bg-btn small primary" data-net-resume>' + (canHost ? "استعادة الغرفة" : "استئناف") + "</button>" +
      '<button type="button" class="bg-btn small ghost" data-net-resume-clear>تجاهل</button>' +
      "</div></section>"
    );
  }

  /* ============================== اللوبي ============================== */

  function ensureOverlay() {
    if (state.overlay && document.body.contains(state.overlay)) return state.overlay;
    const overlay = BG.el("div", { class: "net-overlay", role: "dialog", "aria-modal": "true", "aria-label": "اللعب الجماعي" });
    overlay.innerHTML = '<div class="net-lobby"><button class="net-close" type="button" aria-label="إغلاق">✕</button><div class="net-lobby-body"></div></div>';
    document.body.appendChild(overlay);
    overlay.querySelector(".net-close").addEventListener("click", () => {
      hideOverlay();
      if (state.inGame) return;
      shutdown();
    });
    overlay.addEventListener("click", (event) => {
      if (event.target !== overlay) return;
      hideOverlay();
      if (!state.inGame) shutdown();
    });
    state.overlay = overlay;
    return overlay;
  }

  function showOverlay() {
    const overlay = ensureOverlay();
    overlay.classList.add("show");
    document.body.classList.add("net-locked");
    renderLobby();
  }

  function hideOverlay() {
    if (state.overlay) state.overlay.classList.remove("show");
    document.body.classList.remove("net-locked");
  }

  /** مغادرة الغرفة بعد تأكيد. اللعب الجماعي يقطع الجلسة للآخرين إن كان اللاعب مضيفًا. */
  function requestLeave(title) {
    if (!state.inRoom && !state.inGame) {
      shutdown();
      if (BG.app) BG.app.goLibrary();
      return;
    }
    const peers = (BG.net && BG.net.peers) || [];
    const others = Math.max(0, peers.length - 1);
    let body;
    if (state.inGame && state.isHost) {
      body = "أنت المضيف. إن غادرت الآن ستنتهي الجلسة لجميع اللاعبين وتعودون إلى المكتبة.";
    } else if (state.inGame) {
      body = "ستغادر الطاولة الآن. تستمر الجلسة عند بقية اللاعبين، ويمكنك العودة بالدعوة نفسها.";
    } else if (state.isHost && others > 0) {
      body = "أنت المضيف. إن غادرت ستُغلق الغرفة على اللاعبين المتصلين.";
    } else {
      body = "هل تريد مغادرة الغرفة والعودة إلى المكتبة؟";
    }
    BG.confirm(title || "مغادرة الغرفة", body, "نعم، غادر", "ابقَ").then((ok) => {
      if (!ok) return;
      hideOverlay();
      shutdown();
      if (BG.app) BG.app.goLibrary();
    });
  }

  function openLobby() {
    state.name = state.name || savedName() || "اللاعب";
    if (state.inGame) {
      BG.toast("أنت داخل لعبة جماعية بالفعل. استخدم «خروج» لإنهاء الجلسة.", "warn");
      return;
    }
    if (state.inRoom) {
      showOverlay();
      return;
    }
    showOverlay();
  }

  function lobbyHumanPeers() {
    const peers = (BG.net && BG.net.peers) || [];
    return peers.slice().sort((a, b) => (b.host ? 1 : 0) - (a.host ? 1 : 0));
  }

  function clampSeatCount(game, value) {
    if (!game) return 0;
    const humans = Math.min(lobbyHumanPeers().length, game.maxPlayers);
    const min = Math.max(game.minPlayers || 2, humans, 2);
    const max = game.maxPlayers || 4;
    const allowed = Array.isArray(game.counts) && game.counts.length
      ? game.counts.map(Number).filter((count) => Number.isInteger(count) && count >= min && count <= max)
      : Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => min + index);
    if (!allowed.length) return Math.min(max, Math.max(min, Number(value) || min));
    const wanted = Number(value) || min;
    return allowed.reduce((best, count) =>
      Math.abs(count - wanted) < Math.abs(best - wanted) ? count : best,
      allowed[0]
    );
  }

  function availableSeatCounts(game, humans) {
    if (!game) return [];
    const min = Math.max(game.minPlayers || 2, humans || 0, 2);
    const max = game.maxPlayers || 4;
    const source = Array.isArray(game.counts) && game.counts.length
      ? game.counts.map(Number)
      : Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => min + index);
    return source.filter((count, index) => Number.isInteger(count) && count >= min && count <= max && source.indexOf(count) === index).sort((a, b) => a - b);
  }

  /* فتح لوحة المضيف. إن لم تكن وحدة online-host.js محمّلة (نسخة قديمة مخزّنة، أو ملف لم يُرفع) نحمّلها الآن
     بدل أن يبقى الزر بلا أثر بصمت. */
  function openHostPanel() {
    if (BG.onlineHost) {
      BG.onlineHost.openPanel();
      return;
    }
    if (state.hostModuleLoading) return;
    state.hostModuleLoading = true;
    const script = document.createElement("script");
    script.src = "js/online-host.js?v=" + Date.now();
    script.onload = () => {
      state.hostModuleLoading = false;
      if (BG.onlineHost) BG.onlineHost.openPanel();
      else BG.toast("تعذّر تشغيل لوحة المضيف.", "warn");
    };
    script.onerror = () => {
      state.hostModuleLoading = false;
      BG.toast("ملف لوحة المضيف (js/online-host.js) غير موجود على الخادم — ارفعه ثم أعد تحميل الصفحة بقوة.", "warn");
    };
    document.head.appendChild(script);
  }

  /* ترتيب مقاعد اللاعبين (يعدّله المضيف من لوحة التحكم) */
  function orderPeers(list) {
    return BG.onlineHost && BG.onlineHost.orderPeers ? BG.onlineHost.orderPeers(list) : list;
  }

  function buildSeats(gameId, count, level) {
    const game = gameDef(gameId);
    if (!game) return [];
    const humans = orderPeers(lobbyHumanPeers()).slice(0, game.maxPlayers);
    const total = clampSeatCount(game, count);
    const seats = humans.map((peer, index) => {
      const profile = BG.playerProfile.normalize(peer.profile || (peer.id === BG.net.selfId
        ? BG.playerProfile.get()
        : BG.playerProfile.defaultFor(index, false)));
      return {
        name: peer.name || "لاعب " + (index + 1),
        type: "human",
        level,
        isCpu: false,
        peerId: peer.id,
        profile,
        profileColor: peer.profile ? profile.color : peer.id === BG.net.selfId ? profile.color : "",
      };
    });
    while (seats.length < total) {
      const index = seats.length;
      seats.push({
        name: "الكمبيوتر " + (index + 1),
        type: "cpu",
        level,
        isCpu: true,
        peerId: null,
        profile: BG.playerProfile.defaultFor(index, true),
      });
    }
    return seats;
  }

  function publishSelfProfile() {
    if (!BG.net || !BG.net.selfId || !BG.playerProfile) return;
    const profile = BG.playerProfile.get();
    BG.net.setPeerProfile(BG.net.selfId, profile);
    if (BG.net.isHost) BG.net.broadcast({ t: "profile", peerId: BG.net.selfId, profile });
    else BG.net.send({ t: "profile", profile });
  }

  function updateSeatProfile(peerId, value) {
    if (!peerId) return;
    const profile = BG.playerProfile.normalize(value);
    const update = (seats) => {
      if (!Array.isArray(seats)) return -1;
      const index = seats.findIndex((seat) => seat && seat.peerId === peerId);
      if (index >= 0) {
        seats[index].profile = profile;
        seats[index].profileColor = profile.color;
      }
      return index;
    };
    update(state.config && state.config.seats);
    const index = update(state.seats);
    if (index >= 0 && state.inGame && BG.app && BG.app.updatePlayerProfile) BG.app.updatePlayerProfile(index, profile);
  }

  function startDisabledReason() {
    if (!state.inRoom) return "لست داخل غرفة.";
    const game = currentGameDef();
    if (!game) return "اختر لعبة.";
    const humans = lobbyHumanPeers();
    if (humans.length < 1) return "لا يوجد لاعبون.";
    if (BG.net.peers.length > 1 && !BG.net.ready()) return "انتظر اكتمال اتصال اللاعبين…";
    return "";
  }

  function renderLobby() {
    if (!state.overlay) return;
    const body = state.overlay.querySelector(".net-lobby-body");
    if (!body) return;
    if (!state.inRoom) {
      body.innerHTML = lobbyFormHTML();
      bindLobbyForm(body);
      if (BG.onlineHost) BG.onlineHost.decorateForm(body);
      return;
    }
    body.innerHTML = lobbyRoomHTML();
    bindLobbyRoom(body);
    updateLobbyPings();
    saveHostSnapshot();
  }

  function lobbyFormHTML() {
    const cloud = BG.net.mode === "cloud";
    const web = BG.net.mode === "web";
    const resume = resumeBannerHTML();
    const modeTabs =
      '<div class="net-modes" role="tablist" aria-label="نوع الاتصال">' +
      '<button type="button" class="net-mode-btn' + (cloud ? " is-on" : "") + '" data-net-mode="cloud" role="tab" aria-selected="' + cloud + '">' +
      '<span aria-hidden="true">🌍</span><strong>لعب عالمي</strong><small>مع أي لاعب في العالم عبر الإنترنت</small></button>' +
      '<button type="button" class="net-mode-btn' + (web ? " is-on" : "") + '" data-net-mode="web" role="tab" aria-selected="' + web + '">' +
      '<span aria-hidden="true">🏫</span><strong>الوضع المدرسي</strong><small>يعمل على أجهزة المدارس والشبكات المقيّدة</small></button>' +
      '<button type="button" class="net-mode-btn' + (!cloud && !web ? " is-on" : "") + '" data-net-mode="lan" role="tab" aria-selected="' + (!cloud && !web) + '">' +
      '<span aria-hidden="true">📶</span><strong>شبكة محلية</strong><small>على نفس شبكة Wi-Fi بلا إنترنت</small></button>' +
      "</div>";

    const status = '<div class="net-status" data-net-status role="status" aria-live="polite"></div>';
    const profile = BG.playerProfile ? BG.playerProfile.get() : null;
    const profileAvatar = BG.playerProfile ? BG.playerProfile.avatarHTML(profile, "net-profile-avatar") : "";
    const profileName = BG.playerProfile ? BG.playerProfile.cleanName(profile.name) : "";
    const nameField =
      '<div class="net-profile-card" data-net-profile-card>' +
      '<span class="net-profile-avatar-wrap" data-net-profile-avatar title="' + esc(profileName || "ملف اللاعب") + '">' + profileAvatar + "</span>" +
      '<label class="net-profile-main"><span class="net-profile-label">اسمك على الطاولة</span>' +
      '<input data-net-name type="text" maxlength="18" value="' + esc(state.name) + '" placeholder="اسم اللاعب" autocomplete="nickname" /></label>' +
      '<button type="button" class="bg-btn small net-profile-edit" data-net-profile-open aria-label="تعديل ملف اللاعب"><span aria-hidden="true">✏️</span><span>ملفي</span></button>' +
      "</div>";

    if (!cloud) {
      return (
        '<div class="net-lobby-head">' +
        '<span class="net-kicker">' + (web ? "🏫 الوضع المدرسي — يعمل حتى مع الشبكات المقيّدة" : "📶 لعب عبر الشبكة المحلية") + "</span>" +
        "<h2>" + (web ? "العب مع أصدقائك حتى لو كانت أجهزتكم مقيّدة" : "اجلس إلى الطاولة مع من حولك") + "</h2>" +
        (web
          ? "<p>أنشئ غرفة وشارك الرمز مع زملائك، أو انضم برمز من أربعة أحرف. لا يحتاج إلا أن يفتح هذا الموقع: كل شيء يمرّ عبر موقعنا نفسه باتصال عادي، بلا برامج ولا إعدادات ولا حسابات. الاستجابة أبطأ قليلًا من اللعب العالمي، لكنها كافية لألعاب الطاولة.</p>"
          : "<p>أنشئ غرفة على هذا الجهاز، أو انضم برمز من أربعة أحرف. الاتصال عبر خادم اللعب المحلي، بلا حسابات وبلا إنترنت.</p>") +
        "</div>" +
        resume +
        modeTabs +
        nameField +
        (web ? "" : lanPanelHTML()) +
        '<div class="net-split">' +
        '<section class="net-card net-card-host">' +
        '<h3>إنشاء غرفة</h3><p>ستكون المضيف وصاحب الطاولة، وتختار اللعبة والمقاعد.</p>' +
        '<button type="button" class="bg-btn primary big" data-net-create>إنشاء غرفة جديدة</button>' +
        "</section>" +
        '<section class="net-card net-card-join">' +
        '<h3>الانضمام برمز</h3><p>اطلب الرمز من المضيف ثم أدخله هنا.</p>' +
        '<div class="net-join-row"><input data-net-code type="text" maxlength="8" inputmode="latin" placeholder="ABCD" aria-label="رمز الغرفة" value="' + esc(state.pendingInvite || "") + '" /><button type="button" class="bg-btn primary" data-net-join>انضم</button></div>' +
        "</section>" +
        "</div>" +
        (web ? '<p class="net-hint">🏫 جميع اللاعبين يفتحون هذا الموقع نفسه ويضغطون «الوضع المدرسي» ثم يدخلون الرمز — لا حاجة لأي برنامج أو إعداد. الغرفة تُحذف تلقائيًا إذا غاب المضيف.</p>' : "") +
        (web ? relayBoxHTML() : "") +
        status +
        '<p class="net-hint"' + (web ? " hidden" : "") + '>💡 للعب على أجهزة مختلفة على نفس الشبكة: على جهاز المضيف شغّل الملف <code>start-lan.bat</code> (أو <code>node board-games/server.js</code>) ثم افتح على كل جهاز العنوان الذي يظهر في نافذته. اللعب يمرّ عبر المضيف نفسه فلا حاجة لإنترنت.</p>'
      );
    }

    return (
      '<div class="net-lobby-head">' +
      '<span class="net-kicker">🌍 لعب عالمي عبر الإنترنت</span>' +
      "<h2>اجلس إلى الطاولة مع أي لاعب في العالم</h2>" +
      "<p>أنشئ غرفة وشارك رابط الدعوة، أو انضم برمز من أربعة أحرف، أو استخدم المطابقة السريعة للعثور على خصم خلال ثوانٍ. الاتصال مشفّر نقطة بنقطة عبر WebRTC، بلا حسابات.</p>" +
      "</div>" +
      resume +
      modeTabs +
      nameField +
      '<div class="net-split">' +
      '<section class="net-card net-card-host">' +
      '<h3>إنشاء غرفة خاصة</h3><p>ستكون المضيف وصاحب الطاولة، وتختار اللعبة والمقاعد وترسل الرابط لمن تريد.</p>' +
      '<button type="button" class="bg-btn primary big" data-net-create>إنشاء غرفة جديدة</button>' +
      "</section>" +
      '<section class="net-card net-card-join">' +
      '<h3>الانضمام برمز أو دعوة</h3><p>الصق الرمز من المضيف، أو افتح رابط الدعوة مباشرة.</p>' +
      '<div class="net-join-row"><input data-net-code type="text" maxlength="8" inputmode="latin" placeholder="ABCD" aria-label="رمز الغرفة" value="' + esc(state.pendingInvite || "") + '" /><button type="button" class="bg-btn primary" data-net-join>انضم</button></div>' +
      "</section>" +
      "</div>" +
      '<section class="net-quick">' +
      '<div class="net-quick-copy"><strong>⚡ مطابقة سريعة</strong><span>ابحث عن غرفة مفتوحة الآن، أو افتح واحدة ليجدك لاعب آخر تلقائيًا.</span></div>' +
      '<button type="button" class="bg-btn big net-quick-btn" data-net-quick>ابحث عن خصم</button>' +
      "</section>" +
      turnBoxHTML() +
      status +
      '<p class="net-hint">🔒 تُنشأ الغرف عبر خدمة إشارات عالمية، ثم تنتقل بيانات اللعب مباشرة بين الأجهزة. لا تُخزَّن حالة اللعبة على أي خادم.</p>'
    );
  }

  /* إعداد عنوان خدمة الغرف للوضع المدرسي (ضروري على GitHub Pages لأنه لا يشغّل دوال) */
  function relayBoxHTML() {
    const missing = BG.net.relayMissing && BG.net.relayMissing();
    const current = (BG.net.getRelayUrl && BG.net.getRelayUrl()) || "";
    return (
      '<details class="net-advanced"' + (missing ? " open" : "") + '><summary>🔧 إعداد خدمة الغرف' + (missing ? " — مطلوب هنا" : "") + "</summary>" +
      '<p class="net-note">' +
      (missing
        ? "هذا الموقع مستضاف على GitHub Pages وهو لا يشغّل خدمة غرف. اكتب عنوان نسخة الموقع على Netlify (مثل https://اسم-موقعك.netlify.app) وسيُحفظ هنا ويكون جزءًا من رابط الدعوة تلقائيًا."
        : "يعمل الوضع المدرسي عبر خدمة الغرف هذه. لا تغيّرها إلا إن استضفت خدمةً خاصة بك.") +
      "</p>" +
      '<label class="net-field"><span>عنوان خدمة الغرف</span><input data-relay-url type="url" dir="ltr" value="' + esc(current) + '" placeholder="https://your-site.netlify.app" /></label>' +
      '<div class="net-join-row"><button type="button" class="bg-btn small primary" data-relay-save>حفظ</button><button type="button" class="bg-btn small" data-relay-clear>مسح</button></div>' +
      "</details>"
    );
  }

  function turnBoxHTML() {
    const t = (BG.net.getTurn && BG.net.getTurn()) || {};
    const urls = Array.isArray(t.urls) ? t.urls.join(" ") : (t.urls || "");
    return (
      '<details class="net-advanced"><summary>⚙️ إعدادات الاتصال المتقدمة (خادم TURN)</summary>' +
      '<p class="net-note">إذا فشل الاتصال بين لاعبين على شبكات مختلفة (بيانات الجوال أو شبكات الشركات) أضف خادم TURN. يُحفظ على جهازك فقط ويجب ضبطه على جميع اللاعبين.</p>' +
      '<label class="net-field"><span>العنوان (turn:… أو turns:…)</span><input data-turn-urls type="text" dir="ltr" value="' + esc(urls) + '" placeholder="turn:example.com:3478" /></label>' +
      '<div class="net-controls-grid">' +
      '<label class="net-field"><span>اسم المستخدم</span><input data-turn-user type="text" dir="ltr" value="' + esc(t.username || "") + '" /></label>' +
      '<label class="net-field"><span>كلمة المرور</span><input data-turn-pass type="password" dir="ltr" value="' + esc(t.credential || "") + '" /></label>' +
      "</div>" +
      '<div class="net-join-row"><button type="button" class="bg-btn small primary" data-turn-save>حفظ</button><button type="button" class="bg-btn small" data-turn-clear>مسح</button></div>' +
      "</details>"
    );
  }

  /** فشل في الوضع العالمي (غالبًا جهاز مدرسي يحجب WebRTC/الخوادم الخارجية): نعرض زرّ التبديل للوضع المدرسي. */
  function offerSchoolMode(status, message, code) {
    if (!status || !document.body.contains(status)) return;
    if (BG.net.mode !== "cloud") {
      status.className = "net-status is-error";
      status.textContent = message;
      return;
    }
    status.className = "net-status is-error";
    status.innerHTML = esc(message) + ' <button type="button" class="bg-btn small primary" data-net-switch-web>🏫 جرّب الوضع المدرسي (يعمل على أجهزة المدارس)</button>';
    const button = status.querySelector("[data-net-switch-web]");
    if (button) {
      button.addEventListener("click", () => {
        if (state.busy) return;
        BG.net.setMode("web");
        if (code) state.pendingInvite = code;
        renderLobby();
        BG.toast("تم التبديل إلى الوضع المدرسي. يجب أن يستخدمه الجميع معًا.", "good");
      });
    }
  }

  /* ============================== الشبكة المحلية: عنوان جهاز المضيف ============================== */

  const LAN_HOST_KEY = "bg.lanHost";

  function savedLanHost() {
    try { return localStorage.getItem(LAN_HOST_KEY) || ""; } catch (err) { return ""; }
  }

  function rememberLanHost(value) {
    try { localStorage.setItem(LAN_HOST_KEY, String(value || "").trim()); } catch (err) { /* ignore */ }
  }

  /** يحوّل ما يكتبه اللاعب (192.168.1.5 أو http://192.168.1.5:8790/board-games/) إلى صفحة اللعب على جهاز المضيف. */
  function lanPageUrl(value, code) {
    let text = String(value || "").trim();
    if (!text) return "";
    text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
    text = text.split(/[/?#]/)[0].trim();
    if (!text) return "";
    /* localhost على جهاز آخر يعني ذلك الجهاز نفسه، لا جهاز المضيف. */
    if (/^(localhost|127\.|0\.0\.0\.0|\[?::1?\]?$)/i.test(text)) return "";
    if (!/^[a-z0-9.-]+(:\d{1,5})?$/i.test(text)) return "";
    if (!/:\d{1,5}$/.test(text)) text += ":8790";
    const port = (text.match(/:(\d{1,5})$/) || [])[1];
    if (port && (Number(port) < 1 || Number(port) > 65535)) return "";
    try {
      const url = new URL("http://" + text + "/board-games/");
      url.searchParams.set("mode", "lan");
      const room = String(code || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (room.length >= 4) url.searchParams.set("join", room);
      return url.toString();
    } catch (err) {
      return "";
    }
  }

  function lanPanelHTML() {
    return (
      '<div class="net-lan-panel" data-net-lan-panel>' +
      '<div class="net-lan-state" data-net-lan-state>جارٍ فحص خادم اللعب المحلي…</div>' +
      '<div class="net-lan-open" data-net-lan-open hidden>' +
      '<label class="net-field"><span>عنوان جهاز المضيف على الشبكة</span>' +
      '<input data-net-lan-host type="text" dir="ltr" inputmode="url" autocomplete="off" placeholder="192.168.1.50:8790" value="' + esc(savedLanHost()) + '" /></label>' +
      '<button type="button" class="bg-btn primary" data-net-lan-go>فتح صفحة اللعب</button>' +
      "</div>" +
      '<p class="net-hint" data-net-lan-hint hidden>💡 <code>localhost</code> يعني هذا الجهاز نفسه؛ على الأجهزة الأخرى أدخل عنوان جهاز المضيف الظاهر في نافذة الخادم (مثل <code>192.168.1.50:8790</code>).</p>' +
      "</div>"
    );
  }

  function bindLanPanel(body) {
    const panel = body.querySelector("[data-net-lan-panel]");
    if (!panel) return;
    const stateEl = panel.querySelector("[data-net-lan-state]");
    const openWrap = panel.querySelector("[data-net-lan-open]");
    const hint = panel.querySelector("[data-net-lan-hint]");
    const hostInput = panel.querySelector("[data-net-lan-host]");
    const go = panel.querySelector("[data-net-lan-go]");
    const codeInput = body.querySelector("[data-net-code]");

    const openHost = () => {
      const url = lanPageUrl(hostInput.value, codeInput ? codeInput.value : "");
      if (!url) {
        BG.toast("أدخل عنوان جهاز المضيف مثل 192.168.1.50:8790 (بلا localhost).", "warn");
        hostInput.focus();
        return;
      }
      rememberLanHost(hostInput.value);
      location.href = url;
    };
    if (go) go.addEventListener("click", openHost);
    if (hostInput) {
      hostInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") openHost();
      });
    }

    BG.net.lanInfo().then((info) => {
      if (!document.body.contains(panel) || state.inRoom) return;
      if (info) {
        stateEl.innerHTML = "✅ خادم اللعب المحلي جاهز على هذا الجهاز.";
        if (info.urls && info.urls.length) {
          const line = document.createElement("div");
          line.className = "net-lan-urls";
          line.innerHTML = "افتح على الأجهزة الأخرى: " + info.urls.map((u) => "<code>" + esc(u) + "</code>").join(" أو ") + " ثم أدخل رمز الغرفة.";
          stateEl.appendChild(line);
        }
        openWrap.hidden = true;
        hint.hidden = true;
      } else {
        stateEl.textContent = "⚠️ هذه الصفحة ليست على خادم اللعب المحلي.";
        openWrap.hidden = false;
        hint.hidden = false;
      }
    });
  }

  async function offerLanServer(status, message) {
    if (!status || !document.body.contains(status)) return;
    const accepted = await BG.confirm(
      "تعذّر إنشاء غرفة محلية",
      "لا يوجد خادم لعب محلي متاح. هل تريد خطوات تشغيله على جهاز المضيف؟ بعد تشغيل start-lan.bat ستُفتح صفحة المضيف وتُنشئ الغرفة تلقائيًا.",
      "نعم، اعرض الخطوات",
      "ليس الآن"
    );
    if (!document.body.contains(status)) return;
    status.className = "net-status is-error";
    if (!accepted) {
      status.textContent = message || "تعذّر الاتصال بخادم اللعب المحلي.";
      return;
    }
    const info = await BG.net.lanInfo();
    if (!document.body.contains(status)) return;
    status.innerHTML =
      '<span>المتصفح لا يستطيع تشغيل ملفات الجهاز مباشرة. على جهاز المضيف شغّل <code>start-lan.bat</code>؛ سيفتح الملف صفحة المضيف وينشئ الغرفة تلقائيًا بعد جاهزية الخادم.</span>' +
      '<br><span>على الأجهزة الأخرى افتح عنوان جهاز المضيف الظاهر في نافذة الخادم — وليس <code>localhost</code> — ثم أدخل رمز الغرفة.</span>' +
      (info
        ? '<br><a class="bg-btn small primary" href="' + esc(location.origin + "/board-games/?mode=lan&autocreate=1") + '" target="_blank" rel="noopener">فتح صفحة المضيف على هذا الجهاز</a>'
        : '<div class="net-lan-open">' +
          '<label class="net-field"><span>عنوان جهاز المضيف على الشبكة</span>' +
          '<input data-net-lan-host2 type="text" dir="ltr" inputmode="url" autocomplete="off" placeholder="192.168.1.50:8790" value="' + esc(savedLanHost()) + '" /></label>' +
          '<button type="button" class="bg-btn small primary" data-net-lan-go2>فتح صفحة اللعب</button>' +
          "</div>") +
      '<p class="net-hint">💡 <code>localhost</code> يعني هذا الجهاز نفسه، لذلك لا يعمل على جهاز آخر.</p>';
    if (!info) {
      const input = status.querySelector("[data-net-lan-host2]");
      const btn = status.querySelector("[data-net-lan-go2]");
      const go = () => {
        const url = lanPageUrl(input.value, "");
        if (!url) {
          BG.toast("أدخل عنوان جهاز المضيف مثل 192.168.1.50:8790 (بلا localhost).", "warn");
          input.focus();
          return;
        }
        rememberLanHost(input.value);
        location.href = url;
      };
      btn.addEventListener("click", go);
      input.addEventListener("keydown", (event) => {
        if (event.key === "Enter") go();
      });
    }
  }

  async function autoCreateLanRoom() {
    const body = state.overlay && state.overlay.querySelector(".net-lobby-body");
    if (!body) return;
    const status = body.querySelector("[data-net-status]");
    const create = body.querySelector("[data-net-create]");
    if (!status || !create) return;

    const controls = Array.from(body.querySelectorAll("[data-net-create], [data-net-join], [data-net-mode]"));
    controls.forEach((control) => { control.disabled = true; });
    status.className = "net-status is-busy";
    status.textContent = "جارٍ انتظار جاهزية الخادم المحلي؛ ستُنشأ الغرفة تلقائيًا…";

    const startedAt = Date.now();
    /* صفحة المضيف تُخدَم من الخادم نفسه، لذا يظهر /lan-info فورًا. الانتظار الطويل
       هنا يجعل جهازًا آخر يفتح رابط المضيف عالقًا 90 ثانية بلا سبب. */
    while (Date.now() - startedAt < 5000) {
      if (!document.body.contains(body) || state.inRoom || BG.net.mode !== "lan") return;
      const info = await BG.net.lanInfo();
      if (info) {
        controls.forEach((control) => { control.disabled = false; });
        create.click();
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }

    controls.forEach((control) => { control.disabled = false; });
    if (!document.body.contains(status)) return;
    status.className = "net-status is-error";
    status.textContent = "هذه الصفحة ليست على خادم اللعب المحلي. أدخل عنوان جهاز المضيف في الأعلى (مثل 192.168.1.50:8790) ثم اضغط «فتح صفحة اللعب»، أو شغّل start-lan.bat على جهاز المضيف.";
  }

  function bindLobbyForm(body) {
    const nameInput = body.querySelector("[data-net-name]");
    const codeInput = body.querySelector("[data-net-code]");
    const status = body.querySelector("[data-net-status]");
    const create = body.querySelector("[data-net-create]");
    const join = body.querySelector("[data-net-join]");
    const quick = body.querySelector("[data-net-quick]");
    const modeButtons = Array.from(body.querySelectorAll("[data-net-mode]"));
    const resumeBtn = body.querySelector("[data-net-resume]");
    const resumeClear = body.querySelector("[data-net-resume-clear]");
    const profileOpen = body.querySelector("[data-net-profile-open]");

    if (resumeBtn) {
      resumeBtn.addEventListener("click", () => {
        if (state.busy) return;
        const saved = readResume();
        if (saved && saved.host && readHostSave()) resumeHostSession(saved);
        else resumeSession(saved);
      });
    }
    if (resumeClear) {
      resumeClear.addEventListener("click", () => {
        clearResume();
        renderLobby();
        BG.toast("تم تجاهل الجلسة السابقة.");
      });
    }

    if (profileOpen) {
      profileOpen.addEventListener("click", () => {
        if (BG.openFxSettings) BG.openFxSettings("profile");
      });
    }

    nameInput.addEventListener("input", () => {
      state.name = nameInput.value.trim() || "اللاعب";
      saveName();
    });
    if (codeInput) {
      codeInput.addEventListener("input", () => {
        codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      });
    }

    function busy(flag, text) {
      create.disabled = flag;
      join.disabled = flag;
      if (quick) quick.disabled = flag;
      modeButtons.forEach((button) => { button.disabled = flag; });
      if (status) {
        status.className = "net-status" + (flag ? " is-busy" : "");
        status.textContent = text || "";
      }
    }

    modeButtons.forEach((button) => {
      button.addEventListener("click", () => {
        if (state.busy) return;
        const next = button.getAttribute("data-net-mode");
        if (!next || next === BG.net.mode) return;
        BG.net.setMode(next);
        renderLobby();
      });
    });

    const turnSave = body.querySelector("[data-turn-save]");
    const relaySave = body.querySelector("[data-relay-save]");
    const relayClear = body.querySelector("[data-relay-clear]");
    if (relaySave) {
      relaySave.addEventListener("click", () => {
        const value = body.querySelector("[data-relay-url]").value;
        const ok = BG.net.setRelayUrl(value);
        BG.toast(ok ? (value.trim() ? "حُفظ عنوان خدمة الغرف." : "مُسح العنوان.") : "العنوان غير صالح — يجب أن يبدأ بـ https://", ok ? "good" : "warn");
        if (ok) renderLobby();
      });
    }
    if (relayClear) {
      relayClear.addEventListener("click", () => {
        BG.net.setRelayUrl("");
        BG.toast("مُسح عنوان خدمة الغرف.");
        renderLobby();
      });
    }
    const turnClear = body.querySelector("[data-turn-clear]");
    if (turnSave) {
      turnSave.addEventListener("click", () => {
        const urls = (body.querySelector("[data-turn-urls]").value || "").trim();
        if (!urls) { BG.net.setTurn(null); BG.toast("تم مسح إعداد TURN."); return; }
        const saved = BG.net.setTurn({
          urls,
          username: body.querySelector("[data-turn-user]").value.trim(),
          credential: body.querySelector("[data-turn-pass]").value,
        });
        BG.toast(saved ? "حُفظ خادم TURN على هذا الجهاز." : "عنوان TURN غير صالح (يبدأ بـ turn: أو turns:).", saved ? "good" : "warn");
      });
    }
    if (turnClear) {
      turnClear.addEventListener("click", () => {
        BG.net.setTurn(null);
        ["[data-turn-urls]", "[data-turn-user]", "[data-turn-pass]"].forEach((sel) => { body.querySelector(sel).value = ""; });
        BG.toast("تم مسح إعداد TURN.");
      });
    }

    if (BG.net.mode === "lan") bindLanPanel(body);

    create.addEventListener("click", async () => {
      if (state.busy) return;
      /* على صفحة غير مخدومة من خادم اللعب المحلي: لا نحاول اتصالًا سيفشل،
         بل نعرض خطوات التشغيل وعنوان جهاز المضيف مباشرة. */
      if (BG.net.mode === "lan") {
        const lan = await BG.net.lanInfo();
        if (!lan) {
          offerLanServer(status, "");
          return;
        }
      }
      state.busy = true;
      busy(true, BG.net.mode === "cloud" ? "جارٍ فتح غرفة على الشبكة العالمية…" : "جارٍ إنشاء الغرفة والاتصال…");
      let failure = null;
      try {
        const msg = await BG.net.createRoom(state.name);
        state.inRoom = true;
        state.isHost = true;
        state.reclaimId = "";
        state.lobbyGame = state.lobbyGame || (BG.games[0] && BG.games[0].id) || "";
        state.seatCount = clampSeatCount(currentGameDef(), state.seatCount);
        renderLobby();
        BG.net.ensureHostConnections();
        if (msg && msg.peers) renderLobby();
      } catch (err) {
        failure = (err && err.message) || "تعذّر إنشاء الغرفة.";
      } finally {
        state.busy = false;
        busy(false, "");
      }
      if (failure) {
        if (BG.net.mode === "lan") offerLanServer(status, failure);
        else {
          BG.toast(failure, "warn");
          offerSchoolMode(status, failure, "");
        }
      }
    });

    join.addEventListener("click", async () => {
      if (state.busy) return;
      const code = (codeInput.value || "").trim().toUpperCase();
      if (code.length < 4) {
        BG.toast("أدخل رمز الغرفة المكوّن من أربعة أحرف.", "warn");
        codeInput.focus();
        return;
      }
      /* على جهاز آخر: انتقل أولًا إلى صفحة اللعب على جهاز المضيف ثم انضم بالرمز. */
      if (BG.net.mode === "lan") {
        const lan = await BG.net.lanInfo();
        if (!lan) {
          const hostInput = body.querySelector("[data-net-lan-host]");
          const url = lanPageUrl(hostInput ? hostInput.value : "", code);
          if (!url) {
            if (status) {
              status.className = "net-status is-error";
              status.innerHTML = "هذه الصفحة ليست على خادم اللعب المحلي. أدخل عنوان جهاز المضيف (مثل <code>192.168.1.50:8790</code>) ثم اضغط «انضم».";
            }
            if (hostInput) hostInput.focus();
            return;
          }
          rememberLanHost(hostInput.value);
          location.href = url;
          return;
        }
      }
      state.busy = true;
      busy(true, "جارٍ الانضمام إلى الغرفة…");
      let joinFailure = null;
      try {
        await BG.net.joinRoom(code, state.name);
        state.inRoom = true;
        state.reclaimId = "";
        state.lastJoin = { code, name: state.name };
        state.pendingInvite = "";
        renderLobby();
      } catch (err) {
        joinFailure = (err && err.message) || "تعذّر الانضمام.";
        BG.toast(joinFailure, "warn");
      } finally {
        state.busy = false;
        busy(false, "");
      }
      if (joinFailure) offerSchoolMode(status, joinFailure, code);
    });

    if (quick) {
      quick.addEventListener("click", async () => {
        if (state.busy || BG.net.mode !== "cloud") return;
        state.busy = true;
        busy(true, "جارٍ البحث عن غرفة مفتوحة…");
        try {
          const msg = await BG.net.quickMatch(state.name);
          state.inRoom = true;
          state.reclaimId = "";
          if (msg && !msg.host) state.lastJoin = { code: msg.code, name: state.name };
          state.lobbyGame = state.lobbyGame || (BG.games[0] && BG.games[0].id) || "";
          state.seatCount = clampSeatCount(currentGameDef(), state.seatCount);
          renderLobby();
          if (msg && msg.host) BG.toast("لم نجد غرفة مفتوحة، ففتحنا لك واحدة. شارك الرابط لينضم إليك صديق.", "good");
          else BG.toast("وُجدت غرفة! أنت الآن مع المضيف.", "good");
        } catch (err) {
          busy(false, "");
          BG.toast(err.message || "تعذّرت المطابقة السريعة.", "warn");
        } finally {
          state.busy = false;
          busy(false, "");
        }
      });
    }

    if (codeInput) {
      codeInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") join.click();
      });
    }

    if (state.pendingInvite && !state.inviteTried) {
      state.inviteTried = true;
      if (status) {
        status.className = "net-status is-busy";
        status.textContent = "دعوة من صديق: جارٍ الانضمام إلى الغرفة " + state.pendingInvite + "…";
      }
      setTimeout(() => { if (!state.inRoom) join.click(); }, 450);
    }
  }

  function lobbyRoomHTML() {
    const code = (BG.net && BG.net.roomCode) || "----";
    const host = !!(BG.net && BG.net.isHost);
    const cloud = BG.net.mode === "cloud";
    const game = currentGameDef();
    const peers = lobbyHumanPeers();
    const seats = host ? buildSeats(state.lobbyGame, state.seatCount, state.level) : (state.config && state.config.seats) || [];
    const humans = Math.min(peers.length, game ? game.maxPlayers : peers.length);
    const spectators = Math.max(0, peers.length - humans);
    const disabledReason = startDisabledReason();
    const gamesOptions = BG.games.map((item) => '<option value="' + item.id + '"' + (item.id === state.lobbyGame ? " selected" : "") + ">" + esc(item.name) + "</option>").join("");
    const countOptions = game
      ? (() => {
          const counts = availableSeatCounts(game, humans);
          const current = clampSeatCount(game, state.seatCount || counts[0]);
          const list = counts.map((n) =>
            '<option value="' + n + '"' + (n === current ? " selected" : "") + ">" + n + " لاعبين</option>"
          );
          return list.join("");
        })()
      : "";
    const openPeers = new Set((BG.net && BG.net.connectedPeers && BG.net.connectedPeers()) || []);
    const selfId = BG.net && BG.net.selfId;
    /* حالة الاتصال الفردية لا تُعرف إلا لدى المضيف؛ عند الضيف نكتفي بما يرسله المضيف. */
    const pending = host
      ? peers.filter((peer) => peer.id !== selfId && !peer.host && !openPeers.has(peer.id)).length
      : 0;

    return (
      '<div class="net-lobby-head net-room-head">' +
      '<span class="net-kicker">' + (cloud ? "🌍 غرفة عالمية" : BG.net.mode === "web" ? "🏫 غرفة الوضع المدرسي" : "📶 غرفة محلية") + "</span>" +
      '<div class="net-code-box"><span>رمز الغرفة</span><strong data-net-code-label>' + esc(code) + "</strong>" +
      '<button type="button" class="bg-btn small" data-net-copy>نسخ الرمز</button>' +
      '<button type="button" class="bg-btn small primary" data-net-invite>نسخ رابط الدعوة</button>' +
      '<button type="button" class="bg-btn small" data-net-share>📤 مشاركة</button></div>' +
      "<p>" + (cloud
        ? "شارك رابط الدعوة مع أي شخص في العالم، أو أعطه الرمز لينضم من صفحة «لعب جماعي». اللاعبون المتصلون يظهرون أدناه."
        : "شارك الرمز مع أصدقائك على الشبكة نفسها. اللاعبون المتصلون يظهرون أدناه.") + "</p>" +
      '<p class="net-conn-line"><span class="net-conn-dot" aria-hidden="true"></span><span>جودة الاتصال</span><strong data-net-quality data-quality="unknown">تُقاس بعد أول تبادل…</strong></p>' +
      (BG.net.mode === "lan" && host ? '<p class="net-lan-urls" data-net-lan-urls></p>' : "") +
      "</div>" +
      '<div class="net-people">' +
      playersListHTML(peers, openPeers, seats) +
      "</div>" +
      (spectators ? '<p class="net-note">👀 ' + spectators + " لاعبًا إضافيًا سيشاهدون الجولة دون مقعد. حد اللعبة " + (game ? game.maxPlayers : "—") + " لاعبين.</p>" : "") +
      (pending ? '<p class="net-note is-pending">⏳ ' + pending + (pending === 1 ? " لاعب ما زال يتصل" : " لاعبين ما زالوا يتصلون") + "… ستتحدّث القائمة تلقائيًا عند اكتمال الاتصال.</p>" : "") +
      (state.hostAway && !host ? '<p class="net-note is-pending">⏳ المضيف يعيد الاتصال… ستبقى الغرفة محفوظة وتُستعاد عند عودته.</p>' : "") +
      (host
        ? '<div class="net-host-controls">' +
          '<div class="net-controls-grid">' +
          '<label class="net-field"><span>اللعبة</span><select data-net-game>' + gamesOptions + "</select></label>" +
          '<label class="net-field"><span>عدد المقاعد</span><select data-net-count>' + (countOptions || "<option>2</option>") + "</select></label>" +
          '<label class="net-field"><span>مستوى الكمبيوتر</span><select data-net-level>' +
          ["easy", "normal", "hard"].map((id) => {
            const label = BG.ai.levelLabel(id, game && game.id);
            return '<option value="' + id + '"' + (id === state.level ? " selected" : "") + ">" + label + "</option>";
          }).join("") +
          "</select></label>" +
          "</div>" +
          '<div class="net-seat-preview"><span>توزيع المقاعد</span><div class="net-seat-chips">' +
          seats.map((seat, index) => '<span class="net-seat-chip ' + (seat.type === "cpu" ? "cpu" : "human") + '">' + (index + 1) + " · " + esc(seat.name) + (seat.type === "cpu" ? " 🤖" : " 👤") + "</span>").join("") +
          "</div></div>" +
          '<div class="net-options" data-net-options>' + optionsPanelHTML(game) + "</div>" +
          '<button type="button" class="bg-btn net-hostpanel-btn" data-net-hostpanel>👑 لوحة تحكم المضيف (خاصة/عامة · طرد · تبديل مواقع)</button>' +
          '<button type="button" class="bg-btn primary big net-start" data-net-start' + (disabledReason ? " disabled" : "") + ">🚀 ابدأ اللعبة</button>" +
          (disabledReason ? '<p class="net-disabled">' + esc(disabledReason) + "</p>" : "") +
          "</div>"
        : '<div class="net-guest-wait">' +
          '<div class="net-spinner" aria-hidden="true"></div>' +
          "<h3>أنت داخل الغرفة</h3>" +
          '<p data-net-guest-state>' + (state.config && state.config.gameId ? "اختار المضيف: <strong>" + esc((gameDef(state.config.gameId) || {}).name || "") + "</strong>. انتظر بدء اللعبة…" : "انتظر أن يختار المضيف اللعبة ويبدأ.") + "</p>" +
          (state.config && state.config.options ? '<p class="net-option-summary" data-net-guest-options>' + esc(optionsSummary(gameDef(state.config.gameId), state.config.options)) + "</p>" : "") +
          "</div>") +
      '<div class="net-room-foot"><div class="net-foot-btns"><button type="button" class="bg-btn ghost" data-net-leave>مغادرة الغرفة</button>' +
      (notificationsSupported() ? '<button type="button" class="bg-btn ghost" data-net-notify>' + (notificationsEnabled() ? "🔔 التنبيهات مفعّلة" : "🔔 فعّل تنبيهات الدور") + "</button>" : "") +
      "</div><span>" +
      (cloud ? "إشارات عالمية + اتصال مشفّر نقطة بنقطة عبر WebRTC" : BG.net.mode === "web" ? "اتصال HTTPS عادي عبر الموقع نفسه" : "الاتصال عبر خادم اللعب المحلي") + "</span></div>"
    );
  }

  function playersListHTML(peers, openPeers, seats) {
    if (!peers.length) return '<p class="net-empty">لا يوجد لاعبون بعد.</p>';
    const hostView = !!(BG.net && BG.net.isHost);
    return (
      '<div class="net-player-list">' +
      peers.map((peer) => {
        const seatIndex = (seats || []).findIndex((seat) => seat.peerId === peer.id);
        const seatProfile = seatIndex >= 0 && seats[seatIndex] && seats[seatIndex].profile;
        const profile = BG.playerProfile.normalize(seatProfile || peer.profile || (peer.id === (BG.net && BG.net.selfId)
          ? BG.playerProfile.get()
          : BG.playerProfile.defaultFor(Math.max(0, seatIndex), false)));
        /* اللاعب نفسه متصل دائمًا؛ قائمة connectedPeers تضم الأقران البعيدين فقط.
           الضيف لا يرى حالة اتصال بقية الضيوف، فلا نعرضها له بدلًا من معلومة خاطئة. */
        const open = !hostView || peer.id === (BG.net && BG.net.selfId) || openPeers.has(peer.id) || peer.host;
        const ms = BG.net && BG.net.latencyOf ? BG.net.latencyOf(peer.id) : null;
        const quality = BG.net && BG.net.latencyQuality ? BG.net.latencyQuality(ms) : "unknown";
        return (
          '<div class="net-player' + (peer.host ? " is-host" : "") + '">' +
          BG.playerProfile.avatarHTML(profile, "net-avatar") +
          '<span class="net-player-name">' + esc(peer.name) + (peer.id === (BG.net && BG.net.selfId) ? " <small>(أنت)</small>" : "") + "</span>" +
          '<span class="net-player-meta">' + (seatIndex >= 0 ? "مقعد " + (seatIndex + 1) : "مشاهد") + " · " + (open ? "متصل" : "جارٍ الاتصال") + "</span>" +
          (peer.id !== (BG.net && BG.net.selfId)
            ? '<span class="net-player-ping" data-ping-peer="' + esc(peer.id) + '" data-quality="' + quality + '">' + (Number.isFinite(ms) ? ms + " ms" : "— ms") + "</span>"
            : "") +
          "</div>"
        );
      }).join("") +
      "</div>"
    );
  }

  function broadcastConfig() {
    if (!BG.net || !BG.net.isHost) return;
    const game = currentGameDef();
    if (!game) return;
    const seats = buildSeats(state.lobbyGame, state.seatCount, state.level);
    const options = optionsFor(state.lobbyGame);
    state.config = { gameId: state.lobbyGame, seatCount: state.seatCount, level: state.level, seats, options };
    BG.net.broadcast({
      t: "config",
      owner: state.owner || "",
      gameId: state.lobbyGame,
      seatCount: state.seatCount,
      level: state.level,
      seats,
      options,
    });
  }

  function bindLobbyRoom(body) {
    const copy = body.querySelector("[data-net-copy]");
    const invite = body.querySelector("[data-net-invite]");
    const leave = body.querySelector("[data-net-leave]");
    const start = body.querySelector("[data-net-start]");
    const gameSel = body.querySelector("[data-net-game]");
    const countSel = body.querySelector("[data-net-count]");
    const levelSel = body.querySelector("[data-net-level]");
    const hostPanelBtn = body.querySelector("[data-net-hostpanel]");
    if (hostPanelBtn) hostPanelBtn.addEventListener("click", openHostPanel);

    const lanBox = body.querySelector("[data-net-lan-urls]");
    if (lanBox) {
      BG.net.lanInfo().then((info) => {
        if (!info || !info.urls || !info.urls.length || !document.body.contains(lanBox)) return;
        lanBox.innerHTML = "على أجهزة الآخرين افتح: " + info.urls.map((u) => "<code>" + esc(u) + "</code>").join(" أو ") + " ثم اكتبوا الرمز.";
      });
    }

    if (copy) {
      copy.addEventListener("click", async () => {
        const code = (BG.net && BG.net.roomCode) || "";
        try {
          await navigator.clipboard.writeText(code);
          BG.toast("نُسخ رمز الغرفة.", "good");
        } catch (err) {
          window.prompt("رمز الغرفة:", code);
        }
      });
    }

    if (invite) {
      invite.addEventListener("click", async () => {
        const link = await BG.net.inviteLinkFor();
        try {
          await navigator.clipboard.writeText(link);
          BG.toast("نُسخ رابط الدعوة. أرسله لمن تريد.", "good");
        } catch (err) {
          window.prompt("رابط الدعوة:", link);
        }
      });
    }

    const share = body.querySelector("[data-net-share]");
    if (share) {
      share.addEventListener("click", async () => {
        const code = (BG.net && BG.net.roomCode) || "";
        const link = await BG.net.inviteLinkFor(code);
        const text = "انضم إلى غرفتي في ألعاب الطاولة — رمز الغرفة: " + code;
        if (navigator.share) {
          try {
            await navigator.share({ title: "ألعاب الطاولة", text, url: link });
            return;
          } catch (err) {
            if (err && err.name === "AbortError") return;
          }
        }
        window.open("https://wa.me/?text=" + encodeURIComponent(text + "\n" + link), "_blank", "noopener");
      });
    }

    if (leave) {
      leave.addEventListener("click", () => requestLeave("مغادرة الغرفة"));
    }

    const notifyBtn = body.querySelector("[data-net-notify]");
    if (notifyBtn) notifyBtn.addEventListener("click", toggleNotifications);

    if (gameSel) {
      gameSel.addEventListener("change", () => {
        state.lobbyGame = gameSel.value;
        const game = currentGameDef();
        state.seatCount = clampSeatCount(game, state.seatCount);
        renderLobby();
        broadcastConfig();
        saveHostSnapshot(true);
      });
    }
    if (countSel) {
      countSel.addEventListener("change", () => {
        state.seatCount = Number(countSel.value) || state.seatCount;
        renderLobby();
        broadcastConfig();
        saveHostSnapshot(true);
      });
    }
    if (levelSel) {
      levelSel.addEventListener("change", () => {
        state.level = levelSel.value;
        renderLobby();
        broadcastConfig();
        saveHostSnapshot(true);
      });
    }
    if (start) {
      start.addEventListener("click", () => {
        const reason = startDisabledReason();
        if (reason) { BG.toast(reason, "warn"); return; }
        startAsHost();
      });
    }

    bindOptionsPanel(body.querySelector("[data-net-options]"));
  }

  /* ============================== بدء اللعب ============================== */

  function startAsHost() {
    if (!BG.net.isHost || state.starting) return;
    const game = currentGameDef();
    if (!game) { BG.toast("اختر لعبة.", "warn"); return; }
    const seats = buildSeats(state.lobbyGame, state.seatCount, state.level);
    if (seats.length < (game.minPlayers || 2)) {
      BG.toast("عدد المقاعد أقل من الحد الأدنى لهذه اللعبة.", "warn");
      return;
    }
    state.starting = true;
    const options = optionsFor(state.lobbyGame);
    state.config = { gameId: state.lobbyGame, seatCount: state.seatCount, level: state.level, seats, options };
    const payload = {
      gameId: state.lobbyGame,
      seats,
      level: state.level,
      options,
      roomCode: BG.net.roomCode,
      owner: state.owner || "",
    };
    state.startPayload = payload;
    state.startPayloadAt = Date.now();
    state.lastStartPing = Date.now();
    state.startRetryCount = 0;
    state.pendingReady = new Set(
      seats.filter((seat) => seat.type === "human" && seat.peerId && seat.peerId !== BG.net.selfId).map((seat) => seat.peerId)
    );
    BG.net.broadcast({ t: "start", payload });
    hideOverlay();
    if (BG.app) BG.app.startNetworkGame(payload);
    const waitingText = state.pendingReady.size
      ? "جارٍ تجهيز الأجهزة… (" + state.pendingReady.size + ")"
      : "جارٍ تجهيز الطاولة…";
    showWaiting(true, null, waitingText);
    clearTimeout(state.readyTimer);
    state.readyTimer = setTimeout(() => {
      state.readyTimer = null;
      if (state.pendingReady.size) resendStartToPending();
      else beginHostNow();
    }, state.pendingReady.size ? 1100 : 140);
  }

  /** لا نبدأ فورًا إن ضاعت رسالة «start»: نعيدها للاعبين المعلّقين ثم نبدأ خلال مهلة قصيرة. */
  function resendStartToPending() {
    clearTimeout(state.readyTimer);
    state.readyTimer = null;
    if (!state.inGame || !state.isHost || state.hostReady || !state.startPayload) return;
    const pending = Array.from(state.pendingReady);
    if (!pending.length) { beginHostNow(); return; }
    if (state.startRetryCount >= 3) {
      /* الضيف الذي لم يستجب قد يكون غائبًا فعلًا؛ المضيف يبدأ وتُرسل له الحالة عند عودته. */
      beginHostNow();
      return;
    }
    state.startRetryCount += 1;
    const message = { t: "start", payload: state.startPayload };
    pending.forEach((peerId) => BG.net.sendTo(peerId, message));
    state.lastStartPing = Date.now();
    state.readyTimer = setTimeout(resendStartToPending, 1400 + state.startRetryCount * 600);
  }

  function beginHostNow() {
    clearTimeout(state.readyTimer);
    state.readyTimer = null;
    if (!state.inGame || !state.isHost || state.hostReady) return;
    state.starting = false;
    if (BG.app) BG.app.netBeginHost();
  }

  function hostStarted() {
    state.hostReady = true;
    state.starting = false;
    state.coopMode = isCoopGame();
    if (state.hostTimer) clearInterval(state.hostTimer);
    state.hostTimer = setInterval(hostTick, 260);
    state.lastStartPing = Date.now();
    hostTick();
    saveHostSnapshot(true);
    updateHud();
  }

  function guestStarted(payload) {
    if (payload && payload.owner) state.owner = payload.owner;
    if (state.inGame) {
      /* رسالة بداية ثانية (عادةً بعد استرداد المقعد). نحدّث المقاعد والدور بدل تجاهلها. */
      if (payload && Array.isArray(payload.seats)) {
        /* نحدّث المصفوفة نفسها (وليست مرجعًا جديدًا) كي تبقى متزامنة مع api.net.seats. */
        state.seats.length = 0;
        payload.seats.forEach((seat) => state.seats.push(Object.assign({}, seat)));
        const mine = state.seats.findIndex((seat) => seat && seat.peerId === (BG.net && BG.net.selfId));
        state.localSeat = mine;
        if (mine >= 0) {
          state.reclaimId = "";
          saveResume({ inGame: true });
        }
        if (BG.app && BG.app.netSetRole) BG.app.netSetRole(false, mine);
        if (!state.activeGuest && !state.spectating) scheduleNeedSync("resume", 900);
        updateHud();
      }
      return;
    }
    state.starting = false;
    state.coopMode = isCoopGame();
    if (BG.app) BG.app.startNetworkGame(payload);
    if (BG.net) BG.net.send({ t: "ready" });
    if (state.localSeat < 0) claimSeat();
    showWaiting(true, null, "المضيف يجهّز الطاولة…");
    startGuestWatch();
  }

  /** بعد إعادة تحميل الصفحة يتغيّر معرّف الضيف؛ نسترد المقعد القديم من المضيف. */
  function claimSeat(force) {
    if (!state.reclaimId || state.isHost || !BG.net || !state.inRoom) return false;
    const seat = state.localSeat >= 0 ? state.seats[state.localSeat] : null;
    if (!force && seat && seat.peerId === BG.net.selfId) {
      state.reclaimId = "";
      return false;
    }
    BG.net.send({ t: "reclaim", oldId: state.reclaimId, name: state.name });
    return true;
  }

  function scheduleClaimRetries() {
    [350, 1300, 2800, 5200].forEach((ms) => {
      setTimeout(() => {
        if (!state.inRoom || state.isHost) return;
        const seat = state.localSeat >= 0 ? state.seats[state.localSeat] : null;
        if (seat && seat.peerId === BG.net.selfId) {
          state.reclaimId = "";
          return;
        }
        claimSeat();
      }, ms);
    });
  }

  function onReady(from) {
    if (!state.isHost) return;
    state.pendingReady.delete(from);
    if (!state.pendingReady.size) {
      clearTimeout(state.readyTimer);
      state.readyTimer = null;
      if (!state.hostReady) beginHostNow();
    }
    if (state.hostReady && state.lastSeat >= 0) {
      const seat = state.seats[state.lastSeat];
      const snap = BG.app && BG.app.netSnapshot();
      if (isCoopGame()) {
        if (snap) BG.net.sendTo(from, { t: "coop", state: snap, activeSeat: BG.app.netSeat(), over: !!BG.app.netOver() });
      } else if (seat && seat.peerId === from) {
        if (snap) sendSync(state.lastSeat, snap, true);
      } else {
        /* لاعب عاد/انضم أثناء اللعب: نعرض له اللوحة الحيّة فورًا دون انتظار أول تغيير */
        if (snap) {
          BG.net.sendTo(from, turnMessage(state.lastSeat, BG.app.netOver()));
          BG.net.sendTo(from, { t: "spectate", state: snap, activeSeat: state.lastSeat, over: !!BG.app.netOver() });
        }
      }
    }
  }

  /* ============================== تبادل الدور ============================== */

  function sendSync(seatIndex, snapshot, force) {
    const seat = state.seats[seatIndex];
    if (!seat || !seat.peerId || seat.type !== "human") return false;
    if (!force && state.synced[seat.peerId]) return true;
    const ok = BG.net.sendTo(seat.peerId, { t: "sync", state: snapshot, activeSeat: seatIndex });
    if (ok) {
      state.synced[seat.peerId] = true;
      state.syncSentAt = Date.now();
    }
    return ok;
  }

  /** كل الأجهزة البشرية التي يجب أن تشاهد اللوحة دون أن تلعب الآن. */
  function spectateTargets(activeSeat) {
    const self = (BG.net && BG.net.selfId) || "";
    const open = new Set((BG.net && BG.net.connectedPeers && BG.net.connectedPeers()) || []);
    const targets = [];
    ((BG.net && BG.net.peers) || []).forEach((peer) => {
      if (!peer || !peer.id || peer.id === self || peer.host) return;
      if (open.size && !open.has(peer.id)) return;
      const seatIndex = state.seats.findIndex((seat) => seat && seat.peerId === peer.id);
      if (seatIndex >= 0 && seatIndex === activeSeat) return;
      targets.push(peer.id);
    });
    return targets;
  }

  function flushSpectate() {
    state.spectateTimer = null;
    const pending = state.pendingSpectate;
    if (!pending || !state.inGame || !state.isHost) return;
    state.pendingSpectate = null;
    const targets = spectateTargets(pending.activeSeat);
    if (!targets.length) return;
    state.spectateAt = Date.now();
    const payload = { t: "spectate", state: pending.snapshot, activeSeat: pending.activeSeat, over: !!pending.over };
    const text = JSON.stringify(payload);
    targets.forEach((peerId) => BG.net.sendTo(peerId, text));
  }

  /**
   * دفع اللوحة الحيّة إلى اللاعبين المنتظرين. نُخفّف التردد إلى ~4 مرات/ثانية
   * ونحتفظ بآخر نسخة فقط كي لا تتكدّس الرسائل أثناء حركات الكمبيوتر.
   */
  function pushSpectate(snapshot, activeSeat, over) {
    if (!state.isHost || !snapshot) return;
    state.pendingSpectate = { snapshot, activeSeat, over };
    if (state.spectateTimer) return;
    const wait = Math.max(0, 240 - (Date.now() - (state.spectateAt || 0)));
    if (!wait) flushSpectate();
    else state.spectateTimer = setTimeout(flushSpectate, wait);
  }

  function turnMessage(activeSeat, over) {
    return {
      t: "turn",
      activeSeat,
      over: !!over,
      activeName: seatName(activeSeat),
      seats: state.seats.map((seat) => ({ name: seat.name, type: seat.type, peerId: seat.peerId || null })),
    };
  }

  function broadcastTurn(activeSeat, over) {
    BG.net.broadcast(turnMessage(activeSeat, over));
  }

  function hostTick() {
    if (!state.inGame || !state.isHost || !state.hostReady) return;
    const snap = BG.app && BG.app.netSnapshot();
    if (!snap) return;
    const seat = BG.app.netSeat();
    const over = BG.app.netOver();
    const hash = JSON.stringify(snap);
    const now = Date.now();
    const changed = hash !== state.lastHash || seat !== state.lastSeat;
    const coop = isCoopGame();
    if (!changed) {
      /* نبض دوري خفيف: إن ضاعت رسالة الدور أو الحالة على جهاز، يلتقطها خلال ثوانٍ. */
      if (!over && now - state.lastTurnPulse > TURN_PULSE_MS && seat >= 0) {
        if (coop) {
          BG.net.broadcast({ t: "coop", state: snap, activeSeat: seat, over: false });
          state.coopAt = now;
          state.lastTurnPulse = now;
        } else {
          broadcastTurn(seat, over);
          state.lastTurnPulse = now;
        }
      }
      /* اللاعب النشط لم يستلم sync أصلًا (فشل الإرسال أو أبلغ عن فشل التطبيق): نعيد المحاولة. */
      if (!coop && !over && seat >= 0 && seat !== state.localSeat) {
        const active = state.seats[seat];
        if (active && active.type === "human" && active.peerId && !state.synced[active.peerId] &&
            now - Math.max(state.syncSentAt, state.lastActiveStateAt) > SYNC_RESEND_MS) {
          sendSync(seat, snap, true);
        }
      }
      retryStartMessages(now);
      saveHostSnapshot();
      return;
    }
    state.lastHash = hash;
    const seatChanged = seat !== state.lastSeat;
    state.lastSeat = seat;
    /* احتياط: أي انتقال دور إلى مقعد كمبيوتر يعيد جدولة الذكاء، حتى لو أوقفت
       netLoad مؤقّتاته في مسار آخر. */
    if (seatChanged && !over && seat >= 0 && isCpuSeat(seat) && BG.app && BG.app.netResumeAI) {
      BG.app.netResumeAI();
    }
    trackTurn(seat, over);
    if (seatChanged || !state.initialized) {
      state.initialized = true;
      broadcastTurn(seat, over);
      state.lastTurnPulse = now;
    }
    if (coop) {
      state.coopMode = true;
      showWaiting(false);
      if (BG.app) BG.app.setMountVisible(true);
      if (!over) {
        BG.net.broadcast({ t: "coop", state: snap, activeSeat: seat, over: false });
        state.coopAt = now;
      }
      updateHud();
      saveHostSnapshot(true);
      return;
    }
    if (seat === state.localSeat && state.localSeat >= 0) {
      showWaiting(false);
      if (BG.app) BG.app.setMountVisible(true);
      if (seatChanged) BG.app.netResume();
    } else {
      // المضيف يرى لوحته دائمًا، واللاعبون الآخرون يشاهدون النسخة الحيّة نفسها.
      if (BG.app) BG.app.setMountVisible(true);
      /* شريط «تشاهد الآن» مخصّص للمشاهدين فقط؛ اللاعب الجالس يبقى أمام اللوحة. */
      if (state.localSeat < 0) showWatchChip(seat, over);
      else showWaiting(false);
      if (seatChanged && seat >= 0 && !isCpuSeat(seat)) sendSync(seat, snap, true);
    }
    if (!over) pushSpectate(snap, seat, over);
    updateHud();
    saveHostSnapshot(true);
  }

  function retryStartMessages(now) {
    if (!state.startPayload || !state.pendingReady.size) return;
    if (now - state.startPayloadAt > START_GRACE_MS) {
      /* انتهت مهلة الانتظار؛ اللاعب المتأخر يستلم الحالة عند أول اتصال أو أول need-sync. */
      state.pendingReady.clear();
      state.startPayload = null;
      return;
    }
    if (state.lastStartPing && now - state.lastStartPing < 4000) return;
    state.lastStartPing = now;
    const message = { t: "start", payload: state.startPayload };
    state.pendingReady.forEach((peerId) => BG.net.sendTo(peerId, message));
  }

  function startGuestTick() {
    if (state.guestTimer) clearInterval(state.guestTimer);
    state.guestTimer = setInterval(guestTick, 200);
    guestTick();
  }

  function stopGuestWatch() {
    if (state.guestWatchTimer) clearInterval(state.guestWatchTimer);
    state.guestWatchTimer = null;
    if (state.needSyncTimer) clearTimeout(state.needSyncTimer);
    state.needSyncTimer = null;
  }

  /** الضيف يطلب لقطة طازجة من المضيف عند فقدان الدور أو اللوحة (شبكة متقطعة). */
  function requestSync(reason) {
    if (!state.inGame || state.isHost || state.overShown || !BG.net) return false;
    if (typeof BG.net.ready === "function" && !BG.net.ready()) return false;
    const now = Date.now();
    if (now - state.needSyncAt < NEED_SYNC_COOLDOWN) return false;
    state.needSyncAt = now;
    return BG.net.send({ t: "need-sync", seat: state.localSeat, reason: cleanText(reason, 24), at: now });
  }

  /** نمنح رسالة الدور/الحالة مهلة قصيرة قبل طلب إعادة الإرسال. */
  function scheduleNeedSync(reason, delay) {
    if (!state.inGame || state.isHost || state.overShown || state.needSyncTimer) return;
    state.needSyncTimer = setTimeout(() => {
      state.needSyncTimer = null;
      if (!state.inGame || state.isHost || state.overShown) return;
      requestSync(reason);
    }, Math.max(400, Number(delay) || 1800));
  }

  /** مراقب خفيف بعد بدء اللعبة: يلتقط أي رسالة بداية/دور/لوحة ضاعت، دون انتظار تفاعل اللاعب. */
  function startGuestWatch() {
    if (!state.inGame || state.isHost) return;
    if (state.guestWatchTimer) clearInterval(state.guestWatchTimer);
    state.guestWatchTimer = setInterval(guestWatch, 1600);
    guestWatch();
  }

  function guestWatch() {
    if (!state.inGame || state.isHost || state.overShown) {
      stopGuestWatch();
      return;
    }
    if (!BG.net) return;
    if (typeof BG.net.ready === "function" && !BG.net.ready()) {
      scheduleNeedSync("link", 2200);
      return;
    }
    if (state.coopMode) {
      if (!state.activeGuest || Date.now() - (state.lastActiveStateAt || 0) > 15000) requestSync("coop");
      return;
    }
    if (state.localSeat >= 0) {
      if (state.lastSeat === state.localSeat) {
        if (!state.activeGuest) requestSync("turn");
      } else if (!state.activeGuest && !state.spectating) {
        requestSync("board");
      }
      return;
    }
    if (!state.spectating) requestSync("watch");
  }

  function guestTick() {
    if (!state.inGame || state.isHost || !state.activeGuest || state.coopMode) return;
    const snap = BG.app && BG.app.netSnapshot();
    if (!snap) return;
    const seat = BG.app.netSeat();
    const over = BG.app.netOver();
    const hash = JSON.stringify(snap);
    if (hash !== state.lastGuestHash || seat !== state.lastGuestSeat || over !== state.lastGuestOver) {
      state.lastGuestHash = hash;
      state.lastGuestSeat = seat;
      state.lastGuestOver = over;
      BG.net.send({ t: "state", state: snap, activeSeat: seat, over: !!over });
    }
    if (!over && seat !== state.localSeat) {
      enterSpectate(seat);
    }
    if (over && state.guestTimer) {
      clearInterval(state.guestTimer);
      state.guestTimer = null;
    }
  }

  /** الانتقال من اللعب إلى المشاهدة دون تدمير اللوحة. */
  function enterSpectate(seat) {
    if (state.spectating) {
      state.spectateSeat = Number.isInteger(seat) ? seat : state.spectateSeat;
      if (state.localSeat < 0) showWatchChip(seat);
      else hideWatchChip();
      updateHud();
      return;
    }
    state.spectating = true;
    state.spectateSeat = Number.isInteger(seat) ? seat : -1;
    if (state.activeGuest) {
      state.activeGuest = false;
      if (BG.app) BG.app.netSetSpectate(true);
    }
    /* اللاعب الجالس لا يرى شريط المشاهدة؛ لوحة اللعبة كافية لإظهار دور الخصم. */
    if (state.localSeat < 0) showWatchChip(seat);
    else hideWatchChip();
    updateHud();
  }

  function deactivateGuest(seat) {
    if (!state.activeGuest && state.spectating) {
      enterSpectate(seat);
      return;
    }
    if (!state.activeGuest) return;
    state.activeGuest = false;
    if (state.guestTimer) clearInterval(state.guestTimer);
    state.guestTimer = null;
    if (BG.app) BG.app.netSetSpectate(true);
    enterSpectate(seat);
  }

  function onSpectate(data) {
    if (!state.inGame || state.isHost || state.coopMode || !data || !data.state) return;
    if (state.overShown) return;
    if (state.activeGuest) return;
    if (data.activeSeat === state.localSeat && state.localSeat >= 0) return;
    const ok = BG.app && BG.app.netSpectate(data.state);
    if (!ok) return;
    state.lastActiveStateAt = Date.now();
    state.spectating = true;
    state.spectateSeat = Number.isInteger(data.activeSeat) ? data.activeSeat : -1;
    state.lastSeat = state.spectateSeat;
    if (state.localSeat < 0) showWatchChip(state.spectateSeat, data.over);
    else hideWatchChip();
    updateHud();
  }

  function onCoop(data) {
    if (!state.inGame || state.isHost || !data || !data.state) return;
    if (state.overShown) return;
    state.coopMode = true;
    const instanceReady = !!(BG.app && BG.app.instance);
    let ok = state.activeGuest && instanceReady ? (BG.app && BG.app.netReceiveState(data)) : false;
    if (!ok) ok = BG.app && BG.app.netActivate(data.state);
    if (!ok) {
      BG.net.send({ t: "sync-failed" });
      return;
    }
    /* netLoad يوقف مؤقّتات الطور؛ استئنافها هنا يمنع تجمّد اللعبة بعد أي لقطة
       تعاونية (خاصة عند العودة من الغياب أثناء طور الانتشار). */
    if (BG.app && typeof BG.app.netResume === "function") BG.app.netResume();
    state.activeGuest = true;
    state.spectating = false;
    state.spectateSeat = -1;
    state.lastGuestHash = JSON.stringify(data.state);
    state.lastGuestSeat = data.activeSeat;
    state.lastGuestOver = !!data.over;
    state.lastSeat = data.activeSeat;
    state.lastActiveStateAt = Date.now();
    if (BG.app) BG.app.setMountVisible(true);
    hideWatchChip();
    showWaiting(false);
    trackTurn(data.activeSeat, !!data.over);
    updateHud();
  }

  function onSync(data) {
    if (!state.inGame || state.isHost || state.coopMode) return;
    if (!data || !data.state) return;
    if (state.overShown) return;
    if (data.activeSeat !== state.localSeat) return;
    const ok = BG.app && BG.app.netActivate(data.state);
    if (!ok) {
      BG.net.send({ t: "sync-failed" });
      return;
    }
    state.activeGuest = true;
    state.spectating = false;
    state.spectateSeat = -1;
    state.lastGuestHash = "";
    state.lastGuestSeat = data.activeSeat;
    state.lastGuestOver = false;
    state.lastSeat = data.activeSeat;
    state.lastActiveStateAt = Date.now();
    showWaiting(false);
    startGuestTick();
    trackTurn(data.activeSeat, false);
    updateHud();
  }

  function onTurn(data) {
    if (!state.inGame || !data) return;
    if (state.isHost) return;
    if (data.over) {
      showWaiting(false);
      trackTurn(-1, true);
      return;
    }
    if (state.coopMode) {
      state.lastSeat = data.activeSeat;
      showWaiting(false);
      trackTurn(data.activeSeat, false);
      updateHud();
      if (!state.activeGuest) scheduleNeedSync("coop", 1800);
      return;
    }
    if (data.activeSeat === state.localSeat && state.localSeat >= 0) {
      /* وصل إعلان دوري لكن اللقطة لم تصل (أو ضاعت رسالة sync): نطلبها تلقائيًا. */
      state.lastSeat = data.activeSeat;
      trackTurn(data.activeSeat, false);
      updateHud();
      if (!state.activeGuest) scheduleNeedSync("turn", 1600);
      return;
    }
    if (state.activeGuest || state.spectating) deactivateGuest(data.activeSeat);
    else if (state.localSeat < 0) showWaiting(true, data.activeSeat);
    else showWaiting(false);
    state.lastSeat = data.activeSeat;
    trackTurn(data.activeSeat, false);
    updateHud();
  }

  /* ============================== النوافذ/الانتظار ============================== */

  function ensureWaiting() {
    const stage = document.getElementById("gameStage");
    if (!stage) return null;
    if (state.waiting && stage.contains(state.waiting)) return state.waiting;
    const panel = BG.el("div", { class: "net-wait" });
    stage.appendChild(panel);
    state.waiting = panel;
    return panel;
  }

  function showWaiting(visible, activeSeat, customText) {
    const panel = ensureWaiting();
    if (!panel) return;
    state.chipKey = "";
    panel.classList.remove("is-watch");
    panel.hidden = !visible;
    if (!visible) {
      if (BG.app) BG.app.setMountVisible(true);
      return;
    }
    if (BG.app && (state.spectating || state.hostReady)) BG.app.setMountVisible(true);
    const game = state.game;
    const host = state.isHost;
    const seat = Number.isInteger(activeSeat) ? activeSeat : state.lastSeat;
    let title = "بانتظار الدور";
    let text = customText || "سيُفتح جهازك تلقائيًا عند دورك، ولا تُرسل إليك معلومات اللاعبين السرّية.";
    if (state.hostAway) {
      title = "انقطع الاتصال";
      text = customText || "انقطع اتصال المضيف — نحاول إعادته تلقائيًا. ستعود الطاولة كما هي عند عودته.";
    } else if (state.localSeat < 0) {
      title = "أنت مشاهد";
      text = "تابع سجل الأحداث. دور اللعب ينتقل بين اللاعبين أصحاب المقاعد.";
    } else if (seat === state.localSeat) {
      title = "دورك الآن";
      text = "يُفتح مقعدك تلقائيًا…";
    } else if (isCpuSeat(seat)) {
      title = "دور الكمبيوتر";
      text = seatName(seat) + " يفكّر… سيتابع السجل الحركة تلقائيًا.";
    } else if (seat >= 0) {
      title = "دور " + seatName(seat);
      text = "الجهاز الآخر يلعب الآن. لا تُرسل إليك أوراقه السرّية.";
    }

    const roster = state.seats.length
      ? state.seats.map((item, index) => {
          const classes = ["net-wait-seat"];
          if (index === seat) classes.push("active");
          if (index === state.localSeat) classes.push("mine");
          if (item.type === "cpu") classes.push("cpu");
          const tag = index === state.localSeat ? "أنت" : item.type === "cpu" ? "كمبيوتر" : "لاعب";
          return '<li class="' + classes.join(" ") + '"><span class="pdot">' + (index + 1) + '</span><span class="net-wait-name">' + esc(item.name) + '</span><span class="net-wait-tag">' + tag + "</span></li>";
        }).join("")
      : '<li class="net-wait-seat">لا مقاعد بعد</li>';

    const optionText = game
      ? optionsSummary(game, (state.config && state.config.options) || null)
      : "";

    panel.innerHTML =
      '<div class="net-wait-card">' +
      '<span class="net-wait-kicker">' + (host ? "👑 المضيف" : "🌐 لاعب") + " · غرفة " + esc((BG.net && BG.net.roomCode) || "—") + (game ? " · " + esc(game.name) : "") + "</span>" +
      "<h2>" + esc(title) + "</h2>" +
      '<p class="net-wait-text">' + esc(text) + "</p>" +
      (optionText ? '<p class="net-wait-options">' + esc(optionText) + "</p>" : "") +
      '<div class="net-spinner" aria-hidden="true"></div>' +
      '<ul class="net-wait-roster">' + roster + "</ul>" +
      '<div class="net-wait-foot"><span>🔒 معلومات هذا الجهاز تبقى خارج أوقات دوره</span><button type="button" class="bg-btn ghost small" data-net-leave-game>مغادرة</button></div>' +
      "</div>";
    const leave = panel.querySelector("[data-net-leave-game]");
    if (leave) leave.addEventListener("click", () => requestLeave("مغادرة الطاولة"));
  }

  /** شريط صغير فوق اللوحة أثناء مشاهدة دور لاعب آخر (بدل حجب اللعبة بالكامل). */
  function showWatchChip(activeSeat, over) {
    if (!state.inGame) return;
    const panel = ensureWaiting();
    if (!panel) return;
    const seat = Number.isInteger(activeSeat) ? activeSeat : state.spectateSeat;
    const selfSeated = state.localSeat >= 0;
    const name = seat >= 0 ? seatName(seat) : "";
    let line;
    if (over) line = "انتهت الجولة — راجع النتيجة";
    else if (!selfSeated) line = "أنت مشاهد · تابع اللعب مباشرة";
    else if (seat < 0) line = "بانتظار بدء الدور";
    else if (isCpuSeat(seat)) line = name + " (كمبيوتر) يفكّر…";
    else line = "دور " + name + " · اللوحة تتحدّث مباشرة";

    /* لا نعيد بناء الشريط مع كل تحديث لللوحة (4 مرات/ثانية) إن لم يتغيّر نصه */
    const chipKey = line + "|" + (over ? 1 : 0);
    if (state.chipKey === chipKey && !panel.hidden && panel.classList.contains("is-watch")) {
      if (BG.app && (!state.isHost || state.hostReady)) BG.app.setMountVisible(true);
      return;
    }
    state.chipKey = chipKey;

    panel.hidden = false;
    panel.classList.add("is-watch");
    panel.innerHTML =
      '<div class="net-watch-card">' +
      '<span class="net-watch-eye" aria-hidden="true">👁</span>' +
      '<div class="net-watch-copy"><strong>تشاهد الآن</strong><small>' + esc(line) + "</small></div>" +
      '<span class="net-watch-live"><i></i>مباشر</span>' +
      '<button type="button" class="net-watch-leave" data-net-leave-game aria-label="مغادرة الغرفة">خروج</button>' +
      "</div>";
    const leave = panel.querySelector("[data-net-leave-game]");
    if (leave) leave.addEventListener("click", () => requestLeave("مغادرة الطاولة"));
    if (!state.isHost) {
      if (BG.app) BG.app.setMountVisible(true);
    } else if (BG.app && state.hostReady) {
      BG.app.setMountVisible(true);
    }
  }

  /** إخفاء شريط «تشاهد الآن» عن اللاعب الجالس (يبقى للمشاهدين فقط). */
  function hideWatchChip() {
    const panel = state.waiting;
    if (!panel || !panel.classList.contains("is-watch")) return;
    panel.classList.remove("is-watch");
    panel.hidden = true;
    state.chipKey = "";
  }

  function updateWaiting() {
    if (!state.waiting || state.waiting.hidden) return;
    showWaiting(true, state.lastSeat);
  }

  function buildHud() {
    removeHud();
    const view = document.getElementById("gameView");
    if (!view) return;
    const hud = BG.el("div", { class: "net-hud" });
    hud.innerHTML =
      '<span class="net-hud-dot" aria-hidden="true"></span>' +
      '<span class="net-hud-code">' + esc((BG.net && BG.net.roomCode) || "----") + "</span>" +
      '<span class="net-hud-sep">·</span>' +
      '<span class="net-hud-role"></span>' +
      '<span class="net-hud-status" aria-live="polite"></span>' +
      '<span class="net-hud-ping" data-quality="unknown" title="زمن الاستجابة">— ms</span>' +
      '<button type="button" class="net-hud-bell" aria-label="تنبيهات الدور" aria-pressed="false" title="تفعيل تنبيهات الدور عند ترك التبويب">🔔</button>' +
      '<button type="button" class="net-hud-react" aria-label="ردود فعل سريعة" aria-expanded="false">😀</button>' +
      '<div class="net-react-tray" role="menu" hidden>' +
      REACTIONS.map((emoji) => '<button type="button" role="menuitem" data-react="' + emoji + '">' + emoji + "</button>").join("") +
      "</div>" +
      '<button type="button" class="net-hud-leave" aria-label="مغادرة الغرفة">خروج</button>';
    const reactBtn = hud.querySelector(".net-hud-react");
    const tray = hud.querySelector(".net-react-tray");
    reactBtn.addEventListener("click", () => {
      const open = tray.hidden;
      tray.hidden = !open;
      reactBtn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    tray.addEventListener("click", (event) => {
      const target = event.target.closest ? event.target.closest("[data-react]") : null;
      if (!target) return;
      sendReaction(target.getAttribute("data-react"));
      tray.hidden = true;
      reactBtn.setAttribute("aria-expanded", "false");
    });
    hud.querySelector(".net-hud-leave").addEventListener("click", () => requestLeave("مغادرة الطاولة"));
    const bell = hud.querySelector(".net-hud-bell");
    if (!notificationsSupported()) bell.hidden = true;
    else bell.addEventListener("click", toggleNotifications);
    view.appendChild(hud);
    state.hud = hud;
    bindHudCompact(hud);
    if (state.isHost) {
      const panelBtn = BG.el("button", { type: "button", class: "net-hud-hostpanel", "aria-label": "لوحة المضيف", text: "👑" });
      panelBtn.addEventListener("click", openHostPanel);
      hud.insertBefore(panelBtn, hud.querySelector(".net-hud-leave"));
    }
    updateHud();
    updateHudPing();
    updateHudConnection(state.connState);
    refreshNotifyButtons();
    setHudCompact(true);
  }

  /* ------------------------------ شريط الجلسة المصغّر ------------------------------ */
  /* الافتراضي: شريحة صغيرة بجانب زر القواعد تعرض رمز الغرفة وسرعة الشبكة فقط. الضغط عليها يُظهر الشريط
     الكامل بحجمه ومكانه السابق، والضغط على الرمز أو السرعة فيه يعيده إلى جانب زر القواعد. */
  function bindHudCompact(hud) {
    hud.addEventListener("click", (event) => {
      if (state.hudCompact) {
        setHudCompact(false);
        return;
      }
      if (event.target.closest && event.target.closest(".net-hud-dot, .net-hud-code, .net-hud-ping")) setHudCompact(true);
    });
    hud.addEventListener("keydown", (event) => {
      if (!state.hudCompact || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      setHudCompact(false);
    });
    /* عند دخول وضع ملء الشاشة تنتقل الشريحة إلى شريطه (شريط الأدوات مخفي هناك) وعند الخروج منه تعود */
    if (!state.hudBodyObserver && typeof MutationObserver === "function") {
      state.hudBodyObserver = new MutationObserver(() => {
        if (state.hud && state.hudCompact) placeHud();
      });
      state.hudBodyObserver.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    }
  }

  function setHudCompact(compact) {
    const hud = state.hud;
    if (!hud) return;
    state.hudCompact = !!compact;
    hud.classList.toggle("is-compact", state.hudCompact);
    const tray = hud.querySelector(".net-react-tray");
    const reactBtn = hud.querySelector(".net-hud-react");
    if (tray) tray.hidden = true;
    if (reactBtn) reactBtn.setAttribute("aria-expanded", "false");
    refreshHudA11y();
    placeHud();
  }

  function refreshHudA11y() {
    const hud = state.hud;
    if (!hud) return;
    const code = (BG.net && BG.net.roomCode) || "";
    if (state.hudCompact) {
      const label = "غرفة " + code + " — اضغط لإظهار شريط الجلسة";
      hud.setAttribute("role", "button");
      hud.tabIndex = 0;
      hud.title = label;
      hud.setAttribute("aria-label", label);
    } else {
      hud.removeAttribute("role");
      hud.removeAttribute("tabindex");
      hud.removeAttribute("aria-label");
      hud.removeAttribute("title");
    }
  }

  /* مكان الشريط: مصغّرًا → بجانب زر القواعد (أو شريط ملء الشاشة إن كان مفعّلًا)، كاملًا → مكانه القديم في صفحة اللعبة */
  function placeHud() {
    const hud = state.hud;
    const view = document.getElementById("gameView");
    if (!hud || !view) return;
    if (!state.hudCompact) {
      if (hud.parentNode !== view) view.appendChild(hud);
      return;
    }
    const fsBar = document.getElementById("fsHud");
    const rules = document.getElementById("btnGameRules");
    if (document.body.classList.contains("fullscreen-game") && fsBar) {
      const exit = document.getElementById("btnExitFullscreen");
      if (hud.parentNode !== fsBar) fsBar.insertBefore(hud, exit && exit.parentNode === fsBar ? exit : null);
    } else if (rules && rules.parentNode) {
      if (hud.parentNode !== rules.parentNode || hud.previousElementSibling !== rules) rules.parentNode.insertBefore(hud, rules.nextSibling);
    } else if (hud.parentNode !== view) {
      view.appendChild(hud);
    }
  }

  function updateHudConnection(next) {
    state.connState = next || "online";
    if (!state.hud) return;
    const reconnecting = state.connState === "reconnecting";
    const offline = state.connState === "offline";
    state.hud.classList.toggle("is-reconnecting", reconnecting);
    state.hud.classList.toggle("is-offline", offline);
    const label = state.hud.querySelector(".net-hud-status");
    if (label) label.textContent = reconnecting ? "إعادة الاتصال…" : offline ? "انقطع الاتصال" : "";
    const dot = state.hud.querySelector(".net-hud-dot");
    if (dot) dot.title = reconnecting ? "جارٍ إعادة الاتصال" : offline ? "انقطع الاتصال" : "متصل";
  }

  const REACTIONS = ["👍", "😂", "😮", "😡", "👏", "🔥", "🤝", "😭"];
  const NOTIFY_KEY = "bg.netNotify";
  let reactAt = 0;

  function notificationsSupported() {
    return typeof window.Notification === "function";
  }

  function notificationsEnabled() {
    if (!notificationsSupported() || !state.notify) return false;
    try { return Notification.permission === "granted"; } catch (err) { return false; }
  }

  function refreshNotifyButtons() {
    const enabled = notificationsEnabled();
    if (state.hud) {
      const btn = state.hud.querySelector(".net-hud-bell");
      if (btn) {
        btn.classList.toggle("is-on", enabled);
        btn.setAttribute("aria-pressed", enabled ? "true" : "false");
        btn.title = enabled ? "تنبيهات الدور مفعّلة" : "تفعيل تنبيهات الدور عند ترك التبويب";
      }
    }
    if (state.overlay) {
      state.overlay.querySelectorAll("[data-net-notify]").forEach((btn) => {
        btn.textContent = enabled ? "🔔 التنبيهات مفعّلة" : "🔔 فعّل تنبيهات الدور";
      });
    }
  }

  function toggleNotifications() {
    if (!notificationsSupported()) {
      BG.toast("هذا المتصفح لا يدعم تنبيهات النظام.", "warn");
      return;
    }
    if (notificationsEnabled()) {
      state.notify = false;
      try { localStorage.setItem(NOTIFY_KEY, "0"); } catch (err) { /* ignore */ }
      refreshNotifyButtons();
      BG.toast("أُوقفت تنبيهات الدور.");
      return;
    }
    state.notify = true;
    try { localStorage.setItem(NOTIFY_KEY, "1"); } catch (err) { /* ignore */ }
    if (Notification.permission === "granted") {
      refreshNotifyButtons();
      BG.toast("تنبيهات الدور مفعّلة — ستصلك رسالة عند دورك وأنت في تبويب آخر.", "good");
      return;
    }
    if (Notification.permission === "denied") {
      state.notify = false;
      try { localStorage.setItem(NOTIFY_KEY, "0"); } catch (err) { /* ignore */ }
      refreshNotifyButtons();
      BG.toast("المتصفح يمنع التنبيهات. اسمح بها من إعدادات الموقع ثم أعد المحاولة.", "warn");
      return;
    }
    Notification.requestPermission().then((permission) => {
      const ok = permission === "granted";
      state.notify = ok;
      try { localStorage.setItem(NOTIFY_KEY, ok ? "1" : "0"); } catch (err) { /* ignore */ }
      refreshNotifyButtons();
      BG.toast(ok ? "تنبيهات الدور مفعّلة." : "لم يُسمح بالتنبيهات — سنكتفي بالصوت والاهتزاز.", ok ? "good" : "warn");
    }).catch(() => {
      state.notify = false;
      try { localStorage.setItem(NOTIFY_KEY, "0"); } catch (err) { /* ignore */ }
      refreshNotifyButtons();
      BG.toast("تعذّر طلب إذن التنبيهات — سنكتفي بالصوت والاهتزاز.", "warn");
    });
  }

  function alertLocalTurn() {
    BG.toast("🎯 دورك الآن — نفّذ حركتك ثم انتظر بقية اللاعبين.", "good");
    BG.fx.sound("yourturn");
    try {
      const activation = navigator.userActivation;
      if (navigator.vibrate && (!activation || activation.hasBeenActive)) navigator.vibrate([35, 45, 35]);
    } catch (err) { /* ignore */ }
    /* عنوان التبويب يتغيّر دائمًا — مفيد أيضًا حين يكون اللاعب في تبويب آخر. */
    state.baseTitle = state.baseTitle || document.title.replace(/^🎯 دورك — /, "");
    document.title = "🎯 دورك — " + state.baseTitle;
    clearTimeout(state.titleTimer);
    state.titleTimer = setTimeout(() => {
      if (state.baseTitle) document.title = state.baseTitle;
      state.titleTimer = null;
    }, 15000);
    if (document.hidden && notificationsEnabled()) {
      try {
        const note = new Notification("🎯 دورك الآن — " + ((state.game && state.game.name) || "لعبة جماعية"), {
          body: "غرفة " + ((BG.net && BG.net.roomCode) || "") + " · نفّذ حركتك",
          icon: "assets/icons/icon-192.png",
          tag: "bg-turn",
          renotify: true,
        });
        note.onclick = () => {
          try { window.focus(); } catch (err) { /* ignore */ }
          note.close();
        };
      } catch (err) { /* ignore */ }
    }
  }

  function latencyLabel(quality) {
    return ({ excellent: "ممتاز", good: "جيد", fair: "متوسط", poor: "ضعيف" })[quality] || "غير مقيس";
  }

  function updateHudPing() {
    if (!BG.net) return;
    if (state.hud) {
      const el = state.hud.querySelector(".net-hud-ping");
      if (el) {
        const ms = BG.net.latency;
        el.dataset.quality = BG.net.latencyQuality(ms);
        el.textContent = Number.isFinite(ms) ? ms + " ms" : "— ms";
      }
    }
    updateLobbyPings();
  }

  function updateLobbyPings() {
    if (!state.overlay || !BG.net) return;
    const qualityEl = state.overlay.querySelector("[data-net-quality]");
    if (qualityEl) {
      const ms = BG.net.latency;
      const quality = BG.net.latencyQuality(ms);
      qualityEl.dataset.quality = quality;
      qualityEl.textContent = Number.isFinite(ms)
        ? latencyLabel(quality) + " · " + ms + " ms"
        : "تُقاس بعد أول تبادل…";
    }
    state.overlay.querySelectorAll("[data-ping-peer]").forEach((el) => {
      const id = el.getAttribute("data-ping-peer");
      const ms = BG.net.latencyOf ? BG.net.latencyOf(id) : null;
      const quality = BG.net.latencyQuality(ms);
      el.dataset.quality = quality;
      el.textContent = Number.isFinite(ms) ? ms + " ms" : "— ms";
      el.title = "زمن الاستجابة: " + latencyLabel(quality);
    });
  }

  function trackTurn(seat, over) {
    if (!state.inGame) return;
    const myTurn = !over && state.localSeat >= 0 && seat === state.localSeat;
    if (state.hud) state.hud.classList.toggle("is-my-turn", myTurn);
    if (state.afk.warning || state.afk.replaced) {
      if (!myTurn) state.lastAlertSeat = over ? -1 : seat;
      return;
    }
    if (!myTurn) {
      state.lastAlertSeat = over ? -1 : seat;
      return;
    }
    if (state.lastAlertSeat === state.localSeat) return;
    state.lastAlertSeat = state.localSeat;
    alertLocalTurn();
  }

  /* ============================== الحماية من الغياب (AFK) ============================== */

  function afkGameId() {
    const game = (BG.app && BG.app.game) || state.game;
    return game ? String(game.id || "") : "";
  }

  /** اللعبة جارية وجاهزة للحماية: الشطرنج مستثنى تمامًا. */
  function afkEligible() {
    if (!state.inGame || state.overShown) return false;
    if (afkGameId() === "chess") return false;
    if (BG.app && typeof BG.app.netOver === "function" && BG.app.netOver()) return false;
    return true;
  }

  /** هل يملك اللاعب المحلي دورًا فعليًا الآن؟ */
  function afkHasAgency() {
    if (!afkEligible()) return false;
    const seat = state.localSeat;
    if (seat < 0) return false;
    const def = state.seats[seat];
    if (!def || def.type !== "human") return false;
    if (state.isHost) {
      if (!state.hostReady) return false;
    } else if (!state.activeGuest) {
      return false;
    }
    if (state.spectating) return false;
    if (isCoopGame() || state.coopMode) return true;
    return state.lastSeat === seat;
  }

  function afkShouldTrack() {
    if (state.afk.warning || state.afk.replaced) return false;
    return afkHasAgency();
  }

  function afkMarkActivity() {
    const afk = state.afk;
    if (!afk.running || afk.warning || afk.replaced) return;
    afk.lastActivityAt = Date.now();
  }

  function afkMarkMoveActivity() {
    const afk = state.afk;
    if (!afk.running || afk.warning || afk.replaced) return;
    const now = Date.now();
    if (now - afk.lastMoveAt < 120) return;
    afk.lastMoveAt = now;
    afk.lastActivityAt = now;
  }

  function bindAfkActivity() {
    const afk = state.afk;
    if (afk.bound) return;
    afk.bound = true;
    const opts = { capture: true, passive: true };
    ["pointerdown", "mousedown", "touchstart", "keydown", "wheel"].forEach((type) => {
      window.addEventListener(type, afkMarkActivity, opts);
    });
    ["pointermove", "mousemove", "touchmove", "scroll"].forEach((type) => {
      window.addEventListener(type, afkMarkMoveActivity, opts);
    });
  }

  function ensureAfkDialog() {
    const afk = state.afk;
    if (afk.dialog && afk.dialog.isConnected) return afk.dialog;
    const dialog = document.createElement("dialog");
    dialog.className = "afk-dialog is-warning";
    dialog.setAttribute("data-afk-dialog", "1");
    dialog.setAttribute("aria-labelledby", "afk-title");
    dialog.setAttribute("aria-describedby", "afk-text");
    dialog.innerHTML =
      '<div class="afk-card">' +
      '<div class="afk-icon" aria-hidden="true">⏳</div>' +
      '<h2 class="afk-title" id="afk-title">تنبيه الغياب</h2>' +
      '<p class="afk-text" id="afk-text">بعد قليل سيتم استبدالك بكمبيوتر</p>' +
      '<div class="afk-meter" aria-hidden="true"><span class="afk-number">10</span></div>' +
      '<p class="afk-note">اضغط الزر إن كنت موجودًا لمواصلة اللعب.</p>' +
      '<button type="button" class="afk-action">أنا موجود</button>' +
      "</div>";
    document.body.appendChild(dialog);
    const button = dialog.querySelector(".afk-action");
    button.addEventListener("click", () => {
      if (state.afk.replaced) afkReturnNow();
      else afkDismissWarning();
    });
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
    });
    afk.dialog = dialog;
    afk.icon = dialog.querySelector(".afk-icon");
    afk.title = dialog.querySelector(".afk-title");
    afk.text = dialog.querySelector(".afk-text");
    afk.meter = dialog.querySelector(".afk-meter");
    afk.number = dialog.querySelector(".afk-number");
    afk.note = dialog.querySelector(".afk-note");
    afk.button = button;
    return dialog;
  }

  function openAfkDialog() {
    const dialog = ensureAfkDialog();
    if (dialog.open) return;
    try { dialog.showModal(); } catch (err) { dialog.setAttribute("open", ""); }
  }

  function hideAfkDialog() {
    const dialog = state.afk.dialog;
    if (!dialog || !dialog.open) return;
    try { dialog.close(); } catch (err) { dialog.removeAttribute("open"); }
  }

  function paintAfkDialog(mode) {
    const replaced = mode === "replaced";
    const dialog = ensureAfkDialog();
    dialog.classList.toggle("is-replaced", replaced);
    dialog.classList.toggle("is-warning", !replaced);
    state.afk.icon.textContent = replaced ? "🤖" : "⏳";
    state.afk.title.textContent = replaced ? "انتهى وقت الانتظار" : "تنبيه الغياب";
    state.afk.text.textContent = replaced ? "تم استبدالك بكمبيوتر" : "بعد قليل سيتم استبدالك بكمبيوتر";
    state.afk.note.textContent = replaced
      ? "الكمبيوتر يلعب الآن بدلًا منك. اضغط الزر لاستعادة مقعدك ومتابعة اللعب."
      : "اضغط «أنا موجود» قبل انتهاء العدّاد لمواصلة اللعب.";
    state.afk.button.textContent = replaced ? "لقد رجعت" : "أنا موجود";
    state.afk.button.classList.toggle("is-return", replaced);
    state.afk.meter.hidden = replaced;
    if (!replaced) {
      state.afk.number.textContent = "10";
      state.afk.meter.style.setProperty("--p", "100");
    }
    return dialog;
  }

  function updateAfkCountdown(left) {
    const afk = state.afk;
    if (afk.lastLeft === left) return;
    afk.lastLeft = left;
    if (!afk.number) return;
    afk.number.textContent = String(left);
    if (afk.meter) afk.meter.style.setProperty("--p", String(Math.max(0, Math.min(100, left * 10))));
  }

  function afkShowWarning() {
    const afk = state.afk;
    if (!afk.running || afk.warning || afk.replaced) return;
    if (!afkShouldTrack()) return;
    afk.warning = true;
    afk.replaced = false;
    afk.seat = state.localSeat;
    afk.deadline = Date.now() + AFK_WARN_MS;
    afk.lastLeft = -1;
    paintAfkDialog("warning");
    updateAfkCountdown(10);
    openAfkDialog();
    if (BG.fx && typeof BG.fx.sound === "function") BG.fx.sound("yourturn");
    try {
      const activation = navigator.userActivation;
      if (navigator.vibrate && (!activation || activation.hasBeenActive)) navigator.vibrate([40, 60, 40]);
    } catch (err) { /* ignore */ }
  }

  function afkDismissWarning() {
    const afk = state.afk;
    if (!afk.warning) return;
    afk.warning = false;
    afk.deadline = 0;
    afk.lastActivityAt = Date.now();
    hideAfkDialog();
    BG.toast("واصل اللعب — أُلغي تنبيه الغياب.", "good");
  }

  /** تصفير كامل لمؤقّت الغياب بعد عودة ناجحة إلى المقعد. */
  function afkResetIdle() {
    const afk = state.afk;
    clearTimeout(afk.returnTimer);
    afk.returnTimer = null;
    afk.lastActivityAt = Date.now();
    afk.lastMoveAt = 0;
    afk.deadline = 0;
    afk.warning = false;
    afk.replaced = false;
    afk.returning = false;
    afk.seat = -1;
    if (afkEligible() && (!afk.running || !afk.tickTimer)) startAfkWatch();
  }

  /** سحب التحكم من اللاعب الضيف محليًا فور إرسال طلب الاستبدال. */
  function afkGuestTakeover(seat) {
    const afk = state.afk;
    afk.seat = seat;
    state.activeGuest = false;
    if (state.guestTimer) {
      clearInterval(state.guestTimer);
      state.guestTimer = null;
    }
    state.spectating = true;
    state.localSeat = -1;
    if (BG.app) {
      if (BG.app.netSetRole) BG.app.netSetRole(false, -1);
      if (BG.app.netSetSpectate) BG.app.netSetSpectate(true);
      if (BG.app.setMountVisible) BG.app.setMountVisible(true);
    }
    updateHud();
  }

  function afkReplaceNow() {
    const afk = state.afk;
    if (!afk.warning) return;
    if (!afkEligible() || !afkHasAgency()) {
      afk.warning = false;
      afk.deadline = 0;
      afk.lastActivityAt = Date.now();
      hideAfkDialog();
      return;
    }
    const seat = Number.isInteger(afk.seat) && afk.seat >= 0 ? afk.seat : state.localSeat;
    if (seat < 0) {
      afk.warning = false;
      hideAfkDialog();
      return;
    }
    afk.warning = false;
    afk.replaced = true;
    afk.deadline = 0;
    afk.seat = seat;
    paintAfkDialog("replaced");
    openAfkDialog();
    if (state.isHost) {
      const ok = !!(BG.onlineHost && BG.onlineHost.convertSelfToCpu && BG.onlineHost.convertSelfToCpu());
      if (!ok) {
        afk.replaced = false;
        hideAfkDialog();
        BG.toast("تعذّر استبدالك بكمبيوتر الآن.", "warn");
        return;
      }
      if (BG.app && BG.app.netSetSpectate) BG.app.netSetSpectate(true);
      updateHud();
      return;
    }
    afkGuestTakeover(seat);
    if (BG.net) BG.net.send({ t: "afk-out", seat });
  }

  function afkReturnNow() {
    const afk = state.afk;
    if (!afk.replaced) return;
    afk.replaced = false;
    afk.warning = false;
    afk.returning = true;
    afk.lastActivityAt = Date.now();
    hideAfkDialog();
    if (state.isHost) {
      if (BG.app && BG.app.netSetSpectate) BG.app.netSetSpectate(false);
      const ok = !!(BG.onlineHost && BG.onlineHost.restoreSelfFromCpu && BG.onlineHost.restoreSelfFromCpu());
      afk.returning = false;
      if (!ok) {
        afk.replaced = true;
        paintAfkDialog("replaced");
        openAfkDialog();
        BG.toast("تعذّرت استعادة مقعدك — حاول مجددًا.", "warn");
        return;
      }
      afkResetIdle();
      /* إن كان الدور الآن لكمبيوتر (أو توقّف مؤقّته أثناء التبديل) نستأنفه فورًا. */
      if (BG.app && BG.app.netResumeAI) BG.app.netResumeAI();
      updateHud();
      BG.toast("عدت إلى مقعدك — واصل اللعب.", "good");
      return;
    }
    const seat = afk.seat;
    if (!BG.net) {
      afk.returning = false;
      afk.replaced = true;
      paintAfkDialog("replaced");
      openAfkDialog();
      return;
    }
    BG.net.send({ t: "afk-back", seat, name: state.name });
    clearTimeout(afk.returnTimer);
    afk.returnTimer = setTimeout(() => {
      afk.returnTimer = null;
      if (!afk.returning) return;
      afk.returning = false;
      if (state.localSeat >= 0) {
        afkResetIdle();
        if (BG.app && typeof BG.app.netResume === "function") BG.app.netResume();
        updateHud();
        return;
      }
      afk.replaced = true;
      paintAfkDialog("replaced");
      openAfkDialog();
      BG.toast("تعذّرت استعادة مقعدك — تأكد من الاتصال وحاول مجددًا.", "warn");
    }, 3500);
  }

  function afkHandleBackOk(seat) {
    if (Number.isInteger(seat) && seat >= 0 && state.localSeat < 0) {
      state.localSeat = seat;
      if (BG.app && BG.app.netSetRole) BG.app.netSetRole(false, seat);
    }
    /* تصفير كامل لمهلة الغياب كي يبدأ العدّ من جديد بعد العودة. */
    afkResetIdle();
    /* لقطة coop قد تصل قبل afk-back-ok بينما المقعد ما يزال -1، فلا يستأنف
       اللعبة مؤقّتاتها. بعد تثبيت المقعد نستأنف محليًا (طور/ذكاء). */
    if (BG.app && typeof BG.app.netResume === "function") BG.app.netResume();
    hideAfkDialog();
    updateHud();
    BG.toast("عدت إلى مقعدك — واصل اللعب.", "good");
  }

  function afkHandleBackFail() {
    const afk = state.afk;
    clearTimeout(afk.returnTimer);
    afk.returnTimer = null;
    afk.returning = false;
    afk.replaced = true;
    afk.warning = false;
    paintAfkDialog("replaced");
    openAfkDialog();
    BG.toast("تعذّرت استعادة مقعدك — حاول مجددًا.", "warn");
  }

  function afkHandleReplaceFail() {
    const afk = state.afk;
    if (!afk.replaced || afk.returning) return;
    const seat = afk.seat;
    const def = seat >= 0 ? state.seats[seat] : null;
    if (def && def.type === "human" && (!def.peerId || !BG.net || def.peerId === BG.net.selfId)) {
      afk.replaced = false;
      afk.warning = false;
      afk.deadline = 0;
      afk.lastActivityAt = Date.now();
      hideAfkDialog();
      state.localSeat = seat;
      state.spectating = false;
      if (BG.app) {
        if (BG.app.netSetRole) BG.app.netSetRole(false, seat);
        if (BG.app.netSetSpectate) BG.app.netSetSpectate(false);
      }
      updateHud();
      scheduleNeedSync("afk-fail", 400);
      BG.toast("تعذّر استبدالك بكمبيوتر — واصل اللعب.", "warn");
      return;
    }
    BG.toast("تعذّر استبدالك بكمبيوتر الآن.", "warn");
  }

  function afkTick() {
    const afk = state.afk;
    if (!afk.running) return;
    if (!afkEligible()) {
      stopAfkWatch();
      return;
    }
    const now = Date.now();
    if (afk.replaced) return;
    if (afk.warning) {
      if (!afkHasAgency()) {
        afk.warning = false;
        afk.deadline = 0;
        afk.lastActivityAt = now;
        hideAfkDialog();
        return;
      }
      const left = Math.max(0, Math.ceil((afk.deadline - now) / 1000));
      updateAfkCountdown(left);
      if (now >= afk.deadline) afkReplaceNow();
      return;
    }
    if (!afkShouldTrack()) {
      afk.lastActivityAt = now;
      return;
    }
    if (now - afk.lastActivityAt >= AFK_IDLE_MS) afkShowWarning();
  }

  function startAfkWatch() {
    stopAfkWatch();
    if (!state.inGame || afkGameId() === "chess") return;
    const afk = state.afk;
    afk.running = true;
    afk.warning = false;
    afk.replaced = false;
    afk.returning = false;
    afk.deadline = 0;
    afk.seat = -1;
    afk.lastLeft = -1;
    afk.lastActivityAt = Date.now();
    afk.lastMoveAt = 0;
    afk.tickTimer = setInterval(afkTick, AFK_TICK_MS);
  }

  function stopAfkWatch() {
    const afk = state.afk;
    if (afk.tickTimer) {
      clearInterval(afk.tickTimer);
      afk.tickTimer = null;
    }
    clearTimeout(afk.returnTimer);
    afk.returnTimer = null;
    afk.running = false;
    afk.warning = false;
    afk.replaced = false;
    afk.returning = false;
    afk.deadline = 0;
    afk.seat = -1;
    hideAfkDialog();
  }

  function showReaction(emoji, name) {
    const host = document.getElementById("gameView") || document.body;
    const pop = BG.el("div", { class: "net-react-pop", "aria-hidden": "true" });
    pop.style.setProperty("--rx", (12 + Math.random() * 70).toFixed(1) + "%");
    pop.innerHTML = "<span>" + esc(emoji) + "</span><small>" + esc(name || "") + "</small>";
    if (BG.fx) BG.fx.sound("select");
    host.appendChild(pop);
    setTimeout(() => { if (pop.parentNode) pop.parentNode.removeChild(pop); }, 2800);
  }

  function sendReaction(emoji) {
    if (REACTIONS.indexOf(emoji) < 0) return;
    const now = Date.now();
    if (now - reactAt < 1200) return;
    reactAt = now;
    const name = localName();
    showReaction(emoji, name);
    if (!BG.net) return;
    if (state.isHost) BG.net.broadcast({ t: "react", e: emoji, n: name });
    else BG.net.send({ t: "react", e: emoji, n: name });
  }

  function updateHud() {
    if (!state.hud) return;
    const role = state.hud.querySelector(".net-hud-role");
    if (!role) return;
    const me = state.localSeat >= 0 ? seatName(state.localSeat) : "مشاهد";
    const icon = BG.net && BG.net.mode === "cloud" ? "🌍" : BG.net && BG.net.mode === "web" ? "🏫" : "📶";
    const myTurn = state.inGame && !state.spectating && !state.afk.replaced && state.localSeat >= 0 && state.lastSeat === state.localSeat;
    const mode = state.localSeat >= 0 ? (state.isHost ? "المضيف" : "لاعب") : "مشاهدة";
    role.textContent = icon + " " + mode + " · " + me + (myTurn ? " · دورك" : "");
    state.hud.classList.toggle("is-my-turn", myTurn);
  }

  function removeHud() {
    if (state.hudBodyObserver) {
      state.hudBodyObserver.disconnect();
      state.hudBodyObserver = null;
    }
    if (state.hud && state.hud.parentNode) state.hud.parentNode.removeChild(state.hud);
    state.hud = null;
    document.querySelectorAll(".net-react-pop").forEach((node) => node.remove());
  }

  /* ============================== الرسائل ============================== */

  /** بثّ صوت لعب (نرد، حركة، بطاقة…) كي يسمعه كل من في الغرفة. */
  function sendSound(name) {
    if (!state.inGame || !BG.net) return false;
    if (!BG.fx || typeof BG.fx.isSharedSound !== "function" || !BG.fx.isSharedSound(name)) return false;
    /* المضيف يشغّل حركات الكمبيوتر أيضًا، والضيف لا يبثّ إلا حين يكون دوره
       (أو في الألعاب التعاونية التي يتحرّك فيها الجميع). */
    if (!state.isHost) {
      if (state.localSeat < 0) return false;
      if (!state.coopMode && state.lastSeat !== state.localSeat) return false;
    }
    if (state.isHost) return BG.net.broadcast({ t: "fx", n: name }) > 0;
    return BG.net.send({ t: "fx", n: name });
  }

  function playRemoteSound(name) {
    if (!BG.fx || typeof BG.fx.remoteSound !== "function") return false;
    if (typeof BG.fx.isSharedSound === "function" && !BG.fx.isSharedSound(name)) return false;
    BG.fx.remoteSound(name);
    return true;
  }

  function onNetMessage(event) {
    const from = event && event.from;
    const data = event && event.data;
    if (!data || typeof data !== "object" || typeof data.t !== "string") return;
    if (!allowMessage(from, data.t)) return;
    if (data.t === "profile") {
      const profile = BG.playerProfile.normalize(data.profile);
      if (BG.net.isHost && from) {
        BG.net.setPeerProfile(from, profile);
        updateSeatProfile(from, profile);
        BG.net.broadcast({ t: "profile", peerId: from, profile }, from);
      } else if (data.peerId && BG.net.peers.some((peer) => peer.id === data.peerId)) {
        BG.net.setPeerProfile(data.peerId, profile);
        updateSeatProfile(data.peerId, profile);
      }
      return;
    }
    if (state.isHost) onHostMessage(from, data);
    else onGuestMessage(from, data);
  }

  function onHostMessage(from, data) {
    if (BG.onlineHost && BG.onlineHost.onHostMessage(from, data)) return;
    if (data.t === "rematch") {
      if (!state.inGame || !state.isHost || state.rematchStarting) return;
      const who = (BG.net.peerName && BG.net.peerName(from)) || "أحد اللاعبين";
      BG.confirm("إعادة اللعبة", "يطلب " + who + " إعادة اللعبة من البداية. سيعود الجميع إلى غرفة الانتظار ثم تبدأ الطاولة نفسها.", "أعد اللعبة", "ليس الآن").then((ok) => {
        if (ok) initiateRematch();
        else if (from) BG.net.sendTo(from, { t: "rematch-no" });
      });
      return;
    }
    if (data.t === "rematch-ready") {
      onRematchReady(from);
      return;
    }
    if (data.t === "log") {
      const message = safeLogHTML(data.message);
      if (!message) return;
      const kind = safeLogKind(data.kind);
      BG.app.appendLog(message, kind);
      BG.net.broadcast({ t: "log", message, kind }, from);
      return;
    }
    if (data.t === "ready") {
      onReady(from);
      return;
    }
    if (data.t === "need-sync") {
      if (!state.inGame || state.overShown || !state.hostReady) return;
      const senderSeat = state.seats.findIndex((seat) => seat && seat.peerId === from);
      if (senderSeat < 0) return;
      const snapshot = BG.app && BG.app.netSnapshot();
      if (!snapshot) return;
      const activeSeat = BG.app.netSeat();
      const over = BG.app.netOver();
      BG.net.sendTo(from, turnMessage(activeSeat, over));
      if (isCoopGame()) {
        BG.net.sendTo(from, { t: "coop", state: snapshot, activeSeat, over });
      } else if (senderSeat === activeSeat) {
        sendSync(senderSeat, snapshot, true);
      } else {
        BG.net.sendTo(from, { t: "spectate", state: snapshot, activeSeat, over });
      }
      return;
    }
    if (data.t === "react") {
      if (REACTIONS.indexOf(data.e) < 0) return;
      const who = String(BG.net.peerName(from) || data.n || "لاعب").slice(0, 18);
      BG.net.broadcast({ t: "react", e: data.e, n: who }, from);
      showReaction(data.e, who);
      return;
    }
    if (data.t === "fx") {
      if (!state.inGame || state.overShown) return;
      const name = typeof data.n === "string" ? data.n : "";
      if (!playRemoteSound(name)) return;
      BG.net.broadcast({ t: "fx", n: name }, from);
      return;
    }
    if (data.t === "state") {
      if (!state.inGame || state.overShown) return;
      const senderSeat = state.seats.findIndex((seat) => seat && seat.peerId === from);
      if (senderSeat < 0 || !state.seats[senderSeat] || state.seats[senderSeat].type !== "human") return;
      if (isCoopGame()) {
        if (BG.app && BG.app.netReceiveState(data)) {
          state.lastActiveStateAt = Date.now();
          state.lastHash = "";
          /* netLoad يوقف مؤقّتات الذكاء؛ نعيد تشغيلها كي لا يتجمّد دور الكمبيوتر التالي. */
          if (BG.app.netResumeAI) BG.app.netResumeAI();
          hostTick();
        }
        return;
      }
      /* لا نثق بـ activeSeat القادم من العميل: المرسل لا يلعب إلا من مقعده. */
      if (senderSeat !== state.lastSeat) return;
      data.activeSeat = senderSeat;
      const ok = BG.app.netReceiveState(data);
      if (ok) {
        state.lastActiveStateAt = Date.now();
        state.lastHash = "";
        /* بعد تطبيق نقلة ضيف قد يصبح الدور لكمبيوتر؛ نستأنف الذكاء فورًا. */
        if (BG.app.netResumeAI) BG.app.netResumeAI();
        hostTick();
      }
      return;
    }
    if (data.t === "over") {
      if (state.overShown) return;
      const senderSeat = state.seats.findIndex((seat) => seat && seat.peerId === from);
      if (senderSeat < 0) return;
      const payload = data.payload && typeof data.payload === "object" ? data.payload : {};
      state.overShown = true;
      BG.net.broadcast(overMessage(payload, data.state), from);
      BG.app.showGameOver(payload, true);
      return;
    }
    if (data.t === "ask-refute") {
      hostAskRefute(data.seat, data.combo, data.suggester).then((card) => {
        BG.net.sendTo(from, { t: "refute-result", id: data.id, card: card || null });
      });
      return;
    }
    if (data.t === "refute-response") {
      const pending = state.pendingRefutes.get(data.id);
      if (!pending) return;
      state.pendingRefutes.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(data.card || null);
      return;
    }
    if (data.t === "ask-trade") {
      hostConfirmTrade(data.seat, data.text).then((ok) => {
        BG.net.sendTo(from, { t: "trade-result", id: data.id, ok: !!ok });
      });
      return;
    }
    if (data.t === "trade-response") {
      const pending = state.pendingTrades.get(data.id);
      if (!pending) return;
      state.pendingTrades.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(!!data.ok);
      return;
    }
    if (data.t === "ask-auction") {
      hostAskAuction(data.seat, data.payload).then((bid) => {
        BG.net.sendTo(from, { t: "auction-result", id: data.id, bid: Number(bid) || 0 });
      });
      return;
    }
    if (data.t === "auction-response" || data.t === "auction-result") {
      const pending = state.pendingAuctions.get(data.id);
      if (!pending) return;
      state.pendingAuctions.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(Math.max(0, Number(data.bid) || 0));
      return;
    }
    if (data.t === "sync-failed") {
      state.synced[from] = false;
      /* عميل لم يستطع تطبيق الحالة (عادةً لأنه ما زال يجهّز اللعبة): نعيد له لقطة طازجة بعد مهلة قصيرة. */
      if (isCoopGame() && BG.app) {
        const snapshot = BG.app.netSnapshot();
        if (snapshot) {
          setTimeout(() => {
            if (!state.inGame || state.overShown || !BG.net) return;
            const snap = BG.app && BG.app.netSnapshot();
            if (snap) BG.net.sendTo(from, { t: "coop", state: snap, activeSeat: BG.app.netSeat(), over: !!BG.app.netOver() });
          }, 500);
        }
      }
      return;
    }
  }

  function onGuestMessage(from, data) {
    if (BG.onlineHost && BG.onlineHost.onGuestMessage(from, data)) return;
    if (data.t === "config") {
      if (data.owner) state.owner = data.owner;
      state.config = data;
      if (data.gameId) state.lobbyGame = data.gameId;
      if (data.seatCount) state.seatCount = data.seatCount;
      if (data.level) state.level = data.level;
      if (data.gameId && data.options) state.optionsByGame[data.gameId] = Object.assign({}, data.options);
      if (state.inRoom && !state.inGame) renderLobby();
      return;
    }
    if (data.t === "start") {
      guestStarted(data.payload);
      return;
    }
    if (data.t === "log") {
      const message = safeLogHTML(data.message);
      if (message) BG.app.appendLog(message, safeLogKind(data.kind));
      return;
    }
    if (data.t === "react") {
      if (REACTIONS.indexOf(data.e) >= 0) showReaction(data.e, cleanText(data.n, 18));
      return;
    }
    if (data.t === "fx") {
      if (!state.inGame || state.overShown) return;
      if (typeof data.n === "string") playRemoteSound(data.n);
      return;
    }
    if (data.t === "turn") {
      onTurn(data);
      return;
    }
    if (data.t === "sync") {
      onSync(data);
      return;
    }
    if (data.t === "coop") {
      onCoop(data);
      return;
    }
    if (data.t === "spectate") {
      onSpectate(data);
      return;
    }
    if (data.t === "afk-replaced") {
      return;
    }
    if (data.t === "afk-back-ok") {
      afkHandleBackOk(data.seat);
      return;
    }
    if (data.t === "afk-back-fail") {
      afkHandleBackFail();
      return;
    }
    if (data.t === "afk-replace-fail") {
      afkHandleReplaceFail();
      return;
    }
    if (data.t === "over") {
      state.lastOverPayload = data.payload && typeof data.payload === "object" ? data.payload : {};
      if (!state.overShown) {
        state.overShown = true;
        if (data.state) {
          try { BG.app.netReceiveState({ state: data.state }); } catch (err) { /* ignore */ }
        }
        BG.app.showGameOver(state.lastOverPayload, true);
      }
      return;
    }
    if (data.t === "refute-request") {
      promptRefute(data.cards || [], data.suggester || "").then((card) => {
        BG.net.send({ t: "refute-response", id: data.id, card: card || null });
      });
      return;
    }
    if (data.t === "refute-result") {
      const pending = state.pendingAsks.get(data.id);
      if (!pending) return;
      state.pendingAsks.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(data.card || null);
      return;
    }
    if (data.t === "trade-request") {
      BG.confirm("عرض تبادل جديد", data.text || "", "أوافق", "أرفض").then((ok) => {
        BG.net.send({ t: "trade-response", id: data.id, ok: !!ok });
      });
      return;
    }
    if (data.t === "trade-result") {
      const pending = state.pendingTrades.get(data.id);
      if (!pending) return;
      state.pendingTrades.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(!!data.ok);
      return;
    }
    if (data.t === "auction-request") {
      promptLocalAuction(data.payload).then((bid) => {
        BG.net.send({ t: "auction-response", id: data.id, bid: Number(bid) || 0 });
      });
      return;
    }
    if (data.t === "auction-result" || data.t === "auction-response") {
      const pending = state.pendingAuctions.get(data.id);
      if (!pending) return;
      state.pendingAuctions.delete(data.id);
      clearTimeout(pending.timer);
      pending.resolve(Math.max(0, Number(data.bid) || 0));
      return;
    }
    if (data.t === "abort") {
      abortGame(data.reason || "توقفت الجلسة.", false);
      return;
    }
    if (data.t === "lobby") {
      returnToLobbyLocal();
      return;
    }
    if (data.t === "rematch-go") {
      if (!state.inGame) return;
      if (BG.app && BG.app.closeGameOver) BG.app.closeGameOver();
      returnToLobbyLocal();
      BG.net.send({ t: "rematch-ready" });
      BG.toast("المضيف يعيد اللعبة — جارٍ التجهيز…", "good");
      return;
    }
    if (data.t === "rematch-no") {
      BG.toast("رفض المضيف إعادة اللعبة حاليًا.", "warn");
      if (state.inGame && state.overShown && state.lastOverPayload) {
        BG.app.showGameOver(state.lastOverPayload, true);
      }
    }
  }

  /* ============================== الدحض عبر الأجهزة ============================== */

  function cardInfo(id) {
    const instance = BG.app && BG.app.instance;
    if (instance && typeof instance.netCardInfo === "function") {
      try {
        const info = instance.netCardInfo(id);
        if (info) return Object.assign({ id }, info);
      } catch (err) { /* ignore */ }
    }
    return { id, name: id, icon: "🃏", cat: "", color: "#58d3a8" };
  }

  function promptRefute(cards, suggesterName) {
    return new Promise((resolve) => {
      if (!cards || !cards.length) { resolve(null); return; }
      const wrap = BG.el("div", { class: "cluedo-refute net-refute" });
      wrap.innerHTML =
        "<p>طلب دحض من <strong>" + esc(suggesterName) + "</strong>. لا تعرض هذه الشاشة لغيرك.</p>" +
        '<div class="cluedo-locked"><button type="button" class="bg-btn primary">👁 إظهار بطاقاتي المطابقة</button></div>';
      const dlg = BG.openDialog({
        title: "دحض سرّي عبر الشبكة",
        body: wrap,
        actions: [{ label: "لا أملك بطاقة مطابقة", value: "skip" }],
        className: "cluedo-refute-dialog",
      });
      dlg.dialog.setAttribute("data-sync-keep", "1");
      wrap.querySelector(".cluedo-locked button").addEventListener("click", () => {
        wrap.innerHTML =
          "<p>لديك " + cards.length + " بطاقة مطابقة. اختر <strong>واحدة</strong> لتعرضها على " + esc(suggesterName) + ":</p>" +
          '<div class="cluedo-refute-grid">' +
          cards.map((card) =>
            '<button type="button" class="cluedo-card-chip" data-card="' + esc(card.id) + '" style="--cc:' + esc(card.color || "#58d3a8") + '">' +
            '<span aria-hidden="true">' + esc(card.icon || "🃏") + "</span>" +
            '<strong>' + esc(card.name) + "</strong>" +
            (card.cat ? "<small>" + esc(card.cat) + "</small>" : "") +
            "</button>"
          ).join("") +
          "</div>" +
          '<p class="cluedo-hint">البطاقة الأخرى تبقى سرّية. لا تُظهر أكثر من بطاقة واحدة.</p>';
        wrap.querySelectorAll("[data-card]").forEach((chip) => {
          chip.addEventListener("click", () => dlg.close(chip.getAttribute("data-card")));
        });
        if (BG.fx) BG.fx.sound("reveal");
      });
      dlg.promise.then((value) => resolve(value && value !== "skip" ? value : null));
    });
  }

  function requestRemoteRefute(peerId, cards, suggesterName) {
    return new Promise((resolve) => {
      const id = "r" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingRefutes.delete(id);
        resolve(null);
      }, 90000);
      state.pendingRefutes.set(id, { resolve, timer });
      const ok = BG.net.sendTo(peerId, { t: "refute-request", id, cards, suggester: suggesterName });
      if (!ok) {
        clearTimeout(timer);
        state.pendingRefutes.delete(id);
        resolve(null);
      }
    });
  }

  function hostAskRefute(seat, combo, suggesterName) {
    const instance = BG.app && BG.app.instance;
    if (!instance || typeof instance.netRefuteMatches !== "function") return Promise.resolve(null);
    let ids = [];
    try { ids = instance.netRefuteMatches(seat, combo) || []; } catch (err) { ids = []; }
    if (!ids.length) return Promise.resolve(null);
    const cards = ids.map(cardInfo);
    if (seat === state.localSeat) return promptRefute(cards, suggesterName);
    const target = state.seats[seat];
    if (!target || !target.peerId) return Promise.resolve(cards[0].id);
    return requestRemoteRefute(target.peerId, cards, suggesterName);
  }

  function askRefutation(seat, combo, suggesterName) {
    if (!state.inGame) return Promise.resolve(null);
    if (state.isHost) return hostAskRefute(seat, combo, suggesterName);
    return new Promise((resolve) => {
      const id = "a" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingAsks.delete(id);
        resolve(null);
      }, 90000);
      state.pendingAsks.set(id, { resolve, timer });
      const ok = BG.net.send({ t: "ask-refute", id, seat, combo, suggester: suggesterName });
      if (!ok) {
        clearTimeout(timer);
        state.pendingAsks.delete(id);
        resolve(null);
      }
    });
  }

  /* ============================== التبادل عبر الأجهزة ============================== */

  function requestRemoteTrade(peerId, text) {
    return new Promise((resolve) => {
      const id = "t" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingTrades.delete(id);
        resolve(false);
      }, 120000);
      state.pendingTrades.set(id, { resolve, timer });
      const ok = BG.net.sendTo(peerId, { t: "trade-request", id, text });
      if (!ok) {
        clearTimeout(timer);
        state.pendingTrades.delete(id);
        resolve(false);
      }
    });
  }

  function hostConfirmTrade(seat, text) {
    if (seat === state.localSeat) {
      return BG.confirm("عرض تبادل جديد", text || "", "أوافق", "أرفض", { keep: true });
    }
    const target = state.seats[seat];
    if (!target || !target.peerId) return Promise.resolve(false);
    return requestRemoteTrade(target.peerId, text);
  }

  /* ============================== المزاد عبر الأجهزة ============================== */

  function promptLocalAuction(payload) {
    const instance = BG.app && BG.app.instance;
    if (instance && typeof instance.netAuctionPrompt === "function") {
      return instance.netAuctionPrompt(payload || {});
    }
    return Promise.resolve(0);
  }

  function requestRemoteAuction(peerId, payload) {
    return new Promise((resolve) => {
      const id = "u" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingAuctions.delete(id);
        resolve(0);
      }, 60000);
      state.pendingAuctions.set(id, { resolve, timer });
      const ok = BG.net.sendTo(peerId, { t: "auction-request", id, payload });
      if (!ok) {
        clearTimeout(timer);
        state.pendingAuctions.delete(id);
        resolve(0);
      }
    });
  }

  function hostAskAuction(seat, payload) {
    if (seat === state.localSeat) return promptLocalAuction(payload);
    const target = state.seats[seat];
    if (!target || !target.peerId) return Promise.resolve(0);
    return requestRemoteAuction(target.peerId, payload);
  }

  function auctionBid(seat, payload) {
    if (!state.inGame) return Promise.resolve(0);
    if (state.isHost) return hostAskAuction(seat, payload);
    return new Promise((resolve) => {
      const id = "u" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingAuctions.delete(id);
        resolve(0);
      }, 60000);
      state.pendingAuctions.set(id, { resolve, timer });
      const ok = BG.net.send({ t: "ask-auction", id, seat, payload });
      if (!ok) {
        clearTimeout(timer);
        state.pendingAuctions.delete(id);
        resolve(0);
      }
    });
  }

  function confirmTrade(seat, text) {
    if (!state.inGame) return Promise.resolve(false);
    if (state.isHost) return hostConfirmTrade(seat, text);
    return new Promise((resolve) => {
      const id = "q" + (++state.askSeq);
      const timer = setTimeout(() => {
        state.pendingTrades.delete(id);
        resolve(false);
      }, 120000);
      state.pendingTrades.set(id, { resolve, timer });
      const ok = BG.net.send({ t: "ask-trade", id, seat, text });
      if (!ok) {
        clearTimeout(timer);
        state.pendingTrades.delete(id);
        resolve(false);
      }
    });
  }

  /* ============================== السجل والنهاية ============================== */

  function relayLog(message, kind) {
    if (!state.inGame) return;
    if (state.isHost) BG.net.broadcast({ t: "log", message, kind });
    else BG.net.send({ t: "log", message, kind });
  }

  function overMessage(payload, fallbackState) {
    const snap = BG.app && BG.app.netSnapshot ? BG.app.netSnapshot() : null;
    const msg = { t: "over", payload: payload || {} };
    const encoded = snap || fallbackState;
    if (encoded) msg.state = encoded;
    return msg;
  }

  function coopUpdate() {
    if (!state.inGame || state.overShown || !isCoopGame()) return;
    if (state.isHost) {
      state.lastHash = "";
      hostTick();
      return;
    }
    if (!BG.net) return;
    const snap = BG.app && BG.app.netSnapshot();
    if (!snap) return;
    BG.net.send({ t: "state", state: snap, activeSeat: BG.app.netSeat(), over: !!BG.app.netOver() });
  }

  function gameOver(payload) {
    if (!state.inGame || state.overShown) return;
    stopAfkWatch();
    state.overShown = true;
    state.lastOverPayload = payload || {};
    clearHostSave();
    if (state.isHost) {
      BG.net.broadcast(overMessage(payload));
      BG.app.showGameOver(payload, true);
    } else {
      BG.net.send(overMessage(payload));
      BG.app.showGameOver(payload, true);
    }
  }

  /* ============================== إدارة الجلسة ============================== */

  function begin(detail) {
    state.inGame = true;
    state.connState = "online";
    state.hostReady = false;
    state.starting = false;
    state.game = detail.game;
    state.seats = detail.seats || [];
    state.localSeat = Number.isInteger(detail.localSeat) ? detail.localSeat : -1;
    state.isHost = !!detail.isHost;
    state.api = detail.api || null;
    state.mount = detail.mount || null;
    state.config = Object.assign({}, state.config || {}, {
      gameId: detail.game ? detail.game.id : state.lobbyGame,
      seats: state.seats,
      options: detail.options || (state.config && state.config.options) || null,
    });
    state.overShown = false;
    state.lastSeat = -1;
    state.lastAlertSeat = -1;
    state.lastHash = "";
    state.lastGuestHash = "";
    state.lastGuestSeat = -1;
    state.lastGuestOver = false;
    state.lastActiveStateAt = Date.now();
    state.needSyncAt = 0;
    state.startPayload = null;
    state.startPayloadAt = 0;
    state.lastStartPing = 0;
    state.startRetryCount = 0;
    state.lastTurnPulse = 0;
    state.syncSentAt = 0;
    state.msgWindows = Object.create(null);
    stopGuestWatch();
    state.activeGuest = false;
    state.spectating = false;
    state.spectateSeat = -1;
    state.spectateAt = 0;
    state.pendingSpectate = null;
    clearTimeout(state.spectateTimer);
    state.spectateTimer = null;
    state.initialized = false;
    state.synced = Object.create(null);
    state.pendingAsks.clear();
    state.pendingRefutes.clear();
    state.pendingTrades.clear();
    state.pendingAuctions.clear();
    hideOverlay();
    saveResume({ inGame: true });
    buildHud();
    ensureWaiting();
    clearAway();
    acquireWake();
    startAfkWatch();
    showWaiting(true, null, state.isHost ? "جارٍ تجهيز الطاولة…" : "المضيف يجهّز الطاولة…");
    if (BG.app) BG.app.setMountVisible(false);
  }

  function hostStartedHook(instance) {
    hostStarted();
    // إن كان الدور الأول لضيف، تُرسل الحالة فورًا بعد بدء المضيف.
    if (instance) setTimeout(hostTick, 80);
  }

  /* ------------------------------ إعادة اللعبة ------------------------------ */

  function onRematchReady(from) {
    if (!state.isHost || !state.rematchStarting || !state.rematchPending) return;
    state.rematchPending.delete(from);
    if (state.rematchPending.size) return;
    clearTimeout(state.rematchTimer);
    state.rematchTimer = setTimeout(finishRematch, 320);
  }

  function finishRematch() {
    state.rematchTimer = null;
    state.rematchStarting = false;
    state.rematchPending = null;
    if (!state.isHost || state.inGame) return;
    startAsHost();
  }

  /** يبدأ المضيف جولة جديدة باللعبة والإعدادات نفسها، بعد أن يعود الجميع إلى اللوبي. */
  function initiateRematch() {
    if (!state.inGame || !state.isHost || state.rematchStarting) return;
    const self = BG.net && BG.net.selfId;
    const humans = state.seats.filter((seat) => seat && seat.type === "human" && seat.peerId);
    const connected = new Set((BG.net.connectedPeers && BG.net.connectedPeers()) || []);
    const missing = humans.find((seat) => seat.peerId !== self && connected.size && !connected.has(seat.peerId));
    if (missing) {
      BG.toast("تعذّرت إعادة اللعبة — " + (missing.name || "أحد اللاعبين") + " غير متصل الآن.", "warn");
      return;
    }
    const guests = humans.filter((seat) => seat.peerId !== self).map((seat) => seat.peerId);
    if (BG.app && BG.app.closeGameOver) BG.app.closeGameOver();
    BG.net.broadcast({ t: "rematch-go" });
    returnToLobbyLocal();
    state.rematchStarting = true;
    state.rematchPending = new Set(guests);
    BG.toast("جارٍ إعادة اللعبة…", "good");
    if (!guests.length) {
      state.rematchTimer = setTimeout(finishRematch, 350);
      return;
    }
    state.rematchTimer = setTimeout(() => {
      state.rematchTimer = null;
      const left = state.rematchPending ? state.rematchPending.size : 0;
      state.rematchStarting = false;
      state.rematchPending = null;
      if (!left) {
        finishRematch();
        return;
      }
      if (state.isHost && !state.inGame) BG.toast("لم يجهز بعض اللاعبين — اضغط «ابدأ اللعبة» عندما يعودون.", "warn");
    }, 3200);
  }

  /** زر شاشة النهاية: المضيف يبدأ فورًا، والضيف يرسل طلبًا للمضيف. */
  function requestRematch() {
    if (!state.inGame) {
      BG.toast("لا توجد لعبة منتهية لإعادتها.", "warn");
      return;
    }
    if (state.isHost) {
      initiateRematch();
      return;
    }
    if (!BG.net) return;
    BG.net.send({ t: "rematch" });
    BG.toast("أُرسل طلب إعادة اللعبة إلى المضيف.", "good");
  }

  function returnToLobbyLocal() {
    stopAfkWatch();
    /* من كان مُستبدلًا بكمبيوتر يعود لمقعده عند اللوبي/إعادة اللعبة بدل أن يبقى كمبيوتر. */
    if (state.isHost && BG.onlineHost && BG.onlineHost.restoreAfkSeats) {
      BG.onlineHost.restoreAfkSeats();
    }
    clearInterval(state.hostTimer);
    clearTimeout(state.titleTimer);
    clearTimeout(state.rematchTimer);
    state.rematchTimer = null;
    state.rematchStarting = false;
    state.rematchPending = null;
    if (BG.app && BG.app.closeGameOver) BG.app.closeGameOver();
    if (state.baseTitle) document.title = state.baseTitle;
    state.baseTitle = "";
    clearAway();
    releaseWake();
    clearInterval(state.guestTimer);
    state.hostTimer = null;
    state.guestTimer = null;
    stopGuestWatch();
    clearHostSave();
    clearTimeout(state.readyTimer);
    state.readyTimer = null;
    clearTimeout(state.spectateTimer);
    state.spectateTimer = null;
    state.pendingSpectate = null;
    state.inGame = false;
    state.hostReady = false;
    state.starting = false;
    state.activeGuest = false;
    state.spectating = false;
    state.spectateSeat = -1;
    state.game = null;
    state.seats = [];
    state.localSeat = -1;
    state.api = null;
    state.mount = null;
    state.lastSeat = -1;
    state.lastHash = "";
    state.overShown = false;
    state.lastOverPayload = null;
    state.pendingAsks.clear();
    state.pendingRefutes.clear();
    state.pendingTrades.clear();
    removeHud();
    if (state.waiting && state.waiting.parentNode) state.waiting.parentNode.removeChild(state.waiting);
    state.waiting = null;
    saveResume({ inGame: false });
    if (BG.app) BG.app.goLibrary();
    showOverlay();
  }

  function returnToLobby() {
    if (!state.inGame) {
      showOverlay();
      return;
    }
    if (state.isHost) BG.net.broadcast({ t: "lobby" });
    else BG.net.send({ t: "lobby" });
    returnToLobbyLocal();
  }

  function abortGame(reason, notify) {
    if (!state.inGame) return;
    if (notify && state.isHost) BG.net.broadcast({ t: "abort", reason });
    BG.toast(reason || "توقفت الجلسة.", "warn");
    returnToLobbyLocal();
    if (state.overlay) {
      const status = state.overlay.querySelector("[data-net-status]");
      if (status) status.textContent = reason || "";
    }
  }

  function shutdown(silent) {
    stopAfkWatch();
    if (BG.onlineHost) BG.onlineHost.onShutdown();
    state.owner = "";
    clearInterval(state.hostTimer);
    clearTimeout(state.titleTimer);
    if (state.baseTitle) document.title = state.baseTitle;
    state.baseTitle = "";
    clearAway();
    releaseWake();
    if (!silent) {
      state.lastJoin = null;
      state.reclaimId = "";
      clearResume();
      clearHostSave();
    }
    stopGuestWatch();
    clearInterval(state.guestTimer);
    clearTimeout(state.readyTimer);
    clearTimeout(state.spectateTimer);
    state.hostTimer = null;
    state.guestTimer = null;
    state.readyTimer = null;
    state.spectateTimer = null;
    state.pendingSpectate = null;
    state.inGame = false;
    state.inRoom = false;
    state.hostReady = false;
    state.hostAway = false;
    state.starting = false;
    state.activeGuest = false;
    state.spectating = false;
    state.spectateSeat = -1;
    state.overShown = false;
    state.lastAlertSeat = -1;
    state.game = null;
    state.seats = [];
    state.localSeat = -1;
    state.api = null;
    state.mount = null;
    state.pendingReady.clear();
    state.pendingAsks.clear();
    state.pendingRefutes.clear();
    state.pendingTrades.clear();
    state.pendingAuctions.clear();
    state.config = null;
    removeHud();
    if (state.waiting && state.waiting.parentNode) state.waiting.parentNode.removeChild(state.waiting);
    state.waiting = null;
    hideOverlay();
    if (state.overlay && state.overlay.parentNode) {
      state.overlay.parentNode.removeChild(state.overlay);
      state.overlay = null;
    }
    if (BG.net) BG.net.leave();
    if (!silent) BG.toast("غادرت الغرفة.");
  }

  /* ============================== الأحداث ============================== */

  /** لاعب بشري انقطع اتصاله: نمنحه مهلة للعودة بدل إنهاء الجلسة للجميع (الجوال يقطع كثيرًا لثوانٍ) */
  function markAway(seat) {
    if (BG.onlineHost && BG.onlineHost.onSeatLost(seat)) return;
    const def = state.seats[seat];
    if (!def || def.type !== "human" || state.away[seat]) return;
    const name = def.name || "أحد اللاعبين";
    BG.toast("انقطع اتصال " + name + " — ننتظر عودته لمدة 40 ثانية.", "warn");
    state.away[seat] = {
      name,
      timer: setTimeout(() => {
        delete state.away[seat];
        abortGame("لم يعد " + name + " — عاد الجميع إلى غرفة الانتظار.", true);
      }, 40000),
    };
    if (state.lastSeat === seat) showWaiting(true, seat, name + " انقطع اتصاله — بانتظار عودته…");
  }

  /** انضمام أثناء اللعب: إما عودة لاعب منقطع (نفس الاسم) أو مشاهد جديد. */
  function lateJoin(peer) {
    if (BG.onlineHost && BG.onlineHost.onLateJoin(peer)) return;
    if (!state.inGame || !state.isHost || !state.hostReady || !state.game || !peer || !peer.id) return;
    const wanted = String(peer.name || "").trim().toLowerCase();
    const back = Object.keys(state.away).map(Number).find((i) =>
      String((state.seats[i] || {}).name || "").trim().toLowerCase() === wanted);
    if (back !== undefined) {
      clearTimeout(state.away[back].timer);
      delete state.away[back];
      state.seats[back] = Object.assign({}, state.seats[back], { peerId: peer.id });
      state.synced[peer.id] = false;
      BG.toast((state.seats[back].name || "اللاعب") + " عاد إلى الطاولة.", "good");
      if (state.lastSeat !== state.localSeat) {
        state.chipKey = "";
        if (state.localSeat < 0) showWatchChip(state.lastSeat);
      }
    }
    BG.net.sendTo(peer.id, {
      t: "start",
      payload: {
        gameId: state.game.id,
        seats: state.seats,
        level: state.level,
        options: (state.config && state.config.options) || null,
        roomCode: BG.net.roomCode,
      },
    });
  }

  /** استعادة غرفة المضيف بعد إعادة تحميل صفحته: ننشئ الغرفة بالرمز نفسه ثم نستعيد الطاولة. */
  async function resumeHostSession(saved, opts) {
    saved = saved || readResume();
    const options = opts || {};
    const hostSave = readHostSave();
    if (!saved || !saved.code || !hostSave || state.busy || state.inRoom || !BG.net) return false;
    if (String(hostSave.code).toUpperCase() !== String(saved.code).toUpperCase()) return false;
    if (!BG.app || !BG.app.startNetworkGame || !BG.app.netActivate) return false;

    state.busy = true;
    state.name = saved.name || hostSave.owner || savedName() || "المضيف";
    saveName();
    if (saved.mode && BG.net.mode !== saved.mode && !BG.net.role) BG.net.setMode(saved.mode);
    showOverlay();
    const say = (text, cls) => {
      const status = state.overlay && state.overlay.querySelector("[data-net-status]");
      if (!status) return;
      status.className = "net-status " + (cls || "is-busy");
      status.textContent = text || "";
    };
    say("جارٍ استعادة غرفتك " + hostSave.code + "…");

    try {
      await BG.net.createRoom(state.name, { code: hostSave.code });
    } catch (err) {
      state.busy = false;
      renderLobby();
      say("تعذّر استعادة الغرفة — قد يكون الرمز مستخدمًا الآن. " + ((err && err.message) || ""), "is-error");
      if (!options.quiet) BG.toast("تعذّر استعادة غرفتك السابقة.", "warn");
      return false;
    }

    if (!BG.net.isHost || String(BG.net.roomCode || "").toUpperCase() !== hostSave.code) {
      state.busy = false;
      renderLobby();
      say("تعذّر استعادة الغرفة بالرمز نفسه.", "is-error");
      if (!options.quiet) BG.toast("تعذّر استعادة غرفتك السابقة.", "warn");
      return false;
    }
    if (BG.net.ensureHostConnections) BG.net.ensureHostConnections();

    /* غرفة انتظار: نعيد فتح اللوبي بالمضيف نفسه دون الحاجة إلى لقطة لعبة. */
    if (!hostSave.inGame) {
      const lobbyGame = gameDef(hostSave.gameId);
      const level = cleanText(hostSave.level || "normal", 12) || "normal";
      state.lobbyGame = hostSave.gameId;
      state.level = level;
      state.owner = hostSave.owner || state.name;
      state.isHost = true;
      state.inGame = false;
      state.hostReady = false;
      state.game = null;
      state.seats = [];
      state.reclaimId = "";
      state.seatCount = clampSeatCount(lobbyGame, hostSave.seatCount || (Array.isArray(hostSave.seats) ? hostSave.seats.length : 0) || 2);
      const seats = buildSeats(hostSave.gameId, state.seatCount, level);
      const mine = seats.findIndex((seat) => seat.peerId === BG.net.selfId);
      state.localSeat = mine >= 0 ? mine : 0;
      state.config = {
        gameId: hostSave.gameId,
        seatCount: state.seatCount,
        level,
        seats,
        options: hostSave.options || optionsFor(hostSave.gameId),
      };
      if (hostSave.options) state.optionsByGame[hostSave.gameId] = Object.assign({}, hostSave.options);
      state.inRoom = true;
      state.lastJoin = null;
      state.busy = false;
      if (BG.app && BG.app.goLibrary) BG.app.goLibrary();
      renderLobby();
      saveResume({ inGame: false });
      saveHostSnapshot(true);
      BG.toast("استُعيدت غرفتك (" + hostSave.code + ") — بانتظار انضمام اللاعبين.", "good");
      return true;
    }

    const game = gameDef(hostSave.gameId);
    const seats = (Array.isArray(hostSave.seats) ? hostSave.seats : []).map((seat) => {
      const type = seat && seat.type === "cpu" ? "cpu" : "human";
      return {
        name: cleanText((seat && seat.name) || "لاعب", 24),
        type,
        isCpu: type === "cpu",
        level: cleanText((seat && seat.level) || "normal", 12) || "normal",
        peerId: seat && seat.peerId ? String(seat.peerId) : null,
        profile: seat && seat.profile ? BG.playerProfile.normalize(seat.profile) : null,
        proxyFor: seat && seat.proxyFor ? cleanText(seat.proxyFor, 24) : null,
      };
    });
    const localSeat = Number.isInteger(hostSave.localSeat) && hostSave.localSeat >= 0 && hostSave.localSeat < seats.length
      ? hostSave.localSeat
      : seats.findIndex((seat) => seat.type === "human");
    if (!game || !seats.length || localSeat < 0) {
      state.busy = false;
      renderLobby();
      say("لقطة الغرفة السابقة غير صالحة.", "is-error");
      return false;
    }

    if (seats[localSeat]) {
      seats[localSeat].type = "human";
      seats[localSeat].isCpu = false;
      seats[localSeat].peerId = BG.net.selfId;
      if (!seats[localSeat].name) seats[localSeat].name = state.name;
    }
    state.lobbyGame = hostSave.gameId;
    state.level = cleanText(hostSave.level || "normal", 12) || "normal";
    state.seatCount = seats.length;
    state.owner = hostSave.owner || state.name;
    state.localSeat = localSeat;
    state.isHost = true;
    state.reclaimId = "";
    state.config = {
      gameId: hostSave.gameId,
      seatCount: seats.length,
      level: state.level,
      seats,
      options: hostSave.options || null,
    };
    if (hostSave.options) state.optionsByGame[hostSave.gameId] = Object.assign({}, hostSave.options);
    state.inRoom = true;
    state.lastJoin = null;
    state.busy = false;

    const payload = {
      gameId: hostSave.gameId,
      seats,
      level: state.level,
      options: hostSave.options || null,
      roomCode: hostSave.code,
      owner: state.owner,
    };
    BG.app.startNetworkGame(payload);
    state.localSeat = localSeat;
    state.seats = seats;
    const restored = BG.app.netActivate(hostSave.snap);
    if (!restored) {
      BG.toast("تعذّر استعادة الطاولة — عادت الغرفة إلى الانتظار.", "warn");
      returnToLobbyLocal();
      return false;
    }
    state.inGame = true;
    state.hostReady = false;
    state.lastSeat = -1;
    state.lastHash = "";
    state.lastGuestHash = "";
    state.initialized = false;
    state.synced = Object.create(null);
    hostStarted();
    if (BG.app.setMountVisible) BG.app.setMountVisible(true);
    showWaiting(false);
    saveResume({ inGame: true, host: true });
    saveHostSnapshot(true);
    BG.toast("استُعيدت غرفتك (" + hostSave.code + ") — بانتظار عودة اللاعبين.", "good");
    return true;
  }

  async function resumeSession(saved, opts) {
    saved = saved || readResume();
    if (!saved || state.busy || state.inRoom || !BG.net) return false;
    const options = opts || {};
    state.busy = true;
    state.reclaimId = saved.peerId || state.reclaimId || "";
    if (saved.name) {
      state.name = saved.name;
      saveName();
    }
    if (saved.mode && BG.net.mode !== saved.mode && !BG.net.role) BG.net.setMode(saved.mode);
    showOverlay();
    const say = (text, cls) => {
      const status = state.overlay && state.overlay.querySelector("[data-net-status]");
      if (!status) return;
      status.className = "net-status " + (cls || "is-busy");
      status.textContent = text || "";
    };
    const candidates = BG.onlineHost && BG.onlineHost.candidateRooms
      ? BG.onlineHost.candidateRooms(saved.code)
      : [saved.code];
    /* في الوضع العالمي كل محاولة تنتظر اتصالًا كاملًا؛ نكتفي بالرمز الأصلي
       ونترك البحث في الغرف المنقولة للوضع المحلي/المدرسي حيث الفشل سريع. */
    const codes = BG.net.mode === "cloud" ? candidates.slice(0, 1) : candidates;
    const deadline = Date.now() + (options.timeoutMs || 26000);
    let lastError = "";
    while (Date.now() < deadline && !state.inRoom) {
      for (let i = 0; i < codes.length; i += 1) {
        if (state.inRoom) break;
        say("جارٍ استئناف الغرفة " + codes[i] + "…");
        try {
          await BG.net.joinRoom(codes[i], state.name || saved.name || "اللاعب");
          state.inRoom = true;
          state.lastJoin = { code: codes[i], name: state.name };
          state.pendingInvite = "";
          state.busy = false;
          saveResume();
          scheduleClaimRetries();
          renderLobby();
          BG.toast("عدت إلى الغرفة (" + codes[i] + ").", "good");
          return true;
        } catch (err) {
          lastError = (err && err.message) || "";
        }
      }
      if (!state.inRoom) await new Promise((resolve) => setTimeout(resolve, 1400));
    }
    state.busy = false;
    if (state.inRoom) return true;
    renderLobby();
    say("تعذّر استئناف الغرفة السابقة" + (lastError ? " — " + lastError : "."), "is-error");
    if (!options.quiet) BG.toast("تعذّر استئناف الغرفة السابقة.", "warn");
    return false;
  }

  async function tryRejoin(info) {
    try {
      state.name = info.name || state.name;
      const saved = readResume();
      state.reclaimId = (saved && saved.peerId) || state.reclaimId || "";
      await BG.net.joinRoom(info.code, state.name);
      state.inRoom = true;
      state.lastJoin = info;
      saveResume();
      scheduleClaimRetries();
      showOverlay();
      BG.toast("عدت إلى الغرفة — بانتظار المضيف.", "good");
      return true;
    } catch (err) {
      BG.toast((err && err.message) || "تعذّرت إعادة الاتصال.", "warn");
      return false;
    }
  }

  function bindNetworkEvents() {
    if (!BG.net) return;
    document.addEventListener("bgprofilechange", (event) => {
      const detail = event.detail || {};
      const profile = BG.playerProfile.normalize(detail);
      if (!state.inRoom || !BG.net.role) {
        const nameInput = state.overlay && state.overlay.querySelector("[data-net-name]");
        const applyName = !nameInput || document.activeElement !== nameInput;
        const nextName = BG.playerProfile.cleanName(profile.name);
        const previousName = BG.playerProfile.cleanName(detail.previous && detail.previous.name);
        const currentName = BG.playerProfile.cleanName(state.name);
        const genericName = !currentName || currentName === "اللاعب" || currentName === "لاعب ضيف";
        if (nextName && applyName && (!previousName || genericName || currentName === previousName)) {
          state.name = nextName;
          saveName();
          if (nameInput) nameInput.value = nextName;
        } else if (!nextName && applyName && previousName && currentName === previousName) {
          state.name = "اللاعب";
          saveName();
          if (nameInput) nameInput.value = state.name;
        }
        const avatarBox = state.overlay && state.overlay.querySelector("[data-net-profile-avatar]");
        if (avatarBox) {
          avatarBox.innerHTML = BG.playerProfile.avatarHTML(profile, "net-profile-avatar");
          avatarBox.title = nextName || "ملف اللاعب";
        }
        return;
      }
      updateSeatProfile(BG.net.selfId, profile);
      publishSelfProfile();
    });
    BG.net.on("room", () => {
      state.inRoom = true;
      state.isHost = !!(BG.net && BG.net.isHost);
      state.name = state.name || savedName() || "اللاعب";
      if (BG.net.isHost && !state.owner) state.owner = state.name;
      saveResume();
      clearInviteParam();
      if (BG.net.isHost) {
        if (!state.lobbyGame) state.lobbyGame = (BG.games[0] && BG.games[0].id) || "";
        state.seatCount = clampSeatCount(currentGameDef(), state.seatCount);
        state.config = { gameId: state.lobbyGame, seatCount: state.seatCount, level: state.level, seats: buildSeats(state.lobbyGame, state.seatCount, state.level) };
      }
      publishSelfProfile();
      renderLobby();
    });
    BG.net.on("peers", () => {
      if (BG.onlineHost) BG.onlineHost.onPeers();
      if (state.inRoom) {
        if (BG.net.isHost) {
          state.seatCount = clampSeatCount(currentGameDef(), state.seatCount);
          BG.net.ensureHostConnections();
        }
        if (!state.inGame) {
          renderLobby();
          /* تحديث توزيع المقاعد عند وصول لاعب جديد: رسالة config السابقة قد تكون
             سبقت اكتمال قناة الاتصال، فيبقى الضيف يرى نفسه «مشاهدًا». */
          if (BG.net.isHost) broadcastConfig();
        }
      }
    });
    BG.net.on("peer-joined", (peer) => {
      if (BG.fx) BG.fx.sound("join");
      if (BG.onlineHost && BG.onlineHost.onPeerJoined(peer)) return;
      if (state.inRoom && BG.net.isHost) {
        BG.net.ensureHostConnections();
        if (state.inGame) {
          lateJoin(peer);
          return;
        }
        renderLobby();
        broadcastConfig();
      }
    });
    BG.net.on("peer-open", (info) => {
      if (state.inRoom && BG.net.isHost && info && info.id) {
        BG.net.peers.forEach((peer) => {
          if (peer.profile) BG.net.sendTo(info.id, { t: "profile", peerId: peer.id, profile: peer.profile });
        });
      }
      if (state.inRoom && BG.net.isHost && !state.inGame) broadcastConfig();
      if (state.inRoom && !state.inGame) renderLobby();
    });
    BG.net.on("peer-state", () => { if (state.inRoom && !state.inGame) renderLobby(); });
    BG.net.on("reconnect", (info) => {
      if (!state.inRoom) return;
      /* عاد المضيف نفسه بعد إعادة تحميل/انقطاع في الشبكة المحلية: القناة أُعيد توجيهها. */
      if (info && info.hostRestored) {
        if (state.isHost) return;
        state.hostAway = false;
        updateHudConnection("online");
        if (state.inGame) {
          showWaiting(false);
          BG.toast("عاد المضيف — جارٍ مزامنة الطاولة…", "good");
          scheduleNeedSync("host-back", 300);
          scheduleClaimRetries();
        } else {
          renderLobby();
          BG.toast("عاد المضيف إلى الغرفة.", "good");
        }
        return;
      }
      if (state.isHost) return;
      const previous = info && info.previousId;
      if (previous) state.reclaimId = previous;
      const wasAway = state.hostAway;
      state.hostAway = false;
      updateHudConnection("online");
      if (!state.inGame) {
        renderLobby();
        return;
      }
      if (wasAway) {
        showWaiting(false);
        BG.toast("عاد الاتصال بالمضيف — جارٍ مزامنة الطاولة…", "good");
      } else {
        BG.toast("عاد الاتصال — جارٍ استرداد مقعدك…", "good");
      }
      scheduleClaimRetries();
      scheduleNeedSync("reconnect", 1200);
    });
    BG.net.on("host-away", (info) => {
      if (state.isHost || !state.inRoom) return;
      state.hostAway = true;
      updateHudConnection("reconnecting");
      if (state.inGame) showWaiting(true, state.localSeat, "انقطع اتصال المضيف — نحاول إعادته…");
      else renderLobby();
      BG.toast((info && info.reason) || "انقطع اتصال المضيف — نحاول إعادة الاتصال…", "warn");
    });
    BG.net.on("peer-left", (id) => {
      if (BG.fx) BG.fx.sound("leave");
      if (state.inRoom && !state.inGame) renderLobby();
      if (state.inGame) {
        const seat = state.seats.findIndex((item) => item.peerId === id);
        if (seat >= 0) {
          if (state.isHost) markAway(seat);
          else if (state.localSeat === seat) abortGame("انقطع اتصالك بالجلسة.", false);
        }
      }
    });
    BG.net.on("room-closed", (info) => {
      if (BG.onlineHost && BG.onlineHost.onRoomClosed(info)) return;
      const reason = (info && info.reason) || "أغلقت الغرفة.";
      const final = !!(info && info.final) || /أنهى المضيف|غادر المضيف|غادر أحد اللاعبين|طرد/.test(reason);
      if (final) clearResume();
      const rejoin = state.lastJoin && !BG.net.isHost && !final && /انقطع/.test(reason) ? state.lastJoin : null;
      state.inRoom = false;
      state.inGame = false;
      shutdown(true);
      if (rejoin) {
        BG.openDialog({
          title: "انقطع الاتصال",
          body: "<p>" + esc(reason) + " يمكنك محاولة العودة إلى الغرفة نفسها — إن كانت المباراة مستمرة فستعود إلى مقعدك.</p>",
          actions: [{ label: "المكتبة", value: "library" }, { label: "إعادة الاتصال", value: "rejoin", primary: true }],
        }).promise.then(async (value) => {
          if (value === "rejoin" && await tryRejoin(rejoin)) return;
          if (BG.app) BG.app.goLibrary();
        });
        return;
      }
      BG.alert("انتهت الغرفة", reason).then(() => {
        if (BG.app) BG.app.goLibrary();
      });
    });
    BG.net.on("close", () => {
      if (BG.onlineHost && BG.onlineHost.onTransportClosed()) return;
      if (state.inRoom) {
        state.inRoom = false;
        const wasGame = state.inGame;
        state.inGame = false;
        shutdown(true);
        if (wasGame) BG.toast("انقطع الاتصال بخادم الإشارات.", "warn");
        if (BG.app) BG.app.goLibrary();
      }
    });
    BG.net.on("error", (message) => {
      if (!state.inRoom) {
        const status = state.overlay && state.overlay.querySelector("[data-net-status]");
        if (status) {
          status.textContent = message || "";
          status.className = "net-status is-error";
        }
      } else {
        BG.toast(message || "خطأ في الشبكة.", "warn");
      }
    });
    BG.net.on("message", onNetMessage);
    BG.net.on("latency", updateHudPing);
    BG.net.on("status", (info) => {
      const next = (info && info.status) || "";
      const previous = state.connState;
      if (next === "reconnecting") {
        updateHudConnection("reconnecting");
        if (state.inRoom && previous !== "reconnecting") BG.toast("الاتصال غير مستقر… تجري إعادة المحاولة.", "warn");
        return;
      }
      if (next === "closed" || next === "error") {
        updateHudConnection("offline");
        return;
      }
      if (next === "room" || next === "connected") {
        updateHudConnection("online");
        if (state.inGame && (previous === "reconnecting" || previous === "offline")) {
          BG.toast("عاد الاتصال بالجلسة.", "good");
        }
      }
    });
  }

  /* ============================== الإقلاع ============================== */

  function initOnline() {
    const btn = document.getElementById("btnOnline");
    if (btn) btn.addEventListener("click", openLobby);
    state.name = savedName() || "اللاعب";
    try { state.notify = localStorage.getItem(NOTIFY_KEY) === "1"; } catch (err) { state.notify = false; }
    try {
      const params = new URLSearchParams(location.search);
      state.autoCreateLanRoom = params.get("autocreate") === "1";
      const requestedMode = state.autoCreateLanRoom ? "lan" : params.get("mode");
      const relayParam = params.get("relay");
      if (relayParam && BG.net.setRelayUrl) BG.net.setRelayUrl(relayParam);
      if (requestedMode === "cloud" || requestedMode === "lan" || requestedMode === "web") BG.net.setMode(requestedMode);
      const join = (params.get("join") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
      if (join.length >= 4) {
        state.pendingInvite = join;
        state.inviteTried = false;
        state.inviteFromUrl = true;
      }
      if (state.autoCreateLanRoom) {
        if (state.pendingInvite) state.autoCreateLanRoom = false;
        params.delete("autocreate");
        const cleanUrl = new URL(location.href);
        cleanUrl.searchParams.delete("autocreate");
        history.replaceState(history.state, "", cleanUrl.toString());
      }
    } catch (err) { /* ignore */ }
    bindNetworkEvents();
    bindAfkActivity();
    /* لقطة أخيرة عند إخفاء الصفحة أو إعادة تحميلها: لا نعتمد على المؤقّت وحده. */
    const persistHostSnapshot = () => {
      if (!state.isHost || !state.inRoom) return;
      saveHostSnapshot(true);
    };
    window.addEventListener("pagehide", persistHostSnapshot);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") persistHostSnapshot();
    });
    const savedSession = readResume();
    const savedHost = savedSession && savedSession.host ? readHostSave() : null;
    if (!state.pendingInvite && !state.autoCreateLanRoom && savedHost &&
        Date.now() - savedSession.at < RESUME_RELOAD_MS && pageWasReloaded()) {
      openLobby();
      setTimeout(() => { resumeHostSession(savedSession, { quiet: true }); }, 120);
      return;
    }
    if (!state.pendingInvite && !state.autoCreateLanRoom && savedSession && savedSession.inGame &&
        Date.now() - savedSession.at < RESUME_RELOAD_MS && pageWasReloaded()) {
      openLobby();
      setTimeout(() => { resumeSession(savedSession, { quiet: true, timeoutMs: 22000 }); }, 120);
      return;
    }
    if (state.pendingInvite || state.autoCreateLanRoom) {
      openLobby();
      if (state.autoCreateLanRoom) {
        state.autoCreateLanRoom = false;
        autoCreateLanRoom();
      }
    }
  }

  BG.online = {
    openLobby,
    begin,
    hostStarted: hostStartedHook,
    showWaiting,
    relayLog,
    gameOver,
    coopUpdate,
    askRefutation,
    confirmTrade,
    auctionBid,
    returnToLobby,
    requestRematch,
    shutdown,
    abortGame,
    sendSound,
    resumeSession,
    resumeHostSession,
    get active() { return state.inGame; },
    get room() { return state.inRoom; },
    get localSeat() { return state.localSeat; },
    get seats() { return state.seats.slice(); },
    get isHost() { return state.isHost; },
    get afk() { return state.afk; },
    get debug() { return state; },
  };

  /* جسر داخلي لوحدة المضيف (online-host.js): لوحة التحكم واستبدال اللاعبين ونقل المضيف */
  BG.online._core = {
    state,
    esc,
    gameDef,
    optionsFor,
    clampSeatCount,
    buildSeats,
    lobbyHumanPeers,
    renderLobby,
    broadcastConfig,
    startAsHost,
    abortGame,
    returnToLobbyLocal,
    shutdown,
    showOverlay,
    hideOverlay,
    showWaiting,
    showWatchChip,
    hostStarted,
    hostTick,
    buildHud,
    removeHud,
    sendSync,
    pushSpectate,
    broadcastTurn,
    turnMessage,
    updateHud,
    alertLocalTurn,
    clearAway,
    acquireWake,
    savedName,
    saveResume,
    clearResume,
    resumeSession,
    resumeHostSession,
    saveHostSnapshot,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initOnline);
  else initOnline();
})();
