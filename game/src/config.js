// Northlight Curling — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size. The sheet runs left to
// right: hack and delivery on the left, the house on the right.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds (120 Hz: a takeout stone moves ~5px a step). */
export const STEP = 1 / 120;

export const SHEET = {
  left: 54,
  right: 1226,
  top: 96,
  bottom: 592,
  centerY: 344,
  /** Where a stone is released. */
  deliveryX: 168,
  /** Far hog line: a stone that stops short of it (untouched) is removed. */
  hogX: 782,
  /** Back line: a stone fully past it is removed. */
  backX: 1172,
  teeX: 1032,
};

export const HOUSE = {
  x: SHEET.teeX,
  y: SHEET.centerY,
  /** Ring radii, outside in: 12-foot, 8-foot, 4-foot, button. */
  rings: [134, 90, 46, 17],
};

export const STONE = {
  radius: 19,
  /** Ice friction, px/s^2. A draw to the button needs ~sqrt(2*a*864) ≈ 348 px/s. */
  friction: 70,
  /** Below this speed a stone is at rest. */
  stopSpeed: 7,
  restitution: 0.88, // a firmer hit rolls through more; clean peel-and-stay is harder
  /** Lateral (curl) acceleration at full spin, px/s^2, before the slowdown boost. */
  curl: 13,
};

export const SHOT = {
  /** Release speed at 0% and 100% on the weight meter, px/s. */
  minSpeed: 150,
  maxSpeed: 650,
  /** Weight (%) that draws to the button with no sweeping: the meter's DRAW mark. */
  drawWeight: 40,
  /** Meter fill rate, %/s at full weight; main.js eases it slower at draw
   *  weight, where a few percent is the whole shot (it ping-pongs at ends). */
  chargeRate: 36,
  maxAim: 0.21, // radians either side of straight down the sheet
};

/** Sweeping: less friction (the stone runs farther) and less curl (it holds its line). */
export const SWEEP = { frictionScale: 0.8, curlScale: 0.35 };

export const MATCH = {
  ends: 4,
  stonesPerEnd: 5, // per team; teams alternate, the hammer team throws last
};

export const TEAM = { player: 0, rival: 1 };

export const DIFFICULTY = [
  { name: 'Club', aimSigma: 0.011, weightSigma: 0.045, plan: 0.55 },
  { name: 'Pro', aimSigma: 0.006, weightSigma: 0.028, plan: 0.8 },
  { name: 'Elite', aimSigma: 0.0032, weightSigma: 0.016, plan: 1 },
];

export const PALETTE = {
  backdropTop: '#050d1d',
  backdropBottom: '#0d2138',
  board: '#142a42',
  boardEdge: '#274b6e',
  // Night ice: deep blue, so the aurora reflections, warm lantern light and
  // bright stone caps carry the scene instead of a pale empty sheet.
  iceTop: '#3d6f9e',
  iceMid: '#2c5684',
  iceBottom: '#1e4066',
  iceLine: 'rgba(210,235,255,0.5)',
  hogLine: '#ff4757',
  ringOuter: '#1d6fe0',
  ringMid: '#f2f7fc',
  ringInner: '#e8263f',
  button: '#f2f7fc',
  graniteTop: '#c3cedb',
  graniteMid: '#7d8b9c',
  graniteLow: '#3d4756',
  player: '#ffb020',
  playerDark: '#b45309',
  rival: '#a855f7',
  rivalDark: '#6d28d9',
  panel: 'rgba(13,27,43,0.92)',
  panelEdge: 'rgba(140,190,230,0.35)',
  text: '#eef5fb',
  muted: '#9db8cc',
  accent: '#7dd3fc',
  good: '#34d399',
  warn: '#fbbf24',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const BEST_KEY = 'northlight-curling.best';

/** Public entry title: one-line mechanism hook plus depth signals. */
export const GAME_TITLE =
  'Northlight Curling — Aurora Cup: sweep to charge the aurora and steal the house · 3-skip championship · 4 ends';

/**
 * Aurora Surge, the signature mechanic: sweeping charges the aurora meter;
 * at full charge the stone surges — friction drops hard and the line holds
 * almost straight while the meter drains. Sweep early to bank charge, then
 * ride the surge through the house.
 */
export const SURGE = {
  chargeRate: 26, // meter points per second of sweeping
  drainRate: 42, // meter points per second while surging
  frictionScale: 0.62, // vs SWEEP.frictionScale while merely sweeping
  curlScale: 0.12,
};
