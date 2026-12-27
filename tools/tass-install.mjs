// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Makes the 64tass the ROMs are built with, the version TASS in tools/roms-build.mjs pins, available everywhere the
// build runs: a person's own machine, CI, the release build, the Copilot cloud agent and a Claude Code cloud session.
//
// Usage:
//   node tools/tass-install.mjs                            prints where that 64tass is, or the command that installs it
//   node tools/tass-install.mjs --install                  installs it when it is missing or another version
//   node tools/tass-install.mjs --install --from-source    builds it from its source release, whatever is installed
//
// Without --install it installs nothing and asks for no privilege. --install takes Ubuntu's package of that version
// with apt-get where the archive offers it, as on Ubuntu 26.04, through sudo unless it runs as root. Anywhere else on
// Linux or macOS, and where that install fails, it downloads the source release, checks it against TASS's SHA-256 and
// builds it with cc, make and unzip into the user's own cache folder, which tools/roms-build.mjs looks in after TASS64
// and before PATH, so that path needs no privilege. On Windows it downloads the Windows build, checks it against
// TASS's windowsSha256 and extracts its 64tass.exe with Windows' own tar into that cache folder, which needs no
// privilege either; --from-source builds on Linux and macOS only. A download that fails in a way that can pass, such as
// a network error or a status 503, is tried three times. When a download fails for good, on another system, or without
// the tools it needs, it fails and names the manual step.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, win32 } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { checkTass, findOnPath, findTass, TASS, tassCachePath } from './roms-build.mjs';

const MANUAL = `get 64tass ${TASS.version} from https://sourceforge.net/projects/tass64/files/ and put it on PATH or ` +
  'set TASS64 to its path';
const USAGE = 'Usage: node tools/tass-install.mjs [--install [--from-source]]';

// Whether a file named `name` is in a folder on PATH.
export function onPath(name, env = process.env) {
  return findOnPath([name], env) !== null;
}

// The commands that install Ubuntu's package of the pinned version, as argument lists: through sudo unless `root`.
export function aptCommands(root) {
  const sudo = root ? [] : ['sudo'];
  return {
    update: [...sudo, 'apt-get', 'update', '-qq'],
    install: [...sudo, 'env', 'DEBIAN_FRONTEND=noninteractive', 'apt-get', 'install', '-y', '-qq',
      '--no-install-recommends', '--allow-downgrades', `64tass=${TASS.ubuntu}`],
  };
}

// Whether the output of apt-cache madison 64tass offers Ubuntu's package of the pinned version.
export function aptOffers(text) {
  return text.split('\n').some((line) => line.split('|').map((part) => part.trim())[1] === TASS.ubuntu);
}

// The pinned 64tass's path, or null when it is missing or another version; `note` hears why.
export function readyTass({ env = process.env, find = findTass, check = checkTass, note = () => {} } = {}) {
  try {
    const tass = find(env);
    check(tass);
    return tass;
  } catch (error) {
    note(error.message);
    return null;
  }
}

// How long one try of a download, or a command it runs, may take before it fails instead of blocking the install for
// ever: a stalled transfer, a sudo that waits for a password or a make that hangs.
const DOWNLOAD_MS = 120_000;
const COMMAND_MS = 900_000;

// The waits before the second and the third try of a download. Three tries that all stall take three times DOWNLOAD_MS
// and these waits, which has to stay inside the 10 minutes that each of CI's two jobs that download may take.
const RETRY_WAITS_MS = [5_000, 15_000];

// Whether a failed status can pass by itself, as a busy or failing server's does: any other, such as 404, is final.
const canPass = (status) => status === 408 || status === 429 || status >= 500;

// An error's message and those of its causes: fetch says only "fetch failed", and its cause says why. The cause has a
// code and no message where every address of the host refused.
function reason(error) {
  const parts = [];
  for (let at = error; at; at = at.cause) {
    parts.push(at.message || at.code || String(at));
  }
  return parts.join(': ');
}

