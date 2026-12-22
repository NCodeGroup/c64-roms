// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The test machine's RS-232 peer (docs/designs/own-roms/simulator.md, section "The RS-232 peer"): the device at the
// other end of the user port. It sends frames on the C64's Sin and receives those the C64 sends on Sout. A line is
// true while it is high, which is the idle level and a 1 bit; a start bit is low.

const PARITIES = ['none', 'odd', 'even', 'mark', 'space'];

export class Rs232Peer {
  constructor({ bitCycles, dataBits = 8, parity = 'none', stopBits = 1 }) {
    if (!(bitCycles > 0)) throw new RangeError('bitCycles must be a positive number of cycles');
    if (![5, 6, 7, 8].includes(dataBits)) throw new RangeError('dataBits must be 5, 6, 7 or 8');
    if (!PARITIES.includes(parity)) throw new RangeError(`parity must be one of ${PARITIES.join(', ')}`);
    if (![1, 2].includes(stopBits)) throw new RangeError('stopBits must be 1 or 2');
    this.bitCycles = bitCycles;
    this.dataBits = dataBits;
    this.parity = parity;
    this.stopBits = stopBits;
    this.sin = true;
    this.cells = [];
    this.cellLeft = 0;
    this.received = [];
    this.parityErrors = 0;
    this.framingErrors = 0;
    this.sout = true;
    this.samples = null;
    this.sampleIn = 0;
  }

  // The parity bit for data bits that hold `ones` ones.
  parityBit(ones) {
    if (this.parity === 'odd') return 1 - (ones % 2);
    if (this.parity === 'even') return ones % 2;
    return this.parity === 'mark' ? 1 : 0;
  }

  /** A frame's bit cells, 0 for low: the start bit, the data bits from bit 0 up, the parity bit and the stop bits. */
  frame(byte) {
    const cells = [0];
    let ones = 0;
    for (let bit = 0; bit < this.dataBits; bit += 1) {
      cells.push((byte >> bit) & 1);
      ones += (byte >> bit) & 1;
    }
    if (this.parity !== 'none') cells.push(this.parityBit(ones));
    for (let count = 0; count < this.stopBits; count += 1) cells.push(1);
    return cells;
  }

  /** Queues a frame for each byte, to send one after another. */
  send(bytes) {
    for (const byte of bytes) this.cells.push(...this.frame(byte));
  }

  /** Queues bit cells as they are, 0 for low: a frame with a fault, or a break. */
  sendCells(cells) {
    this.cells.push(...cells);
  }

  /** True while a queued cell is still to send or being sent. */
  get sending() {
    return this.cells.length > 0 || this.cellLeft > 0;
  }

  /** Runs the peer for `cycles` cycles, with Sout as it stands when they end, and returns Sin's falling edges. */
  run(cycles, sout) {
    this.receive(cycles, sout);
    this.sout = sout;
    let edges = 0;
    let left = cycles;
    for (;;) {
      if (this.cellLeft <= 0) {
        if (this.cells.length === 0) {
          this.sin = true;
          break;
        }
        const level = this.cells.shift() === 1;
        if (this.sin && !level) edges += 1;
        this.sin = level;
        this.cellLeft = this.bitCycles;
      }
      if (left < this.cellLeft) {
        this.cellLeft -= left;
        break;
      }
      left -= this.cellLeft;
      this.cellLeft = 0;
    }
    return edges;
  }

  // A falling edge of Sout starts a frame, sampled half a cell later, where a high line is no start bit, and then
  // once a cell.
  receive(cycles, sout) {
    if (this.samples === null) {
      if (this.sout && !sout) {
        this.samples = [];
        this.sampleIn = this.bitCycles / 2;
      }
      return;
    }
    this.sampleIn -= cycles;
    while (this.samples !== null && this.sampleIn <= 0) {
      this.sampleIn += this.bitCycles;
      this.samples.push(sout ? 1 : 0);
      if (this.samples[0] === 1) this.samples = null;
      else if (this.samples.length === this.dataBits + (this.parity === 'none' ? 2 : 3)) this.endFrame();
    }
  }

  endFrame() {
    const data = this.samples.slice(1, 1 + this.dataBits);
    const ones = data.reduce((sum, bit) => sum + bit, 0);
    if (this.parity !== 'none' && this.samples[1 + this.dataBits] !== this.parityBit(ones)) this.parityErrors += 1;
    if (this.samples.at(-1) === 0) this.framingErrors += 1;
    this.received.push(data.reduce((byte, bit, index) => byte | (bit << index), 0));
    this.samples = null;
  }
}
