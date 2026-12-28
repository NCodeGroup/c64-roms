; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; A track's write and its read-back, of which a format is made: docs/designs/own-roms/dos1541.md, section "Writing a
; track". The command N calls write_track, at new_lay in format.asm. This file is included last, behind the code that is
; timed where it stands, so it moves none of it (ADR-1045).

; The bytes of a sync mark, of the gap behind a header and behind a data block, and of what a track's write begins
; with, in front of sector 0 (ADR-1019).
TRACK_MARK = 5
TRACK_GAP = 9
TRACK_LEAD = 512

; Writes track job_track of an empty disk, with the id in disk_id, and reads it back, as ADR-1019 has it: carry clear
; when the disk holds the track, carry set with the error in the status, and the interrupts off either way, so the
; caller moves its place past a whole track before ATN can drop it (ADR-1021). A track outside 1 to 35 is error 20,
; no sync mark behind a write 74, with sector 0, and a fifth read-back that fails 25, with the sector it failed at.
; The caller has found the disk not protected, sets encode_left to ENCODE_ALL before the disk's first track and
; head_track to 0 when the head's place is unknown, and restarts the motor's two seconds as read_job does. The data
; block of 256 zeros is made while encode_left isn't 0, so once for a disk while nothing else uses the raw buffer, and
; a call made again behind an ATN drop goes on at the group it left. The headers are made at every call.
; The interrupts are the caller's but for two stretches: while the head writes, and from before a data block's last
; byte is compared until the next sector's turn, or for good behind the last sector's.
write_track
        lda #0
        sta job_sector
        lda job_track
        beq track_bad
        cmp #36
        bcc track_block
track_bad
        jmp read_no_sector
; The data block: zeros in the raw buffer, encoded in place.
track_block
        lda encode_left
        cmp #ENCODE_ALL
        bne track_encode
        jsr new_zeros
track_encode
        lda #<raw_buf
        sta job_buffer
        lda #>raw_buf
        sta job_buffer+1
        jsr encode_block
; The count of the track's sectors, by its group in format.asm's tables, and a header of 10 bytes for each sector.
        lda job_track
        asl a
        asl a
        ldy #$ff
track_group
        iny
        cmp new_ends,y
        bcs track_group
        lda new_counts,y
        sta track_sectors
        lda #0
        sta track_at
track_header
        jsr encode_header
        ldx track_at
        ldy #0
track_copy
        lda want_hdr,y
        sta track_hdrs,x
        inx
        iny
        cpy #10
        bne track_copy
        stx track_at
        inc job_sector
        lda job_sector
        cmp track_sectors
        bne track_header
        jsr head_ready
        lda #5
        sta tries
        jmp track_try

; The motor and the LED, as fetch_sector in disk.asm has them: 300 ms for the disk to come up to speed when the motor
; was off, or when a read was left during that wait. It is the first part of head_ready, and the command N calls it by
; itself before it looks whether the disk is protected (new_format in format.asm).
motor_ready
        lda $1c00
        and #$04
        beq head_spin_up
        lda speed
        bne head_spinning
head_spin_up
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
head_spinning
        lda $1c00
        ora #$08
        sta $1c00
        rts

; The motor, the LED and the head for track job_track, at its bit rate, as fetch_sector in disk.asm has them: behind
; motor_ready the homing when head_track is 0, and two half steps for each track. The code, motor_ready's too, is a copy
; of fetch_sector's, which is no subroutine and keeps its bytes (ADR-1045), and write_sector in write.asm has another: a
; change of one goes into all three.
head_ready
        jsr motor_ready
        lda head_track
        bne head_seek
        lda #90
        sta count
head_home
        lda #3
        jsr step_head
        dec count
        bne head_home
head_home_phase
        lda $1c00
        and #$03
        beq head_homed
        lda #3
        jsr step_head
        jmp head_home_phase
head_homed
        lda #1
        sta head_track
head_seek
        lda head_track
        cmp job_track
        beq head_rate
        sta count
        lda #0
        sta head_track
        bcc head_inward
        lda #3
        jsr step_head
        lda #3
        jsr step_head
        dec count
        bne head_stepped
head_inward
        lda #1
        jsr step_head
        lda #1
        jsr step_head
        inc count
head_stepped
        lda count
        sta head_track
        jmp head_seek
head_rate
        jmp set_rate

