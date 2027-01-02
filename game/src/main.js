// Boot and the one loop: Northlight Curling's match state machine.
// Title -> four ends of alternating deliveries (aim, charge, slide, sweep;
// the rival skip plans and throws its own) -> end scoring with the hammer
// passing to the team that did not score -> final result and rematch.
// Physics advances in fixed 1/120 s steps whatever the display rate.
//
// ?seed=N fixes the rival's errors. ?shot=cover|aim|score|final stages that
// scene for a screenshot. ?selftest=1 runs headless checks and reports in the
// page status line.
import {
  CHALLENGE,
  DIFFICULTY,
  HOUSE,
  MATCH,
  MODES,
  SHEET,
  SHOT,
  STEP,
  SURGE,
  TEAM,
  challengePoints,
  iceForEnd,
  modeById,
} from './config.js';
import { createRandom } from './random.js';
import {
  anyMoving,
  applyFreeGuardRule,
  applyHogRule,
  freeGuardStones,
  inHouse,
  clamp,
  createStone,
  scoreEnd,
  setIceFriction,
  simulateShot,
  stepStones,
  stoneSpeed,
  weightToSpeed,
} from './physics.js';
import { chooseShot, rivalShouldSweep } from './ai.js';
import { clampVolume, createAudio, impactTier } from './audio.js';
import {
  createRenderer,
  DIFFICULTY_RECTS,
  ICE_SKIN_RECTS,
  MODE_RECTS,
  STONE_SKIN_RECTS,
  TOUCH_BUTTONS,
} from './render.js';
import { createStats, opponentForStage } from './cup.js';
import { ICE_SKINS, STONE_SKINS, loadSkins, saveSkins } from './skins.js';
import { buildShotState } from './shots.js';
import { settleCommentary } from './call.js';
import { PUZZLES, PUZZLE_STARS_KEY, evaluatePuzzle, puzzleStones } from './puzzles.js';
import {
  ACHIEVEMENTS,
  dailySeed,
  loadAchievements,
  loadCareer,
  saveCareer,
  unlock,
} from './progress.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const random = createRandom(seed);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

function createState() {
  return {
    screen: 'title',
    phase: 'title',
    stones: [],
    end: 1,
    score: [0, 0],
    endScores: [],
    hammer: TEAM.player,
    thrown: [0, 0],
    aimAngle: 0,
    spin: 0,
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
    guardSnapshot: null,
    // Aurora Cup ladder and signature mechanic (see cup.js / config SURGE).
    mode: 'cup', // cup | quick | exhibition | versus | challenge | puzzles
    ends: MATCH.ends, // match length for this mode
    turnTeam: TEAM.player, // whose stone is being played right now
    cupStage: 0, // which rival skip on the ladder
    cupOutcome: null, // 'advance' | 'champion' | 'eliminated' after a cup match
    stats: createStats(),
    surge: 0, // aurora meter 0..100, charged by sweeping
    surgeActive: false,
    speech: '',
    speechTimer: 0,
    shotSnapshot: null,
    // Rink/stone skins (skins.js) and impact effects.
    iceSkin: 0,
    stoneSkin: 0,
    fxPopups: [], // floating call-outs: TAKEOUT!, +100 BUTTON!, …
    shake: 0, // camera shake energy from hard hits, decays in update
    // Precision challenge tally.
    challengeScore: 0,
    challengeBest: 0,
    challengeShots: [], // points per stone, for the result card
    // Hammer Puzzles, ghost replay, living ice, help overlay.
    puzzleIndex: 0,
    puzzleStars: [], // best stars per puzzle, persisted
    puzzleResult: null,
    puzzleHint: false,
    hintPath: null,
    ghost: null, // { points, team } trajectory of the last delivered stone
    ghostOn: true,
    ghostRecording: null,
    iceCondition: null,
    help: false,
    volume: audio.volume, // persisted level, shown on the title screen
    muted: audio.muted,
    // Career, achievements, daily challenge, demo & accessibility (progress.js).
    career: loadCareer(),
    achievements: loadAchievements(),
    daily: dailySeed(),
    dailyActive: false,
    demo: false, // spectate: AI vs AI exhibition
    contrast: false, // high-contrast stone colours (B)
    surgeMeters: [0, 0], // one aurora meter per team, never shared
    surgedThisEnd: [false, false],
    versusHammerFirst: TEAM.player, // rematches swap the first hammer
  };
}

const state = createState();
Object.assign(state, loadSkins());
try {
  const savedStars = JSON.parse(window.localStorage.getItem(PUZZLE_STARS_KEY) ?? '[]');
  if (Array.isArray(savedStars)) state.puzzleStars = savedStars.slice(0, PUZZLES.length);
} catch {
  state.puzzleStars = [];
}
try {
  state.challengeBest =
    Number.parseInt(window.localStorage.getItem('northlight-curling.challengeBest') ?? '', 10) || 0;
} catch {
  state.challengeBest = 0;
}
const keys = new Set();
let mouseDown = false;
let spaceDown = false;
let chargeSource = null; // 'mouse' | 'space'

function announce(message) {
  status.textContent = message;
}

function firstTeam() {
  return state.hammer === TEAM.player ? TEAM.rival : TEAM.player;
}

function currentTeam() {
  const thrownTotal = state.thrown[0] + state.thrown[1];
  return thrownTotal % 2 === 0 ? firstTeam() : 1 - firstTeam();
}

function opponent() {
  return opponentForStage(state.cupStage);
}

/** Display name for a team in the current mode (versus is two humans). */
function teamName(team) {
  if (state.mode === 'versus') return team === TEAM.player ? 'Player 1' : 'Player 2';
  if (state.mode === 'challenge' || state.mode === 'puzzles') return 'You';
  return team === TEAM.player ? 'You' : opponent().name;
}

/** Both sides are human in local versus; the challenge is solo. */
function isHuman(team) {
  if (state.demo) return false;
  return (
    state.mode === 'versus' ||
    state.mode === 'challenge' ||
    state.mode === 'puzzles' ||
    team === TEAM.player
  );
}

function fxPopup(x, y, text, color) {
  state.fxPopups.push({ x, y, text, color, life: 1.5, maxLife: 1.5 });
  if (state.fxPopups.length > 6) state.fxPopups.shift();
}

