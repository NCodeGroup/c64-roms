# 1045. The drive's new code stands behind the code that is timed, and the bus's code keeps its address

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers

## Context

- `roms/dos1541/dos1541.asm` holds the drive's reset, main loop, command channel and the status's messages, and
  includes `bus.asm`, `disk.asm`, `files.asm` and `commands.asm` behind them. In the build of 2026-12-28 `bus.asm`
  begins at `$C260`.
- The loops of `bus.asm` and `disk.asm` are counted in cycles where they stand. A branch taken to another page takes a
  cycle more ([the programming manual](https://archive.org/details/mos_microcomputers_programming_manual), page 67),
  so bytes put in front of a loop can change a count that no line of the change names. The tests named "serial bus
  timing" in `tools/roms-dos-bus.test.mjs` hold the bus's counts, those
  [dos1541.md](../designs/own-roms/dos1541.md#the-published-timings) gives.
- The writing of [phase 4](../designs/own-roms.md#rollout-and-phases) adds routines and two messages, those of the
  errors 25 and 29 that [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md),
  which has the drive encode a sector before it writes it, gives a write. The two are 35 bytes with their places in
  the list of messages. Put behind the other messages in the ROM of commit b3cc578, they move `bus.asm` to `$C283`,
  and the tests fail: the longest turnaround, Tdc, takes 112 cycles in place of 113, built and run on 2026-12-28.
- Two changes that each pass the tests can shift a count together with no conflict in Git
  ([#239](https://github.com/NCodeGroup/c64-roms/issues/239)).
- Step 1 of ADR-1018 has the ROM keep the disk's id each time it reads track 18, sector 0. `read_sector`, which every
  read calls, is in `disk.asm`, in front of all of `files.asm`.

## Decision

What the writing adds stands behind the code that is timed. `bus.asm`, `disk.asm` and `files.asm` keep their addresses
while it is added, and their bytes but for operands that name what moved, such as that of the `jsr read_sector` in
`files.asm`.

1. **New routines** stand in a file of their own, `write.asm`, which `dos1541.asm` includes last, behind
   `commands.asm`.
2. **The bus's code is held at `$C260`.** In front of `bus.asm`, `dos1541.asm` fills what is left up to that address,
   and a `.cerror` fails the build when the code there runs past it.
3. **The messages stand behind the code.** `msg_map`, the list of the numbers, and `messages` follow the last file
   included. `messages` begins at byte `$CE` of its page whatever the code in front of it grows by, the byte it begins
   at in the build of 2026-12-28, so a look into it crosses a page for the same characters, and `msg_map` lies where
   no look crosses one. A new pair goes last in the list, so a number the list held before is found in the same
   cycles.
4. **The disk's id is kept by a wrapper.** The routine of `disk.asm` that reads a sector keeps its bytes under another
   name, `fetch_sector`. `read_sector` is a routine of `write.asm` that calls it and, after a read of track 18, sector
   0, copies the id's two bytes from the decoded header to the zero page. So every read of that sector keeps the id,
   and no caller changes.

## Options considered

- **Add the code and the messages where their like stand.** Each file stays about one thing. The messages move the
  bus's loops against the pages, and the copy of the id, in `read_sector`, moves all of `files.asm`. Rejected.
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
- A read of a sector that succeeds takes 24 to 51 cycles more, the most for track 18, sector 0, and one that fails 15
  more, counted from the instructions. Every read takes two bytes more of the stack.
- A status number the list lacks takes two looks more, 40 cycles, to get the syntax error's message.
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
- `msg_map`, `messages`, `BUS_START` and the `.include` lines in `roms/dos1541/dos1541.asm` and `read_sector` in
  `roms/dos1541/write.asm`.