// The bytes at `url`, from one try. Its error names the URL and says why, and is `final` when another try can't help.
async function tryDownload(url, fetchUrl) {
  let response;
  try {
    response = await fetchUrl(url, { signal: AbortSignal.timeout(DOWNLOAD_MS) });
    if (response.ok) {
      return Buffer.from(await response.arrayBuffer());
    }
  } catch (error) {
    const why = error.name === 'TimeoutError' ? `didn't finish within ${DOWNLOAD_MS / 1000} seconds.`
      : `didn't download: ${reason(error)}.`;
    throw new Error(`${url} ${why}`, { cause: error });
  }
  throw Object.assign(new Error(`${url} answered ${response.status}.`), { final: !canPass(response.status) });
}

// The bytes at `url`: after a failure that can pass, it waits as `waits` says, in milliseconds, and tries again. The
// error it throws names the manual step.
export async function download(url, {
  fetchUrl = fetch, waits = RETRY_WAITS_MS, pause = sleep, log = console.log,
} = {}) {
  const tries = waits.length + 1;
  for (let at = 1; ; at += 1) {
    try {
      return await tryDownload(url, fetchUrl);
    } catch (error) {
      if (error.final) {
        throw new Error(`${error.message} Another try can't help: ${MANUAL}.`, { cause: error });
      }
      if (at === tries) {
        throw new Error(`${error.message} That was try ${at} of ${tries}: run this again later, or ${MANUAL}.`,
          { cause: error });
      }
      const wait = waits[at - 1];
      log(`${error.message} That was try ${at} of ${tries}: the next comes in ${wait / 1000} seconds.`);
      await pause(wait);
    }
  }
}