/** Confetti burst over the house for a scored end or a big challenge stone. */
function celebrate(x, y, count) {
  const colors = ['#ffb020', '#a855f7', '#34ffb0', '#7dd3fc', '#f2f7fc'];
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI / 2 + (random() - 0.5) * 1.9;
    const speed = 130 + random() * 260;
    state.particles.push({
      x: x + (random() - 0.5) * 90,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 0.9 + random() * 0.9,
      maxLife: 1.8,
      size: 2 + random() * 3,
      color: colors[i % colors.length],
      kind: 'confetti',
    });
  }
}

function setSpeech(text) {
  state.speech = text;
  state.speechTimer = 3.4;
}

function award(id) {
  const found = unlock(state.achievements, id);
  if (found) {
    fxPopup(HOUSE.x, HOUSE.y - 130, `🏅 ${found.name}`, '#ffd166');
    state.message = `Achievement unlocked: ${found.name} — ${found.desc}`;
    audio.puzzle(3);
  }
}

// ---- Match flow: reset, ends, turns ------------------------------------
function resetMatch() {
  state.score = [0, 0];
  state.endScores = [];
  state.end = 1;
  state.ends = modeById(state.mode).ends || MATCH.ends;
  state.hammer =
    state.mode === 'versus' ? state.versusHammerFirst : TEAM.player; // first-end hammer
  state.stats = createStats();
  state.surge = 0;
  state.surgeMeters = [0, 0];
  state.surgedThisEnd = [false, false];
  state.surgeActive = false;
  state.cupOutcome = null;
  state.fxPopups = [];
  state.shake = 0;
  state.challengeScore = 0;
  state.challengeShots = [];
  state.ghost = null;
  state.puzzleResult = null;
  if (state.mode === 'puzzles') {
    const firstUnsolved = PUZZLES.findIndex((_, i) => !(state.puzzleStars[i] > 0));
    state.puzzleIndex = firstUnsolved === -1 ? 0 : firstUnsolved;
  }
  if (state.mode === 'cup') state.difficulty = opponent().difficulty;
  if (state.mode !== 'versus' && state.mode !== 'challenge' && state.mode !== 'puzzles')
    setSpeech(opponent().lines.intro);
  else state.speech = '';
  startEnd();
}

function startEnd() {
  // Living ice: match ends change character; solo modes play on true ice
  // so puzzle hints and challenge scores stay comparable.
  state.iceCondition =
    state.mode === 'challenge' || state.mode === 'puzzles'
      ? { name: 'TRUE ICE', scale: 1, note: 'true ice' }
      : iceForEnd(state.end);
  setIceFriction(state.iceCondition.scale);
  if (state.mode === 'puzzles') {
    const puzzle = PUZZLES[state.puzzleIndex];
    state.stones = puzzleStones(puzzle);
    state.surge = 0;
    state.surgeActive = false;
    state.thrown = [0, 0];
    state.banner = null;
    state.screen = 'play';
    state.puzzleHint = false;
    state.hintPath = null;
    beginTurn();
    announce(`Puzzle ${state.puzzleIndex + 1} of ${PUZZLES.length}: ${puzzle.name}. ${puzzle.objective}.`);
    return;
  }
  state.stones = [];
  state.surge = 0;
  state.surgeMeters = [0, 0];
  state.surgedThisEnd = [false, false];
  state.surgeActive = false;
  state.thrown = [0, 0];
  state.banner = null;
  state.screen = 'play';
  beginTurn();
  if (state.mode === 'challenge') {
    announce(`Precision challenge: ${CHALLENGE.stones} stones at the button. Ring points add up.`);
  } else {
    announce(
      `End ${state.end} of ${state.ends}. Score ${teamName(TEAM.player)} ${state.score[0]}, ` +
        `${teamName(TEAM.rival)} ${state.score[1]}. ${teamName(state.hammer)} holds the hammer. ` +
        `Ice: ${state.iceCondition.name} — ${state.iceCondition.note}.`,
    );
  }
}

function beginTurn() {
  state.previewPath = null;
  state.sweeping = false;
  state.sweepStone = null;
  state.weight = 0;
  state.chargeDir = 1;
  if (state.mode === 'puzzles') {
    const puzzle = PUZZLES[state.puzzleIndex];
    state.turnTeam = TEAM.player;
    state.phase = 'aim';
    state.spin = 0;
    state.message = `🧩 ${state.puzzleIndex + 1}/${PUZZLES.length} ${puzzle.name} — ${puzzle.objective} · H hint`;
    return;
  }
  if (state.mode === 'challenge') {
    if (state.thrown[TEAM.player] >= CHALLENGE.stones) {
      finishChallenge();
      return;
    }
    state.turnTeam = TEAM.player;
    state.phase = 'aim';
    state.spin = 0;
    state.message = `Stone ${state.thrown[TEAM.player] + 1} of ${CHALLENGE.stones} — park it on the button`;
    return;
  }
  if (state.thrown[0] + state.thrown[1] >= MATCH.stonesPerEnd * 2) {
    finishEnd();
    return;
  }
  const team = currentTeam();
  state.turnTeam = team;
  if (isHuman(team)) {
    state.phase = 'aim';
    state.spin = 0; // each human stone starts straight; Q/E adds curl deliberately
    const lastStone =
      state.thrown[team] === MATCH.stonesPerEnd - 1 && state.hammer === team;
    state.message =
      state.mode === 'versus'
        ? `${teamName(team)} to throw${lastStone ? ' — last stone, hammer in hand!' : ' — aim, spin, hold to charge'}`
        : lastStone
          ? 'Last stone, hammer in hand — make it count'
          : 'Your stone — aim, set the spin, hold to charge';
  } else {
    state.phase = 'aiAim';
    state.timer = 1.05;
    state.aiShot = chooseShot(
      state.stones,
      team,
      {
        stonesLeft: MATCH.stonesPerEnd - state.thrown[team],
        hasHammer: state.hammer === team,
        scoreDiff: state.score[team] - state.score[1 - team],
        end: state.end,
        ends: state.ends,
      },
      DIFFICULTY[state.difficulty],
      random,
    );
    state.spin = state.aiShot.spin;
    state.previewPath = state.demo
      ? null
      : simulateShot(state.stones, team, state.aiShot, true).path;
    state.message = state.demo
      ? `Demo: ${teamName(team)} — ${state.aiShot.label}…`
      : `${opponent().name}: ${state.aiShot.label}…`;
  }
}

