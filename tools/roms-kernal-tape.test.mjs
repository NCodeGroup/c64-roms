// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's SAVE on the tape, device 1 (docs/designs/own-roms/kernal.md, section "The Tape"), on the test
// machine with its tape deck: the tape SAVE writes, as the test machine's decoder reads it and beside the tape its
// encoder writes, the prompt and its OK as ADR-1048 in docs/decisions/ fixes them, the STOP key, and the machine
// after a transfer. Each test runs on PAL and NTSC.

import assert from 'node:assert/strict';
import { booted, countNmis, kernalReady, label, runClearOfInterrupt, screenRows, typedRows } from './c64sim/rig.mjs';
import { TapeDeck } from './c64sim/tape-deck.mjs';
import {
  BLOCK_LEADER, LEADER, LONG, QUIET, decodePrograms, decodeTape, encodeProgram, pulseType, tapeHeader,
} from './c64sim/tape-format.mjs';
import { romTest as test } from './test-needs.mjs';

const SETLFS = 0xffba;
const SETNAM = 0xffbd;
const SAVE = 0xffd8;
const STOP_KEY = 63;
const NAME = 0xc100;
const CALLER = 0xc000;
const RESULT = 0xc200;
const START = 0x0801;
const PROGRAM = Uint8Array.from({ length: 300 }, (_, index) => (index * 7 + 3) & 0xff);
const END = START + PROGRAM.length;
const PROMPT = 'PRESS RECORD & PLAY ON TAPE';
// ADR-1023's gap, the short pulses after each copy's long one.
const GAP = 80;
// The cycles a test gives a SAVE to finish, well past the longest here, one with the end-of-tape block.
const LIMIT = 60000000;
// The most cycles of other code in the time or the pulse that holds one of ADR-1056's silences, beside its QUIET.
const AROUND = 400;
// The lengths of a C64's tape (ADR-1061): a short, a medium and a long pulse have the TAP values $30, $42 and $56
// (SID Preservation, Tape Format, https://sidpreservation.6581.org/tape-format/), and a value is eight cycles (Peter
// Schepers, TAP, https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT).
const TAP_STEP = 8;
const TAP_VALUE = { S: 0x30, M: 0x42, L: 0x56 };
// A pulse's length by its kind, 384, 528 and 688 cycles, and the most cycles that a pulse of SAVE's is longer: it has
// its kind's TAP value or the next, since tape_edge looks at the timer every 7 cycles.
const NOMINAL = { S: TAP_STEP * TAP_VALUE.S, M: TAP_STEP * TAP_VALUE.M, L: TAP_STEP * TAP_VALUE.L };
const MOST_OVER = 2 * TAP_STEP - 1;
// kernal.md, "On an Emulator": the tape that VICE 3.7.1's x64sc wrote on 2026-12-29, on PAL and NTSC, for SAVE"HI",1,3
// of the program 10 PRINT"HI", as each length of its TAP image and the pulses of that length. The image gives a pulse
// in steps of 8 cycles and a silence to the cycle.
const HI = [0x0b, 0x08, 0x0a, 0x00, 0x99, 0x22, 0x48, 0x49, 0x22, 0x00, 0x00, 0x00];
const VICE_TAPE = [[384, 68172], [392, 902], [528, 8520], [688, 858], [393659, 1], [393666, 1]];

// jsr $FFD8, php, sta $C201, pla, sta $C200, and a jmp to itself at $C00B: the flags and A that SAVE returned.
const CALL = [0x20, 0xd8, 0xff, 0x08, 0x8d, 0x01, 0xc2, 0x68, 0x8d, 0x00, 0xc2, 0x4c, 0x0b, 0xc0];

const types = (pulses) => Array.from(pulses, pulseType).join('');
// A tape without its silences: the pulse that holds one, the last of a gap, is a short one again.
const audible = (pulses) => pulses.map((pulse) => (pulse >= QUIET ? NOMINAL.S : pulse));
const clock = (ram) => (ram[0xa0] << 16) | (ram[0xa1] << 8) | ram[0xa2];

