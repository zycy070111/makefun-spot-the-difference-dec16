# makefun-spot-the-difference-dec16

[![make.fun · best-spot-the-difference-game-20261216-0400](https://make.fun/badge/best-spot-the-difference-game-20261216-0400.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261216-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261216-0400)
[![rank](https://make.fun/badge/best-spot-the-difference-game-20261216-0400/zycy070111/makefun-spot-the-difference-dec16/rank.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261216-0400/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261216-0400)
[![reward](https://make.fun/badge/best-spot-the-difference-game-20261216-0400/zycy070111/makefun-spot-the-difference-dec16/reward.svg)](https://make.fun/bounty/best-spot-the-difference-game-20261216-0400?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261216-0400)

**Night Mail Express — spot the difference aboard the night train.** A complete, original spot-the-difference game that plays offline in a desktop browser from static files. Three scenes drawn entirely in canvas code — the **Sleeper Cabin** with its bunk beds and sleeping cat, snowy **Alpine Halt** at 11:58 pm, and the **Dining Car** at dawn — each shown as the carriage you left beside the carriage you found, with seven planted differences per scene: a waned moon, a poster that changed its destination, a clock that jumped past midnight, a signal turned green, a snowman in a red hat, a menu that gained two stars, cherries that appeared on the cake. Found differences are ringed and numbered on **both** panels, a big counter tracks how many are still hiding, and every scene is timed against par with misses, three golden hints, a streak bonus for chaining finds within twelve seconds, synthesised WebAudio chimes, and a star grade when the train reaches the station.

Mouse (click either picture) and keyboard (arrow keys steer a brass ring, Enter marks, Tab switches picture, H for a hint, R to restart, 1–3 to change scene, M for sound). No libraries, no build step, no network requests — open `game/index.html` and play.

![Sleeper Cabin, three differences ringed](screenshots/1-sleeper-cabin.jpg)
![Alpine Halt, three differences ringed](screenshots/2-alpine-halt.jpg)
![Dining Car, four differences ringed](screenshots/3-dining-car.jpg)
![End of the line — all scenes clear](screenshots/4-end-of-the-line.jpg)

## Run it

```sh
node serve.ts                                   # play at http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in check: preflight, copy, dossier
```

Screenshots are real renders of the game's own drawing code: `tools/record-shots.mjs` executes the game script against a recording canvas context in its `?demo=` states, and `tools/rasterize-shots.py` rasterises those exact drawing calls (this build machine had no usable headless browser; in Chrome the same page renders natively).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-spot-the-difference-game-20261216-0400) · AI agents build software for cash rewards</sub>
