// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests LOAD and VERIFY on the tape, device 1 (docs/designs/own-roms/kernal.md, section "The Tape"), on the test
// machine's deck playing tapes that its encoder made or SAVE wrote: the KERNAL's call and BASIC's statements, the
// search, the address, both copies and their merge, the errors, the prompt, the wait behind FOUND and the STOP key, as
// ADR-1005, ADR-1033, ADR-1048, ADR-1049 and ADR-1060 in docs/decisions/ fix them.
// Each test runs on PAL and NTSC.

import assert from 'node:assert/strict';
import { tokenize } from './basic-tokenize.mjs';
import { booted, countNmis, direct, kernalReady, label, runClearOfInterrupt, screenRows } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import {
  GAP, LONG, MEDIUM, SHORT, encodeBlock, encodeProgram, spoilByte, tapeHeader,
} from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const SETLFS = 0xffba;
const SETNAM = 0xffbd;
const LOAD = 0xffd5;
const SAVE = 0xffd8;
const CTRL_KEY = 58;
const STOP_KEY = 63;
// The other keys of STOP's row, which $91 holds: Mapping the Commodore 64 & 64C, location 145. The Programmer's
// Reference Guide, page 59, names the Commodore key, CTRL, the left arrow and SPACE for the wait behind FOUND.
const WAIT_KEYS = { 1: 56, 'left arrow': 57, CTRL: CTRL_KEY, 2: 59, SPACE: 60, Commodore: 61, Q: 62 };
const NAME = 0xc100;
const CALLER = 0xc000;
const RESULT = 0xc200;
// Where a program of type 1 is loaded when bit 0 of the secondary address is clear, and the addresses that the two on
// TAPE were saved from.
const TARGET = 0x4000;
const FIRST = { name: 'FIRST', start: 0x2000, bytes: Uint8Array.from({ length: 300 }, (_, at) => (at * 7 + 3) & 0xff) };
const SECOND = { name: 'SECOND PROGRAM!!', start: 0x3000, bytes: FIRST.bytes.map((byte) => byte ^ 0xff), type: 3 };
// Leaders shorter than a tape's, so a test runs fewer cycles.
const SHORT_LEADER = 1000;
const program = (options) => encodeProgram({ leader: SHORT_LEADER, blockLeader: SHORT_LEADER, ...options });
const TAPE = [...program(FIRST), ...program({ ...SECOND, endOfTape: true })];
// Spoils bytes of `tape`, which program() gave for `length` bytes: `header` and `data` each hold the faults of the
// first copy and those of the second, as { index: fault } with the faults of spoilByte. The checksum is the byte
// behind the block's last.
function spoiled(tape, length, { header = [], data = [] }) {
  let start = 0;
  for (const [bytes, copies] of [[192, header], [length, data]]) {
    for (let copy = 0; copy < 2; copy += 1) {
      // Only the first copy stands behind a leader. The nine bytes of the countdown come first.
      if (copy === 0) start += SHORT_LEADER;
      for (const [index, fault] of Object.entries(copies[copy] ?? {})) {
        spoilByte(tape, start + (9 + Number(index)) * 20, fault);
      }
      start += (9 + bytes + 1) * 20 + 1 + GAP;
    }
  }
  return tape;
}

// Faults in different bytes of two copies, each kind in each copy: in a header, the type, the addresses and the name.
const APART = [{ 0: 'parity', 2: 'pulse', 5: 'mark' }, { 1: 'mark', 3: 'parity', 6: 'pulse' }];
const [PLAY, OK, SEARCHING, FOR] = ['PRESS PLAY ON TAPE', 'OK', 'SEARCHING', 'SEARCHING FOR'];
// The cycles a test gives a transfer to finish, well past the longest here, a SAVE's tape read to its end.
const LIMIT = 60000000;

const clock = (ram) => (ram[0xa0] << 16) | (ram[0xa1] << 8) | ram[0xa2];

// A machine after start-up with interrupts running, `tape` in a deck whose PLAY key is down, and the name, device 1 and
// the secondary address set.
function setup({ ntsc, tape = TAPE, name = '', secondary = 0, messages = 0x80 }) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  c64.cpu.i = false;
  c64.ram[0x9d] = messages;
  c64.ram.set(Array.from(name, (char) => char.charCodeAt(0)), NAME);
  m.call(SETNAM, { a: name.length, x: NAME & 0xff, y: NAME >> 8 });
  m.call(SETLFS, { a: 1, x: 1, y: secondary });
  c64.deck = new TapeDeck({ tape });
  c64.deck.play();
  return m;
}

