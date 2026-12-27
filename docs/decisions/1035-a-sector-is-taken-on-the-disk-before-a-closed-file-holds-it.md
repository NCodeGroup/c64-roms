# 1035. A sector is taken on the disk before a closed file holds it

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1029

## Context

- A change of the disk takes several sectors' writes, and
  [ADR-1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md) has a step's error, a
  reset or a disk taken out leave it unfinished after any of them. That record,
  [ADR-1020](1020-a-files-next-sector-is-10-further-on-its-track-and-the-directorys-3.md),
  [ADR-1029](1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md) and
  [ADR-1030](1030-an-open-tells-a-type-from-a-mode-by-its-letter-and-at-replaces.md) leave to this one the order of
  a change's writes, the place where error 72 shows and what a replace writes.
- [ADR-1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md) holds the BAM's
  entries in RAM while a channel writes: sectors are taken and freed there, and the BAM on the disk changes only
  when it is written.
- The 1541 User's Guide of 1982 says "The directory is automatically updated every time a program is SAVEd or a file
  is OPENed for writing. BEWARE: the BAM isn't updated until the file is CLOSEd". The 1541-II guide of 1986 says
  data is "only written out" to the diskette "when the buffer fills", and that a close "will write the rest of the
  data buffer out", "update the BAM, and complete the file's entry in the directory".
- An entry whose type has bit 7 clear is a file never closed. An open that reads one is error 60, a scratch passes
  over it, and a validate erases it and builds the BAM from the directory's chain and the chains of closed files
  alone (ADR-1029, ADR-1030). The 1541-II guide has a disk validated whenever its blocks used and free "don't add
  up", or a file on it was never closed.
- Of a replace the guide of 1982 says the drive "marks that entry as deleted, and it next creates a new entry with
  the same name. Finally, the program is stored normally". The 1541-II guide says "the new version is saved
  completely, then the old version is scratched, and its directory entry altered to point to the new version", so
  that "Nothing happens to the old copy until after the new copy is saved properly", and it asks for room "to hold a
  second complete copy". Both guides' tables give an entry two bytes for the track and sector of a replacement,
  which D64.TXT calls unused, and D64.TXT has bit 5 of the type "Used only during SAVE-@ replacement".
- The guide of 1982 says of error 72: "DISK FULL is sent when two blocks are available on the 1541 to allow the
  current file to be closed". The 1541-II guide says the same.
- The guide of 1982 says `I` "returns the disk drive to the same state as when powered up", and where it has `I`
  restore the BAM in memory, that "Some active files may be terminated". The 1541-II guide says to close every file
  before it. Of channel 15 the first says "If you close the error channel while other files are OPEN, the disk drive
  will CLOSE them for you", and the second that closing it "automatically closes all other disk files".
- No guide read gives the order of a scratch's, a copy's, a validate's or a format's writes, says what an append
  writes and when, what becomes of a file that is written when the disk fills, or what `N`, `V` and a reset do to
  one.

## Decision

The ROM orders every change so that, after any of its sectors, the BAM on the disk calls no sector free that the
directory's chain or a closed file's chain holds. What an unfinished change leaves is an entry that isn't closed, or
sectors that are taken and hold no file, and a validate removes both.

1. **The rule.** A sector is taken in the BAM on the disk before a closed entry or the directory's chain leads to
   it, and freed there only once neither does. So a change writes the BAM before the write that closes or repoints
   an entry, and after the write that erases one.
2. **An open that writes,** once ADR-1030's checks are made, takes the first free entry in the order of the
   directory's chain, or with none a sector more for the directory by item 4 of ADR-1020, and the file's first
   sector by its item 2. When either isn't to be had, the open is error 72 and writes nothing. It writes the entry's
   sector: the type with bit 7 clear, the first sector, the name padded with `$A0`, and `$00` in the entry's other
   bytes. For a sector more it writes the BAM first, then the new sector, which holds `$00 $FF`, the entry and `$00`
   elsewhere, and then the chain's last sector with its link.
