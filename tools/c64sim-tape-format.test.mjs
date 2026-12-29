// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's tape format (tools/c64sim/tape-format.mjs): what the encoder writes, and that the decoder
// reads it back, a damaged copy and the layouts other descriptions give.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BLOCK_LEADER, GAP, LEADER, LONG, MEDIUM, QUIET, SHORT, decodePrograms, decodeTape, encodeBlock, encodeProgram,
  pulseType, spoilByte, tapeHeader,
} from './c64sim/tape-format.mjs';

const types = (pulses) => pulses.map(pulseType).join('');
const shorts = (count) => new Array(count).fill(SHORT);
const PROGRAM = Uint8Array.from({ length: 300 }, (_, index) => (index * 7 + 3) & 0xff);

test("the pulses are twice ADR-1005's half-periods and are told apart at 442 and 605 cycles", () => {
  assert.deepEqual([SHORT, MEDIUM, LONG], [2 * 180, 2 * 262, 2 * 344]);
  assert.equal([441, 442, 605, 606].map(pulseType).join(''), 'SMML');
  assert.deepEqual([LEADER, BLOCK_LEADER, GAP], [27136, 6656, 60]);
});

test('a byte is a marker, eight bits from bit 0 up and an odd parity bit', () => {
  const block = encodeBlock([0x22, 0x07], { leader: 0, gap: 0 });
  // $89, the countdown's first byte, has three ones, so its parity bit is 0.
  assert.equal(types(block.slice(0, 20)), 'LM' + 'MS' + 'SM' + 'SM' + 'MS' + 'SM' + 'SM' + 'SM' + 'MS' + 'SM');
  // $22 has two ones and a parity bit of 1; $07 has three and a parity bit of 0.
  assert.equal(types(block.slice(180 + 18, 200)), 'MS');
  assert.equal(types(block.slice(200 + 18, 220)), 'SM');
});

test('a block is a leader and two copies, each a countdown, the payload, its checksum, a long pulse and a gap', () => {
  const block = encodeBlock([1, 2, 4], { leader: 5, gap: 4 });
  const copy = (9 + 3 + 1) * 20;
  assert.equal(block.length, 5 + 2 * (copy + 1 + 4));
  assert.equal(types(block.slice(0, 5)), 'SSSSS');
  assert.equal(types(block.slice(5 + copy, 5 + copy + 5)), 'LSSSS');
  assert.equal(types(block.slice(-5)), 'LSSSS');
  assert.deepEqual(decodeTape(block), [
    { leader: 5, second: false, payload: Uint8Array.of(1, 2, 4), checksum: true, parity: 0, ended: true },
    { leader: 4, second: true, payload: Uint8Array.of(1, 2, 4), checksum: true, parity: 0, ended: true },
  ]);
  assert.equal(decodeTape(encodeBlock([], { leader: 3, gap: 0 }))[1].ended, false);
});

test('a header is 192 bytes: the type, two addresses, up to 187 characters of name and spaces', () => {
  const header = tapeHeader({ type: 3, start: 0xc000, end: 0xc123, name: 'A NAME OF TWENTY CHARS' });
  assert.equal(header.length, 192);
  assert.deepEqual([...header.subarray(0, 5)], [3, 0x00, 0xc0, 0x23, 0xc1]);
  assert.equal(String.fromCharCode(...header.subarray(5, 27)), 'A NAME OF TWENTY CHARS');
  assert.ok(header.subarray(27).every((byte) => byte === 0x20));
  assert.ok(tapeHeader({ name: 'N'.repeat(188) }).subarray(5).every((byte) => byte === 0x4e));
});

