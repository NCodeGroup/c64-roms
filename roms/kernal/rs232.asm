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

; OPEN on device 2, behind open in kernal/channel.asm, which has put the file into the table. The name's first four
; characters go to $0293-$0296: the control register, the command register and the user rate, low byte first. A
; character the name lacks is 0, and so are RSSTAT and the locations behind it, up to the buffers' four indices at
; $029B-$029E: both buffers are empty. Before that rs_quiet ends what the channel of an earlier OPEN sends.
rs_open
        jsr rs_quiet
        ldy #11
rs_open_store
        lda #0
        cpy #4
        bcs rs_open_none
        cpy $b7
        bcs rs_open_none
        lda ($bb),y
rs_open_none
        sta $0293,y
        dey
        bpl rs_open_store
; $0298, the word length: 8 less the number in bits 6 and 5 of the control register, 0 to 3. The two shifts and the two
; turns bring it down to bits 1 and 0 and leave the carry clear. The sum, 5 to 8, is the same in decimal mode.
        lda $0293
        and #$60
        asl a
        asl a
        rol a
        rol a
        eor #3
        adc #5
        sta $0298
; The rate's value, its low byte to A and its high byte to Y. Bits 3-0 of the control register are its code: 1 to 8 are
; the standard rates of rs_rates_low and rs_rates_high, 8 for NTSC and then 8 for PAL, 0 is the user rate when the name
; has more than two characters, and every other code is 50 baud, the first of the 8 (ADR-1006).
        lda $0293
        and #$0f
        tax
        dex
        bpl rs_open_code
        lda $0295
        ldy $0296
        ldx $b7
        cpx #3
        bcs rs_open_cell
rs_open_fifty
        ldx #0
rs_open_code
        cpx #8
        bcs rs_open_fifty
        lda $02a6
        beq rs_open_look
        txa
        ora #8
        tax
rs_open_look
        lda rs_rates_low,x
        ldy rs_rates_high,x
; $0299/$029A, the length of a bit: 2 * (value + 100) cycles, in 16 bits. The sum is binary for a caller in decimal mode
; too, which gets that mode back.
rs_open_cell
        php
        cld
        clc
        adc #100
        bcc rs_open_double
        iny
rs_open_double
        plp
        asl a
        sta $0299
        tya
        rol a
        sta $029a
; $0318 gets the channel's NMI handler.
        lda #<rs_nmi
        sta $0318
        lda #>rs_nmi
        sta $0319
; The buffers: while $F8 is 0 there are none, and the 512 bytes below the top of memory become RIBUF, $F7/$F8, and below
; it ROBUF, $F9/$FA. A call that moves the top of memory returns 240 with the carry set (ADR-1038), and one that leaves
; it alone ends at rs_chkin_end, with the carry clear.
        lda $f8
        bne rs_chkin_end
        ldx $0284
        dex
        stx $f8
        dex
        stx $fa
        stx $0284
        lda $0283
        sta $f7
        sta $f9
rs_moved
        lda #240
        sec
        rts

; CLOSE of a file on device 2, behind close in kernal/channel.asm, which has taken it out of the table: rs_quiet ends
; what the channel sends, RTS, bit 1 of $DD01, goes high, $0318 gets its default, $FE47, and the buffers' 512 bytes go
; back while $F8 is not 0.
rs_close
        jsr rs_quiet
        lda $dd01
        ora #$02
        sta $dd01
        lda #<nmi_entry
        sta $0318
        lda #>nmi_entry
        sta $0319
        lda $f8
        beq rs_chkin_end
        inc $0284
        inc $0284
        lda #0
        sta $f8
        sta $fa
        beq rs_moved

; Ends at once what the channel sends and receives. ENABL gets 0 first: behind that an NMI of CIA 2 changes nothing,
; so none undoes what follows. Both timers stop, BITTS, $B4, gets 0, CIA 2's interrupts are masked, and NXTBIT, $B5,
; and Sout, bit 2 of $DD00, go high, as between two characters.
rs_quiet
        lda #0
        sta $02a1
        sta $dd0e
        sta $dd0f
        sta $b4
        lda #$7f
        sta $dd0d
        lda #$04
        sta $b5
        ora $dd00
        sta $dd00
        rts

