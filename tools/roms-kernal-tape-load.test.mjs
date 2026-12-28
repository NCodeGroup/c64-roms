// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests LOAD and VERIFY on the tape, device 1 (docs/designs/own-roms/kernal.md, section "The Tape"), on the test
// machine's deck playing tapes that its encoder made or SAVE wrote: the KERNAL's call and BASIC's statements, the
// search, the address, both copies, the errors and the STOP key, as ADR-1005, ADR-1033 and ADR-1048 in docs/decisions/
// fix them.
// Each test runs on PAL and NTSC.

import assert from 'node:assert/strict';
import { tokenize } from './basic-tokenize.mjs';
import { booted, countNmis, direct, kernalReady, label, runClearOfInterrupt, screenRows } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import { LONG, MEDIUM, SHORT, encodeBlock, encodeProgram, tapeHeader } from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const SETLFS = 0xffba;
const SETNAM = 0xffbd;
const LOAD = 0xffd5;
const SAVE = 0xffd8;
const CTRL_KEY = 58;
const STOP_KEY = 63;
const NAME = 0xc100;
const CALLER = 0xc000;
const RESULT = 0xc200;
// Where a program of type 1 is loaded when bit 0 of the secondary address is clear, and the addresses that the two on
// TAPE were saved from.
const TARGET = 0x4000;
const FIRST = { name: 'FIRST', start: 0x2000, bytes: Uint8Array.from({ length: 300 }, (_, at) => (at * 7 + 3) & 0xff) };
const SECOND = { name: 'SECOND PROGRAM!!', start: 0x3000, bytes: FIRST.bytes.map((byte) => byte ^ 0xff), type: 3 };
// Leaders shorter than a tape's, so a test runs fewer cycles.
const program = (options) => encodeProgram({ leader: 1000, blockLeader: 1000, ...options });
const TAPE = [...program(FIRST), ...program({ ...SECOND, endOfTape: true })];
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

// The name asked for, the secondary address, the program that loads, where it goes, and what is printed below OK. A
// program of type 3 goes where it was saved, whatever the secondary address, and one of type 1 only when bit 0 is set.
const SEARCHES = [
  ['', 0, FIRST, TARGET, [SEARCHING, 'FOUND FIRST']],
  ['', 1, FIRST, FIRST.start, [SEARCHING, 'FOUND FIRST']],
  ['FIR', 16, FIRST, TARGET, [`${FOR} FIR`, 'FOUND FIRST']],
  ['SEC', 0, SECOND, SECOND.start, [`${FOR} SEC`, `FOUND ${SECOND.name}`]],
  ['SECOND PROGRAM!!', 1, SECOND, SECOND.start, [`${FOR} SECOND PROGRAM!!`, `FOUND ${SECOND.name}`]],
  ['SECOND PROGRAM!! TOO', 1, SECOND, SECOND.start, [`${FOR} SECOND PROGRAM!! TOO`, `FOUND ${SECOND.name}`]],
];

