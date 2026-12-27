// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Plays the sample disk (tools/c64sim/sample-disk.mjs) on the built ROMs in VICE's x64sc, as a PAL and an NTSC
// machine: it lists the directory, starts MENU as the disk's first program, takes its first entry, and runs SAMPLE and
// SAMPLE BASIC. It exits 1 when a machine doesn't show what STEPS asks for. CI runs it on every pull request
// (ADR-1027), after node tools/vice.mjs --install; docs/designs/own-roms/emulator.md says what it checks.
//
// Usage: node tools/vice-sample-disk.mjs

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sampleDisk } from './c64sim/sample-disk.mjs';

/**
 * The steps of tools/vice.mjs that play the disk. A `wait` for a text that a typed line brings comes right after it,
 * before any `ready`, since a slow computer may not have typed the line yet. The directory's rows are those of the disk
 * that tools/c64sim/sample-disk.mjs writes, and the programs' rows are what the listings in tools/fixtures/ print by
 * BASIC V2's published rules. The rows with RND's and FRE's numbers aren't among them, since no published figure fixes
 * those.
 */
export const STEPS = [
  'type LOAD"$",8',
  'wait LOADING',
  'ready',
  'type LIST',
  'wait BLOCKS FREE',
  'ready',
  'row 0 "SAMPLE DISK     " SD 2A',
  'row 1    "MENU"             PRG',
  'row 1    "SAMPLE"           PRG',
  'row 3    "SAMPLE BASIC"     PRG',
  'row 659 BLOCKS FREE.',

  'type LOAD"*",8',
  'wait SEARCHING FOR *',
  'ready',
  'type RUN',
  'wait 2 SAMPLE BASIC',
  'row   SAMPLE DISK',
  // The key 1 alone, for MENU's GET.
  'monitor keybuf 1',
  'wait LOAD"SAMPLE",8',
  'ready',

  'type LOAD"SAMPLE",8',
  'wait SEARCHING FOR SAMPLE',
  'ready',
  'type RUN',
  'wait 81  100',
  'ready',
  'row  0  1  4  9  16  25  36  49  64  81  100',

  'type LOAD"SAMPLE BASIC",8',
  'wait SEARCHING FOR SAMPLE BASIC',
  'ready',
  'type RUN',
  'wait TAB  SPC 28',
  'row   SAMPLE BASIC',
  'row SUM OF SQUARES 173',
  'row ONNE',
  'row TWWO',
  'row THHE',
  'row IN THE SUBROUTINE',
  'row NO KEY',
  'row  83  1.78539816  83A',
  // RETURN alone: SAMPLE BASIC's WAIT 198,1 goes on while the count of waiting keys is odd.
  'monitor keybuf \\x0d',
  'ready',
  'row  3',
  'screen',
];

/** The arguments of node that play the disk image on a PAL or an NTSC machine. */
export function viceCommand(disk, ntsc) {
  return [join(import.meta.dirname, 'vice.mjs'), ...(ntsc ? ['--ntsc'] : []), '--disk', disk, ...STEPS];
}

function main() {
  const folder = mkdtempSync(join(tmpdir(), 'vice-sample-disk-'));
  try {
    const disk = join(folder, 'sample.d64');
    writeFileSync(disk, sampleDisk());
    for (const ntsc of [false, true]) {
      const name = ntsc ? 'NTSC' : 'PAL';
      console.log(`The sample disk on ${name}:`);
      const { status } = spawnSync(process.execPath, viceCommand(disk, ntsc), {
        stdio: ['ignore', 'inherit', 'inherit'],
      });
      if (status !== 0) {
        console.error(`The sample disk doesn't play on ${name}.`);
        process.exitCode = 1;
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
