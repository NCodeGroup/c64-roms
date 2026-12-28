// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Checks on VICE's x64sc, as a PAL and an NTSC machine, that the drive's ROM reads the shortest bits the serial bus
// allows a talker: CLK 20 cycles low and 20 high. It puts the talker of tools/fixtures/short-bits.asm into the C64's
// memory and runs it, and it exits 1 when on either machine the drive's status or the command in the drive's memory
// isn't what the talker sent. It needs the built ROMs, 64tass and x64sc. docs/designs/own-roms/emulator.md says how it
// works, and docs/designs/own-roms/dos1541.md, "The published timings", what it showed.
//
// Usage: node tools/vice-short-bits.mjs [--roms <folder>]

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assemble, dosLabel } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { memoryBytes } from './vice.mjs';

/** Where the talker stands: SYS 49152. */
export const TALKER = 0xc000;

// The command's length, and the bytes that one > command of the monitor writes.
const COMMAND = 58;
const LINE = 32;

const hex = (byte) => byte.toString(16).padStart(2, '0');

/** The assembled talker, whose last 58 bytes are the command it sends. */
export function talker() {
  return assemble(readFileSync(new URL('fixtures/short-bits.asm', import.meta.url), 'utf8'));
}

/** The command that the talker sends. */
export function sentCommand(program) {
  return [...program.subarray(-COMMAND)];
}

/**
 * The steps of tools/vice.mjs that write the talker into memory, run it and print the drive's command buffer, whose
 * address is `buffer`. The status is that of a drive just started, 73, and then 30 for the command's name, which is too
 * long. A drive that takes no byte leaves the second status at 0.
 */
export function talkerSteps(program, buffer) {
  const lines = [];
  for (let at = 0; at < program.length; at += LINE) {
    lines.push(`monitor > ${(TALKER + at).toString(16)} ${[...program.subarray(at, at + LINE)].map(hex).join(' ')}`);
  }
  const last = buffer + COMMAND - 1;
  return [
    ...lines,
    `type SYS${TALKER}`,
    'wait ,00,00',
    'ready',
    `monitor device 8: ; m ${buffer.toString(16)} ${last.toString(16)} ; device c:`,
    'row 73,NCODE DOS V1 1541,00,00',
    'row 30, SYNTAX ERROR,00,00',
  ];
}

/** The bytes of the drive's memory in what tools/vice.mjs printed: the monitor marks their rows with 8, not C. */
export function driveBytes(output) {
  return memoryBytes(output.replace(/^>8:/gm, '>C:'));
}

function main(options) {
  // The tool chooses each run's machine and disk itself, so of the options of tools/vice.mjs it takes --roms alone.
  if (options.length > 0 && (options.length !== 2 || options[0] !== '--roms')) {
    console.error('Usage: node tools/vice-short-bits.mjs [--roms <folder>]');
    process.exitCode = 1;
    return;
  }
  const program = talker();
  const steps = talkerSteps(program, dosLabel('cmd_buf'));
  const folder = mkdtempSync(join(tmpdir(), 'vice-short-bits-'));
  try {
    // tools/vice.mjs starts a drive only with a disk in it.
    const disk = join(folder, 'sample.d64');
    writeFileSync(disk, sampleDisk());
    for (const ntsc of [false, true]) {
      const name = ntsc ? 'NTSC' : 'PAL';
      const { status, stdout } = spawnSync(process.execPath, [
        join(import.meta.dirname, 'vice.mjs'), ...options, ...(ntsc ? ['--ntsc'] : []), '--disk', disk, ...steps,
      ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
      console.log(`Bits of 20 cycles low and 20 high on ${name}:\n${stdout}`);
      const read = driveBytes(stdout);
      // Without the drive's memory there is nothing to compare: tools/vice.mjs has said above why it stopped.
      if (read.length === 0) {
        console.error(`tools/vice.mjs stopped before it printed the drive's memory on ${name}.\n`);
        process.exitCode = 1;
        continue;
      }
      const same = read.join() === sentCommand(program).join();
      if (!same) console.error("The command in the drive's memory isn't the one the talker sent.");
      if (same && status === 0) {
        console.log(`The drive reads them on ${name}.\n`);
      } else {
        console.error(`The drive doesn't read them on ${name}.\n`);
        process.exitCode = 1;
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
