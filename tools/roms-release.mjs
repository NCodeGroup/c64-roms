// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Collects the files a release attaches into artifacts/release/: the four built ROMs, roms/NOTICE.md and LICENSE.txt,
// and SHA256SUMS, which lists the SHA-256 of each of the six in the format `sha256sum` writes and `sha256sum -c`
// reads: 64 lower-case hexadecimal digits, two spaces and the file's name, one line per file, sorted by name.
//
// Usage: node tools/roms-release.mjs    after node tools/roms-build.mjs

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const RELEASE_OUT = 'artifacts/release';
export const CHECKSUMS = 'SHA256SUMS';

/** Each file of a release as [its name in the release, its path from the repository's root]. */
export const RELEASE_FILES = [
  ['kernal.rom', 'artifacts/roms/kernal.rom'],
  ['basic.rom', 'artifacts/roms/basic.rom'],
  ['chargen.rom', 'artifacts/roms/chargen.rom'],
  ['dos1541.rom', 'artifacts/roms/dos1541.rom'],
  ['NOTICE.md', 'roms/NOTICE.md'],
  ['LICENSE.txt', 'LICENSE.txt'],
];

/** The text of SHA256SUMS for `files`, [[name, bytes]]: a line per file, sorted by name. */
export function checksums(files) {
  return [...files]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, bytes]) => `${createHash('sha256').update(bytes).digest('hex')}  ${name}\n`)
    .join('');
}

/** Writes artifacts/release/ under `root` anew, with the six files and SHA256SUMS, and returns SHA256SUMS's text. */
export function writeRelease(root) {
  const files = RELEASE_FILES.map(([name, path]) => {
    try {
      return [name, readFileSync(join(root, path))];
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      throw new Error(`${path} is missing: run node tools/roms-build.mjs first`);
    }
  });
  const out = join(root, RELEASE_OUT);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [name, bytes] of files) writeFileSync(join(out, name), bytes);
  const text = checksums(files);
  writeFileSync(join(out, CHECKSUMS), text);
  return text;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(writeRelease(join(import.meta.dirname, '..')));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
