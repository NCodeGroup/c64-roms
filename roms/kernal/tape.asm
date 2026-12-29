; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The tape, device 1: docs/designs/own-roms/kernal.md, section "The Tape". Each .section is a lease of ADR-1004, of
; ADR-1033 or of ADR-1060, and the file whose code ends the lease's region places it with .dsection. The work bytes:
; $97 the stack pointer to go back to when the STOP key ends a transfer, $9B a byte's parity, $A5 the countdown, $A6
; the checksum, $AB a count, $BD the byte on its way and $BE the spaces after a block's bytes. A read also has $9C,
; $9E, $9F and the log at $0100 for the bytes that a block's second copy gives (ADR-1060), $A3, $A4 and $B0, its mode
; in $BE, and $92, $A7 and $B1 for the counts that tell a copy's pulses apart (ADR-1054): each of its routines says
; what it changes. Between two blocks tape_pause has $9B and $A5.

; A header's bytes, the place of the name in them, behind the type and the two addresses, and the most characters of a
; name that they hold.
TAPE_HEADER = 192
TAPE_NAME_AT = 5
TAPE_NAME_MAX = TAPE_HEADER - TAPE_NAME_AT

        .section tape_file

; SAVE on device 1, from save: the start address in $C1/$C2 and the address after the last byte in $AE/$AF. Returns
; with carry clear, or through tape_stop with carry set and A 0. It changes $AC-$AF, and $C3/$C4 when it writes the
; end-of-tape block.
tape_save
        tsx
        stx $97
        ldx #tape_record - tape_words
        jsr tape_prompt
        lda #0
        sta $90
        ldx #ls_saving - ls_words
        jsr ls_message
        jsr ls_print_name
        ldy #TAPE_HEADER - 1    ; the whole header: spaces where the name ends
        lda #$20
tape_save_blank
        sta ($b2),y
        dey
        bne tape_save_blank
        lda $b9                 ; the type: $01, or $03 when the secondary address is odd
        and #1
        asl a
        ora #1
        sta ($b2),y
        iny
        lda $c1
        sta ($b2),y
        iny
        lda $c2
        sta ($b2),y
        iny
        lda $ae
        sta ($b2),y
        iny
        lda $af
        sta ($b2),y
        clc                     ; $AC/$AD: the name's place in the header
        lda $b2
        adc #TAPE_NAME_AT
        sta $ac
        lda $b3
        adc #0
        sta $ad
        ldy #0
tape_save_name
        cpy $b7
        beq tape_save_named
        lda ($bb),y
        sta ($ac),y
        iny
        cpy #TAPE_NAME_MAX
        bne tape_save_name
tape_save_named
        clc                     ; $AE/$AF: the address after the header
        lda $ac
        adc #TAPE_NAME_MAX
        sta $ae
        lda $ad
        adc #0
        sta $af
        jsr tape_start
        jsr tape_quiet          ; a silence before each block (ADR-1056)
        lda #106                ; the header's block: 27,136 pulses and the 192 bytes
        ldx #$b2
        ldy #0
        jsr tape_block
        ldy #3                  ; $AE/$AF again, from the header
        lda ($b2),y
        sta $ae
        iny
        lda ($b2),y
        sta $af
        jsr tape_quiet
        lda #26                 ; the program's block: 6,656 pulses and the program
        ldx #$c1
        ldy #0
        jsr tape_block
        lda $b9
        and #2
        beq tape_save_end
        lda #<tape_last         ; the end-of-tape block: 27,136 pulses, tape_last's five bytes and 187 spaces
        sta $c3
        lda #>tape_last
        sta $c4
        lda #<tape_last_end
        sta $ae
        lda #>tape_last_end
        sta $af
        jsr tape_quiet
        lda #106
        ldx #$c3
        ldy #TAPE_NAME_MAX
        jsr tape_block
