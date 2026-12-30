// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what the KERNAL's RS-232 channel, device 2, sends (docs/designs/own-roms/kernal.md, section "RS-232"), with the
// test machine's peer on the user port, on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { IDLE_LOOP, kernalReady, label } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { romTest as test } from './test-needs.mjs';

const ENABL = 0x02a1;
const RS_LAST = 0x02a5;
const [SETLFS, SETNAM, OPEN, CLOSE, CHKOUT, CHROUT] = [0xffba, 0xffbd, 0xffc0, 0xffc3, 0xffc9, 0xffd2];
const [LISTEN, RESTOR, IOINIT] = [0xffb1, 0xff8a, 0xff84];
const NAME = 0xc000;
const STOP_KEY = 63;

// The values of the eight standard rates, 50 to 1200 baud, as the table of ADR-1006 gives them, and a user rate's.
// A bit is 2 * (value + 100) cycles long.
const RATES = {
  NTSC: [0x278f, 0x1a3e, 0x11c5, 0x0e76, 0x0ced, 0x0645, 0x02f0, 0x0146],
  PAL: [0x2618, 0x1944, 0x111a, 0x0deb, 0x0c70, 0x0606, 0x02d1, 0x0137],
};
const USER = 100;

// OPEN of file `number` on device 2 with the control register `control`, a rate's code, and what it returns.
function open(m, number, control) {
  const name = [control, 0, USER & 0xff, USER >> 8];
  m.c64.ram.set(name, NAME);
  m.call(SETLFS, { a: number, x: 2, y: 0 });
  m.call(SETNAM, { a: name.length, x: NAME & 0xff, y: NAME >> 8 });
  const { a, carry } = m.call(OPEN);
  return carry ? a : 0;
}

// A machine whose file 2 is open on device 2 at the rate of `code`, 1 to 8 for the standard rates and 0 for the user
// rate, and is the output channel, with a peer that listens at that rate. `state()` is what the sender leaves: bit 0
// of ENABL, timer A's bit in CIA 2's mask, whether timer A runs, Sout, and what the buffer holds.
function sender(ntsc, code) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  const { ram, cia2 } = c64;
  const cell = 2 * ((code === 0 ? USER : RATES[ntsc ? 'NTSC' : 'PAL'][code - 1]) + 100);
  assert.equal(open(m, 2, code), 240);
  const peer = new Rs232Peer({ bitCycles: cell });
  c64.peer = peer;
  assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
  const held = () => (ram[0x029e] - ram[0x029d]) & 0xff;
  const state = () => [ram[ENABL] & 1, cia2.mask & 1, cia2.cra & 1, c64.sout, held()];
  // CHROUT of each byte, and the cycles each call took.
  const put = (bytes) => bytes.map((a) => m.call(CHROUT, { a }, 5000000).cycles);
  // The idle loop until `done()`, by default until nothing is being sent, and until the loop itself runs again: a
  // call that came inside rs_nmi would keep the handler from its end.
  const wait = (done = () => (ram[ENABL] & 1) === 0, limit = 60000000) => {
    m.idle(1);
    m.runUntil(() => c64.cpu.pc === IDLE_LOOP && done(), limit);
  };
  return { m, c64, ram, cia2, peer, cell, held, state, put, wait };
}

const vector = (ram) => ram[0x0318] + 256 * ram[0x0319];

