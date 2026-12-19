// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Builds the C64 ROMs from roms/ into artifacts/roms/: 64tass assembles roms/c64.asm (BASIC and the KERNAL as
// one program) into c64.bin, which becomes basic.rom and kernal.rom; the character set comes from
// roms/chargen/glyphs.txt and the 1541's DOS from roms/dos1541/dos1541.asm, when those exist. Every ROM is checked
// against what vc64web takes as a ROM before it is written (ADR-1001, item 5).
//
// Usage:
//   node tools/roms-build.mjs [--expect NAME=VALUE ...]    builds the ROMs, then compares each label with its value

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

// What vc64web takes as a ROM: it picks the slot from a file's size and first three bytes alone, by its
// RomFile::signatures, and takes no file that matches none of them (ADR-1001, item 5):
// https://github.com/vc64web/virtualc64web/blob/1d168a567410f6aac7dd91e5e784066b4ba53095/Emulator/Media/RomFile.cpp#L20-L46
export const ROM_SIGNATURES = {
  'basic.rom': { size: 8192, starts: [[0x94, 0xE3, 0x7B], [0x94, 0xE3, 0xB7]] },
  'kernal.rom': {
    size: 8192,
    starts: [[0x85, 0x56, 0x20], [0xA9, 0x93, 0x20], [0x20, 0x2E, 0xBA], [0x20, 0x02, 0xBE]],
  },
  'chargen.rom': {
    size: 4096,
    starts: [
      [0x3C, 0x66, 0x6E], [0x00, 0x3C, 0x66], [0x70, 0x88, 0x08], [0x00, 0x3C, 0x4A], [0x7C, 0xC6, 0xDE],
      [0x38, 0x44, 0x5C],
    ],
  },
  'dos1541.rom': {
    size: 16384,
    starts: [[0x97, 0xAA, 0xAA], [0x97, 0xE0, 0x43], [0x97, 0x46, 0xAD], [0x97, 0xDB, 0x43]],
  },
};

export const ROMS_OUT = 'artifacts/roms';

const TASS_FLAGS = ['--quiet', '--case-sensitive', '-b', '-Wall'];
const VECTORS = [0x43, 0xFE, 0xE2, 0xFC, 0x48, 0xFF];

const hex = (byte) => `$${byte.toString(16).toUpperCase().padStart(2, '0')}`;

// Throws unless vc64web would take the file as the ROM `file` names.
export function checkSignature(file, bytes) {
  const entry = Object.hasOwn(ROM_SIGNATURES, file) ? ROM_SIGNATURES[file] : undefined;
  if (!entry) {
    throw new Error(`${file} is no ROM vc64web knows: ${Object.keys(ROM_SIGNATURES).join(', ')}.`);
  }
  if (bytes.length !== entry.size) {
    throw new Error(`${file} is ${bytes.length} bytes, and vc64web would not take it: it needs ${entry.size}.`);
  }
  if (bytes[0] === 0xFF) {
    throw new Error(`${file} begins ${hex(0xFF)}: vc64web strips leading ${hex(0xFF)} bytes, which changes its size.`);
  }
  const first = [bytes[0], bytes[1], bytes[2]];
  if (!entry.starts.some((start) => start.every((byte, i) => byte === first[i]))) {
    throw new Error(`${file} begins ${first.map(hex).join(' ')}, and vc64web would not take the file.`);
  }
}

// The 64tass the ROMs are built with, pinned as the template's ADR-0008 asks of an outside input: the version its
// --version line names, Ubuntu 26.04's package of that version, its source release with the release's SHA-256, which
// tools/tass-install.mjs builds where no package of that version is offered, and its Windows build with that zip's
// SHA-256, whose 64tass.exe tools/tass-install.mjs installs on Windows.
export const TASS = {
  version: '1.60.3243',
  ubuntu: '1.60.3243-1build1',
  source: 'https://downloads.sourceforge.net/project/tass64/source/64tass-1.60.3243-src.zip',
  sha256: '9d83be3d23a2c55e085b7c7a7856c2f96080447ea120a6a8c21a217ed76427f0',
  windows: 'https://downloads.sourceforge.net/project/tass64/binaries/64tass-1.60.3243.zip',
  windowsSha256: '04bf54b7e975c13485f991a59a54e3cb909f9c439aab8288c4927951bdcce781',
};

// Where tools/tass-install.mjs puts the 64tass it builds from source, or on Windows takes from the Windows build: a
// folder of the user's own, so installing it needs no privileges.
export function tassCachePath(env = process.env) {
  const cache = env.XDG_CACHE_HOME || join(homedir(), '.cache');
  return join(cache, 'c64-roms', `64tass-${TASS.version}`, process.platform === 'win32' ? '64tass.exe' : '64tass');
}

// The first file named one of `names` in a folder on PATH, or null: a folder where a name isn't a file is skipped.
export function findOnPath(names, env = process.env) {
  for (const dir of (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)) {
    for (const name of names) {
      const path = join(dir, name);
      if (existsSync(path) && statSync(path).isFile()) {
        return path;
      }
    }
  }
  return null;
}

// The 64tass to run: the TASS64 path, which must exist, else the one tools/tass-install.mjs put in the cache folder,
// else 64tass on PATH.
export function findTass(env = process.env) {
  if (env.TASS64) {
    if (!existsSync(env.TASS64)) {
      throw new Error(`TASS64 names ${env.TASS64}, which doesn't exist.`);
    }
    return env.TASS64;
  }
  const built = tassCachePath(env);
  if (existsSync(built) && statSync(built).isFile()) {
    return built;
  }
  const found = findOnPath(process.platform === 'win32' ? ['64tass.exe', '64tass'] : ['64tass'], env);
  if (found) {
    return found;
  }
  throw new Error(`64tass ${TASS.version} is needed: node tools/tass-install.mjs --install installs it, as ` +
    'CONTRIBUTING.md says.');
}