3. **A byte** sent to the channel goes into its buffer. A byte that comes when the buffer holds 254 is taken off the
   bus and waits: the ROM takes the next sector by item 3 of ADR-1020, puts its track and sector into the buffer's
   bytes 0 and 1, writes the buffer to its own sector, and begins the next buffer with the byte that waited. This is
   pending work by ADR-1021, whole before the next byte. When no sector is free, the byte isn't kept and gives error
   72, and the channel stays open with its buffer full.
4. **The close** of a channel that writes puts `$00` and the offset of the buffer's last byte into bytes 0 and 1,
   `$01` when it holds none, and writes the buffer. Then it writes the BAM, and then the entry's sector, with bit 7
   set in the type and the count of the file's sectors.
5. **A replace** opens as item 2 says, with an entry of its own, and leaves the file it replaces as it is. Its close
   writes the last sector and the BAM as item 4 says, then looks through the directory for the first entry that is
   closed, isn't locked and has the name. That entry gets the type of the file written, with bit 7 set, its first
   sector and its count, and `$00` at its offsets 21 to 23, and the channel's own entry gets the type `$00`: in one
   write when one sector holds both, and otherwise the found entry's sector first. Then the close frees the sectors
   the found entry had, as `S` frees a file's, and writes the BAM again. With no such entry it closes as item 4
   says. Until its close the replace's own entry, which isn't closed, is an entry of the name for ADR-1030's error
   63, for a second replace too.
6. **An append** reads the file's chain to its last sector, counting its sectors, and has that sector in the
   channel's buffer. It writes the entry's sector with bit 7 clear. Then the channel writes as items 3 and 4 say:
   the bytes sent follow the buffer's last byte, and the buffer is written to the sector it was read from.
7. **`S`** takes the files in the directory's order. For each it writes the entry's sector with the type `$00`, and
   only then reads the file's chain and frees its sectors. After the last file it writes the BAM, once. A scratch
   that erases no file writes nothing.
8. **`R`** writes the entry's sector, and nothing else.
9. **`C`** makes the copy as an open that writes makes a file, fills it as bytes sent fill one, and closes it, by
   items 2 to 4, in the buffer ADR-1034 gives it. It reads each sector of a source into the raw buffer, and again
   once a write of the copy's has overwritten it there. When no sector is free it ends in error 72, and the copy
   stays an entry that isn't closed.
10. **`V`** writes, after all its reads, each sector of the directory in which it erases an entry, in the chain's
    order, and then the BAM.
11. **`N`** writes the directory's first sector and then the BAM, with an id and without, so a disk cleared without
    an id never lists a file whose sectors its BAM calls free. ADR-1019 says what the two hold, and not their order.
12. **Ended without a close.** `I` and `N` free every channel, and `V` each channel that writes, as the first thing
    they do once their form is checked. A reset frees them all, and an error of a sector's read or write in a
    channel's work frees that channel. Nothing is written for a channel freed so: its file stays an entry that isn't
    closed, and the bytes in its buffer are lost. While another channel writes, the sectors of that file stay taken
    in the BAM the ROM holds.
13. **Closing channel 15** closes every open channel, in the order of their numbers, each as its own close does: one
    that writes by item 4 or 5. An open for a channel that writes closes it the same way first.
14. **The status.** A sector's write and a close that succeed leave the status as it is, so the error 72 of a byte
    still shows after the close.
15. **What this changes of ADR-1029.** `I` keeps its form, and frees every channel by item 12. Of item 6 of that
    record, a command makes every check, and reads what its checks need, before its first write: `S` reads each
    file's chain after it has erased that file's entry, by item 7, and `C` reads its sources as it copies, by
    item 9.

## Options considered

- **Close an entry before the BAM is written:** a reset between the two leaves a closed file on sectors the BAM
  calls free, and the next file written takes them.
- **Write the entry only at the close:** no change would leave an entry that isn't closed. The guide has the
  directory change at the open; a full directory would show at the close, after every byte was taken; and nothing on
  the disk would keep a second open or a rename off the name.
- **Take the next sector as soon as a buffer is full:** a file of 254 bytes would end in a sector that holds none,
  and its reader would have no byte to send EOI with.
- **Error 72 while two blocks are free,** as the guides have it: a close takes no sector here, since a buffer's
  sector is taken before its first byte, so the two would never be used.
