// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the merge of a tape block's two copies (docs/designs/own-roms/kernal.md, section "The Tape"), as ADR-1060 in
// docs/decisions/ fixes it: tape_read_block, by its label, on the test machine's deck playing tapes its encoder made,
// with faults put into the pulses of single bytes and with pulses that are lost. Each test runs on PAL and NTSC. The
// one whose name starts with "counted cycles" holds the annex's counts for bytes that can't be read to the reader
// (tools/annex-figures.mjs).

import assert from 'node:assert/strict';
import { assertCounted } from './annex-figures.mjs';
import { kernalReady, label } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { encodeBlock, spoilByte } from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const CALLER = 0xc000;
const RESULT = 0xc200;
const START = 0x2000;
const PAYLOAD = Uint8Array.from({ length: 300 }, (_, index) => (index * 7 + 3) & 0xff);
const END = START + PAYLOAD.length;
const LEADER = 100;
const GAP = 80;
// The pulses of a copy: nine bytes of countdown, the payload and the checksum, 20 pulses each.
const COPY = (9 + PAYLOAD.length + 1) * 20;
const LIMIT = 30000000;
const [STORE, COMPARE, DROP] = [0x00, 0x40, 0x80];
// The checksum is byte 300 of a copy's payload here, at the address END.
const SUM = PAYLOAD.length;
// What a block that was stored whole leaves from START on: its bytes, and the byte behind them as setup left it.
const WHOLE = [...PAYLOAD, 0xee];

const block = (payload = PAYLOAD) => encodeBlock(payload, { leader: LEADER, gap: GAP });
// The first pulse of payload byte `index` of a copy of `block()`.
const at = (index, second) => LEADER + (second ? COPY + 1 + GAP : 0) + (9 + index) * 20;

// Spoils payload byte `index` of a copy with a fault of spoilByte.
const spoil = (tape, second, index, fault) => spoilByte(tape, at(index, second), fault);

// The payload bytes that damaged() spoils in a first copy: `count` of them, 9 apart from byte 3 on, so that the 29th
// is byte 255, which ends a page.
const bad = (count) => Array.from({ length: count }, (_, index) => 3 + index * 9);

// A tape whose first copy has `count` spoiled bytes and whose second copy has two other ones.
function damaged(count, first = 'parity', second = 'parity', payload = PAYLOAD) {
  const tape = block(payload);
  for (const index of bad(count)) spoil(tape, false, index, first);
  spoil(tape, true, 0, second);
  spoil(tape, true, 4, second);
  return tape;
}

// A machine after start-up with the deck playing `tape`, `memory` at START, and the pointers a read takes.
function setup(ntsc, tape, memory = []) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  c64.cpu.i = false;
  c64.ram.fill(0xee, START, END + 1);
  c64.ram.set(memory, START);
  c64.ram.set([START & 0xff, START >> 8], 0xc1);
  c64.ram.set([END & 0xff, END >> 8], 0xae);
  c64.deck = new TapeDeck({ tape });
  c64.deck.play();
  return m;
}

// Starts a read from the caller at $C000, which begin() of tools/roms-kernal-tape-read.test.mjs describes.
function begin(m, mode) {
  const { cpu, ram } = m.c64;
  const jsr = (name) => [0x20, label(name) & 0xff, label(name) >> 8];
  ram.set([
    0x20, 0x11, 0xc0, 0x08, 0x8d, 0x01, 0xc2, 0x68, 0x8d, 0x00, 0xc2, ...jsr('tape_end'), 0x4c, 0x0e, 0xc0,
    0xba, 0x86, 0x97, ...jsr('tape_start'), 0xa9, mode, 0xa2, 0xc1, ...jsr('tape_read_block'), 0x60,
  ], CALLER);
  cpu.pc = CALLER;
}

const returned = (m) => m.c64.cpu.pc === CALLER + 14;

// Reads a block and gives A and the carry that the read returned.
function read(m, mode) {
  begin(m, mode);
  m.runUntil(returned, LIMIT);
  return [m.c64.ram[RESULT + 1], m.c64.ram[RESULT] & 1];
}

