// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/tass-install.mjs with stand-ins for 64tass, apt-get, the download and make, so no test needs 64tass,
// a network or a privilege: what it runs on each platform, and that it installs nothing unless --install asks.

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { TASS, tassCachePath } from './roms-build.mjs';
import { aptCommands, aptOffers, buildFromSource, main, readyTass } from './tass-install.mjs';

const madison = (version) =>
  ` 64tass | ${version} | http://archive.ubuntu.com/ubuntu resolute/universe amd64 Packages\n`;

// A machine where 64tass is missing until something installs it; `calls` records every command run.
function machine(overrides = {}) {
  const calls = [];
  const lines = [];
  let installed = null;
  const state = {
    calls,
    lines,
    env: { XDG_CACHE_HOME: '/cache' },
    platform: 'linux',
    root: false,
    has: (name) => ['apt-get', 'sudo', 'cc', 'make', 'unzip'].includes(name),
    find: () => {
      if (!installed) {
        throw new Error(`64tass ${TASS.version} is needed: node tools/tass-install.mjs --install installs it.`);
      }
      return installed;
    },
    check: () => TASS.version,
    run: (args) => {
      calls.push(args.join(' '));
      if (args.includes(`64tass=${TASS.ubuntu}`)) {
        installed = '/usr/bin/64tass';
      }
    },
    read: (args) => {
      calls.push(args.join(' '));
      return madison(TASS.ubuntu);
    },
    build: async (dest) => {
      calls.push(`build ${dest}`);
      installed = dest;
    },
    log: (line) => lines.push(line),
    ...overrides,
  };
  return state;
}

test('aptCommands installs the pinned package, through sudo unless it runs as root', () => {
  const user = aptCommands(false);
  assert.deepEqual(user.update, ['sudo', 'apt-get', 'update', '-qq']);
  assert.equal(user.install[0], 'sudo');
  assert.equal(user.install.at(-1), `64tass=${TASS.ubuntu}`);
  assert.ok(user.install.includes('--allow-downgrades'));
  assert.equal(aptCommands(true).install[0], 'env');
});

test('aptOffers reads apt-cache madison', () => {
  assert.ok(aptOffers(madison(TASS.ubuntu)));
  assert.ok(!aptOffers(madison('1.59.3120-1')));
  assert.ok(!aptOffers(''));
});

test('readyTass gives null and the reason when the check fails', () => {
  const why = [];
  const tass = readyTass({ find: () => '/usr/bin/64tass', check: () => { throw new Error('another version'); },
    note: (message) => why.push(message) });
  assert.equal(tass, null);
  assert.deepEqual(why, ['another version']);
});

test('without --install it names the command and installs nothing', async () => {
  const m = machine();
  assert.equal(await main([], m), 1);
  assert.deepEqual(m.calls, []);
  assert.match(m.lines.join('\n'), /node tools\/tass-install\.mjs --install installs it/);
});

test('a ready 64tass needs nothing, even with --install', async () => {
  const m = machine({ find: () => '/usr/bin/64tass' });
  assert.equal(await main(['--install'], m), 0);
  assert.deepEqual(m.calls, []);
  assert.deepEqual(m.lines, [`64tass ${TASS.version}: /usr/bin/64tass`]);
});

test('--install takes the Ubuntu package where apt offers it, through sudo', async () => {
  const m = machine();
  assert.equal(await main(['--install'], m), 0);
  assert.deepEqual(m.calls, [
    'sudo apt-get update -qq',
    'apt-cache madison 64tass',
    "sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends --allow-downgrades " +
      `64tass=${TASS.ubuntu}`,
  ]);
  assert.equal(m.lines.at(-1), `64tass ${TASS.version}: /usr/bin/64tass`);
});

test('--install builds the source release where apt offers another version', async () => {
  const m = machine({ root: true });
  m.read = (args) => {
    m.calls.push(args.join(' '));
    return madison('1.59.3120-1');
  };
  const dest = tassCachePath(m.env);
  assert.equal(await main(['--install'], m), 0);
  assert.deepEqual(m.calls, ['apt-get update -qq', 'apt-cache madison 64tass', `build ${dest}`]);
  assert.equal(m.lines.at(-1), `64tass ${TASS.version}: ${dest}`);
});

test('--install builds the source release when the package install fails', async () => {
  const m = machine();
  m.run = (args) => {
    m.calls.push(args.join(' '));
    throw new Error('sudo: a password is required');
  };
  const dest = tassCachePath(m.env);
  assert.equal(await main(['--install'], m), 0);
  assert.deepEqual(m.calls, ['sudo apt-get update -qq', `build ${dest}`]);
  assert.match(m.lines.join('\n'), /\(sudo: a password is required\); building the source release instead/);
  assert.equal(m.lines.at(-1), `64tass ${TASS.version}: ${dest}`);
});

test('--install builds the source release on macOS and without apt-get', async () => {
  for (const m of [machine({ platform: 'darwin' }), machine({ has: (name) => name !== 'apt-get' })]) {
    assert.equal(await main(['--install'], m), 0);
    assert.deepEqual(m.calls, [`build ${tassCachePath(m.env)}`]);
  }
});

test('--from-source builds even where apt offers the package', async () => {
  const m = machine({ find: () => '/usr/bin/64tass' });
  assert.equal(await main(['--install', '--from-source'], m), 0);
  assert.deepEqual(m.calls, [`build ${tassCachePath(m.env)}`]);
});

test('--install refuses Windows, TASS64 and a bad command line, naming the manual step', async () => {
  await assert.rejects(main(['--install'], machine({ platform: 'win32' })),
    /Linux and macOS only: get 64tass \d+\.\d+\.\d+ from https:\/\/sourceforge\.net\/projects\/tass64\/files\//);
  await assert.rejects(main(['--install'], machine({ env: { TASS64: '/opt/64tass' } })), /unset it, or get 64tass/);
  await assert.rejects(main(['--from-source'], machine()), /Usage: node tools\/tass-install\.mjs/);
  await assert.rejects(main(['--force'], machine()), /Usage: node tools\/tass-install\.mjs/);
});

test('--install fails when the 64tass it installed is still not ready', async () => {
  const m = machine();
  m.check = () => {
    throw new Error('another version');
  };
  await assert.rejects(main(['--install'], m), /still isn't ready after the install: another version/);
  assert.deepEqual(m.calls.filter((call) => call.startsWith('build')), []);
});

test('buildFromSource names a missing build tool and refuses a download with another SHA-256', async () => {
  const dest = join(mkdtempSync(join(tmpdir(), 'tass-install-test-')), '64tass');
  try {
    await assert.rejects(buildFromSource(dest, { has: (name) => name !== 'make', run: () => {} }),
      /needs make on PATH: install it, or get 64tass/);
    const ran = [];
    await assert.rejects(buildFromSource(dest, { has: () => true, fetchFile: async () => Buffer.from('not a zip'),
      run: (args) => ran.push(args) }), /has the SHA-256 [0-9a-f]{64}, not [0-9a-f]{64}: nothing was built/);
    assert.deepEqual(ran, []);
  } finally {
    rmSync(join(dest, '..'), { recursive: true, force: true });
  }
});
