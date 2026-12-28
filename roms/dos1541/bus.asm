; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The drive's side of the serial bus: docs/designs/own-roms/iec.md (all sections) and
; docs/designs/own-roms/dos1541.md, sections "The Main Loop", "Receiving a byte" and "Sending a byte". VIA 1 port B
; ($1800): bit 0 reads 1 while DATA is low, bit 2 while CLK is low and bit 7 while ATN is low; bit 1 pulls DATA,
; bit 3 pulls CLK and bit 4 is ATNA. An output bit reads back as it was written, so a bit changes with a read, a
; mask and a write.

; The NMI, which never comes.
dos_rti
        rti

; The interrupt: ATN went low, CA1's active edge, while the interrupts were on, which they are only while a channel's
; buffer is filled from the disk (files.asm) and while the pending command runs (work in dos1541.asm). With ATN still
; low the filling or the command is dropped where it is: the stack is emptied, the two seconds before the motor goes
; off start again, and the main loop serves ATN, with the interrupts off as the interrupt left them. With ATN high
; again the filling or the command goes on, and only A was used.
atn_irq
        pha
        lda #$02
        sta $180d
        lda $1800
        bmi atn_drop
        pla
        rti
atn_drop
        ldx #$ff
        txs
        lda #0
        sta spin
        sta spin+1
        jmp main

; The bus's times are counts of this ROM's cycles, and a branch taken across a page costs a cycle more (MCS6500
; Microcomputer Family Programming Manual, MOS Technology, January 1976, page 67). So each piece the counts come from
; stands in an .alignblk block, which fills up to the next page with $FF where the piece would cross into it: bus_read
; to bus_rx_giveup, bus_send to send_end, serve_atn to serve_status and serve_byte to serve_open here, work in
; dos1541.asm, and find_slot and send_channel in files.asm. Code of another length before a piece then changes none of
; its counts, which dos1541.md, "The published timings", gives.

; A the port's value once two reads agree, with its flags.
        .alignblk 256, $ff
bus_read
        lda $1800
        cmp $1800
        bne bus_read
        ora #0
        rts

; A times 5 cycles plus 13, from the jsr to the next instruction; A is not 0.
bus_delay
        sec
bus_delay_loop
        sbc #1
        bne bus_delay_loop
        rts

; Receives a byte: carry clear and the byte in A, or carry set when it gave up. Under ATN it gives up when ATN goes
; high, otherwise when it goes low: every wait for CLK gives up when ATN changes, except the 27 looks of bus_rx_look,
; which run out. A look is one read of the port: the bus lets a talker hold CLK low for 20 us before a bit and high
; for 20 us, and a loop that reads until two reads agree takes 20 cycles or more a look, with 4 between its reads. The
; read that sees CLK high has the bit too, which the talker set 20 us or more before. In a bit the looks are 16 cycles
; apart while the drive waits for CLK high and 14 while it waits for CLK low; the first look for CLK low comes 15
; cycles after the one that saw CLK high, and the first for CLK high 21 after the one that saw CLK low. dos1541.md,
; "Receiving a byte", gives the reasons.
bus_receive
bus_rx_wait
        lda $1800
        eor under_atn
        bmi bus_rx_giveup
        and #$04
        bne bus_rx_wait
        ldy #27
        lda $1800
        and #$fd
        sta $1800
        lda #$04
; Looks for CLK low 27 times, 11 cycles apart, the first of them 2 cycles after the write that releases DATA: 296
; cycles from the first look to bus_rx_eoi. Then, with ATN high, the byte is the last: DATA is pulled 15 cycles later,
; 313 cycles after it was released, and held 85 cycles, from the write that pulls it to the write that releases it: the
; bus asks 80 us at least of an external device that listens, and a count of 11 would make exactly 80 cycles, with no
; room. The bus gives the listener's EOI response time 200 us at least and 250 us typically, with no maximum: the 296
; cycles are this ROM's own figure, and dos1541.md gives its reasons. Under ATN no byte is the last, and the looks run
; out into the wait for CLK low.
bus_rx_look
        bit $1800
        bne bus_rx_bits
        dey
        bne bus_rx_look
bus_rx_eoi
        lda under_atn
        bne bus_rx_clk_low
        lda $1800
        ora #$02
        sta $1800
        lda #12
        jsr bus_delay
        lda $1800
        and #$fd
        sta $1800
bus_rx_clk_low
        lda $1800
        eor under_atn
        bmi bus_rx_giveup
        and #$04
        beq bus_rx_clk_low
; The bits come into bus_byte from the top, each turned around, as the port reads 1 while DATA is low: the 1 that
; bus_byte starts with leaves it with the eighth.
bus_rx_bits
        lda #$80
        sta bus_byte
