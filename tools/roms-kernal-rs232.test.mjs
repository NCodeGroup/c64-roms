// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what the KERNAL keeps ready for the RS-232 channel (docs/designs/own-roms/kernal.md, section "RS-232"), on a
// PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { kernalReady, label } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const ENABL = 0x02a1;
const RS_LAST = 0x02a5;

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`while ENABL is 0 the hold-off pair leaves CIA 2 alone, and rs_hold sets $02A5 to 0 (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.write(0xdd0d, 0x82);
    c64.cia2.flags = 0x10;
    c64.ram[RS_LAST] = 0x80;
    const held = m.call(label('rs_hold'), { a: 0x12, x: 3, y: 4, carry: true });
    assert.deepEqual([held.a, held.x, held.y, held.carry], [0x12, 3, 4, true]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags, c64.ram[RS_LAST]], [0x02, 0x10, 0]);
    const released = m.call(label('rs_release'), { a: 0x34, x: 5, y: 6 });
    assert.deepEqual([released.a, released.x, released.y, released.carry], [0x34, 5, 6, false]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags], [0x02, 0x10]);
  });

  test(`rs_hold masks CIA 2, and rs_release drops what built up and writes the mask in ENABL (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    let nmis = 0;
    const interrupt = c64.cpu.interrupt.bind(c64.cpu);
    c64.cpu.interrupt = (vector, brk) => {
      if (vector === 0xfffa) nmis += 1;
      interrupt(vector, brk);
    };
    c64.ram[ENABL] = 0x11;
    c64.write(0xdd0d, 0x91);
    c64.ram[RS_LAST] = 0x80;
    const held = m.call(label('rs_hold'), { a: 0x12, x: 3, y: 4, carry: true });
    assert.deepEqual([held.a, held.x, held.y, held.carry], [0x12, 3, 4, true]);
    assert.deepEqual([c64.cia2.mask, c64.ram[RS_LAST]], [0, 0]);
    c64.cia2.flags = 0x13;
    const released = m.call(label('rs_release'), { a: 0x34, x: 5, y: 6 });
    assert.deepEqual([released.a, released.x, released.y, released.carry], [0x34, 5, 6, false]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags, nmis], [0x11, 0, 0]);
  });
}

for (const ntsc of [false, true]) {
  test(`IOINIT sets ENABL to 0 and masks CIA 2 (${ntsc ? 'NTSC' : 'PAL'})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.ram[ENABL] = 0x13;
    c64.write(0xdd0d, 0x93);
    m.call(0xff84);
    assert.deepEqual([c64.ram[ENABL], c64.cia2.mask], [0, 0]);
  });
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`READST gives RSSTAT once and then 0 while $02A5 is not 0, and $90 after a bus call (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    const RSSTAT = 0x0297;
    ram[0x90] = 0x40;
    ram[RSSTAT] = 0x8a;
    ram[RS_LAST] = 0x80;
    assert.equal(m.call(0xffb7).a, 0x8a);
    assert.equal(m.call(0xffb7).a, 0);
    assert.deepEqual([ram[RSSTAT], ram[0x90], ram[RS_LAST]], [0, 0x40, 0x80]);
    // CLRCHN, with RS-232 as the input and the output device, leaves $02A5 as it is. CIOUT, which keeps its first
    // byte back and so leaves the status alone, calls rs_hold, which sets $02A5 to 0.
    ram[RSSTAT] = 0x08;
    ram[0x99] = 2;
    ram[0x9a] = 2;
    m.call(0xffcc);
    assert.deepEqual([ram[RS_LAST], ram[0x99], ram[0x9a]], [0x80, 0, 3]);
    m.call(0xffa8, { a: 0x41 });
    assert.equal(ram[RS_LAST], 0);
    assert.equal(m.call(0xffb7).a, 0x40);
    assert.deepEqual([ram[RSSTAT], ram[0x90]], [0x08, 0x40]);
  });
}