const stored = (m) => Array.from(m.c64.ram.subarray(START, END + 1));
// The log's first `entries` entries, and its two indexes, $9E and $9F.
const log = (m, entries) => Array.from(m.c64.ram.subarray(0x0100, 0x0100 + 2 * entries));
const indexes = (m) => [m.c64.ram[0x9e], m.c64.ram[0x9f]];

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`${machine}: copies with bad bytes in other places, 1 or 30 in the first, give the block whole`, () => {
    for (const [first, second] of [['parity', 'parity'], ['pulse', 'mark'], ['mark', 'pulse']]) {
      for (const count of [1, 30]) {
        const name = `${count}: ${first}, ${second}`;
        const tape = damaged(count, first, second);
        let m = setup(ntsc, tape);
        assert.deepEqual(read(m, STORE), [0, 0], name);
        assert.deepEqual(stored(m), WHOLE, name);
        // The log holds each noted byte's address, low byte first, and both indexes stand behind the last entry.
        const noted = bad(count).flatMap((index) => [(START + index) & 0xff, (START + index) >> 8]);
        assert.deepEqual([log(m, count), indexes(m)], [noted, [2 * count, 2 * count]], name);
        m = setup(ntsc, tape, PAYLOAD);
        assert.deepEqual(read(m, COMPARE), [0, 0], name);
        // A difference in a byte that the first copy gives, and in one that the second gives.
        for (const differs of [50, 3]) {
          m = setup(ntsc, tape, PAYLOAD.with(differs, PAYLOAD[differs] ^ 1));
          assert.deepEqual(read(m, COMPARE), [0x10, 0], `${name}, byte ${differs}`);
        }
        m = setup(ntsc, tape);
        assert.deepEqual(read(m, DROP), [0, 0], name);
        assert.deepEqual(stored(m), Array(301).fill(0xee), name);
      }
    }
  });

  test(`${machine}: a clean first copy leaves both indexes 0, and its second copy unread`, () => {
    const m = setup(ntsc, block());
    m.c64.ram.fill(0x55, 0x9e, 0xa0);
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual([...indexes(m), m.c64.deck.position], [0, 0, LEADER + COPY]);
  });

  test(`${machine}: a 31st bad byte gives the first copy up, and the second is read whole`, () => {
    for (const fault of ['parity', 'pulse']) {
      const tape = block();
      for (const index of bad(31)) spoil(tape, false, index, fault);
      let m = setup(ntsc, tape);
      assert.deepEqual(read(m, STORE), [0, 0], fault);
      assert.deepEqual([stored(m), indexes(m)], [WHOLE, [0, 0]], fault);
      // A fault in the second copy, in a byte that the first copy read, then fails the block.
      spoil(tape, true, 4, fault);
      m = setup(ntsc, tape);
      assert.deepEqual(read(m, STORE), [0x10, 1], fault);
    }
  });

  test(`${machine}: with the stack near the log no byte is noted, and the second copy is read whole`, () => {
    const tape = block();
    spoil(tape, false, 3, 'parity');
    // The caller's stack pointer. The byte is noted 8 bytes of stack further down, where it must be $44 or more.
    for (const [sp, noted] of [[0x4c, [3, 0x20]], [0x4b, []]]) {
      const m = setup(ntsc, tape);
      m.c64.cpu.sp = sp;
      m.c64.ram.fill(0x77, 0x0100, 0x0140);
      const name = `stack pointer $${sp.toString(16)}`;
      assert.deepEqual(read(m, STORE), [0, 0], name);
      // Nothing but an entry is written to the log's 60 bytes, so the stack stayed above them.
      assert.deepEqual(log(m, 30), [...noted, ...Array(60 - noted.length).fill(0x77)], name);
      assert.deepEqual([stored(m), indexes(m)], [WHOLE, [noted.length, noted.length]], name);
    }
  });

  test(`${machine}: a byte bad in both copies sets bit 4, and a wrong checksum behind all bytes bit 5 too`, () => {
    for (const [second, result] of [['parity', [0x10, 1]], ['pulse', [0x10, 1]], ['value', [0x30, 1]]]) {
      // Byte 3 is noted. The second copy doesn't give it, or gives it with another value.
      const tape = damaged(1);
      spoil(tape, true, 3, second);
      // A byte of the second copy with a wrong value, which the block passes.
      spoil(tape, true, 50, 'value');
      const m = setup(ntsc, tape);
      assert.deepEqual(read(m, STORE), result, second);
      assert.ok(m.c64.deck.position > at(SUM, true), `${second}: the second copy was read to its end`);
      // But for byte 3, the block holds the first copy's bytes.
      assert.deepEqual(stored(m).with(3, PAYLOAD[3]), WHOLE, second);
    }
  });

  test(`${machine}: a first copy that lost whole bytes gives way to its second copy, read whole`, () => {
    // Pulses that the first copy loses at once, from the start of a byte or inside one, for one byte's place or more.
    for (const [from, count] of [[at(50), 20], [at(50), 60], [at(50) + 7, 60], [at(SUM), 20]]) {
      const lost = (tape) => tape.toSpliced(from, count);
      const name = `${count} pulses from ${from}`;
      let m = setup(ntsc, lost(block()));
      assert.deepEqual(read(m, STORE), [0, 0], name);
      assert.deepEqual([stored(m), indexes(m)], [WHOLE, [0, 0]], name);
      // The second copy gives each byte, so one that it can't read fails the block, though the first copy read it.
      const tape = block();
      spoil(tape, true, 4, 'parity');
      m = setup(ntsc, lost(tape));
      assert.deepEqual(read(m, STORE), [0x10, 1], name);
    }
  });

  test(`${machine}: pulses of a byte that run together cost that byte alone`, () => {
    // Five pulses of byte 50 come as one, as in a dropout that hides their edges.
    const tape = block();
    spoil(tape, true, 4, 'parity');
    const run = tape.slice(at(50) + 6, at(50) + 11);
    const m = setup(ntsc, tape.toSpliced(at(50) + 6, run.length, run.reduce((sum, pulse) => sum + pulse)));
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual([stored(m), log(m, 1), indexes(m)], [WHOLE, [50, 0x20], [2, 2]]);
  });

  test(`${machine}: two bytes in a row whose long pulses don't read end a copy early`, () => {
    const marks = (tape, second) => { for (const index of [100, 101]) spoil(tape, second, index, 'mark'); };
    const tape = block();
    marks(tape, false);
    let m = setup(ntsc, tape);
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual([stored(m), indexes(m)], [WHOLE, [0, 0]]);
    spoil(tape, true, 4, 'parity');
    m = setup(ntsc, tape);
    assert.deepEqual(read(m, STORE), [0x10, 1]);
    // In a second copy behind a noted byte they are bytes that the block passes, and its data end early all the same.
    const later = block();
    spoil(later, false, 3, 'parity');
    marks(later, true);
    m = setup(ntsc, later);
    assert.deepEqual(read(m, STORE), [0x10, 1]);
    // Two bytes in a row with another fault are two noted bytes.
    const noted = block();
    for (const index of [100, 101]) spoil(noted, false, index, 'pulse');
    m = setup(ntsc, noted);
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual([stored(m), log(m, 2), indexes(m)], [WHOLE, [100, 0x20, 101, 0x20], [4, 4]]);
  });

  test(`${machine}: a checksum byte that can't be read is noted, and the second copy gives it`, () => {
    for (const fault of ['parity', 'pulse', 'mark']) {
      const tape = block();
      spoil(tape, false, 3, 'parity');
      spoil(tape, false, SUM, fault);
      const reads = (second) => {
        const played = [...tape];
        if (second) spoil(played, true, SUM, second);
        const m = setup(ntsc, played);
        return [m, read(m, STORE)];
      };
      const [m, result] = reads(null);
      assert.deepEqual(result, [0, 0], fault);
      // Its address is the one behind the block.
      const entries = [3, 0x20, END & 0xff, END >> 8];
      assert.deepEqual([stored(m), log(m, 2), indexes(m)], [WHOLE, entries, [4, 4]], fault);
      for (const second of ['parity', 'pulse', 'mark']) assert.deepEqual(reads(second)[1], [0x10, 1], fault);
      assert.deepEqual(reads('value')[1], [0x30, 1], fault);
    }
  });

  test(`${machine}: the copies give the block whole on a tape 30 percent fast and one 40 percent slow`, () => {
    for (const speed of [0.7, 1.4]) {
      for (const [first, second] of [['parity', 'parity'], ['pulse', 'mark'], ['mark', 'pulse']]) {
        const name = `${speed}: ${first}, ${second}`;
        const tape = damaged(30, first, second).map((pulse) => pulse * speed);
        let m = setup(ntsc, tape);
        assert.deepEqual(read(m, STORE), [0, 0], name);
        assert.deepEqual([stored(m), indexes(m)], [WHOLE, [60, 60]], name);
        m = setup(ntsc, tape, PAYLOAD);
        assert.deepEqual(read(m, COMPARE), [0, 0], name);
      }
    }
  });
}

