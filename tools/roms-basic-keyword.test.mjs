// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Adds a keyword to BASIC as a published extension does, through the vectors $0304, $0306 and $0308 and the addresses
// behind them, each by its number (docs/designs/own-roms/addresses.md and ADR-1010), on a PAL and an NTSC machine.

import assert from 'node:assert/strict';
import { assemble, booted, direct, label, program } from './c64sim/rig.mjs';
import { needsTass, tassTest as test } from './test-needs.mjs';

const CODE = 0xc000;
const TOKEN = 0xcc;

// The statement FRAME n sets the border's colour. Its token is the first one BASIC leaves free. The routines that read
// a byte and print a character are taken by their labels, since this file tests other addresses.
const source = () => `
        .cpu "6502"
        * = $${CODE.toString(16)}
token   = ${TOKEN}
getbyt  = ${label('GTBYTC')}
outdo   = ${label('OUTDO')}
buffer  = $0200
quoted  = $0f
index   = $49
from    = $fb
to      = $fc
inside  = $fd

install ldx #5
copy    lda vectors,x
        sta $0304,x
        dex
        bpl copy
        rts
vectors .word crunch, list, execute
word    .text "FRAME"
length  = * - word

; BASIC makes its own tokens first, then each FRAME outside quotes becomes one byte. The line's end, two zeros further
; and the length in Y are what the routine at $A57C gives.
crunch  jsr $a57c
        ldx #0
        ldy #0
        sty inside
next    lda inside
        bne plain
        stx from
        sty to
        ldy #0
match   lda word,y
        cmp buffer,x
        bne differs
        inx
        iny
        cpy #length
        bne match
        ldy to
        lda #token
        bne store
differs ldx from
        ldy to
plain   lda buffer,x
        inx
        cmp #$22
        bne store
        eor inside
        sta inside
        lda #$22
store   sta buffer,y
        iny
        cmp #0
        bne next
        sta buffer + 1,y
        tya
        clc
        adc #4
        tay
        rts

; LIST comes here with a character in A and its place in the line in Y.
list    bpl char
        bit quoted
        bmi char
        cmp #token
        beq letters
        and #$ff
        jmp $a71a
char    jmp $a6f3
letters sty index
        ldy #0
letter  lda word,y
        iny
        cpy #length
        beq last
        jsr outdo
        bne letter
last    jmp $a6ef

execute jsr $0073
        cmp #token
        beq frame
        jsr $0079
        jmp $a7e7
frame   jsr getbyt
        stx $d020
        jmp $a7ae
`;

// Assembled only where tassTest runs this file's tests: without 64tass they are skipped.
const code = needsTass() ? null : assemble(source());

for (const ntsc of [false, true]) {
  const name = ntsc ? 'NTSC' : 'PAL';

  const extended = () => {
    const m = booted({ ntsc });
    m.c64.ram.set(code, CODE);
    assert.deepEqual(direct(m, 'SYS 49152'), []);
    return m;
  };
  const border = (m) => m.c64.vic[0x20] & 0x0f;

  test(`${name}: a program adds the keyword FRAME and runs it, in direct mode and in a program`, () => {
    const m = extended();
    assert.deepEqual(direct(m, 'FRAME 2:PRINT "FRAME"'), ['FRAME']);
    assert.equal(border(m), 2);
    assert.deepEqual(program(m, ['10 FOR I=3 TO 5:FRAME I:NEXT', '20 PRINT "FRAME";I']), ['FRAME 6']);
    assert.equal(border(m), 5);
  });

  test(`${name}: the keyword is one byte in the program's text, and LIST prints its letters`, () => {
    const m = extended();
    m.type('10 FRAME 7:PRINT "FRAME":FRAME I\r');
    assert.deepEqual(direct(m, 'LIST'), ['10 FRAME 7:PRINT "FRAME":FRAME I']);
    const { ram } = m.c64;
    const line = [TOKEN, ...Buffer.from(' 7:'), 0x99, ...Buffer.from(' "FRAME":'), TOKEN, ...Buffer.from(' I\0')];
    assert.deepEqual([...ram.subarray(0x0805, 0x0805 + line.length)], line);
  });

  test(`${name}: BASIC's own words, errors and lines work beside the keyword`, () => {
    const m = extended();
    const lines = ['10 A=2:PRINT A*3', '20 IF A=2 THEN PRINT "TWO"', '30 FRAME 300'];
    assert.deepEqual(program(m, lines), [' 6', 'TWO', '?ILLEGAL QUANTITY  ERROR IN 30']);
    assert.deepEqual(direct(m, 'LIST'), lines);
  });
}