// Counts the reads of $DD0D and the NMIs taken from here on. The test machine counts the cycles of an instruction that
// came before its read of $DD0D ahead of that read (docs/designs/own-roms/simulator.md, "CIAs"), three for an
// instruction with an absolute address, so a read there clears the bit of a timer that ran out in them.
function reads(c64) {
  const { cpu } = c64;
  const seen = { reads: 0, nmis: 0 };
  const { read } = cpu;
  cpu.read = (address) => {
    if (address === 0xdd0d) seen.reads += 1;
    return read(address);
  };
  const interrupt = cpu.interrupt.bind(cpu);
  cpu.interrupt = (to, brk) => {
    if (to === 0xfffa) seen.nmis += 1;
    interrupt(to, brk);
  };
  return seen;
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`the peer receives every byte at the eight standard rates and at a user rate (${machine})`, () => {
    const bytes = [0x00, 0xff, 0x55, 0xaa, 0x41, 0x0d];
    for (let code = 0; code <= 8; code += 1) {
      const { m, ram, cia2, peer, cell, state, wait } = sender(ntsc, code);
      assert.deepEqual([vector(ram), ram[0x9a], ram[RS_LAST]], [label('rs_nmi'), 2, 2], `code ${code}`);
      for (const a of bytes) {
        ram[RS_LAST] = 0;
        const out = m.call(CHROUT, { a, x: 3, y: 4, carry: true });
        assert.deepEqual([out.a, out.x, out.y, out.carry, ram[RS_LAST]], [a, 3, 4, false, 2], `code ${code}`);
      }
      assert.deepEqual([cia2.latchA, cia2.cra & 0x09], [cell - 1, 0x01], `code ${code}`);
      // Bit 0 of ENABL is 1 while the last character's stop bit is on the line, and 0 behind it.
      wait(() => peer.received.length === bytes.length);
      assert.equal(ram[ENABL], 1, `code ${code}`);
      wait();
      assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0], `code ${code}`);
      assert.deepEqual([ram[ENABL], ...state()], [0, 0, 0, 0, true, 0], `code ${code}`);
    }
  });

  test(`a program's own handler in $0318 that goes on to rs_nmi sends too (${machine})`, () => {
    const { ram, peer, put, wait } = sender(ntsc, 8);
    // $C200: jmp rs_nmi.
    ram.set([0x4c, label('rs_nmi') & 0xff, label('rs_nmi') >> 8], 0xc200);
    ram.set([0x00, 0xc2], 0x0318);
    put([0x41, 0x42]);
    wait();
    assert.deepEqual([peer.received, peer.framingErrors], [[0x41, 0x42], 0]);
  });

  // A program that adds in decimal is interrupted with that mode on, which rti gives back to it.
  test(`a program in decimal mode sends whole characters (${machine})`, () => {
    const { c64, m, ram, peer, put } = sender(ntsc, 8);
    const bytes = [0x00, 0xff, 0x55, 0x99];
    put(bytes);
    // $C100: sed; jmp $c101.
    ram.set([0xf8, 0x4c, 0x01, 0xc1], 0xc100);
    c64.cpu.pc = 0xc100;
    m.runUntil(() => c64.cpu.pc === 0xc101 && (ram[ENABL] & 1) === 0, 400000);
    assert.deepEqual([peer.received, peer.framingErrors, c64.cpu.d], [bytes, 0, true]);
  });

  // CHROUT starts the sender's timer with the bit's length less 1, $03FF for $0400, which a subtraction in decimal mode
  // would make $0399 of.
  test(`a program in decimal mode starts the sender at the bit's length (${machine})`, () => {
    const { c64, ram, put, wait } = sender(ntsc, 0);
    const bytes = [0x00, 0xff, 0x55, 0x99];
    // A bit of 1,024 cycles, as a user rate gives it, and a peer that listens at that rate.
    ram.set([0x00, 0x04], 0x0299);
    const peer = new Rs232Peer({ bitCycles: 0x0400 });
    c64.peer = peer;
    c64.cpu.d = true;
    put(bytes);
    assert.equal(c64.cpu.d, true);
    c64.cpu.d = false;
    wait();
    assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0]);
  });

  test(`CHROUT waits while the buffer holds 255 characters, and every one arrives (${machine})`, () => {
    const { peer, cell, held, put, wait } = sender(ntsc, 8);
    const bytes = Array.from({ length: 300 }, (_, at) => (at * 7 + 1) & 0xff);
    let most = 0;
    const cycles = bytes.map((a) => {
      const [taken] = put([a]);
      most = Math.max(most, held());
      return taken;
    });
    assert.equal(most, 255);
    assert.ok(cycles.slice(0, 255).every((taken) => taken < cell), 'no wait while there is room');
    assert.ok(Math.max(...cycles) > 9 * cell, 'a wait of a character while there is none');
    wait();
    assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0]);
  });

  test(`RUN/STOP with RESTORE ends CHROUT's wait, and the next OPEN sends again (${machine})`, () => {
    const { m, c64, ram, cia2, peer, cell, held, state, put, wait } = sender(ntsc, 1);
    // $C100: lda #$41; jsr $ffd2; jmp $c100.
    ram.set([0xa9, 0x41, 0x20, 0xd2, 0xff, 0x4c, 0x00, 0xc1], 0xc100);
    c64.cpu.pc = 0xc100;
    const room = label('rs_chrout_room');
    m.runUntil(() => c64.cpu.pc === room && held() === 255, 200000);
    c64.keys.add(STOP_KEY);
    m.restoreKey();
    const warm = label('basic_warm');
    m.runUntil(() => c64.cpu.pc === warm, 400000);
    c64.keys.delete(STOP_KEY);
    // The handler is out and nothing is sent; file 2 and what the buffer held are still there.
    assert.deepEqual([vector(ram), ram[0x98], ...state().slice(0, 4)], [0xfe47, 1, 0, 0, 0, true]);
    assert.ok(held() >= 254);
    // A second OPEN on device 2 empties the buffer and installs the handler again.
    m.idle(12 * cell);
    const before = peer.received.length;
    assert.equal(open(m, 3, 1), 0);
    assert.deepEqual([vector(ram), ...state()], [label('rs_nmi'), 0, 0, 0, true, 0]);
    assert.equal(m.call(CHKOUT, { x: 3 }).carry, false);
    put([0x31, 0x32]);
    wait();
    assert.deepEqual([peer.received.slice(before), peer.framingErrors, cia2.mask], [[0x31, 0x32], 0, 0]);
  });

  test(`a second OPEN stops what is being sent and empties the buffer (${machine})`, () => {
    const { m, ram, peer, cell, state, put, wait } = sender(ntsc, 6);
    put([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    wait(() => peer.received.length === 2);
    m.idle(3 * cell);
    assert.equal(open(m, 3, 6), 0);
    assert.deepEqual([vector(ram), ram[0x029d], ...state()], [label('rs_nmi'), 0, 0, 0, 0, true, 0]);
    // The character that was cut ends within 10 bits for the peer, and nothing follows it but what is sent now.
    m.idle(12 * cell);
    const before = peer.received.length;
    assert.ok(before <= 3);
    assert.equal(m.call(CHKOUT, { x: 3 }).carry, false);
    put([0x5a]);
    wait();
    assert.deepEqual([peer.received.slice(before), peer.framingErrors], [[0x5a], 0]);
  });

  test(`CLOSE with bytes unsent stops sending and gives $0318 and CIA 2 back (${machine})`, () => {
    const { m, c64, ram, cia2, peer, cell, state, put, wait } = sender(ntsc, 6);
    put([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    wait(() => peer.received.length === 2);
    m.idle(3 * cell);
    // A program made RTS an output and pulled it low.
    c64.write(0xdd03, 0x02);
    c64.write(0xdd01, 0x00);
    const closed = m.call(CLOSE, { a: 2 });
    assert.deepEqual([closed.carry, closed.a], [true, 240]);
    assert.deepEqual([vector(ram), cia2.mask, c64.read(0xdd01) & 0x02, ram[0xfa], ...state().slice(0, 4)],
      [0xfe47, 0, 0x02, 0, 0, 0, 0, true]);
    m.idle(30 * cell);
    assert.ok(peer.received.length <= 3);
    assert.equal(peer.framingErrors, 0);
    // With no buffer CHROUT drops its character and starts nothing.
    const out = m.call(CHROUT, { a: 0x41 });
    assert.deepEqual([out.a, out.carry, ...state().slice(0, 3)], [0x41, false, 0, 0, 0]);
  });

  test(`RESTORE while bytes are sent reaches the default handler, and every byte arrives (${machine})`, () => {
    const { m, c64, peer, cell, put, wait } = sender(ntsc, 8);
    const bytes = Array.from({ length: 40 }, (_, at) => (at * 37 + 5) & 0xff);
    put(bytes);
    const passed = label('nmi_passed');
    m.idle(1);
    // A press every bit and 3 cycles, so the presses fall on every part of a bit, the handler's own run included.
    let presses = 0;
    for (; presses < 300; presses += 1) {
      m.run(cell + 3);
      // CIA 2's NMI that is taken next and RESTORE's would be one edge: the press waits for the handler.
      while (c64.cpu.nmiPending) m.step();
      m.restoreKey();
      m.runUntil(() => c64.cpu.pc === passed, 1000);
    }
    wait();
    assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0]);
  });

  test(`an NMI reads $DD0D once, so RESTORE loses no bit of a character on its way (${machine})`, () => {
    const { m, c64, peer, cell, put, wait } = sender(ntsc, 8);
    const bytes = Array.from({ length: 100 }, (_, at) => (at * 37 + 5) & 0xff);
    put(bytes);
    const seen = reads(c64);
    m.idle(1);
    // A press every bit and 1 cycle, so that one falls on each instruction of a bit, the handler's own included. A read
    // clears $DD0D (the Commodore 64 Programmer's Reference Guide, https://archive.org/details/c64-programmer-ref, page
    // 433): a second read in one NMI clears the bit of a timer A that ran out since the first, and nothing writes the
    // next bit.
    for (let presses = 0; presses < 900; presses += 1) {
      m.run(cell + 1);
      // CIA 2's NMI that is taken next and RESTORE's would be one edge: the press waits for the handler.
      while (c64.cpu.nmiPending) m.step();
      m.restoreKey();
    }
    // The last press's NMI ends before wait() starts the idle loop anew.
    m.runUntil(() => c64.cpu.pc === IDLE_LOOP && !c64.cpu.nmiPending, 20000);
    wait();
    assert.equal(seen.reads, seen.nmis, 'an NMI read $DD0D twice');
    assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0], 'a bit lasted two lengths');
  });

  test(`a serial bus call lets the channel go on, and RESTOR with IOINIT leave CHROUT to buffer (${machine})`, () => {
    const { m, ram, peer, cell, held, state, put, wait } = sender(ntsc, 6);
    put([1, 2, 3, 4, 5, 6]);
    wait(() => peer.received.length === 2);
    // No device 8 is on the bus. LISTEN holds CIA 2's interrupts off: the channel goes on sending behind it.
    m.call(LISTEN, { a: 8 });
    assert.deepEqual([ram[RS_LAST], ...state().slice(0, 3)], [0, 1, 1, 1]);
    wait();
    assert.deepEqual(state(), [0, 0, 0, true, 0]);
    m.idle(12 * cell);
    assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
    const before = peer.received.length;
    put([0x5a]);
    wait();
    assert.deepEqual([peer.received.slice(before), ram[RS_LAST]], [[0x5a], 2]);
    // RESTOR and IOINIT, which the KERNAL runs for RUN/STOP with RESTORE, take the handler out and stop the sender:
    // CHROUT buffers its character and starts nothing until the next OPEN.
    put([1, 2, 3]);
    m.call(RESTOR);
    m.call(IOINIT);
    const waiting = held();
    put([4]);
    m.idle(30 * cell);
    assert.deepEqual([vector(ram), held(), ...state().slice(0, 3)], [0xfe47, waiting + 1, 0, 0, 0]);
  });
}
