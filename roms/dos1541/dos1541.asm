; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The 1541's DOS, written from the annexes alone: docs/designs/own-roms/dos1541.md, sections "Hardware", "The ROM's
; Start", "The command channel" and "The Main Loop", and docs/designs/own-roms/iec.md. Reset, the main loop, the
; command channel and the status text are here; everything that touches the serial bus after reset is in bus.asm and
; the reading of a sector in disk.asm, the directory, files and channels in files.asm, the form of the command N in
; commands.asm, a sector's write, with what it stands on, in write.asm, how a close and an open are kept as pending work
; in pending.asm, the command N, which formats or clears a disk, in format.asm, and a track's write in track.asm.

        .cpu "6502"

; The variables, one byte each, in the zero page.
        .virtual $0000
status          .byte ?
status_track    .byte ?
status_sector   .byte ?
device          .byte ?
role            .byte ?
channel         .byte ?
opening         .byte ?
under_atn       .byte ?
last            .byte ?
bus_byte        .byte ?
cmd_len         .byte ?
text_at         .byte ?
text_len        .byte ?
blink           .byte ?, ?
; Reading a sector (disk.asm): the job, the head's track (0 while unknown) and the working variables.
job_track       .byte ?
job_sector      .byte ?
job_buffer      .word ?
head_track      .byte ?
seen_sync       .byte ?
bad_headers     .byte ?
tries           .byte ?
attempts        .byte ?
count           .byte ?
seek_tmp        .byte ?
want_2          .byte ?
want_3          .byte ?
groups          .byte ?
src             .word ?
dst             .word ?
raw             .fill 5
codes           .fill 8
; The directory, files and channels (files.asm): the slot at work and its buffer, then one byte for each of the
; three slots, then the opening's working variables and two words.
slot            .byte ?
buf             .word ?
slot_state      .fill 3
slot_channel    .fill 3
slot_at         .fill 3
slot_last       .fill 3
slot_more       .fill 3
slot_empty      .fill 3
slot_track      .fill 3
slot_sector     .fill 3
pat_at          .byte ?
pat_end         .byte ?
want_type       .byte ?
mode            .byte ?
entry           .byte ?
out             .byte ?
free            .word ?
spin            .word ?
; Not 0 once the disk is up to speed (disk.asm).
speed           .byte ?
; The pending work: 0 when there is none. For a command, the count of its characters in cmd_buf, and more than CMD_MAX
; for a command that is too long. For an open, $80, and $c0 once a close of its channel is kept with it.
pending         .byte ?
; The kept closes: not 0 for a slot whose channel a close has asked to free. The pending work's end frees the slot
; (close_kept in files.asm).
slot_closing    .fill 3
; Writing a sector (write.asm): the disk's id, its second byte first, as a header holds it; the groups of a data block
; still to encode, 0 once it is whole; the exclusive-or of the block's 256 bytes; and 0 while a try looks for the
; header to write behind, 1 while it looks for it to read the block back.
disk_id         .fill 2
encode_left     .byte ?
encode_sum      .byte ?
write_pass      .byte ?
; The pending open's channel and the count of its name's bytes in cmd_buf, as cmd_len counted them.
open_chan       .byte ?
open_len        .byte ?
; Not 0 once format_check (format.asm) has refused a disk, up to the next reset: a status 73 is then an error, and
; before it the text of a drive just started.
refused         .byte ?
; The pending command's place among its steps, 0 while it reads and checks (new_disk in format.asm, ADR-1021). While a
; format's 35 tracks are written it is NEW_TRACKS, $80, the only value with bit 7 set.
cmd_step        .byte ?
; A track's write (track.asm): the count of its sectors, and the place in its headers of the sector at work.
track_sectors   .byte ?
track_at        .byte ?
        .cerror * > $0100, "the variables run past the zero page"
        .endv

; The most characters a command or an open's name holds.
CMD_MAX = 58

; A command or a name, with one byte more than its characters: it tells a command's last $0D from a 59th character.
        .virtual $0200
cmd_buf         .fill CMD_MAX + 1
        .cerror * > text_buf, "the command's buffer runs into the status text"
        .endv

; The status text.
        .virtual $0240
text_buf        .fill 31
        .cerror * > bam, "the status text runs past $025F"
        .endv

; The BAM's entries, four bytes for each of the 35 tracks (ADR-1034).
        .virtual $0260
bam             .fill 140
        .cerror * > raw_buf, "the BAM runs into the raw buffer"
        .endv

; The header a write looks for, as the disk holds it: behind the raw buffer's 325 bytes and before the raw header.
        .virtual $0445
want_hdr        .fill 10
        .cerror want_hdr < raw_buf + 325, "the raw buffer runs into the header a write looks for"
        .cerror * > hdr_raw, "the header a write looks for runs into the raw header"
        .endv

