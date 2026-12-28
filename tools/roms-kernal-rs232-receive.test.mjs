// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what the KERNAL's RS-232 channel, device 2, receives from the test machine's peer
// (docs/designs/own-roms/kernal.md, section "RS-232"), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { kernalReady, label } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { romTest as test } from './test-needs.mjs';

const [ENABL, RSSTAT, RIDBE, RS_LAST, BITTS] = [0x02a1, 0x0297, 0x029b, 0x02a5, 0xb4];
const [SETLFS, SETNAM, OPEN, CLOSE, CHKIN, CHKOUT] = [0xffba, 0xffbd, 0xffc0, 0xffc3, 0xffc6, 0xffc9];
const [CHRIN, CHROUT, GETIN, READST] = [0xffcf, 0xffd2, 0xffe4, 0xffb7];
const STOP_KEY = 63;
// The values of the eight standard rates, 50 to 1200 baud, as the table of ADR-1006 gives them: a bit is
// 2 * (value + 100) cycles long.
const RATES = {
  NTSC: [0x278f, 0x1a3e, 0x11c5, 0x0e76, 0x0ced, 0x0645, 0x02f0, 0x0146],
  PAL: [0x2618, 0x1944, 0x111a, 0x0deb, 0x0c70, 0x0606, 0x02d1, 0x0137],
};

// OPEN of file `number` on device 2 at the rate of `code`, 1 to 8, and what it returns.
function open(m, number, code) {
  m.c64.ram[0xc000] = code;
  m.call(SETLFS, { a: number, x: 2, y: 0 });
  m.call(SETNAM, { a: 1, x: 0x00, y: 0xc0 });
  const { a, carry } = m.call(OPEN);
  return carry ? a : 0;
}

// A machine whose file 2 is open on device 2 at the rate of `code` and is the input channel, with a peer that sends at
// that rate. `state()` is what the receiver leaves: ENABL, CIA 2's mask and whether timer B runs.
function receiver(ntsc, code = 8) {
  const m = kernalReady({ ntsc });
  const { c64 } = m;
  const { ram, cia2 } = c64;
  const cell = 2 * (RATES[ntsc ? 'NTSC' : 'PAL'][code - 1] + 100);
  assert.equal(open(m, 2, code), 240);
  const peer = new Rs232Peer({ bitCycles: cell });
  c64.peer = peer;
  assert.equal(m.call(CHKIN, { x: 2 }).carry, false);
  const state = () => [ram[ENABL], cia2.mask, cia2.crb & 1];
  // The idle loop until `done()` and until the loop itself runs again: a call that came inside rs_nmi would keep the
  // handler from its end. By default until the peer has sent everything and the channel neither sends nor receives.
  const wait = (done = () => !peer.sending && (ram[ENABL] & 3) === 0, limit = 60000000) => {
    m.idle(1);
    const loop = c64.cpu.pc;
    m.runUntil(() => c64.cpu.pc === loop && done(), limit);
  };
  const pause = (cycles) => {
    const end = c64.cycles + cycles;
    wait(() => c64.cycles >= end);
  };
  // GETIN, `count` times.
  const get = (count) => Array.from({ length: count }, () => m.call(GETIN).a);
  return { m, c64, ram, cia2, peer, cell, state, wait, pause, get };
}

