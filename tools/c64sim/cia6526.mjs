// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The test machine's 6526 CIA (docs/designs/own-roms/simulator.md, section "CIAs"): two ports with their direction
// registers, timers A and B counting system cycles, the interrupt register and the time-of-day registers as plain
// storage. The machine around it says what is wired to the pins: `externalA()` and `externalB()` return a byte whose
// 0 bits are pins something outside pulls low, and `onPorts()` is called after a port or a direction register is
// written. It calls `flag()` for each falling edge on the FLAG pin.

const FLAG_TIMER_A = 0x01;
const FLAG_TIMER_B = 0x02;
const FLAG_PIN = 0x10;

const START = 0x01;
const ONE_SHOT = 0x08;
const FORCE_LOAD = 0x10;

// A count is due in the cycle after this one (`NEXT`) or in this one (`NOW`): two stages of a timer's pipeline.
const NEXT = 0x02;
const NOW = 0x04;
const RUNNING = 0x07;

// One timer of a 6526, as Wolfgang Lorenz's "A Software Model of the CIA6526" has it
// (https://ist.uwaterloo.ca/~schepers/MJK/cia6526.html): a write to the control register reaches the counter through
// a pipeline, a cycle at a time. The start bit takes three cycles to the counter, so a timer started in cycle 0
// counts first in cycle 3 and one stopped in cycle 0 counts in cycles 1 and 2 still. A force-load loads the counter in
// cycle 2. A counter at 0 with a count due in the next cycle runs out: it is loaded from the latch, in one-shot mode
// the start bit is cleared, and the count that was due is dropped, as is the count behind a force-load. So a counter
// reads its latch for two cycles and never 0, and a timer runs out every latch + 1 cycles.
class Timer {
  constructor() {
    this.reset();
  }

  reset() {
    this.latch = 0xffff;
    this.counter = 0xffff;
    this.control = 0;
    this.pipeline = 0;
    this.load = 0;
    this.oneShot = 0;
  }

  /** A write to the control register. Bit 4, the force-load, is a strobe and is not kept. */
  writeControl(value) {
    if (value & FORCE_LOAD) this.load = 2;
    this.control = value & ~FORCE_LOAD;
  }

  /** A write to the latch's high byte, which loads a stopped timer's counter. */
  writeHigh(value) {
    this.latch = (this.latch & 0x00ff) | (value << 8);
    if (!(this.control & START)) this.counter = this.latch;
  }

  /** Counts `cycles` system cycles and returns whether the timer ran out in them. */
  step(cycles) {
    const settled = this.control & START ? RUNNING : 0;
    if (this.load === 0 && this.pipeline === settled && (settled === 0 || cycles < this.counter)) {
      // Nothing is on its way through the pipeline and the counter doesn't reach 0: the cycles are counted at once.
      if (settled !== 0) this.counter -= cycles;
      this.oneShot = this.control & ONE_SHOT;
      return false;
    }
    let ranOut = false;
    for (let cycle = 0; cycle < cycles; cycle += 1) {
      if (this.clock()) ranOut = true;
    }
    return ranOut;
  }

  // One cycle. One-shot mode holds when its bit is set or was set in the cycle before.
  clock() {
    const oneShot = (this.control | this.oneShot) & ONE_SHOT;
    this.oneShot = this.control & ONE_SHOT;
    this.pipeline = ((this.pipeline << 1) | (this.control & START)) & RUNNING;
    if ((this.pipeline & NOW) && this.counter > 0) this.counter -= 1;
    if (this.load > 0) {
      this.load -= 1;
      if (this.load === 0) {
        this.counter = this.latch;
        this.pipeline &= ~NEXT;
      }
      return false;
    }
    if (this.counter !== 0 || !(this.pipeline & NEXT)) return false;
    this.counter = this.latch;
    this.pipeline &= ~NEXT;
    if (oneShot) {
      this.control &= ~START;
      this.pipeline = 0;
    }
    return true;
  }
}

