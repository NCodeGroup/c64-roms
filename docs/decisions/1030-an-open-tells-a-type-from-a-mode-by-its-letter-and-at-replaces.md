# 1030. An open tells a type from a mode by its letter, and @ replaces

- **Status:** Accepted (amended by 1049)
- **Date:** 2026-12-27
- **Deciders:** The maintainers

## Context

- The drive's ROM opens a file to read it. It takes the character after the name's first comma for a type and
  the one after the second for a mode, answers channel 1 and the modes `W` and `A` with error 26, and doesn't
  read what stands before the name's first colon ([dos1541.md](../designs/own-roms/dos1541.md#channels)). In
  [phase 4](../designs/own-roms.md#rollout-and-phases) it writes files, and this record fixes the names it takes
  and the error of each failure.
- The 1541 User's Guide of 1982 gives the name as `"0:name,type,direction"`, and the 1541-II guide of 1986 alike:
  the type `S`, `P` or `U`, or `L` for a relative file, and the direction `R` or `W`, each as a letter or spelled
  out, as in `"0:PHONES,SEQUENTIAL,WRITE"`. The first guide prints spaces after the commas, `"0:DATA, S, W"`.
- The first guide has no append. The second gives it as `"0:name,A"`, "the ending "A" replacing the "type" and
  "direction" parameters", so the letter stands where a type would. It also has a direction `M`, "a last ditch
  way of reading back data from an improperly-closed" file.
- No guide of the 1541 says which type or direction holds when one is left out. The 1571's says a file "will be
  opened to read" unless `W` is given. `SAVE` sends its name with secondary address 1 and no letters, and the
  first guide says "Only program files can be LOADed".
- A replace is asked for with `@0:` before the name, in `SAVE` and in `OPEN`. The second guide says the `0:` "is
  required here". The first guide has the drive mark the old entry deleted, make another and then store the
  program; the second has the file "saved completely, then the old version is scratched".
- A name may hold "no wild cards or pattern matching if you're creating a write file", and error 33 is for a
  pattern "in the OPEN or SAVE command". The second guide gives a file's name a "maximum length 16 characters".
- Error 60, `WRITE FILE OPEN`, is for a file never closed that "is being opened for reading"; 61,
  `FILE NOT OPEN`, for a file "being accessed that has not been opened"; 63, `FILE EXISTS`, when the name "of
  the file being created already exists"; and 64, `FILE TYPE MISMATCH`, when the access asked for "is not
  possible using files of the type named".
- The second guide says a locked file "cannot be erased with the Scratch command", and of a file never closed
  that "there is no valid chain of sector links" to follow.
- [ADR-1029](1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md) fixes
  how the ROM takes a command, and what the status holds for each number.

## Decision

The ROM reads each field behind the name by its letter, replaces a file only when `@` leads the prefix, and
appends with `A`.

1. **The name** sent with an open holds 58 characters at most, as a command does by ADR-1029, and more is error
   32. It ends at its first comma. When it holds a colon before that, the file's name is what follows the first
   colon, and what stands before it is the prefix. A file's name is taken as sent, spaces included.
2. **The prefix** asks for a replace when its first character is `@`. The ROM reads nothing else of it: the rest
   is a drive number, and the 1541 has one drive. So `@0:NAME` and `@:NAME` ask for one, and `@NAME`, with no
   colon, is the name of a file.
3. **The fields.** Each comma begins a field, and a field's first character that isn't a space is its letter:
   `S`, `P` or `U` for the type, `R`, `W` or `A` for the mode. The place of a field says nothing, so `NAME,S,W`,
   `NAME,W,S`, `NAME,W` and `NAME,A` are all taken. A field of no characters is passed over, the later of two
   types or two modes stands, and any other letter, `L` and `M` among them, is error 64, given before the
   directory is read.
4. **Without a mode** channel 1 writes and every other channel reads.
5. **Reading** stays as dos1541.md has it, with the type a field names, and one check more: an entry that isn't
   closed is error 60.
6. **Writing** makes a file. In order: a name of no characters, error 34; `$` as the first character sent, which
   asks for the directory's listing, or a name that holds `*` or `?` or more than 16 characters, error 33; no
   channel free, error 70; an entry that isn't free has that name, error 63, unless a replace is asked for and
   the entry is closed and not locked. The file's type is the field's, and without one `PRG` on channel 1 and
   `SEQ` on any other.
7. **A replace** leaves the name with the file written, of the open's type, whatever type the file before it
   has, and frees that file's sectors. With no entry of the name it is a plain write.
8. **Appending** finds a file as reading does. In order: no entry matches, error 62; that entry isn't closed,
   error 60; a type field names another type than the entry's, or the entry is a relative file or of type `DEL`,
   error 64. The bytes sent follow the file's last byte, and its type stays.
9. **A data byte** sent to a channel that isn't open for writing isn't kept, and gives error 61. A channel that
   writes has nothing to send.
10. **The status** of each of these errors holds `00,00`, with the message ADR-1029 gives its number.

## Options considered

- **Read the mode after the second comma, as the ROM does:** `"0:name,A"`, the one form a guide gives an append,
  and `NAME,W` would name a type. The letters of the types and of the modes share none, so a letter says which
  it is.
- **Skip no space before a field's letter:** `"0:DATA, S, W"`, as the first guide prints it, would name no type.
- **Drop the spaces at the ends of a file's name, as a command does:** no guide prints a space beside an open's
  name, and a program that saves under a name with a space at its end means it.
- **Take `@` without a colon:** every form the guides print has the colon, and a file named `@HOME` would have
  no name to be opened by.
- **Replace a locked file, or one never closed:** the first is kept from a scratch, which a replace ends in, and
  the second has no valid chain to free. Error 63 says of both what it says without `@`.
- **One type for every channel that names none:** `SAVE` names none, and only a program file loads; a data file
  opened with `,W` alone is no program.
- **Take `M`:** it reads a file whose chain may end anywhere. A validate removes such a file instead.
- **Cut a name of more than 16 characters short:** the file would get another name than the one sent.
- **Keep error 26 for a byte to a channel that doesn't write:** 26 names a protected disk, and its reader would
  look at the disk's tab.

## Consequences

- [Issue #85](https://github.com/NCodeGroup/c64-roms/issues/85) builds `SAVE` and the writing of a file, and
  [issue #87](https://github.com/NCodeGroup/c64-roms/issues/87) the replace and the append. Steps 3 and 4 of an
  opening in [dos1541.md](../designs/own-roms/dos1541.md#channels), and the tests that hold error 26 for every
  write, are to change with that code.
- A letter that is neither a type nor a mode gives error 64 before the directory is searched, where the ROM
  gives 62 for a name no file has.
- An open that reads a file never closed gives error 60, where the ROM reads it: the ROM doesn't look at bit 7
  of an entry's type.
- A name sent alone that begins with `$` can't be written. Behind a prefix, as in `0:$NAME`, it is a file's
  name, as it is for reading.
- A locked file is appended to and renamed: the lock keeps it from a scratch and a replace only.
- What a replace writes, and in which order, is for
  [issue #197](https://github.com/NCodeGroup/c64-roms/issues/197), which has the two guides' accounts to choose
  between. So are the number of channels that write at once and the place where error 72 shows.

## References

Each was read on 2026-12-27.

- *Commodore 1541 Disk Drive User's Guide* (Commodore, September 1982),
  <https://archive.org/details/Commodore_1541_Disk_Drive_Users_Guide_1982-09_Commodore>: the save with replace,
  page 12; opening a file, page 20; Appendix B, pages 54 and 55.
- *Commodore 1541-II Disk Drive User's Guide* (Commodore, 1986), <https://archive.org/details/1541-IIUsersGuide>:
  the save with replace, page 30; locked and unclosed files, page 34; opening a file, pages 43 and 44; the
  append, pages 45 and 46; Appendix B, pages 83 to 86.
- *Disk Drive User's Guide 1571*, second edition (Commodore, August 1985),
  <https://archive.org/details/1571UsersGuide>: opening a file, page 41.
- `open_channel` in `roms/dos1541/files.asm` and `serve_listen` in `roms/dos1541/bus.asm`.
- [Issue #132](https://github.com/NCodeGroup/c64-roms/issues/132).
