// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests, on the files' text, that every place that builds the ROMs installs 64tass, the one outside build tool
// (ADR-1001): CI's build-and-test job, the build job of release-roms.yml and the Copilot cloud agent's setup steps
// run the same step on their Ubuntu runner, and the dev container's image installs it from the same archive as it
// is built, so ./build/build.ps1 runs in each without a step by hand.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const count = (text, part) => text.split(part).length - 1;

// The step as ci.yml writes it.
const step = [
  '      - name: Install 64tass',
  '        run: |',
  '          sudo apt-get update -qq',
  '          sudo apt-get install -y -qq 64tass',
  '          64tass --version',
];

test('CI and the release build install 64tass with the same step', () => {
  for (const path of ['.github/workflows/ci.yml', '.github/workflows/release-roms.yml']) {
    const workflow = read(path);
    assert.ok(workflow.includes(`\n${step.join('\n')}\n`), path);
    assert.equal(count(workflow, '- name: Install 64tass'), 1, path);
  }
});

test('the Copilot setup steps install 64tass with that step, in the shell they name', () => {
  const workflow = read('.github/workflows/copilot-setup-steps.yml');
  const named = [step[0], '        shell: bash', ...step.slice(1)];
  assert.ok(workflow.includes(`\n${named.join('\n')}\n`));
  assert.equal(count(workflow, '- name: Install 64tass'), 1);
});

test('the dev container image installs 64tass after its pinned base image', () => {
  const dockerfile = read('.devcontainer/Dockerfile');
  const run = [
    'RUN apt-get update \\',
    '    && export DEBIAN_FRONTEND=noninteractive \\',
    '    && apt-get install -y --no-install-recommends 64tass \\',
    '    && 64tass --version \\',
    '    && rm -rf /var/lib/apt/lists/*',
  ];
  assert.equal(count(dockerfile, '\nFROM '), 1);
  assert.match(dockerfile, /^FROM mcr\.microsoft\.com\/devcontainers\/base:noble@sha256:[0-9a-f]{64}$/m);
  assert.ok(dockerfile.endsWith(`\n${run.join('\n')}\n`));
});
