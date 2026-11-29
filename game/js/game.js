// SKYFALL's rules wired together: one fixed-step loop, pointer-lock look,
// walking and mining and placing, the six sunshards, the beacon's deliveries,
// hearts, score, and the staged scenes behind ?shot=cover|title|flip|beacon.

import {
  generateWorld, cellKey, GOAL_SHARDS, STARTING_BLOCKS, BLOCKS, AIR, CRYSTAL,
} from './worldgen.js';
import { createAtlas, BLOCK_COLORS } from './textures.js';
import { createView } from './render.js';
import { createLook, createPlayer, raycastVoxel, canPlaceAt, forwardOf, rightOf } from './player.js';
import { createFlip, updateFlip, resetFlip, FLIP_SECONDS } from './flip.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';

const STEP = 1 / 60;
const MAX_STEPS = 5;

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : (Date.now() ^ 0x5f3759df) >>> 0;

const canvas = document.getElementById('stage');
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
if (shotName) document.documentElement.classList.add('shotmode');

const world = generateWorld(seed);
const atlas = createAtlas(seed);
const view = createView(canvas, world, atlas);
const hud = createHud();
const audio = createAudio();
const flip = createFlip();
const playerCtrl = createPlayer(world);
const player = playerCtrl.player;
const { look, lock } = createLook(canvas);

const slots = STARTING_BLOCKS.map((entry) => ({
  id: entry.id,
  name: BLOCKS[entry.id].name,
  color: BLOCK_COLORS[entry.id],
}));

const run = {
  mode: 'title',
  elapsed: 0,
  score: 0,
  delivered: 0,
  carried: 0,
  hearts: 3,
  placements: 0,
  selected: 0,
  inventory: {},
  deliveryTimer: 0,
  invuln: 0,
  mineCooldown: 0,
  placeCooldown: 0,
  stepMark: 0,
  timeBonus: 0,
};

const keys = new Set();
const wish = { x: 0, z: 0 };
const forward = { x: 0, z: 0 };
const right = { x: 0, z: 0 };

function fillInventory() {
  run.inventory = {};
  for (const entry of STARTING_BLOCKS) run.inventory[entry.id] = entry.count;
}

function resetRun() {
  world.generate(seed);
  view.rebuild();
  resetFlip(flip);
  fillInventory();
  Object.assign(run, {
    mode: 'title',
    elapsed: 0,
    score: 0,
    delivered: 0,
    carried: 0,
    hearts: 3,
    placements: 0,
    selected: 0,
    deliveryTimer: 0,
    invuln: 0,
    mineCooldown: 0,
    placeCooldown: 0,
    timeBonus: 0,
  });
  playerCtrl.place(world.spawnPoint('low'), flip.gravitySign);
  look.yaw = 0.18;
  look.pitch = -0.05;
  look.invert = 1;
  hud.hideEnd();
  hud.setPlaying(false);
  hud.showTitle(true);
  view.setHeld(STARTING_BLOCKS[0].id);
  run.stepMark = 0;
  view.setHighlight(null);
  hud.update(hudState());
}

function hudState() {
  return {
    delivered: run.delivered,
    carried: run.carried,
    score: run.score,
    hearts: run.hearts,
    remaining: flip.remaining,
    warning: flip.warning,
    rolling: flip.rolling,
    gravitySign: flip.gravitySign,
    flips: flip.flips,
    selected: run.selected,
    slots,
    inventory: run.inventory,
  };
}

function startRun() {
  run.mode = 'play';
  hud.showTitle(false);
  hud.setPlaying(true);
  hud.setBanner('SKYFALL', 'MINE THE SIX SUNSHARDS — THE SKY TURNS OVER EVERY 45s', 'flip');
  hud.toast('THREE SUNSHARDS GROW ON EACH ISLAND');
}

function respawn() {
  const point = world.spawnPoint(flip.gravitySign < 0 ? 'low' : 'sky');
  playerCtrl.place(point, flip.gravitySign);
  look.yaw = 0;
  look.pitch = -0.05;
  run.invuln = 1.4;
  if (run.hearts <= 0) lose();
}

function win() {
  if (run.mode !== 'play') return;
  run.timeBonus = Math.max(0, 240 - Math.floor(run.elapsed) * 2);
  run.score += run.timeBonus;
  run.mode = 'won';
  hud.setPlaying(false);
  hud.clearBanner();
  hud.showEnd('won', {
    score: run.score,
    breakdown: [
      { label: 'SUNSHARDS DELIVERED', value: `${run.delivered} × 100` },
      { label: 'PLACEMENT BONUS', value: `+${run.placements * 5}` },
      { label: 'TIME BONUS', value: `+${run.timeBonus}` },
    ],
  });
  hud.update(hudState());
  audio.win();
  if (document.pointerLockElement) document.exitPointerLock?.();
}

