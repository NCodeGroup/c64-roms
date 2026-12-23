// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Enters BASIC's PRINT, GET, expression and syntax routines at their published addresses, by number and not by label,
// as a program does (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { readFac1, readFloat, writeFac1 } from './c64sim/floats.mjs';
import { booted, direct, program } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const CODE = 0xc000;
const TEXT = 0xc100;
const RESULT = 0xc200;
const CHRGET = 0x0073;
const CHRGOT = 0x0079;
const MOVMF = 0xbbd4; // FAC1 to memory, X = low, Y = high

const low = (address) => address & 0xff;
const high = (address) => address >> 8;
const jsr = (address) => [0x20, low(address), high(address)];
const jmp = (address) => [0x4c, low(address), high(address)];
const lda = (value) => [0xa9, value];
const ldx = (value) => [0xa2, value];
const ldy = (value) => [0xa0, value];
const sta = (address) => [0x8d, low(address), high(address)];
const RTS = 0x60;

const text = (string) => [...Buffer.from(string, 'latin1')];
const keepNumber = [ldx(low(RESULT)), ldy(high(RESULT)), jmp(MOVMF)].flat();
const point = (vector, address) => [...lda(low(address)), ...sta(vector), ...lda(high(address)), ...sta(vector + 1)];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  // A machine after its start-up with a program's code at $C000, which SYS 49152 runs.
  const withCode = (...code) => {
    const m = booted({ ntsc });
    m.c64.ram.set(code.flat(), CODE);
    return m;
  };

  test(`${name}: $AAA0 prints the rest of a statement as PRINT does`, () => {
    const m = withCode(jsr(CHRGET), jmp(0xaaa0));
    assert.deepEqual(direct(m, 'SYS 49152,1+2;"A":PRINT "B"'), [' 3 A', 'B']);
    assert.deepEqual(direct(m, 'PRINT "C";:SYS 49152,:PRINT "D"'), ['C', 'D']);
  });

  test(`${name}: $AB1E prints the text at A and Y up to its 0`, () => {
    const m = withCode(lda(low(TEXT)), ldy(high(TEXT)), jmp(0xab1e));
    m.c64.ram.set(text('HELLO, WORLD\0NOT HERE'), TEXT);
    assert.deepEqual(direct(m, 'SYS 49152'), ['HELLO, WORLD']);
  });

  // COMPUTE!'s Second Book of Commodore 64, page 204: the loop goes on with a BNE behind the call.
  test(`${name}: $AB47 prints A, keeps Y and returns with the zero flag clear`, () => {
    // ldy #0; loop: lda TEXT,y; beq done; iny; jsr $AB47; bne loop; done: rts
    const m = withCode(ldy(0), [0xb9, low(TEXT), high(TEXT)], [0xf0, 6, 0xc8], jsr(0xab47), [0xd0, 0xf5], RTS);
    m.c64.ram.set(text('HELLO\0'), TEXT);
    assert.deepEqual(direct(m, 'SYS 49152'), ['HELLO']);
  });

  // Your Commodore 17, page 62: CHRGOT, then the jump.
  test(`${name}: $AB7E reads a key into a variable as GET does`, () => {
    const m = withCode(jsr(CHRGOT), jmp(0xab7e));
    assert.deepEqual(program(m, ['10 POKE 631,90:POKE 198,1:SYS 49152 A$:PRINT A$;"!"']), ['Z!']);
  });

  test(`${name}: $AD8A puts a numeric expression in FAC1 and refuses text`, () => {
    const m = withCode(jsr(0xaefd), jsr(0xad8a), keepNumber);
    assert.deepEqual(direct(m, 'A=4:SYS 49152,A*2.5+1:PRINT "ON"'), ['ON']);
    assert.equal(readFloat(m, RESULT), 11);
    assert.deepEqual(direct(m, 'SYS 49152,"A"'), ['?TYPE MISMATCH  ERROR']);
  });

  test(`${name}: $AD9E takes a number or text and leaves the type in $0D`, () => {
    // lda $0D; sta RESULT + 5
    const m = withCode(jsr(0xaefd), jsr(0xad9e), [0xa5, 0x0d], sta(RESULT + 5), keepNumber);
    direct(m, 'SYS 49152,7-10');
    assert.equal(readFloat(m, RESULT), -3);
    assert.equal(m.c64.ram[RESULT + 5], 0);
    direct(m, 'SYS 49152,"A"+"B"');
    assert.equal(m.c64.ram[RESULT + 5], 0xff);
  });

  test(`${name}: $AD8D passes a number and stops at text`, () => {
    const m = withCode(jsr(0xaefd), jsr(0xad9e), jmp(0xad8d));
    assert.deepEqual(direct(m, 'SYS 49152,5'), []);
    assert.deepEqual(direct(m, 'SYS 49152,"A"'), ['?TYPE MISMATCH  ERROR']);
  });

  test(`${name}: $AE86, the default of $030A, reads an operand for a program that hooks the vector`, () => {
    // inc $FB; jmp $AE86
    const m = withCode(point(0x030a, TEXT), RTS);
    m.c64.ram.set([0xe6, 0xfb, ...jmp(0xae86)], TEXT);
    assert.deepEqual(direct(m, 'SYS 49152'), []);
    m.c64.ram[0xfb] = 0;
    assert.deepEqual(direct(m, 'PRINT 1+2*3'), [' 7']);
    assert.equal(m.c64.ram[0xfb], 3);
  });

  // COMPUTE!'s Second Book of Commodore 64, page 205, says how a function of a program's own is added at $030A: it
  // clears $0D, reads a character, takes its argument with $AEF1 and ends at $AD8D, and BASIC's own go on at $AE8D.
  test(`${name}: $AEF1, $AD8D and $AE8D give BASIC a function of a program's own`, () => {
    const m = withCode(point(0x030a, TEXT), RTS);
    // Here @(X) is twice X: one more in FAC1's exponent, $61.
    const own = [...jsr(CHRGET), ...jsr(0xaef1), 0xe6, 0x61, ...jmp(0xad8d)];
    const old = [...jsr(CHRGOT), ...jmp(0xae8d)];
    // sta $0D; cmp #"@"; bne old
    const hook = [...lda(0), 0x85, 0x0d, ...jsr(CHRGET), 0xc9, 0x40, 0xd0, own.length];
    m.c64.ram.set([...hook, ...own, ...old], TEXT);
    direct(m, 'SYS 49152');
    assert.deepEqual(direct(m, 'A=5:PRINT @(3)+1;@(A*@(1));-A;SQR(9)'), [' 7  20 -5  3']);
    assert.deepEqual(direct(m, 'PRINT @("A")'), ['?TYPE MISMATCH  ERROR']);
    assert.deepEqual(direct(m, 'PRINT @3'), ['?SYNTAX  ERROR']);
  });

  // Commodore Network Magazine 5:2, pages 32 and 34: the constant is read with A and Y pointing to it.
  test(`${name}: $AEA8 holds pi, for a program that multiplies by it`, () => {
    const m = booted({ ntsc });
    assert.ok(Math.abs(readFloat(m, 0xaea8) - Math.PI) < 2 ** -29, String(readFloat(m, 0xaea8)));
    writeFac1(m, 2);
    m.call(0xba28, { a: 0xa8, y: 0xae });
    assert.ok(Math.abs(readFac1(m) - 2 * Math.PI) < 2 ** -28, String(readFac1(m)));
  });

  test(`${name}: $AEF1 puts an expression in parentheses in FAC1`, () => {
    const m = withCode(jsr(0xaef1), keepNumber);
    assert.deepEqual(direct(m, 'SYS 49152(2+3*4):PRINT "ON"'), ['ON']);
    assert.equal(readFloat(m, RESULT), 14);
    assert.deepEqual(direct(m, 'SYS 49152(2'), ['?SYNTAX  ERROR']);
  });

  test(`${name}: $AEFA, $AEF7 and $AEFD pass "(", ")" and a comma, and stop at anything else`, () => {
    const m = withCode(jsr(0xaefa), jsr(0xaef7), jmp(0xaefd));
    assert.deepEqual(direct(m, 'SYS 49152(),:PRINT "ON"'), ['ON']);
    for (const wrong of ['),', '(,', '()', '()(']) {
      assert.deepEqual(direct(m, 'SYS 49152' + wrong), ['?SYNTAX  ERROR'], wrong);
    }
  });

  test(`${name}: $AF08 is a syntax error, with the line of a running program`, () => {
    const m = withCode(jmp(0xaf08));
    assert.deepEqual(direct(m, 'SYS 49152'), ['?SYNTAX  ERROR']);
    assert.deepEqual(program(m, ['10 SYS 49152']), ['?SYNTAX  ERROR IN 10']);
  });
}
