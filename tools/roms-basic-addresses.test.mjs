// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Calls BASIC's arithmetic and reads its constants at their published addresses, by number and not by label, as a
// program does (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import {
  packFloat, readFac1, readFac2, readFloat, unpackFloat, writeFac1, writeFacs, writeFloat,
} from './c64sim/floats.mjs';
import { booted, screenRows } from './c64sim/rig.mjs';
import { needsRoms, romTest as test } from './test-needs.mjs';

const FREE = 0xc000;
const pointer = { a: FREE & 0xff, y: FREE >> 8 };
const CHROUT = 0xffd2;
const CLEAR = 0x93;

const hex = (address) => `$${address.toString(16).toUpperCase()}`;
// A number as BASIC holds it, rounded to 32 bits.
const rounded = (value) => unpackFloat(packFloat(value));

// The memory number is the first operand, at A (low) and Y (high), and FAC1 the second.
const WITH_MEMORY = [
  [0xb850, 'FSUB', 2.25, 1.5, 0.75],
  [0xb867, 'FADD', 2.25, 1.5, 3.75],
  [0xb867, 'FADD', -2.25, 1.5, -0.75],
  [0xba28, 'FMULT', -2.5, 4, -10],
  [0xbb0f, 'FDIV', 1, -4, -0.25],
];

// FAC2 is the first operand and FAC1 the second; $6F compares their signs and A is FAC1's exponent, $61.
const WITH_BOTH = [
  [0xb853, 'FSUBT', 2.25, -1.5, 3.75],
  [0xb86a, 'FADDT', 2.25, -1.5, 0.75],
  [0xba2b, 'FMULTT', -2.5, 4, -10],
  [0xbb12, 'FDIVT', 3, -4, -0.75],
];

// FAC1 in and out.
const OF_FAC1 = [
  [0xb9ea, 'LOG', 1, 0],
  [0xbafe, 'DIV10', 50, 5],
  [0xbc39, 'SGN', -9, -1],
  [0xbc39, 'SGN', 0, 0],
  [0xbc39, 'SGN', 0.25, 1],
  [0xbc58, 'ABS', -2.5, 2.5],
  [0xbccc, 'INT', 3.5, 3],
  [0xbccc, 'INT', -3.5, -4],
];

