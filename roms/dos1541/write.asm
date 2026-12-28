; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; A sector's write and what it stands on, and two ends of a look for a sector: docs/designs/own-roms/dos1541.md,
; sections "The disk's id", "Reading a sector", "Encoding a sector" and "Writing a sector". This file is included behind
; the code that is timed where it stands, so it moves none of it (ADR-1045). Code added here moves pending.asm,
; format.asm and track.asm: dos1541.md, "Where the Timed Code Stands", says where it goes.

; Reads a sector as fetch_sector in disk.asm does, with its job and its carry. A read of track 18, sector 0 also keeps
; the disk's id, which that sector's header holds and fetch_sector leaves decoded in hdr_raw. The two bytes change with
; the interrupts off, so ATN leaves the id of one disk, never a byte of each of two.
read_sector
        jsr fetch_sector
        bcs read_sector_done
        lda job_track
        cmp #18
        bne read_sector_whole
        lda job_sector
        bne read_sector_whole
        php
        sei
        lda hdr_raw+4
        sta disk_id
        lda hdr_raw+5
        sta disk_id+1
        plp
read_sector_whole
        clc
read_sector_done
        rts

; The routines below write a sector, but for the last two, read_lost and read_elsewhere, which end a look for one. The
; command N, in format.asm, comes to those that write.

; The groups of 4 bytes in a data block, 5 bytes each on the disk.
GROUPS = 65

; Encodes the 256 bytes job_buffer points at into the 325 bytes of their data block at raw_buf: $07, the 256 bytes,
; their exclusive-or and $00 $00. job_buffer is a channel's buffer, whose bytes stay, or raw_buf itself: the block's
; last group comes first, so a group's 4 bytes are read before any 5 are written over them.
; The caller sets encode_left to ENCODE_ALL with the job. A group is encoded and counted with the interrupts off, so a
; call made again behind an ATN drop, with job_buffer, encode_left, encode_sum and raw_buf as they were, goes on at the
; group it left, and returns at once when the block was whole. The command N makes that call (new_next in format.asm).
ENCODE_ALL = $ff
encode_block
        lda encode_left
        cmp #GROUPS + 1
        bcc encode_next
        lda #0
        tay
encode_xor
        eor (job_buffer),y
        iny
        bne encode_xor
        sta encode_sum
        lda #GROUPS
        sta encode_left
encode_next
        lda encode_left
        beq encode_done
; The group's place in the block, 5 bytes for each group before it, and Y the place of its 4 bytes in the 256, one less
; than 4 for each group, since the block's first byte is $07.
        tax
        dex
        stx count
        txa
        asl a
        asl a
        tay
        lda #>raw_buf
        adc #0
        sta dst+1
        tya
        clc
        adc count
        sta dst
        bcc encode_load
        inc dst+1
encode_load
        dey
        php
        sei
        .for at := 0, at < 4, at += 1
        lda (job_buffer),y
        sta raw+at
        iny
        .next
; What the 256 bytes don't hold: the first group's $07, and the last one's checksum and its $00 $00.
        ldx count
        bne encode_not_first
        lda #$07
        sta raw
encode_not_first
        cpx #GROUPS - 1
        bne encode_whole
        lda encode_sum
        sta raw+1
        lda #0
        sta raw+2
        sta raw+3
encode_whole
        jsr encode_group
        dec encode_left
        plp
        jmp encode_next
encode_done
        rts

        .cerror (<raw_buf) != 0, "encode_block counts on a raw buffer that begins a page"

; Encodes the header a write of sector job_sector of track job_track looks for, with the disk's id, into want_hdr: $08,
; the checksum, the sector, the track, the id's second and first byte and $0F $0F.
encode_header
        lda #<want_hdr
        sta dst
        lda #>want_hdr
        sta dst+1
        lda #$08
        sta raw
        lda job_sector
        sta raw+2
        eor job_track
        eor disk_id
        eor disk_id+1
        sta raw+1
        lda job_track
        sta raw+3
        jsr encode_group
        lda #<want_hdr + 5
        sta dst
        lda disk_id
        sta raw
        lda disk_id+1
        sta raw+1
        lda #$0f
        sta raw+2
        sta raw+3

; Encodes the 4 bytes at raw into the 5 at dst: the five-bit code of each nybble, high nybble first, packed high bit
; first. raw keeps its bytes.
encode_group
        .for at := 0, at < 4, at += 1
        lda raw+at
        lsr a
        lsr a
        lsr a
        lsr a
        tax
        lda gcr_code,x
        sta codes+2*at
        lda raw+at
        and #$0f
        tax
        lda gcr_code,x
        sta codes+2*at+1
        .next
        ldy #0
; Byte 0: code 0 and the top three bits of code 1.
        lda codes+1
        lsr a
        lsr a
        sta seek_tmp
        lda codes
        asl a
        asl a
        asl a
        ora seek_tmp
        sta (dst),y
        iny
