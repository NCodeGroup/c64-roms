// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the rules .github/workflows/release-roms.yml states in its first comment, on the file's text: which job may
// write, which steps get a token, what the jobs with a token run, and that it follows the job of tag-release.yml
// that tools/release-publish.mjs looks for.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { TAG_JOB } from './release-publish.mjs';

const read = (name) => readFileSync(new URL(`../.github/workflows/${name}`, import.meta.url), 'utf8');
const workflow = read('release-roms.yml');
const at = workflow.indexOf('\njobs:\n');
const head = workflow.slice(0, at);
// Each job's text by its name: a job starts at a line of two spaces, its name and a colon.
const jobs = Object.fromEntries(
  workflow.slice(at + '\njobs:\n'.length).split(/^ {2}(?=[a-z]+:\n)/m).filter(Boolean)
    .map((text) => [text.slice(0, text.indexOf(':')), text]),
);
const runs = (job) => [...job.matchAll(/^ +run: (.*)$/gm)].map((match) => match[1]);

test('the workflow has the jobs find, build and publish, and only publish may write', () => {
  assert.deepEqual(Object.keys(jobs), ['find', 'build', 'publish']);
  assert.match(head, /\npermissions:\n {2}contents: read\n\n/);
  assert.doesNotMatch(jobs.build, /permissions:/);
  assert.match(jobs.find, /\n {4}permissions:\n {6}actions: read\n {6}contents: read\n {4}outputs:/);
  assert.match(jobs.publish, /\n {4}permissions:\n {6}contents: write\n {4}steps:/);
  assert.equal(workflow.match(/^ +[a-z-]+: write$/gm).length, 1);
});

test('no step of the build job gets a token, and the others get one only on the step that calls gh', () => {
  assert.doesNotMatch(jobs.build, /github\.token|GH_TOKEN|GITHUB_TOKEN|secrets\./);
  for (const name of ['find', 'publish']) {
    assert.equal(jobs[name].match(/github\.token/g).length, 1, name);
    assert.match(jobs[name], /\n {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}\n/, name);
  }
  assert.doesNotMatch(workflow, /secrets\./);
});

test('the jobs with a token run only tools/release-publish.mjs, from the commit the workflow runs from', () => {
  assert.deepEqual(runs(jobs.find), ['node tools/release-publish.mjs find']);
  assert.deepEqual(
    runs(jobs.publish),
    ['node tools/release-publish.mjs publish artifacts/release artifacts/release-notes.md'],
  );
  assert.doesNotMatch(jobs.find, /\bref:/);
  assert.doesNotMatch(jobs.publish, /\bref:/);
  assert.match(jobs.build, /\n {10}ref: \$\{\{ needs\.find\.outputs\.tag \}\}\n/);
  assert.match(jobs.publish, /\n {4}needs: \[find, build\]\n/);
});

test('every checkout keeps its token out of the clone, and every action is pinned to a commit', () => {
  const uses = [...workflow.matchAll(/^ +- uses: (.*)$/gm)].map((match) => match[1]);
  assert.equal(uses.length, 8);
  for (const action of uses) assert.match(action, /^actions\/[a-z-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  const checkouts = uses.filter((action) => action.startsWith('actions/checkout@')).length;
  assert.equal(checkouts, 3);
  assert.equal(workflow.match(/^ {10}persist-credentials: false$/gm).length, checkouts);
});

test('the build job uploads what the publish job downloads and publishes', () => {
  const paths = ['          name: release', '          path: |', '            artifacts/release/'];
  assert.ok(jobs.build.includes(`\n${paths.join('\n')}\n            artifacts/release-notes.md\n`));
  assert.match(jobs.build, /-Notes \$env:TAG -OutFile artifacts\/release-notes\.md\n/);
  assert.match(jobs.publish, /\n {10}name: release\n {10}path: artifacts\n/);
});

test('the workflow follows the workflow and the job of tag-release.yml that tag a merge', () => {
  const tagRelease = read('tag-release.yml');
  const name = /^name: (.*)$/m.exec(tagRelease)[1];
  assert.ok(head.includes(`\n  workflow_run:\n    workflows: [${name}]\n    types: [completed]\n`), name);
  assert.ok(tagRelease.includes(`\n    name: ${TAG_JOB}\n`), TAG_JOB);
});

test('dry-run builds and tests the tag, skips publish and has a concurrency group of its own', () => {
  const input = [
    '      dry-run:',
    '        description: Build and test the tag, and publish nothing',
    '        required: false',
    '        type: boolean',
    '        default: false',
  ];
  assert.ok(head.includes(`\n${input.join('\n')}\n`));
  assert.ok(head.includes("\n  group: ${{ github.workflow }}${{ inputs.dry-run && '-dry-run' || '' }}\n"));
  assert.match(jobs.find, /\n {10}DRY_RUN: \$\{\{ inputs\.dry-run \}\}\n/);
  assert.match(jobs.publish, /\n {4}needs: \[find, build\]\n {4}if: \$\{\{ !inputs\.dry-run \}\}\n/);
  assert.doesNotMatch(jobs.build, /dry-run/);
  assert.match(head, /\n# Run workflow with dry-run builds and tests a tag and publishes nothing, /);
});

test('no job names an environment, and the first comment says why', () => {
  assert.doesNotMatch(workflow, /^\s*environment:/m);
  assert.match(head, /\n# publish names no environment and waits for no approval\. /);
});
