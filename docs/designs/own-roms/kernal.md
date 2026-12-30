# C64 ROMs: the KERNAL

An annex of [the ROMs' design](../own-roms.md). It specifies the KERNAL ROM in `roms/kernal/`: what each routine
does, at which address, with which memory locations. It is written from the C64's published interface: the jump
table, the vectors and the memory locations programs use. The code is the project's own
([provenance](../own-roms.md#provenance)).

Numbers with `$` are hexadecimal. "Status" is `$90`.

## Layout

`roms/c64.asm` assembles BASIC and the KERNAL as one program, from `$A000` to `$FFFF`; `tools/roms-build.mjs` cuts
`basic.rom` (`$A000`-`$BFFF`) and `kernal.rom` (`$E000`-`$FFFF`) out of it. KERNAL labels are lower case with
underscores; the ported BASIC's are upper case; 64tass is run case-sensitive, so they never meet.

`roms/c64.asm` includes the files below in this order. An anchor is an address programs or an emulator rely on, but for
four: `$EF0E` is there for the serial bus's timing, `$F5BD` puts the code that runs on into such an address right before
it, `$E386` puts `basic_ready` right before `$E38B`, and `$ECB7` ends the keyboard's region. `#anchor $e544` fails the
build when the code before it runs past the address, and fills the gap up to it with `$FF`, or with the byte a second
operand gives, as BASIC's anchors do. Each file places its own anchors, so `roms/c64.asm` holds only the macro and the
includes. A row ends where the next anchor stands, so its range includes the free bytes before it. The ROM's first three
bytes, `$85 $56 $20`, are `STOLD`'s code and what vc64web knows the KERNAL by.

| From | To | File | Holds |
| --- | --- | --- | --- |
| `$E000` | `$E0F8` | `basic/tail.asm` | The ported BASIC from `STOLD` to `RND`, [basic.md](basic.md#layout); free from `$E0F0` |
| `$E0F9` | `$E1BD` | `kernal/basic_calls.asm` | `basic_io_error`, then BASIC's calls of the KERNAL, `SYS` and the parameters of `OPEN` and `CLOSE` ([basic.md](basic.md#io-statements)) |
| `$E1BE` | `$E1D3` | `kernal/basic_calls.asm` | `basic_open`, which goes on into `open_go` at `$E1C1`, then `basic_close`, which goes on into `close_go` at `$E1CC` |
| `$E1D4` | `$E263` | `kernal/basic_params.asm` | `basic_params`, the parameters of `LOAD` and `SAVE`, then `basic_quiet` and `SAVE`; free from `$E23C` |
| `$E264` | `$E37A` | `basic/trig.asm` | The ported BASIC from `COS` to the end of `ATN`'s constants |
| `$E37B` | `$E37D` | `kernal/basic_init.asm` | `jmp basic_warm` |
| `$E37E` | `$E385` | | Free |
| `$E386` | `$E38A` | `kernal/basic_init.asm` | `basic_ready`, which takes `$0300` where a program, a typed line or a listing ends and at the warm start, [basic.md](basic.md#errors) |
| `$E38B` | `$E393` | `kernal/basic_init.asm` | `basic_error`, the default of `$0300`, [basic.md](basic.md#errors) |
| `$E394` | `$E543` | `kernal/basic_init.asm`, `kernal/tape.asm` | `jmp basic_cold`, then BASIC's start-up, [basic.md](basic.md#start-up), and from `$E4B9` the tape's lease `tape_copy` ([The Tape](#the-tape)) |
| `$E544` | `$E565` | `kernal/screen.asm` | `jmp clear_screen`, then `run_key`, which types `LOAD` and `RUN` for [SHIFT with RUN/STOP](#line-input) |
| `$E566` | `$E715` | `kernal/screen.asm`, `kernal/tape.asm` | `control_home`, then the cursor's pointers and a row's, opening, blanking and copying a row, clearing, `PLOT`, `SCREEN` and `screen_init`, and from `$E6AD` the tape's lease `tape_header` ([The Tape](#the-tape)) |
| `$E716` | `$EA30` | `kernal/screen.asm`, `kernal/irq.asm`, `kernal/tape.asm` | `print_screen`, then the control bytes, the cursor's moves and scrolling, and from `$E993` `irq_deck`, the interrupt's part for [the deck's motor](#interrupts), and from `$E9AD` the tape's lease `tape_load` ([The Tape](#the-tape)) |
| `$EA31` | `$EA7D` | `kernal/irq.asm` | The interrupt handler's body |
| `$EA7E` | `$EA80` | `kernal/irq.asm` | `irq_release`: `lda $DC0D`, and on into `$EA81` |
| `$EA81` | `$EA86` | `kernal/irq.asm` | `pla`, `tay`, `pla`, `tax`, `pla`, `rti` |
| `$EA87` | `$EADF` | `kernal/keyboard.asm` | `scan_keyboard`, which reads [the keyboard](#the-keyboard) |
| `$EAE0` | `$EB47` | `kernal/keyboard.asm` | `scan_decode`, which puts a key's character in the buffer |
| `$EB48` | `$EB80` | `kernal/keyboard.asm` | `scan_setup`, the default of `$028F` |
| `$EB81` | `$EBC1` | `kernal/keyboard.asm` | The plain [key table](#key-tables) |
| `$EBC2` | `$ECB6` | `kernal/keyboard.asm` | The shifted, the C= and the control table, their addresses and `scan_down` |
| `$ECB7` | `$EF0D` | `kernal/editor.asm`, `kernal/tape.asm` | Line input, then `line_ended`, the end of a line, and from `$EDF8` the tape's lease `tape_file` ([The Tape](#the-tape)) |
| `$EF0E` | `$F13D` | `kernal/serial.asm` | The serial bus |
| `$F13E` | `$F156` | `kernal/channel.asm` | `getin` |
| `$F157` | `$F1C9` | `kernal/channel.asm` | `chrin`, then `clrchn` |
| `$F1CA` | `$F20D` | `kernal/channel.asm` | `chrout` |
| `$F20E` | `$F24F` | `kernal/channel.asm` | `chkin` |
| `$F250` | `$F290` | `kernal/channel.asm` | `chkout` |
| `$F291` | `$F32E` | `kernal/channel.asm` | `close`, then the search for an open file and the errors' ending |
| `$F32F` | `$F332` | `kernal/channel.asm` | `clall`, and on into `$F333` |
| `$F333` | `$F349` | `kernal/channel.asm` | `jmp clrchn` |
| `$F34A` | `$F4A4` | `kernal/channel.asm`, `kernal/loadsave.asm`, `kernal/tape.asm` | `open`, then `load_entry`, `save_entry` and what `LOAD` and `SAVE` share, and from `$F443` the tape's lease `tape_find` ([The Tape](#the-tape)) |
| `$F4A5` | `$F5BC` | `kernal/loadsave.asm`, `kernal/tape.asm` | `load`, and from `$F55B` the tape's lease `tape_motor` |
| `$F5BD` | `$F5EC` | `kernal/loadsave.asm`, `kernal/tape.asm` | `ls_print_name`, and `ls_name` at `$F5C1`, which print the file name, and from `$F5D0` the tape's lease `tape_note` |
| `$F5ED` | `$F6BB` | `kernal/loadsave.asm`, `kernal/tape.asm` | `save`, then the messages, and from `$F69C` the tape's lease `tape_byte` |
| `$F6BC` | `$F6EC` | `kernal/time.asm` | `read_stop_row`, then `buffer_take`, which takes a character out of the keyboard buffer |
| `$F6ED` | `$FCE1` | `kernal/time.asm`, `kernal/basic_io.asm`, `kernal/pool.asm`, `kernal/tape.asm`, `kernal/rs232.asm` | `jmp stop_default`, then the clock, BASIC's `LOAD` and `VERIFY` and what `OPEN` and `CLOSE` do for BASIC's memory ([basic.md](basic.md#io-statements)), the small routines (`setlfs`, `setnam`, `setmsg`, `settmo`, `memtop`, `membot`, `iobase`), whatever a fuller region hands on, from `$F81E` the tape's lease `tape_line`, and behind it RS-232's lease `rs_channel`, and from `$FAD9` RS-232's lease `rs_nmi` and from `$FC37` RS-232's lease `rs_io` ([RS-232](#rs-232)) |
| `$FCE2` | `$FD14` | `kernal/init.asm` | `jmp reset`, then reset |
| `$FD15` | `$FE42` | `kernal/init.asm` | `RESTOR`, then `IOINIT`, `set_timer`, `RAMTAS`, `VECTOR` and the vectors' defaults |
| `$FE43` | `$FE46` | `kernal/nmi.asm` | `sei`, `jmp ($0318)` |
| `$FE47` | `$FE65` | `kernal/nmi.asm`, `kernal/tape.asm` | `jmp nmi_default`, and from `$FE4A` the tape's lease `tape_sum` |
| `$FE66` | `$FEBB` | `kernal/nmi.asm`, `kernal/rs232.asm` | `warm_start`, and from `$FE73` RS-232's lease `rs_tables` ([RS-232](#rs-232)) |
| `$FEBC` | `$FEC1` | `kernal/nmi.asm` | `pla`, `tay`, `pla`, `tax`, `pla`, `rti` |
| `$FEC2` | `$FF47` | `kernal/nmi.asm`, `kernal/tape.asm` | `nmi_default`'s body, and from `$FEE8` the tape's lease `tape_text` |
| `$FF48` | `$FF5A` | `kernal/table.asm` | `irq_entry` |
| `$FF5B` | `$FF7F` | `kernal/table.asm` | `cint` |
| `$FF80` | `$FF80` | `kernal/table.asm` | The version byte, `$03` |
| `$FF81` | `$FFF5` | `kernal/table.asm` | [The jump table](#the-jump-table) |
| `$FFF6` | `$FFF9` | `kernal/table.asm` | `$FF` four times |
| `$FFFA` | `$FFFF` | `kernal/table.asm` | The vectors: `$FE43`, `$FCE2`, `$FF48` |

When a region overflows, 64tass names it. The fix is always the same: move whole routines from the end of the
region's last file into `kernal/pool.asm`, until the region fits. When `kernal/pool.asm`'s region overflows, the
step stops and escalates. From `$F13E` to `$F6BB` the regions are short, and a routine with no published address moves
to another of them that has room before it moves to the pool.

`listen` stands at `$EF0E` because a branch taken across a page costs a cycle more, and the figures of
[iec.md](iec.md#the-c64-listening) count none: no branch of `kernal/serial.asm` crosses a page while its first byte is
at `$EF09` to `$EF0E`, and a test in `tools/roms-kernal-serial.test.mjs` fails when one does.
A change of that file's length moves the range, and
[ADR-1022](../../decisions/1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md),
which puts the serial bus before the channels and has the anchor move with the code, also says which pieces behind line
input and up to `$F6BB` are kept for the tape and RS-232. `tape_file` stands right before the anchor, where
[ADR-1042](../../decisions/1042-buffer-take-moves-behind-read-stop-row-so-tape-file-has-its-270-bytes.md)
puts it and keeps `buffer_take` apart from line input, so that the lease has room for its 270 bytes: it has 278, and a
`.cerror` before the anchor fails the build when they are fewer than 270.

## Memory Locations

The KERNAL keeps its state where the C64's published memory map says it is, because programs read and write these
locations. It uses none of the locations that map leaves to programs: `$02`, `$FB`-`$FE`, `$02A7`-`$02FF`,
`$0334`-`$033B` and `$03FC`-`$03FF`. A routine that needs a work pointer of its own takes `$AC/$AD` and
`$AE/$AF`; the interrupt handler uses neither.

| Address | Name | Holds |
| --- | --- | --- |
| `$90` | `status` | The I/O status, [iec.md](iec.md#status) |
| `$91` | `stop_row` | The keyboard row with STOP, as last read: `$7F` while STOP is down |
| `$92` | | The tape, in a read: the count from which a pulse is no short one ([The Tape](#the-tape)) |
| `$94` | | Bit 7 set while `$95` holds a byte waiting to be sent on the serial bus |
| `$95` | | That byte |
| `$97` | | The stack pointer a transfer on the tape goes back to when the STOP key ends it |
| `$98` | | How many files are open |
| `$99` | | The input device: 0 is the keyboard |
| `$9A` | | The output device: 3 is the screen |
| `$9B` | | The tape: bit 0 is the parity of the byte on its way; in the wait behind `FOUND`, the count of the steps that are left |
| `$9C` | | The tape, in a read: `$10` once a byte that the read compares differed from memory, 0 before |
| `$9D` | | Messages: bit 7 lets `SEARCHING` and the like print, but not the tape's prompts, which always do; bit 6 lets `I/O ERROR #` print |
| `$9E`, `$9F` | | The tape, in a read: the two indexes of the log at `$0100`, which count in steps of 2: where a first copy's next entry goes, and where the entry of the next byte that a second copy gives stands ([The Tape](#the-tape)) |
| `$A0`-`$A2` | | The clock: jiffies, 1/60 s, highest byte first |
| `$A3`-`$A5` | | Work bytes of the serial bus. On the tape `$A5` is the countdown and, in the wait behind `FOUND`, the clock's last step, and in a read `$A3` counts a byte's bits, and is not 0 behind pulses that were no byte, and `$A4` holds the first pulse of a bit, and in the search for a countdown the count of the last short pulse |
| `$A6` | | The tape: the checksum of a block's copy, and in a read that of the bytes a block takes from its two copies |
| `$A7` | | The tape, in a read: the bits of a pulse's count while they are shifted |
| `$A8`, `$AA` | `BITCI`, `RIDATA` | [RS-232](#rs-232)'s receiver: the place of the next sample, and the character's bits so far |
| `$AB` | `RIPRTY` | The tape: a count, of a leader's pulses in units of 256, of the spaces after a block's bytes or, in a read, of the short pulses in a row, up to 255, and then the countdown's byte that is due. [RS-232](#rs-232)'s receiver: in bit 7 the parity of the character's bits so far |
| `$AC`-`$AF` | | Work pointers: `$AE/$AF` is the address after the last byte loaded |
| `$B0` | | The tape: the zero-page address of the pointer to the first byte of the block that is read |
| `$B1` | | The tape, in a read: the count from which a pulse is a long one |
| `$B2/$B3` | | The address of the tape's buffer, `$033C` |
| `$B4`, `$B5`, `$B6` | `BITTS`, `NXTBIT`, `RODATA` | [RS-232](#rs-232)'s sender: the place of the character on its way, counted down from 11, the next bit as bit 2 of `$DD00`, and the character's bits that are left |
| `$B7` | | The file name's length |
| `$B8`, `$B9`, `$BA` | | The logical file number, the secondary address, the device |
| `$BB/$BC` | | The file name's address |
| `$BD` | `ROPRTY` | The tape: the byte on its way. [RS-232](#rs-232)'s sender: the parity of the character's bits so far, in bit 2 |
| `$BE` | | The tape: how many spaces follow a block's bytes, and in a read the mode: `$00` stores the bytes, `$40` compares them and `$80` drops them |
| `$C0` | | The deck's motor: at 0 [the interrupt](#interrupts) runs it while a key of the deck is down; any other value leaves it to a program |
| `$C1/$C2`, `$C3/$C4` | | `SAVE`'s start address; `LOAD`'s target address. [The tape](#the-tape)'s `LOAD` keeps its caller's in `$C1/$C2` |
| `$C5` | | The key number of the last scan, 64 for none |
| `$C6` | | How many characters are in the keyboard buffer |
| `$C7` | | Not 0 while reverse printing is on: `$12` turns it on and is what it holds |
| `$C8` | | The column after the last one line input returns |
| `$C9`, `$CA` | | The row and column where line input began |
| `$CB` | | The key number of this scan, 64 for none |
| `$CC` | | 0 while the cursor blinks |
| `$CD` | | The cursor's countdown, from 20 |
| `$CE` | | The character under the cursor |
| `$CF` | | Not 0 while the cursor is showing its reversed phase |
| `$D0` | | Not 0 while line input returns characters from the screen |
| `$D1/$D2` | | The screen address of the first row of the cursor's logical line |
| `$D3` | | The cursor's column in its logical line, 0 to 79 |
| `$D4` | | Not 0 in quote mode |
| `$D5` | | The logical line's last column: 39 or 79 |
| `$D6` | | The screen row the cursor is on, 0 to 24: the line's second row when `$D3` is 40 or more |
| `$D7` | | The byte `print_screen` is printing, then a work byte for a row's pointers |
| `$D8` | | How many inserted characters are still open |
| `$D9`-`$F1` | | One byte per screen row: bit 7 set when the row begins a logical line |
| `$F3/$F4` | | The colour RAM address of the first row of the cursor's logical line |
| `$F5/$F6` | | The address of the [key table](#key-tables) the scan decodes with |
| `$F7/$F8`, `$F9/$FA` | `RIBUF`, `ROBUF` | The buffers of [RS-232](#rs-232), for what it receives and for what it sends: high bytes of 0 while it has none |
| `$0100`-`$013B` | | The tape's log, at the bottom of the stack's page: the addresses, low byte first, of up to 30 bytes that a block's first copy could not read ([The Tape](#the-tape)) |
| `$0259`-`$0262`, `$0263`-`$026C`, `$026D`-`$0276` | | The open files' logical numbers, devices and secondary addresses |
| `$0277`-`$0280` | | The keyboard buffer |
| `$0281/$0282`, `$0283/$0284` | | The bottom and the top of memory: `$0800` and `$A000` |
| `$0285` | | The serial time-out flag `SETTMO` sets |
| `$0286` | | The colour of what is printed: 14 at start |
| `$0287` | | The colour under the cursor |
| `$0288` | | The screen's page: `$04` after a reset, and a program may store another |
| `$0289` | | The keyboard buffer's size: 10 |
| `$028A` | | Key repeat: 0 repeats space, the cursor keys and INST/DEL; `$80` every key; `$40` none |
| `$028B`, `$028C` | | The repeat's countdowns: 6 scans, then 4 between repeats, once 16 have passed |
| `$028D`, `$028E` | | SHIFT (1), C= (2) and CTRL (4) in this scan, and in the last |
| `$028F/$0290` | | The keyboard's decode vector, `$EB48`, which the scan jumps through |
| `$0291` | | Bit 7 set stops SHIFT with C= from switching the character set |
| `$0293`, `$0294` | `M51CTR`, `M51CDR` | [RS-232](#rs-232)'s control and command registers |
| `$0295/$0296` | `M51AJB` | RS-232's user rate, clock / rate / 2 - 100 |
| `$0297` | `RSSTAT` | RS-232's status |
| `$0298` | `BITNUM` | RS-232's word length, 5 to 8 bits |
| `$0299/$029A` | `BAUDOF` | The length of RS-232's bit in cycles |
| `$029B`, `$029C` | `RIDBE`, `RIDBS` | The end and the start of what `RIBUF` holds, as indices into it |
| `$029D`, `$029E` | `RODBS`, `RODBE` | The start and the end of what `ROBUF` holds, as indices into it |
| `$02A1` | `ENABL` | The CIA 2 interrupts RS-232 uses, as the mask `rs_release` writes: 0 while it uses none |
| `$02A5` | | Not 0 while the RS-232 channel was the last I/O used |
| `$02A6` | | 1 on a PAL machine, 0 on NTSC |
| `$0314`-`$0333` | | [The vectors](#vectors) |
| `$033C`-`$03FB` | | The tape's buffer: `SAVE` builds a header's 192 bytes in it, and `LOAD` and `VERIFY` read them into it |

## Reset

`reset`, at `$FCE2` and the reset vector: disable interrupts, clear decimal mode, set the stack pointer to `$FF`.
If `$8004`-`$8008` hold `$C3 $C2 $CD $38 $30`, jump through `($8000)`. Otherwise call `IOINIT`, `RAMTAS`, `RESTOR`
and `CINT`, enable interrupts and jump through `($A000)`. From reset to BASIC's `READY.` takes under 2,000,000
cycles: an emulator starts typing after 2,700,000.

- **`IOINIT`** `$FF84`: both CIAs: interrupt masks off (`$7F` to `$DC0D` and `$DD0D`), timers stopped, and `$02A1`,
  [RS-232](#rs-232)'s `ENABL`, = 0. CIA 1: `$DC02` = `$FF`, `$DC03` = `$00`, `$DC00` = `$7F`. CIA 2: `$DD02` = `$3F`,
  `$DD03` = `$00`, `$DD00` = `$07`. The CPU port: `$01` = `$E7`, then `$00` = `$2F`. `$D418` = 0. Then `set_timer`:
  CIA 1 timer A's latch to `$4025` when `$02A6` is 1 and `$4295` when it is 0, `$DC0D` = `$81`, `$DC0E` = `$11`: 60
  interrupts a second on either machine.
- **`RAMTAS`** `$FF87`: clear `$0002`-`$0101` and `$0200`-`$03FF`. Find the first page from `$0400` whose first
  byte doesn't keep `$55` and then `$AA`, restoring each byte tried: its address is the top of memory, `$A000` on a
  C64. Set `$0281/$0282` to `$0800`, `$0288` to `$04` and `$B2/$B3` to `$033C`. It leaves `$02A6` alone: save it
  before the clear and put it back.
- **`RESTOR`** `$FF8A`, at `$FD15`: copy the 32 bytes of the default [vectors](#vectors) to `$0314` and set
  `$028F/$0290` to `$EB48`. **`VECTOR`** `$FF8D`: with carry set, copy `$0314`-`$0333` to the address in X (low) and
  Y; with carry clear, copy from there.
- **`CINT`** `$FF81`, at `$FF5B`: `screen_init`, then find the machine: wait until `$D011` bit 7 is set, then watch
  `$D012` while that bit stays set: a line number of `$20` or more (line 288) is PAL; set `$02A6`. Then `set_timer`.
- **`screen_init`**: `$0286` = 14, `$0289` = 10, `$028A` = 0, `$028B` = 6, `$028C` = 16, `$0291` = 0, `$CC` = 1,
  `$CD` = 20, `$9A` = 3, `$99` = 0. The VIC-II: `$D011` = `$1B`, `$D016` = `$C8`, `$D018` = `$15`, `$D015` = 0,
  `$D01A` = 0, `$D019` = `$0F`, `$D020` = 14, `$D021` = 6, `$D027`-`$D02E` = 1, 2, 3, 4, 5, 6, 7, 12. Then clear
  the screen.

## Interrupts

- **`irq_entry`** `$FF48`: push A, X and Y, in that order. Read the pushed status at `$0104,x` after `tsx`: with
  its bit 4 set, jump through `($0316)`; otherwise through `($0314)`.
- **The handler** `$EA31`: `udtim`; the cursor (below); the deck's motor (below); `scan_keyboard`; jump to `$EA7E`. It
  calls nothing below `$E000`: programs switch BASIC's ROM out.
- **`$EA7E`** reads `$DC0D` to release the interrupt and goes on into `$EA81`: a program that hooks `$0314` and
  handles the interrupt itself ends by jumping here.
- **The cursor**: when `$CC` is 0, count `$CD` down; at 0 set it to 20 and flip the character at the cursor
  between itself and itself with bit 7 flipped, keeping the original in `$CE` and the phase in `$CF`, and its
  colour between `$0287` and `$0286`.
- **The deck's motor**: with no key of the tape deck down, bit 4 of `$01` at 1, set bit 5, which stops the motor, and
  `$C0` = 0. With a key down and `$C0` 0, clear bit 5, which runs the motor, so PLAY, F.FWD and REWIND turn the tape.
  With a key down and `$C0` not 0, change neither: a program that writes such a value while a key is down switches the
  motor itself.
  [ADR-1025](../../decisions/1025-the-interrupt-runs-the-decks-motor-while-a-key-is-down.md), by which the interrupt
  runs the motor while a key is down, names the sources. With no key down and the motor off the handler does this
  itself, in 13 cycles, because [BASIC's speed](timings.md#basics-speed) leaves an interrupt few more; otherwise it
  calls `irq_deck`.
- **`$EA81`** restores Y, X and A and returns: programs that hook `$0314` end by jumping here or to `$EA31`.
- **NMI** `$FE43`: `sei`, `jmp ($0318)`. **`nmi_default`**, behind `$FE47`: push A; read `$DD0D`; then, from
  `nmi_passed` on, push X and Y; if `$8004`-`$8008` hold `$C3 $C2 $CD $38 $30`, jump through `($8002)`; call
  `read_stop_row` and `STOP`; when STOP isn't down, jump to `$FEBC`; otherwise go on into `warm_start`. The handler of
  [RS-232](#rs-232), which has pushed A and read `$DD0D` when it finds an NMI that CIA 2 didn't raise, goes on at
  `nmi_passed`, so one NMI reads the register once, as [ADR-1047](../../decisions/1047-an-nmi-reads-dd0d-once.md) has
  it.
- **`warm_start`** `$FE66`, also where `($0316)` points: `RESTOR`, `IOINIT`, `screen_init`, enable interrupts,
  jump through `($A002)`.
- **`$FEBC`** restores Y, X and A and returns.

### Vectors

`RESTOR` writes these to `$0314`-`$0333`: IRQ `$EA31`, BRK `$FE66`, NMI `$FE47`, `open` `$F34A`, `close` `$F291`,
`chkin` `$F20E`, `chkout` `$F250`, `clrchn_entry` `$F333`, `chrin` `$F157`, `chrout` `$F1CA`, STOP `$F6ED`, `getin`
`$F13E`, `clall` `$F32F`, the unused vector `$FE66`, `load` `$F4A5` and `save` `$F5ED`. They are the published
defaults, and [addresses.md](addresses.md#vectors) gives the source of each. A program that hooks a vector goes on to
the default with a `jmp` to it, or calls it. `$F333` holds `jmp clrchn`, because the routine is longer than the 23 bytes
up to `$F34A`.

## The Keyboard

Eight columns on CIA 1 port A, eight rows on port B. A key's number is `column * 8 + row`; 64 means no key.

| | Row 0 | Row 1 | Row 2 | Row 3 | Row 4 | Row 5 | Row 6 | Row 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Column 0** | DEL | RETURN | CRSR right | F7 | F1 | F3 | F5 | CRSR down |
| **Column 1** | 3 | W | A | 4 | Z | S | E | left SHIFT |
| **Column 2** | 5 | R | D | 6 | C | F | T | X |
| **Column 3** | 7 | Y | G | 8 | B | H | U | V |
| **Column 4** | 9 | I | J | 0 | M | K | O | N |
| **Column 5** | + | P | L | - | . | : | @ | , |
| **Column 6** | £ | * | ; | HOME | right SHIFT | = | ↑ | / |
| **Column 7** | 1 | ← | CTRL | 2 | SPACE | C= | Q | STOP |

`scan_keyboard`, at `$EA87` and behind `SCNKEY` `$FF9F`, runs 60 times a second from the interrupt:

1. Write 0 to `$DC00`. If `$DC01` reads `$FF`, no key is down: `$CB` = 64, `$028D` = 0, `$028E` = 0, go to
   step 7.
2. For each column, write its bit as 0 and the others as 1 to `$DC00` and read `$DC01` until two reads agree. For
   each row bit that is 0: keys 15 and 52 set bit 0 of the new `$028D`, key 61 bit 1, key 58 bit 2; any other key
   becomes `$CB`, the last one found winning. Then jump through `($028F)`, whose default is `scan_setup`, `$EB48`:
   steps 3 and 4.
3. When `$028D` is 3 and `$028E` was not, and bit 7 of `$0291` is clear, flip bit 1 of `$D018`. Set `$028E`.
4. Pick the table: [control](#key-tables) when bit 2 is set, else C= when bit 1 is, else shifted when bit 0 is,
   else plain. Store its address in `$F5/$F6` and jump to `scan_decode`, `$EAE0`: the rest of the scan. The character
   is the byte for `$CB` in the table at `($F5)`; `$FF` means none.
5. A key that is the same as `$C5` repeats only if `$028A` lets it: count `$028C` down while it isn't 0. On every
   scan after the one that brings it to 0, count `$028B` down, and put the character in the buffer each time
   `$028B` reaches 0, setting it to 4. A key that differs from `$C5` goes into the buffer at once and sets `$028C`
   to 16 and `$028B` to 6, so a held key repeats first on the 22nd scan after the one it entered on, then on every
   4th, as [*Mapping the Commodore 64 & 64C*](https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt)
   says (Sheldon Leemon, COMPUTE!, locations 651 and 652, page 58). A key whose character is `$FF` skips this step
   and the next.
6. Into the buffer: when `$C6` is less than `$0289`, store the character at `$0277 + $C6` and add 1 to `$C6`.
7. `$C5` = `$CB`, and `$DC00` = `$7F`: the STOP key's column stays selected, which `read_stop_row` and the
   joysticks rely on.

A program that decodes keys itself points `$028F` at its routine, which finds the key in `$CB` and SHIFT, C= and CTRL in
`$028D`. It ends with a jump to `$EB48`, for the KERNAL's tables, or stores a table's address in `$F5/$F6` and ends with
a jump to `$EAE0`. Neither needs anything in the registers. Sheldon Leemon's *Mapping the Commodore 64* (COMPUTE! Books,
1984) describes the vector and both routines on pages 59 and 220, the switch of the character set in `$EB48` included.
A routine that skips `$EB48` skips that switch too.

### Key tables

Each table has 65 bytes, indexed by key number, the last `$FF`. The plain one is at `$EB81` and the shifted one at
`$EBC2`. In all four, key 15 and key 52 are `$FF` (SHIFT), key 58 `$FF` (CTRL) and key 61 `$FF` (C=).

- **Plain:** DEL `$14`, RETURN `$0D`, CRSR right `$1D`, F7 `$88`, F1 `$85`, F3 `$86`, F5 `$87`, CRSR down `$11`,
  HOME `$13`, STOP `$03`, SPACE `$20`, £ `$5C`, ↑ `$5E`, ← `$5F`; every other key its ASCII character, letters in
  upper case (`$41`-`$5A`).
- **Shifted:** INST `$94`, shifted RETURN `$8D`, CRSR left `$9D`, F8 `$8C`, F2 `$89`, F4 `$8A`, F6 `$8B`, CRSR up
  `$91`, CLR `$93`, RUN `$83`, shifted SPACE `$A0`; letters `$C1`-`$DA`; digits 1 to 9 `$21`-`$29`, 0 `$30`;
  `+` `$DB`, `-` `$DD`, `.` `$3E`, `:` `$5B`, `@` `$BA`, `,` `$3C`, £ `$A9`, `*` `$C0`, `;` `$5D`, `=` `$3D`,
  ↑ `$DE`, `/` `$3F`, ← `$5F`.
- **C=:** as shifted for the keys of column 0, HOME, `=`, ↑, `/`, `.`, `:`, `;`, `,`, ← and SPACE; digits 1 to 8
  `$81`, `$95`, `$96`, `$97`, `$98`, `$99`, `$9A`, `$9B`; 9 `$29`, 0 `$30`; `+` `$A6`, `-` `$DC`, £ `$A8`, `@`
  `$A4`, `*` `$DF`; letters A to Z: `$B0 $BF $BC $AC $B1 $BB $A5 $B4 $A2 $B5 $A1 $B6 $A7 $AA $B9 $AF $AB $B2 $AE
  $A3 $B8 $BE $B3 $BD $B7 $AD`; STOP `$FF`.
- **Control:** digits 1 to 8 `$90`, `$05`, `$1C`, `$9F`, `$9C`, `$1E`, `$1F`, `$9E`; 9 `$12`, 0 `$92`; a key whose
  plain character is `$40`-`$5F` gives that character and `$1F`; RETURN `$0D`; every other key `$FF`.

## The Screen

40 columns by 25 rows at the page in `$0288`, `$0400` after a reset, colours at `$D800`. A program that stores another
page there moves what the editor prints, scrolls, clears and reads, as
[*Mapping the Commodore 64 & 64C*](https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt)
says (locations 648 and 58826); the VIC-II shows the page `$D018` and CIA 2 select.

A logical line is one row or two: `$D9 + row` has bit 7 set on the row that begins one.
`print_screen`, at `$E716`, prints the byte in A at the cursor, keeps A, X and Y, and returns with carry clear.
`control_home`, at `$E566`, homes the cursor.

**Printable bytes** become screen codes: `$20`-`$3F` unchanged; `$40`-`$5F` minus `$40`; `$60`-`$7F` minus `$20`;
`$A0`-`$BF` minus `$40`; `$C0`-`$FE` minus `$80`; `$FF` is `$5E`. With `$C7` not 0, bit 7 is set. The code goes to
the screen and `$0286` to colour RAM, and the cursor moves right. `$22` flips `$D4`. When `$D8` is not 0 it counts
down.

**Moving right** after a character is printed at column 39 of a one-row logical line makes the line two rows: the
rows below move down one, the last falling off, a blank row opens and joins the line, `$D5` becomes 79, and the
cursor is at column 40, on the line's second row. On the bottom row the screen scrolls up one instead, and the new
bottom row joins the line. After a character at column 79 the cursor goes to the start of the next row, which
begins a new logical line, scrolling from the bottom row. Only a printed character makes a line longer: cursor
right never does. RETURN on that new line returns it alone, so a typed line of 80 characters is entered with cursor
left, which goes back to its column 79, and then RETURN.

**Control bytes** act when `$D4` and `$D8` are both 0. In quote mode only `$0D`, `$8D` and `$14` act; while `$D8`
is not 0 only `$0D` and `$8D` do, and `$94` when `$D4` is 0, so pressing INST three times opens three places, and DEL
in one of them prints. The [*Commodore 64 Programmer's Reference Guide*](https://archive.org/details/c64-programmer-ref)
describes both modes on pages 72 to 75. A control byte that doesn't act prints as a reversed character: `$00`-`$1F` as
screen code byte plus `$80`, `$80`-`$9F` as byte plus `$40`.

| Byte | Does |
| --- | --- |
| `$05`, `$1C`, `$1E`, `$1F`, `$81`, `$90`, `$95`-`$9C`, `$9E`, `$9F` | Sets `$0286`: `$90` 0, `$05` 1, `$1C` 2, `$9F` 3, `$9C` 4, `$1E` 5, `$1F` 6, `$9E` 7, `$81` 8, `$95` 9, `$96` 10, `$97` 11, `$98` 12, `$99` 13, `$9A` 14, `$9B` 15 |
| `$08`, `$09` | Sets, clears bit 7 of `$0291` |
| `$0D`, `$8D` | Moves to the start of the row after the logical line; clears `$C7`, `$D4` and `$D8` |
| `$0E`, `$8E` | Sets, clears bit 1 of `$D018`: lower case, upper case |
| `$11`, `$91` | Cursor down, up one screen row, keeping its column on the screen, so within a two-row line `$D3` changes by 40; down from the bottom row scrolls; up from the top row does nothing |
| `$1D`, `$9D` | Cursor right, left; right from its line's last column goes to the start of the next row, scrolling from the bottom row; left from column 0 goes to the last column of the logical line above, and does nothing at home |
| `$12`, `$92` | `$C7` = `$12`, `$C7` = 0 |
| `$13` | Home: row 0, column 0 |
| `$93` | Clears the screen and homes |
| `$14` | Delete: moves left and pulls the rest of the logical line left one, a space entering at its end; at the start of a logical line it only moves left |
| `$94` | Insert: when the logical line's last character is a space, pushes the rest right one, puts a space at the cursor and adds 1 to `$D8`; a full one-row line grows to two rows first, as moving right does; a full two-row line does nothing |
| any other | Nothing |

**Scrolling** moves every row up one, with its colours and its `$D9` byte, and blanks the bottom row; when the new
top row doesn't begin a logical line, it scrolls once more. The cursor's row goes up with it, and so does `$C9`,
the row where line input began: 1 less each time, unless its bit 7 is set, as it is once that row has left the top.
While the CTRL key is down, bit 2 of `$028D`, the editor then waits a third of a second, so a listing goes by slowly:
the Programmer's Reference Guide says at `LIST`, page 58, that CTRL slows it down. The guide gives no time, so the
third of a second is this ROM's own. `copy_row`, which scrolling and opening a row use, puts `$AC`-`$AF` back as they
were: `SAVE` and `LOAD` from the tape have addresses there while their messages scroll the screen.

**Clearing** fills the screen with `$20`, colour RAM with `$0286`, sets bit 7 of every `$D9` byte and homes.

**`PLOT`** `$FFF0`: with carry set, X = `$D6` and Y = `$D3`. With carry clear, `$D6` = X and `$D3` = Y, and the
pointers follow. Every routine that moves the cursor leaves `$D1/$D2`, `$F3/$F4` and `$D5` right for its line.

**`SCREEN`** `$FFED` returns X = 40 and Y = 25. **`IOBASE`** `$FFF3` returns X = `$00` and Y = `$DC`.

## Line Input

`CHRIN` from the keyboard returns one logical line of the screen, a character a call, ending with `$0D`.

1. When `$D0` is 0, a line starts: `$C9` = `$D6` and `$CA` = `$D3`. To wait for a key, `$CC` = 0, so the cursor
   blinks, until `$C6` is not 0. Then, with interrupts off: `$CC` = 1; when `$CF` is not 0, the cursor's reversed
   phase is undone, the character in `$CE` going back to the cursor's place with the colour in `$0287`, and
   `$CF` = 0; and the first character leaves the buffer, the rest moving down. Interrupts go on again.
   Character `$83`, which SHIFT with RUN/STOP enters, puts `LOAD`, `$0D`, `RUN` and `$0D` in the buffer in place of all
   it held, and the first of them is taken: the key types `LOAD` and `RUN`
   ([C64-Wiki](https://www.c64-wiki.com/wiki/RUN/STOP)).
2. Any character but `$0D` is printed with `print_screen`; wait for the next key as in step 1.
3. On `$0D`: find the last column of the cursor's logical line that isn't a space; `$C8` is the column after it,
   1 on an empty line. When the line's first row is row `$C9`, reading starts at column `$CA`: what was on the
   line before the input began, such as a prompt, is left out, and a line with nothing from that column on
   returns only `$0D`. Otherwise it starts at column 0: a line the cursor was moved to is returned whole, and so
   is a prompt that ends on its line's second row, with the input after it. The cursor goes to that column:
   `$D3`, and `$D6` for the row that column is on. `$D0` = 1 and `$D4` = 0; `$CC` stays 1.
4. While `$D0` is not 0: when `$D3` is not less than `$C8`, set `$D0` to 0 and return `$0D`, the end of the line.
   Otherwise read the screen code at the cursor, move the cursor one column right in its line, `$D6` going to the
   line's second row at column 40, and return the code's byte: codes `$00`-`$1F` plus `$40`; `$20`-`$3F`
   unchanged; `$40`-`$5F` plus `$80`, except `$5E`, which is `$FF`; `$60`-`$7F` plus `$40`. Bit 7 of the code is
   dropped first; when it was set and `$D4` is not 0, the byte is the control byte instead: `$00`-`$1F` for codes
   `$80`-`$9F`, and `$80`-`$9F` for codes `$C0`-`$DF`. A `$22` flips `$D4`.

A call that finds `$D0` not 0 goes straight to step 4.

An empty line read from its first column is one space and `$0D`, from the keyboard and from device 3, so that BASIC's
`INPUT#` takes it as an item ([basic.md](basic.md#statements-and-functions-that-differ) has the sources). Read from a
later column, such as behind a prompt, it is only `$0D`.

At the end of a typed line the cursor stays on the line's row while the output device, `$9A`, is the screen, and the
program that reads the line prints the `$0D` that moves it down. BASIC does while `CHANNL` is 0
([basic.md](basic.md#statements-and-functions-that-differ)), and so does the C library of cc65, "because editor
didn't" ([its `read`](https://github.com/cc65/cc65/blob/master/libsrc/cbm/read.s)). RETURN ends reverse printing, quote
mode and insert all the same: `$C7`, `$D4` and `$D8` become 0.

The cursor stands one column past the line's last character, so one space separates what was typed from what is printed
next. The last example of the German C64-Wiki's
[page on `INPUT#`](https://www.c64-wiki.de/wiki/INPUT%28Raute%29) shows it: 47 characters are typed for an `INPUT#`
from the keyboard, `PRINT` shows the 43 before the comma, and the screen's second row is
`ABC,DEF 01234567890123456789012345678901`, which is 40 characters with the space. For that example the page's text
says only that the output follows directly, for want of a new line, and of lines read from the screen it says that the
cursor is put one position past the logical line's end. COMPUTE!, issue 32, and cc65's library name the row and no
column.

No published description found gives the column in three cases, which are the ROM's own choice:

- Behind a prompt answered with RETURN alone the cursor stays at the place where input began, `$C9` and `$CA`, or behind
  the prompt's last space.
- On an empty row it goes back to the first column, so another RETURN alone there is read the same way.
- It never leaves the logical line: when the text ends on the line's last column or on the one before, the cursor stands
  on the last column, so one `$0D` moves it down one row.

While the output goes to another device, a program's `$0D` goes there too, so the editor prints one on the screen: no
published description settles that case either, and this is the ROM's own choice.

`CHRIN` from the screen, device 3: when `$D0` is 0, `$C8` is found as in step 3 and `$D0` = 1 and `$D4` = 0, the
cursor staying where it is; then step 4, so it returns the line from the cursor's place to its end, then `$0D`, which
it prints: after each line the cursor is on the next one
([C64-Wiki's page on `INPUT#`](https://www.c64-wiki.com/wiki/INPUT%28hash%29)).
`GETIN` from the keyboard returns 0 when `$C6` is 0; otherwise, with interrupts off, the first character leaves
the buffer, the rest moving down, and it returns that character. It prints nothing and leaves the cursor alone.

## Channels

Up to ten files are open at once. A routine that ends without an error returns with carry clear. An error ends
the channels as `clrchn` does and returns with carry set and its number in A; when bit 6 of `$9D` is set, it
first prints `$0D`, `I/O ERROR #` and the number's digit with `print_screen`: nothing after them.

| Number | Error |
| --- | --- |
| 0 | Stopped with the STOP key |
| 1 | Too many files |
| 2 | File open |
| 3 | File not open |
| 4 | File not found |
| 5 | Device not present |
| 6 | Not input file |
| 7 | Not output file |
| 8 | Missing file name |
| 9 | Illegal device number |

240 in A with the carry set is no error: `OPEN` and `CLOSE` return it when they moved the top of memory for
[RS-232](#rs-232)'s buffers, with their work done, nothing printed and the channels left as they are.

Devices: 0 the keyboard, 2 [RS-232](#rs-232), which sends and receives, 3 the screen, 4 and above the serial
bus. On device 1, [the tape](#the-tape), `LOAD`, `SAVE` and `VERIFY` read and write programs, and `open` gives error
5. `LOAD`, `SAVE` and `VERIFY` on device 2 give error 5 too.

- **`SETLFS`** `$FFBA`: A to `$B8`, X to `$BA`, Y to `$B9`. **`SETNAM`** `$FFBD`: A to `$B7`, X and Y to
  `$BB/$BC`. **`READST`** `$FFB7`: A = `$90`, or [RS-232](#rs-232)'s status while that channel was the last I/O used.
  **`SETMSG`** `$FF90`: A to `$9D`. **`SETTMO`** `$FFA2`: A to `$0285`. **`MEMTOP`** `$FF99` and **`MEMBOT`**
  `$FF9C`: with carry set, X and Y = `$0283/$0284` or `$0281/$0282`; with carry clear, the other way.
- **`open`** `$FFC0`, the file `SETLFS` and `SETNAM` set: logical number 0 is error 6; a number already open,
  error 2; ten open, error 1; device 1, error 5, checked in that order, and none of them adds a file. Add the
  file after the last one and add 1 to `$98`: number, device, and secondary address with its bits 5 and 6 set.
  On device 2, go on in `rs_open`, which [RS-232](#rs-232) describes.
  On the serial bus, when the name is not empty: `LISTEN`, `SECOND` with `$F0` plus the secondary address's low
  four bits, the name through `CIOUT`, `UNLSN`; status bit 7 after `LISTEN` or after `SECOND` is error 5, with
  nothing more sent, and the file stays added. With an empty name nothing is sent, so a device that isn't there
  shows at the file's first `chkin` or `chkout`.
- **`close`** `$FFC3`, A the logical number: a number that isn't open is no error. On the serial bus: `LISTEN`,
  `SECOND` with `$E0` plus the low four bits, `UNLSN`, whatever the status: a device that isn't there is no error.
  Remove the file by moving the last one into its place, and on device 2 go on in `rs_close`, which
  [RS-232](#rs-232) describes.
- **`chkin`** `$FFC6`, X the logical number: not open is error 3. The keyboard, the screen and device 2 become
  `$99`, and the first one on device 2 turns the receiver of RS-232 on. On the serial bus: `TALK`, `TKSA` with the
  stored secondary address; status bit 7 is error 5; the device becomes `$99`.
- **`chkout`** `$FFC9`: not open is error 3; the keyboard is error 7; the screen and device 2 become `$9A`. On the
  serial bus: `LISTEN`, `SECOND` with the stored secondary address; status bit 7 is error 5; the device becomes
  `$9A`.
- **`clrchn`** `$FFCC`: `UNLSN` when `$9A` is 4 or more, `UNTLK` when `$99` is; then `$9A` = 3 and `$99` = 0.
- **`chrin`** `$FFCF`, from the device in `$99`: [line input](#line-input) for devices 0 and 3. On the serial bus:
  13 when the status is not 0, else `ACPTR`. On device 2 it waits for the next character of RS-232's buffer that is
  not null. It keeps X and Y.
- **`getin`** `$FFE4`: the keyboard buffer for device 0, and for device 2 the next character of RS-232's buffer, or a
  null from an empty one; else as `chrin`. It keeps X and Y.
- **`chrout`** `$FFD2`, to the device in `$9A`: `print_screen` for device 3, `rs_chrout` for device 2
  ([RS-232](#rs-232)), `CIOUT` on the serial bus. It keeps A, X and Y.
- **`clall`** `$FFE7`: `$98` = 0, then `clrchn`.

The serial bus's own routines, `LISTEN` `$FFB1`, `TALK` `$FFB4`, `SECOND` `$FF93`, `TKSA` `$FF96`, `CIOUT` `$FFA8`,
`ACPTR` `$FFA5`, `UNLSN` `$FFAE` and `UNTLK` `$FFAB`, follow [iec.md](iec.md). `LISTEN` and `TALK` take the device in A;
`SECOND` and `TKSA` the whole byte to send in A, as `open`, `close`, `chkin` and `chkout` build it; `CIOUT` the data
byte in A, and `ACPTR` returns its byte in A. `CIOUT` holds each byte back in `$95` until the next one comes, so `UNLSN`
can send the last with EOI. Of these routines only `TALK` and `LISTEN` clear the status's bits, once a byte `CIOUT` held
has gone out. `TALK` sets the status to 0: a new read begins, and `chrin` reads the bus only while the status is 0, so a
file left open reads again after its last byte, as a program that reads the drive's command channel after each command
does. `LISTEN` clears bits 0 and 7 and keeps bit 6, a read time-out's bit 1 and `VERIFY`'s bit 4, which `LOAD` leaves
after its close. `open`, `LOAD` and `SAVE` set the status to 0 first. Each of the eight calls `rs_hold` first and
`rs_release` last, which hold off CIA 2's interrupts while [RS-232](#rs-232) uses them.

Four of them report a device that isn't there with status bit 7: `LISTEN` and `TALK` when no device answers ATN,
`SECOND` when no device stays as the listener once ATN is released, and `TKSA` when none takes the talker's role.
`CIOUT` never sets it: a byte no listener accepts ends in a write time-out, status bit 0.

`ACPTR` reports a byte that doesn't come with status bits 1 and 6 and returns 13: when the talker sends nothing after
the EOI answer, and when a bit doesn't come within its 255 looks at the port, as [iec.md](iec.md#the-c64-listening)
says. `chrin` then returns 13 without reading the bus, until a `TALK`. `LOAD` reports such a time-out in one of a
file's two address bytes as error 4. In a later byte it takes the 13 as the file's last and its loop ends on bit 6: it
returns with carry clear, and bit 1, which the `LISTEN` of its close keeps, says that the file was cut short
([ADR-1017](../../decisions/1017-listen-keeps-a-read-time-out-so-load-and-verify-report-it.md) has `LISTEN` keep it).
BASIC then prints `?LOAD ERROR`, or `?VERIFY ERROR` after a verify, whatever memory holds there. The tests "a LOAD that
a read time-out cuts short ends in ?LOAD ERROR" and "a VERIFY that a read time-out cuts short ends in ?VERIFY ERROR
where memory holds 13" in `tools/roms-dos-files.test.mjs` hold both, with a drive that stops before a byte and with
one that stops inside it.

## LOAD and SAVE

- **`LOAD`** `$FFD5`, A 0 to load or 1 to verify, X and Y the address to load to when the secondary address is 0, or,
  on the tape, as [The Tape](#the-tape) says: store them in `$93` and `$C3/$C4` and jump through `($0330)` to `load`.
  Devices 0 and 3 are error 9; 2 is
  error 5; an empty name is error 8. Print `SEARCHING FOR` and the name. `LISTEN`, `SECOND` `$F0`, the name,
  `UNLSN`; `TALK`, `TKSA` `$60`; read two bytes with `ACPTR`. Status bit 7 after `LISTEN`, after `SECOND` or after
  `TKSA` is error 5, with nothing more sent. Status bit 1 after either byte is error 4, after `UNTLK` and the close
  below. The two bytes are the address, unless the secondary address is 0: then `$C3/$C4` is. Print `LOADING`, or
  `VERIFYING`. Then for each byte until status bit 6: `STOP`, which ends the load with error 0; `ACPTR`; store it,
  or compare it and set status bit 4 on a difference; move `$AE/$AF` on. `UNTLK`; close with `LISTEN`, `SECOND`
  `$E0`, `UNLSN`. Return with carry clear and X and Y = `$AE/$AF`. Status bit 1 is set when a read time-out ended the
  file, as [Channels](#channels) says. Device 1 is [the tape](#the-tape), whose name may be empty: `ls_check`, which
  looks at the device and the name, goes on in `load_tape`.
- **`SAVE`** `$FFD8`, A the zero-page address of the start pointer, X and Y the address after the last byte:
  store them and jump through `($0332)` to `save`. Device 1 is [the tape](#the-tape), before any other check, so its
  name may be empty. The other devices and the empty name as for `LOAD`. Print `SAVING` and the name. `LISTEN`,
  `SECOND` `$F1`, the name, `UNLSN`; status bit 7 after that `LISTEN` or `SECOND` is error 5, with nothing more sent.
  `LISTEN`, `SECOND` `$61`; `CIOUT` the start address, low byte first, then each byte, with `STOP` checked as for
  `LOAD`; `UNLSN`; close with `$E1`.
- **Messages**, printed only while bit 7 of `$9D` is set, each beginning on a new line: `SEARCHING FOR <name>`,
  `LOADING`, `VERIFYING`, `SAVING <name>` and, on the tape, `SEARCHING` and `FOUND <name>`. The tape's `SEARCHING FOR`
  and `FOUND` show 16 characters of a name. The tape's prompts, `PRESS RECORD & PLAY ON TAPE` and `PRESS PLAY ON TAPE`,
  and the `OK` that answers a key print whatever `$9D` holds ([The Tape](#the-tape)). Each is a `$0D` and the words:
  nothing after them, but for a `$0D` behind the tape's `OK`, and no `$0D` before `PRESS RECORD & PLAY ON TAPE`.
- **`$F5C1`** prints the file name `SETNAM` set on the screen, whatever `$9D` holds, for a program that has printed a
  message of its own.

## The Tape

Device 1 is the Datassette. `SAVE` writes a program on it in the published format, with the pulses, the header, the
messages and the STOP key's checks of
[ADR-1005](../../decisions/1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md),
which fixes the tape's format, and the leaders and gaps of
[ADR-1023](../../decisions/1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md), which fixes
what `SAVE` writes around a block's copies. `LOAD` and `VERIFY` read such a tape, with the search and the errors of
ADR-1005 and the leases, the failures, the status and the STOP check of
[ADR-1033](../../decisions/1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which settles
the tape's read path. Where
[ADR-1048](../../decisions/1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md), by
which the tape follows the official KERNAL, differs from ADR-1005, it holds: the prompts, `OK`, the messages and the
wait behind `FOUND`, a name of up to 187 characters, the search past data files and error 5 at the end-of-tape header.
Where a program loads is as
[ADR-1049](../../decisions/1049-a-tapes-type-3-program-loads-where-it-was-saved-and-bit-0-of-the-secondary-address-moves-any-other.md)
says: the header's type and bit 0 of the secondary address decide it. `OPEN` on device 1 gives error 5: the tape keeps
no data files.

The code is `roms/kernal/tape.asm`, in eleven sections. Each is a lease of
[ADR-1004](../../decisions/1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which
shares the KERNAL's free bytes out between the tape and RS-232: the file whose code ends the lease's region places the
section with `.dsection`, and a `.cerror` behind it fails the build when the section passes its lease. The labels
`<lease>_lease` before the section and `<lease>_end` behind it are what `tools/roms-kernal-leases.test.mjs` holds the
tables of leases here and under [RS-232](#rs-232) to. `tape_file` and `tape_motor` stand where
[ADR-1022](../../decisions/1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md),
which keeps pieces up to `$F6BB` for the tape, puts them: behind line input, and behind `load`, before `$F5C1`.

| Lease | From | To | Bytes | Of | Holds |
| --- | --- | --- | --- | --- | --- |
| `tape_copy` | `$E4B9` | `$E542` | 138 | 139 | `tape_read_copy` |
| `tape_header` | `$E6AD` | `$E715` | 105 | 105 | `tape_read_header` |
| `tape_load` | `$E9AD` | `$EA2C` | 128 | 132 | `load_tape` and `tape_pause` |
| `tape_file` | `$EDF8` | `$EF04` | 269 | 270 | `tape_save`, the end-of-tape header's bytes, `tape_prompt`, `tape_message`, `tape_read_block` and `tape_target` |
| `tape_find` | `$F443` | `$F49B` | 89 | 90 | `tape_byte_quit`, `tape_show` and `tape_match` |
| `tape_motor` | `$F55B` | `$F5B2` | 88 | 90 | `tape_key`, `tape_start`, `tape_quiet` and `tape_end` |
| `tape_note` | `$F5D0` | `$F5EC` | 29 | 29 | `tape_byte_note` |
| `tape_byte` | `$F69C` | `$F6BB` | 32 | 32 | `tape_copy_byte` |
| `tape_line` | `$F81E` | `$F9C1` | 420 | 420 | `tape_pulse`, `tape_edge`, `tape_byte`, `tape_bit`, `tape_block`, `tape_stop`, `tape_read_pulse`, `tape_read_leader`, `tape_read_byte` with `tape_read_first`, and `tape_read_start` |
| `tape_sum` | `$FE4A` | `$FE64` | 27 | 28 | `tape_copy_sum` |
| `tape_text` | `$FEE8` | `$FF47` | 96 | 96 | The words `PRESS RECORD & PLAY ON TAPE`, `PRESS PLAY ON TAPE`, `OK`, `SEARCHING` and `FOUND`, and `tape_byte_noted` |

`tape_copy`, `tape_header`, `tape_load` and `tape_find` are the four leases that ADR-1033 adds, in pieces of the ROM
that had none; the last three are `LOAD`'s and `VERIFY`'s. `tape_note`, `tape_byte` and `tape_sum` are the three
that [ADR-1060][adr-1060] adds, by which a block's second copy gives the bytes that its first could not read: each is
the whole of a free piece, and `tape_text` has the 26 bytes behind its words from that record too.

The work bytes are the ones the published memory map gives the tape (C64-Wiki,
[Zeropage](https://www.c64-wiki.com/wiki/Zeropage)), and [Memory Locations](#memory-locations) lists them.

- **The lines.** Bit 3 of `$01` is the write line, bit 4 the sense line and bit 5 the motor line, which runs the motor
  while it is 0 ([simulator.md](simulator.md#the-tape-deck)). The sense line reads 0 while a key of the deck is down
  and 1 with none: [#160](https://github.com/NCodeGroup/c64-roms/issues/160#issuecomment-7976841931) read it so on
  VICE 3.9's `x64sc`, an emulator, for PLAY, F.FWD, REWIND and RECORD alike, so the KERNAL can't tell which key is
  down.
- **`tape_prompt`**, X the prompt's place in `tape_words`. While the sense line reads 1, no key of the deck is down:
  print the prompt, call `tape_key`, which returns once the line reads 0, and print `OK` and a `$0D`. Interrupts stay on
  while it waits. The `$0D` ends the row, so what a program prints next begins on the row below `OK`, as in the runs
  that Charles D. Sternberg's [*Commodore 64 Programs for the Home*][sternberg] prints on pages 150 and 153, and
  `SEARCHING` or `SAVING`, which begins with a `$0D` too, stands below an empty row, as on page 70 of
  [Arthur and Elaine Aron's guide][aron]. Both messages print whatever `$9D` holds, so also from a program. With a key
  down already it prints nothing and returns, so a program that loads the next one from the same tape prints no prompt.
  This, but for the end of the row, is what
  [*Mapping the Commodore 64 & 64C*](https://archive.org/details/Compute_s_Mapping_the_64_and_64C) says of the two
  prompts (Sheldon Leemon, COMPUTE!, locations 63511 and 63544, pages 233 and 234), and
  [ADR-1048](../../decisions/1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md)
  has the ROMs follow it.
- **Where a prompt begins.** `PRESS RECORD & PLAY ON TAPE` begins where the cursor stands: behind a typed line, or a
  `PRINT` that ends its row, on the next row, and behind a `PRINT` that ends in a semicolon on the text's own row.
  `PRESS PLAY ON TAPE` has a `$0D` in front of its words in `tape_words`, so behind a typed line it stands below an
  empty row. The runs on pages 9-3 to 9-12 of Bruce Presley's
  [*A Guide to Programming the Commodore Computers*](https://archive.org/details/A_Guide_to_Programming_the_Commodore_Computers)
  show both, and [ADR-1055](../../decisions/1055-saves-prompt-begins-at-the-cursor-and-loads-on-a-new-row.md)
  has the ROMs follow them.
- **`tape_save`**, from `save` when `$BA` is 1. Store the stack pointer in `$97`. `tape_prompt` with
  `PRESS RECORD & PLAY ON TAPE`. `$90` = 0; print `SAVING` and the name. Build the header in the buffer `$B2/$B3` points
  to: the type, `$01`, or `$03` when bit 0 of the secondary address is set; `$C1/$C2`; `$AE/$AF`; the name's characters,
  up to 187, and spaces up to the buffer's 192 bytes. `tape_start`. Write the header's block: a leader of 27,136 short
  pulses and the buffer's 192 bytes. Write the program's block: a leader of 6,656, and the bytes from `$C1/$C2` up to
  `$AE/$AF`. When bit 1 of the secondary address is set, write the end-of-tape block: a leader of 27,136, the bytes
  `$05 $00 $00 $00 $00` and 187 spaces. Write one short pulse more: a pulse on the tape runs from one rising edge of the
  write line to the next ([simulator.md](simulator.md#the-tape-deck)), so this pulse's rising edge ends the 80th pulse
  of the last gap. `tape_end`; return with carry clear. It changes `$AC/$AD`, and after an end-of-tape block `$C3/$C4`
  and `$AE/$AF` hold addresses in the ROM. Before each block it calls `tape_quiet`, so a silence stands there.
- **A name's length.** `SAVE` writes up to 187 characters of the name on the tape, all that a header has room for, and
  `LOAD` leaves them in the buffer from `$0341` on, so code behind the name's 16th character stands at `$0351`, 849.
  `SEARCHING FOR` and `FOUND` show 16 characters, `LOAD` and `VERIFY` compare 16, and `SAVING` shows the whole name.
  Item 6 of
  [ADR-1048](../../decisions/1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md),
  which has the tape follow the official KERNAL, gives this and its context the sources: location 183 of *Mapping the
  Commodore 64 & 64C*, page 33, and pages 467 and 481 of Raeto Collin West's [*Programming the Commodore 64*][west].
- **`tape_block`**, A the leader in units of 256 short pulses, X the zero-page address of the pointer to the first
  byte, `$AE/$AF` the address after the last byte and Y the spaces that follow the bytes: the leader; then twice the
  countdown, `$89` down to `$81` in the first copy and `$09` down to `$01` in the second, the bytes, the spaces, the
  exclusive-or of the bytes and the spaces, a long pulse and 80 short ones. The bytes end where the pointer meets
  `$AE/$AF`, or passes `$FFFF`.
- **`tape_quiet`**: a silence, in which the motor runs and the write line stays low. `tape_save` calls it before each
  block, so one stands before the header's leader, between the header's block and the program's leader, and before the
  end-of-tape block's leader, as on a C64's tape: SID Preservation's
  [Tape Format](https://sidpreservation.6581.org/tape-format/) has about 0.4 seconds between a header and its program
  and about 0.34 before the end-of-tape header behind a data file, and
  [Simon's guide](https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf) has one before a header, on page 3
  ([ADR-1056](../../decisions/1056-save-writes-a-silence-before-each-block.md), which has `SAVE` write them). The
  routine is a loop of 219 turns of 1,796 cycles: by its instructions 393,339 cycles pass from its `jsr` to its `rts`,
  0.40 seconds on PAL and 0.38 on NTSC. It looks at no key, and a `.cerror` behind its branches fails the build when
  one crosses a page. A pulse on the tape runs from one rising edge of the write line to the next, so a silence
  lengthens the 80th pulse of the gap before it, and the test machine's deck, which keeps no time before a tape's
  first edge, shows none before the first header ([simulator.md](simulator.md#the-tape-deck)).
- **`tape_byte`**: a long pulse and a medium one, the bits from bit 0 up, and a bit that makes the 1 bits odd in
  number. A 0 bit is a short pulse then a medium one, and a 1 bit a medium one then a short one.
- **`tape_pulse`**, X 0 for a short pulse, 1 for a medium one and 2 for a long one: the write line is high for half the
  pulse and low for the other half. A pulse has the length of its kind on a C64's tape: the TAP values `$30`, `$42` and
  `$56` of SID Preservation's [Tape Format](https://sidpreservation.6581.org/tape-format/) are 384, 528 and 688 cycles
  at the eight cycles that Peter Schepers's [TAP](https://ist.uwaterloo.ca/~schepers/formats/TAP.TXT) gives a value
  ([ADR-1061](../../decisions/1061-saves-pulses-have-the-tap-values-of-a-c64s-tape.md), by which `SAVE`'s pulses have
  the TAP values of a C64's tape, where ADR-1005 has the C64-Wiki's 360, 524 and 688 cycles). CIA 1's timer B
  times each half in one-shot mode, in which it stops at its underflow and bit 0 of `$DC0F` reads 0 again (MOS
  Technology, [6526 Complex Interface Adapter (CIA)](https://archive.6502.org/datasheets/mos_6526_cia_recreated.pdf),
  "One-Shot/Continuous" and control register B). `tape_edge` waits until that bit reads 0, writes `$19` to `$DC0F`,
  which loads the latch into the timer and starts it, and turns bit 3 of `$01` over. The latch is 181, 252 or 332, a
  half of 193, 264 or 344 cycles less 12. From one start of the timer to the next are the latch's count and 11 to 17
  cycles: a timer that `$19` starts runs out in cycle latch + 3, as [a 6526's does](simulator.md#cias), the wait looks
  at it every 7 cycles, and the next `$19` is written 8 cycles behind the look that reads bit 0 as 0.
  [ADR-1063](../../decisions/1063-a-pulse-of-saves-has-its-kinds-tap-value-or-the-next-one.md), by which a pulse of
  `SAVE`'s has its kind's TAP value or the next one, asks for no less than its length and at most 15 cycles more, and
  for the pulse that a tape has most of each kind to have its kind's TAP value, on PAL and NTSC alike.
  `tools/roms-kernal-tape.test.mjs` holds every pulse of a tape to
  that, and one tape to the lengths that [an emulator](#on-an-emulator) wrote for the same `SAVE`, in its image's steps
  of 8. `tape_block` loads X before each of its two loops of short pulses and not in the loop: with the load there, the
  look that ends a leader's pulse would come a turn of the wait later, and the pulse would pass its TAP value. A
  `.cerror` behind the wait's branch fails the build when the branch crosses a page, where the loop would take 8. The
  code between two pulses has to reach the wait before the timer stops, which is about 130 cycles in a short pulse's
  second half.
- **`tape_stop`**: `read_stop_row`, then `STOP` `$FFE1`, since nothing else reads the key with interrupts off.
  `tape_key` and `tape_pause` call it each time round their waits, `tape_block` after every 256 pulses of a leader but
  the last, and `tape_byte` in every byte, in its long pulse's second half. With the key down: the stack pointer from
  `$97`, `tape_end`, and error 0 through `io_error`, so `SAVE`, `LOAD` or `VERIFY` returns with carry set and A 0, and
  BASIC prints `BREAK`.
- **`tape_start`** begins a transfer: interrupts off; `$D011` with bit 4 clear, which blanks the screen, and bit 7
  clear; `$7F` to `$DC0D`, which masks CIA 1's interrupts, and to `$C0`; `$08` to `$DC0F`, timer B stopped in one-shot
  mode; bit 3 of `$01` clear, the write line low, and bit 5 clear, the motor on. The motor may run already, since the
  interrupt starts it once the key that `tape_key` waits for is down. Before all of it, `tape_start` calls `rs_hold`,
  which holds off [RS-232](#rs-232)'s interrupts once a character that the channel sends has gone.
- **`tape_end`** ends one: bit 5 of `$01` set and bit 3 clear; `$D011` with bit 4 set and bit 7 clear; 0 to `$DC0F`;
  a read of `$DC0D`, which clears what built up; `$81` to `$DC0D`, timer A's interrupt; interrupts on. Timer A runs
  on through the transfer with its interrupt masked, so the clock stands still for it and counts on afterwards. The
  motor stays off while the deck's key is still down, because `$C0` isn't 0, and once the key is up
  [the interrupt](#interrupts) makes `$C0` 0, so the next key runs the motor. Behind all of it, `tape_end` goes on in
  `rs_release`.
- **`load_tape`** is `LOAD` and `VERIFY`: `ls_check` jumps there for device 1 and takes its own return address off the
  stack, so `load_tape` returns to the caller of `load`. Store the stack pointer in `$97`; `$90` = 0; `tape_prompt` with
  `PRESS PLAY ON TAPE`; print `SEARCHING FOR` and the name's first 16 characters, or `SEARCHING` with an empty one.
  Keep the caller's address, `$C3/$C4`, in `$C1/$C2`; `tape_start`. Then for each program on the tape: `tape_target`,
  which puts that address back in `$C3/$C4`, since a program of type `$03` that the search passes leaves its own start
  there; `tape_read_header`, `tape_match`, and `tape_read_block` with the mode that `tape_match` returned. After a
  program whose name doesn't match, the bytes dropped and any fault in them ignored, go on with the next header. At the
  end `tape_end`; the status to `$90`, 0 for a program that was read whole or found
  equal; and return with carry clear and X and Y = `$AE/$AF`, the address after the last byte. A header or a program
  that can't be read ends it the same way with the status that `tape_read_block` gives, and so does a `VERIFY` that
  finds a difference, with bit 4: BASIC prints `?LOAD ERROR` or `?VERIFY ERROR`. When the search ends at the end-of-tape
  header, the status is `$80` and error 5 goes through `io_error`, so BASIC prints `?DEVICE NOT PRESENT ERROR`, the
  official KERNAL's answer: item 7 of
  [ADR-1048](../../decisions/1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md),
  which has the tape follow the official KERNAL, and its context have the sources, on both sides.
- **`tape_read_header`** reads the next block into the 192 bytes at `$B2/$B3`. A type of `$01` or `$03` is a program's
  header, and `$05` the end-of-tape header, which ends the search. Every other block is passed, as the same item says,
  and the routine reads the next one: a data file's header, type `$04`, once `tape_show` has printed its name, also when
  that is the name asked for; the blocks of the file's data, type `$02`, 192 bytes each as a header is; and a block
  whose type no description names. A block of these that can't be read ends the search as a header's does. For a
  program, `$C3/$C4`, the address to load to, becomes the header's start when the type is `$03`, and for type `$01` when
  bit 0 of the secondary address is set. Otherwise it stays as `LOAD`'s caller gave it. `$AE/$AF` becomes that address
  plus the program's length, which is the header's end less its start.
- **`tape_show`** prints `FOUND` and the header's 16 characters, for every program and data file that the search comes
  to, whether or not its name is the one asked for, as *Mapping the Commodore 64 & 64C* says (location 63276, page 233).
  Like `SEARCHING`, it prints only while bit 7 of `$9D` is set (location 157). For the message it ends the transfer with
  `tape_end`, so the screen is on and the motor off, and goes on in `tape_pause`. With the bit clear, as in a program,
  it prints nothing and the transfer runs on without a wait.
- **`tape_pause`**, the wait behind `FOUND`: until a key of the STOP key's row is down, or for ten seconds, 150 steps of
  4 jiffies, to within one step. `tape_stop` has the row read into `$91`, which is `$FF` with none of its keys down, and
  the row holds the Commodore key, CTRL, the left arrow, SPACE, 1, 2 and Q beside STOP (location 145, pages 27 and 28).
  STOP ends `LOAD` or `VERIFY` with error 0. Then `tape_start` blanks the screen and runs the motor again. A program
  that the search passes is shown as long as the one it takes. Item 5 of
  [ADR-1048](../../decisions/1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md),
  which has the tape's messages follow the official KERNAL's, gives the wait, and its context the sources: page 59 of
  the Programmer's Reference Guide for the screen and four of the keys, and page 42 of Raeto Collin West's
  [*Programming the Commodore 64*][west] for the ten seconds.
- **`tape_match`** calls `tape_show` and compares the name asked for with the header's from the first character on, 16
  at most, so a name matches every program whose name begins with it and an empty one the first program that comes. For
  a match it prints `LOADING` or `VERIFYING`, and the read goes on at once. The screen is blank by then, so that
  message shows when the transfer ends.
- **`tape_read_block`** reads a block: A the mode, `$00` to store the block's bytes, `$40` to compare them with memory
  and `$80` to drop them, X the zero-page address of the pointer to the first byte and `$AE/$AF` the address after the
  last. Its caller has stored the stack pointer in `$97` and called `tape_start`, leaves interrupts off from one block
  to the next, and calls `tape_end` after the last. It writes `$FFFF` to timer B's latch, starts the timer and reads the
  next first copy, and it reads the second unless the first gave the block whole; for each, `tape_read_start` sets
  `$AC/$AD` from that pointer and goes on in `tape_read_copy`. It returns behind the checksum of the copy that made the
  block whole, with carry clear and A 0, or `$10`, which is in `$9C`, when a compared byte differed from memory. When
  the two copies don't give the block it returns with carry set and A `$10`, or `$30` when every byte was taken and the
  checksum is wrong: bits 4 and 5 of the status, as item 10 of ADR-1060 gives them. `$90` is its caller's. A stored
  block that fails holds the first copy's bytes that read and the bytes that the second copy gave. With the STOP key
  down it returns as `tape_stop` says.
- **The two copies** give a block together, as [ADR-1060][adr-1060] has it. `tape_copy_byte` reads each byte of a copy
  and says whether the block takes it. A first copy takes each byte that reads. A byte that doesn't, for a wrong parity
  bit or pulses that are no byte, it notes: `tape_byte_note` writes the byte's address, low byte first, to the log at
  `$0100`-`$013B`, at the index in `$9E`, which counts in steps of 2 up to 60, for 30 bytes. It writes only while the
  stack pointer is `$44` or more there: the read's deepest call stands 6 bytes below, so the stack, which shares the
  page, stays above the log. A first copy with no byte noted and a checksum of 0 is the block, and the second copy stays
  unread. Behind noted bytes the second copy gives them: `tape_byte_noted` compares the address of each byte that reads
  with the log's entry at `$9F`, at a match the block takes the byte and `$9F` moves on, and every other byte is passed,
  whether it reads or not. The checksum byte is a byte like the others, at the address behind the block, and `$A6` keeps
  the exclusive-or of the bytes taken from the first copy to the second. At a copy's end `tape_copy_sum` finds the block
  whole when `$9F` has reached `$9E` and `$A6` is 0, so a noted byte that the second copy can't read either fails the
  block there. `tape_byte_quit` gives a first copy up at a 31st byte to note, at one to note with the stack pointer
  below `$44`, and where its data end early, at a long pulse and a short one where a byte is due: `$9E` becomes 0, and
  the second copy is read whole, from a checksum of 0, as it is behind a first copy with no byte noted and a wrong
  checksum. A second copy that is read whole takes each byte, and a byte that can't be read fails the block. After a
  block with no byte noted `$9E` and `$9F` are 0, and after one that the second copy made good both are twice the number
  of noted bytes.
- **`tape_read_copy`**, A the countdown's first byte, `$89` for a first copy and `$09` for a second, and `$AC/$AD` the
  address of the first byte. A countdown is looked for only behind 16 or more short pulses in a row: the long pulse
  behind them begins the first of nine bytes, which count down from A. Anything else there is no countdown, and the
  search goes on at the next 16 short pulses. A block's bytes never hold more than two short pulses in a row, so they
  are never taken for a countdown, whatever they are, and a search that begins inside a copy passes that copy. The short
  pulses before a countdown are counted no further: a gap of 60 and one of 80 read alike. A first copy's countdown is
  looked for until it comes, so a second copy that the tape comes to first is passed over. A second copy's is given up
  when 256 short pulses stand in a row, which is the next block's leader, and the next read finds that block. These two
  rules are those of [ADR-1040][adr-1040], which settles the cases that the consequences of ADR-1033 leave to the
  reader. Behind the countdown come the bytes up to `$AE/$AF` and the checksum byte, each read by `tape_copy_byte`. A
  byte that the block takes is stored, compared or dropped, and goes into the checksum, the exclusive-or of those
  bytes.
- **`tape_read_byte`** reads what `tape_byte` writes. It returns with carry set for a wrong parity bit and for pulses
  that are no byte: a marker that is not a long pulse and a medium one, or a bit that is not a short pulse and a medium
  one. Behind a wrong parity bit the next pulse begins the next byte. Behind pulses that are no byte `$A3` is not 0,
  and the next call first passes the pulses up to a long one, which it takes for its byte's long pulse, so the reader
  keeps its place by the long pulses. X is `$FF` with the carry only behind a long pulse and a short one, which end a
  copy's data.
- **`tape_read_pulse`** waits for a falling edge of the read line and returns the pulse that it ends, the time since the
  edge before: its count in A, and in X 0 for a short pulse, 1 for a medium one and 2 for a long one, with the carry
  clear for a short one alone. With `$12` in A, `bit $DC0D` gives 0 until FLAG1 or timer B sets its bit, so a look at
  the line takes 7 cycles and an edge is seen up to 6 cycles late. Timer B counts the pulse from `$FFFF` in one-shot
  mode: the routine stops it with `$08` in `$DC0F`, reads `$DC07` and `$DC06`, and starts it from `$FFFF` again with
  `$19`, with no branch between. A count is a quarter of the timer's cycles, the pulse less the 18 for which it stands,
  and up to 6 more or fewer for the two edges: the two stores are 17 cycles apart, a stopped timer counts for 2 cycles
  more, and one that `$19` starts counts first in its fourth cycle ([simulator.md](simulator.md#cias)). A count below
  the one in `$92` is a short pulse and one below the one in `$B1` a medium one, and a pulse for which the timer counted
  1,024 cycles or more has the count `$FF` and is long. The counts don't depend on where the routine stands, but for the
  wait's own branch: a `.cerror` fails the build when that branch crosses a page, which would make a look 8 cycles. A
  count of 0 is a timer that has run out, 65,536 cycles after the last edge, and stands, since the code takes more than
  4 cycles from one start of the timer to its next stop: the routine calls `tape_stop` and waits on, and the pulse that
  ends such a wait is long, as item 7 of ADR-1033 says. An edge that comes in the same look as the timer's end is not
  seen, and the next edge ends the long pulse.
- **A copy's own pulses** set the two counts, so a tape reads at the speed it runs at:
  [ADR-1054](../../decisions/1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md), by which the
  reader measures each copy, has the rule. While `tape_read_copy` looks for a countdown, `$B1` is `$FF` and
  `tape_read_leader` sets `$92` a quarter above the count of each pulse that reads short, so the next pulse is short
  when it is less than a quarter longer, and the first one of a search is too, with `$FF` in `$92`, unless its count is
  `$FF`. A bit's medium pulse is at least 1.37 times its short one, so a leader's or a gap's pulses make the 16 in a
  row, at any speed and while the speed changes, and a block's bytes don't. The pulse behind them is taken for a byte's
  long pulse: `tape_read_first` reads the medium pulse behind it, sets `$92` halfway between the count of the run's last
  pulse and the medium one's and `$B1` halfway between the medium one's and the long one's, and goes on with the byte's
  bits. Both stay for the copy. For pulses of 360, 524 and 688 cycles they stand for 442 and 606 cycles, the thresholds
  of item 4 of ADR-1005, and for the 384, 528 and 688 that SID Preservation's [Tape
  Format](https://sidpreservation.6581.org/tape-format/) gives a `.tap` image for 456 and 608. A search passes the
  pulses that are cut short as it begins or that come while it catches up, so a read finds a block when it begins 24
  short pulses or more before the countdown. `tools/roms-kernal-tape-read.test.mjs` holds a block to tapes from 30
  percent fast to 40 percent slow with either set of lengths, to a second copy at another speed than the first, to a
  leader whose speed changes and to pulses that are each up to 5 percent off, and `tools/roms-kernal-tape-load.test.mjs`
  holds `LOAD` and `VERIFY` to the two speeds.
- **Between two pulses** the code has to be back at its wait before the next edge. From the look at `tape_read_wait`
  that sees an edge to the next look, in a block whose bytes all read, it takes 202 cycles at most before a short or a
  medium pulse. Before a long pulse it takes 229 at most inside the copy that is read, in a read that compares, behind
  a byte that differs from memory, ends a page and has a parity bit of 1; 231 behind the first byte of a second copy
  that a search for a first copy passes; and 305 between the copies, behind a first copy whose checksum is wrong. An
  edge is seen up to 6 cycles late, so 208 cycles are taken at most before a short pulse, which is 252 cycles on a tape
  that runs 30 percent fast, and 311 before a long one, which is 482 there. The test "counted cycles: between two looks
  at the tape's read line" in `tools/roms-kernal-tape-read.test.mjs` holds these counts on PAL and NTSC, and fails when
  a change of the reader moves one. A byte that can't be read takes more. Behind a bit whose pulses are no bit, in a
  byte of a first copy that ends a page, it takes 223 cycles at most before the byte's next pulse. Where a byte's long
  pulse is due it takes 244 at most in a first copy, behind a byte that ends a page and is noted for a parity bit that
  reads 1 and is wrong; 274 in a second copy, in a read that compares, behind a byte that the copy gives and that
  differs from memory, ends a page and has a parity bit of 1; and 341 between the copies, behind a checksum byte noted
  for such a parity bit. With the 6 cycles that is 229 before a pulse inside a byte and 347 where a long pulse is due,
  against the 252 and the 482 cycles of a short and a long pulse on that tape. The test "counted cycles: between two
  looks at the tape's read line behind bytes that can't be read" in `tools/roms-kernal-tape-merge.test.mjs` holds
  those. Where a copy is given up, or ends in a checksum byte whose pulses are no byte, the search for the next
  countdown begins inside the copy, and a pulse missed there is one that it passes.
- **Between two blocks** a caller may take its time. Pulses that pass unread leave nothing behind but FLAG1's bit in
  `$DC0D`, which the next read takes for a short pulse, and that read finds the block when it begins 24 short pulses or
  more before the countdown. `SAVE`'s shorter leader is 6,656 pulses, so after a block read from its second copy a
  caller has 6,632 short pulses, 2,122,240 cycles on a tape that runs 11 percent fast, and after one read from its first
  copy the second copy lies between as well. In the wait behind `FOUND` the motor is off and the tape stands.
  `LOADING` or `VERIFYING` is printed with the motor on, which leaves time enough even on a screen that scrolls with the
  CTRL key down, which slows it: "a scrolling screen with CTRL down leaves LOAD time for the program on a fast tape" in
  `tools/roms-kernal-tape-load.test.mjs` holds that.
- **The STOP key in a read.** `tape_read_copy` calls `tape_stop` at each pulse while it looks for a countdown,
  `tape_read_byte` once in each byte, behind its marker, and `tape_read_pulse` each time timer B runs out. So a tape
  that gives no pulse is read until one comes or STOP is pressed, and STOP ends that wait within 65,536 cycles. While
  `tape_read_byte` passes pulses up to a long one, 19 at most inside a copy, the key is not looked at.

### On an Emulator

The test machine's CIA and tape deck are this project's own, so the tape is also checked on a machine with other ones:
VICE 3.9's `x64sc`, an emulator, not a real deck ([#179](https://github.com/NCodeGroup/c64-roms/issues/179)). On
2026-12-23 it ran this project's ROMs with no drive and a TAP image, version 1, in its deck, on PAL and NTSC. A program
of three lines and 46 bytes was typed and saved, with `SAVE"TAPECHECK",1,0` on PAL and `SAVE"TAPECHECK",1,3` on NTSC,
and the deck's keys were pressed from the monitor. The image gives each pulse in steps of 8 cycles (VICE's manual, [The
emulator file formats](https://vice-emu.sourceforge.io/vice_17.html), "The raw tape image format"), and `decodeTape` and
`decodePrograms` of `tools/c64sim/tape-format.mjs` read those pulses.

- **The program.** `decodePrograms` gives one program for each image: `TAPECHECK`, of type `$01` on PAL and `$03` on
  NTSC, from `$0801` to `$082F`, with the 46 bytes the computer's memory holds there.
- **The blocks.** Each copy passes its checksum and the parity of every byte, and has the end-of-data marker behind it.
  The leaders are 27,136 and 6,656 pulses, with 80 after each copy, and the end-of-tape block is there with secondary
  address 3.
- **The pulses.** On 2026-12-29, on VICE 3.7.1's `x64sc`, on PAL and NTSC, a program of one line was saved with
  `SAVE"HI",1,3`. In the image's steps of 8 cycles, 68,172 of its 69,074 short pulses were 384 cycles long and the
  other 902 were 392, every medium pulse was 528 and every long one 688: each kind's TAP value, `$30`, `$42` and
  `$56`, or the next for a short pulse. The test machine writes the same pulses in those steps, and
  `tools/roms-kernal-tape.test.mjs` holds it to their counts. From the rewound tape, `LOAD"NONE"` printed `FOUND HI` and
  `?DEVICE NOT PRESENT  ERROR`. A program that `SAVE"HI",1` wrote loaded from the rewound tape with `LOAD` and ran, and
  the status was 0.
- **The motor.** With no program running, PLAY, F.FWD and REWIND each move the tape, and it stops when the key goes up.
  With F.FWD down, 1 in `$C0` and bit 5 of `$01` set, the tape runs down and stands still until `$C0` is 0 again. After
  `SAVE`, with RECORD still down, the motor is off and `$C0` is `$7F`, and once the key is up it is 0.
- **The read of a block.** On 2026-12-27, VICE 3.7.1's `x64sc` ran `tape_read_block` on PAL and NTSC, called from a few
  bytes of code at `$C000`. It read the header's block of a program that `SAVE` had just written, from the rewound tape,
  into `$2000`, with carry clear and A 0. From a second image it read 113 copies of 64 bytes, each with one kind of the
  pulses of its bytes at a length near a threshold: the copies read with short pulses of up to 435 cycles, medium ones
  of 447 to 598 and long ones of 611 or more, and failed between. Those are the lengths that the 18 cycles give for
  which the timer stands. Timer B read `$FFFF`, with `$08` in `$DC0F`, after it had run out in one-shot mode.
- **`LOAD` and `VERIFY`.** On 2026-12-28, on VICE 3.7.1's `x64sc`, on PAL and NTSC, a program of two lines and 25 bytes
  was typed, saved with `SAVE"HELLO",1` and wound back with REWIND. `VERIFY"HEL",1` found it and printed `OK`. After
  `NEW`, with the tape wound back again, `LOAD` printed `PRESS PLAY ON TAPE`, `OK` once PLAY was down, `SEARCHING`,
  `FOUND HELLO` and `LOADING`, and the program listed and ran. The status was 0 after both. With PLAY still down the
  motor was off and `$C0` was `$7F`, and `TI` counted on.
- **The prompts.** On 2026-12-28, on VICE 3.9's `x64sc`, on PAL and NTSC, `SAVE"HI",1` with no key down printed
  `PRESS RECORD & PLAY ON TAPE`, `OK` once RECORD was down, and `SAVING HI`. `SAVE"TWO",1` with RECORD still down
  printed `SAVING TWO` alone. From the rewound tape, a program's `LOAD"TWO"` with no key down printed
  `PRESS PLAY ON TAPE` and `OK` and no other message, and `LOAD"TWO"` typed with PLAY down printed `SEARCHING FOR TWO`,
  `FOUND HI`, `FOUND TWO` and `LOADING`.
- **The wait behind `FOUND`.** On 2026-12-28, on VICE 3.9's `x64sc`, on PAL and NTSC, `LOAD"TWO"` typed for a tape with
  `HI` and `TWO` showed `FOUND HI` and then `FOUND TWO` with the screen on, `$D011` at `$1B`, and the motor off, bit 5
  of `$01` at 1, though PLAY was down. No key was pressed. The clock, set to 0 while `FOUND TWO` stood there, was at 568
  on PAL and 588 on NTSC when the load went on, and the program loaded whole. A program's `LOAD"TWO"` from the same tape
  passed `HI` with the screen off, and the clock, set to 0 as the transfer began, was still at 0 when `TWO` ran.
- **A long name.** On 2026-12-28, on VICE 3.9's `x64sc`, on PAL and NTSC, a program was saved under
  `"SIXTEEN LETTERS!"+CHR$(238)+CHR$(0)+CHR$(195)+CHR$(96)`, a name with the code `INC $C300` and `RTS` behind its 16
  characters. With the buffer filled with zeros, `LOAD"SIXTEEN LETTERS! ASKED FOR"` printed
  `SEARCHING FOR SIXTEEN LETTERS!`, `FOUND SIXTEEN LETTERS!` and `LOADING`. The four bytes stood at `$0351` with spaces
  behind them, `SYS849` ran them, and the program was whole.
- **The row of `OK`.** On 2026-12-28, on VICE 3.9's `x64sc`, on PAL and NTSC, a program of `SAVE"HI",1` and
  `PRINT"DONE"`, run with no key down, printed `PRESS RECORD & PLAY ON TAPE`, `OK` once RECORD was down, and `DONE` on a
  row of its own. `LOAD` then read the program back from the rewound tape.
- **The row of the prompts.** On 2026-12-28, on VICE 3.7.1's `x64sc`, on PAL and NTSC, a program that cleared the
  screen, printed `A` and ran `SAVE"HI",1` with no key down had `PRESS RECORD & PLAY ON TAPE` on the row right below the
  `A`, from `$0428`, and `OK` on the next once RECORD was down. One that printed `B` and ran `LOAD` had
  `PRESS PLAY ON TAPE` below an empty row, from `$0450`. `SAVE"FIRST"` typed at BASIC's prompt had its prompt on the row
  right below the line.
- **A data file and the end of the tape.** On 2026-12-28, on VICE 3.9's `x64sc`, on PAL and NTSC, a TAP image that the
  test machine's encoder made held a data file, its header `NOTES` and two blocks of data, then a program `HI` and an
  end-of-tape header. `LOAD` printed `SEARCHING`, `FOUND NOTES`, `FOUND HI` and `LOADING`, and the program listed.
  `LOAD"NONE"`, typed next, came to the end-of-tape header and printed `?DEVICE NOT PRESENT  ERROR`, with `$80` in
  `$90`.
- **A tape written as published.** On 2026-12-28, on VICE 3.7.1's `x64sc`, on PAL and NTSC, the ROMs played a TAP image
  that `encodeBlock` made with the pulses, the leaders and the 0.4 seconds of silence that SID Preservation's
  [Tape Format](https://sidpreservation.6581.org/tape-format/) gives a C64's tape. It holds a data file named `STAR` of
  two blocks, a program `STAR` of type `$03` saved from `$C000`, and an end-of-tape block. `LOAD"STAR"`, with no
  secondary address, printed `FOUND STAR` for each of the two files and put the program at `$C000`, where `SYS49152`
  ran it, with the status 0. `LOAD"NONE"` then printed `?DEVICE NOT PRESENT  ERROR`, and `PRINT ST` gave -128, bit 7.
- **The silences.** On 2026-12-28, on VICE 3.7.1's `x64sc`, on PAL and NTSC, a program of one line was saved with
  `SAVE"HI",1,3`. The image held a silence of 0.4 seconds in the last pulse of the gap before the program's leader and
  in the last pulse of the gap before the end-of-tape block's leader. Its six copies passed their checksums, behind
  27,136, 80, 6,656, 80, 27,136 and 80 short pulses. From the rewound tape, `LOAD"NONE"` printed `FOUND HI` and
  `?DEVICE NOT PRESENT  ERROR`, and `PRINT ST` gave -128.
- **A tape off its speed.** On 2026-12-28, on VICE 3.7.1's `x64sc`, on PAL and NTSC, the ROMs with the reader of
  ADR-1054 played TAP images that `encodeProgram` made of a one-line program, `SPEED`, each with every pulse at one
  multiple of its length: 0.6, 0.65, 0.7, 0.8, 1, 1.25, 1.4, 1.5 and 1.6 times, for pulses of 360, 524 and 688 cycles
  and for 384, 528 and 688, to the image's 8 cycles. From each of the 36 images `LOAD` printed `FOUND SPEED` and
  `LOADING`, the program ran, and the status was 0. At the first set's own lengths, 360, 528 and 688 cycles in the
  image, `$92` held `$6B` and `$B1` `$93`: 446 and 606 cycles with the 18 for which VICE's timer stands. A program that
  `SAVE"RT",1` had just written on VICE's deck loaded from the rewound tape and ran as well.

## RS-232

Device 2 is the RS-232 channel on the user port, which runs from CIA 2's NMIs as
[ADR-1006](../../decisions/1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md)
says. The channel opens, sends, receives and closes, and `LOAD`, `SAVE` and `VERIFY` on device 2 give error 5. Where
no source is named, the statements below are those of the record and of pages 348 to 359 of the *Commodore 64
Programmer's Reference Guide*, which it cites.

- **`OPEN`.** `open` puts the file into the table and goes on in `rs_open`, which ignores the secondary address. The
  name's first four characters go to `$0293` to `$0296` (Leemon, *Mapping the Commodore 64*, page 62): the control
  register, the command register and the user rate, low byte first. A character the name lacks is 0, and the ones
  behind the fourth are ignored. `$0298` gets the word length: 8, 7, 6 or 5 bits for 0 to 3 in bits 6 and 5 of the
  control register. The number of stop bits, bit 7 of that register, and the parity, bits 7 to 5 of the command
  register, stay in `$0293` and `$0294` alone. RSSTAT, `$0297`, and the four indices at `$029B` to `$029E` get 0, so
  the status is clear and both buffers are empty. Before all that `rs_quiet` ends what the channel sends, so a second
  `OPEN` cuts the character on its way and loses what the buffer held, and `$0318` gets `rs_nmi`.
- **The length of a bit** in cycles, `2 * (value + 100)`, goes to `$0299/$029A`. Bits 3 to 0 of the control register
  choose the value. 1 to 8 are 50, 75, 110, 134.5, 150, 300, 600 and 1200 baud, whose values `rs_rates_low` and
  `rs_rates_high` hold for NTSC and then for PAL, chosen by `$02A6`. 0 is the user rate at `$0295/$0296` when the name
  has a third character. Every other code, and 0 without a user rate, is 50 baud. The length has 16 bits, so a user
  value above 32667 wraps round.
- **The buffers** are the 512 bytes below the top of memory, with no check that they are free. While `$F8` is 0,
  `rs_open` lowers `$0283/$0284` by 512 and points `RIBUF` at the upper 256 bytes and `ROBUF` at the lower, which is
  the project's choice, since the guide says of the two only that they differ. It then returns 240, as
  [ADR-1038](../../decisions/1038-open-and-close-return-240-when-rs-232s-buffers-move-the-top-of-memory.md)
  has the calls do that move the top of memory. While `$F8` is not 0, as at a second `OPEN` or at one after BASIC's
  `CLR`, it keeps the two pages and returns with the carry clear.
- **`CLOSE`.** `close` takes the file out of the table and goes on in `rs_close`. `rs_quiet` ends what the channel
  sends: it masks CIA 2's interrupts, stops timer A, sets `ENABL` to 0 and Sout, bit 2 of `$DD00`, high, which cuts the
  character on its way. Bit 1 of `$DD01`, RTS, is set: it is an input after `IOINIT`, which a pull-up holds high (the
  guide, page 429). `$0318` gets `$FE47` again, the default that `RESTOR` gives it. While `$F8` is not 0, `rs_close`
  raises `$0283/$0284` by 512, sets `$F8` and `$FA` to 0, which discards what the buffers hold, and returns 240. The
  close of a second file on device 2 finds `$F8` at 0, moves nothing and returns with the carry clear. RUN/STOP with
  RESTORE leaves the buffers and the top of memory as they are, and a `CLOSE` behind it gives the bytes back.
- **Sending.** `CHKOUT` makes device 2 the output device, and `CHROUT` goes on in `rs_chrout`. The character goes into
  `ROBUF` at `RODBE`, `$029E`. While the buffer is full, with 255 characters (the guide, page 353), `rs_chrout` waits
  until the handler has taken one or RUN/STOP with RESTORE ends the wait. It changes no interrupt flag, since an NMI
  brings both. While `$FA` is 0 there is no buffer, and the character is dropped. While bit 0 of `ENABL` is 0 nothing is
  being sent, and `rs_chrout` starts CIA 2's timer A: its latch is the length of a bit less 1, since the timer counts
  from its latch to 0 (the guide, page 430), it runs on, bit 0 of `ENABL` gets 1 and the timer's interrupt is let
  through. That happens unless `$0319` holds `$FE`, the page of the default handler, `$FE47`. After RUN/STOP with
  RESTORE, which puts that handler in `$0318`, the characters stay in the buffer unsent, and the next `OPEN` or `CLOSE`
  on device 2 drops them. Only when a program puts a handler of its own that goes on to `rs_nmi` in `$0318` before that
  are they sent: the next `CHROUT` that finds room in the buffer starts the timer.
- **The handler.** `rs_nmi` pushes A and reads `$DD0D`. With bit 7 clear CIA 2 did not raise the NMI: the handler jumps
  to `nmi_passed`, behind the default handler's own read of `$DD0D`, so [RESTORE](#interrupts) works as with no channel
  open and one NMI reads the register once. A read clears the register (the guide, page 433), so a second one would
  clear the bit of a timer A that ran out since the first: the NMI that follows would find no bit, nothing would write
  the next bit of the character, and the bit on the line would last two lengths
  ([ADR-1047](../../decisions/1047-an-nmi-reads-dd0d-once.md), by which one NMI reads `$DD0D` once). With bit 7 set the
  handler works on the bits that are also set in `ENABL`, of which bit 0 is timer A's. An interrupt leaves the decimal
  mode as the program has it, since only `CLD`, `PLP`, `RTI` and `SED` change its flag (the *MCS6500 Microcomputer
  Family Programming Manual*, page 26). So the handler ends that mode before its sums, `rs_chrout` takes its 1 off the
  latch with `DEY`, and `rs_open` ends the mode for its sum and gives it back. A program that adds in decimal opens the
  channel, sends and receives as any other. At each of the timer's interrupts the handler writes `NXTBIT`, `$B5`, to
  Sout, always with the same instructions, so every bit is as late behind its interrupt as the one before it. Then it
  makes the next bit ready, as the format and its table below have it. Behind the last stop bit it takes the
  next character out of `ROBUF` at `RODBS`, `$029D`, into `RODATA`, `$B6`, and that character's start bit follows the
  stop bit at once. With no character left the stop bit gets its length, and then the handler masks the timer's
  interrupt, sets bit 0 of `ENABL` to 0 and stops the timer. So the bit is 1 until the last character has gone, which
  the loop on page 356 of the guide waits for. The first start bit comes two bits' lengths after `CHROUT` started the
  timer.
- **The format.** A character goes out as a start bit, its 5 to 8 data bits from bit 0 up, a parity bit unless there is
  none, and one or two stop bits. Its bits above the word length aren't sent. `BITTS`, `$B4`, says where the character
  is, with the same values in every format
  ([ADR-1053](../../decisions/1053-bitts-counts-down-from-11-in-every-rs-232-format.md)), and the handler leaves out the
  places that a format doesn't have:

  | `BITTS` | The character's place |
  | --- | --- |
  | 11 | `rs_nmi` has taken it, and it waits for its start bit |
  | The word length plus 2 | The start bit is on the line, and bit 0 is ready: `BITTS` goes to 10 and gets this at once |
  | Below that, to 3 | The next data bit is ready, 3 for the last one |
  | 2 | The parity bit is ready, when bit 5 of `$0294` is 1 |
  | 1 | The first of two stop bits is ready, when bit 7 of `$0293` is 1 |
  | 0 | The last or only stop bit is ready |
  | `$FF` | The last stop bit is on the line, and no character waits |

  The parity bit is made in `ROPRTY`, `$BD`, which starts at 0 with the start bit on the line and takes in each data
  bit. Bits 7 and 6 of `$0294` choose it: 00 makes the number of 1 bits odd with the parity bit counted, 01 makes it
  even, 10 is mark, always 1, and 11 is space, always 0. A program that changes `$0293`, `$0294` or `$0298` while the
  channel sends changes the character on its way too.
- **Receiving.** The receiver is off until the first `CHKIN` on device 2, which a program's first `GET#` makes (the
  guide, page 356): `rs_chkin` sets bit 4 of `ENABL` and lets FLAG's interrupt through, and a character that arrived
  before is lost. It turns nothing on while `$0319` holds `$FE`, the page of the default handler, as after RUN/STOP
  with RESTORE, where an NMI of CIA 2 would act as RESTORE. A falling edge of Sin, which is the FLAG pin too (the
  guide, page 355), is then a start bit: `rs_nmi` masks FLAG's interrupt, bit 4 of `ENABL` gives way to bit 1, and
  timer B starts with half a bit's length less 128 cycles, about what the two NMIs take up to the read of Sin, so the
  first sample falls near the middle of the start bit. A line that is high there was no start bit, and the receiver
  waits again. A bit of fewer than 256 cycles, a user value below 28, is not received. The timer runs on, and its
  latch gets `BAUDOF`, which a running timer takes when it next runs out (the guide, page 430), so each later sample
  comes a bit's length and one cycle behind the one before: the data bits, bit 0 first, then the parity bit and the
  stop bit. `BITCI`, `$A8`, which says what the next sample is, is set before the timer starts, and the latch's high
  byte is written before its low one, so an NMI of the sender's that comes in between leaves the timer no count of just
  a few cycles. Behind the stop bit's sample `rs_listen` stops the timer, bit 1 of `ENABL` gives way to bit 4 and FLAG's
  interrupt is let through again, before the character is stored, so the receiver is ready for the next start bit from
  the middle of the stop bit on. The character goes into `RIBUF` at `RIDBE`, `$029B`. The buffer holds 255 characters:
  one that finds it full is lost and sets bit 2 of RSSTAT, and one that arrives while `$F8` is 0 is dropped.
- **The format of a received character** is the one that `OPEN` was given, and `BITCI` has the same values in every one,
  as [ADR-1062](../../decisions/1062-a-faulty-rs-232-character-is-kept-and-rsstat-names-its-fault.md) has it, by which
  a character with a fault is kept and RSSTAT says what was wrong:

  | `BITCI` | The next sample |
  | --- | --- |
  | `$41` | The start bit. Behind a low one `BITCI` gets the word length plus 1 |
  | The word length plus 1, down to 2 | A data bit, which `RIDATA`, `$AA`, takes in at its top |
  | 1 | The parity bit, when bit 5 of `$0294` is 1, and otherwise the stop bit |
  | 0 | The stop bit behind a parity bit |

  With fewer than 8 data bits the character is shifted down before it is stored, and its unused bits are 0 (the guide,
  page 353). `RIPRTY`, `$AB`, gathers the parity in its bit 7. With two stop bits the first is the one that is looked
  at, and the receiver waits for the next start bit from its middle on, so a channel with two also receives characters
  with one. A program that changes `$0294` or `$0298` while a character arrives changes how that one is read.
- **What was wrong with a character.** The NMI that stores a character sets the bits of RSSTAT that say what was wrong
  with it, and the character is in the buffer all the same. A parity bit that is wrong for odd or even parity sets bit
  0. Mark's and space's isn't judged, as the guide's "parity check disabled" (page 351) has it. A low stop bit sets bit
  1, framing, and with a character of 0 bit 7, break, too. A break under odd parity sets bit 0 as well, since the
  parity bit that goes with a character of 0 is high there. A break gives one character, however long it lasts: a start
  bit is a falling edge, so none comes before the line has gone high. The bits add up until a read of the status, which
  is the channel's and not a character's: when `ST` behind a `GET#` has bit 3 set, for no character, its bits 0, 1 and
  7 can be for a character that came right behind the `GET#`.
- **Both at once.** The receiver's part of `rs_nmi` comes behind the sender's, so a sample that falls due with a bit
  doesn't hold the bit back. The handler's read of `$DD0D` lets CIA 2's line go, so an NMI of one direction can come
  inside the other's part. One of the receiver's that comes between the sender's read of `$DD0D` and its write of Sout
  holds that one bit back while it runs. At 1200 baud the other end reads the bit all the same, in every format and also
  with a clock half a percent off the channel's, as `tools/roms-kernal-rs232-receive-format.test.mjs` has it. The two
  share `ENABL`. The sender changes bit 0 with `inc` and `dec`, one instruction each. The receiver's change of bits 4
  and 1, in `rs_turn`, behind `rs_flip` and `rs_listen`, is a read and a write, and the sender's last NMI can come
  between them: the write would set bit 0 again with no sender left to clear it, and the loop on page 356 of the guide
  would never end. So `rs_turn` sets bit 0 to 0 behind its write while timer A doesn't run. The sender keeps the timer
  running while the bit is 1: `rs_chrout` starts it before it sets the bit, and the last NMI sets the bit to 0 before it
  stops it. So a receiver's NMI inside that last one finds the timer running, or the bit at 0 already, and `ENABL` is
  right behind both. A receiver's NMI can come inside another too: a line that bounces gives a second falling edge
  before FLAG's interrupt is masked. The second one's NMI starts the character, and the first one, which finds bit 4 of
  `ENABL` at 0 behind its write of the mask, leaves it alone. `rs_quiet` sets `ENABL` to 0 first, behind which an NMI of
  CIA 2 changes nothing, and stops timer B too: `OPEN` and `CLOSE` end a character that is being received and leave the
  receiver off and the buffer empty.
- **Reading.** `GETIN` on device 2 goes on in `rs_getin`: it returns the character in `RIBUF` at `RIDBS`, `$029C`,
  and sets bit 3 of RSSTAT to 0, or it returns a null and sets bit 3 to 1, from an empty buffer and while `$F8` is 0.
  `CHRIN` waits for a character that is not null, as `INPUT#` needs it, until RUN/STOP with RESTORE ends the wait,
  and returns a null at once while `$F8` is 0. `CHKIN`, `GETIN` and `CHRIN` on device 2 set `$02A5` to 2, as sending
  does. A program's calls and the handler both write RSSTAT. A read moves `RIDBS` before it writes the status, so a
  character that arrives between the two finds room. A bit of RSSTAT that the handler sets between `READST`'s read of it
  and its write of 0, or between `GETIN`'s read and write of it, is lost: a fault that is noted in those few cycles is
  not reported, and the next lost character sets bit 2 again.
- **The hold-off.** An NMI inside a serial bus routine would stretch its timing, so each of `LISTEN`, `TALK`, `SECOND`,
  `TKSA`, `CIOUT`, `ACPTR`, `UNLSN` and `UNTLK` calls `rs_hold` first and `rs_release` last. While `ENABL`, `$02A1`, is
  not 0, `rs_hold` goes on in `rs_hold_wait`, which writes `$7F` to `$DD0D` and so masks every interrupt of CIA 2. It
  writes it twice, since an NMI raised as the mask is written is taken behind the write, and the receiver's part of
  `rs_nmi` lets FLAG's or timer B's interrupt through again. `rs_release` reads `$DD0D`, which drops the interrupts that
  built up, and writes `$80` ORed with `ENABL` to it. While `ENABL` is 0 neither touches CIA 2, so a program's own CIA 2
  interrupts are left alone, and `IOINIT` sets `ENABL` to 0. Both keep A, X, Y and the carry. An NMI would stretch a
  pulse of [the tape](#the-tape) too, so `tape_start` calls `rs_hold` and `tape_end` `rs_release`, and none of the
  channel's is taken in a transfer.
- **A hold-off and a character.** A hold-off begins between two characters, as
  [ADR-1051](../../decisions/1051-a-hold-off-begins-between-two-characters-that-rs-232-sends.md) says, since `rs_nmi`
  could write no bit of a character inside one. While bit 0 of `ENABL` is 1, `rs_hold_wait` first waits while `BITTS`
  is 11, which is while a character that `rs_nmi` has taken waits for its start bit: each call lets a waiting character
  go first, also when the calls follow each other within a bit's length, as `LOAD`'s do. Then it waits while `BITTS`
  is below 11, which is until the last stop bit is on the line. Behind its write of the mask it reads `ENABL`
  and `BITTS` once more, because an interrupt can keep it from the write until the next start bit is out, and with a
  character begun it writes `ENABL`'s bits back as the mask and waits again. So Sout is high all through a hold-off,
  which lengthens a stop bit and cuts no character, timer A runs on, and the next start bit follows the release at the
  timer's next interrupt. A call waits up to thirteen bits' lengths, 0.26 s at 50 baud, before its routine's first edge
  on the bus, where the bus sets no limit ([iec.md](iec.md#the-published-timings)), and a program that sends while it
  uses the bus gets about one byte from the bus for each character. RUN/STOP with RESTORE ends the wait. With bit 0 of
  `ENABL` at 1 and no sender behind it, as when a program sets the bit itself, a call waits while `BITTS` is 11 or
  below.
- **The status.** While `$02A5` is not 0, `READST` returns RSSTAT, `$0297`, and sets it to 0; otherwise it returns
  `$90`. `$02A5` says that the RS-232 channel was the last I/O used: `rs_hold` sets it to 0, so every serial bus call
  does, `clrchn` leaves it alone, and `CHKOUT` and `CHROUT` on device 2 set it to 2. The byte is the project's
  choice: the published memory map (C64-Wiki, [Page 2](https://www.c64-wiki.com/wiki/Page_2)) gives it to the
  screen's scrolling as a temporary index, which this KERNAL's screen does not use. A transfer on the tape sets it to 0
  too, through `rs_hold`.
- **BASIC's memory.** BASIC follows each move of the top of memory, behind its two statements and at `$E1C1`, `$E1CC`
  and `$E0F9` ([basic.md](basic.md#io-statements)). That takes 70 bytes of `kernal/basic_io.asm`, where ADR-1006
  estimates 60, and none of the bytes that stay free behind the leases of [the tape](#the-tape) and of RS-232.
- **On an emulator.** On VICE 3.7.1, on 2026-12-27, with CIA 2's timer A set to 500 cycles and its interrupt on,
  `LOAD"$",8` loads the sample disk's directory on a PAL and an NTSC machine while `ENABL` is 1, and ends in
  `?FILE NOT FOUND  ERROR` on a PAL machine while it is 0, where nothing holds the NMIs off
  ([emulator.md](emulator.md)). On VICE 3.7.1, on 2026-12-28, on a PAL and an NTSC machine, a program enters the NMI's
  code at `$FE43` back to back, as an NMI that no CIA raised does, while 200 characters go out at 1200 baud. CIA 2's
  timer B, which it sets to count timer A's underflows (the guide, page 435), counts 2,002 of them, one for each bit's
  length, so no bit lasts two. On 2026-12-28, on the same VICE as a PAL and an NTSC machine, a device on the user port
  read what BASIC's `PRINT#` sent, with no byte wrong, missing or too many: `48 45 00 FF 55 0D` at each of the eight
  standard rates, `HELLO` and a RETURN at a user rate of 2400 baud, and at 1200 baud 300 characters that a program
  sent in a loop, all 256 values among them ([how](emulator.md#the-rs-232-lines)). With the same VICE and `--rs232`,
  on 2026-12-28, on a PAL and an NTSC machine, the device read each of the 250 bytes `00` to `F9` whole and in order
  behind the line `OPEN2,2,0,CHR$(8):FORI=0TO249:PRINT#2,CHR$(I);:NEXT:LOAD"$",8`, whose `LOAD` begins while bytes are
  still to go out, at 1200 baud and, with `CHR$(1)`, at 50 baud. That device reads 8 data bits and a stop bit, so a
  frame of 10 bits in another format shows it, above the data bits, the parity bit, the first of two stop bits or both
  ([how](emulator.md#the-rs-232-lines)). On 2026-12-28, on the same VICE as a PAL and an NTSC machine, it read `HELLO`
  at 1200 baud as `C8 45 4C 4C 4F` with 7 data bits and odd parity, `48 C5 CC CC CF` with even, `C8 C5 CC CC CF` with
  mark and `48 45 4C 4C 4F` with space parity, as `C8 85 8C 8C 8F` with 6 data bits, even parity and two stop bits, and
  as `48 45 4C 4C 4F` with 8 data bits and two stop bits, each as the format has it.
- **Receiving on an emulator.** On VICE 3.7.1, on 2026-12-28, on a PAL and an NTSC machine, the device on the user
  port fed bytes to a loop of `CHKIN`, `GETIN`, `READST`, `CHKOUT` and `CHROUT` that sends each character it receives
  back ([how](emulator.md#the-rs-232-lines)). The device got back `48 45 00 FF 55 0D` at each of the eight standard
  rates, and at 1200 baud all 256 values, fed one right behind the other, with no byte wrong, missing or too many,
  while the channel received and sent at once. A program's `GET#` gave `HELLO` to the screen there, and its `PRINT#`
  gave it back. On 2026-12-29, on the same VICE as a PAL and an NTSC machine, a loop sent each character back with its
  status at 1200 baud with 7 data bits and even parity: `41 C1 00 80 FF 7F 55 D5`, in which every other byte has a wrong
  parity bit, came back as the characters `41 41 00 00 7F 7F 55 55` with the statuses 0 and 1 in turn
  ([how](emulator.md#the-rs-232-lines)). With mark parity all 128 characters came back whole, fed one right behind the
  other.

The code is `roms/kernal/rs232.asm`, in sections that are leases of
[ADR-1004](../../decisions/1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which
shares the KERNAL's free bytes out between the tape and RS-232, placed as [the tape's](#the-tape) are:

| Lease | From | To | Bytes | Of | Holds |
| --- | --- | --- | --- | --- | --- |
| `rs_channel` | `$F9C2` | `$FAD8` | 279 | 280 | `readst`, `rs_open`, `rs_close`, `rs_quiet`, `rs_chkin`, `rs_listen` and `rs_turn` |
| `rs_nmi` | `$FAD9` | `$FC36` | 350 | 350 | The NMI handler, `rs_nmi` |
| `rs_io` | `$FC37` | `$FCD1` | 155 | 170 | `rs_chrout`, `rs_getin` and `rs_hold_wait` |
| `rs_tables` | `$FE73` | `$FEB0` | 62 | 63 | `rs_hold`, `rs_release`, `rs_rates_low` and `rs_rates_high` |

`rs_tables` has its lease's 50 bytes, the 8 that ADR-1006 adds for the pair's test of `ENABL` and 5 of the 15 spare
bytes behind them, as items 3 and 4 of
[ADR-1033](../../decisions/1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md) allow, which
shares out what stays free behind the leases. The rates take 32 bytes and the pair 30, where the two records estimate
26, since `rs_hold` also sets `$02A5`: 1 byte of the 63 stays free, and the other 10, up to `$FEBB`. `rs_hold_wait`
takes 56 bytes of `rs_io`. `rs_nmi` has its lease's 300 bytes and the 50 spare ones of fragment B, as the same items
allow. In fragment B 1 byte of `rs_channel` and 15 of `rs_io` stay free, the 16 from `$FCD2` to `$FCE1`: `tape_line`
fills its lease, and so does `rs_nmi`.

## The Clock and the STOP Key

- **`udtim`** `$FFEA`: add 1 to the three-byte clock at `$A0`-`$A2`; at `$4F1A00`, 24 hours, it becomes 0. Then
  `read_stop_row`.
- **`read_stop_row`** `$F6BC`: read `$DC01` until two reads agree and store it in `$91`. It changes A only. With
  `$DC00` at `$7F`, as `scan_keyboard` leaves it, `$91` is `$7F` while STOP alone is down.
- **`RDTIM`** `$FFDE`: with interrupts off, A = `$A2`, X = `$A1`, Y = `$A0`. **`SETTIM`** `$FFDB`: the other way.
  Both return with interrupts on.
- **`stop_default`**, behind `$F6ED`, `($0328)` and `STOP` `$FFE1`: A = `$91`. When it is `$7F`: `clrchn`, `$C6` =
  0, and return with the zero flag and the carry set. Otherwise return with the zero flag clear.

## The Jump Table

Three bytes each from `$FF81`: `CINT`, `IOINIT`, `RAMTAS`, `RESTOR`, `VECTOR`, `SETMSG`, `SECOND`, `TKSA`,
`MEMTOP`, `MEMBOT`, `SCNKEY`, `SETTMO`, `ACPTR`, `CIOUT`, `UNTLK`, `UNLSN`, `LISTEN`, `TALK`, `READST`, `SETLFS`,
`SETNAM`, `OPEN`, `CLOSE`, `CHKIN`, `CHKOUT`, `CLRCHN`, `CHRIN`, `CHROUT`, `LOAD`, `SAVE`, `SETTIM`, `RDTIM`,
`STOP`, `GETIN`, `CLALL`, `UDTIM`, `SCREEN`, `PLOT`, `IOBASE`: the last at `$FFF3`.

`OPEN`, `CLOSE`, `CHKIN`, `CHKOUT`, `CLRCHN`, `CHRIN`, `CHROUT`, `STOP`, `GETIN` and `CLALL` are `jmp ($031A)`
to `jmp ($032C)`, in the order of [the vectors](#vectors). Every other entry is a `jmp` to its routine.

[aron]: https://archive.org/details/doctor-arons-guide-to-the-care-feeding-and-training-of-your-commodore-64
[sternberg]: https://archive.org/details/Commodore_64_Programs_for_the_Home
[west]: https://archive.org/details/compute-s-programming-the-commodore-64-the-definitive-guide
[adr-1040]: ../../decisions/1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md
[adr-1060]: ../../decisions/1060-a-tape-blocks-second-copy-gives-the-bytes-that-its-first-could-not-read.md
