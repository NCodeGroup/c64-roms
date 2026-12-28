# C64 ROMs: the Comparison

An annex of [the ROMs' design](../own-roms.md). It says how a person who has Commodore's ROMs finds where these ROMs
differ from them, with `node tools/roms-compare.mjs`, and how to share what it finds. The tool types the same programs
on both sets, each on a [test machine](simulator.md) of its own, and prints the rows of the screen that differ. It also
[swaps a tape](#the-tape) between them: it saves a program with each set and loads each tape with both, as it was
written and [off its speed](#a-tape-off-its-speed).
[ADR-1028](../../decisions/1028-a-comparison-records-what-was-typed-and-shown-and-nothing-else-of-a-rom.md)
decides what the report holds: the typed lines and the text they leave, and nothing else of a supplied ROM.
[ADR-1052](../../decisions/1052-the-comparison-swaps-a-tape-and-says-which-set-loaded-it.md) adds which set loaded which
tape, and [ADR-1059](../../decisions/1059-the-comparison-also-plays-each-tape-off-its-speed.md) at which multiples of the
lengths of its pulses.

## Running It

1. Build this repository's ROMs with `./build/build.ps1`.
2. Keep your ROM files outside the repository's folder: the tool takes none from inside it, so that no commit takes one
   in. It reads the files where they are, and copies and writes nothing.
3. Name them:

```shell
node tools/roms-compare.mjs --kernal ~/roms/kernal.bin --basic ~/roms/basic.bin --dos1541 ~/roms/1541.bin
```

| Option | Takes |
| --- | --- |
| `--kernal <file>` | The KERNAL ROM, 8192 bytes |
| `--basic <file>` | The BASIC ROM, 8192 bytes, needed with the KERNAL's, because each calls the other at addresses of its own |
| `--dos1541 <file>` | The 1541's ROM, 16384 bytes. Without it, the drive of both machines runs this repository's |
| `--ntsc` | NTSC machines. PAL without it |
| `--tapes` | Both sets also read [the made tapes](#the-made-tapes), which takes about a minute more |

Without `--tapes` it takes a minute or two, most of it for the tape, up to about twice that when a set reads few of the
tapes that run off their speed. It exits 0 whether the ROMs differ or not, and 1 when a file is missing, has another size
or lies inside the repository, or when the supplied ROMs don't come to `READY.` on the test machine.

There is no option for a character ROM, because its glyphs are its bytes, and none for a program of your own, because a
program can read a ROM and print it.

A person runs the comparison, with ROMs they have, or a maintainer has an agent run it, as the next section says.

## When an Agent Runs It

An agent runs it on another maker's ROMs only on the maintainer's own machine, and only when the maintainer asks for the
run in that session ([ADR-1043](../../decisions/1043-a-check-is-a-persons-only-when-no-session-can-make-it.md), by which
a check is a person's only when no session can make it). An issue, a comment or a plan is no such request.

- **The files.** The maintainer names each one, and the agent hands its path to the tool. It doesn't open, copy,
  measure, hash or compare the files by any other means, and never looks for a ROM. When the tool refuses a file, the
  agent passes the tool's message on in the session, and the maintainer names another.
- **The tool.** `tools/roms-compare.mjs`, its programs and the test machine are those of the default branch, so that no
  unreviewed change reads a supplied ROM.
- **The report.** The agent reads it and files it as [Sharing It](#sharing-it) says, with no path or file name of a ROM.
  The numbers printed on the chips come from the maintainer.
- **The session.** It runs the tool itself: no step of a plan, no test and no CI job does.

An issue that asks for a run waits for a session on that machine: it has the label `needs-local`, and a session in the
cloud leaves it alone. A session there that takes the issue asks the maintainer for the files when nobody has named them
in the session.

## The Report

For each program that differs, the report gives its name, its lines, and for each line typed on a cleared screen the
rows that differ, with both texts. These are the first lines of one, from a BASIC ROM of this repository's with a letter
changed:

```text
C64 ROMs beside supplied ROMs, on PAL test machines
The supplied machine's drive runs this repository's 1541 ROM.

error messages
  HELLO
    row  3  C64 ROMs |?SYNTAX  ERROR
            supplied |?SINTAX  ERROR
```

- A key is in braces, as listings write it: `{return}`, `{left}`, `{pi}`. What follows a `{return}` is typed ahead: a
  further line, or the answer to an `INPUT` or a `GET`.
- `{rvon}` and `{rvof}` stand around reversed characters, and a character that ASCII lacks is its screen code, such as
  `{$1C}` for the pound sign.
- "did not come back to wait for a key" means that the program ran on or stopped the machine, or that a line that reads
  a tape still waited ten seconds behind its last pulse. The report doesn't say where, because that would name an
  address and an instruction of the ROM, and the lines behind it aren't typed.

### The Tape

Behind the programs that differ, every report says which set loaded which tape, also when nothing differs:

```text
a program swapped on tape
  saved by the C64 ROMs:      loaded by the C64 ROMs, loaded by the supplied ROMs
  saved by the supplied ROMs: loaded by the C64 ROMs, loaded by the supplied ROMs
```

- "loaded" means that `LIST`, typed behind the `LOAD` on a machine that held no program, showed the program's lines, and
  "NOT loaded" that it didn't. Where one set alone fails, the rows that differ, further up, show its error.
- "loaded by the supplied ROMs" in the first line says that the supplied KERNAL reads a tape that `SAVE` wrote here, and
  "loaded by the C64 ROMs" in the second the reverse. The other two are each set's own tape. When a set doesn't load
  that one, the test machine may lack what the ROM needs, and the swap says nothing of the format.
- "no tape" stands for a set that didn't come back from its `SAVE`.
- A line typed to load a tape, or behind that, whose rows differ names the tape, such as
  `LOAD "THIRD" (the tape of the supplied ROMs)`.

### A Tape off Its Speed

Behind those lines, a table says which set loaded which tape while the tape ran fast or slow, also when nothing differs.
This is the one of this repository's ROMs beside themselves:

```text
a program swapped on tape, with each pulse at a multiple of its length
  multiple            0.70 0.75 0.80 0.85 0.90 0.95 1.00 1.05 1.10 1.15 1.20 1.25 1.30 1.35 1.40
  the tape of the C64 ROMs, loaded by
    the C64 ROMs       yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes
    the supplied ROMs  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes
  the tape of the supplied ROMs, loaded by
    the C64 ROMs       yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes
    the supplied ROMs  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes  yes
```

- Each column is a multiple of the length that the set which saved the tape gave each pulse: below 1.00 the tape runs
  fast, and above it slow.
- "yes" means that `LOAD "FIRST"` and `LIST`, typed on a machine that has just started, showed the program's lines, and
  "NO" that they didn't, whether the set printed an error, passed the program or never came back.
- Where a set's "NO" begins is where its reader stops, to a twentieth of the lengths. A set that has "yes" up to an end
  of the table may read further.
- A column with "NO" for the C64 ROMs and "yes" for the supplied ones is a tape that a C64 reads and these ROMs don't.
- The rows of the screen that differ off a tape's speed aren't in the report, and the count of the programs that differ
  at its end leaves them out.

The report holds nothing else of a tape that a set saved: no pulse, no count or time of them, and no byte.

### The Made Tapes

With `--tapes`, both sets also read seven tapes that the tool makes
([ADR-1058](../../decisions/1058-the-comparison-has-both-sets-read-tapes-it-made.md), by which a report names such a
tape by the repository's name for it). Each holds the programs of the tape that these ROMs' `SAVE` wrote in the swap,
written anew by [the test machine's encoder](simulator.md#the-tape-format), and both sets read it with the lines they
read a saved tape with. A supplied KERNAL that doesn't read all of the tape of these ROMs may read one of these, and
which it reads is a lead to what its reader needs of a tape:

| Made | Its layout |
| --- | --- |
| as SAVE lays it out | 80 short pulses behind each copy's long one, a silence of 393,339 cycles before each block, and the encoder's pulses of 360, 524 and 688 cycles |
| with the lengths SAVE writes most | The first, with pulses of 364, 518 and 688 cycles |
| with a pulse fewer behind a block | The first, with 79 short pulses behind a block's second copy |
| without a silence before a block | The first, with no silence |
| with pulses of 384, 528 and 688 | The first, with pulses of those cycles |
| as SID Preservation gives it | 80 and 79 short pulses, a silence of 400,000 cycles before a program and one of 340,000 before the end-of-tape block, and pulses of 384, 528 and 688 cycles |
| as the C64-Wiki gives it | 60 short pulses behind each copy's long one, 6,656 before the end-of-tape block, no silence, and pulses of 360, 524 and 688 cycles |

A silence lengthens the last pulse of the block before it, as on a tape that `SAVE` writes
([kernal.md](kernal.md#the-tape)). The one before a tape's first block is a pulse of its own. The test machine's deck
keeps no time before the first edge of a recording ([simulator.md](simulator.md#the-tape-deck)), so the tape that these
ROMs saved in the swap lacks the silence before a header, and the made tapes laid out as `SAVE` does have it.

In the report a made tape stands where a saved one does: as `made as SID Preservation gives it:` in the lines that say
who loaded which tape, and as `(the tape made as SID Preservation gives it)` behind a typed line whose rows differ.
`no tape` stands for each of them when the decoder doesn't find the programs on the tape of these ROMs. Nothing of the
tape that the supplied ROMs saved goes into a made tape. A supplied KERNAL can read a made tape with one line and miss a
block of it with another, so count the lines that differ on PAL and on NTSC. `tools/roms-compare-tapes.mjs` holds the
layouts and names the source of each number, and `tools/roms-compare-tapes.test.mjs` checks each layout with the test
machine's decoder and that these ROMs read every made tape. A made tape is read as it is made, and is in no table of
multiples.

## Sharing It

File an issue with the report in a fenced block. Add the numbers printed on the ROM chips when you know them, because
Commodore made more than one revision of the KERNAL and of the 1541's ROM. Attach no ROM file, and nothing made from
one.

A report is a lead, not a source. A fix, and the test that holds it, rest on a published description of what a C64 does,
as [the provenance rules](../own-roms.md#provenance) say. When there is none, the maintainers decide on the issue.

## The Programs

`tools/roms-compare-programs.mjs` holds them: numbers, arithmetic, functions, strings, `PRINT`'s columns, variables and
arrays, the bytes free, the error messages, loops, branches, `DATA`, `INPUT`, `GET`, `STOP` and `CONT`, `LIST`, the
screen editor, a disk's directory, programs and files, and a program on tape. The disk is made for them and holds two
short programs.

The tape's program is saved twice, as type `$01` and as type `$03` with the end-of-tape block behind it. The lines that
read the tape load the first, compare the second with it and search for a name that isn't there. The tape is wound back
before each of them. The tool presses the deck's keys, a second behind the line, so both sets print their prompt, and
holds the Commodore key while the line reads, which ends the wait behind `FOUND` ([kernal.md](kernal.md#the-tape)). The
lines for a tape off its speed, `atMultiples`, load the first by its name, so that a set that misses it doesn't load the
second, whose lines are the same, in its place.

A program added there reads no ROM, and prints nothing that differs on every run or by choice:

- It holds no `PEEK`, `POKE`, `SYS`, `USR` or `WAIT`, so that it reads no ROM.
- When it opens a drive's command channel, secondary address 15, it does so with no command or with `I0` and writes
  nothing to it, so that it sends the 1541 no `M-R`, which reads the drive's ROM.
- It prints no time that the clock has counted, as `TI` and `RND(0)` give one. `TI$`, printed at once after the program
  sets it, shows the time it set.
- It prints none of the texts that name the maker, BASIC's banner and the drive's status 73
  ([ADR-1003](../../decisions/1003-the-roms-print-ncode-groups-name.md) has the ROMs print NCode Group's name).
- It writes nothing to the disk. One that uses the tape saves in its `saved` lines, reads in its `typed` ones, has a
  `LIST` among those, and keeps each numbered line within a row of the screen, so that `LIST` shows it as typed. Its
  `atMultiples` are a `LOAD` of the first name it saves and a `LIST`.

`tools/roms-compare-programs.test.mjs` checks the first two of these and what the last says of a tape in each line's
text as typed. `tools/roms-compare.test.mjs` and, for a program on tape, `tools/roms-compare-tape.test.mjs` check that
every line comes back on this repository's ROMs, and the latter that each of the two tapes loads, also at 0.7 and 1.4
times its length. A word that the editing keys compose on the screen, such as one with a letter deleted from it, is for
the review of the program.

## What It Doesn't Show

- Differences in timing, colour, sound, memory, the character set and machine code's entry points. The
  [timings](timings.md) and the [published addresses](addresses.md) have checks of their own.
- What a real deck does to a tape: the test machine's gives back each pulse as it was written, or every pulse at one
  multiple of its length, and a tape from another C64 is worn, or changes its speed as it runs.
- What the test machine doesn't model, such as an undocumented opcode: a ROM that needs it doesn't come back.
