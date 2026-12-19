// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/release-publish.mjs, which decides what .github/workflows/release-roms.yml publishes: with a stand-in
// for gh that answers from a table, and once through the command line with a stand-in gh on PATH. The answers have
// the shapes GitHub's REST API documents for each path, and a 404 is what gh prints for one: "gh: Not Found (HTTP
// 404)" on its standard error, with exit code 1.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { findTag, GH_TIMEOUT, publish, releaseFileNames, runGh } from './release-publish.mjs';
import { CHECKSUMS, checksums, RELEASE_FILES } from './roms-release.mjs';

const SCRIPT = fileURLToPath(new URL('release-publish.mjs', import.meta.url));
const REPO = 'owner/roms';
const SHA = '1111111111111111111111111111111111111111';
const OTHER = '2222222222222222222222222222222222222222';
const JOBS = `api --paginate --slurp repos/${REPO}/actions/runs/7/jobs?per_page=100`;
const TAGS = `api --paginate --slurp repos/${REPO}/tags?per_page=100`;
const RELEASES = `api --paginate --slurp repos/${REPO}/releases?per_page=100`;
const RUN = { event: 'workflow_run', runId: '7', headSha: SHA, repo: REPO };

const failed = (message) => Object.assign(new Error('Command failed: gh'), { status: 1, stderr: `gh: ${message}\n` });
const notFound = () => failed('Not Found (HTTP 404)');
const jobs = (conclusion) => [{
  total_count: 2,
  jobs: [{ name: 'Read the release policy', conclusion: 'success' }, { name: 'Tag and publish', conclusion }],
}];
const tagged = (...names) => [names.map((name) => ({ name, commit: { sha: SHA } }))];

// A stand-in for gh: `replies` maps a call's arguments, joined by spaces, to what gh prints or to the error it throws.
function fakeGh(replies) {
  const calls = [];
  const gh = (args) => {
    const key = args.join(' ');
    calls.push(key);
    if (!Object.hasOwn(replies, key)) throw new Error(`the test has no reply for: gh ${key}`);
    if (replies[key] instanceof Error) throw replies[key];
    return JSON.stringify(replies[key]);
  };
  return { gh, calls };
}

// A folder with a release's seven files, and a notes file beside it.
function releaseFolder() {
  const root = mkdtempSync(join(tmpdir(), 'c64-roms-release-'));
  const dir = join(root, 'release');
  mkdirSync(dir);
  const files = RELEASE_FILES.map(([name]) => [name, Buffer.from(`bytes of ${name}`)]);
  for (const [name, bytes] of files) writeFileSync(join(dir, name), bytes);
  writeFileSync(join(dir, CHECKSUMS), checksums(files));
  const notes = join(root, 'release-notes.md');
  writeFileSync(notes, '### Added\n\n- The ROMs.\n');
  return { dir, notes };
}

test('a run whose Tag and publish job failed, was skipped or is missing publishes nothing', () => {
  const none = [{ total_count: 0, jobs: [] }];
  for (const [reply, said] of [[jobs('failure'), 'failure'], [jobs('skipped'), 'skipped'], [none, 'no such job']]) {
    const { gh, calls } = fakeGh({ [JOBS]: reply });
    assert.deepEqual(findTag(RUN, gh), { tag: '', message: `The run tagged nothing (Tag and publish: '${said}').` });
    assert.deepEqual(calls, [JOBS]);
  }
});

test('a run that tagged nothing at its commit publishes nothing', () => {
  const { gh } = fakeGh({
    [JOBS]: jobs('success'),
    [TAGS]: [[{ name: 'v0.1.0', commit: { sha: OTHER } }, { name: 'nightly', commit: { sha: SHA } }]],
  });
  assert.deepEqual(
    findTag(RUN, gh),
    { tag: '', message: `No version tag points at ${SHA}: the run released nothing.` },
  );
});

test('the tag is found on any page of the tags, and a release that is missing or a draft is published', () => {
  const page = Array.from({ length: 100 }, (_, i) => ({ name: `v0.0.${i}`, commit: { sha: OTHER } }));
  for (const release of [notFound(), { tag_name: 'v0.2.0', draft: true }]) {
    const { gh } = fakeGh({
      [JOBS]: jobs('success'),
      [TAGS]: [page, ...tagged('v0.2.0')],
      [`api repos/${REPO}/releases/tags/v0.2.0`]: release,
    });
    assert.deepEqual(findTag(RUN, gh), { tag: 'v0.2.0', message: 'Release v0.2.0' });
  }
});

