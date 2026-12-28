# 1019. A format writes each track in one pass with gaps of 9 bytes and reads it back

- **Status:** Accepted (amended by 1039)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- The 1541 User's Guide says of NEW that it "erases the entire diskette, it puts timing and block markers on the
  diskette and creates the directory and BAM", that without an id it serves "to clear out the directory of an
  already-formatted diskette", and that the id is "placed not only on the directory but on every block throughout the
  diskette". A blank diskette has 683 blocks, of which 664 are free.
- [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md) writes a sector behind
  its header. A blank disk has no headers, so a format writes whole tracks.
- The sources give two sets of track lengths. G64.TXT works out 7692 bytes for tracks 1 to 17 from 300 turns a minute
  at the fastest bit rate, and takes 7692, 7142, 6666 and 6250 bytes as "the standard"; it measured about 7720, 7165,
  6690 and 6270 on a disk a 1541 formatted. Its and D64.TXT's speed-zone tables give 7820, 7170, 6300 and 6020 bytes
  with no derivation.
- At 300 turns a minute a turn takes 200,000 cycles of the drive's 1 MHz clock
  ([ADR-1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md)), and a byte passes the head every 26, 28, 30
  and 32 cycles on the four groups of tracks ([simulator.md](../designs/own-roms/simulator.md#drive)).
- G64.TXT allows for a disk that turns 3% slow, which holds 7928 bytes on a track. It says the stock format "is
  supposed to determine how big a track is and divide up the extra unused space into each tail gap", gives no method,
  and saw tail gaps of 8 to 19 bytes. The test machine's disks have tail gaps of 9 bytes: a sector is 363 bytes.
- D64.TXT gives the BAM's bytes and the directory's first sector. No source read says what the 256 bytes of a sector
  hold after a format.
- Bit 4 of `$1C00` reads 0 while the write-protect tab is covered (the 1541 memory map). No source read says what it
  reads with no disk in the drive.

## Decision

1. **Track lengths.** The project takes 7692, 7142, 6666 and 6250 bytes for tracks 1 to 17, 18 to 24, 25 to 30 and 31
   to 35: 200,000 cycles over 26, 28, 30 and 32. It takes the other set for nothing.
2. **Gaps.** A format writes a sync mark of 5 bytes `$FF`, a header gap of 9 bytes `$55` and a tail gap of 9 bytes
   `$55` on every track. A sector is 363 bytes, and the 21, 19, 18 and 17 sectors of a track are 7623, 6897, 6534 and
   6171.
3. **A track** is one write, with the CPU's interrupts off from its first byte to its last, each byte stored at
   byte-ready and the head switched as in ADR-1018's step 4: 512 bytes `$55`, then for each sector from 0 up the sync
   mark, the header, the header gap, the sync mark, the data block and the tail gap. That is 8135, 7409, 7046 and
   6683 bytes, 207,452 to 213,856 cycles: more than a turn on any disk up to 3.7% slow. So the write covers the whole
   track, its end overwrites the start of the 512 bytes, and what is left of them lies between the last sector and
   sector 0.
4. **Before a track's write** the ROM encodes the track's headers, 10 bytes for each sector, and once for the disk
   the data block of 256 bytes `$00`, which every sector of the disk gets.
5. **The read-back** follows the write, with interrupts on. The ROM takes the next sync marks in turn: after one the
   10 bytes of sector 0's header, after the next the 325 bytes of the data block, and so on to the track's last
   sector, each byte compared as it arrives. When the first sync mark doesn't come within 200 ms, the error is 74 and
   the format ends. A byte that differs, or a later sync mark that doesn't come, ends the try, and the track is
   written again. After 5 tries the error is 25, with the track and the sector.
6. **The disk.** With the motor on as for a read, bit 4 of `$1C00` reading 0 is error 26, and nothing is written.
   The head steps out 90 half tracks, whatever the ROM knows of its place, since nothing on a blank disk says where
   it is. Then tracks 1 to 35 in turn, each at its bit rate. The id the command gives becomes the disk's id.
7. **The BAM and the directory** follow track 35, each written by ADR-1018's `write_sector`. Track 18, sector 0:
   `$12 $01 $41 $00`; four bytes for each track from offset 4, the count of free sectors and three bytes with a 1
   bit for each free sector, sector 0 in bit 0 of the first, and 0 bits for sectors the track doesn't have; the name
   at `$90`-`$9F`, padded with `$A0`; `$A0 $A0`; the id at `$A2`-`$A3`; `$A0`; `$32 $41`; `$A0` at `$A7`-`$AA`; `$00`
   to the end. Track 18's entry is `$11 $FC $FF $07`, its sectors 0 and 1 taken. Track 18, sector 1: `$00 $FF`, then
   `$00` to the end. That leaves 664 sectors free outside track 18.
8. **A format without an id** reads track 18, sector 0, for the disk's id, and writes only those two sectors.

A format needs 210 bytes of RAM for a track's encoded headers, beside what a sector's write needs. Where they lie,
and the command's form, are for [issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).

## Options considered

- **The track lengths 7820, 7170, 6300 and 6020:** the first two are more bytes than pass in a turn at 26 and 28
  cycles each, the last two fewer than pass at 30 and 32, and neither source says where they come from.
- **Measure each track and share out its spare bytes among the tail gaps,** as G64.TXT says the stock format is
  supposed to: no source gives the method, it takes at least one more turn for each track, and it measures across the
  moment the head is switched between writing and reading, which no source describes. With 9 bytes the spare bytes,
  69, 245, 132 and 79 on a disk at 300 turns a minute, lie before sector 0.
- **A tail gap of 8 bytes on tracks 1 to 17,** for 90 spare bytes there: the disks the test machine builds from an
  image have 9, and a disk formatted here is laid out as they are.
- **A sync mark, a header and a data block at a time,** each with its own switch to writing: a format would rely on
  the switch's exact byte at every block, which ADR-1018 avoids relying on, and old marks could stay between the
  blocks.
- **Leave out the read-back:** a format is where a disk's bad places and a drive that turns too fast are found, and
  D64.TXT and the memory map both give a format an error of its own for it.
- **Fill the sectors with another byte:** no source asks for one, and zeros read as an empty directory sector does.

## Consequences

- A disk that turns more than about 0.9% fast holds fewer than 7623 bytes on tracks 1 to 17: the last sector's end
  runs into sector 0, the read-back finds it, and the format ends in error 25 on track 1. The limits of the other
  tracks are about 3.4%, 1.9% and 1.2%. A format that measures the track is the way to widen them.
- A disk more than 3.7% slow keeps, on tracks 18 to 24, a stretch of what was there before the format.
- ATN waits up to 213,856 cycles while a track is written. A format takes about half a second for a track, an
  estimate from the write, the read-back and the step.
- A format's read-back gives 25, the guide's error for written data that differs. It gives no 24: the guide has 24
  as a read's byte-decoding error, D64.TXT as a format's write verify, and the memory map as an error "only during
  disk format" under one status value and one that "may not occur" under another.
- With no disk in the drive a format ends in error 26 where bit 4 of `$1C00` reads 0 then, as on the test machine,
  and otherwise in 74 after track 1's write.
- The lengths 5, 9 and 9 are counted figures in the sense of
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md), and the cycles are the drive's own,
  which the test machine runs at the C64's clock (ADR-1009).
- The test machine's writing ([issue #81](https://github.com/NCodeGroup/c64-roms/issues/81)) is to take a write that
  is longer than the track and go on over its start. A disk it builds from an image has tracks of 7623, 6897, 6534 and
  6171 bytes, the shortest a format here fits.

## References

Each was read on 2026-12-22.

- Peter Schepers (editor), "G64 (raw GCR binary representation of a 1541 diskette)", revision 1.9, 19 February 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/G64.TXT>: the maximum track size, the track sizes measured, the
  speed-zone table and the tail gap.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: the speed-zone table, the BAM's layout, the directory's first
  sector and the error codes.
- "Commodore 1541 drive memory map", <https://sta.c64.org/cbm1541mem.html>: `$0000`'s status values and `$1C00`.
- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: NEW, page 15; the blocks of a
  blank diskette, page 28; Appendix B, pages 52 to 56.
- `diskFromD64` in `tools/c64sim/gcr.mjs`.
- [Issue #79](https://github.com/NCodeGroup/c64-roms/issues/79).
