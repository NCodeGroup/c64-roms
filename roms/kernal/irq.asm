; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The interrupt handler: docs/designs/own-roms/kernal.md, section "Interrupts".

; The deck's motor, for the handler, while a key of the deck is down or the motor runs: A's bit 4 is set for a key
; down. Returns in A what $C0 becomes. With no key down, the motor goes off and $C0 is 0. With one down, the motor
; goes on while $C0 is 0; any other value leaves the motor to the program that wrote it.
irq_deck
        and #$10
        beq irq_deck_off
        lda $c0
        bne irq_deck_end
        lda $01
        and #$df
        sta $01
        lda #0
irq_deck_end
        rts
irq_deck_off
        lda $01
        ora #$20
        sta $01
        lda #0
        rts

; The tape's LOAD and VERIFY, the section tape_load of kernal/tape.asm: a lease of 132 bytes (ADR-1033).
tape_load_lease
        .dsection tape_load
tape_load_end
        .cerror * - tape_load_lease > 132, "tape_load passes its lease of 132 bytes"

; The handler: the clock, the cursor, the deck's motor, the keyboard, then the release of the CIA's interrupt. It uses
; neither $AC/$AD nor $AE/$AF, and calls nothing below $E000. The cursor blinks while $CC is 0: every 20 interrupts it
; flips the character at the cursor and its colour, keeping the original in $CE and, for the colour, in $0287.
#anchor $ea31
irq_handler
        jsr udtim
        lda $cc
        bne irq_keys
        dec $cd
        bne irq_keys
        lda #20
        sta $cd
        ldy $d3
        lda $cf
        bne irq_cursor_back
        lda ($d1),y             ; the reversed phase begins
        sta $ce
        eor #$80
        sta ($d1),y
        lda ($f3),y
        sta $0287
        lda $0286
        sta ($f3),y
        lda #1
        sta $cf
        bne irq_keys
irq_cursor_back
        lda $ce                 ; the reversed phase ends
        sta ($d1),y
        lda $0287
        sta ($f3),y
        lda #0
        sta $cf
irq_keys
        lda $01                 ; A is 0 with no key of the deck down, bit 4 at 1, and its motor off, bit 5 at 1
        and #$30
        eor #$30
        beq irq_interlock
        jsr irq_deck
irq_interlock
        sta $c0
        jsr scan_keyboard
        jmp irq_release

; A program that handles the interrupt itself ends here, with A, X and Y on the stack: reading CIA 1's register
; releases the interrupt.
#anchor $ea7e
irq_release
        lda $dc0d

#anchor $ea81
irq_exit
        pla
        tay
        pla
        tax
        pla
        rti