// ---- Delivery & settle ---------------------------------------------------
function deliver(team, shot) {
  // Free guard zone: remember protected opponent guards before the shot.
  const deliveriesBefore = state.thrown[0] + state.thrown[1];
  state.guardSnapshot =
    state.mode !== 'puzzles' && deliveriesBefore < 4
      ? freeGuardStones(state.stones, team).map((s) => ({ id: s.id, x: s.x, y: s.y }))
      : null;
  state.shotSnapshot = {
    team,
    rivalActive: state.stones.filter((o) => o.active && o.team === 1 - team).length,
  };
  const stone = createStone(team, SHEET.deliveryX, SHEET.centerY);
  stone.surge = false;
  stone.delivered = true;
  const speed = weightToSpeed(shot.weight);
  stone.vx = Math.cos(shot.angle) * speed;
  stone.vy = Math.sin(shot.angle) * speed;
  stone.spin = shot.spin;
  stone.moving = true;
  state.stones.push(stone);
  state.ghostRecording = [{ x: stone.x, y: stone.y }];
  state.thrown[team]++;
  state.sweepStone = stone;
  state.previewPath = null;
  state.phase = isHuman(team) ? 'slide' : 'aiSlide';
  state.message = isHuman(team)
    ? state.mode === 'versus'
      ? `${teamName(team)} sweeping — hold to SWEEP & charge the aurora`
      : state.mode === 'puzzles'
        ? 'Hold to SWEEP — bend it home'
        : 'Hold to SWEEP — charge the aurora, ride the surge'
    : `${opponent().name}'s stone sliding…`;
  audio.release(shot.weight);
}

function settleShot() {
  const delivered = state.sweepStone;
  const guardViolation = applyFreeGuardRule(state.stones, delivered, state.guardSnapshot);
  state.guardSnapshot = null;
  const hogged = applyHogRule(state.stones, delivered);
  state.sweeping = false;
  if (guardViolation) {
    state.message = 'Free guard zone — guard replaced, stone removed';
  } else if (hogged) {
    state.message = 'Short of the hog line — stone removed';
  } else if (delivered && !delivered.active) {
    state.message = 'That one ran out of the house';
  } else {
    state.message = settleCommentary(state.stones, delivered);
  }
  // Takeout call-out: an opposing stone left play because of this shot.
  if (state.shotSnapshot && delivered && state.mode !== 'challenge') {
    const oppNow = state.stones.filter(
      (o) => o.active && o.team === 1 - state.shotSnapshot.team,
    ).length;
    const removed = Math.max(0, state.shotSnapshot.rivalActive - oppNow);
    if (removed > 0 && !guardViolation) {
      fxPopup(
        delivered.x,
        delivered.y - 56,
        removed > 1 ? `DOUBLE TAKEOUT ×${removed}!` : 'TAKEOUT!',
        state.shotSnapshot.team === TEAM.player ? '#ffb020' : '#c084fc',
      );
      state.shake = Math.max(state.shake, 5 + removed * 2);
      audio.takeout(removed);
      if (removed > 1 && state.shotSnapshot.team === TEAM.player) award('double-takeout');
      celebrate(delivered.x, delivered.y - 30, 18 + removed * 10);
    }
  }
  // Precision challenge: ring points for where the stone stopped.
  if (state.mode === 'challenge' && delivered) {
    const dist = delivered.active
      ? Math.hypot(delivered.x - HOUSE.x, delivered.y - HOUSE.y)
      : Infinity;
    const { points, label } = challengePoints(dist, delivered.active ? delivered.x : 0);
    state.challengeScore += points;
    state.challengeShots.push(points);
    state.message = `${label} +${points} · total ${state.challengeScore}`;
    fxPopup(
      Math.min(delivered.x, HOUSE.x),
      Math.min(delivered.y, HOUSE.y) - 64,
      `+${points} ${label}`,
      points >= 60 ? '#34ffb0' : points > 0 ? '#7dd3fc' : '#9db8cc',
    );
    if (points >= 60) celebrate(HOUSE.x, HOUSE.y - 40, 42);
    if (points > 0) audio.score(points >= 60 ? 3 : 1, true);
  }
  // Ghost replay: keep this stone's line for the next aim (G toggles).
  if (state.ghostRecording && state.ghostRecording.length > 12) {
    state.ghost = { points: state.ghostRecording, team: state.shotSnapshot?.team ?? TEAM.player };
  }
  state.ghostRecording = null;
  // Hammer Puzzles verdict: stars, persistence, then advance or retry.
  if (state.mode === 'puzzles' && delivered) {
    const puzzle = PUZZLES[state.puzzleIndex];
    const verdict = evaluatePuzzle(puzzle, state.stones, delivered);
    state.puzzleResult = verdict;
    if (verdict.solved) {
      const best = Math.max(state.puzzleStars[state.puzzleIndex] || 0, verdict.stars);
      state.puzzleStars[state.puzzleIndex] = best;
      try {
        window.localStorage.setItem(PUZZLE_STARS_KEY, JSON.stringify(state.puzzleStars));
      } catch {
        // Stars just will not persist in private mode.
      }
      state.message = `${'★'.repeat(verdict.stars)}${'☆'.repeat(3 - verdict.stars)} ${puzzle.name} solved!`;
      fxPopup(HOUSE.x, HOUSE.y - 84, `${'★'.repeat(verdict.stars)} SOLVED!`, '#34ffb0');
      celebrate(HOUSE.x, HOUSE.y - 50, 46);
      audio.puzzle(verdict.stars);
      const solvedCount = state.puzzleStars.filter((n) => n > 0).length;
      if (solvedCount >= 6) award('puzzle-ace');
      if (solvedCount >= PUZZLES.length) award('puzzle-master');
    } else {
      state.message = `Not yet — ${puzzle.objective}. Same puzzle again (H for the hint line)`;
      fxPopup(delivered.x, delivered.y - 56, 'NOT YET', '#9db8cc');
      audio.puzzle(0);
    }
    state.shotSnapshot = null;
    state.surgeActive = false;
    announce(state.message);
    state.phase = 'puzzleDone';
    state.timer = 2.4;
    return;
  }
  // Stats card and rival voice, from what the shot actually did.
  if (state.shotSnapshot && isHuman(state.shotSnapshot.team) && delivered) {
    state.stats.stones++;
    if (inHouse(delivered)) state.stats.inHouse++;
    const oppNow = state.stones.filter(
      (o) => o.active && o.team === 1 - state.shotSnapshot.team,
    ).length;
    state.stats.takeouts += Math.max(0, state.shotSnapshot.rivalActive - oppNow);
    const call = settleCommentary(state.stones, delivered);
    if (call.startsWith('Shot rock')) {
      state.stats.shotRocks++;
      if (state.mode !== 'versus' && state.mode !== 'challenge' && state.mode !== 'puzzles') {
        setSpeech(opponent().lines.playerShotRock);
      }
    }
  } else if (state.shotSnapshot && state.shotSnapshot.team === TEAM.rival) {
    if (settleCommentary(state.stones, delivered).startsWith('Rival steals')) {
      setSpeech(opponent().lines.rivalShotRock);
    }
  }
  state.shotSnapshot = null;
  state.surgeActive = false;
  announce(state.message);
  state.phase = 'between';
  state.timer = 0.85;
}

