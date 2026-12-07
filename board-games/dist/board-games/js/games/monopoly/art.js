/* ==========================================================================
   MONOPOLY / CITY LEDGER - original vector art kit
   City diorama, metal tokens, houses, dice and print helpers.
   ========================================================================== */
(function () {
  "use strict";
  const D = window.MonoData;
  const { GROUP_COLORS, GROUP_NAMES } = D;

  const TOKEN_ART = [
    {
      name: "القبعة",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="37.5" rx="17" ry="5.2" fill="#0f1619" opacity=".32"/><path d="M13 34.4h22l-2.2-3.1H15.2z" fill="#111a1e"/><path d="M17.2 31V15.2c0-4.1 3-6.7 6.8-6.7s6.8 2.6 6.8 6.7V31" fill="#1e2c31"/><path d="M17.2 25.1h13.6v6H17.2z" fill="#d7a945"/><path d="M17.2 15.2c0-4.1 3-6.7 6.8-6.7s6.8 2.6 6.8 6.7v2.1H17.2z" fill="#26373d"/><path d="M19.2 13.2h9.6" stroke="#51666d" stroke-width="1.3" stroke-linecap="round"/></svg>',
    },
    {
      name: "السيارة",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="36.5" rx="18" ry="4.4" fill="#0f1619" opacity=".28"/><path d="M8.5 27.5l2.1-6.1c.6-1.8 2.2-2.9 4.1-2.9h5l3.2-4.3c.7-.9 1.7-1.4 2.8-1.4h7.8c1.5 0 2.8.8 3.5 2.1l2.4 4.6 4.4 1.5c1.5.5 2.4 1.9 2.4 3.5v4.2c0 1.1-.9 2-2 2H10.4c-1.3 0-2.3-1.1-1.9-2.5z" fill="#cf4e44"/><path d="M23.9 18.3h-7.9c-.7 0-1.3.3-1.7.9l-2.9 4.5h12.5z" fill="#bfe6f1"/><path d="M26.1 18.3h7.2c.5 0 1 .2 1.3.7l2.6 4.7H26.1z" fill="#bfe6f1"/><path d="M9.2 29.4h29.8" stroke="#8e302c" stroke-width="1.4"/><circle cx="15.4" cy="32.2" r="3.3" fill="#1c2529"/><circle cx="15.4" cy="32.2" r="1.2" fill="#aebcc0"/><circle cx="33.4" cy="32.2" r="3.3" fill="#1c2529"/><circle cx="33.4" cy="32.2" r="1.2" fill="#aebcc0"/><rect x="30.4" y="19.2" width="1.2" height="4.9" rx=".6" fill="#f4c34e"/><rect x="8.4" y="27.4" width="3" height="1.8" rx=".7" fill="#f3d16b"/></svg>',
    },
    {
      name: "الكلب",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="39" rx="15" ry="4" fill="#0f1619" opacity=".26"/><path d="M18.8 34.8c-1.9 0-3.4-1.5-3.4-3.4v-7.1c0-3.4 1.8-6.2 4.6-7.8l3.5-2 .9-5.2c.1-.8.8-1.4 1.6-1.3l3.4.4c.8.1 1.4.8 1.3 1.6l-.8 5.3 3.6 3.2c2.2 2 3.4 4.8 3.4 7.8v4.3c0 1.9-1.5 3.4-3.4 3.4h-1.1v2.2c0 1.9-1.5 3.4-3.4 3.4s-3.4-1.5-3.4-3.4v-2.2h-5.1v2.2c0 1.9-1.5 3.4-3.4 3.4s-3.4-1.5-3.4-3.4v-2.4z" fill="#6f4a2f"/><path d="M23.8 20.3l1.1-6.2c.1-.6.6-1 1.2-.9l2.2.3c.6.1 1 .6.9 1.2l-1 6.2" fill="#8e6342"/><path d="M31.7 22.1l2.1 2.4c1.5 1.8 2.3 4.1 2.3 6.5v2.7h-2.4z" fill="#593a25"/><circle cx="27.4" cy="15.4" r=".9" fill="#f5d58e"/><path d="M32.7 24.4c1.3.5 2.1 1.5 2.4 2.7" stroke="#3e2819" stroke-width="1.2" stroke-linecap="round" fill="none"/><path d="M17.7 30.8c-.1-2.6.8-4.9 2.5-6.9" stroke="#8e6342" stroke-width="1.2" stroke-linecap="round" fill="none"/></svg>',
    },
    {
      name: "السفينة",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="38.4" rx="18" ry="4" fill="#0f1619" opacity=".27"/><path d="M7.3 30.8h33.4l-3.2 6.1c-.8 1.5-2.3 2.4-4 2.4H14.5c-1.7 0-3.2-.9-4-2.4z" fill="#2f5f86"/><path d="M9.8 30.8h28.4" stroke="#6fb6d8" stroke-width="1.5"/><path d="M24 10.2v20.6" stroke="#203d54" stroke-width="2"/><path d="M25.1 11.4l8.2 8.5c.8.8.2 2.2-1 2.2h-7.2z" fill="#e9eef0"/><path d="M22.8 14.3l-7.3 7.8c-.7.8-.2 2 1 2h6.3z" fill="#cfd9dc"/><path d="M24 7.3l1.8 3.2h-3.6z" fill="#d7a945"/><path d="M8.1 33.8h31.8" stroke="#e8b44f" stroke-width="1.1" stroke-dasharray="2 2"/></svg>',
    },
    {
      name: "الحذاء",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="38.7" rx="16" ry="4" fill="#0f1619" opacity=".27"/><path d="M17.1 12.4l7.1.9c1.2.2 2 1.2 2 2.4l-.2 7.2c-.1 3.3 1.3 5.9 4.1 7.8l4.2 2.9c2.3 1.6 3.6 4.1 3.6 6.8H13.4c-1.6 0-2.9-1.3-2.9-2.9V31c0-1.6.7-3 1.9-4l3.4-2.9c1.5-1.3 2.4-3 2.5-5l.1-4.4c0-1.2-.7-2.3-1.3-2.3z" fill="#7a4a2e"/><path d="M15.8 12.2l8.5 1.1" stroke="#a57651" stroke-width="1.3" stroke-linecap="round"/><path d="M12.7 31.5c4.3 1 8.3 1 11.9 0 3.6 2 7.2 2.9 11.3 2.8" stroke="#5c3520" stroke-width="1.2" fill="none"/><path d="M11.4 36.5h27.3" stroke="#25160d" stroke-width="2.2"/></svg>',
    },
    {
      name: "الكشتبان",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="38.4" rx="14" ry="4" fill="#0f1619" opacity=".28"/><path d="M14.6 33V17.8c0-5.8 4.2-10.2 9.4-10.2s9.4 4.4 9.4 10.2V33z" fill="url(#thimble-steel)"/><path d="M14.6 33h18.8l1.7 3.2c.4.8-.2 1.7-1.1 1.7H14c-.9 0-1.5-.9-1.1-1.7z" fill="#8d9396"/><path d="M17.2 32.6h13.6" stroke="#5e6569" stroke-width="1.1"/><circle cx="19.6" cy="16.4" r="1.05" fill="#6f767a"/><circle cx="24" cy="14.6" r="1.05" fill="#6f767a"/><circle cx="28.4" cy="16.4" r="1.05" fill="#6f767a"/><circle cx="19.6" cy="21" r="1.05" fill="#6f767a"/><circle cx="24" cy="19.2" r="1.05" fill="#6f767a"/><circle cx="28.4" cy="21" r="1.05" fill="#6f767a"/><circle cx="19.6" cy="25.6" r="1.05" fill="#6f767a"/><circle cx="24" cy="23.8" r="1.05" fill="#6f767a"/><circle cx="28.4" cy="25.6" r="1.05" fill="#6f767a"/><defs><linearGradient id="thimble-steel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef1f0"/><stop offset=".42" stop-color="#aeb6b8"/><stop offset="1" stop-color="#697276"/></linearGradient></defs></svg>',
    },
    {
      name: "التاج",
      svg: '<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="38" rx="15" ry="4" fill="#0f1619" opacity=".26"/><path d="M10.2 16.8l7.6 5.5 6.2-9.7 6.2 9.7 7.6-5.5-2.5 16.1c-.2 1.2-1.2 2.1-2.4 2.1H15.1c-1.2 0-2.2-.9-2.4-2.1z" fill="#e1b44d"/><path d="M13.2 31.2h21.6" stroke="#f8dda0" stroke-width="1.6"/><circle cx="10" cy="15.4" r="2.3" fill="#f4d47b"/><circle cx="24" cy="10.4" r="2.5" fill="#f4d47b"/><circle cx="38" cy="15.4" r="2.3" fill="#f4d47b"/><circle cx="18.1" cy="27.5" r="1.5" fill="#b48421"/><circle cx="24" cy="27.5" r="1.5" fill="#cf4e44"/><circle cx="29.9" cy="27.5" r="1.5" fill="#4e8a68"/></svg>',
    },
  ];

  const ICON_ART = {
    go: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M9 24h24" stroke="currentColor" stroke-width="4" stroke-linecap="round"/><path d="M25 13l11 11-11 11" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 34h10" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".45"/></svg>',
    chest: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 20h32v19c0 1.7-1.3 3-3 3H11c-1.7 0-3-1.3-3-3z" fill="#1f6b53"/><path d="M8 20h32v6H8z" fill="#2a8b69"/><path d="M15 20V13c0-3.9 3.1-7 7-7h4c3.9 0 7 3.1 7 7v7" fill="none" stroke="#d7a945" stroke-width="3"/><path d="M24 20v10" stroke="#e1b44d" stroke-width="4"/><path d="M20 20h8v8h-8z" fill="#e1b44d"/></svg>',
    chance: '<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="17" fill="#e1b44d" opacity=".18"/><path d="M17.6 18.7c.4-3.6 3-6.1 6.8-6.1 4 0 6.9 2.6 6.9 6.2 0 3.4-2.1 5.2-4.8 6.9-2 1.3-2.8 2.3-2.8 4.3" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><circle cx="23.6" cy="35.5" r="2.2" fill="currentColor"/></svg>',
    tax: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="14" width="30" height="20" rx="3" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="24" cy="24" r="5.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M15 20v8M33 20v8" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".55"/></svg>',
    jail: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="10" width="28" height="28" rx="4" fill="currentColor" opacity=".13"/><path d="M15 12v24M21 12v24M27 12v24M33 12v24" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M11 12h26M11 36h26" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><circle cx="24" cy="24" r="4" fill="none" stroke="#e1b44d" stroke-width="2.4"/></svg>',
    free: '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="9" width="30" height="30" rx="8" fill="currentColor" opacity=".12"/><path d="M18 34V14h8.2c4.2 0 6.8 2.7 6.8 6.7s-2.7 6.8-7 6.8H22" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M14 34h20" stroke="#e1b44d" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg>',
    gotojail: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 15h24v16H10z" fill="none" stroke="currentColor" stroke-width="2.7" rx="2"/><path d="M15 15v16M21 15v16M27 15v16M33 15v16" stroke="currentColor" stroke-width="1.8" opacity=".6"/><path d="M34 23h5" stroke="#e1b44d" stroke-width="3" stroke-linecap="round"/><path d="M38 18l5 5-5 5" fill="none" stroke="#e1b44d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    rail: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M12 34h24l-3-18H15z" fill="currentColor" opacity=".22"/><path d="M16 15h16l3 18H13z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M19 19h10v7H19z" fill="currentColor" opacity=".55"/><circle cx="17.8" cy="36" r="2.7" fill="currentColor"/><circle cx="30.2" cy="36" r="2.7" fill="currentColor"/><path d="M10 39h28" stroke="#e1b44d" stroke-width="2" stroke-linecap="round"/></svg>',
    utility: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M27 7L14 27h9l-2 14 13-21h-9z" fill="#e1b44d" stroke="#a87a21" stroke-width="1.4" stroke-linejoin="round"/></svg>',
    water: '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 7c6.5 8.3 11 14.4 11 21a11 11 0 0 1-22 0c0-6.6 4.5-12.7 11-21z" fill="#5db8d8" stroke="#2e7896" stroke-width="1.6"/><path d="M18 29a6 6 0 0 0 6 5.4" stroke="#e8f8ff" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>',
  };

  /* ==========================================================================
     المدينة الحيّة في قلب الرقعة: جزيرة أعمال، نهر، جسر معلّق، ملعب، عجلة
     مدينة، وخط سكة. كلها SVG أصلي خفيف يتفاعل مع ليل/نهار اللعبة.
     ========================================================================== */
  function cityArtSVG(suffix) {
    const uid = "mc-" + String(suffix || "board").replace(/[^a-z0-9_-]/gi, "");
    const id = (name) => uid + "-" + name;
    const fill = (name) => "url(#" + id(name) + ")";

    const palette = {
      glass: { front: fill("glass"), side: "#1d4a61", top: "#d8edf2", edge: "#8bb8c6", win: fill("winGlass") },
      white: { front: fill("ivory"), side: "#bdb3a0", top: "#f8f1df", edge: "#d5cab4", win: fill("winWhite") },
      teal: { front: fill("teal"), side: "#185058", top: "#c8e7dc", edge: "#82bdb2", win: fill("winTeal") },
      sand: { front: fill("sand"), side: "#8f6444", top: "#efd7b4", edge: "#c59b71", win: fill("winSand") },
    };

    /* ترتيب المباني من الخلف إلى الأمام حتى تتراكب واجهاتها بشكل طبيعي. */
    const buildings = [
      { x: 22, y: 208, w: 24, h: 72, d: 8, kind: "sand" },
      { x: 50, y: 210, w: 30, h: 102, d: 9, kind: "white" },
      { x: 84, y: 206, w: 22, h: 126, d: 8, kind: "glass" },
      { x: 110, y: 208, w: 32, h: 88, d: 9, kind: "teal" },
      { x: 146, y: 204, w: 26, h: 148, d: 9, kind: "glass" },
      { x: 176, y: 208, w: 36, h: 112, d: 11, kind: "white" },
      { x: 216, y: 206, w: 24, h: 134, d: 8, kind: "glass" },
      { x: 244, y: 210, w: 32, h: 92, d: 9, kind: "sand" },
      { x: 280, y: 212, w: 26, h: 110, d: 8, kind: "teal" },
      { x: 18, y: 260, w: 38, h: 58, d: 12, kind: "white" },
      { x: 62, y: 258, w: 28, h: 78, d: 9, kind: "glass" },
      { x: 96, y: 262, w: 46, h: 50, d: 13, kind: "sand" },
      { x: 148, y: 260, w: 30, h: 70, d: 10, kind: "white" },
      { x: 184, y: 262, w: 44, h: 54, d: 12, kind: "teal" },
      { x: 234, y: 258, w: 32, h: 82, d: 10, kind: "glass" },
      { x: 272, y: 262, w: 38, h: 48, d: 11, kind: "white" },
      { x: 316, y: 260, w: 26, h: 62, d: 8, kind: "sand" },
      { x: 384, y: 288, w: 32, h: 54, d: 9, kind: "white" },
      { x: 422, y: 294, w: 42, h: 64, d: 11, kind: "glass" },
      { x: 468, y: 298, w: 28, h: 42, d: 8, kind: "sand" },
      { x: 356, y: 326, w: 26, h: 40, d: 7, kind: "white" },
      { x: 434, y: 338, w: 24, h: 34, d: 7, kind: "teal" },
    ];

    const buildingSVG = (b) => {
      const p = palette[b.kind] || palette.white;
      const topY = b.y - b.h;
      const dx = Math.max(4, Math.round((b.d || 8) * 0.72));
      const dy = Math.max(2, Math.round((b.d || 8) * 0.4));
      const topFace = [
        b.x + "," + topY,
        (b.x + b.w) + "," + topY,
        (b.x + b.w + dx) + "," + (topY - dy),
        (b.x + dx) + "," + (topY - dy),
      ].join(" ");
      const sideFace = [
        (b.x + b.w) + "," + topY,
        (b.x + b.w + dx) + "," + (topY - dy),
        (b.x + b.w + dx) + "," + (b.y - dy),
        (b.x + b.w) + "," + b.y,
      ].join(" ");
      const lit = [];
      const rows = Math.max(1, Math.floor((b.h - 10) / 14));
      for (let i = 0; i < rows; i++) {
        if ((i + b.x) % 3) continue;
        const wx = b.x + 3 + ((i * 13 + b.y) % Math.max(4, b.w - 7));
        const wy = topY + 8 + i * 14;
        if (wy + 4 < b.y - 2) {
          lit.push('<rect class="city-win-lit" x="' + wx + '" y="' + wy + '" width="2.2" height="3.2" rx=".4" fill="#ffe39a"/>');
        }
      }
      const antenna = b.h > 118
        ? '<path d="M' + (b.x + b.w * 0.54) + ' ' + topY + 'v-' + Math.round(b.h * 0.1) + '" stroke="#8eaeb6" stroke-width="1"/><circle cx="' + (b.x + b.w * 0.54) + '" cy="' + (topY - Math.round(b.h * 0.1)) + '" r="1.5" fill="#ffd77a"/>'
        : "";
      return (
        '<g class="city-bld">' +
        '<ellipse cx="' + (b.x + b.w / 2) + '" cy="' + (b.y + 2) + '" rx="' + (b.w * 0.7 + dx) + '" ry="' + (b.w * 0.13 + 2) + '" fill="#173d23" opacity=".17"/>' +
        '<polygon points="' + topFace + '" fill="' + p.top + '" stroke="' + p.edge + '" stroke-width=".45"/>' +
        '<polygon points="' + sideFace + '" fill="' + p.side + '"/>' +
        '<rect x="' + b.x + '" y="' + topY + '" width="' + b.w + '" height="' + b.h + '" fill="' + p.front + '"/>' +
        '<rect x="' + b.x + '" y="' + topY + '" width="' + b.w + '" height="' + b.h + '" fill="' + p.win + '" opacity=".6"/>' +
        '<rect x="' + b.x + '" y="' + topY + '" width="' + b.w + '" height="' + b.h + '" fill="none" stroke="' + p.edge + '" stroke-width=".55"/>' +
        '<path d="M' + b.x + ' ' + (b.y - 1) + 'h' + b.w + '" stroke="#17351f" stroke-width=".7" opacity=".35"/>' +
        antenna + lit.join("") +
        '</g>'
      );
    };

    const trees = [
      [16, 190, 0.9], [48, 178, 0.7], [74, 196, 0.65], [138, 190, 0.6],
      [300, 240, 0.75], [316, 224, 0.6], [332, 258, 0.55], [354, 282, 0.7],
      [372, 300, 0.55], [392, 330, 0.65], [410, 346, 0.55], [384, 360, 0.75],
      [494, 326, 0.7], [506, 354, 0.55], [452, 472, 0.7], [420, 484, 0.55],
      [352, 496, 0.7], [322, 468, 0.5], [246, 492, 0.65], [210, 500, 0.5],
      [158, 470, 0.55], [118, 446, 0.6], [86, 374, 0.7], [136, 342, 0.55],
      [206, 330, 0.55], [256, 312, 0.6], [296, 292, 0.5],
    ];
    const treeSVG = ([x, y, s]) =>
      '<g class="city-tree" transform="translate(' + x + ' ' + y + ') scale(' + s + ')">' +
      '<ellipse cx="0" cy="1" rx="6" ry="2.2" fill="#173a1e" opacity=".2"/>' +
      '<rect x="-.8" y="-4" width="1.6" height="5" fill="#6d4b2b"/>' +
      '<circle cx="-2.5" cy="-7" r="4" fill="#4d9c43"/>' +
      '<circle cx="2.5" cy="-8" r="4.5" fill="#3f8a36"/>' +
      '<circle cx="0" cy="-11" r="4.2" fill="#63b24d"/>' +
      '</g>';

    let wheelSpokes = "";
    let wheelCabins = "";
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8;
      const x = Math.cos(angle) * 26;
      const y = Math.sin(angle) * 26;
      wheelSpokes += '<path d="M0 0L' + x.toFixed(1) + ' ' + y.toFixed(1) + '" stroke="#dfe9ea" stroke-width=".9" opacity=".85"/>';
      wheelCabins += '<rect x="' + (x - 2.4).toFixed(1) + '" y="' + (y - 2).toFixed(1) + '" width="4.8" height="4" rx="1.2" fill="' + ["#f0b34b", "#dc6657", "#64c1c8", "#7c9ed8"][i % 4] + '"/>';
    }

    return (
      '<svg class="mcity-art" viewBox="0 0 520 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
      '<defs>' +
      '<radialGradient id="' + id("water") + '" cx=".36" cy=".28" r=".82"><stop offset="0" stop-color="#75d8dd"/><stop offset=".55" stop-color="#39a9bf"/><stop offset="1" stop-color="#1a6f8f"/></radialGradient>' +
      '<linearGradient id="' + id("grass") + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#cbe88f"/><stop offset=".55" stop-color="#8ecb6a"/><stop offset="1" stop-color="#5da653"/></linearGradient>' +
      '<linearGradient id="' + id("glass") + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d8edf4"/><stop offset=".45" stop-color="#81b8cc"/><stop offset="1" stop-color="#386f88"/></linearGradient>' +
      '<linearGradient id="' + id("ivory") + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset=".55" stop-color="#e8dfcc"/><stop offset="1" stop-color="#c5b9a2"/></linearGradient>' +
      '<linearGradient id="' + id("teal") + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8bd2c5"/><stop offset=".55" stop-color="#4a9d97"/><stop offset="1" stop-color="#276c75"/></linearGradient>' +
      '<linearGradient id="' + id("sand") + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1d7b1"/><stop offset=".55" stop-color="#d2a577"/><stop offset="1" stop-color="#9c6d4b"/></linearGradient>' +
      '<pattern id="' + id("winGlass") + '" width="7" height="9" patternUnits="userSpaceOnUse"><rect x="1.3" y="1.5" width="4.5" height="5.2" rx=".5" fill="#e1f6fa" opacity=".78"/></pattern>' +
      '<pattern id="' + id("winWhite") + '" width="8" height="10" patternUnits="userSpaceOnUse"><rect x="1.8" y="2" width="4.2" height="5.3" rx=".5" fill="#57727b" opacity=".72"/></pattern>' +
      '<pattern id="' + id("winTeal") + '" width="7" height="9" patternUnits="userSpaceOnUse"><rect x="1.2" y="1.5" width="4.4" height="5.3" rx=".5" fill="#d3f1e5" opacity=".72"/></pattern>' +
      '<pattern id="' + id("winSand") + '" width="8" height="10" patternUnits="userSpaceOnUse"><rect x="1.8" y="2" width="4.3" height="5.4" rx=".5" fill="#5e4631" opacity=".7"/></pattern>' +
      '<radialGradient id="' + id("sun") + '"><stop offset="0" stop-color="#fff4b0" stop-opacity=".62"/><stop offset="1" stop-color="#fff4b0" stop-opacity="0"/></radialGradient>' +
      '</defs>' +
      '<rect width="520" height="520" fill="' + fill("water") + '"/>' +
      '<g class="city-waves" fill="none" stroke="#d8fbff" stroke-linecap="round" opacity=".34">' +
      '<path class="city-wave" d="M24 356c20-6 36-6 54 0s36 6 54 0" stroke-width="1.4"/>' +
      '<path class="city-wave" d="M300 436c18-6 34-6 52 0s34 6 50 0" stroke-width="1.2"/>' +
      '<path class="city-wave" d="M368 204c14-5 28-5 42 0s28 5 42 0" stroke-width="1.1"/>' +
      '<path class="city-wave" d="M64 462c16-5 30-5 46 0s30 5 44 0" stroke-width="1.1"/>' +
      '<path class="city-wave" d="M330 96c13-4 26-4 39 0s26 4 39 0" stroke-width="1"/>' +
      '</g>' +
      '<circle cx="94" cy="70" r="190" fill="' + fill("sun") + '"/>' +
      '<g class="city-land">' +
      '<path d="M0 0H320C306 38 300 70 306 100c9 38 36 62 28 96-8 34-36 50-48 78-14 30-4 56-16 82-12 26-34 44-32 74 2 28-14 60-22 90H0Z" fill="#ecd39d" stroke="#d9b87c" stroke-width="1"/>' +
      '<path d="M0 0H314C300 38 295 70 301 100c9 38 35 61 27 95-8 33-35 49-47 77-14 30-4 56-16 81-12 26-33 43-31 73 1 26-14 58-22 94H0Z" fill="' + fill("grass") + '"/>' +
      '<path d="M520 0H432c-6 38-12 72-2 106 12 40 42 60 44 96 2 34-24 54-34 86-12 36 6 62-10 90-18 32-54 52-72 84-12 22-18 40-22 58h184Z" fill="#ecd39d" stroke="#d9b87c" stroke-width="1"/>' +
      '<path d="M520 0H438c-6 38-12 72-2 105 12 39 41 59 43 94 2 33-23 53-33 84-12 35 5 61-11 89-18 32-53 51-71 83-11 21-17 39-21 57h177Z" fill="' + fill("grass") + '"/>' +
      '</g>' +
      /* ممرات وطرق */
      '<g class="city-roads">' +
      '<path d="M0 288c80-12 150-10 216 8 34 10 54 22 84 34 40 16 80 22 130 38 40 13 72 43 90 72" fill="none" stroke="#64736b" stroke-width="22" stroke-linecap="round"/>' +
      '<path d="M0 288c80-12 150-10 216 8 34 10 54 22 84 34 40 16 80 22 130 38 40 13 72 43 90 72" fill="none" stroke="#e9e1c5" stroke-width="1.7" stroke-dasharray="9 8" opacity=".9"/>' +
      '<path d="M382 176c-16 44-30 82-10 124 20 42 58 60 98 102 22 24 34 56 50 92" fill="none" stroke="#64736b" stroke-width="17" stroke-linecap="round"/>' +
      '<path d="M382 176c-16 44-30 82-10 124 20 42 58 60 98 102 22 24 34 56 50 92" fill="none" stroke="#e9e1c5" stroke-width="1.4" stroke-dasharray="8 8" opacity=".85"/>' +
      '<path d="M48 276c12-58 20-108 16-162" fill="none" stroke="#7b877e" stroke-width="11" stroke-linecap="round" opacity=".8"/>' +
      '<path d="M48 276c12-58 20-108 16-162" fill="none" stroke="#e9e1c5" stroke-width="1.2" stroke-dasharray="6 7" opacity=".75"/>' +
      '</g>' +
      /* خط السكة */
      '<g class="city-rail" opacity=".95">' +
      '<path d="M0 151c64-14 132-16 198-2 52 10 92 30 128 48" fill="none" stroke="#42514c" stroke-width="7"/>' +
      '<path d="M0 151c64-14 132-16 198-2 52 10 92 30 128 48" fill="none" stroke="#cdd8d3" stroke-width="1.2" stroke-dasharray="3 7"/>' +
      '<g fill="none" stroke="#8e9b93" stroke-width="2" opacity=".8"><path d="M78 134l6 15M132 129l4 16M188 131l1 16M244 142l-3 16M300 162l-5 15"/></g>' +
      '</g>' +
      /* الجسر المعلّق فوق النهر */
      '<g class="city-bridge">' +
      '<path d="M270 316c54 14 104 24 158 44l-8 22c-54-20-104-30-158-44Z" fill="#a7774d" stroke="#6d482c" stroke-width="1"/>' +
      '<path d="M276 328c50 13 96 22 146 40" fill="none" stroke="#d9b184" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M290 314v28M338 327v28M386 341v28" stroke="#5f3c25" stroke-width="2.6"/>' +
      '<path d="M286 306c30-4 64 8 98 20" fill="none" stroke="#f2e4c6" stroke-width="1.2" opacity=".9"/>' +
      '<path d="M286 306c30 6 64 18 98 30" fill="none" stroke="#f2e4c6" stroke-width=".8" opacity=".6"/>' +
      '</g>' +
      /* حدائق وأحواض */
      '<g class="city-parks">' +
      '<path d="M30 246c32-26 68-20 86 8 16 26-6 50-34 52-36 2-62-32-52-60Z" fill="#6fb767" opacity=".86"/>' +
      '<path d="M320 210c20-18 46-14 56 4 10 18-2 34-22 38-24 4-44-22-34-42Z" fill="#79be6b" opacity=".82"/>' +
      '<path d="M456 446c20-14 42-8 48 10 6 18-8 32-26 32-22 0-36-26-22-42Z" fill="#72b764" opacity=".8"/>' +
      '<ellipse cx="68" cy="266" rx="24" ry="10" fill="#86dbd1" opacity=".8"/>' +
      '<ellipse cx="68" cy="266" rx="17" ry="6" fill="#bff3e8" opacity=".65"/>' +
      '<path d="M122 244c16-10 32-8 42 2" fill="none" stroke="#efe1bd" stroke-width="3" stroke-linecap="round"/>' +
      '</g>' +
      buildings.map(buildingSVG).join("") +
      /* الملعب */
      '<g class="city-stadium" transform="translate(462 390)">' +
      '<ellipse rx="54" ry="32" fill="#d9dfdc" stroke="#aab5b4" stroke-width="1.4"/>' +
      '<ellipse rx="42" ry="23" fill="#4c9960"/>' +
      '<ellipse rx="42" ry="23" fill="none" stroke="#eef4f0" stroke-width="1.3" stroke-dasharray="3 3"/>' +
      '<path d="M-50-8a54 32 0 0 1 100 2" fill="none" stroke="#f6f9f7" stroke-width="4" opacity=".7"/>' +
      '<circle cx="-34" cy="-12" r="1.6" fill="#ffe38b"/><circle cx="34" cy="-12" r="1.6" fill="#ffe38b"/><circle cx="0" cy="-20" r="1.6" fill="#ffe38b"/>' +
      '</g>' +
      /* عجلة المدينة */
      '<g class="city-wheel-wrap" transform="translate(74 414)">' +
      '<path d="M-18 32L0 0l18 32" fill="none" stroke="#7b8c88" stroke-width="2.5"/>' +
      '<g class="city-wheel">' +
      '<circle r="26" fill="none" stroke="#e6eeef" stroke-width="1.8"/>' +
      '<circle r="20" fill="none" stroke="#d4e1e3" stroke-width="1" opacity=".8"/>' +
      wheelSpokes + wheelCabins +
      '<circle r="3.2" fill="#f2be55" stroke="#9d6d18" stroke-width=".8"/>' +
      '</g>' +
      '</g>' +
      /* منارة ومرفأ صغير */
      '<g class="city-lighthouse" transform="translate(196 478)">' +
      '<path d="M-7 20L-4-8h8l3 28Z" fill="#f6efe0" stroke="#b4a78f" stroke-width=".7"/>' +
      '<path d="M-5 2h10M-4 10h8" stroke="#d05b4d" stroke-width="2.4"/>' +
      '<rect x="-5" y="-16" width="10" height="8" rx="2" fill="#e8c56c" stroke="#a47c28" stroke-width=".7"/>' +
      '<path d="M-6-19h12" stroke="#75531d" stroke-width="1.5"/>' +
      '<circle cx="0" cy="-12" r="2" fill="#fff3a9"/>' +
      '</g>' +
      '<g class="city-pier">' +
      '<path d="M122 456l58-18 4 10-56 20Z" fill="#b99262" stroke="#8a643e" stroke-width=".7"/>' +
      '<path d="M132 459v14M160 450v14M186 442v14" stroke="#7b5736" stroke-width="1.5"/>' +
      '</g>' +
      /* أشجار */
      '<g class="city-trees">' + trees.map(treeSVG).join("") + '</g>' +
      /* قوارب */
      '<g class="city-boat" transform="translate(318 260)">' +
      '<path d="M-12 4h24l-5 8H-7Z" fill="#f4e8d0" stroke="#b89d72" stroke-width=".6"/>' +
      '<path d="M0-12v16M0-12l10 12H1" fill="none" stroke="#6b5b45" stroke-width="1"/>' +
      '<path d="M0-10l9 10H0Z" fill="#f3c75f"/>' +
      '</g>' +
      '<g class="city-boat is-b" transform="translate(306 464)">' +
      '<path d="M-10 4H10l-4 7H-5Z" fill="#e9f1ef" stroke="#7fa5ad" stroke-width=".6"/>' +
      '<path d="M0-9v13M0-9l8 13H0Z" fill="none" stroke="#5f7983" stroke-width=".9"/>' +
      '</g>' +
      /* سيارات متحركة */
      '<g class="city-car">' +
      '<rect x="-5" y="-3" width="10" height="6" rx="2" fill="#f0bd45" stroke="#8f6413" stroke-width=".5"/>' +
      '<rect x="-2.4" y="-2.2" width="4.4" height="3" rx=".7" fill="#effbff"/>' +
      '<animateMotion dur="18s" repeatCount="indefinite" rotate="auto" path="M0 288c80-12 150-10 216 8 34 10 54 22 84 34 40 16 80 22 130 38 40 13 72 43 90 72"/>' +
      '</g>' +
      '<g class="city-car is-b">' +
      '<rect x="-4.5" y="-2.5" width="9" height="5" rx="1.8" fill="#e2685b" stroke="#8f2f27" stroke-width=".5"/>' +
      '<rect x="-2" y="-1.8" width="4" height="2.6" rx=".6" fill="#f3fbff"/>' +
      '<animateMotion dur="22s" begin="-8s" repeatCount="indefinite" rotate="auto" path="M382 176c-16 44-30 82-10 124 20 42 58 60 98 102 22 24 34 56 50 92"/>' +
      '</g>' +
      '</svg>'
    );
  }

  const CITY_ART = cityArtSVG("board");
  function tokenArt(index) {
    return TOKEN_ART[((index % TOKEN_ART.length) + TOKEN_ART.length) % TOKEN_ART.length];
  }

  function houseArt(kind) {
    if (kind === "hotel") {
      return '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M2 15V5.2L7 3v12z" fill="#b7423b"/><path d="M8 15V4l5-2.3V15z" fill="#d65a4f"/><path d="M13 15V5.2l4.6-2.2V15z" fill="#b7423b"/><path d="M4.2 7.2h1.5v1.5H4.2zm0 3h1.5v1.5H4.2zm9.5-3h1.4v1.5h-1.4zm0 3h1.4v1.5h-1.4z" fill="#f7d98a"/><path d="M1 15.2h18" stroke="#5a1e1a" stroke-width="1.2"/></svg>';
    }
    return '<svg viewBox="0 0 18 16" aria-hidden="true"><path d="M2.2 15V7.1L9 2.4l6.8 4.7V15z" fill="#3f9b6e"/><path d="M1 7.4L9 1.4l8 6" fill="none" stroke="#246b4b" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 15v-4.4h4V15" fill="#e8f2d8"/><path d="M3.8 9h1.6v1.6H3.8zm8.8 0h1.6v1.6h-1.6z" fill="#dff0d3"/><path d="M1.5 15.2h15" stroke="#1a4a34" stroke-width="1.1"/></svg>';
  }

  function dieMarkup(value) {
    if (window.BG && BG.dieFace) return BG.dieFace(value).outerHTML;
    return '<span class="die" aria-label="نرد ' + value + '">' + value + "</span>";
  }

  function groupColor(group) {
    return GROUP_COLORS[group] || "#7b8a86";
  }

  function groupLabel(group) {
    return GROUP_NAMES[group] || (group === "rail" ? "سكك حديد" : group === "utility" ? "مرافق" : "");
  }

  /* العملة داخل مدينة مونوبولي تظهر بحرف M كما في لعبة Steam، بدل رمز الدولار. */
  function money(amount) {
    return "M" + Number(amount || 0).toLocaleString("en-US");
  }

  function moneySpan(amount, tone) {
    return '<span class="mono-money' + (tone ? " " + tone : "") + '">' + money(amount) + "</span>";
  }

  window.MonoArt = {
    TOKEN_ART, ICON_ART, CITY_ART, cityArtSVG, tokenArt, houseArt, dieMarkup,
    groupColor, groupLabel, money, moneySpan,
  };
})();
