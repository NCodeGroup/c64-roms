# 1018. The drive encodes a sector before it writes it and reads every write back

- **Status:** Accepted (amended by 1046 and 1057)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- The drive's ROM reads a sector as [dos1541.md](../designs/own-roms/dos1541.md#reading-a-sector) says. In
  [phase 4](../designs/own-roms.md#rollout-and-phases) it writes one, and this record fixes how, so the stories that
  build the writing choose nothing.
- On the disk a sector is a sync mark, a header block of 10 bytes, a gap, a sync mark, a data block of 325 bytes and a
  gap. G64.TXT gives the sync mark as 40 one bits, five bytes `$FF`, of which a reader needs 10 bits; the gap after
  the header as 9 bytes `$55`, 8 on early drives; and the gap after the data block, the tail gap, as 4 to 19 bytes.
  Of the header gap it says the 1541 "simply waits it out to write out the sector data. When sector data is written,
  the SYNC mark is re-written as well", and it reports that drives whose header gaps are 8 and 9 bytes damage each
  other's disks when they write.
- A header block decodes to `$08`, a checksum, the sector, the track, two id bytes and `$0F $0F`, and a data block to
  `$07`, 256 bytes, their exclusive-or and `$00 $00` (G64.TXT). D64.TXT calls the header block "8-byte" where G64.TXT
  counts 10 bytes that decode to 8. G64.TXT's lines for the two id bytes are cut short, and the test machine's disks
  hold the second id byte before the first ([simulator.md](../designs/own-roms/simulator.md#drive)).
- The 1541 memory map gives the registers. `$1C01` is the "data byte last read from or to be next written onto disk".
  `$1C03` is `$00` to read and `$FF` to write. In `$1C0C`, bits 5 to 7 are `111` to read and `110` to write, and with
  bits 1 to 3 set the overflow flag is set "whenever a data byte has been successfully read from or written to disk".
  Bit 4 of `$1C00` reads 0 while the write-protect tab is covered.
- No source read says in which byte time the head writes a byte stored in `$1C01`, the one that ends at the next
  byte-ready or the one that begins there, nor what it writes in the byte during which writing is switched on or off.
- A byte passes the head every 26 to 32 cycles (simulator.md), so what the ROM does between two bytes takes under 26.
  A read checks a header only once the data block has passed, because the gap is too short to decode the header in
  (`read_sector` in `roms/dos1541/disk.asm`).
- The 1541 User's Guide gives error 25, `WRITE ERROR`, when "the controller detects a mismatch between the written
  data and the data in the DOS memory"; 26, `WRITE PROTECT ON`; 28, `WRITE ERROR`, when the next header's sync mark
  doesn't come "within a pre-determined time" after a block is written; and 29, `DISK ID MISMATCH`. D64.TXT says of
  25 that the drive "waits for the sector to come around again and verifies the whole 325-byte GCR block", and of 28
  that "this error never occurs"; the memory map says 28 "may not occur".
- The guide says the id is on every block so that "if you carelessly replace diskettes while writing data, the drive
  will know by checking the ID that something is wrong".
- No source says how often a write is tried again. The memory map gives 5 as the default number of retries on disk
  commands, and the ROM reads a sector up to 5 times.

## Decision

The ROM encodes a sector's whole data block before it writes it, writes it behind the sector's header, and reads every
write back. `write_sector` takes a track, a sector and 256 bytes:

1. **Encode.** `$07`, the 256 bytes, their exclusive-or and `$00 $00` become the block's 325 bytes. `$08`, the
   checksum, the sector, the track, the second and the first byte of the disk's id and `$0F $0F` become the 10 bytes
   of the wanted header. The disk's id is the id in the header of track 18, sector 0: the ROM keeps it each time it
   reads that sector, and a format sets it. When the ROM holds none, as after a reset, a write reads that sector
   first.
2. **Motor and head,** as steps 1 and 2 of a read.
3. **Find the header.** Up to 90 times: wait for a sync mark as a read does, with a read's errors 21 and 74, and
   compare the next 10 bytes with the wanted header as they arrive. The first byte that differs ends the look at that
   header.
4. **Write.** When all 10 match, bit 4 of `$1C00` reading 0 is error 26, and nothing is written. Otherwise 8 bytes of
   the gap pass, counted by byte-ready. Then `$FF` goes to `$1C01`, `$FF` to `$1C03` and `$CE` to `$1C0C`, all before
   the next byte is due: the head writes. At each byte-ready the next byte goes to `$1C01`: 5 bytes `$FF` in all, the
   block's 325, and one `$55`. At the byte-ready after that `$55`, `$EE` goes to `$1C0C` and `$00` to `$1C03`: the
   head reads.
5. **Read back.** Step 3 again, then a wait for the sync mark, and the next 325 bytes are compared with the encoded
   block as they arrive. When all match, the sector is written.
6. **Tries.** Steps 3 to 5 are a try. A read-back in which a byte differs or the sync mark doesn't come ends it, and
   the next try begins at step 3. After 5 tries the error is 25, `WRITE ERROR`.
7. **No header.** When 90 headers pass before a write without the wanted one, the ROM looks for the sector as step 3
   of a read does, and that step's error stands: 20, 21, 27 or 74. When that step finds the sector's header with
   another id than the disk's, the error is 29, `DISK ID MISMATCH`. When it finds it with the disk's id, the try
   ends: the head stood on another track, which that step corrects. In a read-back, 90 headers without the wanted
   one count as a byte that differs.

The CPU's interrupts are off from the first byte of each header that step 3 compares until a byte differs, and for a
header that matches until the head reads again: 349 byte times, 9,074 to 11,168 cycles. They are on through the rest
of steps 2, 3 and 5.

The 8 bytes of step 4 make the write right for either byte time the head may take a stored byte in. The sync mark
begins where a gap of 9 bytes ends or one byte before, so it covers the mark that was there, and the switch to
writing falls in the gap, which nothing reads. The `$55` after the block does the same at the end: the block's last
byte is whole before the head reads, and the tail gap takes the byte, or the part of one, that follows.

A write needs 325 bytes of RAM for the encoded block, 10 for the wanted header and 2 for the disk's id: 337 bytes,
beside the 256 it is given and a read's counters. The read-back needs none, since it compares each byte as it
arrives. A read's raw buffer and raw header are 325 and 10 bytes, and no read runs during a write, so they can serve.
The 256 bytes may lie in the first 256 of the 325, as a sector read there does. Step 1 then encodes from the last
group of 4 bytes back to the first, each group with interrupts off and its 4 bytes read before its 5 are written,
and keeps the checksum and the count of groups left, so an encoding that ATN drops goes on at its group. Such a write
leaves the bytes encoded, and decoding gives them back. Where each of these lies is for
[issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).

## Options considered

- **Encode while writing:** 5 bytes from every 4 inside 130 cycles, by tables, in the loop that also stores a byte
  every 26. It saves no RAM, since a read holds the 325-byte raw buffer anyway, and a read-back would encode again or
  decode as it reads.
- **Read back only a format's writes, or none:** it saves a turn of the disk for each sector, 200,000 cycles. The
  guide and D64.TXT describe the read-back, and it is what shows a drive, or an emulator's model of one, that takes
  the ROM's writes otherwise than the test machine does: error 25 at once, where no read-back leaves a damaged file.
- **Compare the 256 decoded bytes:** it needs a second buffer and a decode for each try, and D64.TXT has the whole 325
  bytes compared.
- **Find the header as a read does,** by the sector's two nybbles, and check it once the data block has passed: a
  write would start behind a header nothing has checked, on whatever track the head stands. Checking first and
  writing a turn later costs a turn for each sector, and still needs the 10 bytes to know the header again.
- **Let all 9 bytes of the gap pass:** on a drive that takes a stored byte one byte time later, the sync mark would
  begin a byte late and leave a byte of the mark that was there before the place where writing is switched on.
- **Look for the next header's sync mark after the block,** the guide's error 28: the guide gives no time for it, and
  the other two sources say the error doesn't occur.
- **Give a write no id to check:** a disk put in while a file is written would take the file's next sector, which is
  what the guide says the id prevents.

## Consequences

- A write takes the turn of its read-back longer than a read: about 300,000 cycles for a sector on the track the head
  is on, an estimate from half a turn to the header and one turn to the read-back.
- ATN waits up to 11,168 cycles while a block is written. What ATN interrupts, and what becomes of a write it
  interrupts, is a record of its own.
- With no disk, or with a disk that has no sync marks, a write ends in error 74 as a read does, whatever bit 4 of
  `$1C00` reads then: the bit is looked at once a header has matched. A protected disk therefore turns and is searched
  before it gives error 26.
- Errors 25 and 29 are to join [the status's messages](../designs/own-roms/dos1541.md#the-command-channel), as
  `WRITE ERROR` and `DISK ID MISMATCH`, with the code that gives them. A write gives no 24 and no 28. A read compares
  the id with nothing, so only a write gives 29, and reading track 18, sector 0, as the `I` command does, takes the id
  of the disk that is in.
- A header matches only when all its 10 bytes do, the id and the two `$0F` included. A disk whose headers hold other
  bytes there reads, and a write to it ends in error 29 or 25.
- The sync mark and the header gap are the published counts, 5 and 9 bytes, taken exactly, as
  [ADR-1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) has a counted figure taken. A write
  leaves at least 8 of a header gap's bytes as they are.
- A block written in a drive that turns faster than the one that formatted the disk ends later on the track. 8 of a
  tail gap's 9 bytes are spare, so the block stays clear of the next sync mark up to a difference of 2%.
- The byte time in which the head takes a stored byte is for the test machine's writing to model from its sources
  ([issue #81](https://github.com/NCodeGroup/c64-roms/issues/81)). The write here is right for both.

## References

Each was read on 2026-12-22.

- Peter Schepers (editor), "G64 (raw GCR binary representation of a 1541 diskette)", revision 1.9, 19 February 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/G64.TXT>: the SYNC mark, the standard low-level pattern, the header gap
  and the tail gap.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: the error codes.
- "Commodore 1541 drive memory map", <https://sta.c64.org/cbm1541mem.html>: `$0000`'s status values, `$006A`,
  `$1C00`, `$1C01`, `$1C03` and `$1C0C`.
- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: NEW, page 15, and Appendix B,
  pages 52 to 56.
- `read_sector` in `roms/dos1541/disk.asm`.
- [Issue #79](https://github.com/NCodeGroup/c64-roms/issues/79).