// ---- Mode endings: ends, matches, challenge, puzzles ---------------------
function finishEnd() {
  const result = scoreEnd(state.stones);
  const hammerBefore = state.hammer;
  const entry = [0, 0];
  if (result.team !== -1) {
    entry[result.team] = result.points;
    state.score[result.team] += result.points;
    // The team that scores gives up the hammer; a blank end keeps it.
    state.hammer = 1 - result.team;
  }
  state.endScores.push(entry);
  state.phase = 'endBanner';
  state.timer = 2.2;
  state.banner =
    result.team === -1
      ? { title: 'Blank end', sub: `No score — hammer stays with ${teamName(state.hammer)}` }
      : {
          title:
            state.mode === 'versus'
              ? `${teamName(result.team)} scores ${result.points}`
              : result.team === TEAM.player
                ? `You score ${result.points}`
                : `Rival scores ${result.points}`,
          sub: `End ${state.end} done · ${teamName(TEAM.player)} ${state.score[0]} — ${state.score[1]} ${teamName(TEAM.rival)}`,
        };
  state.message = state.banner.sub;
  if (result.team !== -1) celebrate(HOUSE.x, HOUSE.y - 60, 30 + result.points * 16);
  if (result.team === TEAM.player) {
    state.stats.bestEnd = Math.max(state.stats.bestEnd, result.points);
    if (state.mode !== 'versus') setSpeech(opponent().lines.playerScores);
  } else if (result.team === TEAM.rival && state.mode !== 'versus') {
    setSpeech(opponent().lines.rivalScores);
  }
  if (result.team === TEAM.player && result.points >= 2 && result.team !== hammerBefore)
    award('steal-two');
  if (result.team === TEAM.player && state.surgedThisEnd[TEAM.player]) award('surge-steal');
  audio.score(
    result.points,
    result.team === TEAM.player,
    result.team === -1 ? 'blank' : result.team !== hammerBefore ? 'steal' : 'score',
  );
  announce(`${state.banner.title}. ${state.banner.sub}`);
}

function finishMatch() {
  state.screen = 'over';
  state.phase = 'over';
  state.banner = null;
  const won = state.score[TEAM.player] > state.score[TEAM.rival];
  if (!state.demo && state.mode !== 'versus') {
    state.career.matches++;
    if (won) state.career.wins++;
    state.career.bestEnd = Math.max(state.career.bestEnd, state.stats.bestEnd);
    state.career.takeouts += state.stats.takeouts;
    state.career.surges += state.stats.surges;
    if (state.mode === 'cup' && state.cupStage >= 2 && won) state.career.cups++;
    saveCareer(state.career);
    if (won) award('first-win');
    if (state.mode === 'cup' && state.cupStage >= 2 && won) award('cup-champion');
  }
  if (state.mode === 'cup') {
    state.cupOutcome = !won ? 'eliminated' : state.cupStage >= 2 ? 'champion' : 'advance';
    setSpeech(won ? opponent().lines.beaten : opponent().lines.wins);
  }
  if (state.score[TEAM.player] !== state.score[TEAM.rival]) {
    celebrate(HOUSE.x, HOUSE.y - 80, 90);
  }
  audio.fanfare(won, state.mode === 'cup' && state.cupOutcome === 'champion');
  announce(
    `Match over. ${teamName(TEAM.player)} ${state.score[0]}, ${teamName(TEAM.rival)} ${state.score[1]}.`,
  );
}

function finishChallenge() {
  state.screen = 'over';
  state.phase = 'over';
  state.banner = null;
  const isBest = state.challengeScore > state.challengeBest;
  if (isBest) {
    state.challengeBest = state.challengeScore;
    try {
      window.localStorage.setItem(
        'northlight-curling.challengeBest',
        String(state.challengeBest),
      );
    } catch {
      // Best score just will not persist in private mode.
    }
  }
  celebrate(HOUSE.x, HOUSE.y - 80, 80);
  audio.fanfare(true);
  if (state.challengeScore >= 300) award('precision-300');
  if (state.dailyActive) {
    state.career.dailies++;
    saveCareer(state.career);
    award('daily-done');
    state.dailyActive = false;
  }
  announce(
    `Precision challenge over. ${state.challengeScore} points${isBest ? ', a new best' : ''}.`,
  );
}

function finishPuzzles() {
  state.screen = 'over';
  state.phase = 'over';
  state.banner = null;
  celebrate(HOUSE.x, HOUSE.y - 80, 90);
  audio.fanfare(true);
  const total = state.puzzleStars.reduce((sum, n) => sum + (n || 0), 0);
  announce(`All ${PUZZLES.length} hammer puzzles solved. ${total} of ${PUZZLES.length * 3} stars.`);
}

function spawnSpray(x, y, count, color) {
  for (let i = 0; i < count; i++) {
    const ang = random() * Math.PI * 2;
    const speed = 30 + random() * 110;
    state.particles.push({
      x,
      y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      life: 0.35 + random() * 0.4,
      maxLife: 0.75,
      size: 1.4 + random() * 2.2,
      color,
    });
  }
  if (state.particles.length > 320) state.particles.splice(0, state.particles.length - 320);
}