test('a tag whose release is published is left alone', () => {
  const { gh } = fakeGh({
    [JOBS]: jobs('success'),
    [TAGS]: tagged('v0.2.0'),
    [`api repos/${REPO}/releases/tags/v0.2.0`]: { tag_name: 'v0.2.0', draft: false },
  });
  assert.deepEqual(
    findTag(RUN, gh),
    { tag: '', message: 'The release v0.2.0 is published, and takes no more files.' },
  );
});

test('two version tags at the commit stop the run', () => {
  const { gh } = fakeGh({ [JOBS]: jobs('success'), [TAGS]: tagged('v0.2.0', 'v0.3.0') });
  assert.throws(() => findTag(RUN, gh), /v0\.2\.0 and v0\.3\.0 point at 1{40}/);
});

test('a failure of gh other than a 404 stops the run', () => {
  const failure = failed('Server Error (HTTP 502)');
  const { gh } = fakeGh({
    [JOBS]: jobs('success'),
    [TAGS]: tagged('v0.2.0'),
    [`api repos/${REPO}/releases/tags/v0.2.0`]: failure,
  });
  assert.throws(() => findTag(RUN, gh), (error) => error === failure);
  assert.throws(() => findTag(RUN, fakeGh({ [JOBS]: failure }).gh), (error) => error === failure);
});

