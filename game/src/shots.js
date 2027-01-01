// Screenshot scenes behind ?shot=cover|aim|score|final. Each scene is built by
// actually playing shots through the game's physics from a seeded start, so a
// screenshot is a real frame of the game — stones, brush trail, scoreboard and
// all — and the same seed always gives the same frame.
import { MATCH, SHEET, TEAM } from './config.js';
import { createRandom } from './random.js';
import { createStone, simulateShot, stepStones, weightToSpeed } from './physics.js';
import { createStats } from './cup.js';
import { PUZZLES, puzzleStones } from './puzzles.js';

function baseState() {
  return {
    screen: 'play',
    phase: 'aim',
    stones: [],
    end: 1,
    score: [0, 0],
    endScores: [],
    hammer: TEAM.rival,
    thrown: [0, 0],
    aimAngle: 0,
    spin: 0.5,
    weight: 0,
    chargeDir: 1,
    message: '',
    banner: null,
    previewPath: null,
    sweeping: false,
    sweepStone: null,
    particles: [],
    difficulty: 1,
    aiShot: null,
    timer: 0,
    nextPhase: null,
    trailTimer: 0,
    mode: 'cup',
    ends: 4,
    turnTeam: TEAM.player,
    iceSkin: 0,
    stoneSkin: 0,
    fxPopups: [],
    shake: 0,
    challengeScore: 0,
    challengeBest: 0,
    challengeShots: [],
    cupStage: 1,
    cupOutcome: null,
    stats: { ...createStats(), stones: 9, inHouse: 7, shotRocks: 3, takeouts: 2, surges: 1, bestEnd: 3 },
    surge: 0,
    surgeActive: false,
    speech: '',
    speechTimer: 0,
    shotSnapshot: null,
    puzzleIndex: 0,
    puzzleStars: [3, 3, 0, 2],
    puzzleResult: null,
    puzzleHint: false,
    hintPath: null,
    ghost: null,
    ghostOn: true,
    ghostRecording: null,
    iceCondition: { name: 'AURORA MELT', scale: 0.97, note: 'melt sheen' },
    help: false,
  };
}

/** Play one full delivery into the state's layout. */
function playShot(state, team, shot) {
  state.stones = simulateShot(state.stones, team, shot, false).stones;
  state.thrown[team]++;
}

/** Launch a stone and step it live, sweeping, until it is part-way home. */
function launchSwept(state, team, shot, stopX, random) {
  const stone = createStone(team, SHEET.deliveryX, SHEET.centerY);
  stone.delivered = true;
  const speed = weightToSpeed(shot.weight);
  stone.vx = Math.cos(shot.angle) * speed;
  stone.vy = Math.sin(shot.angle) * speed;
  stone.spin = shot.spin;
  stone.moving = true;
  state.stones.push(stone);
  state.thrown[team]++;
  const dt = 1 / 120;
  let guard = 0;
  while (stone.moving && stone.x < stopX && guard++ < 120 * 20) {
    const sweeping = stone.x > 430;
    stepStones(state.stones, dt, sweeping ? stone : null, null);
    if (sweeping && guard % 3 === 0) {
      stone.trail.push({ x: stone.x, y: stone.y });
      if (stone.trail.length > 90) stone.trail.shift();
    }
  }
  state.sweeping = true;
  state.sweepStone = stone;
  // Ice spray around the brush.
  for (let i = 0; i < 26; i++) {
    state.particles.push({
      x: stone.x + 24 + (random() - 0.5) * 46,
      y: stone.y + (random() - 0.5) * 52,
      vx: 0,
      vy: 0,
      life: 0.4 + random() * 0.35,
      maxLife: 0.75,
      size: 1.4 + random() * 2.4,
      color: 'rgba(225,244,255,0.95)',
    });
  }
  return stone;
}

