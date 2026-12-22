; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; The interrupt entry, CINT, the jump table and the vectors: docs/designs/own-roms/kernal.md, sections "Interrupts",
; "Reset" and "The Jump Table".

#anchor $ff48
irq_entry
        pha
        txa
        pha
        tya
        pha
        tsx
        lda $0104,x
        and #$10
        beq irq_hard
        jmp ($0316)
irq_hard
        jmp ($0314)

; Sets up the screen, finds out whether the machine is PAL or NTSC from the raster lines, and sets the timer.
#anchor $ff5b
cint
        jsr screen_init
cint_wait
        lda $d011
        bpl cint_wait
cint_watch
        lda $d012
        cmp #$20
        bcs cint_pal
        lda $d011
        bmi cint_watch
        lda #0
        beq cint_set
cint_pal
        lda #1
cint_set
        sta $02a6
        jmp set_timer

#anchor $ff80
        .byte $03

jump_table
        jmp cint
        jmp ioinit
        jmp ramtas
        jmp restor
        jmp vector
        jmp setmsg
        jmp second
        jmp tksa
        jmp memtop
        jmp membot
        jmp scan_keyboard
        jmp settmo
        jmp acptr
        jmp ciout
        jmp untlk
        jmp unlsn
        jmp listen
        jmp talk
        jmp readst
        jmp setlfs
        jmp setnam
        jmp ($031a)
        jmp ($031c)
        jmp ($031e)
        jmp ($0320)
        jmp ($0322)
        jmp ($0324)
        jmp ($0326)
        jmp load_entry
        jmp save_entry
        jmp settim
        jmp rdtim
        jmp ($0328)
        jmp ($032a)
        jmp ($032c)
        jmp udtim
        jmp screen
        jmp plot
        jmp iobase

        .byte $ff, $ff, $ff, $ff
        .word $fe43, $fce2, $ff48
