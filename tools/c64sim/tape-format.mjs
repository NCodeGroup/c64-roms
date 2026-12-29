// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The published Datassette format (docs/designs/own-roms/simulator.md, section "The tape format"): a tape is a list
// of pulses, each the cycles from one falling edge of the read line to the next. An encoder writes a block or a
// program as such a list and a decoder reads one back, both from the published descriptions the annex names.

// A pulse's length in cycles: the C64-Wiki's 352, 512 and 672 microseconds at 1,022,727 Hz, as ADR-1005 works them out.
// SAVE writes SID Preservation's 384, 528 and 688 (ADR-1061).
export const SHORT = 360;
export const MEDIUM = 524;
export const LONG = 688;

// The short pulses before a file's first block, before each later block, and after each copy's long pulse.
export const LEADER = 0x6a00;
export const BLOCK_LEADER = 0x1a00;
export const GAP = 60;

// ADR-1056's silence before each block that SAVE writes, in cycles: tape_quiet in roms/kernal/tape.asm from its jsr to
// its rts, 219 turns of 1,796 cycles less 1 and 16 around them. The encoder writes none.
export const QUIET = 393339;

const HEADER_LENGTH = 192;
// A header's name fills it behind the type and the two addresses.
const NAME_LENGTH = HEADER_LENGTH - 5;
const COUNTDOWN = 9;

// What an encoder can damage, each at the index that is its number of damaged copies, and the payload byte it
// inverts there: the start address's high byte in a header and the first line number's low byte in a BASIC program.
const DAMAGES = ['none', 'first', 'both'];
const DAMAGED_BYTE = 2;

/** 'S', 'M' or 'L' for a pulse of `cycles` cycles, by ADR-1005's thresholds. */
export function pulseType(cycles) {
  if (cycles < 442) return 'S';
  return cycles <= 605 ? 'M' : 'L';
}

// A byte is a marker of long then medium, eight bits from bit 0 up and a bit that makes the count of ones odd. A 0
// bit is short then medium and a 1 bit medium then short.
function putByte(pulses, byte) {
  pulses.push(LONG, MEDIUM);
  let parity = 1;
  for (let bit = 0; bit < 8; bit += 1) {
    const one = (byte >> bit) & 1;
    parity ^= one;
    if (one) pulses.push(MEDIUM, SHORT);
    else pulses.push(SHORT, MEDIUM);
  }
  if (parity) pulses.push(MEDIUM, SHORT);
  else pulses.push(SHORT, MEDIUM);
}

/**
 * A block's pulses: `leader` short ones, then twice a countdown, the payload, its checksum, a long pulse and a gap.
 * `damage` is 'none', 'first' or 'both': a damaged copy has one payload byte inverted, with the parity bit of the
 * byte as written, so its checksum fails and its parity holds.
 */
export function encodeBlock(payload, { leader = BLOCK_LEADER, gap = GAP, damage = 'none' } = {}) {
  if (!DAMAGES.includes(damage)) throw new RangeError(`damage must be one of ${DAMAGES.join(', ')}`);
  if (damage !== 'none' && payload.length === 0) throw new RangeError('an empty payload has no byte to damage');
  const damagedCopies = DAMAGES.indexOf(damage);
  const damagedIndex = Math.min(DAMAGED_BYTE, payload.length - 1);
  const pulses = new Array(leader).fill(SHORT);
  for (const [copy, first] of [0x89, 0x09].entries()) {
    for (let count = 0; count < COUNTDOWN; count += 1) putByte(pulses, first - count);
    let checksum = 0;
    for (const [index, byte] of payload.entries()) {
      putByte(pulses, copy < damagedCopies && index === damagedIndex ? byte ^ 0xff : byte);
      checksum ^= byte;
    }
    putByte(pulses, checksum);
    pulses.push(LONG);
    for (let count = 0; count < gap; count += 1) pulses.push(SHORT);
  }
  return pulses;
}

/**
 * Spoils, in place, the byte of a copy whose long pulse is at `first`. 'parity' swaps the two pulses of its parity bit
 * and 'value' those of bit 0 and those of bit 1, so it reads as another byte with a right parity bit. 'pulse' makes the
 * first pulse of bit 1 long and 'mark' makes the byte's long pulse a medium one, so neither reads as a byte.
 */
export function spoilByte(pulses, first, fault) {
  const swap = (at) => { [pulses[at], pulses[at + 1]] = [pulses[at + 1], pulses[at]]; };
  if (fault === 'parity') {
    swap(first + 18);
  } else if (fault === 'value') {
    swap(first + 2);
    swap(first + 4);
  } else if (fault === 'pulse') {
    pulses[first + 4] = LONG;
  } else if (fault === 'mark') {
    pulses[first] = MEDIUM;
  } else {
    throw new RangeError(`fault must be 'parity', 'value', 'pulse' or 'mark', not ${fault}`);
  }
}

