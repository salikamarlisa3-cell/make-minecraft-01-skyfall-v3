// SKYFALL's world: two floating voxel islands facing each other across a void.
//
// The Lowland is a turf-topped island whose surface sits at y = 0 and whose
// rock tapers down into hanging spikes. The Skyland hangs above it, upside
// down: its walkable face is its *bottom* (y = 30) and its rock tapers up.
// Everything here is driven by a seeded PRNG (mulberry32 and a hashed value
// noise), so a seed always rebuilds the same islands, trees, camp and shards.
// Math.random is never used.

export const AIR = 0;
export const TURF = 1;
export const DIRT = 2;
export const STONE = 3;
export const TIMBER = 4;
export const LEAVES = 5;
export const SAND = 6;
export const GLASS = 7;
export const CRYSTAL = 8;

/** What each block id is: a display name, whether it stops the player, whether a face beside it is drawn. */
export const BLOCKS = {
  [AIR]:     { name: 'Air',      solid: false, seeThrough: true  },
  [TURF]:    { name: 'Turf',     solid: true,  seeThrough: false },
  [DIRT]:    { name: 'Dirt',     solid: true,  seeThrough: false },
  [STONE]:   { name: 'Stone',    solid: true,  seeThrough: false },
  [TIMBER]:  { name: 'Timber',   solid: true,  seeThrough: false },
  [LEAVES]:  { name: 'Leaves',   solid: true,  seeThrough: false },
  [SAND]:    { name: 'Sand',     solid: true,  seeThrough: false },
  [GLASS]:   { name: 'Glass',    solid: true,  seeThrough: true  },
  [CRYSTAL]: { name: 'Sunshard', solid: true,  seeThrough: false },
};

/** Blocks the player starts with, in hotbar order. */
export const STARTING_BLOCKS = [
  { id: TIMBER, count: 12 },
  { id: STONE,  count: 12 },
  { id: SAND,   count: 6  },
  { id: GLASS,  count: 8  },
  { id: LEAVES, count: 10 },
];

export const SIZE = 56;             // blocks per side of each island
export const HALF = SIZE / 2;
export const LOW_TOP = 0;           // top face of the Lowland's base ground
export const SKY_BOTTOM = 30;       // bottom face of the Skyland (its walkable side)
export const SHARDS_PER_ISLAND = 3;
export const GOAL_SHARDS = 6;
export const CAMP_RADIUS = 4.5;
export const PLACE_LIMIT = 40;      // blocks may not be placed past this radius

/** The map key of one block cell; also how the game looks a cell up in `shardAt`. */
export const cellKey = (x, y, z) => ((y + 64) * 256 + (z + 64)) * 256 + (x + 64);
const KEY = cellKey;

/** Mulberry32: 32 bits of state in, the same stream of floats out every time. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Smooth 0-to-1 ramp; a > b flips the direction. */
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash2(ix, iz, salt) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise(x, z, salt) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = x - x0;
  const fz = z - z0;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(x0, z0, salt);
  const b = hash2(x0 + 1, z0, salt);
  const c = hash2(x0, z0 + 1, salt);
  const d = hash2(x0 + 1, z0 + 1, salt);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm(x, z, salt) {
  return 0.62 * valueNoise(x * 0.12, z * 0.12, salt) + 0.38 * valueNoise(x * 0.31, z * 0.31, salt + 91);
}

/**
 * Build the two islands. Returns a world whose map is a seed-keyed block store,
 * plus the shard list, the beacon, spawn points and cached height columns.
 */
