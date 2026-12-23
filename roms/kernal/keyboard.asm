; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The keyboard: docs/designs/own-roms/kernal.md, sections "The Keyboard" and "Key tables".

; Reads the keyboard matrix once, as the annex's seven steps say; the registers are not kept. The scan decodes a key
; through the vector $028F, whose default is scan_setup. Its only zero-page pointer is $F5/$F6, the decode table's
; address, which no other routine uses: the interrupt handler calls the scan.
#anchor $ea87
scan_keyboard
        lda #0                  ; step 1: all columns on
        sta $dc00
        lda $dc01
        cmp #$ff
        bne scan_keys
        lda #64                 ; no key is down
        sta $cb
        lda #0
        sta $028d
        sta $028e               ; so the next press of SHIFT with C= flips the character set again
        jmp scan_done

scan_keys
        lda #64                 ; step 2: column by column
        sta $cb
        lda #0
        sta $028d
        ldx #0                  ; the number of the key the loop is at
        lda #$fe                ; the column's mask: its bit 0, the others 1
scan_column
        pha
        sta $dc00
scan_read
        lda $dc01               ; two reads agree
        cmp $dc01
        bne scan_read
        ldy #8
scan_row
        lsr a
        bcs scan_up             ; bit 1: the key is up
        jsr scan_down
scan_up
        inx
        dey
        bne scan_row
        pla
        sec
        rol a                   ; the next column
        cpx #64
        bne scan_column
        jmp ($028f)

; Decodes key $CB with the table at $F5/$F6 and puts its character in the keyboard buffer: a program on ($028F) that
; has set the pointer goes on here. It needs nothing in the registers.
#anchor $eae0
scan_decode
        ldy $cb                 ; step 4: the character
        lda ($f5),y
        cmp #$ff                ; no character
        beq scan_done
        tax
        cpy $c5                 ; step 5
        bne scan_new
        lda $028a               ; the same key: $80 repeats every key, $40 none
        bmi scan_may_repeat
        asl a
        bmi scan_done
        txa                     ; 0: space, the cursor keys and INST/DEL
        ldy #6
scan_repeaters_loop
        cmp scan_repeaters,y
        beq scan_may_repeat
        dey
        bpl scan_repeaters_loop
        bmi scan_done           ; always taken
scan_may_repeat
        lda $028c               ; the first repeat: 16 scans here, then 6 at scan_rate
        beq scan_rate
        dec $028c
        jmp scan_done           ; the scan that brings it to 0 doesn't count $028B too
scan_rate
        dec $028b
        bne scan_done
        lda #4                  ; 4 between repeats
        bne scan_count          ; always taken: A is 4
scan_new
        lda #16                 ; a new key goes in at once and repeats first after 16 + 6 scans
        sta $028c
        lda #6
scan_count
        sta $028b
        txa
        ldx $c6                 ; step 6
        cpx $0289
        bcs scan_done           ; the buffer is full
        sta $0277,x
        inc $c6
scan_done
        lda $cb                 ; step 7
        sta $c5
        lda #$7f
        sta $dc00
        clc
        rts

; The characters that repeat with $028A = 0.
scan_repeaters
        .byte $20, $1d, $9d, $11, $91, $14, $94

; The default of $028F: switches the character set for SHIFT with C=, puts the address of the table for $028D in
; $F5/$F6 and goes on at scan_decode. It needs nothing in the registers.
#anchor $eb48
scan_setup
        lda $028d               ; step 3: SHIFT with C= switches the character set once per press
        cmp #3
        bne scan_flag_done
        cmp $028e
        beq scan_flag_done
        bit $0291
        bmi scan_flag_done
        lda $d018
        eor #2
        sta $d018
scan_flag_done
        ldx #0                  ; step 4: the table, X the number of $028D's highest bit, from 1, or 0 for none
        lda $028d
        sta $028e
        beq scan_table_found
scan_table_next
        inx
        lsr a
        bne scan_table_next
scan_table_found
        lda scan_tables_low,x
        sta $f5
        lda scan_tables_high,x
        sta $f6
        jmp scan_decode

