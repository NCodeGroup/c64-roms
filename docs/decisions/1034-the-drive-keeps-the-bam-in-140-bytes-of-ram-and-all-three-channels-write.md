# 1034. The drive keeps the BAM in 140 bytes of RAM, and all three channels write

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers

## Context

- The drive has 2048 bytes of RAM, `$0000`-`$07FF` ([dos1541.md](../designs/own-roms/dos1541.md#hardware)). The ROM
  keeps its variables in 86 bytes of the zero page and its stack in `$0100`-`$01FF`, of which its deepest calls take
  16 bytes, the interrupt's included. It keeps 41 bytes of a command or a name at `$0200` and 31 of the status's
  text at `$0240`, reads every sector's 325 raw bytes into `$0300`-`$0444` and a header's 10 into `$0450`-`$0459`,
  and gives each of three channels a buffer of 256 bytes, at `$0500`, `$0600` and `$0700`. The other 531 bytes are
  free: 170 in the zero page, `$0229`-`$023F`, `$025F`-`$02FF`, `$0445`-`$044F` and `$045A`-`$04FF`.
- A sector of the BAM or the directory is read into the raw buffer and decoded there, and it lasts until the next
  sector is read, a file's included ([dos1541.md](../designs/own-roms/dos1541.md#the-directory-and-files)).
- In [phase 4](../designs/own-roms.md#rollout-and-phases) the ROM writes, and the records of that phase leave to
  this one where its bytes lie.
  [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md) needs 325 bytes for
  a sector's encoded block, 10 for the header it looks for and 2 for the disk's id, and lets a read's raw buffer
  hold the block. [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) needs 210 more for a
  track's headers. [ADR-1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md) keeps
  work that writes in RAM and has it go on at the step it left.
  [ADR-1029](1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md) takes a command of 58
  characters and one `$0D`, and has `V` build the BAM's entries before it writes.
- The BAM's entries are 140 bytes, four for each of 35 tracks, at `$04`-`$8F` of track 18's sector 0 (D64.TXT), and
  [ADR-1020](1020-a-files-next-sector-is-10-further-on-its-track-and-the-directorys-3.md) takes and frees sectors in
  them.
- The 1541-II guide of 1986 says "The maximum number of sequential disk files that can be open at once is 3", "plus
  the command channel", and makes no difference between a file read and a file written. The 1541 User's Guide of
  1982 gives five. Both say that a name without a drive number gets fewer.
- The 1541-II guide says an initialize is done "whenever a new diskette is inserted", which the write-protect switch
  senses, and reads the BAM "into a disk buffer". Neither guide says how many buffers the drive has, where the BAM
  lies in its memory, or how the switch tells a changed disk. The test machine's drive has no signal of one: a test
  puts another disk in by setting a field ([simulator.md](../designs/own-roms/simulator.md#drive)).
- The guide of 1982 has the id on every block so that "if you carelessly replace diskettes while writing data, the
  drive will know by checking the ID that something is wrong", and ADR-1018 gives a write error 29 for a header with
  another id than the one the ROM keeps.

## Decision

The ROM keeps the BAM's 140 bytes in RAM of their own. No channel's buffer is taken for them, so each of the three
channels reads or writes.

1. **The RAM's 2048 bytes:**

   | Address | Bytes | Holds |
   | --- | --- | --- |
   | `$0000`-`$00FF` | 256 | The variables: the ROM's 86, and those of writing |
   | `$0100`-`$01FF` | 256 | The stack |
   | `$0200`-`$023A` | 59 | A command or a name: 58 characters, and one byte more that tells a last `$0D` from a 59th character |
   | `$023B`-`$023F` | 5 | Free |
   | `$0240`-`$025E` | 31 | The status's text, 29 bytes at most by ADR-1029 |
   | `$025F` | 1 | Free |
   | `$0260`-`$02EB` | 140 | The BAM's entries |
   | `$02EC`-`$02FF` | 20 | Free |
   | `$0300`-`$0444` | 325 | The raw buffer: a sector as it is read, and a sector's block encoded for its write |
   | `$0445`-`$044E` | 10 | The header a write looks for |
   | `$044F` | 1 | Free |
   | `$0450`-`$0459` | 10 | The raw header of a read |
   | `$045A`-`$04FF` | 166 | Free |
   | `$0500`-`$07FF` | 768 | The three channels' buffers |

2. **Variables** lie in the zero page and nowhere else. Writing adds, for each channel, the directory's sector and
   the offset of its file's entry, the count of the file's sectors, the step its work is at and one byte that waits
   for a sector's write. It adds the disk's id, the id the BAM was read with and whether the ROM holds a BAM, a name
   of 16 characters for a search of the directory, and what a sector's write, a format and a command count with. A
   `.cerror` guards the end of the zero page's variables and of each buffer in the table.
3. **A sector's write.** A file's sector is encoded from its channel's buffer into the raw buffer, and the channel's
   buffer keeps its bytes. A sector of the directory or the BAM is changed where a read leaves it, in the raw
   buffer's first 256 bytes, and encoded there from its last group back, as ADR-1018 has it. The header a write
   looks for has 10 bytes of its own, because a write that finds no header looks for the sector as a read does, and
   that fills the raw header.
4. **A format** encodes a track's headers into the buffer at `$0700`, 210 bytes on a track of 21 sectors, and the
   data block that every sector gets into the raw buffer, where it also builds the BAM's sector and the directory's.
   So `N` frees every channel first, with an id and without.
5. **Reading the BAM.** An open that writes or appends, and each of `S`, `R`, `C` and `V`, reads track 18's sector 0
   before any other sector, as `N` without an id does. The read gives the id of the disk that is in, which ADR-1018
   keeps, and the 140 bytes, which the ROM copies to `$0260` and holds with that id. While a channel writes there is
   no such read: the bytes held stand, since they alone know that channel's sectors. Sectors are taken and freed in
   the bytes held, and `V` builds its 140 bytes in their place. The ROM holds them until no channel writes and no
   command runs, so the next change reads the disk that is in then.
6. **Writing the BAM** is a read of track 18's sector 0 into the raw buffer, the 140 bytes put over its `$04`-`$8F`,
   and that sector's write. The rest of it, the disk's name included, stays as the disk has it.
7. **Another disk.** A write of an open, a channel or one of those commands is made only while the id ADR-1018 keeps
   is the id held with the BAM. Otherwise it isn't made and is error 29, as a header with another id is.
8. **A channel that writes** has in its buffer the sector as the disk gets it: the next sector's track and sector in
   bytes 0 and 1, and up to 254 bytes of the file from byte 2 on. The sector the buffer is written to is taken in
   the BAM before the buffer gets its first byte.
9. **Three channels** can be open at once, each reading or writing, with a drive number in the name or without. A
   fourth is error 70. `C` takes a free channel's buffer for the copy while it runs, and is error 70 when none is
   free.
10. **Pending work** has its place in the zero page: `pending` for a command, the variable an open gets with
    [issue #186](https://github.com/NCodeGroup/c64-roms/issues/186), and each channel's step. None of it lies on the
    stack, which ATN's interrupt empties. What a step changes in RAM, a sector taken or freed, a count, a channel's
    variables, it changes with the work's place, with interrupts off, so a step that ATN drops has changed nothing.

## Options considered

- **Hold the whole of track 18's sector 0 in a channel's buffer while a file is written:** the BAM's write needs no
  read, and two channels are left. A program that reads two files and writes a third gets error 70, where the
  1541-II guide has three files open.
- **Read and write the BAM for each sector a file takes:** nothing is held. Each sector of a file costs a read and a
  write more, and the guide of 1982 says "the BAM isn't updated until the file is CLOSEd".
- **Leave the BAM in the raw buffer:** the next sector's read or write overwrites it.
- **Hold the BAM for as long as a disk is in:** nothing tells the ROM that a disk was changed, and a read at each
  change's start costs one sector's read.
- **Keep the header a write looks for in the raw header's 10 bytes,** as ADR-1018 allows: the look for the sector
  that ends a try without a header overwrites them, and every try would encode the header again.
- **A range of 210 bytes for a format's headers:** the longest free range is 166 bytes, and a longer one means
  moving the raw buffer, which every read and [the annex](../designs/own-roms/dos1541.md#the-directory-and-files)
  have at `$0300`. A format erases every file a channel reads.
- **Fewer channels for a name without a drive number,** as both guides warn:
  [ADR-1030](1030-an-open-tells-a-type-from-a-mode-by-its-letter-and-at-replaces.md) reads no drive number.

## Consequences

- The table's rows add up to 2048 bytes. 193 are free outside the zero page, and of the zero page's 170 free bytes
  writing takes what item 2 lists.
- [Issue #83](https://github.com/NCodeGroup/c64-roms/issues/83) builds the table's rows with `N`: the buffer of 59
  bytes, the guards, the BAM's bytes and the header's. The tests that hold a command's 41 characters change with it.
  [Issue #85](https://github.com/NCodeGroup/c64-roms/issues/85) builds the channels that write, and
  [issue #87](https://github.com/NCodeGroup/c64-roms/issues/87) `S`, `R`, `C` and `V`.
- Every change begins with a sector's read more, and the BAM's write with another.
- A disk changed while a channel writes gives the channel's next write error 29: by its header, or by the id that a
  read of the new disk's directory has left. A disk with the same id isn't told apart, and the channel's next sector
  goes onto it.
- While a channel writes, the BAM on the disk lacks its sectors, and a directory's listing counts them free.
- The stack keeps its 256 bytes, of which the ROM's deepest calls take 16.

## References

Each was read on 2026-12-27.

- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: the BAM and a close, pages
  9 and 10; the id, page 15; the drive number, page 20; error 70, page 55.
- *Commodore 1541-II Disk Drive User's Guide* (Commodore, 1986), <https://archive.org/details/1541-IIUsersGuide>:
  initializing, page 40; the files open at once, page 44; error 70, page 86.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: "BAM layout".
- The variables and `cmd_buf` in `roms/dos1541/dos1541.asm`, `hdr_raw`, `raw_buf` and `read_header` in
  `roms/dos1541/disk.asm`, `set_buf` in `roms/dos1541/files.asm` and `atn_irq` in `roms/dos1541/bus.asm`. The
  stack's 16 bytes are 12 of the calls from `main` down to those of `read_sector` and 4 of `atn_irq`; the lowest
  stack pointer in the tests of `tools/roms-dos-*.test.mjs` is `$EF`.
- [simulator.md](../designs/own-roms/simulator.md#drive): the drive's members.
- [Issue #197](https://github.com/NCodeGroup/c64-roms/issues/197).
