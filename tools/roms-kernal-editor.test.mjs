// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the screen editor as a person meets it, with typed keys on a machine at its READY. (docs/designs/own-roms/
// kernal.md, sections "The Screen", "Line Input" and "The Keyboard"), as published in SOURCES.

import assert from 'node:assert/strict';
import { tokenize } from './basic-tokenize.mjs';
import { booted, direct, screenRows } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { encodeProgram } from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const SOURCES = {
  guide: "Commodore 64 Programmer's Reference Guide (Commodore, 1982), chapters 1 and 2, "
    + 'https://archive.org/details/c64-programmer-ref',
  mapping: 'Mapping the Commodore 64 & 64C (Sheldon Leemon, COMPUTE! Publications), '
    + 'https://archive.org/details/Compute_s_Mapping_the_64_and_64C',
  petscii: 'Wikipedia, PETSCII, https://en.wikipedia.org/wiki/PETSCII',
  stop: 'C64-Wiki, RUN/STOP, https://www.c64-wiki.com/wiki/RUN/STOP',
};

const LEFT_SHIFT = 15;
const CTRL = 58;
const STOP = 63;

const CLR = '\x93';
const HOME = '\x13';
const DEL = '\x14';
const INST = '\x94';
const RIGHT = '\x1d';
const LEFT = '\x9d';
const DOWN = '\x11';
const UP = '\x91';

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';
  const start = () => {
    const m = booted({ ntsc });
    m.type(CLR);
    const { ram } = m.c64;
    const codes = (row, count) => [...ram.subarray(0x0400 + row * 40, 0x0400 + row * 40 + count)];
    return { m, ram, codes };
  };

  test(`${name}: in quote mode the cursor keys, HOME and INST show and DEL deletes`, () => {
    const { m, codes } = start();
    m.type(`"A${RIGHT}${LEFT}${DOWN}${UP}${HOME}${INST}BC${DEL}"${RIGHT}D`);
    m.run(100000);
    assert.deepEqual(codes(0, 12), [
      0x22, 0x01, 0x9d, 0xdd, 0x91, 0xd1, 0x93, 0xd4, 0x02, 0x22, 0x20, 0x04,
    ], SOURCES.guide);
  });

  test(`${name}: INST opens as many places as it is pressed, and the keys typed into them show`, () => {
    const { m, ram, codes } = start();
    m.type(`ABC${LEFT}${LEFT}${LEFT}${INST}${INST}${INST}`);
    m.run(100000);
    assert.equal(ram[0xd8], 3, SOURCES.mapping);
    assert.deepEqual(codes(0, 6).slice(1), [0x20, 0x20, 0x01, 0x02, 0x03], SOURCES.guide);
    m.type(`${DEL}${RIGHT}X${RIGHT}`);
    m.run(100000);
    assert.equal(ram[0xd8], 0);
    assert.deepEqual(codes(0, 4), [0x94, 0x9d, 0x18, 0x01], SOURCES.guide);
    assert.equal(ram[0xd3], 4);
  });

  test(`${name}: the guide's program with DEL in a string prints HELP`, () => {
    const { m } = start();
    m.type(`NEW\r10 PRINT"HELLO"${DEL}${INST}${INST}${DEL}${DEL}P"\r`);
    assert.deepEqual(direct(m, 'RUN'), ['HELP'], SOURCES.guide);
  });

  test(`${name}: SHIFT with RETURN leaves the line without entering it and ends quote mode`, () => {
    const { m, ram } = start();
    m.type(`NEW\r${CLR}10 PRINT "A\x8d`);
    m.run(100000);
    assert.deepEqual([ram[0xd4], ram[0xd6], ram[0xd3]], [0, 1, 0], SOURCES.guide);
    assert.deepEqual(direct(m, 'LIST'), []);
  });

  test(`${name}: a line on the screen is changed and entered again, under its number or another`, () => {
    const { m } = start();
    m.type(`NEW\r${CLR}10 PRINT "A"\r${UP}2\r${UP}${RIGHT.repeat(10)}B\r`);
    assert.deepEqual(direct(m, 'LIST'), ['10 PRINT "A"', '20 PRINT "B"'], SOURCES.guide);
  });

  test(`${name}: reverse printing leaves 18 in $C7`, () => {
    const { m, ram, codes } = start();
    m.type('\x12A');
    m.run(100000);
    assert.equal(ram[0xc7], 18, SOURCES.mapping);
    assert.equal(codes(0, 1)[0], 0x81);
    m.type('\x92');
    m.run(100000);
    assert.equal(ram[0xc7], 0);
  });

  test(`${name}: POKE 214 and PRINT move the cursor to a row`, () => {
    const { m } = start();
    m.type("NEW\r10 PRINT CHR$(147):POKE 214,9:PRINT:PRINT \"WE'RE ON LINE ELEVEN\"\rRUN\r");
    m.run(500000);
    assert.equal(screenRows(m)[10], "WE'RE ON LINE ELEVEN", SOURCES.mapping);
  });

  test(`${name}: POKE 648 moves the screen that clears, scrolls, grows a line and is read back`, () => {
    const { m, ram } = start();
    m.type('NEW\r10 POKE 648,192\r20 PRINT CHR$(147)"TOP":FOR I=1 TO 30:PRINT I:NEXT\r');
    ram.fill(0x55, 0xc3e8, 0xc400);
    m.type('RUN\r');
    m.run(3000000);
    const rows = screenRows(m);
    assert.deepEqual(rows.slice(21, 24), [' 30', '', 'READY.'], SOURCES.mapping);
    assert.ok(ram.subarray(0xc3e8, 0xc400).every((byte) => byte === 0x55), 'nothing is written behind the screen');
    assert.deepEqual(direct(m, `PRINT "${'A'.repeat(38)}"`), [`${'A'.repeat(5)}"`, 'A'.repeat(38)], SOURCES.mapping);
    assert.deepEqual(direct(m, 'PRINT PEEK(49152)'), [' 16']);
    direct(m, 'POKE 648,4');
    assert.deepEqual(direct(m, 'PRINT "HOME"'), ['HOME']);
  });

  test(`${name}: SHIFT with RUN/STOP types LOAD and RUN`, () => {
    const { m, ram } = start();
    const bytes = tokenize('10 print "ran"').slice(2);
    m.c64.deck = new TapeDeck({ tape: encodeProgram({ name: 'NEXT', start: 0x0801, bytes, leader: 1000 }) });
    m.c64.deck.play();
    m.c64.keys.add(LEFT_SHIFT);
    m.press(STOP, 25000);
    m.c64.keys.delete(LEFT_SHIFT);
    m.runUntil(() => ram[0xcc] === 1, 100000);
    m.runUntil(() => ram[0xcc] === 0 && ram[0xc6] === 0, 20000000);
    const rows = screenRows(m).filter((row) => row !== '');
    assert.deepEqual(rows, [
      'LOAD', 'PRESS PLAY ON TAPE', 'OK', 'SEARCHING', 'FOUND NEXT', 'LOADING', 'READY.', 'RUN', 'RAN', 'READY.',
    ], SOURCES.stop);
  });

  test(`${name}: GET reads SHIFT with RUN/STOP as character 131`, () => {
    const { m } = start();
    m.type(`NEW\r10 GET A$:IF A$="" THEN 10\r20 PRINT ASC(A$)\r${CLR}RUN\r`);
    m.run(200000);
    m.type('\x83');
    m.run(300000);
    assert.equal(screenRows(m)[1], ' 131', SOURCES.petscii);
  });

  test(`${name}: the CTRL key slows a scrolling screen down`, () => {
    const { m, ram } = start();
    // The cycles 20 rows take to scroll by, up to where the cursor blinks again.
    const time = () => {
      m.type(`${CLR}${DOWN.repeat(24)}`);
      m.run(100000);
      const before = m.c64.cycles;
      m.type('FOR I=1 TO 20:PRINT:NEXT\r');
      m.run(10000);
      m.runUntil(() => ram[0xcc] === 0, 40000000);
      return m.c64.cycles - before;
    };
    const fast = time();
    m.c64.keys.add(CTRL);
    const slow = time();
    m.c64.keys.delete(CTRL);
    assert.ok(slow - fast > 20 * 200000, `${fast} cycles without CTRL and ${slow} with it: ${SOURCES.guide}`);
  });
}
