// Stone physics and end scoring, with no drawing and no browser in it, so the
// same code drives the live game, the aim preview, the AI's shot search and the
// screenshot scenes. A stone slides with ice friction, curls sideways as it
// slows (more curl late, as on real ice), and trades momentum in elastic
// collisions. Sweeping the moving stone cuts its friction and its curl.
import { HOUSE, SHEET, SHOT, STONE, SURGE, SWEEP } from './config.js';

let nextId = 1;

// Living ice (config ICE_CONDITIONS): one friction scale for the whole
// sheet, set per end by main.js. Live play, the aim preview, the AI's
// planner and simulations all step through here, so they can never
// disagree about how fast tonight's ice is.
let iceFrictionScale = 1;

export function setIceFriction(scale) {
  iceFrictionScale = scale > 0 ? scale : 1;
}

export function iceFriction() {
  return iceFrictionScale;
}

export function createStone(team, x, y) {
  return {
    id: nextId++,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    spin: 0, // -1..1; positive curls to the right of travel
    angle: 0, // handle rotation, for drawing
    active: true, // false once removed from play
    moving: false,
    touched: false, // has made contact this shot (hog-line rule)
    delivered: false, // has been thrown this end
    trail: [], // recent positions while sweeping, for the brush trail
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s, trail: [] }));
}

export function weightToSpeed(weight) {
  return SHOT.minSpeed + (SHOT.maxSpeed - SHOT.minSpeed) * (weight / 100);
}

export function speedToWeight(speed) {
  return ((speed - SHOT.minSpeed) / (SHOT.maxSpeed - SHOT.minSpeed)) * 100;
}

/** Release speed that stops after travelling `distance` px, unswept. */
export function speedForDistance(distance) {
  // Living ice: the planner, preview and rival all price the same sheet.
  return Math.sqrt(2 * STONE.friction * iceFrictionScale * Math.max(0, distance));
}

export function stoneSpeed(s) {
  return Math.hypot(s.vx, s.vy);
}

export function anyMoving(stones) {
  return stones.some((s) => s.active && s.moving);
}

/**
 * Advance every stone one fixed step. `swept` is the stone being swept (or
 * null). Collision impacts are pushed to `events` as {type:'hit', power} so
 * the caller can play sound; pass null in simulations.
 */
