# 1038. OPEN and CLOSE return 240 when RS-232's buffers move the top of memory, and BASIC takes it as success

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1006

## Context

- Item 4 of [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md),
  which runs RS-232 from CIA 2's NMI, has `OPEN` on device 2 take 512 bytes from the top of memory and `CLOSE` give
  them back. It doesn't say what the two return.
- The *Commodore 64 Programmer's Reference Guide* (Commodore, 1982, "PRG"), its pages read as images on 2026-12-27:
  - It lists 240 among the error returns of `OPEN` (page 289) and of `CLOSE` (page 281).
  - Its table of error codes gives 240 as "Top-of-memory change RS-232 buffer allocation/deallocation", and an error
    sets the carry and returns its number in the accumulator (page 306).
  - `OPEN` runs an automatic `CLR` in a BASIC program, "due to the allocation of 512 bytes at the top of memory" (page
    352). A second `OPEN` resets the buffers' pointers (page 349).
  - It doesn't say whether a second `OPEN` returns 240, whether a call that returns it has done its work, or what X and
    Y hold then.
- Sheldon Leemon's *Mapping the Commodore 64* (COMPUTE! Books, 1984), read the same way, says of `$E0F9`, BASIC's calls
  of the KERNAL's I/O, that it handles the errors, "and creates a 512-byte buffer space at the top of BASIC and executes
  a CLR if the RS-232 device is opened" (page 208). It says that `OPEN` lowers the KERNAL's top of memory and BASIC's,
  and that `CLOSE` resets both (page 55).
