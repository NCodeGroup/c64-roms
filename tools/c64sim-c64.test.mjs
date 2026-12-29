// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's C64 and CIAs (tools/c64sim/c64.mjs, tools/c64sim/cia6526.mjs) on ROM images the test fills.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { C64, SerialBus } from './c64sim/c64.mjs';

const PROGRAM = 0x0200;

// A C64 whose ROMs are filled with one byte each, whose reset vector points at a `jmp` to itself at $0200, and
// which is reset with the CPU port at its power-on value. The CPU never takes an interrupt: `i` stays set.
function machine(options = {}) {
  const kernal = new Uint8Array(0x2000).fill(0xe0);
  const basic = new Uint8Array(0x2000).fill(0xb0);
  const chargen = new Uint8Array(0x1000).fill(0xc0);
  kernal[0x1ffc] = PROGRAM & 0xff;
  kernal[0x1ffd] = PROGRAM >> 8;
  const c64 = new C64({ kernal, basic, chargen, ...options });
  c64.ram.set([0x4c, 0x00, 0x02], PROGRAM);
  c64.reset();
  return c64;
}

function stepUntil(c64, done, limit = 100000) {
  for (let count = 0; count < limit; count += 1) {
    if (done()) return;
    c64.step();
  }
  throw new Error('condition not reached');
}

test('the CPU port picks what the CPU sees', () => {
  const c64 = machine();
  c64.ram[0xa000] = 0x11;
  c64.ram[0xd000] = 0x22;
  c64.ram[0xe000] = 0x33;
  c64.write(0, 0x2f);
  // [port value, $A000, $D000 (a VIC-II register when I/O), $E000]
  const rows = [
    [0x37, 0xb0, 'io', 0xe0],
    [0x36, 0x11, 'io', 0xe0],
    [0x35, 0x11, 'io', 0x33],
    [0x34, 0x11, 0x22, 0x33],
    [0x33, 0xb0, 0xc0, 0xe0],
  ];
  for (const [port, a000, d000, e000] of rows) {
    c64.write(1, 0x37);
    c64.write(0xd000, 0x5a);
    c64.write(1, port);
    assert.equal(c64.read(0xa000), a000, `$A000 at port $${port.toString(16)}`);
    assert.equal(c64.read(0xd000), d000 === 'io' ? 0x5a : d000, `$D000 at port $${port.toString(16)}`);
    assert.equal(c64.read(0xe000), e000, `$E000 at port $${port.toString(16)}`);
  }
});

test('a write under a ROM lands in RAM', () => {
  const c64 = machine();
  c64.write(0xa000, 0x44);
  c64.write(0xe000, 0x55);
  assert.equal(c64.ram[0xa000], 0x44);
  assert.equal(c64.ram[0xe000], 0x55);
  assert.equal(c64.read(0xa000), 0xb0);
  c64.write(1, 0x34);
  c64.write(0xd000, 0x66);
  assert.equal(c64.ram[0xd000], 0x66);
  assert.equal(c64.read(0xe000), 0x55);
});

test('an input bit of the CPU port reads 1', () => {
  const c64 = machine();
  c64.write(0, 0x2f);
  c64.write(1, 0x07);
  assert.equal(c64.read(1) & 0x10, 0x10);
  assert.equal(c64.read(1) & 0x07, 0x07);
  c64.write(1, 0x00);
  assert.equal(c64.read(1) & 0x07, 0x00);
});

test('the VIC-II registers read back, with the exceptions', () => {
  const c64 = machine();
  c64.write(0xd020, 0x0e);
  assert.equal(c64.read(0xd020), 0x0e);
  assert.equal(c64.vic[0x20], 0x0e);
  for (let register = 47; register < 64; register += 1) assert.equal(c64.read(0xd000 + register), 0xff);
  assert.equal(c64.read(0xd01e), 0);
  assert.equal(c64.read(0xd01f), 0);
  assert.equal(c64.read(0xd400), 0);
  c64.write(0xd404, 0x21);
  assert.equal(c64.sid[4], 0x21);
  assert.equal(c64.read(0xd404), 0);
  assert.equal(c64.read(0xde00), 0xff);
});

test('colour RAM keeps four bits', () => {
  const c64 = machine();
  c64.write(0xd800, 0x5a);
  assert.equal(c64.read(0xd800), 0xfa);
});

