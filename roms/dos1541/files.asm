; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The directory, files and channels: docs/designs/own-roms/dos1541.md, sections "The directory and files", "Channels"
; and "The directory listing". Three channels read at once, each in a slot with the buffer $0500, $0600 or $0700. The
; BAM and the directory's sectors are read into $0300 (read_sector decodes there in place) and used before the next
; sector is read. `count` and `seek_tmp`, working variables of disk.asm, are free between two reads.

; Where the BAM and the directory's sectors are read.
dir_buf = raw_buf

; Reads the sector job_track/job_sector into job_buffer; a read restarts the two seconds before the motor goes off.
; The carry is the read's. It returns with the interrupts off, so what the caller then writes of a channel is written
; whole.
read_job
        jsr read_sector
        sei
        lda #0
        sta spin
        sta spin+1
        rts

; Reads a sector of the BAM or the directory into dir_buf.
read_dir
        lda #<dir_buf
        sta job_buffer
        lda #>dir_buf
        sta job_buffer+1
        jmp read_job

; X the slot: buf is the address of its buffer, $0500 + 256 * X. X is kept.
set_buf
        lda #0
        sta buf
        txa
        clc
        adc #5
        sta buf+1
        rts

; The slot in use whose channel is `channel`: carry clear and X the slot, or carry set.
find_slot
        ldx #2
find_loop
        lda slot_state,x
        beq find_next
        lda slot_channel,x
        cmp channel
        beq find_found
find_next
        dex
        bpl find_loop
        sec
        rts
find_found
        clc
        rts

; Frees each slot a close marked (close_mark, open_take) and takes the marks off, with the interrupts off. With no
; slot marked, as at the end of nearly every command, it ends before its loop: ATN waits through a command's end.
close_kept
        lda slot_closing
        ora slot_closing+1
        ora slot_closing+2
        beq close_kept_done
        ldx #2
close_kept_loop
        lda slot_closing,x
        beq close_kept_next
        lda #0
        sta slot_closing,x
        sta slot_state,x
close_kept_next
        dex
        bpl close_kept_loop
close_kept_done
        rts

; The pending open: opens the channel open_chan with the name in cmd_buf, open_len bytes of it, by the ten steps of the
; annex's "Opening", in order. It runs with the interrupts on (work in dos1541.asm), and ATN going low drops it at any
; instruction but those behind a read and those of its end. Until that end it writes only its working variables, the
; buffer and the variables of a slot that is free, and it frees the slot its channel had: a read or a close of that
; channel waits for the open's end. At its end and nowhere else it takes the slot, writes the status, clears `pending`
; and frees the slots of the closes kept for it, with the interrupts off, and it returns with them off.
open_channel
        lda open_len
        cmp #CMD_MAX + 1
        bcc open_close
        lda #32
        jmp open_set
open_close
        ldx #2
open_old
        lda slot_state,x
        beq open_old_next
        lda slot_channel,x
        cmp open_chan
        bne open_old_next
        lda #0
        sta slot_state,x
open_old_next
        dex
        bpl open_old
; The name's parts: pat_at the pattern's first byte, pat_end where the name's first part ends, then the type letter
; after the first comma and the mode letter after the second.
        lda #0
        sta pat_at
        sta want_type
        sta mode
        ldx #0
open_walk
        cpx open_len
        beq open_walk_end
        lda cmd_buf,x
        cmp #$2c
        beq open_walk_end
        cmp #$3a
        bne open_walk_next
        ldy pat_at
        bne open_walk_next
        stx pat_at
        inc pat_at
open_walk_next
        inx
        jmp open_walk
open_walk_end
        stx pat_end
        cpx open_len
        beq open_parts_done
        inx
        cpx open_len
        beq open_parts_done
        lda cmd_buf,x
        cmp #$2c
        beq open_second
        sta want_type
open_walk_type
        inx
        cpx open_len
        beq open_parts_done
        lda cmd_buf,x
        cmp #$2c
        bne open_walk_type
open_second
        inx
        cpx open_len
        beq open_parts_done
        lda cmd_buf,x
        sta mode
open_parts_done
; Step 4: channel 1, and the modes W and A, write.
        lda open_chan
        cmp #1
        beq open_protect
        lda mode
        cmp #$57
        beq open_protect
        cmp #$41
        bne open_named
