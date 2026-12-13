# Emberwick — The Lantern Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/mjj393632-cloud/maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/mjj393632-cloud/maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Guide a lantern wisp through eight procedurally grown hedge mazes to the
golden gate. The maze is always in view and the gate always marked, but the
parchment map only fills where you have walked. Shades hunt you by the
shortest corridor and a touch costs five seconds; bramble gates bar the true
path until you find their keys in the dead ends; ember shards tempt you off
the route and every fourth one earns a flare, which lights the true path for
a few seconds. Every run is timed against par and counted in steps, shards
and catches, and each level earns up to three stars.

Walk with WASD or the arrow keys, or click (or hold) a corridor and the wisp
path-walks there. Space burns a flare, B toggles breadcrumbs, R restarts the
level, P pauses, M mutes. All art is drawn on canvas and every sound is
synthesized with WebAudio — the game ships no assets and loads nothing.

## Play it

```sh
node serve.ts        # then open http://localhost:8080
```

`game/` is plain static files: any static HTTP server can serve it, and it
plays offline in desktop Chrome.

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory and writes `dossier.json` with the vendored make.fun
library in `vendor/makefun-game.ts`.

## Layout

- `game/src/maze.js` — hedge-maze carving, braiding, and where gates, keys,
  shards and shades are placed
- `game/src/pathfind.js` — breadth-first routes for click-to-move, flares
  and shade hunting
- `game/src/levels.js` — the eight mazes and their pressure
- `game/src/render.js` — the dusk board, hedges, wisp, shades and minimap
- `game/src/input.js` — keyboard and mouse intentions
- `game/src/audio.js` — procedural WebAudio sound
- `game/src/main.js` — state, simulation, HUD and screenshot states

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