export function stepStones(stones, dt, swept, events) {
  for (const s of stones) {
    if (!s.active || !s.moving) continue;
    const speed = stoneSpeed(s);
    if (speed <= STONE.stopSpeed) {
      s.vx = 0;
      s.vy = 0;
      s.moving = false;
      continue;
    }
    const ux = s.vx / speed;
    const uy = s.vy / speed;
    const sweeping = s === swept;
    // Aurora Surge: a fully charged sweep drops friction far below ordinary
    // sweeping and holds the line almost straight (see config SURGE).
    const surging = sweeping && s.surge;
    // Friction opposes travel.
    const friction =
      STONE.friction *
      iceFrictionScale *
      (surging ? SURGE.frictionScale : sweeping ? SWEEP.frictionScale : 1);
    let ax = -ux * friction;
    let ay = -uy * friction;
    // Curl: sideways acceleration to the right of travel for positive spin,
    // growing as the stone slows — the bend comes late, like real ice.
    const late = Math.min(1, Math.max(0, 1 - speed / 380));
    const curl = s.spin * STONE.curl * (0.3 + 0.7 * late) * (surging ? SURGE.curlScale : sweeping ? SWEEP.curlScale : 1);
    ax += -uy * curl;
    ay += ux * curl;
    s.vx += ax * dt;
    s.vy += ay * dt;
    // Friction must not reverse the stone.
    if (s.vx * ux + s.vy * uy <= 0) {
      s.vx = 0;
      s.vy = 0;
      s.moving = false;
      continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.angle += s.spin * dt * 1.6;
  }
  resolveCollisions(stones, events);
  removeOutOfPlay(stones);
}

function resolveCollisions(stones, events) {
  const r = STONE.radius;
  const minDist = r * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (!a.active) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (!b.active) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist || distSq === 0) continue;
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const ny = dy / dist;
      // Separate the overlap so stones never sit inside each other.
      const push = (minDist - dist) / 2 + 0.01;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      // Equal masses: exchange the normal velocity components, scaled by
      // restitution. Tangential velocity is mostly kept (a little rub-off).
      const van = a.vx * nx + a.vy * ny;
      const vbn = b.vx * nx + b.vy * ny;
      const closing = van - vbn;
      if (closing <= 0) continue;
      const impulse = ((1 + STONE.restitution) / 2) * closing;
      a.vx -= impulse * nx;
      a.vy -= impulse * ny;
      b.vx += impulse * nx;
      b.vy += impulse * ny;
      // A glancing hit passes on a whisper of spin.
      const tangent = (a.vx * -ny + a.vy * nx) * 0.02;
      b.spin = clamp(b.spin + tangent * 0.01, -1, 1);
      a.touched = true;
      b.touched = true;
      a.moving = stoneSpeed(a) > STONE.stopSpeed;
      b.moving = stoneSpeed(b) > STONE.stopSpeed;
      if (events) events.push({ type: 'hit', power: Math.min(1, closing / 420), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
  }
}

function removeOutOfPlay(stones) {
  const r = STONE.radius;
  for (const s of stones) {
    if (!s.active) continue;
    const pastBack = s.x - r > SHEET.backX;
    const offSide = s.y + r < SHEET.top || s.y - r > SHEET.bottom;
    const offBack = s.x + r < SHEET.left;
    if (pastBack || offSide || offBack) {
      s.active = false;
      s.moving = false;
      s.vx = 0;
      s.vy = 0;
    }
  }
}

/**
 * After a shot comes to rest: a delivered stone that stopped short of the hog
 * line without touching anything is taken off, as in the real game.
 */
export function applyHogRule(stones, deliveredStone) {
  if (
    deliveredStone &&
    deliveredStone.active &&
    !deliveredStone.touched &&
    deliveredStone.x + STONE.radius < SHEET.hogX
  ) {
    deliveredStone.active = false;
    return true;
  }
  return false;
}

export function distanceToButton(s) {
  return Math.hypot(s.x - HOUSE.x, s.y - HOUSE.y);
}

/** A stone counts if any part of it touches the outer ring. */
export function inHouse(s) {
  return s.active && distanceToButton(s) <= HOUSE.rings[0] + STONE.radius;
}

/**
 * Score an end the curling way: the team with the stone closest to the button
 * scores one for each of its stones closer than the opponent's best.
 * Returns { team, points } with team -1 for a blank end.
 */
export function scoreEnd(stones) {
  const counting = stones.filter(inHouse).sort((a, b) => distanceToButton(a) - distanceToButton(b));
  if (counting.length === 0) return { team: -1, points: 0, counting };
  const team = counting[0].team;
  let points = 0;
  for (const s of counting) {
    if (s.team !== team) break;
    points++;
  }
  return { team, points, counting };
}

/** The stone currently sitting shot rock (closest to the button), or null. */
export function shotRock(stones) {
  let best = null;
  let bestDist = Infinity;
  for (const s of stones) {
    if (!inHouse(s)) continue;
    const d = distanceToButton(s);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

/**
 * The free guard zone, as in the real game: for the first four deliveries of
 * an end, an opponent stone sitting between the hog line and the tee line,
 * outside the house, cannot be removed from play. Knock one out anyway and
 * it is replaced where it sat and the delivered stone is taken off. This is
 * what lets guards and the stones behind them build up instead of every end
 * collapsing into takeout trades.
 */
export function freeGuardStones(stones, team) {
  return stones.filter(
    (s) => s.active && s.team !== team && s.x > SHEET.hogX && s.x < SHEET.teeX && !inHouse(s),
  );
}

export function applyFreeGuardRule(stones, deliveredStone, snapshot) {
  if (!snapshot) return false;
  let violated = false;
  for (const snap of snapshot) {
    const s = stones.find((o) => o.id === snap.id);
    if (s && !s.active) {
      s.active = true;
      s.x = snap.x;
      s.y = snap.y;
      s.vx = 0;
      s.vy = 0;
      s.moving = false;
      violated = true;
    }
  }
  if (violated && deliveredStone) {
    deliveredStone.active = false;
    deliveredStone.moving = false;
  }
  return violated;
}

/**
 * Simulate one delivery on a clone of `stones` and return the resting layout.
 * `shot` is { angle, weight, spin } (angle from straight down the sheet).
 * With `collectPath`, also returns the delivered stone's path points.
 * Sweeping is not simulated: previews and AI plans are for the unswept line,
 * and sweeping is the player's (and AI's) live correction.
 */
export function simulateShot(stones, team, shot, collectPath) {
  const deliveriesBefore = stones.filter((s) => s.delivered).length;
  const guardSnapshot =
    deliveriesBefore < 4
      ? freeGuardStones(stones, team).map((s) => ({ id: s.id, x: s.x, y: s.y }))
      : null;
  const sim = cloneStones(stones);
  const stone = createStone(team, SHEET.deliveryX, SHEET.centerY);
  stone.delivered = true;
  const speed = weightToSpeed(shot.weight);
  stone.vx = Math.cos(shot.angle) * speed;
  stone.vy = Math.sin(shot.angle) * speed;
  stone.spin = shot.spin;
  stone.moving = true;
  sim.push(stone);
  const path = collectPath ? [{ x: stone.x, y: stone.y }] : null;
  const dt = 1 / 120;
  let t = 0;
  while (anyMoving(sim) && t < 30) {
    stepStones(sim, dt, null, null);
    t += dt;
    if (collectPath && Math.round(t / dt) % 6 === 0) path.push({ x: stone.x, y: stone.y });
  }
  applyFreeGuardRule(sim, stone, guardSnapshot);
  applyHogRule(sim, stone);
  return { stones: sim, delivered: stone, path };
}

export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
