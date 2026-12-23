# 1025. The interrupt runs the deck's motor while a key is down, and `$C0` holds it back

- **Status:** Accepted
- **Date:** 2026-12-23
- **Deciders:** The maintainers
- **Amends:** 1004, 1005, 1015

## Context

- The computer powers the Datassette's motor, so F.FWD, REWIND and PLAY turn no tape while bit 5 of `$01` is 1. Item 5
  of [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md), which has
  programs on tape use the published format, says how a transfer drives that bit, and nothing says what it is outside
  one.
- [*Mapping the Commodore 64 & 64C*][mapping] says it at locations 1, 192 (`$C0`) and 59953 (`$EA31`), read on
  2026-12-23. The 60 hertz interrupt keeps the "tape motor interlock", `$C0`. With no button of the recorder down it
  turns the motor off and writes 0 to `$C0`. With one down and `$C0` at 0 it turns the motor on. A program that wants
  the motor writes another value to `$C0` while a button is down, and then switches bit 5 itself.
- C64-Wiki's [Zeropage][wiki] calls `$C0` a flag, "Cassette motor 0 = off, 1 = on", and doesn't say who writes it.
- Bit 5 at 0 runs the motor: the wiki, the Programmer's Reference Guide, page 321, and the book's text on location 1
  say so. One line of the book's list of the register's bits says the opposite.
- The Creative Computing benchmark is 0.27 seconds below its limit on PAL, which is 35 cycles in each interrupt
  ([timings.md](../designs/own-roms/timings.md#basics-speed)).
- Item 2 of [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which leases
  the KERNAL's free bytes to the tape and RS-232, keeps `$E9BB` to `$EA30` and `$EA74` to `$EA80` free of device code
  for [#12][issue-12], and
  [ADR-1015](1015-the-kernals-regions-hold-the-published-addresses-and-add-up-to-8192-bytes.md), which lists the
  KERNAL's regions, gives `$E544` to `$EA30` to `screen.asm`. [#12][issue-12] is closed, and its addresses are placed.

## Decision

The interrupt handler runs the deck's motor as *Mapping the Commodore 64 & 64C* describes, and a transfer on the tape
sets `$C0`.

1. **Every interrupt** looks at bit 4 of `$01`. At 1, no key is down: bit 5 becomes 1 and `$C0` becomes 0. At 0, a key
   is down: with `$C0` at 0, bit 5 becomes 0; with any other value, neither changes. The other bits of `$01` stay as
   they are.
2. **A transfer** writes a value other than 0 to `$C0` as it begins, in `tape_start`. So the motor that `tape_end`
   turns off stays off while the key is still down, and the interrupt writes 0 once the key is up. `LOAD` and `VERIFY`
   from tape begin and end their transfers with the same two routines.
3. **The common case,** no key down and the motor off, stands in the handler and takes 13 cycles, the write of 0 to
   `$C0` included. The rest is `irq_deck`, which stands before the handler, in the free bytes behind `screen.asm`.
   Both are in `roms/kernal/irq.asm`.
4. **Item 2 of ADR-1004** keeps no bytes for [#12][issue-12], so the handler's part of the deck stands there. The leases
   stay as they are.

## Options considered

- **Leave the motor off outside a transfer.** A tape can't be wound without a program that switches bit 5, and a
  person who presses REWIND sees nothing happen. Rejected.
- **Run the motor and keep no `$C0`.** After a `SAVE` the tape would run on until the person presses STOP, and a
  program could not hold the motor while a key is down, as the book says it can. Rejected.
- **Write 1 to `$C0` whenever the motor runs,** as the wiki's words can be read. The interrupt would then hold itself
  back, and a program that turns the motor off would find it off at the next interrupt, where the book says that the
  interrupt turns it on again. Rejected.
- **Call one routine from the handler in every case.** It takes about 11 cycles more in each interrupt, a third of
  what the benchmark leaves. Rejected.
- **Put `irq_deck` in `kernal/pool.asm`.** It would stand among the leases of the tape and RS-232, which need those
  bytes. Rejected.

## Consequences

- PLAY, F.FWD and REWIND turn the tape at the prompt and while a program runs, unless the program keeps interrupts off
  or takes them over without going on to `$EA31`.
- `$C0` is no free byte for a program that leaves the interrupt on: it is 0 at most a jiffy after it is written, unless
  a key of the deck is down.
- Measured with this change, on 2026-12-23, the benchmark is 0.16 seconds below its limit on PAL, about 21 cycles in
  each interrupt ([timings.md](../designs/own-roms/timings.md#basics-speed)), so a longer handler has that much left.
- `SAVE` starts the motor up to a jiffy before its transfer begins, as the key goes down. The tape holds no pulse of
  it.

## References

- [Issue #178](https://github.com/NCodeGroup/c64-roms/issues/178).
- [*Mapping the Commodore 64 & 64C*][mapping], Sheldon Leemon (COMPUTE! Publications), locations 1, 192 and 59953.
- C64-Wiki, [Zeropage][wiki], and the Programmer's Reference Guide,
  <https://archive.org/details/c64-programmer-ref>, page 321.
- [kernal.md](../designs/own-roms/kernal.md#interrupts), and the tests in `tools/roms-kernal-irq.test.mjs` and
  `tools/roms-kernal-tape.test.mjs`.

[issue-12]: https://github.com/NCodeGroup/c64-roms/issues/12
[mapping]: https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt
[wiki]: https://www.c64-wiki.com/wiki/Zeropage
