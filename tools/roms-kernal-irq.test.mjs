// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's interrupt handler, the clock, the tape deck's motor, STOP and RESTORE
// (docs/designs/own-roms/kernal.md, sections "Interrupts" and "The Clock and the STOP Key") on the test machine.

import assert from 'node:assert/strict';
import { IDLE_LOOP, kernalReady, label } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { romTest as test } from './test-needs.mjs';

const STOP_KEY = 63;
const SCREEN = 0x0400;
const COLOURS = 0xd800;

// The cycles of one interrupt on a PAL machine.
const PERIOD = 0x4025 + 1;
const clock = (ram) => (ram[0xa0] << 16) | (ram[0xa1] << 8) | ram[0xa2];

// Two interrupts or more on either machine, and the deck's motor line, bit 5 of $01, which runs the motor at 0.
const TWO_INTERRUPTS = 40000;
const MOTOR = 0x20;
const INTERLOCK = 0xc0;

// A machine after start-up with interrupts running and a tape of short pulses in its deck, no key of it down.
function withDeck(ntsc) {
  const m = kernalReady({ ntsc });
  m.c64.deck = new TapeDeck({ tape: new Array(5000).fill(360) });
  m.idle(TWO_INTERRUPTS);
  return m;
}

for (const ntsc of [false, true]) {
  const name = ntsc ? 'an NTSC' : 'a PAL';

  test(`the clock advances 60 jiffies a second on ${name} machine`, () => {
    const m = kernalReady({ ntsc });
    const before = clock(m.c64.ram);
    m.idle(ntsc ? 1022727 : 985248);
    const gained = clock(m.c64.ram) - before;
    assert.ok(gained >= 59 && gained <= 61, `${gained} jiffies`);
  });

  test(`a hooked interrupt routine runs 60 times a second on ${name} machine`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    // inc $C000; jmp $EA31
    ram.set([0xee, 0x00, 0xc0, 0x4c, 0x31, 0xea], 0xc100);
    ram[0xc000] = 0;
    ram[0x0314] = 0x00;
    ram[0x0315] = 0xc1;
    m.idle(ntsc ? 1022727 : 985248);
    assert.ok(ram[0xc000] >= 59 && ram[0xc000] <= 61, `${ram[0xc000]} calls`);
  });

  test(`the deck's motor runs while a key of the deck is down on ${name} machine`, () => {
    const m = withDeck(ntsc);
    const { c64 } = m;
    const { deck, ram } = c64;
    assert.deepEqual([c64.motor, ram[INTERLOCK], deck.position], [false, 0, 0]);
    // BASIC's ROM is out, bit 0 at 0, and the interrupt leaves that bit and the write line, bit 3, alone.
    c64.write(1, 0x3e);
    deck.play();
    m.idle(TWO_INTERRUPTS);
    assert.deepEqual([c64.motor, ram[INTERLOCK], c64.read(1) & 0x3f], [true, 0, 0x0e]);
    const { position } = deck;
    assert.ok(position > 50, `${position} pulses went by`);
    deck.stop();
    m.idle(TWO_INTERRUPTS);
    assert.deepEqual([c64.motor, ram[INTERLOCK], c64.read(1) & 0x3f], [false, 0, 0x3e]);
  });

  test(`$C0 leaves the motor to a program until the key goes up on ${name} machine`, () => {
    const m = withDeck(ntsc);
    const { c64 } = m;
    const { deck, ram } = c64;
    deck.play();
    m.idle(TWO_INTERRUPTS);
    ram[INTERLOCK] = 1;
    for (const on of [false, true, false]) {
      c64.write(1, on ? c64.read(1) & ~MOTOR : c64.read(1) | MOTOR);
      m.idle(TWO_INTERRUPTS);
      assert.deepEqual([c64.motor, ram[INTERLOCK]], [on, 1]);
    }
    ram[INTERLOCK] = 0;
    m.idle(TWO_INTERRUPTS);
    assert.equal(c64.motor, true);
    ram[INTERLOCK] = 1;
    deck.stop();
    m.idle(TWO_INTERRUPTS);
    assert.deepEqual([c64.motor, ram[INTERLOCK]], [false, 0]);
  });

  test(`no program keeps the motor on with no key of the deck down on ${name} machine`, () => {
    const m = withDeck(ntsc);
    const { c64 } = m;
    for (const interlock of [0, 1]) {
      c64.ram[INTERLOCK] = interlock;
      c64.write(1, c64.read(1) & ~MOTOR);
      assert.equal(c64.motor, true);
      m.idle(TWO_INTERRUPTS);
      assert.deepEqual([c64.motor, c64.ram[INTERLOCK]], [false, 0]);
    }
    // $C0 goes back to 0 with the motor off too.
    c64.ram[INTERLOCK] = 1;
    m.idle(TWO_INTERRUPTS);
    assert.deepEqual([c64.motor, c64.ram[INTERLOCK]], [false, 0]);
  });
}

test('the clock wraps to 0 after $4F19FF', () => {
  const m = kernalReady();
  const { ram } = m.c64;
  m.call(label('settim'), { a: 0xff, x: 0x19, y: 0x4f });
  assert.equal(clock(ram), 0x4f19ff);
  m.call(label('udtim'));
  assert.equal(clock(ram), 0);
  m.call(label('udtim'));
  assert.equal(clock(ram), 1);
});

