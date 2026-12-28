// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's serial bus (docs/designs/own-roms/iec.md and kernal.md, sections "Channels" and "LOAD and SAVE")
// on the test machine, against a device written here that follows iec.md.

import assert from 'node:assert/strict';
import { kernalReady, label } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const SECOND = 0xff93;
const TKSA = 0xff96;
const ACPTR = 0xffa5;
const CIOUT = 0xffa8;
const UNTLK = 0xffab;
const UNLSN = 0xffae;
const LISTEN = 0xffb1;
const TALK = 0xffb4;
const SETLFS = 0xffba;
const SETNAM = 0xffbd;
const OPEN = 0xffc0;
const CHKOUT = 0xffc9;
const LOAD = 0xffd5;
const SAVE = 0xffd8;

const STATUS = 0x90;
const FILES = 0x98;
const OUTPUT = 0x9a;
const ENABL = 0x02a1;
const RS_LAST = 0x02a5;
const NAME = 0xc100;
const CALLER = 0xc000;

// A machine after start-up with interrupts running and, when `present`, a device 8 on its bus: after every C64
// instruction it reads the bus's lines and sets the drive's. It pulls DATA while ATN is low; for each byte it
// releases DATA when CLK goes high, takes EOI when CLK stays high for 200 cycles, reads DATA on each of eight
// rising CLK edges, lowest bit first, and pulls DATA again. After TALK and a secondary address it does the
// turnaround, holds CLK for 100 cycles and lets go: it has nothing to send.
// With readyAfter it lets that many cycles pass, outside ATN, before it releases DATA for a byte.
// When ATN goes high and it is neither the listener nor the talker, as after commands for another device, it lets go
// of DATA and CLK leaveAfter cycles later and stays off the bus until ATN is low again.
function setup({ present = true, readyAfter = 0, leaveAfter = 0, ntsc = false } = {}) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  c64.cpu.i = false;
  const { bus } = c64;
  const received = [];
  if (present) {
    let state = 'idle';
    let atn = false;
    let mark = 0;
    let byte = 0;
    let bit = 0;
    let last = false;
    let clk = false;
    let talking = false;
    let listening = false;
    let command = 0;
    let since = null;
    const finish = () => {
      bus.driveData = true;
      received.push({ byte, atn: bus.atnLow, last });
      if (bus.atnLow) {
        command = byte;
        if (byte >= 0x20 && byte < 0x40) listening = byte === 0x28;
        if (byte >= 0x40 && byte < 0x60) talking = byte === 0x48;
        if (byte === 0x28) talking = false;
        if (byte === 0x48) listening = false;
      }
      state = 'ready';
    };
    const step = c64.step.bind(c64);
    c64.step = () => {
      const added = step();
      const now = c64.cycles;
      const atnLow = bus.atnLow;
      if (atnLow && !atn) {
        bus.driveClk = false;
        bus.driveData = true;
        state = 'start';
      } else if (!atnLow && atn) {
        if (command === 0x3f || command === 0x5f) {
          bus.driveData = false;
          bus.driveClk = false;
          state = 'idle';
        } else if (talking && command >= 0x60) {
          bus.driveClk = true;
          bus.driveData = false;
          mark = now;
          state = 'talk';
        } else if (!listening) {
          mark = now;
          state = 'leave';
        }
      }
      atn = atnLow;
      if (state === 'start' && bus.c64Clk) state = 'ready';
      if (state === 'ready' && !bus.c64Clk && since === null) since = now;
      if (state === 'ready' && !bus.c64Clk && now - since >= (atnLow ? 0 : readyAfter)) {
        since = null;
        bus.driveData = false;
        mark = now;
        last = false;
        byte = 0;
        bit = 0;
        state = 'first';
      } else if (state === 'first') {
        if (bus.c64Clk) {
          clk = true;
          state = 'bits';
        } else if (now - mark >= 200) {
          last = true;
          bus.driveData = true;
          mark = now;
          state = 'eoi';
        }
      } else if (state === 'eoi' && now - mark >= 60) {
        bus.driveData = false;
        state = 'eoi-wait';
      } else if (state === 'eoi-wait' && bus.c64Clk) {
        clk = true;
        state = 'bits';
      } else if (state === 'bits') {
        if (clk && !bus.c64Clk) {
          if (!bus.c64Data) byte |= 1 << bit;
          bit += 1;
          state = bit === 8 ? 'low' : 'bits';
        }
        clk = bus.c64Clk;
      } else if (state === 'low' && bus.c64Clk) {
        finish();
      } else if ((state === 'talk' && now - mark >= 100) || (state === 'leave' && now - mark >= leaveAfter)) {
        bus.driveClk = false;
        bus.driveData = false;
        state = 'idle';
      }
      return added;
    };
  }
  return { m, bus, received };
}