export function generateWorld(seedIn) {
  let seed = seedIn >>> 0;
  const blocks = new Map();
  const shards = [];
  const shardAt = new Map();
  const beaconCrystal = new Set();
  const lowTop = new Int16Array(SIZE * SIZE);
  const lowDepth = new Int16Array(SIZE * SIZE);
  const skyBottom = new Int16Array(SIZE * SIZE);
  const skyDepth = new Int16Array(SIZE * SIZE);
  let version = 0;

  const idx = (x, z) => (z + HALF) * SIZE + (x + HALF);
  const insideColumn = (x, z) => x >= -HALF && x < HALF && z >= -HALF && z < HALF;

  const get = (x, y, z) => (insideColumn(x, z) && y > -65 && y < 65 ? blocks.get(KEY(x, y, z)) ?? AIR : AIR);
  const isSolid = (x, y, z) => BLOCKS[get(x, y, z)].solid;

  function set(x, y, z, id) {
    if (!insideColumn(x, z) || y <= -65 || y >= 65) return;
    const key = KEY(x, y, z);
    if (id === AIR) blocks.delete(key);
    else blocks.set(key, id);
    version++;
  }

  function setIfAir(x, y, z, id) {
    if (get(x, y, z) === AIR) set(x, y, z, id);
  }

  // ------------------------------------------------------------ lowland

  function shapeLowland() {
    for (let z = -HALF; z < HALF; z++) {
      for (let x = -HALF; x < HALF; x++) {
        const r = Math.hypot(x, z) / (HALF * 0.98);
        const island = smoothstep(1.04, 0.7, r);
        if (island <= 0.002) continue;
        const flat = 1 - smoothstep(CAMP_RADIUS, 7.5, Math.hypot(x, z));
        const ridge = (fbm(x, z, seed + 11) - 0.5) * 3.2;
        let top = Math.round(ridge * island * (1 - flat * 0.92));
        top -= Math.round(Math.max(0, r - 0.66) * 9 * island);
        let depth = Math.round(1 + 11 * Math.pow(island, 1.35) + (fbm(x, z, seed + 27) - 0.5) * 3.5);
        if (depth < 1) depth = 1;
        const i = idx(x, z);
        lowTop[i] = top;
        lowDepth[i] = depth;
        for (let d = 0; d < depth; d++) {
          const y = top - 1 - d;
          set(x, y, z, d === 0 ? TURF : d < 4 ? DIRT : STONE);
        }
      }
    }
    // Sand pockets: warm beaches just under the turf crust.
    for (let p = 0; p < 5; p++) {
      const cx = Math.round((hash2(p, 3, seed + 41) - 0.5) * 36);
      const cz = Math.round((hash2(p, 9, seed + 43) - 0.5) * 36);
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx * dx + dz * dz > 5) continue;
          const x = cx + dx;
          const z = cz + dz;
          if (!insideColumn(x, z)) continue;
          const top = lowTop[idx(x, z)];
          if (get(x, top - 1, z) === TURF) set(x, top - 1, z, SAND);
          if (get(x, top - 2, z) === DIRT && (dx + dz) % 2 === 0) set(x, top - 2, z, SAND);
        }
      }
    }
    // Hanging rock spikes under the float.
    for (let s = 0; s < 9; s++) {
      const a = hash2(s, 17, seed + 61) * Math.PI * 2;
      const rr = 7 + hash2(s, 23, seed + 67) * 15;
      const x0 = Math.round(Math.cos(a) * rr);
      const z0 = Math.round(Math.sin(a) * rr);
      if (!insideColumn(x0, z0)) continue;
      const top = lowTop[idx(x0, z0)];
      const base = top - lowDepth[idx(x0, z0)];
      const len = 3 + Math.floor(hash2(s, 31, seed + 71) * 6);
      for (let k = 0; k < len; k++) {
        const rad = Math.max(0, 1.5 * (1 - k / len));
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dz * dz > rad * rad) continue;
            setIfAir(x0 + dx, base - 1 - k, z0 + dz, STONE);
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ skyland

  function shapeSkyland() {
    for (let z = -HALF; z < HALF; z++) {
      for (let x = -HALF; x < HALF; x++) {
        const r = Math.hypot(x, z) / (HALF * 0.98);
        const island = smoothstep(1.04, 0.7, r);
        if (island <= 0.002) continue;
        const flat = 1 - smoothstep(CAMP_RADIUS, 7.5, Math.hypot(x, z));
        const ridge = (fbm(x, z, seed + 101) - 0.5) * 3.0;
        let bottom = SKY_BOTTOM + Math.round(r * r * 4.4 * island);
        bottom += Math.round(ridge * island * (1 - flat * 0.92));
        let depth = Math.round(1 + 11 * Math.pow(island, 1.35) + (fbm(x, z, seed + 131) - 0.5) * 3.5);
        if (depth < 1) depth = 1;
        const i = idx(x, z);
        skyBottom[i] = bottom;
        skyDepth[i] = depth;
        for (let d = 0; d < depth; d++) {
          const y = bottom + d;
          set(x, y, z, d === 0 ? TURF : d < 4 ? DIRT : STONE);
        }
      }
    }
    // Crystal chips hanging off the rim: the island's underside glitters.
    for (let s = 0; s < 10; s++) {
      const a = hash2(s, 51, seed + 151) * Math.PI * 2;
      const rr = 12 + hash2(s, 57, seed + 157) * 10;
      const x = Math.round(Math.cos(a) * rr);
      const z = Math.round(Math.sin(a) * rr);
      if (!insideColumn(x, z)) continue;
      const bottom = skyBottom[idx(x, z)];
      if (get(x, bottom, z) === TURF) set(x, bottom - 1, z, STONE);
    }
    // Rock spikes rising from the island's hidden top.
    for (let s = 0; s < 9; s++) {
      const a = hash2(s, 71, seed + 181) * Math.PI * 2;
      const rr = 7 + hash2(s, 73, seed + 191) * 15;
      const x0 = Math.round(Math.cos(a) * rr);
      const z0 = Math.round(Math.sin(a) * rr);
      if (!insideColumn(x0, z0)) continue;
      const bottom = skyBottom[idx(x0, z0)];
      const top = bottom + skyDepth[idx(x0, z0)] - 1;
      const len = 3 + Math.floor(hash2(s, 79, seed + 193) * 6);
      for (let k = 0; k < len; k++) {
        const rad = Math.max(0, 1.5 * (1 - k / len));
        for (let dz = -2; dz <= 2; dz++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dz * dz > rad * rad) continue;
            setIfAir(x0 + dx, top + 1 + k, z0 + dz, STONE);
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ trees

  function treeLow(x, z, height, rand) {
    const i = idx(x, z);
    const top = lowTop[i];
    if (get(x, top - 1, z) === AIR) return;
    for (let k = 0; k < height; k++) set(x, top + k, z, TIMBER);
    const cy = top + height;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 3) continue;
        if (rand() < 0.12) continue;
        setIfAir(x + dx, cy, z + dz, LEAVES);
      }
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) setIfAir(x + dx, cy + 1, z + dz, LEAVES);
    setIfAir(x, cy + 2, z, LEAVES);
  }

  function treeSky(x, z, height, rand) {
    const i = idx(x, z);
    const bottom = skyBottom[i];
    if (get(x, bottom, z) === AIR) return;
    for (let k = 1; k <= height; k++) set(x, bottom - k, z, TIMBER);
    const cy = bottom - height - 1;
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) + Math.abs(dz) > 3) continue;
        if (rand() < 0.12) continue;
        setIfAir(x + dx, cy, z + dz, LEAVES);
      }
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) setIfAir(x + dx, cy - 1, z + dz, LEAVES);
    setIfAir(x, cy - 2, z, LEAVES);
  }

  // ------------------------------------------------------------ shards

  function addShard(x, y0, z, island, vertical) {
    const cells = vertical > 0
      ? [KEY(x, y0, z), KEY(x, y0 + 1, z)]
      : [KEY(x, y0, z), KEY(x, y0 - 1, z)];
    set(x, y0, z, CRYSTAL);
    set(x, y0 + vertical, z, CRYSTAL);
    const shard = { island, x, y: y0, z, cells, taken: false };
    shards.push(shard);
    for (const key of cells) shardAt.set(key, shard);
  }

  function scatterShardsLow(rand) {
    let placed = 0;
    for (let tries = 0; tries < 240 && placed < SHARDS_PER_ISLAND; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 9 + rand() * 12;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      if (Math.hypot(x, z) < 8 || !insideColumn(x, z)) continue;
      if (shards.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      const i = idx(x, z);
      const top = lowTop[i];
      if (get(x, top - 1, z) === AIR || get(x, top, z) !== AIR || get(x, top + 1, z) !== AIR) continue;
      addShard(x, top, z, 'low', 1);
      placed++;
    }
  }

  function scatterShardsSky(rand) {
    let placed = 0;
    for (let tries = 0; tries < 240 && placed < SHARDS_PER_ISLAND; tries++) {
      const a = rand() * Math.PI * 2;
      const r = 9 + rand() * 12;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      if (Math.hypot(x, z) < 8 || !insideColumn(x, z)) continue;
      if (shards.some((s) => Math.hypot(s.x - x, s.z - z) < 6)) continue;
      const i = idx(x, z);
      const bottom = skyBottom[i];
      if (get(x, bottom, z) === AIR || get(x, bottom - 1, z) !== AIR || get(x, bottom - 2, z) !== AIR) continue;
      addShard(x, bottom - 1, z, 'sky', -1);
      placed++;
    }
  }

  // ------------------------------------------------------------ camps

  function buildLowCamp() {
    // Beacon: a stone plinth, a timber collar and a sunshard on top.
    set(0, 0, 0, STONE);
    set(0, 1, 0, STONE);
    set(0, 2, 0, TIMBER);
    set(0, 3, 0, CRYSTAL);
    beaconCrystal.add(KEY(0, 3, 0));
    // Four lantern posts around the clearing, well clear of the beacon's sightline.
    for (const [px, pz] of [[-6, -6], [6, -6], [-6, 6], [6, 6]]) {
      const i = idx(px, pz);
      const top = lowTop[i];
      for (let k = 0; k < 3; k++) set(px, top + k, pz, TIMBER);
      set(px, top + 3, pz, CRYSTAL);
    }
  }

  function buildSkyCamp() {
    // A ring of glass set into the ceiling marks the landing camp, and one
    // lantern shard hangs from it as a marker.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(Math.cos(a) * 5);
      const z = Math.round(Math.sin(a) * 5);
      if (!insideColumn(x, z)) continue;
      const bottom = skyBottom[idx(x, z)];
      if (get(x, bottom, z) === TURF) set(x, bottom, z, GLASS);
    }
    const lx = 2;
    const lz = 2;
    const bottom = skyBottom[idx(lx, lz)];
    setIfAir(lx, bottom - 1, lz, CRYSTAL);
  }

  // ------------------------------------------------------------ assemble

  function generate(seedNext) {
    if (seedNext !== undefined) seed = seedNext >>> 0;
    blocks.clear();
    shards.length = 0;
    shardAt.clear();
    beaconCrystal.clear();
    lowTop.fill(0);
    lowDepth.fill(0);
    skyBottom.fill(SKY_BOTTOM);
    skyDepth.fill(0);
    version++;

    const rand = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    shapeLowland();
    shapeSkyland();
    scatterShardsLow(rand);
    scatterShardsSky(rand);
    buildLowCamp();
    buildSkyCamp();

    // Trees: clear of the camps and of every shard.
    for (let t = 0; t < 7; t++) {
      const a = rand() * Math.PI * 2;
      const r = 9 + rand() * 13;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      if (Math.hypot(x, z) < 8 || !insideColumn(x, z)) continue;
      if (shards.some((s) => s.island === 'low' && Math.hypot(s.x - x, s.z - z) < 3.4)) continue;
      treeLow(x, z, 3 + Math.floor(rand() * 2), rand);
    }
    for (let t = 0; t < 6; t++) {
      const a = rand() * Math.PI * 2;
      const r = 9 + rand() * 13;
      const x = Math.round(Math.cos(a) * r);
      const z = Math.round(Math.sin(a) * r);
      if (Math.hypot(x, z) < 8 || !insideColumn(x, z)) continue;
      if (shards.some((s) => s.island === 'sky' && Math.hypot(s.x - x, s.z - z) < 3.4)) continue;
      treeSky(x, z, 3 + Math.floor(rand() * 2), rand);
    }

    // Make sure there are always exactly the six shard blocks.
    if (shards.length < GOAL_SHARDS) {
      // The scatter is generous; this is a guard for pathological seeds.
      const missing = GOAL_SHARDS - shards.length;
      for (let k = 0; k < missing; k++) {
        const x = -20 + k * 6;
        const z = 14;
        const top = lowTop[idx(x, z)];
        if (get(x, top, z) === AIR) addShard(x, top, z, 'low', 1);
      }
    }
  }

  function surfaceTop(x, z) {
    if (!insideColumn(x, z)) return LOW_TOP;
    return lowTop[idx(x, z)];
  }

  function surfaceBottom(x, z) {
    if (!insideColumn(x, z)) return SKY_BOTTOM;
    return skyBottom[idx(x, z)];
  }

  function spawnPoint(which) {
    if (which === 'sky') {
      const y = surfaceBottom(0, 0);
      return { x: 0.5, y, z: 0.5 };
    }
    // A couple of blocks south of the beacon so the player sees it first.
    const z = 3;
    return { x: 0.5, y: surfaceTop(0, z), z: z + 0.5 };
  }

  generate(seed);

  return {
    get seed() { return seed; },
    get version() { return version; },
    blocks,
    shards,
    shardAt,
    beaconCrystal,
    beacon: { x: 0.5, y: 3.5, z: 0.5 },
    generate,
    get,
    set,
    isSolid,
    surfaceTop,
    surfaceBottom,
    spawnPoint,
    isBeaconCrystal: (x, y, z) => beaconCrystal.has(KEY(x, y, z)),
  };
}