- **Close the file, or free the channel, when the disk fills:** the guides leave the close to the program, and a
  file that ends where the disk did is its to keep or to scratch.
- **Replace as the guide of 1982 has it,** the old entry erased first: a reset during the save leaves neither file,
  the old one erased and the new one not closed.
- **Note a replace in the old entry,** with the two bytes and bit 5, and give the file written no entry: the close
  would trust that the entry noted at the open is still that file's. After a scratch of it and an open that takes
  the free entry, the close would repoint another file. An entry of its own keeps the name on the disk, and the
  close finds the old file by it.
- **Close a replace's own entry and erase the old one:** between the two writes the directory holds two closed files
  of one name, and no validate removes either.
- **Leave a file closed while it is appended to:** each sector the append adds would hang on a closed file's chain
  while the BAM on the disk calls it free, and a scratch could erase the file under the channel.
- **Free a file's sectors before its entry is erased,** so that a scratch reads a chain before its first write: a
  read that fails in the chain would leave free, in the BAM the ROM holds for a channel that writes, sectors of a
  file that is still closed.
- **Have `I` close the files that are written:** `I` is the guides' cure for a BAM in memory that can't be trusted,
  and a close would write that BAM.
- **Refuse `V` while a channel writes:** no guide has an error for it, and that channel's entry is one of those `V`
  erases.

## Consequences

- After a reset, an error or a disk taken out, a file that was written is an entry that isn't closed. Its sectors
  are free in the BAM on the disk, unless a close or a command wrote the BAM while they were taken; a validate frees
  those.
- An append that isn't closed leaves the whole file an entry that isn't closed, with the bytes it had before, and a
  validate erases it.
- A replace needs a free entry and room for both files, as the 1541-II guide says, and is error 72 without them. A
  close that ends after the first of its two writes to the directory leaves the name with the file written, and
  beside it an entry of the same name that isn't closed, until a validate: an open that finds that one first is
  error 60.
- A replace that ends before its close leaves such an entry too. Another replace of the name is then error 63, and
  when that entry stands before the old file's in the directory, a read of the name is error 60, as it is while the
  replace runs. The old file is whole on the disk, and a validate removes the entry that isn't closed.
- While a channel writes a file or appends to one, its entry isn't closed, so ADR-1029 passes over it in a scratch
  and gives a rename or a copy of it error 60.
- `SAVE` to a disk that fills sends on: each byte gives error 72 and is dropped, and the close leaves a shorter
  program. The 1541-II guide says so of a replace: "only as much of the new version will be saved".
- A disk's free blocks go down to 0, where the guides' drive stops at 2.
- A scratch writes one sector of the directory for each file it erases, and a replace writes the BAM twice. A
  scratch that fails in a file's chain has erased that file and leaves the rest of its sectors taken.
- `I` frees the channels that read, and a close of channel 15 closes them, where the ROM leaves both open
  ([dos1541.md](../designs/own-roms/dos1541.md#the-pending-command)). The annex and the tests change with the code:
  `N` in [issue #83](https://github.com/NCodeGroup/c64-roms/issues/83); the open, the bytes, the close, `I` and
  channel 15 in [issue #85](https://github.com/NCodeGroup/c64-roms/issues/85); the replace, the append, `S`, `R`,
  `C` and `V` in [issue #87](https://github.com/NCodeGroup/c64-roms/issues/87).

## References

Each was read on 2026-12-27.

- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: the directory and the BAM,
  pages 9 and 10; the save with replace, page 12; INITIALIZE, page 17; CLOSE, page 19; table 5.3, page 26; errors 71
  and 72, page 55.
- *Commodore 1541-II Disk Drive User's Guide* (Commodore, 1986), <https://archive.org/details/1541-IIUsersGuide>:
  the command channel, page 28; the save with replace, page 30; Validate, pages 38 and 39; initializing, page 40;
  closing a file, page 48; error 72, page 86; an entry's bytes, page 91.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: "Directory".
- [dos1541.md](../designs/own-roms/dos1541.md#channels): "Channels", "The command channel" and "The pending
  command".
- [Issue #197](https://github.com/NCodeGroup/c64-roms/issues/197).
