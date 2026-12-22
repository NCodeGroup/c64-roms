// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The 1541's group code and a disk's tracks as the head reads them (docs/designs/own-roms/simulator.md, section
// "Drive"): `encodeGcr` and `decodeGcr` turn 4 bytes into 5 and back, and `diskFromD64` gives each of a .d64's 35
// tracks as a ring of group-coded bytes with its sync runs, header blocks and data blocks. `blankDisk` gives an
// unformatted disk, `sectorsOfRing` the sectors a ring holds, and `d64FromDisk` a disk's .d64. `bitRateOf` and
// `byteTime` give a track's bit rate and the time a byte takes on it.

import { IMAGE_SIZE, sectorsOnTrack } from '../d64-write.mjs';

const CODES = [
  0b01010, 0b01011, 0b10010, 0b10011, 0b01110, 0b01111, 0b10110, 0b10111,
  0b01001, 0b11001, 0b11010, 0b11011, 0b01101, 0b11101, 0b11110, 0b10101,
];

const SECTOR_SIZE = 256;
const TRACKS = 35;
const DIRECTORY_TRACK = 18;
const SYNC_LENGTH = 5;
const GAP_AFTER_HEADER = 9;
const GAP_AFTER_DATA = 9;
const HEADER_LENGTH = 10;
const BLOCK_LENGTH = 325;
// The first byte of a header block and of a data block.
const HEADER_MARK = 0x08;
const DATA_MARK = 0x07;
// The cycles a turn of the disk takes (ADR-1019).
const TURN = 200000;

/** What a cell of a ring holds that holds no byte: on an unformatted track, and where the head wrote part of a cell. */
export const NO_BYTE = 0x00;

/** The bit rate of a track (1 to 35, and 36 or more past the last one), which the ROM must select to read it. */
export function bitRateOf(track) {
  if (track <= 17) return 3;
  if (track <= 24) return 2;
  if (track <= 30) return 1;
  return 0;
}

/** The cycles one byte takes to pass the head on a track: 26, 28, 30 and 32 at the bit rates 3, 2, 1 and 0. */
export function byteTime(track) {
  return 32 - 2 * bitRateOf(track);
}

/** Turns each 4 bytes into 5: every nybble, high first, becomes five bits, packed high bit first. */
export function encodeGcr(bytes) {
  if (bytes.length % 4 !== 0) throw new Error(`encodeGcr takes a multiple of 4 bytes, not ${bytes.length}`);
  const out = new Uint8Array((bytes.length / 4) * 5);
  let bits = 0;
  let count = 0;
  let at = 0;
  for (const byte of bytes) {
    for (const nybble of [byte >> 4, byte & 0x0f]) {
      bits = (bits << 5) | CODES[nybble];
      count += 5;
      while (count >= 8) {
        out[at] = (bits >> (count - 8)) & 0xff;
        at += 1;
        count -= 8;
      }
      bits &= (1 << count) - 1;
    }
  }
  return out;
}

// What `decodeGcr` throws on a five-bit code the table doesn't hold.
class UnknownCodeError extends Error {}

