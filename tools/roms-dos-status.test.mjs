// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the drive's DOS (docs/designs/own-roms/dos1541.md, sections "The ROM's Start", "The command channel" and "The
// Main Loop") on the test machine: its reset, the command channel, the status text and the LED, with the KERNAL and
// BASIC on the other end of the bus.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertCounted } from './annex-figures.mjs';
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

// Forms of N and what each gives on a protected disk, which stays as it is: the number of a fault in the form; 26 on
// track 18, sector 1 for a clearing, which finds the disk protected at its first write; and 26 on no sector for a
// format, which looks before it writes a track.
const CLEARS = [26, 18, 1];
const FORMATS = 26;
const FORMS = [
  ['N', 34], ['NEW', 34], ['N0', 34], ['N,01', 34],
  ['N:', 34], ['N0:', 34], ['N:  ', 34], ['N:,01', 34], ['N: ,1', 34], ['N:0:', 34],
  ['N:SEVENTEEN LETTERS', 30], ['N:SEVENTEEN LETTERS,01', 30], ['N:0:SEVENTEEN LETTERS:X,01', 30],
  ['N:X,1', 30], ['NEW0:X,1', 30],
  ['N:X', CLEARS], ['N:X,', CLEARS], ['N,1:X', CLEARS],
  ['N:X,01', FORMATS], ['N0:X,01', FORMATS], ['NEW:X,01', FORMATS], ['NEW0:X,01', FORMATS],
  ['N:SIXTEEN  LETTERS,01', FORMATS], ['N: SIXTEEN  LETTERS ,01', FORMATS],
  ['N:SEVENTEEN LETTERS:X:Y,01', FORMATS], ['N:*?,01', FORMATS], ['N:X, 1', FORMATS], ['N:X,:1', FORMATS],
  ['N:X,012', FORMATS], ['N:X,,,', FORMATS],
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
  // With the disk protected, an N of the right form ends in error 26 instead of a format.
  const makeProtected = () => {
    const c64 = make();
    c64.drive.writeProtected = true;
    return c64;
  };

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
    const c64 = makeProtected();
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
    const c64 = makeProtected();
    const line = (text) => `10 OPEN 15,8,15:PRINT#15,"${text}":INPUT#15,A,B$:PRINT A;B$:CLOSE 15`;
    assert.deepEqual(program(c64, [line('N:X,01')]), [' 26 WRITE PROTECT ON']);
    assert.deepEqual(program(c64, [line('I')]), [' 0 OK']);
  });

  test(`${name}: the form of N, sent with OPEN and with PRINT#`, () => {
    const c64 = makeProtected();
    const rows = program(c64, [
      '10 PRINT"SENT";:OPEN 15,8,15',
      '20 READ N$:IF N$="END" THEN CLOSE 15:END',
      '30 PRINT#15,N$:INPUT#15,A,B$,C,D:CLOSE 15:PRINT A;C;D;',
      '40 OPEN 15,8,15,N$:INPUT#15,A,B$,C,D:PRINT A;C;D;:GOTO 20',
      ...FORMS.map(([text], i) => `${100 + i} DATA "${text}"`),
      '999 DATA END',
    ], LIMIT);
    // A number can begin at the end of a row and go on in the next.
    const numbers = rows.map((row) => row.padEnd(40)).join('').match(/\d+/g).map(Number);
    assert.equal(numbers.length, 6 * FORMS.length);
    assert.deepEqual(
      FORMS.map(([text], i) => [text, ...numbers.slice(6 * i, 6 * i + 6)]),
      FORMS.map(([text, status]) => {
        const three = Array.isArray(status) ? status : [status, 0, 0];
        return [text, ...three, ...three];
      }),
    );
    released(c64);
  });

  test(`${name}: a command of 58 characters runs and one of 59 is error 32`, () => {
    const c64 = makeProtected();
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

// The cycle figures dos1541.md and iec.md give for the KERNAL beside the drive, counted here and held to the annexes
// by assertCounted. watch calls see(cycles) after each instruction of the C64, with its CPU's cycles: a stop of the
// screen isn't among them.
function watch({ c64 }, see) {
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    see(c64.cpu.cycles);
    return added;
  };
}

for (const [name, ntsc] of [['PAL', false], ['NTSC', true]]) {
  // A machine whose drive has been told to send its status.
  const talking = (c64 = booted({ ntsc, drive: true, disk })) => {
    c64.call(0xffb4, { a: 8 });
    c64.call(0xff96, { a: 0x6f });
    return c64;
  };

  test(`counted cycles, ${name}: from ACPTR's accept to the ATN of the next call`, () => {
    const took = [[0xffab, 0], [0xffae, 0], [0xffb4, 8], [0xffb1, 8]].map(([address, device]) => {
      const c64 = talking();
      const { bus } = c64.c64;
      let accepted = null;
      let pulled = null;
      let data = true;
      watch(c64, (cycles) => {
        if (bus.c64Data && !data) accepted ??= cycles;
        if (bus.c64Atn && accepted !== null) pulled ??= cycles;
        data = bus.c64Data;
      });
      c64.call(0xffa5);
      c64.call(address, { a: device });
      const at = `the call of $${address.toString(16).toUpperCase()}`;
      assert.notEqual(accepted, null, `${at}: ACPTR pulls DATA to accept the byte before it`);
      assert.notEqual(pulled, null, `${at}: the KERNAL pulls ATN after the accept`);
      return pulled - accepted;
    });
    const least = [Math.min(...took)];
    assertCounted(
      ['dos1541.md', '# for `UNTLK`, # for `UNLSN`, # for `TALK` and # for `LISTEN`', took],
      ['dos1541.md', '`LISTEN` pull ATN # cycles or more after `ACPTR` pulls DATA', least],
      ['iec.md', "or a command's ATN comes, # cycles or more after the accept", least],
    );
  });

  test(`counted cycles, ${name}: from ACPTR's accept to the ATN of RESTORE with the STOP key down`, () => {
    const warm = label('basic_warm');
    const took = [];
    // CLRCHN sends UNTALK for the input device in $99, and UNLISTEN for the output device in $9A.
    for (const [output, input] of [[3, 8], [8, 0]]) {
      const c64 = booted({ ntsc, drive: true, disk });
      const { bus, cpu, keys, ram } = c64.c64;
      // jsr $FFA5; jmp $C003
      ram.set([0x20, 0xa5, 0xff, 0x4c, 0x03, 0xc0], 0xc000);
      keys.add(STOP_KEY);
      for (let after = 0; after < 26; after += 1) {
        talking(c64);
        ram[0x9a] = output;
        ram[0x99] = input;
        cpu.pc = 0xc000;
        c64.runUntil(() => !bus.c64Data, 10000);
        c64.runUntil(() => bus.c64Data, 10000);
        const accepted = cpu.cycles;
        for (let i = 0; i < after; i += 1) c64.step();
        c64.restoreKey();
        c64.runUntil(() => bus.c64Atn, 200000);
        took.push(cpu.cycles - accepted);
        c64.runUntil(() => cpu.pc === warm, 200000);
      }
    }
    assert.deepEqual(took.filter((cycles) => cycles <= took[0]), [took[0]], 'the shortest is at the accept alone');
    assertCounted(['dos1541.md', 'to a serial device: # cycles or more after `ACPTR` pulls DATA', [took[0]]]);
  });

  test(`counted cycles, ${name}: RESTORE with the STOP key up, beside a bit the drive sends`, () => {
    const c64 = booted({ ntsc, drive: true, disk });
    const { cpu } = c64.c64;
    c64.idle(100);
    cpu.i = true;
    const { sp, cycles } = cpu;
    c64.restoreKey();
    c64.step();
    c64.runUntil(() => cpu.sp === sp, 10000);
    const handler = cpu.cycles - cycles;

    // The drive's CLK releases, each up to its next pull: the one before the byte, then one for each bit.
    const sends = talking();
    const { drive } = sends;
    const high = [];
    let released = null;
    const step = drive.step.bind(drive);
    drive.step = () => {
      const added = step();
      if (!drive.bus.driveClk) {
        released ??= drive.cycles;
      } else if (released !== null) {
        high.push(drive.cycles - released);
        released = null;
      }
      return added;
    };
    sends.call(0xffa5);
    assert.equal(high.length, 9, 'the releases of CLK for a byte');
    assertCounted(
      ['iec.md', "With the STOP key up the KERNAL's handler takes # cycles", [handler]],
      ['iec.md', "and the drive's ROM here holds CLK high for # cycles of a bit", [...new Set(high.slice(1))]],
    );
  });

  test(`counted cycles, ${name}: a CLOSE's gap between two ATNs, and the wait after ATN`, () => {
    const c64 = booted({ ntsc, drive: true, disk });
    const { bus, cpu } = c64.c64;
    const delay = label('iec_delay');
    // OPEN 15,8,15 and CLOSE 15, with CIA 1's interrupts off.
    c64.c64.write(0xdc0d, 0x7f);
    c64.call(0xffba, { a: 15, x: 8, y: 15 });
    c64.call(0xffbd);
    c64.call(0xffc0);
    let atn = false;
    let released = null;
    let gap = null;
    let wait = null;
    watch(c64, (cycles) => {
      if (atn && !bus.c64Atn) released = cycles;
      if (!atn && bus.c64Atn && released !== null) gap ??= cycles - released;
      atn = bus.c64Atn;
      // The first delay is LISTEN's, with ATN low. The jsr that led to it took 6 cycles.
      if (cpu.pc === delay) wait ??= { units: cpu.a, sp: cpu.sp, from: cycles - 6 };
      else if (wait && cpu.sp === wait.sp + 2) wait.took ??= cycles - wait.from;
    });
    c64.call(0xffc3, { a: 15 });
    assert.notEqual(gap, null, 'CLOSE releases ATN and pulls it again');
    assert.notEqual(wait, null, 'CLOSE calls iec_delay');
    assert.notEqual(wait.took, undefined, 'the first iec_delay of CLOSE returns');
    assertCounted(
      ['dos1541.md', 'pulls it again for UNLISTEN, # cycles later or more', [gap]],
      ['iec.md', "# cycles for Tat, a device's answer to ATN", [wait.took]],
      ['iec.md', 'the # are the wait of `iec_delay` that `iec_command` makes with #', [wait.took, wait.units]],
    );
  });

  test(`counted cycles, ${name}: the wait for a listener's accept`, () => {
    // With no drive on the bus DATA is high: each byte finds "ready for data", and nobody accepts it.
    const c64 = booted({ ntsc });
    const look = label('iec_send_taken');
    const looks = [];
    watch(c64, (cycles) => {
      if (c64.c64.cpu.pc === look) looks.push(cycles);
    });
    c64.call(0xffa8, { a: 1 });
    c64.call(0xffa8, { a: 2 });
    assert.ok(looks.length >= 2, 'the send of a byte comes to iec_send_taken twice or more');
    const apart = looks[1] - looks[0];
    const all = looks.length * apart;
    assertCounted(
      ['iec.md', "and # cycles or more for Tf, the listener's accept", [all]],
      ['iec.md', 'and the # the # looks of `iec_send_taken`, # cycles apart', [all, looks.length, apart]],
    );
  });
}
