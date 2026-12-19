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
// builds it with cc, make and unzip into the user's own cache folder, where tools/roms-build.mjs looks first, so that
// path needs no privilege. On Windows, or without those tools, it fails and names the manual step.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkTass, findTass, TASS, tassCachePath } from './roms-build.mjs';

const MANUAL = `get 64tass ${TASS.version} from https://sourceforge.net/projects/tass64/files/ and put it on PATH or ` +
  'set TASS64 to its path';
const USAGE = 'Usage: node tools/tass-install.mjs [--install [--from-source]]';

// Whether a file named `name` is in a folder on PATH.
export function onPath(name, env = process.env) {
  return (env.PATH ?? env.Path ?? '').split(delimiter).filter(Boolean)
    .some((dir) => existsSync(join(dir, name)) && statSync(join(dir, name)).isFile());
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

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  return Buffer.from(await response.arrayBuffer());
}

// Builds the source release into the file `dest`: downloads it, checks its SHA-256, unzips it and runs make.
export async function buildFromSource(dest, { env = process.env, has = onPath, fetchFile = download, run } = {}) {
  for (const tool of ['cc', 'make', 'unzip']) {
    if (!has(tool, env)) {
      throw new Error(`Building 64tass ${TASS.version} needs ${tool} on PATH: install it, or ${MANUAL}.`);
    }
  }
  const work = mkdtempSync(join(tmpdir(), 'tass-install-'));
  try {
    const bytes = await fetchFile(TASS.source);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (sha256 !== TASS.sha256) {
      throw new Error(`${TASS.source} has the SHA-256 ${sha256}, not ${TASS.sha256}: nothing was built.`);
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

const defaults = () => ({
  env: process.env,
  platform: process.platform,
  root: process.getuid?.() === 0,
  has: onPath,
  find: findTass,
  check: checkTass,
  run: (args) => execFileSync(args[0], args.slice(1), { stdio: 'inherit' }),
  read: (args) => execFileSync(args[0], args.slice(1), { encoding: 'utf8' }),
  build: buildFromSource,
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

// Installs Ubuntu's package of the pinned version with apt-get, and throws unless that 64tass is ready afterwards;
// returns false, having installed nothing, when the archive offers no package of that version.
function installPackage(d) {
  const { update, install } = aptCommands(d.root);
  d.log(`Running ${update.join(' ')}`);
  d.run(update);
  if (!aptOffers(d.read(['apt-cache', 'madison', '64tass']))) {
    return false;
  }
  d.log(`Running ${install.join(' ')}`);
  d.run(install);
  finish(d);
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
  if (!fromSource && d.platform === 'linux' && d.has('apt-get', d.env) && (d.root || d.has('sudo', d.env))) {
    try {
      if (installPackage(d)) {
        return 0;
      }
    } catch (error) {
      d.log(`Ubuntu's package didn't install (${error.message}); building the source release instead.`);
    }
  }
  if (d.platform !== 'linux' && d.platform !== 'darwin') {
    throw new Error(`--install installs 64tass on Linux and macOS only: ${MANUAL}.`);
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
