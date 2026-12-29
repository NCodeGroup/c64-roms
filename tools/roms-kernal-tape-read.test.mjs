// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's read of a block of the tape (docs/designs/own-roms/kernal.md, section "The Tape"), by its labels,
// on the test machine's deck playing tapes its encoder made: the pulses, the bytes, both copies, the countdowns and
// the STOP key, as ADR-1005, ADR-1023 and ADR-1033 in docs/decisions/ fix them. Each test runs on PAL and NTSC. The one
// whose name starts with "counted cycles" holds the annex's own counts to the reader (tools/annex-figures.mjs).

import assert from 'node:assert/strict';
import { assertCounted } from './annex-figures.mjs';
import { kernalReady, label } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { BLOCK_LEADER, LONG, MEDIUM, SHORT, encodeBlock } from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const STOP_KEY = 63;
const CALLER = 0xc000;
const RESULT = 0xc200;
const START = 0x2000;
const PAYLOAD = Uint8Array.from({ length: 300 }, (_, index) => (index * 7 + 3) & 0xff);
const END = START + PAYLOAD.length;
const LEADER = 100;
const GAP = 80;
// The pulses of a copy: nine bytes of countdown, the payload and the checksum, 20 pulses each.
const COPY = (9 + PAYLOAD.length + 1) * 20;
// The cycles a test gives a read to finish, well past the longest here.
const LIMIT = 30000000;
const [STORE, COMPARE, DROP] = [0x00, 0x40, 0x80];
// What a read may change: the tape's work bytes of kernal.md's Memory Locations, and the caller's two result bytes.
const WORK = [
  0x91, 0x92, 0x97, 0x9b, 0x9c, 0x9e, 0x9f, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7, 0xab, 0xac, 0xad, 0xb0, 0xb1, 0xbd, 0xbe, 0xc0,
  RESULT, RESULT + 1,
];

const clock = (ram) => (ram[0xa0] << 16) | (ram[0xa1] << 8) | ram[0xa2];
const block = (payload = PAYLOAD, options = {}) => encodeBlock(payload, { leader: LEADER, gap: GAP, ...options });
// The first pulse of byte `index` of a copy of `block()`: the countdown is bytes 0 to 8, the payload follows.
const at = (index, second = false) => LEADER + (second ? COPY + 1 + GAP : 0) + index * 20;