function lose() {
  if (run.mode === 'lost') return;
  if (run.hearts > 0) run.hearts = 0;
  run.mode = 'lost';
  hud.setPlaying(false);
  hud.clearBanner();
  hud.showEnd('lost', {
    score: run.score,
    breakdown: [
      { label: 'SUNSHARDS DELIVERED', value: `${run.delivered} × 100` },
      { label: 'PLACEMENT BONUS', value: `+${run.placements * 5}` },
      { label: 'HEARTS LEFT', value: `${run.hearts}` },
    ],
  });
  hud.update(hudState());
  audio.lose();
  if (document.pointerLockElement) document.exitPointerLock?.();
}

// ---------------------------------------------------------------- look + target

function eyePoint() {
  return playerCtrl.eyePosition(flip.roll);
}

function lookDirection() {
  const cp = Math.cos(look.pitch);
  return {
    x: -Math.sin(look.yaw) * cp,
    y: Math.sin(look.pitch),
    z: -Math.cos(look.yaw) * cp,
  };
}

let target = null;

function updateTarget() {
  if (run.mode !== 'play') {
    target = null;
    view.setHighlight(null);
    return;
  }
  const eye = eyePoint();
  const dir = lookDirection();
  target = raycastVoxel(world, eye, dir, 6.1);
  view.setHighlight(target);
}

// ---------------------------------------------------------------- actions

function mine() {
  if (run.mode !== 'play' || run.mineCooldown > 0) return;
  updateTarget();
  if (!target || world.isBeaconCrystal(target.x, target.y, target.z)) {
    if (target) hud.toast('THE BEACON HOLDS ITS SHARD');
    return;
  }
  const { x, y, z } = target;
  const id = world.get(x, y, z);
  if (id === AIR) return;
  const color = BLOCK_COLORS[id] ?? '#ffd166';
  world.set(x, y, z, AIR);
  view.rebuild();
  view.flashBlock(x, y, z, color);
  view.burst(x + 0.5, y + 0.5, z + 0.5, color, 16, 3.4);
  audio.mine();
  hud.pulseCrosshair();
  run.mineCooldown = 0.16;

  const shard = world.shardAt.get(cellKey(x, y, z));
  if (shard && !shard.taken) {
    shard.taken = true;
    run.carried++;
    run.score += 0;
    audio.shardChime();
    hud.toast(`SUNSHARD COLLECTED — ${run.carried} IN HAND`);
    view.burst(x + 0.5, y + 1.1, z + 0.5, '#ffd166', 22, 2.4);
  } else if (id === CRYSTAL && !shard) {
    hud.toast('A LAMP SHARD — NOT PART OF THE SIX');
  } else if (id in run.inventory) {
    run.inventory[id] = Math.min(99, (run.inventory[id] ?? 0) + 1);
  }
  target = null;
  view.setHighlight(null);
}

function place() {
  if (run.mode !== 'play' || run.placeCooldown > 0) return;
  updateTarget();
  if (!target || (target.nx === 0 && target.ny === 0 && target.nz === 0)) return;
  const item = slots[run.selected];
  if (!item) return;
  if ((run.inventory[item.id] ?? 0) <= 0) {
    hud.toast(`NO ${item.name.toUpperCase()} LEFT — MINE SOME`);
    audio.click();
    return;
  }
  const x = target.x + target.nx;
  const y = target.y + target.ny;
  const z = target.z + target.nz;
  if (!canPlaceAt(world, x, y, z) || playerCtrl.intersectsBlock(x, y, z)) return;
  world.set(x, y, z, item.id);
  view.rebuild();
  run.inventory[item.id]--;
  run.placements++;
  run.score += 5;
  view.flashBlock(x, y, z, item.color);
  view.burst(x + 0.5, y + 0.5, z + 0.5, item.color, 10, 2.2);
  audio.place();
  run.placeCooldown = 0.14;
  target = null;
  view.setHighlight(null);
}

function deliverIfAtBeacon() {
  if (run.carried <= 0 || run.deliveryTimer > 0) return;
  const up = -flip.gravitySign;
  const px = player.pos.x;
  const py = player.pos.y + up * 0.9;
  const pz = player.pos.z;
  const horizontal = Math.hypot(px - world.beacon.x, pz - world.beacon.z);
  if (horizontal > 3.1 || Math.abs(py - world.beacon.y) > 5) return;
  run.carried--;
  run.delivered++;
  run.score += 100;
  run.deliveryTimer = 0.34;
  audio.deliver();
  view.burst(world.beacon.x, world.beacon.y + 0.4, world.beacon.z, '#ffd166', 26, 3.0);
  view.flashBlock(0, 3, 0, '#ffd166');
  hud.toast(`+100 — SUNSHARD ${run.delivered} OF ${GOAL_SHARDS} DELIVERED`);
  if (run.delivered >= GOAL_SHARDS) win();
  else hud.setBanner('BEACON FED', `${run.delivered} / ${GOAL_SHARDS} SUNSHARDS — KEEP GOING`, 'flip');
}