tape_save_end
        ldx #0                  ; a pulse more: its rising edge ends the last gap's 80th pulse
        jsr tape_pulse
        jsr tape_end
        clc
        rts

; The end-of-tape header's type and its two addresses.
tape_last
        .byte 5, 0, 0, 0, 0
tape_last_end

; X the offset of a prompt in tape_words: with no key of the deck down, prints it from the cursor's place on, waits in
; tape_key for a key and prints OK and a new row behind it, whatever $9D holds. With a key down it prints nothing.
tape_prompt
        lda #$10
        bit $01
        beq tape_message_end
        jsr tape_print_words
        jsr tape_key
        ldx #tape_ok - tape_words
        bne tape_print

; X the offset of a message in tape_words: prints $0D and its words, when bit 7 of $9D is set, and tape_print whatever
; $9D holds. tape_print_words prints the words alone.
tape_message
        bit $9d
        bpl tape_message_end
tape_print
        lda #$0d
        jsr print_screen
tape_print_words
        lda tape_words,x
        beq tape_message_end
        jsr print_screen
        inx
        bne tape_print_words
tape_message_end
        rts

        .send

        .section tape_motor

; Waits for a key of the deck, which is bit 4 of $01 at 0, and looks at the STOP key first and while it waits.
tape_key
        jsr tape_stop
        lda #$10
        bit $01
        bne tape_key
        rts

; A transfer begins: RS-232's interrupts held off (ADR-1006), interrupts off, the screen blank, CIA 1's interrupts
; masked, timer B stopped in one-shot mode, the write line low and the motor on. $C0 isn't 0 from here until the
; interrupt finds the deck's keys up, so the motor that tape_end turns off stays off while a key is still down.
tape_start
        jsr rs_hold
        sei
        lda $d011
        and #$6f
        sta $d011
        lda #$7f
        sta $dc0d
        sta $c0
        lda #$08
        sta $dc0f
        lda $01
        and #$d7
        sta $01
        rts

; A silence before a block (ADR-1056): the motor runs and the write line stays low for 393,339 cycles from the jsr to
; the rts, 0.40 seconds on PAL and 0.38 on NTSC: 219 turns of 1,796 cycles less 1, and 16 around them. It looks at no
; key, changes X and Y and keeps A.
tape_quiet
        ldx #219
        ldy #0
tape_quiet_wait
        dey
        nop
        bne tape_quiet_wait
        dex
        bne tape_quiet_wait
        .cerror (>tape_quiet_wait) != (>*), "tape_quiet_wait crosses a page, so a turn of the silence takes longer"
        rts

; A transfer ends: the motor off, the write line low, the screen on, timer B stopped, CIA 1's flags read, timer A's
; interrupt on, interrupts on and RS-232's hold-off released.
tape_end
        lda $01
        and #$f7
        ora #$20
        sta $01
        lda $d011
        and #$7f
        ora #$10
        sta $d011
        lda #0
        sta $dc0f
        lda $dc0d
        lda #$81
        sta $dc0d
        cli
        jmp rs_release

        .send

        .section tape_line

; Timer B's latch for a half of a short, a medium and a long pulse, low bytes then high: 193, 264 and 344 cycles less
; the 12 that tape_edge takes from one start of the timer to the next. A pulse then has the length of its kind on a
; C64's tape, to 8 cycles: 384, 528 or 688, the TAP values $30, $42 and $56 at eight cycles a value (ADR-1061).
tape_half_low
        .byte <181, <252, <332
tape_half_high
        .byte >181, >252, >332

; X the pulse, 0 short, 1 medium or 2 long: the write line is high for a half and low for a half. Keeps X and Y.
tape_pulse
        lda tape_half_low,x
        sta $dc06
        lda tape_half_high,x
        sta $dc07
        jsr tape_edge

; Waits until timer B has stopped, starts it from its latch in one-shot mode and turns the write line over.
tape_edge
        lda #$01