// Spoils payload byte 10 of a copy: 'parity' swaps the two pulses of its parity bit, 'pulse' makes a bit's pulse long.
function spoil(tape, second, fault) {
  const pulse = at(9 + 10, second);
  if (fault === 'parity') [tape[pulse + 18], tape[pulse + 19]] = [tape[pulse + 19], tape[pulse + 18]];
  if (fault === 'pulse') tape[pulse + 4] = LONG;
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

// Starts a read from the caller at $C000, which does what LOAD will: jsr $C011, php, sta $C201, pla, sta $C200,
// jsr tape_end, and a jmp to itself at $C00E; at $C011 tsx, stx $97, jsr tape_start, lda #mode, ldx #$C1,
// jsr tape_read_block, rts. The STOP key returns to $C003, as the block does.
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

// A transfer begun, timer B started as tape_read_block starts it, and the pulse under way taken.
function line(ntsc, tape) {
  const m = kernalReady({ ntsc });
  m.c64.deck = new TapeDeck({ tape: [1000, ...tape] });
  m.c64.deck.play();
  m.call(label('tape_start'));
  // The counts that a tape with the pulses of ADR-1005 gives a read: 442 and 605 cycles, less 17, in units of 4.
  m.c64.ram[0x92] = 106;
  m.c64.ram[0xb1] = 147;
  for (const [register, value] of [[0xdc06, 0xff], [0xdc07, 0xff], [0xdc0f, 0x19]]) m.c64.write(register, value);
  m.call(label('tape_read_pulse'));
  return m;
}

// The transfer is over: the motor is off, the screen on, the 60 hertz interrupt counts the clock and a key arrives.
function assertRestored(m, ntsc) {
  const { c64 } = m;
  const { ram } = c64;
  assert.deepEqual([c64.motor, c64.cpu.i, c64.vic[0x11] & 0x10], [false, false, 0x10]);
  const before = clock(ram);
  m.idle(ntsc ? 1022727 : 985248);
  const gained = clock(ram) - before;
  assert.ok(gained >= 59 && gained <= 61, `${gained} jiffies`);
  ram[0xc6] = 0;
  m.press(10, 40000);
  assert.deepEqual([ram[0xc6], ram[0x0277], c64.motor], [1, 0x41, false]);
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`${machine}: tape_read_pulse tells pulses apart at 442 and 605 cycles`, () => {
    const lengths = [300, 360, 430, 455, 524, 590, 620, 688, 2000];
    const m = line(ntsc, lengths);
    assert.deepEqual(lengths.map(() => m.call(label('tape_read_pulse')).x), [0, 0, 0, 1, 1, 1, 2, 2, 2]);
  });

  test(`${machine}: the pulse that ends a wait of 65,536 cycles or more is long`, () => {
    const waits = [200000];
    for (let cycles = 65500; cycles <= 65600; cycles += 3) waits.push(cycles);
    const m = line(ntsc, waits.flatMap((cycles) => [cycles, ...Array(8).fill(SHORT)]));
    const { deck } = m.c64;
    const kinds = [];
    while (deck.position < deck.tape.length) kinds.push(m.call(label('tape_read_pulse'), {}, LIMIT).x);
    // An edge that comes as timer B runs out is not seen, and the next pulse is the long one.
    assert.deepEqual([kinds.filter((kind) => kind === 2).length, kinds.includes(1)], [waits.length, false]);
  });

  test(`${machine}: tape_read_byte reads a byte, and refuses a wrong parity bit and pulses that are no byte`, () => {
    // The bytes $89 down to $81, then $00 and its checksum: the parity bit of $84 is wrong, and $82 has a long pulse.
    const tape = encodeBlock(Uint8Array.of(0), { leader: 0, gap: 0 });
    [tape[5 * 20 + 18], tape[5 * 20 + 19]] = [tape[5 * 20 + 19], tape[5 * 20 + 18]];
    tape[7 * 20 + 4] = LONG;
    const m = line(ntsc, tape);
    const bytes = Array.from({ length: 8 }, () => {
      const { a, carry } = m.call(label('tape_read_byte'));
      return carry ? null : a;
    });
    assert.deepEqual(bytes, [0x89, 0x88, 0x87, 0x86, 0x85, null, 0x83, null]);
  });

  for (const gap of [60, 80]) {
    test(`${machine}: a block with ${gap} short pulses between its copies is stored, compared and dropped`, () => {
      const tape = block(PAYLOAD, { gap });
      let m = setup(ntsc, tape);
      assert.deepEqual(read(m, STORE), [0, 0]);
      assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
      // The read ends behind the first copy's checksum, and the next search passes the second copy.
      assert.equal(m.c64.deck.position, LEADER + COPY);
      m = setup(ntsc, tape, PAYLOAD);
      assert.deepEqual(read(m, COMPARE), [0, 0]);
      const other = PAYLOAD.with(299, 0);
      m = setup(ntsc, tape, other);
      assert.deepEqual(read(m, COMPARE), [0x10, 0]);
      assert.deepEqual(stored(m), [...other, 0xee]);
      m = setup(ntsc, tape);
      begin(m, DROP);
      const before = m.c64.ram.slice();
      m.runUntil(returned, LIMIT);
      // Page 1 is the stack.
      const changed = [...before.keys()].filter((address) => before[address] !== m.c64.ram[address]);
      assert.deepEqual([m.c64.ram[RESULT + 1], changed.filter((at) => at >> 8 !== 1 && !WORK.includes(at))], [0, []]);
    });
  }

  test(`${machine}: a first copy that fails is made good from the second, and two that fail are reported`, () => {
    // The encoder's damage, which fails a copy's checksum, a fault in each copy, and A and the carry of the read.
    const cases = [
      ['first', null, null, [0, 0]],
      ['none', 'parity', null, [0, 0]],
      ['none', 'pulse', null, [0, 0]],
      ['both', null, null, [0x30, 1]],
      ['none', 'parity', 'parity', [0x10, 1]],
      ['first', null, 'pulse', [0x10, 1]],
      ['both', 'parity', null, [0x30, 1]],
    ];
    for (const [damage, first, second, result] of cases) {
      const tape = block(PAYLOAD, { damage });
      spoil(tape, false, first);
      spoil(tape, true, second);
      const m = setup(ntsc, tape);
      const name = `${damage}, ${first}, ${second}`;
      assert.deepEqual(read(m, STORE), result, name);
      if (result[1] === 0) assert.deepEqual(stored(m), [...PAYLOAD, 0xee], name);
      assert.ok(m.c64.deck.position > at(9 + 10, true), `${name}: the second copy was read`);
    }
  });

  test(`${machine}: a second copy that the tape comes to first is passed over, and the next block is read`, () => {
    // Another block holds the bytes of both countdowns. The tape starts in the gap before its second copy, or in
    // its first copy before those bytes, which start no block either.
    const other = PAYLOAD.map((byte) => byte ^ 0xff);
    other.set([0x89, 0x88, 0x87, 0x86, 0x85, 0x84, 0x83, 0x82, 0x81, 9, 8, 7, 6, 5, 4, 3, 2, 1], 40);
    for (const from of [LEADER + COPY + 1, at(9 + 20)]) {
      const m = setup(ntsc, [...block(other).slice(from), ...block()]);
      assert.deepEqual(read(m, STORE), [0, 0]);
      assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
    }
  });

  test(`${machine}: bytes $09 to $01 in a first copy that failed are not the second copy's countdown`, () => {
    const payload = PAYLOAD.slice();
    payload.set([9, 8, 7, 6, 5, 4, 3, 2, 1], 40);
    const tape = block(payload);
    spoil(tape, false, 'pulse');
    const m = setup(ntsc, tape);
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual(stored(m), [...payload, 0xee]);
  });

  test(`${machine}: a second copy whose countdown can't be read fails the block, and the next block is found`, () => {
    const lost = block(PAYLOAD.map((byte) => byte ^ 0xff));
    spoil(lost, false, 'pulse');
    lost[at(3, true) + 4] = LONG;
    const m = setup(ntsc, [...lost, ...block(PAYLOAD, { leader: BLOCK_LEADER })]);
    assert.deepEqual(read(m, STORE), [0x10, 1]);
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
  });

  test(`${machine}: a tape 10 or 11 percent fast or slow reads, and so do pulses beside 442 and 605 cycles`, () => {
    const lengths = (short, medium, long) => (pulse) => ({ [SHORT]: short, [MEDIUM]: medium, [LONG]: long })[pulse];
    const tapes = [0.89, 0.9, 1.1, 1.11].map((speed) => block().map((pulse) => pulse * speed));
    tapes.push(block().map(lengths(434, MEDIUM, LONG)), block().map(lengths(SHORT, 448, LONG)));
    tapes.push(block().map(lengths(SHORT, 597, LONG)), block().map(lengths(SHORT, MEDIUM, 611)));
    for (const [index, tape] of tapes.entries()) {
      const m = setup(ntsc, tape);
      assert.deepEqual(read(m, STORE), [0, 0], `tape ${index}`);
      assert.deepEqual(stored(m), [...PAYLOAD, 0xee], `tape ${index}`);
    }
  });

  test(`${machine}: a read tells a copy's pulses apart halfway between the tape's own, at any speed`, () => {
    // $92 and $B1 hold counts: a quarter of the cycles that timer B counts, which are 17 fewer than a pulse has.
    const count = (cycles) => (cycles - 17) / 4;
    for (const [short, medium, long] of [[SHORT, MEDIUM, LONG], [0x30 * 8, 0x42 * 8, 0x56 * 8]]) {
      for (const speed of [0.7, 1, 1.4]) {
        const lengths = { [SHORT]: short * speed, [MEDIUM]: medium * speed, [LONG]: long * speed };
        const m = setup(ntsc, block().map((pulse) => lengths[pulse]));
        const name = `${short} cycles at ${speed}`;
        assert.deepEqual(read(m, STORE), [0, 0], name);
        assert.deepEqual(stored(m), [...PAYLOAD, 0xee], name);
        const halves = [count((short + medium) / 2 * speed), count((medium + long) / 2 * speed)];
        const off = [m.c64.ram[0x92] - halves[0], m.c64.ram[0xb1] - halves[1]];
        assert.ok(off.every((counts) => Math.abs(counts) <= 3), `${name}: ${off}`);
      }
    }
  });

  test(`${machine}: each copy and each block is told by its own pulses`, () => {
    // The first copy fails and runs 30 percent fast, the second runs 40 percent slow, and the next block as written.
    const first = block(PAYLOAD.map((byte) => byte ^ 0xff), { damage: 'first' });
    const tape = [...first.map((pulse, index) => pulse * (index < LEADER + COPY ? 0.7 : 1.4)), ...block()];
    const m = setup(ntsc, tape);
    assert.deepEqual(read(m, DROP), [0, 0]);
    assert.ok(m.c64.deck.position > at(9 + 10, true), 'the second copy was read');
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
  });

  test(`${machine}: a leader whose speed changes is followed to the countdown`, () => {
    // A motor that comes up to speed and settles: pulses from twice their length down to 0.8 times it, then up to 1.2
    // times, which the copy keeps.
    const speed = (index) => (index < 150 ? 2 - index * 0.008 : Math.min(1.2, 0.8 + (index - 150) * 0.004));
    const m = setup(ntsc, block(PAYLOAD, { leader: 300 }).map((pulse, index) => pulse * speed(Math.min(index, 300))));
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
  });

  test(`${machine}: pulses up to 5 percent off their lengths, each on its own, read`, () => {
    let seed = 1;
    const next = () => {
      seed = (seed * 16807) % 2147483647;
      return 0.95 + (seed % 1001) / 10000;
    };
    for (let tapes = 0; tapes < 6; tapes += 1) {
      const m = setup(ntsc, block().map((pulse) => pulse * next()));
      assert.deepEqual(read(m, STORE), [0, 0], `tape ${tapes}`);
      assert.deepEqual(stored(m), [...PAYLOAD, 0xee], `tape ${tapes}`);
    }
  });

  test(`${machine}: on a tape 11 percent fast, a caller that takes 2,100,000 cycles finds the next block`, () => {
    // The first block is read from its second copy, so only its gap and the next block's leader lie between them.
    const first = block(PAYLOAD.map((byte) => byte ^ 0xff), { damage: 'first' });
    const tape = [...first, ...block(PAYLOAD, { leader: BLOCK_LEADER })].map((pulse) => pulse * 0.89);
    const m = setup(ntsc, tape);
    assert.deepEqual(read(m, DROP), [0, 0]);
    // The tape runs on while the caller looks at no pulse, and CIA 1 keeps the edges' flag.
    m.c64.deck.run(2100000, true, false);
    m.c64.cia1.flag();
    assert.deepEqual(read(m, STORE), [0, 0]);
    assert.deepEqual(stored(m), [...PAYLOAD, 0xee]);
  });

  // Where the key goes down: after so many pulses of the tape, or on a tape that gives none.
  for (const [where, tape, pulses] of [
    ['in a leader', block(PAYLOAD, { leader: 3000 }), 1500],
    ['in a copy', block(), LEADER + 2000],
    ['while no pulse comes', [], 0],
  ]) {
    test(`${machine}: the STOP key ends the read ${where} with error 0, and the machine goes on`, () => {
      const m = setup(ntsc, tape);
      const { c64 } = m;
      begin(m, STORE);
      m.runUntil(() => c64.deck.position >= pulses, LIMIT);
      m.run(300000);
      // Interrupts are off, the screen is blank and the motor runs.
      assert.deepEqual([c64.cpu.i, c64.vic[0x11] & 0x10, c64.motor, returned(m)], [true, 0, true, false]);
      c64.keys.add(STOP_KEY);
      // Timer B runs out 65,536 cycles after the last edge, and the key is looked at then.
      m.runUntil(() => c64.cpu.pc === label('tape_end'), 70000);
      // The key goes up before interrupts are on again, so no scan puts its character in the buffer.
      c64.keys.delete(STOP_KEY);
      m.runUntil(returned, 10000);
      assert.deepEqual([c64.ram[RESULT] & 1, c64.ram[RESULT + 1], c64.ram[0xc6]], [1, 0, 0]);
      assertRestored(m, ntsc);
    });
  }
}

