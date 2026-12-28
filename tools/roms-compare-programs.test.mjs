// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the programs that tools/roms-compare.mjs types to ADR-1028, by which none reads a ROM, and to what a C64 takes.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISK, KEYS, PROGRAMS } from './roms-compare-programs.mjs';

// What reads memory, runs machine code or moves BASIC's own pointers, with which LIST or READ would read a ROM.
const FORBIDDEN = /PEEK|POKE|SYS|USR|WAIT/;

const KEY = /\{([^}]*)\}/g;

// Every line of a program that is typed: its numbered ones, those that save it on tape, those behind them and those for
// a tape off its speed.
const allLines = ({ lines = [], saved = [], typed, atMultiples = [] }) => (
  [...lines, ...saved, ...typed, ...atMultiples]
);
const listings = DISK.files.map(([name, listing]) => [name, listing.split('\n')]);

test('no program reads a ROM, by PEEK or another way', () => {
  for (const program of PROGRAMS) {
    for (const line of allLines(program)) assert.doesNotMatch(line.replace(KEY, ''), FORBIDDEN, program.name);
  }
  for (const [name, lines] of listings) {
    for (const line of lines) assert.doesNotMatch(line.toUpperCase(), FORBIDDEN, name);
  }
});

// A drive's memory-read command, M-R, sent to its command channel, secondary address 15, reads the drive's ROM. So a
// program opens that channel with no command or with I0, and writes nothing to it. An OPEN, PRINT# or CMD whose
// numbers this can't read is refused with them.
const OPENED = /^OPEN *(\d+)(?:,(\d+)(?:,(\d+)(,"[^"]*")?)?)?(?=:|$)/;

function driveCommands(lines) {
  const statements = (keyword) => lines.flatMap(
    (line) => [...line.matchAll(keyword)].map(({ index }) => line.slice(index)),
  );
  const refused = [];
  const channels = new Set();
  for (const statement of statements(/OPEN/g)) {
    const [, file, device, secondary, command] = OPENED.exec(statement) ?? [];
    if (file === undefined) refused.push(statement);
    else if (Number(device) >= 8 && (Number(secondary) & 15) === 15) {
      channels.add(Number(file));
      if (command !== undefined && command !== ',"I0"') refused.push(statement);
    }
  }
  for (const statement of statements(/PRINT#|CMD/g)) {
    const file = /^(?:PRINT#|CMD) *(\d+)(?=[,:]|$)/.exec(statement)?.[1];
    if (file === undefined || channels.has(Number(file))) refused.push(statement);
  }
  return refused;
}

test('no program sends a drive a command that could read its ROM', () => {
  const sends = [
    ['OPEN 15,8,15,"M-R"'], ['OPEN 15,8,15:PRINT#15,"M-R"'], ['OPEN 1,9,31', 'CMD 1'], ['OPEN 15,8,15,"I0"+C$'],
    ['OPEN 1,8,S'], ['PRINT#F,"M-R"'],
  ];
  for (const lines of sends) assert.notDeepEqual(driveCommands(lines), [], lines.join(' '));
  for (const program of PROGRAMS) {
    const texts = allLines(program).flatMap((text) => text.split('{return}'));
    assert.deepEqual(driveCommands(texts.map((text) => text.replace(KEY, ''))), [], program.name);
  }
  for (const [name, lines] of listings) {
    assert.deepEqual(driveCommands(lines.map((line) => line.toUpperCase())), [], name);
  }
});

test('every key in braces is one that can be typed, and none is a shifted letter of an abbreviated keyword', () => {
  for (const program of PROGRAMS) {
    for (const line of allLines(program)) {
      for (const [, key] of line.matchAll(KEY)) assert.ok(Object.hasOwn(KEYS, key), `${program.name}: {${key}}`);
      assert.match(line.replace(KEY, ''), /^[ -Z\^]*$/, program.name);
    }
  }
  for (const code of Object.values(KEYS)) assert.ok(code < 0xc1 || code === 0xff);
});

test('each line fits the two rows of the screen that BASIC reads', () => {
  for (const program of PROGRAMS) {
    for (const line of allLines(program).flatMap((text) => text.split('{return}'))) {
      assert.ok(line.replace(KEY, ' ').length < 80, `${program.name}: ${line}`);
    }
  }
});

test('each program has a name of its own, numbered lines and a line to type', () => {
  assert.equal(new Set(PROGRAMS.map(({ name }) => name)).size, PROGRAMS.length);
  for (const { name, lines = [], typed } of PROGRAMS) {
    for (const line of lines) assert.match(line, /^\d/, name);
    assert.ok(typed.length > 0, name);
  }
});

test('only a program with the disk loads from the drive', () => {
  for (const program of PROGRAMS) {
    const text = allLines(program).filter((line) => !line.includes('"",8')).join('\n');
    assert.equal(/",8|,8,/.test(text), program.disk === true, program.name);
  }
});

test('a program on tape saves in its saved lines, reads in its typed ones, and lists lines of one row each', () => {
  const swapped = PROGRAMS.filter(({ saved }) => saved);
  assert.ok(swapped.length > 0);
  for (const { name, lines, saved, typed, atMultiples, disk } of swapped) {
    assert.equal(disk, undefined, name);
    for (const line of saved) assert.match(line, /^SAVE "[A-Z]+"(?:,1(?:,[0-3])?)?$/, name);
    assert.match(typed[0], /^LOAD\b/, name);
    assert.equal(typed.filter((line) => line === 'LIST').length, 1, name);
    for (const line of typed) assert.doesNotMatch(line, /SAVE/, name);
    assert.deepEqual(atMultiples, [`LOAD ${/"[A-Z]+"/.exec(saved[0])[0]}`, 'LIST'], name);
    for (const line of lines) assert.ok(line.length < 40, `${name}: ${line}`);
  }
});
