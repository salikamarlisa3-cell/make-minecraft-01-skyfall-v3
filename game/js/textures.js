// SKYFALL's look: one warm dusk palette, and a small procedural texture atlas
// painted with seeded noise. No image files, no network: every block face is a
// 32 px canvas tile, packed into one 4x4 atlas and sampled with nearest-neighbour
// filtering so the block world keeps its chunky, hand-painted feel.

import { TURF, DIRT, STONE, TIMBER, LEAVES, SAND, GLASS, CRYSTAL } from './worldgen.js';
import { mulberry32 } from './worldgen.js';

/** The one chosen look. Fifteen exact colours, shared by textures, sky, UI and particles. */
export const PALETTE = {
  skyTop:   '#150d2e',
  skyMid:   '#3a1b4e',
  skyLow:   '#73315a',
  sun:      '#ffb347',
  sunDeep:  '#ff7a3d',
  turf:     '#5f8f4a',
  dirt:     '#7a4f34',
  stone:    '#5c5a6e',
  timber:   '#6b4a33',
  leaves:   '#47603a',
  sand:     '#c9a76a',
  glass:    '#9ad7d8',
  crystal:  '#ffd166',
  shadow:   '#2b2a4a',
  ink:      '#f4ecdf',
};

/** Tile slots in the atlas, row-major. */
export const TILE = {
  turfTop: 0,
  turfSide: 1,
  dirt: 2,
  stone: 3,
  timber: 4,
  timberEnd: 5,
  leaves: 6,
  sand: 7,
  glass: 8,
  crystal: 9,
  stoneBrick: 10,
  ember: 11,
};

/** The atlas tile each block shows on its top, side and bottom face. */
export const FACE_TILE = {
  [TURF]:    { top: TILE.turfTop, side: TILE.turfSide, bottom: TILE.dirt },
  [DIRT]:    { top: TILE.dirt, side: TILE.dirt, bottom: TILE.dirt },
  [STONE]:   { top: TILE.stone, side: TILE.stone, bottom: TILE.stone },
  [TIMBER]:  { top: TILE.timberEnd, side: TILE.timber, bottom: TILE.timberEnd },
  [LEAVES]:  { top: TILE.leaves, side: TILE.leaves, bottom: TILE.leaves },
  [SAND]:    { top: TILE.sand, side: TILE.sand, bottom: TILE.sand },
  [GLASS]:   { top: TILE.glass, side: TILE.glass, bottom: TILE.glass },
  [CRYSTAL]: { top: TILE.crystal, side: TILE.crystal, bottom: TILE.crystal },
};

/** A flat colour per block, for the hotbar, held block and particle bursts. */
export const BLOCK_COLORS = {
  [TURF]:    PALETTE.turf,
  [DIRT]:    PALETTE.dirt,
  [STONE]:   PALETTE.stone,
  [TIMBER]:  PALETTE.timber,
  [LEAVES]:  PALETTE.leaves,
  [SAND]:    PALETTE.sand,
  [GLASS]:   PALETTE.glass,
  [CRYSTAL]: PALETTE.crystal,
};

const CELL = 32;      // pixels per tile
const GRID = 4;       // tiles per row and column
const ATLAS = CELL * GRID;

function toRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(hex, other, t) {
  const a = toRgb(hex);
  const b = toRgb(other);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Fill one 32 px tile; `px` are 0..31 inside it. */
function tilePainter(ctx, tile) {
  const ox = (tile % GRID) * CELL;
  const oy = Math.floor(tile / GRID) * CELL;
  const box = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, w, h);
  };
  const dot = (x, y, color, s = 2) => box(x, y, s, s, color);
  return { box, dot, ox, oy };
}

function paintTurfTop(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.turf);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = Math.floor(rand() * 16) * 2;
    dot(x, y, rand() < 0.5 ? mix(PALETTE.turf, PALETTE.leaves, 0.4) : mix(PALETTE.turf, PALETTE.sand, 0.28));
  }
  for (let i = 0; i < 8; i++) dot(Math.floor(rand() * 15) * 2, Math.floor(rand() * 15) * 2, mix(PALETTE.turf, PALETTE.crystal, 0.35), 2);
  for (let i = 0; i < 5; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.turf, PALETTE.ink, 0.22), 2);
}

