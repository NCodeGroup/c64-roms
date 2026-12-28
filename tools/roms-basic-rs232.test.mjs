// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests what BASIC does for the RS-232 channel, device 2 (docs/designs/own-roms/basic.md, sections "Statements and
// Functions That Differ" and "I/O Statements"), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { booted, direct, label, program } from './c64sim/rig.mjs';
import { Rs232Peer } from './c64sim/rs232-peer.mjs';
import { romTest as test } from './test-needs.mjs';

for (const ntsc of [false, true]) {
  test(`ST is RSSTAT once and then 0 while $02A5 is not 0, and $90 after a bus call (${ntsc ? 'NTSC' : 'PAL'})`, () => {
    const c64 = booted({ ntsc });
    const { ram } = c64.c64;
    ram[0x90] = 0x40;
    ram[0x0297] = 0x08;
    ram[0x02a5] = 0x80;
    assert.deepEqual(direct(c64, 'PRINT ST;ST'), [' 8  0']);
    ram[0x0297] = 0x80;
    assert.deepEqual(direct(c64, 'PRINT ST'), ['-128']);
    // No device 8 is on the bus: LISTEN sets $02A5 to 0 and status bit 7, so ST is the bus's status and not RSSTAT.
    ram[0x0297] = 0x08;
    assert.deepEqual(direct(c64, 'OPEN 1,8,15,"I"'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'PRINT ST'), ['-128']);
    assert.deepEqual([ram[0x0297], ram[0x02a5]], [0x08, 0]);
  });
}

const MEMTOP = 0x0283;
const FRETOP = 0x33;
const MEMSIZ = 0x37;

// A machine whose IOPEN and ICLOSE, the vectors at $031A and $031C, are a program's own routines at $C000 and $C100:
// the first lowers the KERNAL's top of memory by 512 bytes and the second raises it by as much, as RS-232's OPEN and
// CLOSE do for its buffers: dec $0284 or inc $0284, twice, and then the bytes of `end`, by default clc; rts.
function hooked(ntsc, end = [0x18, 0x60]) {
  const c64 = booted({ ntsc });
  const { ram } = c64.c64;
  ram.set([0xce, 0x84, 0x02, 0xce, 0x84, 0x02, ...end], 0xc000);
  ram.set([0xee, 0x84, 0x02, 0xee, 0x84, 0x02, ...end], 0xc100);
  ram.set([0x00, 0xc0, 0x00, 0xc1], 0x031a);
  return c64;
}

const word = (ram, at) => ram[at] | (ram[at + 1] << 8);

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`OPEN on device 2 takes a lower MEMTOP and clears the variables; CLOSE takes a higher one (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    ram[0x98] = 1;
    assert.deepEqual(direct(c64, 'A=5:A$="X"+"Y":OPEN 2,2:PRINT A;LEN(A$)'), [' 0  0']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), word(ram, FRETOP)], [0x9e00, 0x9e00, 0x9e00]);
    assert.equal(ram[0x98], 1, 'the file table keeps its file');
    assert.deepEqual(direct(c64, 'A=7:CLOSE 2:PRINT A'), [' 7']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0xa000]);
    ram[0x98] = 0;
    const rows = program(c64, ['10 A=5:OPEN 2,2', '20 PRINT A;PEEK(56)', '30 CLOSE 2:PRINT PEEK(56)']);
    assert.deepEqual(rows, [' 0  158', ' 160']);
  });

  test(`a MEMSIZ that POKE 55 and 56 lowered further stays through OPEN on device 2 and CLOSE (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    assert.deepEqual(direct(c64, 'POKE 55,0:POKE 56,144:CLR'), []);
    assert.deepEqual(direct(c64, 'A=5:OPEN 2,2:PRINT A'), [' 0']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), word(ram, FRETOP)], [0x9e00, 0x9000, 0x9000]);
    assert.deepEqual(direct(c64, 'CLOSE 2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0x9000]);
    // Lowered by less than the 512 bytes, MEMSIZ follows MEMTOP down, and it stays when the program lowers it again.
    assert.deepEqual(direct(c64, 'POKE 56,159:CLR:OPEN 2,2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0x9e00]);
    assert.deepEqual(direct(c64, 'POKE 56,150:CLR:CLOSE 2'), []);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0x9600]);
  });

  test(`OPEN on another device, a failed OPEN and a failed CLOSE leave BASIC's memory as it is (${machine})`, () => {
    const c64 = hooked(ntsc);
    const { ram } = c64.c64;
    assert.deepEqual(direct(c64, 'A=5:OPEN 2,3:PRINT A'), [' 5']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0xa000]);
    // The two routines fail with error 5: lda #5; sec; rts.
    ram.set([0xa9, 0x05, 0x38, 0x60], 0xc000);
    ram.set([0xa9, 0x05, 0x38, 0x60], 0xc100);
    assert.deepEqual(direct(c64, 'OPEN 2,2'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'CLOSE 2'), ['?DEVICE NOT PRESENT  ERROR']);
    assert.deepEqual(direct(c64, 'PRINT A'), [' 5']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0x9e00, 0xa000]);
  });
}

