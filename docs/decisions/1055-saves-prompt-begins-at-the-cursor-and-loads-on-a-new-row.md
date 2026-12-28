# 1055. SAVE's prompt begins at the cursor and LOAD's on a new row

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1048

## Context

- [ADR-1048](1048-the-tape-prompts-only-for-a-key-whatever-9d-holds-and-found-names-every-file.md), by which the tape
  prompts only while no key of the deck is down, gives the prompts' words and what stands behind `OK`. It doesn't say on
  which row a prompt begins. A prompt that begins on a new row has an empty row before it behind a typed line, which
  moves the cursor down itself.
- [Issue #321](https://github.com/NCodeGroup/c64-roms/issues/321) reports from a comparison that the supplied KERNAL has
  that row before the prompt of `LOAD` and `VERIFY` and not before `SAVE`'s. By
  [ADR-1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md), which limits what a
  comparison records, a report is a lead whose fix rests on a published description.
- Bruce Presley's *A Guide to Programming the Commodore Computers* prints programs for the C64 and the VIC 20 that open
  files on the tape, each beside its run. The runs fill more than the VIC 20's 22 columns.
  - `PRESS RECORD & PLAY ON TAPE` stands on the row right below `RUN` when the program's first statement opens the file
    (pages 9-3 and 9-11), and right below the text of the last `PRINT` (page 9-12). Behind a `PRINT` without a
    text it stands below one empty row, which is that `PRINT`'s (pages 9-6 and 9-8).
  - `PRESS PLAY ON TAPE` stands below an empty row behind `RUN` (pages 9-4 to 9-8 and 9-12), and behind the answer to an
    `INPUT` (page 9-10), with no `PRINT` between.
- *Il Commodore 64 per tutti*, by Jacques Boisgontier, Sophie Brébion and Gérard Foucault, page 126, shows a run in
  which the prompt to write stands below one empty row and the one to read below two. The listing on page 125 prints a
  heading and an empty row before each `OPEN`. Its headings read otherwise than the run's, and one lacks its closing
  quote.
- Arthur and Elaine Aron's guide, page 70, has the empty row between a typed `VERIFY` and its prompt.
- Charles D. Sternberg's *Commodore 64 Programs for the Home* differs with itself. The prompt to write stands right
  below the answer to an `INPUT` on pages 119 and 150, and below an empty row on page 115, where the listing on page 113
  has no `PRINT` between either. The one to read stands right below the answer on page 78.
- Two books show no empty row before the prompt to read either: Mosher and Schneider's handbook, page 155, behind a
  typed `CONT`, and West, pages 466 and 467. On page 26 of the handbook a `PRINT` that ends in a semicolon leaves the
  cursor behind its text, and the prompt to read stands on the row right below.
- Those runs open data files. Sheldon Leemon's *Mapping the Commodore 64 & 64C*, location 63544, page 234, lists one
  routine for the prompt of a tape write, "Test Cassette Buttons and Handle Messages for Tape Write", and none apart for
  a data file.
- In each of these runs but the handbook's on page 26 the cursor is in the first column when a prompt comes.

## Decision

1. **`PRESS RECORD & PLAY ON TAPE` begins where the cursor stands.** Behind a typed line, `RUN` or a `PRINT` that ends
   its row, that is the row right below, with no empty one between.
2. **`PRESS PLAY ON TAPE` begins on a new row,** so there it stands below an empty one, for `LOAD` and `VERIFY` alike.

`OK` begins on a new row behind both, and what follows it stays as item 2 of ADR-1048 has it. This adds to item 1 of
that record.

## Options considered

- **A new row before both prompts.** Before the prompt to write, no run that Presley prints has an empty row that the
  program's `PRINT`s don't account for, and neither has the Italian book's. Sternberg's page 115 has one, and two other
  runs of that book have none. Rejected.
- **A new row before neither,** as in West's and Mosher and Schneider's displays. Presley's runs, the Arons' and the
  Italian book's show the one before `PRESS PLAY ON TAPE`. Rejected.
- **A new row before `SAVE`'s prompt only when the cursor isn't in the first column.** It would keep the prompt off a
  row that a program left unfinished. No source read describes such a look at the cursor, or shows a prompt behind a
  row's text. Rejected.

## Consequences

- A program whose last `PRINT` ends in a semicolon has `SAVE`'s prompt behind its text, on the same row. One that wants
  it on a row of its own ends the row first.
- The `$0D` of `PRESS PLAY ON TAPE` stands in front of its words in `tape_text`, which has 69 of its 70 bytes.
  `tape_prompt` prints a prompt's text as it stands there, through `tape_print_words`.
- `tools/roms-kernal-tape.test.mjs` holds the rows of both prompts to Presley's runs.

## References

- [Issue #321](https://github.com/NCodeGroup/c64-roms/issues/321).
- Read on 2026-12-28: Bruce Presley, *A Guide to Programming the Commodore Computers* (Lawrenceville Press, 1983),
  <https://archive.org/details/A_Guide_to_Programming_the_Commodore_Computers>, pages 9-3 to 9-12.
- Read on 2026-12-28: Jacques Boisgontier, Sophie Brébion and Gérard Foucault, *Il Commodore 64 per tutti* (1984),
  <https://archive.org/details/ilcommodore64pertutti>, pages 125 and 126.
- Read on 2026-12-28: Arthur Aron and Elaine Aron, *Dr. Aron's Guide to the Care, Feeding, and Training of Your
  Commodore 64* (Hayden, 1984),
  <https://archive.org/details/doctor-arons-guide-to-the-care-feeding-and-training-of-your-commodore-64>, page 70.
- Read on 2026-12-28: Frederick E. Mosher and David I. Schneider, *Handbook of BASIC for the Commodore 64* (Robert J.
  Brady, 1984), <https://archive.org/details/Handbook_of_Basic_for_the_Commodore_64>, pages 26 and 155.
- Read on 2026-12-28: Charles D. Sternberg, *Commodore 64 Programs for the Home* (Hayden, 1983),
  <https://archive.org/details/Commodore_64_Programs_for_the_Home>, pages 78, 113, 115, 119 and 150.
- Read on 2026-12-28: Sheldon Leemon, *Mapping the Commodore 64 & 64C* (COMPUTE! Publications),
  <https://archive.org/details/Compute_s_Mapping_the_64_and_64C>, location 63544.
- Raeto Collin West, *Programming the Commodore 64: The Definitive Guide* (COMPUTE! Publications, 1985),
  <https://archive.org/details/compute-s-programming-the-commodore-64-the-definitive-guide>, pages 466 and 467, as
  ADR-1048 gives them.
- [docs/designs/own-roms/kernal.md](../designs/own-roms/kernal.md#the-tape), the routines.