bus_rx_bit
        lda $1800
        eor under_atn
        bmi bus_rx_giveup
        lsr a
        and #$02
        bne bus_rx_bit
bus_rx_low
        lda $1800
        eor under_atn
        bmi bus_rx_giveup
        and #$04
        beq bus_rx_low
        ror bus_byte
        bcc bus_rx_bit
        lda $1800
        ora #$02
        sta $1800
        lda bus_byte
        eor #$ff
        clc
        rts
bus_rx_giveup
        sec
        rts
        .endalignblk

; Sends bus_byte, as the last one when `last` isn't 0: carry clear when the listener took it, carry set when ATN
; went low or nobody took it. It looks at ATN in every wait for DATA and once in each bit: that look and the count
; after it are the 70 us a bit's DATA is held before CLK is released.
        .alignblk 256, $ff
bus_send
        lda $1800
        and #$f7
        sta $1800
bus_tx_ready
        jsr bus_read
        bmi bus_tx_fail
        and #$01
        bne bus_tx_ready
        lda last
        beq bus_tx_more
bus_tx_eoi_low
        jsr bus_read
        bmi bus_tx_fail
        and #$01
        beq bus_tx_eoi_low
; The talker pulls CLK within 60 us of the answer's end: a look at DATA and ATN every 11 cycles, one read of the port
; each, and the pull right behind it take 30 at most.
bus_tx_eoi_high
        lda $1800
        bmi bus_tx_fail
        lsr a
        bcs bus_tx_eoi_high
        bcc bus_tx_clk
bus_tx_more
        lda #10
        jsr bus_delay
bus_tx_clk
        lda $1800
        ora #$08
        sta $1800
        ldx #8
bus_tx_bit
        lda $1800
        and #$fd
        lsr bus_byte
        bcs bus_tx_one
        ora #$02
bus_tx_one
        sta $1800
        jsr bus_read
        bmi bus_tx_fail
        lda #7
        jsr bus_delay
        lda $1800
        and #$f7
        sta $1800
        lda #14
        jsr bus_delay
        lda $1800
        ora #$08
        and #$fd
        sta $1800
        dex
        bne bus_tx_bit
        ldy #67
; Waits for DATA low with ATN high: 67 looks, 21 cycles apart, in a loop that reads the port until two reads agree,
; 1406 cycles from the first look to bus_tx_fail. That is longer than the 1000 us the listener has to accept the byte,
; and meant to be: a wait that ended at 1000 us would drop a listener that took all of them, and the room costs
; nothing, since ATN low ends the wait at once. With ATN low the hardware pulls DATA whether or not the listener has,
; so DATA alone says nothing then. An accept that ATN follows within 20 cycles can go unseen.
bus_tx_taken
        lda $1800
        cmp $1800
        bne bus_tx_taken
        and #$81
        bmi bus_tx_fail
        bne bus_tx_done
        dey
        bne bus_tx_taken
bus_tx_fail
        sec
        rts
bus_tx_done
        lda #18
        jsr bus_delay
        clc
        rts

; The status text, sent while the C64 reads channel 15: made first when none is left, which ATN going low ends, then
; one byte at a time until the C64 stops taking them.
send_status
        lda text_at
        cmp text_len
        bne send_next
        jsr make_text
        bcs send_end
send_next
        ldx text_at
        cpx text_len
        bcs send_end
        lda text_buf,x
        sta bus_byte
        lda #0
        sta last
        inx
        cpx text_len
        bne send_byte
        inc last
send_byte
        jsr bus_send
        bcs send_end
        inc text_at
        jmp send_next
send_end
        rts
        .endalignblk

; ATN is low: release CLK, pull DATA, set ATNA, clear CA1's flag, which this ATN set, and take the command bytes.
; Then, with ATN high, what the role asks.
        .alignblk 256, $ff
serve_atn
        lda #$12
        sta $1800
        lda #$02
        sta $180d
        lda #$80
        sta under_atn
        lda #0
        sta run
serve_next
        jsr bus_receive
        bcs serve_end
        jsr serve_byte
        jmp serve_next
serve_end
        lda #0
        sta under_atn
        lda role
        cmp #1
        beq serve_listen
        cmp #2
        beq serve_talk
        lda #0
        sta $1800
        lda run
        beq serve_work
        lda channel
        cmp #15
        beq serve_clear
        lda opening
        beq serve_clear
; An open is taken as work once the pending command is whole. After a name's first byte it is, and before an open
; with no name it runs here, with the interrupts off as the open runs.
        lda pending
        beq serve_opens
        jsr command