; The four tables, 65 bytes each, indexed by key number (column * 8 + row); key 64 is the last, $ff. One line per
; column: DEL RETURN CRSR-right F7 F1 F3 F5 CRSR-down / 3 W A 4 Z S E SHIFT / 5 R D 6 C F T X / 7 Y G 8 B H U V /
; 9 I J 0 M K O N / + P L - . : @ , / pound * ; HOME SHIFT = up-arrow / then 1 left-arrow CTRL 2 SPACE C= Q STOP.
#anchor $eb81
scan_plain
        .byte $14, $0d, $1d, $88, $85, $86, $87, $11
        .byte $33, $57, $41, $34, $5a, $53, $45, $ff
        .byte $35, $52, $44, $36, $43, $46, $54, $58
        .byte $37, $59, $47, $38, $42, $48, $55, $56
        .byte $39, $49, $4a, $30, $4d, $4b, $4f, $4e
        .byte $2b, $50, $4c, $2d, $2e, $3a, $40, $2c
        .byte $5c, $2a, $3b, $13, $ff, $3d, $5e, $2f
        .byte $31, $5f, $ff, $32, $20, $ff, $51, $03
        .byte $ff
scan_plain_end
        .cerror scan_plain_end - scan_plain != 65, "the plain key table is not 65 bytes"

#anchor $ebc2
scan_shifted
        .byte $94, $8d, $9d, $8c, $89, $8a, $8b, $91
        .byte $23, $d7, $c1, $24, $da, $d3, $c5, $ff
        .byte $25, $d2, $c4, $26, $c3, $c6, $d4, $d8
        .byte $27, $d9, $c7, $28, $c2, $c8, $d5, $d6
        .byte $29, $c9, $ca, $30, $cd, $cb, $cf, $ce
        .byte $db, $d0, $cc, $dd, $3e, $5b, $ba, $3c
        .byte $a9, $c0, $5d, $93, $ff, $3d, $de, $3f
        .byte $21, $5f, $ff, $22, $a0, $ff, $d1, $ff
        .byte $ff
scan_shifted_end
        .cerror scan_shifted_end - scan_shifted != 65, "the shifted key table is not 65 bytes"

scan_cbm_table
        .byte $94, $8d, $9d, $8c, $89, $8a, $8b, $91
        .byte $96, $b3, $b0, $97, $ad, $ae, $b1, $ff
        .byte $98, $b2, $ac, $99, $bc, $bb, $a3, $bd
        .byte $9a, $b7, $a5, $9b, $bf, $b4, $b8, $be
        .byte $29, $a2, $b5, $30, $a7, $a1, $b9, $aa
        .byte $a6, $af, $b6, $dc, $3e, $5b, $a4, $3c
        .byte $a8, $df, $5d, $93, $ff, $3d, $de, $3f
        .byte $81, $5f, $ff, $95, $a0, $ff, $ab, $ff
        .byte $ff
scan_cbm_table_end
        .cerror scan_cbm_table_end - scan_cbm_table != 65, "the C= key table is not 65 bytes"

scan_control
        .byte $ff, $0d, $ff, $ff, $ff, $ff, $ff, $ff
        .byte $1c, $17, $01, $9f, $1a, $13, $05, $ff
        .byte $9c, $12, $04, $1e, $03, $06, $14, $18
        .byte $1f, $19, $07, $9e, $02, $08, $15, $16
        .byte $12, $09, $0a, $92, $0d, $0b, $0f, $0e
        .byte $ff, $10, $0c, $ff, $ff, $ff, $00, $ff
        .byte $1c, $ff, $ff, $ff, $ff, $ff, $1e, $ff
        .byte $90, $1f, $ff, $05, $ff, $ff, $11, $ff
        .byte $ff
scan_control_end
        .cerror scan_control_end - scan_control != 65, "the control key table is not 65 bytes"

; The tables' addresses, in the order of the bits of $028D: none, SHIFT, C= and CTRL.
scan_tables_low
        .byte <scan_plain, <scan_shifted, <scan_cbm_table, <scan_control
scan_tables_high
        .byte >scan_plain, >scan_shifted, >scan_cbm_table, >scan_control

; X the number of a key that is down: SHIFT, C= and CTRL set their bit of $028D, and any other key becomes $CB, the
; last one found winning. Keeps A, X and Y.
scan_down
        pha
        lda #1
        cpx #15
        beq scan_modifier
        cpx #52
        beq scan_modifier
        asl a
        cpx #61
        beq scan_modifier
        asl a
        cpx #58
        beq scan_modifier
        stx $cb
        pla
        rts
scan_modifier
        ora $028d
        sta $028d
        pla
        rts

; The region ends here: kernal/editor.asm follows.
#anchor $ecb7
