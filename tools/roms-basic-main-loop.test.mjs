// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Enters BASIC's error handler, main loop, tokeniser and statement loop at their published addresses, by number and
// not by label, as a program does (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.
// tools/roms-basic-keyword.test.mjs enters LIST at $A6EF, $A6F3 and $A71A, and the statement loop at $A7E7.

import assert from 'node:assert/strict';
import { booted, direct, label, program, screenRows } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { romTest as test } from './test-needs.mjs';

const CODE = 0xc000;
const TEXT = 0xc100;
const LINE = 0x0200;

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
// A message as BASIC's error table holds them: the last character has bit 7 set.
const message = (string) => [...text(string.slice(0, -1)), string.charCodeAt(string.length - 1) | 0x80];

// Stores an address in a vector.
const point = (vector, address) => [...lda(low(address)), ...sta(vector), ...lda(high(address)), ...sta(vector + 1)];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  // A machine after its start-up with a program's code at $C000, which SYS 49152 runs.
  const withCode = (...code) => {
    const m = booted({ ntsc });
    m.c64.ram.set(code.flat(), CODE);
    return m;
  };

  test(`${name}: $A437 prints the message of the error in X, and the line of a running program`, () => {
    const m = withCode(ldx(20), jmp(0xa437));
    assert.deepEqual(direct(m, 'SYS 49152'), ['?DIVISION BY ZERO  ERROR']);
    assert.deepEqual(program(m, ['10 SYS 49152']), ['?DIVISION BY ZERO  ERROR IN 10']);
  });

  test(`${name}: $E38B, the default of $0300, prints the message of the error in X, and none with bit 7 set`, () => {
    assert.deepEqual(direct(withCode(ldx(11), jmp(0xe38b)), 'SYS 49152'), ['?SYNTAX  ERROR']);
    assert.deepEqual(direct(withCode(ldx(0x80), jmp(0xe38b)), 'SYS 49152'), []);
  });

  // COMPUTE!'s Second Book of Commodore 64, page 207, stores the low byte first, so A holds the high one at the jump.
  // Page 198 asks for nothing but the address in $22 and $23.
  for (const [first, second] of [[0x22, 0x23], [0x23, 0x22]]) {
    test(`${name}: $A447 prints the message at ($22), with $${second.toString(16)} stored last`, () => {
      const byte = (address) => lda(address === 0x22 ? low(TEXT) : high(TEXT));
      const m = withCode(byte(first), sta(first), byte(second), sta(second), jmp(0xa447));
      m.c64.ram.set(message('NOT A VALID COLOR'), TEXT);
      assert.deepEqual(direct(m, 'SYS 49152'), ['?NOT A VALID COLOR  ERROR']);
      assert.deepEqual(program(m, ['10 SYS 49152']), ['?NOT A VALID COLOR  ERROR IN 10']);
    });
  }

  test(`${name}: $A447 prints on the screen when the output goes to a file`, () => {
    const m = booted({ ntsc, drive: true, disk: sampleDisk() });
    const code = [lda(low(TEXT)), sta(0x22), lda(high(TEXT)), sta(0x23), jmp(0xa447)];
    m.c64.ram.set(code.flat(), CODE);
    m.c64.ram.set(message('NOT A VALID COLOR'), TEXT);
    // CMD makes the file on the disk BASIC's channel, $13, and the output device, $9A: the error sets both back.
    assert.deepEqual(direct(m, 'OPEN 1,8,2,"OUT,S,W":CMD 1:SYS 49152'), ['?NOT A VALID COLOR  ERROR']);
    assert.equal(m.c64.ram[0x13], 0);
    assert.equal(m.c64.ram[0x9a], 3);
  });

  test(`${name}: $A462 ends a message the program has printed with ERROR and the line`, () => {
    const m = withCode(lda(low(TEXT)), ldy(high(TEXT)), jsr(label('STROUT')), jmp(0xa462));
    m.c64.ram.set(text('?ARRAY NOT FOUND\0'), TEXT);
    assert.deepEqual(program(m, ['10 SYS 49152']), ['?ARRAY NOT FOUND  ERROR IN 10']);
  });

  test(`${name}: $A474 ends a program with READY.`, () => {
    const m = withCode(jmp(0xa474));
    assert.deepEqual(program(m, ['10 PRINT "A"', '20 SYS 49152', '30 PRINT "B"']), ['A']);
  });

  // A machine whose $0300 leads to a hook that counts its calls in $FB, keeps X in $FC and the status in $FD, and goes
  // on at the vector's default.
  const hooked = (m) => {
    // inc $FB; stx $FC; php; pla; sta $FD; jmp $E38B
    m.c64.ram.set([0xe6, 0xfb, 0x86, 0xfc, 0x08, 0x68, 0x85, 0xfd, ...jmp(0xe38b)], TEXT);
    m.c64.ram.set([low(TEXT), high(TEXT)], 0x0300);
    m.c64.ram.set([0, 0, 0], 0xfb);
    return m;
  };
  // Fails unless the hook was called once, with bit 7 of X set, which tells it that there is no error.
  const assertTaken = (m, what) => {
    const [calls, x] = m.c64.ram.subarray(0xfb, 0xfd);
    assert.deepEqual({ calls, bit7: x >> 7 }, { calls: 1, bit7: 1 }, `$0300 isn't taken at ${what}`);
  };

  for (const [line, listed] of [['LIST', ['10 PRINT "A"', '20 PRINT "B"']], ['LIST 10', ['10 PRINT "A"']]]) {
    test(`${name}: $0300 is taken where ${line} ends, with bit 7 of X set`, () => {
      const m = booted({ ntsc });
      m.type('10 PRINT "A"\r20 PRINT "B"\r');
      assert.deepEqual(direct(hooked(m), line), listed);
      assertTaken(m, 'the end of a listing');
    });
  }

  // Your Commodore 17, page 65: EXEC's routine at $0300 begins with bcc, to go on with its next command when a line has
  // ended with no error.
  for (const [last, printed] of [['20 PRINT "B"', ['A', 'B']], ['20 END', ['A']]]) {
    test(`${name}: $0300 is taken where a program ends at ${last}, with bit 7 of X set and the carry clear`, () => {
      const m = booted({ ntsc });
      m.type(`10 PRINT "A"\r${last}\r`);
      assert.deepEqual(direct(hooked(m), 'RUN'), printed);
      assertTaken(m, "a program's end");
      assert.equal(m.c64.ram[0xfd] & 0x01, 0);
    });
  }

  // Your Commodore 17, page 65: EXEC's routine takes a clear carry at a typed line's end too.
  test(`${name}: $0300 is taken where a typed line ends, with bit 7 of X set and the carry clear`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(direct(hooked(m), 'PRINT 5'), [' 5']);
    assertTaken(m, "a typed line's end");
    assert.equal(m.c64.ram[0xfd] & 0x01, 0);
  });

  // Mapping the Commodore 64, page 211: the warm start jumps through $0300 to the routine that prints READY.
  test(`${name}: $0300 is taken by the warm start, with bit 7 of X set`, () => {
    // jmp ($A002)
    const m = withCode([0x6c, 0x02, 0xa0]);
    assert.deepEqual(direct(hooked(m), 'SYS 49152'), []);
    assertTaken(m, 'the warm start');
  });

  // docs/designs/own-roms/basic.md, "Errors": a break and a typed LOAD print READY. without the vector. LOAD
  // prints it before it goes on, so the machine runs on first. The next typed line's end calls the hook, so the vector
  // still leads to it.
  const assertPassedBy = (m, what) => {
    m.run(20000);
    assert.equal(m.c64.ram[0xfb], 0, `$0300 is taken at ${what}`);
    assert.deepEqual(direct(m, 'PRINT 5'), [' 5']);
    assertTaken(m, `the end of the line typed after ${what}`);
  };

  test(`${name}: $0300 isn't taken where STOP breaks a program`, () => {
    const m = booted({ ntsc });
    m.type('10 PRINT "A"\r20 STOP\r');
    assert.deepEqual(direct(hooked(m), 'RUN'), ['A', 'BREAK IN 20']);
    assertPassedBy(m, 'a break');
  });

  test(`${name}: $0300 isn't taken where a typed LOAD succeeds`, () => {
    const m = hooked(booted({ ntsc, drive: true, disk: sampleDisk() }));
    assert.deepEqual(direct(m, 'LOAD"MENU",8'), ['SEARCHING FOR MENU', 'LOADING']);
    assertPassedBy(m, "a LOAD's end");
  });

  // Your Commodore 17, page 13: with 226 and 252, $FCE2, in $0300, LIST resets the system.
  test(`${name}: $0300 is taken where LIST ends, so $FCE2 there resets the machine`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(program(m, ['10 POKE768,226:POKE769,252', '20 STOP']), ['BREAK IN 20']);
    const shown = direct(m, 'LIST').map((row) => row.trim());
    assert.ok(shown.includes('**** NCODE BASIC V2 ****'), "$0300 isn't taken at the end of a listing");
  });

  // Your Commodore 17, page 13: with 131 and 164, $A483, in $0300, nothing seems to happen.
  test(`${name}: $0300 is taken for an error and a line's end, so $A483 there prints nothing for either`, () => {
    const m = booted({ ntsc });
    m.type('POKE 768,131:POKE 769,164\r');
    m.type('\x93NEXT\rPRINT 1/0:PRINT 5\rPRINT 6\r');
    m.runUntil(() => screenRows(m).includes(' 6'), 3000000);
    m.run(200000);
    const shown = screenRows(m).filter((row) => row !== '');
    assert.ok(!shown.includes('READY.'), "$0300 isn't taken at a line's end");
    assert.deepEqual(shown, ['NEXT', 'PRINT 1/0:PRINT 5', 'PRINT 6', ' 6']);
  });

  // Your Commodore 17, page 65: the line ends with a 0, and $0302 leads back to the program.
  test(`${name}: $A486 runs the line at $0200 and comes back through $0302`, () => {
    const back = CODE + 0x80;
    const copy = text('PRINT 1+2:PRINT "TO"\0').flatMap((byte, index) => [...lda(byte), ...sta(LINE + index)]);
    const m = withCode(jmp(TEXT));
    m.c64.ram.set([...copy, ...point(0x0302, back), ...ldx(0xff), ...ldy(0x01), ...jmp(0xa486)], TEXT);
    // inc $FB, and on to the default
    m.c64.ram.set([0xe6, 0xfb, ...point(0x0302, 0xa483), ...jmp(0xa483)], back);
    m.c64.ram[0xfb] = 0;
    assert.deepEqual(direct(m, 'SYS 49152'), [' 3', 'TO']);
    m.runUntil(() => m.c64.ram[0x0302] === 0x83 && m.c64.ram[0xfb] === 1, 100000);
    assert.deepEqual(direct(m, 'PRINT 7'), [' 7']);
    assert.equal(m.c64.ram[0xfb], 1);
  });

  for (const address of [0xa57c, 0xa579]) {
    test(`${name}: $${address.toString(16).toUpperCase()} turns the words of the line at $0200 into tokens`, () => {
      const m = booted({ ntsc });
      const { ram } = m.c64;
      ram.set(text('PRINT"FOR":FORI=1TO2\0'), LINE);
      ram.set([low(LINE), high(LINE)], 0x7a);
      m.call(address);
      const line = [0x99, ...text('"FOR":'), 0x81, ...text('I'), 0xb2, ...text('1'), 0xa4, ...text('2'), 0];
      assert.deepEqual([...ram.subarray(LINE, LINE + line.length)], line);
      assert.deepEqual([ram[0x7a], ram[0x7b]], [0xff, 0x01]);
    });
  }

  test(`${name}: $A533 links a program's lines and leaves the address of its end in $22 and $23`, () => {
    const m = booted({ ntsc });
    const { ram } = m.c64;
    m.type('10 PRINT "A"\r20 PRINT "BC"\r30 END\r');
    direct(m, 'PRINT');
    const end = (ram[0x2d] | (ram[0x2e] << 8)) - 2;
    const linked = [...ram.subarray(0x0801, end + 2)];
    const second = ram[0x0801] | (ram[0x0802] << 8);
    for (const link of [0x0801, second]) ram.set([0x55, 0x55], link);
    m.call(0xa533);
    assert.deepEqual([...ram.subarray(0x0801, end + 2)], linked);
    assert.equal(ram[0x22] | (ram[0x23] << 8), end);
  });

  test(`${name}: $A659 and $A7AE run the program in memory with its variables cleared`, () => {
    const m = withCode(jsr(0xa659), jmp(0xa7ae));
    m.type('10 PRINT "RUNS";A\r20 END\r');
    assert.deepEqual(direct(m, 'A=5:SYS 49152:PRINT "NOT HERE"'), ['RUNS 0']);
  });

  // Greenshields's "Old", in 40 Best Machine Code Routines for the 64, jumps to $A65E last.
  test(`${name}: $A533 and $A65E bring back a program after NEW`, () => {
    const m = withCode(
      // A line's link that isn't 0: lda #$FF; ldy #$01; sta ($2B),y
      lda(0xff), ldy(0x01), [0x91, 0x2b], jsr(0xa533),
      // VARTAB is two bytes behind the end: lda $22; clc; adc #$02; sta $2D; lda $23; adc #$00; sta $2E
      [0xa5, 0x22, 0x18, 0x69, 0x02, 0x85, 0x2d, 0xa5, 0x23, 0x69, 0x00, 0x85, 0x2e], jmp(0xa65e),
    );
    m.type('10 PRINT "KEPT"\r20 PRINT "TOO"\r');
    assert.deepEqual(direct(m, 'NEW'), []);
    assert.deepEqual(direct(m, 'LIST'), []);
    assert.deepEqual(direct(m, 'SYS 49152'), []);
    assert.deepEqual(direct(m, 'RUN'), ['KEPT', 'TOO']);
  });

  test(`${name}: $A65E with the zero flag set clears the variables and keeps the program`, () => {
    // lda #$00 sets the flag, as CHRGET does at a statement's end.
    const m = withCode(lda(0), jmp(0xa65e));
    const { ram } = m.c64;
    const pointer = (address) => ram[address] | (ram[address + 1] << 8);
    m.type('10 PRINT "KEPT"\r');
    direct(m, 'A=5');
    const end = pointer(0x2d);
    assert.equal(pointer(0x2f), end + 7);
    m.call(CODE);
    assert.deepEqual([pointer(0x2d), pointer(0x2f), pointer(0x31)], [end, end, end]);
  });

  test(`${name}: $A7E4, the default of $0308, runs a statement for a program that hooks the vector`, () => {
    // inc $FB; jmp $A7E4
    const m = withCode(point(0x0308, TEXT), RTS);
    m.c64.ram.set([0xe6, 0xfb, ...jmp(0xa7e4)], TEXT);
    assert.deepEqual(direct(m, 'SYS 49152'), []);
    m.c64.ram[0xfb] = 0;
    assert.deepEqual(direct(m, 'PRINT 1:PRINT 2:A=3'), [' 1', ' 2']);
    assert.equal(m.c64.ram[0xfb], 3);
  });
}