// A machine after start-up with interrupts running and a deck plugged in: the program at $0801, its address at
// $FB/$FC, and the name, device 1 and the secondary address set.
function setup({ ntsc, name = 'X', secondary = 0, messages = 0x80 }) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  c64.cpu.i = false;
  c64.ram[0x9d] = messages;
  c64.ram.set(PROGRAM, START);
  c64.ram.set([START & 0xff, START >> 8], 0xfb);
  c64.ram.set(Array.from(name, (char) => char.charCodeAt(0)), NAME);
  m.call(SETNAM, { a: name.length, x: NAME & 0xff, y: NAME >> 8 });
  m.call(SETLFS, { a: 1, x: 1, y: secondary });
  c64.deck = new TapeDeck();
  return m;
}

// Starts SAVE from the caller at $C000, which `returned` finds at its last instruction.
function begin(m) {
  const { cpu, ram } = m.c64;
  ram.set(CALL, CALLER);
  cpu.pc = CALLER;
  cpu.a = 0xfb;
  cpu.x = END & 0xff;
  cpu.y = END >> 8;
}

const returned = (m) => m.c64.cpu.pc === CALLER + 11;

// Each pulse is the length of its type or up to MOST_OVER cycles longer.
function assertLengths(pulses) {
  for (const [index, pulse] of pulses.entries()) {
    const over = pulse - NOMINAL[pulseType(pulse)];
    assert.ok(over >= 0 && over <= MOST_OVER, `pulse ${index} is ${pulse} cycles`);
  }
}

// The transfer is over: the motor is off, the screen on, the 60 hertz interrupt counts the clock and a key arrives,
// and the interrupt leaves the motor off, though a key of the deck may still be down.
function assertRestored(m, ntsc) {
  const { c64 } = m;
  const { ram } = c64;
  assert.deepEqual([c64.motor, c64.tapeWrite, c64.cpu.i, c64.vic[0x11] & 0x10], [false, false, false, 0x10]);
  const before = clock(ram);
  m.idle(ntsc ? 1022727 : 985248);
  const gained = clock(ram) - before;
  assert.ok(gained >= 59 && gained <= 61, `${gained} jiffies`);
  ram[0xc6] = 0;
  m.press(10, 40000);
  assert.deepEqual([ram[0xc6], ram[0x0277]], [1, 0x41]);
  assert.equal(c64.motor, false);
}

// 200 characters, of which a header holds 187: Mapping the Commodore 64 & 64C, locations 183 and 828.
const LONG_NAME = 'A NAME OF 200 CHARACTERS '.repeat(8);

