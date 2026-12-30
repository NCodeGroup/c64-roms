// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the KERNAL's RS-232 channel, device 2, and what the other routines keep ready for it
// (docs/designs/own-roms/kernal.md, section "RS-232"), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { IDLE_LOOP, kernalReady, label } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const ENABL = 0x02a1;
const RS_LAST = 0x02a5;

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`while ENABL is 0 the hold-off pair leaves CIA 2 alone, and rs_hold sets $02A5 to 0 (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.write(0xdd0d, 0x82);
    c64.cia2.flags = 0x10;
    c64.ram[RS_LAST] = 0x80;
    const held = m.call(label('rs_hold'), { a: 0x12, x: 3, y: 4, carry: true });
    assert.deepEqual([held.a, held.x, held.y, held.carry], [0x12, 3, 4, true]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags, c64.ram[RS_LAST]], [0x02, 0x10, 0]);
    const released = m.call(label('rs_release'), { a: 0x34, x: 5, y: 6 });
    assert.deepEqual([released.a, released.x, released.y, released.carry], [0x34, 5, 6, false]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags], [0x02, 0x10]);
  });

  test(`rs_hold masks CIA 2, and rs_release drops what built up and writes the mask in ENABL (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    let nmis = 0;
    const interrupt = c64.cpu.interrupt.bind(c64.cpu);
    c64.cpu.interrupt = (vector, brk) => {
      if (vector === 0xfffa) nmis += 1;
      interrupt(vector, brk);
    };
    c64.ram[ENABL] = 0x11;
    // BITTS, $B4, is $FF, as between two characters with none waiting: rs_hold waits while it is 11 or below.
    c64.ram[0xb4] = 0xff;
    c64.write(0xdd0d, 0x91);
    c64.ram[RS_LAST] = 0x80;
    const held = m.call(label('rs_hold'), { a: 0x12, x: 3, y: 4, carry: true });
    assert.deepEqual([held.a, held.x, held.y, held.carry], [0x12, 3, 4, true]);
    assert.deepEqual([c64.cia2.mask, c64.ram[RS_LAST]], [0, 0]);
    c64.cia2.flags = 0x13;
    const released = m.call(label('rs_release'), { a: 0x34, x: 5, y: 6 });
    assert.deepEqual([released.a, released.x, released.y, released.carry], [0x34, 5, 6, false]);
    assert.deepEqual([c64.cia2.mask, c64.cia2.flags, nmis], [0x11, 0, 0]);
  });
}

for (const ntsc of [false, true]) {
  test(`IOINIT sets ENABL to 0 and masks CIA 2 (${ntsc ? 'NTSC' : 'PAL'})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.ram[ENABL] = 0x13;
    c64.write(0xdd0d, 0x93);
    m.call(0xff84);
    assert.deepEqual([c64.ram[ENABL], c64.cia2.mask], [0, 0]);
  });
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`READST gives RSSTAT once and then 0 while $02A5 is not 0, and $90 after a bus call (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    const RSSTAT = 0x0297;
    ram[0x90] = 0x40;
    ram[RSSTAT] = 0x8a;
    ram[RS_LAST] = 0x80;
    assert.equal(m.call(0xffb7).a, 0x8a);
    assert.equal(m.call(0xffb7).a, 0);
    assert.deepEqual([ram[RSSTAT], ram[0x90], ram[RS_LAST]], [0, 0x40, 0x80]);
    // CLRCHN, with RS-232 as the input and the output device, leaves $02A5 as it is. CIOUT, which keeps its first
    // byte back and so leaves the status alone, calls rs_hold, which sets $02A5 to 0.
    ram[RSSTAT] = 0x08;
    ram[0x99] = 2;
    ram[0x9a] = 2;
    m.call(0xffcc);
    assert.deepEqual([ram[RS_LAST], ram[0x99], ram[0x9a]], [0x80, 0, 3]);
    m.call(0xffa8, { a: 0x41 });
    assert.equal(ram[RS_LAST], 0);
    assert.equal(m.call(0xffb7).a, 0x40);
    assert.deepEqual([ram[RSSTAT], ram[0x90]], [0x08, 0x40]);
  });
}