test('the raster follows 312 lines of 63 cycles on PAL and 263 of 65 on NTSC', () => {
  for (const [ntsc, lines, length] of [[false, 312, 63], [true, 263, 65]]) {
    const c64 = machine({ ntsc });
    assert.equal(c64.rasterLine, 0);
    stepUntil(c64, () => c64.rasterLine === 1);
    assert.ok(c64.cycles >= length && c64.cycles < length + 3);
    stepUntil(c64, () => c64.rasterLine === lines - 1);
    assert.equal(c64.read(0xd012), (lines - 1) & 0xff);
    assert.equal(c64.read(0xd011) & 0x80, 0x80);
    const before = c64.cycles;
    stepUntil(c64, () => c64.rasterLine === 0);
    assert.ok(c64.cycles - before >= length && c64.cycles - before < length + 3);
    assert.equal(c64.read(0xd011) & 0x80, 0);
    assert.ok(c64.cycles >= lines * length && c64.cycles < lines * length + 3);
  }
});

test('the raster interrupt latches, holds the IRQ and clears on a write to $D019', () => {
  const c64 = machine();
  c64.write(0xd012, 100);
  c64.write(0xd01a, 0x01);
  assert.equal(c64.cpu.irq, false);
  stepUntil(c64, () => c64.rasterLine === 100);
  assert.equal(c64.cpu.irq, true);
  assert.equal(c64.read(0xd019) & 1, 1);
  c64.step();
  assert.equal(c64.cpu.irq, true);
  c64.write(0xd019, 0x01);
  assert.equal(c64.cpu.irq, false);
  assert.equal(c64.read(0xd019) & 1, 0);
});

test('the raster flag latches with $D01A clear and holds the IRQ only once it is set', () => {
  const c64 = machine();
  c64.write(0xd012, 100);
  assert.equal(c64.read(0xd019), 0x70);
  stepUntil(c64, () => c64.rasterLine === 100);
  assert.equal(c64.read(0xd019), 0x71);
  assert.equal(c64.cpu.irq, false);
  c64.write(0xd01a, 0x01);
  assert.equal(c64.cpu.irq, true);
  c64.write(0xd019, 0x01);
  assert.equal(c64.read(0xd019), 0x70);
  assert.equal(c64.cpu.irq, false);
  stepUntil(c64, () => c64.rasterLine === 101);
  assert.equal(c64.read(0xd019), 0x70);
});

test('a bad line adds 40 cycles', () => {
  const c64 = machine();
  c64.write(0xd011, 0x13);
  stepUntil(c64, () => c64.rasterLine === 50);
  let extra = 0;
  stepUntil(c64, () => {
    const cycles = c64.cycles;
    const cpuCycles = c64.cpu.cycles;
    c64.step();
    extra = c64.cycles - cycles - (c64.cpu.cycles - cpuCycles);
    return c64.rasterLine === 51;
  });
  assert.equal(extra, 40);
});

test('timer A in continuous mode flags, raises the IRQ and is cleared by a read of $DC0D', () => {
  const c64 = machine();
  c64.write(0xdc04, 10);
  c64.write(0xdc05, 0);
  assert.equal(c64.cia1.latchA, 10);
  c64.write(0xdc0d, 0x81);
  c64.write(0xdc0e, 0x01);
  stepUntil(c64, () => c64.cpu.irq, 100);
  assert.equal(c64.cia1.flags & 1, 1);
  assert.equal(c64.read(0xdc0d), 0x81);
  assert.equal(c64.cpu.irq, false);
  assert.equal(c64.read(0xdc0d), 0);
  stepUntil(c64, () => c64.cpu.irq, 100);
});

test('timer A with the mask clear flags without an IRQ', () => {
  const c64 = machine();
  c64.write(0xdc04, 5);
  c64.write(0xdc05, 0);
  c64.write(0xdc0e, 0x01);
  stepUntil(c64, () => c64.cia1.flags === 1, 100);
  assert.equal(c64.cpu.irq, false);
  assert.equal(c64.read(0xdc0d), 0x01);
});

