// SKYFALL's picture: one three.js scene with a dusk sky dome, warm sun and
// amber beacon light, the two islands meshed as merged voxel geometry with
// hidden faces culled, plus the small effects every action answers with — a
// cracked-block flash, a particle burst, a highlighted target face.

import { AIR, BLOCKS, TURF, DIRT, STONE, TIMBER, LEAVES, SAND, GLASS, CRYSTAL } from './worldgen.js';
import { PALETTE, FACE_TILE, BLOCK_COLORS } from './textures.js';

export const FOV = 62;

// Face corners are wound counter-clockwise seen from outside, so FrontSide is
// lit correctly. `shade` bakes the dusk's teal-violet shadow into each face.
const FACES = [
  { dir: [1, 0, 0],  corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: [0.80, 0.77, 0.93], key: 'side'   },
  { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: [0.74, 0.71, 0.88], key: 'side'   },
  { dir: [0, 1, 0],  corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: [1.00, 0.98, 0.90], key: 'top'    },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: [0.46, 0.46, 0.64], key: 'bottom' },
  { dir: [0, 0, 1],  corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: [0.86, 0.83, 0.98], key: 'side'   },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: [0.68, 0.66, 0.82], key: 'side'   },
];

const UV_CORNERS = [[0, 0], [1, 0], [1, 1], [0, 1]];

const OPAQUE_IDS = new Set([TURF, DIRT, STONE, TIMBER, LEAVES, SAND]);
const GLASS_IDS = new Set([GLASS]);
const GLOW_IDS = new Set([CRYSTAL]);

function decodeKey(key) {
  return {
    x: (key % 256) - 64,
    z: (Math.floor(key / 256) % 256) - 64,
    y: Math.floor(key / 65536) - 64,
  };
}