; CHKIN on device 2, behind chkin in kernal/channel.asm, which has made it the input device. The first one turns the
; receiver on (ADR-1006): bit 4 of ENABL gets 1 and FLAG's interrupt is let through, so that the next falling edge of
; Sin is a start bit for rs_nmi. A flag that an earlier edge left makes one false start at most, which the first sample
; ends. Nothing is turned on while bit 4 or bit 1 of ENABL is 1, since the receiver is on then, or while $0319 holds the
; page of the default handler, $FE47: RUN/STOP with RESTORE puts it there, and an NMI of CIA 2 would act as RESTORE.
; That page is the KERNAL's, so no handler of a program's own stands in it.
rs_chkin
        lda $02a1
        and #$12
        bne rs_chkin_end
        lda $0319
        cmp #>nmi_entry
        beq rs_chkin_end
        lda #$10
        bne rs_listen_on
; rs_nmi goes back to waiting for a start bit here, behind a character's stop bit or an edge that no start bit follows:
; timer B stops, bit 1 of ENABL gives way to bit 4, and FLAG's interrupt is let through. X and Y are kept.
rs_listen
        lda #0
        sta $dd0f
        lda #$12
rs_listen_on
        jsr rs_turn
        lda #$90
        sta $dd0d
rs_chkin_end
        clc
        rts
        .cerror (>rs_nmi) == (>nmi_entry), "rs_nmi is in the default handler's page, which rs_chkin and rs_chrout test"

; Turns bits of ENABL round: rs_flip bits 4 and 1, between waiting for a start bit and receiving, and rs_turn the bits
; in A. The sender changes bit 0 with inc and dec, which no NMI comes inside, but this read and this write are two
; instructions. The sender's last NMI, which sets bit 0 to 0 and stops timer A, can come between them, and the write
; then sets bit 0 again, with no sender left to clear it. So while timer A doesn't run, bit 0 gets 0 behind the write.
; The bit is 1 only while the timer runs: rs_chrout starts the timer before it sets the bit, and rs_nmi_next sets the
; bit to 0 before it stops the timer, since an NMI of the receiver's can come between those two. No NMI of CIA 2 comes
; inside the last two changes here, since timer A is stopped and every caller has FLAG's interrupt masked and timer B
; stopped.
rs_flip
        lda #$12
rs_turn
        eor $02a1
        sta $02a1
        lda $dd0e
        lsr a
        bcs rs_turned
        lsr $02a1
        asl $02a1
rs_turned
        rts

        .send

        .section rs_tables

; The hold-off pair of ADR-1006: each routine of the serial bus calls rs_hold first and rs_release last, so no NMI of
; CIA 2 comes while it reads and writes $DD00. A transfer on the tape calls them in tape_start and tape_end, so none
; comes while a pulse is timed. Both keep A, X, Y and the carry, and touch CIA 2 only while ENABL is not 0, so a
; program's own CIA 2 interrupts are left alone.
; rs_hold sets $02A5 to 0, since its caller is not the RS-232 channel. While ENABL is not 0 it goes on in rs_hold_wait,
; of the lease rs_io, which masks every interrupt of CIA 2 once no character is on its way (ADR-1051).
rs_hold
        pha
        lda #0
        sta $02a5
        lda $02a1
        beq rs_done
        jmp rs_hold_wait
; rs_release reads $DD0D, which drops the interrupts that built up, and writes ENABL's bits back as the mask.
rs_release
        pha
        lda $02a1
        beq rs_done
        bit $dd0d
        ora #$80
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

        .section rs_nmi

; The NMI handler that rs_open puts in $0318 (ADR-1006). It reads $DD0D, which lets CIA 2's line go. With bit 7 clear
; CIA 2 did not ask: the NMI goes on at nmi_passed, behind the default handler's own read of $DD0D and with A on the
; stack as that handler has it there, so RESTORE works as with no channel open. One NMI reads $DD0D once (ADR-1047): a
; second read would clear the bit of a timer A that ran out since the first, and nothing would write the next bit.
; Otherwise the handler works on the bits that are also set in ENABL, $02A1, and keeps them on the stack: bit 0 is
; timer A, the sender's, and bits 4 and 1 are the receiver's, whose part follows the sender's at rs_nmi_done. An
; interrupt leaves the decimal mode as the program has it, and a sum below would come out wrong in it, so the handler
; ends it, and rti gives it back.
rs_nmi
        pha
        lda $dd0d
        bmi rs_nmi_cia
        jmp nmi_passed
rs_nmi_cia
        cld
        and $02a1
        pha
        lsr a
        bcc rs_nmi_done
