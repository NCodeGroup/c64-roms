; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The command N: docs/designs/own-roms/dos1541.md, sections "The command channel" and "Clearing a disk". Its form is
; checked in commands.asm. This file is included last, behind the code that is timed where it stands, so it moves none
; of it (ADR-1045).

; N: `command` in dos1541.asm comes here. A fault in its form is that error, and an id is 26, since the DOS formats
; nothing: X is at the command's end when new_form finds none.
; Without an id it clears a formatted disk. It frees every channel, reads track 18, sector 0, whose header holds the
; disk's id (read_sector in write.asm), checks the disk's format there, and writes the directory's first sector and then
; the BAM, so the directory never lists a file whose sectors the BAM calls free (ADR-1035). An N that ATN drops starts
; again from here and writes the same bytes: the name waits in cmd_buf, and the header with the id is never written. An
; error of the read or of a write has set the status, and ends the command there.
new_disk
        jsr new_form
        bcs new_set
        lda #26
        cpx pending
        bcc new_set
        sei
        lda #0
        sta slot_state
        sta slot_state+1
        sta slot_state+2
        cli
        lda #18
        sta job_track
        lda #0
        sta job_sector
        jsr read_dir
        bcs new_failed
        jsr format_check
        bcs new_set
; The read left the interrupts off: they go on again for the writes.
        cli
        jsr new_directory
        bcs new_failed
new_set
        jmp command_set
new_failed
        jmp command_end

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

; Writes the directory's first sector, which lists nothing, and then the BAM of an empty disk, with the name that
; new_form found and the id in disk_id: carry clear and A 0, or carry set with the error in the status. The caller has
; job_track at 18 and job_buffer at dir_buf, as read_dir leaves them, and both sectors are built there.
new_directory
; Track 18, sector 1: no sector follows it, and its entries are empty.
        jsr new_zeros
        dec dir_buf+1
        lda #1
        jsr new_write
        bcs new_done
; Track 18, sector 0: where the directory starts and the disk's format, $41 (A).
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
        lda #0

; A the sector: writes dir_buf to it, on track 18, and restarts the two seconds before the motor goes off. The carry is
; the write's, and A is 0.
new_write
        sta job_sector
        lda #ENCODE_ALL
        sta encode_left
        jsr write_sector
        lda #0
        sta spin
        sta spin+1
new_done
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
