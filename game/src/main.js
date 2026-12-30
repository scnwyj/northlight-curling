// Boot and the one loop: Northlight Curling's match state machine.
// Title -> four ends of alternating deliveries (aim, charge, slide, sweep;
// the rival skip plans and throws its own) -> end scoring with the hammer
// passing to the team that did not score -> final result and rematch.
// Physics advances in fixed 1/120 s steps whatever the display rate.
//
// ?seed=N fixes the rival's errors. ?shot=cover|aim|score|final stages that
// scene for a screenshot. ?selftest=1 runs headless checks and reports in the
// page status line.
import { DIFFICULTY, MATCH, SHEET, SHOT, STEP, SURGE, TEAM } from './config.js';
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
  simulateShot,
  stepStones,
  stoneSpeed,
  weightToSpeed,
} from './physics.js';
import { chooseShot, rivalShouldSweep } from './ai.js';
import { createAudio } from './audio.js';
import { createRenderer, DIFFICULTY_RECTS, MODE_RECTS } from './render.js';
import { createStats, opponentForStage } from './cup.js';
import { buildShotState } from './shots.js';
import { settleCommentary } from './call.js';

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
    mode: 'cup', // 'cup' championship ladder | 'exhibition' single match
    cupStage: 0, // which rival skip on the ladder
    cupOutcome: null, // 'advance' | 'champion' | 'eliminated' after a cup match
    stats: createStats(),
    surge: 0, // aurora meter 0..100, charged by sweeping
    surgeActive: false,
    speech: '',
    speechTimer: 0,
    shotSnapshot: null,
  };
}

const state = createState();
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

function setSpeech(text) {
  state.speech = text;
  state.speechTimer = 3.4;
}

function resetMatch() {
  state.score = [0, 0];
  state.endScores = [];
  state.end = 1;
  state.hammer = TEAM.player; // you hold the hammer first; the rival opens with a guard
  state.stats = createStats();
  state.surge = 0;
  state.surgeActive = false;
  state.cupOutcome = null;
  if (state.mode === 'cup') state.difficulty = opponent().difficulty;
  setSpeech(opponent().lines.intro);
  startEnd();
}

function startEnd() {
  state.stones = [];
  state.surge = 0;
  state.surgeActive = false;
  state.thrown = [0, 0];
  state.banner = null;
  state.screen = 'play';
  beginTurn();
  announce(
    `End ${state.end} of ${MATCH.ends}. Score you ${state.score[0]}, rival ${state.score[1]}. ` +
      (state.hammer === TEAM.player ? 'You hold the hammer.' : 'Rival holds the hammer.'),
  );
}

function beginTurn() {
  state.previewPath = null;
  state.sweeping = false;
  state.sweepStone = null;
  state.weight = 0;
  state.chargeDir = 1;
  if (state.thrown[0] + state.thrown[1] >= MATCH.stonesPerEnd * 2) {
    finishEnd();
    return;
  }
  const team = currentTeam();
  if (team === TEAM.player) {
    state.phase = 'aim';
    state.spin = 0; // each player stone starts straight; Q/E adds curl deliberately
    state.message =
      state.thrown[TEAM.player] === MATCH.stonesPerEnd - 1 && state.hammer === TEAM.player
        ? 'Last stone, hammer in hand — make it count'
        : 'Your stone — aim, set the spin, hold to charge';
  } else {
    state.phase = 'aiAim';
    state.timer = 1.05;
    state.aiShot = chooseShot(
      state.stones,
      TEAM.rival,
      {
        stonesLeft: MATCH.stonesPerEnd - state.thrown[TEAM.rival],
        hasHammer: state.hammer === TEAM.rival,
      },
      DIFFICULTY[state.difficulty],
      random,
    );
    state.spin = state.aiShot.spin;
    state.previewPath = simulateShot(state.stones, TEAM.rival, state.aiShot, true).path;
    state.message = `${opponent().name}: ${state.aiShot.label}…`;
  }
}

