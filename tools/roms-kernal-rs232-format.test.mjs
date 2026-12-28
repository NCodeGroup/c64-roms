// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the formats that the KERNAL's RS-232 channel, device 2, sends in: 5 to 8 data bits, one or two stop bits and
// no, odd, even, mark or space parity (docs/designs/own-roms/kernal.md, section "RS-232"), with the test machine's peer
// on the user port, on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { kernalReady, label } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { romTest as test } from './test-needs.mjs';

const ENABL = 0x02a1;
const [SETLFS, SETNAM, OPEN, CHKOUT, CHROUT] = [0xffba, 0xffbd, 0xffc0, 0xffc9, 0xffd2];

// The values of 1200 baud, code 8, as the table of ADR-1006 gives them: a bit is 2 * (value + 100) cycles long.
const VALUES = { PAL: 0x0137, NTSC: 0x0146 };

// Every format, with bits 7 to 5 of the control and of the command register for it (the Commodore 64 Programmer's
// Reference Guide, https://archive.org/details/c64-programmer-ref, figures 6-1 and 6-2, pages 350 and 351). `bits` is
// the length of a frame: its start bit, data bits, parity bit and stop bits.
const FORMATS = [[8, 0x00], [7, 0x20], [6, 0x40], [5, 0x60]].flatMap(([dataBits, word]) => (
  [['none', 0x00], ['odd', 0x20], ['even', 0x60], ['mark', 0xa0], ['space', 0xe0]].flatMap(([parity, command]) => (
    [[1, 0x00], [2, 0x80]].map(([stopBits, stop]) => ({
      name: `${dataBits} data bits, ${parity} parity, ${stopBits} stop`,
      dataBits, parity, stopBits, command,
      control: stop | word | 8,
      bits: 1 + dataBits + (parity === 'none' ? 0 : 1) + stopBits,
    }))
  ))
));

// A machine whose file 2 is open on device 2 at 1200 baud in `format` and is the output channel, with a peer that
// listens in that format. `edges` gets each change of Sout, the cycle and the level, and `ends` the cycles at which bit
// 0 of ENABL went to 0.
function sender(ntsc, format) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  const { ram } = c64;
  const cell = 2 * (VALUES[ntsc ? 'NTSC' : 'PAL'] + 100);
  ram.set([format.control, format.command], 0xc000);
  m.call(SETLFS, { a: 2, x: 2, y: 0 });
  m.call(SETNAM, { a: 2, x: 0x00, y: 0xc0 });
  assert.equal(m.call(OPEN).a, 240);
  const peer = new Rs232Peer({ ...format, bitCycles: cell });
  c64.peer = peer;
  assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
  const edges = [];
  const ends = [];
  let sout = c64.sout;
  const sending = () => (ram[ENABL] & 1) === 1;
  const step = c64.step.bind(c64);
  c64.step = () => {
    const before = sending();
    const added = step();
    if (before && !sending()) ends.push(c64.cycles);
    if (c64.sout !== sout) {
      sout = c64.sout;
      edges.push([c64.cycles, sout]);
    }
    return added;
  };
  const put = (bytes) => bytes.forEach((a) => m.call(CHROUT, { a }, 5000000));
  // The idle loop until `done()`, by default until nothing is being sent, and until the loop itself runs again: a call
  // that came inside rs_nmi would keep the handler from its end.
  const wait = (done = () => !sending()) => {
    m.idle(1);
    const loop = c64.cpu.pc;
    m.runUntil(() => c64.cpu.pc === loop && done(), 60000000);
  };
  const pause = (cycles) => {
    const end = c64.cycles + cycles;
    wait(() => c64.cycles >= end);
  };
  return { m, c64, peer, cell, edges, ends, put, sending, wait, pause };
}

// The peer has the data bits of every byte, with no parity or framing error.
function arrived({ peer }, { dataBits, name }, bytes) {
  const data = bytes.map((byte) => byte & (0xff >> (8 - dataBits)));
  assert.deepEqual([peer.received, peer.parityErrors, peer.framingErrors], [data, 0, 0], name);
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`the peer receives every byte in every format (${machine})`, () => {
    const bytes = [0x00, 0xff, 0x55, 0xaa, 0x01, 0x10, 0x80, 0x7f, 0x41, 0x0d];
    for (const format of FORMATS) {
      const s = sender(ntsc, format);
      s.put(bytes);
      s.wait();
      arrived(s, format, bytes);
    }
  });

  test(`one and two stop bits have their length on Sout, behind the last character too (${machine})`, () => {
    for (const format of FORMATS) {
      const { edges, ends, cell, put, wait } = sender(ntsc, format);
      // Between two characters of 0 Sout goes high for the parity bit of odd and mark parity, a 1, and the stop bits.
      put([0x00, 0x00, 0x00]);
      wait();
      const high = format.stopBits + (['odd', 'mark'].includes(format.parity) ? 1 : 0);
      assert.deepEqual(edges.map(([, level]) => level), [false, true, false, true, false, true], format.name);
      const lengths = edges.slice(1).map(([at], index) => (at - edges[index][0]) / cell);
      // The last stop bit ends where bit 0 of ENABL goes to 0.
      lengths.push((ends[0] - edges.at(-1)[0]) / cell);
      const low = format.bits - high;
      lengths.forEach((length, index) => {
        const due = index % 2 === 0 ? low : high;
        assert.ok(Math.abs(length - due) <= 0.125, `${format.name}: ${length} bits for ${due}`);
      });
    }
  });

  test(`a hold-off cuts no character of any format and waits 13 bits' lengths at most (${machine})`, () => {
    const [hold, release] = [label('rs_hold'), label('rs_release')];
    const bytes = [0x00, 0xff, 0x2a, 0x15, 0x00];
    for (const format of FORMATS) {
      const s = sender(ntsc, format);
      const { m, c64, cell, put, sending, pause } = s;
      put(bytes);
      pause(0);
      // A hold-off a little later in the frame each time: a tape transfer writes to $BD, which holds the parity.
      for (let count = 0; sending(); count += 1) {
        const { cycles } = m.call(hold, {}, 200000);
        assert.ok(cycles <= 13 * cell, `${format.name}: ${cycles} cycles`);
        assert.equal(c64.sout, true, format.name);
        c64.ram[0xbd] = 0xff;
        pause(2 * cell);
        assert.equal(c64.sout, true, format.name);
        m.call(release);
        pause(cell * (0.3 + 1.7 * (count % 7)));
      }
      arrived(s, format, bytes);
    }
  });
}
