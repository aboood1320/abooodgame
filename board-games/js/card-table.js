/* ==========================================================================
   طاولة ألعاب الورق — ساحة حمراء متوهجة ومقاعد على طريقة أونو على Steam
   الطبقة خارج جذر اللعبة، لذلك تبقى المقاعد ثابتة حتى لو أعادت اللعبة رسم
   محتواها بالكامل. المقاعد حول الساحة: الخصوم في الأعلى والجوانب، واللاعب
   المحلي في الزاوية السفلية اليسرى كما في الصورة المرجعية.
   ========================================================================== */
(function () {
  "use strict";

  const BG = (window.BG = window.BG || {});

  /* ألعاب الورق التي تحصل على الطاولة المشتركة.
     أونو مستثنى لأن لديه طاولة ومقاعد خاصة به، وقد رُبطت أفاتاراته هناك. */
  const GAME_IDS = {
    "waraq": 1,
    "love-letter": 1,
    "coup": 1,
    "for-sale": 1,
    "no-thanks": 1,
    "skull": 1,
    "the-mind": 1,
    "the-crew": 1,
    "hanabi": 1,
    "dominion": 1,
    "seven-wonders": 1,
    "wingspan": 1,
    "terraforming-mars": 1,
    "codenames": 1,
    "kootbositta": 1,
    "rummikub": 1,
    "splendor": 1,
  };

  const WIDE_QUERY = "(min-width: 1120px)";
  const SIDES = ["top", "left", "right", "bottom"];
  const TOP_LIMIT = 3;

  let view = null;
  let statusObserver = null;
  let countTimer = null;

  function enabled(game) {
    return !!(game && GAME_IDS[game.id]);
  }

  function isWide() {
    try {
      return window.matchMedia(WIDE_QUERY).matches;
    } catch (err) {
      return (window.innerWidth || 0) >= 1120;
    }
  }

  /* توزيع المقاعد كما في الصورة: اللاعب المحلي في الزاوية السفلية اليسرى
     داخل الممر الجانبي (وليس أسفل اللوحة)، والخصوم على القوس العلوي
     (يسار، وسط، يمين) ثم على الجانبين. */
  function sidesFor(count, localIndex, wide) {
    const sides = new Array(count);
    if (!count) return sides;

    if (!wide) {
      for (let i = 0; i < count; i++) {
        sides[i] = i === localIndex ? "bottom" : "top";
      }
      return sides;
    }

    /* في وضع المشاهدة لا يوجد مقعد محلي؛ نوزّع الجميع على القوس. */
    if (localIndex < 0 || localIndex >= count) {
      for (let i = 0; i < count; i++) {
        if (i < TOP_LIMIT) sides[i] = "top";
        else sides[i] = (i - TOP_LIMIT) % 2 === 0 ? "right" : "left";
      }
      return sides;
    }

    /* المحلي في الممر الأيسر عند القاع، والخصوم الثلاثة في الأعلى. */
    sides[localIndex] = "left";
    let topCount = 0;
    let sideIndex = 0;
    for (let i = 0; i < count; i++) {
      if (i === localIndex) continue;
      if (topCount < TOP_LIMIT) {
        sides[i] = "top";
        topCount++;
      } else {
        sides[i] = sideIndex % 2 === 0 ? "right" : "left";
        sideIndex++;
      }
    }
    return sides;
  }

  function firstHumanIndex(roster) {
    return (roster || []).findIndex((player) => player && !player.isCpu && player.type !== "cpu");
  }

  function resolveLocalIndex(roster, netCtx) {
    if (netCtx && netCtx.spectate) return -1;
    if (netCtx && Number.isInteger(netCtx.seat) && netCtx.seat >= 0 && netCtx.seat < roster.length) {
      return netCtx.seat;
    }
    return firstHumanIndex(roster);
  }

  function seatName(player, index) {
    const name = player && player.name ? String(player.name).trim() : "";
    if (name) return name;
    const cpu = !!(player && (player.isCpu || player.type === "cpu"));
    return (cpu ? "الكمبيوتر " : "اللاعب ") + (index + 1);
  }

  function seatCount(player) {
    if (!player) return null;
    const raw = player.handCount != null ? player.handCount
      : player.cardCount != null ? player.cardCount
        : player.cardsLeft != null ? player.cardsLeft
          : null;
    if (raw == null) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  }

  function countBadge(value, name) {
    const text = String(value);
    return BG.el("span", {
      class: "ct-seat-count",
      text: text,
      title: name + " — " + text + " بطاقة",
      "aria-label": text + " بطاقة",
    });
  }

  function seatNode(player, index) {
    const item = Object.assign({}, player || {}, { index });
    const local = !!view && index === view.localIndex;
    const cpu = !!(player && (player.isCpu || player.type === "cpu"));
    const name = seatName(player, index);
    const node = BG.el("div", {
      class: "ct-seat" + (local ? " is-you" : "") + (cpu ? " is-cpu" : ""),
      dataset: { seat: String(index), name: name },
      title: name,
    });

    const profile = (player && player.profile) || {};
    const color = (player && (player.profileColor || profile.color)) ||
      BG.playerProfile.defaultFor(index, cpu).color;
    node.style.setProperty("--ct-seat-color", color);

    const copy = BG.el("span", { class: "ct-seat-copy" });
    copy.appendChild(BG.el("strong", { text: name }));
    copy.appendChild(BG.el("small", { text: local ? "أنت" : cpu ? "كمبيوتر" : "لاعب" }));

    const avatar = BG.el("span", { class: "ct-seat-avatar" });
    avatar.innerHTML = BG.playerProfile.playerHTML(item, "ct-seat-face");
    const count = seatCount(player);
    if (count != null) avatar.appendChild(countBadge(count, name));

    node.appendChild(copy);
    node.appendChild(avatar);
    return node;
  }

  function stopStatusWatch() {
    if (statusObserver) {
      statusObserver.disconnect();
      statusObserver = null;
    }
  }

  function watchStatus() {
    stopStatusWatch();
    const el = document.getElementById("gameStatus");
    if (!el) return;
    view.statusEl = el;
    view.applyStatus = function () {
      if (!view || !view.wrapper) return;
      const text = (el.textContent || "").trim();
      view.wrapper.querySelectorAll(".ct-seat").forEach((node) => {
        const name = node.dataset.name || "";
        node.classList.toggle("is-active", !!name && text.indexOf(name) !== -1);
      });
    };
    statusObserver = new MutationObserver(view.applyStatus);
    statusObserver.observe(el, { childList: true, characterData: true, subtree: true });
    view.applyStatus();
  }

  function stopCountTimer() {
    if (countTimer) {
      clearInterval(countTimer);
      countTimer = null;
    }
  }

  function refreshCounts() {
    if (!view || !view.countProvider) return;
    let counts = null;
    try {
      counts = view.countProvider();
    } catch (err) {
      counts = null;
    }
    if (!Array.isArray(counts)) return;
    view.wrapper.querySelectorAll(".ct-seat").forEach((node) => {
      const index = Number(node.dataset.seat);
      const value = Number(counts[index]);
      const avatar = node.querySelector(".ct-seat-avatar");
      if (!avatar) return;
      let badge = avatar.querySelector(".ct-seat-count");
      if (Number.isFinite(value) && value >= 0) {
        const text = String(Math.floor(value));
        if (!badge) {
          badge = countBadge(text, node.dataset.name || "");
          avatar.appendChild(badge);
        } else if (badge.textContent !== text) {
          badge.textContent = text;
          badge.title = (node.dataset.name || "") + " — " + text + " بطاقة";
        }
      } else if (badge) {
        badge.remove();
      }
    });
  }

  function startCountTimer() {
    stopCountTimer();
    if (!view || !view.countProvider) return;
    countTimer = setInterval(refreshCounts, 900);
  }

  function render(roster) {
    if (!view) return;
    if (Array.isArray(roster)) view.roster = roster.slice();

    const wide = isWide();
    view.wide = wide;
    view.wrapper.classList.toggle("is-compact", !wide);

    const count = view.roster.length;
    const sides = sidesFor(count, view.localIndex, wide);
    const groups = { top: [], left: [], right: [], bottom: [] };

    view.roster.forEach((player, index) => {
      const side = sides[index] || "top";
      groups[side].push(seatNode(player, index));
    });

    /* في الممر الأيسر يبقى اللاعب المحلي آخر عنصر حتى يلتصق بالقاع. */
    groups.left.sort((a, b) => {
      const aYou = a.classList.contains("is-you") ? 1 : 0;
      const bYou = b.classList.contains("is-you") ? 1 : 0;
      return aYou - bYou;
    });

    SIDES.forEach((side) => {
      const rail = view.rails[side];
      BG.clear(rail);
      groups[side].forEach((node) => rail.appendChild(node));
      rail.hidden = groups[side].length === 0;
      rail.dataset.count = String(groups[side].length);
      rail.classList.toggle("has-local", groups[side].some((node) => node.classList.contains("is-you")));
      rail.setAttribute("aria-hidden", "true");
    });

    view.wrapper.dataset.seats = String(count);
    if (view.applyStatus) view.applyStatus();
    refreshCounts();
  }

  function build(game, mount, roster, netCtx) {
    destroy();

    const wrapper = BG.el("div", {
      class: "card-table",
      dataset: { cardTable: game.id },
    });
    wrapper.style.setProperty("--ct-accent", game.accent || "#d8a85a");

    const arena = BG.el("div", { class: "ct-arena", "aria-hidden": "true" });
    arena.innerHTML =
      '<i class="ct-ring ct-ring-1"></i>' +
      '<i class="ct-ring ct-ring-2"></i>' +
      '<i class="ct-ring ct-ring-3"></i>' +
      '<i class="ct-rays"></i>' +
      '<i class="ct-spark ct-spark-1"></i>' +
      '<i class="ct-spark ct-spark-2"></i>' +
      '<i class="ct-spark ct-spark-3"></i>' +
      '<i class="ct-spark ct-spark-4"></i>' +
      '<i class="ct-spark ct-spark-5"></i>' +
      '<i class="ct-spark ct-spark-6"></i>';

    const top = BG.el("div", { class: "ct-rail ct-rail-top" });
    const left = BG.el("div", { class: "ct-rail ct-rail-left" });
    const right = BG.el("div", { class: "ct-rail ct-rail-right" });
    const bottom = BG.el("div", { class: "ct-rail ct-rail-bottom" });
    const core = BG.el("div", { class: "ct-core" });
    const middle = BG.el("div", { class: "ct-middle" });

    core.appendChild(mount);
    middle.appendChild(left);
    middle.appendChild(core);
    middle.appendChild(right);
    wrapper.appendChild(arena);
    wrapper.appendChild(top);
    wrapper.appendChild(middle);
    wrapper.appendChild(bottom);

    const list = Array.isArray(roster) ? roster.slice() : [];
    view = {
      game: game,
      wrapper: wrapper,
      rails: { top: top, left: left, right: right, bottom: bottom },
      core: core,
      middle: middle,
      roster: list,
      localIndex: resolveLocalIndex(list, netCtx),
      wide: isWide(),
      countProvider: null,
      applyStatus: null,
    };

    wrapper.classList.toggle("is-compact", !view.wide);
    watchStatus();
    render();
    return wrapper;
  }

  function setRoster(roster) {
    if (!view || !Array.isArray(roster)) return;
    view.roster = roster.slice();
    render();
  }

  function setLocalSeat(index) {
    if (!view) return;
    const seat = Number(index);
    if (Number.isInteger(seat) && seat >= 0 && seat < view.roster.length) {
      view.localIndex = seat;
      render();
    } else if (seat === -1) {
      view.localIndex = -1;
      render();
    }
  }

  function setCountProvider(fn) {
    if (!view) return;
    view.countProvider = typeof fn === "function" ? fn : null;
    startCountTimer();
    refreshCounts();
  }

  function syncLayout() {
    if (!view) return;
    if (isWide() !== view.wide) render();
  }

  function destroy() {
    stopStatusWatch();
    stopCountTimer();
    view = null;
  }

  BG.cardTable = {
    enabled: enabled,
    build: build,
    render: render,
    setRoster: setRoster,
    setLocalSeat: setLocalSeat,
    setCountProvider: setCountProvider,
    refreshCounts: refreshCounts,
    syncLayout: syncLayout,
    destroy: destroy,
    get active() {
      return !!view;
    },
  };
})();
