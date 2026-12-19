// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests tools/roms-release.mjs: the format of SHA256SUMS and the folder a release's files are collected in, and
// that roms/NOTICE.md, which a release attaches beside LICENSE.txt, links no file by a relative path.

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { checksums, RELEASE_FILES, RELEASE_OUT, writeRelease } from './roms-release.mjs';

test('checksums lists each file as sha256sum does, sorted by name', () => {
  assert.equal(
    checksums([['b.rom', Buffer.from('abc')], ['a.rom', new Uint8Array(0)]]),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855  a.rom\n' +
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  b.rom\n',
  );
});

test('writeRelease writes the six files and SHA256SUMS, and nothing else stays', () => {
  const root = mkdtempSync(join(tmpdir(), 'roms-release-'));
  try {
    for (const [, path] of RELEASE_FILES) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), `bytes of ${path}`);
    }
    mkdirSync(join(root, RELEASE_OUT), { recursive: true });
    writeFileSync(join(root, RELEASE_OUT, 'stale.rom'), 'stale');
    const text = writeRelease(root);
    assert.deepEqual(
      readdirSync(join(root, RELEASE_OUT)).sort(),
      ['LICENSE.txt', 'NOTICE.md', 'SHA256SUMS', 'basic.rom', 'chargen.rom', 'dos1541.rom', 'kernal.rom'],
    );
    assert.equal(readFileSync(join(root, RELEASE_OUT, 'SHA256SUMS'), 'utf8'), text);
    assert.equal(text.split('\n').length, 7);
    for (const [name, path] of RELEASE_FILES) {
      const hash = createHash('sha256').update(`bytes of ${path}`).digest('hex');
      assert.ok(text.includes(`${hash}  ${name}\n`), name);
      assert.equal(readFileSync(join(root, RELEASE_OUT, name), 'utf8'), `bytes of ${path}`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('writeRelease names a missing file and the command that builds it', () => {
  const root = mkdtempSync(join(tmpdir(), 'roms-release-'));
  try {
    assert.throws(() => writeRelease(root), /artifacts\/roms\/kernal\.rom is missing: run node tools\/roms-build\.mjs first/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('NOTICE.md names its licence without a link that leaves the release', () => {
  const notice = readFileSync(new URL('../roms/NOTICE.md', import.meta.url), 'utf8');
  const targets = [...notice.matchAll(/\]\(\s*<?([^)\s>]+)|^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm)].map(
    (match) => match[1] ?? match[2],
  );
  const relative = targets.filter((target) => !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('#'));
  assert.deepEqual(relative, [], 'NOTICE.md links a file outside the release');
  assert.ok(
    notice.includes('Copyright © NCode Group, under the MIT License'),
    'NOTICE.md names its copyright and its licence',
  );
  assert.ok(notice.includes('`LICENSE.txt`'), 'NOTICE.md names LICENSE.txt');
});