// ---------------------------------------------------------------- input

function refreshWish() {
  let f = 0;
  let s = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  forwardOf(look.yaw, forward);
  rightOf(look.yaw, -flip.gravitySign, right);
  wish.x = forward.x * f + right.x * s;
  wish.z = forward.z * f + right.z * s;
  const length = Math.hypot(wish.x, wish.z);
  if (length > 1) {
    wish.x /= length;
    wish.z /= length;
  }
}

window.addEventListener('keydown', (event) => {
  audio.unlock();
  if (event.code === 'KeyR' && !event.repeat) {
    resetRun();
    startRun();
    return;
  }
  if (/^Digit[1-5]$/.test(event.code)) {
    run.selected = Number(event.code.slice(5)) - 1;
    view.setHeld(slots[run.selected].id);
    return;
  }
  if (event.code === 'Space') {
    keys.add('Space');
    event.preventDefault();
    return;
  }
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    keys.add(event.code);
    event.preventDefault();
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('mousedown', (event) => {
  audio.unlock();
  if (run.mode === 'title') {
    startRun();
    lock();
    return;
  }
  if (run.mode !== 'play') return;
  if (!look.locked) {
    lock();
    return;
  }
  if (event.button === 0) mine();
  if (event.button === 2) place();
});

document.addEventListener('pointerlockchange', () => {
  hud.setLockHint(run.mode === 'play' && document.pointerLockElement !== canvas);
});

// ---------------------------------------------------------------- stepping

function stepGame(dt) {
  if (run.mode !== 'play') return;
  run.elapsed += dt;
  run.mineCooldown = Math.max(0, run.mineCooldown - dt);
  run.placeCooldown = Math.max(0, run.placeCooldown - dt);
  run.deliveryTimer = Math.max(0, run.deliveryTimer - dt);
  run.invuln = Math.max(0, run.invuln - dt);

  updateFlip(flip, dt, {
    onWarnTick: (second) => audio.warnTick(second),
    onRollStart: () => {
      audio.flipWhoosh();
      hud.setBanner('GRAVITY FLIP', 'THE SKY IS THE FLOOR NOW', 'flip');
    },
    onGravityFlip: () => {
      audio.flipImpact();
      const up = -flip.gravitySign;
      view.burst(player.pos.x, player.pos.y + up * 1.0, player.pos.z, '#ffd166', 20, 3.6);
    },
    onRollEnd: () => hud.clearBanner(),
  });

  look.invert = -flip.gravitySign;

  refreshWish();
  const jump = keys.has('Space');
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  playerCtrl.update(dt, wish, jump, sprint, flip.gravitySign);

  const stepMark = Math.floor(player.walk / Math.PI);
  if (player.onGround && player.speed > 1.4 && stepMark !== run.stepMark) {
    run.stepMark = stepMark;
    audio.step();
  }

  deliverIfAtBeacon();

  if ((player.pos.y < -26 || player.pos.y > 66) && run.invuln <= 0) {
    run.hearts--;
    audio.heartLost();
    view.burst(player.pos.x, Math.max(-24, Math.min(64, player.pos.y)), player.pos.z, '#ff7a3d', 24, 4.2);
    hud.toast(run.hearts > 0 ? 'THE VOID TOOK A HEART' : 'NO HEARTS LEFT');
    respawn();
  }

  if (run.invuln > 0 && Math.floor(run.invuln * 10) % 2 === 0) look.pitch += 0;
}

// ---------------------------------------------------------------- frame

let lastTime = 0;
let accumulator = 0;
let clock = 0;

function applyPlayerCamera() {
  const eye = eyePoint();
  const shake = flip.shake > 0 ? Math.sin(clock * 90) * 0.04 * flip.shake : 0;
  view.pose(eye, look.yaw, look.pitch, flip.roll, player.bob + shake);
  view.setHeld(slots[run.selected].id);
  view.setHeldVisible(run.mode === 'play');
}

function frame(now) {
  if (!lastTime) lastTime = now;
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  clock += dt;

  if (run.mode === 'title' || run.mode === 'won' || run.mode === 'lost') {
    const t = clock;
    const angle = 0.72 + Math.sin(t * 0.07) * 0.2;
    const eye = { x: Math.cos(angle) * 60, y: 25 + Math.sin(t * 0.11) * 2.2, z: Math.sin(angle) * 60 };
    view.lookAt(eye, { x: 0, y: 15, z: 0 }, 0);
    view.setHeldVisible(false);
    view.update(dt, -1);
  } else {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < MAX_STEPS) {
      stepGame(STEP);
      accumulator -= STEP;
      steps++;
    }
    if (steps === MAX_STEPS) accumulator = 0;
    applyPlayerCamera();
    updateTarget();
    view.update(dt, flip.gravitySign);
  }

  hud.update(hudState());
  hud.setLockHint(run.mode === 'play' && document.pointerLockElement !== canvas && !shotName);
  view.render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- screenshot scenes

function stageShot(name) {
  resetRun();
  hud.showTitle(false);
  hud.hideEnd();
  run.mode = 'play';
  hud.setPlaying(true);
  view.setHeldVisible(false);
  const state = {
    delivered: 0,
    carried: 0,
    score: 0,
    hearts: 3,
    remaining: 34,
    warning: false,
    rolling: false,
    gravitySign: -1,
    flips: 1,
  };
  let cameraShot = null;

  if (name === 'title') {
    run.mode = 'title';
    hud.setPlaying(false);
    hud.showTitle(true);
    cameraShot = { eye: { x: 52, y: 30, z: 58 }, target: { x: 0, y: 14, z: 0 }, roll: 0 };
  } else if (name === 'flip') {
    flip.gravitySign = 1;
    flip.roll = Math.PI * 0.22;
    flip.rolling = true;
    flip.gravityFlipped = true;
    flip.remaining = 0;
    flip.flips = 2;
    flip.warning = false;
    playerCtrl.place({ x: 3.5, y: 14.1, z: 5.5 }, 1);
    run.hearts = 2;
    state.delivered = 3;
    state.carried = 1;
    state.score = 360;
    state.hearts = 2;
    state.remaining = 0;
    state.rolling = true;
    state.gravitySign = 1;
    state.flips = 2;
    cameraShot = {
      eye: { x: 26, y: 12.5, z: 34 },
      target: { x: 0, y: 18, z: 0 },
      roll: flip.roll,
    };
    hud.setBanner('GRAVITY FLIP', 'FALLING UP TO THE SKYLAND', 'flip');
    view.burst(3.5, 15.2, 5.5, '#ffd166', 18, 2.6);
  } else if (name === 'beacon') {
    playerCtrl.place({ x: 2.2, y: 0, z: 3.4 }, -1);
    run.delivered = 5;
    run.carried = 1;
    run.score = 540;
    run.hearts = 3;
    flip.remaining = 27;
    flip.flips = 1;
    state.delivered = 5;
    state.carried = 1;
    state.score = 540;
    state.remaining = 27;
    cameraShot = { eye: { x: 1.2, y: 3.5, z: 12 }, target: { x: 0.5, y: 2.4, z: 0.5 }, roll: 0 };
    hud.toast('+100 — SUNSHARD DELIVERED');
    view.burst(world.beacon.x, world.beacon.y + 0.6, world.beacon.z, '#ffd166', 30, 3.4);
  } else {
    // cover
    run.delivered = 2;
    run.carried = 1;
    run.score = 260;
    run.hearts = 3;
    flip.remaining = 31;
    flip.flips = 1;
    state.delivered = 2;
    state.carried = 1;
    state.score = 260;
    state.remaining = 31;
    cameraShot = { eye: { x: 56, y: 31, z: 64 }, target: { x: 0, y: 14, z: 0 }, roll: 0 };
  }

  flip.gravitySign = state.gravitySign;
  flip.rolling = state.rolling;
  flip.warning = state.warning;
  look.invert = -flip.gravitySign;
  hud.update({
    delivered: state.delivered,
    carried: state.carried,
    score: state.score,
    hearts: state.hearts,
    remaining: state.remaining,
    warning: state.warning,
    rolling: state.rolling,
    gravitySign: state.gravitySign,
    flips: state.flips,
    selected: 0,
    slots,
    inventory: run.inventory,
  });
  return cameraShot;
}

if (shotName) {
  const cameraShot = stageShot(shotName);
  let painted = 0;
  function paintShot() {
    if (cameraShot) view.lookAt(cameraShot.eye, cameraShot.target, cameraShot.roll);
    view.update(1 / 60, flip.gravitySign);
    view.render();
    painted++;
    if (painted < 3) requestAnimationFrame(paintShot);
    else window.__shotReady = true;
  }
  window.addEventListener('load', () => requestAnimationFrame(paintShot));
  if (document.readyState === 'complete') requestAnimationFrame(paintShot);
} else {
  resetRun();
  applyPlayerCamera();
  requestAnimationFrame(frame);
}

// A read/write handle for local checks (the game itself never touches it).
window.__skyfall = { world, flip, player, run, view, look, start: startRun, step: stepGame, mine, place, reset: resetRun };