// Sets the file OPEN, LOAD and SAVE use: its logical number, device and secondary address, and a name of `length`
// letters X at $C100.
function file(m, number, device, secondary, length) {
  m.c64.ram.fill(0x58, NAME, NAME + length);
  m.call(SETNAM, { a: length, x: NAME & 0xff, y: NAME >> 8 });
  m.call(SETLFS, { a: number, x: device, y: secondary });
}

test('with no device LISTEN 8 sets status bit 7 within 5000 cycles and leaves ATN and CLK released', () => {
  const { m, bus } = setup({ present: false });
  const result = m.call(LISTEN, { a: 8 });
  assert.equal(m.c64.ram[STATUS] & 0x80, 0x80);
  assert.ok(result.cycles < 5000, `${result.cycles} cycles`);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('LISTEN, SECOND, three CIOUTs and UNLSN send the commands under ATN and the bytes, the last with EOI', () => {
  const { m, bus, received } = setup();
  m.call(LISTEN, { a: 8 });
  assert.equal(m.c64.ram[STATUS], 0);
  assert.equal(bus.c64Atn, true);
  m.call(SECOND, { a: 0xf0 });
  assert.equal(bus.c64Atn, false);
  for (const letter of [0x41, 0x42, 0x43]) m.call(CIOUT, { a: letter });
  m.call(UNLSN);
  assert.deepEqual(received, [
    { byte: 0x28, atn: true, last: false },
    { byte: 0xf0, atn: true, last: false },
    { byte: 0x41, atn: false, last: false },
    { byte: 0x42, atn: false, last: false },
    { byte: 0x43, atn: false, last: true },
    { byte: 0x3f, atn: true, last: false },
  ]);
  assert.equal(m.c64.ram[STATUS], 0);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('the last byte goes out with EOI however long the listener takes to get ready', () => {
  for (let readyAfter = 20000; readyAfter < 37000; readyAfter += 50) {
    const { m, received } = setup({ readyAfter });
    m.call(LISTEN, { a: 8 });
    m.call(SECOND, { a: 0xf0 });
    m.call(CIOUT, { a: 0x2a });
    m.call(UNLSN);
    assert.deepEqual(received.slice(2), [
      { byte: 0x2a, atn: false, last: true },
      { byte: 0x3f, atn: true, last: false },
    ], `ready after ${readyAfter} cycles`);
    assert.equal(m.c64.ram[STATUS], 0, `ready after ${readyAfter} cycles`);
  }
});

test('CIOUT keeps A, X and Y', () => {
  const { m } = setup();
  m.call(LISTEN, { a: 8 });
  m.call(SECOND, { a: 0xf0 });
  const result = m.call(CIOUT, { a: 0x41, x: 5, y: 7 });
  assert.deepEqual([result.a, result.x, result.y], [0x41, 5, 7]);
  m.call(UNLSN);
});

test('TALK clears the whole status and LISTEN clears bits 0 and 7', () => {
  const { m } = setup();
  m.c64.ram[STATUS] = 0xff;
  m.call(TALK, { a: 8 });
  assert.equal(m.c64.ram[STATUS], 0, 'TALK leaves the status 0');
  m.call(TKSA, { a: 0x6f });
  m.call(UNTLK);
  m.c64.ram[STATUS] = 0xff;
  m.call(LISTEN, { a: 8 });
  assert.equal(m.c64.ram[STATUS], 0x7e, 'LISTEN leaves the status $7E');
  m.call(SECOND, { a: 0x6f });
  m.call(UNLSN);
});

test('TALK 8 and TKSA $60 leave the C64 holding DATA with ATN and CLK released, and UNTLK sends $5F', () => {
  const { m, bus, received } = setup();
  m.call(TALK, { a: 8 });
  m.call(TKSA, { a: 0x60 });
  assert.deepEqual(received, [
    { byte: 0x48, atn: true, last: false },
    { byte: 0x60, atn: true, last: false },
  ]);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, true]);
  m.call(UNTLK);
  assert.equal(received.length, 3);
  assert.deepEqual(received[2], { byte: 0x5f, atn: true, last: false });
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('ACPTR from a device that never pulls CLK returns 13 with status bits 1 and 6', () => {
  const { m, bus } = setup();
  m.call(TALK, { a: 8 });
  m.call(TKSA, { a: 0x60 });
  const result = m.call(ACPTR, { x: 3, y: 4 });
  assert.deepEqual([result.a, result.x, result.y], [13, 3, 4]);
  assert.equal(m.c64.ram[STATUS], 0x42);
  assert.equal(bus.c64Data, true);
});

test('ACPTR gives a bit 255 looks at the port, then returns 13 with status bits 1 and 6 and DATA released', () => {
  // A talker that pulls CLK for the first bit and stops: with CLK still low, or with CLK released and left high.
  for (const [stops, release] of [['with CLK low', false], ['with CLK high', true]]) {
    const { m, bus } = setup();
    const { c64 } = m;
    m.call(TALK, { a: 8 });
    m.call(TKSA, { a: 0x60 });
    let began = null;
    let reads = 0;
    const step = c64.step.bind(c64);
    c64.step = () => {
      const added = step();
      if (began === null && !bus.c64Data) {
        bus.driveClk = true;
        began = c64.cycles;
      } else if (release && began !== null && c64.cycles - began >= 150) bus.driveClk = false;
      return added;
    };
    const read = c64.cpu.read;
    c64.cpu.read = (address) => {
      if (address === 0xdd00 && began !== null) reads += 1;
      return read(address);
    };
    const result = m.call(ACPTR, { x: 3, y: 4 }, 20000);
    // One read sees CLK low after "ready for data", then each of the bit's 255 looks reads the port once.
    assert.equal(reads, 1 + 255, `a talker that stops ${stops}: reads of the port`);
    assert.deepEqual([result.a, result.x, result.y], [13, 3, 4], `a talker that stops ${stops}`);
    assert.equal(c64.ram[STATUS], 0x42, `a talker that stops ${stops}: the status`);
    assert.equal(bus.c64Data, false, `a talker that stops ${stops}: DATA`);
    assert.equal(c64.cpu.i, false, `a talker that stops ${stops}: interrupts`);
    assert.ok(result.cycles < 7000, `a talker that stops ${stops}: ${result.cycles} cycles`);
  }
});

test('TALK 9 and TKSA $6F beside a device 8 set status bit 7 and leave the bus released', () => {
  const { m, bus, received } = setup();
  m.call(TALK, { a: 9 });
  assert.equal(m.c64.ram[STATUS], 0);
  const result = m.call(TKSA, { a: 0x6f, x: 3, y: 4 });
  assert.deepEqual(received, [
    { byte: 0x49, atn: true, last: false },
    { byte: 0x6f, atn: true, last: false },
  ]);
  assert.equal(m.c64.ram[STATUS], 0x80);
  assert.ok(result.cycles > 3000 && result.cycles < 20000, `${result.cycles} cycles`);
  assert.deepEqual([result.x, result.y], [3, 4]);
  assert.equal(m.c64.cpu.i, false);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('UNTLK and UNLSN pull CLK before ATN', () => {
  for (const [first, second, third, secondary] of [[TALK, TKSA, UNTLK, 0x6f], [LISTEN, SECOND, UNLSN, 0x6f]]) {
    const { m, bus } = setup();
    m.call(first, { a: 8 });
    m.call(second, { a: secondary });
    assert.equal(bus.c64Atn, false);
    const pulled = [];
    const step = m.c64.step.bind(m.c64);
    let atn = false;
    m.c64.step = () => {
      const added = step();
      if (bus.c64Atn && !atn) pulled.push(bus.c64Clk);
      atn = bus.c64Atn;
      return added;
    };
    m.call(third);
    assert.deepEqual(pulled, [true]);
  }
});

test('LISTEN 9 and SECOND $6F beside a device 8 set status bit 7 and leave the bus released', () => {
  for (const leaveAfter of [0, 100, 950]) {
    const { m, bus, received } = setup({ leaveAfter });
    m.call(LISTEN, { a: 9 });
    assert.equal(m.c64.ram[STATUS], 0);
    const result = m.call(SECOND, { a: 0x6f, x: 3, y: 4 });
    assert.deepEqual(received, [
      { byte: 0x29, atn: true, last: false },
      { byte: 0x6f, atn: true, last: false },
    ]);
    assert.equal(m.c64.ram[STATUS], 0x80, `device 8 leaves after ${leaveAfter} cycles`);
    assert.ok(result.cycles < 6000, `${result.cycles} cycles`);
    assert.deepEqual([result.x, result.y], [3, 4]);
    assert.equal(m.c64.cpu.i, false);
    assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
  }
});

test('SECOND to a device that listens leaves the status 0, CLK held and the listener holding DATA', () => {
  const { m, bus } = setup();
  m.call(LISTEN, { a: 8 });
  m.call(SECOND, { a: 0x6f });
  assert.equal(m.c64.ram[STATUS], 0);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data, bus.driveData], [false, true, false, true]);
  m.call(UNLSN);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('a byte sent after LISTEN 9 and SECOND beside a device 8 ends in a write time-out, status bit 0', () => {
  const { m, bus, received } = setup();
  m.call(LISTEN, { a: 9 });
  m.call(SECOND, { a: 0x6f });
  m.call(CIOUT, { a: 0x41 });
  assert.equal(m.c64.ram[STATUS], 0x80);
  m.call(CIOUT, { a: 0x42 });
  assert.equal(m.c64.ram[STATUS], 0x81);
  m.call(UNLSN);
  assert.equal(m.c64.ram[STATUS], 0x81);
  assert.deepEqual(received.map((entry) => entry.byte), [0x29, 0x6f, 0x3f]);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('OPEN with a name to device 9 beside a device 8 returns error 5 after SECOND and sends no name', () => {
  const { m, bus, received } = setup();
  file(m, 1, 9, 1, 1);
  const result = m.call(OPEN);
  assert.equal(result.carry, true);
  assert.equal(result.a, 5);
  assert.deepEqual(received.map((entry) => entry.byte), [0x29, 0xf1]);
  assert.equal(m.c64.ram[STATUS], 0x80);
  assert.equal(m.c64.ram[FILES], 1);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

test('OPEN without a name to device 9 sends nothing, and CHKOUT then returns error 5 after SECOND', () => {
  const { m, bus, received } = setup();
  file(m, 2, 9, 2, 0);
  const opened = m.call(OPEN);
  assert.equal(opened.carry, false);
  assert.deepEqual(received, []);
  const result = m.call(CHKOUT, { x: 2 });
  assert.equal(result.carry, true);
  assert.equal(result.a, 5);
  assert.deepEqual(received.map((entry) => entry.byte), [0x29, 0x62]);
  assert.equal(m.c64.ram[STATUS], 0x80);
  assert.equal(m.c64.ram[OUTPUT], 3);
  assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
});

for (const [what, command, call] of [
  ['LOAD from', 0xf0, (m) => m.call(LOAD, { a: 0, x: 0, y: 0x08 })],
  ['SAVE to', 0xf1, (m) => m.call(SAVE, { a: 0xfb, x: 0, y: 0x10 })],
]) {
  test(`${what} device 9 beside a device 8 returns error 5 after SECOND and sends no name`, () => {
    const { m, bus, received } = setup();
    file(m, 1, 9, 0, 1);
    const result = call(m);
    assert.equal(result.carry, true);
    assert.equal(result.a, 5);
    assert.deepEqual(received.map((entry) => entry.byte), [0x29, command]);
    assert.equal(m.c64.ram[STATUS], 0x80);
    assert.deepEqual([bus.c64Atn, bus.c64Clk, bus.c64Data], [false, false, false]);
  });
}

// The count the comment above iec_delay in roms/kernal/serial.asm gives, in the CPU's own cycles, without those the
// VIC-II takes, and with interrupts off: from a jsr at CALLER to the instruction after it.
test('iec_delay takes 5 cycles for each unit of A plus 13, from the jsr to the next instruction', () => {
  const m = kernalReady();
  const { cpu, ram } = m.c64;
  const delay = label('iec_delay');
  ram.set([0x20, delay & 0xff, delay >> 8], CALLER);
  cpu.i = true;
  for (let a = 1; a <= 255; a += 1) {
    cpu.pc = CALLER;
    cpu.a = a;
    const start = cpu.cycles;
    m.runUntil(() => cpu.pc === CALLER + 3, 5000);
    assert.equal(cpu.cycles - start, 5 * a + 13, `A = ${a}`);
  }
});

// ACPTR's wait for CLK low before it takes a byte for the last one, as "The C64 Listening" in iec.md says, in the
// CPU's own cycles, without those the VIC-II takes: the cycles from its release of DATA to the first of its 30 looks
// at the port, the cycles from that look to giving up (iec_clk_low_none), the cycles from giving up to its pull of
// DATA, the cycles it holds DATA, and the cycles from its next release of DATA to the first of the 30 looks that
// follow; then the last cycle after the first release at which a CLK pull is still seen, on this machine, where an
// instruction sees the port as it stood when the instruction began.
const FIRST_LOOK = 14;
const EOI_LOOKS = 329;
const EOI_ANSWER = 26;
const EOI_HOLD = 102;
const NEXT_LOOK = 12;
const SEES_CLK = 333;

test('the last byte: 30 looks for CLK low in 329 cycles, then DATA pulled 26 cycles later and held 102', () => {
  // The device has nothing to send: ACPTR answers EOI, looks again and ends in the read time-out.
  const { m, bus } = setup();
  const { c64 } = m;
  const { cpu } = c64;
  m.call(TALK, { a: 8 });
  m.call(TKSA, { a: 0x60 });
  const places = [['look', label('iec_clk_low_wait')], ['none', label('iec_clk_low_none')]];
  // Each mark is what happened and the cycles since ACPTR last pulled or released DATA.
  const marks = [];
  let data = bus.c64Data;
  let since = null;
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    if (bus.c64Data !== data) {
      data = bus.c64Data;
      if (since !== null) marks.push([data ? 'pull' : 'release', cpu.cycles - since]);
      since = cpu.cycles;
    } else if (since !== null) {
      for (const [name, address] of places) if (cpu.pc === address) marks.push([name, cpu.cycles - since]);
    }
    return added;
  };
  m.call(ACPTR);
  const looks = (first) => Array.from({ length: 30 }, (_, n) => ['look', first + 11 * n]);
  assert.deepEqual(marks, [
    ...looks(FIRST_LOOK),
    ['none', FIRST_LOOK + EOI_LOOKS],
    ['pull', FIRST_LOOK + EOI_LOOKS + EOI_ANSWER],
    ['release', EOI_HOLD],
    ...looks(NEXT_LOOK),
    ['none', NEXT_LOOK + EOI_LOOKS],
    ['pull', NEXT_LOOK + EOI_LOOKS + EOI_ANSWER],
  ]);
  assert.equal(c64.ram[STATUS], 0x42);
});

test('CLK pulled up to 333 cycles after ACPTR releases DATA: the byte is not the last; from 334 on: the last', () => {
  // The talker pulls CLK and, 600 cycles after the release, when an EOI answer is over, sends $49: for each bit it
  // sets DATA, releases CLK 70 cycles later and pulls it again after 80 more.
  for (let cycles = 0; cycles <= SEES_CLK + 24; cycles += 1) {
    const { m, bus } = setup();
    const { c64 } = m;
    const { cpu } = c64;
    m.call(TALK, { a: 8 });
    m.call(TKSA, { a: 0x60 });
    let released = null;
    const step = c64.step.bind(c64);
    c64.step = () => {
      const added = step();
      if (released === null && !bus.c64Data) released = cpu.cycles;
      if (released !== null) {
        const now = cpu.cycles - released;
        const bit = Math.floor((now - 600) / 150);
        const sending = bit >= 0 && bit < 8;
        bus.driveClk = now >= cycles && !(sending && (now - 600) % 150 >= 70);
        bus.driveData = sending && ((0x49 >> bit) & 1) === 0;
      }
      return added;
    };
    const result = m.call(ACPTR);
    const at = `CLK pulled ${cycles} cycles after the release of DATA`;
    assert.equal(result.a, 0x49, `${at}: the byte`);
    assert.equal(c64.ram[STATUS], cycles > SEES_CLK ? 0x40 : 0, `${at}: status bit 6 for the last byte only`);
    assert.equal(bus.c64Data, true, `${at}: ACPTR accepts the byte`);
  }
});

// The length of the 6502 instruction that starts with `opcode`, for the documented opcodes.
function instructionLength(opcode) {
  if (opcode === 0x20) return 3;
  if ([0x00, 0x40, 0x60].includes(opcode)) return 1;
  const column = opcode & 0x1f;
  if ([0x08, 0x0a, 0x18, 0x1a].includes(column)) return 1;
  return [0x0c, 0x0d, 0x0e, 0x19, 0x1c, 0x1d, 0x1e].includes(column) ? 3 : 2;
}

// A branch taken to another page costs a cycle more, and iec.md's figures count none (ADR-1022). The serial bus's
// code runs from listen up to serial_end, and holds no data.
test('no branch of the serial bus crosses a page', () => {
  const { c64 } = kernalReady();
  const end = label('serial_end');
  const crossing = [];
  let branches = 0;
  let at = label('listen');
  while (at < end) {
    const opcode = c64.read(at);
    if ((opcode & 0x1f) === 0x10) {
      branches += 1;
      const next = at + 2;
      const target = next + ((c64.read(at + 1) << 24) >> 24);
      if (next >> 8 !== target >> 8) crossing.push(`$${at.toString(16)}`);
    }
    at += instructionLength(opcode);
  }
  assert.equal(at, end);
  assert.ok(branches > 0);
  assert.deepEqual(crossing, []);
});

// Records what the C64 does from here on: the cycle of each NMI it takes, each read and write of $DD00 with its cycle
// and CIA 2's mask at that moment, and how often it reads or writes $DD0D.
function watch(c64) {
  const seen = { nmis: [], port: [], icr: 0 };
  const { cpu } = c64;
  const interrupt = cpu.interrupt.bind(cpu);
  cpu.interrupt = (vector, brk) => {
    if (vector === 0xfffa) seen.nmis.push(c64.cycles);
    interrupt(vector, brk);
  };
  const note = (address) => {
    if (address === 0xdd00) seen.port.push({ at: c64.cycles, mask: c64.cia2.mask });
    if (address === 0xdd0d) seen.icr += 1;
  };
  const { read, write } = cpu;
  cpu.read = (address) => {
    note(address);
    return read(address);
  };
  cpu.write = (address, value) => {
    note(address);
    write(address, value);
  };
  return seen;
}

// The eight routines with a device 8 that answers, and three that find no device: each routine and its A.
const WITH_DEVICE = [
  [LISTEN, 8], [SECOND, 0xf0], [CIOUT, 0x41], [CIOUT, 0x42], [UNLSN, 0], [TALK, 8], [TKSA, 0x6f], [ACPTR, 0],
  [UNTLK, 0],
];
const WITHOUT_DEVICE = [[LISTEN, 8], [SECOND, 0xf0], [TALK, 8]];

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  // CIA 2's timer A runs 500 cycles a round with its interrupt on and its bit in ENABL, as while RS-232 sends.
  test(`the hold-off keeps CIA 2's NMIs out of each serial bus routine, and they go on after it (${machine})`, () => {
    for (const present of [true, false]) {
      const { m } = setup({ present, ntsc });
      const { c64 } = m;
      c64.ram[ENABL] = 0x01;
      // BITTS, $B4, is $FF, as between two characters with none waiting: rs_hold waits while it is 11 or below.
      c64.ram[0xb4] = 0xff;
      c64.write(0xdd04, 0xf4);
      c64.write(0xdd05, 0x01);
      c64.write(0xdd0e, 0x01);
      c64.write(0xdd0d, 0x81);
      const seen = watch(c64);
      let used = 0;
      for (const [routine, a] of present ? WITH_DEVICE : WITHOUT_DEVICE) {
        const name = `$${routine.toString(16)}`;
        const taken = seen.nmis.length;
        m.idle(2000);
        assert.ok(seen.nmis.length > taken, `${name}: NMIs before it`);
        const first = seen.port.length;
        c64.ram[RS_LAST] = 0x80;
        m.call(routine, { a });
        const port = seen.port.slice(first);
        if (port.length > 0) used += 1;
        const inside = seen.nmis.filter((at) => port.length > 0 && at >= port[0].at && at <= port.at(-1).at);
        assert.deepEqual(inside, [], `${name}: NMIs between its uses of $DD00`);
        assert.deepEqual(port.filter((use) => use.mask !== 0), [], `${name}: $DD00 used with CIA 2 unmasked`);
        assert.deepEqual([c64.cia2.mask, c64.ram[RS_LAST]], [0x01, 0], name);
      }
      assert.equal(used, present ? 8 : 3);
      const taken = seen.nmis.length;
      m.idle(2000);
      assert.ok(seen.nmis.length > taken, 'NMIs after the last routine');
    }
  });

  test(`with ENABL 0 the serial bus routines leave CIA 2's interrupts as a program set them (${machine})`, () => {
    for (const present of [true, false]) {
      const { m } = setup({ present, ntsc });
      const { c64 } = m;
      c64.write(0xdd0d, 0x82);
      const seen = watch(c64);
      for (const [routine, a] of present ? WITH_DEVICE : WITHOUT_DEVICE) m.call(routine, { a });
      assert.ok(seen.port.length > 0);
      assert.deepEqual([seen.icr, c64.cia2.mask], [0, 0x02]);
    }
  });
}
