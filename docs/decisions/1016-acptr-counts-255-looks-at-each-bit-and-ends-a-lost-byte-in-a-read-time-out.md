# 1016. ACPTR counts 255 looks at each bit and ends a lost byte in a read time-out

- **Status:** Accepted (amended by 1017, 1022 and 1029)
- **Date:** 2026-12-22
- **Deciders:** The maintainers
- **Amends:** 1004, 1015

## Context

- `ACPTR` reads a byte from the serial bus's talker with interrupts off
  ([iec.md](../designs/own-roms/iec.md#the-c64-listening)). For each of the byte's eight bits it waits for CLK high,
  reads DATA and waits for CLK low. A wait without a limit never ends when its edge doesn't come.
- The RESTORE key's NMI isn't masked. With the STOP key up the KERNAL's handler takes 128 cycles, and the 1541 DOS
  here holds CLK high for about 100 cycles of a bit and low for about 110 between two, all measured on the test
  machine on 2026-12-22. One NMI can hide a whole bit from `ACPTR`.
- `ACPTR` is then a bit behind. The drive sends its last bit and waits for the accept, and when none comes it lets go
  of the bus, 1,438 cycles after its last CLK pull: [dos1541.md](../designs/own-roms/dos1541.md#sending-a-byte) gives
  that wait as 1,406 cycles from its first look. `ACPTR` takes the release for the bit it still waits for, and then
  waits for a CLK low that no device sends.
- An experiment on 2026-12-22, with the ROMs of commit `bfd913c`, whose waits inside a byte have no limit, pressed
  RESTORE once with the STOP key up at each instruction of a read of the drive's status. The machine hung, with
  interrupts off, at 7,652 of 16,474 places on PAL and 7,724 of 16,374 on NTSC, and at no place did a wrong byte
  come ([issue #114](https://github.com/NCodeGroup/c64-roms/issues/114)). In those ROMs the longest wait for a
  bit's CLK high is 155 cycles and for its CLK low 166, over more than 90,000 bits on each machine.
- No published figure limits a bit. The table "Serial Bus Timing" on page 365 of the *Commodore 64 Programmer's
  Reference Guide* gives the talker's bit set-up time, Ts, a minimum of 20 µs and a typical 70 µs, and its data
  valid time, Tv, a minimum and a typical 20 µs, and no maximum for either. Its note 4 asks a minimum of 60 µs of Tv
  for an external device that talks. The one maximum in a byte's frame is the 1,000 µs of the frame handshake, Tf,
  which is the listener's time to accept.
- The serial bus's code lies in the region that ends with fragment A of
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which gives the
  fragment 814 bytes: 790 leased to the tape and RS-232 and 24 spare. The listing of commit `04a2b25` has 813 free
  bytes there, `$F38F`-`$F6BB`, one fewer than ADR-1004 counts, so 23 of them are spare.
- [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) gives `serial.asm`
  503 bytes, `$EFB3`-`$F1A9`, all of them used, and puts `LOAD`, `SAVE` and the filename printer at their published
  addresses, which cuts those 813 free bytes into four pieces of 604, 102, 25 and 82.

## Decision

`ACPTR` counts its looks at the port inside a byte: each bit has 255 looks for its two waits together, and a bit that
uses them up ends the byte with a read time-out.

1. **A look** reads `$DD00` in line until two reads agree and takes 19 cycles, so a bit's 255 looks take 4,845
   cycles: about 4.9 ms on PAL and 4.7 ms on NTSC, and longer where the screen stops the CPU. One register holds the
   count, set to 0 at each bit and counted down before each look.
2. **The time-out** sets status bits 1 and 6 and returns 13, with X and Y kept and interrupts on: what the read
   time-out after an EOI answer returns. Bit 6 stops a program that reads to the end of the file.
3. **DATA stays released.** DATA low after the last bit is the accept, and `ACPTR` did not read the byte. The talker
   counts the byte as not accepted, and the 1541 DOS here sends it again when it is next asked to talk. The
   time-out after an EOI answer keeps its DATA pull: no byte is on the bus there.
4. **The wait before a byte keeps no limit.** `ACPTR` waits for the talker's CLK high with interrupts served, and CLK
   stays high until `ACPTR` answers, so no interrupt hides it. A talker that needs long for its next byte is waited
   for.
5. **Fragment A's spare is 5 bytes.** The count and the reads in line add 18 bytes to `roms/kernal/serial.asm`.
   Fragment A is 795 bytes with them, `$F3A1`-`$F6BB`: the 790 that ADR-1004 leases, and 5 spare of those 23, where
   its item 3 says 24. Its leases, its other fragments and its order of capabilities to drop stay.
6. **ADR-1015's regions take the 18 bytes from fragment A's first piece.** `serial.asm` takes 521 bytes,
   `$EFB3`-`$F1BB`, 18 more than its row, and `loadsave.asm` with fragment A takes `$F1BC`-`$F6BB`, 1,280 bytes, 485
   used and 795 free. The first piece is 586 bytes, `$F25B`-`$F4A4`, beside the pieces of 102, 25 and 82.
   `rs_channel` and `tape_file` go in the first, `tape_motor` in the 102-byte one, and the 150 bytes of growth take
   the rest, which leaves 5. These counts are before the pins of ADR-1015's item 4, as that record's are: `$F13E`
   and `$F157` lie inside `serial.asm`'s bytes, `$F1CA`, `$F20E` and `$F250` inside the 159 bytes at `$F1BC`, and
   `$F291`, `$F32F`, `$F333` and `$F34A` inside the 586-byte piece, so what stands at them takes bytes there and
   splits those runs. The totals of ADR-1015's table are 5,473 used and 2,719 free. Its other rows, its pins and
   its anchors stay.

## Options considered

- **A CIA timer for the limit:** every other limit of the serial bus's code is a counted loop, and the four timers
  have their uses. CIA 1's timer A is the interrupt's and its timer B the tape's
  ([ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md)), and
  CIA 2's two are RS-232's
  ([ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md)).
- **The count around a call of `iec_bus_read`:** 8 bytes where the chosen code takes 18, and a look of 33 cycles
  where the uncounted one takes 29. A longer look sees a short bit later, and
  [issue #80](https://github.com/NCodeGroup/c64-roms/issues/80) holds the KERNAL to the published times, the 60 µs
  of note 4 among them. The reads in line make the counted look shorter than the uncounted one.
- **One read of the port for each look:** 6 bytes and a look of 13 cycles. It gives up the two reads that agree,
  which guard every other look at CLK in the file against a line that is changing.
  [Issue #80](https://github.com/NCodeGroup/c64-roms/issues/80) is where a look's length is judged.
- **A count for each wait:** two more bytes, and a bit could take 510 looks. One count for the bit is enough.
- **A shorter count:** it could end while the talker still waits for the accept, with CLK held. 255 looks are more
  than three times the 1,438 cycles of the 1541 DOS here, so the bus is free when `ACPTR` returns, and 29 times the
  longest wait measured, so no byte that comes is given up. While bytes come, the count costs no time.
- **Pull DATA at the time-out,** as the time-out after an EOI answer does: a talker that still waits takes it for the
  accept, and the byte is lost without a sign.
- **Status bit 1 without bit 6:** a program that reads to the end of the file reads on, and its next `ACPTR` ends in
  the time-out after an EOI answer, which sets both.
- **A limit on the wait before the byte too:** a talker may take as long as it needs before a byte, and the hang
  doesn't happen there.
- **A shorter NMI handler:** no handler is shorter than every bit, since the table's minimum for a bit's data valid
  time is 20 µs.

## Consequences

- RESTORE with the STOP key up while a byte comes in can end that `ACPTR` call: it returns 13 with the status 66
  (`$42`), 5 to 8 ms after the key on the test machine on 2026-12-22, and a program that asks the device to talk again
  gets the byte then.
- `chrin` returns 13 without reading the bus while the status is not 0, so `INPUT#` and `GET#` end there.
- `LOAD` reads a file's two address bytes first, and a read time-out in either is error 4, `FILE NOT FOUND`. In a
  later byte it ends the loop on status bit 6, and the `LISTEN` of the close clears bit 1
  ([kernal.md](../designs/own-roms/kernal.md#channels)): a `LOAD` returns as after a whole file, with the 13 as its
  last byte, and a `VERIFY` compares that 13, so it reports a difference unless memory holds 13 there. That holds for
  the time-out after an EOI answer as well, and a story of its own decides what `LOAD` reports.
- The tape and RS-232 have 5 spare bytes in fragment A where ADR-1004 counts 24 and ADR-1015 leaves 23, so a pin of
  ADR-1015 that costs more than 5 bytes moves a lease to fragment B, whose spare is 400 bytes, and a lease that
  outgrows its bytes reaches ADR-1004's list of capabilities to drop sooner.
- `ACPTR` leaves through one exit after the time-out as after a byte, which is where the `rs_release` of ADR-1006's
  hold-off goes.
- The count is the ROMs' own figure. A story that finds a published maximum for a bit amends this record.

## References

Each was read on 2026-12-22.

- *Commodore 64 Programmer's Reference Guide* (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>:
  the table "Serial Bus Timing" and its notes, page 365.
- [Issue #114](https://github.com/NCodeGroup/c64-roms/issues/114) and
  [issue #80](https://github.com/NCodeGroup/c64-roms/issues/80).
- `roms/kernal/serial.asm`, and the tests "RESTORE with the STOP key up while ACPTR reads a byte: the byte comes or a
  read time-out" in `tools/roms-dos-status.test.mjs` and "ACPTR gives a bit 255 looks at the port, then returns 13
  with status bits 1 and 6 and DATA released" in `tools/roms-kernal-serial.test.mjs`.
