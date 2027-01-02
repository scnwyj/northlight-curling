// The rival skip. It does not throw at random: it names a handful of real
// curling shots — draw to the button, draw behind cover, guard its counting
// stone, take out the opponent's shot rock, hit and roll — simulates each one
// with the game's own physics, scores the layout each would leave, and plays
// the best with a human-sized error. Difficulty is how big that error is and
// how often it settles for a simpler plan.
import { HOUSE, SHEET, STONE, TEAM } from './config.js';
import {
  clamp,
  distanceToButton,
  inHouse,
  scoreEnd,
  shotRock,
  iceFriction,
  simulateShot,
  speedForDistance,
  speedToWeight,
} from './physics.js';
import { gaussian } from './random.js';

/**
 * How good a resting layout is for `team`: the score it would take now, plus
 * positional value — stones close to the button, guards in front of them, and
 * a penalty for leaving the opponent shot rock.
 */
export function evaluateLayout(stones, team) {
  const result = scoreEnd(stones);
  let value = 0;
  // Points now matter, but not so much that removing one stone always beats
  // building a position that scores two later.
  if (result.team === team) value += result.points * 8;
  else if (result.team !== -1) value -= result.points * 8;
  for (const s of stones) {
    if (!s.active) continue;
    const d = distanceToButton(s);
    const mine = s.team === team;
    if (inHouse(s)) {
      // Closer is better, steeply near the button.
      const worth = 5.0 * Math.exp(-d / 70) + 0.7; // every stone in the house is a threat
      value += mine ? worth : -worth;
    } else if (s.x > SHEET.hogX && s.x < HOUSE.x - 40 && Math.abs(s.y - SHEET.centerY) < 120) {
      // A guard: worth something if it covers a counting stone behind it.
      const covers = stones.some(
        (o) => o.active && o.team === s.team && inHouse(o) && Math.abs(o.y - s.y) < 40 && o.x > s.x,
      );
      value += (mine ? 1 : -1) * (covers ? 2.4 : 0.9);
    }
  }
  return value;
}

/** Aim a draw at a target point: angle and weight that stop the stone there, allowing for curl. */
function drawShot(targetX, targetY, spin) {
  // Curl bends the stone sideways by roughly 46px at full spin on a draw;
  // aim off by that much so the bend brings it back to the target.
  const curlDrift = spin * 46;
  const aimY = targetY - curlDrift;
  const dx = targetX - SHEET.deliveryX;
  const dy = aimY - SHEET.centerY;
  const angle = Math.atan2(dy, dx);
  const distance = Math.hypot(dx, dy);
  return { angle, weight: speedToWeight(speedForDistance(distance)), spin, kind: 'draw' };
}

/** Aim a takeout at a stone: firmer weight, aimed to remove it and stay near the house. */
function takeoutShot(target, spin, firmness) {
  const curlDrift = spin * 26; // less bend at takeout speed
  const aimY = target.y - curlDrift;
  const dx = target.x - SHEET.deliveryX;
  const dy = aimY - SHEET.centerY;
  const angle = Math.atan2(dy, dx);
  const distance = Math.hypot(dx, dy);
  const speed = speedForDistance(distance) * firmness;
  return { angle, weight: speedToWeight(speed), spin, kind: 'takeout' };
}

function candidateShots(stones, team, stonesLeft, hasHammer) {
  const foe = team === TEAM.player ? TEAM.rival : TEAM.player;
  const candidates = [];
  const foeBest = shotRock(stones);
  const foeCounting = foeBest && foeBest.team === foe;
  const myBest = stones
    .filter((s) => s.team === team && inHouse(s))
    .sort((a, b) => distanceToButton(a) - distanceToButton(b))[0];

  // Draws: to the button, and to either side of it (behind cover / for two).
  for (const spin of [-0.8, 0.8]) {
    candidates.push(drawShot(HOUSE.x, HOUSE.y, spin));
    candidates.push(drawShot(HOUSE.x - 26, HOUSE.y - 52, spin));
    candidates.push(drawShot(HOUSE.x - 26, HOUSE.y + 52, spin));
    candidates.push(drawShot(HOUSE.x + 34, HOUSE.y, spin)); // deep, behind the tee
    candidates.push(drawShot(HOUSE.x - 8, HOUSE.y - 74, spin)); // side stones, for two
    candidates.push(drawShot(HOUSE.x - 8, HOUSE.y + 74, spin));
  }
  // Freeze onto the opponent's shot rock.
  if (foeCounting) {
    for (const spin of [-0.7, 0.7]) {
      candidates.push(drawShot(foeBest.x - STONE.radius * 2 + 4, foeBest.y, spin));
    }
    // Takeouts at three firmnesses: peel it out, hit and stay, hit and roll.
    for (const spin of [-0.5, 0.5]) {
      for (const firmness of [1.22, 1.38, 1.58]) {
        candidates.push(takeoutShot(foeBest, spin, firmness));
      }
    }
    // Take out the second counting stone too, when there is one.
    const foeSecond = stones
      .filter((s) => s.team === foe && inHouse(s) && s !== foeBest)
      .sort((a, b) => distanceToButton(a) - distanceToButton(b))[0];
    if (foeSecond) candidates.push(takeoutShot(foeSecond, 0.5, 1.4));
  }
  // Draw in behind my own guard, where a takeout cannot reach cleanly.
  const myGuard = stones.find(
    (s) => s.active && s.team === team && s.x > SHEET.hogX && s.x < HOUSE.x - 60 && !inHouse(s),
  );
  if (myGuard) {
    for (const spin of [-0.8, 0.8]) candidates.push(drawShot(myGuard.x + 185, myGuard.y, spin));
  }
  // Guard in front of my counting stone, or a centre guard early in the end.
  if (myBest) {
    for (const spin of [-0.6, 0.6]) {
      candidates.push({ ...drawShot(myBest.x - 150, myBest.y, spin), kind: 'guard' });
    }
  } else if (stonesLeft >= 2) {
    candidates.push({ ...drawShot(SHEET.hogX + 70, SHEET.centerY, 0.6), kind: 'guard' });
  }
  // With hammer and the last stone, a draw for the win is already covered;
  // without it, late in the end, prefer removing over drawing into trouble.
  if (!hasHammer && stonesLeft === 1 && foeCounting) {
    candidates.push(takeoutShot(foeBest, -0.4, 1.45));
  }
  return candidates;
}

