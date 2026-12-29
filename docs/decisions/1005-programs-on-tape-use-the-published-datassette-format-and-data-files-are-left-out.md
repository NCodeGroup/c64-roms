# 1005. Programs on tape use the published Datassette format, and data files are left out

- **Status:** Accepted (amended by 1023, 1025, 1033, 1048, 1049, 1054, 1060 and 1061)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- Device 1 is the Datassette and the default device of `LOAD`, `SAVE`, `VERIFY` and `OPEN`. Devices 1 and 2 give error 5
  in `open` and in `ls_check`, and the ROMs print no tape message
  ([kernal.md](../designs/own-roms/kernal.md#load-and-save)).
- The sources are the Commodore 64 Programmer's Reference Guide, 1982 ("PRG", Internet Archive item
  `c64-programmer-ref`, pages 59-67, 75, 82, 85, 89, 91, 260, 286, 293, 313-315, 318-321 and 397), and the C64-Wiki page
  [Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding), last edited 5 June 2024. Both were read on
  2026-12-22.
- The format has three layers. A pulse is one full period of a tone: short 352, medium 512 and long 672 microseconds
  on NTSC, 365.4, 531.4 and 697.6 on PAL (the wiki's 176, 256 and 336 are half-periods). A bit is two pulses: 0 is short
  then medium and 1 is medium then short. A byte is a marker of long then medium, eight bits least significant first and
  an odd parity bit. A block is a leader of short pulses, a countdown, 192 bytes of payload, a one-byte checksum of all
  payload bytes XORed, then a gap of one long pulse and 60 short ones. Each payload is stored twice, with the countdown
  `$89` to `$81` before the first copy and `$09` to `$01` before the second. The first block of a file is a 192-byte
  header: its type, start and end addresses, 16 characters of name and spaces to the end. The types are `$01` for a
  relocatable program, `$02` for a data block, `$03` for a program that loads where it was saved, `$04` for the header
  of a data file and `$05` for the end of the tape. An end-of-data marker, long then short, is an optional symbol that
  marks the last data block. `SAVE` writes type `$03` with secondary address 1 or 3 and adds an end-of-tape block with 2
  or 3.
- The KERNAL's `STOP` reads `$91`, which only `read_stop_row` writes, from the interrupt handler
  ([kernal.md](../designs/own-roms/kernal.md#memory-locations)).
- The clock is 1,022,727 hertz on NTSC and 985,249 on PAL, and the PAL pulses are longer by the ratio of the clocks,
  3.8 percent, so a pulse is the same number of cycles on both machines: about 360, 524 and 687 (derived). The tape
  needs no table for each machine.
- The sources are silent on how long a program's data block is, how the two copies differ in errors, the number of
  pulses in a leader, the thresholds for telling pulses apart, where the end-of-data marker sits, how a name on tape
  matches, the prompt for recording and which polarity bit 4 of the processor port has when a key is down. PRG page
  321 says "1 = Switch Closed", and nothing in the sources says whether that means the key is down.
- The test machine in `tools/c64sim/` has no cassette lines, no FLAG pins and timers that count instructions
  ([own-roms.md](../designs/own-roms.md#verification)). [#82](https://github.com/NCodeGroup/c64-roms/issues/82)
  builds the deck the tape's tests need.

## Decision

Device 1 loads, verifies and saves programs in the published Datassette format, and keeps no data files.

1. **Scope.** `LOAD`, `VERIFY` and `SAVE` on device 1 work. `OPEN`, `CLOSE`, `CHKIN`, `CHKOUT`, `CHRIN` and `CHROUT` on
   device 1 give error 5, so data files, `PRINT#`, `INPUT#` and `GET#` on tape are left out. This keeps about 400
   bytes of the budget in
   [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) free.
   [#89](https://github.com/NCodeGroup/c64-roms/issues/89), data files on tape, is to be closed as not planned, as that
   issue says it will be when these records leave data files out.
2. **Format.** The pulse, byte and block layers are the published ones above, and the block layer is the project's
   reading where the sources are silent:
   - A program is one header block, then one data block whose payload is the whole program, from its start address up to
     its end address. The payload is not cut into 192-byte pieces. It is written twice, each copy after its countdown,
     the second copy straight after the first with its own checksum, then the gap. `SAVE` writes the end-of-data marker
     after each copy's checksum, and reading ignores what follows a checksum. The sources call the marker optional and
     do not say where it sits, so this is the project's reading.
   - A leader is 28,000 short pulses before the first block and 5,600 before each later one, which is 10 and 2
     seconds (estimates from the pulse length).
   - The header is built in the cassette buffer, `$033C`-`$03FB`, whose address is `$B2`/`$B3`. Its name is the first 16
     characters of the file name, padded with `$20`. Its type is `$01` for secondary address 0 or 2 and `$03` for 1
     or 3, and `SAVE` writes an end-of-tape header after the program when the secondary address has bit 1 set (2 and 3).
   - The end address in the header is the address after the program's last byte. The sources do not say whether it is
     inclusive.
3. **Reading.** `LOAD` and `VERIFY` read blocks until the header's type is `$01` or `$03` and the name matches: the
   header's name begins with the characters asked for, at most 16 of them, and no name matches any. The sources do not
   say how a name on tape matches, so this is the project's reading.
   A header is the first block the search reads and the block after each program it skips whole: after a `$01` or
   `$03` header that does not match, it reads both copies of the next block, whose length is the header's end address
   minus its start address, and drops them, so a program's bytes are never read as a header. A block starts only at
   a first copy's countdown, `$89`: a `$09` countdown begins a second copy, which the search reads only right after a
   first copy that failed, so it passes over the second copy that an earlier `LOAD` left unread. A header whose two
   copies both fail ends the search with bits 4 and 5 of the status. A `$02` or `$04` block, which only data files
   write, ends
   the search the way an end-of-tape header (`$05`) does, as the project's reading, with error 4, FILE NOT FOUND, and
   bit 7 of the status. The PRG's appendix K gives that error for the end of the tape and the wiki gives error 5,
   DEVICE NOT PRESENT, so the project follows the PRG. `FOUND` prints once, for the program that matches. They read the
   first copy of the payload and check its
   checksum. When the checksum fails, they read the second copy whole and check that. Neither copy is merged with the
   other. When both fail, bit 4 of the status is set (the PRG's unrecoverable read error), and bit 5 too when a
   checksum is what failed. A copy that fails while the other passes sets neither, since BASIC's `LOAD` reports an
   error for any status bit but 6 (`roms/kernal/basic_io.asm`). For `VERIFY`, a copy that passes its checksum and
   differs from memory sets bit 4. Bits 2 and 3, a short and a long block, are never set, because the sources do not
   define them. `LOAD` follows the PRG's rule for the KERNAL
   call: secondary address 0 loads to the address in `.X` and `.Y` and ignores the header's, and 1 loads to the
   header's. The wiki says a type `$03` loads to its recorded address even without 1, and the PRG's account of
   `SAVE`'s secondary address 1 reads the same way, but the PRG's rule for the KERNAL call above gives a secondary
   address of 0 the start of BASIC; the project follows that rule.
4. **Timing.** A transfer runs with interrupts off and the screen blanked, as the PRG describes on pages 59 and 89. The
   jiffy clock stops for the transfer and `TI$` is wrong after it (PRG, page 89).
   - Reading counts a pulse as the time between two falling edges of the read line, which is FLAG1 of CIA 1: the code
     polls bit 4 of `$DC0D` and times each pulse with CIA 1's timer B, which `tape_motor` sets up for the transfer and
     restores after it. A pulse of fewer than 442 cycles is short, from 442 to 605 medium and more than 605 long. These
     are the midpoints between 360, 524 and 687, and tolerate a tape that runs up to 11 percent fast or slow without
     any speed correction, which the project leaves out.
   - Writing toggles bit 3 of the processor port every half-period: about 180, 262 and 344 cycles for a short, medium
     and long pulse, timed by the same timer.
   - The 60 hertz interrupt of timer A stays masked for the transfer; `tape_motor` reads `$DC0D` afterwards to clear
     what built up, then writes `$81` to `$DC0D` to enable timer A's interrupt again.
5. **Motor and key.** Bit 5 of the processor port starts the motor with 0 and stops it with 1 (PRG, page 321). The
   sense line is bit 4. `LOAD`, `VERIFY` and `SAVE` wait for a key by reading bit 4 as 0 when a key is down, and
   check the STOP key while they wait. That polarity is the common reading and the PRG's wording leaves it open: a
   person confirms it against a real tape deck or an emulator that models the key before the story builds on it, and the
   story records the result in `kernal.md`.
6. **Messages.** `LOAD` and `VERIFY` print `PRESS PLAY ON TAPE`, then `OK` once the key is down, then `SEARCHING`, or
   `SEARCHING FOR` and the name when there is one, then `FOUND` and the name, then `LOADING` or `VERIFYING`. These are
   the lines of the PRG's `VERIFY` example (page 91). Its `LOAD` example (page 60) leaves `OK` and `SEARCHING` out, and
   the same lines for both is the project's reading. After `FOUND` the transfer goes on at once. Page 59 says a key
   pressed there loads the file, and the project leaves that wait out, so a program that loads another needs no key.
   `SAVE` prints `PRESS RECORD & PLAY ON TAPE`, then `SAVING` and the name. `SEARCHING FOR `,
   `LOADING`, `VERIFYING` and `SAVING ` are the words the serial bus' `LOAD` and `SAVE` print, and the tape adds
   `PRESS PLAY ON TAPE`, `PRESS RECORD & PLAY ON TAPE`, `OK`, `FOUND ` and `SEARCHING`, 67 bytes of the 70 of
   `tape_text`. The PRG does not give the record prompt, so its words are the project's. The message flag `$9D`
   governs them as it governs the serial bus' messages.
7. **Status and stop.** The status word is `$90`, as the PRG's table on page 85 gives it. STOP during a transfer ends
   it with error 0, as it does on the serial bus. With interrupts off nothing else updates `$91`, so the wait for a key
   and the reading and writing of a block call `read_stop_row` and then `STOP` (`$FFE1`) at least once for each byte,
   and in a leader once for every 256 pulses.
8. **Where the code lives.** `roms/kernal/tape.asm` holds the tape's four leases and its text, `tape_file`,
   `tape_motor`, `tape_line` and `tape_text`, with the sizes in ADR-1004: 270, 90, 420 and 70 bytes. The device checks
   in `channel.asm` and `loadsave.asm` call them for device 1 through the growth in place of ADR-1004.

## Options considered

- **The published format.** Chosen. Tapes made here load on a real machine, and its tapes load here, except that a
  `$03` program loaded without secondary address 1 goes to the start of BASIC (item 3). The sources give every layer
  but a few details, and item 2 fixes those.
- **A format of the project's own.** It would need no thresholds from the wiki, but no tape from outside could be
  read or made, which is what the device is for.
- **Data files as well.** About 400 bytes more, and a state machine for the 192-byte buffer that the sources
  describe only in outline. The budget has no room for it beside RS-232, so
  [#89](https://github.com/NCodeGroup/c64-roms/issues/89) is not planned.
- **Speed correction and a merge of the two copies.** Each adds about 100 bytes. Programs read without them within
  11 percent of the nominal speed, and a second copy that is read whole covers a dropout in the first.
- **Interrupts left on.** The margin between a pulse and its threshold is about 81 cycles, and a handler that scans the
  keyboard runs for more (an estimate), so interrupts stay off for a transfer.

## Consequences

- A person who owns a Datassette, or an emulator that loads tape images, can check the format. The tests on the test
  machine check what the machine can: the cycle counts of a recorded pulse train, the block layout and the
  checksums. #82 gives the machine a deck whose read line is FLAG1 of CIA 1, a processor port with bits 3, 4 and 5,
  and timer B, and the story that writes the tape's tests records each edge's time as a cycle count.
- Programs that use data files on tape get error 5 and have to use the disk or RS-232. A tape that holds a data file
  before the wanted program cannot be searched past it.
- The jiffy clock is wrong after a tape transfer, and RS-232 receives nothing during one, as
  [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md), the RS-232 record, says.
- The leader lengths, the end address and the thresholds are the project's choices where the sources are silent. A
  tape from a real machine is the check, and a story that finds one wrong fixes the code and this record together.

## References

- [Issue #78](https://github.com/NCodeGroup/c64-roms/issues/78).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, read 2026-12-22.
- C64-Wiki, [Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding), last edited 5 June 2024, read
  2026-12-22.
- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md): where the tape's code goes.
