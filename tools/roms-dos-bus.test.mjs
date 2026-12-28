// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's side of the serial bus (docs/designs/own-roms/iec.md, sections "A Byte", "Under ATN" and "The
// Turnaround", and docs/designs/own-roms/dos1541.md, sections "Receiving a byte" and "Sending a byte") on the test
// machine's drive alone, with the test as the controller: it pulls the bus's lines itself and steps the drive's CPU,
// so it can give up on a byte at any cycle of it, which the KERNAL does only when a byte goes wrong. One test runs the
// KERNAL, to hold the times this file takes from it to its code.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertCounted, figures } from './annex-figures.mjs';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { d64FromDisk, diskFromD64 } from './c64sim/gcr.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { callDrive, designFigures, dosLabel, kernalReady, undisturbed } from './c64sim/rig.mjs';
import { writeD64 } from './d64-write.mjs';
import { findTass, readLabels } from './roms-build.mjs';
import { romTest as test, tassTest } from './test-needs.mjs';

// The cycles iec.md gives a device to answer on the bus, the cycles within which the drive's ROM leaves a byte or
// serves ATN, the cycles the drive gets to make its status text, the cycles a byte takes from the talker's "ready to
// send" on, with room, the cycles the drive takes to send a byte's eight bits from its own "ready to send" on, with
// room, the cycles from the turnaround's end to the first byte of a status, with room, the cycles the drive gets to
// open a file, the cycles it gets to read a block of one, and the cycles it gets to run a command that reads the disk
// from its top to its end.
const LIMIT = 1000;
const LEAVES = 500;
const MAKES = 100000;
const BYTE = 1400;
const SENDS = 1900;
const PREPARES = 1300;
const OPENS = 5000000;
const READS = 400000;
const WORKS = 1500000;
const STILL_LOW = 'the drive is still in the byte 1000 cycles after ATN went low';
const STILL_HIGH = 'the drive is still in the byte 1000 cycles after ATN went high';
const GAVE_UP = new Error('the controller gave up on the byte');

// A drive that has run to its main loop, with `disk` in it, if any, and the controller's moves on its bus. Times are
// cycles of the drive's CPU, and a line is pulled while its flag on `bus` is true.
function controller(disk = null) {
  const drive = new Drive1541({ rom: loadRoms('c64-roms').drive, disk });
  const { bus } = drive;
  let alarm = null;
  drive.reset();

  // One instruction of the drive's, after the alarm when its time has come.
  const step = () => {
    if (alarm !== null && drive.cycles >= alarm.at) {
      const { ring } = alarm;
      alarm = null;
      ring();
    }
    drive.step();
  };

  // Calls `ring` once the drive has run `cycles` more cycles, inside whichever move the test makes then.
  const after = (cycles, ring) => {
    alarm = { at: drive.cycles + cycles, ring };
  };

  const run = (cycles) => {
    const end = drive.cycles + cycles;
    drive.watchBus();
    while (drive.cycles < end) step();
  };

  // Steps the drive until `done()` holds and returns the cycles that took, or null when `limit` cycles pass first.
  const until = (done, limit = LIMIT) => {
    const start = drive.cycles;
    drive.watchBus();
    while (!done()) {
      if (drive.cycles - start >= limit) return null;
      step();
    }
    return drive.cycles - start;
  };

  const main = dosLabel('main');
  assert.notEqual(until(() => drive.cpu.pc === main, MAKES), null, 'the drive reaches its main loop');

  // "Under ATN", the start: CLK, then ATN, and after 1000 cycles a device holds DATA.
  const attention = () => {
    bus.c64Clk = true;
    bus.c64Atn = true;
    bus.c64Data = false;
    run(LIMIT);
    assert.equal(bus.dataLow, true, 'the drive answers ATN');
  };

  // "A Byte", steps 1 to 3, as the talker: ready to send, the drive ready for data within `limit` cycles, then CLK.
  const begin = (limit = LIMIT) => {
    bus.c64Clk = false;
    assert.notEqual(until(() => !bus.dataLow, limit), null, 'the drive is ready for data');
    run(60);
    bus.c64Clk = true;
  };

  // Step 5: the eight bits of `byte`, lowest first. It ends with CLK pulled and DATA released.
  const bits = (byte) => {
    for (let bit = 0; bit < 8; bit += 1) {
      bus.c64Data = ((byte >> bit) & 1) === 0;
      run(70);
      bus.c64Clk = false;
      run(80);
      bus.c64Clk = true;
      bus.c64Data = false;
    }
  };

  // Steps 1 to 7: a whole byte that is not the last, which the drive accepts. `limit` is begin's.
  const send = (byte, limit = LIMIT) => {
    begin(limit);
    bits(byte);
    assert.notEqual(until(() => bus.driveData), null, 'the drive accepts the byte');
    run(100);
  };

  // LISTEN and channel 15 under ATN, then ATN high with CLK held: the drive listens.
  const listen = () => {
    attention();
    send(0x28);
    send(0x6f);
    bus.c64Atn = false;
    run(LIMIT);
    assert.equal(bus.driveData, true, 'the drive listens');
  };

  // "The C64 Listening", step 1: the drive is ready to send.
  const ready = () => {
    assert.notEqual(until(() => !bus.clkLow, MAKES), null, 'the drive is ready to send');
  };

  // Steps 2 to 5: ready for data, then the eight bits of a byte that is not the drive's last. It ends with the byte
  // not yet accepted.
  const take = () => {
    bus.c64Data = false;
    assert.notEqual(until(() => bus.clkLow, 250), null, 'the drive sends a byte that is not its last');
    let byte = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      assert.notEqual(until(() => !bus.clkLow), null, 'the drive releases CLK for a bit');
      if (!bus.dataLow) byte |= 1 << bit;
      assert.notEqual(until(() => bus.clkLow), null, 'the drive pulls CLK after a bit');
    }
    return byte;
  };

  // Steps 1 to 6: a byte the drive sends that is not its last, accepted.
  const receive = () => {
    ready();
    const byte = take();
    bus.c64Data = true;
    return byte;
  };

  // With ATN low: TALK and `channel`, then the turnaround.
  const talk = (channel = 15) => {
    send(0x48);
    send(0x60 + channel);
    bus.c64Data = true;
    bus.c64Atn = false;
    bus.c64Clk = false;
    assert.notEqual(until(() => bus.driveClk), null, "the drive takes the talker's role");
  };

  // With ATN low: the drive talks, and the first two characters of its status.
  const status = () => {
    talk();
    return String.fromCharCode(receive(), receive());
  };

  // ATNA, bit 4 of VIA 1's port B as the drive's ROM wrote it: set while the drive serves ATN.
  const atna = () => (drive.read(0x1800) & 0x10) !== 0;

  // The drive's status, its number with a track and a sector, which its next status text then carries.
  const setStatus = (number, track = 0, sector = 0) => {
    drive.write(dosLabel('status'), number);
    drive.write(dosLabel('status_track'), track);
    drive.write(dosLabel('status_sector'), sector);
  };

  // LISTEN, the open of channel 2 with `name` and UNLISTEN, which leaves the open to the drive. It is ready for each
  // byte of the name within `limit` cycles.
  const named = (name, limit = LIMIT) => {
    attention();
    send(0x28);
    send(0xf2);
    bus.c64Atn = false;
    run(LIMIT);
    assert.equal(bus.driveData, true, 'the drive listens');
    for (const letter of name) send(letter.charCodeAt(0), limit);
    attention();
    send(0x3f);
    bus.c64Atn = false;
    bus.c64Clk = false;
    bus.c64Data = false;
  };

  // The same, and then the drive reads the file's first block and is back in its main loop.
  const open = (name, limit = LIMIT) => {
    named(name, limit);
    assert.notEqual(until(() => drive.cpu.pc === main, OPENS), null, 'the drive opens the file');
  };

  // LISTEN and channel 15, the bytes of `text`, for each of which the drive is ready within `limit` cycles, and
  // UNLISTEN, which leaves the command as the drive's pending work. It ends with the bus released.
  const command = (text, limit = LIMIT) => {
    listen();
    for (const letter of text) send(letter.charCodeAt(0), limit);
    attention();
    send(0x3f);
    bus.c64Atn = false;
    bus.c64Clk = false;
    bus.c64Data = false;
  };

  // ATN pulled and released before the drive's next instruction: CA1 is flagged, and ATN is high when the drive looks.
  const pulse = () => {
    bus.c64Atn = true;
    drive.watchBus();
    bus.c64Atn = false;
    drive.watchBus();
  };

  // Whether the drive's next instruction is the one at `name`, a label of the DOS.
  const at = (name) => drive.cpu.pc === dosLabel(name);

  // What `work` returns, with the drive and its bus put back as they were before it, so one run can try ATN at many
  // moments. The disk isn't put back: `forkDisk` below does that, for a command that writes to it.
  const fork = (work) => {
    const kept = [drive, drive.cpu, drive.via1, drive.via2, bus].map((part) => [part, { ...part }]);
    const ram = drive.ram.slice();
    const waiting = alarm;
    try {
      return work();
    } finally {
      for (const [part, state] of kept) Object.assign(part, state);
      drive.ram.set(ram);
      alarm = waiting;
    }
  };

  // The cycles the drive has run.
  const clock = () => drive.cycles;

  // `count` bytes of the drive's memory from `name` on, a label of the DOS.
  const memory = (name, count) => Array.from({ length: count }, (_, index) => drive.read(dosLabel(name) + index));

  return {
    drive, bus, after, run, until, attention, begin, bits, send, listen, talk, ready, take, receive, status, atna,
    setStatus, named, open, command, pulse, at, fork, clock, memory,
  };
}

// Sends `byte` with `giveUp` called `cycles` cycles after "ready to send", which ends the byte there.
function abandoned(c, byte, cycles, giveUp) {
  c.after(cycles, () => {
    giveUp();
    throw GAVE_UP;
  });
  assert.throws(() => {
    c.begin();
    c.bits(byte);
    c.run(LIMIT);
  }, (error) => error === GAVE_UP);
}

// `took` is the cycles the drive took to leave a byte, or null when it was still in it after 1000 cycles.
function left(took, still, cycles) {
  assert.notEqual(took, null, `${still}, ${cycles} cycles into the byte`);
  assert.ok(took < LEAVES, `${took} cycles to leave, ${cycles} cycles into the byte`);
}

// `took` is the cycles the drive took to serve ATN, or null when it had not served it 1000 cycles after ATN went low.
// `from` says where the drive was, and `cycles` how far into it.
function served(took, from, cycles) {
  assert.notEqual(took, null, `the drive has not served ATN 1000 cycles after it went low, ${cycles} cycles ${from}`);
  assert.ok(took < LEAVES, `${took} cycles to serve ATN, ${cycles} cycles ${from}`);
}

// Calls `work`, which ends with ATN going low `cycles` cycles after it starts: CLK pulled, ATN pulled and DATA
// released, as the C64 does it under ATN.
function interrupted(c, cycles, work) {
  c.after(cycles, () => {
    c.bus.c64Clk = true;
    c.bus.c64Atn = true;
    c.bus.c64Data = false;
    throw GAVE_UP;
  });
  assert.throws(work, (error) => error === GAVE_UP);
}

