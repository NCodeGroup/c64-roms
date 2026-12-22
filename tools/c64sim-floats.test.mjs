// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the helpers that write and read BASIC's floating-point numbers (docs/designs/own-roms/simulator.md, section
// "BASIC's Numbers"): the bytes on their own, and calls of BASIC's arithmetic routines on both machines.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  packFloat, readFac1, readFac2, readFloat, unpackFloat, writeFac1, writeFac2, writeFacs, writeFloat,
} from './c64sim/floats.mjs';
import { booted, label } from './c64sim/rig.mjs';
import { needsRoms, romTest } from './test-needs.mjs';

// By the format in vendor/ms-basic/m6502.asm: the exponent plus 128, then the mantissa from its second bit on, with
// the sign in place of the first.
const NUMBERS = [
  [0, [0x00, 0x00, 0x00, 0x00, 0x00]],
  [1, [0x81, 0x00, 0x00, 0x00, 0x00]],
  [-1, [0x81, 0x80, 0x00, 0x00, 0x00]],
  [0.5, [0x80, 0x00, 0x00, 0x00, 0x00]],
  [-0.5, [0x80, 0x80, 0x00, 0x00, 0x00]],
  [10, [0x84, 0x20, 0x00, 0x00, 0x00]],
  [-32768, [0x90, 0x80, 0x00, 0x00, 0x00]],
  [999999999, [0x9e, 0x6e, 0x6b, 0x27, 0xfc]],
  [2 ** -128, [0x01, 0x00, 0x00, 0x00, 0x00]],
  [2 ** 127 - 2 ** 95, [0xff, 0x7f, 0xff, 0xff, 0xff]],
];

for (const [value, bytes] of NUMBERS) {
  test(`${value} packs into its 5 bytes and back`, () => {
    assert.deepEqual([...packFloat(value)], bytes);
    assert.equal(unpackFloat(bytes), value);
  });
}

test('packFloat rounds to 32 bits', () => {
  assert.deepEqual([...packFloat(0.1)], [0x7d, 0x4c, 0xcc, 0xcc, 0xcd]);
  assert.deepEqual([...packFloat(1 - 2 ** -40)], [0x81, 0x00, 0x00, 0x00, 0x00]);
});

test('packFloat refuses a number BASIC cannot hold', () => {
  for (const value of [2 ** 127, -(2 ** 127), 2 ** -129, Infinity, NaN]) {
    assert.throws(() => packFloat(value), RangeError, String(value));
  }
});

test('an exponent byte of 0 is 0, and a number is 5 bytes', () => {
  assert.equal(unpackFloat([0x00, 0x49, 0x0f, 0xda, 0xa2]), 0);
  assert.throws(() => unpackFloat([0x81, 0x00, 0x00, 0x00]), RangeError);
});

const FREE = 0xc000;
const pointer = { a: FREE & 0xff, y: FREE >> 8 };

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';
  // Booted only where romTest runs this file's tests: without 64tass and the built ROMs they are skipped.
  const m = needsRoms() ? null : booted({ ntsc });

  romTest(`${name}: a number goes into memory and each accumulator, and comes back`, () => {
    for (const [value] of NUMBERS) {
      writeFloat(m, FREE, value);
      writeFac1(m, value);
      writeFac2(m, -value);
      assert.equal(readFloat(m, FREE), value);
      assert.equal(readFac1(m), value);
      assert.equal(readFac2(m), value === 0 ? 0 : -value);
    }
  });

  romTest(`${name}: MOVFM loads FAC1 from memory, and MOVMF stores it there`, () => {
    for (const [value] of NUMBERS) {
      writeFloat(m, FREE, value);
      writeFac1(m, 7);
      m.call(label('MOVFM'), pointer);
      assert.equal(readFac1(m), value);
      writeFloat(m, FREE, 7);
      m.call(label('MOVMF'), { x: pointer.a, y: pointer.y });
      assert.equal(readFloat(m, FREE), value);
    }
  });

  // FADD, FSUB, FMULT and FDIV take the first operand from memory, at A (low) and Y, and the second from FAC1.
  for (const [routine, first, second, result] of [
    ['FADD', 2.25, 1.5, 3.75],
    ['FADD', -2.25, 1.5, -0.75],
    ['FSUB', 2.25, 1.5, 0.75],
    ['FMULT', -2.5, 4, -10],
    ['FDIV', 1, -4, -0.25],
  ]) {
    romTest(`${name}: ${routine} of ${first} in memory and ${second} in FAC1 gives ${result}`, () => {
      writeFloat(m, FREE, first);
      writeFac1(m, second);
      m.call(label(routine), pointer);
      assert.equal(readFac1(m), result);
    });
  }

  // The routines that take both accumulators have the first operand in FAC2 and the second in FAC1.
  for (const [routine, first, second, result] of [
    ['FADDT', 2.25, -1.5, 0.75],
    ['FADDT', 2.25, 0, 2.25],
    ['FSUBT', 2.25, -1.5, 3.75],
    ['FMULTT', -2.5, 4, -10],
    ['FDIVT', -1, -4, 0.25],
  ]) {
    romTest(`${name}: ${routine} of ${first} in FAC2 and ${second} in FAC1 gives ${result}`, () => {
      m.call(label(routine), writeFacs(m, second, first));
      assert.equal(readFac1(m), result);
    });
  }

  romTest(`${name}: readFloat reads a constant in the ROM`, () => {
    assert.equal(readFloat(m, label('FHALF')), 0.5);
  });
}
