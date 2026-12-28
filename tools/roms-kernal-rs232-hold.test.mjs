// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests that a hold-off begins between two characters of the KERNAL's RS-232 channel, device 2, so that a serial bus
// call cuts none (docs/designs/own-roms/kernal.md, section "RS-232"), with the test machine's peer on the user port and
// its drive on the bus, on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { readD64 } from './d64-write.mjs';
import { kernalReady, label } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { romTest as test } from './test-needs.mjs';

const ENABL = 0x02a1;
const BITTS = 0xb4;
const STOP_KEY = 63;
const [SETLFS, SETNAM, OPEN, CHKIN, CHKOUT, CHROUT, LOAD] = [
  0xffba, 0xffbd, 0xffc0, 0xffc6, 0xffc9, 0xffd2, 0xffd5,
];
const [LISTEN, SECOND, CIOUT, UNLSN, TALK, TKSA, ACPTR, UNTLK] = [
  0xffb1, 0xff93, 0xffa8, 0xffae, 0xffb4, 0xff96, 0xffa5, 0xffab,
];
// The values of 50 and of 1200 baud, as the table of ADR-1006 gives them, and their codes for OPEN: a bit is
// 2 * (value + 100) cycles long.
const RATES = { 50: { PAL: 0x2618, NTSC: 0x278f }, 1200: { PAL: 0x0137, NTSC: 0x0146 } };
const CODES = { 50: 1, 1200: 8 };
const disk = sampleDisk();
const program = readD64(disk).files.find((file) => file.name === 'SAMPLE BASIC').data;

// A machine whose file 2 is open on device 2 at `rate` and is the output channel, with a peer that listens at that
// rate and, with `drive`, the drive and the sample disk. `edges` gets each change of Sout: the cycle, the level and
// bit 0 of ENABL.
function sender(ntsc, rate, drive = true) {
  const m = kernalReady({ ntsc, drive, disk });
  const { c64 } = m;
  const { ram } = c64;
  const cell = 2 * (RATES[rate][ntsc ? 'NTSC' : 'PAL'] + 100);
  ram[0xc000] = CODES[rate];
  m.call(SETLFS, { a: 2, x: 2, y: 0 });
  m.call(SETNAM, { a: 1, x: 0x00, y: 0xc0 });
  assert.equal(m.call(OPEN).a, 240);
  const peer = new Rs232Peer({ bitCycles: cell });
  c64.peer = peer;
  assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
  const edges = [];
  let sout = c64.sout;
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    if (c64.sout !== sout) {
      sout = c64.sout;
      edges.push([c64.cycles, sout, ram[ENABL] & 1]);
    }
    return added;
  };
  const put = (bytes) => bytes.forEach((a) => m.call(CHROUT, { a }, 5000000));
  // The idle loop until `done()`, by default until nothing is being sent, and until the loop itself runs again: a
  // call that came inside rs_nmi would keep the handler from its end.
  const wait = (done = () => (ram[ENABL] & 1) === 0, limit = 60000000) => {
    m.idle(1);
    const loop = c64.cpu.pc;
    m.runUntil(() => c64.cpu.pc === loop && done(), limit);
  };
  return { m, c64, ram, peer, cell, edges, put, wait };
}

// The bytes of the frames on Sout. Each frame begins at a falling edge, has its edges at whole bits from there, an
// eighth of a bit at most to either side, and a stop bit that is high for its length or longer.
function frames(edges, cell) {
  const bytes = [];
  let at = 0;
  while (at < edges.length) {
    const [start, level] = edges[at];
    assert.equal(level, false, `a frame begins with a falling edge, at ${start}`);
    const bits = [];
    let high = false;
    for (at += 1; at < edges.length && edges[at][0] < start + 9.5 * cell; at += 1) {
      const cells = (edges[at][0] - start) / cell;
      assert.ok(Math.abs(cells - Math.round(cells)) <= 0.125, `an edge ${cells} bits behind a start bit, at ${start}`);
      while (bits.length < Math.round(cells)) bits.push(high ? 1 : 0);
      high = edges[at][1];
    }
    assert.equal(high, true, `a stop bit is high, at ${start}`);
    while (bits.length < 9) bits.push(1);
    bytes.push(bits.slice(1).reduce((byte, bit, index) => byte | (bit << index), 0));
  }
  return bytes;
}

