# 1048. The tape prompts only for a key, whatever $9D holds, and FOUND names every file

- **Status:** Accepted (amended by 1055)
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
- What stands behind `OK`: Charles D. Sternberg's *Commodore 64 Programs for the Home* prints its programs with a run of
  each. The one on pages 152 and 153 opens a file on the tape and reads it, and its next `PRINT`, with none before it,
  is `SHALL I PRINT THE DATA (Y OR N)`. The run shows that text on the row right below `OK`. On page 150 the text of the
  next `PRINT` begins below `OK` too and fills the 40 columns of its row, so it began in the first one. On page 115 two
  empty rows stand between `OK` and `PROCESSING COMPLETE`, which the listing on page 111 prints behind two `PRINT`s
  without a text.
- Arthur and Elaine Aron's guide, page 70, shows the screen of a `VERIFY` at BASIC's prompt with an empty row between
  the command and `PRESS PLAY ON TAPE`, `OK` right below that, an empty row, and `SEARCHING FOR` and `FOUND` on two rows
  one below the other. The displays that West prints on pages 466 and 467 have no empty row at all, also none before
  the prompt.
- The PRG's account of `SETMSG`, page 298, gives `PRESS PLAY ON CASSETTE` as an example of a control message, which a
  bit of `$9D` would govern. The book contradicts that at three places: 63511, 63544 and 65048.
- The PRG, page 59: "When the program is found, the screen clears to the background color and the 'FOUND' message is
  displayed", and once the Commodore key, CTRL, the left arrow or the space bar is pressed, "the file will be loaded".
  ADR-1005 leaves that wait out.
- *Mapping the Commodore 64 & 64C*, location 58592, page 214: on the original versions of the KERNAL "the user would
  then have to hit the Commodore key to continue the load". The newer ones make "a slight pause after a tape file is
  found, during which time a keypress is looked for", which loads at once, and without one "the load continues by itself
  after the end of the pause". Jim Butterfield says so too, "after a pause of a few seconds", and that the computer
  looks at address 145 for the key. Location 145, pages 27 and 28, holds the STOP key's row of the keyboard: 1, the left
  arrow, CTRL, 2, the space bar, the Commodore key, Q and STOP.
- Raeto Collin West's *Programming the Commodore 64*, page 42: when "a program or file header is found, a FOUND message
  is displayed on screen for about ten seconds, after which loading takes place if the program name is acceptable, and
  the screen temporarily blanks again. Otherwise, the process of searching goes on. Pressing the Commodore key, or one
  of several other keys, cuts the ten-second pause short." A program's `LOAD` has no message but the prompt, and on page
  47 opening a file pauses for ten seconds in direct mode and not in a program. *The Commodore 64 Home Companion*, page
  105, says 15 seconds of "some C-64s".
- No source read says whether the motor runs during the pause. The ROMs stop it: a program's block follows its header
  by seconds, so with the motor running it would pass under the head unread.
- The *Commodore 64 User's Guide* of 1982, page 20, has the Commodore key load the program that `FOUND` names, and
  RUN/STOP abandon the loading.
