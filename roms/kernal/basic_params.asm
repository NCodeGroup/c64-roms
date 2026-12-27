; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The parameters of BASIC's LOAD, SAVE and VERIFY, at the address programs call with the text after a SYS, and SAVE:
; docs/designs/own-roms/kernal.md, section "Layout", and docs/designs/own-roms/basic.md, section "I/O Statements".

        #anchor $e1d4

; The name, device and secondary address of LOAD, SAVE and VERIFY, handed to the KERNAL as each is read.
basic_params
        lda #0
        jsr $ffbd
        lda #0
        ldx #1
        ldy #0
        jsr $ffba
        jsr CHRGOT
        beq params_done
        jsr FRMEVL
        jsr FRESTR
        ldx INDEX
        ldy INDEX+1
        jsr $ffbd
        jsr CHRGOT
        beq params_done
        jsr CHKCOM
        jsr GETBYT
        txa
        pha
        lda #0
        tay
        jsr $ffba
        jsr CHRGOT
        beq params_pull
        jsr CHKCOM
        jsr GETBYT
        txa
        tay
        pla
        tax
        lda #0
        jmp $ffba
params_pull
        pla
params_done
        rts

; Turns the KERNAL's messages off when a program runs LOAD, SAVE or VERIFY.
basic_quiet
        ldx CURLIN+1
        inx
        beq basic_quiet_end
        lda #0
        sta $9d
basic_quiet_end
        rts

; SAVE: the program from TXTTAB to VARTAB.
basic_save
        jsr basic_quiet
        jsr basic_params
        lda #TXTTAB
        ldx VARTAB
        ldy VARTAB+1
        jsr $ffd8
        bcs loadsave_error
        rts
loadsave_error
        jmp basic_io_error