// The values of the eight standard rates, 50, 75, 110, 134.5, 150, 300, 600 and 1200 baud: clock / rate / 2 - 100 with
// the clocks of the Programmer's Reference Guide, pages 350 and 351, as the table of ADR-1006 rounds them.
const RATES = {
  NTSC: [0x278f, 0x1a3e, 0x11c5, 0x0e76, 0x0ced, 0x0645, 0x02f0, 0x0146],
  PAL: [0x2618, 0x1944, 0x111a, 0x0deb, 0x0c70, 0x0606, 0x02d1, 0x0137],
};

test('rs_rates_low and rs_rates_high hold the eight standard rates for NTSC and then for PAL', () => {
  const m = kernalReady();
  const rates = Array.from({ length: 16 }, (_, at) => (
    m.c64.read(label('rs_rates_low') + at) + 256 * m.c64.read(label('rs_rates_high') + at)
  ));
  assert.deepEqual(rates, [...RATES.NTSC, ...RATES.PAL]);
});

const SETLFS = 0xffba;
const SETNAM = 0xffbd;
const OPEN = 0xffc0;
const CLOSE = 0xffc3;
const CHKIN = 0xffc6;
const CHKOUT = 0xffc9;
const CLALL = 0xffe7;
const NAME = 0xc000;
const STOP_KEY = 63;

// OPEN of a file on device 2, and what it returns; `name` is the bytes of the file name, up to four of which the
// channel reads.
function openRs(m, number, name = [6]) {
  m.c64.ram.set(name, NAME);
  m.call(SETLFS, { a: number, x: 2, y: 0 });
  m.call(SETNAM, { a: name.length, x: NAME & 0xff, y: NAME >> 8 });
  const { a, carry } = m.call(OPEN);
  return carry ? a : 0;
}

const word = (ram, at) => ram[at] + 256 * ram[at + 1];