tape_edge_wait
        bit $dc0f
        bne tape_edge_wait
        .cerror (>tape_edge_wait) != (>*), "tape_edge_wait crosses a page, so a look at the timer takes 8 cycles"
        lda #$19
        sta $dc0f
        lda $01
        eor #$08
        sta $01
        rts

; A the byte: adds it to the checksum and writes its marker, a long pulse and a medium one, its bits from bit 0 up
; and the bit that makes its 1 bits odd in number. It looks at the STOP key in the long pulse's second half.
tape_byte
        sta $bd
        eor $a6
        sta $a6
        ldx #2
        jsr tape_pulse
        jsr tape_stop
        ldx #1
        jsr tape_pulse
        lda #1
        sta $9b
        ldy #8
tape_byte_bit
        lsr $bd
        jsr tape_bit
        dey
        bne tape_byte_bit
        lsr $9b

; Carry the bit: a 1 is a medium pulse then a short one and turns $9B's bit 0 over, a 0 a short one then a medium
; one.
tape_bit
        ldx #0
        bcc tape_bit_first
        inx
        inc $9b
tape_bit_first
        jsr tape_pulse
        txa
        eor #1
        tax
        jmp tape_pulse

; Writes a block: A its leader in units of 256 short pulses, X the zero-page address of the pointer to its first
; byte, $AE/$AF the address after its last byte, Y the spaces that follow the bytes. The block is the leader and two
; copies, each a countdown, the bytes and the spaces, their checksum, a long pulse and 80 short ones. It looks at
; the STOP key after every 256 pulses of the leader but the last, and in every byte. It changes $AC/$AD.
tape_block
        sta $ab
        sty $be
        txa
        pha
; X is loaded before a loop of short pulses and not in it: two cycles more in the loop end each of its pulses a look of
; tape_edge later, and a leader's pulse passes its TAP value (ADR-1061).
tape_block_group
        ldy #0
        ldx #0
tape_block_short
        jsr tape_pulse
        dey
        bne tape_block_short
        dec $ab
        beq tape_block_first
        jsr tape_stop
        bne tape_block_group
tape_block_first
        lda #$89
tape_block_copy
        sta $a5
        pla
        pha
        tax
        lda $00,x
        sta $ac
        lda $01,x
        sta $ad
tape_block_count
        lda $a5
        jsr tape_byte
        dec $a5
        lda $a5
        and #$0f
        bne tape_block_count
        sta $a6
tape_block_byte
        lda $ac
        cmp $ae
        bne tape_block_more
        lda $ad
        cmp $af
        beq tape_block_spaces
tape_block_more
        ldy #0
        lda ($ac),y
        jsr tape_byte
        inc $ac
        bne tape_block_byte
        inc $ad
        bne tape_block_byte
tape_block_spaces
        lda $be
        sta $ab
        beq tape_block_sum
tape_block_space
        lda #$20
        jsr tape_byte
        dec $ab
        bne tape_block_space
tape_block_sum
        lda $a6
        jsr tape_byte
        ldx #2
        jsr tape_pulse
        ldy #80
        ldx #0
tape_block_gap
        jsr tape_pulse
        dey
        bne tape_block_gap
        lda #$09
        bit $a5
        bmi tape_block_copy
        pla
        rts

; Reads the STOP key and returns with the zero flag clear while it is up. When it is down, the transfer ends as
; tape_end says, and the routine that set $97 returns to its caller with carry set and A 0.
tape_stop
        jsr read_stop_row
        jsr $ffe1
        bne tape_stop_up
        ldx $97
        txs
        jsr tape_end
        lda #0
        jmp io_error
tape_stop_up
        rts