test('one-shot mode stops the timer and force-load loads the latch', () => {
  const c64 = machine();
  c64.write(0xdc04, 8);
  c64.write(0xdc05, 0);
  c64.write(0xdc0e, 0x09);
  stepUntil(c64, () => c64.cia1.flags === 1, 100);
  assert.equal(c64.read(0xdc0e) & 1, 0);
  c64.read(0xdc0d);
  for (let count = 0; count < 20; count += 1) c64.step();
  assert.equal(c64.cia1.flags, 0);
  c64.write(0xdc04, 0x34);
  c64.write(0xdc05, 0x12);
  c64.write(0xdc0e, 0x10);
  assert.equal(c64.read(0xdc04), 0x34);
  assert.equal(c64.read(0xdc05), 0x12);
  assert.equal(c64.cia1.latchA, 0x1234);
});

test('timer B counts cycles and has its own latch', () => {
  const c64 = machine();
  c64.write(0xdc06, 6);
  c64.write(0xdc07, 0);
  assert.equal(c64.cia1.latchB, 6);
  c64.write(0xdc0f, 0x01);
  stepUntil(c64, () => c64.cia1.flags === 2, 100);
});

test('CIA 2 timer interrupts raise the NMI on the rising edge only', () => {
  const c64 = machine();
  let edges = 0;
  c64.cpu.nmi = () => { edges += 1; };
  c64.write(0xdd04, 4);
  c64.write(0xdd05, 0);
  c64.write(0xdd0d, 0x81);
  c64.write(0xdd0e, 0x01);
  for (let count = 0; count < 20; count += 1) c64.step();
  assert.equal(edges, 1);
  assert.equal(c64.cpu.irq, false);
});

test('the keyboard matrix: key 1 is column 0, row 1', () => {
  const c64 = machine();
  c64.write(0xdc02, 0xff);
  c64.write(0xdc03, 0x00);
  c64.keys.add(1);
  c64.write(0xdc00, 0xfe);
  assert.equal(c64.read(0xdc01), 0xfd);
  c64.write(0xdc00, 0xff);
  assert.equal(c64.read(0xdc01), 0xff);
  c64.write(0xdc00, 0xfd);
  assert.equal(c64.read(0xdc01), 0xff);
});

test('a pressed key pulls its column when the row is an output writing 0', () => {
  const c64 = machine();
  c64.write(0xdc02, 0x00);
  c64.write(0xdc03, 0xff);
  c64.keys.add(10);
  c64.write(0xdc01, 0xfb);
  assert.equal(c64.read(0xdc00), 0xfd);
  c64.write(0xdc01, 0xff);
  assert.equal(c64.read(0xdc00), 0xff);
});

test('joystick 2 pulls port A and joystick 1 pulls port B', () => {
  const c64 = machine();
  c64.joy2 = 0x10;
  assert.equal(c64.read(0xdc00), 0xef);
  c64.joy2 = 0x05;
  assert.equal(c64.read(0xdc00), 0xfa);
  c64.joy2 = 0;
  c64.joy1 = 0x01;
  assert.equal(c64.read(0xdc01), 0xfe);
  c64.joy1 = 0x1f;
  assert.equal(c64.read(0xdc01), 0xe0);
  c64.joy1 = 0;
  assert.equal(c64.read(0xdc01), 0xff);
});

test('CIA 2 port A carries the serial bus', () => {
  const bus = new SerialBus();
  const c64 = machine({ bus });
  assert.equal(c64.bus, bus);
  c64.write(0xdd02, 0x3f);
  c64.write(0xdd00, 0x03);
  assert.equal(bus.c64Atn, false);
  assert.equal(c64.read(0xdd00) & 0xc3, 0xc3);
  c64.write(0xdd00, 0x0b);
  assert.equal(bus.c64Atn, true);
  assert.equal(bus.atnLow, true);
  c64.write(0xdd00, 0x23);
  assert.equal(bus.c64Atn, false);
  assert.equal(bus.c64Data, true);
  assert.equal(bus.dataLow, true);
  assert.equal(c64.read(0xdd00) & 0x80, 0);
  c64.write(0xdd00, 0x13);
  assert.equal(bus.c64Clk, true);
  assert.equal(bus.clkLow, true);
  assert.equal(c64.read(0xdd00) & 0x40, 0);
  c64.write(0xdd00, 0x03);
  bus.driveClk = true;
  assert.equal(c64.read(0xdd00) & 0xc0, 0x80);
  bus.driveClk = false;
  bus.driveData = true;
  assert.equal(c64.read(0xdd00) & 0xc0, 0x40);
  bus.driveClk = true;
  assert.equal(c64.read(0xdd00) & 0xc0, 0x00);
  assert.equal(bus.dataLow, true);
  bus.driveClk = false;
  bus.driveData = false;
  assert.equal(c64.read(0xdd00) & 0xc0, 0xc0);
  assert.equal(c64.read(0xdd00) & 0x03, 0x03);
});

