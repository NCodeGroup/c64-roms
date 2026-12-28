# Architecture Decision Records

How C64 ROMs records its decisions: one short Markdown file per decision, kept in this folder and changed in
the same pull request as the code it explains.

## When to Write One

Write a record for a non-obvious choice that someone would otherwise question again: a design with real alternatives,
a trade-off that looks wrong without its reasons, or a departure from the project template. The conventions themselves
go in `AGENTS.md` or the instruction files it lists; a record explains why a convention is what it is.
`/analyze-decision` compares the options and writes one, in a worktree of its own, where it lands with the plan that
builds it. Work bigger than one plan starts as a design document in `docs/designs/`, from
[its template](../designs/_template.md), and each of its decisions becomes a record here when its phase lands.

## How to Write One

- Copy [0000-template.md](0000-template.md) to `NNNN-kebab-case-title.md`, starting from `1000`. Numbers below 1000
  are the project template's, in [project-template/](project-template/README.md), so an ADR number names one record
  across both folders. `.template/Test-AdrIndex.ps1` fails a new record numbered below 1000; records the project
  already had keep their numbers.
- Take a number no one else holds. Fetch first, then take the next number above both the highest record numbered 1000
  or more on `origin/<default branch>` and any record an open branch, pull request or worktree is writing. When two or
  more of those records share a number, such as those of two open pull requests, or of one open pull request and the
  default branch, all but one of them will move to the next free numbers above it, so count those numbers as taken
  too: with two records numbered 1040 and none above, take 1042, not 1041. A record counts once, however many
  branches, pull requests and worktrees hold it. Check again after rebasing or merging the default branch, and when
  the number was taken meanwhile, renumber the file, its title, its index row and every link to it. Two records never
  share a number; `.template/Test-AdrIndex.ps1` fails when they do.
- Add the record to the index below, in the same change.

## Statuses

- `Proposed`: the decision is open.
- `Accepted`: the decision holds.
- `Deprecated`: the decision no longer applies, and nothing replaces it.
- `Superseded by NNNN`: a later record replaces it whole.

Never rewrite the decision of an accepted record; fixing a typo or a broken link is fine. A changed decision is a new
record, and the old record's status and index row say so. When the new record changes only part of the old one, the old
one stays `Accepted` with a note, "Accepted (amended by NNNN)", and the new one's index row says "(amends NNNN)". A
record amended again keeps each number in its note, in ascending order, such as "Accepted (amended by 0012 and 0015)",
and an index row whose record both amends one and is amended holds both notes, the amends first. The old record's text
is not edited beyond its status line. A record that one record replaces while another changes the rules it held, in the
same change, names both on its status line and index row, "Superseded by NNNN and MMMM", and drops its "(amended by
NNNN)" note: an earlier amendment stays recorded in the amending record's `Amends:` line and its index row.

## What a Record Is

A record is a decision the project made, not an authority. Where an external standard or current security practice
governs, it wins: a record that conflicts with one is superseded to align with it, never cited to justify the
deviation.

## Writing Rules

- Write every section in the present tense, so it reads the same a year later: what is, and why. Avoid words that
  date it, such as "now", "new", "currently", "previously", "originally", "we decided to change" or "the first
  version"; the history belongs in the commit log and in the records a record supersedes.
- Give a volatile fact (a price, a quota, a limit, a supported version) its source and the date it was read, and mark
  an estimate as an estimate.
- Name a pinned tool, package, action or template version by the file that pins it, such as a workflow or
  `.copier-answers.yml`, never by its version number, so a routine pin bump leaves the record true.
- Keep a record short, and link to the code, issues and records it depends on rather than restating them.
- A record's References lists only records its body cites: cite a record where the text relies on it, or leave it
  out.

## The Template's Decisions

The project template's own decisions are in [project-template/](project-template/README.md). Template updates replace
that folder. To decide otherwise, write a record here that says "Supersedes: project-template ADR-NNNN" and list the
override in `AGENTS.md`.