// Reads `tape` in `mode` and gives the most cycles from one look at the read line to the next: `edge`, for each length
// of the pulse that comes under way when the first look sees an edge, and `none` when it sees none.
function looks(ntsc, tape, mode, memory) {
  const m = setup(ntsc, tape, memory);
  const { cpu, deck } = m.c64;
  const wait = label('tape_read_wait');
  const most = { edge: { [SHORT]: 0, [MEDIUM]: 0, [LONG]: 0 }, none: 0 };
  let last = null;
  let pulse = null;
  begin(m, mode);
  m.runUntil(() => {
    if (cpu.pc === wait) {
      const took = last === null ? 0 : m.c64.cycles - last;
      if (pulse === null) most.none = Math.max(most.none, took);
      else most.edge[pulse] = Math.max(most.edge[pulse], took);
      last = m.c64.cycles;
      pulse = null;
    } else if (cpu.pc === wait + 5) {
      // Behind the look's bit and beq: the deck is in the pulse that the edge began.
      pulse = deck.tape[deck.position];
    }
    return returned(m);
  }, LIMIT);
  return most;
}

// The figures kernal.md gives for the time between two pulses. They depend on the mode and on the bytes: a byte takes
// longest when it differs from memory in a read that compares, ends a page and has a parity bit of 1, as PAYLOAD's byte
// 255 does. PAYLOAD also has bytes with a parity bit of 0, which take less.
test("counted cycles: between two looks at the tape's read line", () => {
  const differs = PAYLOAD.map((byte) => byte ^ 0xff);
  const counts = [false, true].map((ntsc) => {
    const sound = [STORE, COMPARE, DROP].map((mode) => looks(ntsc, block(), mode, differs));
    // The tape comes to the gap before a second copy first.
    const passed = looks(ntsc, [...block().slice(LEADER + COPY + 1), ...block()], COMPARE, differs);
    const failed = looks(ntsc, block(PAYLOAD, { damage: 'first' }), COMPARE, differs);
    const all = [...sound, passed, failed];
    return {
      short: Math.max(...all.flatMap(({ edge }) => [edge[SHORT], edge[MEDIUM]])),
      sound: Math.max(...sound.map(({ edge }) => edge[LONG])),
      passed: passed.edge[LONG],
      failed: failed.edge[LONG],
      // A look that begins right before an edge is the last that doesn't see it.
      late: Math.max(...all.map(({ none }) => none)) - 1,
    };
  });
  // One number where PAL and NTSC take the same cycles, and both, which fails, where they don't.
  const count = (cycles) => [...new Set(counts.map(cycles))];
  assertCounted(
    ['kernal.md', 'it takes # cycles at most before a short or a medium pulse', count(({ short }) => short)],
    ['kernal.md', 'it takes # at most inside the copy that is read', count(({ sound }) => sound)],
    ['kernal.md', '# behind the first byte of a second copy that a search', count(({ passed }) => passed)],
    ['kernal.md', '# between the copies, behind a first copy whose checksum is wrong', count(({ failed }) => failed)],
    ['kernal.md', 'An edge is seen up to # cycles late, so', count(({ late }) => late)],
    ['kernal.md', 'so # cycles are taken at most before a short pulse', count(({ short, late }) => short + late)],
    ['kernal.md', 'and # before a long one', count(({ failed, late }) => failed + late)],
  );
});
