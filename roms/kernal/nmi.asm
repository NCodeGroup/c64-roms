; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The NMI: docs/designs/own-roms/kernal.md, section "Interrupts".

#anchor $fe43
        sei
        jmp ($0318)

#anchor $fe47
nmi_entry
        jmp nmi_default

; The end of a tape copy, the section tape_sum of kernal/tape.asm: a lease of 28 bytes (ADR-1060).
tape_sum_lease
        .dsection tape_sum
tape_sum_end
        .cerror * - tape_sum_lease > 28, "tape_sum passes its lease of 28 bytes"

; The BRK vector and the RESTORE key's way out: the vectors, the chips and the screen start again, then BASIC's warm
; start.
#anchor $fe66
warm_start
        jsr restor
        jsr ioinit
        jsr screen_init
        cli
        jmp ($a002)

; RS-232's hold-off pair and its rates, the section rs_tables of kernal/rs232.asm: a lease of 50 bytes (ADR-1004), the 8
; that ADR-1006 adds for the pair's test of ENABL and 5 of the 15 spare bytes that ADR-1033 leaves behind them.
rs_tables_lease
        .dsection rs_tables
rs_tables_end
        .cerror * - rs_tables_lease > 63, "rs_tables passes its lease of 50 bytes, the 8 of ADR-1006 and 5 spare ones"

#anchor $febc
        pla
        tay
        pla
        tax
        pla
        rti

; Reads $DD0D, hands over to a cartridge that signs $8004, and otherwise starts again when STOP is down. The read comes
; right behind the push of A: RS-232's handler, rs_nmi, has done both when it finds an NMI that CIA 2 did not raise, and
; goes on at nmi_passed, so one NMI reads $DD0D once (ADR-1047).
nmi_default
        pha
        lda $dd0d
nmi_passed
        txa
        pha
        tya
        pha
        ldx #4
nmi_cart
        lda $8004,x
        cmp cart_signature,x
        bne nmi_stop
        dex
        bpl nmi_cart
        jmp ($8002)
nmi_stop
        jsr read_stop_row
        jsr $ffe1
        beq nmi_restart
        jmp $febc
nmi_restart
        jmp warm_start

; The tape's words and its look for a byte in the log, the section tape_text of kernal/tape.asm: a lease of 96 bytes
; (ADR-1004, ADR-1060).
tape_text_lease
        .dsection tape_text
tape_text_end
        .cerror * - tape_text_lease > 96, "tape_text passes its lease of 96 bytes"
