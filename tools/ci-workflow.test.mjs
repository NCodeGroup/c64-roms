// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests, on the files' text, two parts of .github/workflows/ci.yml's build-and-test job, which the merge gate requires.
// The step that lints every workflow, and the pin it runs: actionlint runs before the build, from the Go module in
// .github/actionlint/, which names it in a tool directive at one exact version that Dependabot moves. The steps that
// play the sample disk on VICE after the tests (ADR-1027), which release-roms.yml, the release's build, doesn't have.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const workflow = read('.github/workflows/ci.yml');
const job = workflow.slice(workflow.indexOf('\n  build-and-test:\n'), workflow.indexOf('\n  markdown:\n'));
const goMod = read('.github/actionlint/go.mod');
const goSum = read('.github/actionlint/go.sum');
const dependabot = read('.github/dependabot.yml');

test('the build-and-test job runs actionlint from the module that pins it', () => {
  assert.ok(job.startsWith('\n  build-and-test:\n'));
  const step = [
    '      - name: Lint the workflows',
    '        working-directory: .github/actionlint',
    '        run: go tool actionlint',
  ];
  assert.ok(job.includes(`\n${step.join('\n')}\n`));
  assert.equal(workflow.split('go tool actionlint').length, 2);
  assert.doesNotMatch(workflow, /\bgo (run|install)\b/);
});

test('the module pins actionlint at one exact version, with its checksums', () => {
  assert.match(goMod, /^module c64-roms\/actionlint$/m);
  assert.match(goMod, /^tool github\.com\/rhysd\/actionlint\/cmd\/actionlint$/m);
  // One require line per module, or, once Go has grouped them, a line of a require block.
  const pins = [...goMod.matchAll(/^(?:require |\t)github\.com\/rhysd\/actionlint (\S+)(?: \/\/ indirect)?$/gm)];
  assert.equal(pins.length, 1);
  const version = pins[0][1];
  assert.match(version, /^v\d+\.\d+\.\d+$/);
  const sums = goSum.split('\n');
  for (const kind of ['', '/go.mod']) {
    assert.equal(sums.filter((line) => line.startsWith(`github.com/rhysd/actionlint ${version}${kind} h1:`)).length, 1);
  }
});

test('Dependabot moves the actionlint pin after the three-day cooldown', () => {
  const entry = [
    '  - package-ecosystem: gomod',
    '    directory: /.github/actionlint',
    '    schedule:',
    '      interval: weekly',
    '    cooldown:',
    '      default-days: 3',
    '    allow:',
    '      - dependency-name: github.com/rhysd/actionlint',
    '        dependency-type: all',
  ];
  assert.ok(dependabot.includes(`\n${entry.join('\n')}\n`));
  assert.equal(dependabot.split('package-ecosystem: gomod').length, 2);
});

test('the job plays the sample disk on VICE after the tests, whatever changed', () => {
  const steps = [
    '      - name: Install VICE',
    '        run: node tools/vice.mjs --install',
    '      - name: Play the sample disk on VICE',
    '        run: node tools/vice-sample-disk.mjs',
  ];
  assert.ok(job.includes(`\n${steps.join('\n')}\n`));
  assert.ok(job.indexOf('./build/test.ps1') < job.indexOf(steps[0]));
  assert.doesNotMatch(job, /continue-on-error|^ +(- )?if:/m);
});

test("the release's build neither installs nor runs VICE", () => {
  assert.doesNotMatch(read('.github/workflows/release-roms.yml'), /tools\/vice|x64sc/);
});

test('the lint runs before the build, in a job whose token only reads', () => {
  assert.ok(job.indexOf('- name: Lint the workflows') < job.indexOf('- name: Install 64tass'));
  assert.match(job, /\n {10}persist-credentials: false\n/);
  assert.doesNotMatch(job, /permissions:|github\.token|secrets\./);
  assert.match(workflow, /\npermissions:\n {2}contents: read\n/);
});