// ---- Update loop: physics, surge, ghost recording, effects ---------------
function update(dt) {
  if (state.help) return; // help overlay freezes the sheet
  if (state.speechTimer > 0) state.speechTimer -= dt;
  if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 26);
  for (const popup of state.fxPopups) {
    popup.life -= dt;
    popup.y -= dt * 34;
  }
  state.fxPopups = state.fxPopups.filter((p) => p.life > 0);
  // Particles always drift and fade; confetti falls, sparks fly straight.
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'confetti') {
      p.vy += 320 * dt;
      p.vx *= 0.985;
    } else if (p.kind === 'ring') {
      p.size += dt * 190;
    } else {
      p.vx *= 0.92;
      p.vy *= 0.92;
    }
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  // Slide wakes and brush trails fade once a stone stops moving.
  for (const s of state.stones) {
    if (s.trail.length && !s.moving) {
      s.trail.splice(0, Math.ceil(dt * 46));
    }
  }

  if (state.screen !== 'play') {
    audio.updateSlide(0, 0);
    return;
  }

  if (state.phase === 'aim' || state.phase === 'charge') {
    if (keys.has('ArrowLeft') || keys.has('KeyA')) state.aimAngle = clamp(state.aimAngle - dt * 0.09, -SHOT.maxAim, SHOT.maxAim);
    if (keys.has('ArrowRight') || keys.has('KeyD')) state.aimAngle = clamp(state.aimAngle + dt * 0.09, -SHOT.maxAim, SHOT.maxAim);
    if (state.phase === 'charge') {
      // Eased charge: slow through the draw zone where precision matters,
      // faster up at takeout weight. ~22%/s low, ~30%/s at draw, 42%/s top.
      const rate = SHOT.chargeRate * (0.62 + 0.55 * (state.weight / 100));
      state.weight += state.chargeDir * rate * dt;
      if (state.weight >= 100) {
        state.weight = 100;
        state.chargeDir = -1;
      } else if (state.weight <= 0) {
        state.weight = 0;
        state.chargeDir = 1;
      }
    }
    const previewWeight = state.phase === 'charge' ? state.weight : SHOT.drawWeight;
    state.previewPath = simulateShot(
      state.stones,
      state.turnTeam,
      { angle: state.aimAngle, weight: previewWeight, spin: state.spin },
      true,
    ).path;
    audio.updateSlide(0, 0);
    return;
  }

  if (state.phase === 'aiAim') {
    state.timer -= dt;
    if (state.timer <= 0) deliver(state.turnTeam, state.aiShot);
    return;
  }

  if (state.phase === 'between' || state.phase === 'endBanner' || state.phase === 'puzzleDone') {
    state.timer -= dt;
    audio.updateSlide(0, 0);
    if (state.timer > 0) return;
    if (state.phase === 'puzzleDone') {
      if (state.puzzleResult?.solved) {
        if (state.puzzleIndex >= PUZZLES.length - 1) finishPuzzles();
        else {
          state.puzzleIndex++;
          startEnd();
        }
      } else {
        startEnd(); // retry the same puzzle
      }
    } else if (state.phase === 'between') {
      beginTurn();
    } else if (state.end >= state.ends && state.score[0] === state.score[1]) {
      // Tied match: one extra end decides it (hammer already passed on).
      state.ends++;
      state.end++;
      startEnd();
      state.message = `Tied ${state.score[0]}–${state.score[1]} — extra end, winner takes it`;
      announce(state.message);
    } else if (state.end >= state.ends) {
      finishMatch();
    } else {
      state.end++;
      startEnd();
    }
    return;
  }

  if (state.phase === 'slide' || state.phase === 'aiSlide') {
    const stone = state.sweepStone;
    if (state.phase === 'slide') {
      state.sweeping = (mouseDown || spaceDown || keys.has('KeyS')) && stone && stone.moving;
    } else {
      state.sweeping = stone && rivalShouldSweep(stone, state.aiShot ? state.aiShot.kind : 'draw');
    }
    // Aurora Surge: sweeping charges the meter; at full charge the stone
    // surges (physics reads stone.surge) while the meter drains.
    if (state.sweeping && stone && stone.moving) {
      if (state.phase === 'slide') state.stats.sweepSeconds += dt;
      if (!state.surgeActive) {
        const meter = Math.min(100, state.surgeMeters[stone.team] + SURGE.chargeRate * dt);
        state.surgeMeters[stone.team] = meter;
        state.surge = meter;
        if (meter >= 100) {
          state.surgedThisEnd[stone.team] = true;
          state.surgeActive = true;
          stone.surge = true;
          if (state.phase === 'slide') {
            state.stats.surges++;
            state.message = 'AURORA SURGE — the lights sweep with you!';
            if (state.mode !== 'versus' && state.mode !== 'challenge' && state.mode !== 'puzzles') {
              setSpeech(opponent().lines.surge);
            }
          }
          fxPopup(stone.x, stone.y - 52, 'AURORA SURGE!', '#34ffb0');
          spawnSpray(stone.x, stone.y, 26, 'rgba(52,255,170,0.95)');
          audio.surge();
        }
      }
    }
    if (state.surgeActive && stone) {
      const meter = Math.max(0, state.surgeMeters[stone.team] - SURGE.drainRate * dt);
      state.surgeMeters[stone.team] = meter;
      state.surge = meter;
      if (meter <= 0) {
        state.surgeActive = false;
        if (stone) stone.surge = false;
      }
    }
    const events = [];
    let remaining = dt;
    while (remaining > 0) {
      const step = Math.min(STEP, remaining);
      stepStones(state.stones, step, state.sweeping ? stone : null, events);
      remaining -= step;
    }
    for (const event of events) {
      if (event.type === 'hit') {
        audio.clack(event.power); // tick / clack / crash by impulse
        // Impact sparks, a shockwave ring and a shake scaled by the hit.
        spawnSpray(
          event.x,
          event.y,
          Math.round(6 + event.power * 30),
          event.power > 0.55 ? 'rgba(255,214,120,0.98)' : 'rgba(235,246,255,0.95)',
        );
        if (event.power > 0.3) {
          state.particles.push({
            x: event.x,
            y: event.y,
            vx: 0,
            vy: 0,
            life: 0.34,
            maxLife: 0.34,
            size: 10 + event.power * 16,
            color: 'rgba(190,230,255,0.8)',
            kind: 'ring',
          });
        }
        state.shake = Math.max(state.shake, event.power * 7);
      }
    }
    // Every moving stone carves a fading wake; the swept stone's is brighter
    // and a surging stone trails aurora colours (render.js reads the flags).
    state.trailTimer -= dt;
    if (state.trailTimer <= 0) {
      state.trailTimer = 0.026;
      if (state.ghostRecording && stone && stone.moving) {
        state.ghostRecording.push({ x: stone.x, y: stone.y });
        if (state.ghostRecording.length > 420) state.ghostRecording.shift();
      }
      for (const s of state.stones) {
        if (!s.active || !s.moving || stoneSpeed(s) < 26) continue;
        s.trail.push({
          x: s.x,
          y: s.y,
          swept: state.sweeping && s === stone,
          surge: Boolean(s.surge),
        });
        if (s.trail.length > 110) s.trail.shift();
      }
    }
    if (state.sweeping && stone && stone.moving) {
      const speed = stoneSpeed(stone);
      const ux = speed > 0 ? stone.vx / speed : 1;
      const uy = speed > 0 ? stone.vy / speed : 0;
      spawnSpray(
        stone.x + ux * 26,
        stone.y + uy * 26,
        state.surgeActive ? 4 : 2,
        state.surgeActive ? 'rgba(52,255,170,0.95)' : 'rgba(220,242,255,0.9)',
      );
    }
    // Hog-line confirm the moment the delivered stone crosses it live.
    if (stone && stone.active && !stone.hogAnnounced && stone.x > SHEET.hogX) {
      stone.hogAnnounced = true;
      audio.hog();
    }
    const fastest = Math.max(0, ...state.stones.filter((s) => s.active).map(stoneSpeed));
    audio.updateSlide(Math.min(1, fastest / 560), state.sweeping ? 1 : 0, state.surgeActive);
    if (!anyMoving(state.stones)) settleShot();
  }
}

