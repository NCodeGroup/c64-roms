// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the step of .github/workflows/ci.yml that lints every workflow, on the file's text: it runs actionlint at
// one exact version, in the build-and-test job the merge gate requires, before the build.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const job = workflow.slice(workflow.indexOf('\n  build-and-test:\n'), workflow.indexOf('\n  markdown:\n'));
const ACTIONLINT = /^ +run: go run github\.com\/rhysd\/actionlint\/cmd\/actionlint@(\S+)$/gm;

test('the build-and-test job lints the workflows with actionlint at one exact version', () => {
  assert.ok(job.startsWith('\n  build-and-test:\n'));
  assert.equal([...workflow.matchAll(ACTIONLINT)].length, 1);
  const [match] = [...job.matchAll(ACTIONLINT)];
  assert.match(match[1], /^v\d+\.\d+\.\d+$/);
  assert.ok(job.includes(`\n      - name: Lint the workflows\n${match[0]}\n`));
});

test('the lint runs before the build, in a job whose token only reads', () => {
  assert.ok(job.indexOf('- name: Lint the workflows') < job.indexOf('- name: Install 64tass'));
  assert.match(job, /\n {10}persist-credentials: false\n/);
  assert.doesNotMatch(job, /permissions:|github\.token|secrets\./);
  assert.match(workflow, /\npermissions:\n {2}contents: read\n/);
});
