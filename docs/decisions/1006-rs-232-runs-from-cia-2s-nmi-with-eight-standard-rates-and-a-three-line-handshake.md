# 1006. RS-232 runs from CIA 2's NMI with eight standard rates and a three-line handshake

- **Status:** Accepted (amended by 1038, 1047 and 1051)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- Device 2 is the RS-232 channel on the user port. `open` and `ls_check` give error 5 for it, `nmi_default` treats every
  NMI as RESTORE, and the serial bus' routines read and write `$DD00` without a lock
  ([kernal.md](../designs/own-roms/kernal.md#channels)). `nmi_default` reads `$DD0D` and never tests it, and with STOP
  down it goes on into `warm_start` ([kernal.md](../designs/own-roms/kernal.md#interrupts)). An NMI that CIA 2 raises
  would therefore act as RESTORE, and as RUN/STOP with RESTORE while STOP is down.
- The source is the Commodore 64 Programmer's Reference Guide, 1982 ("PRG", Internet Archive item
  `c64-programmer-ref`), pages 280-306, 329-333, 340, 348-359, 397 and 433, read on 2026-12-22. Its statements:
  - `OPEN lfn,2,0,"<control><command><baud low><baud high>"`. The control character is required and the others are not.
    Control bit 7 is the stop bits (0 for one, 1 for two), bits 6-5 the word length (00 is 8 bits, 01 is 7, 10 is 6
    and 11 is 5) and bits 3-0 the rate: 0 for the user rate, then 50, 75, 110, 134.5, 150, 300, 600 and 1200 baud, and
    1800 to 19200 marked "[NI]". Command bits 7-5 are the parity (`--0` none, `001` odd, `011` even, `101` mark and
    `111` space), bit 4 the duplex (0 is full) and bit 0 the handshake (0 is three-line, 1 is X-line).
  - The user rate is `value = clock / rate / 2 - 100`, with a clock of 1.02273E6 on NTSC and 0.98525E6 on PAL.
  - Two FIFO buffers of 256 bytes sit at the top of memory, and OPEN allocates both without checking that there is
    room. An automatic `CLR` follows the allocation. One channel is open at a time, and a second OPEN resets the
    pointers. CLOSE discards the buffered data, stops sending and receiving, and sets RTS and the sent data high.
  - GET# returns a null when the buffer is empty. The receive buffer holds 255 characters, and further characters are
    lost. The send buffer holds 255, and CHROUT waits until there is room or RUN/STOP with RESTORE warm-starts.
  - The status RSSTAT, `$0297`, has bit 0 for a parity error, 1 framing, 2 receiver buffer overrun, 3 receiver buffer
    empty, 4 CTS missing, 6 DSR missing and 7 break. A read of `ST` or READST clears it, and only when the RS-232
    channel was the last I/O used.
  - The KERNAL's RS-232 code runs from CIA 2's NMIs, and "during cassette or serial bus activities, data can NOT be
    received from RS-232 devices": the KERNAL holds the NMIs off there (page 349).
  - A line feed follows each carriage return when the logical file number is above 127. BASIC's `CRDO` already sends
    it on such a channel (`roms/basic/basic.asm`).
  - A CIA's interrupt sets its flag in the data register whether its mask enables it or not, and only an enabled one
    sets bit 7 of that register (appendix M, page 433).
- BASIC's `OPEN` runs no `CLR` here, BASIC's `CLR` closes every open file (`CLEARC` in `roms/basic/basic.asm`), and
  BASIC reads the top of memory only at its cold start (`roms/kernal/basic_init.asm`). `CLR` closes them with
  `CLALL`, which drops the file table without calling `CLOSE` (`roms/kernal/channel.asm`). `POKE 55` and `56` move
  BASIC's top of memory, `MEMSIZ`, and leave the KERNAL's `MEMTOP` alone.
- The PRG leaves open which timer does which job, where a bit is sampled, what half duplex does, the order in which
  the X-line handshake tests its lines, and which error `LOAD` and `SAVE` give for device 2. It names the same pin
  FLAG1 on page 333 and FLAG2 on pages 355 and 360.
- The test machine has no peer on the user port and no FLAG pins, and its timers count instructions
  ([own-roms.md](../designs/own-roms.md#verification)). [#82](https://github.com/NCodeGroup/c64-roms/issues/82) adds a
  peer. RESTORE and CIA 2's NMI are not wired together there.

## Decision

Device 2 runs a bit-banged RS-232 from CIA 2's NMI, for the eight standard rates up to 1200 baud and one user rate,
with a three-line handshake and full duplex.

1. **What OPEN accepts.** The name's first character is the control register and its second the command register; a
   missing one is 0. The third and fourth are the user rate's low and high bytes. The secondary address is ignored.
   - Word length 5 to 8 bits, one or two stop bits, and all five parities. Unused bits of a received character are 0.
   - Bits 3-0 of the control register: codes 1 to 8 are the eight standard rates. Code 0 takes the user rate from the
     third and fourth characters, or the 50 baud entry when the name has none, and codes 9 to 15 take the 50 baud
     entry too. The PRG says an illegal word gives a rate below 50 baud; the project's reading is 50.
   - Command bit 4, the duplex, and bit 0, the handshake, are ignored. Half duplex and the X-line handshake are
     left out: the PRG leaves the first undescribed and the order of the second's tests unstated, so a story could
     only guess. The device is always full duplex with three lines. RTS and DTR stay high, CTS and DSR are not read,
     and bits 4 and 6 of RSSTAT are never set.
2. **Rates.** One bit cell is `2 * (value + 100)` cycles, as the PRG's formula gives it. The standard rates use the
   table below, derived from that formula with the PRG's two clocks and rounded to the nearest integer. OPEN picks the
   column by `$02A6`, which is 1 on a PAL machine, and the user rate's two bytes are the value itself, so a program
   computes it for its own clock.

   | Rate | NTSC value | PAL value | Rate | NTSC value | PAL value |
   | --- | --- | --- | --- | --- | --- |
   | 50 | `$278F` | `$2618` | 150 | `$0CED` | `$0C70` |
   | 75 | `$1A3E` | `$1944` | 300 | `$0645` | `$0606` |
   | 110 | `$11C5` | `$111A` | 600 | `$02F0` | `$02D1` |
   | 134.5 | `$0E76` | `$0DEB` | 1200 | `$0146` | `$0137` |

   The rates above 1200 baud are left out. A bit cell at 1200 baud is 852 cycles on NTSC and 822 on PAL, and the
   story that writes the handler measures the handler's run time and records the highest user rate it keeps up with
   when it receives and sends at once; a rate above that overruns.
   [#90](https://github.com/NCodeGroup/c64-roms/issues/90) takes no rate above these.
3. **How a byte moves.** The handler `rs_nmi` is installed in `$0318` by OPEN and runs from CIA 2's NMIs. It reads
   `$DD0D`, which clears it, and works on the bits it finds that are also set in `ENABL`: bit 4 (FLAG1, the receive
   line's falling edge, the start bit), bit 1 (timer B) and bit 0 (timer A). Receiving waits for the start bit's edge,
   then waits half a bit cell with timer B, checks that Sin is still low, and samples Sin on `$DD01` bit 0 once each
   bit cell. Sending sets Sout,
   `$DD00` bit 2, at each timer A interrupt. A bit of `ENABL`, `$02A1`, marks each phase, as the PRG's table says: 4
   for the wait, 1 for receiving and 0 for sending, and `ENABL` is also the mask `rs_release` writes back.
   - A data bit's falling edge sets bit 4 while the receiver has it masked, so the bits alone do not say who raised the
     NMI. When bit 7 of `$DD0D` is 0, it was not CIA 2: `rs_nmi` restores the registers it saved and jumps to
     `nmi_default` at `$FE47`, so RESTORE and RUN/STOP with RESTORE keep working while the channel is open.
   - CLOSE puts `$FE47` back in `$0318`, masks CIA 2's interrupts, sets RTS and Sout high and zeroes `ENABL`.
   - The receiver is off until the first `CHKIN` on device 2, which `GET#` and `INPUT#` run first: it sets bit 4 of
     `ENABL` and unmasks FLAG1. The PRG's example turns the receiver on with a `GET#` after the `OPEN`, and a character
     that arrives before is lost.
   - RUN/STOP with RESTORE runs `IOINIT`, which writes 0 to `ENABL` and masks CIA 2, and `RESTOR` puts `$FE47` back in
     `$0318`. It leaves `$F8`, `$FA`, the buffers and the top of memory as they are, so a file left open buffers what
     `CHROUT` gives it and sends none of it until the next OPEN installs `rs_nmi` again.
4. **Buffers.** OPEN lowers the top of memory by 512 bytes, points `RIBUF` (`$F7`/`$F8`) and `ROBUF` (`$F9`/`$FA`) at
   the two pages and makes no check for room. It does that only while `$F8` is 0. A second OPEN keeps the two pages,
   empties them and loses what was buffered, which is the project's reading of the reset the PRG gives the buffer
   pointers. So an OPEN after BASIC's `CLR` or `RUN`, which drop the file table and leave the pages in place, takes no
   more memory. CLOSE zeroes `$F8` and `$FA`, discards the contents and raises the top of memory again only while `$F8`
   is not 0, so closing a second file of device 2 raises nothing. While `$F8` is 0 the channel has no buffers:
   `CHROUT` discards its byte, and `CHRIN` and `GETIN` return a null and set bit 3.
   `CHKIN`, `CHKOUT`, `CHRIN`, `GETIN` and `CHROUT` on device 2 use the buffers. `GETIN` returns a null and sets bit 3
   when the buffer is empty, and a read that finds a character clears bit 3. `CHRIN` waits for a non-null character,
   with the interrupts on, as the PRG says of `INPUT#`, so that `INPUT#` fills BASIC's line and RUN/STOP with RESTORE
   ends the wait; `GETIN` on device 2 reaches the buffer itself and does not go through `CHRIN`. `CHROUT` waits for
   room as the PRG says, with the interrupts on, so that RUN/STOP with RESTORE ends the wait. `CHROUT` adds no line
   feed on a logical file number above 127: BASIC's `CRDO` sends the 10 after each 13 there, so `PRINT#` gets it, and a
   machine-code `CHROUT` of 13 does not, which is the project's reading of the PRG's account.
   For the automatic `CLR` the PRG describes, BASIC's `OPEN` in `basic_io.asm` acts after an open on device 2. When
   `MEMTOP` (`$FF99`) is below `MEMSIZ`, it takes `MEMTOP` into `MEMSIZ`. Then, in either case, it clears what BASIC's
   `CLR` clears and closes no file. BASIC's `CLOSE` reads `MEMTOP` before and after the KERNAL's `CLOSE`, and when it
   rose while `MEMSIZ` held the value before, it takes the value after into `MEMSIZ`. A top of memory that a program
   lowered by more than 512 bytes with `POKE 55` and `56` therefore stays. The two pages come from `MEMTOP` either way,
   so a program that reserves memory that way leaves the 512 bytes under `MEMTOP` free, or loses what it keeps there.
   This comes out of fragment B's spare bytes in
   [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), about 60 of them (an
   estimate).
5. **Status.** `RSSTAT` has the bits the Context lists. A receiver that sees a zero stop bit sets bit 1, framing, and
   when the data are all zero it sets bit 7, break: that is the project's reading, as the PRG does not describe the
   break. `READST` reads and clears `RSSTAT` only when the RS-232 channel was the last I/O used. That
   is a byte that `CHKIN`, `CHKOUT`, `GETIN`, `CHRIN` and `CHROUT` on device 2 set and that any serial bus or tape call
   clears; the story picks a free byte for it and records it in `kernal.md`, and `CLRCHN` leaves it alone, so `ST`
   after `PRINT#2` reads `RSSTAT`. BASIC's `ST` reads `$90` itself (`roms/basic/basic.asm`), so the project's BASIC
   calls `READST` for it: a change that carries a `; C64:` comment and takes a few bytes of BASIC's ROM, which
   ADR-1004's budgets do not cover, and the story checks that the ROM still fits.
6. **Hold-off.** `rs_hold` writes `$7F` to `$DD0D`, which masks every CIA 2 interrupt, and `rs_release` reads `$DD0D`,
   which drops what the hold-off let build up, and writes `$80` ORed with `ENABL` back. Each routine that reads or
   writes `$DD00` calls `rs_hold` first and `rs_release` last: `LISTEN`, `TALK`, `SECOND`, `TKSA`, `CIOUT`, `ACPTR`,
   `UNLSN` and `UNTLK`. A tape transfer calls them around the whole transfer. A character in flight when a hold-off
   begins is lost, and the PRG says that data cannot be received then.
   Both do nothing while `ENABL` is 0, so a program's own CIA 2 interrupts are left alone when no channel is
   receiving or sending; that check takes about 8 bytes of `$FE73`'s spare.
7. **Left alone.** `LOAD`, `SAVE` and `VERIFY` on device 2 stay error 5, since the PRG gives no number for them.
8. **Where the code lives.** `roms/kernal/rs232.asm` holds `rs_channel`, `rs_io`, `rs_nmi` and `rs_tables`, with
   the sizes in [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md): 280, 170, 300
   and 50 bytes. `rs_tables` holds the 32 bytes of the table and the 18 of `rs_hold` and `rs_release` (an estimate).

## Options considered

- **The eight standard rates, a user rate and a three-line handshake.** Chosen. It is what the PRG fully describes, and
  it fits the lease.
- **The rates to 19200 baud.** The PRG marks them "[NI]", so the sources do not describe them as working, and the
  handler could not meet a cell of about 53 cycles.
- **The X-line handshake.** About 100 bytes, and its order of tests is not in the sources.
- **Half duplex.** Not described in the sources, so there is nothing to build to.
- **Receiving by polling in `GETIN`.** It would lose characters whenever a program does not call it, which an RS-232
  channel on a 60 hertz machine cannot afford.
- **One timer for both directions.** A sent bit and a sampled bit would share a cell and its interrupts, so the two
  directions could not run at once. Timer A for sending and timer B for receiving let them.

## Consequences

- RS-232 receives nothing during a tape transfer or a serial bus call, and a character in flight is lost.
- A character that arrives before the first `GET#` or `INPUT#` is lost.
- A user rate above what the handler sustains loses or garbles received bits, and no status bit is certain to say so:
  RSSTAT bit 2 reports a full receive buffer.
- RESTORE and RUN/STOP with RESTORE keep working with a channel open, because `rs_nmi` passes an NMI that leaves bit
  7 of `$DD0D` clear to `nmi_default`.
- The tests need #82's peer on the user port, timers that count cycles and FLAG1 on CIA 2, and RESTORE wired apart
  from CIA 2's NMI. The first story that builds the handler lists what its test needs of the machine.

## References

- [Issue #78](https://github.com/NCodeGroup/c64-roms/issues/78) and the RS-232 story
  [#90](https://github.com/NCodeGroup/c64-roms/issues/90).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 348-359, read 2026-12-22.
- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md): where the code goes, and
  [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md): the tape.
