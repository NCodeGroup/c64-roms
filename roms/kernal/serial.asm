; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The serial bus: docs/designs/own-roms/iec.md (all sections) and docs/designs/own-roms/kernal.md, sections "Layout"
; and "Channels". CIA 2 port A ($DD00): bit 3 pulls ATN, bit 4 CLK, bit 5 DATA; bit 6 reads 1 while CLK is high and
; bit 7 while DATA is high. $94 bit 7 and $95 hold a byte CIOUT keeps back; $A3 is the byte on its way, $A4 the byte
; being received, $A5 the last-byte flag. Three waits have no limit, each for a line that then stays as it is until
; the C64 goes on: iec_wait_ready, iec_send_ready and iec_send_acked. Every other wait is a counted loop, so the
; screen's stolen cycles only lengthen it. Every routine keeps X and Y.
; Each of the eight routines a program calls begins with rs_hold and ends with rs_release, of kernal/rs232.asm, which
; hold off CIA 2's NMIs while RS-232 uses them (ADR-1006): they stand before the bus's first edge and behind its last.
; A branch taken across a page costs a cycle more, and the figures below count none. With this code no branch crosses
; a page while listen stands from $EF09 to $EF0E; a change of the code's length moves that range (ADR-1022).
; line_ended stands between tape_file and the anchor, so tape_file has room for 248 of its lease's 270 bytes. The draft
; of the tape's read path fills 242 of them (ADR-1033).
        .cerror tape_file_lease + 242 + (* - line_ended) > $ef0e, "tape_file has room for fewer than 242 bytes"
#anchor $ef0e

; A the device: LISTEN. The command byte goes out under ATN, which stays low for SECOND. It clears status bits 0 and
; 7: bit 6, the end of the last read, bit 1, its read time-out, and bit 4, a VERIFY's difference, stay for LOAD's close.
listen
        jsr rs_hold
        ora #$20
        pha
        lda #$7e
        bne iec_command
; A the device: TALK. It clears the whole status: a new read begins, and CHRIN reads the bus only while it is 0.
talk
        jsr rs_hold
        ora #$40
        pha
        lda #0
; The command byte on the stack, A the mask the status is ANDed with once a held byte has gone out.
iec_command
        pha
        bit $94
        bpl iec_command_free
        lda $95
        clc
        jsr iec_send
        lda #0
        sta $94
iec_command_free
        pla
        and $90
        sta $90
        jsr iec_clk_pull
        jsr iec_atn_pull
        jsr iec_data_rel
        lda #225
        jsr iec_delay
        jsr iec_bus_read
        bpl iec_present
        pla
; No device holds DATA: status bit 7, with ATN and CLK released. SECOND comes here too.
iec_absent
        lda $90
        ora #$80
        sta $90
        jsr iec_atn_rel
        jsr iec_clk_rel
        jmp rs_release
iec_present
        pla
        clc
        jsr iec_send
        jmp rs_release

; A the whole byte to send to the listener, with ATN low: the secondary address. ATN is released after it, and
; 1000 us later the listener still holds DATA while every other device has let go. Status bit 7 when DATA is high:
; nobody took the listener's role, and CLK is released.
second
        jsr rs_hold
        clc
        jsr iec_send
        jsr iec_atn_rel
        lda #225
        jsr iec_delay
        jsr iec_bus_read
        bmi iec_absent
        jmp rs_release

; A the whole byte to send to the talker: the secondary address, then the turnaround with interrupts off.
; Status bit 7 when no device pulls CLK within 255 looks, 33 cycles apart: nobody took the talker's role.
tksa
        jsr rs_hold
        clc
        jsr iec_send
        sei
        tya
        pha
        jsr iec_data_pull
        jsr iec_atn_rel
        jsr iec_clk_rel
        ldy #255
iec_turn_look
        jsr iec_bus_read
        and #$40
        beq iec_turned
        dey
        bne iec_turn_look
        lda $90
        ora #$80
        sta $90
        jsr iec_data_rel
iec_turned
        pla
        tay
        cli
        jmp rs_release

; A a data byte: it is held back until the next one comes, or UNLSN sends it as the last.
ciout
        jsr rs_hold
        pha
        bit $94
        bpl iec_hold
        lda $95
        clc
        jsr iec_send
iec_hold
        lda #$80
        sta $94
        pla
        sta $95
        jmp rs_release

; The held byte goes out with EOI, then UNLISTEN.
unlsn
        jsr rs_hold
        bit $94
        bpl iec_unlsn_bare
        lda $95
        sec
        jsr iec_send
        lda #0
        sta $94
iec_unlsn_bare
        lda #$3f
        bne iec_release

; UNTALK.
untlk
        jsr rs_hold
        lda #$5f
; A the command: CLK, then ATN, the byte, ATN released, and after 100 us CLK and DATA released.
iec_release
        pha
        jsr iec_clk_pull
        jsr iec_atn_pull
        jsr iec_data_rel
        pla
        clc
        jsr iec_send
        jsr iec_atn_rel
        lda #22
        jsr iec_delay
        jsr iec_clk_rel
        jsr iec_data_rel
        jmp rs_release

; Reads a byte from the talker: A is the byte. Status bit 6 marks the last one; bit 1 is a read time-out, which
; returns 13 with bit 6 set as well: the talker sent nothing after the EOI answer, and DATA is pulled, or a bit used
; up its looks at the port, and DATA stays released, since a pull would accept a byte that was not read. The
; RESTORE key's NMI, which sei doesn't mask, can hide a bit, and the count ends that byte.
acptr
        jsr rs_hold
        sei
        txa
        pha
        tya
        pha