test('the drive takes TALK and channel 15 from the test and sends its status', () => {
  const c = controller();
  c.attention();
  assert.equal(c.status(), '73');
});

test('ATN low at any cycle of a byte: the drive leaves the byte, serves ATN and then sends its status', () => {
  for (let cycles = 0; cycles < BYTE; cycles += 1) {
    const c = controller();
    c.listen();
    abandoned(c, 0x49, cycles, () => {
      c.bus.c64Atn = true;
      c.bus.c64Data = false;
    });
    left(c.until(() => c.atna()), STILL_LOW, cycles);
    c.run(LIMIT);
    assert.equal(c.status(), '73', `${cycles} cycles into the byte`);
  }
});

test('ATN high at any cycle of a command byte: the drive leaves the byte, and then sends its status', () => {
  for (let cycles = 0; cycles < BYTE; cycles += 1) {
    const c = controller();
    c.attention();
    abandoned(c, 0x28, cycles, () => {
      c.bus.c64Atn = false;
      c.bus.c64Clk = false;
      c.bus.c64Data = false;
    });
    left(c.until(() => !c.atna()), STILL_HIGH, cycles);
    c.attention();
    assert.equal(c.status(), '73', `${cycles} cycles into the byte`);
  }
});

test('ATN low at any cycle of a byte the drive sends: it leaves the byte, serves ATN and then sends its status', () => {
  for (let cycles = 0; cycles < SENDS; cycles += 1) {
    const c = controller();
    c.attention();
    c.talk();
    c.ready();
    c.after(cycles, () => {
      c.bus.c64Clk = true;
      c.bus.c64Atn = true;
      c.bus.c64Data = false;
      throw GAVE_UP;
    });
    assert.throws(() => {
      c.take();
      c.run(LIMIT);
    }, (error) => error === GAVE_UP);
    left(c.until(() => c.atna()), STILL_LOW, cycles);
    c.run(LIMIT);
    assert.equal(c.status(), '73', `${cycles} cycles into the byte`);
  }
});

// The statuses the drive's message map names, and one it doesn't, which gets the syntax error's message.
const STATUSES = [0, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 61, 62, 64, 70, 73, 74];

// A file of three blocks: the first two hold 254 bytes each, so the drive reads the second block when the 254th byte
// is accepted.
const FILE = Uint8Array.from({ length: 600 }, (_, index) => (index * 7 + 3) & 0xff);
const DISK = diskFromD64(writeD64({ name: 'TEST', id: 'TD', files: [{ name: 'TWO', data: FILE }] }));

test('ATN low at any cycle after the turnaround: the drive serves ATN and then sends its status', () => {
  for (let cycles = 0; cycles < PREPARES; cycles += 1) {
    const c = controller();
    c.attention();
    c.talk();
    interrupted(c, cycles, () => c.run(2 * PREPARES));
    served(c.until(() => c.atna()), 'after the turnaround', cycles);
    c.run(LIMIT);
    assert.equal(c.status(), '73', `${cycles} cycles after the turnaround`);
  }
});

test('ATN low after the turnaround, whichever the status: the drive serves ATN and then sends it', () => {
  for (const number of STATUSES) {
    const digits = String(number).padStart(2, '0');
    for (let cycles = 0; cycles < PREPARES; cycles += 4) {
      const c = controller();
      c.setStatus(number);
      c.attention();
      c.talk();
      interrupted(c, cycles, () => c.run(2 * PREPARES));
      served(c.until(() => c.atna()), `after the turnaround, status ${number}`, cycles);
      c.run(LIMIT);
      assert.equal(c.status(), digits, `status ${number}, ${cycles} cycles after the turnaround`);
    }
  }
});

test('ATN low after the turnaround of a file, or after a byte of it: the drive serves ATN and the file goes on', () => {
  for (const taken of [0, 1]) {
    for (let cycles = 0; cycles < 700; cycles += 13) {
      const c = controller(DISK);
      c.open('TWO');
      c.attention();
      c.talk(2);
      for (let index = 0; index < taken; index += 1) assert.equal(c.receive(), FILE[index], `byte ${index}`);
      // The 40 cycles let the drive see the accept: ATN less than 20 cycles after it can make the drive send the byte
      // again, as the test of SEEN says.
      c.run(40);
      interrupted(c, cycles, () => c.run(PREPARES));
      served(c.until(() => c.atna()), `after ${taken} bytes of the file`, cycles);
      c.run(LIMIT);
      c.attention();
      c.talk(2);
      assert.equal(c.receive(), FILE[taken], `byte ${taken}, ATN ${cycles} cycles after ${taken} bytes`);
    }
  }
});

// The cycles from the controller's pull of DATA to accept a byte the drive sends to its pull of ATN, from which on the
// byte counts as taken: the drive looks at the port every 21 cycles, so it has seen the accept by then.
const SEEN = 20;

// A drive that talks on `channel` as `start` leaves it. The controller takes the first byte, pulls DATA to accept it
// `phase` cycles after the drive's last CLK pull of the byte, and `gap` cycles later pulls ATN with CLK, releasing
// DATA with them when `release` is true. After 1000 cycles it asks the drive to talk again: the byte it took, and the
// byte the drive then sends.
function afterAccept(start, channel, phase, gap, release) {
  const c = start();
  c.ready();
  const taken = c.take();
  c.run(phase);
  c.bus.c64Data = true;
  c.run(gap);
  c.bus.c64Clk = true;
  c.bus.c64Atn = true;
  if (release) c.bus.c64Data = false;
  c.run(LIMIT);
  c.attention();
  c.talk(channel);
  c.ready();
  return { taken, sent: c.take() };
}

// A drive that talks on channel 15, and one that talks on channel 2 with the file TWO open.
const talksStatus = () => {
  const c = controller();
  c.attention();
  c.talk(15);
  return c;
};
const talksFile = () => {
  const c = controller(DISK);
  c.open('TWO');
  c.attention();
  c.talk(2);
  return c;
};

test('ATN low 20 cycles or more after the controller accepts a byte the drive sends: the byte counts as taken', () => {
  for (let phase = 0; phase <= 48; phase += 1) {
    for (let gap = SEEN; gap <= 60; gap += 1) {
      for (const release of [false, true]) {
        const { taken, sent } = afterAccept(talksStatus, 15, phase, gap, release);
        const at = `ATN ${gap} cycles after the accept, ${phase} cycles after the CLK pull`;
        assert.notEqual(sent, taken, `status: ${at}, DATA ${release ? 'released' : 'held'}: the byte goes out again`);
      }
    }
  }
  for (const phase of [0, 17, 20, 34]) {
    for (const gap of [SEEN, 31, 60]) {
      const { taken, sent } = afterAccept(talksFile, 2, phase, gap, true);
      const at = `ATN ${gap} cycles after the accept, ${phase} cycles after the CLK pull`;
      assert.equal(taken, FILE[0], `file: the first byte, ${at}`);
      assert.equal(sent, FILE[1], `file: ${at}: the byte goes out again`);
    }
  }
});

test('ATN low after the last bit of a byte nobody takes: the drive sends the byte again', () => {
  for (let phase = 0; phase <= 60; phase += 1) {
    const c = talksStatus();
    c.ready();
    const taken = c.take();
    c.run(phase);
    c.bus.c64Clk = true;
    c.bus.c64Atn = true;
    c.run(LIMIT);
    c.attention();
    c.talk(15);
    c.ready();
    assert.equal(c.take(), taken, `ATN ${phase} cycles after the last bit, no accept: the byte is lost`);
  }
});

// The cycles iec.md's step 6 gives a listener to accept a byte, from the talker's CLK pull after the last bit on; the
// cycles from that pull to the drive's first look at the port for the accept; and the cycles its 67 looks take, 21
// cycles apart, from the first to giving up, as "Sending a byte" in dos1541.md says. A 1541's cycle is 1 µs.
const ACCEPTS = 1000;
const LOOKS = 6;
const WAITS = 1406;

// A drive that talks, as `start` leaves it: the channel, the name a message gives it, the first two bytes it sends,
// and the first two characters of its status while neither is taken.
const TALKS = [
  { start: talksStatus, channel: 15, name: 'status', bytes: [0x37, 0x33], status: '73' },
  { start: talksFile, channel: 2, name: 'file', bytes: [FILE[0], FILE[1]], status: '00' },
];

test('a byte nobody takes: the drive waits 1406 cycles for the accept, lets go of the bus and sends it again', () => {
  for (const { start, channel, name, bytes, status } of TALKS) {
    const c = start();
    c.ready();
    assert.equal(c.take(), bytes[0], `${name}: the first byte`);
    assert.equal(c.until(() => c.at('bus_tx_taken')), LOOKS, `${name}: cycles from the CLK pull to the first look`);
    assert.equal(c.until(() => c.at('bus_tx_fail'), 2 * LIMIT), WAITS, `${name}: cycles of the wait for the accept`);
    assert.notEqual(c.until(() => c.at('main'), LEAVES), null, `${name}: the drive is back in its main loop`);
    assert.equal(c.bus.driveClk || c.bus.driveData || c.atna(), false, `${name}: the drive lets go of the bus`);
    c.attention();
    c.talk(channel);
    c.ready();
    assert.equal(c.take(), bytes[0], `${name}: the byte nobody took is lost`);
    c.attention();
    assert.equal(c.status(), status, `${name}: the status after the byte nobody took`);
  }
});

test('the controller accepts a byte 1000 cycles after its last bit: the byte counts as taken', () => {
  for (const { start, name, bytes } of TALKS) {
    const c = start();
    c.ready();
    const taken = c.take();
    c.run(ACCEPTS);
    c.bus.c64Data = true;
    assert.deepEqual([taken, c.receive()], bytes, `${name}: accepted ${ACCEPTS} cycles after the last bit`);
  }
});

// What the drive fills a channel's buffer with from the disk: the stream's name, the bytes the C64 takes of it before
// the filling, and the four bytes that come next. A file's next block, a directory sector's lines, and the last
// line, which the BAM gives: 664 blocks less the file's 3.
const FILLS = [
  { name: 'TWO', taken: 254, next: [FILE[254], FILE[255], FILE[256], FILE[257]] },
  { name: '$', taken: 32, next: [0x01, 0x01, 0x03, 0x00] },
  { name: '$', taken: 63, next: [0x01, 0x01, 0x95, 0x02] },
];

// A drive that talks on a channel with `fill`'s stream, of which the C64 has taken `fill.taken` bytes: the drive has
// seen the last one accepted and begins to fill the buffer.
function filling(fill) {
  const c = controller(DISK);
  c.open(fill.name);
  c.attention();
  c.talk(2);
  for (let index = 0; index < fill.taken; index += 1) {
    assert.notEqual(c.until(() => !c.bus.clkLow, READS), null, `the drive is ready to send byte ${index}`);
    c.receive();
  }
  c.run(40);
  return c;
}

