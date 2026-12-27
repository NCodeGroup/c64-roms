; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; Line input: docs/designs/own-roms/kernal.md, section "Line Input".

; CHRIN from the keyboard: one logical line of the screen, a character a call, ending with $0D. A call that finds $D0
; set reads on from the screen; otherwise it waits for keys, printing each, until RETURN, then sets $D0 and reads. The
; registers are not kept; chrin keeps X and Y.
line_input
        lda $d0
        beq line_start_input
        jmp line_read
line_start_input
        lda $d6                 ; a line starts here
        sta $c9
        lda $d3
        sta $ca
line_wait
        lda #0                  ; the cursor blinks until a key is in the buffer
        sta $cc
line_wait_key
        lda $c6
        beq line_wait_key
        sei
        lda #1
        sta $cc
        lda $cf
        beq line_take
        ldy $d3                 ; the reversed phase is undone
        lda $ce
        sta ($d1),y
        lda $0287
        sta ($f3),y
        lda #0
        sta $cf
line_take
        jsr buffer_take
        cmp #$83                ; SHIFT with RUN/STOP types LOAD and RUN
        bne line_key
        jsr run_key
line_key
        cli
        cmp #$0d
        beq line_return
        jsr print_screen
        jmp line_wait

; RETURN: finds where the line ends and where reading starts, and puts the cursor there.
line_return
        jsr line_end
        lda $d6                 ; the row the line begins on
        ldx $d3
        cpx #40
        bcc line_first
        sbc #1
line_first
        tay
        cpy $c9
        bne line_whole
        ldx $ca                 ; the line input began on: leave out what stood before it
        jmp line_start
line_whole
        ldx #0
line_start
        stx $d3
        cpx #40
        bcc line_row
        iny
line_row
        sty $d6
line_begin
        lda #1
        sta $d0
        lda #0
        sta $d4
        jmp line_read

; CHRIN from the screen, device 3: the line from the cursor to its end, then $0D.
screen_input
        lda $d0
        bne line_read
        jsr line_end
        jmp line_begin

; Sets $C8 to the column after the last one of the cursor's logical line that isn't a space, 1 on an empty line: read
; from its first column, an empty line is one space.
line_end
        ldy $d5
line_end_scan
        lda ($d1),y
        cmp #$20
        bne line_end_found
        dey
        bpl line_end_scan
        ldy #0
line_end_found
        iny
        sty $c8
        rts

; Step 4: at or past $C8 it ends the line in line_ended, which returns $0D; otherwise it returns the character at the
; cursor and moves the cursor right.
line_read
        lda $d3
        cmp $c8
        bcc line_char
        lda #0
        sta $d0
        lda #$0d
        jmp line_ended
line_char
        ldy $d3
        lda ($d1),y
        pha
        and #$7f                ; X holds the code without its bit 7
        tax
        pla
        bpl line_plain
        lda $d4
        beq line_plain
        cpx #$20                ; a reversed code in quote mode is the control byte
        bcc line_control_low
        cpx #$40
        bcc line_plain
        cpx #$60
        bcs line_plain
        txa
        clc
        adc #$40
        jmp line_have
line_control_low
        txa
        jmp line_have
line_plain
        txa
        cmp #$20
        bcc line_low
        cmp #$40
        bcc line_have
        cmp #$60
        bcs line_high
        cmp #$5e
        beq line_pi
        clc
        adc #$80
        jmp line_have
line_pi
        lda #$ff
        jmp line_have
line_high
        clc
        adc #$40
        jmp line_have
line_low
        clc
        adc #$40
line_have
        pha
        jsr step_right
        pla
        cmp #$22
        bne line_out
        lda $d4
        eor #1
        sta $d4
        lda #$22
line_out
        clc
        rts

; Takes the first character out of the keyboard buffer, the rest moving down, and returns it in A. The caller has
; interrupts off and the buffer not empty; X is kept.
buffer_take
        txa
        pha
        lda $0277
        sta $ac
        ldx #0
buffer_shift
        inx
        cpx $c6
        bcs buffer_done
        lda $0277,x
        sta $0276,x
        jmp buffer_shift
buffer_done
        dec $c6
        pla
        tax
        lda $ac
        rts

; GETIN from the keyboard: 0 when the buffer is empty, otherwise its first character. It keeps X, Y and the interrupt
; flag.
key_get
        lda $c6
        beq key_get_end
        php
        sei
        jsr buffer_take
        plp
key_get_end
        rts

; The tape's file layer, the section tape_file of kernal/tape.asm: a lease of 270 bytes (ADR-1004), here by ADR-1022.
tape_file_lease
        .dsection tape_file
        .cerror * - tape_file_lease > 270, "tape_file passes its lease of 270 bytes"

; The end of a line, $0D in A, which it returns. A line from the screen, device 3, moves the cursor to the next row, and
; so does a typed one while the output goes to another device. A line typed while the output is the screen leaves the
; cursor on its row, one column past its last character, and the program that reads the line prints the new line. The
; cursor moves no further when nothing was typed: it stays at the place where input began or behind a prompt's last
; space, and on an empty line it goes back to the first column.
line_ended
        ldx $99
        bne line_ended_print
        ldx $9a
        cpx #3
        beq line_ended_stay
line_ended_print
        jmp print_screen
line_ended_stay
        ldx #0                  ; RETURN ends reverse printing, quote mode and insert
        stx $c7
        stx $d4
        stx $d8
        ldy $d3
        cpy $ca
        bne line_ended_read
        lda $d6
        cmp $c9
        beq line_ended_last     ; the place where input began: nothing was typed
line_ended_read
        dey
        lda ($d1),y
        cmp #$20
        bne line_ended_step
        tya                     ; a space before the cursor: nothing was typed
        bne line_ended_last     ; so the cursor stays where it is
        sty $d3                 ; an empty line: back to its first column
        beq line_ended_last
line_ended_step
        jsr step_right
line_ended_last
        ldx $d5                 ; past the line's last column, back onto it
        cpx $d3
        bcs line_ended_end
        stx $d3
line_ended_end
        lda #$0d
        rts
