// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the parts of tools/vice-short-bits.mjs that need no x64sc: that tools/vice.mjs takes its steps, that it reads
// the drive's memory from what they print, and, on the test machine, that the talker's bits are as short as it says.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { booted, direct, dosLabel } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { tassTest } from './test-needs.mjs';
import { driveBytes, sentCommand, talker, talkerSteps, TALKER } from './vice-short-bits.mjs';
import { parseArguments } from './vice.mjs';

tassTest('tools/vice.mjs takes the steps, which write the whole talker', () => {
  const program = talker();
  const { steps } = parseArguments(talkerSteps(program, 0x0200));
  const written = [];
  for (const { name, value } of steps) {
    if (name !== 'monitor' || !value.startsWith('> ')) continue;
    const [, address, ...bytes] = value.split(' ');
    assert.equal(Number.parseInt(address, 16), TALKER + written.length);
    written.push(...bytes.map((byte) => Number.parseInt(byte, 16)));
  }
  assert.deepEqual(written, [...program]);
  assert.ok(steps.some(({ value }) => value === 'device 8: ; m 200 239 ; device c:'));
});

test("the drive's memory is read from the monitor's rows for it", () => {
  const output = "Setting default device to `Disk8'\n"
    + '>8:0200  4e 3a 05 2a  4f 74 99 be   n:e*oT..\n>8:0208  d3 f8                       S.\n';
  assert.deepEqual(driveBytes(output), [0x4e, 0x3a, 0x05, 0x2a, 0x4f, 0x74, 0x99, 0xbe, 0xd3, 0xf8]);
});

// The 61 bytes the talker sends, each of 8 bits: LISTEN, the channel, the command's 58 and UNLISTEN.
const BITS = 61 * 8;

tassTest('the talker holds CLK 20 cycles low and 20 high in every bit, and the test machine reads them', () => {
  const program = talker();
  const command = sentCommand(program);
  assert.equal(new Set(command.slice(2)).size, 56, 'the characters behind "N:" are of 56 values');
  assert.equal(command.slice(2).some((byte) => [0x0d, 0x2c, 0x3a].includes(byte)), false, 'and none ends the name');
  for (const ntsc of [false, true]) {
    const machine = ntsc ? 'NTSC' : 'PAL';
    const m = booted({ ntsc, drive: true, disk: sampleDisk() });
    const { c64 } = m;
    program.forEach((byte, index) => c64.write(TALKER + index, byte));
    // How long CLK stays low and high while the screen is off: the talker's bytes, not the KERNAL's.
    const held = { low: [], high: [] };
    const step = c64.step.bind(c64);
    let pulled = c64.bus.c64Clk;
    let since = null;
    c64.step = () => {
      const added = step();
      const off = (c64.vic[0x11] & 0x10) === 0;
      if (off && c64.bus.c64Clk !== pulled) {
        if (since !== null) held[pulled ? 'low' : 'high'].push(c64.cycles - since);
        since = c64.cycles;
      }
      pulled = c64.bus.c64Clk;
      return added;
    };
    const rows = direct(m, `SYS${TALKER}`);
    assert.deepEqual(rows, ['73,NCODE DOS V1 1541,00,00', '30, SYNTAX ERROR,00,00'], machine);
    for (const [level, times] of Object.entries(held)) {
      assert.equal(Math.min(...times), 20, `${machine}: the shortest CLK ${level}`);
      assert.equal(times.filter((cycles) => cycles === 20).length, BITS, `${machine}: the bits with CLK ${level} 20`);
    }
    const buffer = dosLabel('cmd_buf');
    assert.deepEqual(command.map((_, index) => m.drive.read(buffer + index)), command, `${machine}: the drive's bytes`);
  }
});