/**
 * Choose the rival's shot. `difficulty` is a DIFFICULTY entry; `random` the
 * seeded source. Returns { angle, weight, spin, kind, label }.
 */
export function chooseShot(stones, team, context, difficulty, random) {
  const { stonesLeft, hasHammer, scoreDiff = 0, end = 1, ends = 4 } = context;
  const candidates = candidateShots(stones, team, stonesLeft, hasHammer);
  const scored = candidates.map((shot) => {
    const { stones: after } = simulateShot(stones, team, shot, false);
    let value = evaluateLayout(after, team);
    // A stone thrown away (removed, or stopping in no-man's land) is a small
    // extra sin; a takeout that also stays in the house is a small virtue.
    const thrown = after[after.length - 1];
    if (!thrown.active) value -= shot.kind === 'takeout' ? 1.8 : 0.6;
    else if (shot.kind === 'takeout' && inHouse(thrown)) value += 0.2;
    // Build before you clear: draws and guards keep stones in play, and the
    // team without the hammer opens with a centre guard, as real skips do —
    // the free guard zone protects it while the end takes shape.
    const deliveredCount = stones.filter((o) => o.delivered).length;
    if (shot.kind === 'draw' || shot.kind === 'guard') value += 0.5;
    if (shot.kind === 'guard' && deliveredCount < 4) value += 4.2;
    if (shot.kind === 'guard' && !hasHammer && deliveredCount < 2) value += 9;
    if (shot.kind === 'takeout' && deliveredCount < 4) value -= 2.0;
    // Score awareness: the last end is played for the match, not the layout.
    // Tied with hammer, a blank keeps the hammer for the extra end; trailing
    // late, only multi-point layouts are worth building; leading late,
    // clearing the house protects the lead.
    const lastEnd = end >= ends;
    const result = scoreEnd(after);
    if (lastEnd && scoreDiff === 0 && hasHammer && result.team === -1) value += 3.5;
    if (lastEnd && scoreDiff < 0 && result.team === team) value += result.points * 2.5;
    if (lastEnd && scoreDiff > 0 && shot.kind === 'takeout') value += 2.0;
    if (!lastEnd && scoreDiff <= -2 && shot.kind === 'draw') value += 0.8; // chase two
    return { shot, value };
  });
  scored.sort((a, b) => b.value - a.value);
  // Weaker skips sometimes settle for a lesser plan instead of the best one.
  let pick = scored[0];
  if (random() > difficulty.plan && scored.length > 3) {
    pick = scored[1 + Math.floor(random() * Math.min(4, scored.length - 1))];
  }
  const shot = { ...pick.shot };
  // Human error on the delivery itself.
  shot.angle += gaussian(random) * difficulty.aimSigma;
  shot.weight = clamp(shot.weight * (1 + gaussian(random) * difficulty.weightSigma), 4, 100);
  shot.label =
    shot.kind === 'takeout'
      ? 'Rival plays the takeout'
      : shot.kind === 'guard'
        ? 'Rival puts up a guard'
        : 'Rival draws toward the house';
  return shot;
}

/**
 * Should the rival sweep its own stone right now? Sweep a draw that is dying
 * short of the house; never sweep a takeout (it needs no help arriving).
 */
export function rivalShouldSweep(stone, shotKind) {
  if (!stone.moving || shotKind === 'takeout') return false;
  const speed = Math.hypot(stone.vx, stone.vy);
  // Rough stopping point if left alone.
  const runOut = (speed * speed) / (2 * STONE.friction * iceFriction()); // living ice priced in
  const stopX = stone.x + runOut;
  return stone.x > SHEET.hogX - 260 && stopX < HOUSE.x - 30 && speed > 40;
}