; Waits for the read line's next falling edge, FLAG1 of CIA 1, and returns the pulse that it ends: in A its count, a
; quarter of the cycles that timer B counted, and in X its kind, 0 short, 1 medium, 2 long, with the carry clear for a
; short one alone. A look at the line takes 7 cycles. Timer B times the pulse from $FFFF and stands for 17 cycles while
; it is read, with no branch among them. A count below the one in $92 is a short pulse and one below the one in $B1 a
; medium one (ADR-1054). When the timer counted 1,024 cycles or more, the count is $FF and the pulse long. A count of 0
; is a timer that has run out, 65,536 cycles after the last edge, since the code takes more than 4 cycles from one start
; of the timer to its next stop: the STOP key is looked at, and the pulse that ends the wait is long, with the count
; $FF. It changes A, X, Y and $A7.
tape_read_pulse
        ldy #0
tape_read_look
        lda #$12
tape_read_wait
        bit $dc0d
        beq tape_read_wait
        .cerror (>tape_read_wait) != (>*), "tape_read_wait crosses a page, so a look at the read line takes 8 cycles"
        lda #$08
        sta $dc0f
        ldx $dc07
        lda $dc06
        pha
        lda #$19
        sta $dc0f
        pla
        cpx #$fc
        bcs tape_read_near
        lda #0                  ; 1,024 cycles or more: the count $FF
        tax
tape_read_near
        stx $a7
        lsr $a7
        ror a
        lsr $a7
        ror a
        eor #$ff                ; the timer counts down, the count up
        bne tape_read_edge
        jsr tape_stop
        ldy #2
        bne tape_read_look
tape_read_edge
        cpy #0
        beq tape_read_kind
        lda #$ff
tape_read_kind
        ldx #2
        cmp $b1
        bcs tape_read_told
        dex
        cmp $92
        bcs tape_read_told
        dex
tape_read_told
        rts

; A the count of a pulse that read short in a search: the next pulse is short when its count is less than a quarter
; above this one, whatever the tape's speed (ADR-1054). A count above 204 wraps the sum, which starts the run anew: no
; tape that reads has so long a short pulse. It keeps the count in $A4 for tape_read_first, and changes A and $92.
tape_read_leader
        sta $a4
        lsr a
        lsr a
        adc $a4
        sta $92
        rts

; Reads a byte: its marker, a long pulse and a medium one, then eight bits from bit 0 up and the parity bit, each a
; short and a medium pulse, the short one first for a 0. Returns with carry clear and the byte in A, or with carry set
; when the pulses are no byte or the parity bit is wrong. tape_read_first reads the first byte behind a run of short
; pulses, with A the count of the pulse behind the run, which it takes for the byte's long pulse: it reads the medium
; pulse, sets $92 halfway between the count of the run's last pulse, in $A4, and the medium one's, and $B1 halfway
; between the medium one's and the long one's, and reads the bits (ADR-1054). Each looks at the STOP key once, and
; changes A, X, Y, $9B, $A3, $A4 and $BD; tape_read_first also $92 and $B1. Behind pulses that were no byte $A3 is not
; 0, and tape_read_byte first passes the pulses up to the next long one, which it takes for its byte's long pulse. With
; carry set, X is $FF only behind a long pulse and a short one, which end a copy's data (ADR-1060).
tape_read_byte
        jsr tape_read_pulse
        cpx #2
        beq tape_read_mark
        lda $a3
        bne tape_read_byte
tape_read_bad
        inc $a3
        sec
        rts
tape_read_mark
        jsr tape_read_pulse
        dex
        beq tape_read_bits
        bne tape_read_bad
tape_read_first
        sta $a3
        jsr tape_read_pulse
        tay
        clc
        adc $a3
        ror a
        sta $b1
        tya
        clc
        adc $a4
        ror a
        sta $92
tape_read_bits
        jsr tape_stop
        lda #1
        sta $9b
        lda #9
        sta $a3
tape_read_bit
        jsr tape_read_pulse
        stx $a4
        jsr tape_read_pulse
        txa
        eor $a4
        cmp #1
        bne tape_read_bad
        lsr $a4
        bcc tape_read_zero
        inc $9b
