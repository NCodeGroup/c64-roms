// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's read of a block of the tape (docs/designs/own-roms/kernal.md, section "The Tape"), by its labels,
// on the test machine's deck playing tapes its encoder made: the pulses, the bytes, both copies, the countdowns and
// the STOP key, as ADR-1005, ADR-1023 and ADR-1033 in docs/decisions/ fix them. Each test runs on PAL and NTSC.

import assert from 'node:assert/strict';
import { kernalReady, label } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { BLOCK_LEADER, LONG, MEDIUM, SHORT, encodeBlock } from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const STOP_KEY = 63;
const CALLER = 0xc000;
const RESULT = 0xc200;
const START = 0x2000;
const PAYLOAD = Uint8Array.from({ length: 300 }, (_, index) => (index * 7 + 3) & 0xff);
const END = START + PAYLOAD.length;
const LEADER = 100;
const GAP = 80;
// The pulses of a copy: nine bytes of countdown, the payload and the checksum, 20 pulses each.
const COPY = (9 + PAYLOAD.length + 1) * 20;
// The cycles a test gives a read to finish, well past the longest here.
const LIMIT = 30000000;
const [STORE, COMPARE, DROP] = [0x00, 0x40, 0x80];
// What a read may change: the tape's work bytes of kernal.md's Memory Locations, and the caller's two result bytes.
const WORK = [
  0x91, 0x97, 0x9b, 0x9e, 0xa3, 0xa4, 0xa5, 0xa6, 0xab, 0xac, 0xad, 0xb0, 0xbd, 0xbe, 0xc0, RESULT, RESULT + 1,
];

const clock = (ram) => (ram[0xa0] << 16) | (ram[0xa1] << 8) | ram[0xa2];
const block = (payload = PAYLOAD, options = {}) => encodeBlock(payload, { leader: LEADER, gap: GAP, ...options });
// The first pulse of byte `index` of a copy of `block()`: the countdown is bytes 0 to 8, the payload follows.
const at = (index, second = false) => LEADER + (second ? COPY + 1 + GAP : 0) + index * 20;

// Spoils payload byte 10 of a copy: 'parity' swaps the two pulses of its parity bit, 'pulse' makes a bit's pulse long.
function spoil(tape, second, fault) {
  const pulse = at(9 + 10, second);
  if (fault === 'parity') [tape[pulse + 18], tape[pulse + 19]] = [tape[pulse + 19], tape[pulse + 18]];
  if (fault === 'pulse') tape[pulse + 4] = LONG;
}

// A machine after start-up with the deck playing `tape`, `memory` at START, and the pointers a read takes.
function setup(ntsc, tape, memory = []) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  c64.cpu.i = false;
  c64.ram.fill(0xee, START, END + 1);
  c64.ram.set(memory, START);
  c64.ram.set([START & 0xff, START >> 8], 0xc1);
  c64.ram.set([END & 0xff, END >> 8], 0xae);
  c64.deck = new TapeDeck({ tape });
  c64.deck.play();
  return m;
}

// Starts a read from the caller at $C000, which does what LOAD will: jsr $C011, php, sta $C201, pla, sta $C200,
// jsr tape_end, and a jmp to itself at $C00E; at $C011 tsx, stx $97, jsr tape_start, lda #mode, ldx #$C1,
// jsr tape_read_block, rts. The STOP key returns to $C003, as the block does.
function begin(m, mode) {
  const { cpu, ram } = m.c64;
  const jsr = (name) => [0x20, label(name) & 0xff, label(name) >> 8];
  ram.set([
    0x20, 0x11, 0xc0, 0x08, 0x8d, 0x01, 0xc2, 0x68, 0x8d, 0x00, 0xc2, ...jsr('tape_end'), 0x4c, 0x0e, 0xc0,
    0xba, 0x86, 0x97, ...jsr('tape_start'), 0xa9, mode, 0xa2, 0xc1, ...jsr('tape_read_block'), 0x60,
  ], CALLER);
  cpu.pc = CALLER;
}

const returned = (m) => m.c64.cpu.pc === CALLER + 14;

// Reads a block and gives A and the carry that the read returned.
function read(m, mode) {
  begin(m, mode);
  m.runUntil(returned, LIMIT);
  return [m.c64.ram[RESULT + 1], m.c64.ram[RESULT] & 1];
}

const stored = (m) => Array.from(m.c64.ram.subarray(START, END + 1));

// A transfer begun, timer B started as tape_read_block starts it, and the pulse under way taken.
function line(ntsc, tape) {
  const m = kernalReady({ ntsc });
  m.c64.deck = new TapeDeck({ tape: [1000, ...tape] });
  m.c64.deck.play();
  m.call(label('tape_start'));
  for (const [register, value] of [[0xdc06, 0xff], [0xdc07, 0xff], [0xdc0f, 0x19]]) m.c64.write(register, value);
  m.call(label('tape_read_pulse'));
  return m;
}

// The transfer is over: the motor is off, the screen on, the 60 hertz interrupt counts the clock and a key arrives.
function assertRestored(m, ntsc) {
  const { c64 } = m;
  const { ram } = c64;
  assert.deepEqual([c64.motor, c64.cpu.i, c64.vic[0x11] & 0x10], [false, false, 0x10]);
  const before = clock(ram);
  m.idle(ntsc ? 1022727 : 985248);
  const gained = clock(ram) - before;
  assert.ok(gained >= 59 && gained <= 61, `${gained} jiffies`);
  ram[0xc6] = 0;
  m.press(10, 40000);
  assert.deepEqual([ram[0xc6], ram[0x0277], c64.motor], [1, 0x41, false]);
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`${machine}: tape_read_pulse tells pulses apart at 442 and 605 cycles`, () => {
    const lengths = [300, 360, 430, 455, 524, 590, 620, 688, 2000];
    const m = line(ntsc, lengths);
    assert.deepEqual(lengths.map(() => m.call(label('tape_read_pulse')).x), [0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });

  test(`${machine}: the pulse that ends a wait of 65,536 cycles or more is long`, () => {
    const waits = [200000];
    for (let cycles = 65500; cycles <= 65600; cycles += 3) waits.push(cycles);
    const m = line(ntsc, waits.flatMap((cycles) => [cycles, ...Array(8).fill(SHORT)]));
    const { deck } = m.c64;
    const kinds = [];
    while (deck.position < deck.tape.length) kinds.push(m.call(label('tape_read_pulse'), {}, LIMIT).x);
    // An edge that comes as timer B runs out is not seen, and the next pulse is the long one.
    assert.deepEqual([kinds.filter((kind) => kind === 2).length, kinds.includes(1)], [waits.length, false]);
  });

  test(`${machine}: tape_read_byte reads a byte, and refuses a wrong parity bit and pulses that are no byte`, () => {
    // The bytes $89 down to $81, then $00 and its checksum: the parity bit of $84 is wrong, and $82 has a long pulse.
    const tape = encodeBlock(Uint8Array.of(0), { leader: 0, gap: 0 });
    [tape[5 * 20 + 18], tape[5 * 20 + 19]] = [tape[5 * 20 + 19], tape[5 * 20 + 18]];
    tape[7 * 20 + 4] = LONG;
    const m = line(ntsc, tape);
    const bytes = Array.from({ length: 8 }, () => {
      const { a, carry } = m.call(label('tape_read_byte'));
      return carry ? null : a;
    });
    assert.deepEqual(bytes, [0x89, 0x88, 0x87, 0x86, 0x85, null, 0x83, null]);
  });
}
