; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; A talker for the C64 that sends the drive the shortest bits the serial bus allows, which tools/vice-short-bits.mjs
; runs: CLK 20 cycles low and 20 high. The table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's
; Reference Guide gives a talker 20 us at least of each, and 20 cycles are 20.3 us on a PAL machine and 19.6 on an NTSC
; one, by the clocks on its page 351. The KERNAL here holds each for 112 cycles or more, as
; docs/designs/own-roms/iec.md, "The Published Timings", counts. SYS 49152 prints the drive's status, sends LISTEN,
; channel 15, the command `text` and UNLISTEN, every byte in such bits, and prints the status again. The screen is off
; while it sends: to draw it, the VIC-II may delay the CPU for 42 us at a time (Jim Butterfield, "How The VIC/64 Serial
; Bus Works", COMPUTE! issue 38, page 180), which a blanked screen ends (Sheldon Leemon, Mapping the Commodore 64 & 64C,
; location 53265). The interrupts are off too. A device has 1000 us to answer ATN and to accept a byte, the table's Tat
; and Tf. The rest of a byte is as iec.md, "A Byte" and "Under ATN", says.

        .cpu "6502"

; CIA 2's port A: bits 3, 4 and 5 written 1 pull the serial bus's ATN, CLK and DATA low, and bit 7 reads 1 while DATA
; is high ("Commodore 64 memory map", location $DD00, https://sta.c64.org/cbm64mem.html).
PORT = $dd00
ATN = $08
CLK = $10
DATA = $20

; The KERNAL's calls, and its status byte, whose bit 6 is set with the last byte a device sends.
TKSA = $ff96
ACPTR = $ffa5
UNTLK = $ffab
TALK = $ffb4
CHROUT = $ffd2
STATUS = $90

; Free bytes of the zero page: the place in `text`, the byte that goes out, its extra wait plus 1, whether it is the
; last, and the port with CLK pulled and DATA released.
place = $02
shifted = $fb
wait = $fc
last = $fd
lines = $fe

        * = $c000
        jsr print_status
        sei
        lda $d011
        and #$7f
        pha
        and #$6f
        sta $d011
; It sends from the next frame on. Bit 7 of $D011 is bit 8 of the raster line (Mapping, location 53265), and goes from
; 1 to 0 as a new frame begins.
frame_end
        bit $d011
        bpl frame_end
frame_start
        bit $d011
        bmi frame_start
        lda PORT
        and #$07
        ora #CLK
        sta PORT
        jsr attention
        lda #$28
        jsr send_command
        bcs release
        lda #$6f
        jsr send_command
        bcs release
        lda lines
        and #$ff - ATN
        sta lines
        sta PORT
        jsr millisecond
        ldx #0
send_text
        stx place
; The bytes wait 0 to 31 turns more, so their bits begin at other cycles of the drive's looks.
        txa
        and #$1f
        tay
        iny
        lda #0
        cpx #size(text) - 1
        bne send_more
        lda #1
send_more
        sta last
        lda text,x
        jsr send
        bcs release
        ldx place
        inx
        cpx #size(text)
        bne send_text
        jsr attention
        lda #$3f
        jsr send_command
; ATN high, then CLK and DATA 100 us later.
release
        lda lines
        and #$ff - ATN
        sta PORT
        ldy #20
        jsr pause
        and #$07
        sta PORT
        pla
        sta $d011
        cli
; Prints what the drive sends on channel 15, which ends with a 13.
print_status
        lda #8
        jsr TALK
        lda #$6f
        jsr TKSA
print_next
        jsr ACPTR
        jsr CHROUT
        bit STATUS
        bvc print_next
        jmp UNTLK

; ATN low, with CLK pulled before it, and the 1000 us a device has to answer.
attention
        lda PORT
        and #$07
        ora #CLK + ATN
        sta lines
        sta PORT
millisecond
        ldy #205
; Y times 5 cycles.
pause
        dey
        bne pause
        rts

; Sends A as a command byte, which is never the last. A branch taken across a page costs a cycle more (MCS6500
; Microcomputer Family Programming Manual, MOS Technology, January 1976, page 67), and the bits have none to spare, so
; .alignblk keeps the code from here to port_values within one page.
        .alignblk 256, $ff
send_command
        ldy #0
        sty last
        iny
; Sends A: carry clear once the drive has accepted it, or carry set when it hasn't within 2800 cycles, where the bus
; gives it 1000 us. CLK is pulled and DATA released before and after. Y is 1 more than the turns of 5 cycles that it
; waits between "ready for data" and the first CLK pull.
send
        sta shifted
        sty wait
; The port's values for the bits, with CLK pulled, and with DATA pulled for a 0: the lowest bit's at port_values+8. The
; byte ends with port_values+0, which has DATA released.
        ldx #8
send_make
        lda lines
        lsr shifted
        bcs send_one
        ora #DATA
send_one
        sta port_values,x
        dex
        bne send_make
        lda lines
        sta port_values
; Ready to send, then ready for data. Before the last byte the drive answers with DATA low and high again.
        and #$ff - CLK
        sta PORT
send_ready
        bit PORT
        bpl send_ready
        lda last
        beq send_wait
send_eoi_low
        bit PORT
        bmi send_eoi_low
send_eoi_high
        bit PORT
        bpl send_eoi_high
        ldy #1
        sty wait
send_wait
        ldy wait
send_wait_more
        dey
        bne send_wait_more
        ldx #8
        lda port_values,x
; A bit is 40 cycles: 20 from the write that pulls CLK and sets DATA to the one that releases CLK, and 20 from there to
; the next bit's. After the last bit X is 0, and the store with X takes the cycle that the branch then saves.
send_bit
        sta PORT
        and #$ff - CLK
        jsr send_return
        nop
        sta PORT
        lda port_values-1,x
        nop
        nop
        bit shifted
        dex
        bne send_bit
        sta PORT,x
; The drive accepts the byte with DATA low.
        ldy #0
send_taken
        bit PORT
        bpl send_accepted
        dey
        bne send_taken
        sec
        rts
send_accepted
        ldy #20
        jsr pause
        clc
send_return
        rts

port_values
        .fill 9
        .endalignblk

; The command, 58 characters, the most the drive takes: an N whose name is too long, which is error 30 and writes
; nothing. The 56 characters behind "N:" are of 56 values, and none is a comma, a colon or a 13, which would end the
; name or the command. It ends the program: tools/vice-short-bits.mjs takes it from there.
text    .block
        .text "N:"
        .byte (range(56) * 37 + 5) & $ff
        .endblock
