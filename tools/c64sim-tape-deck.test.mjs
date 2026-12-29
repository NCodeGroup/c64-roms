// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's tape deck (tools/c64sim/tape-deck.mjs) alone, and on a C64 that runs two programs of the
// test's own: one times a tape's pulses and one writes pulses.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { C64 } from './c64sim/c64.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { decodeTape, encodeBlock, pulseType } from './c64sim/tape-format.mjs';

// A C64 whose CPU is at a `jmp` to itself at $0200, with `i` set.
function machine(options = {}) {
  const kernal = new Uint8Array(0x2000).fill(0xe0);
  kernal.set([0x00, 0x02], 0x1ffc);
  const c64 = new C64({ kernal, basic: new Uint8Array(0x2000), chargen: new Uint8Array(0x1000), ...options });
  c64.ram.set([0x4c, 0x00, 0x02], 0x0200);
  c64.reset();
  return c64;
}

function stepUntil(c64, done, limit = 2000000) {
  for (let count = 0; count < limit; count += 1) {
    if (done()) return;
    c64.step();
  }
  throw new Error('condition not reached');
}

// The first copy of a block of one byte, from its leader to the gap's second pulse: 231 pulses.
const PULSES = encodeBlock([0xa5], { leader: 8, gap: 2 }).slice(0, 8 + 11 * 20 + 3);
const COPY = { second: false, payload: Uint8Array.of(0xa5), checksum: true, parity: 0, ended: true };

// Waits for bit 4 of $DC0D, stops timer B, stores its count at $0400,y and $0500,y, loads and starts it, and counts
// the pulse in $FB. The timer stands for 15 cycles: the 14 from the store that stops it to the one that starts it,
// less the 2 that a stopped timer still counts, and the 3 before a timer that was loaded and started counts.
const READER = [
  0xa9, 0x10, 0x2c, 0x0d, 0xdc, 0xf0, 0xfb, // $0300 lda #$10, $0302 bit $dc0d, beq $0302
  0xa0, 0x00, 0x8c, 0x0f, 0xdc, // ldy #$00, sty $dc0f
  0xad, 0x06, 0xdc, 0xae, 0x07, 0xdc, // lda $dc06, ldx $dc07
  0xa0, 0x11, 0x8c, 0x0f, 0xdc, // ldy #$11, sty $dc0f
  0xa4, 0xfb, 0x99, 0x00, 0x04, 0x8a, 0x99, 0x00, 0x05, // ldy $fb, sta $0400,y, txa, sta $0500,y
  0xe6, 0xfb, 0x4c, 0x00, 0x03, // inc $fb, jmp $0300
];

// Raises bit 3 of $01, waits $0400,x passes of five cycles, lowers it and waits as long again, for x from 0 up to
// the byte at $031C. From one rising edge to the next is 10 * count + 29 cycles.
const WRITER = [
  0xa2, 0x00, // $0300 ldx #$00
  0xa5, 0x01, 0x09, 0x08, 0x85, 0x01, // $0302 lda $01, ora #$08, sta $01
  0xbc, 0x00, 0x04, 0x88, 0xd0, 0xfd, // ldy $0400,x, $030b dey, bne $030b
  0xa5, 0x01, 0x29, 0xf7, 0x85, 0x01, // lda $01, and #$f7, sta $01
  0xbc, 0x00, 0x04, 0x88, 0xd0, 0xfd, // ldy $0400,x, $0317 dey, bne $0317
  0xe8, 0xe0, 0x00, 0xd0, 0xe3, // inx, $031b cpx #0, bne $0302
  0x4c, 0x1f, 0x03, // $031f jmp $031f
];
const COUNTS = { S: 33, M: 50, L: 66 };