// The version a 64tass --version line names, such as 1.60.3243 in "64tass Turbo Assembler Macro V1.60.3243".
export function readTassVersion(text) {
  const match = /^64tass Turbo Assembler Macro V(\d+\.\d+\.\d+)\b/m.exec(text);
  if (!match) {
    throw new Error(`64tass --version printed no version: ${text.trim().slice(0, 80)}`);
  }
  return match[1];
}

// Throws unless the 64tass at `tass` is the version TASS pins; `run` gives what `tass --version` prints.
export function checkTass(tass, run = (file) => execFileSync(file, ['--version'], { encoding: 'utf8' })) {
  const version = readTassVersion(run(tass));
  if (version !== TASS.version) {
    throw new Error(`${tass} is 64tass ${version}, and the ROMs are built with ${TASS.version}: ` +
      'node tools/tass-install.mjs --install installs it, as CONTRIBUTING.md says.');
  }
  return version;
}

// A Map of label name to number from a 64tass label file: NAME<tabs>= <decimal or $hexadecimal>.
export function readLabels(text) {
  const labels = new Map();
  for (const line of text.split(/\r?\n/)) {
    const match = /^(\S+)\s*=\s*(\$[0-9a-fA-F]+|\d+)\s*(?:;.*)?$/.exec(line);
    if (match) {
      const value = match[2].startsWith('$') ? parseInt(match[2].slice(1), 16) : parseInt(match[2], 10);
      labels.set(match[1], value);
    }
  }
  return labels;
}

function assemble(tass, root, out, source, name) {
  execFileSync(tass, [
    ...TASS_FLAGS,
    '--output', join(out, `${name}.bin`),
    '--list', join(out, `${name}.lst`),
    '--labels', join(out, `${name}.lbl`),
    source,
  ], { cwd: root, stdio: 'inherit' });
}

function begins(bytes, expected) {
  return expected.every((byte, i) => bytes[i] === byte);
}

function writeRom(out, file, bytes) {
  checkSignature(file, bytes);
  writeFileSync(join(out, file), bytes);
  console.log(`${ROMS_OUT}/${file}: ${bytes.length} bytes`);
}

export async function buildRoms(root, { tass = findTass(), outDir = join(root, ROMS_OUT) } = {}) {
  checkTass(tass);
  const out = outDir;
  mkdirSync(out, { recursive: true });

  assemble(tass, root, out, join(root, 'roms', 'c64.asm'), 'c64');
  const image = readFileSync(join(out, 'c64.bin'));
  if (image.length !== 24576) {
    throw new Error(`c64.bin is ${image.length} bytes, not 24576: BASIC, a gap and the KERNAL are 8192 + 8192 + 8192.`);
  }
  const basic = image.subarray(0, 8192);
  const kernal = image.subarray(16384, 24576);
  // writeRom checks each ROM's size and first bytes against ROM_SIGNATURES. The checks here are those the table
  // doesn't hold.
  if (!begins(kernal.subarray(8192 - VECTORS.length), VECTORS)) {
    throw new Error(`kernal.rom ends ${[...kernal.subarray(8192 - VECTORS.length)].map(hex).join(' ')}, not ` +
      `${VECTORS.map(hex).join(' ')}.`);
  }
  if (begins(basic.subarray(0x1F52), [0x4F, 0x52]) && begins(kernal.subarray(0x04B9), [0x4F, 0x52])) {
    throw new Error('basic.rom holds $4F $52 at $1F52 and kernal.rom at $04B9: vc64web would read them as one ROM.');
  }
  writeRom(out, 'basic.rom', basic);
  writeRom(out, 'kernal.rom', kernal);

  const glyphs = join(root, 'roms', 'chargen', 'glyphs.txt');
  if (existsSync(glyphs)) {
    const { buildChargen } = await import('./chargen-build.mjs');
    writeRom(out, 'chargen.rom', Buffer.from(buildChargen(readFileSync(glyphs, 'utf8'))));
  }

  const dos = join(root, 'roms', 'dos1541', 'dos1541.asm');
  if (existsSync(dos)) {
    assemble(tass, root, out, dos, 'dos1541');
    writeRom(out, 'dos1541.rom', readFileSync(join(out, 'dos1541.bin')));
  }

  const labels = readLabels(readFileSync(join(out, 'c64.lbl'), 'utf8'));
  return { dir: out, labels };
}

async function main(argv) {
  const expects = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] !== '--expect' || i + 1 >= argv.length) {
      throw new Error('Usage: node tools/roms-build.mjs [--expect NAME=VALUE ...]');
    }
    const [name, value] = argv[++i].split('=');
    if (!name || value === undefined || value === '' || Number.isNaN(Number(value))) {
      throw new Error(`--expect takes NAME=VALUE with a number (0x hexadecimal or decimal), not ${argv[i]}.`);
    }
    expects.push([name, Number(value)]);
  }
  const { labels } = await buildRoms(join(import.meta.dirname, '..'));
  let failed = false;
  for (const [name, value] of expects) {
    const actual = labels.get(name);
    if (actual !== value) {
      failed = true;
      console.error(`${name}: expected 0x${value.toString(16)}, ` +
        `${actual === undefined ? 'no such label' : `found 0x${actual.toString(16)}`}`);
    }
  }
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