// A secondary address, the name, $9D and the screen's rows 1 and 2 after a SAVE with the deck's keys down.
const SAVES = [
  [0, 'X', 0x80, ['SAVING X', '']],
  [1, 'A NAME OF 20 LETTERS', 0x80, ['SAVING A NAME OF 20 LETTERS', '']],
  [2, 'SIXTEEN LETTERS!', 0x80, ['SAVING SIXTEEN LETTERS!', '']],
  [0, LONG_NAME, 0, ['', '']],
  [3, '', 0, ['', '']],
];

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  for (const [secondary, name, messages, rows] of SAVES) {
    const type = secondary & 1 ? 3 : 1;
    const endOfTape = (secondary & 2) !== 0;
    const title = `type ${type} ${endOfTape ? 'and' : 'without'} the end-of-tape block`;

    test(`${machine}: SAVE with secondary address ${secondary} and a name of ${name.length} writes ${title}`, () => {
      const m = setup({ ntsc, name, secondary, messages });
      const { deck } = m.c64;
      deck.record();
      const before = clock(m.c64.ram);
      const result = m.call(SAVE, { a: 0xfb, x: END & 0xff, y: END >> 8 }, LIMIT);
      assert.equal(result.carry, false);
      assert.ok(clock(m.c64.ram) - before <= 1, 'the clock stops for the transfer');
      assert.deepEqual(screenRows(m).slice(1, 3), rows);
      // The encoder's tape, pulse for pulse, with ADR-1056's silences left out of the pulses that hold them:
      // ADR-1023's leaders and gaps, and the 80th pulse of the last gap.
      const tape = encodeProgram({ name, start: START, bytes: PROGRAM, type, gap: GAP, endOfTape });
      const heard = audible(deck.tape);
      assert.equal(heard.length, tape.length);
      assert.equal(types(heard), types(tape));
      assertLengths(heard);
      const header = tapeHeader({ type, start: START, end: END, name });
      const copies = [
        [LEADER, false, header], [GAP, true, header],
        [GAP + BLOCK_LEADER, false, PROGRAM], [GAP, true, PROGRAM],
      ];
      if (endOfTape) copies.push([GAP + LEADER, false, tapeHeader({ type: 5 })], [GAP, true, tapeHeader({ type: 5 })]);
      // Each copy passes its checksum and its parity, and the end-of-data marker follows it.
      const sound = { checksum: true, parity: 0, ended: true };
      assert.deepEqual(
        decodeTape(heard),
        copies.map(([leader, second, payload]) => ({ leader, second, payload, ...sound })),
      );
      assert.deepEqual(decodePrograms(deck.tape),
        [{ type, start: START, end: END, name: name.slice(0, 187), bytes: PROGRAM }]);
      assertRestored(m, ntsc);
    });
  }

  test(`${machine}: no NMI of CIA 2 is taken while SAVE writes, and ENABL's are on again behind it`, () => {
    const m = setup({ ntsc });
    const { c64 } = m;
    c64.deck.record();
    const nmis = countNmis(m);
    assert.equal(m.call(SAVE, { a: 0xfb, x: END & 0xff, y: END >> 8 }, LIMIT).carry, false);
    assert.deepEqual([nmis.blank, c64.cia2.mask], [0, 1]);
    assertLengths(audible(c64.deck.tape));
    const before = nmis.all;
    m.idle(10000);
    assert.ok(nmis.all > before + 10, `${nmis.all - before} NMIs behind the SAVE`);
  });

  // The pulse that SAVE writes most often of each kind has the TAP value of a C64's tape, and no pulse is further
  // than one value from its kind's (ADR-1062). A pulse that holds a silence is left out.
  test(`${machine}: SAVE writes each kind of pulse at the length of its TAP value`, () => {
    const m = setup({ ntsc, secondary: 3 });
    const { deck } = m.c64;
    deck.record();
    assert.equal(m.call(SAVE, { a: 0xfb, x: END & 0xff, y: END >> 8 }, LIMIT).carry, false);
    const counts = { S: new Map(), M: new Map(), L: new Map() };
    for (const cycles of deck.tape.filter((pulse) => pulse < QUIET)) {
      const lengths = counts[pulseType(cycles)];
      lengths.set(cycles, (lengths.get(cycles) ?? 0) + 1);
    }
    for (const [kind, lengths] of Object.entries(counts)) {
      const from = TAP_STEP * TAP_VALUE[kind];
      const [most] = [...lengths].sort((a, b) => b[1] - a[1])[0];
      assert.ok(most >= from && most < from + TAP_STEP,
        `SAVE writes most ${kind} pulses ${most} cycles long, not ${from} to ${from + TAP_STEP - 1}`);
      for (const cycles of lengths.keys()) {
        assert.ok(cycles >= from && cycles <= from + MOST_OVER, `SAVE writes ${kind} pulses of ${cycles} cycles`);
      }
    }
  });

  // The test machine's CIA times a pulse as VICE's does (simulator.md, "CIAs"), so both write one tape.
  test(`${machine}: SAVE writes as many pulses of each length as VICE did, in the steps of its TAP image`, () => {
    const m = setup({ ntsc, name: 'HI', secondary: 3 });
    const { deck } = m.c64;
    const end = START + HI.length;
    m.c64.ram.set(HI, START);
    deck.record();
    assert.equal(m.call(SAVE, { a: 0xfb, x: end & 0xff, y: end >> 8 }, LIMIT).carry, false);
    const counts = new Map();
    for (const cycles of deck.tape) {
      const length = cycles < QUIET ? cycles - (cycles % TAP_STEP) : cycles;
      counts.set(length, (counts.get(length) ?? 0) + 1);
    }
    assert.deepEqual([...counts].sort((a, b) => a[0] - b[0]), VICE_TAPE,
      'SAVE"HI",1,3 no longer writes as many pulses of each length as VICE did: save it there again and correct both');
  });

  // A silence before each block (ADR-1056). SID Preservation's Tape Format has one between a header and its program
  // and before an end-of-tape header, https://sidpreservation.6581.org/tape-format/, and Simon's Mostly Reliable
  // Guide to the Commodore Tape Format has one before a header, on page 3,
  // https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf. The first begins as the motor starts. The
  // others stand in the last pulse of the gap before their block, since a pulse on the tape runs from one rising
  // edge of the write line to the next.
  test(`${machine}: SAVE writes a silence before each block`, () => {
    const m = setup({ ntsc, secondary: 3 });
    const { c64 } = m;
    const { deck } = c64;
    // No interrupt starts the motor before tape_start does.
    c64.cpu.i = true;
    deck.record();
    begin(m);
    m.runUntil(() => c64.motor, 100000);
    const started = c64.cycles;
    m.runUntil(() => c64.tapeWrite, LIMIT);
    const silences = [c64.cycles - started];
    m.runUntil(returned, LIMIT);
    const headerEnd = LEADER + 2 * ((9 + 192 + 1) * 20 + 1 + GAP);
    const programEnd = headerEnd + BLOCK_LEADER + 2 * ((9 + PROGRAM.length + 1) * 20 + 1 + GAP);
    silences.push(deck.tape[headerEnd - 1], deck.tape[programEnd - 1]);
    for (const cycles of silences) {
      assert.ok(cycles >= QUIET && cycles <= QUIET + AROUND, `SAVE writes no silence before a block: ${cycles} cycles`);
    }
    // No other pulse is longer than a long one.
    assert.equal(deck.tape.filter((pulse) => pulse > LONG + MOST_OVER).length, 2);
  });

  // The prompt and OK whatever $9D holds: Mapping the Commodore 64 & 64C, location 63544. OK ends its row, so a message
  // stands below an empty one: Aron and Aron, Dr. Aron's Guide to [...] Your Commodore 64, page 70.
  for (const [messages, rows] of [[0x80, ['', 'SAVING X']], [0, ['', '']]]) {
    test(`${machine}: SAVE with no key of the deck down and ${messages} in $9D prompts, waits and prints OK`, () => {
      const m = setup({ ntsc, messages });
      const { c64 } = m;
      begin(m);
      m.run(300000);
      assert.deepEqual([returned(m), c64.motor], [false, false]);
      assert.deepEqual(screenRows(m).slice(0, 2), [PROMPT, '']);
      c64.deck.record();
      m.runUntil(returned, LIMIT);
      assert.equal(c64.ram[RESULT] & 1, 0);
      assert.deepEqual(screenRows(m).slice(0, 5), [PROMPT, 'OK', ...rows, '']);
      // With no message the cursor stands at the start of the row behind OK.
      if (messages === 0) assert.deepEqual([c64.ram[0xd6], c64.ram[0xd3]], [2, 0]);
      assert.deepEqual(decodePrograms(c64.deck.tape),
        [{ type: 1, start: START, end: END, name: 'X', bytes: PROGRAM }]);
    });
  }

  test(`${machine}: SAVE waits for a key of the deck, and the STOP key ends the wait with error 0`, () => {
    const m = setup({ ntsc });
    const { c64 } = m;
    begin(m);
    m.run(300000);
    assert.deepEqual([returned(m), c64.motor, c64.cpu.i], [false, false, false]);
    assert.deepEqual(screenRows(m).slice(0, 2), [PROMPT, '']);
    // Interrupts are on in the wait: the key goes down long before one, so none comes once STOP emptied the buffer.
    runClearOfInterrupt(m);
    c64.keys.add(STOP_KEY);
    m.runUntil(returned, 100000);
    c64.keys.delete(STOP_KEY);
    assert.deepEqual([c64.ram[RESULT] & 1, c64.ram[RESULT + 1], c64.ram[0xc6]], [1, 0, 0]);
    assert.deepEqual(c64.deck.tape, []);
    assertRestored(m, ntsc);
  });

  // The pulses on the tape when the STOP key goes down: in the header's leader, and in the header's first copy.
  for (const [where, written] of [['a leader', 1000], ['a block', LEADER + 2000]]) {
    test(`${machine}: the STOP key ends SAVE in ${where} with error 0`, () => {
      const m = setup({ ntsc });
      const { c64 } = m;
      const { deck } = c64;
      deck.record();
      begin(m);
      m.runUntil(() => deck.tape.length === written, LIMIT);
      // Interrupts are off, the screen is blank and the motor runs.
      assert.deepEqual([c64.cpu.i, c64.vic[0x11] & 0x10, c64.motor], [true, 0, true]);
      assert.equal(screenRows(m)[1], 'SAVING X');
      c64.keys.add(STOP_KEY);
      m.runUntil(() => c64.cpu.pc === label('tape_end'), 1000000);
      // The key goes up before interrupts are on again, so no scan puts its character in the buffer.
      c64.keys.delete(STOP_KEY);
      m.runUntil(returned, 10000);
      assert.deepEqual([c64.ram[RESULT] & 1, c64.ram[RESULT + 1], c64.ram[0xc6]], [1, 0, 0]);
      // The leader looks at the key every 256 pulses and a block in every byte, which is 20 pulses.
      assert.ok(deck.tape.length - written <= 256, `${deck.tape.length - written} pulses after the key`);
      assertLengths(deck.tape);
      assertRestored(m, ntsc);
    });
  }

  test(`${machine}: after SAVE the motor stays off until the deck's key goes up, and the next key runs it`, () => {
    const m = setup({ ntsc });
    const { c64 } = m;
    const { deck, ram } = c64;
    deck.record();
    m.call(SAVE, { a: 0xfb, x: END & 0xff, y: END >> 8 }, LIMIT);
    m.idle(100000);
    assert.equal(c64.motor, false);
    assert.notEqual(ram[0xc0], 0);
    deck.stop();
    m.idle(40000);
    assert.deepEqual([c64.motor, ram[0xc0]], [false, 0]);
    deck.rewind();
    deck.play();
    m.idle(40000);
    assert.equal(c64.motor, true);
    assert.ok(deck.position > 50, `${deck.position} pulses went by`);
  });

  test(`${machine}: SAVE typed in BASIC saves the program on the tape`, () => {
    const m = booted({ ntsc });
    const { c64 } = m;
    const deck = new TapeDeck();
    c64.deck = deck;
    deck.record();
    m.type('10 PRINT"HI"\r');
    m.type('SAVE"HI"\r');
    m.runUntil(() => c64.motor, 1000000);
    m.runUntil(() => !c64.motor, LIMIT);
    const screen = typedRows(m, [], 10);
    assert.deepEqual(screen.slice(7, 11), ['SAVE"HI"', '', 'SAVING HI', 'READY.']);
    const end = c64.ram[0x2d] | (c64.ram[0x2e] << 8);
    assert.deepEqual(decodePrograms(deck.tape),
      [{ type: 1, start: START, end, name: 'HI', bytes: c64.ram.slice(START, end) }]);
  });

  test(`${machine}: SAVE typed in BASIC with no key down waits, and the STOP key gives BREAK`, () => {
    const m = booted({ ntsc });
    m.c64.deck = new TapeDeck();
    m.type('SAVE\r');
    m.run(300000);
    assert.deepEqual(screenRows(m).slice(6, 9), ['SAVE', PROMPT, '']);
    m.press(STOP_KEY);
    const screen = typedRows(m, [], 9);
    assert.deepEqual(screen.slice(6, 10), ['SAVE', PROMPT, 'BREAK', 'READY.']);
  });

  // A Guide to Programming the Commodore Computers by Bruce Presley, whose programs open files, prints each beside its
  // run: the prompt to write stands right below RUN on page 9-3 and below the last PRINT's text on page 9-12, and below
  // the row of a PRINT without a text on page 9-6. The one to read stands below an empty row on page 9-4.
  test(`${machine}: SAVE's prompt begins on the cursor's row, and LOAD's on a row of its own below it`, () => {
    for (const [program, prompt, above] of [
      ['10 SAVE"X"\r', PROMPT, ['RUN']],
      ['10 PRINT"REWIND"\r20 SAVE"X"\r', PROMPT, ['RUN', 'REWIND']],
      ['10 PRINT"REWIND"\r20 PRINT\r30 SAVE"X"\r', PROMPT, ['RUN', 'REWIND', '']],
      ['10 LOAD\r', 'PRESS PLAY ON TAPE', ['RUN', '']],
    ]) {
      const m = booted({ ntsc });
      m.c64.deck = new TapeDeck();
      m.type(program);
      m.type('\x93RUN\r');
      m.waitForText(prompt, 3000000);
      assert.deepEqual(screenRows(m).slice(0, above.length + 2), [...above, prompt, ''], `the row of ${prompt}`);
    }
  });
}
