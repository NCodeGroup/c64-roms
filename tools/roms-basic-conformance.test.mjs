// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds BASIC to the published descriptions of BASIC V2: runs every case of tools/basic-conformance.mjs on the test
// machine, PAL and NTSC, and asks for a case for each keyword.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { booted, direct, program } from './c64sim/rig.mjs';
import { FAULTS, FUNCTIONS, OPERATORS, STATEMENTS } from './basic-conformance.mjs';
import { KEYWORDS } from './basic-tokenize.mjs';
import { romTest } from './test-needs.mjs';

const GROUPS = { statement: STATEMENTS, function: FUNCTIONS, operator: OPERATORS, fault: FAULTS };

test('every keyword of BASIC V2 has a case, and every case names keywords and an address', () => {
  const cases = Object.values(GROUPS).flat();
  const words = new Set(cases.flatMap(([names]) => names.split(' ')));
  assert.deepEqual(KEYWORDS.filter((word) => !words.has(word)), []);
  assert.deepEqual([...words].filter((word) => !KEYWORDS.includes(word)), []);
  for (const [, source, title, typed] of cases) {
    assert.match(source, /https:\/\/\S+/, title);
    if (Array.isArray(typed)) for (const line of typed) assert.ok(line.length < 80, line);
    else assert.ok(typed.length < 40, typed);
  }
});

for (const ntsc of [false, true]) {
  // One machine for the cases, reset before each, which is faster than a new one. 200,000 cycles are twice what a reset
  // takes to READY.
  let m;
  const fresh = () => {
    if (!m) m = booted({ ntsc });
    m.reset();
    m.run(200000);
    return m;
  };
  for (const [group, cases] of Object.entries(GROUPS)) {
    for (const [, source, title, typed, shown] of cases) {
      romTest(`${ntsc ? 'NTSC' : 'PAL'}: ${group}: ${title}`, () => {
        const run = Array.isArray(typed) ? program : direct;
        assert.deepEqual(run(fresh(), typed), shown, source);
      });
    }
  }
}