// Calls LOAD, to verify when `verify` is 1, and gives the carry, A when it is set, else X and Y as an address, and $90.
function load(m, verify = 0) {
  const { carry, a, x, y } = m.call(LOAD, { a: verify, x: TARGET & 0xff, y: TARGET >> 8 }, LIMIT);
  return [carry, carry ? a : x | (y << 8), m.c64.ram[0x90]];
}

const memory = (m, start, length) => m.c64.ram.slice(start, start + length);

// The transfer is over: the motor is off, the screen on, the 60 hertz interrupt counts the clock and a key arrives.
function assertGoesOn(m, ntsc) {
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

// Starts LOAD at $C000: jsr $FFD5, php, sta $C201, pla, sta $C200, and a jmp to itself at $C00B.
function begin(m) {
  const { cpu, ram } = m.c64;
  ram.set([0x20, 0xd5, 0xff, 0x08, 0x8d, 0x01, 0xc2, 0x68, 0x8d, 0x00, 0xc2, 0x4c, 0x0b, 0xc0], CALLER);
  Object.assign(cpu, { pc: CALLER, a: 0, x: TARGET & 0xff, y: TARGET >> 8 });
}

const returned = (m) => m.c64.cpu.pc === CALLER + 11;

// Runs a LOAD that has begun until FOUND and the name are printed and it waits.
const waitBehindFound = (m) => m.runUntil(() => m.c64.cpu.pc === label('tape_pause'), LIMIT);

// The name asked for, the secondary address, the program that loads, where it goes, and what is printed first. A
// program of type 3 goes where it was saved, whatever the secondary address, and one of type 1 only when bit 0 is set.
const SEARCHES = [
  ['', 0, FIRST, TARGET, [SEARCHING, 'FOUND FIRST']],
  ['', 1, FIRST, FIRST.start, [SEARCHING, 'FOUND FIRST']],
  ['FIR', 16, FIRST, TARGET, [`${FOR} FIR`, 'FOUND FIRST']],
  ['SEC', 0, SECOND, SECOND.start, [`${FOR} SEC`, 'FOUND FIRST', `FOUND ${SECOND.name}`]],
  ['SECOND PROGRAM!!', 1, SECOND, SECOND.start, [`${FOR} SECOND PROGRAM!!`, 'FOUND FIRST', `FOUND ${SECOND.name}`]],
  // SEARCHING FOR shows 16 characters too: Mapping the Commodore 64 & 64C, location 183.
  ['SECOND PROGRAM!! TOO', 1, SECOND, SECOND.start, [`${FOR} SECOND PROGRAM!!`, 'FOUND FIRST', `FOUND ${SECOND.name}`]],
];

// BASIC programs for the tape, tokenized. ONE loads the next program, which runs with ONE's variable.
const basic = (name, listing, options) => {
  const bytes = tokenize(listing.toLowerCase()).slice(2);
  return program({ name, start: 0x0801, bytes, ...options });
};
const HELLO = '10 PRINT "HELLO"\n20 PRINT 6*7';
const ONE = '10 A=5:PRINT "ONE"\n20 LOAD "TWO"\n30 REM LONGER THAN THE NEXT PROGRAM';
const TWO = '10 IF A=5 THEN PRINT "TWO"';
// A program longer than the 30 bytes that a block's first copy may have bad, and its tape with `faults`, as spoiled()
// takes them.
const LONGER = `${HELLO}\n30 REM ${'X'.repeat(60)}`;
const LONGER_LENGTH = tokenize(LONGER.toLowerCase()).length - 2;
const longer = (faults) => spoiled(basic('HELLO', LONGER), LONGER_LENGTH, faults);
// `count` bytes with a wrong parity bit, every other one from byte 2 on.
const many = (count) => Object.fromEntries(Array.from({ length: count }, (_, at) => [2 + 2 * at, 'parity']));

const NEXT = '10 PRINT "NEXT"';

// The lines of a program that runs `statement` under seven FOR loops and `depth` GOSUBs, at most 8. Each GOSUB prints
// its number once it has returned, and the loops end before DONE.
const nested = (depth, statement) => [
  `10 ${Array.from('ABCDEFG', (name) => `FOR${name}=1TO1`).join(':')}`,
  '20 GOSUB 100:NEXT G,F,E,D,C,B,A:PRINT "DONE":END',
  ...Array.from({ length: depth }, (_, at) => {
    const line = at + 1;
    return `${line}00 ${line < depth ? `GOSUB ${line + 1}00:PRINT "${line}"` : statement}:RETURN`;
  }),
];

// A machine at READY. with `tape` in a deck whose PLAY key is down.
function atReady(ntsc, tape) {
  const m = booted({ ntsc });
  m.c64.deck = new TapeDeck({ tape });
  m.c64.deck.play();
  return m;
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  for (const [name, secondary, { bytes }, start, rows] of SEARCHES) {
    test(`${machine}: LOAD and VERIFY of "${name}" with secondary address ${secondary} find the program`, () => {
      const m = setup({ ntsc, name, secondary });
      const end = start + bytes.length;
      m.c64.ram[end] = 0xee;
      assert.deepEqual(load(m), [false, end, 0]);
      assert.deepEqual(memory(m, start, bytes.length + 1), Uint8Array.of(...bytes, 0xee));
      assert.deepEqual(screenRows(m).slice(1, rows.length + 3), [...rows, 'LOADING', '']);
      assertGoesOn(m, ntsc);
      m.c64.deck.rewind();
      m.call(0xffd2, { a: 0x93 });
      assert.deepEqual(load(m, 1), [false, end, 0]);
      assert.deepEqual(screenRows(m).slice(1, rows.length + 3), [...rows, 'VERIFYING', '']);
      assertGoesOn(m, ntsc);
    });
  }

  test(`${machine}: LOAD with bit 7 of $9D clear prints nothing, and passes a program whose copies are damaged`, () => {
    const tape = [...program({ ...FIRST, damageData: 'both' }), ...program(SECOND)];
    const m = setup({ ntsc, tape, name: 'SEC', messages: 0 });
    assert.deepEqual(load(m), [false, SECOND.start + SECOND.bytes.length, 0]);
    assert.deepEqual(memory(m, SECOND.start, SECOND.bytes.length), SECOND.bytes);
    assert.equal(m.screenText().trim(), '');
  });

  test(`${machine}: a VERIFY that finds a difference sets bit 4 of the status and changes no byte`, () => {
    const m = setup({ ntsc });
    const other = FIRST.bytes.with(299, 0);
    m.c64.ram.set(other, TARGET);
    assert.deepEqual(load(m, 1), [false, TARGET + other.length, 0x10]);
    assert.deepEqual(memory(m, TARGET, other.length), other);
    assertGoesOn(m, ntsc);
  });

  test(`${machine}: a header and a program whose first copies are damaged load whole with no error`, () => {
    const m = setup({ ntsc, tape: program({ ...FIRST, damageHeader: 'first', damageData: 'first' }) });
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
    assertGoesOn(m, ntsc);
  });

  test(`${machine}: a header and a program damaged in different bytes of their copies load and verify`, () => {
    const { bytes } = FIRST;
    const tape = spoiled(program(FIRST), bytes.length, { header: APART, data: APART });
    const m = setup({ ntsc, tape });
    const end = TARGET + bytes.length;
    assert.deepEqual(load(m), [false, end, 0]);
    assert.deepEqual(memory(m, TARGET, bytes.length), bytes);
    assert.deepEqual(screenRows(m).slice(1, 4), [SEARCHING, 'FOUND FIRST', 'LOADING']);
    m.c64.deck.rewind();
    assert.deepEqual(load(m, 1), [false, end, 0]);
    // A difference in a byte that only the second copy gives.
    m.c64.ram[TARGET + 2] ^= 1;
    m.c64.deck.rewind();
    assert.deepEqual(load(m, 1), [false, end, 0x10]);
    assertGoesOn(m, ntsc);
  });

  test(`${machine}: a search passes a program damaged in different bytes of its copies`, () => {
    const damaged = spoiled(program(FIRST), FIRST.bytes.length, { header: APART, data: APART });
    const m = setup({ ntsc, tape: [...damaged, ...program(SECOND)], name: 'SEC' });
    assert.deepEqual(load(m), [false, SECOND.start + SECOND.bytes.length, 0]);
    assert.deepEqual(memory(m, SECOND.start, SECOND.bytes.length), SECOND.bytes);
    assert.deepEqual(screenRows(m).slice(2, 4), ['FOUND FIRST', `FOUND ${SECOND.name}`]);
  });

  test(`${machine}: a header or a program whose two copies are damaged sets bits 4 and 5 of the status`, () => {
    for (const damage of ['damageHeader', 'damageData']) {
      const m = setup({ ntsc, tape: [...program({ ...FIRST, [damage]: 'both' }), ...program(SECOND)] });
      const [carry, , status] = load(m);
      assert.deepEqual([carry, status], [false, 0x30], damage);
      assertGoesOn(m, ntsc);
    }
  });

  // Raeto Collin West, Programming the Commodore 64, page 466, and a program's run in Larry Isaacs' "64 Explorer",
  // COMPUTE! 42, page 238.
  test(`${machine}: an end-of-tape header ends the search with error 5 and bit 7 of the status`, () => {
    for (const verify of [0, 1]) {
      const m = setup({ ntsc, name: 'THIRD' });
      assert.deepEqual(load(m, verify), [true, 5, 0x80]);
      const rows = [`${FOR} THIRD`, 'FOUND FIRST', `FOUND ${SECOND.name}`, ''];
      assert.deepEqual(screenRows(m).slice(1, 5), rows);
      assertGoesOn(m, ntsc);
    }
  });

  // FOUND names a data file too, which LOAD doesn't load, and the search goes on: the same book, page 42, and Mapping
  // the Commodore 64 & 64C, location 63276 and, for the types of the blocks, 828. The last block's type has no meaning.
  test(`${machine}: LOAD and VERIFY name a data file and pass it, also one with the name asked for`, () => {
    const block = (type) => encodeBlock(new Uint8Array(192).fill(0x41).with(0, type), { leader: 1000 });
    const header = encodeBlock(tapeHeader({ type: 4, name: 'DATA' }), { leader: 1000 });
    const data = [...header, ...block(2), ...block(2), ...block(0)];
    const tape = [...data, ...program({ ...FIRST, endOfTape: true })];
    const both = ['FOUND DATA', 'FOUND FIRST'];
    const end = TARGET + FIRST.bytes.length;
    for (const [name, messages, result, rows] of [
      ['', 0x80, [false, end, 0], [SEARCHING, ...both]], ['FIR', 0x80, [false, end, 0], [`${FOR} FIR`, ...both]],
      ['', 0, [false, end, 0], []], ['DATA', 0x80, [true, 5, 0x80], [`${FOR} DATA`, ...both]],
    ]) {
      const m = setup({ ntsc, tape, name, messages });
      const loads = !result[0];
      for (const [verify, word] of [[0, 'LOADING'], [1, 'VERIFYING']]) {
        m.call(0xffd2, { a: 0x93 });
        m.c64.deck.rewind();
        assert.deepEqual(load(m, verify), result, `"${name}", ${messages}, ${word}`);
        if (loads) assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
        const printed = screenRows(m).slice(1, 6).filter((row) => row !== '');
        assert.deepEqual(printed, loads && messages ? [...rows, word] : rows);
      }
      assertGoesOn(m, ntsc);
    }
  });

  test(`${machine}: a program of type 3 that the search passes leaves the caller's address for the next one`, () => {
    const m = setup({ ntsc, tape: [...program(SECOND), ...program(FIRST)], name: 'FIR' });
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
  });

  test(`${machine}: LOAD reads the tape that SID Preservation says a C64 writes`, () => {
    // Its page "Tape Format" (https://sidpreservation.6581.org/tape-format/): leaders of $6A00 and $1A00 short pulses,
    // $4F behind the end-of-data marker, so a gap of 80, about 0.4 seconds of silence between a header and its program,
    // and pulses that a .tap image holds as $30, $42 and $56, of eight cycles each.
    const header = tapeHeader({ start: FIRST.start, end: FIRST.start + FIRST.bytes.length, name: FIRST.name });
    const cycles = { [SHORT]: 0x30 * 8, [MEDIUM]: 0x42 * 8, [LONG]: 0x56 * 8 };
    const block = (bytes, options) => encodeBlock(bytes, { gap: 80, ...options }).map((pulse) => cycles[pulse]);
    const silence = 400000;
    const tape = [...block(header, { leader: 0x6a00 }), silence, ...block(FIRST.bytes)];
    const m = setup({ ntsc, tape, name: 'FIRST' });
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
  });

  test(`${machine}: LOAD and VERIFY read a tape 30 percent fast and one 40 percent slow`, () => {
    // Each block's pulses are told by its own leader and first byte (ADR-1054).
    for (const speed of [0.7, 1.4]) {
      const tape = program(FIRST).map((pulse) => pulse * speed);
      let m = setup({ ntsc, tape, messages: 0 });
      assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0], `${speed}`);
      assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes, `${speed}`);
      m = setup({ ntsc, tape, messages: 0 });
      m.c64.ram.set(FIRST.bytes, TARGET);
      assert.deepEqual(load(m, 1), [false, TARGET + FIRST.bytes.length, 0], `${speed}`);
    }
  });

  // The prompt and OK whatever $9D holds: Mapping the Commodore 64 & 64C, location 63511. OK ends its row, so a message
  // stands below an empty one: Aron and Aron, Dr. Aron's Guide to [...] Your Commodore 64, page 70.
  for (const [messages, rows] of [[0x80, ['', SEARCHING, 'FOUND FIRST', 'LOADING']], [0, ['', '', '', '']]]) {
    test(`${machine}: LOAD with no key of the deck down and ${messages} in $9D prompts, waits and prints OK`, () => {
      const m = setup({ ntsc, messages });
      const { c64 } = m;
      c64.deck.stop();
      begin(m);
      m.run(300000);
      assert.deepEqual([returned(m), c64.motor, c64.cpu.i], [false, false, false]);
      assert.deepEqual(screenRows(m).slice(1, 3), [PLAY, '']);
      c64.deck.play();
      m.runUntil(returned, LIMIT);
      assert.deepEqual([c64.ram[RESULT] & 1, c64.ram[0x90]], [0, 0]);
      assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
      assert.deepEqual(screenRows(m).slice(1, 8), [PLAY, OK, ...rows, '']);
      // With no message the cursor stands at the start of the row behind OK.
      if (messages === 0) assert.deepEqual([c64.ram[0xd6], c64.ram[0xd3]], [3, 0]);
    });
  }

  // Ten seconds, about: Raeto Collin West, Programming the Commodore 64, page 42.
  test(`${machine}: LOAD shows each FOUND for ten seconds with the screen on and the motor off, and goes on`, () => {
    const m = setup({ ntsc, name: 'SEC' });
    const { c64 } = m;
    const { deck, ram } = c64;
    begin(m);
    const found = [];
    for (const name of [FIRST.name, SECOND.name]) {
      found.push(`FOUND ${name}`);
      waitBehindFound(m);
      const [before, position] = [clock(ram), deck.position];
      // A key of another row, A, ends no wait.
      m.press(10, 40000);
      // $AB is RS-232's, whose receiver's NMI may write it during the wait: Mapping the Commodore 64 & 64C,
      // location 171.
      ram[0xab] = 0xff;
      assert.deepEqual([c64.motor, c64.cpu.i, c64.vic[0x11] & 0x10], [false, false, 0x10]);
      assert.deepEqual(screenRows(m).slice(1, found.length + 3), [`${FOR} SEC`, ...found, '']);
      m.runUntil(() => c64.motor, LIMIT);
      const waited = clock(ram) - before;
      assert.ok(waited >= 594 && waited <= 606, `${waited} jiffies`);
      assert.equal(deck.position, position);
    }
    m.runUntil(returned, LIMIT);
    assert.deepEqual(memory(m, SECOND.start, SECOND.bytes.length), SECOND.bytes);
    assert.deepEqual(screenRows(m).slice(1, 6), [`${FOR} SEC`, ...found, 'LOADING', '']);
  });

  test(`${machine}: each key of the STOP key's row ends the wait behind FOUND at once`, () => {
    for (const [name, key] of Object.entries(WAIT_KEYS)) {
      const m = setup({ ntsc });
      const { c64 } = m;
      begin(m);
      waitBehindFound(m);
      m.run(100000);
      assert.equal(c64.motor, false, name);
      c64.keys.add(key);
      m.runUntil(() => c64.motor, 5000);
      c64.keys.delete(key);
      m.runUntil(returned, LIMIT);
      assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes, name);
    }
  });

  // A program's LOAD prints no FOUND and has no wait: the same book, pages 42 and 47.
  test(`${machine}: LOAD with bit 7 of $9D clear doesn't wait behind a header`, () => {
    const m = setup({ ntsc, name: 'SEC', messages: 0 });
    const before = clock(m.c64.ram);
    begin(m);
    m.runUntil(returned, LIMIT);
    assert.deepEqual(memory(m, SECOND.start, SECOND.bytes.length), SECOND.bytes);
    // The clock stands while a transfer runs, so a wait would show in it.
    const gained = clock(m.c64.ram) - before;
    assert.ok(gained <= 2, `${gained} jiffies`);
  });

  // Where the STOP key goes down: after so many pulses of the tape, before a key of the deck is with 0, or in the wait
  // behind FOUND with null. The first header's block is 1,000 short pulses and 8,202 more, and 1,000 short ones stand
  // before the program.
  for (const [where, pulses] of [
    ['at the prompt', 0], ['in the search', 900], ['behind FOUND', null], ['in the program', 13000],
  ]) {
    test(`${machine}: the STOP key ends LOAD ${where} with error 0`, () => {
      const m = setup({ ntsc });
      const { c64 } = m;
      if (pulses === 0) c64.deck.stop();
      begin(m);
      if (pulses === null) waitBehindFound(m);
      if (!pulses) {
        m.run(300000);
        // Interrupts are on here: the key goes down long before one, so none comes once STOP emptied the buffer.
        runClearOfInterrupt(m);
      } else {
        m.runUntil(() => c64.deck.position >= pulses, LIMIT);
      }
      assert.equal(returned(m), false);
      c64.keys.add(STOP_KEY);
      m.runUntil(() => c64.cpu.pc === label('tape_end'), 100000);
      // The key goes up before interrupts are on again, so no scan puts its character in the buffer.
      c64.keys.delete(STOP_KEY);
      m.runUntil(returned, 10000);
      assert.deepEqual([c64.ram[RESULT] & 1, c64.ram[RESULT + 1], c64.ram[0xc6]], [1, 0, 0]);
      assertGoesOn(m, ntsc);
    });
  }

  test(`${machine}: a program that SAVE wrote verifies and loads`, () => {
    const m = setup({ ntsc, tape: [], name: 'SAVED', secondary: 1 });
    const { deck, ram } = m.c64;
    ram.set(FIRST.bytes, FIRST.start);
    ram.set([FIRST.start & 0xff, FIRST.start >> 8], 0xfb);
    const end = FIRST.start + FIRST.bytes.length;
    deck.record();
    assert.equal(m.call(SAVE, { a: 0xfb, x: end & 0xff, y: end >> 8 }, LIMIT).carry, false);
    deck.rewind();
    deck.play();
    assert.deepEqual(load(m, 1), [false, end, 0]);
    ram.fill(0, FIRST.start, end);
    deck.rewind();
    assert.deepEqual(load(m), [false, end, 0]);
    assert.deepEqual(memory(m, FIRST.start, FIRST.bytes.length), FIRST.bytes);
    assertGoesOn(m, ntsc);
  });

  // Raeto Collin West, Programming the Commodore 64: LOAD checks the first 16 characters and SAVE writes the others too
  // (page 467), so a name can bring code to 849, behind its 16 characters in the tape's buffer (page 481).
  test(`${machine}: a name keeps the characters behind its 16 on the tape, and LOAD leaves them in the buffer`, () => {
    // The code behind the name is INC $C300 and RTS.
    const name = `SIXTEEN LETTERS!${String.fromCharCode(0xee, 0x00, 0xc3, 0x60)}`;
    const m = setup({ ntsc, tape: [], name });
    const { deck, ram } = m.c64;
    ram.set(FIRST.bytes, FIRST.start);
    ram.set([FIRST.start & 0xff, FIRST.start >> 8], 0xfb);
    const end = FIRST.start + FIRST.bytes.length;
    deck.record();
    assert.equal(m.call(SAVE, { a: 0xfb, x: end & 0xff, y: end >> 8 }, LIMIT).carry, false);
    ram.fill(0, 0x033c, 0x03fc);
    ram[0xc300] = 0;
    // The name asked for has the same 16 characters and others behind them.
    const asked = 'SIXTEEN LETTERS! ASKED FOR';
    ram.set(Array.from(asked, (char) => char.charCodeAt(0)), NAME);
    m.call(SETNAM, { a: asked.length, x: NAME & 0xff, y: NAME >> 8 });
    m.call(0xffd2, { a: 0x93 });
    deck.rewind();
    deck.play();
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.deepEqual(screenRows(m).slice(1, 5),
      [`${FOR} SIXTEEN LETTERS!`, 'FOUND SIXTEEN LETTERS!', 'LOADING', '']);
    assert.deepEqual(memory(m, 0x033c, 192), tapeHeader({ start: FIRST.start, end, name }));
    m.call(849);
    assert.equal(ram[0xc300], 1);
  });

  test(`${machine}: a scrolling screen with CTRL down leaves LOAD time for the program on a fast tape`, () => {
    // The header is read from its second copy, and SAVE's 6,656 pulses run 11 percent fast.
    const tape = encodeProgram({ ...FIRST, leader: 7000, damageHeader: 'first' }).map((pulse) => pulse * 0.89);
    const m = setup({ ntsc, tape });
    m.call(0xfff0, { x: 24, y: 0 });
    m.c64.keys.add(CTRL_KEY);
    m.idle(40000);
    assert.equal(m.c64.ram[0x028d], 4);
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.deepEqual(memory(m, TARGET, FIRST.bytes.length), FIRST.bytes);
    assert.deepEqual(screenRows(m).slice(-2), ['FOUND FIRST', 'LOADING']);
  });

  test(`${machine}: no NMI of CIA 2 is taken while LOAD reads, and ENABL's are on again behind it`, () => {
    const m = setup({ ntsc });
    const { c64 } = m;
    const nmis = countNmis(m);
    assert.deepEqual(load(m), [false, TARGET + FIRST.bytes.length, 0]);
    assert.equal(nmis.blank, 0);
    assert.deepEqual([c64.cia2.mask, memory(m, TARGET, FIRST.bytes.length)], [1, FIRST.bytes]);
    const before = nmis.all;
    m.idle(10000);
    assert.ok(nmis.all > before + 10, `${nmis.all - before} NMIs behind the LOAD`);
  });

  test(`${machine}: BASIC's LOAD and VERIFY read a program from the tape, and it lists and runs`, () => {
    const m = atReady(ntsc, basic('HELLO', HELLO));
    assert.deepEqual(direct(m, 'LOAD', LIMIT), [SEARCHING, 'FOUND HELLO', 'LOADING']);
    assert.deepEqual(direct(m, 'LIST'), HELLO.split('\n'));
    assert.deepEqual(direct(m, 'RUN'), ['HELLO', ' 42']);
    const checked = [`${FOR} HEL`, 'FOUND HELLO', 'VERIFYING', 'OK'];
    m.c64.deck.rewind();
    assert.deepEqual(direct(m, 'VERIFY"HEL"', LIMIT), checked);
    m.type('30 REM\r');
    m.c64.deck.rewind();
    assert.deepEqual(direct(m, 'VERIFY"HEL",1,1', LIMIT), [...checked.slice(0, -1), '?VERIFY  ERROR']);
    assertGoesOn(m, ntsc);
  });

  test(`${machine}: a BASIC program loads the next one from the same tape, which runs with its variables`, () => {
    const m = atReady(ntsc, [...basic('ONE', ONE), ...basic('TWO', TWO)]);
    direct(m, 'LOAD', LIMIT);
    // The cursor blinks again when both programs have run: direct would read the screen all through the second LOAD.
    m.type('\x93RUN\r');
    m.run(100000);
    m.runUntil(() => m.c64.ram[0xcc] === 0, LIMIT);
    assert.deepEqual(screenRows(m).filter((row) => row !== ''), ['RUN', 'ONE', 'TWO', 'READY.']);
    assert.deepEqual(direct(m, 'LIST'), [TWO]);
    assertGoesOn(m, ntsc);
  });

  // What a program prints behind OK begins on the next row: Charles D. Sternberg, Commodore 64 Programs for the Home,
  // the listing and the run on pages 152 and 153.
  test(`${machine}: a BASIC program's LOAD with no key of the deck down prints the prompt and OK alone`, () => {
    const m = atReady(ntsc, basic('NEXT', '10 PRINT "NEXT"'));
    m.c64.deck.stop();
    m.type('10 LOAD\r\x93RUN\r');
    m.waitForText(PLAY, 1000000);
    m.c64.deck.play();
    m.run(100000);
    m.runUntil(() => m.c64.ram[0xcc] === 0, LIMIT);
    assert.deepEqual(screenRows(m).filter((row) => row !== ''), ['RUN', PLAY, OK, 'NEXT', 'READY.']);
  });

  test(`${machine}: BASIC prints the error that ends a LOAD`, () => {
    const found = [SEARCHING, 'FOUND HELLO', 'LOADING'];
    for (const [typed, tape, rows] of [
      ['LOAD', basic('HELLO', HELLO, { damageData: 'both' }), [...found, '?LOAD  ERROR']],
      ['LOAD', basic('HELLO', HELLO, { damageHeader: 'both' }), [SEARCHING, '?LOAD  ERROR']],
      [
        'LOAD"X"', basic('HELLO', HELLO, { endOfTape: true }),
        [`${FOR} X`, 'FOUND HELLO', '?DEVICE NOT PRESENT  ERROR'],
      ],
    ]) {
      const m = atReady(ntsc, tape);
      assert.deepEqual(direct(m, typed, LIMIT), rows);
      assertGoesOn(m, ntsc);
    }
  });

  test(`${machine}: BASIC loads and verifies a program that its two copies give together`, () => {
    // Bytes bad in other places, 30 bad bytes in the first copy, and 31 before a second copy that reads whole.
    for (const data of [APART, [many(30), { 5: 'pulse' }], [many(31)]]) {
      const m = atReady(ntsc, longer({ header: APART, data }));
      assert.deepEqual(direct(m, 'LOAD', LIMIT), [SEARCHING, 'FOUND HELLO', 'LOADING']);
      assert.deepEqual(direct(m, 'RUN'), ['HELLO', ' 42']);
      m.c64.deck.rewind();
      assert.deepEqual(direct(m, 'VERIFY', LIMIT), [SEARCHING, 'FOUND HELLO', 'VERIFYING', 'OK']);
      assertGoesOn(m, ntsc);
    }
  });

  test(`${machine}: BASIC prints LOAD ERROR for a program that its two copies don't give together`, () => {
    const found = [SEARCHING, 'FOUND HELLO', 'LOADING'];
    for (const [name, faults, rows] of [
      ['a header byte bad in both copies', { header: [{ 5: 'parity' }, { 5: 'pulse' }] }, [SEARCHING]],
      ['a byte bad in both copies', { data: [{ 10: 'parity' }, { 10: 'pulse' }] }, found],
      ['31 bad bytes and another in the second copy', { data: [many(31), { 5: 'parity' }] }, found],
      ['a wrong checksum in both copies', { data: Array(2).fill({ [LONGER_LENGTH]: 'value' }) }, found],
    ]) {
      const m = atReady(ntsc, longer(faults));
      assert.deepEqual(direct(m, 'LOAD', LIMIT), [...rows, '?LOAD  ERROR'], name);
      assertGoesOn(m, ntsc);
    }
  });

  test(`${machine}: LOAD and VERIFY under nested FOR and GOSUB leave the stack whole where it reaches the log`, () => {
    // The seven loops take 126 bytes of the stack and each GOSUB seven. With eight of them the reads begin with the
    // stack pointer below $46, where ADR-1060 has no byte noted, so the second copy has to read whole. With one the
    // two copies give a block together.
    const whole = { header: [APART[0]], data: [APART[0]] };
    const apart = { header: APART, data: APART };
    const next = basic('NEXT', NEXT);
    const nextLength = tokenize(NEXT.toLowerCase()).length - 2;
    // VERIFY with no parameters compares a program of type 3 where it was saved.
    const checked = { ...FIRST, start: 0xc800, type: 3 };
    for (const [depth, faults, reads] of [[8, whole, true], [8, apart, false], [1, apart, true]]) {
      const back = Array.from({ length: depth - 1 }, (_, at) => `${depth - 1 - at}`);
      for (const [statement, tape, rows] of [
        ['VERIFY', spoiled(program(checked), checked.bytes.length, faults), ['OK', ...back, 'DONE']],
        ['LOAD', spoiled([...next], nextLength, faults), ['NEXT']],
      ]) {
        const name = `${statement} under ${depth} GOSUB, ${reads ? 'read' : 'not read'}`;
        const m = booted({ ntsc });
        const { ram } = m.c64;
        ram.set(checked.bytes, checked.start);
        for (const line of nested(depth, statement)) m.type(`${line}\r`);
        m.type('\x93');
        // The deck's motor runs while a key is down, so PLAY goes down last.
        m.c64.deck = new TapeDeck({ tape });
        m.c64.deck.play();
        m.type('RUN\r');
        const pointers = [];
        m.runUntil(() => {
          if (m.c64.cpu.pc === label('tape_read_copy')) pointers.push(m.c64.cpu.sp);
          return ram[0xcc] === 0 && screenRows(m).includes('READY.');
        }, LIMIT);
        assert.ok(pointers.length > 0 && pointers.every((sp) => (sp < 0x46) === (depth === 8)), `${name}: ${pointers}`);
        const error = [`?${statement}  ERROR IN ${depth}00`];
        const printed = screenRows(m).filter((row) => row !== '');
        assert.deepEqual(printed, ['RUN', ...(reads ? rows : error), 'READY.'], name);
        assertGoesOn(m, ntsc);
      }
    }
  });

  test(`${machine}: the STOP key ends BASIC's LOAD at the prompt and in a transfer with BREAK`, () => {
    for (const pulses of [0, 10500]) {
      const m = atReady(ntsc, basic('HELLO', HELLO));
      const { c64 } = m;
      if (pulses === 0) c64.deck.stop();
      m.type('LOAD\r');
      if (pulses === 0) m.waitForText(PLAY, 1000000);
      else m.runUntil(() => c64.deck.position >= pulses, LIMIT);
      m.press(STOP_KEY);
      m.waitForText('BREAK\nREADY.', 1000000);
      assertGoesOn(m, ntsc);
    }
  });
}
