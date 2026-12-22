// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The test machine's tape deck (docs/designs/own-roms/simulator.md, section "The tape deck"): a tape as a list of
// pulses, a head, and the PLAY and RECORD keys. The C64 runs it for the cycles of each instruction.

export class TapeDeck {
  constructor({ tape = [] } = {}) {
    this.tape = [...tape];
    this.position = 0;
    this.elapsed = 0;
    this.key = null;
    this.writeLevel = false;
    this.sinceEdge = null;
  }

  /** True while a key is down: the sense line is low. */
  get keyDown() {
    return this.key !== null;
  }

  /** Presses PLAY. */
  play() {
    this.key = 'play';
  }

  /** Presses RECORD and PLAY: the tape is cut at the head, and what is written from now on follows. */
  record() {
    this.key = 'record';
    this.tape.length = this.position;
    this.elapsed = 0;
    this.sinceEdge = null;
  }

  /** Presses STOP: no key is down. */
  stop() {
    this.key = null;
  }

  /** Winds the tape back to its start. */
  rewind() {
    this.position = 0;
    this.elapsed = 0;
  }

  /**
   * Runs the deck for `cycles` cycles, with the motor line on or off and the write line high or low as they stand
   * when those cycles end, and returns the number of falling edges the read line made.
   */
  run(cycles, motor, write) {
    const rising = write && !this.writeLevel;
    this.writeLevel = write;
    if (!motor || this.key === null) return 0;
    if (this.key === 'record') {
      if (this.sinceEdge !== null) this.sinceEdge += cycles;
      if (rising) {
        if (this.sinceEdge !== null) this.tape.push(this.sinceEdge);
        this.position = this.tape.length;
        this.sinceEdge = 0;
      }
      return 0;
    }
    let edges = 0;
    this.elapsed += cycles;
    while (this.position < this.tape.length && this.elapsed >= this.tape[this.position]) {
      this.elapsed -= this.tape[this.position];
      this.position += 1;
      edges += 1;
    }
    if (this.position === this.tape.length) this.elapsed = 0;
    return edges;
  }
}