; The headers of a track that a format writes, 10 bytes for each of up to 21 sectors: the buffer of the third channel
; slot, which a format's command frees first (ADR-1034).
        .virtual $0700
track_hdrs      .fill 210
        .cerror * > $0800, "a track's headers run past the RAM"
        .endv

        * = $c000
        .byte $97, $aa, $aa

; Reset: the ports as the annex's "The ROM's Start" says, the variables cleared, the status 73.
dos_reset
        sei
        cld
        ldx #$ff
        txs
        inx
        txa
dos_clear
        sta $00,x
        inx
        bne dos_clear
        lda #$1a
        sta $1802
        lda #0
        sta $1800
        sta $1c03
        sta $1c00
        lda #$6f
        sta $1c02
        lda #$ee
        sta $1c0c
        lda #$01
        sta $1c0b
        lda #$7f
        sta $180e
        sta $1c0e
; CA1's interrupt alone: its active edge is the rising one, which is ATN going low.
        lda #$01
        sta $180c
        lda #$82
        sta $180e
        lda $1800
        lsr a
        lsr a
        lsr a
        lsr a
        lsr a
        and #3
        clc
        adc #8
        sta device
        lda #$ff
        sta channel
        lda #73
        sta status

; The main loop: serve ATN when it is low. Otherwise count the polls; every 256th, about 4 ms, run the pending work
; when there is some, turn the motor off two seconds after the last sector was read or written, and set the LED:
; blinking while the status is an error, else on while a channel is open, else off. The 73 of a reset is no error, and
; the 73 of a refused disk is one.
main
        lda $1800
        bpl main_idle
        jsr serve_atn
        jmp main
main_idle
        inc blink
        bne main
        inc blink+1
        jsr work
        lda $1c00
        and #$04
        beq main_led
        inc spin
        bne main_led
        inc spin+1
        lda spin+1
        cmp #2
        bcc main_led
        lda $1c00
        and #$fb
        sta $1c00
main_led
        lda status
        cmp #20
        bcc main_steady
        cmp #73
        bne main_blink
        lda refused
        bne main_blink
main_steady
        lda slot_state
        ora slot_state+1
        ora slot_state+2
        bne main_led_on
main_led_off
        lda $1c00
        and #$f7
        sta $1c00
        jmp main
main_blink
        lda blink+1
        and #$40
        beq main_led_off
main_led_on
        lda $1c00
        ora #$08
        sta $1c00
        jmp main

; A the number: the status, with no track and no sector.
set_error
        sta status
        lda #0
        sta status_track
        sta status_sector
        rts

; Runs the pending work, when there is some, with the interrupts on: ATN going low drops it (atn_irq in bus.asm), and
; the next run starts it from its top, or, once a command's place has left 0, at the step it left (cmd_step).
; Bit 7 of `pending` tells an open (open_channel in files.asm) from a command, whose code stands behind. It returns
; with the interrupts off, and nothing is pending. The drive calls it before it talks, so it stands within one page, as
; bus.asm says of the bus's pieces.
        .alignblk 256, $ff
work
        lda pending
        beq work_none
        cli
        bpl command
        jmp open_channel
work_none
        rts
        .endalignblk

; The pending command: `pending` characters in cmd_buf. At its end and nowhere else it writes the status, clears
; `pending` and frees the slots of the closes kept for it (close_kept in files.asm), with the interrupts off, and it
; returns with them off: a command that ATN drops has changed nothing the C64 can see, but for N, which frees the
; channels and writes the disk step by step, and goes on at the step it left (new_disk in format.asm). UI, UJ and U:
; don't come to that end: they jump to dos_reset, which clears `pending`, the kept closes and the slots with the zero
; page.
command
        ldx pending
        cpx #CMD_MAX + 1
        bcc command_check
        lda #32
        bne command_set
command_check
        lda cmd_buf
        cmp #$49
        bne command_not_i
        lda #0
        sta head_track
        lda #18
        sta job_track
        lda #0
        sta job_sector
        jsr read_dir
        bcs command_end
        lda #0
        beq command_set
command_not_i
        cmp #$4e
        beq command_new
        cpx #1
        beq command_syntax
        cmp #$55
        bne command_write
        lda cmd_buf+1
        cmp #$49
        beq command_reset
        cmp #$4a
        beq command_reset
        cmp #$3a
        beq command_reset
command_syntax
        lda #31
command_set
        sei
        jsr set_error
command_end
        lda #0
        sta pending
        jmp close_kept
command_reset
        jmp dos_reset
command_new
        jmp new_disk
command_write
        ldy #3
command_loop
        cmp write_commands,y
        beq command_protect
        dey
        bpl command_loop
        bmi command_syntax
command_protect
        lda #26
        bne command_set

; The letters of the other commands that write: S, R, C and V.
write_commands
        .text "SRCV"

