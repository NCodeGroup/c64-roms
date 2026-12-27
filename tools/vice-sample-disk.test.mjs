// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the parts of tools/vice-sample-disk.mjs that need no x64sc: that tools/vice.mjs takes its steps, and that they
// cover each program of the sample disk.

import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { readD64 } from './d64-write.mjs';
import { STEPS, viceCommand } from './vice-sample-disk.mjs';
import { parseArguments } from './vice.mjs';

test('tools/vice.mjs takes the steps, with the disk, on a PAL and an NTSC machine', () => {
  for (const ntsc of [false, true]) {
    const [script, ...argv] = viceCommand('sample.d64', ntsc);
    assert.equal(script, resolve(import.meta.dirname, 'vice.mjs'));
    const options = parseArguments(argv);
    assert.equal(options.ntsc, ntsc);
    assert.equal(options.disk, resolve('sample.d64'));
    assert.equal(options.steps.length, STEPS.length);
  }
});

test('each program on the disk has its row of the directory checked, and is loaded and run', () => {
  const { files } = readD64(sampleDisk());
  files.forEach(({ name, data }, i) => {
    const blocks = String(Math.ceil(data.length / 254)).padEnd(5);
    assert.ok(STEPS.includes(`row ${blocks}${`"${name}"`.padEnd(18)} PRG`), name);
    assert.ok(STEPS.includes(`type LOAD"${i === 0 ? '*' : name}",8`), name);
  });
  assert.equal(STEPS.filter((step) => step === 'type RUN').length, files.length);
});

// `ready` holds before the line is typed too, so on a slow computer it would pass at once.
test('a wait for what a typed line brings comes right after the line', () => {
  STEPS.forEach((step, i) => {
    if (step.startsWith('type ')) assert.match(STEPS[i + 1], /^wait /, step);
  });
});
