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

// The channels' state: how many files are open, the input device and the output device.
const channels = ({ c64: { ram } }) => [ram[0x98], ram[0x99], ram[0x9a]];

// A machine with file 1 open on the screen, device 3, through $F34A.
function openScreen(ntsc) {
  const m = kernalReady({ ntsc });
  m.call(0xffba, { a: 1, x: 3, y: 0 });
  m.call(0xffbd, { a: 0 });
  assert.equal(m.call(0xf34a).carry, false);
  assert.deepEqual(channels(m), [1, 0, 3]);
  assert.deepEqual([m.c64.ram[0x0259], m.c64.ram[0x0263], m.c64.ram[0x026d]], [1, 3, 0x60]);
  return m;
}

for (const [name, ntsc] of MACHINES) {
  test(`${name}: $F34A opens a file and $F291 closes it`, () => {
    const m = openScreen(ntsc);
    assert.equal(m.call(0xf291, { a: 1 }).carry, false);
    assert.deepEqual(channels(m), [0, 0, 3]);
  });

  test(`${name}: $F20E makes the file the input and $F157 reads the screen's line from it`, () => {
    const m = openScreen(ntsc);
    for (const a of [0x48, 0x49]) m.call(0xe716, { a });
    m.call(0xe566);
    assert.equal(m.call(0xf20e, { x: 1 }).carry, false);
    assert.deepEqual(channels(m), [1, 3, 3]);
    const read = () => registers(m.call(0xf157, { x: 5, y: 7 }));
    assert.deepEqual([read(), read(), read()], [[0x48, 5, 7], [0x49, 5, 7], [0x0d, 5, 7]]);
  });

  test(`${name}: $F250 makes the file the output and $F1CA prints to it`, () => {
    const m = openScreen(ntsc);
    m.c64.ram[0x9a] = 0;
    assert.equal(m.call(0xf250, { x: 1 }).carry, false);
    assert.deepEqual(channels(m), [1, 0, 3]);
    assert.deepEqual(registers(m.call(0xf1ca, { a: 0x41, x: 5, y: 7 })), [0x41, 5, 7]);
    assert.equal(screenRows(m)[0], 'A');
  });

  test(`${name}: $F20E and $F250 return error 3 for a file that is not open`, () => {
    const m = kernalReady({ ntsc });
    for (const address of [0xf20e, 0xf250]) {
      const { a, carry } = m.call(address, { x: 1 });
      assert.deepEqual([a, carry], [3, true]);
    }
  });

  test(`${name}: $F13E takes a key from the buffer, and returns 0 when it is empty`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    ram.set([0x41, 0x42], 0x0277);
    ram[0xc6] = 2;
    const keys = [1, 2, 3].map(() => m.call(0xf13e).a);
    assert.deepEqual(keys, [0x41, 0x42, 0]);
  });

  test(`${name}: $F333 goes back to the keyboard and the screen, and $F32F closes every file too`, () => {
    const m = openScreen(ntsc);
    const { ram } = m.c64;
    ram.set([3, 0], 0x99);
    assert.equal(m.call(0xf333).carry, false);
    assert.deepEqual(channels(m), [1, 0, 3]);
    ram.set([3, 0], 0x99);
    assert.equal(m.call(0xf32f).carry, false);
    assert.deepEqual(channels(m), [0, 0, 3]);
  });
}

for (const [name, ntsc] of MACHINES) {
  for (const [what, address, entry, message] of [
    ['LOAD', 0xf4a5, 0xffd5, 'SEARCHING FOR X'],
    ['SAVE', 0xf5ed, 0xffd8, 'SAVING X'],
  ]) {
    test(`${name}: $${address.toString(16).toUpperCase()} is the ${what} the jump table's entry leads to`, () => {
      const m = kernalReady({ ntsc });
      const { cpu, ram } = m.c64;
      ram[0x9d] = 0x80;
      ram[0xc100] = 0x58;
      m.call(0xffbd, { a: 1, x: 0x00, y: 0xc1 });
      m.call(0xffba, { a: 1, x: 8, y: 0 });
      // No device answers on the bus: error 5, after the message.
      const { a, carry } = m.call(address);
      assert.deepEqual([a, carry], [5, true]);
      assert.equal(screenRows(m)[1], message);
      cpu.pc = entry;
      m.runUntil(() => cpu.pc === address, 100);
    });
  }
}

