// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's DOS (docs/designs/own-roms/dos1541.md, sections "The ROM's Start", "The command channel" and "The
// Main Loop") on the test machine: its reset, the command channel, the status text and the LED, with the KERNAL and
// BASIC on the other end of the bus.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { booted, designFigures, direct, label, program, undisturbed } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { romTest as test } from './test-needs.mjs';

const STOP_KEY = 63;
const LIMIT = 100000000;

const disk = sampleDisk();

const READ = '10 OPEN 15,8,15:INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S';
const VERSION = ' 73 NCODE DOS V1 1541 0  0  64';
const OK = ' 0 OK 0  0  64';
const PROTECT = ' 26 WRITE PROTECT ON 0  0  64';
const SYNTAX = ' 31 SYNTAX ERROR 0  0  64';
const FORM = ' 30 SYNTAX ERROR 0  0  64';
const LONG = ' 32 SYNTAX ERROR 0  0  64';

const sent = (text) => `10 OPEN 15,8,15,"${text}":INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S`;
const REPORT = 'INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S';
const WITH_OPEN = [`20 OPEN 15,8,15,N$:${REPORT}`];
const WITH_PRINT = [`20 OPEN 15,8,15:PRINT#15,N$:${REPORT}`];
const OPEN_FILE = ['20 OPEN 2,8,2,N$:CLOSE 2', `30 OPEN 15,8,15:${REPORT}`];

// A program that sends `count` characters with the lines `sends`: `letter`, over and over, then `end`.
const long = (sends, count, letter, end = '') => [
  `10 FOR I=1 TO ${count - end.length}:N$=N$+"${letter}":NEXT:N$=N$+"${end}"`,
  ...sends,
];

// Forms of N and the number of the status each gives.
const FORMS = [
  ['N', 34], ['NEW', 34], ['N0', 34], ['N,01', 34],
  ['N:', 34], ['N0:', 34], ['N:  ', 34], ['N:,01', 34], ['N: ,1', 34], ['N:0:', 34],
  ['N:SEVENTEEN LETTERS', 30], ['N:SEVENTEEN LETTERS,01', 30], ['N:0:SEVENTEEN LETTERS:X,01', 30],
  ['N:X,1', 30], ['NEW0:X,1', 30],
  ['N:X', 26], ['N:X,', 26], ['N:X,01', 26], ['N0:X,01', 26], ['NEW:X,01', 26], ['NEW0:X,01', 26], ['N,1:X', 26],
  ['N:SIXTEEN  LETTERS,01', 26], ['N: SIXTEEN  LETTERS ,01', 26], ['N:SEVENTEEN LETTERS:X:Y,01', 26],
  ['N:*?,01', 26], ['N:X, 1', 26], ['N:X,:1', 26], ['N:X,012', 26], ['N:X,,,', 26],
];

function released(c64) {
  const { bus } = c64.c64;
  assert.deepEqual(
    [bus.c64Atn, bus.c64Clk, bus.c64Data, bus.driveClk, bus.driveData],
    [false, false, false, false, false],
  );
}

test('dos1541.rom is 16384 bytes and begins $97 $AA $AA', () => {
  const rom = readFileSync(new URL('../artifacts/roms/dos1541.rom', import.meta.url));
  assert.equal(rom.length, 16384);
  assert.deepEqual([...rom.subarray(0, 3)], [0x97, 0xaa, 0xaa]);
});

