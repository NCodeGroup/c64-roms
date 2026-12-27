; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The command N, which would write to the disk: docs/designs/own-roms/dos1541.md, section "The command channel".
; `command` in dos1541.asm comes here, and command_set there ends the command. The code stands behind the bus's and the
; disk's, so it moves none of their loops in its page.

; N: the error of a fault in its form, else 26, since the DOS writes nothing.
new_disk
        jsr new_form
        bcs new_error
        lda #26
new_error
        jmp command_set

; The form of N: carry clear when it is right, and the disk's name is then the characters pat_at up to pat_end of
; cmd_buf, or carry set and the error in A. X walks from the letter to the name's end. Y counts the colons passed, up to
; two, and pat_at is the place of the last of them: what stands before the first isn't read, and a name that holds a
; colon is what follows it. An open uses pat_at and pat_end too, but none runs while a command is pending.
new_form
        ldx #0
        ldy #0
new_walk
        inx
        cpx pending
        beq new_walk_end
        lda cmd_buf,x
        cmp #$3a
        beq new_colon
        cpy #0
        beq new_walk
        cmp #$2c
        bne new_walk
        beq new_walk_end
new_colon
        cpy #2
        beq new_walk
        iny
        stx pat_at
        bne new_walk
new_walk_end
        cpy #0
        beq new_no_name
        stx pat_end
; The spaces at the name's start, then those at its end, are no part of it.
new_start
        inc pat_at
        ldy pat_at
        cpy pat_end
        bcs new_no_name
        lda cmd_buf,y
        cmp #$20
        beq new_start
new_end
        ldy pat_end
        lda cmd_buf-1,y
        cmp #$20
        bne new_length
        dec pat_end
        bne new_end
new_length
        lda pat_end
        sec
        sbc pat_at
        cmp #17
        bcs new_bad
; X is at the comma behind the name, or at the command's end. Behind the comma stands nothing, or an id of two
; characters, and what follows them isn't read: one character is the fault.
        cpx pending
        beq new_right
        inx
        cpx pending
        beq new_right
        inx
        cpx pending
        beq new_bad
new_right
        clc
        rts
new_no_name
        lda #34
        sec
        rts
new_bad
        lda #30
        sec
        rts