function paintTurfSide(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.dirt);
  for (let x = 0; x < CELL; x += 2) {
    const lip = 8 + Math.floor(rand() * 8);
    box(x, 0, 2, lip, PALETTE.turf);
    box(x, lip, 2, 2, mix(PALETTE.turf, PALETTE.dirt, 0.55));
  }
  for (let i = 0; i < 44; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = 8 + Math.floor(rand() * 12) * 2;
    dot(x, y, rand() < 0.5 ? mix(PALETTE.dirt, PALETTE.shadow, 0.35) : mix(PALETTE.dirt, PALETTE.sand, 0.3));
  }
  for (let i = 0; i < 5; i++) dot(Math.floor(rand() * 16) * 2, 1 + Math.floor(rand() * 4) * 2, mix(PALETTE.turf, PALETTE.ink, 0.3));
}

function paintDirt(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.dirt);
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = Math.floor(rand() * 16) * 2;
    const t = rand();
    dot(x, y, t < 0.45 ? mix(PALETTE.dirt, PALETTE.shadow, 0.4) : t < 0.8 ? mix(PALETTE.dirt, PALETTE.sand, 0.32) : mix(PALETTE.dirt, PALETTE.timber, 0.4));
  }
  for (let i = 0; i < 4; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, PALETTE.stone, 2);
}

function paintStone(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.stone);
  for (let i = 0; i < 70; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = Math.floor(rand() * 16) * 2;
    dot(x, y, rand() < 0.5 ? mix(PALETTE.stone, PALETTE.shadow, 0.35) : mix(PALETTE.stone, PALETTE.ink, 0.2));
  }
  // Two hairline cracks, in dusk shadow.
  ctx.fillStyle = mix(PALETTE.stone, PALETTE.shadow, 0.65);
  for (let i = 0; i < 12; i++) {
    const x = 4 + i * 2;
    const y = 8 + Math.floor(Math.sin(i * 0.8) * 3) * 2;
    ctx.fillRect((tile % GRID) * CELL + x, Math.floor(tile / GRID) * CELL + y, 2, 2);
  }
  for (let i = 0; i < 4; i++) dot(Math.floor(rand() * 15) * 2, Math.floor(rand() * 15) * 2, mix(PALETTE.stone, PALETTE.glass, 0.3));
}

function paintTimber(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.timber);
  for (let x = 0; x < CELL; x += 4) {
    box(x, 0, 2, CELL, rand() < 0.5 ? mix(PALETTE.timber, PALETTE.shadow, 0.35) : mix(PALETTE.timber, PALETTE.sand, 0.18));
  }
  for (let i = 0; i < 5; i++) box(4 + Math.floor(rand() * 6) * 4, Math.floor(rand() * 10) * 2, 2, 8, mix(PALETTE.timber, PALETTE.shadow, 0.5));
  box(12, 12, 6, 6, mix(PALETTE.timber, PALETTE.shadow, 0.55));
  dot(14, 14, mix(PALETTE.timber, PALETTE.sand, 0.4), 2);
}

function paintTimberEnd(ctx, tile, rand) {
  const { box } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, mix(PALETTE.timber, PALETTE.shadow, 0.2));
  const rings = [13, 9, 5, 2];
  for (const r of rings) {
    const inset = 16 - r;
    box(inset, inset, r * 2, r * 2, r % 2 === 0 ? mix(PALETTE.timber, PALETTE.sand, 0.25) : mix(PALETTE.timber, PALETTE.shadow, 0.3));
  }
  box(14, 14, 4, 4, mix(PALETTE.timber, PALETTE.shadow, 0.5));
}

function paintLeaves(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.leaves);
  for (let i = 0; i < 80; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = Math.floor(rand() * 16) * 2;
    dot(x, y, rand() < 0.5 ? mix(PALETTE.leaves, PALETTE.shadow, 0.45) : mix(PALETTE.leaves, PALETTE.turf, 0.45));
  }
  for (let i = 0; i < 8; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.leaves, PALETTE.crystal, 0.4));
  for (let i = 0; i < 6; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.leaves, PALETTE.ink, 0.3));
}

function paintSand(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, PALETTE.sand);
  for (let i = 0; i < 80; i++) {
    const x = Math.floor(rand() * 16) * 2;
    const y = Math.floor(rand() * 16) * 2;
    dot(x, y, rand() < 0.55 ? mix(PALETTE.sand, PALETTE.dirt, 0.35) : mix(PALETTE.sand, PALETTE.ink, 0.3));
  }
  for (let i = 0; i < 5; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.sand, PALETTE.sunDeep, 0.3));
}

