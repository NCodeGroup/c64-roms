; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The channels: docs/designs/own-roms/kernal.md, section "Channels". Each routine a vector leads to stands at its
; published default, clrchn behind a jmp there, and the other routines fill the room between them.

; The keyboard buffer's first character for device 0 and, through getin_rs behind chrin, the RS-232 channel's next one
; for device 2; otherwise as chrin.
#anchor $f13e
getin
        lda $99
        bne getin_other
        jsr key_get
        clc
        rts
getin_other
        cmp #2
        bne chrin
        jmp getin_rs

; One character from the input device; X and Y are kept.
#anchor $f157
chrin
        txa
        pha
        tya
        pha
        lda $99
        beq chrin_keyboard
        cmp #3
        beq chrin_screen
        bcc chrin_rs
        lda $90
        beq chrin_bus
        lda #$0d
        bne chrin_done
; Device 2, the RS-232 channel, which was then the last I/O used: rs_getin, of kernal/rs232.asm, gives its next
; character. CHRIN waits for one that is not null, as INPUT# needs it (ADR-1006), while the channel has buffers, and
; RUN/STOP with RESTORE ends the wait.
chrin_rs
        sta $02a5
chrin_rs_wait
        jsr rs_getin
        bne chrin_done
        lda $f8
        bne chrin_rs_wait
        beq chrin_done
chrin_bus
        jsr acptr
        jmp chrin_done
chrin_keyboard
        jsr line_input
        jmp chrin_done
chrin_screen
        jsr screen_input
chrin_done
        sta $ac
        pla
        tay
        pla
        tax
        lda $ac
        clc
        rts

; GETIN on device 2 goes on here: one character or, from an empty buffer, a null, with no wait.
getin_rs
        sta $02a5
        txa
        pha
        tya
        pha
        jsr rs_getin
        jmp chrin_done

; Back to the keyboard and the screen, after telling the serial bus's devices to stop.
clrchn
        lda $9a
        cmp #4
        bcc clrchn_input
        jsr unlsn
clrchn_input
        lda $99
        cmp #4
        bcc clrchn_end
        jsr untlk
clrchn_end
        lda #3
        sta $9a
        lda #0
        sta $99
        clc
        rts

; The character in A to the output device; A, X and Y are kept.
#anchor $f1ca
chrout
        pha
        lda $9a
        cmp #3
        bne chrout_bus
        pla
        jmp print_screen
chrout_bus
        txa
        pha
        tya
        pha
        tsx
        lda $0103,x
; Device 2 is the RS-232 channel: it was the last I/O used, and the character goes on in rs_chrout, of kernal/rs232.asm.
        ldy $9a
        cpy #2
        bne chrout_serial
        sty $02a5
        jsr rs_chrout
        jmp chrout_end
chrout_serial
        jsr ciout
chrout_end
        pla
        tay
        pla
        tax
        pla
        clc
        rts

; X the logical number: the keyboard and the screen become the input device, a serial device is told to talk, and
; device 2, the RS-232 channel, was then the last I/O used and goes on in rs_chkin, of kernal/rs232.asm.
#anchor $f20e
chkin
        txa
        jsr find_file
        bcs chk_not_open
        lda $0263,x
        beq chkin_local
        cmp #3
        beq chkin_local
        bcc chkin_rs
        pha
        lda $026d,x
        pha
        lda $0263,x
        jsr talk
        pla
        jsr tksa
        lda $90
        bmi chk_absent_pop
        pla
        sta $99
        clc
        rts
chkin_local
        sta $99
        clc
        rts
chkin_rs
        sta $99
        sta $02a5
        jmp rs_chkin

; What chkin and chkout end in when no device answers and for a number that isn't open.
chk_absent_pop
        pla
        lda #5
        jmp io_error
chk_not_open
        lda #3
        jmp io_error