test('a FLAG edge sets bit 4 on either CIA, masked or not, and a read of the register clears it', () => {
  const c64 = machine();
  for (const [cia, register] of [[c64.cia1, 0xdc0d], [c64.cia2, 0xdd0d]]) {
    cia.flag();
    assert.equal(cia.irq, false);
    assert.equal(c64.read(register), 0x10);
    assert.equal(c64.read(register), 0);
    c64.write(register, 0x90);
    cia.flag();
    assert.equal(cia.irq, true);
    assert.equal(c64.read(register), 0x90);
    assert.equal(cia.irq, false);
    c64.write(register, 0x10);
    cia.flag();
    assert.equal(c64.read(register), 0x10);
  }
});

test("the CPU port reads a deck's key on bit 4 and gives the motor and write lines", () => {
  const c64 = machine();
  assert.equal(c64.read(1), 0xf7);
  c64.deck = { keyDown: false, run: () => 0 };
  assert.equal(c64.read(1), 0xf7);
  c64.deck.keyDown = true;
  assert.equal(c64.read(1), 0xe7);
  assert.equal(c64.read(0xa000), 0xb0);
  c64.write(0, 0x3f);
  assert.equal(c64.read(1), 0xf7);
  c64.write(0, 0x2f);
  assert.deepEqual([c64.motor, c64.tapeWrite], [false, false]);
  c64.write(1, 0x1f);
  assert.deepEqual([c64.motor, c64.tapeWrite], [true, true]);
  c64.write(1, 0x37);
  c64.write(0, 0x07);
  assert.deepEqual([c64.motor, c64.tapeWrite], [false, true]);
});

// Runs one instruction of `program`, put at $0300, and returns the cycles it took.
function instruction(c64, program) {
  c64.ram.set(program, 0x0300);
  c64.cpu.pc = 0x0300;
  return c64.step();
}

// An instruction reads its operand in its last cycle, as the bus cycles of vendor/65x02/6502.jsonl have it
// (vendor/65x02/README.md), and the cycles before that one count before the read.
test('a read of $DC0D or $DD0D gives and clears the flag of a timer that runs out in the cycles before it', () => {
  const reads = [
    ['lda $dc0d', 0xdc00, [0xad, 0x0d, 0xdc], 4],
    ['lda $dd0d', 0xdd00, [0xad, 0x0d, 0xdd], 4],
    ['lda $dcfe,x over a page', 0xdd00, [0xbd, 0xfe, 0xdc], 5],
    ['lda ($fb),y', 0xdc00, [0xb1, 0xfb], 5],
  ];
  for (const [name, base, program, cycles] of reads) {
    const cia = base === 0xdc00 ? 'cia1' : 'cia2';
    // Timer A in one-shot mode runs out in the cycle after the `left` that it starts with.
    for (const left of [0, 1, cycles - 2, cycles - 1, cycles, 100]) {
      const c64 = machine();
      c64.ram.set([0x0d, 0xdc], 0xfb);
      c64.cpu.x = 0x0f;
      c64.cpu.y = 0;
      c64.write(base + 4, left);
      c64.write(base + 5, 0);
      c64.write(base + 14, 0x19);
      assert.equal(instruction(c64, program), cycles, name);
      const before = left < cycles - 1;
      const within = left < cycles;
      assert.deepEqual(
        [c64.cpu.a, c64[cia].flags, c64[cia].cra & 1, c64[cia].counterA],
        [before ? 0x01 : 0, within && !before ? 0x01 : 0, within ? 0 : 1, within ? left : left - cycles],
        `${name} with ${left} cycles left`,
      );
    }
  }
});