iec_wait_ready
        jsr iec_bus_read
        and #$40
        bne iec_ready
        cli
        nop
        sei
        jmp iec_wait_ready
; Looks for CLK low 30 times, 11 cycles apart, the first look 14 cycles after DATA is released: 329 cycles from it
; to iec_clk_low_none. Then the byte is the last: DATA is pulled 26 cycles later, 369 cycles after it was released,
; and held 102 cycles, and 30 more looks follow, the first of them 12 cycles after the release. The bus gives the
; listener's EOI response time 200 us at least and 250 us typically, with no maximum: the 329 cycles are this
; ROM's own figure, and iec.md gives its reasons.
iec_ready
        jsr iec_data_rel
        ldy #30
        jsr iec_clk_low_wait
        bcc iec_bits
        jsr iec_data_pull
        lda $90
        ora #$40
        sta $90
        lda #11
        jsr iec_delay
        ldy #30
        jsr iec_data_rel
        jsr iec_clk_low_wait
        bcc iec_bits
        jsr iec_data_pull
; The read time-out: status bits 1 and 6, and 13 as the byte.
iec_lost
        lda $90
        ora #$42
        sta $90
        lda #13
        sta $a4
        bne iec_got
iec_bits
        ldx #8
; Y counts the looks of one bit, 255 for its two waits together. A look is one read of the port, 13 cycles while it
; waits for CLK high and 11 while it waits for CLK low: a talker may hold CLK 60 us each way, 59 cycles on PAL, and the
; screen stops the CPU for 40 of them. The read that sees CLK high has the bit too, which the talker set 20 us or more
; before (ADR-1032).
iec_bit
        ldy #0
iec_bit_high
        dey
        beq iec_lost
        lda $dd00
        asl a
        bpl iec_bit_high
        ror $a4
iec_bit_low
        dey
        beq iec_lost
        bit $dd00
        bvs iec_bit_low
        dex
        bne iec_bit
        jsr iec_data_pull
iec_got
        pla
        tay
        pla
        tax
        cli
        lda $a4
        jmp rs_release

; A the byte, carry set to send it as the last one. Waits for the listener without limit and serves no interrupt:
; one between CLK going high and the wait below would hide the listener's answer to EOI.
iec_send
        sta $a3
        lda #0
        rol a
        sta $a5
        txa
        pha
        tya
        pha
        sei
        jsr iec_clk_rel
iec_send_ready
        jsr iec_bus_read
        bpl iec_send_ready
        lda $a5
        bne iec_send_eoi
        lda #11
        jsr iec_delay
        jmp iec_send_bits
iec_send_eoi
        ldy #0
; DATA alone, in one read: a look every 11 cycles sees an answer of 60 cycles past a bad line.
iec_send_ack
        lda $dd00
        bpl iec_send_acked
        dey
        bne iec_send_ack
        lda $90
        ora #$01
        sta $90
        jmp iec_send_end
; The talker pulls CLK within 60 us of the answer's end, 59 cycles on PAL: a look every 7 cycles and the pull in line
; take 18 at most, and 58 with the 40 of the screen's stop.
iec_send_acked
        lda $dd00
        bpl iec_send_acked
        ora #$10
        sta $dd00
iec_send_bits
        jsr iec_clk_pull
        ldx #8
iec_send_bit
        lsr $a3
        bcc iec_send_zero
        jsr iec_data_rel
        jmp iec_send_set
iec_send_zero
        jsr iec_data_pull
iec_send_set
        lda #15
        jsr iec_delay
        jsr iec_clk_rel
        lda #18
        jsr iec_delay
        jsr iec_clk_pull
        jsr iec_data_rel
        dex
        bne iec_send_bit
        ldy #40
iec_send_taken
        jsr iec_bus_read
        bpl iec_send_end
        dey
        bne iec_send_taken
        lda $90
        ora #$01
        sta $90
iec_send_end
        lda #22
        jsr iec_delay
        pla
        tay
        pla
        tax
        cli
        rts

; Y looks at most, one read of the port each and 11 cycles apart, which is Y times 11 less 1 cycles from the first
; look to iec_clk_low_none: carry clear when CLK went low.
iec_clk_low_wait
        bit $dd00
        bvc iec_clk_low_seen
        dey
        bne iec_clk_low_wait
iec_clk_low_none
        sec
        rts
iec_clk_low_seen
        clc
        rts

; A the port's value, read until two reads agree.
iec_bus_read
        lda $dd00
        cmp $dd00
        bne iec_bus_read
        ora #0
        rts

; A times 5 cycles plus 13, from the jsr to the next instruction; A is not 0.
iec_delay
        sec
iec_delay_loop
        sbc #1
        bne iec_delay_loop
        rts

iec_atn_pull
        lda $dd00
        ora #$08
        sta $dd00
        rts

iec_atn_rel
        lda $dd00
        and #$f7
        sta $dd00
        rts

iec_clk_pull
        lda $dd00
        ora #$10
        sta $dd00
        rts

iec_clk_rel
        lda $dd00
        and #$ef
        sta $dd00
        rts

iec_data_pull
        lda $dd00
        ora #$20
        sta $dd00
        rts

iec_data_rel
        lda $dd00
        and #$df
        sta $dd00
        rts

; The end of the serial bus's code, where the test that no branch crosses a page stops: it stays the file's last line.
serial_end