test('the clock carries into its middle and high bytes', () => {
  const m = kernalReady();
  const { ram } = m.c64;
  m.call(label('settim'), { a: 0xff, x: 0xff, y: 0x01 });
  m.call(label('udtim'));
  assert.equal(clock(ram), 0x020000);
});

test('SETTIM then RDTIM return what was set', () => {
  const m = kernalReady();
  const { ram } = m.c64;
  m.call(label('settim'), { a: 0x12, x: 0x34, y: 0x01 });
  assert.deepEqual([ram[0xa0], ram[0xa1], ram[0xa2]], [0x01, 0x34, 0x12]);
  const result = m.call(label('rdtim'));
  assert.deepEqual([result.a, result.x, result.y], [0x12, 0x34, 0x01]);
  assert.equal(m.c64.cpu.i, false);
});

test('the cursor flips its character and colour every 20 interrupts', () => {
  const m = kernalReady();
  const { c64 } = m;
  const at = (c64.ram[0xd1] | (c64.ram[0xd2] << 8)) + c64.ram[0xd3];
  const colour = COLOURS + (at - SCREEN);
  c64.ram[at] = 0x41;
  c64.write(colour, 3);
  c64.ram[0x0287] = 3;
  c64.ram[0x0286] = 5;
  c64.ram[0xcc] = 0;
  c64.ram[0xcd] = 20;
  c64.ram[0xcf] = 0;
  m.idle(Math.round(PERIOD * 20.5));
  assert.equal(c64.ram[at], 0xc1);
  assert.equal(c64.read(colour) & 0x0f, 5);
  assert.equal(c64.ram[0xce], 0x41);
  assert.notEqual(c64.ram[0xcf], 0);
  m.idle(PERIOD * 20);
  assert.equal(c64.ram[at], 0x41);
  assert.equal(c64.read(colour) & 0x0f, 3);
  assert.equal(c64.ram[0xcf], 0);
});

test('the cursor stays still while $CC is not 0', () => {
  const m = kernalReady();
  const { c64 } = m;
  c64.ram[SCREEN] = 0x41;
  c64.ram[0xcc] = 1;
  m.idle(PERIOD * 45);
  assert.equal(c64.ram[SCREEN], 0x41);
});

test('a key pressed for a while reaches the buffer through the interrupt', () => {
  const m = kernalReady();
  const { ram } = m.c64;
  ram[0xc6] = 0;
  m.idle(1);
  m.press(10, 40000);
  assert.equal(ram[0xc6], 1);
  assert.equal(ram[0x0277], 0x41);
});

test('STOP returns with zero and carry set while the STOP key is down, and empties the buffer', () => {
  const m = kernalReady();
  const { ram } = m.c64;
  m.c64.keys.add(STOP_KEY);
  m.idle(PERIOD * 3);
  assert.equal(ram[0x91], 0x7f);
  assert.ok(ram[0xc6] > 0);
  const result = m.call(0xffe1);
  m.c64.keys.delete(STOP_KEY);
  assert.equal(result.zero, true);
  assert.equal(result.carry, true);
  assert.equal(ram[0xc6], 0);
});

test('STOP returns with the zero flag clear while the STOP key is up', () => {
  const m = kernalReady();
  m.idle(PERIOD * 3);
  assert.equal(m.c64.ram[0x91], 0xff);
  assert.equal(m.call(0xffe1).zero, false);
});

test('a BRK reaches BASIC warm start', () => {
  const m = kernalReady();
  const { c64 } = m;
  c64.ram[0xc200] = 0x00;
  c64.cpu.pc = 0xc200;
  c64.cpu.i = false;
  const warm = label('basic_warm');
  m.runUntil((x) => x.c64.cpu.pc === warm, 100000);
});

test('RESTORE alone returns to the interrupted loop', () => {
  const m = kernalReady();
  const { c64 } = m;
  m.idle(100);
  m.restoreKey();
  const warm = label('basic_warm');
  let entered = false;
  let restarted = false;
  m.runUntil((x) => {
    const { pc } = x.c64.cpu;
    if (pc === 0xfe43) entered = true;
    if (pc === warm) restarted = true;
    return entered && pc === IDLE_LOOP;
  }, 5000);
  assert.equal(restarted, false);
  assert.equal(c64.cpu.i, false);
});

test('RESTORE with the STOP key down reaches BASIC warm start and restores the vectors', () => {
  const m = kernalReady();
  const { c64 } = m;
  c64.ram[0x0314] = 0x00;
  c64.ram[0x0315] = 0xc1;
  c64.ram.set([0x4c, 0x31, 0xea], 0xc100);
  c64.keys.add(STOP_KEY);
  m.idle(PERIOD * 3);
  // Back in the idle loop, where $DC00 is $7F, as "The Clock and the STOP Key" has it.
  m.runUntil((x) => x.c64.cpu.pc === IDLE_LOOP, 100000);
  assert.equal(c64.ram[0x91], 0x7f);
  m.restoreKey();
  const warm = label('basic_warm');
  m.runUntil((x) => x.c64.cpu.pc === warm, 200000);
  c64.keys.delete(STOP_KEY);
  assert.equal(c64.ram[0x0314], 0x31);
  assert.equal(c64.ram[0x0315], 0xea);
});
