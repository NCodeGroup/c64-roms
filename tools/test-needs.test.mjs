// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/test-needs.mjs: when a test that needs 64tass or the built ROMs runs, and when it is skipped and why.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { tassCachePath } from './roms-build.mjs';
import { BUILT_FILES, needsRoms, needsTass } from './test-needs.mjs';

// Runs `check` with a new folder, which it deletes afterwards.
function inFolder(check) {
  const work = mkdtempSync(join(tmpdir(), 'test-needs-'));
  try {
    check(work);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// A machine where findTass finds no 64tass: an empty cache folder and a PATH with no folder in it.
const noTass = (work) => ({ XDG_CACHE_HOME: join(work, 'empty-cache'), PATH: '' });

// A machine where findTass finds the 64tass tools/tass-install.mjs put in its cache folder.
function withTass(work) {
  const env = { XDG_CACHE_HOME: join(work, 'cache'), PATH: '' };
  mkdirSync(dirname(tassCachePath(env)), { recursive: true });
  writeFileSync(tassCachePath(env), '');
  return env;
}

// A repository root whose artifacts/roms/ holds `files`.
function rootWith(work, files) {
  const roms = join(work, 'repository', 'artifacts', 'roms');
  mkdirSync(roms, { recursive: true });
  for (const file of files) writeFileSync(join(roms, file), '');
  return join(work, 'repository');
}

test('needsTass gives the reason and the install command when findTass finds no 64tass', () => {
  inFolder((work) => {
    assert.match(needsTass(noTass(work)), /^needs 64tass 1\.60\.3243, .*node tools\/tass-install\.mjs --install/);
  });
});

test('needsTass runs the test when findTass finds a 64tass, when TASS64 names one and when CI is true', () => {
  inFolder((work) => {
    assert.equal(needsTass(withTass(work)), false);
    assert.equal(needsTass({ ...noTass(work), TASS64: join(work, 'no', 'such', '64tass') }), false);
    assert.equal(needsTass({ ...noTass(work), CI: 'true' }), false);
  });
});

test('needsRoms runs the test when artifacts/roms/ holds every built file, with or without a 64tass', () => {
  inFolder((work) => {
    const root = rootWith(work, BUILT_FILES);
    assert.equal(needsRoms(noTass(work), root), false);
    assert.equal(needsRoms(withTass(work), root), false);
  });
});

test('needsRoms gives the reason when a built file is missing and findTass finds no 64tass to build it', () => {
  inFolder((work) => {
    const root = rootWith(work, BUILT_FILES.filter((file) => file !== 'dos1541.lbl'));
    assert.match(needsRoms(noTass(work), root), /^needs the ROMs \.\/build\/build\.ps1 builds into artifacts\/roms\//);
  });
});

test('needsRoms runs the test when the ROMs are missing but a 64tass is found, and when CI is true', () => {
  inFolder((work) => {
    const root = rootWith(work, []);
    assert.equal(needsRoms(withTass(work), root), false);
    assert.equal(needsRoms({ ...noTass(work), CI: 'true' }, root), false);
  });
});

test('tassTest and romTest skip each test they declare, with or without options, giving the reason', () => {
  inFolder((work) => {
    // The child file imports a copy of the helper in a repository with no artifacts/roms/: needsRoms looks for the
    // ROMs in the folder above the helper's own, and this checkout may hold the ROMs ./build/build.ps1 built.
    const tools = join(work, 'repository', 'tools');
    mkdirSync(tools, { recursive: true });
    for (const name of ['test-needs.mjs', 'roms-build.mjs']) {
      copyFileSync(join(import.meta.dirname, name), join(tools, name));
    }
    const file = join(tools, 'marked.test.mjs');
    writeFileSync(file, [
      "import { romTest, tassTest } from './test-needs.mjs';",
      "tassTest('without options', () => { throw new Error('ran'); });",
      "tassTest('with options', { timeout: 5000 }, () => { throw new Error('ran'); });",
      "romTest('ROMs without options', () => { throw new Error('ran'); });",
      "romTest('ROMs with options', { timeout: 5000 }, () => { throw new Error('ran'); });",
      '',
    ].join('\n'));
    // The child sees this machine's environment but for what findTass reads, CI and the test runner's own variable.
    const env = Object.fromEntries(Object.entries(process.env)
      .filter(([key]) => !/^(path|tass64|xdg_cache_home|ci|node_test_context)$/i.test(key)));
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], {
      encoding: 'utf8', env: { ...env, ...noTass(work) },
    });
    assert.equal(run.status, 0, `${run.stdout}${run.stderr}`);
    assert.equal(run.stdout.match(/ # SKIP needs 64tass 1\.60\.3243, /g)?.length, 2, run.stdout);
    const roms = / # SKIP needs the ROMs \.\/build\/build\.ps1 builds into artifacts\/roms\/, /g;
    assert.equal(run.stdout.match(roms)?.length, 2, run.stdout);
  });
});

// What shows that a test file runs 64tass or reads the built ROMs: an import of tools/c64sim/rig.mjs, which does
// both, a call of loadRoms, findTass or buildRoms, or a path into artifacts/roms/.
const NEEDS = /from '\.\/c64sim\/rig\.mjs'|\b(?:loadRoms|findTass|buildRoms)\(|artifacts\/roms\/|'artifacts', 'roms'/;

test('each test file that runs 64tass or reads the built ROMs marks its tests with tools/test-needs.mjs', () => {
  const unmarked = readdirSync(import.meta.dirname).filter((name) => name.endsWith('.test.mjs')).filter((name) => {
    const text = readFileSync(join(import.meta.dirname, name), 'utf8');
    return NEEDS.test(text) && !text.includes("from './test-needs.mjs';");
  });
  assert.deepEqual(unmarked, []);
});