test('what the encoder writes decodes to the same program', () => {
  const tape = encodeProgram({ name: 'HELLO', start: 0x0801, bytes: PROGRAM });
  assert.deepEqual(decodeTape(tape).map((copy) => [copy.leader, copy.second, copy.payload.length]),
    [[LEADER, false, 192], [GAP, true, 192], [BLOCK_LEADER + GAP, false, 300], [GAP, true, 300]]);
  assert.deepEqual(decodePrograms(tape),
    [{ type: 1, start: 0x0801, end: 0x0801 + 300, name: 'HELLO', bytes: PROGRAM }]);
  const two = tape.concat(encodeProgram({ name: 'CODE', start: 0xc000, bytes: [0x60], type: 3, leader: 100 }));
  assert.deepEqual(decodePrograms(two).map((program) => [program.type, program.name, program.bytes.length]),
    [[1, 'HELLO', 300], [3, 'CODE', 1]]);
  const long = encodeProgram({ name: 'A NAME OF TWENTY CHARS', start: 0xc000, bytes: [0x60], leader: 100 });
  assert.equal(decodePrograms(long)[0].name, 'A NAME OF TWENTY CHARS');
});

test('a damaged copy is told by its parity and checksum, and the other copy gives the program', () => {
  const options = { name: 'X', start: 0x1000, bytes: PROGRAM, leader: 50, blockLeader: 20, gap: 8 };
  const sound = encodeProgram(options);
  const data = sound.length - 2 * ((9 + 300 + 1) * 20 + 1 + 8);
  // Bit 0 of the first payload byte of the data block's first copy, turned over.
  const flipped = [...sound];
  const bit = data + 9 * 20 + 2;
  [flipped[bit], flipped[bit + 1]] = [flipped[bit + 1], flipped[bit]];
  assert.deepEqual(decodeTape(flipped).map((copy) => [copy.checksum, copy.parity]),
    [[true, 0], [true, 0], [false, 1], [true, 0]]);
  assert.deepEqual(decodePrograms(flipped)[0].bytes, PROGRAM);
  // The same bit of the second copy too: no copy of the data block is sound.
  const second = bit + (9 + 300 + 1) * 20 + 1 + 8;
  [flipped[second], flipped[second + 1]] = [flipped[second + 1], flipped[second]];
  assert.equal(decodePrograms(flipped)[0].bytes, null);
  // A pulse that is no bit ends the copy there.
  const cut = [...sound];
  cut[bit] = LONG;
  assert.deepEqual(decodeTape(cut).map((copy) => [copy.second, copy.checksum]),
    [[false, true], [true, true], [true, true]]);
  assert.deepEqual(decodePrograms(cut)[0].bytes, PROGRAM);
});

test('the encoder damages the first copy or both copies of the header or the data block', () => {
  const options = { name: 'X', start: 0x1000, bytes: PROGRAM, leader: 50, blockLeader: 20, gap: 8 };
  const program = { type: 1, start: 0x1000, end: 0x1000 + 300, name: 'X', bytes: PROGRAM };
  const sound = decodeTape(encodeProgram(options));
  for (const [damage, damaged, programs] of [
    [{}, [], [program]],
    [{ damageHeader: 'none', damageData: 'none' }, [], [program]],
    [{ damageHeader: 'first' }, [0], [program]],
    [{ damageHeader: 'both' }, [0, 1], []],
    [{ damageData: 'first' }, [2], [program]],
    [{ damageData: 'both' }, [2, 3], [{ ...program, bytes: null }]],
    [{ damageHeader: 'first', damageData: 'both' }, [0, 2, 3], [{ ...program, bytes: null }]],
  ]) {
    const tape = encodeProgram({ ...options, ...damage });
    // A damaged copy differs from a sound one in its third byte, inverted, and in its checksum, and in nothing else.
    const expected = sound.map((copy, index) => {
      if (!damaged.includes(index)) return copy;
      return { ...copy, payload: copy.payload.with(2, copy.payload[2] ^ 0xff), checksum: false };
    });
    assert.deepEqual(decodeTape(tape), expected, JSON.stringify(damage));
    assert.deepEqual(decodePrograms(tape), programs, JSON.stringify(damage));
  }
});

