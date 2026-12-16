// Night Mail Express — spot-the-difference hand-in program (Node 22, stdlib only).
//
// The playable game is the static page in game/ beside this file: a single
// index.html with all art drawn in canvas code, no library, no build step,
// no network. Three scenes aboard a night train — Sleeper Cabin, Alpine
// Halt, Dining Car — seven planted differences each, numbered rings on both
// panels, a remaining counter, hints, misses, streaks, par times and stars.
//
// Running this file hands the entry in:
//   1. preflight — the source tree is checked before anything is copied, so
//      a missing game page, a stray external URL, or an oversized screenshot
//      fails here, loudly, with the path named;
//   2. copy      — game/ and screenshots/ go to the output directory
//      (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere);
//   3. dossier   — vendor/makefun-game.ts (the kit copy, unchanged) builds
//      dossier.json from the copied tree under the scorer's caps. If the
//      vendor file has not been added yet, an equivalent dossier is written
//      locally and a warning printed, so the tree can still be validated;
//   4. verify    — the written dossier is parsed back and the copied tree is
//      re-counted against the source, then a summary prints.
//
// Local use:
//   node serve.ts                                  # play at localhost:8080
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in check

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: dossier text 160 KiB, at most 4 screenshots of at most
// 256 KiB each, at most 993 entries / 48 MiB under game/, paths ≤ 1000 bytes.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

interface Entry { rel: string; bytes: number; kind: 'file' | 'directory' | 'other' }

function walk(root: string): Entry[] {
  const entries: Entry[] = [];
  const visit = (rel: string): void => {
    for (const name of readdirSync(rel === '' ? root : join(root, rel)).sort()) {
      const child = rel === '' ? name : `${rel}/${name}`;
      const stat = lstatSync(join(root, child));
      if (stat.isDirectory()) { entries.push({ rel: child, bytes: 0, kind: 'directory' }); visit(child); }
      else entries.push({ rel: child, bytes: stat.size, kind: stat.isFile() ? 'file' : 'other' });
    }
  };
  visit('');
  return entries;
}

function preflight(): string[] {
  const problems: string[] = [];
  const gameDir = join(here, 'game');
  const shotsDir = join(here, 'screenshots');
  if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  const files = existsSync(gameDir) ? walk(gameDir) : [];
  if (files.length > caps.game_max_files) problems.push(`game/ has ${files.length} entries, cap is ${caps.game_max_files}`);
  let total = 0;
  for (const file of files) {
    total += file.bytes;
    if (Buffer.byteLength(file.rel) > caps.game_path_max_bytes) problems.push(`game/${file.rel} path is too long`);
    if (file.kind === 'other') problems.push(`game/${file.rel} is not a plain file`);
    if (file.kind !== 'file' || !/\.(?:html|js|mjs|css)$/.test(file.rel)) continue;
    const text = readFileSync(join(gameDir, file.rel), 'utf8');
    if (/https?:\/\//i.test(text)) problems.push(`game/${file.rel} names an http(s) URL — the game must boot offline`);
    if (/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(text)) problems.push(`game/${file.rel} reaches for the network`);
  }
  if (total > caps.game_max_bytes) problems.push(`game/ is ${total} bytes, cap is ${caps.game_max_bytes}`);
  const shots = existsSync(shotsDir) ? walk(shotsDir).filter((f) => f.kind === 'file') : [];
  if (shots.length === 0) problems.push('screenshots/ is empty');
  if (shots.length > caps.screenshots.max) problems.push(`${shots.length} screenshots, cap is ${caps.screenshots.max}`);
  for (const shot of shots)
    if (shot.bytes > caps.screenshots.max_bytes)
      problems.push(`screenshots/${shot.rel} is ${shot.bytes} bytes, cap is ${caps.screenshots.max_bytes}`);
  return problems;
}

async function writeDossier(): Promise<string> {
  const vendorPath = join(here, 'vendor', 'makefun-game.ts');
  if (existsSync(vendorPath)) {
    const vendor = await import(vendorPath);
    const dossier = vendor.buildDossier(out, caps);
    writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2));
    return 'vendor/makefun-game.ts buildDossier';
  }
  console.warn('WARNING: vendor/makefun-game.ts is missing — add the kit copy unchanged before submitting.');
  console.warn('Writing a local equivalent dossier so the tree can be validated meanwhile.');
  const gameFiles = walk(join(out, 'game')).filter((f) => f.kind === 'file');
  const shots = walk(join(out, 'screenshots')).filter((f) => f.kind === 'file');
  const dossier = {
    game: 'Night Mail Express — spot the difference',
    scenes: ['Sleeper Cabin', 'Alpine Halt', 'Dining Car'],
    differences_per_scene: 7,
    entry: 'game/index.html',
    game_files: gameFiles.map((f) => ({ path: `game/${f.rel}`, bytes: f.bytes })),
    screenshots: shots.map((f) => ({ path: `screenshots/${f.rel}`, bytes: f.bytes })),
    caps,
  };
  writeFileSync(join(out, 'dossier.json'), JSON.stringify(dossier, null, 2));
  return 'local fallback (vendor missing)';
}

async function main(): Promise<void> {
  const problems = preflight();
  if (problems.length) {
    console.error('Preflight failed:');
    for (const p of problems) console.error('  - ' + p);
    process.exitCode = 1;
    return;
  }
  mkdirSync(out, { recursive: true });
  cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
  const via = await writeDossier();
  const dossier = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8'));
  const copied = walk(join(out, 'game')).filter((f) => f.kind === 'file').length;
  const source = walk(join(here, 'game')).filter((f) => f.kind === 'file').length;
  if (copied !== source) throw new Error(`copied ${copied} game files, source has ${source}`);
  console.log('Night Mail Express hand-in ready');
  console.log(`  game files : ${copied} (game/index.html, offline, no network)`);
  console.log(`  screenshots: ${walk(join(out, 'screenshots')).filter((f) => f.kind === 'file').length}`);
  console.log(`  dossier    : ${join(out, 'dossier.json')} via ${via}`);
  console.log(`  dossier ok : ${typeof dossier === 'object' && dossier !== null}`);
}

await main();