; Byte 1: the low two bits of code 1, code 2 and the top bit of code 3.
        lda codes+3
        lsr a
        lsr a
        lsr a
        lsr a
        sta seek_tmp
        lda codes+1
        lsr a
        ror a
        ror a
        and #$c0
        ora seek_tmp
        asl codes+2
        ora codes+2
        sta (dst),y
        iny
; Byte 2: the low four bits of code 3 and the top four of code 4.
        lda codes+3
        asl a
        asl a
        asl a
        asl a
        lsr codes+4
        ora codes+4
        sta (dst),y
        iny
; Byte 3: the low bit of code 4, which the shift above left in the carry, code 5 and the top two bits of code 6.
        lda #0
        ror a
        sta seek_tmp
        lda codes+6
        lsr a
        lsr a
        lsr a
        ora seek_tmp
        sta seek_tmp
        lda codes+5
        asl a
        asl a
        ora seek_tmp
        sta (dst),y
        iny
; Byte 4: the low three bits of code 6 and code 7.
        lda codes+6
        asl a
        asl a
        asl a
        asl a
        asl a
        ora codes+7
        sta (dst),y
        rts

; Writes the 256 bytes job_buffer points at to sector job_sector of track job_track and reads them back, as ADR-1018
; has it: carry clear when the disk holds them, carry set with the error in the status, and the interrupts off either
; way (ADR-1057). The caller sets encode_left to ENCODE_ALL with the job, has the disk's id in disk_id (ADR-1046) and
; restarts the motor's two seconds as read_job does. A call made again behind an ATN drop, with the job, encode_left,
; encode_sum and raw_buf as they were, writes the same bytes. The command N makes that call (new_next in format.asm).
; The interrupts are the caller's but for two stretches. They are off from a header's first byte until a byte of it
; differs, and behind the wanted header until the head reads again, so ATN never meets a writing head (ADR-1021). And
; they go off before a read-back's last byte is read and stay off when it is equal, so the caller moves its place past a
; whole write before ATN can drop the work.
write_sector
        lda job_track
        beq write_bad_track
        cmp #36
        bcc write_track_ok
write_bad_track
        jmp read_no_sector
write_track_ok
        jsr encode_block
        jsr encode_header
        lda #0
        sta seen_sync
        sta bad_headers
        lda #5
        sta tries
; The motor, the LED and the head, as fetch_sector in disk.asm has them: its code is no subroutine and keeps its bytes.
; head_ready in track.asm has another copy: a change of one goes into all three.
        lda $1c00
        and #$04
        beq write_spin_up
        lda speed
        bne write_spinning
write_spin_up
        lda #0
        sta speed
        lda $1c00
        ora #$04
        sta $1c00
        ldx #150
        jsr delay_ms
        ldx #150
        jsr delay_ms
        inc speed
write_spinning
        lda $1c00
        ora #$08
        sta $1c00
write_position
        lda head_track
        bne write_seek
        lda #90
        sta count
write_home
        lda #3
        jsr step_head
        dec count
        bne write_home
write_home_phase
        lda $1c00
        and #$03
        beq write_homed
        lda #3
        jsr step_head
        jmp write_home_phase
write_homed
        lda #1
        sta head_track
write_seek
        lda head_track
        cmp job_track
        beq write_rate
        sta count
        lda #0
        sta head_track
        bcc write_inward
        lda #3
        jsr step_head
        lda #3
        jsr step_head
        dec count
        bne write_stepped
write_inward
        lda #1
        jsr step_head
        lda #1
        jsr step_head
        inc count
write_stepped
        lda count
        sta head_track
        jmp write_seek
write_rate
        jsr set_rate
        jmp write_try

; A try. Its loops are bound by a byte's 26 cycles, so they stand within one page, where no branch of theirs takes a
; cycle more, and a jump leads in: a branch would not reach across the fill in front. write_pass is 0 while the try
; looks for the header to write behind, and 1 while it looks for it to read the block back, up to 90 sync marks each.
        .alignblk 256, $ff
write_try
        lda #0
        sta write_pass
write_search
        lda #90
        sta attempts
write_find
        lda attempts
        bne write_look
        jmp write_lost
write_look
        dec attempts
        jsr wait_sync
        bcc write_first
        jmp read_timeout
; The header's 10 bytes are compared as they arrive, 21 cycles a byte, with the interrupts off once the first is there.
write_first
        bvc write_first
        php
        sei
        ldy #0
        beq write_byte
write_header
        bvc write_header
write_byte
        clv
        lda $1c01
        cmp want_hdr,y
        bne write_differs
        iny
        cpy #10
        bne write_header
        lda write_pass
        bne write_verify
        lda $1c00
        and #$10
        beq write_protected
; 8 bytes of the gap pass. Then the head writes: the three stores end 20 cycles after the eighth byte.
        lda #$ce
        ldy #$ff
        ldx #8
write_gap
        bvc write_gap
        clv
        dex
        bne write_gap
        sty $1c01
        sty $1c03
        sta $1c0c
; Four more $FF of the sync mark, the block's 325 bytes, 17 and 19 cycles a byte, and one $55.
        ldx #4
write_mark
        bvc write_mark
        clv
        sty $1c01
        dex
        bne write_mark
        iny
