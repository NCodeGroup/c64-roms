// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests BASIC's I/O statements (docs/designs/own-roms/basic.md, section "I/O Statements") on the test machine.

import assert from 'node:assert/strict';
import { booted, direct, screenRows, typedRows } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const STOP_KEY = 63;

// A typed line, what it prints between itself and READY., and the row READY. lands on.
const DIRECT = [
  ['PRINT ST', [' 0', ''], 9],
  ['OPEN 1,3:PRINT#1,"X":CLOSE 1', ['X', ''], 9],
  ['PRINT#5,"X"', ['', '?FILE NOT OPEN  ERROR'], 9],
  ['OPEN 1,3:OPEN 1,3', ['', '?FILE OPEN  ERROR'], 9],
  ['OPEN 1', ['', '?DEVICE NOT PRESENT  ERROR'], 9],
  ['OPEN 0,3', ['', '?NOT INPUT FILE  ERROR'], 9],
  ['OPEN 1,0:PRINT#1,"X"', ['', '?NOT OUTPUT FILE  ERROR'], 9],
  ['CLOSE 7', [''], 8],
  ['LOAD,8', ['', '?SYNTAX  ERROR'], 9],
  ['LOAD 5', ['', '?TYPE MISMATCH  ERROR'], 9],
];

// Machine code, a typed line and what it prints.
const SYS = [
  [[0xe8, 0x60], 'POKE 781,5:SYS 49152:PRINT PEEK(781)', ' 6'],
  [[0x18, 0x69, 0x01, 0x60], 'POKE 780,10:SYS 49152:PRINT PEEK(780)', ' 11'],
  [[0xc8, 0x60], 'POKE 782,20:SYS 49152:PRINT PEEK(782)', ' 21'],
  [[0x38, 0x60], 'SYS 49152:PRINT PEEK(783)AND1', ' 1'],
];

// A typed line, the length of the name it hands over, the device, the secondary address and the verify flag. On device
// 1 the KERNAL waits for a key of the tape deck, and the STOP key ends the wait.
const HANDED = [
  ['LOAD', 0, 1, 0, 0],
  ['LOAD"AB"', 2, 1, 0, 0],
  ['VERIFY', 0, 1, 0, 1],
  ['LOAD"AB",3', 2, 3, 0, 0],
  ['LOAD"AB",3,5', 2, 3, 5, 0],
  ['SAVE"AB",3,5', 2, 3, 5, 0],
  ['VERIFY"AB",3,5', 2, 3, 5, 1],
];

