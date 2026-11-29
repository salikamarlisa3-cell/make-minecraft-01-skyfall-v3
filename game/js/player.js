// The player: pointer-lock mouse look, WASD walking, jumping, and a small
// box body that collides with the voxel world under either gravity. When
// gravity flips, "up" is the other way, so feet leave the Lowland's turf and
// land on the Skyland's ceiling; the same code handles both.

import { AIR, BLOCKS, PLACE_LIMIT } from './worldgen.js';

export const PLAYER = {
  radius: 0.32,
  height: 1.8,
  eye: 1.62,
  speed: 5.2,
  sprintSpeed: 7.2,
  jump: 8.6,
  gravity: 27,
  terminal: 46,
};

/** A pointer-lock look controller: yaw around the player's up, pitch within ±85°. */
export function createLook(canvas) {
  const look = {
    yaw: 0,
    pitch: -0.04,
    locked: false,
    sensitivity: 0.0022,
    invert: 1,
  };

  function onMove(event) {
    if (!look.locked) return;
    look.yaw -= event.movementX * look.sensitivity * look.invert;
    look.pitch -= event.movementY * look.sensitivity * look.invert;
    const limit = Math.PI / 2 - 0.06;
    if (look.pitch > limit) look.pitch = limit;
    if (look.pitch < -limit) look.pitch = -limit;
  }

  function lock() {
    if (document.pointerLockElement === canvas) return;
    const request = canvas.requestPointerLock?.();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  }

  document.addEventListener('mousemove', onMove);
  document.addEventListener('pointerlockchange', () => {
    look.locked = document.pointerLockElement === canvas;
    if (!look.locked) look.invert = 1;
  });
  document.addEventListener('pointerlockerror', () => { look.locked = false; });

  return { look, lock };
}

/** Direction the camera faces, on the horizontal plane. */
export function forwardOf(yaw, out) {
  out.x = -Math.sin(yaw);
  out.z = -Math.cos(yaw);
  return out;
}

/** Screen-right on the horizontal plane, for the current up direction. */
export function rightOf(yaw, viewSign, out) {
  out.x = Math.cos(yaw) * viewSign;
  out.z = -Math.sin(yaw) * viewSign;
  return out;
}

