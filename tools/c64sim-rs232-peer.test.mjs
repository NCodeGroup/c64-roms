// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's RS-232 peer (tools/c64sim/rs232-peer.mjs) alone, and on a C64 whose CIA 2 the test drives.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { C64 } from './c64sim/c64.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';

// A C64 whose CPU is at a `jmp` to itself at $0200, with `i` set, and whose NMI vector points at $0300.
function machine(options = {}) {
  const kernal = new Uint8Array(0x2000).fill(0xe0);
  kernal.set([0x00, 0x03, 0x00, 0x02], 0x1ffa);
  const c64 = new C64({ kernal, basic: new Uint8Array(0x2000), chargen: new Uint8Array(0x1000), ...options });
  c64.ram.set([0x4c, 0x00, 0x02], 0x0200);
  c64.reset();
  return c64;
}

function runTo(c64, time) {
  while (c64.cycles < time) c64.step();
}

const PARITIES = ['none', 'odd', 'even', 'mark', 'space'];

test('a frame is a start bit, the data bits from bit 0 up, the parity bit and the stop bits', () => {
  const frame = (options, byte) => new Rs232Peer({ bitCycles: 100, ...options }).frame(byte).join('');
  assert.equal(frame({}, 0x41), '0' + '10000010' + '1');
  assert.equal(frame({ dataBits: 7, parity: 'odd', stopBits: 2 }, 0x41), '0' + '1000001' + '1' + '11');
  assert.equal(frame({ dataBits: 7, parity: 'even' }, 0x41), '0' + '1000001' + '0' + '1');
  assert.equal(frame({ dataBits: 5, parity: 'mark' }, 0x41), '0' + '10000' + '1' + '1');
  assert.equal(frame({ dataBits: 6, parity: 'space' }, 0x41), '0' + '100000' + '0' + '1');
  assert.throws(() => new Rs232Peer({ bitCycles: 0 }), RangeError);
  assert.throws(() => new Rs232Peer({ bitCycles: 100, parity: 'both' }), RangeError);
});

test('the peer refuses a word length other than 5 to 8 and a number of stop bits other than 1 or 2', () => {
  for (const options of [
    ...[0, 4, 9, 7.5, '8', null].map((dataBits) => ({ dataBits })),
    ...[0, 3, 1.5, '1', null].map((stopBits) => ({ stopBits })),
  ]) {
    const make = () => new Rs232Peer({ bitCycles: 100, ...options });
    assert.throws(make, RangeError, `the peer accepts ${JSON.stringify(options)}`);
  }
});

test('two peers exchange bytes both ways at every word length, parity and number of stop bits', () => {
  const bytes = [0x00, 0xff, 0x55, 0xa3, 0x41];
  for (const dataBits of [5, 6, 7, 8]) {
    for (const parity of PARITIES) {
      for (const stopBits of [1, 2]) {
        const a = new Rs232Peer({ bitCycles: 821.04, dataBits, parity, stopBits });
        const b = new Rs232Peer({ bitCycles: 821.04, dataBits, parity, stopBits });
        a.send(bytes);
        b.send([...bytes].reverse());
        for (let idle = 0; idle < 200; idle += a.sending || b.sending ? 0 : 1) {
          const sin = a.sin;
          a.run(7, b.sin);
          b.run(7, sin);
        }
        const word = (byte) => byte & ((1 << dataBits) - 1);
        assert.deepEqual(b.received, bytes.map(word));
        assert.deepEqual(a.received, [...bytes].reverse().map(word));
        assert.deepEqual([a.parityErrors, a.framingErrors, b.parityErrors, b.framingErrors], [0, 0, 0, 0]);
      }
    }
  }
});

test('the peer counts a wrong parity bit and a low stop bit, and drops a low that ends before half a cell', () => {
  const sender = new Rs232Peer({ bitCycles: 400 });
  const receiver = new Rs232Peer({ bitCycles: 400, parity: 'even' });
  // $03 with a parity bit of 1 where even parity has 0, two idle cells, then a break: thirteen low cells.
  sender.sendCells([0, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1]);
  sender.sendCells([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  let edges = 0;
  while (sender.sending) {
    edges += sender.run(5, true);
    receiver.run(5, sender.sin);
  }
  assert.equal(edges, 3);
  assert.deepEqual(receiver.received, [0x03, 0x00]);
  assert.deepEqual([receiver.parityErrors, receiver.framingErrors], [1, 1]);
  receiver.run(5, true);
  receiver.run(5, false);
  receiver.run(150, true);
  receiver.run(4000, true);
  assert.equal(receiver.received.length, 2);
});

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';
  // ADR-1006's bit cell at 1200 baud, 2 * (value + 100) cycles: $0146 gives 852 on NTSC and $0137 gives 822 on PAL.
  const cell = ntsc ? 852 : 822;

  test(`${name}: the peer receives the frames Sout sends, at 1200 baud`, () => {
    const c64 = machine({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell });
    c64.peer = peer;
    c64.write(0xdd02, 0x04);
    c64.write(0xdd00, 0x04);
    let time = c64.cycles + 3 * cell;
    runTo(c64, time);
    for (const byte of [0x00, 0xff, 0x5a]) {
      for (const level of peer.frame(byte)) {
        c64.write(0xdd00, level ? 0x04 : 0x00);
        time += cell;
        runTo(c64, time);
      }
    }
    assert.deepEqual(peer.received, [0x00, 0xff, 0x5a]);
    assert.deepEqual([peer.parityErrors, peer.framingErrors], [0, 0]);
  });

  test(`${name}: Sin carries the peer's frames to bit 0 of $DD01, and a start bit's edge to bit 4 of $DD0D`, () => {
    const c64 = machine({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell });
    c64.peer = peer;
    assert.equal(c64.read(0xdd01), 0xff);
    peer.send([0x5a, 0x00, 0xff]);
    const bytes = [];
    for (let count = 0; count < 3; count += 1) {
      c64.read(0xdd0d);
      while (!(c64.cia2.flags & 0x10)) c64.step();
      let time = c64.cycles + cell / 2;
      runTo(c64, time);
      assert.equal(c64.read(0xdd01), 0xfe);
      let byte = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        time += cell;
        runTo(c64, time);
        byte |= (c64.read(0xdd01) & 1) << bit;
      }
      runTo(c64, time + cell);
      assert.equal(c64.read(0xdd01), 0xff);
      bytes.push(byte);
    }
    assert.deepEqual(bytes, [0x5a, 0x00, 0xff]);
    assert.equal(peer.sending, true);
    runTo(c64, c64.cycles + cell);
    assert.equal(peer.sending, false);
  });

  test(`${name}: with FLAG enabled, each falling edge of Sin is an NMI whose handler reads $DD0D`, () => {
    const c64 = machine({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell });
    c64.peer = peer;
    // $0300 inc $fb, bit $dd0d, rti
    c64.ram.set([0xe6, 0xfb, 0x2c, 0x0d, 0xdd, 0x40], 0x0300);
    c64.write(0xdd0d, 0x90);
    // $55 sends 1, 0, 1, 0, 1, 0, 1, 0 after its start bit: five falling edges.
    peer.send([0x55]);
    runTo(c64, c64.cycles + 12 * cell);
    assert.equal(c64.ram[0xfb], 5);
    assert.equal(c64.cpu.pc, 0x0200);
  });
}