test('Run workflow takes a version tag the repository has', () => {
  const dispatch = (inputTag) => ({ event: 'workflow_dispatch', inputTag, repo: REPO });
  for (const bad of ['0.1.0', 'v1.2', 'v1.2.3-rc1', 'v1.2.3\nx', '', undefined]) {
    assert.throws(() => findTag(dispatch(bad), fakeGh({}).gh), /isn't a version tag/);
  }
  assert.throws(
    () => findTag(dispatch('v0.9.0'), fakeGh({ [`api repos/${REPO}/git/ref/tags/v0.9.0`]: notFound() }).gh),
    /The repository has no tag v0\.9\.0\./,
  );
  const ref = `api repos/${REPO}/git/ref/tags/v0.1.0`;
  const compare = `api repos/${REPO}/compare/main...v0.1.0?per_page=1`;
  const { gh, calls } = fakeGh({
    [ref]: { ref: 'refs/tags/v0.1.0' },
    [`api repos/${REPO}`]: { default_branch: 'main' },
    [compare]: { status: 'behind', ahead_by: 0, behind_by: 3, total_commits: 0, commits: [] },
    [`api repos/${REPO}/releases/tags/v0.1.0`]: notFound(),
  });
  assert.deepEqual(findTag(dispatch('v0.1.0'), gh), { tag: 'v0.1.0', message: 'Release v0.1.0' });
  assert.deepEqual(calls, [ref, `api repos/${REPO}`, compare, `api repos/${REPO}/releases/tags/v0.1.0`]);
});

test('Run workflow refuses a tag whose commit is not on the default branch', () => {
  for (const [status, behind] of [['ahead', 0], ['diverged', 5]]) {
    const { gh, calls } = fakeGh({
      [`api repos/${REPO}/git/ref/tags/v0.1.0`]: { ref: 'refs/tags/v0.1.0' },
      [`api repos/${REPO}`]: { default_branch: 'main' },
      [`api repos/${REPO}/compare/main...v0.1.0?per_page=1`]: {
        status, ahead_by: 2, behind_by: behind, total_commits: 2, commits: [{ sha: OTHER }],
      },
    });
    assert.throws(
      () => findTag({ event: 'workflow_dispatch', inputTag: 'v0.1.0', repo: REPO }, gh),
      /^Error: The tag v0\.1\.0 isn't on main: 2 of its commits aren't\.$/,
    );
    assert.equal(calls.length, 3);
  }
});

test('a dry run names its tag also when its release is published, and still checks the tag', () => {
  const dispatch = { event: 'workflow_dispatch', inputTag: 'v0.1.0', dryRun: true, repo: REPO };
  const ref = `api repos/${REPO}/git/ref/tags/v0.1.0`;
  const compare = `api repos/${REPO}/compare/main...v0.1.0?per_page=1`;
  const { gh, calls } = fakeGh({
    [ref]: { ref: 'refs/tags/v0.1.0' },
    [`api repos/${REPO}`]: { default_branch: 'main' },
    [compare]: { status: 'behind', ahead_by: 0, behind_by: 3, total_commits: 0, commits: [] },
    [`api repos/${REPO}/releases/tags/v0.1.0`]: { tag_name: 'v0.1.0', draft: false },
  });
  assert.deepEqual(
    findTag(dispatch, gh),
    { tag: 'v0.1.0', message: 'Dry run of v0.1.0: the run builds and tests it and publishes nothing.' },
  );
  assert.deepEqual(calls, [ref, `api repos/${REPO}`, compare]);
  assert.throws(() => findTag({ ...dispatch, inputTag: 'main' }, fakeGh({}).gh), /'main' isn't a version tag/);
});

test("a release's files are the six of RELEASE_FILES and SHA256SUMS", () => {
  assert.deepEqual(
    releaseFileNames(),
    ['LICENSE.txt', 'NOTICE.md', 'SHA256SUMS', 'basic.rom', 'chargen.rom', 'dos1541.rom', 'kernal.rom'],
  );
});

test('publish deletes the tag\'s drafts, drafts the release with the seven files and publishes it', () => {
  const { dir, notes } = releaseFolder();
  const names = releaseFileNames();
  const create = `release create v0.2.0 ${names.map((name) => join(dir, name)).join(' ')} --repo ${REPO} --draft ` +
    `--verify-tag --title v0.2.0 --notes-file ${notes}`;
  const { gh, calls } = fakeGh({
    [RELEASES]: [
      [{ id: 11, tag_name: 'v0.2.0', draft: true }, { id: 12, tag_name: 'v0.1.0', draft: false }],
      [{ id: 13, tag_name: 'v0.2.0', draft: true }, { id: 14, tag_name: 'v0.3.0', draft: true }],
    ],
    [`api -X DELETE repos/${REPO}/releases/11`]: '',
    [`api -X DELETE repos/${REPO}/releases/13`]: '',
    [create]: '',
    [`release edit v0.2.0 --repo ${REPO} --draft=false`]: '',
  });
  assert.deepEqual(publish({ repo: REPO, tag: 'v0.2.0', dir, notes }, gh), names);
  assert.deepEqual(calls, [
    RELEASES,
    `api -X DELETE repos/${REPO}/releases/11`,
    `api -X DELETE repos/${REPO}/releases/13`,
    create,
    `release edit v0.2.0 --repo ${REPO} --draft=false`,
  ]);
});

test('publish calls gh for nothing when the folder is not a release', () => {
  const none = fakeGh({}).gh;
  const extra = releaseFolder();
  writeFileSync(join(extra.dir, 'other.rom'), 'x');
  assert.throws(
    () => publish({ repo: REPO, tag: 'v0.2.0', ...extra }, none),
    /holds .*other\.rom.*, not LICENSE\.txt, NOTICE\.md, SHA256SUMS/,
  );
  const changed = releaseFolder();
  writeFileSync(join(changed.dir, 'kernal.rom'), 'other bytes');
  assert.throws(
    () => publish({ repo: REPO, tag: 'v0.2.0', ...changed }, none),
    /SHA256SUMS doesn't hold the SHA-256/,
  );
  const empty = releaseFolder();
  writeFileSync(empty.notes, '\n');
  assert.throws(() => publish({ repo: REPO, tag: 'v0.2.0', ...empty }, none), /is empty: the release has no notes/);
  assert.throws(() => publish({ repo: REPO, tag: 'main', ...releaseFolder() }, none), /'main' isn't a version tag/);
});

// The stand-in gh is a Node.js script with a "#!" line, which Windows doesn't run.
const skip = process.platform === 'win32';
test('the command line finds the tag and publishes it through the gh on PATH', { skip }, () => {
  const bin = mkdtempSync(join(tmpdir(), 'c64-roms-gh-'));
  const log = join(bin, 'calls.txt');
  const output = join(bin, 'output.txt');
  const { dir, notes } = releaseFolder();
  writeFileSync(join(bin, 'replies.json'), JSON.stringify({
    [JOBS]: jobs('success'),
    [TAGS]: tagged('v0.2.0'),
    [RELEASES]: [[{ id: 11, tag_name: 'v0.2.0', draft: true }]],
    [`api repos/${REPO}/git/ref/tags/v0.1.0`]: { ref: 'refs/tags/v0.1.0' },
    [`api repos/${REPO}`]: { default_branch: 'main' },
    [`api repos/${REPO}/compare/main...v0.1.0?per_page=1`]: { total_commits: 0 },
  }));
  writeFileSync(join(bin, 'gh'), [
    '#!/usr/bin/env node',
    "const { appendFileSync, readFileSync } = require('node:fs');",
    "const { join } = require('node:path');",
    "const key = process.argv.slice(2).join(' ');",
    "appendFileSync(join(__dirname, 'calls.txt'), `${key}\\n`);",
    "const replies = JSON.parse(readFileSync(join(__dirname, 'replies.json'), 'utf8'));",
    'if (Object.hasOwn(replies, key)) {',
    '  process.stdout.write(JSON.stringify(replies[key]));',
    "} else if (key.startsWith('api repos/')) {",
    "  process.stderr.write('gh: Not Found (HTTP 404)\\n');",
    '  process.exitCode = 1;',
    '}',
    '',
  ].join('\n'));
  chmodSync(join(bin, 'gh'), 0o755);
  const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, REPO, GITHUB_OUTPUT: output };
  const run = (args, more) => spawnSync(
    process.execPath, [SCRIPT, ...args], { env: { ...env, ...more }, encoding: 'utf8' },
  );

  const found = run(['find'], { EVENT: 'workflow_run', RUN_ID: '7', HEAD_SHA: SHA });
  assert.equal(found.status, 0, found.stderr);
  assert.equal(found.stdout, 'Release v0.2.0\n');
  assert.equal(readFileSync(output, 'utf8'), 'tag=v0.2.0\n');

  const published = run(['publish', dir, notes], { TAG: 'v0.2.0' });
  assert.equal(published.status, 0, published.stderr);
  assert.match(published.stdout, /Attached kernal\.rom\n[^]*Published v0\.2\.0\n$/);
  const calls = readFileSync(log, 'utf8').split('\n');
  assert.deepEqual(calls.slice(0, 3), [JOBS, TAGS, `api repos/${REPO}/releases/tags/v0.2.0`]);
  assert.deepEqual(calls.slice(3, 5), [RELEASES, `api -X DELETE repos/${REPO}/releases/11`]);
  assert.match(calls[5], /^release create v0\.2\.0 .*SHA256SUMS .* --draft --verify-tag --title v0\.2\.0 /);
  assert.equal(calls[6], `release edit v0.2.0 --repo ${REPO} --draft=false`);

  const none = join(bin, 'none.txt');
  const refused = run(['find'], { EVENT: 'workflow_dispatch', INPUT_TAG: 'main', GITHUB_OUTPUT: none });
  assert.equal(refused.status, 1);
  assert.equal(refused.stderr, "'main' isn't a version tag.\n");
  assert.equal(existsSync(none), false);

  const dry = join(bin, 'dry.txt');
  const tried = run(['find'], { EVENT: 'workflow_dispatch', INPUT_TAG: 'v0.1.0', DRY_RUN: 'true', GITHUB_OUTPUT: dry });
  assert.equal(tried.status, 0, tried.stderr);
  assert.equal(tried.stdout, 'Dry run of v0.1.0: the run builds and tests it and publishes nothing.\n');
  assert.equal(readFileSync(dry, 'utf8'), 'tag=v0.1.0\n');
  assert.equal(run([]).status, 2);
});

test('a call of gh that takes too long is stopped', { skip }, () => {
  assert.equal(GH_TIMEOUT, 120000);
  const bin = mkdtempSync(join(tmpdir(), 'c64-roms-gh-'));
  writeFileSync(join(bin, 'gh'), '#!/usr/bin/env node\nsetTimeout(() => {}, 60000);\n');
  chmodSync(join(bin, 'gh'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${path}`;
  try {
    assert.throws(() => runGh(['api', 'user'], 500), { code: 'ETIMEDOUT' });
  } finally {
    process.env.PATH = path;
  }
});
