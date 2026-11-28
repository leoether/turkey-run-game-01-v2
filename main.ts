// Gobble Run: The Great Coop Breakout, a make.fun turkey-run-game-01 entry (Node 22, standard
// library only). The game itself lives in game/ as plain static files a desktop browser loads
// fully offline: game/index.html plus its ES modules, no library, no network request. This
// program is the hand-in: it copies game/ and screenshots/ from beside this file into the
// output directory and writes dossier.json there with buildDossier from the vendored make.fun
// library, exactly the shape the gate rebuilds and compares byte for byte.
//
// Run it bare, no flags:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output. Serve the game locally with
// `node serve.ts`, then open http://localhost:8080.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';
import { COMBO, DASH, FEATHER, LETTERS, PHOTO_FINISH, RAIN, RUN_LENGTH, RUSH, SCOOTER, ZONES } from './game/src/config.js';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's own caps, mirrored so a hand-in this program writes is one the scorer accepts:
// at most 4 screenshots and 256 KiB each, at most 993 entries and 48 MiB under game/, no path
// under game/ longer than 1000 bytes, and the dossier text capped at 160 KiB.
const DOSSIER_LIMITS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

writeFileSync(join(out, 'dossier.json'), buildDossier(out, DOSSIER_LIMITS));

// Hand-in summary: a short, deterministic inventory of what was handed in, printed for the
// human running this outside the grader. It walks the output in sorted order and counts
// files and bytes only (never timestamps), so two runs of this program print the same lines
// as well as writing the same bytes.
function inventory(dir) {
  const entries = [];
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else entries.push({ path: relative(dir, full), bytes: statSync(full).size });
    }
  };
  walk(dir);
  return entries;
}

const handedIn = inventory(out);
const totalBytes = handedIn.reduce((sum, entry) => sum + entry.bytes, 0);
console.log(`gobble-run hand-in: ${handedIn.length} files, ${totalBytes} bytes`);
for (const entry of handedIn) console.log(`  ${entry.path} (${entry.bytes} bytes)`);

// Per-zone summary: the escape route the hand-in contains, zone by zone, read from the
// game's own tuning so this listing can never drift from the run itself. Columns are
// padded to the widest zone name, and each line gives the span and its share of the run.
console.log('route by zone:');
const nameWidth = Math.max(...ZONES.map((zone) => zone.name.length));
for (let i = 0; i < ZONES.length; i += 1) {
  const end = i + 1 < ZONES.length ? ZONES[i + 1].from : RUN_LENGTH;
  const span = end - ZONES[i].from;
  const share = Math.round((span / RUN_LENGTH) * 100);
  console.log(`  ${ZONES[i].name.padEnd(nameWidth)}  ${ZONES[i].from} m to ${end} m (${span} m, ${share}% of the run)`);
}

// Gameplay systems summary: the systems layered over the run, again read straight from
// the game's own tuning: the Golden Feather glide, the corn combo, Corn Rush, the
// scooter chase, the rain squall, the GOBBLE letters, the photo finish and the session
// best. The listing is tidied into route order, each line carrying the metre where the
// system first meets the runner, so the summary reads like the run itself unfolds.
console.log('gameplay systems:');
const systemLines = [
  [FEATHER.marks[0], `at ${FEATHER.marks[0]} m`, 'Golden Feather', `${FEATHER.marks.length} feathers at ${FEATHER.marks.join(', ')} m, each granting ${FEATHER.glideSeconds} s of untouchable glide`],
  [0, 'anywhere', 'Corn combo', `chains inside ${COMBO.windowSeconds} s climb to a x${COMBO.max} multiplier, a hit resets it`],
  [0, 'anywhere', 'Corn Dash', `Shift or X fires a ${DASH.seconds} s burst at x${DASH.speedFactor} speed, then a ${DASH.cooldownSeconds} s cooldown; speed only, never invulnerability`],
  ...RUSH.stretches.map((stretch) => [
    stretch.from,
    `at ${stretch.from} m`,
    'Corn Rush',
    `${RUSH.cobsPerStretch} cobs arced from ${stretch.from} m to ${stretch.to} m, clear it untouched for the bonus`,
  ]),
  [SCOOTER.at, `at ${SCOOTER.at} m`, 'Scooter chase', `one ambush: a ${SCOOTER.warnSeconds} s warning, then ${SCOOTER.seconds} s of engine-powered chase with no falling knives`],
  [RAIN.from, `at ${RAIN.from} m`, 'Rain squall', `rain soaks ${RAIN.from} m to ${RAIN.to} m, fading over ${RAIN.fade} m at each edge, with puddles that splash as Penny passes`],
  [LETTERS.marks[0], `at ${LETTERS.marks[0]} m`, 'Gobble letters', `${LETTERS.word.length} tiles spell ${LETTERS.word} at ${LETTERS.marks.join(', ')} m; spelling the whole word pays +${LETTERS.bonus}`],
  [RUN_LENGTH - PHOTO_FINISH.metres, `at ${RUN_LENGTH - PHOTO_FINISH.metres} m`, 'Photo finish', `the last ${PHOTO_FINISH.metres} m run at ${PHOTO_FINISH.factor} speed under a PHOTO FINISH ribbon, then the gate at full speed`],
  [0, 'anywhere', 'Best score', 'the session best score, distance and Gobble Grade are remembered in memory between runs, shown on the title and end screens, with a NEW BEST stamp for the run that sets it'],
];
systemLines.sort((a, b) => a[0] - b[0]);
const positionWidth = Math.max(...systemLines.map(([, position]) => position.length));
const labelWidth = Math.max(...systemLines.map(([, , label]) => label.length));
for (const [, position, label, detail] of systemLines) {
  console.log(`  ${position.padEnd(positionWidth)}  ${label.padEnd(labelWidth)}  ${detail}`);
}

// Scene backdrop inventory: the far parallax layer each zone scrolls past, listed in
// route order from the game's own zone table. The backdrops themselves are drawn in
// game/src/render.js; this is the hand-in's own record of what scenery a run passes.
// Zone names are padded into one column, the same tidiness as the listings above.
console.log('scene backdrops:');
const backdropLines = [
  'windmill with turning blades over the far hills',
  'barn and silo silhouettes on the horizon',
  'kitchen back wall with shelves, jars and hanging pans',
  'pine tree line, one last windmill, and the golden-hour sunset with fireflies',
];
for (let i = 0; i < ZONES.length; i += 1) {
  console.log(`  ${ZONES[i].name.padEnd(nameWidth)}  ${backdropLines[i]}`);
}

// A closing line, so the summary ends the way the run does: at the gate, everything
// counted. The counts are the same inventory walked at the top, restated once here
// where a reader who only skims the tail still learns what was handed in.
console.log(`hand-in ready: ${handedIn.length} files, ${totalBytes} bytes, route and systems as listed above`);
