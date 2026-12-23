// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Reads parameters after SYS, finds variables and converts numbers through BASIC's published addresses, by number and
// not by label, as a program does (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { readFac1, readFloat, writeFac1 } from './c64sim/floats.mjs';
import { booted, direct, label, program } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const CODE = 0xc000;
const TEXT = 0xc100;
const RESULT = 0xc200;
const MOVMF = 0xbbd4; // FAC1 to memory, X = low, Y = high
const ILLEGAL = ['?ILLEGAL QUANTITY  ERROR'];

const low = (address) => address & 0xff;
const high = (address) => address >> 8;
const jsr = (address) => [0x20, low(address), high(address)];
const jmp = (address) => [0x4c, low(address), high(address)];
const jmpTo = (vector) => [0x6c, low(vector), high(vector)];
const sta = (address) => [0x8d, low(address), high(address)];
const stx = (address) => [0x8e, low(address), high(address)];
const sty = (address) => [0x8c, low(address), high(address)];
const lda = (address) => [0xad, low(address), high(address)];
const ldy = (address) => [0xac, low(address), high(address)];
const RTS = 0x60;
// Adds 1 to the integer in A, its high byte, and Y: iny; bne over; clc; adc #1; over:
const addOne = [0xc8, 0xd0, 0x03, 0x18, 0x69, 0x01];

