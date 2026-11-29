// main.ts — EMBER FIST v2's build program. It runs under `node main.ts`
// (Node 22, stdlib only): copy game/ and screenshots/ from the repo into
// the output directory, then write dossier.json from exactly what landed
// there — the same bytes the scorer's buildDossier computes, so the dossier
// always matches the hand-in. The repo is read-only at grade time, so
// everything written goes to MAKEFUN_OUTPUT_DIR (or ./output locally).

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR || join(root, 'output');

const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
};

function copyTree(name: string) {
  const src = join(root, name);
  const dst = join(out, name);
  if (!existsSync(src)) throw new Error(`missing ${name}/ in the repo`);
  rmSync(dst, { recursive: true, force: true });
  cpSync(src, dst, { recursive: true, dereference: true });
}

try {
  mkdirSync(out, { recursive: true });
  copyTree('game');
  copyTree('screenshots');
  const dossier = buildDossier(out, CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  // Read-back self-check: the dossier on disk must be byte-identical to a
  // fresh buildDossier from the output directory, and the output must hold
  // the page and all four screenshots. A hand-in whose dossier does not
  // match what the scorer computes from the same directory is refused.
  const onDisk = readFileSync(join(out, 'dossier.json'));
  const rebuilt = buildDossier(out, CAPS);
  if (!onDisk.equals(rebuilt)) {
    throw new Error('read-back mismatch: dossier.json on disk differs from a fresh buildDossier');
  }
  if (!existsSync(join(out, 'game', 'index.html'))) {
    throw new Error('read-back mismatch: output/game/index.html is missing');
  }
  const shots = readdirSync(join(out, 'screenshots')).filter((f) => /\.(png|jpe?g)$/i.test(f));
  if (shots.length !== 4) {
    throw new Error(`read-back mismatch: output/screenshots holds ${shots.length} images, expected 4`);
  }
  const sha = createHash('sha256').update(onDisk).digest('hex');
  console.log(`EMBER FIST v2: dossier.json written (${dossier.length} bytes, sha256 ${sha}) to ${out}`);
  console.log(`  read-back OK: dossier matches a fresh build, index.html present, ${shots.length} screenshots`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`DossierError${err.limit ? ` [${err.limit}]` : ''}: ${err.message}`);
  } else {
    console.error(`Build failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  process.exit(1);
}
