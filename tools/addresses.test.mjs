// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the built ROMs and docs/designs/own-roms/addresses.md to the address table in tools/addresses.mjs (ADR-1010):
// the table and the annex have the same rows, each placed address has its label, each placed vector its default
// (ADR-1014, item 6), and no row still `to place` has its label at its address or its default in its vector.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ADDRESSES, readAnnex, VECTORS } from './addresses.mjs';
import { booted, label } from './c64sim/rig.mjs';
import { needsRoms, romTest } from './test-needs.mjs';

const ANNEX = readFileSync(new URL('../docs/designs/own-roms/addresses.md', import.meta.url), 'utf8');
const RESTOR = 0xff8a;
const USR_JUMP = 0x0310;

// A row as the annex has it, which gives no label.
const annexRow = (row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'label'));
const TABLE = { addresses: ADDRESSES.map(annexRow), vectors: VECTORS.map(annexRow) };

const hex = (number) => `$${number.toString(16).toUpperCase().padStart(4, '0')}`;

// Whether RESTOR writes the vector: the 16 at $0314 to $0333, and $028F (ADR-1014).
const isKernals = ({ address }) => address >= 0x0314 || address === 0x028f;

// Where a vector's two bytes are: behind the $4C of the USR jump, else at its own address.
const wordAt = ({ address }) => (address === USR_JUMP ? address + 1 : address);

function readVector(machine, row) {
  const { ram } = machine.c64;
  return ram[wordAt(row)] | (ram[wordAt(row) + 1] << 8);
}

test('the table and addresses.md hold the same rows', () => {
  assert.deepEqual(TABLE, readAnnex(ANNEX));
});

for (const [what, from, to] of [
  ['an address', '| `$A437` | `ERROR` |', '| `$A438` | `ERROR` |'],
  ['a name', '| `$A437` | `ERROR` |', '| `$A437` | `READY` |'],
  ['a story', '| holds now | placed |', '| #93 | placed |'],
  ['a State', '| holds now | placed |', '| holds now | to place |'],
  ["a vector's default", '| `CINV` (IRQ) | `$EA31` |', '| `CINV` (IRQ) | `$EA32` |'],
]) {
  test(`${what} that the annex gives otherwise is a difference`, () => {
    assert.ok(ANNEX.includes(from), `the annex holds ${from}`);
    assert.notDeepEqual(TABLE, readAnnex(ANNEX.replace(from, to)));
  });
}

test('readAnnex refuses a row it cannot read', () => {
  const head = '| Address | Name | Story | State |\n| --- | --- | --- | --- |\n';
  assert.deepEqual(readAnnex(`${head}| \`$A437\` | \`ERROR\` | #96 | no place |\n`), { addresses: [], vectors: [] });
  assert.throws(() => readAnnex(`${head}| \`$A437\` | \`ERROR\` | #96 | done |\n`), /no State "done"/);
  assert.throws(() => readAnnex(`${head}| A437 | \`ERROR\` | #96 | placed |\n`), /no address in the cell "A437"/);
  assert.throws(() => readAnnex(`${head}| \`$A437\` | \`ERROR\` | placed |\n`), /3 cells, not 4/);
});

test('each row that is not placed names the story that places it, and each placed address its label', () => {
  for (const { address, story, placed } of [...ADDRESSES, ...VECTORS]) {
    if (!placed) assert.match(story, /^#\d+$/, hex(address));
  }
  for (const { address, label: name, placed } of ADDRESSES) {
    if (placed) assert.notEqual(name, null, `${hex(address)} is placed and names no label`);
  }
});

test("each vector's default is an address of the table or names its own label", () => {
  const addresses = new Set(ADDRESSES.map(({ address }) => address));
  for (const { address, default: value, label: name } of VECTORS) {
    assert.equal(name === null, addresses.has(value), `${hex(address)}, whose default is ${hex(value)}`);
  }
});

for (const { address, name, label: at } of ADDRESSES.filter(({ placed }) => placed)) {
  romTest(`${hex(address)}, ${name}: ${at} stands there`, () => {
    assert.equal(hex(label(at)), hex(address));
  });
}

romTest('each label of an address still to place is a label of the ROMs and stands elsewhere', () => {
  for (const { address, label: at, placed } of ADDRESSES) {
    if (placed || at === null) continue;
    assert.notEqual(hex(label(at)), hex(address), `${at} stands at its address: mark the row as placed`);
  }
});

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';
  // Booted only where romTest runs this file's tests: without 64tass and the built ROMs they are skipped.
  const started = needsRoms() ? null : booted({ ntsc });

  for (const row of VECTORS.filter(({ placed }) => placed)) {
    romTest(`${machine}: ${hex(row.address)}, ${row.name}, holds ${hex(row.default)}`, () => {
      assert.equal(hex(readVector(started, row)), hex(row.default), 'after a reset');
      if (row.address === USR_JUMP) assert.equal(started.c64.ram[USR_JUMP], 0x4c);
      if (row.label !== null) assert.equal(hex(label(row.label)), hex(row.default));
      if (!isKernals(row)) return;
      const cleared = booted({ ntsc });
      cleared.c64.cpu.i = true;
      cleared.c64.ram.fill(0, wordAt(row), wordAt(row) + 2);
      cleared.call(RESTOR);
      assert.equal(hex(readVector(cleared, row)), hex(row.default), 'after RESTOR');
    });
  }

  romTest(`${machine}: each vector still to place holds another address than its default`, () => {
    for (const row of VECTORS.filter(({ placed }) => !placed)) {
      const held = hex(readVector(started, row));
      assert.notEqual(held, hex(row.default), `${hex(row.address)} holds its default: mark the row as placed`);
    }
  });
}