tape_read_zero
        dec $a3
        beq tape_read_parity
        ror $bd
        jmp tape_read_bit
tape_read_parity
        lda $9b
        lsr a
        lda $bd
        rts

; Reads a copy of the block that tape_read_block reads: A the countdown's first byte. It sets $AC/$AD from the
; pointer whose zero-page address $B0 holds, and goes on in tape_read_copy.
tape_read_start
        ldx $b0
        ldy $00,x
        sty $ac
        ldy $01,x
        sty $ad
        jmp tape_read_copy

        .send

        .section tape_text

tape_words
tape_record
        .text "PRESS RECORD & PLAY ON TAPE"
        .byte 0
tape_play
        .text $0d, "PRESS PLAY ON TAPE" ; on a new row, and SAVE's prompt at the cursor (ADR-1055)
        .byte 0
tape_ok
        .text "OK", $0d         ; a program's next text begins on a row of its own (ADR-1048)
        .byte 0
tape_searching
        .text "SEARCHING"
        .byte 0
tape_found
        .text "FOUND "
        .byte 0

        .send

        .section tape_copy

; Finds a copy's countdown and reads the copy: A the countdown's first byte, $89 or $09, $AC/$AD the address of the
; copy's first byte, $AE/$AF the address after its last and $BE the mode, as tape_read_block takes it. A countdown is
; the nine bytes behind 16 or more short pulses in a row, so a block's own bytes are never taken for one. A first
; copy's countdown is looked for until it comes. A second copy's is given up when 256 short pulses stand in a row,
; which is the next block's leader. A first copy notes its bytes that can't be read, and a second copy behind noted
; bytes gives those and passes the others, as tape_copy_byte says; the checksum, $A6, is the exclusive-or of the bytes
; taken from both. Returns with carry clear and A 0 when the block is whole, with $10 in $9C when a compared byte
; differed from memory; or with carry set and A $20 when every byte is taken and the checksum is wrong, 0 when noted
; bytes are left, the copy is given up or no second copy came (ADR-1060). It looks at the STOP key at each pulse before
; the countdown and once in each byte, and changes A, X, Y, $9C, $9E, $9F, $A5, $A6, $AB, $AC/$AD, the log and what
; tape_read_byte does. In the search a pulse is short as tape_read_leader says, and the first one is too, with $FF in
; $92 and $B1, unless its count is $FF; the pulse behind the run begins the countdown's first byte, which
; tape_read_first reads. So it also changes $92 and $B1.
tape_read_copy
        sta $a5
tape_copy_seek
        ldx #$ff                ; the next pulse reads short unless it counts $FF
        stx $92
        stx $b1
        inx
        stx $ab
tape_copy_pulse
        jsr tape_stop
        jsr tape_read_pulse
        bcs tape_copy_other
        jsr tape_read_leader
        inc $ab
        bne tape_copy_pulse
        dec $ab
        lda $a5
        bmi tape_copy_pulse
        bpl tape_copy_bad
tape_copy_other
        ldy $ab
        cpy #16
        bcc tape_copy_seek
        ldy $a5
        sty $ab
        jsr tape_read_first
        bcs tape_copy_seek
tape_copy_count
        cmp $ab
        bne tape_copy_seek
        dec $ab
        lda $ab
        and #$0f
        beq tape_copy_bytes
        jsr tape_read_byte
        bcc tape_copy_count
        bcs tape_copy_seek
tape_copy_bytes
        sta $9f
        ldy $9e                 ; a second copy behind noted bytes keeps the checksum and $9C of the first
        beq tape_copy_fresh
        bit $a5
        bpl tape_copy_next
tape_copy_fresh
        sta $a6
        sta $9e
        sta $9c
tape_copy_next
        lda $ac
        cmp $ae
        lda $ad
        sbc $af
        bcs tape_copy_last
        jsr tape_copy_byte
        bcs tape_copy_step
        ldy #0
        bit $be
        bmi tape_copy_took
        bvs tape_copy_compare
        sta ($ac),y
        bvc tape_copy_took
