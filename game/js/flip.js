// The twist's clock. A flip happens automatically every 45 seconds: the last
// five warn (the HUD ring flashes and a rising tone ticks), then gravity
// reverses and the whole view rolls 180° about the look axis while the player
// falls to whichever surface now faces them.

export const FLIP_SECONDS = 45;
export const WARN_SECONDS = 5;
export const ROLL_SECONDS = 1.5;

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export function createFlip() {
  return {
    remaining: FLIP_SECONDS,
    gravitySign: -1,     // -1: gravity pulls down; +1: gravity pulls up
    roll: 0,             // accumulated roll angle: 0, PI, 2PI...
    rollStart: 0,
    rollTime: 0,
    rolling: false,
    gravityFlipped: false,
    flips: 0,
    warning: false,
    lastWarnSecond: 99,
    shake: 0,
  };
}

/**
 * Advance the clock. `events` may hold onWarnTick(secondLeft),
 * onRollStart() and onGravityFlip(); they fire on the frame each happens.
 */
export function updateFlip(flip, dt, events = {}) {
  if (flip.rolling) {
    flip.rollTime += dt;
    const t = Math.min(1, flip.rollTime / ROLL_SECONDS);
    flip.roll = flip.rollStart + Math.PI * easeInOut(t);
    if (!flip.gravityFlipped && t >= 0.45) {
      flip.gravityFlipped = true;
      flip.gravitySign *= -1;
      flip.warning = false;
      flip.shake = 0.3;
      events.onGravityFlip?.();
    }
    if (t >= 1) {
      flip.rolling = false;
      flip.rollStart = flip.roll;
      flip.remaining = FLIP_SECONDS;
      flip.lastWarnSecond = 99;
      events.onRollEnd?.();
    }
    return;
  }

  flip.remaining -= dt;
  flip.warning = flip.remaining <= WARN_SECONDS;

  if (flip.warning && flip.remaining > 0) {
    const secondLeft = Math.ceil(flip.remaining);
    if (secondLeft !== flip.lastWarnSecond) {
      flip.lastWarnSecond = secondLeft;
      events.onWarnTick?.(secondLeft);
    }
  }

  if (flip.remaining <= 0) {
    flip.rolling = true;
    flip.rollTime = 0;
    flip.rollStart = flip.roll;
    flip.gravityFlipped = false;
    flip.warning = false;
    flip.flips++;
    events.onRollStart?.();
  }

  if (flip.shake > 0) flip.shake = Math.max(0, flip.shake - dt);
}

/** Reset the clock to a fresh run, upright. */
export function resetFlip(flip) {
  flip.remaining = FLIP_SECONDS;
  flip.gravitySign = -1;
  flip.roll = 0;
  flip.rollStart = 0;
  flip.rollTime = 0;
  flip.rolling = false;
  flip.gravityFlipped = false;
  flip.flips = 0;
  flip.warning = false;
  flip.lastWarnSecond = 99;
  flip.shake = 0;
}