- Programs enter BASIC's I/O at three addresses that
  [ADR-1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) has the ROMs
  honour: `$E0F9` with an error's number in A, `$E1C1`, 3 bytes inside `OPEN`, and `$E1CC`, 5 bytes inside `CLOSE`
  ([addresses.md](../designs/own-roms/addresses.md#the-21-further-addresses)).
- In the build of 2026-12-27, `open_go` at `$E1C1` and `close_go` at `$E1CC` send every set carry to `basic_io_error`
  at `$E0F9`, which gives every number but 0 to `ERROR`. 240 has bit 7 set, so `ERROR` prints no message and goes to
  `READY`, as [ADR-1024](1024-an-errors-message-is-looked-up-before-a447-and-e38b-tests-for-no-error.md), which puts
  that test at `$E38B`, has it. On the test machine, a program whose own routine at `($031A)` lowers `MEMTOP` by 512
  bytes and returns 240 ends at its `OPEN 2,2` without a word, and `MEMSIZ` stays above the two pages.
- In that build, `open_memory` and `close_memory` (`roms/kernal/basic_io.asm`), which move `MEMSIZ` as item 4 of
  ADR-1006 says, run behind the statements alone. A program that enters at `$E1C1` or `$E1CC` gets neither.
- Full compatibility with the C64's own ROMs is the goal of the finished product, by published behaviour alone (goal G5
  and the [provenance](../designs/own-roms.md#provenance) rules of the design).

## Decision

An `OPEN` or a `CLOSE` that moves the top of memory for RS-232's buffers does all its work, then returns with the carry
set and 240 in A, and BASIC takes that as success, at its published addresses too. This adds a return value to item 4 of
ADR-1006 and has the published addresses do what that item gives BASIC's statements; the rest of that record stands.

1. **When 240 comes back.** From an `OPEN` that takes the 512 bytes, and from a `CLOSE` that gives them back. By the
   test of `$F8` in item 4 of ADR-1006, that is an `OPEN` on device 2 that finds `$F8` at 0, and a `CLOSE` of a file on
   device 2 that finds it not 0. When the call returns, `MEMTOP` gives the moved top. After the `OPEN` the file is in
   the file table, and `RIBUF` and `ROBUF` point at the two pages. After the `CLOSE` it is out of the table, and `$F8`
   and `$FA` are 0.
2. **When it doesn't.** A call that leaves the top of memory where it is returns with the carry clear: a second `OPEN`
   on device 2, which keeps the two pages, an `OPEN` after BASIC's `CLR` or `RUN`, which leave them in place, and the
   `CLOSE` of a second file on device 2. That is the project's reading of the PRG, whose words for 240 are a change of
   the top of memory. An `OPEN` that fails returns the error it has, 1, 2 or 6, and moves nothing.
3. **240 is a report, not a failure.** It doesn't go through `io_error`: no `I/O ERROR #` is printed, whatever `$9D`
   holds, and the input and output channels stay as they are. X and Y hold nothing a caller may rely on: it reads the
   top of memory with `MEMTOP`, `$FF99`. Both are the project's reading, since the PRG says nothing of either.
4. **BASIC's statements** go on behind 240 as behind a clear carry, and what item 4 of ADR-1006 has them do with
   `MEMSIZ` and the variables goes by `MEMTOP` and the device, never by 240. So a second `OPEN` on device 2 clears the
   variables too. A program's own routine at `($031A)` or `($031C)` that returns 240 is served the same way.
5. **The three published addresses** do what the statements do behind them:
   - `$E1C1` opens the file. When the device in `$BA` is 2, `MEMSIZ` then follows `MEMTOP` down and the variables are
     cleared, as behind the statement `OPEN`.
   - `$E1CC` closes the file whose number is in A, and `MEMSIZ` follows `MEMTOP` up, as in the statement `CLOSE`.
   - `$E0F9` with 240 in A prints nothing and goes on as `OPEN` does, for a program that calls `$FFC0` itself and sends
     a set carry there. The number doesn't say which of the two calls returned it, so a program that sends the 240 of
     its own `$FFC3` there loses its variables while `$BA` holds 2.
6. **The bytes.** The KERNAL's part is in the lease `rs_channel`, 280 bytes. BASIC's part takes the free bytes before
   `$E1C1`, `$E1CC` and `$E1D4`, 3, 2 and 2 in the build of 2026-12-27, and the spare of fragment B that item 3 of
   [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which shares out the
   KERNAL's free bytes, leaves behind the leases, 50 bytes in that build. A draft of BASIC's part, run on the test
   machine on 2026-12-27, fits before `$E1C1` to the byte, takes 6 bytes of that spare, and passes the repository's
   tests. The draft is not committed and is no design.

## Options considered

- **Return no error,** and let a caller learn of the change from `MEMTOP`. It saves a few bytes and needs nothing of
  BASIC. It differs from the PRG, and a machine-code program that waits for 240 before it moves its own data never sees
  it. Rejected.
- **240 from every `OPEN` on device 2 and every `CLOSE` of its files.** A caller then has one answer to expect. It
  reports a change that didn't happen, which the PRG's words don't bear out. Where they are silent, a clear carry is
  also the safer answer: a program that handles 240 goes on behind success as well, and one that takes every set carry
  for a failure stops. Rejected.
- **BASIC's three addresses take 240 as success and leave BASIC's memory alone.** A program that a `SYS` started could
  then open device 2 at `$E1C1` and return. It departs from what Leemon publishes of `$E0F9`, and strings that BASIC
  stores later overwrite the buffers. Rejected.
- **240 handled in the statements alone,** with the three addresses as they are. A program of one's own that opens
  device 2 there ends without a message. Rejected.

## Consequences

- A machine-code program tests A for 240 behind a set carry from `OPEN` and `CLOSE` on device 2, as the PRG has it. One
  that takes every set carry for a failure stops at its first `OPEN` of the channel.
- A BASIC program sees the memory and the variables that ADR-1006 describes, and no error.
- A statement that a program adds to BASIC can open device 2 at `$E1C1`, or at `$FFC0` with a jump to `$E0F9`, and
  BASIC goes on behind it: the draft does both.
- A program that a `SYS` started and that does either doesn't get back to its `SYS`. The `CLR` empties the stack but for
  the return address on top, as it does for `OPEN`, and on the draft the C64 runs on into the stack at `$0101`. Such a
  program calls `$FFC0`, tests A for 240 and looks after BASIC's pointers itself.
- Where the PRG is silent, items 2, 3 and 5 are readings. A published source that shows otherwise is grounds for a
  record that amends this one.
- [#167](https://github.com/NCodeGroup/c64-roms/issues/167) builds this, and with it changes the documents that describe
  the ROMs as built: [kernal.md](../designs/own-roms/kernal.md#channels) and its table of errors,
  [basic.md](../designs/own-roms/basic.md#io-statements), which says that a program that calls `open_go` or `close_go`
  itself gets neither move of BASIC's memory, and the rows of the three addresses in `addresses.md`.

## References

- [Issue #234](https://github.com/NCodeGroup/c64-roms/issues/234), and the RS-232 epic
  [#90](https://github.com/NCodeGroup/c64-roms/issues/90).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 281, 289, 306, 349 and 352.
- *Mapping the Commodore 64*, <https://archive.org/details/Compute_s_Mapping_the_Commodore_64>, pages 55 and 208.