/** One merged geometry for a set of block ids, every face beside opaque rock left out. */
function buildVoxelGeometry(world, atlas, ids) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  let next = 0;

  for (const [key, id] of world.blocks) {
    if (!ids.has(id)) continue;
    const { x, y, z } = decodeKey(key);
    const tiles = FACE_TILE[id];
    for (const face of FACES) {
      const [dx, dy, dz] = face.dir;
      const neighbor = world.get(x + dx, y + dy, z + dz);
      if (neighbor !== AIR && !BLOCKS[neighbor].seeThrough) continue;
      if (id === GLASS && neighbor === GLASS) continue;
      const tile = atlas.uv(tiles[face.key]);
      for (let c = 0; c < 4; c++) {
        const corner = face.corners[c];
        positions.push(x + corner[0], y + corner[1], z + corner[2]);
        normals.push(dx, dy, dz);
        const uc = UV_CORNERS[c];
        uvs.push(uc[0] === 0 ? tile.u0 : tile.u1, uc[1] === 0 ? tile.v0 : tile.v1);
        colors.push(face.shade[0], face.shade[1], face.shade[2]);
      }
      indices.push(next, next + 1, next + 2, next, next + 2, next + 3);
      next += 4;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function makeDotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(16, 16, 1, 16, 16, 15);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.65)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,230,163,0.95)');
  grad.addColorStop(0.35, 'rgba(255,179,71,0.42)');
  grad.addColorStop(1, 'rgba(255,122,61,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

function smooth01(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

function mixHex(a, b, t) {
  const pa = new THREE.Color(a);
  const pb = new THREE.Color(b);
  return pa.lerp(pb, t);
}

/** The night-dusk dome: a big inward sphere with a vertical vertex gradient. */
function makeDome() {
  const radius = 340;
  const geometry = new THREE.SphereGeometry(radius, 40, 24);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color(PALETTE.skyTop);
  const mid = new THREE.Color(PALETTE.skyMid);
  const low = new THREE.Color(PALETTE.skyLow);
  const deep = new THREE.Color(PALETTE.shadow);
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / radius; // -1 .. 1
    let color;
    if (h > 0.45) color = mixHex(PALETTE.skyMid, PALETTE.skyTop, smooth01((h - 0.45) / 0.55));
    else if (h > 0.02) color = mixHex(PALETTE.skyLow, PALETTE.skyMid, smooth01((h - 0.02) / 0.43));
    else color = mixHex(PALETTE.shadow, PALETTE.skyLow, smooth01((h + 0.45) / 0.47));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    void top; void mid; void low; void deep;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  return mesh;
}

/** A seeded star field on the dome. */
function makeStars(seed) {
  const count = 240;
  const positions = new Float32Array(count * 3);
  let a = (seed ^ 0x51ed270b) >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const y = 0.06 + rand() * 0.9;
    const r = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(theta) * r * 320;
    positions[i * 3 + 1] = y * 320;
    positions[i * 3 + 2] = Math.sin(theta) * r * 320;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: PALETTE.ink,
    size: 1.7,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0.75,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geometry, material);
}

export function createView(canvas, world, atlas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.setClearColor(PALETTE.skyTop, 1);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(new THREE.Color(PALETTE.skyMid), 62, 235);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.08, 460);

  // ---------------------------------------------------------------- sky
  const skyGroup = new THREE.Group();
  skyGroup.add(makeDome());
  skyGroup.add(makeStars(world.seed));
  const sunDir = new THREE.Vector3(0.54, 0.30, -0.79).normalize();
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(16, 20, 14),
    new THREE.MeshBasicMaterial({ color: PALETTE.sun, fog: false }),
  );
  sun.position.copy(sunDir).multiplyScalar(300);
  skyGroup.add(sun);
  const glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: PALETTE.sun,
    transparent: true,
    depthWrite: false,
    fog: false,
  }));
  glowSprite.scale.set(150, 150, 1);
  glowSprite.position.copy(sun.position);
  skyGroup.add(glowSprite);
  scene.add(skyGroup);

  // ---------------------------------------------------------------- light
  scene.add(new THREE.AmbientLight(0x9a8ab8, 0.7));
  scene.add(new THREE.HemisphereLight(0x9a7ab8, 0x5a4050, 0.6));
  const sunLight = new THREE.DirectionalLight(0xffc07a, 1.05);
  sunLight.position.copy(sunDir).multiplyScalar(60);
  scene.add(sunLight);

  const beaconGlow = new THREE.PointLight(0xffc46b, 1.7, 26, 2);
  beaconGlow.position.set(world.beacon.x, world.beacon.y + 0.6, world.beacon.z);
  scene.add(beaconGlow);
  const beaconHalo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: PALETTE.crystal,
    transparent: true,
    depthWrite: false,
    opacity: 0.9,
  }));
  beaconHalo.scale.set(5.4, 5.4, 1);
  beaconHalo.position.set(world.beacon.x, world.beacon.y + 0.4, world.beacon.z);
  scene.add(beaconHalo);

  // ---------------------------------------------------------------- island meshes
  const opaqueMaterial = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true });
  const glassMaterial = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMaterial = new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true });

  const islandGroup = new THREE.Group();
  scene.add(islandGroup);
  let backgroundColor = null;

  function disposeIsland() {
    for (const child of islandGroup.children) {
      child.geometry.dispose();
      islandGroup.remove(child);
    }
  }

  function rebuild() {
    disposeIsland();
    const parts = [
      { ids: OPAQUE_IDS, material: opaqueMaterial, order: 0 },
      { ids: GLASS_IDS, material: glassMaterial, order: 1 },
      { ids: GLOW_IDS, material: glowMaterial, order: 2 },
    ];
    for (const part of parts) {
      const geometry = buildVoxelGeometry(world, atlas, part.ids);
      if (geometry.getAttribute('position').count === 0) {
        geometry.dispose();
        continue;
      }
      const mesh = new THREE.Mesh(geometry, part.material);
      mesh.renderOrder = part.order;
      islandGroup.add(mesh);
    }
  }
  rebuild();

  // ---------------------------------------------------------------- target highlight
  const highlight = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.004, 1.004, 1.004)),
    new THREE.LineBasicMaterial({ color: PALETTE.crystal, transparent: true, opacity: 0.9, depthTest: false }),
  );
  highlight.visible = false;
  highlight.renderOrder = 5;
  scene.add(highlight);

  // ---------------------------------------------------------------- block crack flashes
  const flashes = [];
  for (let i = 0; i < 10; i++) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.06, 1.06, 1.06),
      new THREE.MeshBasicMaterial({
        color: PALETTE.crystal,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.visible = false;
    scene.add(mesh);
    flashes.push({ mesh, life: 0, max: 0.22 });
  }

  // ---------------------------------------------------------------- particles
  const MAX_PARTICLES = 320;
  const pPositions = new Float32Array(MAX_PARTICLES * 3);
  const pColors = new Float32Array(MAX_PARTICLES * 3);
  const pVel = new Float32Array(MAX_PARTICLES * 3);
  const pBase = new Float32Array(MAX_PARTICLES * 3);
  const pLife = new Float32Array(MAX_PARTICLES);
  const pMax = new Float32Array(MAX_PARTICLES);
  for (let i = 0; i < MAX_PARTICLES; i++) pPositions[i * 3 + 1] = -999;
  const pGeometry = new THREE.BufferGeometry();
  pGeometry.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
  pGeometry.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
  const particles = new THREE.Points(pGeometry, new THREE.PointsMaterial({
    size: 0.13,
    map: makeDotTexture(),
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    alphaTest: 0.02,
    sizeAttenuation: true,
  }));
  particles.frustumCulled = false;
  scene.add(particles);

  let particleCursor = 0;
  let burstCounter = 0;
  const burstSeed = (world.seed ^ 0x2f7b1c3d) >>> 0;
  function burst(x, y, z, colorHex, count = 14, power = 3.2) {
    const color = new THREE.Color(colorHex);
    for (let n = 0; n < count; n++) {
      burstCounter++;
      let h = Math.imul(burstCounter + burstSeed, 2654435761) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      const r1 = (h & 0xffff) / 65535;
      const r2 = ((h >>> 8) & 0xffff) / 65535;
      const r3 = ((h >>> 16) & 0xffff) / 65535;
      const i = particleCursor % MAX_PARTICLES;
      particleCursor++;
      pPositions[i * 3] = x + (r1 - 0.5) * 0.7;
      pPositions[i * 3 + 1] = y + (r2 - 0.5) * 0.7;
      pPositions[i * 3 + 2] = z + (r3 - 0.5) * 0.7;
      const speed = power * (0.45 + r1 * 0.9);
      pVel[i * 3] = (r1 - 0.5) * speed;
      pVel[i * 3 + 1] = (r2 - 0.25) * speed + 0.8;
      pVel[i * 3 + 2] = (r3 - 0.5) * speed;
      pBase[i * 3] = color.r;
      pBase[i * 3 + 1] = color.g;
      pBase[i * 3 + 2] = color.b;
      pColors[i * 3] = color.r;
      pColors[i * 3 + 1] = color.g;
      pColors[i * 3 + 2] = color.b;
      pLife[i] = 0.5 + r3 * 0.5;
      pMax[i] = pLife[i];
    }
    pGeometry.attributes.position.needsUpdate = true;
    pGeometry.attributes.color.needsUpdate = true;
  }

  function flashBlock(x, y, z, colorHex) {
    const slot = flashes.find((f) => f.life <= 0) ?? flashes[0];
    slot.mesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    slot.mesh.material.color.set(colorHex);
    slot.mesh.material.opacity = 0.9;
    slot.mesh.visible = true;
    slot.max = 0.22;
    slot.life = slot.max;
  }

  // ---------------------------------------------------------------- held block
  const held = new THREE.Group();
  const heldMaterial = new THREE.MeshLambertMaterial({ color: PALETTE.timber });
  const heldCube = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), heldMaterial);
  const heldEdges = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(0.302, 0.302, 0.302)),
    new THREE.LineBasicMaterial({ color: PALETTE.shadow, transparent: true, opacity: 0.6 }),
  );
  held.add(heldCube, heldEdges);
  held.position.set(0.42, -0.36, -0.72);
  held.rotation.set(0.18, 0.72, 0.05);
  camera.add(held);
  scene.add(camera);

  function setHeld(blockId) {
    heldMaterial.color.set(BLOCK_COLORS[blockId] ?? PALETTE.timber);
  }
  function setHeldVisible(visible) {
    held.visible = visible;
  }

  // ---------------------------------------------------------------- camera helpers
  function resize() {
    const width = window.innerWidth || 1280;
    const height = window.innerHeight || 720;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  resize();
  window.addEventListener('resize', resize);

  const rollQuat = new THREE.Quaternion();
  const Z_AXIS = new THREE.Vector3(0, 0, 1);
  const rollEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  /** Point the camera: yaw and pitch look, plus the flip's roll about the view axis. */
  function pose(eye, yaw, pitch, roll, bob = 0) {
    camera.position.set(eye.x, eye.y + bob, eye.z);
    rollEuler.set(pitch, yaw, 0, 'YXZ');
    camera.quaternion.setFromEuler(rollEuler);
    if (roll !== 0) {
      rollQuat.setFromAxisAngle(Z_AXIS, roll);
      camera.quaternion.multiply(rollQuat);
    }
    skyGroup.position.copy(camera.position);
  }

  /** Point the camera at a world point from `eye`; returns nothing. */
  function lookAt(eye, target, roll) {
    const dx = target.x - eye.x;
    const dy = target.y - eye.y;
    const dz = target.z - eye.z;
    const length = Math.hypot(dx, dy, dz) || 1;
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.asin(Math.max(-1, Math.min(1, dy / length)));
    pose(eye, yaw, pitch, roll);
  }

  // ---------------------------------------------------------------- per-frame
  let clock = 0;
  let sharedWake = 0, sharedPulse = 0, sharedCount = 0;

  function update(dt, gravitySign) {
    clock += dt;
    // Beacon halo breathes.
    const breathe = 0.86 + Math.sin(clock * 2.2) * 0.1;
    beaconHalo.material.opacity = breathe;
    beaconGlow.intensity = 1.5 + Math.sin(clock * 2.2) * 0.25;

    for (const slot of flashes) {
      if (slot.life <= 0) {
        if (slot.mesh.visible) slot.mesh.visible = false;
        continue;
      }
      slot.life -= dt;
      const t = Math.max(0, slot.life / slot.max);
      slot.mesh.material.opacity = t * 0.9;
      slot.mesh.scale.setScalar(1 + (1 - t) * 0.35);
      if (slot.life <= 0) slot.mesh.visible = false;
    }

    let changed = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (pLife[i] <= 0) continue;
      pLife[i] -= dt;
      if (pLife[i] <= 0) {
        pPositions[i * 3 + 1] = -999;
        pColors[i * 3] = 0;
        pColors[i * 3 + 1] = 0;
        pColors[i * 3 + 2] = 0;
        changed = true;
        continue;
      }
      pPositions[i * 3] += pVel[i * 3] * dt;
      pPositions[i * 3 + 1] += pVel[i * 3 + 1] * dt;
      pPositions[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      pVel[i * 3 + 1] += gravitySign * 5.5 * dt;
      const t = pLife[i] / pMax[i];
      pColors[i * 3] = pBase[i * 3] * t;
      pColors[i * 3 + 1] = pBase[i * 3 + 1] * t;
      pColors[i * 3 + 2] = pBase[i * 3 + 2] * t;
      changed = true;
    }
    if (changed) {
      pGeometry.attributes.position.needsUpdate = true;
      pGeometry.attributes.color.needsUpdate = true;
    }
    void sharedWake; void sharedPulse; void sharedCount; void backgroundColor;
    if (typeof backgroundColor === 'number') void backgroundColor;
  }

  function render() {
    renderer.render(scene, camera);
  }

  function setHighlight(block) {
    if (!block) {
      highlight.visible = false;
      return;
    }
    highlight.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5);
    highlight.visible = true;
  }

  return {
    renderer,
    scene,
    camera,
    rebuild,
    update,
    render,
    resize,
    pose,
    lookAt,
    burst,
    flashBlock,
    setHighlight,
    setHeld,
    setHeldVisible,
    beaconHalo,
  };
}