// The A key's number, and a program's own handler for ($028F) at $C000: it counts in $C100, takes the table at $EBC2
// whatever $028D holds and goes on at $EAE0.
const KEY_A = 10;
const HANDLER = [0xee, 0x00, 0xc1, 0xa9, 0xc2, 0x85, 0xf5, 0xa9, 0xeb, 0x85, 0xf6, 0x4c, 0xe0, 0xea];

// A machine with interrupts off and an empty keyboard buffer, so only the test's own scans run.
function scanReady(ntsc) {
  const m = kernalReady({ ntsc });
  m.c64.cpu.i = true;
  m.c64.ram[0xc6] = 0;
  return m;
}

const typed = ({ c64: { ram } }) => [...ram.subarray(0x0277, 0x0277 + ram[0xc6])];

for (const [name, ntsc] of MACHINES) {
  test(`${name}: $EB48 points $F5 to the table for $028D and enters the key of $CB`, () => {
    const m = scanReady(ntsc);
    const { ram } = m.c64;
    for (const [flags, character, table] of [
      [0, 0x41, 0xeb81], [1, 0xc1, 0xebc2], [2, 0xb0], [4, 0x01], [5, 0x01], [6, 0x01], [7, 0x01],
    ]) {
      ram[0xcb] = KEY_A;
      ram[0xc5] = 64;
      ram[0xc6] = 0;
      ram[0x028d] = flags;
      m.call(0xeb48);
      assert.deepEqual(typed(m), [character], `$028D = ${flags}`);
      if (table) assert.equal(word(ram, 0xf5), table);
      assert.deepEqual([ram[0x028e], ram[0xc5]], [flags, KEY_A]);
    }
  });

  test(`${name}: $EAE0 enters the key of $CB from the table at ($F5), and nothing for $FF`, () => {
    const m = scanReady(ntsc);
    const { ram } = m.c64;
    ram.fill(0xff, 0xc200, 0xc241);
    ram[0xc200 + KEY_A] = 0x2a;
    ram.set([0x00, 0xc2], 0xf5);
    for (const [key, entered] of [[KEY_A, [0x2a]], [KEY_A + 1, []]]) {
      ram[0xc5] = 64;
      ram[0xc6] = 0;
      ram[0xcb] = key;
      m.call(0xeae0, { a: 0x55, x: 0x66, y: 0x77 });
      assert.deepEqual(typed(m), entered);
      assert.equal(ram[0xc5], key);
    }
  });

  test(`${name}: the tables at $EB81 and $EBC2 have 65 bytes that end with $FF`, () => {
    const { c64 } = scanReady(ntsc);
    const table = (address) => Array.from({ length: 65 }, (_, key) => c64.read(address + key));
    for (const [address, a] of [[0xeb81, 0x41], [0xebc2, 0xc1]]) {
      const bytes = table(address);
      assert.deepEqual([bytes[KEY_A], bytes[1] & 0x7f, bytes[64]], [a, 0x0d, 0xff]);
    }
  });

  test(`${name}: SCNKEY goes through ($028F), and a handler there takes over the decoding`, () => {
    const m = scanReady(ntsc);
    const { keys, ram, vic } = m.c64;
    ram.set(HANDLER, 0xc000);
    ram[0xc100] = 0;
    ram.set([0x00, 0xc0], 0x028f);
    m.call(0xff9f);
    assert.equal(ram[0xc100], 0, 'no key is down');
    keys.add(KEY_A);
    m.call(0xff9f);
    assert.deepEqual([ram[0xc100], ...typed(m)], [1, 0xc1]);
    // SHIFT with C=: $EB48 switches the character set, and this handler doesn't go through it.
    keys.clear();
    keys.add(15);
    keys.add(61);
    const set = vic[0x18];
    m.call(0xff9f);
    assert.deepEqual([ram[0xc100], ram[0x028d], vic[0x18]], [2, 3, set]);
    ram.set([0x48, 0xeb], 0x028f);
    m.call(0xff9f);
    assert.equal(vic[0x18], set ^ 2);
  });
}

for (const [name, ntsc] of MACHINES) {
  test(`${name}: $F5C1 prints the file name, whatever the message flag $9D holds`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    ram.set([0x41, 0x42, 0x43], 0xc100);
    m.call(0xffbd, { a: 2, x: 0x00, y: 0xc1 });
    for (const flag of [0x00, 0x80]) {
      ram[0x9d] = flag;
      m.call(0xf5c1);
    }
    m.call(0xffbd, { a: 0 });
    m.call(0xf5c1);
    assert.equal(screenRows(m)[0], 'ABAB');
  });
}