// The cycles into a filling at which a test pulls ATN, when the drive is ready to send `whole` cycles into it: every
// 7th of the first 420, where the interrupt goes on, every 2999th from there, and every 7th of the 420 before and
// the 210 after "ready to send", where the interrupt goes off and the drive looks at ATN again. For a command, `whole`
// is the cycles until the drive is idle in its main loop, and `step` takes the place of 2999.
function moments(whole, step = 2999) {
  const at = [];
  for (let cycles = 0; cycles < 420; cycles += 7) at.push(cycles);
  for (let cycles = 420; cycles < whole - 420; cycles += step) at.push(cycles);
  for (let cycles = whole - 420; cycles < whole + 210; cycles += 7) at.push(cycles);
  return at;
}

test('ATN low while the drive fills a buffer from the disk: it serves ATN and the stream goes on', () => {
  for (const fill of FILLS) {
    const from = `into the filling after ${fill.taken} bytes of ${fill.name}`;
    const first = filling(fill);
    const whole = first.until(() => !first.bus.clkLow, READS);
    assert.notEqual(whole, null, `the drive fills the buffer, ${from}`);
    for (const cycles of moments(whole)) {
      const c = filling(fill);
      interrupted(c, cycles, () => c.run(READS));
      served(c.until(() => c.atna()), from, cycles);
      c.run(LIMIT);
      c.attention();
      c.talk(2);
      for (const byte of fill.next) {
        const ready = c.until(() => !c.bus.clkLow, READS);
        assert.notEqual(ready, null, `the drive fills the buffer again, ATN ${cycles} cycles ${from}`);
        assert.equal(c.receive(), byte, `ATN ${cycles} cycles ${from}`);
      }
    }
  }
});

test('ATN low for an instant while the drive fills a buffer from the disk: the filling goes on', () => {
  const [fill] = FILLS;
  for (let cycles = 0; cycles < 180000; cycles += 14999) {
    const c = filling(fill);
    c.after(cycles, () => c.pulse());
    for (const byte of fill.next) {
      assert.notEqual(c.until(() => !c.bus.clkLow, 3 * READS), null, `the drive fills the buffer, ATN at ${cycles}`);
      assert.equal(c.receive(), byte, `ATN ${cycles} cycles into the filling`);
    }
  }
});

// An open as the drive's pending work ("The pending open" in dos1541.md): ATN drops it, it starts again from its top,
// and the drive holds the bus where the C64 asks for what needs the open whole. NINE is a disk whose ninth file is in
// the directory's second sector, behind eight files of three bytes.
const NINE = diskFromD64(writeD64({
  name: 'TEST',
  id: 'TD',
  files: [
    ...Array.from({ length: 8 }, (_, index) => ({ name: `F${index}`, data: FILE.subarray(0, 3) })),
    { name: 'NINTH', data: FILE },
  ],
}));

// LISTEN, the open of `channel` with `name`, for each byte of which the drive is ready within `limit` cycles, and
// UNLISTEN, which leaves the open as the drive's pending work. It ends with the bus released, and checks that the drive
// lets go of DATA and CLK within LIMIT cycles of that, the 1000 µs "Under ATN" in iec.md gives.
function opening(c, name, channel = 2, limit = LIMIT) {
  c.attention();
  c.send(0x28);
  c.send(0xf0 + channel);
  c.bus.c64Atn = false;
  c.run(LIMIT);
  for (const letter of name) c.send(letter.charCodeAt(0), limit);
  c.attention();
  c.send(0x3f);
  c.bus.c64Atn = false;
  c.bus.c64Clk = false;
  c.bus.c64Data = false;
  const lines = c.fork(() => {
    c.run(LIMIT);
    return [c.bus.dataLow, c.bus.clkLow];
  });
  assert.deepEqual(lines, [false, false], 'the drive has let go of DATA and CLK behind the UNLISTEN');
}

// The opens of channel 2 that ATN is pulled across: what is opened, the disk, the channels that hold the file TWO
// before, the name, the bytes the channel then sends first, or null when the open ends in an error, and the first two
// characters of the status the whole open leaves.
const OPENINGS = [
  ["a file in the directory's first sector", DISK, [], 'TWO', [FILE[0], FILE[1]], '00'],
  ["a file in the directory's second sector", NINE, [], 'NINTH', [FILE[0], FILE[1]], '00'],
  ['the listing', DISK, [], '$', [0x01, 0x04, 0x01, 0x01], '00'],
  ["a name the disk doesn't have", DISK, [], 'NONE', null, '62'],
  ['a file with no disk in the drive', null, [], 'TWO', null, '74'],
  ['a channel that is open already', DISK, [2], '$', [0x01, 0x04], '00'],
  ['a file with no buffer free', DISK, [3, 4, 5], 'TWO', null, '70'],
];

// A drive that has opened TWO on each channel of `before`, then has status 1, which no open leaves, and has taken the
// UNLISTEN of the open of channel 2 with `name`.
function opened(disk, before, name) {
  const c = controller(disk);
  for (const channel of before) {
    opening(c, 'TWO', channel);
    assert.notEqual(c.until(() => c.at('main_idle'), OPENS), null, `the drive opens channel ${channel}`);
  }
  c.setStatus(1);
  opening(c, name);
  return c;
}

test('ATN low at any time of an open: the drive serves ATN, and the open then ends as it does undisturbed', () => {
  for (const [title, disk, before, name, bytes, status] of OPENINGS) {
    const from = `into the open of ${title}`;
    const first = opened(disk, before, name);
    const whole = first.until(() => first.at('main_idle'), OPENS);
    assert.notEqual(whole, null, `the drive ends the open of ${title}`);
    for (const cycles of moments(whole, 49999)) {
      const c = opened(disk, before, name);
      interrupted(c, cycles, () => c.run(OPENS));
      served(c.until(() => c.atna()), from, cycles);
      // While the open is pending it has set no status and taken no channel.
      if (c.memory('pending', 1)[0] !== 0) {
        assert.equal(c.memory('status', 1)[0], 1, `the status is as it was, ATN ${cycles} cycles ${from}`);
        const open = c.memory('slot_state', 3).filter((state) => state !== 0).length;
        assert.ok(open <= before.length, `no channel is half open, ATN ${cycles} cycles ${from}`);
      }
      c.run(LIMIT);
      c.talk(2);
      assert.notEqual(c.until(() => !c.bus.clkLow, OPENS), null, `the open ends, ATN ${cycles} cycles ${from}`);
      if (bytes === null) {
        c.bus.c64Data = false;
        assert.equal(c.until(() => c.bus.clkLow), null, `the channel sends nothing, ATN ${cycles} cycles ${from}`);
      } else {
        for (const byte of bytes) assert.equal(c.receive(), byte, `ATN ${cycles} cycles ${from}`);
      }
      c.attention();
      assert.equal(c.status(), status, `ATN ${cycles} cycles ${from}`);
    }
  }
});

// The drive's wait for CLK low before it takes a byte for the last one, as "Receiving a byte" in dos1541.md says: the
// cycles from its release of DATA to the first of its 27 looks at the port, the cycles from that look to giving up
// (bus_rx_eoi), the cycles from giving up to its pull of DATA, and the cycles it holds DATA; then the last cycle
// after the release of DATA at which a CLK pull is still seen, on this machine, where an instruction sees the port as
// it stood when the instruction began. A 1541's cycle is 1 µs, and HOLD_ASKED is the 80 µs at least that note 5 of
// the table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference Guide asks an external device
// that listens to hold DATA. The test of the last byte checks EOI_HOLD against it, so a change that lowers the ROM's
// count and EOI_HOLD together below 80 still fails.
const FIRST_LOOK = 2;
const EOI_LOOKS = 296;
const EOI_ANSWER = 15;
const EOI_HOLD = 85;
const HOLD_ASKED = 80;
const SEES_CLK = 288;

// A drive that listens and has released DATA for a byte whose talker has released CLK, and now waits for the CLK pull
// that says the byte is not the last.
function readyForData() {
  const c = controller();
  c.listen();
  c.bus.c64Clk = false;
  assert.notEqual(c.until(() => !c.bus.dataLow), null, 'the drive is ready for data');
  return c;
}

test('the last byte: 27 looks for CLK low in 296 cycles, then DATA pulled 15 cycles later and held 85', () => {
  const c = readyForData();
  assert.equal(c.until(() => c.at('bus_rx_look')), FIRST_LOOK, 'cycles from the release of DATA to the first look');
  assert.equal(c.until(() => c.at('bus_rx_eoi')), EOI_LOOKS, 'cycles of the 27 looks');
  assert.equal(c.until(() => c.bus.driveData), EOI_ANSWER, 'cycles from giving up to the pull of DATA');
  assert.equal(c.until(() => !c.bus.driveData), EOI_HOLD, 'cycles the drive holds DATA');
  assert.ok(EOI_HOLD >= HOLD_ASKED, 'the hold is at least the 80 µs asked of an external device that listens');
});

test('a talker that pulls CLK up to 288 cycles after the drive releases DATA sends a byte that is not the last', () => {
  for (let cycles = 0; cycles <= SEES_CLK + 24; cycles += 1) {
    const c = readyForData();
    c.after(cycles, () => {
      c.bus.c64Clk = true;
    });
    const at = `CLK pulled ${cycles} cycles after the release of DATA`;
    const answered = c.until(() => c.bus.driveData, FIRST_LOOK + EOI_LOOKS + EOI_ANSWER + 40);
    if (cycles > SEES_CLK) {
      assert.equal(answered, FIRST_LOOK + EOI_LOOKS + EOI_ANSWER, `${at}: the drive answers the last byte`);
      assert.equal(c.until(() => !c.bus.driveData), EOI_HOLD, `${at}: the drive holds DATA`);
    } else {
      assert.equal(answered, null, `${at}: the drive doesn't answer, the byte is not the last`);
    }
    c.bits(0x49);
    assert.notEqual(c.until(() => c.bus.driveData), null, `${at}: the drive accepts the byte`);
  }
});

// The published times of the serial bus, for the drive: the table "Serial Bus Timing" on page 365 of the Commodore 64
// Programmer's Reference Guide (Commodore, 1982), https://archive.org/details/c64-programmer-ref, whose times Figure
// 6-4 on pages 364 and 365 draws. Each has the least and the most µs the table allows the drive, whose cycle is 1 µs.
// Note 4 asks at least 60 µs of an external device that talks where the rows of TS, TV and TPR ask 20. "The Published
// Timings" in dos1541.md gives each row and what the drive makes of it.
const TABLE = {
  TDC: [0, Infinity],
  TDA: [80, Infinity],
  TNE: [0, 200],
  TRY: [0, 60],
  TS: [60, Infinity],
  TV: [60, Infinity],
  TPR: [60, Infinity],
  TBB: [100, Infinity],
  TFR: [60, Infinity],
  TF: [0, 1000],
};

// The shortest and the longest of each time in cycles on this machine, as dos1541.md gives them, so a change of the
// ROM shows even where the table leaves it room. TDA has no longest here: the drive makes the status text in it, whose
// cycles the table doesn't limit, and they change with the place of the text's tables.
const COUNTS = {
  TDC: [30, 112],
  TDA: [334, Infinity],
  TNE: [105, 128],
  TRY: [23, 30],
  TS: [86, 109],
  TV: [97, 97],
  TPR: [164, 235],
  TBB: [184, 235],
  TFR: [164, 195],
  TF: [30, 40],
};

