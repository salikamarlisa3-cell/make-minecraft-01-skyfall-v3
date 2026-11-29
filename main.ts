// Hands SKYFALL in (Node 22, standard library only).
//
// Copies this repository's game/ and screenshots/ into MAKEFUN_OUTPUT_DIR
// (default /output) and writes dossier.json there with the kit's buildDossier.
// The result is deterministic: the same files always produce the same bytes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps: game/ is 993 entries and 48 MiB at most, every path
// is under 1,000 bytes, screenshots are at most four and 256 KiB each, and the
// dossier's text holds 160 KiB. Passing the same caps refuses locally exactly
// what the gate would refuse.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(output, { recursive: true });
cpSync(join(here, 'game'), join(output, 'game'), { recursive: true, force: true });

const shots = join(here, 'screenshots');
if (existsSync(shots)) {
  mkdirSync(join(output, 'screenshots'), { recursive: true });
  cpSync(shots, join(output, 'screenshots'), { recursive: true, force: true });
}

try {
  const dossier = buildDossier(output, caps);
  writeFileSync(join(output, 'dossier.json'), dossier);
  console.log(`dossier.json written to ${join(output, 'dossier.json')} (${dossier.byteLength} bytes)`);
} catch (error) {
  if (error instanceof DossierError) {
    console.error(`main.ts: buildDossier refused this entry: ${error.message}`);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