const CONSTANTS = [
  [0xb9bc, '1', 1],
  [0xb9d6, 'SQR(0.5)', Math.SQRT1_2],
  [0xb9db, 'SQR(2)', Math.SQRT2],
  [0xb9e0, '-0.5', -0.5],
  [0xbdb3, '99999999.9', 99999999.9],
  [0xbdbd, '1000000000', 1e9],
  [0xbf11, '0.5', 0.5],
];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';
  // Booted only where romTest runs this file's tests: without 64tass and the built ROMs they are skipped.
  const m = needsRoms() ? null : booted({ ntsc });

  for (const [address, routine, first, second, result] of WITH_MEMORY) {
    test(`${name}: ${hex(address)}, ${routine}, of ${first} in memory and ${second} in FAC1 gives ${result}`, () => {
      writeFloat(m, FREE, first);
      writeFac1(m, second);
      m.call(address, pointer);
      assert.equal(readFac1(m), result);
    });
  }

  for (const [address, routine, first, second, result] of WITH_BOTH) {
    test(`${name}: ${hex(address)}, ${routine}, of ${first} in FAC2 and ${second} in FAC1 gives ${result}`, () => {
      m.call(address, writeFacs(m, second, first));
      assert.equal(readFac1(m), result);
    });
  }

  for (const [address, routine, value, result] of OF_FAC1) {
    test(`${name}: ${hex(address)}, ${routine}, of ${value} gives ${result}`, () => {
      writeFac1(m, value);
      m.call(address);
      assert.equal(readFac1(m), result);
    });
  }

  test(`${name}: $B9EA, LOG, of 10 gives 2.30258509`, () => {
    writeFac1(m, 10);
    m.call(0xb9ea);
    assert.equal(readFac1(m).toFixed(8), '2.30258509');
  });

  test(`${name}: $BA8C loads FAC2 from memory and keeps FAC1`, () => {
    writeFloat(m, FREE, -12.5);
    writeFac1(m, 7);
    m.call(0xba8c, pointer);
    assert.deepEqual([readFac2(m), readFac1(m)], [-12.5, 7]);
  });

  test(`${name}: $BBA2 loads FAC1 from memory`, () => {
    writeFloat(m, FREE, -12.5);
    writeFac1(m, 7);
    m.call(0xbba2, pointer);
    assert.equal(readFac1(m), -12.5);
  });

  test(`${name}: $BBD4 stores FAC1 in memory, at X (low) and Y`, () => {
    writeFloat(m, FREE, 7);
    writeFac1(m, -12.5);
    m.call(0xbbd4, { x: pointer.a, y: pointer.y });
    assert.equal(readFloat(m, FREE), -12.5);
  });

  test(`${name}: $BC0C rounds FAC1 and copies it to FAC2`, () => {
    writeFacs(m, 1, 7);
    // The rounding byte: half a unit of the mantissa's last place.
    m.c64.ram[0x70] = 0x80;
    m.call(0xbc0c);
    assert.deepEqual([readFac1(m), readFac2(m)], [1 + 2 ** -31, 1 + 2 ** -31]);
  });

  test(`${name}: $BC3C puts A, a signed byte, in FAC1`, () => {
    for (const [a, value] of [[40, 40], [0, 0], [0xfb, -5]]) {
      m.call(0xbc3c, { a });
      assert.equal(readFac1(m), value);
    }
  });

  test(`${name}: $BC44 puts the signed integer of $62 and $63 in FAC1`, () => {
    for (const [high, low, value] of [[0x01, 0x03, 259], [0xff, 0xfe, -2]]) {
      m.c64.ram.set([high, low], 0x62);
      m.call(0xbc44, { x: 0x90 });
      assert.equal(readFac1(m), value);
    }
  });

  test(`${name}: $BC49 with the carry set puts the unsigned integer of $62 and $63 in FAC1`, () => {
    m.c64.ram.set([0xc0, 0x01], 0x62);
    m.call(0xbc49, { x: 0x90, carry: true });
    assert.equal(readFac1(m), 0xc001);
  });

  test(`${name}: $BC5B compares FAC1 with memory and returns 0, 1 or 255 in A`, () => {
    writeFloat(m, FREE, 2.5);
    for (const [value, a] of [[2.5, 0], [3, 1], [-3, 255], [2.25, 255]]) {
      writeFac1(m, value);
      assert.equal(m.call(0xbc5b, pointer).a, a, String(value));
    }
  });

  test(`${name}: $BC9B turns FAC1 into a signed integer of four bytes, $62 to $65`, () => {
    for (const [value, integer] of [[70000.5, 70000], [-3.5, -4]]) {
      writeFac1(m, value);
      m.call(0xbc9b);
      const { buffer, byteOffset } = m.c64.ram;
      assert.equal(new DataView(buffer, byteOffset).getInt32(0x62), integer);
    }
  });

  test(`${name}: $BCF3 reads the text at ($7A) into FAC1`, () => {
    const { ram } = m.c64;
    // jsr $0079, which fetches the text's first character; jmp $BCF3
    ram.set([0x20, 0x79, 0x00, 0x4c, 0xf3, 0xbc], 0xc100);
    for (const [text, value] of [['128', 128], ['-12.5E1', -125]]) {
      ram.set([...Buffer.from(`${text}\0`, 'latin1')], FREE);
      ram.set([pointer.a, pointer.y], 0x7a);
      m.call(0xc100);
      assert.equal(readFac1(m), value);
    }
  });

  test(`${name}: $BDCD prints the number of A (high) and X, with no space before it`, () => {
    for (const [a, x, shown] of [[1, 3, '259'], [0xff, 0xff, '65535']]) {
      m.call(CHROUT, { a: CLEAR });
      m.call(0xbdcd, { a, x });
      assert.equal(screenRows(m)[0], shown);
    }
  });

  test(`${name}: $BDDD writes FAC1's text at $0100, ends it with a 0 and returns its address in A and Y`, () => {
    const { ram } = m.c64;
    for (const [value, text] of [[3.5, ' 3.5'], [-1e10, '-1E+10']]) {
      writeFac1(m, value);
      const { a, y } = m.call(0xbddd);
      assert.deepEqual([a, y], [0x00, 0x01]);
      assert.equal(Buffer.from(ram.subarray(0x0100, ram.indexOf(0, 0x0100))).toString('latin1'), text);
    }
  });

  for (const [address, what, value] of CONSTANTS) {
    test(`${name}: ${hex(address)} holds ${what}`, () => {
      assert.equal(readFloat(m, address), rounded(value));
    });
  }

  // Commodore Network Magazine 5:2 gives 999999999, and Mapping the Commodore 64 gives 999,999,999.5.
  test(`${name}: $BDB8 holds a number from 999999999 to 999999999.5`, () => {
    const value = readFloat(m, 0xbdb8);
    assert.ok(value >= 999999999 && value <= 999999999.5, String(value));
  });
}