// The cycles from ATN high to the controller's release of CLK in a turnaround: the row TTK allows 20 to 100.
const RELEASES = [20, 30, 60, 100];

// A file of four bytes, and what a drive with nothing wrong says on channel 15.
const SHORT = 'BUS\r';
const SHORT_DISK = diskFromD64(writeD64({
  name: 'TEST', id: 'TD', files: [{ name: 'BUS', data: Uint8Array.from(Buffer.from(SHORT)) }],
}));
const FINE = '00, OK,00,00\r';

// The shortest and the longest of each time add() is given, and those of them outside TABLE.
function timings() {
  const times = {};
  const add = (name, cycles) => {
    const [least, most] = times[name] ?? [Infinity, -Infinity];
    times[name] = [Math.min(least, cycles), Math.max(most, cycles)];
  };
  const outside = () => Object.entries(times)
    .filter(([name, [least, most]]) => least < TABLE[name][0] || most > TABLE[name][1])
    .map(([name, [least, most]]) => `${name} ${least} to ${most} cycles`);
  return { times, add, outside };
}

// Sends `byte` under ATN with its first CLK pull `gap` cycles after "ready for data" and each bit `low` cycles with CLK
// low and `high` with it high. add() gets the drive's accept.
function commanded(c, byte, { gap, low, high }, add) {
  c.bus.c64Clk = false;
  assert.notEqual(c.until(() => !c.bus.dataLow), null, 'the drive is ready for data');
  c.run(gap);
  c.bus.c64Clk = true;
  for (let bit = 0; bit < 8; bit += 1) {
    c.bus.c64Data = ((byte >> bit) & 1) === 0;
    c.run(low);
    c.bus.c64Clk = false;
    c.run(high);
    c.bus.c64Clk = true;
    c.bus.c64Data = false;
  }
  const accepted = c.until(() => c.bus.driveData);
  assert.notEqual(accepted, null, 'the drive accepts the byte');
  add('TF', accepted);
}

// Has the drive `c` talk on `channel` to a controller that releases CLK `release` cycles after ATN, and returns the
// text it sent. The bits of the controller's own bytes take 40 cycles or more each way. It is ready for each of the
// drive's bytes, accepts it and ends its answer to the last one at other cycles for each `phase` and byte, and holds
// the fourth off for 5000 cycles, since the row TH has no maximum. add() gets each of the drive's times. TS runs from
// the later of the drive's changes of CLK and DATA before a bit's CLK release, and TPR from the accept to the drive's
// next change of either line.
function talked(c, channel, release, phase, add) {
  const { bus, run, until } = c;
  const wait = (what, done, limit) => {
    const cycles = until(done, limit);
    assert.notEqual(cycles, null, `${what}, CLK released ${release} cycles after ATN, phase ${phase}`);
    return cycles;
  };
  c.attention();
  commanded(c, 0x48, { gap: phase % 40, low: 40, high: 40 }, add);
  run(100);
  commanded(c, 0x60 + channel, { gap: phase % 37, low: 40 + (phase % 5), high: 40 + (phase % 34) }, add);
  run(20 + 3 * phase);
  bus.c64Data = true;
  bus.c64Atn = false;
  const early = until(() => bus.driveClk, release);
  if (early !== null && early < release) run(release - early);
  bus.c64Clk = false;
  add('TDC', early === null ? wait('the drive takes the role', () => bus.driveClk) : early - release);
  add('TDA', wait('ready to send', () => !bus.driveClk, MAKES));
  let text = '';
  for (let index = 0, last = false; !last; index += 1) {
    assert.ok(index < 40, `the text ends, ${JSON.stringify(text)} so far`);
    run(index === 3 ? 5000 : 20 + ((phase + index) % 31));
    bus.c64Data = false;
    const answer = until(() => bus.driveClk, 250);
    last = answer === null;
    if (last) {
      bus.c64Data = true;
      run(60 + (phase % 31));
      bus.c64Data = false;
      add('TRY', wait('the CLK pull after the answer', () => bus.driveClk));
    } else {
      add('TNE', answer);
    }
    let byte = 0;
    for (let bit = 0; bit < 8; bit += 1) {
      const first = wait('a bit', () => bus.driveData || !bus.driveClk);
      add('TS', bus.driveClk ? wait('CLK high for a bit', () => !bus.driveClk) : first);
      const { driveData } = bus;
      if (!driveData) byte |= 1 << bit;
      add('TV', wait('the end of a bit', () => bus.driveClk || bus.driveData !== driveData));
    }
    run((phase + index) % 23);
    bus.c64Data = true;
    const held = wait('a change of a line after the byte', () => !bus.driveClk || bus.driveData);
    add('TPR', held);
    add(last ? 'TFR' : 'TBB', held + wait('CLK high after the byte', () => !bus.driveClk));
    text += String.fromCharCode(byte);
  }
  return text;
}

test('serial bus timing: the drive takes the role of the talker and talks within the table', () => {
  const { times, add, outside } = timings();
  for (const release of RELEASES) {
    for (let phase = 0; phase < 74; phase += 1) {
      const c = controller();
      c.setStatus(0);
      assert.equal(talked(c, 15, release, phase, add), FINE, `the status, ${release}, ${phase}`);
    }
    for (let phase = 0; phase < 74; phase += 7) {
      const c = controller(SHORT_DISK);
      c.open('BUS');
      assert.equal(talked(c, 2, release, phase, add), SHORT, `the file, ${release}, ${phase}`);
    }
  }
  const c = controller();
  c.attention();
  c.talk(2);
  add('TDA', c.until(() => !c.bus.driveClk));
  assert.deepEqual(outside(), [], 'the times outside the table');
  times.TDA[1] = Infinity;
  assert.deepEqual(times, COUNTS, 'the shortest and the longest of each time');
});

test('serial bus timing: the messages of the errors 25 and 29, with the track and the sector, within the table', () => {
  const texts = [[25, '25, WRITE ERROR,17,04\r'], [29, '29, DISK ID MISMATCH,17,04\r']];
  const { add, outside } = timings();
  for (const [number, text] of texts) {
    for (let phase = 0; phase < 74; phase += 7) {
      const c = controller();
      c.setStatus(number, 17, 4);
      assert.equal(talked(c, 15, RELEASES[0], phase, add), text, `status ${number}, phase ${phase}`);
    }
  }
  assert.deepEqual(outside(), [], 'the times outside the table');
});

// The pieces of the DOS that COUNTS and the counts of the last byte come from, each as its first label and its last.
const PIECES = [
  ['bus_read', 'bus_rx_giveup'], ['bus_send', 'send_end'], ['serve_atn', 'serve_status'], ['work', 'work_none'],
  ['find_slot', 'find_found'], ['send_channel', 'send_step'], ['serve_byte', 'serve_open'],
];

// The lines of dos1541.asm that code of another length is put before: all of the code, and the files behind the bus's.
const PLACES = ['        * = $c000\n        .byte $97, $aa, $aa\n', '        .include "disk.asm"\n'];

