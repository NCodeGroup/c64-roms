// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what BASIC V2 does with the keys: INPUT, the keyboard as a file, the STOP key, CONT, LIST and the keyboard
// buffer, as published in SOURCES.

import assert from 'node:assert/strict';
import { booted, direct, screenRows } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const SOURCES = {
  guide: "Commodore 64 Programmer's Reference Guide (Commodore, 1982), https://archive.org/details/c64-programmer-ref",
  input: 'C64-Wiki, INPUT, https://www.c64-wiki.com/wiki/INPUT',
  inputFile: 'C64-Wiki, INPUT#, https://www.c64-wiki.com/wiki/INPUT(hash)',
  close: 'C64-Wiki, CLOSE, https://www.c64-wiki.com/wiki/CLOSE',
  cont: 'C64-Wiki, CONT, https://www.c64-wiki.com/wiki/CONT',
  list: 'C64-Wiki, LIST, https://www.c64-wiki.com/wiki/LIST',
  mapping: 'Mapping the Commodore 64 & 64C (Sheldon Leemon, COMPUTE! Publications), '
    + 'https://archive.org/details/Compute_s_Mapping_the_64_and_64C',
  compute: 'COMPUTE!, issue 67, December 1985, "Refurbish Your 64", '
    + 'https://www.atarimagazines.com/compute/issue67/333_1_Refurbish_Your_64.php',
  perfect: 'COMPUTE!, issue 32, January 1983, page 192, "Perfect Commodore INPUTs", '
    + 'https://www.atarimagazines.com/compute/issue32/102_1_PERFECT_COMMODORE_INPUTS.php',
  raute: 'C64-Wiki, INPUT(Raute), https://www.c64-wiki.de/wiki/INPUT(Raute)',
};

const STOP = 63;

// Types a program and RUN, then each answer once the cursor blinks, and returns the rows between RUN and READY., the
// empty ones left out.
function answered(m, lines, answers) {
  const { ram } = m.c64;
  m.type('NEW\r');
  for (const line of lines) m.type(`${line}\r`);
  m.type('\x93RUN\r');
  for (const answer of answers) {
    m.run(400000);
    assert.equal(ram[0xcc], 0, 'the program waits for a line');
    m.type(`${answer}\r`);
  }
  return finished(m);
}

function finished(m) {
  const { ram } = m.c64;
  m.runUntil(() => ram[0xd6] > 1 && ram[0xd3] === 0 && screenRows(m)[ram[0xd6] - 1] === 'READY.', 20000000);
  return screenRows(m).slice(1, ram[0xd6] - 1).filter((row) => row !== '');
}