open_protect
        lda #26
        jmp open_set
; Step 5: a name, and a pattern in it unless it is the directory's.
open_named
        lda open_len
        bne open_pattern
open_syntax
        lda #34
        jmp open_set
open_pattern
        lda cmd_buf
        cmp #$24
        beq open_slot
        lda pat_at
        cmp pat_end
        beq open_syntax
; Step 6: the free slot with the highest number.
open_slot
        ldx #2
open_free
        lda slot_state,x
        beq open_slot_found
        dex
        bpl open_free
        lda #70
        jmp open_set
open_slot_found
        stx slot
        jsr set_buf
; Step 7: the directory's listing.
        lda cmd_buf
        cmp #$24
        bne open_search
        jmp open_listing
; Step 8: the first entry that isn't empty and whose name matches.
open_search
        lda #18
        sta job_track
        lda #1
        sta job_sector
open_read
        jsr read_dir
        bcc open_scan
        jmp open_end
; The read left the interrupts off: they go on again for the search and the reads that follow.
open_scan
        cli
        lda #0
        sta entry
open_entry
        ldx entry
        lda dir_buf+2,x
        beq open_next_entry
        jsr match
        bcc open_found
open_next_entry
        lda entry
        clc
        adc #32
        sta entry
        bne open_entry
        lda dir_buf
        bne open_chain
        lda #62
        jmp open_set
open_chain
        sta job_track
        lda dir_buf+1
        sta job_sector
        jmp open_read
; Step 9: the type letter is the entry's own.
open_found
        ldx entry
        lda want_type
        beq open_start
        lda dir_buf+2,x
        and #$07
        tay
        lda type_letters,y
        cmp want_type
        beq open_start
        lda #64
        jmp open_set
; Step 10: the file's first sector.
open_start
        ldx entry
        ldy slot
        lda dir_buf+3,x
        sta slot_track,y
        lda dir_buf+4,x
        sta slot_sector,y
        jsr fill_file
        bcs open_end
        lda #1
; The open's end, in one stretch with the interrupts off. A is the state of the slot that the channel takes. A close
; kept with the open marks the slot, and close_kept frees it again. Then the status, which open_set writes for an error
; too, with A the number; a read that failed has set it, and comes to open_end. Last the interrupts go on for one
; instruction, with the open whole: ATN that went low in this stretch interrupts there, before the caller goes on.
open_take
        sei
        ldx slot
        sta slot_state,x
        lda open_chan
        sta slot_channel,x
        lda pending
        and #$40
        sta slot_closing,x
        lda #0
open_set
        sei
        jsr set_error
open_end
        lda #0
        sta pending
        jsr close_kept
        cli
        nop
        sei
        rts

; The letter of each type's low three bits that `,S`, `,P` and `,U` name; 0 for the others.
type_letters
        .byte 0, $53, $50, $55, 0, 0, 0, 0

; X the entry's offset in dir_buf: carry clear when the name matches the pattern, bytes pat_at up to pat_end of
; cmd_buf. X moves along the name; seek_tmp counts the name's bytes passed.
match
        ldy pat_at
        lda #0
        sta seek_tmp
match_loop
        cpy pat_end
        bcs match_end
        lda cmd_buf,y
        cmp #$2a
        beq match_yes
        lda seek_tmp
        cmp #16
        bcs match_no
        lda dir_buf+5,x
        cmp #$a0
        beq match_no
        lda cmd_buf,y
        cmp #$3f
        beq match_pass
        cmp dir_buf+5,x
        bne match_no
match_pass
        inx
        inc seek_tmp
        iny
        jmp match_loop
match_end
        lda seek_tmp
        cmp #16
        bcs match_yes
        lda dir_buf+5,x
        cmp #$a0
        bne match_no
match_yes
        clc
        rts
match_no
        sec
        rts

; Reads the sector slot_track/slot_sector of the slot at work into its buffer and sets its place in it: carry set
; with the read's error, else clear.
fill_file
        ldx slot
        lda slot_track,x
        sta job_track
        lda slot_sector,x
        sta job_sector
        lda buf
        sta job_buffer
        lda buf+1
        sta job_buffer+1
        jsr read_job
        bcc fill_file_ok
        rts
