// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Marks the tests that need 64tass or the ROMs ./build/build.ps1 builds, so `node --test tools/*.test.mjs` passes on
// a machine without 64tass. tassTest and romTest declare a test as node:test's test does, and skip it, giving the
// reason, when this machine can't give it what it needs; a file whose every test needs one imports the matching
// function aliased as `test`, such as `import { romTest as test } from './test-needs.mjs';`. Top-level code that runs
// 64tass or reads the ROMs runs only when needsTass() or needsRoms() returns false. CI, which installs 64tass and sets
// CI to true, runs every test, so there a test that can't run fails instead.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { findTass, ROMS_OUT, TASS } from './roms-build.mjs';

const ROOT = join(import.meta.dirname, '..');

// The files of artifacts/roms/ the ROM tests read: the four ROMs loadRoms reads and the label files
// tools/c64sim/rig.mjs reads.
export const BUILT_FILES = ['kernal.rom', 'basic.rom', 'chargen.rom', 'dos1541.rom', 'c64.lbl', 'dos1541.lbl'];

// Whether findTass finds a 64tass. A TASS64 that names a missing file counts as one, so its test runs and fails with
// findTass's error instead of being skipped.
function hasTass(env) {
  if (env.TASS64) return true;
  try {
    findTass(env);
    return true;
  } catch {
    return false;
  }
}

// false when a test that runs 64tass can run here: findTass finds one, or CI is true. Else the reason to skip it.
export function needsTass(env = process.env) {
  if (env.CI === 'true' || hasTass(env)) return false;
  return `needs 64tass ${TASS.version}, which findTass finds nowhere: ` +
    'node tools/tass-install.mjs --install installs it';
}

// false when a test that reads the built ROMs can run here: artifacts/roms/ under `root` holds every BUILT_FILES file,
// findTass finds a 64tass that builds them, so a missing one fails the test with the build hint, or CI is true. Else
// the reason to skip it.
export function needsRoms(env = process.env, root = ROOT) {
  if (env.CI === 'true' || BUILT_FILES.every((file) => existsSync(join(root, ROMS_OUT, file))) || hasTass(env)) {
    return false;
  }
  return `needs the ROMs ./build/build.ps1 builds into ${ROMS_OUT}/, and findTass finds no 64tass to build them: ` +
    'node tools/tass-install.mjs --install installs it';
}

// node:test's test(name, [options], fn), skipped with `reason` unless its options skip it already.
function marked(reason, name, options, fn) {
  if (typeof options === 'function') return test(name, { skip: reason }, options);
  return test(name, { ...options, skip: options.skip || reason }, fn);
}

let tassReason;
let romsReason;

// node:test's test, for a test that runs 64tass: skipped with needsTass()'s reason when it gives one.
export function tassTest(name, options, fn) {
  tassReason ??= needsTass();
  return marked(tassReason, name, options, fn);
}

// node:test's test, for a test that reads the built ROMs: skipped with needsRoms()'s reason when it gives one.
export function romTest(name, options, fn) {
  romsReason ??= needsRoms();
  return marked(romsReason, name, options, fn);
}
