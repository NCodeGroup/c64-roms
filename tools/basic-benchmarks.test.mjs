// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the published BASIC programs that tools/timings.mjs times: each runs to its end and prints what it should, and
// runListing times a program and refuses one that stops with an error.

import assert from 'node:assert/strict';
import { CREATIVE_COMPUTING, DELAY_LOOP, PCW, runListing } from './basic-benchmarks.mjs';
import { booted } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

test('each PCW benchmark prints S and E, and counts to 1000', () => {
  assert.equal(PCW.length, 8);
  PCW.forEach((listing, index) => {
    const name = `benchmark ${index + 1}`;
    assert.equal(listing.split('1000').length, 2, name);
    assert.deepEqual(runListing(booted(), listing.replace('1000', '3')).rows, ['S', 'E'], name);
  });
});

test("the Creative Computing benchmark prints the accuracy a C64's owner gives for it", () => {
  // 0.00104: https://www.madrigaldesign.it/forum/viewtopic.php?t=139
  const { rows } = runListing(booted(), CREATIVE_COMPUTING);
  assert.equal(rows.length, 2);
  assert.equal(Number(rows[0]).toFixed(5), '0.00104');
});

test('the delay loop prints the clock', () => {
  const { rows } = runListing(booted(), DELAY_LOOP);
  assert.equal(rows.length, 1);
  assert.match(rows[0], /^0000\d\d$/);
});

test('a program is timed from RUN to READY.', () => {
  const time = (passes) => runListing(booted(), `10 for i=1 to ${passes}:next\n`).cycles;
  const [none, some, more] = [1, 1001, 2001].map(time);
  assert.ok(some > none + 900000, `${some} cycles after ${none}`);
  assert.ok(Math.abs(more - some - (some - none)) < 20000, `${none}, ${some}, ${more} cycles`);
});

test('a program that stops with an error throws with the screen', () => {
  assert.throws(() => runListing(booted(), '10 print 1/0\n'), /\?DIVISION BY ZERO/);
});