const vector = (ram) => ram[0x0318] + 256 * ram[0x0319];

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`the peer and the C64 exchange bytes both ways at once at the eight standard rates (${machine})`, () => {
    const out = [0x00, 0xff, 0x55, 0xaa, 0x41, 0x0d];
    const back = [0x0d, 0x80, 0x01, 0xfe, 0x00, 0x5a, 0xa5];
    for (let code = 1; code <= 8; code += 1) {
      const { m, ram, peer, state, wait, get } = receiver(ntsc, code);
      // The first CHKIN turns the receiver on: bit 4 of ENABL and FLAG's interrupt, and device 2 was the last I/O used.
      assert.deepEqual([ram[0x99], ram[RS_LAST], ...state()], [2, 2, 0x10, 0x10, 0], `code ${code}`);
      assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
      for (const a of out) m.call(CHROUT, { a });
      peer.send(back);
      // A CHKIN while characters come and go, as each GET# makes one, changes nothing.
      wait(() => (ram[ENABL] & 3) === 3);
      const before = state();
      m.call(CHKIN, { x: 2 });
      assert.deepEqual(state(), before, `code ${code}`);
      wait();
      assert.deepEqual([get(back.length), peer.received, peer.framingErrors], [back, out, 0], `code ${code}`);
      assert.deepEqual([ram[RSSTAT], ...state()], [0, 0x10, 0x12, 0], `code ${code}`);
    }
  });

  // rs_turn changes the receiver's bits of ENABL with a read and a write. The sender's last NMI, which sets bit 0 to 0
  // and stops timer A, can come between the two, and the write would then set bit 0 again for good: the loop of the
  // guide's page 356 and a hold-off would wait for ever. Timer A is made to run out inside the read, at the start bit's
  // edge and behind the stop bit.
  test(`a sender that ends inside the receiver's change of ENABL leaves bit 0 at 0 (${machine})`, () => {
    for (const [visits, cells] of [[1, 11.5], [2, 1.9]]) {
      const { m, c64, ram, cia2, peer, cell, state, wait, pause, get } = receiver(ntsc);
      const turn = label('rs_turn');
      assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
      m.call(CHROUT, { a: 0x41 });
      pause(cells * cell);
      const loop = c64.cpu.pc;
      peer.send([0x5a]);
      for (let visit = 0; visit < visits; visit += 1) {
        m.step();
        m.runUntil(() => c64.cpu.pc === turn, 12 * cell);
      }
      // The last stop bit is on the line, so timer A's next NMI ends the sending.
      assert.deepEqual([ram[BITTS], ram[ENABL] & 1, cia2.cra & 1], [0xff, 1, 1], `visit ${visits}`);
      cia2.counterA = 0;
      m.runUntil(() => c64.cpu.pc === loop, 2000);
      wait();
      assert.deepEqual([...state(), cia2.cra & 1, get(1), peer.received], [0x10, 0x12, 0, 0, [0x5a], [0x41]]);
    }
  });

  // The handler's read of $DD0D lets CIA 2's line go, so an NMI of the receiver's can come behind each instruction of
  // the sender's last one, which sets bit 0 of ENABL to 0 and stops timer A. While the timer doesn't run, rs_turn sets
  // that bit to 0 itself, and a dec of the sender's behind that spoils the receiver's bits. The receiver's NMI is a
  // start bit's edge and then a stop bit's sample, which timer B is made to raise.
  test(`a receiver's NMI inside the sender's last one leaves ENABL right (${machine})`, () => {
    const [next, done] = [label('rs_nmi_next'), label('rs_nmi_done')];
    for (const sample of [false, true]) {
      let count = 0;
      for (let inside = true; inside; count += 1) {
        const { m, c64, ram, cia2, peer, cell, state, wait, pause, get } = receiver(ntsc);
        assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
        m.call(CHROUT, { a: 0x41 });
        pause(2.6 * cell);
        const loop = c64.cpu.pc;
        if (sample) peer.send([0x5a]);
        // The last stop bit has had its length: BITTS is $FE.
        m.runUntil(() => c64.cpu.pc === next && ram[BITTS] === 0xfe, 12 * cell);
        for (let at = 0; at < count; at += 1) m.step();
        inside = c64.cpu.pc !== done;
        if (sample) {
          // The sample is the character's tenth: BITCI, $A8, is 0.
          assert.deepEqual([ram[0xa8], cia2.crb & 1], [0, 1]);
          cia2.counterB = 0;
        } else {
          peer.send([0x5a]);
        }
        m.runUntil(() => c64.cpu.pc === loop, 2000);
        const message = `${sample ? 'a sample' : 'an edge'} ${count} instructions into the sender's end spoils ENABL`;
        assert.deepEqual([ram[ENABL], cia2.cra & 1], [sample ? 0x10 : 0x02, 0], message);
        wait();
        assert.deepEqual([...state(), get(1), peer.received], [0x10, 0x12, 0, [0x5a], [0x41]], message);
      }
      assert.ok(count > 10, `${count} places`);
    }
  });

  // Two falling edges of Sin close to each other, as a line that bounces makes them: from the read of $DD0D until
  // FLAG's interrupt is masked, the second raises an NMI inside the first one's, and only one of the two may start the
  // character.
  test(`a second edge on Sin inside FLAG's NMI starts the character once (${machine})`, () => {
    let count = 0;
    for (let open = true; open; count += 1) {
      const { m, c64, ram, cia2, peer, cell, state, wait, get } = receiver(ntsc);
      m.idle(1);
      const loop = c64.cpu.pc;
      peer.send([0x5a]);
      m.runUntil(() => c64.cpu.pc === label('rs_nmi_cia'), cell);
      for (let at = 0; at < count; at += 1) m.step();
      open = (cia2.mask & 0x10) !== 0;
      cia2.flag();
      m.runUntil(() => c64.cpu.pc === loop, 2000);
      const message = `an edge ${count} instructions behind the read of $DD0D stops the receiver`;
      assert.deepEqual([ram[ENABL], cia2.crb & 1], [0x02, 1], message);
      wait();
      assert.deepEqual([...state(), get(2)], [0x10, 0x12, 0, [0x5a, 0]], message);
    }
    assert.ok(count > 5, `${count} places`);
  });

  test(`an empty buffer and over 255 unread characters give their status, which READST clears (${machine})`, () => {
    const { m, ram, peer, wait, get } = receiver(ntsc);
    const status = () => [m.call(READST).a, m.call(READST).a];
    // An empty buffer: a null and bit 3, with X and Y kept.
    ram[RS_LAST] = 0;
    const none = m.call(GETIN, { x: 3, y: 4, carry: true });
    assert.deepEqual([none.a, none.x, none.y, none.carry, ram[RS_LAST], ram[RSSTAT]], [0, 3, 4, false, 2, 8]);
    assert.deepEqual(status(), [8, 0]);
    // The buffer holds 255 characters: the two behind them are lost and set bit 2.
    const bytes = Array.from({ length: 257 }, (_, at) => (at * 7 + 1) & 0xff);
    peer.send(bytes.slice(0, 255));
    wait();
    assert.deepEqual([ram[RSSTAT], ram[RIDBE]], [0, 255]);
    peer.send(bytes.slice(255));
    wait();
    assert.deepEqual([ram[RIDBE], ...status()], [255, 4, 0]);
    // A read that finds a character sets bit 3 to 0, and CHRIN leaves out a null.
    ram[RSSTAT] = 8;
    assert.deepEqual([get(253), ram[RSSTAT]], [bytes.slice(0, 253), 0]);
    ram[ram[0xf7] + 256 * ram[0xf8] + 253] = 0;
    ram[RS_LAST] = 0;
    const next = m.call(CHRIN, { x: 3, y: 4, carry: true });
    assert.deepEqual([next.a, next.x, next.y, next.carry, ram[RS_LAST]], [bytes[254], 3, 4, false, 2]);
    assert.deepEqual([get(1), ...status()], [[0], 8, 0]);
    // With room again the next character is received.
    peer.send([0x5a]);
    wait();
    assert.deepEqual([get(1), ...status()], [[0x5a], 0, 0]);
    // While $F8 is 0 the channel has no buffers: a character that arrives is dropped, and GETIN and CHRIN return a
    // null and set bit 3.
    ram[0xf8] = 0;
    const end = ram[RIDBE];
    peer.send([0x41]);
    wait();
    assert.deepEqual([ram[RIDBE], get(1), m.call(CHRIN).a, ...status()], [end, [0], 0, 8, 0]);
  });

  test(`RUN/STOP with RESTORE ends CHRIN's wait, and the next OPEN and CHKIN receive again (${machine})`, () => {
    const { m, c64, ram, peer, cell, state, wait, pause, get } = receiver(ntsc);
    // $C100: jsr $ffcf; jmp $c100.
    ram.set([0x20, 0xcf, 0xff, 0x4c, 0x00, 0xc1], 0xc100);
    c64.cpu.pc = 0xc100;
    c64.cpu.i = false;
    const waiting = label('chrin_rs_wait');
    m.run(20000);
    m.runUntil(() => c64.cpu.pc === waiting, 1000);
    assert.equal(ram[RSSTAT], 8);
    c64.keys.add(STOP_KEY);
    m.restoreKey();
    const warm = label('basic_warm');
    m.runUntil(() => c64.cpu.pc === warm, 400000);
    c64.keys.delete(STOP_KEY);
    // The handler is out and the receiver is off. The file is still open, and its CHKIN turns nothing on.
    assert.deepEqual([vector(ram), ram[0x98], ...state()], [0xfe47, 1, 0, 0, 0]);
    assert.equal(m.call(CHKIN, { x: 2 }).carry, false);
    peer.send([0x31]);
    pause(12 * cell);
    assert.deepEqual([...state(), ram[RIDBE]], [0, 0, 0, 0]);
    // A second OPEN installs the handler again, and its CHKIN the receiver.
    assert.equal(open(m, 3, 8), 0);
    assert.equal(m.call(CHKIN, { x: 3 }).carry, false);
    peer.send([0x32, 0x33]);
    wait();
    assert.deepEqual([get(2), vector(ram), ...state()], [[0x32, 0x33], label('rs_nmi'), 0x10, 0x12, 0]);
  });

  test(`a second OPEN and a CLOSE in the middle of a character turn the receiver off (${machine})`, () => {
    for (const close of [false, true]) {
      const { m, ram, peer, cell, state, wait, pause, get } = receiver(ntsc, 6);
      peer.send([0x55, 0xaa, 0x33]);
      // One character is in the buffer and the next has begun: bit 1 of ENABL, timer B and its interrupt.
      wait(() => ram[RIDBE] === 1 && (ram[ENABL] & 2) !== 0);
      pause(3 * cell);
      assert.deepEqual(state(), [0x02, 0x02, 1]);
      if (close) m.call(CLOSE, { a: 2 });
      else assert.equal(open(m, 3, 6), 0);
      assert.deepEqual([...state(), ram[0x98]], [0, 0, 0, close ? 0 : 2]);
      assert.deepEqual([vector(ram), ram[0xf8] !== 0], close ? [0xfe47, false] : [label('rs_nmi'), true]);
      // What the peer goes on sending is lost, and the buffer is empty.
      wait(() => !peer.sending);
      pause(2 * cell);
      assert.deepEqual([...state(), get(1)], [0, 0, 0, [0]]);
      if (close) assert.equal(open(m, 3, 6), 240);
      assert.equal(ram[RIDBE], 0);
      // The next CHKIN turns the receiver on again.
      assert.equal(m.call(CHKIN, { x: 3 }).carry, false);
      peer.send([0x5a]);
      wait();
      assert.deepEqual([get(2), ...state()], [[0x5a, 0], 0x10, 0x12, 0]);
    }
  });

  test(`an edge on Sin that no start bit follows puts the receiver back to waiting (${machine})`, () => {
    const { ram, cia2, peer, cell, state, wait, pause, get } = receiver(ntsc);
    // FLAG's edge with Sin high, as a spike on the line makes one: half a bit later the receiver finds no start bit.
    cia2.flag();
    wait(() => (ram[ENABL] & 2) !== 0);
    assert.deepEqual([...state(), cia2.latchB], [0x02, 0x02, 1, cell]);
    pause(cell);
    assert.deepEqual([...state(), ram[RIDBE]], [0x10, 0x12, 0, 0]);
    peer.send([0xa5]);
    wait();
    assert.deepEqual([get(1), cia2.crb & 1], [[0xa5], 0]);
  });
}