; A bit's length has passed. NXTBIT, $B5, which is $04 or 0, goes to Sout, bit 2 of $DD00: the same instructions write
; every bit, so each is as late behind its interrupt as the one before it. Then the next bit is made ready. BITTS, $B4,
; is the character's place (ADR-1053): 11 while it waits for its start bit. The interrupt that puts the start bit on the
; line counts it down to 10, and the handler gives it at once the word length plus 2. Then, as each bit is made ready,
; it goes from there down to 3 for the data bits, 2 for the parity bit, 1 for the first of two stop bits and 0 for the
; last or only one. Below 0 the last stop bit is on the line.
        lda $dd00
        and #$fb
        ora $b5
        sta $dd00
        dec $b4
        bmi rs_nmi_next
        lda $b4
        cmp #3
        bcc rs_nmi_tail
        cmp #10
        bne rs_nmi_data
; The start bit is on the line. The word length is in $0298, and the compare has set the carry, the 1 that makes 2. The
; parity bit is made in ROPRTY, $BD, bit by bit from 0. It begins here because a transfer on the tape uses $BD, and one
; can come before the start bit, but not behind it (ADR-1051).
        lda $0298
        adc #1
        sta $b4
        lda #0
        sta $bd
; The next data bit is the lowest bit of RODATA, $B6: the bits above the word length are never sent. Bit 2 of ROPRTY is
; the number of 1 bits so far, modulo 2. The parity bit and the stop bits go through rs_nmi_ready too, behind which
; nothing reads ROPRTY until the next start bit.
rs_nmi_data
        lsr $b6
        lda #0
        rol a
        asl a
        asl a
rs_nmi_ready
        sta $b5
        eor $bd
        sta $bd
rs_nmi_done
        pla
        and #$12
        bne rs_in
        pla
        rti
; The last data bit or a parity bit or the first of two stop bits is on the line, and A is BITTS. At 2 the parity bit
; is next while bit 5 of the command register, $0294, is 1. Bits 7 and 6 say which: 00 odd, 01 even, 10 mark and 11
; space. Odd and even take the data's 1 bits and mark and space a 0, and odd and mark turn it round. ROPRTY is 0 or 4,
; so the bpl is always taken.
rs_nmi_tail
        cmp #2
        bne rs_nmi_stop
        lda #$20
        bit $0294
        beq rs_nmi_no_parity
        bmi rs_nmi_fixed
        lda $bd
        bpl rs_nmi_turn
rs_nmi_fixed
        lda #0
rs_nmi_turn
        bvs rs_nmi_ready
        eor #$04
        bpl rs_nmi_ready
; A stop bit is next. BITTS leaves out the parity bit's place when there is none, and the first of two stop bits' while
; bit 7 of the control register, $0293, is 0.
rs_nmi_no_parity
        dec $b4
rs_nmi_stop
        bit $0293
        bmi rs_nmi_stop_bit
        dec $b4
rs_nmi_stop_bit
        lda #$04
        bne rs_nmi_ready
; BITTS is below 0: the last stop bit is on the line. With no character between RODBS, $029D, and RODBE, $029E, the stop
; bit first gets its length, where BITTS is $FF. At the interrupt behind it timer A's interrupt is masked, bit 0 of
; ENABL goes to 0, and then the timer stops and BITTS gets 0. An NMI of the receiver's can come between any two of
; these, and rs_turn, inside it, sets bit 0 to 0 itself once the timer has stopped: a dec behind that would spoil the
; receiver's bits.
rs_nmi_next
        tya
        pha
        ldy $029d
        cpy $029e
        bne rs_nmi_take
        ldy $b4
        iny
        beq rs_nmi_y
        lda #$01
        sta $dd0d
        dec $02a1
        lda #0
        sta $dd0e
        sta $b4
rs_nmi_y
        pla
        tay
        jmp rs_nmi_done
; The next character comes out of ROBUF at RODBS, and its start bit is next.
rs_nmi_take
        lda ($f9),y
        sta $b6
        inc $029d
        lda #0
        sta $b5
        lda #11
        sta $b4
        bne rs_nmi_y