// Reads `tape` in `mode` with `memory` at START and gives the most cycles from the look at the read line that sees an
// edge to the next look, by the pulse that is under way then: `inside` for a pulse inside a byte of a copy, `first`
// and `second` for the pulse that begins a byte of that copy, and `search` where a search for a countdown began
// between the two looks, at tape_read_copy. `none` is the most from a look that sees no edge.
function looks(ntsc, tape, mode, memory) {
  const m = setup(ntsc, tape, memory);
  const { cpu, deck } = m.c64;
  const [wait, search] = [label('tape_read_wait'), label('tape_read_copy')];
  const most = { inside: 0, first: 0, second: 0, search: 0, none: 0 };
  let [last, part, searching] = [null, 'none', false];
  begin(m, mode);
  m.runUntil(() => {
    if (cpu.pc === search) searching = true;
    if (cpu.pc === wait) {
      if (searching && part !== 'none') part = 'search';
      if (last !== null && part !== null) most[part] = Math.max(most[part], m.c64.cycles - last);
      [last, part, searching] = [m.c64.cycles, 'none', false];
    } else if (cpu.pc === wait + 5) {
      // Behind the look's bit and beq: the deck is in the pulse that the edge began. A pulse of a leader or a gap
      // counts only where a search began.
      const second = deck.position >= at(-9, true);
      const pulse = deck.position - at(-9, second);
      part = pulse < 0 || pulse >= COPY ? null : pulse % 20 > 0 ? 'inside' : second ? 'second' : 'first';
    }
    return returned(m);
  }, LIMIT);
  return most;
}

