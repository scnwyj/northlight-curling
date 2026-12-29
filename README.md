# Northlight Curling

[![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/scnwyj/northlight-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

An original curling game in plain static files — no build step, no libraries,
no network requests. Four ends, five stones per team per end, against a rival
skip that plans guards, draws, freezes and takeouts by simulating shots with
the game's own physics. Real curling rules where they make the game deeper:
hammer passes to the team that did not score, a blank end keeps it, stones
short of the hog line are removed, and early guards are protected by the
free guard zone — draw behind them, then fight for the house.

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
physics, ai, audio, render, shots, main), `screenshots/` holds real renders
of the game, `main.ts` copies both to `/output` and writes `dossier.json`
via the vendored make.fun library in `vendor/`. MIT licensed; see LICENSE.
