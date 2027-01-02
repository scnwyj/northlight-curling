// Drawing only: game state in, pixels out. The 1280x720 playfield is scaled to
// fit the window and centred. A broadcast camera (camera.js) frames the world:
// wide for aiming, pushed in on the house while a stone slides and scores.
// The rink itself — aurora over deep-blue night ice, lantern-lit boards,
// pebbled surface, lines, house rings — is painted once onto an offscreen
// canvas; each frame draws that, then the living parts: brush trails, aim
// preview, glowing stones, the sweeping broom, particles, and the scoreboard,
// called-shot and shot-rock chips and weight meter in screen space.
import {
  CHALLENGE,
  DIFFICULTY,
  FIELD,
  FONT,
  HOUSE,
  MATCH,
  MODES,
  PALETTE,
  SHEET,
  SHOT,
  STONE,
  TEAM,
} from './config.js';
import { inHouse, stoneSpeed } from './physics.js';
import { PUZZLES } from './puzzles.js';
import { cameraForState, easeCamera } from './camera.js';
import { calledShot, houseCount, shotRockCall } from './call.js';
import { OPPONENTS, opponentForStage, statsLine } from './cup.js';
import { ICE_SKINS, STONE_SKINS } from './skins.js';

/** Title-screen layout (logical coordinates): five mode cards, a context
 *  row (cup ladder / difficulty / mode notes), then the skin pickers. */
export const TOUCH_BUTTONS = [
  { id: 'spinDown', x: 24, y: 600, w: 52, h: 44, label: '⟲' },
  { id: 'spinUp', x: 84, y: 600, w: 52, h: 44, label: '⟳' },
  { id: 'hint', x: 144, y: 600, w: 52, h: 44, label: '?' },
  { id: 'pause', x: 204, y: 600, w: 52, h: 44, label: '❚❚' },
];
export const MODE_RECTS = MODES.map((_, i) => ({
  x: 154 + i * 163,
  y: 466,
  w: 155,
  h: 58,
}));

export const DIFFICULTY_RECTS = DIFFICULTY.map((_, i) => ({
  x: FIELD.width / 2 - 252 + i * 172,
  y: 532,
  w: 156,
  h: 44,
}));

export const ICE_SKIN_RECTS = ICE_SKINS.map((_, i) => ({
  x: 196 + i * 118,
  y: 600,
  w: 110,
  h: 40,
}));

export const STONE_SKIN_RECTS = STONE_SKINS.map((_, i) => ({
  x: 712 + i * 118,
  y: 600,
  w: 110,
  h: 40,
}));