; Makes the status text at text_buf: two digits, a comma, the message, a comma, the track, a comma, the sector and
; a 13. The status is then 0, and carry is clear. It looks at ATN between its parts: with ATN low it ends there with
; carry set, and the status, text_len and text_at as they were.
make_text
        ldx #0
        lda status
        jsr put_two
        jsr bus_read
        bmi make_leave
        lda #$2c
        sta text_buf,x
        inx
        ldy #0
msg_find
        lda msg_map,y
        cmp #$ff
        beq msg_syntax
        cmp status
        beq msg_known
        iny
        iny
        bne msg_find
msg_syntax
        ldy #msg_syntax_text - messages
        bne msg_look
msg_known
        lda msg_map+1,y
        tay
msg_look
        jsr bus_read
        bmi make_leave
msg_copy
        lda messages,y
        beq msg_done
        sta text_buf,x
        inx
        iny
        bne msg_copy
msg_done
        jsr bus_read
        bmi make_leave
        lda #$2c
        sta text_buf,x
        inx
        lda status_track
        jsr put_two
        lda #$2c
        sta text_buf,x
        inx
        lda status_sector
        jsr put_two
        lda #13
        sta text_buf,x
        inx
        stx text_len
        lda #0
        sta text_at
        clc
        jmp set_error
make_leave
        sec
        rts

; A under 100 as two digits at text_buf,x; X moves past them.
put_two
        ldy #$30
put_tens
        cmp #10
        bcc put_units
        sbc #10
        iny
        bcs put_tens
put_units
        pha
        tya
        sta text_buf,x
        inx
        pla
        clc
        adc #$30
        sta text_buf,x
        inx
        rts

; bus.asm starts at $C260, whatever stands before it, and so disk.asm and files.asm keep their places: loops there are
; timed where they stand, and a taken branch across a page costs a cycle (ADR-1045).
BUS_START = $c260
        .cerror * > BUS_START, "the code before the bus's runs past $C25F"
        .fill BUS_START - *, $ff

        .include "bus.asm"
        .include "disk.asm"
        .include "files.asm"
        .include "commands.asm"
        .include "write.asm"
        .include "pending.asm"
        .include "format.asm"
        .include "track.asm"

; The messages stand behind the code, at a fixed place in their page, so make_text takes the same cycles for a status
; whatever the code grows by: msg_map lies within a page, and `messages` begins at its byte $CE.
MESSAGES_AT = $ce
        .fill (MESSAGES_AT - (msg_map_end - msg_map) - *) & $ff, $ff

; Each status number and the offset of its message in `messages`; a number that isn't here has the syntax error's. A
; number is found in the cycles its place in the list gives, so a new one goes last.
msg_map
        .byte 0, msg_ok - messages
        .byte 20, msg_read - messages
        .byte 21, msg_read - messages
        .byte 22, msg_read - messages
        .byte 23, msg_read - messages
        .byte 24, msg_read - messages
        .byte 27, msg_read - messages
        .byte 26, msg_protect - messages
        .byte 61, msg_not_open - messages
        .byte 62, msg_not_found - messages
        .byte 64, msg_mismatch - messages
        .byte 70, msg_no_channel - messages
        .byte 73, msg_version - messages
        .byte 74, msg_not_ready - messages
        .byte 25, msg_write - messages
        .byte 29, msg_id - messages
        .byte $ff
msg_map_end

; The messages, each ended by a 0.
messages
msg_ok
        .text " OK"
        .byte 0
msg_read
        .text " READ ERROR"
        .byte 0
msg_protect
        .text " WRITE PROTECT ON"
        .byte 0
msg_syntax_text
        .text " SYNTAX ERROR"
        .byte 0
msg_not_open
        .text " FILE NOT OPEN"
        .byte 0
msg_not_found
        .text " FILE NOT FOUND"
        .byte 0
msg_mismatch
        .text " FILE TYPE MISMATCH"
        .byte 0
msg_no_channel
        .text " NO CHANNEL"
        .byte 0
msg_version
        .text "NCODE DOS V1 1541"
        .byte 0
msg_not_ready
        .text " DRIVE NOT READY"
        .byte 0
msg_write
        .text " WRITE ERROR"
        .byte 0
msg_id
        .text " DISK ID MISMATCH"
        .byte 0
messages_end
        .cerror (<messages) != MESSAGES_AT, "the messages have moved in their page"
        .cerror (>msg_map) != >messages, "the message map crosses a page"
        .cerror messages_end - messages > $100, "a message's offset doesn't fit a byte"

        .cerror * > $eaa0, "the DOS runs past its start at $EAA0"
        .fill $eaa0 - *, $ff

; The start, at $EAA0: the reset vector names it, and vc64web starts the drive's CPU there whatever the vector holds.
dos_start
        jmp dos_reset

        .cerror * > $fffa, "the DOS runs past its vectors"
        .fill $fffa - *, $ff
        .word dos_rti, dos_start, atn_irq
