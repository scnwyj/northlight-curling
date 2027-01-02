# Northlight Curling — sweep to charge the aurora: 12 hammer puzzles, Aurora Cup, 2-player · ghost replay, live telemetry, living ice

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

**Curling under the aurora.** Six modes, one physics engine: aim preview,
the rival planner, puzzle hint lines and the ghost replay all simulate with
the same `physics.js`, so what the preview shows is what the sheet does.
An original curling game in plain static files — no build step, no
libraries, no network requests.

- **A real match:** four ends, five stones per team per end, hammer passing
  to the team that did not score, blank ends keeping it, hog-line and
  free-guard-zone rules enforced.
- **Aurora Surge, the signature mechanic:** sweeping charges the aurora
  meter; at full charge the stone surges — friction drops hard and the line
  holds almost straight while the meter drains. Sweep early to bank charge,
  then ride the surge through the house to steal shot rock.
- **The Aurora Cup:** a three-skip championship ladder — Maren Holt the
  Lantern Keeper, Soren Vale the Signal Caller, Ylva Brandt the Aurora
  Champion — each a named rival with a voice, calling shots and reacting as
  you climb. Exhibition mode plays a single match at your chosen strength.
- **A rival skip that thinks:** it plans guards, draws, freezes and takeouts
  by simulating shots with the game's own physics, at three strengths.
- **Six match styles:** the Aurora Cup ladder, a 2-end Quick Match, the
  Classic 4-end exhibition, **local 2-player versus** (hotseat pass-and-play,
  amber vs violet, hammer rules for both humans), a **Precision
  Challenge** — six stones at the button for ring points (100/60/35/20),
  stones staying live so you can nudge your own closer — and **12 Hammer
  Puzzles**: preset ends, one stone in hand, a named objective (takeout and
  stay, draw behind the guard, lay the freeze, blank the end, steal two…)
  judged with a three-star verdict that persists between visits. Press H
  for a hint line — a solving shot found by searching the game's own
  physics, so it truly works if you match its weight and spin.
- **Shots you call and feel:** aim with a live trajectory preview, set the
  spin so the stone curls in late, charge the weight through draw and
  takeout zones, then sweep to bend the line farther and straighter.
- **Living ice:** the sheet changes character every end — Glass Ice runs
  long, a Frosty Sheet bites and curls late, Aurora Melt is a touch quick,
  Championship Ice is true. Physics, aim preview and the rival planner all
  read the same ice, so what the preview shows is what the sheet does.
- **Ghost replay & live telemetry:** your last stone's line stays on the
  sheet as a dashed ghost re-running itself while you aim the next one
  (G toggles), and a broadcast telemetry chip tracks the sliding stone's
  speed, distance to the button and spin in real time.
- **Broadcast presentation:** deep-blue night ice with aurora reflections
  and lantern-lit boards, a camera that pushes in on the house as stones
  slide and score, called-shot and shot-rock graphics, skip commentary,
  and a how-to-play overlay on H.
- **Synthesised granite-clack audio:** layered impacts by impulse — light
  tick, classic clack, takeout crash with ice shards and a body thump, each
  randomly detuned — plus sliding rumble that follows stone speed, brush
  hiss, an aurora hum while surging, hog-line / steal / blank / takeout /
  puzzle-star event chimes, and a quiet aurora-pad + wind ambience. All
  WebAudio, no audio files; M mutes, +/- steps the persisted volume.

- **Career & achievements:** wins, cups and nine achievements persist
  between visits and show on the title screen; **D** starts the daily
  challenge (same sheet for everyone, new each midnight), **A** spectates
  an AI-vs-AI demo, **B** switches to high-contrast stones.
- **Rink & stone skins:** four sheets (Aurora Night, Cabin Amber, Glacier
  Day, Neon Arena) and four stone sets (Classic Caps, Gold Trim, Aurora
  Glass, Raw Granite), picked on the title screen and remembered between
  visits. Cosmetic only — the same shot plays the same on every sheet.
- **Impact feel:** collision sparks and shockwave rings scaled by the hit,
  a granite thump under hard clacks, camera shake, TAKEOUT! call-outs,
  confetti over a scored end, fading slide wakes behind every stone and an
  aurora-coloured trail while surging.
- **A stats card:** stones in the house, shot rocks, takeouts and surges,
  tallied live and shown with the result.

Entered in the [make.fun best curling game bounty](https://make.fun/bounty/best-curling-game-20261228-2125).

Play locally:

    node serve.ts        # then open http://localhost:8080

Controls: mouse aims (arrow keys for fine aim, with a live trajectory
preview and your last stone's ghost line), Q/E or the wheel sets spin — the stone curls sideways as it slows,
so aim off and let it bend in. Hold mouse/Space to charge the weight (the
meter eases through draw weight for precision) and release to deliver; hold
again while the stone slides to sweep it farther and straighter, brush trail
and all. P pauses, R restarts, M mutes, +/- steps volume, G toggles the ghost, H opens help
(in puzzles, H shows the hint line). On the title screen pick the match
style, rival strength (Club / Pro / Elite) and skins — or press T for mode,
C/V to cycle skins, D for the daily challenge, A for an AI demo, B for
high-contrast stones. Tied matches go to an extra end. Sound is synthesised with WebAudio; there are no audio
files.

Layout: `game/` is the playable game (`game/src/` split by job: config,
physics, ai, audio, camera, call (commentary), cup, puzzles, progress
(career/achievements/daily), skins, render, shots (screenshot scenes),
random, main), `screenshots/` holds real renders
of the game, `main.ts` copies both to `/output` and writes `dossier.json`
via the vendored make.fun library in `vendor/`. MIT licensed; see LICENSE.