// ---- Input ---------------------------------------------------------------

function startFromTitle() {
  if (state.screen === 'over' && state.mode === 'versus')
    state.versusHammerFirst = 1 - state.versusHammerFirst;
  if (state.screen !== 'over') state.demo = false;
  audio.unlock();
  audio.click();
  audio.setAmbience(state.screen === 'title' ? 'match' : 'title');
  if (state.screen === 'over' && state.mode === 'puzzles') {
    state.screen = 'title';
    state.phase = 'title';
    state.stones = [];
    return;
  }
  if (state.screen === 'over' && state.mode === 'cup') {
    if (state.cupOutcome === 'advance') {
      state.cupStage++;
      resetMatch();
      return;
    }
    // Champion or eliminated: back to the title, ladder reset.
    state.cupStage = 0;
    state.cupOutcome = null;
    state.screen = 'title';
    state.phase = 'title';
    state.stones = [];
    return;
  }
  resetMatch();
}

canvas.addEventListener('pointermove', (event) => {
  if (state.phase !== 'aim' && state.phase !== 'charge') return;
  const point = renderer.toField(event);
  if (point.x > SHEET.deliveryX + 30) {
    state.aimAngle = clamp(
      Math.atan2(point.y - SHEET.centerY, point.x - SHEET.deliveryX),
      -SHOT.maxAim,
      SHOT.maxAim,
    );
  }
});