/** Turns each 5 bytes back into 4; throws on a five-bit code the table doesn't hold. */
export function decodeGcr(bytes) {
  if (bytes.length % 5 !== 0) throw new Error(`decodeGcr takes a multiple of 5 bytes, not ${bytes.length}`);
  const nybbles = [];
  let bits = 0;
  let count = 0;
  for (const byte of bytes) {
    bits = (bits << 8) | byte;
    count += 8;
    while (count >= 5) {
      const code = (bits >> (count - 5)) & 0x1f;
      const nybble = CODES.indexOf(code);
      if (nybble < 0) {
        throw new UnknownCodeError(`group code ${code.toString(2).padStart(5, '0')} is not in the table`);
      }
      nybbles.push(nybble);
      count -= 5;
    }
    bits &= (1 << count) - 1;
  }
  const out = new Uint8Array(nybbles.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = (nybbles[2 * i] << 4) | nybbles[2 * i + 1];
  return out;
}

/** What `decodeGcr` gives, or null for bytes that hold a code the table lacks; any other error is thrown. */
export function tryDecodeGcr(bytes) {
  try {
    return decodeGcr(bytes);
  } catch (error) {
    if (error instanceof UnknownCodeError) return null;
    throw error;
  }
}

/** A disk image's 35 tracks as rings of group-coded bytes, index 0 for track 1. */
export function diskFromD64(bytes) {
  const offsets = [];
  let sectors = 0;
  for (let track = 1; track <= TRACKS; track += 1) {
    offsets.push(sectors);
    sectors += sectorsOnTrack(track);
  }
  // The disk's id is in the first sector of the directory's track.
  const directory = offsets[DIRECTORY_TRACK - 1] * SECTOR_SIZE;
  const id1 = bytes[directory + 0xa2];
  const id2 = bytes[directory + 0xa3];
  return offsets.map((first, index) => {
    const track = index + 1;
    const parts = [];
    for (let sector = 0; sector < sectorsOnTrack(track); sector += 1) {
      const at = (first + sector) * SECTOR_SIZE;
      const data = bytes.subarray(at, at + SECTOR_SIZE);
      const header = Uint8Array.of(HEADER_MARK, sector ^ track ^ id2 ^ id1, sector, track, id2, id1, 0x0f, 0x0f);
      const block = new Uint8Array(4 + SECTOR_SIZE);
      block[0] = DATA_MARK;
      block.set(data, 1);
      block[257] = data.reduce((sum, byte) => sum ^ byte, 0);
      parts.push(
        new Uint8Array(SYNC_LENGTH).fill(0xff), encodeGcr(header), new Uint8Array(GAP_AFTER_HEADER).fill(0x55),
        new Uint8Array(SYNC_LENGTH).fill(0xff), encodeGcr(block), new Uint8Array(GAP_AFTER_DATA).fill(0x55),
      );
    }
    const ring = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let position = 0;
    for (const part of parts) {
      ring.set(part, position);
      position += part.length;
    }
    return ring;
  });
}

// The whole bytes that pass the head in a turn of a track.
function trackLength(track) {
  return Math.floor(TURN / byteTime(track));
}

/** An unformatted disk: 35 rings that hold no byte, index 0 for track 1. */
export function blankDisk() {
  return Array.from({ length: TRACKS }, (_, index) => new Uint8Array(trackLength(index + 1)).fill(NO_BYTE));
}

/**
 * The sectors a ring holds, in the order their headers pass the head from the ring's first byte: each is
 * `{ track, sector, id1, id2, data, error }`, with `data` the sector's 256 bytes and `error` null, or `data` null and
 * `error` 'header checksum', 'no data block' or 'data checksum'. A block begins at the first byte that isn't `$FF`
 * after two or more that are, as the drive sees a sync mark, and may run over the ring's end onto its start.
 */
export function sectorsOfRing(ring) {
  const { length } = ring;
  const at = (index) => ring[((index % length) + length) % length];
  const take = (start, count) => Uint8Array.from({ length: count }, (_, offset) => at(start + offset));
  const starts = [];
  for (let index = 0; index < length; index += 1) {
    if (at(index) !== 0xff && at(index - 1) === 0xff && at(index - 2) === 0xff) starts.push(index);
  }
  const sectors = [];
  starts.forEach((start, index) => {
    const header = tryDecodeGcr(take(start, HEADER_LENGTH));
    if (!header || header[0] !== HEADER_MARK) return;
    const [, checksum, sector, track, id2, id1] = header;
    const found = { track, sector, id1, id2, data: null, error: null };
    const block = tryDecodeGcr(take(starts[(index + 1) % starts.length], BLOCK_LENGTH));
    if (checksum !== (sector ^ track ^ id2 ^ id1)) found.error = 'header checksum';
    else if (!block || block[0] !== DATA_MARK) found.error = 'no data block';
    else if (block[257] !== block.subarray(1, 257).reduce((sum, byte) => sum ^ byte, 0)) found.error = 'data checksum';
    else found.data = block.slice(1, 257);
    sectors.push(found);
  });
  return sectors;
}

/** A disk's 35 rings as the bytes of a .d64; throws, naming the first of them, when a sector doesn't decode. */
export function d64FromDisk(disk) {
  const image = new Uint8Array(IMAGE_SIZE);
  const bad = [];
  let at = 0;
  for (let track = 1; track <= TRACKS; track += 1) {
    const found = sectorsOfRing(disk[track - 1]).filter((entry) => entry.track === track);
    for (let sector = 0; sector < sectorsOnTrack(track); sector += 1) {
      const entries = found.filter((entry) => entry.sector === sector);
      const why = entries.length === 1 ? entries[0].error : `found ${entries.length} times`;
      if (why === null) image.set(entries[0].data, at);
      else bad.push(`${track}/${sector} (${why})`);
      at += SECTOR_SIZE;
    }
  }
  if (bad.length > 0) {
    throw new Error(`${bad.length} of ${IMAGE_SIZE / SECTOR_SIZE} sectors don't decode: ${bad.slice(0, 4).join(', ')}`);
  }
  return image;
}
