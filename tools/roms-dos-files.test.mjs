// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's DOS (docs/designs/own-roms/dos1541.md, sections "The directory and files", "Channels", "The
// directory listing", "The command channel" and "Clearing a disk") on the test machine: the directory, `LOAD`,
// `VERIFY`, `GET#`, three channels, the LED and the motor, what a write is answered, and the command `N:name`, with the
// KERNAL and BASIC on the other end of the bus.

import assert from 'node:assert/strict';
import { readD64, writeD64 } from './d64-write.mjs';
import { d64FromDisk, diskFromD64, encodeGcr } from './c64sim/gcr.mjs';
import { booted, direct, dosLabel, kernalReady, label, program } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { romTest as test } from './test-needs.mjs';

const disk = sampleDisk();
const sample = readD64(disk);

const READ = '10 OPEN 15,8,15:INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S';
const OK = ' 0 OK 0  0  64';
const LIMIT = 100000000;

function released(c64) {
  const { bus } = c64.c64;
  assert.deepEqual(
    [bus.c64Atn, bus.c64Clk, bus.c64Data, bus.driveClk, bus.driveData],
    [false, false, false, false, false],
  );
}

// The 25 rows of the screen as text: bit 7 of each code dropped, a code under 32 as the character 64 above it.
function rows(c64) {
  const { ram } = c64.c64;
  const result = [];
  for (let row = 0; row < 25; row += 1) {
    let text = '';
    for (let column = 0; column < 40; column += 1) {
      let code = ram[0x0400 + row * 40 + column] & 0x7f;
      if (code < 32) code += 64;
      text += String.fromCharCode(code);
    }
    result.push(text.replace(/ +$/, ''));
  }
  return result;
}

const word = (c64, address) => c64.c64.ram[address] + 256 * c64.c64.ram[address + 1];

function listing(c64) {
  assert.deepEqual(direct(c64, 'LOAD"$",8', LIMIT), ['SEARCHING FOR $', 'LOADING']);
  direct(c64, 'LIST');
  const all = rows(c64).slice(2);
  return all.slice(0, all.indexOf('READY.'));
}

function bytes(length) {
  const data = new Uint8Array(length);
  data[1] = 0xc0;
  for (let i = 2; i < length; i += 1) data[i] = (i * 7) & 0xff;
  return data;
}

const sum = (length) => bytes(length).reduce((total, byte) => total + byte, 0);

const SIZES = [
  ['ONE', 3], ['EXACT', 254], ['OVER', 255], ['TWO BLOCKS', 400], ['TEN', 2500], ['HUNDRED', 25200],
  ['SIXTEEN CHARS 16', 3], ['DELETED', 3], ['USER', 3], ['RELATIVE', 3], ['GONE', 3], ['LAST', 3],
];
const own = writeD64({
  name: 'TEST DISK',
  id: '64',
  files: SIZES.map(([name, length]) => ({ name, data: bytes(length) })),
});
[0x82, 0x82, 0x82, 0x81, 0xc2, 0x02, 0x82, 0x80, 0x83, 0x84, 0x00, 0x82].forEach((type, i) => {
  own[0x16600 + (i < 8 ? 0 : 0x300) + (i % 8) * 32 + 2] = type;
});

const OWN_LIST = [
  `0 "TEST DISK       " 64 2A`,
  `1    "ONE"              PRG`,
  `1    "EXACT"            PRG`,
  `2    "OVER"             PRG`,
  `2    "TWO BLOCKS"       SEQ`,
  `10   "TEN"              PRG<`,
  `100  "HUNDRED"         *PRG`,
  `1    "SIXTEEN CHARS 16" PRG`,
  `1    "DELETED"          DEL`,
  `1    "USER"             USR`,
  `1    "RELATIVE"         REL`,
  `1    "LAST"             PRG`,
  `542 BLOCKS FREE.`,
];

const count = (file) => [
  `10 OPEN 2,8,2,"${file}"`,
  '20 GET#2,A$:S=ST:N=N+1:T=T+ASC(A$+CHR$(0)):IF S=0 THEN 20',
  '30 CLOSE 2:PRINT N;T;S',
];

// The byte of a program that cutShort loses, counted from 0 after the file's two address bytes. In MENU it lies in a
// line's text, not in a line's link, which BASIC writes again after a LOAD.
const CUT = 60;