function coverScene(random) {
  const state = baseState();
  state.end = 3;
  state.score = [3, 2];
  state.endScores = [[2, 0], [1, 2]];
  state.hammer = TEAM.player;
  // Rival throws first (you hold hammer). A real exchange of draws and a
  // guard leaves five stones around the house; your third stone is being
  // swept in to join them.
  playShot(state, TEAM.rival, { angle: -0.02, weight: 40, spin: 0.7 });
  playShot(state, TEAM.player, { angle: 0.06, weight: 39.5, spin: -0.8 });
  playShot(state, TEAM.rival, { angle: 0.015, weight: 34, spin: 0.5 });
  playShot(state, TEAM.player, { angle: -0.06, weight: 40, spin: 0.8 });
  playShot(state, TEAM.rival, { angle: 0.09, weight: 39, spin: -0.9 });
  launchSwept(state, TEAM.player, { angle: 0.045, weight: 38.5, spin: -0.7 }, 852, random);
  state.ghost = {
    points: simulateShot([], TEAM.rival, { angle: -0.03, weight: 41, spin: 0.8 }, true).path,
    team: TEAM.rival,
  };
  state.phase = 'slide';
  state.message = 'Sweeping hard — hold mouse / Space to SWEEP · ghost line behind you';
  state.weight = 38;
  state.surge = 86;
  return state;
}

function aimScene() {
  const state = baseState();
  state.mode = 'versus';
  state.iceSkin = 3; // Neon Arena
  state.stoneSkin = 1; // Gold Trim
  state.turnTeam = TEAM.rival;
  state.end = 2;
  state.score = [1, 1];
  state.endScores = [[1, 0]];
  state.hammer = TEAM.rival;
  playShot(state, TEAM.player, { angle: 0.04, weight: 39.5, spin: -0.7 });
  playShot(state, TEAM.rival, { angle: -0.03, weight: 40.5, spin: 0.8 });
  playShot(state, TEAM.player, { angle: 0.005, weight: 33.5, spin: 0.5 });
  playShot(state, TEAM.rival, { angle: 0.075, weight: 40, spin: -0.9 });
  state.phase = 'charge';
  state.weight = 66;
  state.spin = 0.5;
  state.aimAngle = -0.018;
  state.previewPath = simulateShot(
    state.stones,
    TEAM.player,
    { angle: state.aimAngle, weight: state.weight, spin: state.spin },
    true,
  ).path;
  state.ghost = {
    points: simulateShot([], TEAM.player, { angle: 0.02, weight: 40, spin: -0.6 }, true).path,
    team: TEAM.player,
  };
  state.message = 'Player 2 charging the takeout — release to deliver · ghost replay on';
  state.surge = 64;
  state.fxPopups = [{ x: 1032, y: 196, text: 'TAKEOUT!', color: '#c084fc', life: 1.4, maxLife: 1.5 }];
  return state;
}

function puzzleScene() {
  // Hammer Puzzle #3 mid-aim: guard standing, hint line curling in behind
  // it, objective in the message bar, star pips in the scoreboard.
  const state = baseState();
  const puzzle = PUZZLES[2];
  state.mode = 'puzzles';
  state.puzzleIndex = 2;
  state.stones = puzzleStones(puzzle);
  state.thrown = [0, 0];
  state.phase = 'aim';
  state.spin = puzzle.hint.spin;
  state.aimAngle = puzzle.hint.angle;
  state.puzzleHint = true;
  state.hintPath = simulateShot(state.stones, TEAM.player, puzzle.hint, true).path;
  state.previewPath = null; // hint line alone, so the two lines don't fight
  state.message = `🧩 3/${PUZZLES.length} ${puzzle.name} — ${puzzle.objective} · H hint`;
  state.surge = 38;
  return state;
}

function finalScene(random) {
  const state = coverScene(random);
  state.screen = 'over';
  state.phase = 'over';
  state.sweeping = false;
  state.end = MATCH.ends;
  state.score = [6, 4];
  state.endScores = [[2, 0], [1, 2], [0, 2], [3, 0]];
  state.thrown = [MATCH.stonesPerEnd, MATCH.stonesPerEnd];
  state.message = 'Match over — you take it 6 to 4';
  state.cupStage = 2;
  state.cupOutcome = 'champion';
  state.difficulty = 2;
  return state;
}

function coverPoster(random) {
  // The cover is the game's poster title screen over a real staged house:
  // aurora sky, lantern cabin, stones around the button, cup ladder below.
  const state = coverScene(random);
  state.screen = 'title';
  state.phase = 'title';
  state.sweeping = false;
  state.cupStage = 0;
  return state;
}

export function buildShotState(name, seed) {
  const random = createRandom(seed || 1);
  if (name === 'aim') return aimScene();
  if (name === 'puzzle' || name === 'score') return puzzleScene();
  if (name === 'final') return finalScene(random);
  return coverPoster(random);
}