fill_file_ok
        ldx slot
        ldy #0
        lda (buf),y
        sta slot_track,x
        sta slot_more,x
        iny
        lda (buf),y
        sta slot_sector,x
        lda slot_more,x
        bne fill_file_full
        lda slot_sector,x
        jmp fill_file_last
fill_file_full
        lda #255
fill_file_last
        sta slot_last,x
        lda #2
        sta slot_at,x
        lda #0
        sta slot_empty,x
        lda slot_last,x
        cmp #2
        bcs fill_file_done
        lda #1
        sta slot_empty,x
fill_file_done
        clc
        rts

; The listing's opening: the BAM, then the load address and the header line in the slot's buffer.
open_listing
        lda #18
        sta job_track
        lda #0
        sta job_sector
        jsr read_dir
        bcc listing_go
        jmp open_end
; The header line is made with the interrupts on.
listing_go
        cli
        ldy #0
listing_head
        lda listing_start,y
        sta (buf),y
        iny
        cpy #8
        bne listing_head
        ldx #0
listing_name
        lda dir_buf+$90,x
        cmp #$a0
        bne listing_name_put
        lda #$20
listing_name_put
        sta (buf),y
        iny
        inx
        cpx #16
        bne listing_name
        lda #$22
        sta (buf),y
        iny
        lda #$20
        sta (buf),y
        iny
        ldx #0
listing_id
        lda dir_buf+$a2,x
        cmp #$a0
        bne listing_id_put
        lda #$20
listing_id_put
        sta (buf),y
        iny
        inx
        cpx #5
        bne listing_id
        lda #0
        sta (buf),y
        ldx slot
        lda #0
        sta slot_at,x
        sta slot_empty,x
        lda #31
        sta slot_last,x
        lda #1
        sta slot_more,x
        lda #18
        sta slot_track,x
        lda #1
        sta slot_sector,x
        lda #2
        jmp open_take

; The load address and the start of the header line.
listing_start
        .byte $01, $04, $01, $01, $00, $00, $12, $22

; A the byte, put into the slot's buffer at `out`, which then moves on. X is kept.
put_byte
        ldy out
        sta (buf),y
        inc out
        rts

; A spaces, put with put_byte. X is kept.
put_spaces
        sta count
put_spaces_loop
        lda count
        beq put_spaces_done
        dec count
        lda #$20
        jsr put_byte
        jmp put_spaces_loop
put_spaces_done
        rts

; Fills the slot at work with its next bytes: carry set with the read's error, else clear. A file's next sector, or
; for the listing a directory sector's lines or, once the chain ends, the last line.
fill_slot
        ldx slot
        lda slot_state,x
        cmp #1
        bne fill_listing
        jmp fill_file
fill_listing
        lda #0
        sta out
        lda slot_track,x
        bne fill_dir
        jmp fill_bam
; A directory sector: a line for each entry that isn't empty.
fill_dir
        sta job_track
        lda slot_sector,x
        sta job_sector
        jsr read_dir
        bcc fill_dir_read
        rts
; The lines are made with the interrupts on.
fill_dir_read
        cli
        lda #0
        sta entry
fill_entry
        ldx entry
        lda dir_buf+2,x
        bne fill_line
        jmp fill_entry_next
fill_line
        lda #1
        jsr put_byte
        lda #1
        jsr put_byte
        lda dir_buf+30,x
        jsr put_byte
        lda dir_buf+31,x
        jsr put_byte
; The spaces that bring the size to four places.
        lda dir_buf+31,x
        bne fill_size_big
        lda dir_buf+30,x
        cmp #10
        bcc fill_size_3
        cmp #100
        bcc fill_size_2
        lda #1
        bne fill_size_pad
fill_size_3
        lda #3
        bne fill_size_pad
fill_size_2
        lda #2
        bne fill_size_pad
fill_size_big
        cmp #4
        lda #1
        bcc fill_size_pad
        lda #0
fill_size_pad
        jsr put_spaces
; The name in quotes, spaces up to 18 places, and a space for a closed file or `*` for an open one.
        lda #$22
        jsr put_byte
        lda #0
        sta seek_tmp