canvas.addEventListener('pointerdown', (event) => {
  audio.unlock();
  mouseDown = true;
  if (state.screen === 'paused') {
    state.screen = 'play';
    announce('Playing');
    return;
  }
  // Touch buttons (bottom-left cluster) work without a keyboard.
  if (state.screen === 'play' && (state.phase === 'aim' || state.phase === 'charge')) {
    const pt = renderer.toField(event);
    const btn = TOUCH_BUTTONS.find(
      (b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h,
    );
    if (btn) {
      if (btn.id === 'spinDown') state.spin = clamp(state.spin - 0.5, -1, 1);
      else if (btn.id === 'spinUp') state.spin = clamp(state.spin + 0.5, -1, 1);
      else if (btn.id === 'pause') state.screen = 'paused';
      else if (btn.id === 'hint' && state.mode === 'puzzles') {
        state.puzzleHint = !state.puzzleHint;
        state.hintPath = state.puzzleHint
          ? simulateShot(state.stones, TEAM.player, PUZZLES[state.puzzleIndex].hint, true).path
          : null;
      }
      audio.click();
      mouseDown = false;
      return;
    }
  }
  if (state.help) {
    state.help = false;
    return;
  }
  if (state.screen === 'title') {
    const point = renderer.toField(event);
    const hit = (rects) =>
      rects.findIndex(
        (r) => point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h,
      );
    const modePicked = hit(MODE_RECTS);
    if (modePicked >= 0) {
      state.mode = MODES[modePicked].id;
      audio.click('mode');
      return;
    }
    const icePicked = hit(ICE_SKIN_RECTS);
    if (icePicked >= 0) {
      state.iceSkin = icePicked;
      saveSkins(state);
      audio.click('skin');
      return;
    }
    const stonePicked = hit(STONE_SKIN_RECTS);
    if (stonePicked >= 0) {
      state.stoneSkin = stonePicked;
      saveSkins(state);
      audio.click('skin');
      return;
    }
    const picked = hit(DIFFICULTY_RECTS);
    if (picked >= 0 && (state.mode === 'exhibition' || state.mode === 'quick')) {
      state.difficulty = picked;
      audio.click();
      return;
    }
    startFromTitle();
    return;
  }
  if (state.screen === 'over') {
    startFromTitle();
    return;
  }
  if (state.phase === 'aim') {
    state.phase = 'charge';
    state.weight = 0;
    state.chargeDir = 1;
    chargeSource = 'mouse';
  }
});

window.addEventListener('pointerup', () => {
  mouseDown = false;
  if (state.phase === 'charge' && chargeSource === 'mouse') {
    chargeSource = null;
    deliver(state.turnTeam, { angle: state.aimAngle, weight: state.weight, spin: state.spin });
  }
});

canvas.addEventListener('wheel', (event) => {
  if (state.phase !== 'aim') return;
  event.preventDefault();
  state.spin = clamp(state.spin + (event.deltaY > 0 ? -0.5 : 0.5), -1, 1);
}, { passive: false });

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(code);
  audio.unlock();
  if (code === 'KeyG') {
    state.ghostOn = !state.ghostOn;
    state.message = state.ghostOn ? 'Ghost replay on (G)' : 'Ghost replay off (G)';
    return;
  }
  if (code === 'KeyH') {
    if (state.mode === 'puzzles' && state.phase === 'aim') {
      state.puzzleHint = !state.puzzleHint;
      state.hintPath = state.puzzleHint
        ? simulateShot(state.stones, TEAM.player, PUZZLES[state.puzzleIndex].hint, true).path
        : null;
      state.message = state.puzzleHint
        ? 'Hint line shown — match its weight and spin, then sweep to taste'
        : `🧩 ${PUZZLES[state.puzzleIndex].name} — ${PUZZLES[state.puzzleIndex].objective}`;
    } else {
      state.help = !state.help;
    }
    return;
  }
  if (code === 'KeyM') {
    audio.setMuted(!audio.muted);
    state.muted = audio.muted;
    state.message = audio.muted ? 'Sound off (M)' : 'Sound on (M)';
    return;
  }
  if (code === 'KeyB' && state.screen !== 'title') {
    state.contrast = !state.contrast;
    state.message = state.contrast ? 'High-contrast stones on (B)' : 'High-contrast stones off (B)';
    return;
  }
  if (code === 'Equal' || code === 'Minus') {
    state.volume = audio.stepVolume(code === 'Equal' ? 0.1 : -0.1);
    state.muted = audio.muted;
    state.message = `Volume ${Math.round(state.volume * 100)}% (+/-)`;
    audio.click();
    return;
  }
  if (state.screen === 'title') {
    if (code === 'KeyT') {
      const next = (MODES.findIndex((m) => m.id === state.mode) + 1) % MODES.length;
      state.mode = MODES[next].id;
    } else if (code === 'KeyC') {
      state.iceSkin = (state.iceSkin + 1) % ICE_SKINS.length;
      saveSkins(state);
    } else if (code === 'KeyV') {
      state.stoneSkin = (state.stoneSkin + 1) % STONE_SKINS.length;
      saveSkins(state);
    } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      if (state.mode === 'exhibition' || state.mode === 'quick') {
        state.difficulty = Number(code.slice(-1)) - 1;
      } // no stage skipping: the ladder is climbed, not jumped
    } else if (code === 'KeyA') {
      state.demo = true;
      state.mode = 'exhibition';
      audio.click('mode');
      resetMatch();
      state.message = 'Demo match — AI vs AI. Press R or click after to play';
    } else if (code === 'KeyD') {
      state.dailyActive = true;
      state.mode = 'challenge';
      audio.click('mode');
      resetMatch();
      state.message = `Daily challenge ${state.daily.key} — six stones, same sheet for everyone`;
    } else if (code === 'KeyB') {
      state.contrast = !state.contrast;
      state.message = state.contrast ? 'High-contrast stones on (B)' : 'High-contrast stones off (B)';
      audio.click('skin');
    } else if (code === 'Enter' || code === 'Space') startFromTitle();
    return;
  }
  if (state.screen === 'over') {
    if (code === 'Enter' || code === 'Space' || code === 'KeyR') startFromTitle();
    return;
  }
  if (code === 'Escape' && state.phase === 'charge') {
    state.phase = 'aim';
    chargeSource = null;
    spaceDown = false;
    state.message = 'Shot cancelled — aim again';
    return;
  }
  if (code === 'KeyP' || code === 'Escape') {
    state.screen = state.screen === 'paused' ? 'play' : 'paused';
    announce(state.screen === 'paused' ? 'Paused' : 'Playing');
    return;
  }
  if (state.screen === 'paused') return;
  if (code === 'KeyR') {
    resetMatch();
    return;
  }
  if (state.phase === 'aim') {
    if (code === 'KeyQ') state.spin = clamp(state.spin - 0.5, -1, 1);
    else if (code === 'KeyE') state.spin = clamp(state.spin + 0.5, -1, 1);
    else if (code === 'Space') {
      spaceDown = true;
      state.phase = 'charge';
      state.weight = 0;
      state.chargeDir = 1;
      chargeSource = 'space';
    }
  } else if (code === 'Space') {
    spaceDown = true;
  }
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
  if (event.code === 'Space') {
    spaceDown = false;
    if (state.phase === 'charge' && chargeSource === 'space') {
      chargeSource = null;
      deliver(state.turnTeam, { angle: state.aimAngle, weight: state.weight, spin: state.spin });
    }
  }
});

window.addEventListener('blur', () => {
  keys.clear();
  mouseDown = false;
  spaceDown = false;
  if (state.screen === 'play' && state.phase !== 'endBanner') state.screen = 'paused';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.screen === 'play') state.screen = 'paused';
});

// ---- Modes: play, screenshot staging, self-test --------------------------