// Types a line that loads or verifies a file, as direct does, with a drive that stops while ACPTR reads the byte at
// CUT and goes on once the status holds the read time-out. The drive stops before it pulls CLK for the byte, so nothing
// comes after ACPTR's EOI answer, or `inside` the byte, with CLK low, so a bit uses up its looks. Returns the rows the
// line printed.
function cutShort(c64, line, inside) {
  const { bus, cpu, ram } = c64.c64;
  const { drive } = c64;
  const ready = label('iec_ready');
  const step = c64.step.bind(c64);
  const turn = drive.step.bind(drive);
  let bytes = 0;
  let stopped = false;
  let lost = false;
  c64.step = () => {
    step();
    if (cpu.pc === ready) bytes += 1;
    if (bytes === CUT + 3 && !lost && !bus.c64Data && (!inside || bus.driveClk)) stopped = true;
    if (stopped && ram[0x90] & 0x02) {
      stopped = false;
      lost = true;
    }
  };
  drive.step = () => {
    if (stopped) drive.cycles = c64.c64.cycles;
    else turn();
  };
  const printed = direct(c64, line, LIMIT);
  delete c64.step;
  delete drive.step;
  assert.ok(lost, 'ACPTR ends the byte in a read time-out');
  return printed;
}

// Track 18's sectors 0 and 1, the BAM and the directory's first, in a D64 image.
const BAM = 0x16500;
const DIRECTORY = 0x16600;
const SECTOR = 0x100;

// What `N:<name>` leaves of `image`: those two sectors are the ones writeD64 gives a disk without files, and every
// other sector is as it was.
function cleared(image, name) {
  const { id } = readD64(image);
  const made = image.slice();
  made.set(writeD64({ name, id, files: [] }).subarray(BAM, DIRECTORY + SECTOR), BAM);
  return made;
}

// A program that sends a command and prints its status.
const sent = (text) => [
  `10 OPEN 15,8,15:PRINT#15,"${text}"`,
  '20 INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S',
];

// Track 18's ring of `diskFromD64`: the bytes a sector takes there, the place of its header in them, and that of a byte
// of its data block (simulator.md, "Drive").
const RING = 17;
const PLACE = 363;
const HEADER = 5;
const DAMAGED = 129;

// Calls `ends(count)` each time the drive's head has written and reads again, and `begins(count)` each time it begins.
function onWrites(drive, { begins = () => {}, ends = () => {} }) {
  const step = drive.step.bind(drive);
  let count = 0;
  let writing = false;
  drive.step = () => {
    step();
    const now = drive.via2.cb2 === false;
    if (now && !writing) begins(count += 1);
    if (!now && writing) ends(count);
    writing = now;
  };
}

// Damages a byte of the sector's data block behind each of the head's writes from the `first` on, so its read-back
// differs.
const damaged = (first, sector) => (drive) => onWrites(drive, {
  ends: (count) => {
    if (count >= first) drive.disk[RING][sector * PLACE + DAMAGED] ^= 0x01;
  },
});

// `own` with another byte at offset 2 of the BAM, which names the disk's format: $41 is the 1541's.
function withFormat(byte) {
  const image = own.slice();
  image[BAM + 2] = byte;
  return image;
}

// What `N:name` answers when it can't clear the disk, by the numbers of the 1541 User's Guide's Appendix B, pages 53 to
// 56 (https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore): the error, the sector of
// track 18 it is on, and what is done to the drive before.
const FAILS = [
  ['26 WRITE PROTECT ON', 1, (drive) => {
    drive.writeProtected = true;
  }],
  ['25 WRITE ERROR', 1, damaged(1, 1)],
  ['25 WRITE ERROR', 0, damaged(2, 0)],
  // The header of sector 1 holds the id X7, its second byte first, and that of sector 0 the disk's.
  ['29 DISK ID MISMATCH', 1, (drive) => {
    const header = [1, 18, 0x37, 0x58];
    const sum = header.reduce((all, byte) => all ^ byte);
    drive.disk[RING].set(encodeGcr([0x08, sum, ...header, 0x0f, 0x0f]), PLACE + HEADER);
  }],
  ['74 DRIVE NOT READY', 0, (drive) => {
    drive.disk = null;
  }],
];

// The most cycles ATN waits for the drive: ADR-1018's for a write, during which it waits, and the 500 of any other
// time.
const WAITS = 11168 + 500;

