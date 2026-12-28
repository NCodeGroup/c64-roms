; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; What a sector's write stands on: docs/designs/own-roms/dos1541.md, sections "The disk's id" and "Encoding a sector".
; This file is included behind the code that is timed where it stands, so new code goes here and moves none of it
; (ADR-1045).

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

; The DOS writes nothing to a disk: no command comes to the routines below.

; The groups of 4 bytes in a data block, 5 bytes each on the disk.
GROUPS = 65

; Encodes the 256 bytes job_buffer points at into the 325 bytes of their data block at raw_buf: $07, the 256 bytes,
; their exclusive-or and $00 $00. job_buffer is a channel's buffer, whose bytes stay, or raw_buf itself: the block's
; last group comes first, so a group's 4 bytes are read before any 5 are written over them.
; The caller sets encode_left to ENCODE_ALL with the job. A group is encoded and counted with the interrupts off, so a
; caller that ATN drops here calls encode_block again, with job_buffer, encode_left, encode_sum and raw_buf as they
; were: it goes on at the group it left, and returns at once when the block was whole.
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
