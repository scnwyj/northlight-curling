// Broadcast camera: the wide sheet for aiming, then a push-in that follows
// the delivered stone and settles on the house, so the fight for the button
// fills the frame the way a televised end does. The renderer eases between
// these framings; the HUD always stays in screen space, unzoomed.
import { FIELD, HOUSE, SHEET } from './config.js';

const WIDE = { cx: FIELD.width / 2, cy: SHEET.centerY, zoom: 1 };
const HOUSE_CLOSE = { cx: 888, cy: SHEET.centerY, zoom: 1.62 };

function smoothstep(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Framing while a stone slides: track it, leaning toward the house. */
export function followStoneCamera(stone) {
  if (!stone) return HOUSE_CLOSE;
  const push = smoothstep((stone.x - 470) / 380);
  return {
    cx: Math.min(888, Math.max(FIELD.width / 2, 0.52 * stone.x + 0.48 * HOUSE.x)),
    cy: SHEET.centerY + (stone.y - SHEET.centerY) * 0.25 * push,
    zoom: 1 + 0.62 * push,
  };
}

/** Framing for scoring and the result: the house and its stones, large. */
export function houseCloseCamera() {
  return HOUSE_CLOSE;
}

/** The framing the game wants for this state, before easing. */
export function cameraForState(state) {
  if (state.screen === 'over') return { cx: 905, cy: SHEET.centerY, zoom: 1.34 };
  if (state.screen === 'title') return WIDE;
  if (state.phase === 'slide' || state.phase === 'aiSlide') {
    return followStoneCamera(state.sweepStone);
  }
  if (state.phase === 'between' || state.phase === 'endBanner') return HOUSE_CLOSE;
  return WIDE;
}

/** Ease the live camera toward its target; dt in seconds. */
export function easeCamera(camera, target, dt) {
  const k = 1 - Math.exp(-dt * 3.4);
  camera.cx += (target.cx - camera.cx) * k;
  camera.cy += (target.cy - camera.cy) * k;
  camera.zoom += (target.zoom - camera.zoom) * k;
  return camera;
}
