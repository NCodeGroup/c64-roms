# 1057. A whole write returns with interrupts off

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1018, 1021

## Context

- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md), which has the drive
  encode a sector before it writes it and read every write back, turns the CPU's interrupts off from a header's first
  byte until a byte differs or the head reads again, and says of the rest: "They are on through the rest of steps 2, 3
  and 5." Step 5 is the read-back, and `write_sector` returns from a whole write with the interrupts as its caller had
  them.
- [ADR-1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md), by which ATN waits while the
  head writes, makes work that writes of steps: "When a step is whole, the work's place moves past it, with interrupts
  off", and dropped work goes on "at the top of the step it left, never at a step that is whole".
- A sector's write is whole once the last of the read-back's 325 bytes is compared. With interrupts on there, ATN that
  interrupts between that compare and the caller's move of its place drops work whose write is whole at a place that
  isn't past it. The work goes on at that write: the sector is written and read back once more, with the same bytes,
  which takes two more turns of the disk, one back to the sector's header and one to the read-back.

## Decision

`write_sector` turns the CPU's interrupts off before it reads the last byte of a read-back, and leaves them off when
that byte is equal: it returns from a whole write with interrupts off, as it returns from an error. Its caller moves the
work's place past the write before it turns them on. When the last byte differs, the interrupts are the caller's again,
and the try ends as for any other byte.

This changes one sentence of ADR-1018, "They are on through the rest of steps 2, 3 and 5": in step 5 they are off for
the read-back's last byte. The rest of ADR-1018 stands.

It also changes ADR-1021 for that byte. Its decision 2 has ATN interrupt the read-back and drop the write, and its
decision 5 has ATN served inside any step but for the stretches of decision 1, those in which the head writes. ATN that
goes low once the interrupts are off for the read-back's last byte is served when the caller has moved its place, and
drops nothing of that write. The rest of ADR-1021 stands: the head writes only with interrupts off, and it reads all
through this stretch.

## Options considered

- **Leave the interrupts to the caller,** as ADR-1018 has them. `write_sector` stays as it is. A write that is whole is
  made again whenever ATN falls between the last compare and the caller's move, against ADR-1021's "never at a step that
  is whole". Rejected.
- **Turn the interrupts off behind the last compare,** in `write_sector` or in its caller. An interrupt still comes
  between the compare and the instruction that turns them off. Rejected.
- **Keep the interrupts off through the whole read-back.** ATN would wait 325 byte times more, 8,450 cycles and up at
  ADR-1018's 26 to 32 cycles a byte, while the head only reads, where ADR-1021 has ATN interrupt a read-back. Rejected.
- **Move the place inside `write_sector`.** The routine would have to know each caller's place, which decision 10 of
  [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md), which gives the drive's
  RAM its uses, keeps with the work: a command's, an open's and each channel's. Rejected.

## Consequences

- A sector that was read back whole isn't written again, whenever ATN goes low. A write that ATN drops before the
  read-back's last byte is made again, as ADR-1021 has it.
- `write_sector` returns with interrupts off whether the carry is clear or set, whatever its caller had. Every caller
  moves its place first and turns them on then, as `new_next` in `roms/dos1541/format.asm` does for `N:name`.
- A write has a second stretch with interrupts off, in which the head reads: the wait for one byte, its compare, the
  return and the caller's move. The drive serves ATN that goes low there within the 500 cycles of any other time outside
  a block's write, which the tests of `tools/roms-dos-bus.test.mjs` hold.
- The read-back's last byte has a wait and a compare of its own in `write_sector`'s timed block, behind the loop that
  compares the 324 bytes before it.

## References

- [Issue #326](https://github.com/NCodeGroup/c64-roms/issues/326), which asks for this, read on 2026-12-28.
- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md): The drive encodes a
  sector before it writes it and reads every write back.
- [ADR-1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md): ATN waits while the head
  writes and work on the disk goes on at the step it left.
- [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md): The drive keeps the BAM
  in 140 bytes of RAM, and all three channels write.
- [dos1541.md](../designs/own-roms/dos1541.md#writing-a-sector): a sector's write, and under "Clearing a disk" the steps
  of `N:name`.
