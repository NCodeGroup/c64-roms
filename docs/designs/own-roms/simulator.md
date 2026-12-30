# C64 ROMs: the Test Machine

An annex of [the ROMs' design](../own-roms.md). It specifies `tools/c64sim/`: a Commodore 64 and a 1541 drive in
Node.js, small enough to read and exact enough to test the ROMs in `roms/` without a browser. It uses only Node's
built-in modules ([ADR-1001](../../decisions/1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)).

It is a test rig, not an emulator for play: it models what the ROMs and everyday programs touch, and says so when a program
touches anything else.

## Files

| File | Exports | Holds |
| --- | --- | --- |
| `tools/c64sim/cpu6502.mjs` | `Cpu6502` | The NMOS 6502: every documented opcode, decimal mode, IRQ, NMI and the SO pin |
| `tools/c64sim/via6522.mjs` | `Via6522` | The drive's two VIAs: ports, timer 1, the interrupt flags, CA1, and CA2 and CB2 as the PCR holds them |
| `tools/c64sim/cia6526.mjs` | `Cia6526` | The C64's two CIAs: ports, timers A and B, the interrupt register |
| `tools/c64sim/gcr.mjs` | `encodeGcr`, `decodeGcr`, `tryDecodeGcr`, `diskFromD64`, `blankDisk`, `sectorsOfRing`, `d64FromDisk`, `NO_BYTE`, `bitRateOf`, `byteTime` | The 1541's group code, a disk's tracks as the head reads and writes them, their bit rates and byte times, and the sectors and the image they decode to |
| `tools/c64sim/drive1541.mjs` | `Drive1541` | The drive: its CPU, RAM, ROM, VIAs, motor, head and disk |
| `tools/c64sim/c64.mjs` | `C64` | The computer: its CPU, memory map, VIC-II and SID registers, CIAs, keyboard and bus, and the cassette port and the user port, which the deck and the peer plug into |
| `tools/c64sim/tape-format.mjs` | `encodeProgram`, `decodePrograms` and twelve more | [The tape format](#the-tape-format): a tape's pulses, written and read back |
| `tools/c64sim/tape-deck.mjs` | `TapeDeck` | [The tape deck](#the-tape-deck) on the cassette port |
| `tools/c64sim/rs232-peer.mjs` | `Rs232Peer` | [The RS-232 peer](#the-rs-232-peer) on the user port |
| `tools/c64sim/machine.mjs` | `Machine`, `loadRoms` | A C64 with or without a drive, stepped together, with the helpers the tests use |
| `tools/c64sim/floats.mjs` | `writeFloat`, `readFloat`, `writeFac1`, `readFac1` and five more | [BASIC's numbers](#basics-numbers), in memory and in the accumulators |

Every class takes plain `Uint8Array` ROM images and never reads a file; `loadRoms` is the one function that does.

## CPU

`new Cpu6502({ read, write })`, where `read(address)` returns a byte and `write(address, value)` stores one.

- State: `a`, `x`, `y`, `sp`, `pc`, the flags as booleans `n`, `v`, `d`, `i`, `z`, `c`, and `cycles`, a count that only
  grows.
- `reset()` loads `pc` from `$FFFC`, sets `i`, sets `sp` to `$FD` and adds 7 cycles.
- `step()` runs one instruction, or takes one pending interrupt instead, and returns the cycles it took.
- `elapsed` says which cycle of its instruction an access is made in: while the CPU calls `read` or `write`, it holds
  the cycles of the instruction that came before that access, 0 for the opcode's and 3 for the read of `lda $dc0d`,
  and between two instructions it is 0. The accesses fall on the bus cycles that SingleStepTests' tests give them
  (`vendor/65x02/README.md`): an instruction reads or writes its operand in its last cycle, and one that changes a
  byte of memory, a shift, `INC` or `DEC`, reads it in the third cycle from the end and writes it in the last. An
  interrupt's pushes and vector reads get the cycles `BRK`'s have. The CPU makes only the accesses an instruction
  needs: a cycle in which a 6502 reads or writes something else, such as the old value that a shift writes back
  first, passes without one.
- `irq` is a level: while it is true and `i` is clear, the next `step()` takes the interrupt through `$FFFE`.
  `nmi()` latches an edge, which the next `step()` takes through `$FFFA`. Both push `pc` and the flags with the break
  bit clear, set `i` and take 7 cycles. `BRK` pushes `pc + 2` and the flags with the break bit set.
- `setOverflow()` sets `v`: the drive's byte-ready line.
- Cycle counts are the documented ones, with the extra cycle for a page crossed on indexed reads and for a branch
  taken, and one more for a branch taken to another page.
- Decimal mode: `ADC` and `SBC` give the NMOS results for every operand, valid BCD or not.
- An undocumented opcode throws `Error("undocumented opcode $xx at $xxxx")`: no ROM in `roms/` uses one.

## C64

`new C64({ kernal, basic, chargen, ntsc = false })`.

### Memory

64 KB of RAM. The CPU port at `$00` (direction) and `$01` (data) picks what the CPU sees; a port bit that is an input
reads 1, except bit 4 while a key of [the tape deck](#the-tape-deck) is down. With `l`, `h` and `c` the low three bits
of the port's value:

| Address | Reads | Writes |
| --- | --- | --- |
| `$A000`-`$BFFF` | BASIC ROM when `l` and `h` are 1, else RAM | RAM |
| `$D000`-`$DFFF` | I/O when `c` is 1 and `l` or `h` is 1; the character ROM when `c` is 0 and `l` or `h` is 1; else RAM | I/O when `c` is 1 and `l` or `h` is 1; else RAM |
| `$E000`-`$FFFF` | KERNAL ROM when `h` is 1, else RAM | RAM |

### I/O

- `$D000`-`$D3FF`, the VIC-II: 64 registers, mirrored. A write stores the byte; a read returns it, except:
  registers 47 to 63 read `$FF`; `$D011` bit 7 and `$D012` give the raster line; `$D019` reads `$71` while the
  raster flag is latched and `$70` while it isn't; `$D01E` and `$D01F` read 0. The raster line advances every
  63 cycles and wraps at 312 (PAL), or every 65 cycles at 263 (`ntsc`). Each time the line advances to the compare
  value (`$D012`, bit 8 from `$D011` bit 7, as last written), the raster flag, bit 0 of `$D019`, latches,
  whatever `$D01A` holds, and stays until 1 is written to that bit: a program that leaves the interrupt off
  polls the flag to wait for a line, as a program that waits for a frame does. The IRQ line is held while the flag is
  latched and `$D01A` bit 0 is set.
- Bad lines: while `$D011` bit 4 is set, on each line from 48 to 247 whose low three bits equal `$D011`'s low three
  bits, the C64's CPU loses 40 cycles: the machine adds them to the C64's cycle count without running it.
- `$D400`-`$D7FF`, the SID: writes are kept in `sid[0..28]` for tests; reads give 0.
- `$D800`-`$DBFF`, colour RAM: the low four bits are kept; the high four read 1.
- `$DC00`-`$DCFF`, CIA 1, and `$DD00`-`$DDFF`, CIA 2: 16 registers each, mirrored.
- `$DE00`-`$DFFF`: reads give `$FF`.

### CIAs

`Cia6526` models registers 0 to 3 (ports and directions), 4 to 7 (timers A and B, which count system cycles, in
one-shot or continuous mode, with force-load), 13 (the interrupt mask on write; on read the flags, which the read
clears, with bit 7 set when a flagged source is enabled) and 14 and 15 (the control registers: bit 0 starts a
timer, bit 3 is one-shot, bit 4 force-loads). Timer B counts cycles only. Registers 8 to 11, the time of day, hold
what is written; register 12 reads 0. CIA 1's interrupt drives the CPU's `irq`; CIA 2's drives `nmi()` on its
rising edge. `restoreKey()` on the machine also calls `nmi()`.

`flag()` is a falling edge on a CIA's FLAG pin: it sets bit 4 of the flags whether the mask enables it or not, as the
[6526's data sheet](https://archive.6502.org/datasheets/mos_6526_cia_recreated.pdf) says of the pin. CIA 1's FLAG is the
cassette port's read line and CIA 2's the user port's pin B, which is Sin. `restoreKey()` sets no flag of CIA 2.

A timer follows its control register a cycle at a time, as Wolfgang Lorenz's
[A Software Model of the CIA6526](https://ist.uwaterloo.ca/~schepers/MJK/cia6526.html), version 2.15, has a 6526's: "Two
clocks after bit 0 in the CRA has been set to 1, the timer will start counting from its current value back to zero", and
its table for the programs CIA1TB123 and CIA2TB123 gives what a read of the counter shows in each of the four cycles
behind a write of the control register. A timer that is started counts first in the third cycle behind the write, and
one that is stopped counts in the first two still. A force-load loads the counter in the second cycle and drops the
count of the third, so a timer that `$11` or `$19` loads and starts counts first in the fourth. "When the counter has
reached zero, it is reloaded from the latch as soon as there is another clock waiting in the pipeline": the timer's flag
is set in that cycle, the count behind the load is dropped as behind a force-load, and in one-shot mode, set in that
cycle or the one before, bit 0 of the control register reads 0 from that cycle on. So a running counter reads its latch
for two cycles and never 0, a timer runs out every latch + 1 cycles, and one that `$19` starts runs out in cycle
latch + 3. A write to the high byte of a stopped timer's latch loads its counter at once. The interrupt line follows a
flag at once, a cycle sooner than that description has a 6526's, and the timers put nothing out on port B. On
2026-12-29, a program made each of the table's six writes, wrote `$09`, `$11` and `$19` to timers with latches of 2 to
6, and set and cleared the one-shot bit one and two cycles before a timer ran out, and read the counter, the control
register or register 13 from 4 to 11 cycles behind each write: it read the same 227 bytes on the test machine and on
VICE 3.7.1's `x64sc`, on PAL and NTSC ([#364](https://github.com/NCodeGroup/c64-roms/issues/364)).

The machine runs a whole instruction at a time: the timers count its cycles when it ends, and an edge that falls within
it is flagged then. An access of registers 4 to 7 and 13 to 15, the timers, the interrupt register and the control
registers, is the exception, a read or a write. The cycles of its instruction that came before the access, which the
CPU's `elapsed` holds, 3 for `lda $dc0d` and for `sta $dc0f`, count before it, on both CIAs' timers and on the deck and
the peer, and the rest count when the instruction ends. So a write of a control register takes effect in its own cycle,
a read of a counter gives the count of its own cycle, and a read of register 13 gives and clears the flag of a timer
that ran out in those cycles and of an edge that fell in them. A handler that reads register 13 a second time loses such
a flag, which [ADR-1047](../../decisions/1047-an-nmi-reads-dd0d-once.md) rules out for an NMI: one NMI reads `$DD0D`
once. A flag set in the read's own cycle or behind it stays for the next read. The machine counts whole cycles, and that
boundary is its own rule. CIA 2's interrupt for a flag set before the read is an edge on the NMI line, which the CPU
keeps although the read lets the line go again; CIA 1's is over before the next `step()` tests `irq`, and is not taken.
A bad line's 40 cycles count behind the instruction they fall in. An access of a port, a direction register or the time
of day counts nothing, and neither does an access between two instructions, as a test makes one.

CIA 1's ports are the keyboard and the joysticks. `keys` is a set of key numbers 0 to 63, `column * 8 + row`, as
[kernal.md](kernal.md#the-keyboard) lists them. Port A's pins are the columns and port B's the rows:

- A pin of port B reads 0 when a pressed key joins its row to a column whose port A pin is 0, or when joystick 1
  pulls it (bits 0 to 4: up, down, left, right, fire).
- A pin of port A reads 0 when it is an output writing 0, when joystick 2 pulls it (bits 0 to 4), or when a pressed
  key joins its column to a row whose port B pin is an output writing 0.
- Every other pin reads 1.

CIA 2's port A carries the serial bus, as [iec.md](iec.md#the-lines) lays out; bits 0 to 2 read what was written. Bit 2
is also Sout and port B's bit 0 is Sin, the data lines of [the RS-232 peer](#the-rs-232-peer); port B's other bits read
1 as inputs.

## The serial bus

Three open-collector lines, `atn`, `clk` and `data`: a line is low when any device pulls it. The C64 pulls a line
while its CIA 2 port A bit (3 ATN, 4 CLK, 5 DATA) is an output writing 1; bit 6 reads 1 while `clk` is high and bit 7
reads 1 while `data` is high. The drive side is in [Drive](#drive). With no drive in the machine, nothing else
pulls a line.

## Drive

`new Drive1541({ rom, device = 8, bus, disk, writeProtected = false })`: `rom` is 16384 bytes, `bus` the serial bus the
drive is on (the C64's `bus`; a `SerialBus` of its own when left out), `disk` what `diskFromD64` or `blankDisk` returns,
or `null` for no disk, and `writeProtected` whether the disk's write-protect tab is covered.

- Members: `cpu`, `ram` (2048 bytes), `via1`, `via2`, `bus`, `disk`, `writeProtected`, `read(address)` and
  `write(address, value)` (memory as the drive's CPU sees it), `halfTrack`, `motor` and `led` (booleans), `position`,
  `cycles`, `step()`, `watchBus()` and `reset()`. A test puts another disk in by setting `disk`, and covers or uncovers
  its tab by setting `writeProtected`.
- `step()` runs one instruction of the drive's CPU, or takes a pending interrupt, adds the cycles it took to
  `cycles`, counts them on both VIAs' timers, turns the disk by them and returns them. `reset()` resets both VIAs
  and the CPU, sets `cycles` to 0, turns the motor and the LED off and releases the bus; the RAM, `halfTrack` and
  `position` stay as they are, and port A reads `$00` with no sync seen until the next byte passes the head.
- Memory: RAM at `$0000`-`$07FF`; VIA 1 at `$1800`-`$180F`; VIA 2 at `$1C00`-`$1C0F`; the ROM at `$C000`-`$FFFF`,
  and again at `$8000`-`$BFFF`. Any other address reads `$FF`: the RAM and the VIAs have no mirrors. A write
  anywhere but the RAM and the VIAs does nothing.
- `Via6522` models registers 0 to 3 (ports and directions), 4 to 7 (timer 1: counter and latch, one-shot or free-running
  by ACR bit 6), 11 (ACR, whose bit 0 the drive reads for VIA 2's port A), 12 (PCR), 13 (the flags: bit 6 timer 1, bit 1
  CA1, bit 7 any enabled flag; writing a 1 clears a flag, and so does reading the timer's low counter for bit 6 and
  reading or writing port A for bit 1) and 14 (the enable mask, set and cleared through bit 7). Either VIA's enabled
  flag drives the drive CPU's `irq`. `ca2` and `cb2` give the level the PCR holds each line at, by its bits 3 to 1 and 7
  to 5: `true` for `111`, high, `false` for `110`, low, and `null` for the six other modes, in which the test machine
  drives the line neither way.
- A port's pins: a bit whose direction bit is 1 is an output, and drives and reads the bit written; a bit whose
  direction bit is 0 is an input and drives nothing. So "written 1" below means an output bit written 1, and
  each of the drive's outputs is a bit of `orb & ddrb`: after `reset()`, with every bit an input, the drive pulls
  no line, the phase is 0, the motor and the LED are off and the bit rate is `00`. An input the lists below give
  no reading for reads 1.
- VIA 1 port B: bit 0 reads 1 while `data` is low; bit 1 written 1 pulls `data`; bit 2 reads 1 while `clk` is low; bit 3
  written 1 pulls `clk`; bit 4 is ATNA; bits 5 and 6 read `device - 8`; bit 7 reads 1 while `atn` is low. The drive also
  pulls `data` whenever bit 7's state differs from ATNA: the hardware's answer to ATN. CA1 is bit 7's signal, high while
  `atn` is low, as [dos1541.md](dos1541.md#hardware) says: it is flagged when `atn` goes low while PCR bit 0 is 1, CA1's
  positive edge, and when `atn` goes high while that bit is 0. Bits 0 and 2 read the lines as they stand, the drive's
  own pull included.
- `watchBus()` brings the drive up to date with the lines: it flags CA1 when `atn` has changed since the call before, to
  low with PCR bit 0 set or to high with it clear, pulls or releases `data` by bit 1 and by ATNA against `atn`, and sets
  the CPU's `irq`. The drive calls it when VIA 1's port B or its direction is written and before and after each
  instruction in `step()`, and the machine calls it after each C64 instruction: the answer to ATN needs no instruction
  of the drive's.
- VIA 2 port B: bits 0 and 1 are the stepper's phase, bit 2 the motor, bit 3 the LED, bit 4 reads 1 when a disk is in
  and its write-protect tab isn't covered, and 0 for a protected disk and for no disk, bits 5 and 6 the bit rate, bit 7
  reads 0 while a sync mark is under the head. Port A reads the last byte read from the disk while VIA 2's ACR bit 0,
  the port's latch, is set (`$1C0B`). With the bit clear it reads `$00`: a real port then follows the bits passing the
  head, so a ROM that reads it without the latch reads no byte, and the test machine makes that plain. The bits port A
  drives, `ora & ddra`, are the byte the head writes next.
- The head: `halfTrack` runs from 0 (track 1) to 83 and starts at 34 (track 18). It rests where the stepper's phase is
  its half track's own, `halfTrack & 3`: 0 on track 1 and every other odd track, 2 on every even one, such as 18, and
  1 and 3 between tracks. Writing the phase one more than the head's half track has, modulo 4, moves it up one; one
  less moves it down one. Writing the phase its half track has, or the opposite one, moves nothing, and neither does a
  step into the stop at either end: the head then keeps a half track whose phase isn't the one written, and moves
  again when a write names a phase next to its own. So the phase, not the count of the steps, says where a homing
  ends: against the stop of track 1 the head stays for the phases 3 and 2, moves in half a track for 1 and back for 0,
  and after 90 half steps outwards it is on track 1 with that track's phase only when the last phase is 0. `reset()`
  leaves the head where it is. The phases are those *Inside Commodore DOS* prints for a 1541's tracks, and five
  homings end where VICE's do:
  [ADR-1039](../../decisions/1039-the-homing-ends-on-phase-0-and-the-test-machines-head-follows-the-phase.md), by which the
  homing ends on phase 0 and this head follows the phase, has both, and says what no published document does: where
  the head goes for the opposite phase and against a stop. An odd `halfTrack` is between tracks and reads nothing, and
  so does one above 68 (track 35).
- The disk turns while the motor bit is set, and stands still, with port A and the sync bit as they are, while it
  is clear. `position` counts the bytes that have passed the head, from 0: the byte that passes at position `p` is
  byte `p` modulo the ring's length of the ring under the head.
- `diskFromD64(bytes)` gives each of the 35 tracks as a ring of GCR
  bytes: for each sector, 5 bytes `$FF`, the header block (10 bytes: `encodeGcr` of `$08`, the checksum, the sector,
  the track, the second and the first id byte, `$0F`, `$0F`), 9 bytes `$55`, 5 bytes `$FF`, the data block (325
  bytes: `encodeGcr` of `$07`, the 256 data bytes, their exclusive-or, `$00`, `$00`) and 9 bytes `$55`. The header's
  checksum is the exclusive-or of the sector, the track and the two id bytes, which come from offsets `$A2` and
  `$A3` of track 18, sector 0. Tracks 1 to 17 have 21 sectors, 18 to 24 have 19, 25 to 30 have 18 and 31 to 35
  have 17.
- A byte passes the head every 26 cycles on tracks 1 to 17, 28 on 18 to 24, 30 on 25 to 30 and 32 on 31 to 35.
  The bit rate the ROM must select (port B bits 6 and 5) is `11`, `10`, `01` and `00` for those four zones. With
  the wrong bit rate, or between tracks, or with no disk, port A reads `$00`, no sync is seen and no byte is ready.
  The disk turns all the same, a byte's time being the one of the track under the head, 32 cycles past track 35.
  A byte arrives at the end of the instruction in which its time is up.
- Sync: bit 7 of port B reads 0 from the second byte of a run of `$FF` until the first other byte arrives. A byte
  that isn't part of a sync run is "ready" as it arrives: the drive calls the CPU's `setOverflow()` if VIA 2's PCR
  has bits 1 to 3 set (`(pcr & $0E) == $0E`). The first `$FF` of a run is not part of the sync run: it is ready
  as it arrives, as the one `$FF` a data block can hold is, and every later `$FF` of the run is not. The byte
  that ends the run is ready.
- The head writes while VIA 2 holds CB2 low, bits 7 to 5 of its PCR being `110`, and reads otherwise: `$CE` in `$1C0C`
  writes and `$EE` reads, both with byte-ready on. The R6522's data sheet, one of
  [the design's references](../own-roms.md#references), gives `110` as low output and `111` as high output in its
  peripheral control register, and Ruud Baltissen's "1541: Transferring data", another, says: "By negating output CB2 of
  6522#2, the writing process is started." After `reset()` the head reads.
- The disk passes the head in cells of one byte's time, the cells a read takes its bytes from. As a cell ends, the drive
  takes the byte port A drives and writes it in the cell that begins, so a byte stored in `$1C01` after one byte-ready
  is on the disk at the second byte-ready after it. Baltissen's page gives both: a shift register loads port A's byte
  when a counter "has counted 8 pulses", and "the first active "Byte ready" signal means the data is clocked into the
  165 and only the second signal means the data is actually written to the disk". This is the byte time
  [ADR-1018](../../decisions/1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md) leaves
  to the test machine, and the write that record gives is right for it.
- While the head writes, a byte is ready as each cell ends, also where a read has none ready, with the wrong bit rate,
  between tracks and with no disk: the drive calls `setOverflow()` if the PCR holds CA2 high, as for a byte read. No
  sync is seen, which Baltissen's page says "only can occur during read sessions", and port A's inputs read `$00`.
- A cell holds a byte only when the head wrote all of it at the track's bit rate. `NO_BYTE`, `$00`, is what a cell holds
  otherwise: one in which the head was switched to writing or back, one written at another bit rate, and every cell of
  an unformatted track. `$00` holds no code of the table below, so a block that lies over such a cell doesn't decode.
  All of an instruction's cycles count as written or as read, by how the head stands when the instruction ends.
- No document read says what a cell reads as when the head wrote part of it or wrote it at another bit rate, or what an
  unformatted track reads as, so `NO_BYTE` there is the test machine's own choice, and a ROM must not count on it.
  Michael Steil's "Visualizing Commodore 1541 Disk Contents – Part 2: Errors", one of
  [the design's references](../own-roms.md#references), has the first 4 to 5 bits of a write "unstable when read".
- Nothing is written on a write-protected disk, where Baltissen's page has no current flow through the head's coils, nor
  with no disk, between tracks or past track 35, and a program that writes there runs as on a disk that takes the write,
  a byte being ready as each cell ends. With the motor off the disk stands still: nothing is written and no byte is
  ready.
- A write longer than the track goes on over its start
  ([ADR-1019](../../decisions/1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md)): for a write too, the
  cell at position `p` is byte `p` modulo the ring's length.
- `blankDisk()` gives an unformatted disk: 35 rings of `NO_BYTE`, each as long as a turn of 200,000 cycles, 7692 bytes
  on tracks 1 to 17, 7142 on 18 to 24, 6666 on 25 to 30 and 6250 on 31 to 35 (ADR-1019). A ring `diskFromD64` gives is
  shorter, 363 bytes a sector.
- `sectorsOfRing(ring)` gives the sectors a ring holds, in the order their headers pass from the ring's first byte, each
  as `{ track, sector, id1, id2, data, error }`: `data` is the sector's 256 bytes and `error` is `null`, or `data` is
  `null` and `error` is `'header checksum'`, `'no data block'` or `'data checksum'`. A block begins at the first byte
  that isn't `$FF` after two or more that are, as the drive sees a sync mark, and may run over the ring's end onto its
  start; a header's data block is the block after it.
- `d64FromDisk(disk)` gives the 174,848 bytes of the `.d64` image a disk's 35 rings decode to. It throws when one of the
  683 sectors is missing, is on its track twice or doesn't decode, and names the first four of them.
- `encodeGcr` turns each 4 bytes into 5: each nybble, high first, becomes five bits by this table, and the 40 bits
  are packed high bit first.

| Nybble | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | A | B | C | D | E | F |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Code | 01010 | 01011 | 10010 | 10011 | 01110 | 01111 | 10110 | 10111 | 01001 | 11001 | 11010 | 11011 | 01101 | 11101 | 11110 | 10101 |

## The tape deck

`new TapeDeck({ tape })` is a Datassette, and `c64.deck = deck` plugs it into the cassette port, `machine.c64.deck` on a
[machine](#machine): the field is `null` until then, and `reset()` leaves the deck as it is. A tape is a list of pulses,
each the cycles from one falling edge of the read line to the next, the same list on PAL and NTSC.

- The CPU port's bit 3 is the write line, bit 4 the sense line and bit 5 the motor line (the
  [Programmer's Reference Guide](https://archive.org/details/c64-programmer-ref), page 260). Bit 4 as an input reads 0
  while a key is down (C64-Wiki, [Cassette Port](https://www.c64-wiki.com/wiki/Cassette_Port);
  [ADR-1005](../../decisions/1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md)).
  `c64.motor` is true while bit 5 is 0, which powers the motor (pages 320 and 321), and `c64.tapeWrite` while bit 3 is
  1; an input bit counts as 1.
- `play()` presses PLAY and `record()` RECORD with it, `stop()` lets them up and `rewind()` winds the tape to its start.
  `keyDown` is true while a key is down: one switch serves every key.
- The tape moves a cycle for each cycle of the C64, and only while the motor line is on and a key is down; that it needs
  a key is the model's rule. `position` is the index of the pulse at the head and `elapsed` its cycles gone by.
- Playing: as a pulse ends, the read line falls, which is `flag()` on CIA 1 when that instruction ends, or before the
  instruction's access of a CIA's timers or register 13 for a pulse that ends in the cycles before that access
  ([CIAs](#cias)).
- Recording: `record()` cuts the tape at the head. From then on each rising edge of the write line, taken when its
  instruction ends, adds a pulse of the cycles since the rising edge before it, so `n + 1` edges write `n` pulses: a
  pulse is measured between rising edges of the write line and falling edges of the read line (C64-Wiki,
  [Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding)), so a recorded tape plays back as written.
- The C64 calls `run(cycles, motor, write)` after each instruction, and before an instruction's access of a CIA's timers
  or register 13 for the cycles before that access, which returns the read line's falling edges.

### The tape format

`tools/c64sim/tape-format.mjs` writes and reads the published Datassette format, from C64-Wiki's
[Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding),
[Simon's Mostly Reliable Guide to the Commodore Tape Format](https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf)
and SID Preservation's [Tape Format](https://sidpreservation.6581.org/tape-format/), and from no ROM. Where they differ,
the encoder writes one of them and the decoder reads them all.

- A pulse is `SHORT`, `MEDIUM` or `LONG`, 360, 524 or 688 cycles: the wiki's 352, 512 and 672 microseconds at
  1,022,727 Hz, as ADR-1005 works them out. `SAVE` writes SID Preservation's 384, 528 and 688
  ([ADR-1061](../../decisions/1061-saves-pulses-have-the-tap-values-of-a-c64s-tape.md), by which `SAVE`'s pulses have
  the TAP values of a C64's tape), and the encoder keeps the wiki's. `pulseType(cycles)` gives `'S'` below 442 cycles,
  `'M'` up to 605 and `'L'` above, as ADR-1005 tells them apart.
- A 0 bit is short then medium and a 1 bit medium then short. A byte is 20 pulses: long then medium, its bits from bit 0
  up, and a parity bit that makes the 1 bits odd in number.
- `encodeBlock(payload, { leader, gap, damage })` gives `leader` short pulses, then two copies: the countdown `$89` to
  `$81`, `$09` to `$01` in the second, the payload, the exclusive-or of its bytes, a long pulse and `gap` short ones.
  `tapeHeader({ type, start, end, name })` gives a header's 192 bytes: type 1 or 3, or 5 for the end of the tape, the
  start address, the address after the last byte, and up to 187 characters of name with spaces behind a shorter one.
- `damage` is `'none'`, the default, `'first'` or `'both'`, the copies to damage. A damaged copy has the third byte of
  its payload, or the last of a shorter one, inverted, with a parity bit that fits the inverted byte: its checksum
  fails and its parity holds. That byte is the start address's high byte in a header and the first line number's low
  byte in a BASIC program, never the link before it, which BASIC's `LOAD` writes again. Any other value, and damage to
  an empty payload, throws a `RangeError`.
- `spoilByte(pulses, first, fault)` changes the pulses of one byte of a copy, the one whose long pulse is at the index
  `first`, so a test can spoil different bytes of the two copies. `'parity'` swaps the pulses of the parity bit, and
  `'value'` those of bits 0 and 1, which gives another byte whose parity holds. `'pulse'` makes the first pulse of bit
  1 long and `'mark'` makes the byte's long pulse a medium one: pulses that are no byte. Any other fault throws a
  `RangeError`.
- `encodeProgram({ name, start, bytes, type, leader, blockLeader, gap, damageHeader, damageData, endOfTape })` gives
  the header's block, then the bytes as one block of any length. `LEADER` and `BLOCK_LEADER`, 27,136 and 6,656 short
  pulses, are the `$6A00` and `$1A00` of Simon's guide and SID Preservation. `GAP`, 60, is the wiki's, where the other
  two have 79 or 80, counted, as `GAP` is, from the pulse after the long one.
  [ADR-1023](../../decisions/1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md) gives
  `SAVE` the same leaders and a gap of 80, and
  [ADR-1056](../../decisions/1056-save-writes-a-silence-before-each-block.md), which has `SAVE` write a silence
  before each block, a silence that the encoder leaves out. `QUIET` is its length in cycles, which a test adds to
  the last pulse of the gap before a block, where `SAVE`'s silence stands. `damageHeader` and `damageData` are the
  `damage` of the two blocks.
- `endOfTape: true` adds the end-of-tape block that `SAVE` writes with secondary address 2 or 3: a header of type 5,
  its addresses 0 and its name blank, with `leader` short pulses before it, as ADR-1023 has it. SID Preservation calls
  it an empty header, one whose name and body bytes are all `$20`. No description gives its addresses, so the 0s are
  the project's reading.
- `decodeTape(pulses)` gives each copy as `{ leader, second, payload, checksum, parity, ended }`: the short pulses
  before it, whether its countdown starts at `$09`, whether its checksum holds, its bytes with a wrong parity bit, and
  whether a long and a short pulse, the end-of-data marker, follow. It passes over every pulse outside a copy, so any
  gap, a silence and a second copy straight after the first's marker read too.
- `decodePrograms(pulses)` gives `{ type, start, end, name, bytes }` for each header of type 1 or 3, with `bytes` the
  next block's payload, or `null`. A block's payload is that of its first copy whose checksum and parity hold and
  whose length is the block's, 192 bytes for a header and `end - start` for a program: a copy cut short at a bad pulse
  can pass its checksum.

## The RS-232 peer

`new Rs232Peer({ bitCycles, dataBits = 8, parity = 'none', stopBits = 1 })` is the device at the other end of the user
port's three-line RS-232 interface, and `c64.peer = peer` plugs it in, as a deck is.

- Sout, which the C64 sends on, is CIA 2's port A bit 2, and Sin is port B's bit 0 and the FLAG pin together (the
  Programmer's Reference Guide, table 6-1, page 355), at 0 and 5 volts (page 348). A line is high when idle and for a 1
  bit and low for a start bit and a 0 bit: closing a file leaves Sout high (page 354), and
  [ADR-1006](../../decisions/1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md)
  takes a start bit from FLAG's falling edge. `c64.sout` and `peer.sin` are true while their line is high.
- `bitCycles` is a bit cell in cycles, whole or not: the `2 * (value + 100)` of ADR-1006's table, 852 on NTSC and 822 on
  PAL at 1200 baud. `dataBits` is 5 to 8, `parity` is `'none'`, `'odd'`, `'even'`, `'mark'` or `'space'`, and `stopBits`
  is 1 or 2 (the guide's pages 350 and 351). The constructor throws a `RangeError` for any other value.
- `frame(byte)` gives a frame's cells, 0 for low: a start bit, the data bits from bit 0 up, the parity bit unless
  `parity` is `'none'`, and the stop bits.
- `send(bytes)` queues a frame for each byte and `sendCells(cells)` cells as they are, for a fault or a break; `sending`
  is true until the last cell has ended. A low cell after a high one is `flag()` on CIA 2.
- A falling edge of Sout starts a frame. The peer samples half a cell later, where a high line is no start bit, then
  once a cell, up to the first stop bit. The byte goes to `received`; a wrong parity bit, where `'mark'` wants 1 and
  `'space'` 0, counts in `parityErrors`, and a low stop bit in `framingErrors`.
- The C64 calls `run(cycles, sout)` after each instruction, and before an instruction's access of a CIA's timers or
  register 13 for the cycles before that access, which returns the falling edges the peer made on Sin.

## Machine

`new Machine({ kernal, basic, chargen, drive, disk, ntsc })`: `drive` is a 1541 ROM image or absent, `disk` a `.d64`
image or absent.

- `c64` is the computer and `drive` the drive, or `null`: a `Drive1541` with device number 8 on the C64's
  `bus`, made when `drive` is given, with `diskFromD64(disk)` as its disk when `disk` is given too. The tests
  read and set `c64.cpu`, `c64.ram` (the 64 KB
  under everything), `c64.read(address)` and `c64.write(address, value)` (memory as the CPU sees it), `c64.vic`
  (the 64 registers as last written), `c64.sid`, `c64.keys`, `c64.rasterLine`, and `drive.cpu`, `drive.ram`,
  `drive.halfTrack`, `drive.motor`, `drive.led`, `drive.disk` and the rest of the [drive](#drive)'s members.
- The C64 and the drive count the same cycles: `step()` runs one C64 instruction, calls the drive's `watchBus()`
  and then steps the drive while its `cycles` are below the C64's. So the drive runs at the C64's clock, 1.5% slower
  than a 1541's 1 MHz on PAL and 2.3% faster on NTSC, as
  [ADR-1009](../../decisions/1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md) records. `run(cycles)`
  and `runUntil` go by `step()`, and so does every helper below. Bus lines are read as they stand at each step.
- `reset()` resets both machines. `runUntil(test, limit)` runs until `test(machine)` is true, checked after each C64
  instruction, and throws `Error("no ... after <limit> cycles")`, with the screen's text, when `limit` C64 cycles
  pass first.
- `screenText()` gives the 25 lines of the screen at the address `$0288` names (page `$04` when that byte is 0),
  each screen code as a character (`@` for 0, `A`-`Z` for 1-26, codes 32 to 63 as ASCII, anything else `.`),
  with trailing spaces removed and the lines joined by `\n`.
- `waitForText(text, limit)` runs until `screenText()` holds `text`.
- `type(text)` puts PETSCII bytes into the keyboard buffer (`$0277`, count at `$C6`), at most 10 at a time, running
  until the buffer is empty before the next ones: `\r` is 13, the letters `a` to `z` are sent in upper case, and
  every other character is sent as its code, 0 to 255, so `'\x93'` clears the screen and `'\xff'` is BASIC's π.
- `direct`, `program` and `typedRows`, in `tools/c64sim/rig.mjs`, type whole lines, each with its RETURN. They throw a
  `RangeError` that names a line of more than 79 characters, before they type anything: the 80th character moves the
  cursor to a new line, and RETURN enters that one alone, as [the screen editor](kernal.md#the-screen) does with a
  person's keys. The count is the string's alone: behind the prompt of an `INPUT` a line has less room, 77 characters
  behind `? `. A test of a line of 80 characters types it with `type`, then cursor left, `'\x9d'`, and RETURN.
- `press(keyNumber, cycles)` adds a key to `keys`, runs, and removes it: the keyboard matrix's own path.
- `joystick(port, { up, down, left, right, fire })` sets what joystick 1 or 2 pulls.
- `load(prg)` copies a `.prg` to its load address and, when that is `$0801`, sets `$2D/$2E`, `$2F/$30` and
  `$31/$32` to the address after it, as an emulator's "flash" does before it types `RUN`.
- `call(address, { a, x, y, carry }, limit = 2000000)` pushes a return address that lands on a `BRK` in unused
  RAM (`$033C`), sets `pc` and the registers, runs until that `BRK` is reached, and returns
  `{ a, x, y, carry, zero, cycles }`. It throws when `limit` cycles pass first.
- `idle(cycles)` runs the C64 in a loop of its own with interrupts on: it stores a `jmp` to itself at `$0334`,
  sets `pc` there, clears `i` and runs. Tests use it to let the interrupt work between calls. A test that waits until
  the loop runs again compares `pc` with `IDLE_LOOP` of `tools/c64sim/rig.mjs`, the loop's address: right after
  `idle(1)`, `pc` is in an interrupt's handler when one was waiting.
- `loadRoms(names)` reads ROM images for tests: `loadRoms('c64-roms')` from `artifacts/roms/` (`kernal.rom`,
  `basic.rom`, `chargen.rom`, `dos1541.rom`). A missing file throws an error that says to run `./build/build.ps1`
  first.
- `sampleDisk()`, in `sample-disk.mjs`, returns the `.d64` the tests load from and `tools/vice-sample-disk.mjs` plays
  on VICE: the three BASIC listings in `tools/fixtures/`, tokenized by `tools/basic-tokenize.mjs` and written by
  `tools/d64-write.mjs` as `MENU`, `SAMPLE` and `SAMPLE BASIC` on a disk named `SAMPLE DISK`.

### Timing a Long Program

To time a program that runs for seconds of the C64's time or longer, such as a published benchmark, start it and wait
with `runUntil` on a test that only reads a byte or two of `c64.ram`. `runListing(machine, listing)` in
`tools/basic-benchmarks.mjs` does so for a BASIC listing: it loads the listing, types `RUN`, waits until `$CC` is not 0
and then until it is 0 again, as it is while the editor waits for a key at `READY.`, and returns the `cycles` that took
and the `rows` the program printed.

`runUntil` calls its test after every C64 instruction, so a test that builds the screen's text each time makes the run
slow. `waitForText` builds it every time. `direct` and `program`, in `tools/c64sim/rig.mjs`, build it every time while
the cursor is in column 0 of the third row or lower, where a program that has printed a whole line leaves it. In one
run on 2026-12-22, benchmark 2 of *Personal Computer World*, which prints a line before its loop, took 44 seconds
through `direct` and 0.2 through `runListing`, for the same 9.6 seconds of the C64's time. `direct` also throws after
20,000,000 cycles and `program` after 50,000,000, about 20 and 50 seconds of the C64's time, unless the call passes a
higher limit.

## BASIC's Numbers

`tools/c64sim/floats.mjs` writes and reads BASIC's floating-point numbers, so a test can call an arithmetic routine and
check its result as a JavaScript number, which holds every number of BASIC's exactly.

- `packFloat(value)` gives the 5 bytes a number has in memory, rounded to its 32 bits, and `unpackFloat(bytes)` the
  number that 5 bytes hold. `packFloat` throws a `RangeError` for a number BASIC can't hold.
- `writeFloat(machine, address, value)` stores a number in RAM and `readFloat(machine, address)` reads one as the CPU
  sees memory, so it reads a constant in a ROM too.
- `writeFac1(machine, value)` and `readFac1(machine)` do the same for FAC1, `$61` to `$66`, and `writeFac2` and
  `readFac2` for FAC2, `$69` to `$6E`. `writeFac1` clears FAC1's rounding byte, `$70`, and `readFac1` leaves its bits
  out: a test of a result that isn't exact stores it with `MOVMF`, which rounds, and reads it with `readFloat`.
- `writeFacs(machine, fac1, fac2)` sets up a routine that takes both accumulators, such as `FADDT`: it writes both, sets
  `$6F` from their signs and the zero flag from FAC1's exponent, and returns the registers to call the routine with.

```js
writeFloat(machine, 0xc000, 2.25);
writeFac1(machine, 1.5);
machine.call(label('FADD'), { a: 0x00, y: 0xc0 });
assert.equal(readFac1(machine), 3.75);
```

## What Checks the Rig Itself

The rig is checked by tests of its own, on code and small ROMs the tests write, and on the built BASIC:

- `tools/c64sim-cpu.test.mjs` runs the 6502 on small programs given as bytes, and on the 3,775 tests of
  `vendor/65x02/6502.jsonl`, the first 25 of SingleStepTests' tests for each documented opcode: each test is one
  instruction, with the registers and the memory before and after it and its bus cycles, and each access the CPU
  makes has to be the bus cycle at the place `elapsed` gives it;
- `tools/c64sim-c64.test.mjs`, `tools/c64sim-drive.test.mjs` and `tools/c64sim-machine.test.mjs` run the memory
  map, the chips, the bus between the two machines and the helpers;
- `tools/c64sim-rig.test.mjs` types a line of 79 characters through the helpers of `tools/c64sim/rig.mjs` and refuses
  one of 80;
- `tools/c64sim-tape-format.test.mjs` decodes what the encoder writes, with each damage and the end-of-tape block, the
  layout ADR-1023 gives `SAVE`, a copy with a bad pulse or parity bit, a tape that runs fast or slow and the other
  descriptions' layouts; `tools/c64sim-tape-deck.test.mjs` runs the deck alone and under two programs that time a
  tape's pulses and write some; `tools/c64sim-rs232-peer.test.mjs` runs the peer alone and against CIA 2's registers;
  in both files, the tests that use a C64 run on PAL and NTSC;
- `tools/c64sim-floats.test.mjs` checks the bytes of BASIC's numbers, and calls the built BASIC's arithmetic with them;
- `tools/c64sim-drive.test.mjs` also writes: a program on the drive's CPU writes a sector that decodes to the same
  bytes, a protected disk stays as it was, and a write longer than the track goes on over its start;
- `tools/c64sim-gcr.test.mjs` round-trips every sector of the sample disk through `diskFromD64` and `decodeGcr`, and the
  disk through `sectorsOfRing` and `d64FromDisk`.

What the rig can't answer, because it is this project's own reading of the hardware, an agent puts to VICE, as
[emulator.md](emulator.md) says, and a project that ships the ROMs plays its own programs on them.
