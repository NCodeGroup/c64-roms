# 1060. A tape block's second copy gives the bytes that its first could not read

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** The maintainers
- **Amends:** 1004, 1005, 1033, 1042, 1054

## Context

- Item 3 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which
  fixes the tape's format, reads a block's first copy and, when that fails, its second copy whole, and merges neither
  with the other. Item 5 of
  [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which settles the tape's read
  path, gives a copy up at its first byte that can't be read. Item 4 of
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which shares out the
  KERNAL's free bytes, and item 4 of
  [ADR-1054](1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md), by which the reader measures
  each copy, leave the merge of the two copies out.
- ADR-1005's reason is that a second copy read whole covers a dropout in the first. It doesn't when the second copy has
  a fault of its own: a block whose copies are damaged in different bytes ends in `?LOAD ERROR` ([#304][issue-304]).
- Published descriptions say what a C64 does with the copies, each read on 2026-12-29. "When reading the first copy of a
  data stream the location of any bytes that have a check bit mismatch are recorded in an error log. As the second copy
  is read if the check bit is correct the value is stored. Space in the error log is limited, only 30 errors may be
  corrected in this way", and "when the second copy has been completely read the checksum is computed and compared with
  the check byte at the end of the data stream" ([Simon's guide][simon] to the tape format, page 5). "Only 30 errors are
  allowed; these are logged in RAM at $0100-$013D (at the bottom of the stack area). PEEK(159) gives a count of the
  errors after a full read; this should be zero" (Raeto Collin West, [*Programming the Commodore 64*][west], page 475).
  "You get the ?LOAD ERROR message only if more than 30 errors are detected on the first pass, or if there are errors
  in the first pass that can't be corrected in the second" ("How TurboTape Works", [COMPUTE! issue 57][compute-57],
  page 113).
- The published memory maps put the "Tape Input Error Log" at `$0100`-`$013E` and call `$9E` and `$9F` the error log's
  index of the first pass and of the second (the [Programmer's Reference Guide][prg], pages 314 and 316; Sheldon Leemon,
  [*Mapping the Commodore 64 & 64C*][mapping], pages 30, 47 and 48, read on 2026-12-29).
- None of them says what an entry of the log holds, which faults but a wrong parity bit are logged, what the read does
  at a 31st, whether the second copy is read behind a first copy that read well, or which bit of the status each case
  sets. Where an item below settles one of these, it says that the reading is the project's own. No Commodore ROM
  image, listing or disassembly is a source.
- The stack shares page 1 with the log. On the test machine a `LOAD` from a BASIC program that nests `FOR` and `GOSUB`
  as deep as BASIC lets it reads its block with the stack pointer down to `$31` (the report on [#304][issue-304], which
  counted it on 2026-12-29).
- The tape's eight leases have 29 bytes free, 10 at most in one piece. Fragment B ends in 88 free bytes: 8 of
  `tape_line`'s lease, 30 of RS-232's three leases and 50 spare ones, which the RS-232 stories [#324][issue-324] and
  [#325][issue-325] may draw on, as item 4 of ADR-1033 lets them.
- Three free pieces of 28 to 32 bytes have no lease, and item 3 of ADR-1033 gives none of them one.
  [ADR-1042](1042-buffer-take-moves-behind-read-stop-row-so-tape-file-has-its-270-bytes.md), which moves `buffer_take`,
  has the 28 bytes at `$FE4A` stay free, as item 2 of ADR-1004 keeps them for [#12][issue-12], which is closed, and it
  calls the 32 at `$F69C` what the KERNAL's `SAVE` has to grow in.
- A draft of the merge, assembled in the leases of item 12 and run on the test machine on 2026-12-29, on the ROMs of
  `main` at `a103401`, gives this record's sizes and cycles. Its patch is on [#356][issue-356], which builds the
  merge. The draft is no design, and the build of that story has the last word on a size.

## Decision

`LOAD` and `VERIFY` note the bytes of a block's first copy that can't be read, 30 at most, and take those bytes from
the second copy.

1. **A byte that can't be read** has a wrong parity bit, the fault that [Simon's guide][simon] names, or pulses that
   are no byte, as item 5 of ADR-1033 says of them. The second is the project's own reading: one pulse of a wrong length
   makes a pair that is no bit, so a dropout shows as such pulses, and as a wrong parity bit only when both pulses of a
   pair are wrong. In a first copy the reader notes such a byte and reads on.
2. **The reader keeps its place by the long pulses.** Behind a wrong parity bit the next pulse begins the next byte.
   Behind pulses that are no byte the reader passes pulses up to the next long one and takes that for the next byte's
   long pulse. A long pulse with a short one behind it where a byte is due is the end of the copy's data, since "the
   sequence L, S indicates the end of a data stream" ([Simon's guide][simon], page 5): bytes are lost, and the copy is
   given up there. This is the project's own reading.
3. **The log** is `$0100`-`$013B`: the address of each noted byte, low byte first, in the order the bytes come, 30
   entries. The maps give the place and the descriptions the number, and the entry's format is the project's own. The
   checksum byte is a byte of the copy like the others, at the address behind the block, and is noted like them.
4. **`$9E` and `$9F`** are the log's two indexes, as the maps name them, and count in steps of 2. `$9E` is where the
   first copy's next entry goes, and `$9F` where the entry of the next byte that the second copy gives stands. Both are
   0 after a block with no byte noted, which is West's zero in `PEEK(159)`, and twice the number of noted bytes after a
   block that the second copy made good; what a C64 leaves in them then, no description says. `$9C` holds the `$10` of
   a compared byte that differed from memory, and `$AB` the countdown's byte that is due, so `$A6` keeps the checksum
   from the first copy to the second.
5. **The stack.** A byte is noted only while the stack pointer is `$44` or more where the entry is written. The read's
   deepest call stands 6 bytes below that place, so the stack's lowest byte stays 3 bytes above the log's last. With
   the stack pointer below `$44` the log counts as full. This is the project's own reading: no description says what a
   C64 does when the stack reaches the log.
6. **The first copy is given up** where a byte can't be noted, because the log holds 30 or the stack is near, and
   where its data end early, as item 2 says. The second copy is then read whole, as item 3 of ADR-1005 reads it: each
   of its bytes is taken, and one that can't be read fails the block. By COMPUTE! 57 a C64 reports `?LOAD ERROR` for
   more than 30 errors in the first pass. Here such a block loads when its second copy reads whole, and fails with
   `?LOAD ERROR` when it doesn't.
7. **The second copy behind a first one with noted bytes** is found as
   [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md), by which a
   second copy's search ends at a leader, says. It gives the noted bytes in turn: the byte at the address of the next
   entry is stored, or compared, when it reads. Every other byte is passed, whether it reads or not. A noted byte that
   can't be read here either stays in the log, and the block fails at the end of the copy.
8. **The checksum** is the exclusive-or of every byte the block takes, the checksum byte among them: the first copy's
   bytes that read, and the bytes that the second copy gives. It is 0 for a whole block. It is tested at the end of the
   first copy when no byte is noted, and at the end of the second otherwise, as [Simon's guide][simon] has it tested
   once the second copy is read. Nothing is read back from memory, so a block that is compared or dropped is checked
   like one that is stored. A first copy with no byte noted and a wrong checksum holds a wrong byte that no parity bit
   shows: the second copy is read whole, from a checksum of 0, as item 3 of ADR-1005 has it.
9. **A first copy with no byte noted and a right checksum** ends the read, and the next search passes the second copy,
   as item 3 of ADR-1005 says. This is the project's own reading: no description read says outright whether a C64 reads
   the second copy then. West's page 478 has the screen come on "just after the first copy is written or read", which
   reads as if it did.
10. **The status.** `tape_read_block` returns the bits, and its caller sets them:

    | The block | Carry | Status |
    | --- | --- | --- |
    | Read whole from one copy, or made good from the second | Clear | 0, and bit 4 when a compared byte differed |
    | A noted byte can't be read in the second copy either | Set | Bit 4 |
    | The second copy, read whole, has a byte that can't be read, or its data end early | Set | Bit 4 |
    | No second copy comes before the next leader, as item 4 of ADR-1040 says | Set | Bit 4 |
    | Every byte is taken, and the checksum at the end of the second copy is wrong | Set | Bits 4 and 5 |

    Bit 4 is the "unrecoverable read error" of the Programmer's Reference Guide's table, page 85, and bit 5 its
    "checksum error". This is the project's reading of that table, as item 6 of ADR-1033 is, whose rule it takes the
    place of. BASIC prints `?LOAD ERROR`, or `?VERIFY ERROR`, as it does for those bits.
11. **`VERIFY`, headers and the blocks that a search passes** follow the same rules, since `tape_read_block` reads all
    of them. A block that is compared takes its bytes from both copies as one that is stored does, and compares each
    byte it takes. A header is stored in the tape's buffer. A block that a search passes is read through its second
    copy when its first has a noted byte, with nothing stored.
12. **The room.** The merge takes 133 bytes in the draft, in whole routines:

    | Lease | Bytes | Holds | Of them the merge's |
    | --- | --- | --- | --- |
    | `tape_line` | 420 | 420 | 8: `tape_read_byte` passes pulses up to a long one |
    | `tape_copy` | 139 | 138 | 2 |
    | `tape_find` | 90 | 89 | 9: the way out of a copy that is given up |
    | `tape_text` | 96 | 95 | 26: the look for a byte in the log |
    | `tape_note`, `$F5D0`-`$F5EC` | 29 | 29 | 29: the note of a byte |
    | `tape_byte`, `$F69C`-`$F6BB` | 32 | 32 | 32: the read of a copy's byte, and whether the block takes it |
    | `tape_sum`, `$FE4A`-`$FE65` | 28 | 27 | 27: the checksum byte and the end of a copy |

    `tape_text` grows from 70 bytes by the 26 spare ones behind it, which item 3 of ADR-1033 counts. `tape_note`,
    `tape_byte` and `tape_sum` are leases in the three free pieces that have none: behind `ls_name`, behind the serial
    bus's words of `LOAD` and `SAVE`, and behind `nmi_entry`. Each is its whole piece, placed and guarded as item 1 of
    ADR-1004 says: `loadsave.asm` places the first two and `nmi.asm` the third. The code that stands before a lease in
    its piece comes first, as item 1 of ADR-1033 says, so `SAVE` keeps the growth that ADR-1042 counts on at `$F69C`:
    when it grows, the lease's routine moves, as item 4 of ADR-1033 says. The other leases keep their sizes.
    `tape_file`, `tape_load` and `tape_motor` keep their 1, 4 and 2 free bytes, and the 8 spare ones behind
    `tape_motor` stay.
13. **RS-232 keeps fragment B's 50 spare bytes,** with the 6 that item 3 of ADR-1042 counts for BASIC's part. The
    merge takes none of them, so [#356][issue-356], [#324][issue-324] and [#325][issue-325] take no byte that another
    of them counts on, and none waits for another. `tape_line` fills its own lease, so RS-232's three leases stand 8
    bytes higher. A story of the merge that outgrows the leases of item 12 follows item 4 of ADR-1033, and before it
    takes a byte of fragment B's spare it is linked as blocked by the open RS-232 stories. Making the room is no story
    of its own: no routine outside `roms/kernal/tape.asm` changes.
14. **What this replaces.** In item 3 of ADR-1005, the sentences from "They read the first copy of the payload" to "A
    copy that fails while the other passes sets neither", but for what items 6, 8 and 9 keep of them; the first copy
    "that failed", behind which it reads a second copy, is one with a noted byte or a wrong checksum, or one that is
    given up. In ADR-1033, the sentence of item 5 that gives a failed copy up at its byte, for a first copy; item 6;
    the size of `tape_text` in item 1; and in item 3 the 26 bytes behind `tape_text` and the rule that no other free
    piece gets a lease. In item 4 of ADR-1004 and item 4 of ADR-1054, the merge of the two copies among what is left
    out. In item 2 of ADR-1004 and item 1 of ADR-1042, the 28 bytes at `$FE4A` among those that stay free.

## Options considered

- **Note a byte with pulses that are no byte too, and find the next byte by its long pulse.** Chosen. A wrong parity
  bit alone is what [Simon's guide][simon] names, and saves the 8 bytes in `tape_line`, but one pulse of a wrong length
  is never that fault, so the merge would mend few tapes.
- **Count 20 pulses for a byte that can't be read.** A dropout that joins two pulses puts the count off by one for the
  rest of the copy, which is why ADR-1040 doesn't pass a failed copy by its length. A long pulse is found again behind
  such a fault, and a count that is lost all the same shows at the copy's end.
- **`?LOAD ERROR` at the 31st byte,** as COMPUTE! 57 has it. It fails a block whose second copy is whole, which item 3
  of ADR-1005 reads. Rejected while no comparison shows that a program counts on that error.
- **Read the second copy behind every first copy,** as West's page 478 suggests a C64 does. It doubles the time of
  every `LOAD`, moves the tape's place behind a read, and needs a third way to read a second copy, one that takes
  nothing. Left for a story that a comparison with a C64 calls for, which has the read of a second copy to build on.
- **Offsets from the block's start in the log, or a log elsewhere.** No description gives an entry's format, and the
  maps name `$0100`. An address needs no subtraction in either pass.
- **Write the log whatever the stack pointer is.** It would overwrite what a deeply nested program has on the stack.
  Rejected.
- **A checksum over the block in memory,** behind the second copy. A block that is compared or dropped has no bytes
  in memory to add up. Rejected.
- **Fragment B's 50 spare bytes for the merge.** One lease in place of three, and nothing left for RS-232, whose
  handler is one routine of 295 bytes and can't use a short piece. Rejected.

## Consequences

- On the test machine, on PAL and NTSC, the draft's `LOAD` and `VERIFY` make good a header and a program whose two
  copies have wrong parity bits in different bytes. Its `tape_read_block` makes good a block with 30 noted bytes, with
  either kind of fault, on a tape 30 percent fast and on one 40 percent slow, and reads the second copy whole behind a
  first one that lost the pulses of three bytes. Of the tests of `main`, the three that hold `kernal.md`'s lease tables
  and cycle counts fail on the draft, and every other one passes.
- Counted on 2026-12-29 on the ROMs of `main` at `a103401` with the draft, on PAL and NTSC alike: from the look at the
  read line that sees an edge to the next look, the reader takes 220 cycles at most before a short pulse and 228 before
  a medium one, both behind a byte that can't be read, where a copy with no such byte takes 202. An edge is seen up to
  6 cycles late, so that is 226 before a short pulse, which is 252 cycles on a tape that runs 30 percent fast. Before a
  long pulse it takes 229 at most in a first copy with no noted byte, 239 behind a byte noted for its parity bit, 270
  in a second copy at a byte that it gives, and 336 between the copies, behind a checksum byte noted for its parity
  bit; a long pulse is 482 cycles on that tape.
- A block that fails and was stored holds the first copy's bytes that read and the bytes that the second copy gave.
- Two bytes in a row whose long pulses don't read as long lose the count: the second one is passed unseen, the copy
  ends early, and the second copy is read whole. So does a copy that loses the pulses of whole bytes. A copy with no
  long pulse and short one behind its checksum, which no description has, is read on into the gap when bytes are lost.
- While pulses are passed up to a long one, the STOP key is not looked at: 19 pulses at most inside a copy.
- With the stack pointer below `$46` where `tape_read_copy` begins, as under `FOR` and `GOSUB` nested as deep as BASIC
  lets them, no byte is noted, and a block reads as item 3 of ADR-1005 reads it. With the stack pointer just above
  that, a RESTORE during a read can reach the log's last entries: an entry that is overwritten matches no byte, and the
  block fails.
- Where this may differ from a C64: a block with more than 30 bad bytes in its first copy loads when its second copy
  is whole; the second copy is not read behind a first one that read well; a byte whose pulses are no byte is noted;
  and the values in `$9E` and `$9F` behind a block that was made good. No comparison with Commodore's ROMs on damaged
  tapes is made, and none of these choices fixes a format that such a comparison could not change.
- The three leases fill their pieces: `tape_note` and `tape_byte` have no byte free and `tape_sum` 1. A byte more of
  the code that stands before one of them in its piece fails the build, and the lease's routine then moves, as item 12
  says.
- [#356][issue-356] builds the merge and holds its cycles with a test, and its change to
  [kernal.md](../designs/own-roms/kernal.md#the-tape) describes the log, the work bytes and the leases.

## References

- [Issue #304][issue-304], whose report has the sources and the code's facts, and [issue #356][issue-356].
- [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md): where the tape's code goes
  and what it leaves out.
- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md): the tape's
  format and how `LOAD` and `VERIFY` read.
- [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md): the read path's leases, what
  fails a copy and the status.
- [ADR-1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md): how a second copy
  is found.
- [ADR-1042](1042-buffer-take-moves-behind-read-stop-row-so-tape-file-has-its-270-bytes.md): fragment B's spare bytes
  and the free pieces outside the leases.
- [ADR-1054](1054-a-copys-pulses-are-told-apart-halfway-between-the-tapes-own-lengths.md): each copy is measured on its
  own.

[compute-57]: https://www.atarimagazines.com/compute/issue57/turbotape.html
[issue-12]: https://github.com/NCodeGroup/c64-roms/issues/12
[issue-304]: https://github.com/NCodeGroup/c64-roms/issues/304
[issue-324]: https://github.com/NCodeGroup/c64-roms/issues/324
[issue-325]: https://github.com/NCodeGroup/c64-roms/issues/325
[issue-356]: https://github.com/NCodeGroup/c64-roms/issues/356
[mapping]: https://archive.org/details/Compute_s_Mapping_the_64_and_64C
[prg]: https://archive.org/details/c64-programmer-ref
[simon]: https://eden.mose.org.uk/download/Commodore%20Tape%20Format.pdf
[west]: https://archive.org/details/computes-programming-the-commodore-64-the-definitive-guide-revised-edition