; A try: the write and its read-back. Their loops are bound by a byte's 26 cycles, so each of the two stands within a
; page of its own, where no branch of its own takes a cycle more, and a jump leads in.
; The write, with the interrupts off: $55 in the cell the head is switched in and in 511 more, for which 510
; byte-readys pass here and the first sync mark's loop waits for one more, then the sectors. A byte goes to $1C01
; behind each byte-ready, 13 to 19 cycles after the one before within a part of a sector and 24 at most from one part
; to the next. `attempts` counts the sectors still to write.
        .alignblk 256, $ff
track_try
        lda #$55
        sta $1c01
        ldx #$ff
        ldy #$ce
        php
        sei
        stx $1c03
        sty $1c0c
        clv
        ldx #>(TRACK_LEAD - 2)
        ldy #<(TRACK_LEAD - 2)
track_lead
        bvc track_lead
        clv
        dey
        bne track_lead
        dex
        bpl track_lead
        lda track_sectors
        sta attempts
        inx
; A sector: the sync mark, the header at X, its gap, the sync mark, the data block and its gap.
track_sector
        lda #$ff
        ldy #TRACK_MARK
track_mark
        bvc track_mark
        clv
        sta $1c01
        dey
        bne track_mark
        ldy #10
track_own
        lda track_hdrs,x
track_own_wait
        bvc track_own_wait
        clv
        sta $1c01
        inx
        dey
        bne track_own
        lda #$55
        ldy #TRACK_GAP
track_gap
        bvc track_gap
        clv
        sta $1c01
        dey
        bne track_gap
        lda #$ff
        ldy #TRACK_MARK
track_mark_two
        bvc track_mark_two
        clv
        sta $1c01
        dey
        bne track_mark_two
track_low
        lda raw_buf,y
track_low_wait
        bvc track_low_wait
        clv
        sta $1c01
        iny
        bne track_low
track_high
        lda raw_buf+256,y
track_high_wait
        bvc track_high_wait
        clv
        sta $1c01
        iny
        cpy #GROUPS * 5 - 256
        bne track_high
        lda #$55
        ldy #TRACK_GAP
track_tail
        bvc track_tail
        clv
        sta $1c01
        dey
        bne track_tail
        dec attempts
        bne track_sector
; At the byte-ready behind the last gap's last byte the head reads again, and the interrupts are the caller's. On a
; track that is as long as its sectors, sector 0's sync mark begins in the next cell, so the read-back looks at once.
        lda #$00
        ldx #$ee
track_end
        bvc track_end
        stx $1c0c
        sta $1c03
        plp
        jmp track_back
        .cerror (>track_try) != (>(* - 1)), "write_track's write crosses a page, so a branch takes a cycle more"
        .endalignblk

; The read-back: the next sync marks in turn, a header's 10 bytes behind one and a data block's 325 behind the next,
; each byte compared as it arrives, 21 cycles a byte for a header and 19 and 21 for a block. job_sector is the sector
; and track_at the place of its header. No mark where sector 0's header is to come is error 74.
        .alignblk 256, $ff
track_back
        lda #0
        sta job_sector
        sta track_at
track_verify
        jsr wait_sync
        bcc track_marked
        lda job_sector
        bne track_try_ends
        lda #74
        jmp read_fail
track_marked
        ldx track_at
        ldy #10
track_check
        bvc track_check
        clv
        lda $1c01
        cmp track_hdrs,x
        bne track_try_ends
        inx
        dey
        bne track_check
        stx track_at
        jsr wait_sync
        bcs track_try_ends
        ldy #0
track_check_low
        bvc track_check_low
        clv
        lda $1c01
        cmp raw_buf,y
        bne track_try_ends
        iny
        bne track_check_low
track_check_high
        bvc track_check_high
        clv
        lda $1c01
        cmp raw_buf+256,y
        bne track_try_ends
        iny
        cpy #GROUPS * 5 - 256 - 1
        bne track_check_high
; A block's last byte is compared with the interrupts off, and behind the track's last block they stay off.
        php
        sei
track_check_last
        bvc track_check_last
        clv
        lda $1c01
        cmp raw_buf + GROUPS * 5 - 1
        bne track_last_differs
        inc job_sector
        lda job_sector
        cmp track_sectors
        beq track_whole
        plp
        jmp track_verify
; pla drops the status php kept and leaves the interrupts off, where plp would give the caller's back.
track_whole
        pla
        clc
        rts
track_last_differs
        plp
; The track is written again, and the fifth try that ends is error 25, with the sector it ended at.
track_try_ends
        dec tries
        beq track_failed
        jmp track_try
track_failed
        lda #25
        jmp read_fail
        .cerror (>track_back) != (>(* - 1)), "write_track's read-back crosses a page, so a branch takes a cycle more"
        .endalignblk