tape_copy_compare
        cmp ($ac),y
        beq tape_copy_took
        ldx #$10
        stx $9c
tape_copy_took
        eor $a6
        sta $a6
tape_copy_step
        inc $ac
        bne tape_copy_next
        inc $ad
        bne tape_copy_next
tape_copy_last
        jmp tape_copy_sum
tape_copy_bad
        lda #0
        sec
        rts

        .send

        .section tape_file

; Reads a block of the tape: A the mode, $00 to store its bytes, $40 to compare them with memory and $80 to drop
; them, X the zero-page address of the pointer to the block's first byte and $AE/$AF the address after its last. The
; caller has set $97 and called tape_start, and calls tape_end. It finds the next first copy and reads it, and reads
; the second copy unless the first gave the block whole. Returns with carry clear and A 0, or $10 when a byte differed
; from memory; or, when the two copies don't give the block, with carry set and A $10, or $30 when every byte was taken
; and the checksum is wrong (ADR-1060). Through tape_stop it returns as that routine says. It changes A, X, Y, $B0, $BE
; and what tape_read_copy does.
tape_read_block
        sta $be
        stx $b0
        lda #$ff
        sta $dc06
        sta $dc07
        lda #$19
        sta $dc0f
        lda #$89
        jsr tape_read_start
        bcc tape_read_done
        lda #$09
        jsr tape_read_start
        bcc tape_read_done
        ora #$10
        rts
tape_read_done
        lda $9c
        rts

; Puts the address that load_tape's caller gave, kept in $C1/$C2, in $C3/$C4: a program of type $03 that the search
; passes leaves its own start there. It changes A.
tape_target
        lda $c1
        sta $c3
        lda $c2
        sta $c4
        rts

        .send

        .section tape_text

; In a second copy behind noted bytes, with A a byte that read: carry clear when its address, $AC/$AD, is the log's
; next entry, at $9F, which then moves on, and carry set when it isn't. It keeps A, and changes X, Y and $9F.
tape_byte_noted
        ldy $9f
        cpy $9e
        bcs tape_byte_other
        ldx $0101,y
        cpx $ad
        bne tape_byte_miss
        ldx $0100,y
        cpx $ac
        bne tape_byte_miss
        inc $9f
        inc $9f
tape_byte_miss
        cpy $9f                 ; carry clear only when $9F moved on
tape_byte_other
        rts

        .send

        .section tape_byte

; Reads the byte at $AC/$AD of the copy that tape_read_copy reads: carry clear and the byte in A when the block takes
; it, carry set when it doesn't. A first copy, bit 7 of $A5 set, takes each byte that reads and notes the others. A
; second copy takes the same when no byte is noted, $9E 0, and is given up at a byte that can't be read; behind noted
; bytes it takes the noted ones and passes the others. A copy whose data end early is given up (ADR-1060).
tape_copy_byte
        jsr tape_read_byte
        bcc tape_byte_read
        inx                     ; X $FF: the copy's data have ended
        beq tape_byte_out
tape_byte_read
        bit $a5
        bmi tape_byte_first
        ldy $9e
        beq tape_byte_whole
        bcs tape_byte_done
        jmp tape_byte_noted
tape_byte_first
        bcc tape_byte_done
        jmp tape_byte_note
tape_byte_whole
        bcc tape_byte_done
tape_byte_out
        jmp tape_byte_quit
tape_byte_done
        rts

        .send

        .section tape_note

; Notes the byte at $AC/$AD of a first copy: its address goes to the log at $0100, low byte first, at $9E, and carry
; is set. With 30 bytes noted, or with the stack pointer below $44, where the stack could reach the log, it gives the
; copy up instead. It changes A, X, Y and $9E.
tape_byte_note
        ldy $9e
        cpy #60
        bcs tape_byte_full
        tsx
        cpx #$44
        bcs tape_byte_room
