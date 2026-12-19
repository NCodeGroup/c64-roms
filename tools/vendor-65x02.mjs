// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Vendors a subset of SingleStepTests' 65x02 tests (https://github.com/SingleStepTests/65x02, MIT) into
// vendor/65x02/: their LICENSE, byte for byte, and 6502.jsonl, the first TESTS_PER_OPCODE tests of the 6502 test file
// of each documented opcode, in opcode order, one test per line as the upstream file holds it, without the comma that
// ends it. tools/c64sim-cpu.test.mjs runs them on Cpu6502, and tools/vendor-65x02.test.mjs pins both files.
//
// Usage: node tools/vendor-65x02.mjs    run by hand from the repository's root; it downloads, so no test runs it

import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { OPCODES } from './c64sim/cpu6502.mjs';

export const COMMIT = '2f6980a2d95757486c7bee24355c360e40e2a224';
export const SOURCE = `https://raw.githubusercontent.com/SingleStepTests/65x02/${COMMIT}`;
export const TESTS_PER_OPCODE = 25;
export const OUT = 'vendor/65x02';

// How much of each opcode's file the download asks for: far more than its first TESTS_PER_OPCODE tests take.
const RANGE_BYTES = 65536;
// How long a download may take before it fails instead of blocking for ever.
const DOWNLOAD_MS = 60_000;

/**
 * The first `count` tests of a 6502 test file's text, which may be cut off after them: its lines 2 to count + 1, each
 * without the comma that ends it. Throws when the text doesn't open with a line holding only `[`, holds fewer than
 * `count` tests, or one of them isn't a whole line of JSON.
 */
export function firstTests(text, count) {
  const lines = text.split('\n');
  if (lines[0] !== '[') throw new Error('the file does not open with a line holding only [');
  const tests = lines.slice(1, count + 1);
  if (tests.length < count) throw new Error(`the file holds fewer than ${count} tests`);
  return tests.map((line, index) => {
    if (!line.endsWith('},')) throw new Error(`test ${index + 1} is not a whole line that ends with },`);
    const test = line.slice(0, -1);
    JSON.parse(test);
    return test;
  });
}

// The bytes at `url`; an error when it answers with a failure or doesn't finish within DOWNLOAD_MS.
async function download(url, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(DOWNLOAD_MS) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  return Buffer.from(await response.arrayBuffer());
}

export async function main() {
  const tests = [];
  for (let opcode = 0; opcode < 0x100; opcode += 1) {
    if (!OPCODES[opcode]) continue;
    const name = opcode.toString(16).padStart(2, '0');
    const bytes = await download(`${SOURCE}/6502/v1/${name}.json`, { Range: `bytes=0-${RANGE_BYTES - 1}` });
    tests.push(...firstTests(new TextDecoder('utf-8', { fatal: true }).decode(bytes), TESTS_PER_OPCODE));
  }
  const license = await download(`${SOURCE}/LICENSE`);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/6502.jsonl`, `${tests.join('\n')}\n`);
  writeFileSync(`${OUT}/LICENSE`, license);
  console.log(`${OUT}/6502.jsonl: ${tests.length} tests`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (code) => { process.exitCode = code; },
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
}