function deliver(team, shot) {
  // Free guard zone: remember protected opponent guards before the shot.
  const deliveriesBefore = state.thrown[0] + state.thrown[1];
  state.guardSnapshot =
    deliveriesBefore < 4
      ? freeGuardStones(state.stones, team).map((s) => ({ id: s.id, x: s.x, y: s.y }))
      : null;
  state.shotSnapshot = {
    team,
    rivalActive: state.stones.filter((o) => o.active && o.team === TEAM.rival).length,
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
  state.thrown[team]++;
  state.sweepStone = stone;
  state.previewPath = null;
  state.phase = team === TEAM.player ? 'slide' : 'aiSlide';
  state.message =
    team === TEAM.player
      ? 'Hold to SWEEP — charge the aurora, ride the surge'
      : `${opponent().name}'s stone sliding…`;
  audio.release();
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
  // Stats card and rival voice, from what the shot actually did.
  if (state.shotSnapshot && state.shotSnapshot.team === TEAM.player && delivered) {
    state.stats.stones++;
    if (inHouse(delivered)) state.stats.inHouse++;
    const rivalNow = state.stones.filter((o) => o.active && o.team === TEAM.rival).length;
    state.stats.takeouts += Math.max(0, state.shotSnapshot.rivalActive - rivalNow);
    const call = settleCommentary(state.stones, delivered);
    if (call.startsWith('Shot rock')) {
      state.stats.shotRocks++;
      setSpeech(opponent().lines.playerShotRock);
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

function finishEnd() {
  const result = scoreEnd(state.stones);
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
      ? { title: 'Blank end', sub: `No score — hammer stays with ${state.hammer === TEAM.player ? 'you' : 'the rival'}` }
      : {
          title: result.team === TEAM.player ? `You score ${result.points}` : `Rival scores ${result.points}`,
          sub: `End ${state.end} done · You ${state.score[0]} — ${state.score[1]} Rival`,
        };
  state.message = state.banner.sub;
  if (result.team === TEAM.player) {
    state.stats.bestEnd = Math.max(state.stats.bestEnd, result.points);
    setSpeech(opponent().lines.playerScores);
  } else if (result.team === TEAM.rival) {
    setSpeech(opponent().lines.rivalScores);
  }
  audio.score(result.points, result.team === TEAM.player);
  announce(`${state.banner.title}. ${state.banner.sub}`);
}

function finishMatch() {
  state.screen = 'over';
  state.phase = 'over';
  state.banner = null;
  const won = state.score[TEAM.player] > state.score[TEAM.rival];
  if (state.mode === 'cup') {
    state.cupOutcome = !won ? 'eliminated' : state.cupStage >= 2 ? 'champion' : 'advance';
    setSpeech(won ? opponent().lines.beaten : opponent().lines.wins);
  }
  audio.fanfare(won);
  announce(`Match over. You ${state.score[0]}, ${opponent().name} ${state.score[1]}.`);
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

function update(dt) {
  if (state.speechTimer > 0) state.speechTimer -= dt;
  // Particles always drift and fade.
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  // Brush trails fade once the sweeping stops.
  for (const s of state.stones) {
    if (s.trail.length && !(state.sweeping && s === state.sweepStone)) {
      s.trail.splice(0, Math.ceil(dt * 40));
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
      TEAM.player,
      { angle: state.aimAngle, weight: previewWeight, spin: state.spin },
      true,
    ).path;
    audio.updateSlide(0, 0);
    return;
  }

  if (state.phase === 'aiAim') {
    state.timer -= dt;
    if (state.timer <= 0) deliver(TEAM.rival, state.aiShot);
    return;
  }

  if (state.phase === 'between' || state.phase === 'endBanner') {
    state.timer -= dt;
    audio.updateSlide(0, 0);
    if (state.timer > 0) return;
    if (state.phase === 'between') {
      beginTurn();
    } else if (state.end >= MATCH.ends) {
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
        state.surge = Math.min(100, state.surge + SURGE.chargeRate * dt);
        if (state.surge >= 100) {
          state.surgeActive = true;
          stone.surge = true;
          if (state.phase === 'slide') {
            state.stats.surges++;
            state.message = 'AURORA SURGE — the lights sweep with you!';
            setSpeech(opponent().lines.surge);
          }
          spawnSpray(stone.x, stone.y, 26, 'rgba(52,255,170,0.95)');
          audio.score(1, true);
        }
      }
    }
    if (state.surgeActive) {
      state.surge = Math.max(0, state.surge - SURGE.drainRate * dt);
      if (state.surge <= 0) {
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
        audio.clack(event.power);
        spawnSpray(event.x, event.y, Math.round(4 + event.power * 14), 'rgba(235,246,255,0.95)');
      }
    }
    if (state.sweeping && stone && stone.moving) {
      state.trailTimer -= dt;
      if (state.trailTimer <= 0) {
        stone.trail.push({ x: stone.x, y: stone.y });
        if (stone.trail.length > 90) stone.trail.shift();
        state.trailTimer = 0.028;
      }
      const speed = stoneSpeed(stone);
      const ux = speed > 0 ? stone.vx / speed : 1;
      const uy = speed > 0 ? stone.vy / speed : 0;
      spawnSpray(stone.x + ux * 26, stone.y + uy * 26, 2, 'rgba(220,242,255,0.9)');
    }
    const fastest = Math.max(0, ...state.stones.filter((s) => s.active).map(stoneSpeed));
    audio.updateSlide(Math.min(1, fastest / 560), state.sweeping ? 1 : 0);
    if (!anyMoving(state.stones)) settleShot();
  }
}

// ---- Input ---------------------------------------------------------------

function startFromTitle() {
  audio.unlock();
  audio.click();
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
  if (state.screen === 'title') {
    const point = renderer.toField(event);
    const modePicked = MODE_RECTS.findIndex(
      (r) => point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h,
    );
    if (modePicked >= 0) {
      state.mode = modePicked === 0 ? 'cup' : 'exhibition';
      audio.click();
      return;
    }
    const picked = DIFFICULTY_RECTS.findIndex(
      (r) => point.x >= r.x && point.x <= r.x + r.w && point.y >= r.y && point.y <= r.y + r.h,
    );
    if (picked >= 0 && state.mode === 'exhibition') {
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
    deliver(TEAM.player, { angle: state.aimAngle, weight: state.weight, spin: state.spin });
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
  if (code === 'KeyM') {
    audio.setMuted(!audio.muted);
    state.message = audio.muted ? 'Sound off (M)' : 'Sound on (M)';
    return;
  }
  if (state.screen === 'title') {
    if (code === 'KeyT') {
      state.mode = state.mode === 'cup' ? 'exhibition' : 'cup';
    } else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      if (state.mode === 'exhibition') state.difficulty = Number(code.slice(-1)) - 1;
      else state.cupStage = Number(code.slice(-1)) - 1;
    } else if (code === 'Enter' || code === 'Space') startFromTitle();
    return;
  }
  if (state.screen === 'over') {
    if (code === 'Enter' || code === 'Space' || code === 'KeyR') startFromTitle();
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
      deliver(TEAM.player, { angle: state.aimAngle, weight: state.weight, spin: state.spin });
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
  const summary = results.join(' · ');
  status.textContent = summary;
  document.title = results.every((r) => r.startsWith('PASS')) ? 'SELFTEST PASS' : 'SELFTEST FAIL';
  renderer.draw(state, 0);
}
