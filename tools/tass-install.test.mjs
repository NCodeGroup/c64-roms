// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/tass-install.mjs with stand-ins for 64tass, apt-get, the download and make, so no test needs 64tass,
// a network or a privilege: what it runs on each platform, and that it installs nothing unless --install asks.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { TASS, tassCachePath } from './roms-build.mjs';
import {
  aptCommands, aptOffers, buildFromSource, download, installBinary, main, readyTass, systemTar,
} from './tass-install.mjs';

// A temporary folder of this run's own, where tmpdir() leads from here on, in tools/tass-install.mjs too: another
// run on the same machine has its work folders elsewhere. tmpdir() reads TMPDIR, or TEMP and TMP on Windows.
const shared = tmpdir();
const temp = mkdtempSync(join(shared, 'c64-roms-tass-'));
for (const name of ['TMPDIR', 'TEMP', 'TMP']) {
  process.env[name] = temp;
}
after(() => rmSync(temp, { recursive: true, force: true }));

// The work folders of buildFromSource, of installBinary and of these tests that are in the temporary folder now.
const leftovers = () => readdirSync(tmpdir()).filter((name) => name.startsWith('tass-install-'));

test('leftovers leaves out the work folders of another run', () => {
  const before = leftovers();
  const other = mkdtempSync(join(shared, 'tass-install-'));
  try {
    assert.equal(tmpdir(), temp);
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(other, { recursive: true, force: true });
  }
});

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
    binary: async (dest) => {
      calls.push(`binary ${dest}`);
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

test('--install installs the Windows build on Windows, with no apt-get and no build', async () => {
  const m = machine({ platform: 'win32' });
  const dest = tassCachePath(m.env);
  assert.equal(await main(['--install'], m), 0);
  assert.deepEqual(m.calls, [`binary ${dest}`]);
  assert.equal(m.lines[0], `Installing 64tass ${TASS.version} from ${TASS.windows} into ${dest}`);
  assert.equal(m.lines.at(-1), `64tass ${TASS.version}: ${dest}`);
});

test('--install refuses another system, --from-source on Windows, TASS64 and a bad command line', async () => {
  await assert.rejects(main(['--install'], machine({ platform: 'freebsd' })),
    /Linux, macOS and Windows only: get 64tass \d+\.\d+\.\d+ from https:\/\/sourceforge\.net\/projects\/tass64\//);
  const windows = machine({ platform: 'win32' });
  await assert.rejects(main(['--install', '--from-source'], windows),
    /--from-source builds 64tass on Linux and macOS only: get 64tass/);
  assert.deepEqual(windows.calls, []);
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
    const before = leftovers();
    await assert.rejects(buildFromSource(dest, { has: () => true, fetchFile: async () => Buffer.from('not a zip'),
      run: (args) => ran.push(args) }), /has the SHA-256 [0-9a-f]{64}, not [0-9a-f]{64}: nothing was built/);
    assert.deepEqual(ran, []);
    assert.equal(existsSync(dest), false);
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(join(dest, '..'), { recursive: true, force: true });
  }
});

// Stand-ins for the download, unzip and make: unzip makes the source folder, and make writes the 64tass there unless
// `nothing`. `options.sha256` is the hash of the bytes the stand-in download gives.
function sourceBuild({ nothing = false } = {}) {
  const bytes = Buffer.from('a source release');
  const ran = [];
  const run = (args) => {
    ran.push(args[0]);
    if (args[0] === 'unzip') {
      mkdirSync(join(args[4], `64tass-${TASS.version}-src`));
    } else if (!nothing) {
      writeFileSync(join(args[2], '64tass'), 'the built 64tass');
    }
  };
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { ran, options: { has: () => true, fetchFile: async () => bytes, run, sha256 } };
}

test('buildFromSource copies the 64tass make built to dest and removes its work folder', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  const dest = join(dir, 'cache', '64tass');
  const before = leftovers();
  try {
    const { ran, options } = sourceBuild();
    await buildFromSource(dest, options);
    assert.deepEqual(ran, ['unzip', 'make']);
    assert.equal(readFileSync(dest, 'utf8'), 'the built 64tass');
    if (process.platform !== 'win32') {
      assert.ok(statSync(dest).mode & 0o100, 'dest is executable');
    }
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildFromSource leaves nothing at dest when make wrote no 64tass or the download fails', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  const dest = join(dir, 'cache', '64tass');
  const before = leftovers();
  try {
    await assert.rejects(buildFromSource(dest, sourceBuild({ nothing: true }).options), /make wrote no .*64tass/);
    const failing = { has: () => true, run: () => {}, fetchFile: async () => { throw new Error('no network'); } };
    await assert.rejects(buildFromSource(dest, failing), /no network/);
    assert.equal(existsSync(dest), false);
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Stand-ins for fetch and for the wait between two tries: fetch gives each of `answers` in turn, an error by throwing
// it, and `waited` and `lines` record the waits and what download says.
function server(...answers) {
  const signals = [];
  const waited = [];
  const lines = [];
  const fetchUrl = async (_url, options) => {
    signals.push(options.signal);
    const answer = answers[signals.length - 1];
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  };
  const options = { fetchUrl, pause: async (ms) => waited.push(ms), log: (line) => lines.push(line) };
  return { signals, waited, lines, options };
}

const ZIP = 'https://example.test/a.zip';
const OK = { ok: true, arrayBuffer: async () => new TextEncoder().encode('abc').buffer };
const failed = (status) => ({ ok: false, status });
// What fetch throws for a host it can't reach: the reason is in the cause.
const unreachable = () => new TypeError('fetch failed', { cause: new Error('connect ETIMEDOUT 192.0.2.1:443') });

test('download gives the bytes from one try', async () => {
  const s = server(OK);
  assert.equal((await download(ZIP, s.options)).toString(), 'abc');
  assert.ok(s.signals.length === 1 && s.signals[0] instanceof AbortSignal);
  assert.deepEqual([s.waited, s.lines], [[], []]);
});

test('download tries again after a failure that can pass, and says why', async () => {
  const cut = { ok: true, arrayBuffer: async () => { throw new TypeError('terminated'); } };
  const failures = [
    [unreachable(), /a\.zip didn't download: fetch failed: connect ETIMEDOUT 192\.0\.2\.1:443\. That was try 1 of 3/],
    [cut, /a\.zip didn't download: terminated\. That was try 1 of 3/],
    [new DOMException('timed out', 'TimeoutError'), /a\.zip didn't finish within 120 seconds\. That was try 1 of 3/],
    [failed(408), /a\.zip answered 408\. That was try 1 of 3/],
    [failed(429), /a\.zip answered 429\. That was try 1 of 3/],
    [failed(503), /a\.zip answered 503\. That was try 1 of 3: the next comes in 5 seconds\./],
  ];
  for (const [failure, line] of failures) {
    const s = server(failure, OK);
    assert.equal((await download(ZIP, s.options)).toString(), 'abc');
    assert.deepEqual([s.signals.length, s.waited, s.lines.length], [2, [5000], 1]);
    assert.match(s.lines[0], line);
  }
});

test('download gives up after its third try, naming the URL, the reason and the manual step', async () => {
  const refused = new AggregateError([new Error('connect ECONNREFUSED 192.0.2.1:443')]);
  refused.code = 'ECONNREFUSED';
  const s = server(failed(503), unreachable(), new TypeError('fetch failed', { cause: refused }), OK);
  await assert.rejects(download(ZIP, s.options),
    /a\.zip didn't download: fetch failed: ECONNREFUSED\. That was try 3 of 3: run this again later, or get 64tass/);
  assert.deepEqual([s.signals.length, s.waited, s.lines.length], [3, [5000, 15000], 2]);
});

test('download tries a final status, such as 404, once', async () => {
  const s = server(failed(404), OK);
  await assert.rejects(download(ZIP, s.options),
    /^Error: https:\/\/example\.test\/a\.zip answered 404\. Another try can't help: get 64tass .+ its path\.$/);
  assert.deepEqual([s.signals.length, s.waited, s.lines], [1, [], []]);
});

test('systemTar names the tar.exe in Windows\' System32 folder', () => {
  assert.equal(systemTar({ SystemRoot: 'D:\\Windows' }), 'D:\\Windows\\System32\\tar.exe');
  assert.equal(systemTar({}), 'C:\\Windows\\System32\\tar.exe');
});

// Stand-ins for the Windows build's download and for Windows' tar: tar makes the release's folder in the folder -C
// names and writes 64tass.exe there unless `nothing`. `options.tar` is an empty file in `dir` that stands in for
// tar.exe, and `options.sha256` is the hash of the bytes the stand-in download gives.
function binaryInstall(dir, { nothing = false } = {}) {
  const bytes = Buffer.from('a Windows build');
  const tar = join(dir, 'tar.exe');
  writeFileSync(tar, '');
  const ran = [];
  const run = (args) => {
    ran.push(args);
    const folder = join(args[4], `64tass-${TASS.version}`);
    mkdirSync(folder);
    if (!nothing) {
      writeFileSync(join(folder, '64tass.exe'), 'the Windows 64tass');
    }
  };
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return { ran, options: { fetchFile: async () => bytes, run, sha256, tar } };
}

test('installBinary extracts 64tass.exe with tar to dest and removes its work folder', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  const dest = join(dir, 'cache', '64tass.exe');
  const before = leftovers();
  try {
    const { ran, options } = binaryInstall(dir);
    await installBinary(dest, options);
    assert.equal(ran.length, 1);
    const [tar, extract, zip, into, folder, member] = ran[0];
    assert.deepEqual([tar, extract, into, member], [options.tar, '-xf', '-C', `64tass-${TASS.version}/64tass.exe`]);
    assert.equal(zip, join(folder, 'windows.zip'));
    assert.equal(readFileSync(dest, 'utf8'), 'the Windows 64tass');
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('installBinary leaves nothing at dest on another SHA-256, an empty extract or a failed download', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  const dest = join(dir, 'cache', '64tass.exe');
  const before = leftovers();
  try {
    const other = binaryInstall(dir);
    await assert.rejects(installBinary(dest, { ...other.options, fetchFile: async () => Buffer.from('not a zip') }),
      /has the SHA-256 [0-9a-f]{64}, not [0-9a-f]{64}: nothing was installed/);
    assert.deepEqual(other.ran, []);
    await assert.rejects(installBinary(dest, binaryInstall(dir, { nothing: true }).options),
      /tar extracted no .*64tass\.exe/);
    const failing = { ...binaryInstall(dir).options, fetchFile: async () => { throw new Error('no network'); } };
    await assert.rejects(installBinary(dest, failing), /no network/);
    assert.equal(existsSync(dest), false);
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('installBinary names a missing tar and downloads nothing', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  try {
    let fetched = false;
    const fetchFile = async () => {
      fetched = true;
      return Buffer.from('');
    };
    const options = { ...binaryInstall(dir).options, tar: join(dir, 'no-tar.exe'), fetchFile };
    await assert.rejects(installBinary(join(dir, '64tass.exe'), options),
      /needs .*no-tar\.exe, which Windows 10 and later ship: get 64tass/);
    assert.equal(fetched, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// On Windows, the real tar.exe extracts only 64tass.exe from a zip it made, so the arguments installBinary gives it
// are the ones bsdtar takes; elsewhere there is no Windows tar to run.
test('installBinary extracts with Windows\' own tar', { skip: process.platform !== 'win32' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tass-install-test-'));
  try {
    const release = join(dir, 'release');
    mkdirSync(join(release, `64tass-${TASS.version}`), { recursive: true });
    writeFileSync(join(release, `64tass-${TASS.version}`, '64tass.exe'), 'the Windows 64tass');
    writeFileSync(join(release, `64tass-${TASS.version}`, 'README'), 'not extracted');
    const zip = join(dir, 'made.zip');
    execFileSync(systemTar(), ['-a', '-cf', zip, '-C', release, `64tass-${TASS.version}`]);
    const bytes = readFileSync(zip);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const dest = join(dir, 'cache', '64tass.exe');
    const extracted = [];
    const run = (args) => {
      execFileSync(args[0], args.slice(1));
      extracted.push(...readdirSync(join(args[4], `64tass-${TASS.version}`)));
    };
    await installBinary(dest, { fetchFile: async () => bytes, run, sha256 });
    assert.deepEqual(extracted, ['64tass.exe']);
    assert.equal(readFileSync(dest, 'utf8'), 'the Windows 64tass');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