write_low
        lda raw_buf,y
write_low_wait
        bvc write_low_wait
        clv
        sta $1c01
        iny
        bne write_low
write_high
        lda raw_buf+256,y
write_high_wait
        bvc write_high_wait
        clv
        sta $1c01
        iny
        cpy #GROUPS * 5 - 256
        bne write_high
        lda #$55
write_tail
        bvc write_tail
        clv
        sta $1c01
; At the byte after that the head reads again, and the interrupts are the caller's.
        lda #$00
        ldx #$ee
write_end
        bvc write_end
        stx $1c0c
        sta $1c03
        plp
        inc write_pass
        jmp write_search
write_differs
        plp
        jmp write_find
write_protected
        plp
        lda #26
        jmp read_fail
; The read-back: the block behind the header is compared as it arrives, 19 and 21 cycles a byte. The interrupts go off
; 25 cycles behind the last byte but one, before the last is read, and stay off when it is equal: a whole write returns
; with them off (ADR-1057). When it differs they are the caller's again, and the try ends.
write_verify
        plp
        jsr wait_sync
        bcs write_try_ends
        ldy #0
write_check_low
        bvc write_check_low
        clv
        lda $1c01
        cmp raw_buf,y
        bne write_try_ends
        iny
        bne write_check_low
write_check_high
        bvc write_check_high
        clv
        lda $1c01
        cmp raw_buf+256,y
        bne write_try_ends
        iny
        cpy #GROUPS * 5 - 257
        bne write_check_high
        php
        sei
write_check_last
        bvc write_check_last
        lda $1c01
        cmp raw_buf + GROUPS * 5 - 1
        bne write_last_differs
        pla
        clc
        rts
write_last_differs
        plp
; The fifth try that ends is error 25. The next try steps first: the look below may have found the head on another
; track.
write_try_ends
        dec tries
        beq write_failed
        jmp write_position
write_failed
        lda #25
        jmp read_fail
        .cerror (>write_try) != (>(* - 1)), "write_sector's timed loops cross a page, so a branch takes a cycle more"
        .endalignblk

; 90 marks without the wanted header. A read-back's try ends. A write looks at up to 90 more for the sector as step 3
; of a read does, by the ten bits of its number, and decodes the header at once, since it reads no block behind it: 20,
; 21, 27 or 74 as a read, and 29 for another id than the disk's. With the disk's id the try ends, and the head is on the
; track the header names. The bad headers count from 0, since those of an earlier try can be another track's.
write_lost
        lda write_pass
        bne write_try_ends
        lda #0
        sta bad_headers
        lda #90
        sta attempts
write_other
        lda attempts
        bne write_other_look
        jmp read_lost
write_other_look
        dec attempts
        jsr wait_sync
        bcc write_other_first
        jmp read_timeout
write_other_first
        bvc write_other_first
        clv
        lda $1c01
        cmp #$52
        bne write_other
        sta hdr_raw
        ldy #1
write_other_rest
        bvc write_other_rest
        clv
        lda $1c01
        sta hdr_raw,y
        iny
        cpy #10
        bne write_other_rest
        lda hdr_raw+2
        eor want_hdr+2
        and #$0f
        bne write_other
        lda hdr_raw+3
        eor want_hdr+3
        and #$fc
        bne write_other
        lda #<hdr_raw
        sta src
        sta dst
        lda #>hdr_raw
        sta src+1
        sta dst+1
        lda #2
        sta groups
        jsr decode
        bcs write_bad_header
        lda hdr_raw
        cmp #$08
        bne write_bad_header
        lda hdr_raw+2
        eor hdr_raw+3
        eor hdr_raw+4
        eor hdr_raw+5
        cmp hdr_raw+1
        bne write_bad_header
        lda hdr_raw+3
        beq write_bad_header
        cmp #36
        bcs write_bad_header
        lda hdr_raw+4
        cmp disk_id
        bne write_other_id
        lda hdr_raw+5
        cmp disk_id+1
        bne write_other_id
        lda hdr_raw+3
        sta head_track
        jmp write_try_ends
write_bad_header
        inc bad_headers
        lda bad_headers
        cmp #5
        bcc write_other_again
        jmp read_bad_headers
write_other_again
        jmp write_other
write_other_id
        lda #29
        jmp read_fail

; 90 marks have passed without the sector, in a read or in a write's look for it: error 27 when a header of it was bad,
; else error 20. It stands here because fetch_sector in disk.asm keeps its bytes (ADR-1045). read_lost_bad holds only a
; jump because read_bad_headers stands in disk.asm, beyond a branch's reach.
read_lost
        lda bad_headers
        bne read_lost_bad
        jmp read_no_sector
read_lost_bad
        jmp read_bad_headers

; A read's header names another track, where the head is. That ends a try, as in a write, and the next one steps from
; there. The fifth is error 20: no header names the wanted track. The bad headers of the track the head leaves are none
; of the sector's.
read_elsewhere
        lda #0
        sta bad_headers
        dec tries
        beq read_lost
        jmp read_position
