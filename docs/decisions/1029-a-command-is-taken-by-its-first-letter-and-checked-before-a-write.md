# 1029. A command is taken by its first letter and checked before a write

- **Status:** Accepted (amended by 1035 and 1049)
- **Date:** 2026-12-27
- **Deciders:** The maintainers

## Context

- The drive's ROM answers the commands `N`, `S`, `R`, `C` and `V` with error 26
  ([dos1541.md](../designs/own-roms/dos1541.md#the-command-channel)). In
  [phase 4](../designs/own-roms.md#rollout-and-phases) it runs them, and this record fixes the forms it takes,
  what each does where the guides say nothing, and the error of each failure, so the stories that build them
  choose nothing.
- The 1541 User's Guide of 1982 gives each command as a word and as its first letter, with a colon before the
  names: `"NEW:name,id"` and `"N:name,id"`, `"SCRATCH:name"` and `"S:name"`, `"RENAME:newname=oldname"`, and
  `"COPY:newfile= oldfile"` with up to four old files. Its programs put a drive number before the colon, as in
  `"N0:TEST DISK,00"` and `"S0:TEST FILE"`. The 1541-II guide of 1986, for the same DOS 2.6, prints every form
  with the drive number: `"N0:diskette name,id"`, `"S0:file name"`, `"R0:new name = old name"`,
  `"C0:new file=0:old file"`, `"V0"`.
- Both guides print spaces beside the `=`, and the first one after the commas of a copy, in strings whose names
  hold spaces of their own, such as `"TEST DISK"`.
- Both give error 32 for a command "longer than 58 characters". The ROM keeps 41. The 1571's guide, for DOS 3.0,
  limits a command to 41 characters on two pages and gives the 58 on another.
- The first guide gives error 30 for "an illegal number of file names, or patterns are illegally used", with two
  names left of a copy's `=` as its example; 31 for a command the drive doesn't know, which "must start in the
  first position"; and 34 when "the file name was left out", typically because "a colon (:) has been left out".
  The second says the same of each.
- After a scratch "the number usually reserved for the track number" holds the count of files, under number 01.
  The 1541-II guide prints the line, `01,FILES SCRATCHED,04,00`. It says that a locked file "cannot be erased
  with the Scratch command", and "never scratch a splat file", a file never closed, because "there is no valid
  chain of sector links" to follow. Of validate it says that it allocates "only those sectors still being used
  by valid, properly-closed files", that "all improperly-closed files are automatically Scratched", and that it
  "may be used on relative files without difficulty".
- A rename to a name in use gives `FILE EXISTS` in the 1571's guide; the 1541's guides give 63 only for the
  name "of the file being created". The first guide says a rename "will not work on any files that are
  currently OPEN", the second to "be sure the file you are renaming has been properly closed", and that files
  "must be closed before they are copied". Neither names the error. Error 60, `WRITE FILE OPEN`, is the one for
  "a write file that has not been closed".
- The 1541-II guide lets a pattern stand for "the source file in the Copy and Rename commands", and says a
  copy's files "are linked in the order in which they appear in the command".
- No guide read says whether a scratch takes several names, what a final carriage return does, which of two
  failing checks comes first, or what the status's track and sector hold for an error on no sector.
- In a directory entry bit 7 of the type is set once the file is closed and bit 6 while it is locked, a type of
  `$00` is an entry that is free, and a relative file's entry names its first side sector beside its first data
  sector (D64.TXT; table 5.3 of the first guide).
- [ADR-1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) fixes what a format writes, with
  an id and without one;
  [ADR-1020](1020-a-files-next-sector-is-10-further-on-its-track-and-the-directorys-3.md) how a sector is taken
  and freed; and by
  [ADR-1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md) a command that
  changes the disk is pending work, made of steps.

## Decision

The ROM takes a command by its first letter, reads its names behind a colon, and makes every check before it
writes.

1. **A command** is the bytes sent to channel 15, or the name sent when opening it. One `$0D` at its end is no
   part of it, since BASIC's `PRINT#` ends what it sends with one. A command of no characters does nothing, and
   one of more than 58 is error 32.
2. **The letter.** The first character is the command: `N`, `S`, `R`, `C` or `V`, beside `I` and `U`, which stay
   as they are. Any other is error 31. For `N`, `S`, `R` and `C` the ROM doesn't read what stands between the
   letter and the first colon: it is the rest of the word and a drive number, and the 1541 has one drive. So
   `S:`, `S0:`, `SCRATCH:` and `SCRATCH0:` are one command, and without a colon each of the four is error 34.
   `V` takes no name, and what follows the letter isn't read.
3. **Names** follow the colon, apart at each comma. In `R` and `C` the first `=` stands between the name a file
   gets, on its left, and the names of files on the disk, on its right. Spaces at a name's start and end are no
   part of it. A name that holds a colon is what follows its first colon, so `C0:BACKUP=0:ORIGINAL` names two
   files.
4. **A name a file gets,** and a disk's name, holds 1 to 16 characters, and a file's no `*` and no `?`. A name
   of a file on the disk is a pattern, matched as [an open](../designs/own-roms/dos1541.md#channels) matches
   one. `R` and `C` take the first entry it matches, and `S` every one.
5. **A command's form.** Error 34: `N`, `S`, `R` or `C` has no colon, or a name it needs has no characters.
   Error 30: `R` or `C` has no `=`, or a comma left of it; `R` has more than one name right of it, or `C` more
   than four; a name a file gets, or a disk's, is longer than 16 characters; a name a file gets holds `*` or
   `?`; `N`'s id is one character.
6. **Checks first.** A command reads what it needs and makes all its checks before its first write, so one that
   ends in a check's error leaves the disk as it was. An error of a sector's read or write ends a command as
   ADR-1021 has it end pending work.
7. **`N`.** `N:name,id` formats the disk and `N:name` clears a formatted one, as ADR-1019 has each write. The id
   is the two characters that follow the first comma, whatever they are, and what follows them isn't read. No
   comma, or nothing after it, is the form without an id.
8. **`S`** erases every file whose name one of its patterns matches, of any type, but for a locked file and a
   file that isn't closed, which it passes over. It sets the entry's type to `$00` and frees each sector of the
   file's chain, and of a relative file's chain of side sectors, as ADR-1020 frees one. A chain ends at a link
   whose track is 0, or at a sector that is free already. The status is 01, with the count of files erased where
   an error's track stands: 0 when none matched.
9. **`R`.** In order: an entry that isn't free has the name left of the `=`, error 63; no entry matches the
   name right of it, error 62; that entry isn't closed, error 60. Then the 16 bytes of the entry's name change,
   padded with `$A0`, and nothing else of it. A locked file is renamed.
10. **`C`.** In order: an entry that isn't free has the name left of the `=`, error 63; then for each name right
    of it, in the command's order: no entry matches it, error 62; that entry isn't closed, error 60; that entry
    is a relative file or of type `DEL`, error 64. The copy holds the bytes of those files, each whole, in that
    order. It has the first one's type, is closed and isn't locked.
11. **`V`** builds the 140 bytes of the BAM's entries from the directory. Taken are track 18's sector 0, the
    sectors of the directory's chain, and each sector of the chain of every closed file, with a relative file's
    chain of side sectors. All others are free. A chain ends at a link whose track is 0, or at a sector the
    command has taken already. An entry that is neither closed nor free gets the type `$00`, and its sectors
    aren't followed. `V` reads every chain before its first write.
12. **The messages** the commands add to
    [the status's](../designs/own-roms/dos1541.md#the-command-channel), each begun with a space as the others
    are: `FILES SCRATCHED` for 01, `WRITE FILE OPEN` for 60, `FILE EXISTS` for 63 and `DISK FULL` for 72.
    Numbers 30 to 34 share `SYNTAX ERROR`.
13. **The status's fields.** An error that a sector's read or write gives holds that sector's track and sector.
    Number 01 holds the count and `00`, the count in two digits, and in three from 100 on. Every other number
    holds `00,00`.

## Options considered

- **Check the whole word and the drive number:** it refuses only what no guide prints, and a drive number other
  than 0 has no error of its own on a drive with one disk.
- **Take a command's names as sent, spaces included:** `"C:newfile= oldfile"` and `"R0:new name = old name"`,
  typed as the guides print them, would name files no disk holds. A file whose name begins or ends with a space
  is still reached by a pattern with `?` there.
- **Keep 41 characters:** both guides for this DOS give 58, and a copy that joins four files passes 41 with
  names of 8 characters.
- **One name for a scratch:** an open ends a name at a comma, so `S:A,B` has no other reading, and error 30 for
  it would refuse what one loop takes.
- **Erase a locked file, or one never closed:** the 1541-II guide says the first can't be erased, and that the
  second's sectors may belong to other files. Validate removes the second.
- **Error 62 for a scratch that matches nothing:** the guides give a scratch's answer under number 01, and a
  count of 0 says it.
- **Two digits for every count:** a directory holds 144 entries, so `S:*` can erase more than 99 files.
- **Cut a name of more than 16 characters short:** the file would get another name than the one sent.
- **Follow only the data chain of a relative file:** a scratch would leave its side sectors taken, and a
  validate would free them under a file that still uses them.
- **Write as validate goes:** a read's error halfway would leave a BAM that calls used sectors free.
- **Give error 39:** the first guide calls it "Command file not found" on one page and an invalid command on
  another, and 31 names an invalid command already.

## Consequences

- [Issue #83](https://github.com/NCodeGroup/c64-roms/issues/83) builds `N`, and
  [issue #87](https://github.com/NCodeGroup/c64-roms/issues/87) `S`, `R`, `C` and `V`. The table of
  [the command channel](../designs/own-roms/dos1541.md#the-command-channel) and the tests that hold error 26
  and 31 for these commands are to change with that code. Sent alone, `N`, `S`, `R` and `C` are error 34 where
  the ROM gives 31, and `V` runs.
- The command's buffer is to hold 58 characters and tell a 59th from the `$0D` it may end with. Its place is for
  [issue #197](https://github.com/NCodeGroup/c64-roms/issues/197), with the BAM's 140 bytes that `V` builds
  before it writes.
- The longest message stays `FILE TYPE MISMATCH`, 19 characters with its space, so a status is 29 characters
  with its `$0D`, and the 31 of the status's buffer hold every one.
- A command's first write gives error 26 on a protected disk, by
  [ADR-1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md), which has a
  write look at the tab once it has found its header. So a command that writes nothing, such as a scratch that
  matches no file, ends without it.
- A write that finds the disk or the directory full gives error 72. Where in a change that shows, and what the
  change leaves on the disk, is for issue #197, with the order of every command's writes.
- The ROM keeps no note of which entry a channel reads. A scratch frees the sectors of a file that a channel
  reads, and the channel goes on reading them until another write takes them.
- A validate frees blocks that only a `B-A` command took, as both guides warn.
- A file whose name begins or ends with a space isn't named by a command without a pattern.

## References

Each was read on 2026-12-27.

- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: the disk commands,
  pages 15 to 18; table 5.3, page 26; the program of page 62; Appendix B, pages 52 to 55.
- *Commodore 1541-II Disk Drive User's Guide* (Commodore, 1986), <https://archive.org/details/1541-IIUsersGuide>:
  formatting, pages 15 to 17; patterns, pages 22 and 23; Scratch, pages 31 to 34; Rename, pages 34 to 36; Copy,
  page 37; Validate, pages 38 and 39; Appendix B, pages 83 to 86; the chart of commands, page 92.
- *Disk Drive User's Guide 1571*, second edition (Commodore, August 1985),
  <https://archive.org/details/1571UsersGuide>: a command's 41 characters, pages 22 and 28; RENAME, page 30;
  error 32, page 100.
- Peter Schepers (editor), "D64 (Electronic form of a physical 1541 disk)", revision 1.11, 7 November 2008,
  <https://ist.uwaterloo.ca/~schepers/formats/D64.TXT>: "Directory entry" and "Directory".
- `command` in `roms/dos1541/dos1541.asm`, `serve_store` in `roms/dos1541/bus.asm`, and "commands sent with
  PRINT#" in `tools/roms-dos-status.test.mjs`.
- [Issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).