// Has the machine run the bytes at $C200 for a statement `!`, as a program that adds a statement to BASIC does with the
// vector at $0308: jsr CHRGET; cmp #"!"; beq +3; jmp $A7E7, BASIC's own statements; jsr CHRGET; jsr $C200; jmp NEWSTT.
function statement(c64, bytes) {
  const { ram } = c64.c64;
  const next = label('NEWSTT');
  ram.set([
    0x20, 0x73, 0x00, 0xc9, 0x21, 0xf0, 0x03, 0x4c, 0xe7, 0xa7, 0x20, 0x73, 0x00, 0x20, 0x00, 0xc2,
    0x4c, next & 0xff, next >> 8,
  ], 0xc300);
  ram.set([0x00, 0xc3], 0x0308);
  ram.set(bytes, 0xc200);
}

// lda #2; ldx #2; ldy #0; jsr SETLFS; lda #1; ldx #$F0; ldy #$C2; jsr SETNAM: file 2 on device 2, whose name is the
// byte at $C2F0.
const FILE_2 = [
  0xa9, 0x02, 0xa2, 0x02, 0xa0, 0x00, 0x20, 0xba, 0xff, 0xa9, 0x01, 0xa2, 0xf0, 0xa0, 0xc2, 0x20, 0xbd, 0xff,
];
const OPEN_AT_E1C1 = [...FILE_2, 0x4c, 0xc1, 0xe1]; // jmp $E1C1
const OPEN_AND_E0F9 = [...FILE_2, 0x20, 0xc0, 0xff, 0x4c, 0xf9, 0xe0]; // jsr OPEN; jmp $E0F9 with the 240 it returns
const CLOSE_AT_E1CC = [0xa9, 0x02, 0x4c, 0xcc, 0xe1]; // lda #2; jmp $E1CC

// A statement that opens device 2 at $E1C1, or at $FFC0 and sends the 240 to $E0F9, and one that closes it at $E1CC do
// for BASIC's memory what OPEN and CLOSE do, and print no error.
function addressesFollow(c64) {
  const { ram } = c64.c64;
  for (const open of [OPEN_AT_E1C1, OPEN_AND_E0F9]) {
    statement(c64, open);
    ram[0xc2f0] = 6;
    assert.deepEqual(direct(c64, 'A=5:A$="X"+"Y":!:PRINT A;LEN(A$)'), [' 0  0']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), word(ram, FRETOP)], [0x9e00, 0x9e00, 0x9e00]);
    statement(c64, CLOSE_AT_E1CC);
    assert.deepEqual(direct(c64, 'A=7:!:PRINT A'), [' 7']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ)], [0xa000, 0xa000]);
  }
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';

  test(`BASIC takes 240 from a program's own OPEN and CLOSE as success, at $E0F9 too (${machine})`, () => {
    // lda #240; sec; rts behind the two moves.
    const c64 = hooked(ntsc, [0xa9, 0xf0, 0x38, 0x60]);
    const { ram } = c64.c64;
    const rows = program(c64, ['10 A=5:OPEN 2,2', '20 PRINT A;PEEK(56)', '30 A=6:CLOSE 2:PRINT A;PEEK(56)']);
    assert.deepEqual(rows, [' 0  158', ' 6  160']);
    addressesFollow(c64);
  });

  test(`an open at $E1C1 and a close at $E1CC that end well return with the carry clear (${machine})`, () => {
    const c64 = booted({ ntsc });
    const { ram } = c64.c64;
    // $C200: file 2 on device 3, no name; jsr $E1C1; rol $FB; lda #2; jsr $E1CC; rol $FB; rts.
    ram.set([
      0xa9, 0x02, 0xa2, 0x03, 0xa0, 0x00, 0x20, 0xba, 0xff, 0xa9, 0x00, 0x20, 0xbd, 0xff, 0x20, 0xc1, 0xe1, 0x26, 0xfb,
      0xa9, 0x02, 0x20, 0xcc, 0xe1, 0x26, 0xfb, 0x60,
    ], 0xc200);
    ram[0xfb] = 0xff;
    assert.deepEqual(direct(c64, 'SYS 49664'), []);
    assert.deepEqual([ram[0xfb], ram[0x98]], [0xfc, 0]);
  });
}