; X the logical number: the screen becomes the output device, and so does device 2, the RS-232 channel, which was then
; the last I/O used. A serial device is told to listen, and the keyboard is an error.
#anchor $f250
chkout
        txa
        jsr find_file
        bcs chk_not_open
        lda $0263,x
        beq chkout_not_output
        cmp #3
        beq chkout_screen
        bcc chkout_rs
        pha
        lda $026d,x
        pha
        lda $0263,x
        jsr listen
        pla
        jsr second
        lda $90
        bmi chk_absent_pop
        pla
        sta $9a
        clc
        rts
chkout_rs
        cmp #2
        bne chkout_not_output
        sta $02a5
chkout_screen
        sta $9a
        clc
        rts
chkout_not_output
        lda #7
        jmp io_error

; A the logical number: a number that isn't open is no error. The last file moves into the closed one's place. A file on
; device 2 goes on in rs_close, of kernal/rs232.asm.
#anchor $f291
close
        jsr find_file
        bcs close_missing
        lda $0263,x
        cmp #4
        bcc close_local
        txa
        pha
        lda $0263,x
        jsr listen
        pla
        pha
        tax
        lda $026d,x
        and #$0f
        ora #$e0
        jsr second
        jsr unlsn
        pla
        tax
close_remove
        ldy $98
        dey
        lda $0259,y
        sta $0259,x
        lda $0263,y
        sta $0263,x
        lda $026d,y
        sta $026d,x
        dec $98
close_missing
        clc
        rts
close_local
        cmp #2
        bne close_remove
        jsr close_remove
        jmp rs_close

; Looks for the logical number in A among the open files: carry clear and X the file's place, or carry set.
find_file
        ldx $98
find_next
        dex
        bmi find_none
        cmp $0259,x
        bne find_next
        clc
        rts
find_none
        sec
        rts

; Ends the channels with the error number in A: when bit 6 of $9D is set it prints $0D, I/O ERROR # and the digit
; first. Returns with carry set and the number in A.
io_error
        pha
        lda $9d
        and #$40
        beq io_error_end
        lda #$0d
        jsr print_screen
        ldx #0
io_error_text
        lda io_error_words,x
        jsr print_screen
        inx
        cpx #io_error_words_end - io_error_words
        bne io_error_text
        pla
        pha
        clc
        adc #$30
        jsr print_screen
io_error_end
        jsr clrchn
        pla
        sec
        rts

io_error_words
        .text "I/O ERROR #"
io_error_words_end

; Closes every file, telling no device, then goes on into clrchn_entry.
#anchor $f32f
clall
        lda #0
        sta $98

; The published default of ($0322): 23 bytes lie from here to open, and clrchn takes 28.
#anchor $f333
clrchn_entry
        jmp clrchn

; The logical file, device and secondary address in $B8, $BA and $B9, with the file name in $B7 and $BB/$BC. Device 2
; goes on in rs_open, of kernal/rs232.asm.
#anchor $f34a
open
        lda #0
        sta $90
        lda $b8
        beq open_not_input
        jsr find_file
        bcc open_is_open
        lda $98
        cmp #10
        bcs open_too_many
        lda $ba
        cmp #1
        beq open_absent
        ldx $98
        lda $b8
        sta $0259,x
        lda $ba
        sta $0263,x
        lda $b9
        ora #$60
        sta $026d,x
        inc $98
        lda $ba
        cmp #4
        bcc open_local
        lda $b7
        beq open_done
        lda $ba
        jsr listen
        lda $90
        bmi open_absent
        lda $b9
        and #$0f
        ora #$f0
        jsr second
        lda $90
        bmi open_absent
        ldy #0
open_name
        tya
        pha
        lda ($bb),y
        jsr ciout
        pla
        tay
        iny
        cpy $b7
        bne open_name
        jsr unlsn
open_done
        clc
        rts
open_local
        cmp #2
        bne open_done
        jmp rs_open
open_not_input
        lda #6
        jmp io_error
open_is_open
        lda #2
        jmp io_error
open_too_many
        lda #1
        jmp io_error
open_absent
        lda #5
        jmp io_error
