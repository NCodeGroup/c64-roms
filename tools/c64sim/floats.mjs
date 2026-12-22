// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// BASIC's floating-point numbers for the ROM tests (docs/designs/own-roms/simulator.md, section "BASIC's Numbers"):
// written to and read from memory, where a number is 5 bytes, and the two accumulators, where it is 6. The format is
// the one Microsoft's source describes under "THE FLOATING POINT FORMAT IS AS FOLLOWS"
// (vendor/ms-basic/m6502.asm), with a mantissa of 32 bits.

// The accumulators in page zero: the exponent, the mantissa's four bytes, high first, and the sign.
const FAC1 = 0x61;
const FAC2 = 0x69;
// Bit 7 is set when the accumulators' signs differ: the arithmetic routines that take both read it.
const SIGNS = 0x6f;
// FAC1's mantissa goes on for 8 bits here, which the arithmetic routines round away when they store a number.
const ROUNDING = 0x70;

const EXPONENT_BIAS = 128;
const MANTISSA = 2 ** 32;

/**
 * The 5 bytes BASIC keeps a number in: the exponent plus 128, then the mantissa, high byte first, with the sign in
 * place of its first bit, which is always 1. Rounds to 32 bits, and throws for a number BASIC can't hold.
 */
export function packFloat(value) {
  if (!Number.isFinite(value)) throw new RangeError(`BASIC holds no ${value}`);
  if (value === 0) return new Uint8Array(5);
  let exponent = 0;
  let fraction = Math.abs(value);
  for (; fraction >= 1; exponent += 1) fraction /= 2;
  for (; fraction < 0.5; exponent -= 1) fraction *= 2;
  let mantissa = Math.round(fraction * MANTISSA);
  if (mantissa === MANTISSA) {
    mantissa /= 2;
    exponent += 1;
  }
  const biased = exponent + EXPONENT_BIAS;
  if (biased < 1 || biased > 255) throw new RangeError(`BASIC holds no ${value}`);
  const bytes = new Uint8Array(5);
  new DataView(bytes.buffer).setUint32(1, mantissa);
  bytes[0] = biased;
  if (value > 0) bytes[1] &= 0x7f;
  return bytes;
}

/** The number that 5 bytes of memory hold. An exponent byte of 0 is the number 0, whatever follows it. */
export function unpackFloat(bytes) {
  if (bytes.length !== 5) throw new RangeError(`a number in memory is 5 bytes, not ${bytes.length}`);
  return numberOf(bytes[0], [bytes[1] | 0x80, bytes[2], bytes[3], bytes[4]], bytes[1]);
}

function numberOf(biased, mantissa, sign) {
  if (biased === 0) return 0;
  const magnitude = mantissa.reduce((sum, byte) => sum * 256 + byte, 0) * 2 ** (biased - EXPONENT_BIAS - 32);
  return sign & 0x80 ? -magnitude : magnitude;
}

/** Writes a number to the machine's RAM as BASIC stores it, 5 bytes from `address`. */
export function writeFloat(machine, address, value) {
  machine.c64.ram.set(packFloat(value), address);
}

/** The number in the 5 bytes from `address`, as the C64's CPU reads them: a constant in a ROM too. */
export function readFloat(machine, address) {
  return unpackFloat([0, 1, 2, 3, 4].map((at) => machine.c64.read(address + at)));
}

function writeAccumulator(machine, base, value) {
  const [biased, high, ...rest] = packFloat(value);
  machine.c64.ram.set([biased, biased === 0 ? 0 : high | 0x80, ...rest, high & 0x80 ? 0xff : 0], base);
}

function readAccumulator(machine, base) {
  const [biased, ...rest] = machine.c64.ram.subarray(base, base + 6);
  return numberOf(biased, rest.slice(0, 4), rest[4]);
}

/** Puts a number in FAC1, `$61` to `$66`, and clears its rounding byte, `$70`. */
export function writeFac1(machine, value) {
  writeAccumulator(machine, FAC1, value);
  machine.c64.ram[ROUNDING] = 0;
}

/** The number in FAC1, without the bits of its rounding byte. */
export function readFac1(machine) {
  return readAccumulator(machine, FAC1);
}

/** Puts a number in FAC2, `$69` to `$6E`. */
export function writeFac2(machine, value) {
  writeAccumulator(machine, FAC2, value);
}

/** The number in FAC2. */
export function readFac2(machine) {
  return readAccumulator(machine, FAC2);
}

/**
 * Sets up a routine that takes both accumulators, such as FADDT: FAC1, FAC2 and `$6F`, which compares their signs.
 * Returns the registers to call it with: A is FAC1's exponent byte, and the zero flag must match it.
 */
export function writeFacs(machine, fac1, fac2) {
  const { ram, cpu } = machine.c64;
  writeFac1(machine, fac1);
  writeFac2(machine, fac2);
  ram[SIGNS] = ram[FAC1 + 5] ^ ram[FAC2 + 5];
  cpu.z = ram[FAC1] === 0;
  return { a: ram[FAC1] };
}