// A branch taken across a page costs a cycle more (MCS6500 Microcomputer Family Programming Manual, MOS Technology,
// January 1976, page 67), so a piece within one page takes the same cycles wherever it stands. Each number of bytes up
// to a page is put before the code in turn, which moves it to every place in a page.
tassTest('serial bus timing: each piece of the bus code stands within one page, whatever stands before it', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dos1541-'));
  try {
    cpSync(new URL('../roms/dos1541/', import.meta.url), folder, { recursive: true });
    // ADR-1045's hold of bus.asm at $C260 comes out of the copy, so the code put before the pieces moves every one.
    const held = readFileSync(join(folder, 'dos1541.asm'), 'utf8');
    const source = held.replace(/^ +\.cerror \* > BUS_START.*\n +\.fill BUS_START - \*, \$ff\n/m, '');
    assert.notEqual(source, held, 'dos1541.asm holds the bus\'s code at BUS_START');
    const crossing = new Set();
    for (const place of PLACES) {
      assert.equal(source.split(place).length, 2, `dos1541.asm holds this once: ${place}`);
      for (let bytes = 0; bytes < 256; bytes += 1) {
        writeFileSync(join(folder, 'dos1541.asm'), source.replace(place, `${place}        .fill ${bytes}, $ff\n`));
        execFileSync(findTass(), [
          '--quiet', '--case-sensitive', '-b', '--labels', join(folder, 'dos.lbl'), '--output', join(folder, 'dos.bin'),
          join(folder, 'dos1541.asm'),
        ]);
        const labels = readLabels(readFileSync(join(folder, 'dos.lbl'), 'utf8'));
        for (const [first, last] of PIECES) {
          assert.ok(labels.has(first) && labels.has(last), `the DOS has ${first} and ${last}`);
          if (labels.get(first) >> 8 !== labels.get(last) >> 8) crossing.add(first);
        }
      }
    }
    assert.deepEqual([...crossing], [], 'the pieces that cross a page at some place');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('serial bus timing: the drive pulls CLK for the turnaround only once the C64 has released it', () => {
  for (let phase = 0; phase < 40; phase += 1) {
    const c = controller();
    c.attention();
    c.send(0x48);
    c.send(0x6f);
    c.run(phase);
    c.bus.c64Data = true;
    c.bus.c64Atn = false;
    const pulled = c.until(() => c.bus.driveClk, 5000);
    assert.equal(pulled, null, `the drive leaves CLK alone while the C64 holds it, phase ${phase}`);
    assert.equal(c.atna(), false, `ATNA is clear while the drive waits for CLK, phase ${phase}`);
    assert.equal(c.bus.driveData, true, `the drive holds DATA while it waits for CLK, phase ${phase}`);
    c.bus.c64Atn = true;
    c.bus.c64Data = false;
    served(c.until(() => c.atna()), 'into a turnaround whose CLK the C64 holds', phase);
    c.run(LIMIT);
    assert.equal(c.status(), '73', `phase ${phase}`);
  }
});

test('serial bus timing: after the last byte the drive holds DATA until the talker releases CLK', () => {
  for (let cycles = TABLE.TFR[0]; cycles < 2000; cycles += 97) {
    const c = readyForData();
    assert.notEqual(c.until(() => c.bus.driveData), null, 'the drive answers the last byte');
    assert.notEqual(c.until(() => !c.bus.driveData), null, 'the drive ends its answer');
    c.bus.c64Clk = true;
    c.bits(0x49);
    assert.notEqual(c.until(() => c.bus.driveData), null, 'the drive accepts the byte');
    assert.equal(c.until(() => !c.bus.driveData, cycles), null, `DATA stays low for ${cycles} cycles`);
    c.bus.c64Clk = false;
    assert.notEqual(c.until(() => !c.bus.driveData, 100), null, 'the drive releases DATA after CLK');
  }
});

// The cycles a talker holds CLK low and high in a bit. The table lets it take 20 µs of each at least: Ts, a bit's
// set-up with CLK low, and Tv, with CLK high. Then the table's typical 70 and 20, and the two the other way round. The
// 18 are the room for a talker whose clock runs fast, or a drive whose clock runs slow, by a tenth.
const SHORT_BITS = [
  { low: 20, high: 20 }, { low: 70, high: 20 }, { low: 20, high: 70 }, { low: 18, high: 18 },
];

// Sends `byte` with its first CLK pull `gap` cycles from now and each bit `low` cycles with CLK low and `high` with it
// high. Each edge has a cycle of its own, counted from the first, and the first instruction of the drive's that starts
// at that cycle or later sees it: where run() rounds each time up to an instruction's end, nothing adds up here.
function exactly(c, byte, { gap, low, high }) {
  let edge = c.clock() + gap;
  const reach = () => c.until(() => c.clock() >= edge);
  reach();
  c.bus.c64Clk = true;
  for (let bit = 0; bit < 8; bit += 1) {
    c.bus.c64Data = ((byte >> bit) & 1) === 0;
    edge += low;
    reach();
    c.bus.c64Clk = false;
    edge += high;
    reach();
    c.bus.c64Clk = true;
    c.bus.c64Data = false;
  }
}

test('serial bus timing: the drive reads bits that hold CLK 20 cycles low and 20 high', () => {
  for (const { low, high } of SHORT_BITS) {
    const bits = `${low} cycles low and ${high} high`;
    // LISTEN and channel 15 under ATN, then four bytes of a command, which the drive keeps in cmd_buf, of every value:
    // the table gives the talker 200 µs at most, Tne, from "ready for data" to its CLK pull.
    for (let gap = 0; gap <= 200; gap += 1) {
      const c = controller();
      const what = `${bits}, CLK pulled ${gap} cycles after "ready for data"`;
      const sent = (byte) => {
        c.bus.c64Clk = false;
        assert.notEqual(c.until(() => !c.bus.dataLow), null, `short bits: not ready for data, ${what}`);
        exactly(c, byte, { gap, low, high });
        assert.notEqual(c.until(() => c.bus.driveData), null, `short bits: no accept of a byte, ${what}`);
        c.run(100);
      };
      c.attention();
      sent(0x28);
      sent(0x6f);
      c.bus.c64Atn = false;
      c.run(LIMIT);
      assert.equal(c.bus.driveData, true, `short bits: the drive doesn't listen, ${what}`);
      const bytes = [0, 1, 2, 3].map((index) => (gap * 4 + index) & 0xff);
      bytes.forEach(sent);
      assert.deepEqual(c.memory('cmd_buf', 4), bytes, `short bits: the bytes the drive took, ${what}`);
    }
    // The last byte: the table gives the talker 60 µs at most, Try, from the end of the drive's answer to its CLK
    // pull.
    for (let gap = 0; gap <= 60; gap += 1) {
      const c = readyForData();
      const what = `${bits}, CLK pulled ${gap} cycles after the answer to the last byte`;
      assert.notEqual(c.until(() => c.bus.driveData), null, 'the drive answers the last byte');
      assert.notEqual(c.until(() => !c.bus.driveData), null, 'the drive ends its answer');
      exactly(c, 0xa5 ^ gap, { gap, low, high });
      assert.notEqual(c.until(() => c.bus.driveData), null, `short bits: no accept of the last byte, ${what}`);
      c.run(100);
      assert.deepEqual(c.memory('cmd_buf', 1), [0xa5 ^ gap], `short bits: the last byte the drive took, ${what}`);
    }
  }
});

test('ATN low while the C64 answers the last byte: the drive serves ATN and sends the byte again', () => {
  for (let cycles = 0; cycles < 200; cycles += 1) {
    const c = controller(SHORT_DISK);
    c.setStatus(0);
    c.attention();
    c.talk();
    for (let index = 0; index < FINE.length - 1; index += 1) assert.equal(c.receive(), FINE.charCodeAt(index));
    c.ready();
    c.bus.c64Data = false;
    c.run(250);
    interrupted(c, cycles, () => {
      c.bus.c64Data = true;
      c.run(100);
      c.bus.c64Data = false;
      c.run(LIMIT);
    });
    served(c.until(() => c.atna()), "into the C64's answer to the last byte", cycles);
    c.run(LIMIT);
    c.talk();
    c.ready();
    c.bus.c64Data = false;
    const again = c.until(() => c.bus.clkLow, 250);
    assert.equal(again, null, `the last byte comes again, ATN ${cycles} cycles into the answer`);
  }
});

// The command I, which reads the BAM, as the drive's pending work ("The pending command" in dos1541.md): ATN drops it,
// it starts again from its top, and the drive holds the bus where the C64 asks for what needs the command whole.
// A disk it reads and a drive with no disk, each with the first two characters of the status the whole command leaves.
const ENDS = [[DISK, '00'], [null, '74']];

test('ATN low at any time of the command I: the drive serves ATN, then sends the status of the whole command', () => {
  for (const [disk, status] of ENDS) {
    const from = `into the command I that ends with status ${status}`;
    const first = controller(disk);
    first.command('I');
    const whole = first.until(() => first.at('main_idle'), WORKS);
    assert.notEqual(whole, null, `the drive runs the command I, which ends with status ${status}`);
    for (const cycles of moments(whole, 29989)) {
      const c = controller(disk);
      c.command('I');
      interrupted(c, cycles, () => c.run(WORKS));
      served(c.until(() => c.atna()), from, cycles);
      c.run(LIMIT);
      c.talk();
      assert.notEqual(c.until(() => !c.bus.clkLow, WORKS), null, `the command ends, ATN ${cycles} cycles ${from}`);
      assert.equal(String.fromCharCode(c.receive(), c.receive()), status, `ATN ${cycles} cycles ${from}`);
    }
  }
});

test('ATN low for an instant during the command I: the command goes on', () => {
  for (let cycles = 0; cycles < 990000; cycles += 89989) {
    const c = controller(DISK);
    c.command('I');
    c.after(cycles, () => c.pulse());
    const ends = c.until(() => c.at('atn_drop') || c.at('main_idle'), WORKS);
    assert.notEqual(ends, null, `the command ends, ATN ${cycles} cycles into it`);
    assert.equal(c.at('main_idle'), true, `the drive doesn't drop the command, ATN ${cycles} cycles into it`);
    c.attention();
    assert.equal(c.status(), '00', `ATN ${cycles} cycles into the command`);
  }
});

test('a status read while the command I is pending: the drive holds CLK until the command is whole', () => {
  const c = controller(DISK);
  c.command('I');
  c.run(3000);
  c.attention();
  c.talk();
  const held = c.until(() => !c.bus.clkLow, WORKS);
  assert.ok(held > 500000, `the drive holds CLK for ${held} cycles, while it runs the command`);
  assert.equal(String.fromCharCode(c.receive(), c.receive()), '00');
});

test('a second command while the command I is pending: its bytes wait, and its status is the last', () => {
  const c = controller(DISK);
  c.command('I');
  c.run(3000);
  c.command('Q', WORKS);
  c.run(3000);
  c.attention();
  assert.equal(c.status(), '31', 'the status of Q, which ran after I');
});

// An open of a file the disk doesn't have, whose name waits, and an open with no name, which the UNLISTEN leaves.
test('an open while the command I is pending: the open waits, and its status is the last', () => {
  for (const [name, status] of [['NONE', '62'], ['', '34']]) {
    const c = controller(DISK);
    c.command('I');
    c.run(3000);
    c.open(name, WORKS);
    c.attention();
    assert.equal(c.status(), status, `the status of the open of "${name}", which ran after I`);
  }
});

// A close with ATN held low from its byte to the UNLISTEN, which the C64's KERNAL never does: the next test sends it as
// the KERNAL does. `blip` is ATN high for an instant after the LISTEN, which the drive doesn't see: CA1 is flagged
// while it serves ATN.
test('a close while the command I is pending: the UNLISTEN after it waits until the command is whole', () => {
  for (const blip of [false, true]) {
    const c = controller(DISK);
    c.open('TWO');
    c.command('I');
    c.run(3000);
    c.attention();
    c.send(0x28);
    if (blip) {
      c.bus.c64Atn = false;
      c.run(0);
      c.bus.c64Atn = true;
      c.run(0);
    }
    c.send(0xe2);
    c.send(0x3f, WORKS);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
    c.run(LIMIT);
    c.attention();
    assert.equal(c.status(), '00', 'the status comes at once: the command was whole when the close ended');
    c.attention();
    c.talk(2);
    c.run(LIMIT);
    c.bus.c64Data = false;
    assert.equal(c.until(() => c.bus.clkLow), null, 'the channel is closed: the drive sends nothing');
  }
});

// A close as the C64's KERNAL sends it (`close` in roms/kernal/channel.asm): LISTEN and the close's byte under ATN,
// then ATN high with CLK held, as SECOND leaves it, and ATN low again for UNLISTEN. The first two gaps are the
// KERNAL's, from the write that lets ATN go to the write that pulls it (`second` and `unlsn` in
// roms/kernal/serial.asm): its instructions alone, as "The pending command" in dos1541.md gives them, and the same
// with three bad lines of 40 cycles. The next test holds both to the KERNAL. The other two long gaps end deep in the
// command and after its end. The short gaps, each cycle up to 47, are a faster controller's: they fall around the
// drive's own clearing of CA1's flag, so the command either runs on under ATN, and the UNLISTEN waits for it, or is
// dropped.
const [CLOSE_GAP] = figures('dos1541.md', 'pulls it again for UNLISTEN, # cycles later or more');
const KERNAL_GAPS = [CLOSE_GAP, CLOSE_GAP + 3 * 40, 100000, 1200000];
const SHORT_GAPS = Array.from({ length: 48 }, (_, gap) => gap);

// The KERNAL's CLOSE of channel 2 on the drive, once for each place of the beam in 8 lines, which hold one bad line:
// the shortest and the longest time in cycles from the write that lets ATN go after the close's byte to the write that
// pulls it for UNLISTEN, with the screen on or off.
function closeGaps(ntsc, screen) {
  const m = kernalReady({ ntsc, drive: true });
  const { c64 } = m;
  const { bus, ram } = c64;
  undisturbed(m);
  if (screen) c64.write(0xd011, c64.vic[0x11] | 0x10);
  let atn = bus.c64Atn;
  let released = null;
  let gap = null;
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    if (atn && !bus.c64Atn) released = c64.cycles;
    if (!atn && bus.c64Atn && released !== null) gap = c64.cycles - released;
    atn = bus.c64Atn;
    return added;
  };
  const gaps = [];
  for (let phase = 0; phase < 8 * c64.lineCycles; phase += 1) {
    // One open file: number 2, device 8, secondary address 2 as OPEN keeps it.
    ram[0x98] = 1;
    ram[0x0259] = 2;
    ram[0x0263] = 8;
    ram[0x026d] = 0x62;
    c64.rasterLine = 100 + Math.floor(phase / c64.lineCycles);
    c64.lineCycle = phase % c64.lineCycles;
    released = null;
    gap = null;
    m.call(0xffc3, { a: 2 });
    assert.equal(ram[0x90], 0, 'the drive takes the close');
    assert.notEqual(gap, null, 'the KERNAL pulls ATN for UNLISTEN');
    gaps.push(gap);
  }
  return [Math.min(...gaps), Math.max(...gaps)];
}

test("from a close's byte to its UNLISTEN the KERNAL takes the first two of KERNAL_GAPS", () => {
  for (const ntsc of [false, true]) {
    const machine = ntsc ? 'NTSC' : 'PAL';
    const [shortest, longest] = KERNAL_GAPS;
    assert.deepEqual(closeGaps(ntsc, false), [shortest, shortest], `${machine}, the screen off`);
    assert.equal(closeGaps(ntsc, true)[1], longest, `${machine}, the screen on`);
  }
  for (const figure of designFigures('dos1541.md', /bad lines add up to (\d+) cycles/g)) {
    assert.equal(KERNAL_GAPS[1] - KERNAL_GAPS[0], figure, "the bad lines' cycles, then dos1541.md's");
  }
});

test('a close as the KERNAL sends it while the command I is pending: the channel closes when the command ends', () => {
  for (const gap of [...KERNAL_GAPS, ...SHORT_GAPS]) {
    const at = `ATN low for UNLISTEN ${gap} cycles after the close's byte let it go`;
    const kernal = gap >= KERNAL_GAPS[0];
    const c = controller(DISK);
    c.open('TWO');
    c.command('I');
    c.run(3000);
    c.attention();
    c.send(0x28);
    c.send(0xe2);
    c.bus.c64Atn = false;
    c.run(gap);
    assert.equal(c.bus.driveData, true, `the drive holds DATA as the listener, ${at}`);
    c.bus.c64Atn = true;
    if (kernal) served(c.until(() => c.at('serve_atn')), 'after the byte of a close let ATN go', gap);
    c.attention();
    c.send(0x3f, kernal ? LIMIT : WORKS);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
    assert.notEqual(c.until(() => c.at('main_idle'), WORKS), null, `the command ends, ${at}`);
    c.attention();
    c.talk(2);
    c.run(LIMIT);
    c.bus.c64Data = false;
    assert.equal(c.until(() => c.bus.clkLow), null, `the channel is closed: the drive sends nothing, ${at}`);
    c.attention();
    assert.equal(c.status(), '00', `the status of the whole command, ${at}`);
  }
});

// A close that comes under the ATN whose UNLISTEN leaves the reset command: the close's byte marks the channel's slot
// and runs the command, which resets the drive. Bytes sent under a later ATN can't show this, since the command has
// run by then. A mark that outlived the reset would have the end of the command I free the slot of the next open.
test('a close kept when UI, UJ or U: resets the drive: the next open stays open through a later command', () => {
  for (const reset of ['UI', 'UJ', 'U:']) {
    const c = controller(DISK);
    c.open('TWO');
    c.listen();
    for (const letter of reset) c.send(letter.charCodeAt(0));
    c.attention();
    c.send(0x3f);
    c.send(0x28);
    c.send(0xe2);
    assert.notEqual(c.until(() => c.at('dos_reset')), null, `${reset} resets the drive at the close's byte`);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    assert.notEqual(c.until(() => c.at('main_idle'), MAKES), null, `the drive comes back from ${reset}`);
    c.attention();
    assert.equal(c.status(), '73', `the status after ${reset}`);
    c.open('TWO');
    c.command('I');
    assert.notEqual(c.until(() => c.at('main_idle'), WORKS), null, `the command I ends, after ${reset}`);
    c.attention();
    c.talk(2);
    assert.equal(c.receive(), FILE[0], `byte 0 of the file opened after ${reset}`);
  }
});

test('commands for another device while the command I is pending: the drive serves them, and the command ends', () => {
  const c = controller(DISK);
  c.command('I');
  for (let turn = 0; turn < 3; turn += 1) {
    c.run(200000);
    c.attention();
    c.send(0x29);
    c.send(0x62);
    c.bus.c64Atn = false;
    c.run(LIMIT);
    assert.equal(c.bus.driveData, false, 'the drive lets go of DATA: another device listens');
    c.attention();
    c.send(0x3f);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
  }
  assert.notEqual(c.until(() => c.at('main_idle'), WORKS), null, 'the command ends');
  c.attention();
  assert.equal(c.status(), '00');
});

// The cycles from the KERNAL's release of ATN behind an open's UNLISTEN to its pull of ATN for TALK in a LOAD: its
// instructions alone, as "The pending open" in dos1541.md gives them.
const [BEHIND] = figures('dos1541.md', 'pulls ATN for TALK # cycles or more');

// A drive that the KERNAL's LOAD has sent the open of channel 0 with the name TWO, then TALK and the channel. The drive
// holds CLK as the talker and runs the open. It has first opened TWO on each channel of `before`.
function loading(before = []) {
  const c = controller(DISK);
  for (const channel of before) {
    opening(c, 'TWO', channel);
    assert.notEqual(c.until(() => c.at('main_idle'), OPENS), null, `the drive opens channel ${channel}`);
  }
  opening(c, 'TWO', 0);
  interrupted(c, BEHIND, () => c.run(LIMIT));
  served(c.until(() => c.atna()), 'after the UNLISTEN of an open', BEHIND);
  c.run(LIMIT);
  c.talk(0);
  return c;
}

test('TALK behind an open, as LOAD sends it: the drive takes TALK and holds CLK until the open is whole', () => {
  const first = loading();
  const held = first.until(() => !first.bus.clkLow, OPENS);
  assert.ok(held > 500000, `the drive holds CLK for ${held} cycles, while it opens the file`);
  assert.deepEqual([first.receive(), first.receive()], [FILE[0], FILE[1]]);
  for (let cycles = held - 420; cycles < held + 210; cycles += 7) {
    const c = loading();
    interrupted(c, cycles, () => c.run(OPENS));
    served(c.until(() => c.atna()), 'into the open that TALK waits for', cycles);
    c.run(LIMIT);
    c.talk(0);
    assert.notEqual(c.until(() => !c.bus.clkLow, OPENS), null, `the open ends, ATN ${cycles} cycles into it`);
    assert.equal(c.receive(), FILE[0], `byte 0, ATN ${cycles} cycles into the open that TALK waits for`);
  }
});

test('a status read while an open is pending: the drive holds CLK until the open is whole', () => {
  const c = controller(DISK);
  opening(c, 'NONE');
  c.run(3000);
  c.attention();
  c.talk();
  const held = c.until(() => !c.bus.clkLow, OPENS);
  assert.ok(held > 500000, `the drive holds CLK for ${held} cycles, while it runs the open`);
  assert.equal(String.fromCharCode(c.receive(), c.receive()), '62');
});

// A command and an open with a name, whose first byte waits, and an open with no name, which has no byte to wait at:
// its UNLISTEN runs the pending open to its end with CA1's interrupt off. ATN pulled again meanwhile, here for a second
// UNLISTEN, drops nothing: the drive takes that byte when the pending open is whole.
test('a command or a second open while an open is pending: it waits, and its status is the last', () => {
  const again = (c) => {
    opening(c, '', 3);
    c.run(3000);
    c.attention();
    c.send(0x3f, OPENS);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
  };
  const NEXT = [
    ['the command Q', (c) => c.command('Q', OPENS), '31'],
    ['an open with a name', (c) => opening(c, 'NONE', 3, OPENS), '62'],
    ['an open with no name', (c) => opening(c, '', 3), '34'],
    ['an open with no name and ATN pulled again behind it', again, '34'],
  ];
  for (const [title, next, status] of NEXT) {
    const c = controller(DISK);
    opening(c, 'TWO');
    c.run(3000);
    next(c);
    assert.notEqual(c.until(() => c.at('main_idle'), OPENS), null, `${title} ends`);
    c.attention();
    assert.equal(c.status(), status, `the status of ${title}, which ran after the open`);
    c.attention();
    c.talk(2);
    assert.equal(c.receive(), FILE[0], `byte 0 of the file opened before ${title}`);
  }
});

// A close with ATN high for the KERNAL's cycles between its byte and the UNLISTEN, which drops the open: a close of
// the channel that the pending open opens, the same with the channel open before, and a close of another channel.
test('a close as the KERNAL sends it while an open is pending: the channel closes when the open ends', () => {
  for (const [before, closed, open] of [[[], 2, null], [[2], 2, null], [[3], 3, 2]]) {
    const at = `a close of channel ${closed} while the open of channel 2 is pending, channels open before: ${before}`;
    const c = opened(DISK, before, 'TWO');
    c.run(3000);
    c.attention();
    c.send(0x28);
    c.send(0xe0 + closed);
    c.bus.c64Atn = false;
    c.run(KERNAL_GAPS[0]);
    c.attention();
    c.send(0x3f);
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
    assert.notEqual(c.until(() => c.at('main_idle'), OPENS), null, `the open ends, ${at}`);
    c.attention();
    c.talk(closed);
    c.run(LIMIT);
    c.bus.c64Data = false;
    assert.equal(c.until(() => c.bus.clkLow), null, `the channel is closed: the drive sends nothing, ${at}`);
    if (open !== null) {
      c.attention();
      c.talk(open);
      assert.equal(c.receive(), FILE[0], `byte 0 of channel ${open}, ${at}`);
    }
    c.attention();
    assert.equal(c.status(), '00', `the status of the whole open, ${at}`);
  }
});

// The KERNAL's LOAD from the drive, which holds no disk, with the screen off and no interrupt: the cycles from the
// write that lets ATN go behind the open's UNLISTEN to the write that pulls it for TALK. The name X stands at $C000.
function loadGap(ntsc) {
  const m = kernalReady({ ntsc, drive: true });
  const { c64 } = m;
  const { bus, ram } = c64;
  undisturbed(m);
  const gaps = [];
  let atn = bus.c64Atn;
  let released = null;
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    if (atn && !bus.c64Atn) released = c64.cycles;
    if (!atn && bus.c64Atn && released !== null) gaps.push(c64.cycles - released);
    atn = bus.c64Atn;
    return added;
  };
  ram[0xc000] = 0x58;
  m.call(0xffbd, { a: 1, x: 0x00, y: 0xc0 });
  m.call(0xffba, { a: 1, x: 8, y: 0 });
  m.call(0xffd5, { a: 0, x: 0x01, y: 0x08 }, OPENS);
  // ATN is high twice before TALK: behind the open's secondary address, and behind its UNLISTEN.
  return gaps[1];
}