test("a timer's interrupt from before the read: CIA 2's is an edge the CPU keeps, CIA 1's ends with the read", () => {
  // [cycles left, the value read, the flags behind the instruction, an NMI is pending, CIA 2 holds the NMI line]
  for (const [left, value, flags, pending, level] of [[2, 0x81, 0, true, false], [3, 0, 0x01, true, true]]) {
    const c64 = machine();
    c64.write(0xdd0d, 0x81);
    c64.write(0xdd04, left);
    c64.write(0xdd05, 0);
    c64.write(0xdd0e, 0x19);
    instruction(c64, [0xad, 0x0d, 0xdd]);
    assert.deepEqual([c64.cpu.a, c64.cia2.flags, c64.cpu.nmiPending, c64.nmiLevel], [value, flags, pending, level]);
  }
  for (const [left, value, irq] of [[2, 0x81, false], [3, 0, true]]) {
    const c64 = machine();
    c64.write(0xdc0d, 0x81);
    c64.write(0xdc04, left);
    c64.write(0xdc05, 0);
    c64.write(0xdc0e, 0x19);
    instruction(c64, [0xad, 0x0d, 0xdc]);
    assert.deepEqual([c64.cpu.a, c64.cpu.irq], [value, irq]);
  }
});

test("a read of $DC0D or $DD0D gives a FLAG edge that the deck or the peer made in the cycles before it", () => {
  // A stand-in for the deck and the peer whose line falls `after` cycles from now, and which notes each run's cycles.
  const falling = (after, runs) => {
    let left = after;
    return {
      run(cycles) {
        runs.push(cycles);
        const before = left;
        left -= cycles;
        return before > 0 && left <= 0 ? 1 : 0;
      },
    };
  };
  for (const [part, cia, register] of [['deck', 'cia1', 0xdc0d], ['peer', 'cia2', 0xdd0d]]) {
    for (const [after, value, flags] of [[3, 0x10, 0], [4, 0, 0x10], [5, 0, 0]]) {
      const c64 = machine();
      const runs = [];
      c64[part] = falling(after, runs);
      instruction(c64, [0xad, register & 0xff, register >> 8]);
      assert.deepEqual([c64.cpu.a, c64[cia].flags, runs], [value, flags, [3, 1]], `${part}, ${after} cycles`);
    }
    // A read between two instructions, as a test makes one, counts nothing, and neither does a read of a timer.
    const c64 = machine();
    const runs = [];
    c64[part] = falling(100, runs);
    c64.read(register);
    instruction(c64, [0xad, 0x04, 0xdc]);
    assert.deepEqual(runs, [4], part);
  }
});

// A 6526's timer follows its control register through a pipeline: Wolfgang Lorenz, "A Software Model of the CIA6526"
// (https://ist.uwaterloo.ca/~schepers/MJK/cia6526.html), programs CIA1TB123 and CIA2TB123, gives what the counter does
// in each of the four cycles behind a write that changes the register from the first value to the second.
test("a timer follows a write of its control register as a 6526's does, cycle by cycle", () => {
  const rows = [
    [0x00, 0x01, 'keep keep count count'],
    [0x00, 0x10, 'keep load keep keep'],
    [0x00, 0x11, 'keep load keep count'],
    [0x01, 0x11, 'count load keep count'],
    [0x01, 0x10, 'count load keep keep'],
    [0x01, 0x00, 'count count keep keep'],
  ];
  for (const [first, second, does] of rows) {
    // Timer B's counter holds $40 and its latch $20, and the first value has stood for 10 cycles.
    const cia = machine().cia1;
    cia.write(6, 0x40);
    cia.write(7, 0);
    cia.write(6, 0x20);
    cia.write(15, first);
    cia.step(10);
    cia.write(15, second);
    const did = [];
    let counter = cia.read(6);
    for (let cycle = 1; cycle <= 4; cycle += 1) {
      cia.step(1);
      const next = cia.read(6);
      did.push(next === counter ? 'keep' : next === counter - 1 ? 'count' : next === 0x20 ? 'load' : `$${next}`);
      counter = next;
    }
    const written = `$${second.toString(16).padStart(2, '0')} written over $${first.toString(16).padStart(2, '0')}`;
    assert.equal(did.join(' '), does, `the timer does not follow its control register as a 6526's does: ${written}`);
  }
});