; The receiver (ADR-1006), behind the sender's part, on the bits that this NMI found. The read of $DD0D let CIA 2's
; line go, so an NMI of the sender's can come inside this part, as one of the receiver's can inside the sender's.
; Bit 4 is FLAG, the falling edge of Sin that begins a start bit. FLAG's interrupt is masked. Until then a second edge,
; as a line that bounces makes it, raises an NMI inside this one, behind the nop at the latest, which starts the
; character: bit 4 of ENABL is 0 then, and this NMI has nothing left to do. Otherwise bit 4 of ENABL gives way to bit 1,
; and BITCI, $A8, the place of the next sample, gets $41, the start bit's. Then timer B starts with half the length of a
; bit, BAUDOF at $0299/$029A, less 128 cycles, about what the two NMIs take up to the read of Sin: the first sample
; falls near the middle of the start bit. The timer runs on, and its latch gets BAUDOF, which a running timer takes when
; it next runs out (the Programmer's Reference Guide, page 430), so each later sample comes a bit's length and one cycle
; behind the one before. The latch's high byte is written first: when an NMI of the sender's holds the low byte back
; until the timer has run out, the timer counts 256 cycles or more, never just a few. A bit of fewer than 256 cycles, a
; user value below 28, is not received.
rs_in
        and #$10
        beq rs_in_tick
        sta $dd0d
        nop
        and $02a1
        beq rs_in_out
        jsr rs_flip
        lda #$41
        sta $a8
        lda $029a
        sec
        sbc #1
        lsr a
        sta $dd07
        lda $0299
        ror a
        sta $dd06
        lda #$11
        sta $dd0f
        lda $029a
        sta $dd07
        lda $0299
        sta $dd06
        lda #$82
        sta $dd0d
        pla
        rti
; Bit 1 is timer B: Sin, bit 0 of $DD01, is sampled into the carry, and BITCI says which bit it is. The dec counts BITCI
; down before the tests, so they see one less than the value that ADR-1062 gives each bit: $40, with bit 6 at 1, for the
; start bit, the word length down to 1 for the data bits, 0 for the parity bit, or for the stop bit in a format without
; one, and $FF, below 0, for the stop bit behind a parity bit. RIDATA, $AA, takes a data bit in at its top, and bit 7 of
; RIPRTY, $AB, has the exclusive-or of the bits so far.
rs_in_tick
        lda $dd01
        lsr a
        dec $a8
        bmi rs_in_stop
        beq rs_in_parity
        bit $a8
        bvs rs_in_first
        ror $aa
        lda $aa
rs_in_sum
        eor $ab
rs_in_keep
        sta $ab
rs_in_out
        pla
        rti
; A high line was no start bit, and the receiver waits again. Behind a start bit BITCI gets the word length plus 1, and
; bit 7 of RIPRTY gets bit 6 of the command register, $0294: 0 for odd parity and 1 for even. The adc leaves the
; overflow flag clear.
rs_in_first
        bcs rs_in_none
        lda $0298
        adc #1
        sta $a8
        lda $0294
        asl a
        bvc rs_in_keep
rs_in_none
        jsr rs_listen
        pla
        rti
; With bit 5 of the command register clear there is no parity bit, and this is the stop bit. With bit 7 set the bit is
; mark's or space's, which isn't checked (the Programmer's Reference Guide, page 351), and $20 leaves bit 7 of RIPRTY at
; 0. Otherwise the sbc makes 0 of a high bit and a number with bit 7 set of a low one, and bit 7 of RIPRTY ends at 1
; when the parity is wrong. The sbc leaves the overflow flag clear.
rs_in_parity
        lda #$20
        bit $0294
        beq rs_in_no_parity
        bmi rs_in_keep
        sbc #$20
        bvc rs_in_sum
rs_in_no_parity
        sta $ab
; The stop bit, the first of two. Its level goes into bit 7 of RIPRTY, and the 1 for a wrong parity bit into bit 6. The
; receiver goes back to waiting for a start bit before the character is stored, so that the next one's edge finds it
; ready. Behind a low stop bit, as in a break, the line has to go high first, since FLAG takes a falling edge alone.
; While $F8 is 0 there is no buffer, and the character is dropped.
rs_in_stop
        ror $ab
        jsr rs_listen
        lda $f8
        beq rs_in_out
        tya
        pha
; The character's bits lie at the top of RIDATA: 8 less the word length shifts bring them down and make the unused ones
; 0.
        lda $aa
        ldy $0298
rs_in_shift
        cpy #8
        beq rs_in_store
        lsr a
        iny
        bne rs_in_shift
; The character goes into RIBUF at RIDBE, $029B, a place that is always free, also when something is wrong with it. A
; gets the bits of RSSTAT, $0297, that say what: for a low stop bit it is bit 1, framing, and with a character of 0, for
; which the cmp clears the carry, bit 7 too, break; for a wrong parity bit it is bit 0.
rs_in_store
        ldy $029b
        sta ($f7),y
        cmp #1
        lda #0
        bit $ab
        bmi rs_in_framed
        lda #$04
        ror a
        eor #$80
rs_in_framed
        bvc rs_in_place
        ora #$01
; RIDBE moves on, unless the next place is RIDBS, $029C: the buffer is full with 255 characters, this one is lost, and
; bit 2 of RSSTAT gets 1.
rs_in_place
        iny
        cpy $029c
        bne rs_in_room
        ora #$04
        dey
rs_in_room
        sty $029b
        ora $0297
        sta $0297
        pla
        tay
        pla
        rti

        .send

        .section rs_io