test("counted cycles: from an open's UNLISTEN to TALK in the KERNAL's LOAD", () => {
  for (const ntsc of [false, true]) {
    const gap = loadGap(ntsc);
    assertCounted(
      ['dos1541.md', 'pulls ATN for TALK # cycles or more', [gap]],
      ['dos1541.md', "The # cycles are the KERNAL's instructions alone, from the write to `$DD00` that lets ATN go " +
        "to the one that pulls it, and the screen's bad lines and interrupts", [gap]],
    );
  }
});

// An open with no name behind pending work ("The pending open" in dos1541.md). LETS_GO is the cycles within which the
// drive lets go of DATA once ATN is high behind the open's UNLISTEN, of the 1000 that "Under ATN" in iec.md gives a
// device that is not addressed, and AROUND the cycles behind that UNLISTEN at each of which a test pulls ATN again.
const LETS_GO = 100;
const AROUND = 700;

// A drive that has the command Q pending and has accepted, under the ATN of that command's UNLISTEN, LISTEN, the open
// of channel 3 with no name and UNLISTEN. The controller pulls ATN again before the drive sees it high, so the command
// hasn't run, and it is short: undisturbed, the drive is back in its main loop within AROUND cycles of the accept.
function unnamed() {
  const c = controller(DISK);
  c.command('Q');
  c.attention();
  c.send(0x28);
  c.send(0xf3);
  c.begin();
  c.bits(0x3f);
  assert.notEqual(c.until(() => c.bus.driveData), null, 'the drive accepts the UNLISTEN');
  return c;
}