// Every character arrived whole, once and in order, Sout carried nothing else, and bit 0 of ENABL was 1 until the
// last one had gone.
function whole({ ram, peer, cell, edges }, bytes) {
  assert.deepEqual([peer.received, peer.framingErrors], [bytes, 0]);
  assert.deepEqual(frames(edges, cell), bytes);
  assert.deepEqual([edges.filter((edge) => edge[2] !== 1), ram[ENABL] & 1], [[], 0]);
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  for (const rate of [50, 1200]) {
    test(`a LOAD from the drive cuts no character of a full buffer (${machine}, ${rate} baud)`, () => {
      const s = sender(ntsc, rate);
      const { m, ram, peer } = s;
      const bytes = Array.from({ length: 255 }, (_, at) => (at * 7 + 1) & 0xff);
      s.put(bytes);
      ram.set([...'SAMPLE BASIC'].map((char) => char.charCodeAt(0)), 0xc100);
      m.call(SETNAM, { a: 12, x: 0x00, y: 0xc1 });
      m.call(SETLFS, { a: 1, x: 8, y: 0 });
      const loaded = m.call(LOAD, { a: 0, x: 0x00, y: 0x40 }, 100000000);
      const end = 0x4000 + program.length - 2;
      assert.deepEqual([loaded.carry, loaded.x + 256 * loaded.y, ram[0x90]], [false, end, 64]);
      assert.deepEqual(ram.subarray(0x4000, end), program.subarray(2));
      // Each of the load's calls let a character go first, so the buffer went out while it loaded.
      assert.ok(peer.received.length >= 254, `${peer.received.length} characters during the load`);
      s.wait();
      whole(s, bytes);
    });

    test(`each serial bus routine waits for the character on its way (${machine}, ${rate} baud)`, () => {
      const s = sender(ntsc, rate);
      const { m, ram, cell } = s;
      const bytes = Array.from({ length: 24 }, (_, at) => (at * 37 + 5) & 0xff);
      s.put(bytes);
      // The command I for the drive, then the first character of its status. In a frame of 10 bits, 8 of them data and
      // one a stop bit, BITTS is 10 while the start bit is on the line, 9 to 3 for the first seven data bits, 0 for the
      // last one, and 11 while a character waits for its start bit. The last number is the bits up to the stop bit.
      const calls = [
        [LISTEN, 8, 10, 9], [SECOND, 0x6f, 7, 6], [CIOUT, 0x49, 0, 1], [UNLSN, 0, 11, 10],
        [TALK, 8, 5, 4], [TKSA, 0x6f, 9, 8], [ACPTR, 0, 3, 2], [UNTLK, 0, 8, 7],
      ];
      for (const [routine, a, bitts, bits] of calls) {
        const name = `$${routine.toString(16)}`;
        s.wait(() => ram[BITTS] === bitts);
        const out = m.call(routine, { a }, 30000000);
        assert.ok(out.cycles > bits * cell, `${name} returned after ${out.cycles} cycles`);
        assert.deepEqual([ram[0x90] & 0x83, ram[ENABL] & 1], [0, 1], name);
        if (routine === ACPTR) assert.equal(out.a, 0x30);
      }
      s.wait();
      whole(s, bytes);
    });
  }

  test(`a character that begins as rs_hold masks CIA 2 is waited for (${machine})`, () => {
    const s = sender(ntsc, 1200, false);
    const { m, c64, ram, cell } = s;
    const bytes = [0x41, 0x00, 0xff, 0x5a, 0x31];
    s.put(bytes);
    s.wait(() => ram[BITTS] === 4);
    // As rs_hold comes to write the mask, with BITTS at 11, the CPU is kept away for 1024 cycles, as an interrupt of
    // a program's own would keep it: 512 times NOP at $C200 and a jump back. The next start bit goes out meanwhile.
    const mask = label('rs_hold_mask');
    ram.fill(0xea, 0xc200, 0xc400);
    ram.set([0x4c, mask & 0xff, mask >> 8], 0xc400);
    let masks = 0;
    const step = c64.step;
    c64.step = () => {
      if (c64.cpu.pc === mask && !c64.cpu.nmiPending) {
        masks += 1;
        if (masks === 1) c64.cpu.pc = 0xc200;
      }
      return step();
    };
    m.call(label('rs_hold'), {}, 50000);
    c64.step = step;
    // rs_hold wrote the mask a second time, behind that character, and Sout is high between two characters.
    assert.deepEqual([masks, c64.cia2.mask, ram[BITTS] >= 11, c64.sout], [3, 0, true, true]);
    // The peer has that character once its stop bit is half over, and nothing more comes while CIA 2 is masked.
    m.idle(cell);
    const sent = s.peer.received.length;
    m.idle(30 * cell);
    assert.equal(s.peer.received.length, sent);
    m.call(label('rs_release'));
    s.wait();
    whole(s, bytes);
  });

  // An NMI that CIA 2 raises as rs_hold writes the mask is taken behind the write (item 2 of ADR-1051: a hold-off
  // begins between two characters), and the receiver then lets timer B's interrupt through inside the hold-off. The
  // test machine drops such an NMI and bit 7 of $DD0D with the mask, so the test puts both back.
  test(`an edge on Sin as rs_hold masks CIA 2 leaves every interrupt masked (${machine})`, () => {
    const { m, c64, ram } = sender(ntsc, 1200, false);
    const { cia2, cpu } = c64;
    assert.equal(m.call(CHKIN, { x: 2 }).carry, false);
    const write = label('rs_hold_mask') + 2;
    const [step, read] = [c64.step, cia2.read];
    let edges = 0;
    c64.step = () => {
      const now = cpu.pc === write && edges === 0;
      if (now) {
        edges += 1;
        cia2.flag();
      }
      const added = step();
      if (now) {
        cpu.nmi();
        cia2.read = (register) => {
          if (register === 13) cia2.read = read;
          return read.call(cia2, register) | (register === 13 ? 0x80 : 0);
        };
      }
      return added;
    };
    m.call(label('rs_hold'), {}, 50000);
    // The handler took the edge for a start bit, so bit 1 of ENABL is 1, and no interrupt comes in the hold-off.
    assert.deepEqual([edges, ram[ENABL]], [1, 0x02]);
    assert.equal(cia2.mask, 0, "the receiver unmasks timer B's interrupt in a hold-off");
    m.call(label('rs_release'));
    assert.equal(cia2.mask, 0x02);
  });

  test(`RUN/STOP with RESTORE ends rs_hold's wait when bit 0 of ENABL has no sender behind it (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    const hold = label('rs_hold');
    // A program set the bit itself: BITTS stays 0. $C100: jsr rs_hold; jmp $c100.
    c64.ram[ENABL] = 0x01;
    c64.ram[BITTS] = 0;
    c64.ram.set([0x20, hold & 0xff, hold >> 8, 0x4c, 0x00, 0xc1], 0xc100);
    c64.cpu.pc = 0xc100;
    m.run(100000);
    assert.equal(c64.cpu.pc >= label('rs_hold_flight') && c64.cpu.pc < label('rs_hold_mask'), true);
    c64.keys.add(STOP_KEY);
    m.restoreKey();
    m.runUntil(() => c64.cpu.pc === label('basic_warm'), 400000);
    c64.keys.delete(STOP_KEY);
    assert.equal(c64.ram[ENABL], 0);
  });
}