export function createPlayer(world) {
  const player = {
    pos: { x: 0, y: 0, z: 0 },
    vel: { x: 0, y: 0, z: 0 },
    onGround: false,
    walk: 0,
    bob: 0,
    viewSign: 1,
    hits: 0,
  };

  function upSignOf(gravitySign) {
    return -gravitySign;
  }

  // The body is centred on player.pos, so flipping its up direction never
  // moves it through the ground; only the eye swings around the centre.
  function collides() {
    const r = PLAYER.radius;
    const minX = player.pos.x - r;
    const maxX = player.pos.x + r;
    const minZ = player.pos.z - r;
    const maxZ = player.pos.z + r;
    const minY = player.pos.y - PLAYER.height / 2;
    const maxY = player.pos.y + PLAYER.height / 2;
    const eps = 1e-4;
    for (let y = Math.floor(minY + eps); y <= Math.floor(maxY - eps); y++) {
      for (let z = Math.floor(minZ + eps); z <= Math.floor(maxZ - eps); z++) {
        for (let x = Math.floor(minX + eps); x <= Math.floor(maxX - eps); x++) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  function place(spawn, gravitySign) {
    player.gravitySign = gravitySign;
    player.upSign = upSignOf(gravitySign);
    player.viewSign = -gravitySign;
    player.pos.x = spawn.x;
    // `spawn.y` is the surface the feet touch; the centre sits half a body above
    // it in the current up direction.
    player.pos.y = spawn.y + player.upSign * PLAYER.height / 2;
    player.pos.z = spawn.z;
    player.vel.x = 0;
    player.vel.y = 0;
    player.vel.z = 0;
    player.onGround = false;
    player.walk = 0;
    player.bob = 0;
  }

  /** The eye position, with the roll's cosine so the flip swings it around the body's centre. */
  function eyePosition(roll) {
    const offset = Math.cos(roll ?? 0) * (PLAYER.eye - PLAYER.height / 2);
    return { x: player.pos.x, y: player.pos.y + offset, z: player.pos.z };
  }

  function tryStep(dx, dz) {
    const saved = { x: player.pos.x, z: player.pos.z, y: player.pos.y };
    player.pos.y += player.upSign * 1.05;
    if (!collides()) {
      player.pos.x += dx;
      player.pos.z += dz;
      if (!collides()) return true;
    }
    player.pos.x = saved.x;
    player.pos.y = saved.y;
    player.pos.z = saved.z;
    return false;
  }

  /**
   * Advance one fixed step. `wish` is a world-space horizontal direction of
   * length <= 1; `jump` is a held key; `sprint` the modifier.
   */
  function update(dt, wish, jump, sprint, gravitySign) {
    const up = upSignOf(gravitySign);
    player.gravitySign = gravitySign;
    player.upSign = up;
    player.viewSign = -gravitySign;

    const speed = sprint ? PLAYER.sprintSpeed : PLAYER.speed;
    const ax = wish.x * speed;
    const az = wish.z * speed;
    const accel = player.onGround ? 14 : 6;
    player.vel.x += (ax - player.vel.x) * Math.min(1, accel * dt);
    player.vel.z += (az - player.vel.z) * Math.min(1, accel * dt);

    if (jump && player.onGround) {
      player.vel.y = up * PLAYER.jump;
      player.onGround = false;
    }

    player.vel.y += gravitySign * PLAYER.gravity * dt;
    if (player.vel.y > PLAYER.terminal) player.vel.y = PLAYER.terminal;
    if (player.vel.y < -PLAYER.terminal) player.vel.y = -PLAYER.terminal;

    // Horizontal, one axis at a time; walking into a one-block lip steps up.
    if (player.vel.x !== 0) {
      const dx = player.vel.x * dt;
      player.pos.x += dx;
      if (collides()) {
        player.pos.x -= dx;
        if (!(player.onGround && tryStep(dx, 0))) player.vel.x = 0;
      }
    }
    if (player.vel.z !== 0) {
      const dz = player.vel.z * dt;
      player.pos.z += dz;
      if (collides()) {
        player.pos.z -= dz;
        if (!(player.onGround && tryStep(0, dz))) player.vel.z = 0;
      }
    }

    // Vertical.
    const dy = player.vel.y * dt;
    player.pos.y += dy;
    player.onGround = false;
    if (collides()) {
      player.pos.y -= dy;
      if (dy * up < 0) player.onGround = true;
      player.vel.y = 0;
    }

    const planar = Math.hypot(player.vel.x, player.vel.z);
    if (player.onGround && planar > 0.6) {
      player.walk += dt * (6 + planar * 1.1);
      player.bob = Math.sin(player.walk) * Math.min(0.05, planar * 0.008);
    } else {
      player.bob *= Math.max(0, 1 - dt * 8);
    }
    player.speed = planar;
  }

  /** Would a new block at this cell overlap the player's body? */
  function intersectsBlock(x, y, z) {
    // A block whose face is exactly at the body's edge (the one under the
    // player's feet) is allowed; only real overlap refuses a placement.
    const r = PLAYER.radius;
    const minY = player.pos.y - PLAYER.height / 2 + 0.02;
    const maxY = player.pos.y + PLAYER.height / 2 - 0.02;
    return (
      x + 1 > player.pos.x - r && x < player.pos.x + r &&
      z + 1 > player.pos.z - r && z < player.pos.z + r &&
      y + 1 > minY && y < maxY
    );
  }

  return { player, place, update, eyePosition, intersectsBlock, collides };
}

/**
 * Amanatides–Woo voxel traversal from `origin` along `dir`, up to `maxDist`.
 * Returns the first solid cell and the face normal that was crossed.
 */
export function raycastVoxel(world, origin, dir, maxDist = 6.5) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : -1;
  const stepY = dir.y > 0 ? 1 : -1;
  const stepZ = dir.z > 0 ? 1 : -1;
  const invX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
  const invY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
  const invZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
  let tMaxX = dir.x === 0 ? Infinity : (dir.x > 0 ? x + 1 - origin.x : origin.x - x) * invX;
  let tMaxY = dir.y === 0 ? Infinity : (dir.y > 0 ? y + 1 - origin.y : origin.y - y) * invY;
  let tMaxZ = dir.z === 0 ? Infinity : (dir.z > 0 ? z + 1 - origin.z : origin.z - z) * invZ;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let t = 0;

  for (let guard = 0; guard < 96; guard++) {
    if (world.get(x, y, z) !== AIR) {
      return { x, y, z, nx, ny, nz, distance: t };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX;
      t = tMaxX;
      tMaxX += invX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      t = tMaxY;
      tMaxY += invY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ;
      t = tMaxZ;
      tMaxZ += invZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
    if (t > maxDist) return null;
  }
  return null;
}

/** Whether a block may be placed at this cell at all. */
export function canPlaceAt(world, x, y, z) {
  if (Math.abs(x) > PLACE_LIMIT || Math.abs(z) > PLACE_LIMIT) return false;
  if (y < -60 || y > 60) return false;
  return world.get(x, y, z) === AIR;
}