test('damage reaches the last byte of a short payload, and what the encoder cannot damage throws', () => {
  const [first, second] = decodeTape(encodeBlock([0x60], { leader: 5, gap: 4, damage: 'first' }));
  assert.deepEqual([[...first.payload], first.checksum, first.parity], [[0x9f], false, 0]);
  assert.deepEqual([[...second.payload], second.checksum, second.parity], [[0x60], true, 0]);
  assert.throws(() => encodeBlock([], { damage: 'first' }), RangeError);
  assert.throws(() => encodeBlock([1], { damage: 'second' }), RangeError);
  assert.throws(() => encodeProgram({ start: 0x1000, bytes: [1], damageHeader: true }), RangeError);
});

test('a spoiled byte has a wrong parity bit, another value or pulses that are no byte', () => {
  const sound = encodeBlock(PROGRAM, { leader: 50, gap: 20 });
  // Payload byte 10 of the first copy, behind the leader and the nine bytes of the countdown.
  const first = 50 + (9 + 10) * 20;
  const spoiled = (fault) => {
    const tape = [...sound];
    spoilByte(tape, first, fault);
    // The byte's other pulses, and those of every other byte, stay as they were.
    const changed = tape.flatMap((pulse, at) => (pulse === sound[at] ? [] : [at - first]));
    const [copy] = decodeTape(tape);
    return [changed, copy.payload.length, copy.payload[10], copy.checksum, copy.parity];
  };
  assert.deepEqual(spoiled('parity'), [[18, 19], 300, PROGRAM[10], true, 1]);
  assert.deepEqual(spoiled('value'), [[2, 3, 4, 5], 300, PROGRAM[10] ^ 3, false, 0]);
  // The decoder ends a copy at a byte it can't read: its bytes before that one, the last of them as the checksum.
  assert.deepEqual(spoiled('pulse').slice(0, 2), [[4], 9]);
  assert.deepEqual(spoiled('mark').slice(0, 2), [[0], 9]);
  assert.throws(() => spoiled('damage'), RangeError);
});

test('the encoder ends a tape with a block of a blank header of type 5, behind a leader like the first', () => {
  const options = { name: 'LAST', start: 0x0801, bytes: PROGRAM };
  const plain = encodeProgram(options);
  assert.deepEqual(encodeProgram({ ...options, endOfTape: false }), plain);
  const ended = encodeProgram({ ...options, endOfTape: true });
  assert.deepEqual(ended.slice(0, plain.length), plain);
  const blank = Uint8Array.from([5, 0, 0, 0, 0, ...new Array(187).fill(0x20)]);
  assert.deepEqual(decodeTape(ended.slice(plain.length)), [
    { leader: LEADER, second: false, payload: blank, checksum: true, parity: 0, ended: true },
    { leader: GAP, second: true, payload: blank, checksum: true, parity: 0, ended: true },
  ]);
  assert.deepEqual(decodePrograms(ended), decodePrograms(plain));
  // The block takes the tape's own leader and gap, and no damage from the program's blocks.
  const short = { ...options, leader: 50, blockLeader: 20, gap: 8, damageHeader: 'both', damageData: 'both' };
  const copies = decodeTape(encodeProgram({ ...short, endOfTape: true })).slice(4);
  assert.deepEqual(copies.map((copy) => [copy.leader, copy.payload[0], copy.checksum]), [[58, 5, true], [8, 5, true]]);
});

