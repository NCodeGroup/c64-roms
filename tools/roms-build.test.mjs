// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/roms-build.mjs: the label reader, the 64tass finder and its version check, the signature check and the
// build itself.

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { test } from 'node:test';
import {
  buildRoms, checkSignature, checkTass, findOnPath, findTass, readLabels, readTassVersion, ROM_SIGNATURES, TASS,
  tassCachePath,
} from './roms-build.mjs';
import { tassTest } from './test-needs.mjs';

const root = join(import.meta.dirname, '..');

test('readLabels reads decimal and hexadecimal values', () => {
  const labels = readLabels('SQR\t\t= $e006\nSTART = 40960\nbad line\nlow_case\t= $00FF\n');
  assert.equal(labels.get('SQR'), 0xE006);
  assert.equal(labels.get('START'), 40960);
  assert.equal(labels.get('low_case'), 0xFF);
  assert.equal(labels.size, 3);
});

test('readLabels reads a label file with Windows line ends', () => {
  const labels = readLabels('SQR\t\t= $e006\r\nSTART = 40960\r\nlow_case\t= $00FF\r\n');
  assert.equal(labels.get('SQR'), 0xE006);
  assert.equal(labels.get('START'), 40960);
  assert.equal(labels.get('low_case'), 0xFF);
  assert.equal(labels.size, 3);
});

test('findTass fails when TASS64 names a missing file', () => {
  assert.throws(() => findTass({ TASS64: join(root, 'no', 'such', '64tass') }), /TASS64 names .*doesn't exist/);
});

test('findTass takes the 64tass tools/tass-install.mjs installed in the cache folder before one on PATH', () => {
  const cache = mkdtempSync(join(tmpdir(), 'c64-roms-cache-'));
  try {
    const built = tassCachePath({ XDG_CACHE_HOME: cache });
    assert.equal(dirname(built), join(cache, 'c64-roms', `64tass-${TASS.version}`));
    const other = join(cache, 'bin');
    mkdirSync(dirname(built), { recursive: true });
    mkdirSync(other);
    writeFileSync(built, '');
    writeFileSync(join(other, '64tass'), '');
    writeFileSync(join(other, '64tass.exe'), '');
    assert.equal(findTass({ XDG_CACHE_HOME: cache, PATH: other }), built);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});

test('findTass names the install command when it finds no 64tass', () => {
  const cache = mkdtempSync(join(tmpdir(), 'c64-roms-cache-'));
  try {
    assert.throws(() => findTass({ XDG_CACHE_HOME: cache, PATH: '' }), /node tools\/tass-install\.mjs --install/);
  } finally {
    rmSync(cache, { recursive: true, force: true });
  }
});

test('readTassVersion reads the version a --version line names', () => {
  assert.equal(readTassVersion('64tass Turbo Assembler Macro V1.60.3243\n'), '1.60.3243');
  assert.throws(() => readTassVersion('64tass: command not found'), /printed no version/);
});

test('checkTass takes the pinned version and refuses another', () => {
  assert.equal(checkTass('64tass', () => `64tass Turbo Assembler Macro V${TASS.version}\n`), TASS.version);
  assert.throws(() => checkTass('/usr/bin/64tass', () => '64tass Turbo Assembler Macro V1.59.3120\n'),
    /\/usr\/bin\/64tass is 64tass 1\.59\.3120, and the ROMs are built with \d+\.\d+\.\d+/);
});

test('the pin names one version in its package, its source release and its Windows build', () => {
  assert.match(TASS.version, /^\d+\.\d+\.\d+$/);
  assert.ok(TASS.ubuntu.startsWith(`${TASS.version}-`));
  assert.ok(TASS.source.endsWith(`/64tass-${TASS.version}-src.zip`));
  assert.match(TASS.sha256, /^[0-9a-f]{64}$/);
  assert.ok(TASS.windows.startsWith('https://downloads.sourceforge.net/project/tass64/binaries/'));
  assert.ok(TASS.windows.endsWith(`/64tass-${TASS.version}.zip`));
  assert.match(TASS.windowsSha256, /^[0-9a-f]{64}$/);
});

test('checkSignature takes every table entry and refuses the rest', () => {
  for (const [file, { size, starts }] of Object.entries(ROM_SIGNATURES)) {
    for (const start of starts) {
      const bytes = Buffer.alloc(size);
      bytes.set(start);
      checkSignature(file, bytes);
    }
  }
  const basic = (start, size = 8192) => {
    const bytes = Buffer.alloc(size);
    bytes.set(start);
    return bytes;
  };
  assert.throws(() => checkSignature('basic.rom', basic([0x94, 0xE3, 0x7B], 8191)), /basic\.rom/);
  assert.throws(() => checkSignature('basic.rom', basic([0xFF, 0xE3, 0x7B])), /basic\.rom/);
  assert.throws(() => checkSignature('basic.rom', basic([0x01, 0x02, 0x03])), /\$01 \$02 \$03.*vc64web would not/);
  assert.throws(() => checkSignature('other.rom', basic([0x94, 0xE3, 0x7B])), /other\.rom/);
});

tassTest('the built BASIC and KERNAL ROMs have their sizes, first bytes and vectors', async () => {
  const { dir, labels } = await buildRoms(root, { outDir: mkdtempSync(join(tmpdir(), 'c64-roms-')) });
  const basic = readFileSync(join(dir, 'basic.rom'));
  const kernal = readFileSync(join(dir, 'kernal.rom'));
  assert.equal(basic.length, 8192);
  assert.equal(kernal.length, 8192);
  assert.deepEqual([...basic.subarray(0, 3)], [0x94, 0xE3, 0x7B]);
  assert.deepEqual([...kernal.subarray(0, 3)], [0x85, 0x56, 0x20]);
  // The seam of ADR-1013: BASIC's ROM ends with jmp $E000, where the KERNAL's begins with the rest of EXP.
  assert.deepEqual([...basic.subarray(0x1FFD)], [0x4C, 0x00, 0xE0]);
  assert.equal(labels.get('STOLD'), 0xE000);
  assert.deepEqual([...kernal.subarray(8186)], [0x43, 0xFE, 0xE2, 0xFC, 0x48, 0xFF]);
  assert.equal(labels.get('SQR'), 0xBF71);
});

test('findOnPath gives the first file with one of the names in a folder on PATH, else null', () => {
  const work = mkdtempSync(join(tmpdir(), 'roms-build-test-'));
  try {
    const first = join(work, 'a');
    const second = join(work, 'b');
    mkdirSync(join(first, 'tool'), { recursive: true });
    mkdirSync(second);
    writeFileSync(join(second, 'tool'), 'x');
    assert.equal(findOnPath(['tool'], { PATH: [first, second].join(delimiter) }), join(second, 'tool'));
    assert.equal(findOnPath(['other'], { PATH: first }), null);
    assert.equal(findOnPath(['tool'], {}), null);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
});