// The top of memory, RIBUF, ROBUF and the number of open files.
const memory = ({ ram }) => [word(ram, 0x0283), word(ram, 0xf7), word(ram, 0xf9), ram[0x98]];

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`OPEN on device 2 stores the settings and the length of a bit for each rate code (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    for (let code = 0; code < 16; code += 1) {
      for (const user of [[], [0x34], [0x34, 0x12], [0x34, 0x12, 0x99]]) {
        m.call(CLALL);
        ram.fill(0xaa, 0x0293, 0x029f);
        const name = [0x10 | code, 0x00, ...user];
        openRs(m, 2, name);
        // Codes 9 to 15, and code 0 without a user rate, are 50 baud (ADR-1006); a user rate's missing high byte is 0.
        const standard = RATES[machine][code >= 1 && code <= 8 ? code - 1 : 0];
        const value = code === 0 && user.length > 0 ? user[0] + 256 * (user[1] ?? 0) : standard;
        assert.deepEqual(
          [...ram.subarray(0x0293, 0x0299), word(ram, 0x0299), ...ram.subarray(0x029b, 0x029f)],
          [0x10 | code, 0x00, user[0] ?? 0, user[1] ?? 0, 0, 8, 2 * (value + 100), 0, 0, 0, 0],
          `code ${code}, name ${name}`,
        );
      }
    }
  });

  // A sum in decimal mode would give other lengths, and OPEN gives its caller the mode back. With the user values 156
  // and 255 the sum's low byte carries.
  test(`OPEN on device 2 in decimal mode stores the same length of a bit (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { cpu, ram } = m.c64;
    const names = [1, 2, 3, 4, 5, 6, 7, 8].map((code) => [[code], RATES[machine][code - 1]]);
    for (const user of [0, 10, 156, 255, 0x1234]) names.push([[0, 0, user & 0xff, user >> 8], user]);
    for (const [name, value] of names) {
      for (const [bits, length] of [[0x00, 8], [0x20, 7], [0x40, 6], [0x60, 5]]) {
        m.call(CLALL);
        cpu.d = true;
        openRs(m, 2, [name[0] | bits, ...name.slice(1)]);
        const mode = cpu.d;
        cpu.d = false;
        assert.deepEqual([ram[0x0298], word(ram, 0x0299), mode], [length, 2 * (value + 100), true], `name ${name}`);
      }
    }
  });

  test(`OPEN on device 2 stores each word length, number of stop bits and parity (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    for (const [bits, length] of [[0x00, 8], [0x20, 7], [0x40, 6], [0x60, 5]]) {
      for (const stop of [0x00, 0x80]) {
        for (const parity of [0x00, 0x20, 0x60, 0xa0, 0xe0]) {
          m.call(CLALL);
          openRs(m, 2, [stop | bits | 6, parity]);
          assert.deepEqual([...ram.subarray(0x0293, 0x0299)], [stop | bits | 6, parity, 0, 0, 0, length]);
          assert.equal(word(ram, 0x0299), 2 * (RATES[machine][5] + 100));
        }
      }
    }
    // Without a name the control and the command register are 0: 8 bits, one stop bit, no parity and 50 baud.
    m.call(CLALL);
    openRs(m, 2, []);
    assert.deepEqual([...ram.subarray(0x0293, 0x0299)], [0, 0, 0, 0, 0, 8]);
    assert.equal(word(ram, 0x0299), 2 * (RATES[machine][0] + 100));
  });

  test(`the first OPEN on device 2 takes 512 bytes and returns 240, a second takes none (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    const { ram } = c64;
    ram[0x9d] = 0xc0;
    ram[0x9a] = 4;
    ram[0x90] = 0x40;
    const screen = m.screenText();
    assert.equal(openRs(m, 2), 240);
    assert.deepEqual(memory(c64), [0x9e00, 0x9f00, 0x9e00, 1]);
    assert.deepEqual([ram[0x0259], ram[0x0263], ram[0x026d], ram[0x90]], [2, 2, 0x60, 0]);
    // 240 is no failure: nothing is printed, and the output device stays.
    assert.deepEqual([m.screenText(), ram[0x9a]], [screen, 4]);
    ram[0x9a] = 3;
    ram.set([1, 2, 3, 4], 0x029b);
    ram[0x0297] = 0x08;
    assert.equal(openRs(m, 3), 0);
    assert.deepEqual(memory(c64), [0x9e00, 0x9f00, 0x9e00, 2]);
    assert.deepEqual([...ram.subarray(0x029b, 0x029f), ram[0x0297]], [0, 0, 0, 0, 0]);
    // CLALL, which CLR and RUN call, drops the files and leaves the buffers, so the next OPEN takes none either.
    m.call(CLALL);
    assert.equal(openRs(m, 2), 0);
    assert.deepEqual(memory(c64), [0x9e00, 0x9f00, 0x9e00, 1]);
  });

  test(`an OPEN on device 2 that fails returns its error and moves nothing (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    assert.equal(openRs(m, 0), 6);
    m.call(SETLFS, { a: 2, x: 3, y: 0 });
    m.call(OPEN);
    assert.equal(openRs(m, 2), 2);
    c64.ram[0x98] = 10;
    assert.equal(openRs(m, 12), 1);
    assert.deepEqual(memory(c64), [0xa000, 0, 0, 10]);
  });

  test(`the buffers of device 2 lie right below a top of memory inside a page (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    c64.ram.set([0x40, 0x90], 0x0283);
    assert.equal(openRs(m, 2), 240);
    assert.deepEqual(memory(c64), [0x8e40, 0x8f40, 0x8e40, 1]);
  });

  test(`CHKIN makes device 2 the input device and CHKOUT the output device (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { ram } = m.c64;
    openRs(m, 2);
    assert.equal(m.call(CHKIN, { x: 2 }).carry, false);
    assert.deepEqual([ram[0x99], ram[RS_LAST]], [2, 2]);
    ram[RS_LAST] = 0;
    assert.equal(m.call(CHKOUT, { x: 2 }).carry, false);
    assert.deepEqual([ram[0x99], ram[0x9a], ram[RS_LAST]], [2, 2, 2]);
  });

  test(`with device 2 open RESTORE returns, and with STOP it starts BASIC again (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    const { ram, cia2 } = c64;
    // OPEN puts rs_nmi in $0318, masks CIA 2's interrupts, stops both timers and sets ENABL to 0.
    c64.write(0xdd0d, 0x83);
    c64.write(0xdd0e, 0x01);
    c64.write(0xdd0f, 0x08);
    ram[ENABL] = 0x01;
    assert.equal(openRs(m, 2), 240);
    assert.deepEqual(
      [cia2.mask, cia2.cra, cia2.crb, ram[ENABL], word(ram, 0x0318)], [0, 0, 0, 0, label('rs_nmi')],
    );
    // RESTORE's NMI goes through rs_nmi to the default handler, which RUN/STOP with RESTORE puts back in $0318.
    const warm = label('basic_warm');
    // Presses RESTORE in the idle loop and runs until the loop or BASIC's warm start.
    const restore = () => {
      m.restoreKey();
      m.runUntil((x) => x.c64.cpu.pc === 0xfe43, 100);
      m.runUntil((x) => x.c64.cpu.pc === IDLE_LOOP || x.c64.cpu.pc === warm, 200000);
      return c64.cpu.pc;
    };
    m.idle(100);
    assert.equal(restore(), IDLE_LOOP);
    c64.keys.add(STOP_KEY);
    assert.equal(restore(), warm);
    c64.keys.delete(STOP_KEY);
    assert.deepEqual([...memory(c64), word(ram, 0x0318)], [0x9e00, 0x9f00, 0x9e00, 1, 0xfe47]);
  });
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`CLOSE of device 2 gives the 512 bytes back once, with 240, and sets Sout and RTS high (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    const { ram } = c64;
    const close = (number) => {
      const { a, carry } = m.call(CLOSE, { a: number });
      return carry ? a : 0;
    };
    openRs(m, 2);
    openRs(m, 3);
    // RTS and DTR are outputs that a program pulled low, and so is Sout.
    c64.write(0xdd03, 0x06);
    c64.write(0xdd01, 0x00);
    c64.write(0xdd00, 0x03);
    ram[0x9d] = 0xc0;
    const screen = m.screenText();
    assert.equal(close(2), 240);
    assert.deepEqual(memory(c64), [0xa000, 0x0000, 0x0000, 1]);
    assert.deepEqual([c64.sout, c64.read(0xdd01) & 0x06, c64.cia2.pra & 0x3f], [true, 0x02, 0x07]);
    assert.equal(close(3), 0);
    assert.deepEqual(memory(c64), [0xa000, 0x0000, 0x0000, 0]);
    assert.equal(close(3), 0);
    assert.equal(m.screenText(), screen);
    // The next OPEN takes the bytes again, from a top of memory that a program lowered in between.
    ram[0x0284] = 0x80;
    assert.equal(openRs(m, 2), 240);
    assert.deepEqual(memory(c64), [0x7e00, 0x7f00, 0x7e00, 1]);
    assert.equal(close(2), 240);
    assert.deepEqual(memory(c64), [0x8000, 0x0000, 0x0000, 0]);
  });

  test(`a file on device 3 closes without device 2's buffers, which outlast RESTOR and IOINIT (${machine})`, () => {
    const m = kernalReady({ ntsc });
    const { c64 } = m;
    openRs(m, 2);
    m.call(SETLFS, { a: 3, x: 3, y: 0 });
    m.call(OPEN);
    assert.equal(m.call(CLOSE, { a: 3 }).carry, false);
    assert.deepEqual(memory(c64), [0x9e00, 0x9f00, 0x9e00, 1]);
    // RESTOR and IOINIT, which the KERNAL runs for STOP with RESTORE.
    m.call(0xff8a);
    m.call(0xff84);
    const { a, carry } = m.call(CLOSE, { a: 2 });
    assert.deepEqual([carry, a, ...memory(c64)], [true, 240, 0xa000, 0, 0, 0]);
  });
}
