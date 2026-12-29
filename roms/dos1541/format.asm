; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The command N: docs/designs/own-roms/dos1541.md, sections "The command channel", "Clearing a disk" and "Formatting a
; disk". Its form is checked in commands.asm. This file is included behind the code that is timed where it stands, so it
; moves none of it (ADR-1045).

; N: `command` in dos1541.asm comes here. A fault in its form is that error. It frees every channel, and X, which
; new_form leaves at the id's second character or, without an id, at the command's end, says which of two it is.
; With an id it formats the disk, at new_format. Without one it clears a formatted disk: it reads track 18, sector 0,
; whose header holds the disk's id (read_sector in write.asm), and checks the disk's format there.
; Both end with the directory's first sector and then the BAM, so the directory never lists a file whose sectors the BAM
; calls free (ADR-1035). An error of the read or of a write has set the status, and ends the command there.
; The command is made of steps, and cmd_step is its place (ADR-1021). While it is 0 an N that ATN drops starts again
; from here: nothing is written yet. Behind its look at the tab a format's place is NEW_TRACKS until track 35 is whole,
; and a dropped one goes on at new_lay, with the track in job_track. With the read and the checks whole, or with track
; 35, the place is 1, and from then on a dropped N goes on at new_next, at the top of the step it left.
; The name waits in cmd_buf, with pat_at and pat_end as new_form left them, and the id in disk_id. From place 1 on the
; job's track is 18 and its buffer dir_buf. No other work runs while a command is pending, so all of them stay.
new_disk
        lda cmd_step
        beq new_top
        bpl new_next
        jmp new_lay
new_top
        jsr new_form
        bcs new_set
        sei
        lda #0
        sta slot_state
        sta slot_state+1
        sta slot_state+2
        cli
        cpx pending
        bcc new_format
        lda #18
        sta job_track
        lda #0
        sta job_sector
        jsr read_dir
        bcs new_failed
        jsr format_check
        bcs new_set
; The read left the interrupts off. The place moves past it, to the first write, and they go on again.
        inc cmd_step
        cli
; The step at cmd_step. 1 builds the directory's first sector in dir_buf, which lists nothing, and 3 the BAM, each from
; its top, whatever dir_buf holds. Behind it the sector's number, encode_left and the place change in one stretch with
; the interrupts off. So 2 and 4, the two writes, find the block as a dropped write left it: write_sector goes on at
; the group its encoding was at, and writes the bytes it wrote before. It returns from a whole write with the interrupts
; off (ADR-1057), and the place moves past the write before they go on, where the last one ends the command. So no write
; that was read back whole is made again.
new_next
        lda cmd_step
        lsr a
        bcc new_put
        beq new_first
        jsr new_bam
        lda #0
        beq new_built
; Track 18, sector 1: no sector follows it, and its entries are empty.
new_first
        jsr new_zeros
        dec dir_buf+1
        lda #1
new_built
        sei
        sta job_sector
        lda #ENCODE_ALL
        sta encode_left
        inc cmd_step
        cli
new_put
        jsr write_sector
        bcs new_failed
; The write left the interrupts off. It restarts the two seconds before the motor goes off, as a read does.
        lda #0
        sta spin
        sta spin+1
        ldx cmd_step
        cpx #NEW_LAST
        beq new_set
        inc cmd_step
        cli
        bne new_next
; The command's two ends, A the status at the first. The place is 0 again in the stretch with the interrupts off in
; which `pending` is: the next command starts from its top.
new_set
        sei
        ldx #0
        stx cmd_step
        jmp command_set
new_failed
        lda #0
        sta cmd_step
        jmp command_end

; cmd_step at the command's last step, the BAM's write.
NEW_LAST = 4

; cmd_step while a format writes its 35 tracks: bit 7 tells it from the steps behind them.
NEW_TRACKS = $80

