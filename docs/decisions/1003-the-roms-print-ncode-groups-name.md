# 1003. The ROMs print NCode Group's name

- **Status:** Accepted
- **Date:** 2026-12-19
- **Deciders:** The maintainers

## Context

- Three texts in the ROMs name the set, and each is the project's to choose: the banner BASIC prints at start-up,
  the 1541 DOS's version text, which status 73 carries after a reset, and the eight bytes at `$A004` to `$A00B` of
  the BASIC ROM, after its cold and warm start addresses ([basic.md](../designs/own-roms/basic.md#layout),
  [dos1541.md](../designs/own-roms/dos1541.md#the-command-channel)).
- The ROMs name no other maker: Commodore 64 is a trademark of its owner, and the ROMs hold no Commodore code
  ([roms/NOTICE.md](../../roms/NOTICE.md)).
- NCode Group makes the ROMs and holds their copyright, and they serve any program that runs on a C64.
- Each text has a limit. The banner shares a row of the 40-column screen with the spaces before it. The status
  text, `text_buf` in `roms/dos1541/dos1541.asm`, holds 31 characters at most, of which the number, the track,
  the sector, their commas and the closing 13 take 10, so a message takes 21 at most. The name at `$A004` is
  exactly eight bytes.
- A project that ships the ROMs pins each by its SHA-256
  ([ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md)), so a change to
  these texts is a release that such a project pins anew.

## Decision

The ROMs print the name of NCode Group, which makes them, as `NCODE`, in upper case as the screen and the drive's
status show it:

- BASIC's banner is `**** NCODE BASIC V2 ****`, after eight spaces, which put its 24 characters in the middle of
  the 40-column row.
- The 1541 DOS's version text, the message of status 73, is `NCODE DOS V1 1541`.
- The BASIC ROM's eight bytes at `$A004` are `NCODEBAS`.

The rest of the banner, its blank rows and its memory line, is as
[basic.md](../designs/own-roms/basic.md#start-up) gives it.

## Options considered

- **The name of the game the ROMs were written for:** it ties a set that serves any program to one game.
- **`NCODE GROUP` in full:** `NCODE GROUP DOS V1 1541` is 23 characters, past the 21 the status text leaves for a
  message, and the name at `$A004` holds eight bytes, so the three texts would name the maker in two forms.
- **`NBASIC` and `NDOS`:** they fit, but read as no one's name; `NCODE` fits all three texts and names the maker.
- **Commodore's own words:** they name another maker, whose trademark Commodore 64 is.

## Consequences

- The banner is in `kernal.rom`, the name in `basic.rom` and the version text in `dos1541.rom`: a project that
  ships the ROMs pins each by the SHA-256 of a release that holds these texts.
- A program that checks status 73 by its number, or reads the banner's memory line, depends on nothing this
  record chooses; one that compares the banner or the version text word for word reads these words.
- `tools/roms-basic-boot.test.mjs` and `tools/roms-dos-status.test.mjs` hold the three texts, so a change to one
  of them is a change to this record.

## References

- [Issue #7](https://github.com/NCodeGroup/c64-roms/issues/7).
- [docs/designs/own-roms.md](../designs/own-roms.md), which names the set, and its annexes
  [basic.md](../designs/own-roms/basic.md) and [dos1541.md](../designs/own-roms/dos1541.md).
- [ADR-1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md), on how a project
  pins the ROMs.
