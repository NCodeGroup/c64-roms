# 1049. A write to a disk whose format byte names another DOS is error 73

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1029, 1030

## Context

- The 1541 User's Guide of 1982 has error 73 "displayed whenever an attempt is made to write upon a disk which has been
  formatted in a non-compatible format", with the text the drive also gives after power up, and says that DOS 1 and 2
  are "read compatible but not write compatible" (page 56).
- D64.TXT calls the byte at offset 2 of track 18, sector 0 the DOS version, `$41` on a 1541's disk. When it is
  "anything other than $41 or $00", "any attempt to write to the disk" is error 73 ("BAM layout").
- [ADR-1029](1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md) gives the checks of each
  command, and [ADR-1030](1030-an-open-tells-a-type-from-a-mode-by-its-letter-and-at-replaces.md) those of an open.
  Neither looks at that byte.
- By item 5 of [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md) an open that
  writes or appends, and `S`, `R`, `C`, `V` and `N` without an id, read track 18, sector 0 before any other sector.
  While a channel writes there is no such read.
- Status 73 is also what the drive says after a reset, and its LED doesn't blink then. The guide has a flashing red
  light for "an error condition" (page 43).
- No source read says which error comes first on a disk that another fits too, such as a protected one.

## Decision

A change of a formatted disk looks at the disk's format byte before it does anything else with the disk, and ends in
error 73 when the byte names another DOS.

1. **The byte** is the one at offset 2 of track 18, sector 0. `$41` and `$00` let the change go on, and any other value
   is error 73.
2. **What checks it:** the commands `N` without an id, `S`, `R`, `C` and `V`, and each open that writes: the modes `W`
   and `A`, channel 1 without a mode, and a replace.
3. **What doesn't:** all that only reads, the command `I` among it, and `N` with an id, which reads nothing of the disk
   and writes `$41` there.
4. **When.** Behind the read of track 18, sector 0 that ADR-1034 has the change make first. So 73 comes after an error
   in the form of the command or the name and after 70, and before each error that the directory or a write gives, 26
   among them, also for a scratch that would match no file. While a channel writes there is no such read and no check:
   the BAM the ROM holds comes from a disk that passed. A byte sent to a channel and a close don't check again.
5. **The status** is 73 with `00,00`, by item 13 of ADR-1029, and the text of
   [ADR-1003](1003-the-roms-print-ncode-groups-name.md), by which the ROMs print NCode Group's name. It is the text of
   a drive just started, as the guide has it. The disk stays as it was.
6. **The LED** blinks for this 73, as for every error, and not for a reset's.

## Options considered

- **Take `$41` alone:** a disk whose byte is `$00` would be refused, which D64.TXT has a 1541 write to.
- **Clear any disk with `N:name`,** which writes `$41` itself: it would erase a directory the guide has the drive leave
  alone, and `N` with an id is there for a disk that is to be used again.
- **Check at the first write:** a scratch that matches no file would answer 01 on a disk it can't change, and an open
  would read the directory for nothing.
- **A text or a track and sector of its own,** so a program can tell this 73 from a reset's: the guide gives both one
  text, and ADR-1029 gives `00,00` to every number but 01 and those of a sector's read or write.
- **Leave the LED as a reset's 73 has it:** a command typed without a look at the status would fail unseen.

## Consequences

- `format_check` in `roms/dos1541/format.asm` makes the check for `N:name`. The stories that build the other changes,
  [#85](https://github.com/NCodeGroup/c64-roms/issues/85) and [#87](https://github.com/NCodeGroup/c64-roms/issues/87),
  call it behind their read of track 18, sector 0, and test it for each.
- D64.TXT has a program write to such a disk by putting `$41` or `$00` into the drive's `$00FF`. The ROM has no memory
  commands, and keeps no copy of the byte there.

## References

- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>, pages 43 and 56, read on
  2026-12-28.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>, "BAM layout", read on 2026-12-28.
- [Issue #247](https://github.com/NCodeGroup/c64-roms/issues/247), which builds `N:name`.
