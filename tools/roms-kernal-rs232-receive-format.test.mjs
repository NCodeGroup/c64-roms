// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the formats that the KERNAL's RS-232 channel, device 2, receives in, 5 to 8 data bits, one or two stop bits and
// no, odd, even, mark or space parity, and what RSSTAT says of a character with a fault
// (docs/designs/own-roms/kernal.md, section "RS-232"), with the test machine's peer on the user port, on a PAL and an
// NTSC machine.

import assert from 'node:assert/strict';
import { IDLE_LOOP, kernalReady } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { romTest as test } from './test-needs.mjs';

const [ENABL, RIDBE] = [0x02a1, 0x029b];
const [SETLFS, SETNAM, OPEN, CHKIN, CHKOUT] = [0xffba, 0xffbd, 0xffc0, 0xffc6, 0xffc9];
const [CHROUT, GETIN, READST] = [0xffd2, 0xffe4, 0xffb7];
// RSSTAT's bits (the Commodore 64 Programmer's Reference Guide, https://archive.org/details/c64-programmer-ref, figure
// 6-3, page 355).
const [PARITY, FRAMING, OVERRUN, BREAK] = [0x01, 0x02, 0x04, 0x80];

// The values of 1200 baud, code 8, as the table of ADR-1006 gives them: a bit is 2 * (value + 100) cycles long.
const VALUES = { PAL: 0x0137, NTSC: 0x0146 };

// Every format, with bits 7 to 5 of the control and of the command register for it (the guide, figures 6-1 and 6-2,
// pages 350 and 351).
const FORMATS = [[8, 0x00], [7, 0x20], [6, 0x40], [5, 0x60]].flatMap(([dataBits, word]) => (
  [['none', 0x00], ['odd', 0x20], ['even', 0x60], ['mark', 0xa0], ['space', 0xe0]].flatMap(([parity, command]) => (
    [[1, 0x00], [2, 0x80]].map(([stopBits, stop]) => ({
      name: `${dataBits} data bits, ${parity} parity, ${stopBits} stop`,
      dataBits, parity, stopBits, command, control: stop | word | 8,
    }))
  ))
));
const format = (dataBits, parity, stopBits) => (
  FORMATS.find((one) => one.dataBits === dataBits && one.parity === parity && one.stopBits === stopBits));

// A machine whose file 2 is open on device 2 at 1200 baud in `format` and is the input channel, with a peer that sends
// in that format, with bits `clock` times as long as the channel's.
function receiver(ntsc, { control, command, ...frame }, clock = 1) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  const { ram, cia2 } = c64;
  const cell = 2 * (VALUES[ntsc ? 'NTSC' : 'PAL'] + 100);
  ram.set([control, command], 0xc000);
  m.call(SETLFS, { a: 2, x: 2, y: 0 });
  m.call(SETNAM, { a: 2, x: 0x00, y: 0xc0 });
  assert.equal(m.call(OPEN).a, 240);
  const peer = new Rs232Peer({ ...frame, bitCycles: cell * clock });
  c64.peer = peer;
  assert.equal(m.call(CHKIN, { x: 2 }).carry, false);
  // The idle loop until `done()` and until the loop itself runs again: a call that came inside rs_nmi would keep the
  // handler from its end. By default until the peer has sent everything and the channel neither sends nor receives.
  const wait = (done = () => !peer.sending && (ram[ENABL] & 3) === 0) => {
    m.idle(1);
    m.runUntil(() => c64.cpu.pc === IDLE_LOOP && done(), 60000000);
  };
  const pause = (cycles) => {
    const end = c64.cycles + cycles;
    wait(() => c64.cycles >= end);
  };
  const get = (count) => Array.from({ length: count }, () => m.call(GETIN).a);
  // The status, which a second read finds clear.
  const status = () => {
    const { a } = m.call(READST);
    assert.equal(m.call(READST).a, 0);
    return a;
  };
  // What the receiver leaves between two characters: bit 4 of ENABL, FLAG's interrupt and timer B at rest.
  const waiting = () => assert.deepEqual([ram[ENABL], cia2.mask & 0x10, cia2.crb & 1], [0x10, 0x10, 0]);
  return { m, c64, ram, peer, cell, wait, pause, get, status, waiting };
}

