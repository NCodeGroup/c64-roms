// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The test machine's 1541 (docs/designs/own-roms/simulator.md, section "Drive"): a 6502 with 2 KB of RAM, two VIAs
// wired to the serial bus and to a disk turning under the head, and the 16 KB ROM it is given.

import { SerialBus } from './c64.mjs';
import { Cpu6502 } from './cpu6502.mjs';
import { NO_BYTE } from './gcr.mjs';
import { Via6522 } from './via6522.mjs';

const MAX_HALF_TRACK = 83;
const LAST_READABLE_HALF_TRACK = 68;

// The cycles one byte takes to pass the head on a track (1 to 35, and 36 or more past the last one).
function byteTime(track) {
  if (track <= 17) return 26;
  if (track <= 24) return 28;
  if (track <= 30) return 30;
  return 32;
}

// The bit rate the ROM must select for a track.
function bitRateOf(track) {
  if (track <= 17) return 3;
  if (track <= 24) return 2;
  if (track <= 30) return 1;
  return 0;
}

export class Drive1541 {
  constructor({ rom, device = 8, bus = new SerialBus(), disk = null, writeProtected = false }) {
    this.rom = rom;
    this.device = device;
    this.bus = bus;
    this.disk = disk;
    this.writeProtected = writeProtected;
    this.ram = new Uint8Array(0x800);
    this.halfTrack = 34;
    this.position = 0;
    this.byteCount = 0;
    this.cpu = new Cpu6502({
      read: (address) => this.read(address),
      write: (address, value) => this.write(address, value),
    });
    this.via1 = new Via6522({
      readB: () => this.readPortB1(),
      writeB: (value) => this.writePortB1(value),
    });
    this.via2 = new Via6522({
      readA: () => ((this.via2.acr & 0x01) !== 0 ? this.lastByte : 0x00),
      readB: () => this.readPortB2(),
      writeB: (value) => this.writePortB2(value),
    });
    this.resetState();
  }

  // The state `reset()` sets, bar the CPU's.
  resetState() {
    this.via1.reset();
    this.via2.reset();
    this.cycles = 0;
    this.lastPhase = 0;
    this.motor = false;
    this.led = false;
    this.bitRate = 0;
    this.dataPull = false;
    this.atna = false;
    this.bus.driveClk = false;
    this.lastByte = 0;
    this.runLength = 0;
    this.sync = false;
    this.shift = 0;
    this.cellWritten = false;
    this.cellRead = false;
    this.lastAtn = this.bus.atnLow;
    this.watchBus();
  }

  reset() {
    this.resetState();
    this.cpu.reset();
  }

  read(address) {
    if (address < 0x0800) return this.ram[address];
    if (address >= 0x1800 && address <= 0x180f) return this.via1.read(address & 15);
    if (address >= 0x1c00 && address <= 0x1c0f) return this.via2.read(address & 15);
    if (address >= 0x8000) return this.rom[address & 0x3fff];
    return 0xff;
  }

  write(address, value) {
    if (address < 0x0800) this.ram[address] = value;
    else if (address >= 0x1800 && address <= 0x180f) this.via1.write(address & 15, value);
    else if (address >= 0x1c00 && address <= 0x1c0f) this.via2.write(address & 15, value);
  }

  readPortB1() {
    const { bus } = this;
    return 0x1a | (bus.dataLow ? 1 : 0) | (bus.clkLow ? 4 : 0) | ((this.device - 8) << 5) | (bus.atnLow ? 0x80 : 0);
  }

  writePortB1(value) {
    this.dataPull = (value & 0x02) !== 0;
    this.bus.driveClk = (value & 0x08) !== 0;
    this.atna = (value & 0x10) !== 0;
    this.watchBus();
  }

  readPortB2() {
    return 0x6f | (this.disk && !this.writeProtected ? 0x10 : 0) | (this.sync ? 0 : 0x80);
  }

  writePortB2(value) {
    const phase = value & 3;
    if (phase === ((this.lastPhase + 1) & 3)) this.halfTrack = Math.min(this.halfTrack + 1, MAX_HALF_TRACK);
    else if (phase === ((this.lastPhase + 3) & 3)) this.halfTrack = Math.max(this.halfTrack - 1, 0);
    this.lastPhase = phase;
    this.motor = (value & 0x04) !== 0;
    this.led = (value & 0x08) !== 0;
    this.bitRate = (value >> 5) & 3;
  }

  /** Brings the drive up to date with the bus lines: the answer to ATN, CA1 and the interrupt line. */
  watchBus() {
    const { bus } = this;
    // CA1 is high while ATN is low: PCR bit 0 set makes ATN going low its active edge, and clear, ATN going high.
    const edge = (this.via1.pcr & 0x01) !== 0;
    if (bus.atnLow !== this.lastAtn && bus.atnLow === edge) this.via1.ca1();
    this.lastAtn = bus.atnLow;
    bus.driveData = this.dataPull || bus.atnLow !== this.atna;
    this.cpu.irq = this.via1.irq || this.via2.irq;
  }

  // Turns the disk by `cycles` cycles, passing a cell each time a byte's time is up. The head writes while VIA 2 holds
  // CB2 low: `cellWritten` and `cellRead` say whether it wrote and whether it read in the cell that is passing, and
  // `shift` is the byte it writes there, which it took from port A when the cell began.
  turn(cycles) {
    if (!this.motor) return;
    const writing = this.via2.cb2 === false;
    if (writing) this.cellWritten = true;
    else this.cellRead = true;
    this.byteCount += cycles;
    for (;;) {
      const track = (this.halfTrack >> 1) + 1;
      const time = byteTime(track);
      if (this.byteCount < time) break;
      this.byteCount -= time;
      const ring = this.disk && (this.halfTrack & 1) === 0 && this.halfTrack <= LAST_READABLE_HALF_TRACK
        ? this.disk[this.halfTrack >> 1] : null;
      const rated = this.bitRate === bitRateOf(track);
      const ready = this.via2.ca2 === true;
      if (this.cellWritten) {
        // A cell holds the byte only when the head wrote all of it, at the track's bit rate.
        if (ring && !this.writeProtected) {
          ring[this.position % ring.length] = rated && !this.cellRead ? this.shift : NO_BYTE;
        }
        this.lastByte = 0;
        this.runLength = 0;
        this.sync = false;
        if (ready) this.cpu.setOverflow();
      } else if (ring && rated) {
        this.lastByte = ring[this.position % ring.length];
        this.runLength = this.lastByte === 0xff ? this.runLength + 1 : 0;
        this.sync = this.runLength >= 2;
        if (!this.sync && ready) this.cpu.setOverflow();
      } else {
        this.lastByte = 0;
        this.runLength = 0;
        this.sync = false;
      }
      this.shift = this.via2.ora & this.via2.ddra;
      this.position += 1;
      // A cell that none of these cycles reach counts as neither written nor read until the next instruction.
      this.cellWritten = writing && this.byteCount > 0;
      this.cellRead = !writing && this.byteCount > 0;
    }
  }

  /** Runs one instruction (or takes one interrupt) and returns the cycles it took. */
  step() {
    this.watchBus();
    const taken = this.cpu.step();
    this.cycles += taken;
    this.via1.tick(taken);
    this.via2.tick(taken);
    this.turn(taken);
    this.watchBus();
    return taken;
  }
}