; CHROUT on device 2, behind chrout in kernal/channel.asm, which keeps X and Y for its caller: A the character. While
; $FA is 0 there is no buffer, and the character is dropped. Otherwise it goes into ROBUF at RODBE, $029E, a place that
; is always free, and the routine waits while the next place is RODBS, $029D: the buffer is full with 255 characters.
; rs_nmi makes room, and RUN/STOP with RESTORE ends the wait. The new RODBE hands the character to rs_nmi.
rs_chrout
        ldy $fa
        beq rs_chrout_end
        ldy $029e
        sta ($f9),y
        iny
rs_chrout_room
        cpy $029d
        beq rs_chrout_room
        sty $029e
; While bit 0 of ENABL is 1 the channel is sending, and rs_nmi takes the character. Otherwise timer A starts, unless
; $0319 holds the page of the default handler, $FE47, which rs_chkin tests for too. After RUN/STOP with RESTORE, which
; puts that handler in $0318, the characters stay in the buffer unsent (ADR-1006), and the next OPEN or CLOSE on device
; 2 drops them. Only when a program puts a handler of its own that goes on to rs_nmi in $0318 before that are they
; sent: the next CHROUT that finds room starts the timer.
; The latch is BAUDOF, $0299/$029A, less 1, since the timer counts from its latch to 0 (the Programmer's Reference
; Guide, page 430). The 1 comes off with dey, in Y, which chrout keeps for its caller: sbc would work in decimal mode
; for a caller that is in it. The timer runs on, bit 0 of ENABL gets 1 and the timer's interrupt is let through.
        lda $02a1
        lsr a
        bcs rs_chrout_end
        lda $0319
        cmp #>nmi_entry
        beq rs_chrout_end
        ldy $029a
        lda $0299
        bne rs_chrout_latch
        dey
rs_chrout_latch
        sty $dd05
        tay
        dey
        sty $dd04
        lda #$11
        sta $dd0e
        inc $02a1
        lda #$81
        sta $dd0d
rs_chrout_end
        rts

; GETIN on device 2, behind getin and chrin in kernal/channel.asm, which keep X and Y for their callers. A is the
; character in RIBUF at RIDBS, $029C, which moves on, and bit 3 of RSSTAT, $0297, gets 0. With RIDBS at RIDBE, $029B,
; the buffer is empty, and while $F8 is 0 there is none: A is 0 and bit 3 gets 1. The zero flag is set for a 0. RIDBS
; moves before RSSTAT is written, so a character that arrives between the two finds room.
rs_getin
        lda $f8
        beq rs_getin_none
        ldy $029c
        cpy $029b
        beq rs_getin_none
        lda ($f7),y
        tax
        inc $029c
        lda #$f7
        and $0297
rs_getin_status
        sta $0297
        txa
        rts
rs_getin_none
        ldx #0
        lda #$08
        ora $0297
        bne rs_getin_status

; rs_hold goes on here while ENABL is not 0: A is ENABL, and the caller's A is on the stack. While bit 0 of ENABL is 1
; the channel sends, and a hold-off must not begin inside a character, whose bits rs_nmi could then not write. So a
; character that rs_nmi has taken, with BITTS at 11, first gets its start bit: a call that follows another within a
; bit's length would otherwise hold it back each time. Then the routine waits while BITTS is below 11, which is from the
; start bit until the last stop bit is on the line (ADR-1053). It writes $7F to $DD0D, which masks every interrupt of
; CIA 2. An NMI raised as the mask is written is taken behind the nop at the latest, and the receiver's part of it lets
; FLAG's or timer B's interrupt through again, so the mask is written a second time. Then the routine looks once more.
; With a character begun after all, ENABL's bits go back as the mask and the wait goes on. So a hold-off begins while
; Sout is high between two characters, and only lengthens a stop bit (ADR-1051). RUN/STOP with RESTORE ends the wait, as
; it ends rs_chrout's.
rs_hold_wait
        php
        lsr a
        bcc rs_hold_mask
rs_hold_first
        lda $b4
        cmp #11
        beq rs_hold_first
rs_hold_flight
        lda $02a1
        lsr a
        bcc rs_hold_mask
        lda $b4
        cmp #11
        bcc rs_hold_flight
rs_hold_mask
        lda #$7f
        sta $dd0d
        nop
        sta $dd0d
        lda $02a1
        lsr a
        bcc rs_hold_held
        lda $b4
        cmp #11
        bcs rs_hold_held
        lda $02a1
        ora #$80
        sta $dd0d
        bne rs_hold_flight
rs_hold_held
        plp
        pla
        rts

        .send
