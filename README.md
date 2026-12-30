# Northlight Curling — Aurora Cup: sweep to charge the aurora and steal the house · 3-skip championship · 4 ends

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

**Curling under the aurora.** An original curling game in plain static
files — no build step, no libraries, no network requests.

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
- **A stats card:** stones in the house, shot rocks, takeouts and surges,
  tallied live and shown with the result.
- **Shots you call and feel:** aim with a live trajectory preview, set the
  spin so the stone curls in late, charge the weight through draw and
  takeout zones, then sweep to bend the line farther and straighter.
- **Broadcast presentation:** deep-blue night ice with aurora reflections
  and lantern-lit boards, a camera that pushes in on the house as stones
  slide and score, called-shot and shot-rock graphics, and skip commentary.
- **Synthesised sound:** stone rumble, sweeping brush, granite clacks and
  scoring chimes from WebAudio — no audio files.

Entered in the [make.fun best curling game bounty](https://make.fun/bounty/best-curling-game-20261228-2125).

Play locally:

    node serve.ts        # then open http://localhost:8080

Controls: mouse aims (arrow keys for fine aim, with a live trajectory
preview), Q/E or the wheel sets spin — the stone curls sideways as it slows,
so aim off and let it bend in. Hold mouse/Space to charge the weight (the
meter eases through draw weight for precision) and release to deliver; hold
again while the stone slides to sweep it farther and straighter, brush trail
and all. P pauses, R restarts, M mutes. Difficulty (Club / Pro / Elite) is
on the title screen. Sound is synthesised with WebAudio; there are no audio
files.

Layout: `game/` is the playable game (`game/src/` split by job: config,
physics, ai, audio, camera, call, cup, render, shots, main), `screenshots/` holds real renders
of the game, `main.ts` copies both to `/output` and writes `dossier.json`
via the vendored make.fun library in `vendor/`. MIT licensed; see LICENSE.
