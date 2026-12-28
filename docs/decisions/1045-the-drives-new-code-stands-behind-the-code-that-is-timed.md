# 1045. The drive's new code stands behind the code that is timed, and the bus's code keeps its address

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers

## Context

- `roms/dos1541/dos1541.asm` holds the drive's reset, main loop and command channel, and includes `bus.asm`,
  `disk.asm`, `files.asm` and `commands.asm` behind them. In the build of 2026-12-28 `bus.asm` begins at `$C260`.
- The loops of `disk.asm` are counted in cycles where they stand. A branch taken to another page takes a cycle more
  ([the programming manual](https://archive.org/details/mos_microcomputers_programming_manual), page 67), so bytes put
  in front of a loop can change a count that no line of the change names. The pieces of `bus.asm`, `dos1541.asm` and
  `files.asm` that the bus's counts come from each stand within one page, so those counts, which
  [dos1541.md](../designs/own-roms/dos1541.md#the-published-timings) gives, hold wherever the pieces stand.
- The writing of [phase 4](../designs/own-roms.md#rollout-and-phases) adds routines and two messages, those of the
  errors 25 and 29 that [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md),
  which has the drive encode a sector before it writes it, gives a write. The two are 35 bytes with their places in
  the list of messages. In the ROM of commit b3cc578, whose messages stand in front of `bus.asm` and whose pieces of
  bus code aren't each held within a page, they move it to `$C283`, and that commit's tests fail: the longest
  turnaround, Tdc, takes 112 cycles, and they hold it to 113, built and run on 2026-12-28.
- Two changes that each pass the tests can shift a count together with no conflict in Git
  ([#239](https://github.com/NCodeGroup/c64-roms/issues/239)).
- Step 1 of ADR-1018 has the ROM keep the disk's id each time it reads track 18, sector 0. The routine that reads a
  sector from the disk, `fetch_sector`, is in `disk.asm`, in front of all of `files.asm`.

## Decision

What the writing adds stands behind the code that is timed, where it moves nothing of `bus.asm`, `disk.asm` and
`files.asm`. Only an operand in them that names something behind them, such as that of the `jsr read_sector` in
`files.asm`, depends on what is added.

1. **New routines** stand in a file of their own, `write.asm`, which `dos1541.asm` includes last, behind
   `commands.asm`.
2. **The bus's code is held at `$C260`.** In front of `bus.asm`, `dos1541.asm` fills what is left up to that address,
   and a `.cerror` fails the build when the code there runs past it.
3. **The messages stand behind the code.** `msg_map`, the list of the numbers, and `messages` follow the last file
   included. `messages` begins at byte `$CE` of its page whatever the code in front of it grows by, the byte it begins
   at in the build of 2026-12-28, so a look into it crosses a page for the same characters, and `msg_map` lies where
   no look crosses one. A new pair goes last in the list, so a number the list held before is found in the same
   cycles.
4. **The disk's id is kept by a wrapper.** `read_sector` is a routine of `write.asm` that calls `fetch_sector` and,
   after a read of track 18, sector 0, copies the id's two bytes from the decoded header to the zero page. Nothing else
   calls `fetch_sector`, so every read of that sector keeps the id.

## Options considered

- **Add the code and the messages where their like stand.** Each file stays about one thing. The messages move the
  loops of `disk.asm`, which are counted where they stand, against the pages, and the copy of the id, in
  `fetch_sector`, moves all of `files.asm`. Rejected.
- **Time the loops again after each change.** Nothing has to be held in place. Every story of the writing then changes
  figures of the bus and the disk that it has nothing to do with, and two stories in progress at once each make the
  other's figures wrong. Rejected.

## Consequences

- A change of the writing that adds nothing to `bus.asm`, `disk.asm` or `files.asm` changes no count of the bus's, and
  its review compares those files' bytes in the built ROM with the base's: they differ only in operands that name what
  moved.
- The bytes of `$FF` in front of `$C260` are free for the main loop and the command channel, which can grow there and
  move nothing.
- A change that has to add to `bus.asm`, `disk.asm` or `files.asm` still moves what stands behind the place. It runs
  all the tests on a merge with the default branch, and counts again the figures of dos1541.md that it touches.
- The wrapper costs each read 24 to 51 cycles when it succeeds, the most for track 18, sector 0, and 15 when it fails,
  and two bytes of the stack: counted on 2026-12-28 from the instructions of `read_sector` in
  `roms/dos1541/write.asm`, from its `jsr fetch_sector` to its `rts`, without those of `fetch_sector`.
- Each pair of `msg_map` costs a status number that the list lacks 20 cycles on its way to the syntax error's message,
  so those of 25 and 29 cost it 40: counted on 2026-12-28 from the instructions of the loop `msg_find` in
  `roms/dos1541/dos1541.asm`.
- Up to 255 bytes of `$FF` stand between the code and the messages.

## References

- [Issue #244](https://github.com/NCodeGroup/c64-roms/issues/244), which asks for this record, and the decisions 1 to
  3 of the report on [issue #214](https://github.com/NCodeGroup/c64-roms/issues/214) that it cites, read on
  2026-12-27.
- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md): The drive encodes a
  sector before it writes it and reads every write back.
- MOS Technology, *MCS6500 Microcomputer Family Programming Manual*, January 1976, page 67,
  <https://archive.org/details/mos_microcomputers_programming_manual>, read on 2026-12-28: 3 cycles for a branch
  taken, 4 when it crosses a page.
- `msg_find`, `msg_map`, `messages`, `BUS_START` and the `.include` lines in `roms/dos1541/dos1541.asm`,
  `read_sector` in `roms/dos1541/write.asm` and `fetch_sector` in `roms/dos1541/disk.asm`.