## Index

One row per record of C64 ROMs' own, numbered from 1000; an empty table means it has none. The template's
records are indexed in [project-template/](project-template/README.md).

| ADR | Decision | Status |
| --- | --- | --- |
| [1000](1000-fable-plans-every-story-by-its-planning-tier-through-the-fable-planner-agent.md) | Stories carry a planning tier, and Fable plans every tier through the `fable-planner` agent, by runbook for `plan:fable` and in Opus's place in the built-in commands for the rest; Sonnet runs every other stage, and nothing falls back to a weaker model (supersedes project-template 0097 in part) | Accepted (amended by 1002 and 1037) |
| [1001](1001-the-roms-are-built-from-this-repository-and-released-as-checksummed-files.md) | The four ROMs are built from `roms/` under the MIT License, with nothing from a Commodore ROM or a GPL or LGPL project, tested on the project's own test machine, and each release attaches them with `SHA256SUMS`, published by `release-roms.yml` under `release: tag` | Accepted (amended by 1013, 1026, 1027 and 1028) |
| [1002](1002-opus-plans-and-fable-plans-the-timing-critical-stories-through-plan-fable-and-replan-fable.md) | Opus plans `plan:opus` and `plan:pattern` stories through the built-in commands, and Marcin starts each Fable run, from a Claude Code session on any model, with the template's `/plan-fable`, for a `plan:fable` story, design that is timing-critical or that later stories build on, or `/replan-fable`, for a step two Opus re-plans left failing; a decision record is no `plan:fable` criterion, the ladder is the template's, and the tiers, allowance and ledger hold (amends 1000) | Accepted (amended by 1037) |
| [1003](1003-the-roms-print-ncode-groups-name.md) | The ROMs print the name of NCode Group, which makes them: BASIC's banner `**** NCODE BASIC V2 ****`, the 1541 DOS's version text `NCODE DOS V1 1541` and the BASIC ROM's name at `$A004`, `NCODEBAS` | Accepted |
| [1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md) | The tape and RS-232 take 1,800 of the KERNAL's 2,582 free bytes as whole routines in named fragments, each with a byte budget, and the five fragments below $EA87 stay free for #12 | Accepted (amended by 1016, 1022, 1025, 1033 and 1042) |
| [1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md) | Programs on tape use the published Datassette format, with the pulse lengths, thresholds, leaders, header and messages the record fixes, and data files are left out | Accepted (amended by 1023, 1025 and 1033) |
| [1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md) | RS-232 runs from CIA 2's NMI with the eight standard rates up to 1200 baud, a user rate, full duplex and the three-line handshake, and holds off during the serial bus and the tape | Accepted (amended by 1038) |
| [1007](1007-counted-timings-match-exactly-and-timed-ones-within-a-tenth.md) | A counted timing matches its published figure exactly, a timed one within 10%, and a figure without a source is shown and judges nothing | Accepted (amended by 1031) |
| [1008](1008-the-roms-keep-their-fast-start-and-their-own-load-speed.md) | The ROMs add no delay at reset and keep their own `LOAD` speed, held within 25% of the published times, and the interrupt's length is reported without a target | Accepted |
| [1009](1009-the-test-machine-runs-the-drive-at-the-c64s-clock.md) | The test machine runs the 1541 at the C64's clock, not at 1 MHz of its own, and a report of `LOAD` states the error, up to 1.5% on PAL and 2.3% on NTSC | Accepted |
| [1010](1010-the-roms-honour-the-published-addresses-that-programs-use-and-every-vectors-default.md) | The ROMs honour three groups of addresses: the 87 (the 86 that a published program, article or XC=BASIC is shown using, and `$FD15`), every vector's published default, and 21 further addresses the same articles use; one permitted source shows an address used, an address reported later is judged by the same rule, and the jump table's other targets and the maps' remaining addresses get no place of their own | Accepted |
| [1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) | A routine's code starts at its published address, BASIC keeps Microsoft's order and is padded up to each address, a `jmp` stub stands at an address only where every shown use enters at its first byte and the routine doesn't fit, and BASIC's six stretches that are too long, `ERROR` to `READY` 7, `IMAIN` to `ICRNCH` 4, `PTRGET` to `N32768` 2, `AYINT` to `GIVAYF` 1, `GETBYT` to `GETNUM` 1 and `LINPRT` to `FOUT` 4, are shortened, none moved | Accepted (amended by 1022 and 1024) |
| [1012](1012-the-roms-drop-microsofts-hidden-message.md) | The ROMs drop Microsoft's hidden message, the 41-byte `ZSTORD` routine that `WAIT 6502,x` runs and the 10 bytes after `SINCON`, since the published distances leave no room for them, and `WAIT` with two operands takes Microsoft's ordinary path | Accepted |
| [1013](1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md) | BASIC's ROM ends with `SQR` at `$BF71` and a `jmp` to `STOLD`, and the KERNAL's begins with `STOLD` at `$E000`, which drops `head.asm`, so `kernal.rom` begins `$85 $56 $20` where ADR-1001 names `$A9 $93 $20` (amends 1001) | Accepted (amended by 1024) |
| [1014](1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md) | Every vector takes its published default, Butterfield's `$F4A5` and `$F5ED` where Leemon's `LOAD` and `SAVE` differ; `$028F` gets a vector whose default is `$EB48`; `$0003` leads to `$B1AA`, an 8-byte wrapper of its own, and `$0005` to `$B391` | Accepted |
| [1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md) | The KERNAL's 8,192 bytes fall into 17 regions; BASIC's I/O statements go to `$E0F9`-`$E263` as far as they fit; `LOAD`, `SAVE` and the filename printer stand at `$F4A5`, `$F5ED` and `$F5C1` and cut fragment A into four pieces; fragment B gains 303 bytes | Accepted (amended by 1016, 1022, 1025, 1033 and 1036) |
| [1016](1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md) | `ACPTR` gives each bit of a byte 255 looks at the port, 4,845 cycles, and a bit that uses them up ends the byte with a read time-out, status bits 1 and 6 and 13, with DATA left released; the wait before a byte keeps no limit, and fragment A's spare is 5 bytes (amends 1004 and 1015) | Accepted (amended by 1017, 1022 and 1032) |
| [1017](1017-listen-keeps-a-read-time-out-so-load-and-verify-report-it.md) | `LISTEN` clears status bits 0 and 7 and keeps bit 1, so a read time-out after a file's two address bytes is in the status when `LOAD` returns, and BASIC ends a `LOAD` it cuts short in `?LOAD ERROR` and a `VERIFY` in `?VERIFY ERROR` (amends 1016) | Accepted |
| [1018](1018-the-drive-encodes-a-sector-before-it-writes-it-and-reads-every-write-back.md) | The drive's ROM encodes a sector's data block whole, finds the header by its 10 bytes with the disk's id, lets 8 gap bytes pass and writes 5 bytes `$FF`, the 325 bytes and one `$55` with interrupts off for up to 11,168 cycles; it reads every write back, tries 5 times and gives errors 25, 26 and 29, never 24 or 28; a write needs 337 bytes of RAM beside its 256 | Accepted (amended by 1046) |
| [1019](1019-a-format-writes-each-track-in-one-pass-and-reads-it-back.md) | A format takes tracks of 7692, 7142, 6666 and 6250 bytes and writes each in one pass of up to 213,856 cycles with interrupts off, with sync marks of 5 bytes and gaps of 9, reads it back and tries 5 times, then writes the BAM and the directory's first sector; it needs 210 bytes of RAM for a track's headers | Accepted (amended by 1039) |
| [1020](1020-a-files-next-sector-is-10-further-on-its-track-and-the-directorys-3.md) | A file's next sector is 10 further on its track and the directory's 3, one less after passing the track's end, or else the next free one upward; a file begins on the track nearest 18 that has a free sector and moves away from 18; the directory stays on track 18 | Accepted |
| [1021](1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md) | The head writes only with interrupts off, so ATN waits up to 11,168 cycles for a block and 213,856 for a track; work that writes is pending work made of steps, goes on at the step ATN dropped it in, and is whole before the drive takes or sends a data byte or takes other work | Accepted |
| [1022](1022-the-serial-bus-stands-before-the-channels-and-rs-channel-moves-to-fragment-b.md) | The serial bus's code stands at `$EF24`, before the channels, where none of its branches crosses a page; the vectors' defaults cut the span's 795 free bytes into 12 pieces, `tape_file` takes the 330 bytes at `$EDDA` and `rs_channel` moves to fragment B; `clrchn` stands behind `chrin`, not in the pool, and `cint` at `$FF5B` (amends 1004, 1011, 1015 and 1016) | Accepted (amended by 1032, 1033 and 1036) |
| [1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md) | `SAVE` writes one long and 80 short pulses after each of a block's two copies, whose first two are the end-of-data marker, leaders of 27,136 short pulses before each header and 6,656 before the program, and no silence (amends 1005) | Accepted (amended by 1040) |
| [1024](1024-an-errors-message-is-looked-up-before-a447-and-e38b-tests-for-no-error.md) | `IERROR` looks an error's message up in the 13 bytes before `$A447`, where a program enters with a message of its own, and `$E38B` holds the test that sends X with bit 7 set to `READY`; `ERRCLR` stays as the helper behind `TIMEND`, 8 bytes, and four `nop`s put the text's end at `$A462` (amends 1011 and 1013) | Accepted |
| [1025](1025-the-interrupt-runs-the-decks-motor-while-a-key-is-down.md) | The interrupt turns the deck's motor on while a key of the deck is down and `$C0` is 0, and off with `$C0` back at 0 when none is; a program or a transfer that writes another value to `$C0` has the motor to itself until the key goes up; the handler's part takes 13 cycles, and `irq_deck` stands in the bytes kept for [#12](https://github.com/NCodeGroup/c64-roms/issues/12) (amends 1004, 1005 and 1015) | Accepted |
| [1026](1026-a-check-an-emulator-can-answer-is-an-agents-work-on-vice.md) | A check that an emulator can answer is an agent's work, run on VICE's `x64sc` with `tools/vice.mjs` and this repository's own ROMs, and is never marked or labelled as a person's; only a check that needs real hardware is; the automated tests need no emulator (amends 1001) | Accepted (amended by 1027 and 1043) |
| [1027](1027-ci-plays-the-sample-disk-on-vice-before-a-change-lands.md) | CI's `build-and-test` job installs VICE from Ubuntu's archive as it runs and plays the sample disk on the ROMs it built with `tools/vice-sample-disk.mjs`, PAL and NTSC, so a change that breaks that can't land; `./build/test.ps1` runs no emulator, and nothing of VICE's enters the repository or a release (amends 1001 and 1026) | Accepted |
| [1028](1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md) | `tools/roms-compare.mjs`, which a person runs on ROMs they have beside this repository's, reports the lines it typed and the rows of text that differ, and no byte, checksum, address, error or time of a supplied ROM; its programs are the repository's and read no ROM; an agent never gives it another maker's ROM, and a report is a lead whose fix rests on a published description (amends 1001) | Accepted (amended by 1043) |
| [1029](1029-a-command-is-taken-by-its-first-letter-and-checked-before-a-write.md) | The drive's ROM takes `N`, `S`, `R`, `C` and `V` by their first letter, with what stands before the colon unread, in a command of 58 characters at most whose names lose the spaces at their ends; it makes every check before its first write; `S` takes several patterns, passes over locked and unclosed files and answers 01, `FILES SCRATCHED`, with the count; `V` reads every chain before it writes and erases the entries of unclosed files; error 34 is a missing colon or name, 30 a wrong count or a name no file can get, and 60, 62, 63 and 64 name a file's failures | Accepted (amended by 1035) |
| [1030](1030-an-open-tells-a-type-from-a-mode-by-its-letter-and-at-replaces.md) | An open reads each field behind the name by its letter, `S`, `P` or `U` for the type and `R`, `W` or `A` for the mode, in either order; `@` at the start of what stands before the colon replaces a closed file that isn't locked; without a mode channel 1 writes and any other reads, and without a type channel 1 makes `PRG` and any other `SEQ`; error 33 is a name no file can get, 60 a file never closed, 61 a byte for a channel that doesn't write, 63 a name in use and 64 a letter that is neither | Accepted |
| [1031](1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md) | A protocol's published minimum or maximum, such as one of the serial bus's, binds the party whose time it is and is no figure to match: a ROM keeps its own limits with no tolerance and gives up on the other party only after that party's maximum, however much later, and a typical value judges nothing (amends 1007) | Accepted |
| [1032](1032-acptr-reads-the-port-once-a-look-so-it-sees-a-clk-of-60-us.md) | `ACPTR` looks at the port with one read, 11 or 13 cycles, so it reads a talker that holds CLK 60 µs each way with the screen on, and a bit's 255 looks take 2,805 to 3,315 cycles; as the talker the KERNAL pulls CLK at most 58 cycles after the EOI answer ends; `serial.asm` takes 512 bytes at `$EF24` (amends 1016 and 1022) | Accepted |
| [1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md) | The tape has eight leases, 1,316 bytes: the four of ADR-1004 at their sizes and `tape_copy`, `tape_header`, `tape_load` and `tape_find` in the free pieces at `$E4B9`, `$E6AD`, `$E9AD` and `$F43B`, with RS-232's leases as they are and 61 bytes left before `$EF24`; a wrong parity bit, or pulses that are no byte, fail a copy; a block whose two copies fail sets bit 4, and bit 5 when the second copy's checksum is what failed; while no pulse comes, the reader looks at the STOP key each time timer B runs out, and nothing else ends the read; a whole `LOAD` or `VERIFY` leaves bit 6 clear (amends 1004, 1005, 1015 and 1022) | Accepted (amended by 1040 and 1042) |
| [1034](1034-the-drive-keeps-the-bam-in-140-bytes-of-ram-and-all-three-channels-write.md) | The drive's ROM keeps the BAM's 140 bytes at `$0260`, read from the disk when a change begins and held while a channel writes, so each of its three channels reads or writes and a fourth is error 70; a command or a name has 59 bytes at `$0200`, the header a write looks for 10 at `$0445`, a format's headers the buffer at `$0700`, and every variable the zero page, and the RAM's uses add up to 2048 bytes; a write for a BAM read from another disk is error 29 | Accepted |
| [1035](1035-a-sector-is-taken-on-the-disk-before-a-closed-file-holds-it.md) | A change of the disk writes the BAM before the write that closes or repoints an entry and after the write that erases one, so what it leaves unfinished is an entry that isn't closed or sectors taken for no file, which a validate removes; an open that writes puts its entry into the directory at once, a buffer is written when a byte comes for a full one, and a close writes the last sector, the BAM and the entry; a replace keeps the old file until its close; error 72 is an open with no entry or sector free, or a byte with no sector free; `I`, `N`, `V` and a reset leave a file that is written not closed, and closing channel 15 closes every channel (amends 1029) | Accepted |
| [1036](1036-issue-95-places-the-load-and-save-parameters-at-e1d4.md) | #95 places `basic_params` at `$E1D4`, and #119 the rest of the 303 bytes of I/O statements that ADR-1015 moves to `$E0F9`-`$E263`, so they leave `basic_io.asm` in two parts, 73 and 230 (amends 1015 and 1022) | Accepted |
| [1037](1037-a-split-sets-a-narrowed-storys-tier-by-the-criteria-once-the-maintainer-approves-it.md) | A split that narrows an issue it reuses, as `/decompose-issue` does, sets the narrowed story's tier by the tier criteria, which may give a lower tier than the issue had, once the maintainer approves it in the split, whose question names both tiers; nothing else lowers a tier (amends 1000 and 1002) | Accepted |
| [1038](1038-open-and-close-return-240-when-rs-232s-buffers-move-the-top-of-memory.md) | An `OPEN` or `CLOSE` that moves the top of memory for RS-232's buffers does its work and returns 240 with the carry set, and one that leaves it returns with the carry clear; BASIC takes 240 as success, and `$E0F9`, `$E1C1` and `$E1CC` do for BASIC's memory what its statements do (amends 1006) | Accepted |
| [1039](1039-the-homing-ends-on-phase-0-and-the-test-machines-head-follows-the-phase.md) | A homing steps outwards 90 half tracks and on until the stepper's phase is 0, the phase of track 1, a format's too, and the test machine's head rests where the phase is its half track's own, `halfTrack & 3`, staying for the opposite phase and against a stop (amends 1019) | Accepted (amended by 1041) |
| [1040](1040-a-countdown-follows-16-short-pulses-and-a-second-copys-search-ends-at-a-leader.md) | A countdown is nine bytes behind 16 or more short pulses in a row, so a block's bytes are never one, and a search that finds none goes on at the next such run; the search for a second copy ends at 256 short pulses in a row, the next block's leader, with bit 4 (amends 1023 and 1033) | Accepted |
| [1041](1041-vice-settles-where-the-homing-leaves-the-head-and-no-real-1541-is-asked-for.md) | VICE's answer settles where the homing leaves the 1541's head, on track 1 and then on track 18, recorded with its steps in the drive's annex, and no check on a real 1541 is asked for; a report from a real drive reopens the question (amends 1039) | Accepted |
| [1042](1042-buffer-take-moves-behind-read-stop-row-so-tape-file-has-its-270-bytes.md) | `buffer_take` stands at `$F6C7`, behind `read_stop_row`, and `line_ended` before `tape_file`, so the tape's lease has room for its 270 bytes right before the serial bus at `$EF0E`, with 8 to spare; fragment B has 50 bytes beyond its leases (amends 1004 and 1033) | Accepted |
| [1043](1043-a-check-is-a-persons-only-when-no-session-can-make-it.md) | Any session makes a check that an emulator can answer, and VICE's answer settles it, with no device asked for to confirm it unless the maintainer does; a check that needs something only the maintainer's machine has gets the label `needs-local` and is left to a session there; `needs-person` is for a device no emulator answers for, a decision, a setting or a credential; an issue that asks only for a check needs no plan; an agent gives `tools/roms-compare.mjs` another maker's ROM only when the maintainer asks it to there and names the files, and reads its report alone (amends 1026 and 1028, supersedes project-template 0099 in part) | Accepted |
| [1045](1045-the-drives-new-code-stands-behind-the-code-that-is-timed.md) | What the drive's writing adds stands behind the code that is timed: routines in `write.asm`, included last, and the status's messages behind it, with `bus.asm` held at `$C260` by a fill and a guard; `read_sector` there calls `fetch_sector` in `disk.asm` and keeps the disk's id | Accepted |
| [1046](1046-the-change-that-writes-reads-the-disks-id-and-write-sector-reads-nothing.md) | `write_sector` reads no sector to learn the disk's id: the change that calls it reads track 18, sector 0 before its first write, or gives the disk its id as a format does (amends 1018) | Accepted |