export class Cia6526 {
  constructor({ externalA = () => 0xff, externalB = () => 0xff, onPorts = () => {} } = {}) {
    this.externalA = externalA;
    this.externalB = externalB;
    this.onPorts = onPorts;
    this.timerA = new Timer();
    this.timerB = new Timer();
    this.reset();
  }

  reset() {
    this.pra = 0xff;
    this.prb = 0xff;
    this.ddra = 0;
    this.ddrb = 0;
    this.timerA.reset();
    this.timerB.reset();
    this.mask = 0;
    this.flags = 0;
    this.tod = new Uint8Array(4);
  }

  // The timers' latches, counters and control registers under the names the tests and the tools read them by.
  get latchA() { return this.timerA.latch; }
  set latchA(value) { this.timerA.latch = value; }
  get latchB() { return this.timerB.latch; }
  set latchB(value) { this.timerB.latch = value; }
  get counterA() { return this.timerA.counter; }
  set counterA(value) { this.timerA.counter = value; }
  get counterB() { return this.timerB.counter; }
  set counterB(value) { this.timerB.counter = value; }
  get cra() { return this.timerA.control; }
  get crb() { return this.timerB.control; }

  /** True while an enabled source has flagged: the interrupt line. */
  get irq() {
    return (this.flags & this.mask & 0x1f) !== 0;
  }

  /** A falling edge on the FLAG pin: flags bit 4, whether the mask enables it or not. */
  flag() {
    this.flags |= FLAG_PIN;
  }

  // A port's pins: an output drives its bit, an input reads 1, and either reads 0 where something outside pulls.
  pinsA() {
    return (this.pra | (~this.ddra & 0xff)) & this.externalA();
  }

  pinsB() {
    return (this.prb | (~this.ddrb & 0xff)) & this.externalB();
  }

  read(register) {
    switch (register & 0x0f) {
      case 0: return this.pinsA();
      case 1: return this.pinsB();
      case 2: return this.ddra;
      case 3: return this.ddrb;
      case 4: return this.timerA.counter & 0xff;
      case 5: return this.timerA.counter >> 8;
      case 6: return this.timerB.counter & 0xff;
      case 7: return this.timerB.counter >> 8;
      case 8: case 9: case 10: case 11: return this.tod[(register & 0x0f) - 8];
      case 12: return 0;
      case 13: {
        const value = this.flags | (this.irq ? 0x80 : 0);
        this.flags = 0;
        return value;
      }
      case 14: return this.timerA.control;
      default: return this.timerB.control;
    }
  }

  write(register, value) {
    switch (register & 0x0f) {
      case 0: this.pra = value; this.onPorts(); break;
      case 1: this.prb = value; this.onPorts(); break;
      case 2: this.ddra = value; this.onPorts(); break;
      case 3: this.ddrb = value; this.onPorts(); break;
      case 4: this.timerA.latch = (this.timerA.latch & 0xff00) | value; break;
      case 5: this.timerA.writeHigh(value); break;
      case 6: this.timerB.latch = (this.timerB.latch & 0xff00) | value; break;
      case 7: this.timerB.writeHigh(value); break;
      case 8: case 9: case 10: case 11: this.tod[(register & 0x0f) - 8] = value; break;
      case 12: break;
      case 13:
        if (value & 0x80) this.mask |= value & 0x1f;
        else this.mask &= ~value & 0x1f;
        break;
      case 14: this.timerA.writeControl(value); break;
      default: this.timerB.writeControl(value); break;
    }
  }

  /** Counts `cycles` system cycles on both timers: one that runs out is flagged. */
  step(cycles) {
    if (this.timerA.step(cycles)) this.flags |= FLAG_TIMER_A;
    if (this.timerB.step(cycles)) this.flags |= FLAG_TIMER_B;
  }
}
