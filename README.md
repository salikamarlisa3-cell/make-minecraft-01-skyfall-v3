# SKYFALL

[![Competition](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![Rank](https://make.fun/badge/make-minecraft-01/salikamarlisa3-cell/make-minecraft-01-skyfall-v3/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![Reward](https://make.fun/badge/make-minecraft-01/salikamarlisa3-cell/make-minecraft-01-skyfall-v3/reward.svg)](https://make.fun/bounty/make-minecraft-01)

**SKYFALL** is a 3D voxel sandbox for the desktop browser: two floating islands face each other across a violet dusk, the turf-topped **Lowland** below and the upside-down **Skyland** above.
The twist is named in the title and always on the HUD: **gravity auto-flips every 45 seconds** — the last five warn, then the world rolls 180° and you fall up onto the Skyland's ceiling or back down to the Lowland.
Collect the **six sunshards** (three grow on each island, so the flip clock forces you between them) and carry them to the **beacon at the Lowland camp**.
Each delivered shard scores 100, plus a placement bonus for every block you build and a time bonus at the end; six deliveries win.
Three hearts: falling into the void costs one heart and returns you to the camp of whichever island gravity currently pulls toward.
A roof in one gravity is a floor in the other, so the builds worth making work in both directions.
**Controls:** WASD move · mouse look (click to lock) · Space jump · left click mine · right click place · 1–5 pick a block · R restart.
Seeded islands (every screenshot uses seed 7), procedural canvas textures, merged voxel meshing with hidden-face culling, fog, and synthesised WebAudio sound.
The game is plain static files under `game/` and loads nothing over the network: `node take-shots.mjs` stages the four scenes in headless Chromium from `?shot=cover|title|flip|beacon&seed=7`.
Run it with any static server rooted at `game/`, or hand it in with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.