function paintGlass(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, mix(PALETTE.glass, PALETTE.shadow, 0.35));
  box(2, 2, CELL - 4, CELL - 4, mix(PALETTE.glass, PALETTE.shadow, 0.12));
  ctx.fillStyle = mix(PALETTE.glass, PALETTE.ink, 0.65);
  for (let i = 0; i < 10; i++) box(6 + i * 2, 22 - i * 2, 3, 3, mix(PALETTE.glass, PALETTE.ink, 0.7));
  for (let i = 0; i < 6; i++) dot(4 + Math.floor(rand() * 6) * 4, 4 + Math.floor(rand() * 6) * 4, mix(PALETTE.glass, PALETTE.ink, 0.45));
  box(0, 0, CELL, 2, mix(PALETTE.glass, PALETTE.ink, 0.35));
  box(0, 0, 2, CELL, mix(PALETTE.glass, PALETTE.ink, 0.27));
}

function paintCrystal(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, mix(PALETTE.crystal, PALETTE.sunDeep, 0.34));
  // Cut facets: a bright rhombus with a white glint.
  for (let y = 0; y < CELL; y += 2) {
    const spread = Math.floor((1 - Math.abs(y - 15) / 16) * 7) * 2;
    box(16 - spread, y, spread * 2, 2, mix(PALETTE.crystal, PALETTE.ink, 0.42));
  }
  for (let i = 0; i < 7; i++) dot(10 + Math.floor(rand() * 6) * 2, 8 + Math.floor(rand() * 8) * 2, mix(PALETTE.crystal, PALETTE.ink, 0.95));
  box(2, 2, CELL - 4, 2, mix(PALETTE.crystal, PALETTE.ink, 0.4));
}

function paintStoneBrick(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, mix(PALETTE.stone, PALETTE.shadow, 0.25));
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * 16 + (row % 2) * 8 - 4;
      box(((x % 32) + 32) % 32, row * 8, 14, 7, mix(PALETTE.stone, PALETTE.ink, 0.08));
    }
  }
  for (let i = 0; i < 12; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.stone, PALETTE.shadow, 0.45));
}

function paintEmber(ctx, tile, rand) {
  const { box, dot } = tilePainter(ctx, tile);
  box(0, 0, CELL, CELL, mix(PALETTE.sunDeep, PALETTE.shadow, 0.55));
  for (let i = 0; i < 26; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.sun, PALETTE.ink, rand() * 0.7));
  for (let i = 0; i < 8; i++) dot(Math.floor(rand() * 16) * 2, Math.floor(rand() * 16) * 2, mix(PALETTE.sunDeep, PALETTE.crystal, 0.5));
}

const PAINTERS = {
  [TILE.turfTop]: paintTurfTop,
  [TILE.turfSide]: paintTurfSide,
  [TILE.dirt]: paintDirt,
  [TILE.stone]: paintStone,
  [TILE.timber]: paintTimber,
  [TILE.timberEnd]: paintTimberEnd,
  [TILE.leaves]: paintLeaves,
  [TILE.sand]: paintSand,
  [TILE.glass]: paintGlass,
  [TILE.crystal]: paintCrystal,
  [TILE.stoneBrick]: paintStoneBrick,
  [TILE.ember]: paintEmber,
};

/**
 * Paint the atlas and return it: `texture` is the THREE.CanvasTexture to give a
 * material, `uv(tile)` the atlas coordinates of a 32 px tile (half-pixel inset,
 * so nearest filtering never bleeds a neighbour in).
 */
export function createAtlas(seed) {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = PALETTE.shadow;
  ctx.fillRect(0, 0, ATLAS, ATLAS);
  for (const [tileName, tile] of Object.entries(TILE)) {
    const rand = mulberry32((seed >>> 0) ^ (tile * 7919 + 17));
    PAINTERS[tile](ctx, tile, rand);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  if ('encoding' in texture) texture.encoding = THREE.sRGBEncoding;
  texture.needsUpdate = true;

  const inset = 0.5;
  function uv(tile) {
    const col = tile % GRID;
    const row = Math.floor(tile / GRID);
    const u0 = (col * CELL + inset) / ATLAS;
    const u1 = ((col + 1) * CELL - inset) / ATLAS;
    // Canvas rows run top-down; UV v runs bottom-up (texture.flipY is true).
    const v1 = 1 - (row * CELL + inset) / ATLAS;
    const v0 = 1 - ((row + 1) * CELL - inset) / ATLAS;
    return { u0, v0, u1, v1 };
  }

  return { texture, canvas, uv };
}