test('the tape moves only with the motor on and a key down, and each pulse ends in an edge', () => {
  const deck = new TapeDeck({ tape: [300, 500, 700] });
  assert.equal(deck.keyDown, false);
  assert.equal(deck.run(1000, true, false), 0);
  deck.play();
  assert.equal(deck.keyDown, true);
  assert.equal(deck.run(1000, false, false), 0);
  assert.equal(deck.run(299, true, false), 0);
  assert.equal(deck.run(1, true, false), 1);
  assert.deepEqual([deck.position, deck.elapsed], [1, 0]);
  assert.equal(deck.run(1300, true, false), 2);
  assert.deepEqual([deck.position, deck.elapsed], [3, 0]);
  assert.equal(deck.run(5000, true, false), 0);
  deck.stop();
  assert.equal(deck.keyDown, false);
  deck.rewind();
  assert.equal(deck.position, 0);
});

test('RECORD cuts the tape at the head and writes the cycles between rising edges of the write line', () => {
  const deck = new TapeDeck({ tape: [300, 500, 700] });
  deck.play();
  deck.run(350, true, false);
  deck.stop();
  deck.record();
  assert.equal(deck.keyDown, true);
  assert.deepEqual(deck.tape, [300]);
  deck.run(100, true, false);
  deck.run(10, true, true);
  deck.run(200, true, false);
  deck.run(999, false, true);
  deck.run(50, true, false);
  deck.run(110, true, true);
  assert.deepEqual([deck.tape, deck.position], [[300, 360], 2]);
  deck.stop();
  deck.rewind();
  deck.play();
  assert.equal(deck.run(660, true, false), 2);
});

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  test(`${name}: a program times a tape's pulses with timer B from bit 4 of $DC0D`, () => {
    const c64 = machine({ ntsc });
    const deck = new TapeDeck({ tape: PULSES });
    c64.deck = deck;
    c64.ram.set(READER, 0x0300);
    c64.cpu.pc = 0x0300;
    c64.write(0xdc06, 0xff);
    c64.write(0xdc07, 0xff);
    assert.equal(c64.read(1) & 0x10, 0x10);
    deck.play();
    assert.equal(c64.read(1) & 0x10, 0);
    stepUntil(c64, () => c64.cycles > 5000);
    assert.deepEqual([c64.ram[0xfb], deck.position, c64.motor], [0, 0, false]);
    c64.write(1, 0x17);
    assert.equal(c64.motor, true);
    stepUntil(c64, () => c64.ram[0xfb] === PULSES.length);
    assert.equal(deck.position, PULSES.length);
    const timed = PULSES.map((_, index) => 0xffff - (c64.ram[0x0400 + index] | (c64.ram[0x0500 + index] << 8)) + 15);
    for (let index = 1; index < PULSES.length; index += 1) {
      assert.ok(Math.abs(timed[index] - PULSES[index]) <= 6, `pulse ${index}: ${timed[index]} for ${PULSES[index]}`);
    }
    assert.deepEqual(decodeTape(timed.slice(1)), [{ leader: 7, ...COPY }]);
  });

  test(`${name}: a program writes pulses on bit 3 of $01 and the deck records each to the cycle`, () => {
    const c64 = machine({ ntsc });
    const deck = new TapeDeck();
    c64.deck = deck;
    const counts = [...PULSES.map((pulse) => COUNTS[pulseType(pulse)]), COUNTS.S];
    c64.ram.set(WRITER, 0x0300);
    c64.ram[0x031c] = counts.length;
    c64.ram.set(counts, 0x0400);
    deck.record();
    c64.cpu.pc = 0x0300;
    stepUntil(c64, () => c64.cpu.pc === 0x031f);
    assert.deepEqual(deck.tape, []);
    c64.write(1, 0x17);
    c64.cpu.pc = 0x0300;
    stepUntil(c64, () => c64.cpu.pc === 0x031f);
    assert.deepEqual(deck.tape, counts.slice(0, -1).map((count) => 10 * count + 29));
    assert.deepEqual(decodeTape(deck.tape), [{ leader: 8, ...COPY }]);
  });
}