test('the decoder reads the layout ADR-1023 gives SAVE', () => {
  // A long pulse and 80 short ones after each copy, 27,136 short pulses before each header's block, the end-of-tape
  // header's too, and 6,656 before the program's.
  const gap = 80;
  const tape = encodeProgram({ name: 'SAVED', start: 0x0801, bytes: PROGRAM, leader: 27136, blockLeader: 6656, gap })
    .concat(encodeBlock(tapeHeader({ type: 5 }), { leader: 27136, gap }));
  // ADR-1056's silence before a block stands in the 80th pulse of the gap before it: the last pulse of the header's
  // block and of the program's, whose copies are 202 and 310 bytes.
  const header = 27136 + 2 * (202 * 20 + 81);
  const program = header + 6656 + 2 * (310 * 20 + 81);
  tape[header - 1] += QUIET;
  tape[program - 1] += QUIET;
  // The gap after the header's first copy begins with the end-of-data marker, long then short.
  const end = 27136 + 202 * 20;
  assert.equal(types(tape.slice(end, end + 83)), 'L' + 'S'.repeat(80) + 'LM');
  // A silence ends as a long pulse, so the leader behind it is counted from there.
  assert.deepEqual(
    decodeTape(tape).map((copy) => [copy.leader, copy.second, copy.payload.length, copy.checksum, copy.ended]),
    [
      [27136, false, 192, true, true], [80, true, 192, true, true],
      [6656, false, 300, true, true], [80, true, 300, true, true],
      [27136, false, 192, true, true], [80, true, 192, true, true],
    ],
  );
  assert.deepEqual(decodePrograms(tape),
    [{ type: 1, start: 0x0801, end: 0x0801 + 300, name: 'SAVED', bytes: PROGRAM }]);
});

test('the decoder reads other gaps, a second copy without one, a silence and other pulse lengths', () => {
  // The second copy straight after the first's end-of-data marker, a long and a short pulse.
  const close = encodeBlock(PROGRAM, { leader: 100, gap: 1 }).concat([LONG], shorts(60));
  assert.deepEqual(decodeTape(close).map((copy) => [copy.leader, copy.second, copy.checksum, copy.ended]),
    [[100, false, true, true], [1, true, true, true]]);
  // Simon's guide gives a gap of $50 short pulses, and SID Preservation 0.4 seconds of silence after a header.
  const header = encodeBlock(tapeHeader({ start: 0x0801, end: 0x0801 + 300, name: 'GAPS' }), { leader: 100, gap: 80 });
  const tape = header.concat([400000], encodeBlock(PROGRAM, { leader: 100, gap: 80 }));
  assert.deepEqual(decodePrograms(tape), [{ type: 1, start: 0x0801, end: 0x0801 + 300, name: 'GAPS', bytes: PROGRAM }]);
  // A tape that runs a tenth fast or slow, and SID Preservation's .tap pulses: $30, $42 and $56, eight cycles each.
  const tap = { S: 0x30 * 8, M: 0x42 * 8, L: 0x56 * 8 };
  for (const change of [(pulse) => pulse * 0.9, (pulse) => pulse * 1.1, (pulse) => tap[pulseType(pulse)]]) {
    assert.deepEqual(decodePrograms(tape.map(change))[0].bytes, PROGRAM);
  }
});

test('a copy cut short that passes its checksum is not taken for its block', () => {
  const zeros = new Uint8Array(300);
  const options = { name: 'AC', start: 0x1000, leader: 50, blockLeader: 20, gap: 8 };
  const blank = encodeProgram({ ...options, bytes: zeros });
  // A bad pulse in byte 100 of the data block's first copy: the zeros before it pass as a payload of their own.
  blank[blank.length - 2 * ((9 + 300 + 1) * 20 + 1 + 8) + (9 + 100) * 20 + 2] = LONG;
  const cut = decodeTape(blank)[2];
  assert.deepEqual([cut.payload.length, cut.checksum, cut.parity, cut.ended], [99, true, 0, false]);
  assert.deepEqual(decodePrograms(blank)[0].bytes, zeros);
  // The same in the header's first copy: its first seven bytes cancel under exclusive-or, as pairs of spaces do.
  const headed = encodeProgram({ ...options, bytes: [1, 2, 3] });
  headed[50 + (9 + 23) * 20 + 2] = LONG;
  const short = decodeTape(headed)[0];
  assert.deepEqual([short.payload.length, short.checksum, short.parity], [22, true, 0]);
  assert.deepEqual(decodePrograms(headed)[0].bytes, Uint8Array.of(1, 2, 3));
});