// The figures kernal.md gives for the time between two pulses behind bytes that can't be read. They depend on the mode
// and on the bytes, as the read test's do. Byte 255 ends a page: its parity bit is 1 in PAYLOAD, and 0 in the other
// payload, where the wrong one that a first copy notes it for reads 1. So does the checksum byte's in one of the two.
test("counted cycles: between two looks at the tape's read line behind bytes that can't be read", () => {
  const counts = [false, true].map((ntsc) => {
    const all = [];
    for (const payload of [PAYLOAD, PAYLOAD.with(255, PAYLOAD[255] ^ 1)]) {
      for (const fault of ['parity', 'pulse', 'mark']) {
        for (const mode of [STORE, COMPARE, DROP]) {
          // 30 noted bytes: 29 and the checksum byte.
          const tape = damaged(29, fault, fault, payload);
          spoil(tape, false, SUM, fault);
          all.push(looks(ntsc, tape, mode, payload.map((byte) => byte ^ 0xff)));
        }
      }
    }
    const most = { ...all[0] };
    for (const row of all) for (const part of Object.keys(most)) most[part] = Math.max(most[part], row[part]);
    // A look that begins right before an edge is the last that doesn't see it.
    return { ...most, late: most.none - 1 };
  });
  // One number where PAL and NTSC take the same cycles, and both, which fails, where they don't.
  const count = (cycles) => [...new Set(counts.map(cycles))];
  assertCounted(
    ['kernal.md', "it takes # cycles at most before the byte's next pulse", count(({ inside }) => inside)],
    ['kernal.md', 'it takes # at most in a first copy, behind a byte that ends a page', count(({ first }) => first)],
    ['kernal.md', '# in a second copy, in a read that compares', count(({ second }) => second)],
    ['kernal.md', '# between the copies, behind a checksum byte noted', count(({ search }) => search)],
    ['kernal.md', 'that is # before a pulse inside a byte', count(({ inside, late }) => inside + late)],
    ['kernal.md', 'and # where a long pulse is due', count(({ search, late }) => search + late)],
  );
});
