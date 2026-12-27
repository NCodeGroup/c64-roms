// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the programs that tools/roms-compare.mjs types to ADR-1027, by which none reads a ROM, and to what a C64 takes.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DISK, KEYS, PROGRAMS } from './roms-compare-programs.mjs';

// What reads memory, runs machine code or moves BASIC's own pointers, with which LIST or READ would read a ROM.
const FORBIDDEN = /PEEK|POKE|SYS|USR|WAIT/;

const KEY = /\{([^}]*)\}/g;
const listings = DISK.files.map(([name, listing]) => [name, listing.split('\n')]);

test('no program reads a ROM, by PEEK or another way', () => {
  for (const { name, lines = [], typed } of PROGRAMS) {
    for (const line of [...lines, ...typed]) assert.doesNotMatch(line.replace(KEY, ''), FORBIDDEN, name);
  }
  for (const [name, lines] of listings) {
    for (const line of lines) assert.doesNotMatch(line.toUpperCase(), FORBIDDEN, name);
  }
});

test('every key in braces is one that can be typed, and none is a shifted letter of an abbreviated keyword', () => {
  for (const { name, lines = [], typed } of PROGRAMS) {
    for (const line of [...lines, ...typed]) {
      for (const [, key] of line.matchAll(KEY)) assert.ok(Object.hasOwn(KEYS, key), `${name}: {${key}}`);
      assert.match(line.replace(KEY, ''), /^[ -Z\^]*$/, name);
    }
  }
  for (const code of Object.values(KEYS)) assert.ok(code < 0xc1 || code === 0xff);
});

test('each line fits the two rows of the screen that BASIC reads', () => {
  for (const { name, lines = [], typed } of PROGRAMS) {
    for (const line of [...lines, ...typed.flatMap((text) => text.split('{return}'))]) {
      assert.ok(line.replace(KEY, ' ').length < 80, `${name}: ${line}`);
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
  for (const { name, lines = [], typed, disk } of PROGRAMS) {
    const text = [...lines, ...typed].filter((line) => !line.includes('"",8')).join('\n');
    assert.equal(/",8|,8,/.test(text), disk === true, name);
  }
});
