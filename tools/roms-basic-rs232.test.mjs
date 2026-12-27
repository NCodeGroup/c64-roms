// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what BASIC keeps ready for the RS-232 channel (docs/designs/own-roms/basic.md, sections "Statements and
// Functions That Differ" and "I/O Statements"), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { booted, direct, program } from './c64sim/rig.mjs';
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

const MEMTOP = 0x0283;
const FRETOP = 0x33;
const MEMSIZ = 0x37;

// A machine whose IOPEN and ICLOSE, the vectors at $031A and $031C, are a program's own routines at $C000 and $C100:
// the first lowers the KERNAL's top of memory by 512 bytes and the second raises it by as much, as RS-232's OPEN and
// CLOSE do for its buffers, and both return with the carry clear: dec $0284 or inc $0284, twice; clc; rts.
function hooked(ntsc) {
  const c64 = booted({ ntsc });
  const { ram } = c64.c64;
  ram.set([0xce, 0x84, 0x02, 0xce, 0x84, 0x02, 0x18, 0x60], 0xc000);
  ram.set([0xee, 0x84, 0x02, 0xee, 0x84, 0x02, 0x18, 0x60], 0xc100);
  ram.set([0x00, 0xc0, 0x00, 0xc1], 0x031a);
  return c64;
}

const word = (ram, at) => ram[at] | (ram[at + 1] << 8);

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`OPEN on device 2 takes a lower MEMTOP and clears the variables; CLOSE takes a higher one (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    ram[0x98] = 1;
    assert.deepEqual(direct(c64, 'A=5:A$="X"+"Y":OPEN 2,2:PRINT A;LEN(A$)'), [' 0  0']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), word(ram, FRETOP)], [0x9e00, 0x9e00, 0x9e00]);
    assert.equal(ram[0x98], 1, 'the file table keeps its file');
    assert.deepEqual(direct(c64, 'A=7:CLOSE 2:PRINT A'), [' 7']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0xa000]);
    ram[0x98] = 0;
    const rows = program(c64, ['10 A=5:OPEN 2,2', '20 PRINT A;PEEK(56)', '30 CLOSE 2:PRINT PEEK(56)']);
    assert.deepEqual(rows, [' 0  158', ' 160']);
  });

  test(`a MEMSIZ that POKE 55 and 56 lowered further stays through OPEN on device 2 and CLOSE (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    assert.deepEqual(direct(c64, 'POKE 55,0:POKE 56,144:CLR'), []);
    assert.deepEqual(direct(c64, 'A=5:OPEN 2,2:PRINT A'), [' 0']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), word(ram, FRETOP)], [0x9e00, 0x9000, 0x9000]);
    assert.deepEqual(direct(c64, 'CLOSE 2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0x9000]);
    // Lowered by less than the 512 bytes, MEMSIZ follows MEMTOP down, and it stays when the program lowers it again.
    assert.deepEqual(direct(c64, 'POKE 56,159:CLR:OPEN 2,2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0x9e00]);
    assert.deepEqual(direct(c64, 'POKE 56,150:CLR:CLOSE 2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0x9600]);
  });

  test(`OPEN on another device, a failed OPEN and a failed CLOSE leave BASIC's memory as it is (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    assert.deepEqual(direct(c64, 'A=5:OPEN 2,3:PRINT A'), [' 5']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0xa000]);
    // The two routines fail with error 5: lda #5; sec; rts.
    ram.set([0xa9, 0x05, 0x38, 0x60], 0xc000);
    ram.set([0xa9, 0x05, 0x38, 0x60], 0xc100);
    assert.deepEqual(direct(c64, 'OPEN 2,2'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'CLOSE 2'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'PRINT A'), [' 5']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0xa000]);
  });
}
