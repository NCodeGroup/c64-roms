; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; BASIC's LOAD and VERIFY: docs/designs/own-roms/kernal.md, section "Layout", and docs/designs/own-roms/basic.md,
; section "I/O Statements". The other I/O statements are in roms/kernal/basic_calls.asm.

; VERIFY and LOAD: VERCK is 1 or 0. After a VERIFY, status bit 4, a difference, and bit 1, a read time-out, are the
; error; after a LOAD, every bit but 6 is.
basic_verify
        lda #1
        bne load_go
basic_load
        lda #0
load_go
        sta VERCK
        jsr basic_quiet
        jsr basic_params
        lda VERCK
        ldx TXTTAB
        ldy TXTTAB+1
        jsr $ffd5
        bcs load_error
        lda VERCK
        beq load_done
        lda CQSTAT
        and #$12
        beq verify_ok
        ldx #28
        jmp ERROR
verify_ok
        jsr CRDO
        lda #"O"
        jsr OUTDO
        lda #"K"
        jsr OUTDO
        jmp CRDO
load_done
        lda CQSTAT
        and #$bf
        beq load_good
        ldx #29
        jmp ERROR
load_good
        lda CURLIN+1
        cmp #$ff
        bne load_run
        stx VARTAB
        sty VARTAB+1
        lda #<REDDY
        ldy #>REDDY
        jsr STROUT
        jmp FINI
load_run
        jsr STXTPT
        jsr LNKPRG
        jsr RESTOR
        jsr STKINI
        jmp NEWSTT
load_error
        jmp basic_io_error
