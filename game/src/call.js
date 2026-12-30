// The skip's call and the rink-side commentary: what shot is being played
// (draw, guard, freeze, takeout), who sits shot rock and how far from the
// button, and a plain-words verdict once a stone settles. Pure functions of
// game state, shared by the HUD chips and the status line.
import { HOUSE, SHOT, TEAM } from './config.js';
import { distanceToButton, inHouse, shotRock } from './physics.js';

const SPIN_WORDS = ['strong in-turn', 'in-turn', 'straight', 'out-turn', 'strong out-turn'];

// The 12-foot ring is 268 px across, so one pixel is about 1.37 cm.
const CM_PER_PX = 366 / (HOUSE.rings[0] * 2);

export function spinWord(spin) {
  return SPIN_WORDS[Math.round(spin * 2) + 2] || 'straight';
}

/** Name the shot the current weight and aim are set up for. */
export function calledShot(state) {
  const weight = state.phase === 'charge' ? state.weight : SHOT.drawWeight;
  const spin = spinWord(state.spin);
  if (weight >= 62) return `TAKEOUT weight · ${spin}`;
  if (weight >= 47) return `HIT AND ROLL weight · ${spin}`;
  if (weight >= 35) return `DRAW to the button · ${spin}`;
  if (weight >= 27) return `GUARD the house · ${spin}`;
  return `SHORT guard · ${spin}`;
}

/** Who holds shot rock, and how close it sits, or null for an empty house. */
export function shotRockCall(stones) {
  const rock = shotRock(stones);
  if (!rock) return null;
  const cm = Math.max(0, Math.round((distanceToButton(rock) - 0) * CM_PER_PX));
  return {
    team: rock.team,
    stone: rock,
    cm,
    label: `${rock.team === TEAM.player ? 'YOU' : 'RIVAL'} · ${cm} cm from button`,
  };
}

/** Count stones in the house for each team, for the scoreboard chip. */
export function houseCount(stones) {
  const count = [0, 0];
  for (const s of stones) if (inHouse(s)) count[s.team]++;
  return count;
}

/** Commentary for a settled delivery, in the skip's voice. */
export function settleCommentary(stones, delivered) {
  const call = shotRockCall(stones);
  if (!call) return 'House is empty — the next draw owns it';
  const mine = call.team === TEAM.player;
  if (delivered && delivered.active && call.stone === delivered) {
    return mine
      ? `Shot rock! Sitting ${call.label.split('· ')[1]}`
      : `Rival steals shot rock, ${call.label.split('· ')[1]}`;
  }
  return mine
    ? `You still sit shot rock, ${call.label.split('· ')[1]}`
    : `Rival sits shot rock, ${call.label.split('· ')[1]}`;
}