tape_byte_full
        jmp tape_byte_quit
tape_byte_room
        lda $ac
        sta $0100,y
        lda $ad
        sta $0101,y
        iny
        iny
        sty $9e
        rts

        .send

        .section tape_sum

; The end of a copy: the checksum is a byte of the copy like the others, at the address behind the block's last. Then
; the block is whole when no noted byte is left, $9F being $9E, and the checksum of the bytes taken, $A6, is 0. It
; returns as tape_read_copy says.
tape_copy_sum
        jsr tape_copy_byte
        bcs tape_copy_check
        eor $a6
        sta $a6
tape_copy_check
        lda $9e
        cmp $9f
        bne tape_copy_short
        lda $a6
        cmp #1
        bcc tape_copy_done
        lda #$20
tape_copy_done
        rts
tape_copy_short
        jmp tape_copy_bad

        .send

        .section tape_find

; Gives up the copy of which tape_copy_byte reads a byte, in place of that routine's return: no byte stays noted, and
; tape_read_copy returns to its caller with carry set and A 0. A second copy that follows is then read whole.
tape_byte_quit
        ldy #0
        sty $9e
        pla
        pla
        jmp tape_copy_bad

        .send

        .section tape_load

; LOAD and VERIFY on device 1, from ls_check: $93 is 0 for a load and 1 for a verify, and $C3/$C4 the address to load a
; program of type $01 to when bit 0 of the secondary address is clear (ADR-1049). Returns with carry clear, the status
; in $90 and the address after the last byte in X and Y; or with carry set, with A 5 and bit 7 of the status set when an
; end-of-tape header ends the search (ADR-1048), and through tape_stop with A 0. It changes $AC-$AF, $C1-$C4 and what
; tape_read_block does.
load_tape
        tsx
        stx $97
        lda #0
        sta $90
        ldx #tape_play - tape_words
        jsr tape_prompt
        lda $b7
        beq load_tape_any
        ldx #ls_searching - ls_words
        jsr ls_message
        bit $9d
        bpl load_tape_start
        ldy #0                  ; the name asked for, of which the message shows 16 characters (ADR-1048)
load_tape_name
        lda ($bb),y
        jsr print_screen
        iny
        cpy #16
        beq load_tape_start
        cpy $b7
        bne load_tape_name
        beq load_tape_start
load_tape_any
        ldx #tape_searching - tape_words
        jsr tape_message
load_tape_start
        lda $c3                 ; $C1/$C2: the caller's address, for tape_target
        sta $c1
        lda $c4
        sta $c2
        jsr tape_start
load_tape_next
        jsr tape_target
        jsr tape_read_header
        bcs load_tape_done
        jsr tape_match
        ldx #$c3                ; the program's block, stored, compared or, when its name doesn't match, dropped
        jsr tape_read_block
        bit $be
        bmi load_tape_next
load_tape_done
        sta $90
        jsr tape_end
        lda $90
        bmi load_tape_none
        ldx $ae
        ldy $af
        clc
        rts
load_tape_none
        lda #5
        jmp io_error

; The wait behind FOUND, with the screen on and the motor off as tape_end leaves them: until a key of the STOP key's row
; is down, whose state is in $91, the Commodore key, CTRL, the left arrow, SPACE, 1, 2 or Q, or until ten seconds have
; passed (ADR-1048). $9B counts 150 steps of 4 jiffies each, and one that the first look may count at once; not $AB,
; which RS-232's receiver has, whose interrupts are on here. It looks at the STOP key all the while, begins the
; transfer again and changes A, X, $9B and $A5.
tape_pause
        lda #151
        sta $9b
tape_pause_look
        jsr tape_stop
        ldx $91
        inx
        bne tape_pause_over
        lda $a2
        and #$fc
        cmp $a5
        beq tape_pause_look
        sta $a5
        dec $9b
        bne tape_pause_look