/** A header's 192 bytes: the type, the start address, the address after the last byte, 187 of name and spaces. */
export function tapeHeader({ type = 1, start = 0, end = 0, name = '' } = {}) {
  const header = new Uint8Array(HEADER_LENGTH).fill(0x20);
  header.set([type, start & 0xff, start >> 8, end & 0xff, end >> 8]);
  header.set(Array.from(name.slice(0, NAME_LENGTH), (char) => char.charCodeAt(0) & 0xff), 5);
  return header;
}

/**
 * A program's pulses: its header block, then its bytes as one block, each damaged as `encodeBlock` says. With
 * `endOfTape`, the end-of-tape block follows, a blank header of type 5 behind a leader as long as the first header's.
 */
export function encodeProgram({
  name = '', start, bytes, type = 1, leader = LEADER, blockLeader = BLOCK_LEADER, gap, damageHeader, damageData,
  endOfTape = false,
}) {
  const header = tapeHeader({ type, start, end: start + bytes.length, name });
  const program = encodeBlock(header, { leader, gap, damage: damageHeader })
    .concat(encodeBlock(bytes, { leader: blockLeader, gap, damage: damageData }));
  return endOfTape ? program.concat(encodeBlock(tapeHeader({ type: 5 }), { leader, gap })) : program;
}

// The byte whose marker is at `index`, as { value, odd }, or null when one of its nine pairs is no bit.
function readByte(types, index) {
  let value = 0;
  let ones = 0;
  for (let bit = 0; bit < 9; bit += 1) {
    const pair = types[index + 2 + 2 * bit] + types[index + 3 + 2 * bit];
    if (pair !== 'SM' && pair !== 'MS') return null;
    if (pair === 'MS') {
      ones += 1;
      if (bit < 8) value |= 1 << bit;
    }
  }
  return { value, odd: ones % 2 === 1 };
}

/**
 * The copies on a tape, in order, each `{ leader, second, payload, checksum, parity, ended }`: a run of bytes that
 * begins with a countdown. Every pulse outside such a run is passed over.
 */
export function decodeTape(pulses) {
  const types = Array.from(pulses, pulseType);
  const copies = [];
  let leader = 0;
  let index = 0;
  while (index < types.length) {
    if (types[index] === 'S') {
      leader += 1;
      index += 1;
      continue;
    }
    const bytes = [];
    let parity = 0;
    while (types[index] === 'L' && types[index + 1] === 'M') {
      const byte = readByte(types, index);
      if (!byte) break;
      bytes.push(byte.value);
      if (!byte.odd) parity += 1;
      index += 20;
    }
    const second = bytes[0] === 0x09;
    const counted = bytes.length > COUNTDOWN &&
      bytes.slice(0, COUNTDOWN).every((byte, count) => byte === (second ? 0x09 : 0x89) - count);
    if (counted) {
      const payload = Uint8Array.from(bytes.slice(COUNTDOWN, -1));
      const checksum = payload.reduce((sum, byte) => sum ^ byte, 0) === bytes.at(-1);
      const ended = types[index] === 'L' && types[index + 1] === 'S';
      copies.push({ leader, second, payload, checksum, parity, ended });
    }
    if (bytes.length === 0) index += 1;
    leader = 0;
  }
  return copies;
}

/**
 * The programs on a tape: `{ type, start, end, name, bytes }` for each header of type 1 or 3, with `bytes` the
 * payload of the block after it, or null. A block's payload is that of its first copy whose checksum and parity hold
 * and whose length is the block's: 192 bytes for a header, `end - start` for a program. A copy cut short at a bad
 * pulse can pass its checksum, and its length gives it away.
 */
export function decodePrograms(pulses) {
  const blocks = [];
  for (const copy of decodeTape(pulses)) {
    if (!copy.second || blocks.length === 0 || blocks.at(-1).closed) blocks.push({ sound: [], closed: false });
    const block = blocks.at(-1);
    if (copy.second) block.closed = true;
    if (copy.checksum && copy.parity === 0) block.sound.push(copy.payload);
  }
  const programs = [];
  for (let index = 0; index < blocks.length; index += 1) {
    const header = blocks[index].sound.find((payload) => payload.length === HEADER_LENGTH);
    if (!header || (header[0] !== 1 && header[0] !== 3)) continue;
    const start = header[1] | (header[2] << 8);
    const end = header[3] | (header[4] << 8);
    const name = String.fromCharCode(...header.subarray(5)).replace(/ +$/, '');
    index += 1;
    const bytes = blocks[index]?.sound.find((payload) => payload.length === ((end - start) & 0xffff)) ?? null;
    programs.push({ type: header[0], start, end, name, bytes });
  }
  return programs;
}