// ATN high with the bus released: the drive lets go of DATA within LETS_GO cycles and pulls no line until it is back
// in its main loop, within `limit` cycles, with the work that was pending and the open both whole.
function letsGo(c, limit, at) {
  c.bus.c64Atn = false;
  c.bus.c64Clk = false;
  c.bus.c64Data = false;
  const took = c.until(() => !c.bus.dataLow);
  assert.notEqual(took, null, `the drive still holds DATA 1000 cycles after ATN went high, ${at}`);
  assert.ok(took < LETS_GO, `${took} cycles to let go of DATA, ${at}`);
  c.until(() => c.bus.dataLow || c.bus.clkLow || c.at('main_idle'), limit);
  assert.ok(c.at('main_idle') && !c.bus.dataLow && !c.bus.clkLow, `the drive stays off the bus, ${at}`);
  assert.equal(c.memory('pending', 1)[0], 0, `nothing is pending, ${at}`);
}

test('an open with no name while work is pending: the drive lets go of DATA when ATN goes high', () => {
  for (const figure of designFigures('dos1541.md', /lets go of DATA within (\d+) cycles of ATN going high/g)) {
    assert.equal(LETS_GO, figure, "the test's cycles, then dos1541.md's");
  }
  for (const [title, pend] of [['the command I', (c) => c.command('I')], ['an open', (c) => opening(c, 'TWO')]]) {
    const c = controller(DISK);
    pend(c);
    c.run(3000);
    opening(c, '', 3);
    letsGo(c, OPENS, `while ${title} is pending`);
    c.attention();
    assert.equal(c.status(), '34', `the status of the open with no name, which ran after ${title}`);
  }
  for (let gap = 0; gap <= 120; gap += 1) {
    const at = `ATN high ${gap} cycles after the drive accepted the UNLISTEN`;
    const c = unnamed();
    c.run(gap);
    letsGo(c, AROUND, at);
    c.attention();
    assert.equal(c.status(), '34', at);
  }
});

test('ATN low again at any cycle behind an open with no name: the drive serves it, and the open is whole', () => {
  for (let cycles = 0; cycles < AROUND; cycles += 1) {
    const c = unnamed();
    c.bus.c64Atn = false;
    c.bus.c64Clk = false;
    c.bus.c64Data = false;
    c.run(cycles);
    c.attention();
    assert.equal(c.status(), '34', `ATN low again ${cycles} cycles after the drive accepted the UNLISTEN`);
  }
});

// The cycle figures dos1541.md gives for the drive, counted here and held to the annex by assertCounted. The annex
// gives one of the disk's scale to the nearest 1,000.
const thousand = (cycles) => Math.round(cycles / 1000) * 1000;

// The cycles from ATN going low now, as the C64 pulls it, to the drive's write that sets ATNA. The drive then goes on
// as if ATN had stayed high.
function toServe(c, limit = LIMIT) {
  const took = c.fork(() => {
    c.bus.c64Clk = true;
    c.bus.c64Atn = true;
    c.bus.c64Data = false;
    return c.until(() => c.atna(), limit);
  });
  assert.notEqual(took, null, `the drive serves ATN within ${limit} cycles`);
  return took;
}

// The most cycles the drive takes to serve ATN pulled before each instruction of its next `cycles` cycles: with its
// CPU's interrupts on when ATN goes low, and with them off.
function mostToServe(c, cycles) {
  let on = 0;
  let off = 0;
  for (const end = c.drive.cycles + cycles; c.drive.cycles < end; c.run(1)) {
    if (c.drive.cpu.i) off = Math.max(off, toServe(c));
    else on = Math.max(on, toServe(c));
  }
  return [on, off];
}

// The C64 takes the byte before the filling at every 500th cycle of a turn of the disk, from the drive's "ready to
// send" on, so the filling begins all around the turn.
test('counted cycles: a filling', () => {
  const took = [];
  for (const { name, taken } of [...FILLS, { name: 'TWO', taken: 2 * 254 }]) {
    const c = filling({ name, taken: taken - 1 });
    c.ready();
    for (let waited = 0; waited < 200000; waited += 500) {
      took.push(c.fork(() => {
        c.receive();
        assert.notEqual(c.until(() => c.at('send_fill')), null, 'the drive begins to fill the buffer');
        const cycles = c.until(() => c.at('send_loop'), READS);
        assert.notEqual(cycles, null, 'the drive fills the buffer');
        return cycles;
      }));
      c.run(500);
    }
  }
  const range = [thousand(Math.min(...took)), thousand(Math.max(...took))];
  assertCounted(['dos1541.md', 'A filling takes about # to # cycles on the test machine', range]);
});

test('counted cycles: ATN while the drive fills a buffer', () => {
  const most = FILLS.map((fill) => {
    const c = filling(fill);
    const whole = c.fork(() => c.until(() => !c.bus.clkLow, READS));
    assert.notEqual(whole, null, 'the drive fills the buffer');
    return mostToServe(c, whole + 500);
  });
  const counts = [0, 1].map((column) => Math.max(...most.map((pair) => pair[column])));
  assert.ok(counts.every((cycles) => cycles > 0), "a filling has the CPU's interrupts on at times, and off at others");
  assertCounted(['dos1541.md', "within # with the CPU's interrupts on, and within # with them off", counts]);
});

// The first five of OPENINGS give the opens' cycles. The end of the open that TALK waits for is shortest with no other
// channel open and longest with two, whose slots the drive passes when it looks for the open's channel before it talks.
test('counted cycles: ATN while an open reads the disk', () => {
  let opens = 0;
  const whole = OPENINGS.map(([, disk, before, name]) => {
    const c = opened(disk, before, name);
    const cycles = c.fork(() => c.until(() => c.at('main_idle'), OPENS));
    opens = Math.max(opens, ...mostToServe(c, cycles + 500));
    return thousand(cycles);
  });
  const [alone, among] = [[], [3, 4]].map((before) => {
    const c = loading(before);
    const cycles = c.fork(() => c.until(() => !c.bus.clkLow, OPENS));
    const most = c.fork(() => Math.max(...mostToServe(c, cycles + 500)));
    c.run(cycles - 600);
    return { most, end: Math.max(...mostToServe(c, 1100)) };
  });
  assertCounted(
    ['dos1541.md', "takes about # cycles for a file in the directory's first sector, # for one in its second, # for " +
      "the listing, # for a name the disk doesn't have and # with no disk", whole.slice(0, 5)],
    ['dos1541.md', 'within # for the seven opens of `OPENINGS`', [opens]],
    ['dos1541.md', 'and within # for an open that a talker waits for', [Math.max(alone.most, among.most)]],
    ['dos1541.md', 'end of that open takes # with no other channel open and # with two', [alone.end, among.end]],
  );
});

test('counted cycles: the command I, and ATN while it runs', () => {
  const [[read, disk], [failed, empty]] = ENDS.map(([image]) => {
    const c = controller(image);
    c.command('I');
    const whole = c.fork(() => c.until(() => c.at('main_idle'), WORKS));
    assert.notEqual(whole, null, 'the drive runs the command');
    return [thousand(whole), Math.max(...mostToServe(c, whole + 500))];
  });
  assertCounted(
    ['dos1541.md', 'takes about # cycles on a disk it reads and about # with no disk', [read, failed]],
    ['dos1541.md', 'at any cycle of either: within # on the disk and within # with none', [disk, empty]],
  );
});

test('counted cycles: the way back from a byte that ATN going low ends', () => {
  const c = controller();
  c.listen();
  let most = 0;
  for (let cycles = 0; cycles < BYTE; cycles += 1) {
    const took = c.fork(() => {
      abandoned(c, 0x49, cycles, () => {
        c.bus.c64Atn = true;
        c.bus.c64Data = false;
      });
      return c.until(() => c.atna());
    });
    assert.notEqual(took, null, STILL_LOW);
    most = Math.max(most, took);
  }
  // The jsr takes 6 cycles.
  const work = 6 + callDrive(controller(), dosLabel('work')).cycles;
  assertCounted(
    ['dos1541.md', 'the answer to a last byte in it, takes # of the 500 cycles', [most]],
    ['dos1541.md', 'which leaves room for # more', [LEAVES - 1 - most]],
    ['dos1541.md', '`jsr serve_atn` takes # cycles when nothing is pending', [work]],
  );
});

// The command N:name as the drive's pending work, made of steps ("The pending command" and "Clearing a disk" in
// dos1541.md): ATN drops it, and it goes on at the top of the step it left. STRETCH is the cycles ATN waits while the
// head writes a block, by ADR-1018, and CLEARS those the command gets, with room. RING is track 18's ring of
// `diskFromD64`, PLACE the bytes a sector takes there (simulator.md, "Drive"), and DIRECTORY the place of track 18,
// sector 1 in a disk image.
const STRETCH = 11168;
const CLEARS = 3000000;
const RING = 17;
const PLACE = 363;
const DIRECTORY = 358 * 256;

// A drive with a disk of its own, which holds a file, that has taken the UNLISTEN of N:`name`, with what reads the
// command's place and the count of its characters while it is pending.
function clearing(name = 'NEW DISK') {
  const c = controller(structuredClone(DISK));
  c.command(`N:${name}`);
  return { ...c, place: () => c.memory('cmd_step', 1)[0], pending: () => c.memory('pending', 1)[0] };
}

// What `work` returns, as `c.fork` gives it, with the disk put back too.
function forkDisk(c, work) {
  return c.fork(() => {
    c.drive.disk = structuredClone(c.drive.disk);
    return work();
  });
}

// Calls `work` and returns the sectors of track 18 that the head began to write meanwhile, in that order.
function written(c, work) {
  const { drive } = c;
  const sectors = [];
  let writing = drive.via2.cb2 === false;
  drive.step = () => {
    const taken = Drive1541.prototype.step.call(drive);
    const now = drive.via2.cb2 === false;
    if (now && !writing) {
      assert.equal(drive.halfTrack, 2 * RING, 'the head writes on track 18');
      sectors.push(Math.floor((drive.position % drive.disk[RING].length) / PLACE));
    }
    writing = now;
    return taken;
  };
  try {
    work();
  } finally {
    delete drive.step;
  }
  return sectors;
}