serve_opens
        jsr open_channel
serve_clear
        lda #0
        sta cmd_len
        sta opening
; Neither listening nor talking, and ATN is high: the pending command runs on the way back to the main loop.
serve_work
        jmp work
serve_done
        rts

; Listening: DATA held, ATNA clear, and the pending command is whole before the first byte. Then the bytes are a name
; or a command until ATN goes low.
serve_listen
        lda #$02
        sta $1800
        jsr work
serve_get
        jsr bus_receive
        bcs serve_done
        ldx channel
        cpx #15
        beq serve_store
        ldx opening
        bne serve_store
        lda #26
        jsr set_error
        jmp serve_get
; cmd_buf takes CMD_MAX + 1 bytes, and cmd_len counts up to CMD_MAX + 2, which stands for every count above it too.
serve_store
        ldx cmd_len
        cpx #CMD_MAX + 1
        bcs serve_count
        sta cmd_buf,x
serve_count
        cpx #CMD_MAX + 2
        bcs serve_get
        inc cmd_len
        jmp serve_get

; About to talk: once the C64 has released CLK, CLK held for 200 us, then a look at ATN, then the pending command, whole
; before the first byte while CLK stays held, then the channel's bytes. Until the C64 releases CLK it is the talker and
; the drive holds DATA by its own output, with ATNA clear; ATN going low ends that wait.
serve_talk
        lda #$02
        sta $1800
serve_talk_wait
        jsr bus_read
        bmi serve_talk_end
        and #$04
        bne serve_talk_wait
        lda #$08
        sta $1800
        lda #38
        jsr bus_delay
        jsr bus_read
        bmi serve_talk_end
        lda channel
        cmp #$ff
        beq serve_talk_end
        jsr work
        lda channel
        cmp #15
        beq serve_status
        jsr send_channel
serve_talk_end
        lda #0
        sta $1800
        rts
serve_status
        jsr send_status
        jmp serve_talk_end
        .endalignblk

; A the command byte received under ATN. What the drive does with the last one is part of Tdc, so it stands within one
; page, as the comment above bus_read says.
        .alignblk 256, $ff
serve_byte
        cmp #$3f
        bne serve_not_unlisten
        lda role
        cmp #1
        bne serve_ret
        lda #0
        sta role
        lda #1
        sta run
; A command is pending from its UNLISTEN on, whatever the bytes after it under this ATN do to the channel: its length
; is kept in a variable of its own, and cmd_len starts again. One $0D at its end is no part of it, so a command of that
; byte alone leaves none pending. A count of CMD_MAX + 2 is too long whatever the command ends with.
        lda channel
        cmp #15
        bne serve_ret
        ldx cmd_len
        beq serve_ret
        cpx #CMD_MAX + 2
        bcs serve_pend
        lda cmd_buf-1,x
        cmp #$0d
        bne serve_pend
        dex
serve_pend
        stx pending
        lda #0
        sta cmd_len
serve_ret
        rts
serve_not_unlisten
        cmp #$5f
        bne serve_not_untalk
        lda #0
        sta role
        rts
serve_not_untalk
        cmp #$60
        bcs serve_secondary
        pha
        and #$1f
        cmp device
        bne serve_not_us
        lda #$ff
        sta channel
        lda #0
        sta opening
        pla
        and #$40
        beq serve_is_listen
        lda #2
        bne serve_set_role
serve_is_listen
        lda #1
serve_set_role
        sta role
        rts
serve_not_us
        pla
        lda #0
        sta role
        rts
serve_secondary
        ldx role
        beq serve_ret
        pha
        and #$0f
        sta channel
        pla
        cpx #1
        bne serve_ret
        cmp #$f0
        bcs serve_open
        cmp #$e0
        bcc serve_ret
        lda channel
        cmp #15
        beq serve_ret
; A close is kept until the pending command is whole: the slot of its channel is marked, and the command's end frees
; each marked slot (close_kept in files.asm). The command runs here with DATA held as the close's byte left it, after
; CA1's flag is cleared: with ATN low it is the flag of an ATN that is being served, so ATN pulled again before the
; clearing waits for the command's end. ATN going low after it drops the command here as anywhere: the C64's CLOSE lets
; ATN go after this byte and pulls it again for UNLISTEN. The mark stays, so the channel is closed wherever the command
; then ends. With no command pending the slot is freed here.
        jsr find_slot
        bcs serve_close
        lda #1
        sta slot_closing,x
serve_close
        lda #$02
        sta $180d
        jsr work
        jmp close_kept
serve_open
        lda #1
        sta opening
        lda #0
        sta cmd_len
        rts
        .endalignblk
