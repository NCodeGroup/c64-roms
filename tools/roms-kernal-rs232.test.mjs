// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's RS-232 channel, device 2, and what the other routines keep ready for it
// (docs/designs/own-roms/kernal.md, section "RS-232"), on a PAL and an NTSC machine.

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

// The values of the eight standard rates, 50, 75, 110, 134.5, 150, 300, 600 and 1200 baud: clock / rate / 2 - 100 with
// the clocks of the Programmer's Reference Guide, pages 350 and 351, as the table of ADR-1006 rounds them.
const RATES = {
  NTSC: [0x278f, 0x1a3e, 0x11c5, 0x0e76, 0x0ced, 0x0645, 0x02f0, 0x0146],
  PAL: [0x2618, 0x1944, 0x111a, 0x0deb, 0x0c70, 0x0606, 0x02d1, 0x0137],
};

test('rs_rates_low and rs_rates_high hold the eight standard rates for NTSC and then for PAL', () => {
  const m = kernalReady();
  const rates = Array.from({ length: 16 }, (_, at) => (
    m.c64.read(label('rs_rates_low') + at) + 256 * m.c64.read(label('rs_rates_high') + at)
  ));
  assert.deepEqual(rates, [...RATES.NTSC, ...RATES.PAL]);
});
