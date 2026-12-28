# 1040. A countdown follows 16 short pulses, and a second copy's search ends at a leader

- **Status:** Accepted (amended by 1054)
- **Date:** 2026-12-27
- **Deciders:** The maintainers
- **Amends:** 1023, 1033

## Context

- Item 3 of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which
  has programs on tape use the published Datassette format, starts a block only at a first copy's countdown, `$89` to
  `$81`, and reads a second copy, `$09` to `$01`, only right after a first copy that failed.
- Item 5 of [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md), which fixes the
  gaps and leaders that `SAVE` writes, has `LOAD` and `VERIFY` find a copy by its countdown, whatever number of short
  pulses stands before it: a tape from another machine has 60 to 80 between the copies.
- Item 5 of [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which settles the
  tape's read path, gives a failed copy up at the byte that fails and has the search go on behind a countdown with a
  fault. Its consequences leave two cases to [#162][issue-162]. After a first copy that is given up at a byte, the
  search runs through the rest of that copy, where the bytes `$09` down to `$01` in a row read as the second copy's
  countdown. And nothing but STOP bounds the search for a second copy, so when its countdown can't be read, the search
  takes a later block's second copy for it.
- A reader that takes any nine bytes that count down for a countdown has the first fault at a block's start too: a
  search that begins inside a copy takes `$89` down to `$81` among its bytes for a block. A table of bytes that counts
  down can hold both runs.
- Each of the two cases left to [#162][issue-162] gives a wrong result. In the first, the read takes a block's own bytes
  for the second copy's countdown and fails a block whose second copy is sound. In the second, it returns a later
  block's bytes with no error.
- In the format of ADR-1005 a bit is a short and a medium pulse, in either order, and a byte begins with a long and a
  medium one. So the pulses of a block's bytes hold at most two short pulses in a row, and a longer run of them is a
  leader or a gap. ADR-1023 gives a leader 27,136 or 6,656 short pulses and the gap behind a copy 60 to 80.

## Decision

The reader looks for a countdown only behind a run of short pulses, and it gives a second copy up at the next block's
leader.

1. **A countdown** is nine bytes that count down from `$89` or from `$09`, the first of which begins with the long pulse
   behind 16 or more short pulses in a row. Nine such bytes anywhere else are bytes of a block. The reader counts the
   short pulses no further, so a gap of 60 and one of 80 read alike, and so does a leader of any length. Item 5 of
   ADR-1023 reads with that floor: a copy is found by its countdown behind 16 short pulses or more.
2. **When what stands behind the short pulses is no countdown,** or is not the one looked for, the search goes on at the
   next 16 short pulses in a row. That is where the search of item 5 of ADR-1033 goes on. So a search that begins inside
   a copy passes that copy, and a search for a first copy passes a second copy that the tape comes to first.
3. **The search for a first copy** ends only with the STOP key, as item 7 of ADR-1033 says.
4. **The search for a second copy** ends when 256 short pulses stand in a row, which only a leader holds. The block has
   then failed with bit 4 of the status alone, as item 6 of ADR-1033 gives a second copy whose pulses are no byte. The
   tape stands in that leader, so the next read finds the block behind it.

## Options considered

- **Any nine bytes that count down are a countdown.** A block that holds such bytes is misread when its first copy fails
  before them, and a search that begins inside a copy takes them for a block. Rejected.
- **Pass the rest of a failed copy by its length,** and look for the second countdown behind it. The reader would count
  the bytes of a copy it can't read, and one lost pulse puts the count off. Rejected.
- **Two short pulses in a row,** the most a block's bytes hold, as the floor. One wrong pulse in a byte makes three. 16
  need several wrong pulses side by side, and a gap of 60 with a fault in its middle still has 16 on each side.
  Rejected.
- **Give the second copy up at the first thing behind the gap that is no countdown.** A fault in the gap then loses a
  sound second copy. Rejected.
- **Give the second copy up at a first copy's countdown.** The reader has then read the next block's countdown, and the
  next read passes that block over. Rejected.

## Consequences

- A block's bytes are never taken for a countdown, whatever they are.
- A copy with fewer than 16 short pulses before its countdown is not found, and a second copy behind 256 or more is not
  read. No published description has either: the gap is 60 to 80 pulses and the shorter leader 6,656.
- A read finds a block when it begins 16 short pulses or more before the countdown, so a caller may let most of a leader
  pass between two blocks.
- A block whose second copy can't be found fails as one that can't be read, and the block behind it is still read.
- `tape_read_copy` in `roms/kernal/tape.asm` holds the rules, [kernal.md](../designs/own-roms/kernal.md#the-tape)
  describes them, and `tools/roms-kernal-tape-read.test.mjs` tests them.

## References

- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md): Programs on tape
  use the published Datassette format, and data files are left out.
- [ADR-1023](1023-save-writes-a-gap-after-each-copy-and-leaders-of-27136-and-6656-pulses.md): `SAVE` writes a gap after
  each copy of a block, and leaders of 27,136 and 6,656 pulses.
- [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md): The tape's read path gets
  four more leases, and its status and its STOP check are settled.
- [Issue #162](https://github.com/NCodeGroup/c64-roms/issues/162), which builds the read of a block.

[issue-162]: https://github.com/NCodeGroup/c64-roms/issues/162