test('ATN low at any time of N:name: the drive serves ATN, and the command goes on at the step it left', () => {
  // An undisturbed command: the cycles from its UNLISTEN at which its place moves and at which the head is switched.
  const first = clearing();
  const start = first.clock();
  const [moves, heads] = [[], []];
  const order = written(first, () => {
    for (let [was, wrote] = [0, false]; first.pending() !== 0; first.run(1)) {
      const [now, writes] = [first.place(), first.drive.via2.cb2 === false];
      if (now !== was) moves.push(first.clock() - start);
      if (writes !== wrote) heads.push(first.clock() - start);
      [was, wrote] = [now, writes];
    }
  });
  const whole = first.clock() - start;
  assert.deepEqual([order, moves.length, heads.length], [[1, 0], 5, 4], 'the directory, then the BAM, in five moves');
  first.attention();
  assert.equal(first.status(), '00');
  const cleared = first.drive.disk;
  // ATN at every 59,981st cycle of the command and once behind it, at every cycle around each move of its place, and
  // at every 499th from before a write's header to behind its stretch. 250 cycles before the head writes, the
  // header is passing and the interrupts are off.
  const at = new Set([whole + 100]);
  for (let cycles = 0; cycles < whole; cycles += 59981) at.add(cycles);
  for (const move of moves) for (let cycles = move - 24; cycles < move + 24; cycles += 1) at.add(cycles);
  for (const write of [0, 2]) {
    for (let cycles = heads[write] - 1248; cycles < heads[write + 1] + 500; cycles += 499) at.add(cycles);
  }
  const c = clearing();
  const begun = c.clock();
  const [ways, waits] = [new Set(), []];
  let [last, turn] = [-1, 0];
  for (const cycles of [...at].sort((a, b) => a - b)) {
    if (begun + cycles <= last) continue;
    c.run(begun + cycles - c.clock());
    last = c.clock();
    turn += 1;
    const from = `${last - begun} cycles into N:name`;
    forkDisk(c, () => {
      let [wrote, left, over] = [false, 0, false];
      const after = written(c, () => {
        c.bus.c64Clk = true;
        c.bus.c64Atn = true;
        c.bus.c64Data = false;
        const took = c.until(() => {
          wrote ||= c.drive.via2.cb2 === false;
          return c.atna();
        }, STRETCH + LEAVES);
        assert.notEqual(took, null, `the drive has not served ATN, ${from}`);
        assert.ok(took < (wrote ? STRETCH + LEAVES : LEAVES), `${took} cycles to serve ATN, ${from}`);
        assert.notEqual(c.drive.via2.cb2, false, `the head reads when ATN is served, ${from}`);
        if (wrote) waits.push(took);
        [left, over] = [c.place(), c.pending() === 0];
        c.run(LIMIT);
        if (turn % 2 === 0) {
          // A status read: the drive holds CLK until the command is whole.
          c.talk();
          assert.notEqual(c.until(() => !c.bus.clkLow, CLEARS), null, `the command ends, ATN ${from}`);
          assert.deepEqual(c.drive.disk, cleared, `the disk is cleared before the status is sent, ATN ${from}`);
          assert.equal(String.fromCharCode(c.receive(), c.receive()), '00', `ATN ${from}`);
        } else {
          // Bytes for another device, as the KERNAL's TALK and UNTALK send them: the command ends from the main loop.
          c.send(0x49);
          c.send(0x5f);
          c.bus.c64Atn = false;
          c.bus.c64Clk = false;
          const free = c.until(() => !c.bus.dataLow && !c.bus.clkLow, LIMIT);
          assert.notEqual(free, null, `the drive lets go of DATA and CLK, ATN ${from}`);
          assert.notEqual(c.until(() => c.pending() === 0, CLEARS), null, `the command ends, ATN ${from}`);
          assert.deepEqual(c.drive.disk, cleared, `the same disk, ATN ${from}`);
          c.attention();
          assert.equal(c.status(), '00', `ATN ${from}`);
        }
      });
      // The directory's sector is written again only while its write isn't whole, and the BAM's sector follows it.
      const may = over ? [''] : left > 2 ? ['0', '00'] : ['10', '110'];
      assert.ok(may.includes(after.join('')), `sectors ${after} written behind ATN at step ${left}, ${from}`);
      ways.add(over ? 'over' : `${left}:${after.join('')}`);
    });
  }
  // ATN was served at every step, behind the command, and in the stretch of each write from its header on.
  assert.deepEqual([...ways].sort(), ['0:10', '1:10', '2:10', '2:110', '3:0', '4:0', '4:00', 'over']);
  assert.ok(Math.max(...waits) > STRETCH / 2, 'ATN early in a stretch waits for most of it');
});

test("a write's error ends N:name: what is written stands, and the next N:name starts from its top", () => {
  const c = clearing();
  assert.notEqual(c.until(() => c.place() === 4, CLEARS), null, "the directory's sector is written");
  c.drive.writeProtected = true;
  assert.notEqual(c.until(() => c.pending() === 0, CLEARS), null, 'the command ends');
  assert.equal(c.place(), 0, 'the place is that of a command that has written nothing');
  assert.deepEqual(c.memory('status', 3), [26, 18, 0], 'error 26 on track 18, sector 0');
  const holds = d64FromDisk(DISK);
  holds.fill(0, DIRECTORY, DIRECTORY + 256);
  holds[DIRECTORY + 1] = 0xff;
  assert.deepEqual(d64FromDisk(c.drive.disk), holds, 'the directory is empty, and the BAM is as it was');
  c.drive.writeProtected = false;
  c.command('N:AGAIN');
  assert.notEqual(c.until(() => c.pending() === 0, CLEARS), null, 'the second command ends');
  const again = clearing('AGAIN');
  assert.notEqual(again.until(() => again.pending() === 0, CLEARS), null, 'an undisturbed command ends');
  assert.deepEqual(c.drive.disk, again.drive.disk, 'the disk of the second command alone');
  c.attention();
  assert.equal(c.status(), '00');
});

// A read-back is whole once its last byte is compared, and the compare stands right behind the instruction that reads
// the byte under the head, LDA $1C01 (write_sector in write.asm). From there until the place has moved past the write,
// and from where the interrupts go off for that, ATN drops nothing: the drive serves it with the write whole.
test("ATN behind a whole read-back of N:name: the sector isn't written again", () => {
  // An undisturbed command, instruction by instruction: the cycle each begins at, whether the interrupts are off
  // there, whether it reads the byte under the head, and the command's place.
  const first = clearing();
  const start = first.clock();
  const steps = [];
  for (; first.pending() !== 0; first.run(1)) {
    const { cpu } = first.drive;
    const reads = [0, 1, 2].map((byte) => first.drive.read(cpu.pc + byte)).join() === '173,1,28';
    steps.push({ at: first.clock() - start, off: cpu.i, reads, place: first.place() });
  }
  first.attention();
  assert.equal(first.status(), '00');
  const cleared = first.drive.disk;
  // The moments of each write: from behind the compare of its read-back's last byte, or from where the interrupts go
  // off for the move when that is earlier, to behind the move. The directory's write is followed by the BAM's.
  const moments = [];
  for (const [place, next, follows] of [[2, 3, [0]], [4, 0, []]]) {
    const moved = steps.findIndex((step, index) => step.place === next && steps[index - 1]?.place === place);
    const read = steps.findLastIndex((step, index) => index < moved && step.reads);
    assert.ok(read > 0 && read + 2 <= moved, `the read-back's last byte is read before the place moves from ${place}`);
    let held = moved;
    while (steps[held - 1].off) held -= 1;
    for (let index = Math.min(read + 2, held); index <= moved; index += 1) moments.push([steps[index].at, follows]);
  }
  const c = clearing();
  const begun = c.clock();
  for (const [cycles, follows] of moments) {
    c.run(begun + cycles - c.clock());
    assert.equal(c.clock() - begun, cycles, 'the second command runs as the first');
    const from = `${cycles} cycles into N:name`;
    forkDisk(c, () => {
      const after = written(c, () => {
        c.bus.c64Clk = true;
        c.bus.c64Atn = true;
        c.bus.c64Data = false;
        served(c.until(() => c.atna()), 'into N:name', cycles);
        assert.notEqual(c.drive.via2.cb2, false, `the head reads when ATN is served, ${from}`);
        c.run(LIMIT);
        c.send(0x49);
        c.send(0x5f);
        c.bus.c64Atn = false;
        c.bus.c64Clk = false;
        const free = c.until(() => !c.bus.dataLow && !c.bus.clkLow, LIMIT);
        assert.notEqual(free, null, `the drive lets go of DATA and CLK, ATN ${from}`);
        assert.notEqual(c.until(() => c.pending() === 0, CLEARS), null, `the command ends, ATN ${from}`);
        assert.deepEqual(c.drive.disk, cleared, `the same disk, ATN ${from}`);
        c.attention();
        assert.equal(c.status(), '00', `ATN ${from}`);
      });
      assert.deepEqual(after, follows, `a sector that was read back whole is written again, ATN ${from}`);
    });
  }
});

// A format's track is whole once the last byte of its read-back is compared, and write_track turns the interrupts off
// before that byte is read. From there on ATN drops nothing until the command's place has moved past the track: the
// drive serves it with the track whole, and the head's next write is the next step's. The directory's sector, on track
// 18, follows track 35. FORMATS is the cycles the format gets, with room.
test("ATN behind a whole track of N:name,id: the track isn't written again", () => {
  const FORMATS = 30000000;
  const track = (c) => c.memory('job_track', 1)[0];
  const formatting = () => {
    const c = clearing('NEW DISK,01');
    assert.notEqual(c.until(() => c.place() !== 0, CLEARS), null, 'the format looks at the tab');
    return c;
  };
  const [first, c] = [formatting(), formatting()];
  assert.equal(first.clock(), c.clock());
  for (const [whole, next] of [[1, 2], [35, 18]]) {
    // The clock where the interrupts go off before the place moves past the track, and where it moves.
    assert.notEqual(first.until(() => track(first) === whole, FORMATS), null, `the format comes to track ${whole}`);
    let [held, off] = [null, false];
    while (track(first) === whole) {
      const { i } = first.drive.cpu;
      if (i && !off) held = first.clock();
      off = i;
      first.run(1);
    }
    assert.ok(off, `the place moves past track ${whole} with the interrupts off`);
    const moved = first.clock();
    c.run(held - c.clock());
    for (; c.clock() < moved + 40; c.run(1)) {
      const from = `${c.clock() - moved} cycles from the move past track ${whole}`;
      forkDisk(c, () => {
        c.bus.c64Clk = true;
        c.bus.c64Atn = true;
        c.bus.c64Data = false;
        served(c.until(() => c.atna()), 'behind a track', c.clock() - moved);
        c.run(LIMIT);
        c.send(0x49);
        c.send(0x5f);
        c.bus.c64Atn = false;
        c.bus.c64Clk = false;
        assert.notEqual(c.until(() => c.drive.via2.cb2 === false, CLEARS), null, `the format goes on, ATN ${from}`);
        assert.deepEqual([track(c), c.drive.halfTrack], [next, 2 * (next - 1)], `the head's next write, ATN ${from}`);
      });
    }
  }
});
