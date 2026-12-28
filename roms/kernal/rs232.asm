; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; RS-232, device 2: docs/designs/own-roms/kernal.md, section "RS-232". Each .section is a lease of ADR-1004, and the
; file whose code ends the lease's region places it with .dsection. $02A1 is ENABL, the CIA 2 interrupts the channel
; uses, which is 0 while it uses none; $02A5 is not 0 while the channel was the last I/O used.

        .section rs_channel

; READST: A is the status. While $02A5 is not 0 it is RSSTAT, $0297, which the call sets to 0; otherwise it is $90.
readst
        lda $02a5
        bne readst_rs
        lda $90
        rts
readst_rs
        lda $0297
        pha
        lda #0
        sta $0297
        pla
        rts

        .send

        .section rs_tables

; The hold-off pair of ADR-1006: each routine of the serial bus calls rs_hold first and rs_release last, so no NMI of
; CIA 2 comes while it reads and writes $DD00. Both keep A, X, Y and the carry, and touch CIA 2 only while ENABL is
; not 0, so a program's own CIA 2 interrupts are left alone.
; rs_release reads $DD0D, which drops the interrupts that built up, and writes ENABL's bits back as the mask.
rs_release
        pha
        lda $02a1
        beq rs_done
        bit $dd0d
        ora #$80
        bne rs_mask
; rs_hold sets $02A5 to 0, since its caller is not the RS-232 channel, and masks every interrupt of CIA 2.
rs_hold
        pha
        lda #0
        sta $02a5
        lda $02a1
        beq rs_done
        lda #$7f
rs_mask
        sta $dd0d
rs_done
        pla
        rts

; The standard rates' values, clock / rate / 2 - 100: 50, 75, 110, 134.5, 150, 300, 600 and 1200 baud with NTSC's clock,
; then the same with PAL's (ADR-1006).
rs_rates_low
        .byte <$278f, <$1a3e, <$11c5, <$0e76, <$0ced, <$0645, <$02f0, <$0146
        .byte <$2618, <$1944, <$111a, <$0deb, <$0c70, <$0606, <$02d1, <$0137
rs_rates_high
        .byte >$278f, >$1a3e, >$11c5, >$0e76, >$0ced, >$0645, >$02f0, >$0146
        .byte >$2618, >$1944, >$111a, >$0deb, >$0c70, >$0606, >$02d1, >$0137

        .send
