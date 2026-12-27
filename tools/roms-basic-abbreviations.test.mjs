// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the abbreviations of BASIC V2's keywords and what LIST makes of shifted letters behind REM, as published:
// - C64-Wiki, "BASIC keyword abbreviation", https://www.c64-wiki.com/wiki/BASIC_keyword_abbreviation, the table of
//   BASIC 2.0
// - C64-Wiki, "REM", https://www.c64-wiki.com/wiki/REM
// - Wikipedia, "Commodore BASIC", https://en.wikipedia.org/wiki/Commodore_BASIC, for a shifted L behind REM

import assert from 'node:assert/strict';
import { booted, direct } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

// The shortest form of each keyword that has one, as the pages write it: a capital is a letter typed with SHIFT.
const SHORTEST = {
  aB: 'ABS', aN: 'AND', aS: 'ASC', aT: 'ATN', cH: 'CHR$', clO: 'CLOSE', cL: 'CLR', cM: 'CMD', cO: 'CONT', dA: 'DATA',
  dE: 'DEF', dI: 'DIM', eN: 'END', eX: 'EXP', fO: 'FOR', fR: 'FRE', gE: 'GET', goS: 'GOSUB', gO: 'GOTO', iN: 'INPUT#',
  leF: 'LEFT$', lE: 'LET', lI: 'LIST', lO: 'LOAD', mI: 'MID$', nE: 'NEXT', nO: 'NOT', oP: 'OPEN', pE: 'PEEK',
  pO: 'POKE', '?': 'PRINT', pR: 'PRINT#', rE: 'READ', reS: 'RESTORE', reT: 'RETURN', rI: 'RIGHT$', rN: 'RND',
  rU: 'RUN', sA: 'SAVE', sG: 'SGN', sI: 'SIN', sP: 'SPC(', sQ: 'SQR', stE: 'STEP', sT: 'STOP', stR: 'STR$', sY: 'SYS',
  tA: 'TAB(', tH: 'THEN', uS: 'USR', vA: 'VAL', vE: 'VERIFY', wA: 'WAIT',
};

// The bytes the keyboard gives for text in that notation: a capital's byte has bit 7 set.
const typed = (text) => [...text].map((char) => (
  char >= 'A' && char <= 'Z' ? String.fromCharCode(char.charCodeAt(0) | 0x80) : char
)).join('');

// Types a line and lists it.
function listed(m, line) {
  m.type(`${typed(`10 ${line}`)}\r`);
  return direct(m, 'LIST');
}

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  test(`${name}: every published abbreviation lists as its keyword`, () => {
    const m = booted({ ntsc });
    for (const [short, keyword] of Object.entries(SHORTEST)) assert.deepEqual(listed(m, short), [`10 ${keyword}`], short);
  });

  test(`${name}: a longer abbreviation is the same keyword, and one with only the last letter shifted is not`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(listed(m, 'gosU'), ['10 GOSUB']);
    assert.deepEqual(listed(m, 'veriF'), ['10 VERIFY']);
    assert.notDeepEqual(listed(m, 'gosuB'), ['10 GOSUB']);
  });

  test(`${name}: an abbreviated line runs`, () => {
    const m = booted({ ntsc });
    m.type(typed('10 fOi=1to3:?i;:nE:?cH(65)\r'));
    assert.deepEqual(direct(m, typed('rU')), [' 1  2  3 A']);
  });

  test(`${name}: LIST shows shifted letters behind REM as keywords, but not behind a quote`, () => {
    const m = booted({ ntsc });
    assert.deepEqual(listed(m, 'rem Great Comment'), ['10 REM CHR$REAT LENOMMENT']);
    // screenText shows a graphics character as a dot.
    assert.deepEqual(listed(m, 'rem "Great Comment'), ['10 REM ".REAT .OMMENT']);
  });

  test(`${name}: LIST stops with an error at a shifted L behind REM`, () => {
    const m = booted({ ntsc });
    m.type(typed('10 rem L\r20 ?\r'));
    assert.deepEqual(direct(m, 'LIST'), ['10 REM', '?SYNTAX  ERROR']);
  });
}