// [source, title, program, answers, rows]
const INPUTS = [
  [SOURCES.guide, 'RETURN alone leaves the number as it is', ['10 A=5:INPUT A:PRINT A;"X"'], [''], ['?', ' 5 X']],
  [SOURCES.input, 'RETURN alone leaves the string as it is', ['10 A$="Q":INPUT A$:PRINT A$;"X"'], [''], ['?', 'QX']],
  [SOURCES.input, 'RETURN alone leaves the string as it is when the question mark ends the row', [
    '10 A$="Q":PRINT SPC(38);:INPUT A$:PRINT A$;"X"',
  ], [''], ['                                      ?', 'QX']],
  [SOURCES.input, 'RETURN alone leaves every variable of the list as it is', [
    '10 A=5:B$="Q":INPUT "BOTH";A,B$:PRINT A;B$',
  ], [''], ['BOTH?', ' 5 Q']],
  [SOURCES.guide, 'too few items ask again with two question marks', ['10 INPUT A,B:PRINT A;B'], ['1', '2'], [
    '? 1', '?? 2', ' 1  2',
  ]],
  [SOURCES.guide, 'too many items are ignored with a message', ['10 INPUT A:PRINT A'], ['1,2'], [
    '? 1,2', '?EXTRA IGNORED', ' 1',
  ]],
  [SOURCES.guide, 'letters for a number ask from the start', ['10 INPUT A,B:PRINT A;B'], ['1,X', '3,4'], [
    '? 1,X', '?REDO FROM START', '? 3,4', ' 3  4',
  ]],
  [SOURCES.inputFile, 'quotes keep a comma and a colon in an item', ['10 INPUT A$:PRINT A$'], ['"A,B:C"'], [
    '? "A,B:C"', 'A,B:C',
  ]],
  [SOURCES.inputFile, 'a colon outside quotes ends the item', ['10 INPUT A$:PRINT A$'], ['A:B'], [
    '? A:B', '?EXTRA IGNORED', 'A',
  ]],
  [SOURCES.compute, 'a prompt longer than a row of the screen comes back with the answer', [
    '10 INPUT "THIS PROMPT IS LONGER THAN FORTY CHARACTERS";A$', '20 PRINT A$',
  ], ['ABC'], [
    'THIS PROMPT IS LONGER THAN FORTY CHARACT', 'ERS? ABC', 'THIS PROMPT IS LONGER THAN FORTY CHARACT', 'ERS? ABC',
  ]],
  [SOURCES.mapping, 'POKE 19,1 leaves out the question mark', [
    '10 POKE 19,1:INPUT A$:POKE 19,0:PRINT:PRINT A$',
  ], ['HI'], ['HI', 'HI']],
  [SOURCES.input, 'POKE 19,1 makes a wrong item an error', ['10 POKE 19,1:INPUT A'], ['HI'], [
    'HI', '?FILE DATA  ERROR IN 10',
  ]],
  [SOURCES.close, 'INPUT# from the keyboard has no question mark', [
    '10 OPEN 5,0:INPUT#5,A$:CLOSE 5:PRINT:PRINT A$',
  ], ['HI'], ['HI', 'HI']],
  [SOURCES.perfect, 'a number typed into a file on the keyboard is printed back on the same row', [
    '10 OPEN 1,0:INPUT#1,A:PRINT A:CLOSE 1',
  ], ['5'], ['5  5']],
  [SOURCES.raute, 'a typed answer longer than a row and what PRINT shows of it stand one space apart', [
    '10 OPEN 1,0', '20 INPUT#1,A$', '30 PRINT A$', '40 CLOSE 1',
  ], ['0123456789012345678901234567890123456789ABC,DEF'], [
    '0123456789012345678901234567890123456789', 'ABC,DEF 01234567890123456789012345678901', '23456789ABC',
  ]],
  [SOURCES.perfect, 'RETURN alone on an empty row gives INPUT# a null string', [
    '10 A$="Q":OPEN 1,0:INPUT#1,A$:PRINT:PRINT "<"A$">":CLOSE 1',
  ], [''], ['<>']],
  [SOURCES.perfect, 'RETURN alone on an empty row gives INPUT# the number 0', [
    '10 A=5:OPEN 1,0:INPUT#1,A:PRINT:PRINT A:CLOSE 1',
  ], [''], [' 0']],
  [SOURCES.perfect, 'a second RETURN alone on an empty row gives a null string too', [
    '10 A$="Q":B$="Q":OPEN 1,0:INPUT#1,A$:INPUT#1,B$:PRINT:PRINT "<"A$B$">"',
  ], ['', ''], ['<>']],
  [SOURCES.perfect, 'INPUT# ignores RETURN alone behind a prompt', [
    '10 OPEN 1,0:PRINT "ENTER DATA?";:INPUT#1,A$:PRINT:PRINT A$:CLOSE 1',
  ], ['', 'HI'], ['ENTER DATA?HI', 'HI']],
  [SOURCES.mapping, 'quotes put in the keyboard buffer let INPUT take a comma', [
    '10 POKE 198,3:POKE 631,34:POKE 632,34:POKE 633,20:INPUT A$', '20 PRINT A$',
  ], ['A,B'], ['? "A,B', 'A,B']],
];

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  for (const [source, title, lines, answers, rows] of INPUTS) {
    test(`${name}: ${title}`, () => {
      assert.deepEqual(answered(booted({ ntsc }), lines, answers), rows, source);
    });
  }

  test(`${name}: a key a program puts in the keyboard buffer enters a line it printed`, () => {
    const m = booted({ ntsc });
    m.type('NEW\r10 PRINT CHR$(147):PRINT:PRINT "PRINT 5"CHR$(19);:POKE 631,13:POKE 198,1\r\x93RUN\r');
    m.run(1000000);
    assert.deepEqual(screenRows(m).slice(0, 6), ['', 'READY.', 'PRINT 5', ' 5', '', 'READY.'], SOURCES.guide);
  });

  test(`${name}: CONT goes on after STOP, after END and after the STOP key`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(answered(m, ['10 PRINT "A":STOP', '20 PRINT "B":END:PRINT "C"'], []), ['A', 'BREAK IN 10']);
    assert.deepEqual(direct(m, 'CONT'), ['B'], SOURCES.cont);
    assert.deepEqual(direct(m, 'CONT'), ['C'], SOURCES.cont);
    m.type('NEW\r10 I=1\r20 IF I=1 THEN 20\r30 PRINT I\r\x93RUN\r');
    m.run(200000);
    m.press(STOP);
    assert.deepEqual(finished(m), ['BREAK IN 20'], SOURCES.guide);
    m.type('I=2\r');
    assert.deepEqual(direct(m, 'CONT'), [' 2'], SOURCES.guide);
  });

  test(`${name}: CONT in a program waits for the STOP key, which stops in line 0`, () => {
    const m = booted({ ntsc });
    m.type('NEW\r10 PRINT "WAITING ..."\r20 CONT\r\x93RUN\r');
    m.run(400000);
    m.press(STOP);
    assert.deepEqual(finished(m), ['WAITING ...', 'BREAK IN 0'], SOURCES.cont);
  });

  test(`${name}: CONT doesn't go on after an edit or an error`, () => {
    const m = booted({ ntsc });
    answered(m, ['10 STOP', '20 PRINT "B"'], []);
    m.type('30\r');
    assert.deepEqual(direct(m, 'CONT'), ["?CAN'T CONTINUE  ERROR"], SOURCES.cont);
    answered(m, ['10 STOP', '20 PRINT "B"'], []);
    direct(m, 'X');
    assert.deepEqual(direct(m, 'CONT'), ["?CAN'T CONTINUE  ERROR"], SOURCES.guide);
  });

  test(`${name}: the STOP key ends a listing`, () => {
    const m = booted({ ntsc });
    m.type('NEW\r');
    for (let line = 1; line <= 40; line++) m.type(`${line} REM\r`);
    m.type('\x93LIST\r');
    m.run(300000);
    m.press(STOP);
    const rows = finished(m);
    assert.equal(rows.at(-1), 'BREAK', SOURCES.list);
    assert.ok(!rows.includes('40 REM'));
  });

  test(`${name}: LIST takes a line, a first line, a last line and both`, () => {
    const m = booted({ ntsc });
    m.type('NEW\r10 A\r20 B\r30 C\r');
    const cases = {
      'LIST 20': ['20 B'], 'LIST -20': ['10 A', '20 B'], 'LIST 20-': ['20 B', '30 C'], 'LIST 15-25': ['20 B'],
    };
    for (const [line, rows] of Object.entries(cases)) assert.deepEqual(direct(m, line), rows, SOURCES.list);
  });
}
