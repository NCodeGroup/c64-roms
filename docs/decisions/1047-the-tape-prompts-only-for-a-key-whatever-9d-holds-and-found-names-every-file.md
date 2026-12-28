# 1047. The tape prompts only for a key, whatever $9D holds, and FOUND names every file

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1005

## Context

- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), by which
  programs on tape use the published Datassette format, fixes the tape's messages in its items 3 and 6 from the
  Programmer's Reference Guide ("PRG"): `LOAD`, `VERIFY` and `SAVE` print their prompt always, `OK` follows the prompt
  of `LOAD` and `VERIFY` alone, `FOUND` names the program that matches, and bit 7 of `$9D` governs every message.
- Sheldon Leemon's *Mapping the Commodore 64 & 64C* says more of the official KERNAL. Location 63511, page 233: the
  routine for a read "tests the sense switch, and if no buttons are depressed it prints the PRESS PLAY ON TAPE message,
  and loops until a cassette button is pressed", and "if a button is pressed, it prints the message OK"; these messages
  "cannot be suppressed by changing the flag at 157 ($9D)". Location 63544, page 234, says the same of the routine for a
  write and its prompt.
- Location 63276, page 233: the routine that gets the next file header "reads in tape blocks until it finds a file
  header block. It then prints the FOUND message along with the first 16 characters of the filename."
- Location 157, page 29, names `SEARCHING`, `SAVING` and `FOUND` as control messages, which print while `$9D` is 128 and
  not while a program runs. Locations 62885 and 63119, pages 231 and 232, say so of `SEARCHING` and `SAVING`.
- Location 61629, page 227, lists the KERNAL's texts, `PRESS RECORD & PLAY ON TAPE` among them.
- Commodore's guide to the C2N Datassette shows, for a `SAVE` on the VIC 20, the C64's sister, the prompt, then `OK`,
  then `SAVING TEST`, and for a `LOAD` the prompt, `OK`, `SEARCHING FOR TEST`, `FOUND TEST` and `LOADING`.
- The book leaves open whether `OK` prints when a key is down from the start. A user who tried it on a C64 reports that
  `LOAD` then "goes directly to SEARCHING", with neither the prompt nor `OK`.
- The PRG's account of `SETMSG`, page 298, gives `PRESS PLAY ON CASSETTE` as an example of a control message, which a
  bit of `$9D` would govern. The book contradicts that at three places: 63511, 63544 and 65048.
- The maintainers want the ROMs fully compatible with the originals
  ([#284](https://github.com/NCodeGroup/c64-roms/issues/284)).

## Decision

The tape's messages are the official KERNAL's as published:

1. **The prompt asks for a key.** `LOAD` and `VERIFY` print `PRESS PLAY ON TAPE`, and `SAVE`
   `PRESS RECORD & PLAY ON TAPE`, only while no key of the deck is down. With one down they print no prompt and don't
   wait.
2. **`OK` answers the prompt,** for `SAVE` as for `LOAD` and `VERIFY`, once a key goes down. Without a prompt there is
   no `OK`.
3. **The prompts and their `OK` print whatever `$9D` holds,** so also from a running program. `SEARCHING`, `FOUND`,
   `LOADING`, `VERIFYING` and `SAVING` stay under bit 7 of `$9D`.
4. **`FOUND` names every file whose header the search reads:** each program, also one whose name isn't the one asked
   for, and a data file, whose header then ends the search with error 4 as item 3 of ADR-1005 says.

These replace the sentence of ADR-1005's item 3 by which `FOUND` prints once, and in its item 6 the prompt with a key
down, the missing `OK` of `SAVE` and the last sentence, by which `$9D` governs every message. Its words, their order and
the rest of both items stay.

## Options considered

- **Follow the PRG alone, as ADR-1005 does.** Its examples show one `LOAD` and one `VERIFY` that find their program at
  once, and say nothing of a key that is down, of a program's `LOAD` or of a tape with other files. Rejected.
- **`OK` with a key down as well.** The book's text can be read so. The user's report shows it is not so, and a program
  that loads the next one from the same tape would print `OK` into its own screen. Rejected.
- **`FOUND` whatever `$9D` holds, as the prompts.** Location 157 names it among the messages that the flag governs.
  Rejected.
- **`FOUND` for programs alone.** The book says "a file header block", and a data file's header, type `$04`, is one. The
  name also shows what ended the search. Rejected.

## Consequences

- A program that waits for the tape tells its user what to press, though it runs with `$9D` at 0. One that wants a clean
  screen has the user press the key first.
- With PLAY left down, `SAVE` neither prompts nor waits, and writes to a tape that records nothing: the sense line
  doesn't say which key is down. The original does the same.
- The search prints a row for each file it passes, so the screen shows the names on a tape up to the one asked for.
- `tape_prompt` and `tape_show` in `roms/kernal/tape.asm` take 13, 7 and 4 bytes more in `tape_file`, `tape_header` and
  `tape_find`, inside their leases, and `load_tape` 8 fewer in `tape_load`.

## References

- [Issue #284](https://github.com/NCodeGroup/c64-roms/issues/284).
- Read on 2026-12-28: Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/details/Compute_s_Mapping_the_64_and_64C>, locations 157, 61629, 62885, 63119, 63276, 63511,
  63544 and 65048.
- Read on 2026-12-28: *Commodore 1530 Datassette Unit Model C2N Operating Instructions* (Commodore, 1983),
  <https://archive.org/details/commodore-1530-datassette-unit-model-c2n-operating-instructions>, the steps to `SAVE` and
  `LOAD` a program.
- Read on 2026-12-28: "Commodore 64 cassette problems", Vintage Computer Federation Forums,
  <https://forum.vcfed.org/index.php?threads/commodore-64-cassette-problems.6258/>, the test with PLAY down.
- The Programmer's Reference Guide (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>, the account of
  `SETMSG` and pages 60 and 91.
- [docs/designs/own-roms/kernal.md](../designs/own-roms/kernal.md#the-tape), the routines.
