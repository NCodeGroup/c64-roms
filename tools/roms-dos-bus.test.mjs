// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's side of the serial bus (docs/designs/own-roms/iec.md, sections "A Byte", "Under ATN" and "The
// Turnaround", and docs/designs/own-roms/dos1541.md, sections "Receiving a byte" and "Sending a byte") on the test
// machine's drive alone, with the test as the controller: it pulls the bus's lines itself and steps the drive's CPU,
// so it can give up on a byte at any cycle of it, which the KERNAL does only when a byte goes wrong.

import assert from 'node:assert/strict';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { diskFromD64 } from './c64sim/gcr.mjs';
import { loadRoms } from './c64sim/machine.mjs';
import { dosLabel } from './c64sim/rig.mjs';
import { writeD64 } from './d64-write.mjs';
import { romTest as test } from './test-needs.mjs';

// The cycles iec.md gives a device to answer on the bus, the cycles within which the drive's ROM leaves a byte or
// serves ATN, the cycles the drive gets to make its status text, the cycles a byte takes from the talker's "ready to
// send" on, with room, the cycles the drive takes to send a byte's eight bits from its own "ready to send" on, with
// room, the cycles from the turnaround's end to the first byte of a status, with room, the cycles the drive gets to
// open a file, and the cycles it gets to read a block of one.
const LIMIT = 1000;
const LEAVES = 500;
const MAKES = 100000;
const BYTE = 1400;
const SENDS = 1900;
const PREPARES = 1300;
const OPENS = 5000000;
const READS = 400000;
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

  // "A Byte", steps 1 to 3, as the talker: ready to send, the drive ready for data, then CLK.
  const begin = () => {
    bus.c64Clk = false;
    assert.notEqual(until(() => !bus.dataLow), null, 'the drive is ready for data');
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

  // Steps 1 to 7: a whole byte that is not the last, which the drive accepts.
  const send = (byte) => {
    begin();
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

  // The drive's status number, which its next status text then carries.
  const setStatus = (number) => {
    drive.write(dosLabel('status'), number);
  };

  // LISTEN, the open of channel 2 with `name` and UNLISTEN: the drive reads the file's first block and is back in its
  // main loop.
  const open = (name) => {
    attention();
    send(0x28);
    send(0xf2);
    bus.c64Atn = false;
    run(LIMIT);
    assert.equal(bus.driveData, true, 'the drive listens');
    for (const letter of name) send(letter.charCodeAt(0));
    attention();
    send(0x3f);
    bus.c64Atn = false;
    bus.c64Clk = false;
    bus.c64Data = false;
    assert.notEqual(until(() => drive.cpu.pc === main, OPENS), null, 'the drive opens the file');
  };

  return {
    bus, after, run, until, attention, begin, bits, listen, talk, ready, take, receive, status, atna, setStatus, open,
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
const STATUSES = [0, 20, 21, 22, 23, 24, 26, 27, 30, 61, 62, 64, 70, 73, 74];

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
      // The 40 cycles let the drive see the accept: ATN within 17 cycles of it makes the drive send the byte again.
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

test('ATN low during the read of the next block of a file: the drive serves ATN after it and the file goes on', () => {
  for (let cycles = 0; cycles < READS; cycles += 9001) {
    const c = controller(DISK);
    c.open('TWO');
    c.attention();
    c.talk(2);
    for (let index = 0; index < 254; index += 1) assert.equal(c.receive(), FILE[index], `byte ${index}`);
    c.run(300);
    interrupted(c, cycles, () => c.run(READS));
    c.run(30);
    assert.equal(c.bus.driveData, true, `DATA is pulled, ATN ${cycles} cycles into the read`);
    // A read takes at least 54,000 cycles, so the drive is in it, holding CLK, for the first 50,000.
    if (cycles < 50000) assert.equal(c.bus.driveClk, true, `CLK is held, ATN ${cycles} cycles into the read`);
    assert.notEqual(c.until(() => c.atna(), READS), null, `the drive serves ATN, ${cycles} cycles into the read`);
    c.run(LIMIT);
    c.attention();
    c.talk(2);
    for (let index = 254; index < 258; index += 1) {
      assert.equal(c.receive(), FILE[index], `byte ${index}, ATN ${cycles} cycles into the read`);
    }
  }
});
