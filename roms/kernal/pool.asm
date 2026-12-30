; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The small routines: docs/designs/own-roms/kernal.md, section "Channels" (its first bullet) and section "The
; Screen" (its last line).

setlfs
        sta $b8
        stx $ba
        sty $b9
        rts

setnam
        sta $b7
        stx $bb
        sty $bc
        rts

setmsg
        sta $9d
        rts

settmo
        sta $0285
        rts

memtop
        bcc memtop_set
        ldx $0283
        ldy $0284
        rts
memtop_set
        stx $0283
        sty $0284
        rts

membot
        bcc membot_set
        ldx $0281
        ldy $0282
        rts
membot_set
        stx $0281
        sty $0282
        rts

iobase
        ldx #$00
        ldy #$dc
        rts

; The tape's pulses, bytes and blocks, the section tape_line of kernal/tape.asm: a lease of 420 bytes (ADR-1004).
tape_line_lease
        .dsection tape_line
tape_line_end
        .cerror * - tape_line_lease > 420, "tape_line passes its lease of 420 bytes"

; RS-232's channel routines, the section rs_channel of kernal/rs232.asm: a lease of 280 bytes (ADR-1004), here by
; ADR-1022. readst is there.
rs_channel_lease
        .dsection rs_channel
rs_channel_end
        .cerror * - rs_channel_lease > 280, "rs_channel passes its lease of 280 bytes"

; RS-232's NMI handler, the section rs_nmi of kernal/rs232.asm: a lease of 300 bytes (ADR-1004) and the 50 spare ones of
; this region (ADR-1062).
rs_nmi_lease
        .dsection rs_nmi
rs_nmi_end
        .cerror * - rs_nmi_lease > 350, "rs_nmi passes its lease of 300 bytes and the 50 spare ones"

; RS-232's CHROUT, the section rs_io of kernal/rs232.asm: a lease of 170 bytes (ADR-1004).
rs_io_lease
        .dsection rs_io
rs_io_end
        .cerror * - rs_io_lease > 170, "rs_io passes its lease of 170 bytes"