// The cells of a frame of `byte` with some of them turned round: `parity` the parity bit's and `stop` the first stop
// bit's. A low stop bit has a high cell behind it.
function spoiled(peer, byte, { parity = false, stop = false }) {
  const cells = peer.frame(byte);
  const last = 1 + peer.dataBits;
  if (parity) cells[last] = 1 - cells[last];
  if (stop) cells[last + (peer.parity === 'none' ? 0 : 1)] = 0;
  return [...cells, 1];
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`every byte arrives in every format while the C64 sends (${machine})`, () => {
    for (const one of FORMATS) {
      const { m, peer, wait, get, status, waiting } = receiver(ntsc, one);
      const count = 1 << one.dataBits;
      const bytes = Array.from({ length: count }, (_, at) => (at * 77 + 13) & (count - 1));
      assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
      for (let at = 0; at < count; at += 128) {
        const some = bytes.slice(at, at + 128);
        peer.send(some);
        for (const a of some) m.call(CHROUT, { a });
        wait();
        assert.deepEqual([get(some.length), status()], [some, 0], one.name);
      }
      assert.deepEqual([peer.received, peer.parityErrors, peer.framingErrors], [bytes, 0, 0], one.name);
      waiting();
    }
  });

  // The peer's characters begin at 8 places of the C64's bits, and its bits are as long as the channel's or half a
  // percent shorter or longer, so the two directions' interrupts meet all over a bit, in every format, the one whose
  // handler takes longest among them.
  test(`characters both ways at once arrive wherever their bits meet (${machine})`, () => {
    for (const one of FORMATS) {
      const bytes = [0x00, 0xff, 0x15, 0x0a, 0x01, 0x90].map((byte) => byte & ((1 << one.dataBits) - 1));
      for (const clock of [0.995, 1, 1.005]) {
        const { m, peer, cell, wait, pause, get, status } = receiver(ntsc, one, clock);
        assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
        for (let place = 0; place < 8; place += 1) {
          const message = `${one.name}, clock ${clock}, place ${place}`;
          peer.received = [];
          for (const a of [...bytes, ...bytes]) m.call(CHROUT, { a });
          pause((place * cell) / 8);
          peer.send(bytes);
          wait();
          assert.deepEqual([get(bytes.length), status()], [bytes, 0], message);
          const sent = [peer.received, peer.parityErrors, peer.framingErrors];
          assert.deepEqual(sent, [[...bytes, ...bytes], 0, 0], message);
        }
      }
    }
  });

  test(`a program in decimal mode sends and receives in every format (${machine})`, () => {
    for (const one of FORMATS) {
      const { m, c64, ram, peer, get, status } = receiver(ntsc, one);
      const bytes = [0x00, 0xff, 0x19, 0x06].map((byte) => byte & ((1 << one.dataBits) - 1));
      assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
      for (const a of bytes) m.call(CHROUT, { a });
      peer.send(bytes);
      // $C100: sed; jmp $c101.
      ram.set([0xf8, 0x4c, 0x01, 0xc1], 0xc100);
      c64.cpu.pc = 0xc100;
      m.runUntil(() => c64.cpu.pc === 0xc101 && !peer.sending && (ram[ENABL] & 3) === 0, 400000);
      assert.equal(c64.cpu.d, true, one.name);
      c64.cpu.d = false;
      assert.deepEqual([get(bytes.length), status()], [bytes, 0], one.name);
      assert.deepEqual([peer.received, peer.parityErrors, peer.framingErrors], [bytes, 0, 0], one.name);
    }
  });

  test(`a wrong parity bit, a low stop bit and a break give their status in every format (${machine})`, () => {
    for (const one of FORMATS) {
      const { peer, cell, wait, pause, get, status, waiting } = receiver(ntsc, one);
      const checked = one.parity === 'odd' || one.parity === 'even';
      const faults = [
        // Mark and space parity have a bit that is received and not checked.
        ...(one.parity === 'none' ? [] : [[{ parity: true }, checked ? PARITY : 0]]),
        [{ stop: true }, FRAMING],
        ...(checked ? [[{ parity: true, stop: true }, PARITY | FRAMING]] : []),
      ];
      for (const [fault, expected] of faults) {
        for (const byte of [0x15, 0x01, 0x10]) {
          const message = `${one.name}: ${byte} with ${Object.keys(fault)}`;
          peer.sendCells(spoiled(peer, byte, fault));
          wait();
          // The character is in the buffer all the same, and the next good one has no fault.
          assert.deepEqual([get(1), status()], [[byte], expected], message);
          waiting();
          peer.send([0x0a]);
          wait();
          assert.deepEqual([get(1), status()], [[0x0a], 0], message);
        }
      }
      // A character of zeros with a wrong parity bit is no break: its stop bit is high.
      if (checked) {
        peer.sendCells(spoiled(peer, 0x00, { parity: true }));
        wait();
        assert.deepEqual([get(1), status()], [[0x00], PARITY], one.name);
      }
      // A break is one character of zeros, however long the line stays low. Its parity bit is low, which is wrong for
      // odd parity. While the line is low the receiver waits, also behind the read of the status.
      peer.sendCells([...Array(40).fill(0), 1]);
      pause(20 * cell);
      const low = FRAMING | BREAK | (one.parity === 'odd' ? PARITY : 0);
      waiting();
      assert.deepEqual([get(1), status()], [[0x00], low], one.name);
      pause(10 * cell);
      waiting();
      wait();
      assert.deepEqual([get(1), status()], [[0x00], 0x08], one.name);
      peer.send([0x15, 0x00]);
      wait();
      assert.deepEqual([get(2), status()], [[0x15, 0x00], 0], one.name);
    }
  });

  test(`the status keeps every fault until it is read, also of a character that is lost (${machine})`, () => {
    const { ram, peer, wait, get, status } = receiver(ntsc, format(7, 'even', 1));
    peer.sendCells(spoiled(peer, 0x41, { parity: true }));
    peer.send([0x42]);
    peer.sendCells(spoiled(peer, 0x43, { stop: true }));
    peer.send([0x44]);
    wait();
    assert.deepEqual([get(4), status()], [[0x41, 0x42, 0x43, 0x44], PARITY | FRAMING]);
    // With 255 characters in the buffer the next one is lost, and its own fault is noted with the overrun.
    const first = ram[RIDBE];
    peer.send(Array(255).fill(0x2a));
    peer.sendCells(spoiled(peer, 0x43, { parity: true }));
    wait();
    assert.deepEqual([ram[RIDBE], status()], [(first + 255) & 0xff, PARITY | OVERRUN]);
    assert.deepEqual([get(256), status()], [[...Array(255).fill(0x2a), 0], 0x08]);
  });

  test(`a channel with two stop bits receives characters with one (${machine})`, () => {
    for (const parity of ['none', 'even']) {
      const { peer, wait, get, status } = receiver(ntsc, format(8, parity, 2));
      const bytes = [0x00, 0xff, 0x55, 0x80, 0x01];
      peer.stopBits = 1;
      peer.send(bytes);
      wait();
      assert.deepEqual([get(bytes.length), status()], [bytes, 0], parity);
    }
  });
}
