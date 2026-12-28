// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the cycle figures of the ROMs' annexes in docs/designs/own-roms/ to what a test counts on the built ROMs
// ("Verification" in docs/designs/own-roms.md). A test whose name starts with "counted cycles" gives its counts to
// assertCounted with the annex's own words, so a change of the ROMs' code that moves one fails the test until the annex
// says the new count.
//
// Usage: node --test --test-name-pattern "^counted cycles" "tools/roms-*.test.mjs"    after ./build/build.ps1

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const ANNEXES = new URL('../docs/designs/own-roms/', import.meta.url);
const NUMBER = '(\\d{1,3}(?:,\\d{3})+|\\d+)';

// The annexes write a count of five digits or more with a comma.
const shown = (number) => (number < 10000 ? String(number) : number.toLocaleString('en-US'));
const filled = (text, numbers) => text.split('#').reduce((said, part, at) => said + shown(numbers[at - 1]) + part);

/** The numbers `prose` has where `text` has a `#`. Line breaks count as spaces, and `text` must be there once. */
export function figuresIn(prose, text) {
  const pattern = new RegExp(text.split('#').map((part) => RegExp.escape(part)).join(NUMBER), 'g');
  const found = [...prose.replace(/\s+/g, ' ').matchAll(pattern)];
  if (found.length !== 1) throw new Error(`"${text}" is there ${found.length} times, not once`);
  return found[0].slice(1).map((number) => Number(number.replaceAll(',', '')));
}

/** The numbers an annex, such as `iec.md`, has where `text`, its own words, has a `#`. */
export function figures(annex, text) {
  try {
    return figuresIn(readFileSync(new URL(annex, ANNEXES), 'utf8'), text);
  } catch (error) {
    throw new Error(`docs/designs/own-roms/${annex}: ${error.message}`, { cause: error });
  }
}

/**
 * Fails when an annex's numbers aren't the counted ones, and says what the annex should say. Each claim is
 * `[annex, text, counts]`: `counts` holds the count for each `#` of `text`, or more counts than that where the ROMs
 * don't give one number. One failure names every wrong claim.
 */
export function assertCounted(...claims) {
  const wrong = claims.flatMap(([annex, text, counts]) => {
    const says = figures(annex, text);
    if (isDeepStrictEqual(says, counts)) return [];
    const gives = counts.length === says.length ? `"${filled(text, counts)}"` : counts.map(shown).join(' and ');
    return [`docs/designs/own-roms/${annex} says "${filled(text, says)}", and the count on the built ROMs gives ` +
      `${gives}: correct the annex`];
  });
  if (wrong.length > 0) assert.fail(wrong.join('\n'));
}
