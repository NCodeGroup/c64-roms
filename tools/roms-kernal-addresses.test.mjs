// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Calls the KERNAL's routines at their published addresses, by number and not by label, as a program does
// (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { kernalReady, screenRows } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const MACHINES = [['PAL', false], ['NTSC', true]];

const word = (ram, address) => ram[address] | (ram[address + 1] << 8);
const registers = ({ a, x, y }) => [a, x, y];

for (const [name, ntsc] of MACHINES) {
  test(`${name}: $E566 homes the cursor`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    m.call(0xfff0, { x: 10, y: 5, carry: false });
    assert.deepEqual([ram[0xd6], ram[0xd3], word(ram, 0xd1)], [10, 5, 0x0400 + 10 * 40]);
    m.call(0xe566);
    assert.deepEqual([ram[0xd6], ram[0xd3]], [0, 0]);
    assert.deepEqual([word(ram, 0xd1), word(ram, 0xf3), ram[0xd5]], [0x0400, 0xd800, 39]);
  });

  test(`${name}: $E716 prints A on the screen and keeps A, X and Y`, () => {
    const m = kernalReady({ ntsc });
    // The output device is the serial bus: $E716 prints on the screen all the same.
    m.c64.ram[0x9a] = 8;
    const result = m.call(0xe716, { a: 0x41, x: 5, y: 7 });
    assert.deepEqual(registers(result), [0x41, 5, 7]);
    assert.equal(result.carry, false);
    m.call(0xe716, { a: 0x0d });
    m.call(0xe716, { a: 0x42 });
    assert.deepEqual(screenRows(m).slice(0, 2), ['A', 'B']);
  });
}

// The cycles of 10 interrupts and a half.
const TEN = { PAL: Math.round(0x4026 * 10.5), NTSC: Math.round(0x4296 * 10.5) };

for (const [name, ntsc] of MACHINES) {
  test(`${name}: a routine on ($0314) that ends at $EA7E runs once an interrupt, and A, X and Y come back`, () => {
    const m = kernalReady({ ntsc });
    const { cpu, ram } = m.c64;
    // lda #0; tax; tay; inc $C000; jmp $EA7E
    ram.set([0xa9, 0x00, 0xaa, 0xa8, 0xee, 0x00, 0xc0, 0x4c, 0x7e, 0xea], 0xc100);
    // lda #$11; ldx #$22; ldy #$33; jmp *
    ram.set([0xa9, 0x11, 0xa2, 0x22, 0xa0, 0x33, 0x4c, 0x06, 0xc2], 0xc200);
    ram[0xc000] = 0;
    ram.set([0x00, 0xc1], 0x0314);
    const clock = [...ram.subarray(0xa0, 0xa3)];
    const stack = cpu.sp;
    cpu.pc = 0xc200;
    cpu.i = false;
    m.run(TEN[name]);
    assert.ok(ram[0xc000] >= 10 && ram[0xc000] <= 11, `${ram[0xc000]} interrupts`);
    assert.deepEqual([...ram.subarray(0xa0, 0xa3)], clock, 'the handler at $EA31 does not run');
    m.runUntil(() => cpu.pc === 0xc206, 1000);
    assert.deepEqual(registers(cpu), [0x11, 0x22, 0x33]);
    assert.equal(cpu.sp, stack);
    assert.equal(cpu.i, false);
  });
}

for (const [name, ntsc] of MACHINES) {
  test(`${name}: $FD15 writes the default of each vector from $0314 to $0333 and of $028F`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    const vectors = () => [word(ram, 0x028f), ...ram.subarray(0x0314, 0x0334)];
    const defaults = vectors();
    assert.deepEqual([defaults[0], word(ram, 0x0314)], [0xeb48, 0xea31]);
    // $77 everywhere from the byte before each vector to the byte after it.
    ram.fill(0x77, 0x028e, 0x0292);
    ram.fill(0x77, 0x0313, 0x0335);
    m.c64.cpu.i = true;
    m.call(0xfd15);
    assert.deepEqual(vectors(), defaults);
    assert.deepEqual([0x028e, 0x0291, 0x0313, 0x0334].map((at) => ram[at]), [0x77, 0x77, 0x77, 0x77]);
  });

  test(`${name}: $FF5B clears the screen, finds the machine and sets its timer`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.ram[0x02a6] = 0xff;
    c64.ram[0x0400] = 0x01;
    c64.cia1.latchA = 0x1234;
    m.call(0xff5b);
    assert.equal(c64.ram[0x02a6], ntsc ? 0 : 1);
    assert.equal(c64.ram[0x0400], 0x20);
    assert.equal(c64.cia1.latchA, ntsc ? 0x4295 : 0x4025);
  });
}
