; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; BASIC's LOAD and VERIFY, and what OPEN and CLOSE do for BASIC's memory: docs/designs/own-roms/kernal.md, section
; "Layout", and docs/designs/own-roms/basic.md, section "I/O Statements". The other I/O statements are in
; roms/kernal/basic_calls.asm.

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
        bcs basic_error_go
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

; LOAD, VERIFY, OPEN and CLOSE branch here with the KERNAL's error number in A, OPEN also with 240.
basic_error_go
        jmp basic_io_error

; open_go goes on here behind the KERNAL's OPEN: a set carry is an error, but for 240, which basic_io_error sends to
; open_memory (ADR-1038). After an open on device 2, for which ADR-1006 takes RS-232's buffers from the top of memory,
; BASIC takes a MEMTOP below MEMSIZ into MEMSIZ, and in either case clears what CLR clears and closes no file. CLEARV
; ends as CLR does, in STKINI, which keeps the statement's return address.
open_end
        bcs basic_error_go
open_memory
        lda $ba
        cmp #2
        bne memory_end
        sec
        jsr $ff99
        cpx MEMSIZ
        tya
        sbc MEMSIZ+1
        bcc open_clear
        ldx MEMSIZ
        ldy MEMSIZ+1
open_clear
        stx MEMSIZ
        sty MEMSIZ+1
        stx FRETOP
        sty FRETOP+1
        jmp CLEARV

; close_go goes on here with the file's number in A and MEMTOP in X and Y. When MEMSIZ holds MEMTOP before the KERNAL
; closes the file and MEMTOP is higher after, as when RS-232's buffers go, MEMSIZ takes the new MEMTOP (ADR-1006). A
; MEMSIZ that a program set itself stays. A set carry is an error, but for 240 (ADR-1038).
close_memory
        cpx MEMSIZ
        bne close_held
        cpy MEMSIZ+1
close_held
        php
        jsr $ffc3
        bcc close_closed
        cmp #240
        bne basic_error_go
close_closed
        plp
        bne memory_end
        sec
        jsr $ff99
        cpx MEMSIZ
        tya
        sbc MEMSIZ+1
        bcc memory_end
        stx MEMSIZ
        sty MEMSIZ+1
memory_end
        clc
        rts
