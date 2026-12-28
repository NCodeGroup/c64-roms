; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; BASIC's I/O statements at the addresses programs call: docs/designs/own-roms/kernal.md, section "Layout", and
; docs/designs/own-roms/basic.md, section "I/O Statements". roms/kernal/basic_params.asm goes on.

        #anchor $e0f9

; A KERNAL error, where a program jumps with the error number in A: A not 0 is ERROR with X = A, A 0 is the STOP key.
; 240 is no error: RS-232's OPEN or CLOSE moved the top of memory, and BASIC goes on as behind OPEN (ADR-1038).
basic_io_error
        tax
        beq basic_io_stop
        cmp #240
        beq basic_io_memory
        jmp ERROR
basic_io_memory
        jmp open_memory

; The STOP key: STOP with the carry set.
basic_io_stop
        sec
        jmp STOP

; BASIC's call of CHKIN: X comes back as it went in, because BASIC stores it in CHANNL after the call.
basic_chkin
        txa
        pha
        jsr $ffc6
        bcs basic_chk_error
        pla
        tax
        rts

; BASIC's call of CHKOUT: A comes back as it went in too, because CMD goes on into PRINT with the character behind its
; comma in A.
basic_chkout
        pha
        txa
        pha
        jsr $ffc9
        bcs basic_chkout_error
        pla
        tax
        pla
        rts

; An error of CHKOUT, or of CHKIN: drop the saved registers, keep the error number.
basic_chkout_error
        tax
        pla
        txa
basic_chk_error
        tax
        pla
        txa
        jmp basic_io_error

; BASIC's call of CHRIN.
basic_chrin
        jsr $ffcf
        bcs basic_io_error
        rts

; BASIC's call of CHROUT.
basic_chrout
        jsr $ffd2
        bcs basic_io_error
        rts

; BASIC's call of GETIN.
basic_getin
        jsr $ffe4
        bcs basic_io_error
        rts

; SYS: call the address with A, X, Y and the status from $030C-$030F and store all four back.
basic_sys
        jsr FRMNUM
        jsr GETADR
        lda #>(sys_back - 1)
        pha
        lda #<(sys_back - 1)
        pha
        lda $030f
        pha
        lda $030c
        ldx $030d
        ldy $030e
        plp
        jmp (LINNUM)

; Where the called routine returns to: store the registers and the status.
sys_back
        php
        sta $030c
        stx $030d
        sty $030e
        pla
        sta $030f
        rts

; The parameters of OPEN and CLOSE: the file number, then device, secondary address and name, each handed over as it is
; read.
open_params
        lda #0
        jsr $ffbd
        jsr GETBYT
        txa
        pha
        ldx #1
        ldy #0
        jsr $ffba
        jsr CHRGOT
        beq open_pull1
        jsr CHKCOM
        jsr GETBYT
        pla
        pha
        tay
        txa
        pha
        tya
        ldy #0
        jsr $ffba
        jsr CHRGOT
        beq open_pull2
        jsr CHKCOM
        jsr GETBYT
        txa
        tay
        pla
        tax
        pla
        jsr $ffba
        jsr CHRGOT
        beq open_params_end
        jsr CHKCOM
        jsr FRMEVL
        jsr FRESTR
        ldx INDEX
        ldy INDEX+1
        jmp $ffbd
open_pull2
        pla
open_pull1
        pla
open_params_end
        rts

; OPEN: reads its parameters and goes on into open_go.
        #anchor $e1be
basic_open
        jsr open_params

; Opens the file that SETNAM and SETLFS have set, for OPEN and for a program that jumps here. open_end, in
; roms/kernal/basic_io.asm, prints an error or has BASIC's memory follow an open on device 2.
        .cerror * != $e1c1, "open_go is not at $E1C1"
open_go
        jsr $ffc0
        jmp open_end

; CLOSE: reads the parameters OPEN has, uses the file number alone and goes on into close_go.
basic_close
        jsr open_params
        lda $b8

; Closes the file whose number is in A, for CLOSE and for a program that calls here: close_memory, in
; roms/kernal/basic_io.asm, goes on with MEMTOP in X and Y. MEMTOP leaves A alone.
        .cerror * != $e1cc, "close_go is not at $E1CC"
close_go
        sec
        jsr $ff99
        jmp close_memory
