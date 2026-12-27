; Copyright © NCode Group
; SPDX-License-Identifier: MIT
; BASIC and the KERNAL as one program, from $A000 to $FFFF: docs/designs/own-roms/kernal.md, section "Layout".

        .cpu "6502"

; Fills up to an address, with $FF or with the byte given: BASIC's ROM is filled with $AA.
anchor  .macro address, fill=$ff
        .cerror * > \address, "the code before ", \address, " runs past it"
        .fill \address - *, \fill
        .endm

        .include "basic/basic.asm"
        .cerror * > $c000, "BASIC passes $C000"
        .fill $c000 - *, $aa

        * = $e000
        .include "basic/tail.asm"
        .include "kernal/basic_calls.asm"
        .include "kernal/basic_params.asm"
        .include "basic/trig.asm"
        .include "kernal/basic_init.asm"
        .include "kernal/screen.asm"
        .include "kernal/irq.asm"
        .include "kernal/keyboard.asm"
        .include "kernal/editor.asm"
        .include "kernal/serial.asm"
        .include "kernal/channel.asm"
        .include "kernal/loadsave.asm"
        .include "kernal/tape.asm"
        .include "kernal/rs232.asm"
        .include "kernal/time.asm"
        .include "kernal/basic_io.asm"
        .include "kernal/pool.asm"
        .include "kernal/init.asm"
        .include "kernal/nmi.asm"
        .include "kernal/table.asm"
