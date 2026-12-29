# 1033. The tape's read path gets four more leases, and its status and its STOP check are settled

- **Status:** Accepted (amended by 1040, 1042 and 1060)
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1004, 1005, 1015, 1022

## Context

- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) leases the KERNAL's free
  bytes to the tape and RS-232 in whole routines. The tape has four leases, 850 bytes, and `SAVE` takes 537 of them.
  Its item 3 says what a story does when a lease is outgrown: it uses the fragment's spare bytes, then drops
  capabilities in a set order, and then stops and asks.
- `LOAD` and `VERIFY` don't fit the 313 bytes that are left. A draft of the read path, assembled in the leases below
  and run on the test machine on 2026-12-27, takes 602 bytes: 296 to read pulses, bytes, copies and blocks, 262 for the
  prompts, the search, `LOAD` and `VERIFY`, 5 for the test of the device and 39 for the words. The draft is not
  committed and is no design, and its sizes are estimates.
- Four pieces of the ROM have no lease in `artifacts/roms/c64.lst`, the listing of the build of 2026-12-27: 139 bytes
  at `$E4B9`, 105 at `$E6AD`, 132 at `$E9AD` and 106 at `$F43B`. Item 2 of ADR-1004 keeps the free bytes below `$EA87`
  for [#12][issue-12], and item 4 of
  [ADR-1025](1025-the-interrupt-runs-the-decks-motor-while-a-key-is-down.md), which has the interrupt run the deck's
  motor, keeps none of them.
  [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md), which lists the
  KERNAL's regions, has nothing at `$E4B9` and gives `$E544` to `$EA30` to `screen.asm`. The piece at `$F43B` is the
  largest of the spare that item 3 of
  [ADR-1022](1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md), which puts the
  serial bus before the channels, leaves between `$EDDA` and `$F6BB`.
- None of RS-232's code is built on 2026-12-27, so its sizes are estimates.
  [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md), which runs it
  from CIA 2's NMI, takes 60 and 8 bytes beside its four leases of 800, in its items 4 and 6. Item 6 has a tape
  transfer call the hold-off around the whole transfer. [#166][issue-166] puts the hold-off's calls into the serial
  bus, whose start then moves down from `$EF24`, as item 1 of ADR-1022 says.
- Item 3 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md),
  which has programs on tape use the published Datassette format, fails a copy by its checksum alone. It gives a
  header whose two copies fail bits 4 and 5 of the status, and a program bit 4, with bit 5 when a checksum is what
  failed. On [#158][issue-158] the maintainers decided that a copy that fails its parity check counts as a failed copy.
- Item 7 of ADR-1005 looks at the STOP key once for each byte and once for every 256 pulses of a leader. A tape that
  is blank, at its end or stopped by the deck's own key gives no pulse.
- The Programmer's Reference Guide's table of the status, page 85, read on 2026-12-27, has three columns. Bit 4 is
  "unrecoverable read error" under Cassette Read and "any mismatch" under Tape Verify + Load, and bit 5 is "checksum
  error" under both. Bit 6 is "end of file" under Cassette Read and "EOI" under Serial Bus R/W, and the table has
  nothing there under Tape Verify + Load. The time-outs, bits 0 and 1, are the serial bus's alone.
- The serial bus's `LOAD` ends with bit 6 set (`roms/kernal/loadsave.asm`). BASIC's `LOAD` reports any bit but 6, and
  its `VERIFY` reports bits 1 and 4 (`roms/kernal/basic_io.asm`).

## Decision

The tape has eight leases, the four of ADR-1004 at their sizes and four in the pieces that have none, and a read ends
as items 5 to 8 say.

1. **The leases.** Each is a `.section` of `roms/kernal/tape.asm`, placed and guarded as item 1 of ADR-1004 says by
   the file whose code ends its piece: `basic_init.asm` places `tape_copy`, `screen.asm` `tape_header`, `irq.asm`
   `tape_load` and `loadsave.asm` `tape_find`. A piece runs from where its lease starts in that build to the byte
   before the next anchor.

   | Lease | Piece | The piece's bytes | The lease's bytes | Holds | In the draft |
   | --- | --- | --- | --- | --- | --- |
   | `tape_file` | `$EDD9`-`$EF23` | 331 | 270 | `SAVE`'s file layer and the message printer, 201 bytes; the read of a block | 242 |
   | `tape_motor` | `$F55B`-`$F5BC` | 98 | 90 | The motor, the keys and CIA 1's set-up, 71 bytes; the two calls of RS-232's hold-off, about 6 | 77 |
   | `tape_line` | `$F7DB`-`$FCE1` | 1,287 | 420 | The pulses, bytes and blocks that `SAVE` writes, 237 bytes; the read of a pulse and of a byte | 371 |
   | `tape_text` | `$FEE8`-`$FF47` | 96 | 70 | The words: 28 bytes, and 39 for `LOAD` and `VERIFY` | 67 |
   | `tape_copy` | `$E4B9`-`$E543` | 139 | 139 | The read of a copy: its countdown, its bytes and its checksum | 121 |
   | `tape_header` | `$E6AD`-`$E715` | 105 | 105 | `LOAD` and `VERIFY` | 83 |
   | `tape_load` | `$E9AD`-`$EA30` | 132 | 132 | `LOAD` and `VERIFY` | 122 |
   | `tape_find` | `$F43B`-`$F4A4` | 106 | 90 | `LOAD` and `VERIFY` | 57 |

   The eight come to 1,316 bytes, and the draft fills 1,140 of them. The code that stands before a lease in its piece
   comes first: when it grows, the lease holds that much less, and the piece's anchor fails a build in which the two
   don't fit. The rows of ADR-1015's table for `$E4B9` and for `screen.asm` hold these leases too, and
   `roms/kernal/tape.asm` holds eight sections where item 8 of ADR-1005 names four.
2. **Who has which.** The read of a block, [#162][issue-162], has `tape_copy` and what `SAVE` leaves of `tape_line` and
   `tape_file`: 391 bytes for the draft's 296. `LOAD` and `VERIFY`, [#200][issue-200], have `tape_header`, `tape_load`
   and `tape_find`, 327 bytes for the draft's 262, the 42 bytes left of `tape_text`, and what the read of a block
   leaves of its three leases. The test that sends `LOAD` on device 1 to the tape is growth in place, 5 bytes in the
   draft. It stands in the 16 bytes that `tape_find` leaves of its piece, which `open`'s test of device 2 shares.
   `tape_motor` has 13 bytes beyond the two calls.
3. **RS-232 and the bytes that stay free.** RS-232 keeps its four leases and the 60 and 8 bytes of ADR-1006. Fragment
   B, the piece of `tape_line`, holds 1,230 of its 1,287 bytes: `tape_line`, `rs_channel`, `rs_io`, `rs_nmi` and the
   60. The 73 bytes at `$FE73` hold `rs_tables` and the 8. These bytes stay free in the leases' pieces:

   | Bytes | Where | For |
   | --- | --- | --- |
   | 61 | `$EEE7`-`$EF23`, behind `tape_file` | The serial bus's start, which #166 moves down |
   | 16 | Before `$F4A5`, in the piece of `tape_find` | The tests of the device in `open` and `LOAD`, growth in place |
   | 57 | Fragment B, behind its leases and the 60 | Spare |
   | 49 | 8 behind `tape_motor`, 26 behind `tape_text` and 15 behind `rs_tables` and the 8 | Spare |

   The pieces behind the serial bus and between the channels' routines, up to `$F349`, take the rest of the growth in
   place of ADR-1004. No other free piece is longer than 40 bytes, and none of them gets a lease.
4. **When a lease is outgrown.** A routine stands whole in one lease. A story moves a routine into another of the
   leases that item 2 gives it, then uses the spare behind its lease in item 3's table, and then follows item 3 of
   ADR-1004 from its order of capabilities on: it drops them in that order, and when that is not enough it stops and
   asks. The spare bytes that item 3 of ADR-1004 and item 3 of ADR-1022 count give way to item 3's table.
5. **What fails a copy.** A copy is the bytes from the one behind its countdown to its checksum. It fails when its
   checksum is wrong, as item 3 of ADR-1005 says, and when a byte's parity bit is wrong, as the maintainers decided on
   #158. It also fails when the pulses where a byte is due are no byte: they don't begin with a long pulse and a medium
   one, or one of the nine pairs behind those is not a short and a medium pulse, in either order. That is the
   project's reading, since the published format gives such pulses no meaning. The reader gives a failed copy up at
   that byte. A countdown with such a fault is no countdown, and the search for one goes on behind it.
6. **The status of a block whose two copies fail** is bit 4, and bit 5 too when the second copy's checksum is what
   failed: each of its bytes was read, and their checksum is wrong. A wrong parity bit or pulses that are no byte in
   the second copy set bit 4 alone, whatever failed the first copy, because the second is the copy the read ends on. A
   header's block and a program's get the same bits, so a header whose two copies fail ends the search with bit 4, and
   with bit 5 by this rule alone. This is the project's reading of the PRG's table.
7. **While no pulse comes,** the reader looks at the STOP key each time timer B runs out. The timer times each pulse
   from `$FFFF`, so it runs out about 65,536 cycles after the last falling edge, a fifteenth of a second. The reader
   then calls `read_stop_row` and `STOP` as item 7 of ADR-1005 says, starts the timer again and waits on. STOP ends the
   read with error 0, as it ends a transfer. Nothing else ends it: the reader has no time-out and does not look at the
   sense line, so a tape that gives no pulse is read until one comes or STOP is pressed. The pulse that ends such a
   wait is a long one, as item 4 of ADR-1005 says of every pulse of more than 605 cycles. The PRG's table gives the
   tape no time-out, so this is the project's reading.
8. **Bit 6 stays clear.** A `LOAD` that reads its program whole and a `VERIFY` that finds it equal leave the status
   at 0, because the PRG's table has nothing at bit 6 under Tape Verify + Load. `ST` is then 0 after a `LOAD` from
   tape and 64 after one from the serial bus.

## Options considered

- **Larger leases where they stand.** `tape_file` can take the 61 bytes before `$EF24`, which leaves the serial bus's
  start no room to move down, and `tape_line` can take fragment B's 57, which are RS-232's only spare there. Together
  they are 118 bytes, and the draft passes what the four leases have left by 289. Rejected.
- **RS-232 in the four pieces, and the read path in fragment B.** RS-232's handler alone is leased 300 bytes, and no
  piece is longer than 139. Rejected.
- **Drop a capability,** as item 3 of ADR-1004 has it. The end-of-tape block of `SAVE` frees about 36 bytes, and the
  two of RS-232 free none before RS-232 is built. Rejected while four pieces have no lease.
- **One printer for the tape's words and the serial bus's.** `tape_message` and `ls_message` are the same 21 bytes but
  for the table they read. A shared one needs both tables within 256 bytes of one address, and neither table's piece
  has room for the other's words. Rejected.
- **Bits 4 and 5 for every block whose two copies fail.** It saves about 6 bytes and loses the difference that item 3
  of ADR-1005 draws between a block that could not be read and one whose checksum is wrong. Rejected.
- **Bit 5 when either copy's checksum fails.** The reader would carry the first copy's fault through the second copy.
  Rejected.
- **Read pulses that are no byte as the nearer bit,** and leave the fault to the parity bit and the checksum. One
  parity bit misses two wrong bits of a byte, and the checksum misses the same wrong bit in two bytes. Rejected.
- **Count the looks at the read line, and look at the STOP key after 256 of them.** The count makes each look 11
  cycles where the draft's takes 9, so a pulse's time is known less well. Timer B's own flag costs the wait nothing.
  Rejected.
- **End a read when the sense line shows no key, or after a set time with no pulse.** The PRG's table has no status
  for either, and a tape's blank stretch has no length that a time could be set by. Rejected.
- **Bit 6 set after a whole `LOAD`,** as the serial bus leaves it, so that `ST` reads the same from both devices. The
  table gives bit 6 on tape to a data file's read alone. Rejected.

## Consequences

- #162 and #200 build in these leases, and each story's change to
  [kernal.md](../designs/own-roms/kernal.md#the-tape) lists the ranges its routines take, as ADR-1004 says.
- The sizes are a draft's. A story whose code is larger follows item 4, and a story whose build gives a piece other
  bytes than item 1's table takes its build's.
- Beyond the leases, no free piece is longer than 61 bytes.
- #166 has the 61 bytes below `$EF24`, and the free bytes behind the serial bus, for the hold-off's calls.
- A block whose first copy's countdown can't be read is not found, though its second copy is sound: item 3 of ADR-1005
  starts a block only at a first copy's countdown.
- Nothing but STOP bounds the search for a second copy's countdown. After a first copy that is given up at a byte, the
  search runs through the rest of that copy, where the bytes `$09` down to `$01` in a row read as the countdown. When
  the second copy's own countdown can't be read, the search takes a later block's second copy for it, though item 3 of
  ADR-1005 reads a second copy only right after a first copy that failed. [#162][issue-162], which builds the read of a
  block, has both cases to settle.
- A read of a tape that gives no pulse leaves the screen blank and the clock stopped until STOP is pressed, and STOP
  ends it within about a fifteenth of a second.
- A program that tests `ST` after it loads another one finds 0 from tape and 64 from disk.

## References

- [Issue #199](https://github.com/NCodeGroup/c64-roms/issues/199), and the maintainers' decision on parity in a
  [comment on #158](https://github.com/NCodeGroup/c64-roms/issues/158#issuecomment-7974434568).
- The Programmer's Reference Guide (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>, page 85.
- `artifacts/roms/c64.lst`, the listing that `./build/build.ps1` writes, of the build of 2026-12-27: its `.fill`
  lines at `$E000` and above give the free bytes.

[issue-12]: https://github.com/NCodeGroup/c64-roms/issues/12
[issue-158]: https://github.com/NCodeGroup/c64-roms/issues/158
[issue-162]: https://github.com/NCodeGroup/c64-roms/issues/162
[issue-166]: https://github.com/NCodeGroup/c64-roms/issues/166
[issue-200]: https://github.com/NCodeGroup/c64-roms/issues/200
