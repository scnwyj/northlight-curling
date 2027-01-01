// Hammer Puzzles: twelve preset end situations, one stone in your hand,
// a named objective and a three-star verdict. Each puzzle is a real layout
// on the real sheet — guards to draw behind, shot rocks to remove, a freeze
// to lay, an end to blank — and every hint line was found by searching the
// game's own physics, so the hint (press H) is a shot that truly solves it.
// Pure data and judgement: main.js runs the mode, render.js draws it.
import { HOUSE, SHEET, TEAM } from './config.js';
import { createStone, distanceToButton, inHouse, scoreEnd, shotRock } from './physics.js';

// Preset stones are [team, dx, dy] from the button. `goal` names the
// objective evaluatePuzzle checks; `hint` is a solving {angle, weight, spin}.
export const PUZZLES = [
  {
    name: 'First Hammer',
    objective: 'Take out the shot rock and stay in the house',
    goal: 'takeoutStay',
    stones: [[TEAM.rival, 10, 0], [TEAM.rival, 96, 74], [TEAM.player, 78, -66]],
    hint: { angle: 0, weight: 40, spin: 0 },
  },
  {
    name: 'Draw the Button',
    objective: 'Draw closer to the button than the rival stone',
    goal: 'shotRock',
    stones: [[TEAM.rival, 70, -42], [TEAM.rival, -118, 58]],
    hint: { angle: 0, weight: 38, spin: 0 },
  },
  {
    name: 'Behind the Guard',
    objective: 'Curl in behind your guard and take shot rock',
    goal: 'shotBehindGuard',
    stones: [[TEAM.player, -188, -6], [TEAM.rival, 52, 34], [TEAM.rival, 104, -58]],
    hint: { angle: 0.05, weight: 42, spin: 0 },
  },
  {
    name: 'Lay the Freeze',
    objective: 'Freeze tight against the rival stone, in the house',
    goal: 'freeze',
    stones: [[TEAM.rival, -34, 58], [TEAM.rival, 88, -70], [TEAM.player, -150, -84]],
    hint: { angle: 0.02, weight: 38, spin: 0 },
  },
  {
    name: 'Score Two',
    objective: 'Remove the shot rock so your stones count two',
    goal: 'score2',
    stones: [[TEAM.rival, 8, -4], [TEAM.player, 54, -50], [TEAM.player, 66, 58], [TEAM.rival, 112, 30]],
    hint: { angle: 0, weight: 43, spin: 0 },
  },
  {
    name: 'Guard the House',
    objective: 'Lay a centre guard in front of the house',
    goal: 'guard',
    stones: [[TEAM.rival, 42, 6], [TEAM.player, 78, 48]],
    hint: { angle: 0, weight: 29, spin: 0 },
  },
  {
    name: 'Hit and Roll',
    objective: 'Hit the rival stone out and roll to shot rock',
    goal: 'hitRoll',
    stones: [[TEAM.rival, -24, -62], [TEAM.rival, 30, 44], [TEAM.player, 92, -20]],
    hint: { angle: -0.04, weight: 57, spin: 0 },
  },
  {
    name: 'Blank the End',
    objective: 'Clear every rival stone out of the house',
    goal: 'blank',
    stones: [[TEAM.rival, 22, 18], [TEAM.rival, -52, -66]],
    hint: { angle: -0.04, weight: 66, spin: 0 },
  },
  {
    name: 'Round the Corner Guard',
    objective: 'Bend around the corner guard and take shot rock',
    goal: 'shotRock',
    stones: [[TEAM.rival, -172, -34], [TEAM.rival, 58, -30], [TEAM.player, 100, 66]],
    hint: { angle: 0.005, weight: 40, spin: 0 },
  },
  {
    name: 'Steal Two',
    objective: 'Steal two: finish counting at least two stones',
    goal: 'score2',
    stones: [[TEAM.rival, 28, -16], [TEAM.player, 50, 42], [TEAM.player, 74, -64], [TEAM.rival, -140, 20]],
    hint: { angle: -0.025, weight: 43, spin: 0 },
  },
  {
    name: 'Protect Shot Rock',
    objective: 'You sit shot rock — guard it, centre line',
    goal: 'guardShot',
    stones: [[TEAM.player, 24, 26], [TEAM.rival, 64, -44], [TEAM.rival, -150, 88]],
    hint: { angle: 0, weight: 29, spin: 0 },
  },
  {
    name: "Champion's Hammer",
    objective: 'Last stone of the final: count two, guard standing',
    goal: 'champion',
    stones: [
      [TEAM.player, -186, -68],
      [TEAM.rival, 12, 2],
      [TEAM.rival, 96, -72],
      [TEAM.player, 62, 50],
    ],
    hint: { angle: 0, weight: 42, spin: 0 },
  },
];