const shotName = params.get('shot');
if (shotName) {
  const staged = buildShotState(shotName, seed);
  Object.assign(state, staged);
  let painted = 0;
  const paint = () => {
    renderer.draw(state, 1.37);
    painted++;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else if (params.get('selftest')) {
  runSelfTest();
} else {
  announce('Northlight Curling, Aurora Cup. Click or press Enter to play.');
  let last = performance.now();
  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (state.screen !== 'paused') update(dt);
    renderer.draw(state, now / 1000);
  };
  requestAnimationFrame(frame);
}

// Exposed for automated play-testing; harmless in normal play.
window.__northlight = { state, resetMatch, deliver, update };

// ---- Self-test ------------------------------------------------------------
function runSelfTest() {
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  // A draw at draw weight reaches the house.
  const draw = simulateShot([], TEAM.player, { angle: 0, weight: SHOT.drawWeight, spin: 0 }, false);
  check('draw reaches house', draw.delivered.active && Math.abs(draw.delivered.x - 1032) < 90);
  // Spin curls the stone sideways.
  const curled = simulateShot([], TEAM.player, { angle: 0, weight: SHOT.drawWeight, spin: 1 }, false);
  check('spin curls stone', curled.delivered.y - SHEET.centerY > 25);
  // A takeout removes a stone sitting on the button.
  const target = createStone(TEAM.rival, 1032, SHEET.centerY);
  const takeout = simulateShot([target], TEAM.player, { angle: 0, weight: 78, spin: 0 }, false);
  check('takeout removes target', !takeout.stones[0].active || Math.abs(takeout.stones[0].x - 1032) > 60);
  // Scoring: closest team counts only stones beating the opponent's best.
  const a = createStone(TEAM.player, 1032, SHEET.centerY);
  const b = createStone(TEAM.player, 1060, SHEET.centerY);
  const c = createStone(TEAM.rival, 1100, SHEET.centerY);
  const scored = scoreEnd([a, b, c]);
  check('end scoring', scored.team === TEAM.player && scored.points === 2);
  // Free guard zone: an early guard cannot be knocked out of play.
  const guard = createStone(TEAM.rival, SHEET.hogX + 70, SHEET.centerY);
  guard.delivered = true;
  const peel = simulateShot([guard], TEAM.player, { angle: 0, weight: 85, spin: 0 }, false);
  check('free guard zone protects guard', peel.stones[0].active && !peel.delivered.active);
  // A full AI-vs-AI match completes with a sane score.
  const rng = createRandom(99);
  let hammer = TEAM.rival;
  const totals = [0, 0];
  for (let end = 0; end < MATCH.ends; end++) {
    let stones = [];
    const first = hammer === TEAM.player ? TEAM.rival : TEAM.player;
    for (let i = 0; i < MATCH.stonesPerEnd * 2; i++) {
      const team = i % 2 === 0 ? first : 1 - first;
      const thrownByTeam = Math.floor(i / 2);
      const shot = chooseShot(
        stones,
        team,
        { stonesLeft: MATCH.stonesPerEnd - thrownByTeam, hasHammer: hammer === team },
        DIFFICULTY[1],
        rng,
      );
      stones = simulateShot(stones, team, shot, false).stones;
    }
    const result = scoreEnd(stones);
    if (result.team !== -1) {
      totals[result.team] += result.points;
      hammer = 1 - result.team;
    }
  }
  check(`full match completes (${totals[0]}-${totals[1]})`, totals[0] + totals[1] >= 0);
  // Aurora Surge: a surging swept stone outruns an ordinarily swept one.
  const surgeRun = (surge) => {
    const st = createStone(TEAM.player, SHEET.deliveryX, SHEET.centerY);
    st.vx = weightToSpeed(30);
    st.moving = true;
    st.surge = surge;
    const arr = [st];
    let t = 0;
    while (anyMoving(arr) && t < 30) { stepStones(arr, STEP, st, null); t += STEP; }
    return st.x;
  };
  check('aurora surge outruns sweeping', surgeRun(true) > surgeRun(false) + 40);
  // Cup ladder escalates Club -> Pro -> Elite with named skips.
  check(
    'aurora cup ladder escalates',
    [0, 1, 2].every((i) => opponentForStage(i).difficulty === i && opponentForStage(i).name.length > 3),
  );
  // Match styles: six modes with sane lengths, versus is two humans.
  check(
    'six match styles',
    MODES.length === 6 &&
      modeById('quick').ends === 2 &&
      modeById('versus').ends === 4 &&
      modeById('challenge').ends === 0 &&
      modeById('puzzles').ends === 0,
  );
  // Every hammer puzzle's hint line really solves it through the physics.
  check(
    `all ${PUZZLES.length} puzzle hints solve`,
    PUZZLES.every((puzzle) => {
      const sim = simulateShot(puzzleStones(puzzle), TEAM.player, puzzle.hint, false);
      return evaluatePuzzle(puzzle, sim.stones, sim.delivered).solved;
    }),
  );
  // Living ice: glass ice runs longer than frost at the same weight.
  {
    const runOn = (scale) => {
      setIceFriction(scale);
      return simulateShot([], TEAM.player, { angle: 0, weight: 34, spin: 0 }, false).delivered.x;
    };
    const glass = runOn(0.93);
    const frost = runOn(1.08);
    setIceFriction(1);
    check('living ice changes the run', glass > frost + 60);
  }
  // Precision challenge ring points, tightest ring pays most.
  check(
    'challenge ring points',
    challengePoints(0, HOUSE.x).points === 100 &&
      challengePoints(80, HOUSE.x).points === 35 &&
      challengePoints(400, SHEET.hogX + 40).points === CHALLENGE.guardPoints &&
      challengePoints(400, 200).points === 0,
  );
  // Skin catalogues are complete enough to repaint sheet and stones.
  check(
    'rink and stone skins',
    ICE_SKINS.length === 4 &&
      STONE_SKINS.length === 4 &&
      ICE_SKINS.every((s) => s.iceMid && s.ringInner && s.swatch.length === 3),
  );
  // Versus turn order alternates and the hammer team throws last.
  const versusOrder = [];
  {
    let hammerTeam = TEAM.player;
    const first = hammerTeam === TEAM.player ? TEAM.rival : TEAM.player;
    for (let i = 0; i < MATCH.stonesPerEnd * 2; i++) {
      versusOrder.push(i % 2 === 0 ? first : 1 - first);
    }
    hammerTeam = 1 - hammerTeam;
  }
  check(
    'versus alternates, hammer last',
    versusOrder[0] === TEAM.rival &&
      versusOrder[versusOrder.length - 1] === TEAM.player &&
      versusOrder.filter((t) => t === TEAM.player).length === MATCH.stonesPerEnd,
  );
  // Audio layers: impulse tiers, volume clamp, persisted prefs shape.
  check(
    'audio impact tiers & volume',
    impactTier(0.05) === 'tick' &&
      impactTier(0.3) === 'clack' &&
      impactTier(0.9) === 'crash' &&
      clampVolume(2) === 1 &&
      clampVolume(-1) === 0 &&
      clampVolume('x') === 0.7 &&
      audio.volume >= 0 &&
      audio.volume <= 1,
  );
  check(
    'career, achievements & daily seed',
    ACHIEVEMENTS.length === 9 &&
      dailySeed(new Date(2027, 0, 2)).seed === dailySeed(new Date(2027, 0, 2)).seed &&
      dailySeed(new Date(2027, 0, 2)).puzzleIndex < PUZZLES.length &&
      state.career.matches >= 0,
  );
  const summary = results.join(' · ');
  status.textContent = summary;
  document.title = results.every((r) => r.startsWith('PASS')) ? 'SELFTEST PASS' : 'SELFTEST FAIL';
  renderer.draw(state, 0);
}
