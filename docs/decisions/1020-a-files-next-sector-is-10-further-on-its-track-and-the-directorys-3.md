# 1020. A file's next sector is 10 further on its track and the directory's 3

- **Status:** Accepted
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- A file is a chain of sectors and the directory another
  ([dos1541.md](../designs/own-roms/dos1541.md#the-directory-and-files)). The drive's ROM reads them wherever they
  lie. When it writes, it picks each next sector.
- D64.TXT gives the interleave: 10 for a file and 3 for the directory. Its example of a file's chain is "17/0, 17/10,
  17/20, 17/8, 17/18, etc.", and the directory's is "18/1, 18/4, 18/7 etc.", in 18 sectors of 8 entries, 144 files.
  It says the fast loaders it describes keep 10 and 3 and "alter the algorithm that finds the next available free
  sector", without giving that algorithm or the 1541's.
- The 1541 memory map has the interleave for files in the drive's RAM at `$0069`, with the default 10.
- The 1541 User's Guide says "Track 18 is used for the directory, and the DOS fills up the diskette from the center
  outward", and gives error 72, `DISK FULL`, when "the blocks on the diskette are used or the directory is at its
  entry limit".
- In the BAM a 1 bit is a free sector, and each track has a count of them (D64.TXT;
  [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) gives the bytes).
- No source read gives the sector a file starts in, the sector taken when the one the interleave names isn't free, or
  the track that follows a full one.
- The ROM sends a file at about 0.7 seconds a block ([timings.md](../designs/own-roms/timings.md)), three turns of
  the disk and more, and [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md)
  takes a turn to read each write back. So the interleave decides where a disk's sectors lie, and little of this
  ROM's speed.

## Decision

1. **The next sector on a track** of `n` sectors, after sector `s`, with a step of 10 for a file and 3 for the
   directory: `s` plus the step; when that is `n` or more, less `n`, and then one less unless it is 0. When that
   sector is free, it is the next. Otherwise the next is the first free sector counting up from it, going on at 0
   after `n - 1`.
2. **A file's first sector** is the lowest free sector of the track nearest 18 that has a free sector, the lower track
   first of two as near: 17, 19, 16, 20 and so on to 1 and 35.
3. **A file's next sector** is on the track of its last one, by item 1. When that track has no free sector, it is the
   lowest free sector of the nearest track further from 18 on the same side that has one, and when there is none, of
   the track nearest 18 on the other side that has one. A file takes no sector of track 18.
4. **The directory** begins at track 18, sector 1, and stays on track 18: its next sector is by item 1 from the last
   sector of its chain.
5. **Full.** A file finds no sector when no track but 18 has a free one, and the directory when track 18 has none:
   the disk is full. Giving the guide's error 72 is for the stories that write files.
6. **Taking a sector** clears its bit in the BAM and lowers its track's count by one. Freeing one sets the bit and
   raises the count.

On a track of 21 sectors with none taken, item 1 gives 0, 10, 20, 8, 18, 6, 16, 4, 14, 2, 12, 1, 11, 3, 13, 5, 15, 7,
17, 9, 19: D64.TXT's chain, and every sector of the track. On track 18 after a format it gives the directory 1, 4, 7,
10, 13, 16, 2, 5, 8, 11, 14, 17, 3, 6, 9, 12, 15, 18.

## Options considered

- **Another interleave,** such as 1 for the turn a read-back takes anyway: D64.TXT says even the fast loaders keep 10
  and 3, the speed gained is small beside the bus's, and a disk written here is laid out as the published format
  says.
- **Add the step and take what is left after dividing by `n`,** without the one less: after 17/20 it gives sector 9
  where D64.TXT's chain has 8.
- **Fill the disk from track 1 up:** the guide says from the center outward, which keeps a file near the directory.
- **Go on in the next track at the sector the step names:** no source says so, the head's step takes longer than the
  sectors between, and the lowest free sector needs no state.
- **Let the directory grow onto another track:** D64.TXT gives it track 18's 18 sectors, and the guide a limit of 144
  entries.

## Consequences

- A file saved to a formatted disk begins 17/0, 17/10, 17/20, 17/8, 17/18, which a test can hold against D64.TXT.
  Where the sources say nothing, the sectors a file gets can differ from those a 1541 would pick: every such disk
  reads the same, since a reader follows the links.
- The 10 and the 3 are published counts, taken exactly, as
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) has a counted figure taken.
- When the BAM is read, kept and written, and the order of a change's writes, are for
  [issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).

## References

Each was read on 2026-12-22.

- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: the directory and the files' interleave, "BAM layout", and
  the fast loaders under "Variations on the D64 layout".
- "Commodore 1541 drive memory map", <https://sta.c64.org/cbm1541mem.html>: `$0069`.
- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: the directory's track,
  page 28; error 72 in Appendix B, page 55.
- [timings.md](../designs/own-roms/timings.md): `LOAD` of 122 blocks.
- [Issue #79](https://github.com/NCodeGroup/c64-roms/issues/79).