fill_name
        lda seek_tmp
        cmp #16
        bcs fill_name_end
        lda dir_buf+5,x
        cmp #$a0
        beq fill_name_end
        jsr put_byte
        inx
        inc seek_tmp
        jmp fill_name
fill_name_end
        lda #$22
        jsr put_byte
        lda #16
        sec
        sbc seek_tmp
        jsr put_spaces
        ldx entry
        lda dir_buf+2,x
        bmi fill_closed
        lda #$2a
        bne fill_flag
fill_closed
        lda #$20
fill_flag
        jsr put_byte
; The type's three letters, then `<` for a locked file, and the line's 0.
        lda dir_buf+2,x
        and #$07
        sta count
        asl a
        adc count
        tax
        lda #3
        sta seek_tmp
fill_type
        lda type_names,x
        jsr put_byte
        inx
        dec seek_tmp
        bne fill_type
        ldx entry
        lda dir_buf+2,x
        and #$40
        beq fill_unlocked
        lda #$3c
        bne fill_lock
fill_unlocked
        lda #$20
fill_lock
        jsr put_byte
        lda #0
        jsr put_byte
fill_entry_next
        lda entry
        clc
        adc #32
        sta entry
        beq fill_dir_end
        jmp fill_entry
; The lines are made: the directory's next sector is the slot's, written with the interrupts off.
fill_dir_end
        sei
        ldx slot
        lda dir_buf
        sta slot_track,x
        lda dir_buf+1
        sta slot_sector,x
        jmp fill_end
; The last line: the free blocks, the sum of the BAM's counts without track 18's.
fill_bam
        lda #18
        sta job_track
        lda #0
        sta job_sector
        jsr read_dir
        bcc fill_bam_go
        rts
; The line is made with the interrupts on, and the slot written with them off.
fill_bam_go
        cli
        lda #0
        sta free
        sta free+1
        ldx #4
fill_bam_sum
        cpx #72
        beq fill_bam_next
        lda free
        clc
        adc dir_buf,x
        sta free
        bcc fill_bam_next
        inc free+1
fill_bam_next
        inx
        inx
        inx
        inx
        cpx #144
        bne fill_bam_sum
        lda #1
        jsr put_byte
        lda #1
        jsr put_byte
        lda free
        jsr put_byte
        lda free+1
        jsr put_byte
        ldx #0
fill_bam_text
        lda blocks_free,x
        jsr put_byte
        inx
        cpx #12
        bne fill_bam_text
        lda #0
        jsr put_byte
        jsr put_byte
        jsr put_byte
        sei
        ldx slot
        lda #0
        sta slot_more,x
; Either way: the buffer holds `out` bytes, and none is the end of the stream here.
fill_end
        ldx slot
        lda #0
        sta slot_at,x
        lda out
        bne fill_has
        lda #1
        sta slot_empty,x
        clc
        rts
fill_has
        sec
        sbc #1
        sta slot_last,x
        lda #0
        sta slot_empty,x
        clc
        rts

; The letters of the types, three for each of the low three bits of a type byte.
type_names
        .text "DELSEQPRGUSRREL?????????"
blocks_free
        .text "BLOCKS FREE."

; Sends the channel's next bytes while the C64 takes them: a channel that isn't open sends nothing and sets no error.
send_channel
        jsr find_slot
        bcc send_found
        rts
send_found
        stx slot
        jsr set_buf
send_loop
        ldx slot
        lda slot_empty,x
        beq send_now
        lda slot_more,x
        bne send_fill
        rts
; The buffer is filled with the interrupts on, so ATN going low drops the filling (atn_irq in bus.asm); fill_slot
; returns with them off.
send_fill
        cli
        jsr fill_slot
        bcc send_loop
        ldx slot
        lda #0
        sta slot_more,x
        rts
send_now
        lda slot_at,x
        tay
        lda (buf),y
        sta bus_byte
        lda #0
        sta last
        lda slot_at,x
        cmp slot_last,x
        bne send_do
        lda slot_more,x
        bne send_do
        inc last
send_do
        jsr bus_send
        bcc send_sent
        rts
send_sent
        ldx slot
        lda slot_at,x
        cmp slot_last,x
        bne send_step
        lda #1
        sta slot_empty,x
        jmp send_loop
send_step
        inc slot_at,x
        jmp send_loop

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