const SPIN_LABELS = ['Strong in-turn', 'In-turn', 'Straight', 'Out-turn', 'Strong out-turn'];

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Deterministic speckle so the ice and granite look the same every frame.
function speckle(seed) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paintRink(skin) {
  const c = document.createElement('canvas');
  c.width = FIELD.width;
  c.height = FIELD.height;
  const ctx = c.getContext('2d');

  // Arena backdrop: deep northern night with aurora ribbons.
  const bg = ctx.createLinearGradient(0, 0, 0, FIELD.height);
  bg.addColorStop(0, skin.backdropTop);
  bg.addColorStop(1, skin.backdropBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, FIELD.width, FIELD.height);
  const ribbons = [
    [skin.ribbons[0], 10, 110],
    [skin.ribbons[1], 55, 170],
    [skin.ribbons[2], -15, 80],
  ];
  for (const [color, lift, thick] of ribbons) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-40, 90 + lift);
    ctx.bezierCurveTo(320, -30 + lift, 760, 130 + lift, 1320, 10 + lift);
    ctx.lineTo(1320, 10 + lift + thick);
    ctx.bezierCurveTo(760, 130 + lift + thick, 320, -30 + lift + thick, -40, 90 + lift + thick);
    ctx.closePath();
    ctx.fill();
  }
  const stars = speckle(12345);
  ctx.fillStyle = 'rgba(220,240,255,0.5)';
  for (let i = 0; i < 90; i++) {
    ctx.globalAlpha = 0.15 + stars() * 0.5;
    ctx.fillRect(stars() * FIELD.width, stars() * 84, 1.6, 1.6);
  }
  ctx.globalAlpha = 1;
  // Pine silhouettes and a lantern-lit cabin on the far shore.
  ctx.fillStyle = 'rgba(3,14,24,0.92)';
  const pines = speckle(2024);
  for (let i = 0; i < 26; i++) {
    const x = 16 + i * 50 + pines() * 22;
    const h = 34 + pines() * 40;
    if (x > 1060 && x < 1230) continue; // keep the cabin clearing open
    ctx.beginPath();
    ctx.moveTo(x, 96 - h);
    ctx.lineTo(x - 13, 96);
    ctx.lineTo(x + 13, 96);
    ctx.closePath();
    ctx.fill();
  }
  // Cabin: dark timber, snow roof, warm windows, chimney smoke.
  ctx.fillStyle = '#10233a';
  ctx.fillRect(1108, 52, 92, 44);
  ctx.fillStyle = '#0a1a2e';
  ctx.beginPath();
  ctx.moveTo(1098, 54);
  ctx.lineTo(1154, 24);
  ctx.lineTo(1210, 54);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(235,246,255,0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(1102, 52);
  ctx.lineTo(1154, 26);
  ctx.lineTo(1206, 52);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(1122, 66, 16, 14);
  ctx.fillRect(1162, 66, 16, 14);
  ctx.fillStyle = 'rgba(255,205,110,0.35)';
  ctx.beginPath();
  ctx.arc(1150, 74, 34, 0, Math.PI * 2);
  ctx.fill();

  // Spectators along the far shore: heads and shoulders in the lantern light.
  const crowd = speckle(31337);
  for (let i = 0; i < 64; i++) {
    const x = 30 + i * 19.4 + crowd() * 8;
    if (x > 1096 && x < 1216) continue; // cabin clearing
    const y = 88 + crowd() * 5;
    ctx.fillStyle = `rgba(6,18,32,${0.75 + crowd() * 0.25})`;
    ctx.beginPath();
    ctx.arc(x, y - 7, 4.6, 0, Math.PI * 2);
    ctx.fill();
    roundedRect(ctx, x - 6, y - 3, 12, 9, 4);
    ctx.fill();
    if (crowd() > 0.82) {
      ctx.fillStyle = `rgba(${skin.lantern},0.9)`;
      ctx.beginPath();
      ctx.arc(x + 7, y - 12, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Boards around the sheet.
  const bx = SHEET.left - 18;
  const by = SHEET.top - 18;
  const bw = SHEET.right - SHEET.left + 36;
  const bh = SHEET.bottom - SHEET.top + 36;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundedRect(ctx, bx + 4, by + 8, bw, bh, 22);
  ctx.fill();
  const boardGrad = ctx.createLinearGradient(0, by, 0, by + bh);
  boardGrad.addColorStop(0, skin.boardEdge);
  boardGrad.addColorStop(0.5, skin.board);
  boardGrad.addColorStop(1, '#16283c');
  ctx.fillStyle = boardGrad;
  roundedRect(ctx, bx, by, bw, bh, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,210,245,0.35)';
  ctx.lineWidth = 2;
  roundedRect(ctx, bx + 1, by + 1, bw - 2, bh - 2, 21);
  ctx.stroke();
  // Board lettering, our own rink name.
  ctx.fillStyle = 'rgba(190,225,250,0.55)';
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Lantern string lights along both boards, warm against the night.
  for (let i = 0; i < 17; i++) {
    const x = SHEET.left + 24 + i * ((SHEET.right - SHEET.left - 48) / 16);
    for (const y of [by + 9, by + bh - 9]) {
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 17);
      glow.addColorStop(0, `rgba(${skin.lantern},0.95)`);
      glow.addColorStop(0.35, `rgba(${skin.lantern},0.55)`);
      glow.addColorStop(1, `rgba(${skin.lantern},0)`);
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe3ae';
      ctx.beginPath();
      ctx.arc(x, y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // The ice: deep northern night blue, darker at the far boards.
  const ice = ctx.createLinearGradient(0, SHEET.top, 0, SHEET.bottom);
  ice.addColorStop(0, skin.iceTop);
  ice.addColorStop(0.55, skin.iceMid);
  ice.addColorStop(1, skin.iceBottom);
  ctx.save();
  roundedRect(ctx, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 14);
  ctx.clip();
  ctx.fillStyle = ice;
  ctx.fillRect(SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top);

  // Aurora reflected in the ice: broad green, teal and violet ribbons
  // sweeping diagonally down the sheet, brightest toward the house.
  const reflections = [
    [skin.reflections[0], 150, 150],
    [skin.reflections[1], 430, 210],
    [skin.reflections[2], 760, 170],
    [skin.reflections[3], 1020, 190],
  ];
  for (const [color, x, w] of reflections) {
    const grad = ctx.createLinearGradient(x, SHEET.top, x + w, SHEET.bottom);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x, SHEET.bottom);
    ctx.lineTo(x + w * 0.55, SHEET.top);
    ctx.lineTo(x + w, SHEET.top);
    ctx.lineTo(x + w * 0.45, SHEET.bottom);
    ctx.closePath();
    ctx.fill();
  }
  // Warm lantern light pooling along both boards.
  for (let i = 0; i < 9; i++) {
    const x = 130 + i * 128;
    for (const y of [SHEET.top + 6, SHEET.bottom - 6]) {
      const pool = ctx.createRadialGradient(x, y, 2, x, y, 105);
      pool.addColorStop(0, `rgba(${skin.lantern},0.30)`);
      pool.addColorStop(1, `rgba(${skin.lantern},0)`);
      ctx.fillStyle = pool;
      ctx.fillRect(x - 105, y - 105, 210, 210);
    }
  }

  // Pebbled texture: thousands of tiny frozen droplets catching the light.
  const pebble = speckle(777);
  for (let i = 0; i < 2100; i++) {
    const x = SHEET.left + pebble() * (SHEET.right - SHEET.left);
    const y = SHEET.top + pebble() * (SHEET.bottom - SHEET.top);
    ctx.fillStyle = pebble() > 0.5 ? 'rgba(255,255,255,0.17)' : 'rgba(140,190,235,0.16)';
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + pebble() * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  // Long arena-light reflections.
  for (const [x, w, alpha] of [[240, 190, 0.13], [640, 260, 0.10], [1010, 200, 0.14]]) {
    const refl = ctx.createLinearGradient(x, SHEET.top, x + w, SHEET.bottom);
    refl.addColorStop(0, 'rgba(255,255,255,0)');
    refl.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
    refl.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.moveTo(x, SHEET.bottom);
    ctx.lineTo(x + w * 0.45, SHEET.top);
    ctx.lineTo(x + w, SHEET.top);
    ctx.lineTo(x + w * 0.55, SHEET.bottom);
    ctx.closePath();
    ctx.fill();
  }
  // Skate scratches and old slide marks.
  const scratch = speckle(4242);
  ctx.lineWidth = 1;
  for (let i = 0; i < 130; i++) {
    const x = SHEET.left + scratch() * (SHEET.right - SHEET.left);
    const y = SHEET.top + scratch() * (SHEET.bottom - SHEET.top);
    const len = 14 + scratch() * 70;
    const ang = (scratch() - 0.5) * 0.5;
    ctx.strokeStyle = `rgba(200,230,255,${0.06 + scratch() * 0.12})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Guard zone tint between hog line and house.
  ctx.fillStyle = 'rgba(125,211,252,0.10)';
  ctx.fillRect(SHEET.hogX, SHEET.top, HOUSE.x - HOUSE.rings[0] - SHEET.hogX, SHEET.bottom - SHEET.top);
  // Centre-ice emblem: a faint aurora ring and rink lettering frozen in.
  ctx.strokeStyle = 'rgba(160,215,255,0.34)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(430, SHEET.centerY, 104, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(52,255,170,0.38)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(430, SHEET.centerY, 82, Math.PI * 0.9, Math.PI * 1.9);
  ctx.stroke();
  ctx.fillStyle = 'rgba(190,228,255,0.34)';
  ctx.font = `800 64px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', 430, SHEET.centerY + 2);
  ctx.fillStyle = 'rgba(190,228,255,0.42)';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('N O R T H L I G H T', 430, SHEET.bottom - 34);
  // House drop shadow on the ice.
  ctx.fillStyle = 'rgba(4,18,36,0.42)';
  ctx.beginPath();
  ctx.arc(HOUSE.x + 6, HOUSE.y + 9, HOUSE.rings[0] + 4, 0, Math.PI * 2);
  ctx.fill();
  // Aurora halo around the house so the target glows on the night ice.
  const halo = ctx.createRadialGradient(HOUSE.x, HOUSE.y, HOUSE.rings[0] * 0.7, HOUSE.x, HOUSE.y, HOUSE.rings[0] * 1.45);
  halo.addColorStop(0, 'rgba(52,255,170,0.20)');
  halo.addColorStop(0.65, 'rgba(56,189,248,0.12)');
  halo.addColorStop(1, 'rgba(56,189,248,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(HOUSE.x - HOUSE.rings[0] * 1.5, HOUSE.y - HOUSE.rings[0] * 1.5, HOUSE.rings[0] * 3, HOUSE.rings[0] * 3);
  // House rings, outside in, with a soft painted edge.
  const ringColors = [skin.ringOuter, skin.ringMid, skin.ringInner, skin.ringMid];
  for (let i = 0; i < HOUSE.rings.length; i++) {
    const r = HOUSE.rings[i];
    const grad = ctx.createRadialGradient(HOUSE.x - r * 0.35, HOUSE.y - r * 0.35, r * 0.15, HOUSE.x, HOUSE.y, r);
    grad.addColorStop(0, lighten(ringColors[i], 26));
    grad.addColorStop(1, ringColors[i]);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(HOUSE.x, HOUSE.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,80,120,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // Button centre pin.
  ctx.fillStyle = skin.ringInner;
  ctx.beginPath();
  ctx.arc(HOUSE.x, HOUSE.y, 4, 0, Math.PI * 2);
  ctx.fill();

  // Lines: centre, tee, back, hog lines, hack.
  ctx.strokeStyle = PALETTE.iceLine;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  line(ctx, SHEET.left + 10, SHEET.centerY, SHEET.right - 10, SHEET.centerY);
  ctx.setLineDash([]);
  ctx.strokeStyle = 'rgba(215,238,255,0.55)';
  line(ctx, SHEET.teeX, SHEET.top + 8, SHEET.teeX, SHEET.bottom - 8);
  line(ctx, SHEET.backX, SHEET.top + 8, SHEET.backX, SHEET.bottom - 8);
  // Far hog line (bold) and near hog line (faint).
  ctx.fillStyle = PALETTE.hogLine;
  ctx.fillRect(SHEET.hogX - 5, SHEET.top + 6, 10, SHEET.bottom - SHEET.top - 12);
  ctx.fillStyle = 'rgba(214,69,80,0.45)';
  ctx.fillRect(452 - 4, SHEET.top + 6, 8, SHEET.bottom - SHEET.top - 12);
  // Side lines.
  ctx.strokeStyle = 'rgba(215,238,255,0.6)';
  ctx.lineWidth = 3;
  line(ctx, SHEET.left + 4, SHEET.top + 4, SHEET.right - 4, SHEET.top + 4);
  line(ctx, SHEET.left + 4, SHEET.bottom - 4, SHEET.right - 4, SHEET.bottom - 4);
  // The hack: two footholds at the delivery end.
  for (const dy of [-30, 18]) {
    ctx.fillStyle = 'rgba(50,100,150,0.3)';
    roundedRect(ctx, SHEET.deliveryX - 52, SHEET.centerY + dy + 3, 38, 13, 5);
    ctx.fill();
    const hackGrad = ctx.createLinearGradient(0, SHEET.centerY + dy, 0, SHEET.centerY + dy + 13);
    hackGrad.addColorStop(0, '#476a8c');
    hackGrad.addColorStop(1, '#243d57');
    ctx.fillStyle = hackGrad;
    roundedRect(ctx, SHEET.deliveryX - 52, SHEET.centerY + dy, 38, 13, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.2;
    roundedRect(ctx, SHEET.deliveryX - 52, SHEET.centerY + dy, 38, 13, 5);
    ctx.stroke();
  }
  ctx.restore();

  // Ice edge highlight.
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  roundedRect(ctx, SHEET.left, SHEET.top, SHEET.right - SHEET.left, SHEET.bottom - SHEET.top, 14);
  ctx.stroke();
  return c;
}

function line(ctx, x1, y1, x2, y2) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, (n >> 16) + amount);
  const g = Math.min(255, ((n >> 8) & 0xff) + amount);
  const b = Math.min(255, (n & 0xff) + amount);
  return `rgb(${r},${g},${b})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  // One painted rink per ice skin, built lazily and cached.
  const rinks = ICE_SKINS.map(() => null);
  function rinkFor(index) {
    const i = Math.min(ICE_SKINS.length - 1, Math.max(0, index || 0));
    if (!rinks[i]) rinks[i] = paintRink(ICE_SKINS[i]);
    return rinks[i];
  }
  let stoneSkinIndex = 0;
  let contrastOn = false; // high-contrast accessibility stones (B)
  // Live broadcast camera; null until the first frame snaps it to its target.
  let camera = null;
  let lastTime = null;

  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    view.scale = Math.min(canvas.width / FIELD.width, canvas.height / FIELD.height);
    view.x = (canvas.width - FIELD.width * view.scale) / 2;
    view.y = (canvas.height - FIELD.height * view.scale) / 2;
  }

  /** Convert a pointer event to logical field coordinates. */
  function toField(event) {
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const py = ((event.clientY - rect.top) / rect.height) * canvas.height;
    const screen = { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
    if (!camera || camera.zoom === 1) return screen;
    // Undo the broadcast camera so aiming stays true while it eases back.
    return {
      x: camera.cx + (screen.x - FIELD.width / 2) / camera.zoom,
      y: camera.cy + (screen.y - SHEET.centerY) / camera.zoom,
    };
  }

  function text(value, x, y, size, color, align, weight) {
    ctx.font = `${weight || 600} ${size}px ${FONT}`;
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }

  function panel(x, y, w, h, r) {
    ctx.fillStyle = PALETTE.panel;
    roundedRect(ctx, x, y, w, h, r || 14);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1.5;
    roundedRect(ctx, x, y, w, h, r || 14);
    ctx.stroke();
  }

  // ---- Stones & effects ----------------------------------------------------
  function drawStone(s, time, isShotRock) {
    const r = STONE.radius;
    const teamColor = s.team === TEAM.player ? PALETTE.player : PALETTE.rival;
    const teamDark = s.team === TEAM.player ? PALETTE.playerDark : PALETTE.rivalDark;
    // Team-coloured lantern glow so every stone reads at a glance.
    const glow = ctx.createRadialGradient(s.x, s.y, r * 0.5, s.x, s.y, r * 1.9);
    glow.addColorStop(0, s.team === TEAM.player ? 'rgba(255,176,32,0.34)' : 'rgba(168,85,247,0.34)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    // Soft contact shadow.
    ctx.fillStyle = 'rgba(4,18,36,0.45)';
    ctx.beginPath();
    ctx.ellipse(s.x + 3, s.y + 5, r * 1.02, r * 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
    if (isShotRock) {
      const pulse = 0.55 + 0.3 * Math.sin(time * 4);
      ctx.strokeStyle = `rgba(251,191,36,${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Granite body with a lit upper-left shoulder.
    const body = ctx.createRadialGradient(s.x - r * 0.4, s.y - r * 0.45, r * 0.2, s.x, s.y, r);
    body.addColorStop(0, PALETTE.graniteTop);
    body.addColorStop(0.55, PALETTE.graniteMid);
    body.addColorStop(1, PALETTE.graniteLow);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
    ctx.fill();
    // Granite speckle.
    const sp = speckle(s.id * 131);
    ctx.fillStyle = 'rgba(230,238,245,0.5)';
    for (let i = 0; i < 26; i++) {
      const ang = sp() * Math.PI * 2;
      const rad = Math.sqrt(sp()) * (r - 3);
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(ang) * rad, s.y + Math.sin(ang) * rad, 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    // Running band and top cap.
    ctx.strokeStyle = 'rgba(30,40,52,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r - 1.5, 0, Math.PI * 2);
    ctx.stroke();
    // Cap style follows the chosen stone skin; team colour always reads.
    const skinId = STONE_SKINS[stoneSkinIndex]?.id || 'classic';
    const contrast = contrastOn;
    const cap = ctx.createRadialGradient(s.x - 4, s.y - 5, 2, s.x, s.y, r * 0.72);
    if (skinId === 'gold') {
      cap.addColorStop(0, '#374151');
      cap.addColorStop(1, '#111827');
    } else if (skinId === 'aurora') {
      cap.addColorStop(0, '#34ffb0');
      cap.addColorStop(0.55, teamColor);
      cap.addColorStop(1, '#7c3aed');
    } else if (skinId === 'granite') {
      cap.addColorStop(0, '#aeb9c6');
      cap.addColorStop(1, '#6b7889');
    } else if (contrast) {
      // Accessibility: pure yellow vs pure blue, readable for every eye.
      cap.addColorStop(0, s.team === TEAM.player ? '#fff176' : '#40c4ff');
      cap.addColorStop(1, s.team === TEAM.player ? '#ffd600' : '#01579b');
    } else {
      cap.addColorStop(0, lighten(teamColor, 34));
      cap.addColorStop(1, teamColor);
    }
    ctx.fillStyle = cap;
    ctx.beginPath();
    ctx.arc(s.x, s.y, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = skinId === 'gold' ? '#fbbf24' : teamDark;
    ctx.lineWidth = skinId === 'gold' ? 3 : 1.5;
    ctx.stroke();
    if (skinId === 'granite') {
      // Raw granite keeps only a team-coloured centre pip.
      ctx.fillStyle = teamColor;
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (skinId === 'gold') {
      ctx.strokeStyle = 'rgba(251,191,36,0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r - 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Handle: a grip bar across the cap, turning with the stone's spin.
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundedRect(ctx, -r * 0.52, -3.4 + 2, r * 1.04, 7.5, 3.5);
    ctx.fill();
    const grip = ctx.createLinearGradient(0, -4, 0, 4);
    if (skinId === 'gold') {
      grip.addColorStop(0, '#fde68a');
      grip.addColorStop(1, '#b45309');
    } else if (skinId === 'aurora') {
      grip.addColorStop(0, '#a7f3d0');
      grip.addColorStop(1, '#6d28d9');
    } else {
      grip.addColorStop(0, lighten(teamColor, 44));
      grip.addColorStop(1, teamDark);
    }
    ctx.fillStyle = grip;
    roundedRect(ctx, -r * 0.52, -3.8, r * 1.04, 7.6, 3.8);
    ctx.fill();
    ctx.fillStyle = teamDark;
    ctx.beginPath();
    ctx.arc(-r * 0.42, 0, 3, 0, Math.PI * 2);
    ctx.arc(r * 0.42, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    // Spin marker dot on the cap rim.
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(r * 0.58, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Specular highlight.
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(s.x - r * 0.38, s.y - r * 0.48, r * 0.34, r * 0.18, -0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // A small flag over the stone closest to the button.
  function drawShotRockTag(s) {
    if (!s) return;
    const label = 'SHOT ROCK';
    ctx.font = `800 13px ${FONT}`;
    const w = ctx.measureText(label).width + 20;
    const x = s.x - w / 2;
    const y = s.y - STONE.radius - 34;
    ctx.fillStyle = 'rgba(8,20,36,0.88)';
    roundedRect(ctx, x, y, w, 24, 8);
    ctx.fill();
    ctx.strokeStyle = s.team === TEAM.player ? PALETTE.player : PALETTE.rival;
    ctx.lineWidth = 1.6;
    roundedRect(ctx, x, y, w, 24, 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x - 6, y + 24);
    ctx.lineTo(s.x + 6, y + 24);
    ctx.lineTo(s.x, y + 33);
    ctx.closePath();
    ctx.fillStyle = 'rgba(8,20,36,0.88)';
    ctx.fill();
    text(label, s.x, y + 12, 13, PALETTE.text, 'center', 800);
  }

  function drawBrushTrail(stone) {
    if (!stone || stone.trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Wake ribbon: every sliding stone leaves a fading ice track; swept
    // stretches are frosted brighter, surge stretches glow aurora colours.
    for (let i = 1; i < stone.trail.length; i++) {
      const a = stone.trail[i - 1];
      const b = stone.trail[i];
      const fade = i / stone.trail.length;
      if (b.surge) {
        const hue = ['52,255,170', '56,189,248', '192,132,252'][i % 3];
        ctx.strokeStyle = `rgba(${hue},${0.16 + fade * 0.5})`;
        ctx.lineWidth = 10 + fade * 20;
      } else if (b.swept) {
        ctx.strokeStyle = `rgba(240,250,255,${0.10 + fade * 0.40})`;
        ctx.lineWidth = 6 + fade * 15;
      } else {
        ctx.strokeStyle = `rgba(215,238,255,${0.05 + fade * 0.20})`;
        ctx.lineWidth = 4 + fade * 10;
      }
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Bristle streaks inside the frosted (swept) stretches.
    for (let i = 1; i < stone.trail.length; i++) {
      const a = stone.trail[i - 1];
      const b = stone.trail[i];
      if (!b.swept && !b.surge) continue;
      const fade = i / stone.trail.length;
      ctx.strokeStyle = b.surge
        ? `rgba(52,255,170,${fade * 0.85})`
        : `rgba(160,225,255,${fade * 0.75})`;
      ctx.lineWidth = 2;
      for (const off of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.moveTo(a.x, a.y + off);
        ctx.lineTo(b.x, b.y + off);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBroom(stone, time) {
    if (!stone || !stone.moving) return;
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 20) return;
    const ux = stone.vx / speed;
    const uy = stone.vy / speed;
    const swing = Math.sin(time * 26) * 16;
    const bx = stone.x + ux * (STONE.radius + 14) - uy * swing;
    const by = stone.y + uy * (STONE.radius + 14) + ux * swing;
    const color = stone.team === TEAM.player ? PALETTE.player : PALETTE.rival;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(Math.atan2(uy, ux));
    // Shaft trailing back over the stone.
    ctx.strokeStyle = '#8a6b48';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(-58, -20);
    ctx.stroke();
    // Brush head with bristles.
    ctx.fillStyle = 'rgba(30,60,90,0.3)';
    roundedRect(ctx, -5, -17 + 3, 12, 34, 5);
    ctx.fill();
    const head = ctx.createLinearGradient(-6, 0, 8, 0);
    head.addColorStop(0, lighten(color, 30));
    head.addColorStop(1, color);
    ctx.fillStyle = head;
    roundedRect(ctx, -6, -17, 12, 34, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(240,248,255,0.85)';
    ctx.lineWidth = 1.4;
    for (let i = -14; i <= 14; i += 4) {
      ctx.beginPath();
      ctx.moveTo(6, i);
      ctx.lineTo(11, i + 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPreview(state) {
    const path = state.previewPath;
    if (!path || path.length < 2) return;
    for (let i = 1; i < path.length; i++) {
      const fade = 1 - i / path.length;
      ctx.fillStyle = `rgba(255,176,32,${0.35 + fade * 0.6})`;
      ctx.beginPath();
      ctx.arc(path[i].x, path[i].y, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(255,255,255,${0.25 + fade * 0.55})`;
      ctx.beginPath();
      ctx.arc(path[i].x, path[i].y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    const end = path[path.length - 1];
    ctx.strokeStyle = 'rgba(255,205,90,0.95)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(end.x, end.y, STONE.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function miniStone(x, y, team, filled) {
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    if (filled) {
      const grad = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 8);
      const base = team === TEAM.player ? PALETTE.player : PALETTE.rival;
      grad.addColorStop(0, lighten(base, 40));
      grad.addColorStop(1, base);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    }
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  // ---- HUD, telemetry & call chips -----------------------------------------
  function drawHud(state) {
    panel(36, 14, FIELD.width - 72, 62, 16);
    text('NORTHLIGHT CURLING', 60, 45, 21, PALETTE.text, 'left', 800);
    const versus = state.mode === 'versus';
    const challenge = state.mode === 'challenge';
    const nameOf = (team) =>
      versus
        ? team === TEAM.player
          ? 'PLAYER 1'
          : 'PLAYER 2'
        : team === TEAM.player
          ? 'YOU'
          : opponentForStage(state.cupStage || 0).name.toUpperCase();
    if (state.mode === 'puzzles') {
      const puzzle = PUZZLES[state.puzzleIndex || 0];
      const stars = (state.puzzleStars || []).reduce((sum, n) => sum + (n || 0), 0);
      text(`🧩 PUZZLE ${(state.puzzleIndex || 0) + 1} / ${PUZZLES.length} · ${puzzle.name.toUpperCase()}`, 330, 33, 15, PALETTE.muted, 'left', 700);
      for (let i = 0; i < PUZZLES.length; i++) {
        ctx.beginPath();
        ctx.arc(336 + i * 17, 56, 5, 0, Math.PI * 2);
        ctx.fillStyle =
          (state.puzzleStars || [])[i] > 0
            ? '#34ffb0'
            : i === (state.puzzleIndex || 0)
              ? PALETTE.warn
              : 'rgba(255,255,255,0.18)';
        ctx.fill();
      }
      text('STARS', 640, 32, 15, PALETTE.player, 'center', 800);
      text(`${stars} / ${PUZZLES.length * 3}`, 640, 58, 27, PALETTE.text, 'center', 800);
      text('ONE STONE · H = HINT LINE', 1216, 45, 15, PALETTE.accent, 'right', 800);
      return;
    }
    if (challenge) {
      text(`🎯 PRECISION · STONE ${Math.min(CHALLENGE.stones, state.thrown[TEAM.player] + 1)} / ${CHALLENGE.stones}`, 330, 33, 15, PALETTE.muted, 'left', 700);
      for (let i = 0; i < CHALLENGE.stones; i++) {
        ctx.beginPath();
        ctx.arc(336 + i * 20, 56, 5.5, 0, Math.PI * 2);
        ctx.fillStyle =
          i < state.thrown[TEAM.player]
            ? PALETTE.accent
            : i === state.thrown[TEAM.player]
              ? PALETTE.warn
              : 'rgba(255,255,255,0.18)';
        ctx.fill();
      }
      text('POINTS', 560, 32, 15, PALETTE.player, 'center', 800);
      text(String(state.challengeScore || 0), 560, 58, 27, PALETTE.text, 'center', 800);
      text('BEST', 720, 32, 15, PALETTE.muted, 'center', 800);
      text(String(state.challengeBest || 0), 720, 58, 27, PALETTE.text, 'center', 800);
      text('BUTTON 100 · 4FT 60 · 8FT 35 · 12FT 20', 1216, 45, 14.5, PALETTE.accent, 'right', 800);
      return;
    }
    // End pips.
    const ends = state.ends || MATCH.ends;
    text(`END ${state.end} / ${ends}`, 330, 33, 15, PALETTE.muted, 'left', 700);
    for (let i = 0; i < ends; i++) {
      ctx.beginPath();
      ctx.arc(336 + i * 20, 56, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = i < state.end - 1 ? PALETTE.accent : i === state.end - 1 ? PALETTE.warn : 'rgba(255,255,255,0.18)';
      ctx.fill();
    }
    // Score, centre.
    text(nameOf(TEAM.player), 520, 32, 15, PALETTE.player, 'center', 800);
    text(String(state.score[TEAM.player]), 520, 58, 27, PALETTE.text, 'center', 800);
    text('—', FIELD.width / 2, 50, 24, PALETTE.muted, 'center', 700);
    text(nameOf(TEAM.rival), 760, 32, 14, PALETTE.rival, 'center', 800);
    text(String(state.score[TEAM.rival]), 760, 58, 27, PALETTE.text, 'center', 800);
    // Hammer badge: last-stone advantage, drawn as a small hammer glyph.
    const hammerX = state.hammer === TEAM.player ? 578 : 702;
    ctx.save();
    ctx.translate(hammerX, 30);
    ctx.rotate(-0.5);
    ctx.fillStyle = PALETTE.warn;
    roundedRect(ctx, -11, -5, 22, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#b45309';
    roundedRect(ctx, -2.5, 3, 5, 15, 2);
    ctx.fill();
    ctx.restore();
    text('HAMMER', hammerX, 63, 10.5, PALETTE.warn, 'center', 800);
    // Stones left this end, and whose turn.
    for (let i = 0; i < MATCH.stonesPerEnd; i++) {
      miniStone(880 + i * 24, 34, TEAM.player, i >= state.thrown[TEAM.player]);
      miniStone(880 + i * 24, 58, TEAM.rival, i >= state.thrown[TEAM.rival]);
    }
    text(versus ? 'P1' : 'YOU', 862, 34, 11, PALETTE.muted, 'right', 700);
    text(versus ? 'P2' : 'RIVAL', 862, 58, 11, PALETTE.muted, 'right', 700);
    if (state.mode === 'cup') text(`AURORA CUP · MATCH ${(state.cupStage || 0) + 1} OF 3`, 60, 63, 11, PALETTE.accent, 'left', 800);
    else if (versus) text('👥 LOCAL 2-PLAYER · PASS & PLAY', 60, 63, 11, PALETTE.accent, 'left', 800);
    else if (state.mode === 'quick') text('⚡ QUICK MATCH · 2 ENDS', 60, 63, 11, PALETTE.accent, 'left', 800);
    const turnText =
      state.phase === 'aim' || state.phase === 'charge'
        ? versus
          ? `${nameOf(state.turnTeam || 0)} to throw`
          : 'Your stone'
        : state.phase === 'slide'
          ? 'Sweep!'
          : state.phase === 'aiAim' || state.phase === 'aiSlide'
            ? 'Rival stone'
            : '';
    if (state.iceCondition) {
      text(`🧊 ${state.iceCondition.name}`, 1216, 64, 11.5, '#7dd3fc', 'right', 800);
    }
    if (turnText) {
      const turnColor =
        state.phase === 'aiAim' || state.phase === 'aiSlide' || (versus && state.turnTeam === TEAM.rival)
          ? PALETTE.rival
          : PALETTE.player;
      text(turnText, 1216, 45, 19, turnColor, 'right', 800);
    }
  }

  // Broadcast chips under the scoreboard: the skip's called shot while
  // aiming, and who sits shot rock (with the house count) once stones land.
  function drawCallChips(state) {
    if (state.screen !== 'play' && state.screen !== 'paused') return;
    if (state.phase === 'aim' || state.phase === 'charge' || state.phase === 'aiAim') {
      const label =
        state.phase === 'aiAim'
          ? 'RIVAL CALL'
          : state.mode === 'versus'
            ? `${state.turnTeam === TEAM.rival ? 'PLAYER 2' : 'PLAYER 1'} CALL`
            : state.mode === 'challenge'
              ? 'TARGET'
              : 'CALLED SHOT';
      panel(48, 90, 472, 38, 12);
      text(label, 66, 109, 13, PALETTE.muted, 'left', 800);
      text(calledShot(state), 172, 109, 16, PALETTE.warn, 'left', 800);
    }
    const call = shotRockCall(state.stones);
    if (call) {
      const count = houseCount(state.stones);
      panel(806, 90, 426, 38, 12);
      ctx.beginPath();
      ctx.arc(832, 109, 10, 0, Math.PI * 2);
      ctx.fillStyle = call.team === TEAM.player ? PALETTE.player : PALETTE.rival;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      text('SHOT ROCK', 852, 109, 13, PALETTE.muted, 'left', 800);
      text(
        `${state.mode === 'versus' ? (call.team === TEAM.player ? 'PLAYER 1' : 'PLAYER 2') : call.team === TEAM.player ? 'YOU' : 'RIVAL'} · ${call.cm} cm`,
        952, 109, 16.5, PALETTE.text, 'left', 800);
      text(`house ${count[TEAM.player]}–${count[TEAM.rival]}`, 1214, 109, 13.5, PALETTE.accent, 'right', 700);
    }
    // Live telemetry while a stone slides: speed, distance to the button,
    // spin — the numbers a broadcast would put on screen.
    if ((state.phase === 'slide' || state.phase === 'aiSlide') && state.sweepStone) {
      const stone = state.sweepStone;
      const speed = stoneSpeed(stone);
      const toButton = Math.hypot(stone.x - HOUSE.x, stone.y - HOUSE.y);
      const cm = Math.round(toButton * 1.37);
      panel(48, 134, 472, 36, 12);
      text('⚡ TELEMETRY', 66, 152, 12.5, PALETTE.muted, 'left', 800);
      text(
        `${(speed * 0.045).toFixed(1)} km/h · ${cm >= 100 ? `${(cm / 100).toFixed(1)} m` : `${cm} cm`} to button · spin ${stone.spin > 0.1 ? 'out' : stone.spin < -0.1 ? 'in' : 'straight'}${state.surgeActive ? ' · SURGE' : ''}`,
        176, 152, 15.5, '#34ffb0', 'left', 800);
    }
  }

  function drawBottom(state) {
    panel(36, 612, FIELD.width - 72, 94, 16);
    // Message line.
    text(state.message || '', FIELD.width / 2, 634, 20, PALETTE.text, 'center', 700);
    // Spin selector (left).
    text('SPIN  Q / E', 60, 662, 12.5, PALETTE.muted, 'left', 700);
    const spinIndex = Math.round(state.spin * 2) + 2;
    for (let i = 0; i < 5; i++) {
      const x = 72 + i * 34;
      ctx.beginPath();
      ctx.arc(x, 686, 11, 0, Math.PI * 2);
      ctx.fillStyle = i === spinIndex ? PALETTE.accent : 'rgba(255,255,255,0.1)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
      // Curl arrow inside the pip.
      ctx.strokeStyle = i === spinIndex ? '#0b2239' : PALETTE.muted;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (i === 2) {
        ctx.moveTo(x, 692);
        ctx.lineTo(x, 680);
      } else {
        const dir = i < 2 ? -1 : 1;
        const bend = Math.abs(i - 2) * 3;
        ctx.moveTo(x, 693);
        ctx.quadraticCurveTo(x, 684, x + dir * bend, 679);
      }
      ctx.stroke();
    }
    text(SPIN_LABELS[spinIndex], 248, 686, 15, PALETTE.accent, 'left', 700);
    // Weight meter (centre).
    const mx = 404;
    const mw = 396;
    const my = 678;
    text('WEIGHT', mx, 656, 12.5, PALETTE.muted, 'left', 700);
    const drawX = mx + (mw * SHOT.drawWeight) / 100;
    const takeX = mx + mw * 0.66;
    text('DRAW', drawX, 656, 12, PALETTE.good, 'center', 800);
    text('TAKEOUT', takeX + 30, 656, 12, PALETTE.warn, 'center', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundedRect(ctx, mx, my, mw, 20, 10);
    ctx.fill();
    const fillW = (mw * state.weight) / 100;
    if (fillW > 4) {
      const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(0.42, '#34d399');
      grad.addColorStop(0.68, '#fbbf24');
      grad.addColorStop(1, '#ef4444');
      ctx.fillStyle = grad;
      roundedRect(ctx, mx, my, fillW, 20, 10);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(drawX - 1.5, my - 4, 3, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(takeX - 1, my - 3, 2, 26);
    if (state.phase === 'charge') {
      text(`${Math.round(state.weight)}%`, mx + mw + 12, my + 10, 19, PALETTE.text, 'left', 800);
    }
    // Aurora Surge meter (right): sweeping charges it, full charge surges.
    const surge = state.surge || 0;
    text(state.surgeActive ? 'AURORA SURGE!' : 'AURORA SURGE — sweep to charge', 1216, 656, 12.5,
      state.surgeActive ? '#34ffb0' : PALETTE.muted, 'right', 800);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    roundedRect(ctx, 884, 668, 332, 18, 9);
    ctx.fill();
    if (surge > 1) {
      const sg = ctx.createLinearGradient(884, 0, 1216, 0);
      sg.addColorStop(0, '#0ea5e9');
      sg.addColorStop(0.6, '#34ffb0');
      sg.addColorStop(1, '#c084fc');
      ctx.fillStyle = sg;
      roundedRect(ctx, 884, 668, (332 * surge) / 100, 18, 9);
      ctx.fill();
    }
    ctx.strokeStyle = state.surgeActive ? '#34ffb0' : 'rgba(255,255,255,0.3)';
    ctx.lineWidth = state.surgeActive ? 2.5 : 1;
    roundedRect(ctx, 884, 668, 332, 18, 9);
    ctx.stroke();
    text('Mouse aim · Q/E spin · hold to sweep · G ghost · H help', 1216, 700, 12.5, PALETTE.muted, 'right', 600);
  }

  // The rival skip speaks: name plate and a line of dialogue.
  function drawSpeech(state) {
    if (!state.speech || !(state.speechTimer > 0)) return;
    if (state.mode === 'versus' || state.mode === 'challenge' || state.mode === 'puzzles') return;
    if (state.screen !== 'play' && state.screen !== 'paused') return;
    const opp = opponentForStage(state.cupStage || 0);
    panel(748, 134, 484, 58, 14);
    ctx.beginPath();
    ctx.arc(778, 163, 16, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.rival;
    ctx.fill();
    text(opp.name[0], 778, 164, 17, '#ffffff', 'center', 800);
    text(`${opp.name} · ${opp.epithet}`, 804, 150, 12.5, PALETTE.rival, 'left', 800);
    text(`“${state.speech}”`, 804, 174, 15, PALETTE.text, 'left', 600);
  }

  // A sweeper silhouette leaning over the brush, for the poster title.
  function drawSweeper(x, y, scale, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, -52); ctx.lineTo(16, -14); ctx.stroke(); // torso leaning in
    ctx.beginPath(); ctx.arc(4, -64, 11, 0, Math.PI * 2); ctx.fill(); // head
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(14, -30); ctx.lineTo(44, 6); ctx.stroke(); // arms to brush
    ctx.beginPath(); ctx.moveTo(16, -14); ctx.lineTo(-4, 26); ctx.stroke(); // legs
    ctx.beginPath(); ctx.moveTo(16, -14); ctx.lineTo(30, 24); ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(44, 6); ctx.lineTo(58, 30); ctx.stroke(); // broom shaft
    roundedRect(ctx, 48, 28, 26, 9, 4); ctx.fill(); // brush head
    ctx.restore();
  }

  function drawBanner(state) {
    if (!state.banner) return;
    // Left of frame, so the zoomed house and its stones stay in view.
    const w = 520;
    panel(84, 262, w, 122, 20);
    text(state.banner.title, 84 + w / 2, 306, 42, PALETTE.text, 'center', 800);
    text(state.banner.sub, 84 + w / 2, 350, 20, PALETTE.accent, 'center', 700);
  }

  function scoreTable(state, cx, top) {
    const colW = 54;
    const ends = state.ends || MATCH.ends;
    const x0 = cx - ((ends + 2) * colW) / 2;
    text('', x0, top, 15, PALETTE.muted, 'center');
    for (let i = 0; i < ends; i++) text(String(i + 1), x0 + (i + 1) * colW, top, 15, PALETTE.muted, 'center', 700);
    text('TOTAL', x0 + (ends + 1) * colW, top, 15, PALETTE.muted, 'center', 700);
    const rows = [
      [state.mode === 'versus' ? 'P1' : 'YOU', TEAM.player, PALETTE.player],
      [state.mode === 'versus' ? 'P2' : 'RIVAL', TEAM.rival, PALETTE.rival],
    ];
    rows.forEach(([label, team, color], row) => {
      const y = top + 34 + row * 34;
      text(label, x0, y, 16, color, 'center', 800);
      for (let i = 0; i < ends; i++) {
        const entry = state.endScores[i];
        text(entry ? String(entry[team]) : '·', x0 + (i + 1) * colW, y, 19, PALETTE.text, 'center', 700);
      }
      text(String(state.score[team]), x0 + (ends + 1) * colW, y, 21, PALETTE.text, 'center', 800);
    });
  }

  // ---- Title, result & help overlays ---------------------------------------
  function drawTitle(state, time) {
    // Poster title: aurora sky over the live rink, stones in the house,
    // the cup ladder and mode choice on a panel below.
    const sky = ctx.createLinearGradient(0, 0, 0, 330);
    sky.addColorStop(0, 'rgba(3,10,24,0.88)');
    sky.addColorStop(1, 'rgba(3,10,24,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, FIELD.width, 330);
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(time * 0.7 + i * 1.7) * 26;
      ctx.fillStyle = ['rgba(52,255,170,0.30)', 'rgba(56,189,248,0.24)', 'rgba(192,132,252,0.20)'][i];
      ctx.beginPath();
      ctx.moveTo(-40, 66 + i * 34 + sway * 0.3);
      ctx.bezierCurveTo(340, -26 + i * 30 + sway, 780, 118 + i * 26 - sway, 1320, 6 + i * 34);
      ctx.lineTo(1320, 58 + i * 34);
      ctx.bezierCurveTo(780, 168 + i * 26 - sway, 340, 26 + i * 30 + sway, -40, 118 + i * 34);
      ctx.closePath();
      ctx.fill();
    }
    text('NORTHLIGHT CURLING', FIELD.width / 2, 92, 64, PALETTE.text, 'center', 800);
    text('AURORA CUP · 12 HAMMER PUZZLES · 2-PLAYER — sweep to charge the aurora', FIELD.width / 2, 142, 25, '#34ffb0', 'center', 800);
    const career = state.career || { matches: 0, wins: 0, cups: 0 };
    const ach = (state.achievements || []).length;
    text(
      career.matches > 0
        ? `Career: ${career.wins}/${career.matches} wins · ${career.cups} cups · 🏅 ${ach}/9 achievements · D daily · A demo`
        : 'Real rules: guards, hammer, free-guard zone · D daily challenge · A AI demo · B contrast',
      FIELD.width / 2, 176, 17.5, PALETTE.muted, 'center', 600);
    drawSweeper(872, 452, 1.05, 'rgba(4,16,30,0.88)');
    drawSweeper(330, 438, 0.8, 'rgba(4,16,30,0.75)');
    panel(150, 448, 980, 258, 24);
    text('CHOOSE YOUR MATCH', 176, 458, 12, PALETTE.muted, 'left', 800);
    MODE_RECTS.forEach((rect, i) => {
      const selected = (state.mode || 'cup') === MODES[i].id;
      ctx.fillStyle = selected ? '#34ffb0' : 'rgba(255,255,255,0.08)';
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.fill();
      ctx.strokeStyle = selected ? '#ffffff' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = selected ? 2.5 : 1.2;
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.stroke();
      text(MODES[i].name, rect.x + rect.w / 2, rect.y + 20, 15,
        selected ? '#06281a' : PALETTE.text, 'center', 800);
      text(MODES[i].sub, rect.x + rect.w / 2, rect.y + 42, 10.5,
        selected ? '#0b4a30' : PALETTE.muted, 'center', 600);
    });
    // Context row: cup ladder, rival strength, or the mode's own note.
    if ((state.mode || 'cup') === 'cup') {
      OPPONENTS.forEach((opp, i) => {
        const x = 252 + i * 268;
        const current = (state.cupStage || 0) === i;
        ctx.fillStyle = current ? 'rgba(168,85,247,0.30)' : 'rgba(255,255,255,0.06)';
        roundedRect(ctx, x, 532, 248, 54, 12);
        ctx.fill();
        ctx.strokeStyle = current ? PALETTE.rival : 'rgba(255,255,255,0.2)';
        ctx.lineWidth = current ? 2.5 : 1;
        roundedRect(ctx, x, 532, 248, 54, 12);
        ctx.stroke();
        text(`${i + 1}. ${opp.name}`, x + 124, 551, 16, PALETTE.text, 'center', 800);
        text(`${opp.epithet} · ${DIFFICULTY[opp.difficulty].name}`, x + 124, 572, 12.5, PALETTE.muted, 'center', 600);
      });
    } else if (state.mode === 'exhibition' || state.mode === 'quick') {
      text('RIVAL STRENGTH', 252, 554, 12.5, PALETTE.muted, 'left', 800);
      DIFFICULTY_RECTS.forEach((rect, i) => {
        const selected = state.difficulty === i;
        ctx.fillStyle = selected ? PALETTE.accent : 'rgba(255,255,255,0.08)';
        roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
        ctx.fill();
        text(DIFFICULTY[i].name, rect.x + rect.w / 2, rect.y + rect.h / 2, 19,
          selected ? '#0b2239' : PALETTE.text, 'center', 800);
      });
    } else if (state.mode === 'puzzles') {
      const stars = (state.puzzleStars || []).reduce((sum, n) => sum + (n || 0), 0);
      text('🧩 Twelve preset ends, one hammer stone each: takeouts, freezes, blanks, steals.',
        FIELD.width / 2, 548, 16, PALETTE.text, 'center', 700);
      text(`Three stars a puzzle, hint line on H. Stars banked: ${stars} / ${PUZZLES.length * 3}`,
        FIELD.width / 2, 574, 14, PALETTE.muted, 'center', 600);
    } else if (state.mode === 'versus') {
      text('👥 Two humans, one sheet: Player 1 amber vs Player 2 violet, alternating stones, hammer rules apply.',
        FIELD.width / 2, 548, 16, PALETTE.text, 'center', 700);
      text('Pass the mouse after every stone — sweeping and Aurora Surge work for both sides.',
        FIELD.width / 2, 574, 14, PALETTE.muted, 'center', 600);
    } else {
      text('🎯 Six stones at the button: BUTTON 100 · 4-foot 60 · 8-foot 35 · 12-foot 20 · guard 5.',
        FIELD.width / 2, 548, 16, PALETTE.text, 'center', 700);
      text(`Stones stay in play — nudge your own closer, or knock a blocker aside. Best: ${state.challengeBest || 0}`,
        FIELD.width / 2, 574, 14, PALETTE.muted, 'center', 600);
    }
    // Skin pickers: rink on the left, stones on the right, swatches included.
    text('RINK SKIN', 196, 592, 11.5, PALETTE.muted, 'left', 800);
    ICE_SKIN_RECTS.forEach((rect, i) => {
      const selected = (state.iceSkin || 0) === i;
      ctx.fillStyle = selected ? 'rgba(125,211,252,0.28)' : 'rgba(255,255,255,0.06)';
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.accent : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = selected ? 2.5 : 1;
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
      ctx.stroke();
      ICE_SKINS[i].swatch.forEach((color, j) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(rect.x + 16 + j * 13, rect.y + 13, 5.5, 0, Math.PI * 2);
        ctx.fill();
      });
      text(ICE_SKINS[i].name, rect.x + rect.w / 2, rect.y + 30, 11, PALETTE.text, 'center', 700);
    });
    text('STONE SKIN', 712, 592, 11.5, PALETTE.muted, 'left', 800);
    STONE_SKIN_RECTS.forEach((rect, i) => {
      const selected = (state.stoneSkin || 0) === i;
      ctx.fillStyle = selected ? 'rgba(251,191,36,0.24)' : 'rgba(255,255,255,0.06)';
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.warn : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = selected ? 2.5 : 1;
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
      ctx.stroke();
      STONE_SKINS[i].swatch.forEach((color, j) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(rect.x + 22 + j * 16, rect.y + 13, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
      text(STONE_SKINS[i].name, rect.x + rect.w / 2, rect.y + 30, 11, PALETTE.text, 'center', 700);
    });
    // One footer line, clear of the skin buttons: controls + audio readout.
    const vol = state.muted ? 'muted' : `${Math.round((state.volume ?? 0.7) * 100)}%`;
    text(`Mouse aim · Q/E spin · hold to sweep & surge · T mode · C/V skins · H help · 🔊 volume ${vol} (M, +/-)`,
      FIELD.width / 2, 660, 13, PALETTE.muted, 'center', 600);
    const pulse = 0.75 + 0.25 * Math.sin(time * 3.2);
    ctx.globalAlpha = pulse;
    text('Click or press Enter to play', FIELD.width / 2, 692, 20, PALETTE.warn, 'center', 800);
    ctx.globalAlpha = 1;
  }

  function drawOver(state) {
    ctx.fillStyle = 'rgba(6,16,28,0.5)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    // Left of frame: the final house stays in view beside the result.
    panel(150, 150, 600, 420, 24);
    if (state.mode === 'puzzles') {
      const stars = (state.puzzleStars || []).reduce((sum, n) => sum + (n || 0), 0);
      text('🧩 Hammer Puzzles complete', 450, 216, 38, PALETTE.text, 'center', 800);
      text(`${stars} of ${PUZZLES.length * 3} stars`, 450, 266, 26, '#34ffb0', 'center', 800);
      text(
        stars >= 33 ? 'Aurora skip material.' : stars >= 24 ? 'Sharp hammer work.' : 'Every puzzle solved — now chase the third stars.',
        450, 304, 18, PALETTE.accent, 'center', 700);
      PUZZLES.forEach((puzzle, i) => {
        const x = 258 + (i % 6) * 78;
        const y = 356 + Math.floor(i / 6) * 64;
        const got = (state.puzzleStars || [])[i] || 0;
        text(`${'★'.repeat(got)}${'☆'.repeat(3 - got)}`, x, y, 17, got === 3 ? '#34ffb0' : PALETTE.warn, 'center', 800);
        text(`#${i + 1}`, x, y + 22, 11.5, PALETTE.muted, 'center', 600);
      });
      text('Press Enter or click for the title', 450, 516, 21, PALETTE.warn, 'center', 800);
      return;
    }
    if (state.mode === 'challenge') {
      const score = state.challengeScore || 0;
      const grade =
        score >= 420 ? 'Aurora marksman!' : score >= 300 ? 'Sharp shooting' : score >= 180 ? 'Finding the line' : 'The ice wins this round';
      text('🎯 Precision complete', 450, 216, 40, PALETTE.text, 'center', 800);
      text(`${score} points · ${grade}`, 450, 264, 24, '#34ffb0', 'center', 800);
      text(`Best: ${state.challengeBest || 0}`, 450, 302, 18, PALETTE.accent, 'center', 700);
      (state.challengeShots || []).forEach((points, i) => {
        const x = 300 + i * 60;
        ctx.beginPath();
        ctx.arc(x, 356, 22, 0, Math.PI * 2);
        ctx.fillStyle = points >= 60 ? 'rgba(52,255,176,0.3)' : points > 0 ? 'rgba(125,211,252,0.25)' : 'rgba(255,255,255,0.08)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        text(String(points), x, 356, 16, PALETTE.text, 'center', 800);
        text(`#${i + 1}`, x, 392, 12, PALETTE.muted, 'center', 600);
      });
      if (state.stats) text(statsLine(state.stats), 450, 448, 15.5, PALETTE.accent, 'center', 700);
      text('Press Enter or click to continue', 450, 516, 21, PALETTE.warn, 'center', 800);
      return;
    }
    const won = state.score[TEAM.player] > state.score[TEAM.rival];
    const tied = state.score[TEAM.player] === state.score[TEAM.rival];
    const headline =
      state.mode === 'versus'
        ? tied
          ? 'Honours even'
          : won
            ? '👥 Player 1 takes it!'
            : '👥 Player 2 takes it!'
        : tied
          ? 'Honours even'
          : won
            ? 'You take the match!'
            : 'The rival takes it';
    text(headline, 450, 216, 42, PALETTE.text, 'center', 800);
    text(
      state.mode === 'versus'
        ? `Player 1 ${state.score[TEAM.player]} — ${state.score[TEAM.rival]} Player 2 · local hotseat`
        : `${state.score[TEAM.player]} — ${state.score[TEAM.rival]}  ·  vs ${opponentForStage(state.cupStage || 0).name} (${DIFFICULTY[state.difficulty].name})`,
      450,
      262,
      21,
      PALETTE.accent,
      'center',
      700,
    );
    scoreTable(state, 450, 316);
    if (state.stats) text(statsLine(state.stats), 450, 448, 15.5, PALETTE.accent, 'center', 700);
    const outcome =
      state.mode === 'cup'
        ? state.cupOutcome === 'champion'
          ? '🏆 AURORA CUP CHAMPION — the lights are yours'
          : state.cupOutcome === 'advance'
            ? `Next: ${opponentForStage((state.cupStage || 0) + 1).name}, ${opponentForStage((state.cupStage || 0) + 1).epithet}`
            : 'The cup run ends here — the ladder resets'
        : state.mode === 'versus'
          ? 'Rematch? Swap the hammer and go again'
          : '';
    if (outcome) text(outcome, 450, 478, 18, '#34ffb0', 'center', 800);
    text(
      state.cupOutcome === 'advance' ? 'Press Enter for the next match' : 'Press Enter or click to continue',
      450, 516, 21, PALETTE.warn, 'center', 800);
  }

  // Ghost replay: the last stone's line, dashed, with a translucent stone
  // re-running it while you aim the next one (G toggles).
  function drawGhost(state, time) {
    if (!state.ghostOn || !state.ghost || state.ghost.points.length < 2) return;
    if (state.phase !== 'aim' && state.phase !== 'charge') return;
    const points = state.ghost.points;
    ctx.save();
    ctx.strokeStyle = 'rgba(226,246,255,0.4)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (const pt of points) ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.setLineDash([]);
    const idx = Math.floor((time * 26) % points.length);
    const pt = points[idx];
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, STONE.radius, 0, Math.PI * 2);
    ctx.fillStyle = state.ghost.team === TEAM.player ? PALETTE.player : PALETTE.rival;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    text('GHOST', points[points.length - 1].x, points[points.length - 1].y - 30, 11, 'rgba(226,246,255,0.75)', 'center', 800);
  }

  // Puzzle hint line: a solving shot's path in aurora green (H in puzzles).
  function drawHint(state) {
    if (!state.puzzleHint || !state.hintPath || state.hintPath.length < 2) return;
    ctx.save();
    for (let i = 1; i < state.hintPath.length; i++) {
      ctx.fillStyle = 'rgba(52,255,176,0.85)';
      ctx.beginPath();
      ctx.arc(state.hintPath[i].x, state.hintPath[i].y, 4.4, 0, Math.PI * 2);
      ctx.fill();
    }
    const end = state.hintPath[state.hintPath.length - 1];
    ctx.strokeStyle = '#34ffb0';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(end.x, end.y, STONE.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    text('HINT LINE', end.x - 70, end.y + 44, 12, '#34ffb0', 'center', 800);
  }

  function drawHelp(state) {
    if (!state.help) return;
    ctx.fillStyle = 'rgba(6,16,28,0.62)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    panel(290, 118, 700, 484, 24);
    text('HOW TO PLAY', FIELD.width / 2, 164, 34, PALETTE.text, 'center', 800);
    const lines = [
      ['Aim', 'Mouse (arrow keys fine-aim) — dotted line previews the shot'],
      ['Spin', 'Q / E or wheel — the stone curls late, aim off and bend it in'],
      ['Weight', 'Hold mouse / Space to charge, release to deliver'],
      ['Sweep', 'Hold while sliding: farther, straighter, charges Aurora Surge'],
      ['Surge', 'Full meter: friction drops, the line holds — steal the house'],
      ['Rules', 'Hammer, guards, hog line & free-guard zone all enforced'],
      ['Ice', 'Living ice changes each end: glass, frost, melt, championship'],
      ['Ghost', 'G replays your last stone as a ghost while you aim'],
      ['Puzzles', '12 hammer puzzles, ★★★ each — H shows a solving hint line'],
      ['Keys', 'T mode · C/V skins · P pause · R restart · M mute · +/- volume · H help'],
      ['Sound', 'Synthesised granite tick/clack/crash, ice rumble, aurora pad'],
      ['More', 'D daily challenge · A AI-vs-AI demo · B high-contrast stones'],
      ['Career', 'Wins, cups and 9 achievements persist on the title screen'],
    ];
    lines.forEach(([label, body], i) => {
      const y = 206 + i * 36;
      text(label.toUpperCase(), 348, y, 14, PALETTE.warn, 'left', 800);
      text(body, 470, y, 15.5, PALETTE.text, 'left', 600);
    });
    text('Click or press H to close', FIELD.width / 2, 576, 17, PALETTE.accent, 'center', 800);
  }

  // ---- Draw dispatch: world, then screen space ------------------------------
  function draw(state, time) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdropTop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Broadcast camera: snap on the first frame, ease after that.
    const target = cameraForState(state);
    if (!camera) camera = { ...target };
    const dt = lastTime === null ? 0 : Math.min(0.05, Math.max(0, time - lastTime));
    if (dt > 0) easeCamera(camera, target, dt);
    lastTime = time;
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // The world, clipped between the scoreboard and the control panel.
    ctx.save();
    ctx.beginPath();
    ctx.rect(28, 80, FIELD.width - 56, 528);
    ctx.clip();
    ctx.translate(FIELD.width / 2, SHEET.centerY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.cx, -camera.cy);
    // Impact shake: a few px of jitter that decays with state.shake.
    if (state.shake > 0.2) {
      ctx.translate(
        Math.sin(time * 91) * state.shake,
        Math.cos(time * 113) * state.shake * 0.7,
      );
    }
    stoneSkinIndex = state.stoneSkin || 0;
    contrastOn = Boolean(state.contrast);
    ctx.drawImage(rinkFor(state.iceSkin), 0, 0);

    // Brush trails under the stones.
    for (const s of state.stones) if (s.active) drawBrushTrail(s);
    drawGhost(state, time);
    drawHint(state);
    if (state.phase === 'aim' || state.phase === 'charge' || state.phase === 'aiAim') drawPreview(state);

    // The stone about to be delivered waits at the hack.
    if (state.phase === 'aim' || state.phase === 'charge' || state.phase === 'aiAim') {
      const team = state.phase === 'aiAim' ? TEAM.rival : (state.turnTeam ?? TEAM.player);
      drawStone(
        { id: 999, team, x: SHEET.deliveryX, y: SHEET.centerY, angle: state.spin * 0.7 },
        time,
        false,
      );
    }

    const shot = state.stones.filter((s) => inHouse(s)).sort((a, b) => {
      const da = Math.hypot(a.x - HOUSE.x, a.y - HOUSE.y);
      const db = Math.hypot(b.x - HOUSE.x, b.y - HOUSE.y);
      return da - db;
    })[0];
    const ordered = [...state.stones].filter((s) => s.active).sort((a, b) => a.y - b.y);
    for (const s of ordered) drawStone(s, time, s === shot);

    if (state.sweeping && state.sweepStone) drawBroom(state.sweepStone, time);

    // Particles: ice spray, impact shockwave rings, celebration confetti.
    for (const p of state.particles) {
      const fade = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'ring') {
        ctx.globalAlpha = fade * 0.75;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'confetti') {
        ctx.globalAlpha = Math.min(1, fade * 1.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.x + p.y) * 0.05);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        ctx.restore();
      } else {
        ctx.globalAlpha = fade * 0.85;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Floating call-outs (TAKEOUT!, AURORA SURGE!, +100 BUTTON!).
    for (const popup of state.fxPopups || []) {
      const fade = Math.max(0, popup.life / popup.maxLife);
      ctx.globalAlpha = Math.min(1, fade * 1.8);
      ctx.font = `800 30px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(4,14,26,0.85)';
      ctx.strokeText(popup.text, popup.x, popup.y);
      ctx.fillStyle = popup.color;
      ctx.fillText(popup.text, popup.x, popup.y);
    }
    ctx.globalAlpha = 1;
    drawShotRockTag(shot);
    ctx.restore();

    // Screen space from here: scoreboard, chips, controls, overlays.
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    if (state.screen !== 'title') {
      drawHud(state);
      drawCallChips(state);
      drawSpeech(state);
      drawBottom(state);
      drawBanner(state);
    }
    if (state.screen === 'play' && (state.phase === 'aim' || state.phase === 'charge')) {
      // Touch cluster: spin, hint, pause — no keyboard needed.
      for (const b of TOUCH_BUTTONS) {
        ctx.fillStyle = 'rgba(10,30,52,0.72)';
        roundedRect(ctx, b.x, b.y, b.w, b.h, 10);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.2;
        roundedRect(ctx, b.x, b.y, b.w, b.h, 10);
        ctx.stroke();
        text(b.label, b.x + b.w / 2, b.y + b.h / 2, 18, PALETTE.text, 'center', 800);
      }
    }
    if (state.screen === 'title') drawTitle(state, time);
    else if (state.screen === 'over') drawOver(state);
    drawHelp(state);
    if (state.screen === 'paused') {
      ctx.fillStyle = 'rgba(6,16,28,0.5)';
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      panel(440, 280, 400, 160, 20);
      text('Paused', FIELD.width / 2, 336, 40, PALETTE.text, 'center', 800);
      text('Press P to resume · R to restart', FIELD.width / 2, 386, 18, PALETTE.muted, 'center', 600);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, toField, resize };
}
