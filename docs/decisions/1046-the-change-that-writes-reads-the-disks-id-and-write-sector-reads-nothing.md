# 1046. The change that writes reads the disk's id, and a sector's write reads nothing

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1018

## Context

- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md), which has the drive
  encode a sector before it writes it, gives `write_sector` a track, a sector and 256 bytes. A sector is written
  behind its header, and the header holds the disk's id. Step 1 has the ROM keep the id each time it reads track 18,
  sector 0, and adds: "When the ROM holds none, as after a reset, a write reads that sector first."
- Every read fills the raw buffer, 325 bytes at `$0300`. Item 3 of
  [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md), which gives the
  drive's RAM its uses, has a sector of the directory or the BAM changed in the first 256 bytes of that buffer and
  encoded there. So a write that reads first overwrites the sector it is to write.
- Each change of a disk begins with a read of track 18, sector 0: an open that writes or appends and the commands `S`,
  `R`, `C` and `V` by item 5 of ADR-1034, and `N` without an id by item 8 of
  [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md), which has a format write each track in
  one pass. `N` with an id gives the disk its id.

## Decision

`write_sector` reads no sector to learn the disk's id. The change that calls it reads track 18, sector 0 before its
first write, or gives the disk its id as a format does. This takes the place of the last sentence of step 1 of
ADR-1018; the rest of that step stands.

## Options considered

- **Let `write_sector` read the sector when the ROM holds no id,** as ADR-1018 has it. No caller has to think of the
  id. The read overwrites a sector that waits in the raw buffer, and the ROM has no other 325 bytes to read into while
  three channels have their buffers. Rejected.

## Consequences

- `write_sector` writes the bytes it was given, whichever buffer they are in, and its first look at the disk is the
  one for the sector's header.
- The ROM keeps no mark of whether it holds an id. After a reset the two bytes are 0, and a write called without the
  read before it looks for a header with that id and ends in error 29 on a disk with another. So a change that writes
  shows in its tests that it reads track 18, sector 0 first, right after a reset too.
- No change reads the disk once more than ADR-1034 and ADR-1019 have it read.

## References

- [Issue #244](https://github.com/NCodeGroup/c64-roms/issues/244), which asks for this record, and the decision 11 of
  the report on [issue #214](https://github.com/NCodeGroup/c64-roms/issues/214) that it cites, read on 2026-12-27.
- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md): The drive encodes a
  sector before it writes it and reads every write back.
- [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md): A format writes each track in one pass
  with gaps of 9 bytes and reads it back.
- [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md): The drive keeps the
  BAM in 140 bytes of RAM, and all three channels write.