const text = (string) => [...Buffer.from(string, 'latin1')];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  // A machine after its start-up with a program's code at $C000, which SYS 49152 runs.
  const withCode = (...code) => {
    const m = booted({ ntsc });
    m.c64.ram.set(code.flat(), CODE);
    return m;
  };
  const word = (m, address) => m.c64.ram[address] | (m.c64.ram[address + 1] << 8);
  const result = (m, length) => [...m.c64.ram.subarray(RESULT, RESULT + length)];

  test(`${name}: SYS takes a number, a byte and a variable`, () => {
    const m = withCode(
      jsr(0xaefd), jsr(0xad8a), jsr(0xb7f7), jsr(0xaefd), jsr(0xb79e), stx(RESULT),
      // PTRGET gives the address of the variable's value in A and Y: sta $FB; sty $FC
      jsr(0xaefd), jsr(0xb08b), [0x85, 0xfb, 0x84, 0xfc],
      // The variable becomes the number plus the byte: lda $14; clc; adc RESULT; tay; lda $15; adc #0; then GIVAYF
      [0xa5, 0x14, 0x18, 0x6d, low(RESULT), high(RESULT), 0xa8, 0xa5, 0x15, 0x69, 0x00], jsr(0xb391),
      // ldx $FB; ldy $FC
      [0xa6, 0xfb, 0xa4, 0xfc], jmp(MOVMF),
    );
    assert.deepEqual(program(m, ['10 N=500:SYS 49152,N*2,7,V:PRINT V', '20 SYS 49152,V,255,V:PRINT V']), [
      ' 1007', ' 1262',
    ]);
    assert.deepEqual(direct(m, 'SYS 49152,1000,256,V'), ILLEGAL);
    assert.deepEqual(direct(m, 'SYS 49152,65536,1,V'), ILLEGAL);
    assert.deepEqual(direct(m, 'SYS 49152,1000'), ['?SYNTAX  ERROR']);
  });

  for (const [title, take, give] of [
    ['$B1AA and $B391', jsr(0xb1aa), jmp(0xb391)],
    ['($0003) and ($0005)', jsr(TEXT), jmpTo(0x0005)],
  ]) {
    test(`${name}: USR returns an integer it converts through ${title}`, () => {
      const m = withCode(take, addOne, give);
      m.c64.ram.set(jmpTo(0x0003), TEXT);
      direct(m, 'POKE 785,0:POKE 786,192');
      assert.deepEqual(direct(m, 'PRINT USR(41.9);USR(-1);USR(-32768)'), [' 42  0 -32767']);
      assert.deepEqual(direct(m, 'PRINT USR(32768)'), ILLEGAL);
    });
  }

  test(`${name}: USR is an illegal quantity until a program sets its address, and so is $B248`, () => {
    assert.deepEqual(direct(booted({ ntsc }), 'PRINT USR(1)'), ILLEGAL);
    assert.deepEqual(direct(withCode(jmp(0xb248)), 'SYS 49152'), ILLEGAL);
  });

  // Your Commodore 16, page 66, takes a variable in parentheses and gets the address of its value.
  test(`${name}: $B08B finds a variable between $AEFA and $AEF7, and makes one that isn't there`, () => {
    const m = withCode(jsr(0xaefa), jsr(0xb08b), sta(RESULT), sty(RESULT + 1), jmp(0xaef7));
    assert.deepEqual(direct(m, 'AB=12.5:SYS 49152(AB):PRINT "ON"'), ['ON']);
    assert.equal(word(m, RESULT), word(m, 0x2d) + 2);
    assert.equal(readFloat(m, word(m, RESULT)), 12.5);
    direct(m, 'SYS 49152(C%)');
    assert.equal(word(m, RESULT), word(m, 0x2d) + 9);
    assert.equal(word(m, 0x2f), word(m, 0x2d) + 14);
    direct(m, 'D$="TEXT":SYS 49152(D$)');
    assert.equal(m.c64.ram[word(m, RESULT)], 4);
    assert.equal(m.c64.ram[0x0d], 0xff);
  });

  // BASIC tells its own search for a value by the address the call returns to, which is ISVRET.
  test(`${name}: $B08B makes a variable for a call whose address has the low byte of BASIC's own`, () => {
    const m = booted({ ntsc });
    const code = [jsr(0xaefa), jsr(0xb08b), sta(RESULT), sty(RESULT + 1), jmp(0xaef7)].flat();
    // The last byte of the second JSR, the sixth of the code, goes there.
    const start = CODE + low(label('ISVRET') - 1 - 5);
    m.c64.ram.set(code, start);
    assert.deepEqual(direct(m, `SYS ${start}(E):PRINT "ON"`), ['ON']);
    assert.equal(word(m, RESULT), word(m, 0x2d) + 2);
    assert.equal(word(m, 0x2f), word(m, 0x2d) + 7);
  });

  test(`${name}: $B1A5 holds -32768 in the five bytes of a number`, () => {
    assert.equal(readFloat(booted({ ntsc }), 0xb1a5), -32768);
  });

  // The Transactor 7:01, page 64: the range is -32768 to 32767.
  for (const [value, integer] of [[1000.7, 1000], [-2, -2], [32767, 32767], [-32768, -32768]]) {
    const bytes = [(integer >> 8) & 0xff, integer & 0xff];

    test(`${name}: $B1BF and $B1AA make a signed integer of ${value}, and $B391 a number of it`, () => {
      const m = booted({ ntsc });
      writeFac1(m, value);
      m.call(0xb1bf);
      assert.deepEqual([m.c64.ram[0x64], m.c64.ram[0x65]], bytes);
      writeFac1(m, value);
      const { a, y } = m.call(0xb1aa);
      assert.deepEqual([a, y, m.c64.ram[0x64], m.c64.ram[0x65]], [...bytes, ...bytes]);
      m.call(0xb391, { a, y });
      assert.equal(readFac1(m), integer);
    });
  }

  test(`${name}: $B1BF refuses a number out of range`, () => {
    const m = withCode(jsr(0xaefd), jsr(0xad8a), jmp(0xb1bf));
    assert.deepEqual(direct(m, 'SYS 49152,-32768:PRINT "ON"'), ['ON']);
    assert.deepEqual(direct(m, 'SYS 49152,32768'), ILLEGAL);
    assert.deepEqual(direct(m, 'SYS 49152,-32769'), ILLEGAL);
  });

  test(`${name}: $B1B2 reads the next expression as an integer that isn't negative`, () => {
    // lda $64; ldy $65
    const m = withCode(jsr(0xb1b2), [0xa5, 0x64, 0xa4, 0x65], sta(RESULT), sty(RESULT + 1), RTS);
    assert.deepEqual(direct(m, 'SYS 49152,1000+1.5:PRINT "ON"'), ['ON']);
    assert.deepEqual(result(m, 2), [0x03, 0xe9]);
    assert.deepEqual(direct(m, 'SYS 49152,-1'), ILLEGAL);
  });

  test(`${name}: $B3A2 puts the byte in Y in FAC1`, () => {
    const m = booted({ ntsc });
    for (const value of [0, 1, 255]) {
      m.call(0xb3a2, { y: value });
      assert.equal(readFac1(m), value);
    }
  });

  // Your Commodore 17, page 65, stores the length from A and the address from $22 and $23.
  test(`${name}: $AD9E and $B6A3 give a text's length in A and its address in $22 and $23`, () => {
    // ldx $22; ldy $23
    const m = withCode(
      jsr(0xaefd), jsr(0xad9e), jsr(0xb6a3), sta(RESULT),
      [0xa6, 0x22, 0xa4, 0x23], stx(RESULT + 1), sty(RESULT + 2), RTS,
    );
    direct(m, 'SYS 49152,"NAME,"+"S"');
    assert.equal(m.c64.ram[RESULT], 6);
    const address = word(m, RESULT + 1);
    assert.deepEqual([...m.c64.ram.subarray(address, address + 6)], text('NAME,S'));
    assert.deepEqual(direct(m, 'SYS 49152,5'), ['?TYPE MISMATCH  ERROR']);
  });

  // $B79B reads the next character first, so it passes the comma that $B79E is called behind.
  for (const [title, code] of [['$B79E', [jsr(0xaefd), jsr(0xb79e)]], ['$B79B', [jsr(0xb79b)]]]) {
    test(`${name}: ${title} reads a byte into X and stops at the next comma`, () => {
      const m = withCode(...code, stx(RESULT), jsr(0xaefd), jsr(0xb79e), stx(RESULT + 1), RTS);
      assert.deepEqual(direct(m, 'SYS 49152,250+5,0:PRINT "ON"'), ['ON']);
      assert.deepEqual(result(m, 2), [255, 0]);
      assert.deepEqual(direct(m, 'SYS 49152,256,0'), ILLEGAL);
      assert.deepEqual(direct(m, 'SYS 49152,-1,0'), ILLEGAL);
    });
  }

  test(`${name}: $B7A1 makes a byte in X of FAC1`, () => {
    const m = booted({ ntsc });
    // The type of the value, which an expression sets, is a number's.
    m.c64.ram[0x0d] = 0;
    for (const value of [0, 9.75, 255]) {
      writeFac1(m, value);
      assert.equal(m.call(0xb7a1).x, Math.floor(value));
    }
  });

  // Compiler Design and Implementation, page 260: the address in $22 and $23, the length in A.
  test(`${name}: $B7B5 makes a number of the text at ($22) and keeps the byte behind it`, () => {
    const m = booted({ ntsc });
    const { ram } = m.c64;
    ram.set(text('-12.5E1789'), TEXT);
    ram.set([low(TEXT), high(TEXT)], 0x22);
    ram.set([0x34, 0x12], 0x7a);
    m.call(0xb7b5, { a: 7 });
    assert.equal(readFac1(m), -125);
    assert.deepEqual([...ram.subarray(TEXT, TEXT + 10)], text('-12.5E1789'));
    assert.deepEqual([ram[0x7a], ram[0x7b]], [0x34, 0x12]);
  });

  test(`${name}: $B7EB reads an address into $14 and $15 and a byte into X`, () => {
    // lda $14; ldy $15
    const m = withCode(
      jsr(0xaefd), jsr(0xb7eb), stx(RESULT + 2), [0xa5, 0x14, 0xa4, 0x15], sta(RESULT), sty(RESULT + 1), RTS,
    );
    assert.deepEqual(direct(m, 'SYS 49152,53280+1,6:PRINT "ON"'), ['ON']);
    assert.deepEqual(result(m, 3), [0x21, 0xd0, 6]);
    assert.deepEqual(direct(m, 'SYS 49152,65536,6'), ILLEGAL);
    assert.deepEqual(direct(m, 'SYS 49152,53281'), ['?SYNTAX  ERROR']);
  });

  test(`${name}: $B7F7 puts FAC1 in $14 and $15, with the high byte in A and the low in Y`, () => {
    const m = booted({ ntsc });
    for (const value of [0, 53281, 65535]) {
      writeFac1(m, value);
      const { a, y } = m.call(0xb7f7);
      assert.deepEqual([word(m, 0x14), a, y], [value, high(value), low(value)]);
    }
    const refuses = withCode(jsr(0xaefd), jsr(0xad8a), jmp(0xb7f7));
    assert.deepEqual(direct(refuses, 'SYS 49152,-1'), ILLEGAL);
  });

  test(`${name}: $B80D puts the byte at the address in FAC1 in FAC1, and keeps $14 and $15`, () => {
    const m = booted({ ntsc });
    m.c64.ram[RESULT] = 217;
    m.c64.ram.set([0x34, 0x12], 0x14);
    writeFac1(m, RESULT);
    m.call(0xb80d);
    assert.equal(readFac1(m), 217);
    assert.equal(word(m, 0x14), 0x1234);
  });
}
