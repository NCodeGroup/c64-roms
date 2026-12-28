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
