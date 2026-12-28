// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the tables of leases in docs/designs/own-roms/kernal.md, sections "The Tape" and "RS-232", and the places its
// section "Layout" gives leases to the built KERNAL. The file that places a lease with .dsection has the label
// <lease>_lease before it and <lease>_end behind it, so the two labels give the bytes the lease's section fills.

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readLabels, ROMS_OUT } from './roms-build.mjs';
import { romTest as test } from './test-needs.mjs';

const ANNEX = readFileSync(new URL('../docs/designs/own-roms/kernal.md', import.meta.url), 'utf8');

const hex = (number) => `$${number.toString(16).toUpperCase().padStart(4, '0')}`;

// The build's leases, a Map of each one's name to its first address and the address behind its last byte.
function builtLeases() {
  const labels = readLabels(readFileSync(new URL(`../${ROMS_OUT}/c64.lbl`, import.meta.url), 'utf8'));
  const leases = new Map();
  for (const [name, from] of labels) {
    if (!name.endsWith('_lease')) continue;
    const lease = name.slice(0, -'_lease'.length);
    const end = labels.get(`${lease}_end`);
    assert.notEqual(end, undefined, `the lease ${lease} has the label ${lease}_end behind its .dsection`);
    leases.set(lease, { from, end });
  }
  return leases;
}

// The text of one section of the annex, from its heading to the next heading of its level or above.
function section(heading) {
  const start = ANNEX.indexOf(`\n## ${heading}\n`);
  assert.notEqual(start, -1, `kernal.md has the section ${heading}`);
  const text = ANNEX.slice(start + 1);
  const end = text.indexOf('\n## ');
  return end === -1 ? text : text.slice(0, end);
}

// The rows of a section's table of leases, each its Lease, From, To and Bytes as the table has them.
function leaseRows(heading) {
  const lines = section(heading).split('\n');
  const head = lines.indexOf('| Lease | From | To | Bytes | Of | Holds |');
  assert.notEqual(head, -1, `the section ${heading} has a table of leases`);
  const rows = [];
  for (let at = head + 2; lines[at]?.startsWith('|'); at += 1) {
    rows.push(lines[at].split('|').slice(1, 5).map((cell) => cell.trim().replaceAll('`', '')).join(' '));
  }
  return rows;
}

test('each lease the KERNAL places has its two labels right around its .dsection', () => {
  const kernal = new URL('../roms/kernal/', import.meta.url);
  const source = readdirSync(kernal).filter((file) => file.endsWith('.asm'))
    .map((file) => readFileSync(new URL(file, kernal), 'utf8')).join('\n');
  const placed = [...source.matchAll(/^ +\.dsection (\w+)$/gm)].map((match) => match[1]);
  for (const name of placed) {
    const labelled = new RegExp(`^${name}_lease\\n +\\.dsection ${name}\\n${name}_end$`, 'm');
    assert.ok(labelled.test(source), `${name}_lease before and ${name}_end behind the .dsection of ${name}`);
  }
  assert.deepEqual(placed.sort(), [...builtLeases().keys()].sort());
});

test("kernal.md's tables of leases give every lease with the From, To and Bytes of the build", () => {
  const built = [...builtLeases()]
    .map(([name, { from, end }]) => `${name} ${hex(from)} ${hex(end - 1)} ${end - from}`);
  assert.ok(built.length > 0, 'the build has leases');
  assert.deepEqual([...leaseRows('The Tape'), ...leaseRows('RS-232')].sort(), built.sort());
});

test("kernal.md's Layout gives each lease it places the address the build has", () => {
  const built = builtLeases();
  const layout = section('Layout');
  const places = [...layout.matchAll(/from `(\$[0-9A-F]{4})` (?:the tape's|RS-232's) lease `(\w+)`/g)];
  assert.ok(places.length > 0, 'the Layout places leases');
  for (const [, from, name] of places) assert.equal(from, hex(built.get(name)?.from ?? 0), name);
  const behind = [...layout.matchAll(/lease `(\w+)`, and behind it (?:the tape's|RS-232's) lease `(\w+)`/g)];
  for (const [, before, name] of behind) {
    assert.equal(built.get(name)?.from, built.get(before)?.end, `${name} stands behind ${before}`);
  }
  const placed = [...places, ...behind].map((match) => match[2]).sort();
  assert.deepEqual(placed, [...built.keys()].sort(), 'the Layout places every lease of the build');
});
