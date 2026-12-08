/* ==========================================================================
   MONOPOLY PLUS - vector art layer
   All marks are original SVG built from the recovered palette and geometry.
   ========================================================================== */
(function () {
  "use strict";

  const D = window.MonoData;
  const U = window.BG.util;
  const { GROUP_COLORS, GROUP_NAMES, TOKENS } = D;

  const TOKEN_ART = {
    tophat:
      '<path d="M7 9.2h10l-.7 10.2c-.05.9-.8 1.6-1.7 1.6h-5.2c-.9 0-1.65-.7-1.7-1.6L7 9.2Z"/>' +
      '<path d="M4.6 9.4h14.8c.8 0 1.4.5 1.4 1.1 0 .6-.6 1.1-1.4 1.1H4.6c-.8 0-1.4-.5-1.4-1.1 0-.6.6-1.1 1.4-1.1Z"/>' +
      '<path d="M8.2 7.1c0-1.2 1.7-2.1 3.8-2.1s3.8.9 3.8 2.1v2H8.2v-2Z"/>',
    car:
      '<path d="M4.3 15.1l1.2-4.1c.3-1 1.2-1.7 2.2-1.7h8.6c1 0 1.9.7 2.2 1.7l1.2 4.1"/>' +
      '<path d="M3.6 15.1h16.8c.6 0 1 .4 1 1v1.5c0 .5-.4.9-1 .9H3.6c-.6 0-1-.4-1-1v-1.4c0-.6.4-1 1-1Z"/>' +
      '<circle cx="7" cy="18.6" r="1.9"/><circle cx="17" cy="18.6" r="1.9"/>' +
      '<path d="M8.7 15.1l.8-3.6h5l.8 3.6"/>',
    dog:
      '<path d="M6.2 11.5c0-2.4 1.9-4.3 4.3-4.3h3.7c2 0 3.6 1.6 3.6 3.6v3.4c0 2-1.6 3.6-3.6 3.6h-3.4c-2.5 0-4.6-2-4.6-4.6v-1.7Z"/>' +
      '<path d="M6 8.2 4.2 6.9c-.7-.5-1.5.1-1.3.9l.9 3.4M18.2 8.2l1.8-1.3c.7-.5 1.5.1 1.3.9l-.9 3.4"/>' +
      '<circle cx="9.4" cy="11.4" r=".8" fill="currentColor" stroke="none"/>' +
      '<circle cx="14.6" cy="11.4" r=".8" fill="currentColor" stroke="none"/>' +
      '<path d="M10.5 14.4c.9.6 2.1.6 3 0"/><path d="M12 14.8v1.1"/>',
    ship:
      '<path d="M4 15.5h16l-2.1 4.1c-.3.6-.9 1-1.6 1H7.7c-.7 0-1.3-.4-1.6-1L4 15.5Z"/>' +
      '<path d="M12 3.2v11.2M12 5.4c3.8.5 5.5 2.6 6.1 5.1H12M12 7.1c-2.8.4-4.2 1.9-4.7 3.4H12"/>' +
      '<path d="M3 22c1.4 0 1.4-.9 2.8-.9s1.4.9 2.8.9 1.4-.9 2.8-.9 1.4.9 2.8.9 1.4-.9 2.8-.9 1.4.9 2.8.9"/>',
    cat:
      '<path d="M5.4 9.5 4 4.6l4 2.5c2.6-1 5.4-1 8 0l4-2.5-1.4 4.9c1 1.3 1.6 2.9 1.6 4.6 0 4.2-3.7 6.6-8.2 6.6S3.8 14.2 3.8 10c0-1.7.6-3.3 1.6-4.5Z"/>' +
      '<circle cx="9.2" cy="12" r=".9" fill="currentColor" stroke="none"/>' +
      '<circle cx="14.8" cy="12" r=".9" fill="currentColor" stroke="none"/>' +
      '<path d="M10.4 15.2c1 .7 2.2.7 3.2 0"/>' +
      '<path d="M4.2 13.2 1.8 12M4.4 15.4l-2.2 1M19.8 13.2l2.4-1.2M19.6 15.4l2.2 1"/>',
    boot:
      '<path d="M8 3.8h5.1v8.1c0 1.8.8 2.9 2.3 3.7l3 1.6c1.3.7 2.1 2 2.1 3.4v.9H7.9c-1.7 0-3.1-1.4-3.1-3.1V10c0-1 .4-2 1.1-2.7L8 5.2V3.8Z"/>' +
      '<path d="M5 17.4h15.5"/>',
  };

  const ICONS = {
    chance:
      '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3c.2-1.4 1.2-2.2 2.7-2.2 1.5 0 2.6.9 2.6 2.2 0 1.1-.6 1.7-1.6 2.3-.8.5-1.1 1-1.1 1.8"/>' +
      '<circle cx="12.1" cy="16.8" r="1" fill="currentColor" stroke="none"/>',
    chest:
      '<path d="M3.5 10.5h17V20a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 20v-9.5Z"/>' +
      '<path d="M3.5 10.5 5.4 5A2 2 0 0 1 7.3 3.5h9.4A2 2 0 0 1 18.6 5l1.9 5.5"/>' +
      '<path d="M9.5 10.5v4h5v-4"/><path d="M12 10.5v4"/>',
    rail:
      '<rect x="5" y="4" width="14" height="13" rx="2.5"/>' +
      '<path d="M8 4v8h8V4M8 12l-2 5M16 12l2 5M5 19h14M4 21h16"/>' +
      '<circle cx="9" cy="14.5" r="1.1"/><circle cx="15" cy="14.5" r="1.1"/>' +
      '<path d="M9 7h6"/>',
    bulb:
      '<path d="M9.2 17.2a6.2 6.2 0 1 1 5.6 0v2.1H9.2v-2.1Z"/>' +
      '<path d="M9.6 21h4.8"/><path d="M12 2V.8M4.8 4.2 3.9 3.3M19.2 4.2l.9-.9M2.2 11H.8M23.2 11h-1.4"/>',
    water:
      '<path d="M12 2.6c3.2 4.2 6.1 7.6 6.1 11.2A6.1 6.1 0 0 1 12 20a6.1 6.1 0 0 1-6.1-6.2C5.9 10.2 8.8 6.8 12 2.6Z"/>' +
      '<path d="M8.9 14.2c.4 1.6 1.6 2.6 3.2 2.8"/>',
    tax:
      '<path d="M6 3.5h12v18l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4v-18Z"/>' +
      '<path d="M9 8h6M9 11.5h6M9 15h3.4"/>',
    jail:
      '<rect x="3.5" y="4" width="17" height="17" rx="2"/>' +
      '<path d="M7 4v17M12 4v17M17 4v17M3.5 9h17M3.5 16h17"/>',
    parking:
      '<rect x="3" y="3" width="18" height="18" rx="3"/>' +
      '<path d="M9.4 18V6.6h4.1a3.7 3.7 0 0 1 0 7.4H9.4"/>',
    go:
      '<path d="M3 12h15"/><path d="m13 6 6 6-6 6"/><path d="M4 4v16"/>',
    gotojail:
      '<path d="M4 7.5 12 3l8 4.5"/><path d="M5.5 7.5v12h13v-12"/><path d="M8.5 9.5v10M12 9.5v10M15.5 9.5v10"/><path d="M3.5 21h17"/>',
    auction:
      '<path d="m4 19 6-6M14.2 3.8l6 6M8.4 9.6l6.8-6.8 6 6-6.8 6.8-6-6Z"/>' +
      '<path d="m3 21 5-5M17 14l4 4"/>',
    wealth:
      '<circle cx="12" cy="12" r="8.6"/><path d="M12 6.2v11.6M15.2 8.7c-.6-1-1.7-1.5-3.2-1.5-1.8 0-3.1 1-3.1 2.5 0 1.4 1.1 2 3.1 2.4 2.2.5 3.3 1.2 3.3 2.7 0 1.7-1.4 2.8-3.4 2.8-1.7 0-2.9-.7-3.5-1.8"/>',
    build:
      '<path d="M4 20V9.5L12 4l8 5.5V20"/><path d="M9.5 20v-6h5v6M3 20h18"/>',
    dice:
      '<rect x="3.5" y="3.5" width="8" height="8" rx="1.6"/>' +
      '<rect x="12.5" y="12.5" width="8" height="8" rx="1.6"/>' +
      '<circle cx="6.2" cy="6.2" r=".9" fill="currentColor" stroke="none"/>' +
      '<circle cx="9" cy="9" r=".9" fill="currentColor" stroke="none"/>' +
      '<circle cx="15.2" cy="15.2" r=".9" fill="currentColor" stroke="none"/>' +
      '<circle cx="18" cy="18" r=".9" fill="currentColor" stroke="none"/>',
    mortgage:
      '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M3 22h18"/><path d="m9 17 6-6"/>',
    info:
      '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><circle cx="12" cy="7.6" r="1.1" fill="currentColor" stroke="none"/>',
  };

  function tokenSVG(indexOrId, className) {
    const token = typeof indexOrId === "number"
      ? TOKENS[((indexOrId % TOKENS.length) + TOKENS.length) % TOKENS.length]
      : (TOKENS.find((item) => item.id === indexOrId) || TOKENS[0]);
    const cls = "mg-token-svg" + (className ? " " + className : "");
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      TOKEN_ART[token.id] + "</svg>";
  }

  function tokenFor(index) {
    return TOKENS[((index % TOKENS.length) + TOKENS.length) % TOKENS.length];
  }

  function iconSVG(name, className) {
    const mark = ICONS[name] || ICONS.info;
    return '<svg class="mg-icon-svg' + (className ? " " + className : "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + mark + "</svg>";
  }

  function houseSVG(kind, className) {
    if (kind === "hotel") {
      return '<svg class="mg-house-svg' + (className ? " " + className : "") + '" viewBox="0 0 24 16" aria-hidden="true" focusable="false">' +
        '<path d="M2.5 14V7.5L12 2l9.5 5.5V14Z" fill="currentColor"/>' +
        '<path d="M6.5 14V9.5h4V14M13.5 14V9.5h4V14" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="1.1"/>' +
        "</svg>";
    }
    return '<svg class="mg-house-svg' + (className ? " " + className : "") + '" viewBox="0 0 20 16" aria-hidden="true" focusable="false">' +
      '<path d="M2 14V7.6L10 2l8 5.6V14Z" fill="currentColor"/>' +
      '<path d="M8 14v-4h4v4" fill="none" stroke="rgba(0,0,0,.3)" stroke-width="1"/>' +
      "</svg>";
  }

  const numberFormat = (() => {
    try {
      return new Intl.NumberFormat("ar-SA-u-nu-latn", { maximumFractionDigits: 0 });
    } catch (err) {
      return { format: (value) => String(Math.round(value)) };
    }
  })();

  function money(value) {
    const num = Number(value);
    const safe = Number.isFinite(num) ? Math.round(num) : 0;
    return numberFormat.format(safe) + " م";
  }

  function moneyHTML(value, extraClass) {
    const num = Number(value) || 0;
    const tone = num < 0 ? " is-negative" : "";
    return '<span class="mg-money' + tone + (extraClass ? " " + extraClass : "") + '" dir="ltr">' + money(Math.abs(num)) + "</span>";
  }

  function groupColor(group) {
    return GROUP_COLORS[group] || GROUP_COLORS.special;
  }

  function groupName(group) {
    return GROUP_NAMES[group] || "";
  }

  function dieHTML(value, extraClass) {
    const faces = {
      1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8],
    };
    const dots = faces[value] || [];
    let cells = "";
    for (let i = 0; i < 9; i++) cells += '<i class="' + (dots.indexOf(i) >= 0 ? "on" : "") + '"></i>';
    return '<span class="mg-die' + (extraClass ? " " + extraClass : "") + '" role="img" aria-label="نرد ' + (value || 1) + '" data-face="' + (value || 1) + '">' + cells + "</span>";
  }

  function rentRows(space) {
    if (space.type === "rail") {
      return [
        ["إيجار سكة واحدة", space.rent[0]],
        ["سكتان", space.rent[1]],
        ["ثلاث سكك", space.rent[2]],
        ["أربع سكك", space.rent[3]],
      ];
    }
    if (space.type === "utility") {
      return [
        ["مرفق واحد (×4 النرد)", space.rent[0]],
        ["مرفقان (×10 النرد)", space.rent[1]],
      ];
    }
    return [
      ["إيجار الأرض", space.rent[0]],
      ["منزل واحد", space.rent[1]],
      ["منزلان", space.rent[2]],
      ["ثلاثة منازل", space.rent[3]],
      ["أربعة منازل", space.rent[4]],
      ["فندق", space.rent[5]],
    ];
  }

  function deedHTML(space, rec, ownerName, options) {
    const opts = options || {};
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    const onColor = space.group && window.MonoData.GROUP_ON_COLOR[space.group] ? window.MonoData.GROUP_ON_COLOR[space.group] : "#fff";
    const rows = rentRows(space).map(([label, value], i) => {
      const active = rec && rec.houses != null && !rec.mortgaged && ((space.type === "prop" && rec.houses === i) || (space.type !== "prop" && false));
      return '<div class="mg-deed-row' + (active ? " is-current" : "") + '"><span>' + U.escape(label) + '</span><b dir="ltr">' + money(value) + "</b></div>";
    }).join("");
    const owner = ownerName
      ? '<span class="mg-deed-owner">المالك: <b>' + U.escape(ownerName) + "</b></span>"
      : '<span class="mg-deed-owner is-free">متاح للبيع</span>';
    const stateBadge = rec && rec.mortgaged
      ? '<span class="mg-deed-flag is-mortgaged">مرهون</span>'
      : rec && rec.houses === 5
        ? '<span class="mg-deed-flag is-hotel">فندق</span>'
        : rec && rec.houses > 0
          ? '<span class="mg-deed-flag">' + rec.houses + " منازل</span>"
          : "";
    return (
      '<article class="mg-deed" style="--deed:' + color + ";--deed-on:" + onColor + '">' +
        '<header class="mg-deed-head">' +
          '<span class="mg-deed-kicker">TITLE DEED · سند ملكية</span>' +
          '<h3 dir="rtl">' + U.escape(space.name) + "</h3>" +
          '<span class="mg-deed-en" dir="ltr">' + U.escape(space.en || "") + "</span>" +
        "</header>" +
        '<div class="mg-deed-body">' +
          '<div class="mg-deed-rents">' + rows + "</div>" +
          (space.type === "prop"
            ? '<div class="mg-deed-costs">' +
                '<span>البناء <b dir="ltr">' + money(space.houseCost) + "</b></span>" +
                '<span>الفندق <b dir="ltr">' + money(space.hotelCost) + "</b></span>" +
              "</div>"
            : "") +
          '<div class="mg-deed-costs is-mortgage">' +
            '<span>قيمة الرهن <b dir="ltr">' + money(space.mortgage) + "</b></span>" +
            '<span>سعر الشراء <b dir="ltr">' + money(space.price || 0) + "</b></span>" +
          "</div>" +
          '<div class="mg-deed-status">' + owner + stateBadge + "</div>" +
          (opts.note ? '<p class="mg-deed-note">' + opts.note + "</p>" : "") +
          (opts.actions || "") +
        "</div>" +
      "</article>"
    );
  }

  function miniDeedHTML(space, rec, ownerColor) {
    const color = space.group ? groupColor(space.group) : groupColor(space.type);
    return (
      '<span class="mg-mini-deed" style="--deed:' + color + ";--owner:" + (ownerColor || color) + '">' +
        "<i></i><b>" + U.escape(space.short || space.name) + "</b>" +
        (rec && rec.houses === 5 ? "<em>فندق</em>" : rec && rec.houses > 0 ? "<em>" + rec.houses + "</em>" : rec && rec.mortgaged ? "<em>رهن</em>" : "") +
      "</span>"
    );
  }

  function boardCenterHTML(board, state) {
    const def = D.BOARDS[board] || D.BOARDS.classic;
    return (
      '<div class="mg-center-inner">' +
        '<span class="mg-center-rule"></span>' +
        '<div class="mg-logo">' +
          '<span class="mg-logo-top">MONOPOLY</span>' +
          '<span class="mg-logo-ar">مونوبولي</span>' +
          '<span class="mg-logo-sub">' + U.escape(def.subtitle) + "</span>" +
        "</div>" +
        '<span class="mg-center-rule is-short"></span>' +
        '<div class="mg-center-meta">' +
          '<span>الجولة <b>' + (state ? state.round : 1) + "</b></span>" +
          '<i></i>' +
          '<span>البنك <b dir="ltr">' + money(state && state.bank ? state.bank.houses : D.BANK.houses) + " منزل</b></span>" +
          '<i></i>' +
          '<span><b dir="ltr">' + (state && state.bank ? state.bank.hotels : D.BANK.hotels) + " فندق</b></span>" +
        "</div>" +
        '<div class="mg-center-cubes" aria-hidden="true">' +
          dieHTML(state && state.dice ? state.dice[0] : 1, "is-mini") +
          dieHTML(state && state.dice ? state.dice[1] : 6, "is-mini") +
        "</div>" +
        '<p class="mg-center-hint">' + U.escape(state && state.notice ? state.notice : "اجمع المال وامتلك المدينة") + "</p>" +
      "</div>"
    );
  }

  window.MonoArt = {
    TOKEN_ART, ICONS, tokenSVG, tokenFor, iconSVG, houseSVG,
    money, moneyHTML, groupColor, groupName, dieHTML,
    rentRows, deedHTML, miniDeedHTML, boardCenterHTML,
  };
})();