- *Mapping the Commodore 64 & 64C*, location 183, page 33: tape names "range from 0 to 187 characters in length. If the
  tape name is longer than 16 characters, the excess will be truncated by the SEARCHING and FOUND messages, but will
  still be present on the tape. This means that machine language programs meant to run in the cassette buffer may be
  saved as tape filenames." Location 828, page 77: a header holds the name "padded with blanks so that the total length
  of the name portion equals 187 bytes". The C64-Wiki's page
  [Datassette Encoding](https://www.c64-wiki.com/wiki/Datassette_Encoding), read on 2026-12-28, calls a name's bytes
  behind the 16th valid and not displayed after `FOUND`.
- West, page 467: `SAVE` writes a long name "with the full name as it is given. Although LOAD checks only the first 16
  characters, the others are in fact saved". On page 481 a `CHR$(96)` behind 16 characters of name is code that
  `SYS 849` runs once the program is loaded. The guides for users, such as the C2N's, give 16 characters as a name's
  limit.
- No source read says that `SAVING` cuts a name, or what becomes of a name of more than 187 characters.
- What an end-of-tape header does to a search. ADR-1005 gives error 4, `?FILE NOT FOUND ERROR`, from the PRG's list of
  BASIC's error messages, page 400. The *User's Guide*, pages 116 and 150, and Commodore's guide to the C2N, page 14,
  say the same. Other sources give error 5, `?DEVICE NOT PRESENT ERROR`:
  - The PRG itself, page 66, of `OPEN`: the marker "prevents accidentally reading past the end of data which results in
    the BASIC error message ?DEVICE NOT PRESENT".
  - West, page 466: "When LOAD finds such a marker, it prints a message which should be ?END OF TAPE, but is instead
    ?DEVICE NOT PRESENT ERROR." Pages 69 and 70 say so under both messages, and of `?FILE NOT FOUND` that "Tape gives
    ?DEVICE NOT PRESENT if the end of the tape is reached before the specified file is found".
  - Larry Isaacs, COMPUTE! 42, page 238, prints a C64 program and what it did. It writes the data file `TEST` with an
    end-of-tape marker behind it, winds back and opens `NOFILE`, and "quits with the message ?DEVICE NOT PRESENT ERROR
    IN 300". So the search passed a data file, its header and its data, on the way to the marker.
  - Bruce Bayley's *Commodore 64 Exposed*, page 36, for a search behind a `SAVE` with the marker; Frederick E. Mosher
    and David I. Schneider's *Handbook of BASIC for the Commodore 64*, page 158, for an `OPEN`; and the C64-Wiki's
    *Datassette Encoding*.
  - Of the VIC 20, the C64's sister, Commodore's *VIC-20 Programmer's Reference Guide*, page 11. Two letters in Popular
    Computing Weekly, of 16 December 1982 and 13 January 1983, both on page 7, note that the VIC gives this message
    where "File not found" is expected.
- What a data file does to it. No source read has one end the search. The PRG, page 59: with no name given "the next
  program file on the tape will be read". West, page 42, quoted above: behind a header that isn't taken, "the process of
  searching goes on". The *VIC-20 Programmer's Reference Guide*, page 8: `LOAD` "will show any other programs or files
  that it sees on the tape with the message: FOUND name", and "will only LOAD the correct program, and will not LOAD a
  data file on that tape". *Mapping the Commodore 64 & 64C*, location 63276, has the routine read "until it finds a file
  header block", and location 828, page 77, calls the blocks of type 2 a data file's data, no header, and has type 5
  alone signal the KERNAL "not to search past this point".
- The maintainers want the ROMs fully compatible with the originals
  ([#284](https://github.com/NCodeGroup/c64-roms/issues/284)).

## Decision

The tape's messages are the official KERNAL's as published:

1. **The prompt asks for a key.** `LOAD` and `VERIFY` print `PRESS PLAY ON TAPE`, and `SAVE`
   `PRESS RECORD & PLAY ON TAPE`, only while no key of the deck is down. With one down they print no prompt and don't
   wait.
2. **`OK` answers the prompt,** for `SAVE` as for `LOAD` and `VERIFY`, once a key goes down. Without a prompt there is
   no `OK`. A new row follows `OK`, so what a program prints next begins in the first column of the row below it, and
   the next message, which begins with a new row of its own, stands below an empty one.
3. **The prompts and their `OK` print whatever `$9D` holds,** so also from a running program. `SEARCHING`, `FOUND`,
   `LOADING`, `VERIFYING` and `SAVING` stay under bit 7 of `$9D`.
4. **`FOUND` names every file whose header the search reads:** each program, also one whose name isn't the one asked
   for, and each data file.
5. **`FOUND` stands on the screen for ten seconds,** or until a key is pressed. For each `FOUND` that prints, the motor
   stops and the screen is on. A key of the STOP key's row ends the wait: the Commodore key, CTRL, the left arrow, the
   space bar, 1, 2 or Q. Then the screen is blank again, and the load, the comparison or the search goes on. STOP itself
   ends `LOAD` or `VERIFY` with error 0. With bit 7 of `$9D` clear, as in a program, nothing prints and nothing waits.
6. **A name keeps up to 187 characters on the tape.** `SAVE` writes them into the header, with spaces behind a shorter
   name, and `LOAD` and `VERIFY` read them into the tape's buffer. A longer name loses the rest, for which a header has
   no room. `SEARCHING FOR` and `FOUND` show the first 16 characters, and `LOAD` and `VERIFY` compare 16 at most, as
   item 3 of ADR-1005 says. `SAVING` shows the whole name.
7. **An end-of-tape header alone ends the search,** with error 5, `?DEVICE NOT PRESENT ERROR`, and bit 7 of the status.
   The search passes a data file, also one with the name asked for: its header, once `FOUND` has named it, and its
   blocks of data. It passes a block whose type no description names the same way, and takes the block behind each for
   the next header.

These replace in item 2 of ADR-1005 the 16 characters that a header's name has; in its item 3 the sentence by which
`FOUND` prints once and the two by which a `$02`, `$04` or `$05` block ends the search with error 4; and in its item 6
the prompt with a key down, the missing `OK` of `SAVE`, the two sentences by which the transfer goes on at once after
`FOUND`, and the last sentence, by which `$9D` governs every message. Item 6's words, their order and the rest of the
three items stay.

## Options considered

- **Follow the PRG alone, as ADR-1005 does.** Its examples show one `LOAD` and one `VERIFY` that find their program at
  once, and say nothing of a key that is down, of a program's `LOAD` or of a tape with other files. Rejected.
- **`OK` with a key down as well.** The book's text can be read so. The user's report shows it is not so, and a program
  that loads the next one from the same tape would print `OK` into its own screen. Rejected.
- **`OK` with no new row behind it,** as the KERNAL's other messages have none. A program's next text would then stand
  on the row of `OK`, which neither Sternberg's runs nor the Arons' screen show. Rejected.
- **`FOUND` whatever `$9D` holds, as the prompts.** Location 157 names it among the messages that the flag governs.
  Rejected.
- **`FOUND` for programs alone.** The book says "a file header block", and a data file's header, type `$04`, is one. The
  name also shows what ended the search. Rejected.
- **A wait without an end, as the first KERNAL's.** A `LOAD` left alone would never finish. The newer KERNAL, which most
  of the sources describe, goes on by itself. Rejected.
- **The wait only for the program that is taken.** West's account has it behind every header. It also gives a person who
  looks for a program the time to read what is on the tape. Rejected.
- **Another length.** Butterfield's few seconds are no number, and the 15 are one book's, for some machines. West gives
  about ten, twice, with the most detail. Chosen: ten.
- **A name of 16 characters on the tape, as ADR-1005 has it.** A program that brings code behind its name, as the book
  and West describe, would load without it. Rejected.
- **A comparison of the whole name.** West says `LOAD` checks 16 characters, and no source read says otherwise.
  Rejected.
- **Error 4 at an end-of-tape header, as ADR-1005 has it.** The sources for it are Commodore's lists of messages and one
  sentence each in two guides, and the PRG contradicts its own list. For error 5 stand a program with its result on a
  C64, and a book that says the message isn't the one a reader expects. Rejected.
- **A data file that ends the search, with error 4 or 5.** It was the project's own reading, for want of a source, and a
  program behind a data file couldn't be loaded. Rejected.
- **`SAVING` cut to 16 characters too.** The book names `SEARCHING` and `FOUND` alone, and location 63119, page 232, has
  the routine print "SAVING and Filename". Rejected.

## Consequences

- A program that waits for the tape tells its user what to press, though it runs with `$9D` at 0. One that wants a clean
  screen has the user press the key first.
- With PLAY left down, `SAVE` neither prompts nor waits, and writes to a tape that records nothing: the sense line
  doesn't say which key is down. The original does the same.
- The search prints a row for each file it passes, so the screen shows the names on a tape up to the one asked for.
- A `LOAD` or `VERIFY` typed at BASIC's prompt takes up to ten seconds more for each file it finds. A person who wants
  it sooner presses the Commodore key. A program that loads another takes no longer.
- `tape_prompt` and `tape_show` in `roms/kernal/tape.asm` take 13, 7 and 10 bytes more in `tape_file`, `tape_header` and
  `tape_find`, inside their leases. In `tape_load`, `load_tape` takes 8 more and the wait, `tape_pause`, 29. The new row
  behind `OK` is one byte more in `tape_text`, 68 of its 70. The way past a data file is 7 bytes more in `tape_header`,
  99 of its 105.
- A program behind a data file on the same tape loads, and a `LOAD` without a name takes the next program, whatever
  stands before it. A block of a data file whose two copies fail ends the search with `?LOAD ERROR`, as a header's
  does by item 3 of ADR-1005: no source read says what the original does there.
- A program that looks for error 4 behind a search of the tape finds 5, as it does on the original.
- `SAVE` overwrites the whole of the tape's buffer, 192 bytes, so code that a program keeps there is gone after a
  `SAVE` to the tape, as it is after a `LOAD` from it.

## References

- [Issue #284](https://github.com/NCodeGroup/c64-roms/issues/284).
- Read on 2026-12-28: Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/details/Compute_s_Mapping_the_64_and_64C>, locations 145, 157, 183, 828, 58592, 61629, 62885,
  63119, 63276, 63511, 63544 and 65048.
- Read on 2026-12-28: Larry Isaacs, "64 Explorer: The STATUS Variable Part 2", COMPUTE! 42, November 1983,
  <https://archive.org/details/Compute_Issue_042_Vol._5_No_11_November_1983>, page 238.
- Read on 2026-12-28: Bruce Bayley, *Commodore 64 Exposed* (Melbourne House, 1983),
  <https://archive.org/details/commodore-64-exposed>, page 36.
- Read on 2026-12-28: Frederick E. Mosher and David I. Schneider, *Handbook of BASIC for the Commodore 64* (Robert J.
  Brady, 1984), <https://archive.org/details/Handbook_of_Basic_for_the_Commodore_64>, page 158.
- Read on 2026-12-28: *VIC-20 Programmer's Reference Guide* (Commodore, 1982),
  <https://archive.org/details/vic-20-programmers-reference-guide>, pages 8 and 11.
- Read on 2026-12-28: letters in Popular Computing Weekly, 16 December 1982,
  <https://archive.org/details/NH2021_Popular_Computing_Weekly_Issue821216.pdf>, and 13 January 1983,
  <https://archive.org/details/NH2021_Popular_Computing_Weekly_Issue830113.pdf>, page 7 of each.
- Read on 2026-12-28: Raeto Collin West, *Programming the Commodore 64: The Definitive Guide* (COMPUTE! Publications,
  1985), <https://archive.org/details/compute-s-programming-the-commodore-64-the-definitive-guide>, pages 42, 47, 69,
  70, 466, 467 and 481.
- Read on 2026-12-28: Jim Butterfield's answer to "64 Tape LOADs With Supermon", COMPUTE! 46, March 1984, p. 10,
  <https://www.atarimagazines.com/compute/issue46/005_1_READERS_FEEDRACK_64_Tape_LOADs_With_Supermon.php>.
- Read on 2026-12-28: George Beekman, *The Commodore 64 Home Companion* (DATAMOST, 1984),
  <https://archive.org/details/The_Commodore_64_Home_Companion>, page 105.
- Read on 2026-12-28: Charles D. Sternberg, *Commodore 64 Programs for the Home* (Hayden, 1983),
  <https://archive.org/details/Commodore_64_Programs_for_the_Home>, pages 111, 115, 149, 150, 152 and 153.
- Read on 2026-12-28: Arthur Aron and Elaine Aron, *Dr. Aron's Guide to the Care, Feeding, and Training of Your
  Commodore 64* (Hayden, 1984),
  <https://archive.org/details/doctor-arons-guide-to-the-care-feeding-and-training-of-your-commodore-64>, page 70.
- Read on 2026-12-28: *Commodore 64 User's Guide* (Commodore, 1982),
  <https://archive.org/details/commodore-64-user-guide>, pages 20, 116 and 150.
- Read on 2026-12-28: *Commodore 1530 Datassette Unit Model C2N Operating Instructions* (Commodore, 1983),
  <https://archive.org/details/commodore-1530-datassette-unit-model-c2n-operating-instructions>, the steps to `SAVE` and
  `LOAD` a program, and page 14.
- Read on 2026-12-28: "Commodore 64 cassette problems", Vintage Computer Federation Forums,
  <https://forum.vcfed.org/index.php?threads/commodore-64-cassette-problems.6258/>, the test with PLAY down.
- The Programmer's Reference Guide (Commodore, 1982), <https://archive.org/details/c64-programmer-ref>, the account of
  `SETMSG` and pages 59, 60, 66, 91 and 400.
- [docs/designs/own-roms/kernal.md](../designs/own-roms/kernal.md#the-tape), the routines.