// Builds the source release into the file `dest`: downloads it, checks its SHA-256, unzips it and runs make. `sha256`
// is the hash the download must have, TASS's, and only the tests give another.
export async function buildFromSource(dest, {
  env = process.env, has = onPath, fetchFile = download, run, sha256 = TASS.sha256,
} = {}) {
  for (const tool of ['cc', 'make', 'unzip']) {
    if (!has(tool, env)) {
      throw new Error(`Building 64tass ${TASS.version} needs ${tool} on PATH: install it, or ${MANUAL}.`);
    }
  }
  const work = mkdtempSync(join(tmpdir(), 'tass-install-'));
  try {
    const bytes = await fetchFile(TASS.source);
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== sha256) {
      throw new Error(`${TASS.source} has the SHA-256 ${actual}, not ${sha256}: nothing was built.`);
    }
    const zip = join(work, 'source.zip');
    writeFileSync(zip, bytes);
    run(['unzip', '-q', zip, '-d', work]);
    const folder = join(work, `64tass-${TASS.version}-src`);
    run(['make', '-C', folder]);
    const built = join(folder, '64tass');
    if (!existsSync(built)) {
      throw new Error(`make wrote no ${built}: ${MANUAL}.`);
    }
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(built, dest);
    chmodSync(dest, 0o755);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// Windows' own tar, bsdtar, which reads a zip: Windows 10 and later ship it in System32. A tar found on PATH may be
// Git's GNU tar, which reads no zip.
export function systemTar(env = process.env) {
  return win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
}

// Installs the Windows build into the file `dest`: downloads its zip, checks its SHA-256 and extracts its 64tass.exe
// with `tar`. `sha256` is the hash the download must have, TASS's, and `tar` is Windows' own: only the tests give
// others.
export async function installBinary(dest, {
  fetchFile = download, run, sha256 = TASS.windowsSha256, tar = systemTar(),
} = {}) {
  if (!existsSync(tar)) {
    throw new Error(`Installing 64tass ${TASS.version} needs ${tar}, which Windows 10 and later ship: ${MANUAL}.`);
  }
  const work = mkdtempSync(join(tmpdir(), 'tass-install-'));
  try {
    const bytes = await fetchFile(TASS.windows);
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== sha256) {
      throw new Error(`${TASS.windows} has the SHA-256 ${actual}, not ${sha256}: nothing was installed.`);
    }
    const zip = join(work, 'windows.zip');
    writeFileSync(zip, bytes);
    run([tar, '-xf', zip, '-C', work, `64tass-${TASS.version}/64tass.exe`]);
    const extracted = join(work, `64tass-${TASS.version}`, '64tass.exe');
    if (!existsSync(extracted)) {
      throw new Error(`tar extracted no ${extracted}: ${MANUAL}.`);
    }
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(extracted, dest);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const defaults = () => ({
  env: process.env,
  platform: process.platform,
  root: process.getuid?.() === 0,
  has: onPath,
  find: findTass,
  check: checkTass,
  run: (args) => execFileSync(args[0], args.slice(1), { stdio: 'inherit', timeout: COMMAND_MS }),
  read: (args) => execFileSync(args[0], args.slice(1), { encoding: 'utf8', timeout: COMMAND_MS }),
  build: buildFromSource,
  binary: installBinary,
  log: console.log,
});

function finish(d) {
  const why = [];
  const tass = readyTass({ env: d.env, find: d.find, check: d.check, note: (message) => why.push(message) });
  if (!tass) {
    throw new Error(`64tass ${TASS.version} still isn't ready after the install: ${why.join(' ')}`);
  }
  d.log(`64tass ${TASS.version}: ${tass}`);
  return 0;
}

// Installs Ubuntu's package of the pinned version with apt-get: true once the install ran, and false, having
// installed nothing, when the archive offers no package of that version. finish checks the result.
function installPackage(d) {
  const { update, install } = aptCommands(d.root);
  d.log(`Running ${update.join(' ')}`);
  d.run(update);
  if (!aptOffers(d.read(['apt-cache', 'madison', '64tass']))) {
    return false;
  }
  d.log(`Running ${install.join(' ')}`);
  d.run(install);
  return true;
}

// Runs the command line `argv`; returns the exit code. `overrides` replaces the system calls, for the tests.
export async function main(argv, overrides = {}) {
  const d = { ...defaults(), ...overrides };
  const install = argv.includes('--install');
  const fromSource = argv.includes('--from-source');
  if (argv.some((arg) => arg !== '--install' && arg !== '--from-source') || (fromSource && !install)) {
    throw new Error(USAGE);
  }
  const why = [];
  const ready = readyTass({ env: d.env, find: d.find, check: d.check, note: (message) => why.push(message) });
  if (ready && !fromSource) {
    d.log(`64tass ${TASS.version}: ${ready}`);
    return 0;
  }
  if (!install) {
    d.log(why.join(' '));
    return 1;
  }
  if (d.env.TASS64) {
    throw new Error(`TASS64 names the 64tass to use, so --install changes nothing: unset it, or ${MANUAL}.`);
  }
  if (d.platform === 'win32') {
    if (fromSource) {
      throw new Error(`--from-source builds 64tass on Linux and macOS only: ${MANUAL}.`);
    }
    const dest = tassCachePath(d.env);
    d.log(`Installing 64tass ${TASS.version} from ${TASS.windows} into ${dest}`);
    await d.binary(dest, { run: d.run, tar: systemTar(d.env) });
    return finish(d);
  }
  if (!fromSource && d.platform === 'linux' && d.has('apt-get', d.env) && (d.root || d.has('sudo', d.env))) {
    let installed = false;
    try {
      installed = installPackage(d);
    } catch (error) {
      d.log(`Ubuntu's package didn't install (${error.message}); building the source release instead.`);
    }
    if (installed) {
      return finish(d);
    }
  }
  if (d.platform !== 'linux' && d.platform !== 'darwin') {
    throw new Error(`--install installs 64tass on Linux, macOS and Windows only: ${MANUAL}.`);
  }
  const dest = tassCachePath(d.env);
  d.log(`Building 64tass ${TASS.version} from ${TASS.source} into ${dest}`);
  await d.build(dest, { env: d.env, has: d.has, run: d.run });
  return finish(d);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