tape_pause_over
        jmp tape_start

        .send

        .section tape_header

; Reads blocks into the buffer that $B2/$B3 points to until one is a program's header or the end-of-tape header
; (ADR-1048). A data file's header, type $04, prints FOUND and its name, as tape_show does, and is passed like the
; file's blocks and every other block that is no header. For a program's header, type $01 or $03, it returns with carry
; clear, $C3/$C4 the address that the program loads to, and $AE/$AF the address after its last byte there. $C3/$C4
; becomes the header's address when the type is $03 or bit 0 of the secondary address is set, and else stays (ADR-1049).
; Otherwise carry is set and A is the status: what tape_read_block returned for a block that can't be read, and $80
; for the end-of-tape header, type $05. Through tape_stop it returns as that routine says.
tape_read_header
        clc
        lda $b2
        adc #TAPE_HEADER
        sta $ae
        lda $b3
        adc #0
        sta $af
        lda #0
        ldx #$b2
        jsr tape_read_block
        bcs tape_header_done
        ldy #0
        lda ($b2),y
        cmp #5
        beq tape_header_last
        cmp #4
        beq tape_header_data
        and #$fd
        cmp #1
        bne tape_read_header
        ldy #3                  ; $AE/$AF: the program's length. The cmp found 1, so carry is set for the sbc
        lda ($b2),y
        ldy #1
        sbc ($b2),y
        sta $ae
        ldy #4
        lda ($b2),y
        ldy #2
        sbc ($b2),y
        sta $af
        ldy #0                  ; bit 1 of the type or bit 0 of the secondary address: the header's address
        lda ($b2),y
        lsr a
        ora $b9
        lsr a
        bcc tape_header_target
        iny
        lda ($b2),y
        sta $c3
        iny
        lda ($b2),y
        sta $c4
tape_header_target
        clc
        lda $ae
        adc $c3
        sta $ae
        lda $af
        adc $c4
        sta $af
        clc
        rts
tape_header_data
        jsr tape_show
        jmp tape_read_header
tape_header_last
        lda #$80
        sec
tape_header_done
        rts

        .send

        .section tape_find

; Leaves the address of the name in the header at ($B2) in $AC/$AD. When bit 7 of $9D is set, it also ends the transfer,
; which turns the screen on and the motor off, prints FOUND and the name's 16 characters, waits in tape_pause and begins
; the transfer again. It changes A, X, Y and what tape_pause does. Through tape_stop it returns as that routine says.
tape_show
        clc                     ; $AC/$AD: the name's place in the header
        lda $b2
        adc #TAPE_NAME_AT
        sta $ac
        lda $b3
        adc #0
        sta $ad
        bit $9d
        bpl tape_show_end
        jsr tape_end
        ldx #tape_found - tape_words
        jsr tape_print
        ldy #0
tape_show_next
        lda ($ac),y
        jsr print_screen
        iny
        cpy #16
        bne tape_show_next
        jmp tape_pause
tape_show_end
        rts

; Prints FOUND and the header's name as tape_show does, and compares the name asked for, $B7 characters at ($BB), with
; it: it matches when the header's begins with it, 16 characters at most. Returns in A the mode in which
; tape_read_block reads the program: $80 for another name. A match prints LOADING or VERIFYING, when bit 7 of $9D is
; set, and returns $00 for a load and $40 for a verify. It changes X, Y and $AC/$AD.
tape_match
        jsr tape_show
        ldy #0
tape_match_next
        cpy $b7
        beq tape_match_found
        lda ($bb),y
        cmp ($ac),y
        bne tape_match_other
        iny
        cpy #16
        bne tape_match_next
tape_match_found
        ldx #ls_loading - ls_words
        lda $93
        beq tape_match_say
        ldx #ls_verifying - ls_words
        lda #$40
tape_match_say
        pha
        jsr ls_message
        pla
        rts
tape_match_other
        lda #$80
        rts

        .send
