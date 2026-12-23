# 1024. An error's message is looked up before `$A447`, and `$E38B` tests for no error

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** The maintainers
- **Amends:** 1011, 1013

## Context

- Two published programs enter BASIC's error routine in its middle, and
  [ADR-1011](1011-a-routine-starts-at-its-published-address-and-basics-six-long-stretches-are-shortened.md) leaves it to
  #96 to arrange `IERROR` so that `$A447` and `$A462` hold what they expect.
- Leemon's "Adding New Keywords to BASIC" says on page 198 to set `$22` and `$23` to the address of a message of one's
  own and to enter at `$A447`. Its listing, on page 207, stores the low byte and then the high one and jumps, so A holds
  the high byte there. The text asks for nothing in A.
- The BASIC extension of *Your Commodore* issue 16, page 66, prints a message such as `?ARRAY NOT FOUND` and jumps to
  `$A462`, "PRINT 'IN...'". Its messages don't hold the word `ERROR`.
- With `ERRCLR` as ADR-1011 has it, `$A447` falls on the `asl a` that starts the look-up in the message table, which
  overwrites the address the program has set.
- `$A447` is 13 bytes behind `IERROR`, which follows the `jmp ($0300)` at `$A437`. The look-up, from `txa` to the second
  `sta`, takes 13 bytes, and the `bmi READY` for an X with bit 7 set takes 2 more.
- `$E38B`, the default of `$0300`, has 9 bytes of room up to `$E394`.

## Decision

`IERROR` is the look-up of the message and nothing else before `$A447`, and the stub at `$E38B` tests X.

1. **`IERROR`, at `$A43A`, looks the message up:** `txa`, `asl a`, `tax`, and the two bytes of the address from `ERRTAB`
   to `INDEX1`, 13 bytes. At `$A447` the channels are cleared, and the new line, the `?` and the message follow. A
   program that enters there needs `$22` and `$23` alone, whatever A holds.
2. **The stub at `$E38B`, the default of `$0300` by ADR-1014, is `txa`, `bmi`, `jmp IERROR` and `jmp READY`,** 9 bytes: X with bit 7 set goes to `READY` with
   no message. It takes the place of the `bmi READY` in `IERROR`.
3. **`ERRCLR` is `jsr $FFCC`, `lda #0`, `sta CHANNL` and `rts`,** 8 bytes at `$BF52`, with `LINOUT` behind it. Nothing
   behind `$A447` needs the error's number, so `ERRCLR` doesn't keep X.
4. **`TYPERR` stands at `$A462`,** behind four `nop`s that the message's loop runs into when it ends. It resets the
   stack, prints `  ERROR` and goes on to the line's number and `READY`, at `$A474`, with no byte to spare.

## Options considered

- **The test for bit 7 in `IERROR`, and `$A447` on the last `sta` of the look-up.** It works for the listing, whose A
  holds the high byte, and stores a wrong address for a program that sets `$23` first, as page 198 allows. Rejected.
- **The channels cleared in the stretch itself, without `ERRCLR`.** With the look-up first, the 7 bytes fit in place of
  `jsr ERRCLR` and the four `nop`s, to the byte. ADR-1011 weighs a change in place against the helper and takes the
  helper, and both do the same for a program. Not taken, so ADR-1011's choice stands; it costs 8 bytes of the 31 that
  end BASIC's ROM and frees none that a story needs.
- **The look-up in a helper behind `TIMEND` too.** It takes 13 more of those bytes for nothing. Rejected.

## Consequences

- A program that hooks `$0300` and goes on at the address it found there gets the test of bit 7. One that jumps to
  `IERROR` itself with bit 7 set gets a wrong message; no source shows one.
- `ERRCLR` and `LINOUT` take 16 of the 31 bytes from `$BF52` to `$BF70`, where
  [ADR-1013](1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md) counts 19, and 15 stay free.
- `tools/roms-basic-main-loop.test.mjs` enters at `$A447` with the address's bytes stored in either order, and at
  `$A462` and `$E38B`.

## References

- Issue [#96](https://github.com/NCodeGroup/c64-roms/issues/96) and [basic.md](../designs/own-roms/basic.md#errors),
  which describes the routine.
- [ADR-1014](1014-every-vector-takes-its-published-default-and-028f-gets-a-vector-that-leads-to-eb48.md), which gives
  `$0300` the default `$E38B`.
- [ADR-1013](1013-basics-rom-ends-with-sqr-at-bf71-and-the-kernals-begins-with-stold.md), which places the two helpers.
- Read on 2026-12-23: Sheldon Leemon, "Adding New Keywords to BASIC", *COMPUTE!'s Second Book of Commodore 64* (1984),
  <https://archive.org/details/COMPUTES_Second_Book_of_Commodore_64_1984_COMPUTE_Publications>, page 198 from its
  scanned text and page 207 as an image; *Your Commodore* issue 16,
  <https://archive.org/details/Your_Commodore_Magazine_16>, page 66 as an image.