for (const ntsc of [false, true]) {
  const machine = ntsc ? 'NTSC' : 'PAL';
  // The length of a bit at 300 baud, code 6: 2 * (value + 100), with the value of ADR-1006's table.
  const cell = 2 * ((ntsc ? 0x0645 : 0x0606) + 100);

  test(`OPEN 2,2,0,CHR$(6) opens the channel, a second OPEN keeps its memory and CLOSE ends it (${machine})`, () => {
    const c64 = booted({ ntsc });
    const { ram } = c64.c64;
    const rows = program(c64, [
      '10 A=5:OPEN 2,2,0,CHR$(6)',
      '20 PRINT A;PEEK(56);PEEK(659);PEEK(665)+256*PEEK(666)',
      '30 A=6:OPEN 3,2,0,CHR$(6):PRINT A;PEEK(56)',
      '40 A$="X"+"Y":CLOSE 2:PRINT A$;PEEK(56):CLOSE 3:PRINT PEEK(56)',
    ]);
    assert.deepEqual(rows, [` 0  158  6  ${cell}`, ' 0  158', 'XY 160', ' 160']);
    assert.deepEqual([word(ram, MEMTOP), word(ram, MEMSIZ), ram[0x98]], [0xa000, 0xa000, 0]);
    // CLR drops the file and leaves the buffers, so the next OPEN takes no more memory.
    assert.deepEqual(direct(c64, 'OPEN 2,2:CLR:OPEN 2,2:PRINT PEEK(56)'), [' 158']);
    assert.deepEqual(direct(c64, 'CLOSE 2:PRINT PEEK(56);ST'), [' 160  0']);
  });

  test(`a program sends with PRINT#, and LOAD, SAVE and VERIFY on device 2 give errors (${machine})`, () => {
    const c64 = booted({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell });
    c64.c64.peer = peer;
    // ST is RS-232's status behind PRINT#, and bit 0 of ENABL, at 673, is 1 while the channel sends.
    assert.deepEqual(program(c64, ['10 OPEN 2,2,0,CHR$(6)', '20 PRINT#2,"HELLO";7:PRINT ST;PEEK(673)']), [' 0  1']);
    c64.runUntil(() => (c64.c64.ram[0x02a1] & 1) === 0, 3000000);
    assert.deepEqual([String.fromCharCode(...peer.received), peer.framingErrors], ['HELLO 7 \r', 0]);
    for (const line of ['LOAD"X",2', 'SAVE"X",2', 'VERIFY"X",2']) {
      assert.deepEqual(direct(c64, line), ['?DEVICE NOT PRESENT  ERROR'], line);
    }
  });

  // The rows that the program `lines` prints on a machine whose peer sends `text` at 300 baud once the receiver is on,
  // which is when bit 4 of ENABL, $02A1, is 1, and that peer.
  const received = (text, lines) => {
    const c64 = booted({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell });
    c64.c64.peer = peer;
    const step = c64.c64.step.bind(c64.c64);
    let sent = false;
    c64.c64.step = () => {
      if (!sent && (c64.c64.ram[0x02a1] & 0x10) !== 0) {
        sent = true;
        peer.send([...text].map((char) => char.charCodeAt(0)));
      }
      return step();
    };
    return { rows: program(c64, lines), peer };
  };

  // The Commodore 64 Programmer's Reference Guide, https://archive.org/details/c64-programmer-ref: the first GET# turns
  // the receiver on (page 356, line 110 of the program), a GET# that finds no character gives "" (page 353) and sets
  // bit 3 of ST (page 355), and INPUT# waits for a character that is not null and for a carriage return (page 353).
  test(`a program receives with GET# while it sends, and ST is 8 while the buffer is empty (${machine})`, () => {
    const { rows, peer } = received('HELLO', [
      '10 OPEN 2,2,0,CHR$(6)',
      '20 GET#2,A$:PRINT LEN(A$);ST;',
      '30 PRINT#2,"HI";',
      '40 GET#2,A$:IF A$="" THEN 40',
      '50 B$=B$+A$:IF LEN(B$)<5 THEN 40',
      '60 PRINT B$;ST',
      '70 IF (PEEK(673) AND 1) THEN 70',
      '80 GET#2,A$:PRINT ST;PEEK(673):CLOSE 2',
    ]);
    assert.deepEqual(rows, [' 0  8 HELLO 0', ' 8  16']);
    assert.deepEqual([String.fromCharCode(...peer.received), peer.framingErrors], ['HI', 0]);
  });

  test(`a program receives a line with INPUT#, which leaves out a null (${machine})`, () => {
    const lines = ['10 OPEN 2,2,0,CHR$(6)', '20 GET#2,A$', '30 INPUT#2,A$,B', '40 PRINT A$;B;ST:CLOSE 2'];
    assert.deepEqual(received('\0WORD,42\r', lines).rows, ['WORD 42  0']);
  });

  // A machine with a peer that listens at 300 baud in `format`, and what the peer has, as text.
  const listening = (format = {}) => {
    const c64 = booted({ ntsc });
    const peer = new Rs232Peer({ bitCycles: cell, ...format });
    c64.c64.peer = peer;
    return { c64, peer, text: () => String.fromCharCode(...peer.received) };
  };

  // The statements of the Commodore 64 Programmer's Reference Guide, https://archive.org/details/c64-programmer-ref,
  // page 356: the OPEN of 300 baud, 7 data bits and mark parity, and the loop that waits until all characters are out.
  const GUIDE_OPEN = '10 OPEN 2,2,3,CHR$(6+32)+CHR$(32+128)';
  const GUIDE_LOOP = '30 IF (PEEK(673) AND 1) THEN 30';
  const GUIDE_FORMAT = { dataBits: 7, parity: 'mark' };

  test(`the guide's loop waits until every character has gone, CLOSE alone drops the rest (${machine})`, () => {
    const whole = listening(GUIDE_FORMAT);
    const lines = [GUIDE_OPEN, '20 PRINT#2,"HELLO WORLD"'];
    assert.deepEqual(program(whole.c64, [...lines, GUIDE_LOOP, '40 CLOSE 2:PRINT PEEK(673)']), [' 0']);
    assert.deepEqual([whole.text(), whole.peer.parityErrors, whole.peer.framingErrors], ['HELLO WORLD\r', 0, 0]);
    // Page 354: CLOSE discards what the buffers hold, sent or not, and stops all sending.
    const cut = listening(GUIDE_FORMAT);
    assert.deepEqual(program(cut.c64, [...lines, '40 CLOSE 2:PRINT PEEK(673)']), [' 0']);
    cut.c64.run(30 * cell);
    assert.ok(cut.peer.received.length < 3, `${cut.peer.received.length} characters behind the CLOSE`);
    assert.equal(cut.c64.c64.sout, true);
  });

  test(`a file number above 127 sends a line feed behind each carriage return, and 127 none (${machine})`, () => {
    for (const [number, end] of [[127, '\r'], [128, '\r\n']]) {
      const { c64, text } = listening();
      const rows = program(c64, [
        `10 OPEN ${number},2,0,CHR$(6)`,
        `20 PRINT#${number},"HI":PRINT#${number}`,
        GUIDE_LOOP,
        `40 CLOSE ${number}`,
      ]);
      assert.deepEqual([rows, text()], [[], `HI${end}${end}`], `file ${number}`);
    }
  });

  test(`CMD sends a listing, and PRINT# gives the screen the output back (${machine})`, () => {
    const { c64, peer, text } = listening();
    const typed = ['NEW', '10 PRINT"HI"', '20 GOTO 10', '\x93OPEN 2,2,0,CHR$(6):CMD 2:LIST'];
    for (const line of typed) c64.type(`${line}\r`);
    const listing = '\r10 PRINT"HI"\r20 GOTO 10\r';
    c64.runUntil(() => text().includes(listing) && (c64.c64.ram[0x02a1] & 1) === 0, 20000000);
    assert.equal(peer.framingErrors, 0);
    assert.doesNotMatch(c64.screenText(), /GOTO/);
    assert.deepEqual(direct(c64, 'PRINT#2:CLOSE 2:PRINT 5'), [' 5']);
  });

  test(`$E1C1, $E1CC and $E0F9 with 240 do for device 2 what OPEN and CLOSE do (${machine})`, () => {
    const c64 = booted({ ntsc });
    addressesFollow(c64);
    assert.equal(c64.c64.ram[0x98], 0);
  });
}
