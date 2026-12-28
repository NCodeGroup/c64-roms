; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; A close and an open kept as pending work: docs/designs/own-roms/dos1541.md, sections "The pending command" and "The
; pending open". This file is included behind the code that is timed where it stands, so it moves none of it (ADR-1045).

; A close's byte (serve_byte in bus.asm): marks the slot of `channel`, when it has one. A close of the channel that the
; pending open opens is kept with the open, in bit 6 of `pending`: that channel has no slot yet, or one the open frees,
; and the open's end marks the slot it takes (open_take).
close_mark
        jsr find_slot
        bcs close_mark_open
        lda #1
        sta slot_closing,x
close_mark_open
        lda pending
        bpl close_mark_done
        lda channel
        cmp open_chan
        bne close_mark_done
        lda #$c0
        sta pending
close_mark_done
        rts

; The UNLISTEN of an open (serve_byte in bus.asm): the open is pending from here on, as a command is. Bit 7 of `pending`
; is set, the channel and the count of the name's bytes are kept in variables of their own, and the bytes stay in
; cmd_buf. A name's first byte has waited for the work that was pending (serve_listen in bus.asm). An open with no name
; has no byte to wait at, so the work its UNLISTEN finds pending runs here to its end, with CA1's interrupt off: ATN
; going low then drops nothing, and is served when that work is whole. $1800 is 0 meanwhile, so the hardware and not
; the ROM holds DATA: with ATNA clear it pulls DATA while ATN is low, which keeps the accept of the UNLISTEN on the bus
; and answers an ATN that is pulled again, and it lets go the moment ATN goes high, as a drive that neither listens nor
; talks must within 1000 us (iec.md, "Under ATN"). Behind that work the open is made pending and the loop of the bytes
; under ATN is left: its return address comes off the stack, and ATN is read once CA1's flag is cleared and its
; interrupt is on again. Low, it is served from serve_atn's top, which sets ATNA before a byte is taken. High, serve_end
; runs the open with the bus released, and ATN going low behind the read sets the flag and interrupts the open as
; anywhere. Back in that loop, such an ATN would find bus_receive waiting for a byte with ATNA clear: the hardware would
; hold DATA, and the C64 would wait for "ready for data" for good.
open_keep
        lda opening
        beq open_forget
        lda pending
        beq open_kept
        lda #$02
        sta $180e
        lda #0
        sta $1800
        jsr work
        lda #$02
        sta $180d
        lda #$82
        sta $180e
        jsr open_kept
        pla
        pla
        lda $1800
        bmi open_atn
        jmp serve_end
open_atn
        jmp serve_atn
open_kept
        lda channel
        sta open_chan
        lda cmd_len
        sta open_len
        lda #$80
        sta pending
open_forget
        lda #0
        sta cmd_len
        sta opening
        rts