; N with an id, whose second character is at X. The id becomes the disk's, its second byte first in disk_id. A protected
; disk is error 26, on no sector, with the motor on and nothing written. Otherwise write_track in track.asm writes the
; tracks 1 to 35, the first of them behind a homing, since nothing on a blank disk says where the head is (ADR-1019).
; Each track, its write and its read-back, is a step, and the tab isn't looked at again. The place moves to the first of
; them last, when job_track, head_track and encode_left are set. write_track leaves the interrupts off, and they go on
; once job_track, or cmd_step behind track 35, has moved past the track. So a format that ATN drops writes no whole
; track again, and one dropped in a track's write or its read-back writes that track again.
new_format
        lda cmd_buf,x
        sta disk_id
        lda cmd_buf-1,x
        sta disk_id+1
        jsr motor_ready
        lda $1c00
        and #$10
        bne new_blank
        lda #26
        bne new_set
new_blank
        lda #0
        sta head_track
        lda #ENCODE_ALL
        sta encode_left
        lda #1
        sta job_track
        lda #NEW_TRACKS
        sta cmd_step
new_lay
        jsr write_track
        bcs new_failed
        ldx job_track
        inx
        cpx #36
        beq new_laid
        stx job_track
        cli
        bne new_lay
new_laid
        lda #18
        sta job_track
        lda #1
        sta cmd_step
        cli
        jmp new_next

; The disk's format, for a change that has read track 18, sector 0 into dir_buf and writes to the disk next (ADR-1050):
; carry clear when the byte at offset 2 is $41, this DOS's, or 0, or carry set and 73 in A for any other. The caller has
; the interrupts off, as the read leaves them, until it has set the status, so an ATN never comes between `refused` and
; the 73 it is for.
format_check
        lda dir_buf+2
        beq format_right
        cmp #$41
        beq format_right
        lda #73
        sta refused
        sec
        rts
format_right
        clc
        rts

; Builds in dir_buf the BAM of an empty disk, track 18, sector 0, with the name that new_form found and the id in
; disk_id.
new_bam
; Where the directory starts and the disk's format, $41 (A).
        jsr new_zeros
        lda #18
        sta dir_buf
        inc dir_buf+1
        lda #$41
        sta dir_buf+2
; Four bytes for each track, X the place of the first: the count of its sectors, all of them free, and a bit for each,
; sector 0 in the lowest. Y the group of tracks with the same count.
        ldx #4
        ldy #0
new_track
        lda new_counts,y
        sta dir_buf,x
        lda #$ff
        sta dir_buf+1,x
        sta dir_buf+2,x
        lda new_bits,y
        sta dir_buf+3,x
        inx
        inx
        inx
        inx
        txa
        cmp new_ends,y
        bne new_track
        iny
        cpy #4
        bne new_track
; Track 18's sectors 0 and 1 are taken.
        lda #17
        sta dir_buf+4*18
        lda #$fc
        sta dir_buf+4*18+1
; The name, the id, its first byte first, and the DOS type 2A, with $A0 around them.
        ldx #$aa-$90
        lda #$a0
new_pad
        sta dir_buf+$90,x
        dex
        bpl new_pad
        inx
        ldy pat_at
new_name
        lda cmd_buf,y
        sta dir_buf+$90,x
        inx
        iny
        cpy pat_end
        bne new_name
        lda disk_id+1
        sta dir_buf+$a2
        lda disk_id
        sta dir_buf+$a3
        lda #$32
        sta dir_buf+$a5
        lda #$41
        sta dir_buf+$a6
        rts

; Fills dir_buf with 0.
new_zeros
        lda #0
        tax
new_zero
        sta dir_buf,x
        inx
        bne new_zero
        rts

; For tracks 1 to 17, 18 to 24, 25 to 30 and 31 to 35: a track's sectors, the last of its three bytes of bits, and the
; place in the BAM behind the group's last track.
new_counts
        .byte 21, 19, 18, 17
new_bits
        .byte $1f, $07, $03, $01
new_ends
        .byte 4*18, 4*25, 4*31, 4*36
