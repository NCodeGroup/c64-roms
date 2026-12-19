// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests, on the files' text, that every place that builds the ROMs installs 64tass, the one outside build tool
// (ADR-1001), at the version tools/roms-build.mjs pins: CI's build-and-test job, the build job of release-roms.yml and
// the Copilot cloud agent's setup steps run tools/tass-install.mjs in the same step on their Ubuntu runner, CI builds
// it from its source release in a job of its own and installs its Windows build in another, on a Windows runner, where
// it also runs the installer's tests, and the dev container's image installs Ubuntu's package of it as it is built, so
// ./build/build.ps1 runs in each without a step by hand.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TASS } from './roms-build.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const count = (text, part) => text.split(part).length - 1;

// The text of the job `name` in a workflow: from its heading to the blank line that ends it, or to the end of the file.
const jobOf = (workflow, name) => {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  const end = workflow.indexOf('\n\n', start + 1);
  return workflow.slice(start, end === -1 ? undefined : end + 1);
};

// The step as ci.yml writes it.
const step = [
  '      - name: Install 64tass',
  '        run: node tools/tass-install.mjs --install',
];

test('CI and the release build install 64tass with the same step', () => {
  for (const path of ['.github/workflows/ci.yml', '.github/workflows/release-roms.yml']) {
    const workflow = read(path);
    assert.ok(workflow.includes(`\n${step.join('\n')}\n`), path);
    assert.equal(count(workflow, '- name: Install 64tass'), 1, path);
    assert.doesNotMatch(workflow, /apt-get install/, path);
  }
});

test('the Copilot setup steps install 64tass with that step, in the shell they name', () => {
  const workflow = read('.github/workflows/copilot-setup-steps.yml');
  const named = [step[0], '        shell: bash', step[1]];
  assert.ok(workflow.includes(`\n${named.join('\n')}\n`));
  assert.equal(count(workflow, '- name: Install 64tass'), 1);
  assert.doesNotMatch(workflow, /apt-get install/);
  // Its push and pull_request triggers name each file of the repository the step runs.
  for (const path of ['tools/roms-build.mjs', 'tools/tass-install.mjs']) {
    assert.equal(count(workflow, `\n      - ${path}\n`), 2, path);
  }
});

test('CI builds the pinned 64tass from its source release in a job of its own', () => {
  const workflow = read('.github/workflows/ci.yml');
  assert.equal(count(workflow, '\n  tass-source:\n'), 1);
  const job = jobOf(workflow, 'tass-source');
  const run = [
    '        run: |',
    '          node tools/tass-install.mjs --install --from-source',
    '          node tools/tass-install.mjs',
  ];
  assert.ok(job.includes(`\n${run.join('\n')}\n`));
  assert.match(job, /\n {10}persist-credentials: false\n/);
  assert.doesNotMatch(job, /permissions:|github\.token|secrets\./);
  assert.doesNotMatch(job, /tass-windows|windows-latest/);
});

test('CI installs the Windows build of the pinned 64tass in a job of its own on a Windows runner', () => {
  const workflow = read('.github/workflows/ci.yml');
  assert.equal(count(workflow, '\n  tass-windows:\n'), 1);
  const job = jobOf(workflow, 'tass-windows');
  assert.ok(job.startsWith('\n  tass-windows:\n    name: 64tass on Windows\n    runs-on: windows-latest\n'));
  const run = [
    '        shell: pwsh',
    '        run: |',
    '          node tools/tass-install.mjs --install',
    '          if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    '          node tools/tass-install.mjs',
  ];
  assert.ok(job.includes(`\n${run.join('\n')}\n`));
  assert.match(job, /\n {10}persist-credentials: false\n/);
  assert.doesNotMatch(job, /permissions:|github\.token|secrets\.|--from-source/);
});

test('CI runs the installer\'s tests in its Windows job, after the install', () => {
  const job = jobOf(read('.github/workflows/ci.yml'), 'tass-windows');
  const tests = [
    '      - name: Run the installer\'s tests on Windows',
    '        shell: pwsh',
    '        run: node --test tools/tass-install.test.mjs',
  ];
  assert.ok(job.includes(`\n${tests.join('\n')}\n`));
  assert.ok(job.indexOf('node tools/tass-install.mjs --install') < job.indexOf('node --test'));
});

test('the docs that name a 64tass version name the one TASS pins', () => {
  for (const path of ['README.md', 'CONTRIBUTING.md', 'AGENTS.md']) {
    assert.deepEqual([...new Set(read(path).match(/\b1\.\d+\.\d{4}\b/g))], [TASS.version], path);
  }
});

test('the dev container image installs the pinned 64tass after its pinned base image', () => {
  const dockerfile = read('.devcontainer/Dockerfile');
  const run = [
    'RUN apt-get update \\',
    '    && export DEBIAN_FRONTEND=noninteractive \\',
    `    && apt-get install -y --no-install-recommends 64tass=${TASS.ubuntu} \\`,
    '    && 64tass --version \\',
    '    && rm -rf /var/lib/apt/lists/*',
  ];
  assert.equal(count(dockerfile, '\nFROM '), 1);
  assert.match(dockerfile, /^FROM mcr\.microsoft\.com\/devcontainers\/base:resolute@sha256:[0-9a-f]{64}$/m);
  assert.ok(dockerfile.endsWith(`\n${run.join('\n')}\n`));
});