// A typed line and the error the KERNAL's LOAD or SAVE answers it with. A line that names no device is the tape's,
// which tools/roms-kernal-tape.test.mjs and tools/roms-kernal-tape-load.test.mjs test.
const DEVICES = [
  ['LOAD"X",2', '?DEVICE NOT PRESENT  ERROR'],
  ['SAVE"X",2', '?DEVICE NOT PRESENT  ERROR'],
  ['VERIFY"X",2', '?DEVICE NOT PRESENT  ERROR'],
  ['LOAD"X",3', '?ILLEGAL DEVICE NUMBER  ERROR'],
];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  test(`${name}: READY sets the message flag`, () => {
    const m = booted({ ntsc });
    assert.equal(m.c64.ram[0x9d], 0x80);
  });

  for (const [source, between, ready] of DIRECT) {
    test(`${name}: ${source} prints ${JSON.stringify(between)}`, () => {
      const m = booted({ ntsc });
      const screen = typedRows(m, [source], ready);
      assert.deepEqual(screen.slice(5, ready + 1), ['READY.', source, ...between, 'READY.']);
    });
  }

  for (const [bytes, source, printed] of SYS) {
    test(`${name}: ${source} prints ${JSON.stringify(printed)}`, () => {
      const m = booted({ ntsc });
      m.c64.ram.set(bytes, 0xc000);
      const screen = typedRows(m, [source], 9);
      assert.deepEqual(screen.slice(5, 10), ['READY.', source, printed, '', 'READY.']);
    });
  }

  for (const [source, length, device, secondary, verify] of HANDED) {
    test(`${name}: ${source} hands the KERNAL its name, device and secondary address`, () => {
      const m = booted({ ntsc });
      const ram = m.c64.ram;
      m.type(`${source}\r`);
      if (device === 1) {
        m.waitForText('PRESS PLAY ON TAPE', 1000000);
        m.press(STOP_KEY);
      }
      m.runUntil(() => ram[0xd6] > 7 && screenRows(m)[ram[0xd6] - 1] === 'READY.', 3000000);
      const handed = [ram[0xb7], ram[0xb8], ram[0xba], ram[0xb9], ram[0x0a]];
      assert.deepEqual(handed, [length, 0, device, secondary, verify]);
      const address = ram[0xbb] | (ram[0xbc] << 8);
      assert.deepEqual(Array.from(ram.slice(address, address + length)), [0x41, 0x42].slice(0, length));
    });
  }

  test(`${name}: OPEN 2,3,7,"AB" opens the file with its name`, () => {
    const m = booted({ ntsc });
    const ram = m.c64.ram;
    const screen = typedRows(m, ['OPEN 2,3,7,"AB"'], 8);
    assert.deepEqual(screen.slice(6, 9), ['OPEN 2,3,7,"AB"', '', 'READY.']);
    assert.deepEqual([ram[0xb7], ram[0xb8], ram[0xba], ram[0xb9]], [2, 2, 3, 7]);
    assert.deepEqual([ram[0x98], ram[0x0259], ram[0x0263], ram[0x026d]], [1, 2, 3, 0x67]);
    const address = ram[0xbb] | (ram[0xbc] << 8);
    assert.deepEqual(Array.from(ram.slice(address, address + 2)), [0x41, 0x42]);
  });

  for (const [source, message] of DEVICES) {
    test(`${name}: ${source} gives ${message}`, () => {
      const m = booted({ ntsc });
      const screen = typedRows(m, [source], 9);
      assert.deepEqual(screen.slice(5, 10), ['READY.', source, '', message, 'READY.']);
    });
  }

  test(`${name}: INPUT# reads a typed line from the keyboard`, () => {
    const m = booted({ ntsc });
    const program = '10 OPEN 1,0:INPUT#1,A$:PRINT A$:CLOSE 1';
    m.type(`${program}\r`);
    m.type('RUN\r');
    m.run(200000);
    assert.equal(screenRows(m)[8], '');
    m.type('HELLO\r');
    const screen = typedRows(m, [], 10);
    assert.deepEqual(screen.slice(6, 11), [program, 'RUN', 'HELLO HELLO', '', 'READY.']);
    assert.equal(m.c64.ram[0x98], 0);
  });

  // Microsoft's FININL (vendor/ms-basic/m6502.asm) ends a typed line with a new line only while CHANNL is 0: "NO CRDO
  // IF NOT TERMINAL". After CMD 4 the one new line is that of PRINT#4.
  test(`${name}: a line typed after CMD to the screen moves the cursor down no row of its own`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(direct(m, 'OPEN 4,3:CMD 4:PRINT "A"'), ['A']);
    assert.deepEqual(direct(m, 'PRINT#4:CLOSE 4:PRINT ST'), [' 0']);
    assert.deepEqual(screenRows(m).slice(1, 4), [' 0', '', 'READY.'], 'the typed line moved the cursor down');
  });

  test(`${name}: GET reads a typed key`, () => {
    const m = booted({ ntsc });
    const first = '10 GET A$:IF A$="" THEN 10';
    const second = '20 PRINT "<"+A$+">"';
    m.type(`${first}\r`);
    m.type(`${second}\r`);
    m.type('RUN\r');
    m.run(200000);
    assert.equal(screenRows(m)[9], '');
    m.type('K');
    const screen = typedRows(m, [], 11);
    assert.deepEqual(screen.slice(6, 12), [first, second, 'RUN', '<K>', '', 'READY.']);
  });
}
