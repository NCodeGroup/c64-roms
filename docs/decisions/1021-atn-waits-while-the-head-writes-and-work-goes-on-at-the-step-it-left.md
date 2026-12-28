# 1021. ATN waits while the head writes and work on the disk goes on at the step it left

- **Status:** Accepted (amended by 1057)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- ATN going low interrupts the drive's CPU while it reads the disk for a channel's buffer. `atn_irq` drops the read
  where it is: it empties the stack and jumps to the main loop, which serves ATN
  ([dos1541.md](../designs/own-roms/dos1541.md#the-interrupt)). A dropped read has changed nothing and starts again.
- An open and a command read the disk with interrupts off. [Issue #75](https://github.com/NCodeGroup/c64-roms/issues/75)
  keeps them as pending work instead, run with interrupts on from the main loop and before a talker's first byte, and
  started again from the top when ATN drops them, with "a restart that changes nothing until the work is whole".
- A write changes the disk. Dropped inside a data block, it leaves half a block, and the head writing: only a reset
  sets `$1C03` and `$1C0C` for reading. Dropped between the sectors of one change and started again from its top, a
  change can miss what it has changed: a scratch that has written the directory's sector finds the file no more, and
  the BAM never gets its sectors back.
- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md) writes a sector with
  interrupts off for up to 11,168 cycles, and
  [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) a track for up to
  213,856.
- On the bus a device may make the others wait ([iec.md](../designs/own-roms/iec.md#a-byte)). The drive's hardware
  pulls DATA the moment ATN goes low. Before each byte the talker waits without limit for the listener to release
  DATA, and the C64 as a listener waits without limit for the talker to release CLK. iec.md gives a device 1000 µs to
  stop what it is doing on the bus once ATN is low, and 1000 µs to let go of DATA once ATN is high again.
- No source read says what a 1541 does with ATN while it writes.

## Decision

1. **The head writes only with the CPU's interrupts off.** Each stretch of ADR-1018 and ADR-1019 that switches the
   head to writing switches it back before interrupts go on. So `atn_irq` and the main loop never meet a writing
   head, and `atn_irq` stays as it is.
2. **Within one sector,** ATN waits through a stretch, up to 11,168 cycles, and interrupts the rest of a write: the
   motor's wait, the head's steps, the search for the header and the read-back. It drops the write as it drops a read.
   A write dropped before its stretch has changed nothing, and one dropped after it has written a block that nothing
   has checked. Either way the write starts again at its step 2, with the block as it was encoded, and writes the
   same bytes. A write dropped in its step 1 encodes again, or goes on at the group it left where ADR-1018 has it
   keep one.
3. **Work that writes** is pending work, as issue #75 has an open and a command: a full buffer's sector of a file that
   is written, the close of such a file, a command that changes the disk. It is kept in RAM and run with interrupts
   on outside the stretches. It is made of steps: a sector's read, a sector's write, a track's format. When a step
   is whole, the work's place moves past it, with interrupts off.
4. **Dropped work goes on at the top of the step it left,** never at a step that is whole, once it has begun its
   first write. Work dropped before that starts again from its top, as issue #75 says, since it has changed nothing.
5. **Between the sectors of one change** ATN is served: between any two steps and inside any, but for the stretches.
6. **Pending work is whole before** the drive takes a data byte as a listener, sends a byte as a talker, or takes
   another open, command or close as its work. Until then it holds the bus as a device that isn't ready does, and
   runs the work there: DATA as a listener before a data byte, DATA under ATN after a close's byte, and CLK as a
   talker after the turnaround. Otherwise it runs the work from the main loop, and takes command bytes under ATN as
   ever.
7. **During a format** ATN waits up to 213,856 cycles while a track is written, and is served at any other time. A
   track's write and read-back are one step, and the BAM's and the directory's sectors two more. A format that ATN
   dropped goes on at the track it left and writes it again; the tracks before it stand.
8. **A step's error** ends the work, with the status set as a read sets it. The steps that are whole stand.

A change is left unfinished only by a step's error, a reset, or a disk taken out, and then after any of its sectors.
The order of a change's writes that keeps the disk usable there, and the place of the work's variables, are for
[issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).

## Options considered

- **A whole change with interrupts off:** nothing to keep and nothing to go on with. ATN then waits for a close's
  sectors, about a second, and for a whole format, and the drive's hardware holds DATA all that time, so the C64
  reaches no other device either. It is also the opposite of what issue #75 asks of an open and a command.
- **Start work that writes again from its top,** as a read does: right only for a change that finds the disk as it
  left it, which a scratch doesn't, and a format begun again at every ATN doesn't end while the C64 uses another
  device.
- **Let `atn_irq` switch the head to reading and drop a block:** ATN is served within 500 cycles at any time. Every
  ATN that falls on a block then leaves half a block on the disk, which is lost when a reset follows, and the head's
  state has two owners.
- **Serve ATN inside the interrupt and return to the work where it stood:** nothing is done twice. The bus code would
  run on the work's stack, a command for the drive would wait inside the interrupt, and a read needs the drop
  anyway.

## Consequences

- While a stretch runs, the drive doesn't stop what it does on the bus within iec.md's 1000 µs: it answers ATN up
  to 11,168 cycles late for a block and 213,856 for a track. That is a delay and no error: the hardware pulls DATA at
  once, so the C64 finds the device, and it waits for "ready for data" without limit. The 1000 µs to let go of DATA
  once ATN is high stand, because under ATN the drive runs work only while it holds DATA after a close's byte.
- The C64 can send the drive anything while work is pending, and waits at the first byte that needs the work whole. A
  status read after a format waits for the format.
- Work stands still while ATN comes more often than its step takes: about 300,000 cycles for a sector's write and
  half a second for a track.
- An interrupt that returns because ATN is high again can cost a read-back a byte, and with it a try, as it costs a
  read one.
- No published figure says how long a 1541 leaves ATN unanswered while it writes, so
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) has nothing to hold these counts
  against. They are the drive's cycles, which the test machine runs at the C64's clock
  ([ADR-1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md)).
- dos1541.md and iec.md are to describe the stretches and the pending work with the code that makes them, and the
  tests are to pull ATN inside a stretch, between two sectors of a change and during a format.

## References

Each was read on 2026-12-22.

- [dos1541.md](../designs/own-roms/dos1541.md#the-interrupt): the interrupt.
- [iec.md](../designs/own-roms/iec.md#under-atn): "A Byte", "Under ATN", "The Turnaround" and "The C64 Listening".
- `atn_irq` in `roms/dos1541/bus.asm` and `dos_reset` in `roms/dos1541/dos1541.asm`.
- [Issue #75](https://github.com/NCodeGroup/c64-roms/issues/75) and
  [issue #79](https://github.com/NCodeGroup/c64-roms/issues/79).