/** Build a puzzle's preset layout as live stones (marked preset). */
export function puzzleStones(puzzle) {
  return puzzle.stones.map(([team, dx, dy]) => {
    const stone = createStone(team, HOUSE.x + dx, HOUSE.y + dy);
    stone.delivered = true;
    stone.preset = true;
    return stone;
  });
}

function guardStanding(stones) {
  return stones.some(
    (s) => s.preset && s.team === TEAM.player && s.active && s.x > SHEET.hogX && s.x < HOUSE.x - 60 && !inHouse(s),
  );
}

function rivalCounting(stones) {
  return stones.filter((s) => s.team === TEAM.rival && inHouse(s));
}

/**
 * Judge a settled puzzle stone. Returns { solved, stars, detail } — one
 * star for solving, a second for a clean margin, a third for a stone
 * finished tight to the button (or dead-centre, for guards).
 */
export function evaluatePuzzle(puzzle, stones, delivered) {
  const shot = shotRock(stones);
  const mine = delivered && delivered.active;
  const dist = mine ? distanceToButton(delivered) : Infinity;
  const result = scoreEnd(stones);
  const rivalBest = rivalCounting(stones).reduce(
    (best, s) => Math.min(best, distanceToButton(s)),
    Infinity,
  );
  let solved = false;
  let clean = false;
  switch (puzzle.goal) {
    case 'shotRock':
      solved = Boolean(mine && shot === delivered);
      clean = solved && rivalBest - dist > 34;
      break;
    case 'shotBehindGuard':
      solved = Boolean(mine && shot === delivered && guardStanding(stones));
      clean = solved && rivalBest - dist > 26;
      break;
    case 'takeoutStay': {
      const targetGone = !stones.some(
        (s) => s.preset && s.team === TEAM.rival && inHouse(s) && distanceToButton(s) < 40,
      );
      solved = Boolean(mine && inHouse(delivered) && targetGone);
      clean = solved && shot === delivered;
      break;
    }
    case 'freeze': {
      const target = stones.find((s) => s.preset && s.team === TEAM.rival && inHouse(s));
      const gap = target && mine ? Math.hypot(delivered.x - target.x, delivered.y - target.y) : Infinity;
      solved = Boolean(mine && inHouse(delivered) && gap <= 58);
      clean = solved && gap <= 44;
      break;
    }
    case 'score2':
      solved = result.team === TEAM.player && result.points >= 2;
      clean = solved && result.points >= 3;
      break;
    case 'guard':
    case 'guardShot': {
      const centred = mine && Math.abs(delivered.y - HOUSE.y) <= 62;
      const inZone = mine && delivered.x > SHEET.hogX + 6 && delivered.x < HOUSE.x - 96 && !inHouse(delivered);
      solved = Boolean(inZone && centred);
      if (puzzle.goal === 'guardShot') solved = solved && shot && shot.team === TEAM.player;
      clean = solved && Math.abs(delivered.y - HOUSE.y) <= 26;
      break;
    }
    case 'hitRoll': {
      const targetGone = !stones.some(
        (s) => s.preset && s.team === TEAM.rival && inHouse(s) && s.y < HOUSE.y - 30,
      );
      solved = Boolean(mine && inHouse(delivered) && targetGone);
      clean = solved && shot === delivered;
      break;
    }
    case 'blank':
      solved = rivalCounting(stones).length === 0;
      clean = solved && Boolean(mine && inHouse(delivered));
      break;
    case 'champion':
      solved =
        result.team === TEAM.player && result.points >= 2 && guardStanding(stones);
      clean = solved && shot === delivered;
      break;
    default:
      solved = false;
  }
  if (!solved) return { solved: false, stars: 0, detail: puzzle.objective };
  let stars = 1 + (clean ? 1 : 0);
  const tight =
    puzzle.goal === 'guard' || puzzle.goal === 'guardShot'
      ? mine && Math.abs(delivered.y - HOUSE.y) <= 14
      : dist <= 52;
  if (tight && stars < 3) stars++;
  return { solved: true, stars, detail: `${puzzle.name} solved` };
}

export const PUZZLE_STARS_KEY = 'northlight-curling.puzzleStars';