for (const [name, ntsc] of [['PAL', false], ['NTSC', true]]) {
  const make = () => booted({ ntsc, drive: true, disk });

  test(`${name}: reset leaves the status 73, and reading it makes it 0`, () => {
    const c64 = make();
    assert.deepEqual(program(c64, [READ]), [VERSION]);
    assert.deepEqual(program(c64, [READ]), [OK]);
    assert.equal(c64.drive.led, false);
    assert.equal(c64.drive.motor, false);
    released(c64);
  });

  test(`${name}: a file left open reads the status again after its last byte`, () => {
    const c64 = make();
    const rows = program(c64, [
      '10 OPEN 15,8,15:INPUT#15,A,B$,C,D:S=ST:INPUT#15,E,F$,G,H:T=ST:CLOSE 15',
      '20 PRINT A;B$;C;D;S:PRINT E;F$;G;H;T',
    ], 20000000);
    assert.deepEqual(rows, [VERSION, OK]);
    released(c64);
  });

  test(`${name}: a file left open reads the status after a VERIFY that found a difference`, () => {
    const c64 = make();
    const lines = ['10 OPEN 15,8,15:VERIFY"SAMPLE",8', '20 INPUT#15,A,B$,C,D:S=ST:CLOSE 15:PRINT A;B$;C;D;S'];
    assert.deepEqual(program(c64, lines, 20000000), ['?VERIFY  ERROR IN 10']);
    assert.deepEqual(direct(c64, 'GOTO 20', 20000000), [OK]);
    released(c64);
  });

  test(`${name}: commands sent with OPEN`, () => {
    const c64 = make();
    const cases = [
      ['N:X,01', PROTECT], ['S:X', PROTECT], ['R:A=B', PROTECT], ['C:A=B', PROTECT], ['V0', PROTECT],
      ['Q', SYNTAX], ['S', SYNTAX], ['V', SYNTAX], ['U', SYNTAX], ['UX', SYNTAX],
      ['I', OK], ['I0', OK],
      ['UI', VERSION], ['UJ', VERSION], ['U:', VERSION],
    ];
    for (const [text, row] of cases) {
      assert.deepEqual(program(c64, [sent(text)]), [row], text);
    }
    released(c64);
  });

  test(`${name}: commands sent with PRINT#`, () => {
    const c64 = make();
    const line = (text) => `10 OPEN 15,8,15:PRINT#15,"${text}":INPUT#15,A,B$:PRINT A;B$:CLOSE 15`;
    assert.deepEqual(program(c64, [line('N:X,01')]), [' 26 WRITE PROTECT ON']);
    assert.deepEqual(program(c64, [line('I')]), [' 0 OK']);
  });

  test(`${name}: the form of N, sent with OPEN and with PRINT#`, () => {
    const c64 = make();
    const rows = program(c64, [
      '10 PRINT"SENT";:OPEN 15,8,15',
      '20 READ N$:IF N$="END" THEN CLOSE 15:END',
      '30 PRINT#15,N$:INPUT#15,A:CLOSE 15',
      '40 OPEN 15,8,15,N$:INPUT#15,B:PRINT A;B;:GOTO 20',
      ...FORMS.map(([text], i) => `${100 + i} DATA "${text}"`),
      '999 DATA END',
    ], LIMIT);
    const numbers = rows.join(' ').match(/\d+/g).map(Number);
    assert.equal(numbers.length, 2 * FORMS.length);
    assert.deepEqual(
      FORMS.map(([text], i) => [text, numbers[2 * i], numbers[2 * i + 1]]),
      FORMS.map(([text, number]) => [text, number, number]),
    );
    released(c64);
  });

  test(`${name}: a command of 58 characters runs and one of 59 is error 32`, () => {
    const c64 = make();
    for (const sends of [WITH_OPEN, WITH_PRINT]) {
      assert.deepEqual(program(c64, long(sends, 58, 'I')), [OK], sends[0]);
      assert.deepEqual(program(c64, long(sends, 58, 'A')), [SYNTAX], sends[0]);
      assert.deepEqual(program(c64, long(sends, 58, 'N', ':X,01')), [PROTECT], sends[0]);
      assert.deepEqual(program(c64, long(sends, 58, 'N', ':X,1')), [FORM], sends[0]);
      for (const count of [59, 60, 61, 255]) {
        assert.deepEqual(program(c64, long(sends, count, 'I')), [LONG], `${count} characters, ${sends[0]}`);
      }
    }
    released(c64);
  });

  test(`${name}: one $0D at a command's end is no part of it`, () => {
    const c64 = make();
    const cases = [
      // A command of no characters does nothing: the status stays.
      ['PRINT#15', VERSION], ['PRINT#15', OK],
      // S alone is error 31 and S with one character more is error 26.
      ['PRINT#15,"S"', SYNTAX], ['PRINT#15,"S";', SYNTAX],
      ['PRINT#15,"S"CHR$(13)', PROTECT], ['PRINT#15,"S"CHR$(13);', SYNTAX],
    ];
    for (const [line, row] of cases) {
      assert.deepEqual(program(c64, [`10 OPEN 15,8,15:${line}`, `20 ${REPORT}`]), [row], line);
    }
    released(c64);
  });

  test(`${name}: an open's name of 58 characters is taken and one of 59 is error 32`, () => {
    const c64 = make();
    for (const [count, row] of [[58, OK], [59, LONG], [60, LONG], [255, LONG]]) {
      assert.deepEqual(program(c64, long(OPEN_FILE, count, '0', ':MENU'), LIMIT), [row], `${count} characters`);
    }
    released(c64);
  });

  test(`${name}: the status comes a byte at a time, each in a talk of its own`, () => {
    const c64 = make();
    program(c64, [READ]);
    const rows = program(c64, [
      '10 OPEN 15,8,15',
      '20 GET#15,A$:S=ST:PRINT A$;:IF S=0 THEN 20',
      '30 PRINT S',
      '40 CLOSE 15',
    ]);
    assert.deepEqual(rows, ['00, OK,00,00', ' 64']);
  });

  test(`${name}: the shortest time from ACPTR's accept to ATN is the one the designs give`, () => {
    const routines = [['UNTLK', 0xffab, 0], ['UNLSN', 0xffae, 0], ['TALK', 0xffb4, 8], ['LISTEN', 0xffb1, 8]];
    const gaps = routines.map(([routine, address, device]) => {
      const c64 = make();
      const cpu = c64.c64;
      const { bus } = cpu;
      c64.call(0xffb4, { a: 8 });
      c64.call(0xff96, { a: 0x6f });
      undisturbed(c64);
      let accepted = 0;
      let pulled = 0;
      let data = bus.c64Data;
      let atn = bus.c64Atn;
      const step = cpu.step.bind(cpu);
      cpu.step = () => {
        const added = step();
        if (bus.c64Data && !data) accepted = cpu.cycles;
        if (bus.c64Atn && !atn) pulled = cpu.cycles;
        data = bus.c64Data;
        atn = bus.c64Atn;
        return added;
      };
      assert.equal(c64.call(0xffa5).a, 0x37, `${routine}: ACPTR takes the first byte of the status`);
      const pulledData = accepted;
      pulled = 0;
      c64.call(address, { a: device });
      assert.ok(pulled > pulledData, `${routine} pulls ATN`);
      return pulled - pulledData;
    });
    const least = Math.min(...gaps);
    for (const [file, pattern] of [
      ['iec.md', /(\d+) cycles or more after (?:one|the accept)\b/g],
      ['dos1541.md', /pull ATN (\d+) cycles or more after `ACPTR` pulls DATA/g],
    ]) {
      for (const figure of designFigures(file, pattern)) {
        assert.equal(least, figure, `the KERNAL's cycles, then ${file}'s: UNTLK, UNLSN, TALK and LISTEN take ${gaps}`);
      }
    }
  });

  test(`${name}: RESTORE with the STOP key down: the shortest time from the accept to ATN is dos1541.md's`, () => {
    const status = '73,NCODE DOS V1 1541,00,00';
    const warm = label('basic_warm');
    let least = Infinity;
    // What CLRCHN sends for the output device in $9A and the input device in $99.
    for (const [sends, output, input] of [['UNTLK', 3, 8], ['UNLSN', 8, 0], ['nothing', 3, 0]]) {
      const c64 = make();
      const { bus, cpu, keys, ram } = c64.c64;
      // jsr $FFA5; jmp $C003
      ram.set([0x20, 0xa5, 0xff, 0x4c, 0x03, 0xc0], 0xc000);
      keys.add(STOP_KEY);
      let taken = '';
      // One byte of the status for each number of instructions between the accept and the NMI.
      for (let after = 0; after < status.length; after += 1) {
        c64.call(0xffb4, { a: 8 });
        c64.call(0xff96, { a: 0x6f });
        undisturbed(c64);
        ram[0x9a] = output;
        ram[0x99] = input;
        cpu.pc = 0xc000;
        c64.runUntil(() => !bus.c64Data, 10000);
        c64.runUntil(() => bus.c64Data, 10000);
        const accepted = c64.c64.cycles;
        taken += String.fromCharCode(ram[0xa4]);
        for (let i = 0; i < after; i += 1) c64.step();
        c64.restoreKey();
        let gap = null;
        c64.runUntil(() => {
          if (gap === null && bus.c64Atn) gap = c64.c64.cycles - accepted;
          return cpu.pc === warm;
        }, 200000);
        const at = `CLRCHN sends ${sends}, RESTORE ${after} instructions after the accept`;
        if (sends === 'nothing') assert.equal(gap, null, `${at}: ATN stays high`);
        else assert.notEqual(gap, null, `${at}: ATN is pulled`);
        if (gap !== null) least = Math.min(least, gap);
      }
      assert.equal(taken, status, `CLRCHN sends ${sends}: the drive sends each byte once`);
    }
    for (const figure of designFigures('dos1541.md', /serial device: (\d+) cycles or more after `ACPTR` pulls DATA/g)) {
      assert.equal(least, figure, "the KERNAL's cycles, then dos1541.md's");
    }
  });

  test(`${name}: RESTORE with the STOP key up while ACPTR reads a byte: the byte comes or a read time-out`, () => {
    const c64 = make();
    const { bus, cpu, ram } = c64.c64;
    // jsr $FFA5; jmp $C003
    ram.set([0x20, 0xa5, 0xff, 0x4c, 0x03, 0xc0], 0xc000);
    // What the drive sends: the status after its reset, then, each time that has been read, the status 0.
    const sends = `73,NCODE DOS V1 1541,00,00\r${'00, OK,00,00\r'.repeat(40)}`;
    let taken = '';
    let lost = 0;
    // One byte, in a talk of its own, for each number of instructions between "ready for data" and the NMI.
    for (let after = 0; after < 480; after += 1) {
      c64.call(0xffb4, { a: 8 });
      c64.call(0xff96, { a: 0x6f });
      cpu.pc = 0xc000;
      c64.runUntil(() => !bus.c64Data, 10000);
      for (let i = 0; i < after; i += 1) c64.step();
      c64.restoreKey();
      const pressed = c64.c64.cycles;
      c64.step();
      while (cpu.pc !== 0xc003 && c64.c64.cycles - pressed < 12000) c64.step();
      const at = `RESTORE ${after} instructions after ACPTR is ready for data`;
      assert.ok(cpu.pc === 0xc003, `${at}: ACPTR does not return within 12000 cycles`);
      const lines = [bus.c64Atn, bus.c64Clk, bus.c64Data, bus.driveClk, bus.driveData];
      if (ram[0x90] & 0x02) {
        lost += 1;
        assert.deepEqual([cpu.a, ram[0x90]], [13, 0x42], `${at}: A and the status after the time-out`);
        assert.deepEqual(lines, [false, false, false, false, false], `${at}: the bus after the time-out`);
      } else {
        taken += String.fromCharCode(cpu.a);
        assert.equal(ram[0x90] & 0xbf, 0, `${at}: the status after the byte`);
      }
      c64.call(0xffab);
    }
    assert.ok(lost > 0 && taken.length > 0, `${lost} bytes ended in a read time-out and ${taken.length} came`);
    assert.equal(taken, sends.slice(0, taken.length), 'the drive sends each byte once, and again one that was lost');
  });

  test(`${name}: the LED blinks while the status is an error and goes off when it is read`, () => {
    const c64 = make();
    assert.deepEqual(program(c64, ['10 OPEN 15,8,15,"Q":CLOSE 15']), []);
    c64.runUntil(() => c64.drive.led, 2000000);
    c64.runUntil(() => !c64.drive.led, 2000000);
    c64.runUntil(() => c64.drive.led, 2000000);
    assert.deepEqual(program(c64, [READ]), [SYNTAX]);
    c64.runUntil(() => !c64.drive.led, 2000000);
    for (let i = 0; i < 100; i++) {
      c64.run(10000);
      assert.equal(c64.drive.led, false);
    }
  });

  test(`${name}: another device number is not the drive`, () => {
    const c64 = make();
    assert.deepEqual(program(c64, ['10 OPEN 15,9,15:INPUT#15,A']), ['?DEVICE NOT PRESENT  ERROR IN 10']);
    assert.deepEqual(direct(c64, 'CLOSE 15'), []);
    assert.deepEqual(direct(c64, 'OPEN 1,9,1,"X"'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'PRINT ST'), ['-128']);
    assert.deepEqual(direct(c64, 'CLOSE 1'), []);
    assert.deepEqual(direct(c64, 'OPEN 2,9'), []);
    assert.deepEqual(direct(c64, 'PRINT#2,"A"'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'CMD 2'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'CLOSE 2'), []);
    assert.deepEqual(direct(c64, 'SAVE"X",9'), ['SAVING X', '?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'LOAD"X",9'), ['SEARCHING FOR X', '?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(program(c64, [READ]), [VERSION]);
    released(c64);
  });

  test(`${name}: after commands for another device the drive lets go of DATA within 100 cycles of ATN high`, () => {
    const c64 = make();
    const { bus } = c64.c64;
    const took = [];
    const step = c64.step.bind(c64);
    let atn = false;
    let mark = null;
    c64.step = () => {
      step();
      if (atn && !bus.c64Atn && bus.driveData) mark = c64.c64.cycles;
      if (mark !== null && !bus.driveData) {
        took.push(c64.c64.cycles - mark);
        mark = null;
      }
      atn = bus.c64Atn;
    };
    assert.deepEqual(direct(c64, 'OPEN 2,9:PRINT#2,"A"'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.equal(took.length, 1);
    assert.ok(took[0] < 100, `${took[0]} cycles`);
  });
}