for (const [name, ntsc] of [['PAL', false], ['NTSC', true]]) {
  const make = (image = disk) => booted({ ntsc, drive: true, disk: image });

  test(`${name}: the sample disk's directory`, () => {
    const c64 = make();
    const pad = (blocks) => (blocks < 10 ? '   ' : blocks < 100 ? '  ' : ' ');
    const expected = [
      '0 "SAMPLE DISK     " SD 2A',
      ...sample.files.map((file) => `${file.blocks} ${pad(file.blocks)}"${file.name}"${' '.repeat(17 - file.name.length)}PRG`),
      `${sample.freeBlocks} BLOCKS FREE.`,
    ];
    assert.equal(sample.files.length, 3);
    assert.deepEqual(listing(c64), expected);
    assert.deepEqual(program(c64, [READ]), [OK]);
    released(c64);
  });

  test(`${name}: own disk, a directory of two sectors`, () => {
    const c64 = make(own);
    assert.deepEqual(listing(c64), OWN_LIST);
    assert.equal(word(c64, 0x2d), 0x0801 + 387);
  });

  test(`${name}: LOAD of each program`, () => {
    const c64 = make();
    const cases = [
      ['*', 0], ['MENU', 0], ['SAMPLE', 1], ['SAMPLE BASIC', 2], ['SAMP*', 1], ['S?MPLE B*', 2],
      ['0:MENU', 0], ['SAMPLE,P', 1],
    ];
    for (const [pattern, index] of cases) {
      const { data } = sample.files[index];
      assert.deepEqual(direct(c64, `LOAD"${pattern}",8`, LIMIT), [`SEARCHING FOR ${pattern}`, 'LOADING'], pattern);
      assert.deepEqual(c64.c64.ram.subarray(0x0801, 0x0801 + data.length - 2), data.subarray(2), pattern);
      assert.equal(word(c64, 0x2d), 0x0801 + data.length - 2, pattern);
      assert.equal(c64.c64.ram[0x90], 64, pattern);
      assert.deepEqual(program(c64, [READ]), [OK], pattern);
      released(c64);
    }
  });

  test(`${name}: a typed LOAD, the LED and the motor`, () => {
    const c64 = make();
    direct(c64, 'LOAD"MENU",8', LIMIT);
    assert.deepEqual(c64.screenText().split('\n').slice(0, 5), [
      'LOAD"MENU",8', '', 'SEARCHING FOR MENU', 'LOADING', 'READY.',
    ]);
    c64.run(10000);
    assert.equal(c64.drive.led, false);
    assert.equal(c64.drive.motor, true);
    const start = c64.c64.cycles;
    c64.runUntil(() => !c64.drive.motor, 3000000);
    const taken = c64.c64.cycles - start;
    assert.ok(taken > 1500000 && taken < 2500000, `the motor went off after ${taken} cycles`);
  });

  test(`${name}: own disk, the file's own address`, () => {
    const c64 = make(own);
    assert.deepEqual(direct(c64, 'LOAD"OVER",8,1', LIMIT), ['SEARCHING FOR OVER', 'LOADING']);
    assert.deepEqual(c64.c64.ram.subarray(0xc000, 0xc000 + 253), bytes(255).subarray(2));
    assert.equal(word(c64, 0xae), 0xc000 + 253);
    assert.deepEqual(direct(c64, 'NEW'), []);
    assert.deepEqual(direct(c64, 'LOAD"EXACT",8', LIMIT), ['SEARCHING FOR EXACT', 'LOADING']);
    assert.deepEqual(c64.c64.ram.subarray(0x0801, 0x0801 + 252), bytes(255).subarray(2, 254));
    assert.equal(word(c64, 0xae), 0x0801 + 252);
  });

  test(`${name}: VERIFY`, () => {
    const c64 = make();
    direct(c64, 'LOAD"SAMPLE",8', LIMIT);
    assert.deepEqual(direct(c64, 'VERIFY"SAMPLE",8', LIMIT), ['SEARCHING FOR SAMPLE', 'VERIFYING', 'OK']);
    assert.deepEqual(direct(c64, 'POKE 2100,PEEK(2100)+1'), []);
    assert.deepEqual(
      direct(c64, 'VERIFY"SAMPLE",8', LIMIT),
      ['SEARCHING FOR SAMPLE', 'VERIFYING', '?VERIFY  ERROR'],
    );
  });

  test(`${name}: a LOAD that a read time-out cuts short ends in ?LOAD ERROR`, () => {
    for (const [where, inside] of [['before a byte', false], ['inside a byte', true]]) {
      const c64 = make();
      assert.deepEqual(
        cutShort(c64, 'LOAD"MENU",8', inside),
        ['SEARCHING FOR MENU', 'LOADING', '?LOAD  ERROR'],
        `the rows of a LOAD cut short ${where}`,
      );
      assert.equal(word(c64, 0xae), 0x0801 + CUT + 1, `the end of a LOAD cut short ${where}`);
      assert.deepEqual(direct(c64, 'PRINT ST'), [' 66'], `the status of a LOAD cut short ${where}`);
      assert.deepEqual(program(c64, [READ]), [OK], `the drive after a LOAD cut short ${where}`);
      released(c64);
      assert.deepEqual(direct(c64, 'LOAD"MENU",8', LIMIT), ['SEARCHING FOR MENU', 'LOADING']);
    }
  });

  test(`${name}: a VERIFY that a read time-out cuts short ends in ?VERIFY ERROR where memory holds 13`, () => {
    for (const [where, inside] of [['before a byte', false], ['inside a byte', true]]) {
      const c64 = make();
      direct(c64, 'LOAD"MENU",8', LIMIT);
      c64.c64.ram[0x0801 + CUT] = 13;
      assert.deepEqual(
        cutShort(c64, 'VERIFY"MENU",8', inside),
        ['SEARCHING FOR MENU', 'VERIFYING', '?VERIFY  ERROR'],
        `the rows of a VERIFY cut short ${where}`,
      );
      assert.deepEqual(direct(c64, 'PRINT ST'), [' 66'], `the status of a VERIFY cut short ${where}`);
      assert.deepEqual(program(c64, [READ]), [OK], `the drive after a VERIFY cut short ${where}`);
      released(c64);
    }
  });

  test(`${name}: errors`, () => {
    const c64 = make();
    assert.deepEqual(direct(c64, 'LOAD"NOPE",8', LIMIT), ['SEARCHING FOR NOPE', '?FILE NOT FOUND  ERROR']);
    c64.runUntil(() => c64.drive.led, 2000000);
    c64.runUntil(() => !c64.drive.led, 2000000);
    assert.deepEqual(program(c64, [READ]), [' 62 FILE NOT FOUND 0  0  64']);
    assert.deepEqual(program(c64, [READ]), [OK]);
    assert.deepEqual(
      direct(c64, 'LOAD"SAMPLE,S",8', LIMIT),
      ['SEARCHING FOR SAMPLE,S', '?FILE NOT FOUND  ERROR'],
    );
    assert.deepEqual(program(c64, [READ]), [' 64 FILE TYPE MISMATCH 0  0  64']);
    assert.deepEqual(direct(c64, 'LOAD"MENU",8', LIMIT), ['SEARCHING FOR MENU', 'LOADING']);
    assert.deepEqual(program(c64, [READ]), [OK]);
    released(c64);

    const empty = booted({ ntsc, drive: true });
    assert.deepEqual(direct(empty, 'LOAD"MENU",8', LIMIT), ['SEARCHING FOR MENU', '?FILE NOT FOUND  ERROR']);
    assert.deepEqual(program(empty, [READ]), [' 74 DRIVE NOT READY 18  1  64']);
    assert.deepEqual(direct(empty, 'LOAD"$",8', LIMIT), ['SEARCHING FOR $', '?FILE NOT FOUND  ERROR']);
    assert.deepEqual(program(empty, [READ]), [' 74 DRIVE NOT READY 18  0  64']);
    assert.deepEqual(
      program(empty, ['10 OPEN 15,8,15,"I":INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S']),
      [' 74 DRIVE NOT READY 18  0  64'],
    );
  });

  test(`${name}: own disk, GET#`, () => {
    const c64 = make(own);
    for (const [file, length] of [['ONE,P,R', 3], ['EXACT', 254], ['OVER', 255], ['TWO BLOCKS,S', 400]]) {
      assert.deepEqual(program(c64, count(file), LIMIT), [` ${length}  ${sum(length)}  64`], file);
    }
    assert.deepEqual(program(c64, [READ]), [OK]);
    assert.deepEqual(
      program(c64, [
        '10 OPEN 2,8,2,"ONE":OPEN 3,8,3,"$"',
        '20 GET#3,A$:GET#2,B$:GET#3,C$:PRINT ASC(A$);ASC(B$+CHR$(0));ASC(C$);ST',
        '30 CLOSE 3:CLOSE 2:OPEN 3,8,3:GET#3,A$:PRINT ASC(A$);ST:CLOSE 3',
      ], LIMIT),
      [' 1  0  4  0', ' 13  66'],
    );
    assert.deepEqual(program(c64, [READ]), [OK]);
    released(c64);
  });

  test(`${name}: three channels and the LED`, () => {
    const c64 = make();
    const status = '20 OPEN 15,8,15:INPUT#15,A,B$:CLOSE 15:PRINT A;B$';
    assert.deepEqual(
      program(c64, ['10 OPEN 2,8,2,"MENU":OPEN 3,8,3,"SAMP*":OPEN 4,8,4,"$"', status], LIMIT),
      [' 0 OK'],
    );
    for (let i = 0; i < 100; i += 1) {
      c64.run(10000);
      assert.equal(c64.drive.led, true);
    }
    const cases = [
      ['10 OPEN 5,8,5,"MENU"', ' 70 NO CHANNEL'],
      ['10 OPEN 6,8,2,"SAMPLE"', ' 0 OK'],
      ['10 OPEN 7,8,7,"MENU"', ' 70 NO CHANNEL'],
      ['10 OPEN 7,8,3:CLOSE 7:OPEN 7,8,7,"MENU"', ' 0 OK'],
      ['10 OPEN 8,8,15,"UI":CLOSE 8:OPEN 8,8,8,"MENU"', ' 0 OK'],
    ];
    for (const [line, row] of cases) {
      assert.deepEqual(program(c64, [line, status], LIMIT), [row], line);
    }
    assert.deepEqual(program(c64, ['10 OPEN 8,8,8:CLOSE 8']), []);
    c64.run(10000);
    assert.equal(c64.drive.led, false);
    released(c64);
  });

  // The KERNAL's CLOSE lets ATN go after the close's byte and pulls it again for UNLISTEN, which drops the command I
  // that PRINT# left pending. The drive keeps each close, so every OPEN that follows finds a channel free.
  test(`${name}: a CLOSE while the command I is pending`, () => {
    for (const [closes, opens] of [
      ['CLOSE 2', 'OPEN 5,8,5,"MENU"'],
      ['CLOSE 2:CLOSE 3', 'OPEN 5,8,5,"MENU":OPEN 6,8,6,"MENU"'],
    ]) {
      const c64 = make();
      const lines = [
        '10 OPEN 2,8,2,"MENU":OPEN 3,8,3,"MENU":OPEN 4,8,4,"MENU"',
        `20 OPEN 15,8,15:PRINT#15,"I":${closes}`,
        `30 ${opens}:INPUT#15,A,B$:PRINT A;B$`,
      ];
      assert.deepEqual(program(c64, lines, LIMIT), [' 0 OK']);
      released(c64);
    }
  });

  // BASIC's CLOSE comes while the open that OPEN left is pending, and the UNLISTEN behind the close's byte drops the
  // open. The drive keeps the close with the open, so each of the three OPENs that follow finds a channel free.
  test(`${name}: a CLOSE while its OPEN is pending`, () => {
    const c64 = make();
    const lines = [
      '10 OPEN 2,8,2,"MENU":CLOSE 2',
      '20 OPEN 3,8,3,"MENU":OPEN 4,8,4,"MENU":OPEN 5,8,5,"MENU"',
      '30 OPEN 15,8,15:INPUT#15,A,B$:PRINT A;B$',
    ];
    assert.deepEqual(program(c64, lines, LIMIT), [' 0 OK']);
    released(c64);
  });

  test(`${name}: nothing is written`, () => {
    const c64 = make();
    const protect = ' 26 WRITE PROTECT ON 0  0  64';
    for (const line of [
      '10 OPEN 2,8,2,"X,S,W":CLOSE 2',
      '10 OPEN 2,8,2,"MENU,P,A":CLOSE 2',
      '10 OPEN 2,8,1,"MENU":CLOSE 2',
      '10 OPEN 2,8,2,"MENU":PRINT#2,"X":CLOSE 2',
    ]) {
      assert.deepEqual(program(c64, [line]), [], line);
      assert.deepEqual(program(c64, [READ]), [protect], line);
    }
    assert.deepEqual(direct(c64, 'SAVE"X",8', LIMIT), ['SAVING X']);
    assert.deepEqual(program(c64, [READ]), [protect]);
    released(c64);
  });

  test(`${name}: N:name clears the disk, sent with PRINT# as the first command or with OPEN`, () => {
    const c64 = make(own);
    assert.deepEqual(program(c64, sent('N:NEW DISK'), LIMIT), [OK]);
    assert.deepEqual(d64FromDisk(c64.drive.disk), cleared(own, 'NEW DISK'));
    assert.deepEqual(listing(c64), ['0 "NEW DISK        " 64 2A', '664 BLOCKS FREE.']);
    assert.deepEqual(program(c64, ['10 OPEN 15,8,15,"NEW0: SIXTEEN  LETTERS ,":CLOSE 15'], LIMIT), []);
    assert.deepEqual(program(c64, [READ], LIMIT), [OK]);
    assert.deepEqual(d64FromDisk(c64.drive.disk), cleared(own, 'SIXTEEN  LETTERS'));
    released(c64);
  });

  test(`${name}: N:name frees every channel`, () => {
    const c64 = make();
    const lines = [
      '10 OPEN 2,8,2,"MENU":OPEN 3,8,3,"MENU":OPEN 4,8,4,"MENU"',
      '20 OPEN 15,8,15:PRINT#15,"N:EMPTY":INPUT#15,A,B$:PRINT A;B$',
      '30 GET#2,A$:PRINT ST:OPEN 5,8,5,"$":OPEN 6,8,6,"$":OPEN 7,8,7,"$"',
      '40 INPUT#15,A,B$:PRINT A;B$',
    ];
    assert.deepEqual(program(c64, lines, LIMIT), [' 0 OK', ' 66', ' 0 OK']);
    released(c64);
  });

  test(`${name}: N:name that fails gives the error and writes no more`, () => {
    for (const [error, sector, prepare] of FAILS) {
      const c64 = make(own);
      const { drive } = c64;
      prepare(drive);
      const before = structuredClone(drive.disk);
      assert.deepEqual(program(c64, sent('N:NEW DISK'), LIMIT), [` ${error} 18  ${sector}  64`]);
      released(c64);
      if (error.startsWith('25')) {
        // Without the damage the last try's sector is whole. A directory that fails leaves the BAM as it was.
        drive.disk[RING][sector * PLACE + DAMAGED] ^= 0x01;
        const holds = cleared(own, 'NEW DISK');
        if (sector === 1) holds.set(own.subarray(BAM, DIRECTORY), BAM);
        assert.deepEqual(d64FromDisk(drive.disk), holds, `${error} on sector ${sector}`);
      } else {
        assert.deepEqual(drive.disk, before, error);
      }
    }
  });

  // Error 73 is the 1541 User's Guide's, page 56, for a write to a disk "formatted in a non-compatible format", which
  // it has the drive read. The byte's values are those of D64.TXT, "BAM layout"
  // (https://ist.uwaterloo.ca/~schepers/formats/D64.TXT).
  test(`${name}: N:name on a disk of another format gives error 73 and writes nothing`, () => {
    for (const byte of [0x01, 0x40, 0x42, 0xc1]) {
      const c64 = make(withFormat(byte));
      const before = structuredClone(c64.drive.disk);
      assert.deepEqual(program(c64, sent('N:NEW DISK'), LIMIT), [' 73 NCODE DOS V1 1541 0  0  64'], `${byte}`);
      assert.deepEqual(program(c64, [READ], LIMIT), [OK]);
      assert.deepEqual(c64.drive.disk, before, `${byte}`);
      assert.deepEqual(listing(c64), OWN_LIST);
      released(c64);
    }
  });

  test(`${name}: N:name clears a disk whose format byte is 0`, () => {
    const c64 = make(withFormat(0));
    assert.deepEqual(program(c64, sent('N:NEW DISK'), LIMIT), [OK]);
    assert.deepEqual(d64FromDisk(c64.drive.disk), cleared(own, 'NEW DISK'));
    released(c64);
  });

  test(`${name}: the LED blinks for the 73 of a refused disk and stays off for the 73 of a reset`, () => {
    const c64 = make(withFormat(0x42));
    const stays = (at) => {
      for (let i = 0; i < 100; i += 1) {
        c64.run(10000);
        assert.equal(c64.drive.led, false, at);
      }
    };
    stays('after a reset');
    assert.deepEqual(program(c64, ['10 OPEN 15,8,15,"N:NEW DISK":CLOSE 15'], LIMIT), []);
    for (let i = 0; i < 3; i += 1) {
      c64.runUntil(() => c64.drive.led, 4000000);
      c64.runUntil(() => !c64.drive.led, 4000000);
    }
    assert.deepEqual(program(c64, ['10 OPEN 15,8,15,"UI":CLOSE 15'], LIMIT), []);
    stays('after UI');
    assert.deepEqual(program(c64, [READ], LIMIT), [' 73 NCODE DOS V1 1541 0  0  64']);
    released(c64);
  });

  // The KERNAL's TALK for a device that isn't there pulls ATN across the command, which the drive drops and goes on
  // with at the step it left: at moments spread over the whole command, and at some counted from the head's first and
  // second write. `begun` holds the sectors of track 18 that the head began to write, in that order.
  test(`${name}: ATN pulled anywhere in N:name leaves the same disk`, () => {
    const c64 = kernalReady({ ntsc, drive: true, disk: own });
    const { bus } = c64.c64;
    const { drive } = c64;
    const [pending, status] = ['pending', 'status'].map(dosLabel);
    let [begun, low, most] = [[], null, 0];
    onWrites(drive, { begins: () => begun.push(Math.floor((drive.position % drive.disk[RING].length) / PLACE)) });
    const step = drive.step;
    drive.step = () => {
      step();
      if (!bus.c64Atn || drive.atna) low = null;
      else most = Math.max(most, drive.cycles - (low ??= drive.cycles));
    };
    // Sends N:NEW DISK, for a disk that holds files again.
    const send = () => {
      drive.disk = diskFromD64(own);
      begun = [];
      drive.ram[status] = 1;
      c64.call(0xffb1, { a: 8 });
      c64.call(0xff93, { a: 0x6f });
      for (const letter of 'N:NEW DISK') c64.call(0xffa8, { a: letter.charCodeAt(0) });
      c64.call(0xffae);
      assert.notEqual(drive.ram[pending], 0, 'the command is pending');
    };
    const ends = () => {
      const start = c64.c64.cycles;
      while (drive.ram[pending] !== 0) {
        assert.ok(c64.c64.cycles - start < LIMIT, 'the command ends');
        c64.idle(1000);
      }
      assert.equal(drive.ram[status], 0);
      return c64.c64.cycles - start;
    };
    send();
    ends();
    assert.deepEqual(d64FromDisk(drive.disk), cleared(own, 'NEW DISK'));
    const whole = drive.disk;
    send();
    const cycles = ends();
    const moments = [];
    for (let at = 0; at < cycles; at += 99991) moments.push([0, at]);
    for (const write of [1, 2]) for (const at of [0, 5000, 9000, 60000]) moments.push([write, at]);
    const waits = [];
    for (const [write, at] of moments) {
      send();
      while (begun.length < write) c64.idle(100);
      c64.idle(at);
      most = 0;
      c64.call(0xffb4, { a: 9 });
      c64.call(0xffab);
      waits.push(most);
      ends();
      assert.deepEqual(drive.disk, whole, `ATN ${at} cycles after ${write} writes began`);
      // One ATN has at most one write made again, and never the directory's once the BAM's has begun.
      const may = write === 2 ? ['100'] : ['10', '110', '100'];
      assert.ok(may.includes(begun.join('')), `sectors ${begun} written, ATN ${at} cycles after ${write} writes began`);
    }
    assert.ok(Math.max(...waits) > 5000 && Math.max(...waits) < WAITS, `ATN waited ${waits} cycles`);
    released(c64);
  });

  test(`${name}: names`, () => {
    const c64 = make();
    for (const text of ['0:', ',S', ':']) {
      assert.deepEqual(program(c64, [`10 OPEN 2,8,2,"${text}":CLOSE 2`]), [], text);
      assert.deepEqual(program(c64, [READ]), [' 34 SYNTAX ERROR 0  0  64'], text);
    }
    assert.deepEqual(program(c64, ['10 FOR I=1 TO 59:N$=N$+"A":NEXT:OPEN 2,8,2,N$:CLOSE 2']), []);
    assert.deepEqual(program(c64, [READ]), [' 32 SYNTAX ERROR 0  0  64']);
  });
}
