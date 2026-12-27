// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what BASIC keeps ready for the RS-232 channel (docs/designs/own-roms/basic.md, sections "Statements and
// Functions That Differ" and "I/O Statements"), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { booted, direct } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

for (const ntsc of [false, true]) {
  test(`ST is RSSTAT once and then 0 while $02A5 is not 0, and $90 after a bus call (${ntsc ? 'NTSC' : 'PAL'})`, () => {
    const c64 = booted({ ntsc });
    const { ram } = c64.c64;
    ram[0x90] = 0x40;
    ram[0x0297] = 0x08;
    ram[0x02a5] = 0x80;
    assert.deepEqual(direct(c64, 'PRINT ST;ST'), [' 8  0']);
    ram[0x0297] = 0x80;
    assert.deepEqual(direct(c64, 'PRINT ST'), ['-128']);
    // No device 8 is on the bus: LISTEN sets $02A5 to 0 and status bit 7, so ST is the bus's status and not RSSTAT.
    ram[0x0297] = 0x08;
    assert.deepEqual(direct(c64, 'OPEN 1,8,15,"I"'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'PRINT ST'), ['-128']);
    assert.deepEqual([ram[0x0297], ram[0x02a5]], [0x08, 0]);
  });
}