// BASIC programs for the tape, tokenized. ONE loads the next program, which runs with ONE's variable.
const basic = (name, listing, options) => {
  const bytes = tokenize(listing.toLowerCase()).slice(2);
  return program({ name, start: 0x0801, bytes, ...options });
};
const HELLO = '10 PRINT "HELLO"\n20 PRINT 6*7';
const ONE = '10 A=5:PRINT "ONE"\n20 LOAD "TWO"\n30 REM LONGER THAN THE NEXT PROGRAM';
const TWO = '10 IF A=5 THEN PRINT "TWO"';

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
      assert.deepEqual(screenRows(m).slice(1, 7), [PLAY, OK, ...rows, 'LOADING', '']);
      assertGoesOn(m, ntsc);
      m.c64.deck.rewind();
      m.call(0xffd2, { a: 0x93 });
      assert.deepEqual(load(m, 1), [false, end, 0]);
      assert.deepEqual(screenRows(m).slice(1, 7), [PLAY, OK, ...rows, 'VERIFYING', '']);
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

  test(`${machine}: a header or a program whose two copies are damaged sets bits 4 and 5 of the status`, () => {
    for (const damage of ['damageHeader', 'damageData']) {
      const m = setup({ ntsc, tape: [...program({ ...FIRST, [damage]: 'both' }), ...program(SECOND)] });
      const [carry, , status] = load(m);
      assert.deepEqual([carry, status], [false, 0x30], damage);
      assertGoesOn(m, ntsc);
    }
  });

  test(`${machine}: an end-of-tape block ends the search with error 5 and leaves the status at 0`, () => {
    // The program behind the block is never reached.
    const m = setup({ ntsc, tape: [...TAPE, ...program({ ...FIRST, name: 'THIRD' })], name: 'THIRD' });
    assert.deepEqual(load(m), [true, 5, 0]);
    assert.deepEqual(screenRows(m).slice(1, 5), [PLAY, OK, `${FOR} THIRD`, '']);
    assertGoesOn(m, ntsc);
  });

  test(`${machine}: LOAD passes a data file, though it has the name asked for, and a block of no known type`, () => {
    const block = (type) => encodeBlock(tapeHeader({ type, name: SECOND.name }), { leader: 1000 });
    const m = setup({ ntsc, tape: [4, 2, 2, 6].flatMap(block).concat(program(SECOND)), name: 'SEC' });
    assert.deepEqual(load(m), [false, SECOND.start + SECOND.bytes.length, 0]);
    assert.deepEqual(memory(m, SECOND.start, SECOND.bytes.length), SECOND.bytes);
    assert.deepEqual(screenRows(m).slice(1, 6), [PLAY, OK, `${FOR} SEC`, `FOUND ${SECOND.name}`, 'LOADING']);
    assertGoesOn(m, ntsc);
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

  test(`${machine}: LOAD waits for a key of the deck, and goes on when one goes down`, () => {
    const m = setup({ ntsc });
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
  });

  // Where the STOP key goes down: after so many pulses of the tape, or before a key of the deck is. The first header's
  // block is 1,000 short pulses and 8,202 more, and 1,000 short ones stand before the program.
  for (const [where, pulses] of [['at the prompt', 0], ['in the search', 900], ['in the program', 13000]]) {
    test(`${machine}: the STOP key ends LOAD ${where} with error 0`, () => {
      const m = setup({ ntsc });
      const { c64 } = m;
      if (pulses === 0) c64.deck.stop();
      begin(m);
      if (pulses === 0) {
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
    assert.deepEqual(direct(m, 'LOAD', LIMIT), [PLAY, OK, SEARCHING, 'FOUND HELLO', 'LOADING']);
    assert.deepEqual(direct(m, 'LIST'), HELLO.split('\n'));
    assert.deepEqual(direct(m, 'RUN'), ['HELLO', ' 42']);
    const checked = [PLAY, OK, `${FOR} HEL`, 'FOUND HELLO', 'VERIFYING', 'OK'];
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

  test(`${machine}: BASIC prints the error that ends a LOAD`, () => {
    const found = [PLAY, OK, SEARCHING, 'FOUND HELLO', 'LOADING'];
    for (const [typed, tape, rows] of [
      ['LOAD', basic('HELLO', HELLO, { damageData: 'both' }), [...found, '?LOAD  ERROR']],
      ['LOAD', basic('HELLO', HELLO, { damageHeader: 'both' }), [...found.slice(0, 3), '?LOAD  ERROR']],
      ['LOAD"X"', basic('HELLO', HELLO, { endOfTape: true }), [PLAY, OK, `${FOR} X`, '?DEVICE NOT PRESENT  ERROR']],
    ]) {
      const m = atReady(ntsc, tape);
      assert.deepEqual(direct(m, typed, LIMIT), rows);
      assertGoesOn(m, ntsc);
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
