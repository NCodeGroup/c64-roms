# 1047. An NMI reads `$DD0D` once, and `rs_nmi` enters the default handler behind its read

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1006

## Context

- Item 3 of [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md),
  which runs RS-232 from CIA 2's NMI, has the channel's handler, `rs_nmi`, read `$DD0D` and, when bit 7 is 0, restore
  the registers it saved and jump to `nmi_default` at `$FE47`, so that RESTORE works while a channel is open.
  `nmi_default` reads `$DD0D` too, which lets CIA 2's line go when no handler of a program's own served the NMI
  ([kernal.md](../designs/own-roms/kernal.md#interrupts)). With that jump, an NMI that CIA 2 didn't raise reads the
  register twice while a channel is open.
- A read clears the register, and an interrupt sets its bit there whether the mask lets it through or not (the
  *Commodore 64 Programmer's Reference Guide*, Commodore, 1982, "PRG", page 433). The 6502 notes a falling edge on its
  NMI line in "an internal flag" and serves it when the next instruction begins (the *MCS6500 Microcomputer Family
  Programming Manual*, MOS Technology, January 1976, "PM", page 142), and an instruction with an absolute address
  reads its data in its fourth cycle (PM, page 60). Both were read on 2026-12-28.
- So when timer A runs out behind the first read and before the second read's fourth cycle, too late for its NMI to
  come before that read, the second read clears the timer's bit. The NMI that the edge brings finds bit 7 at 0 in
  `rs_nmi` and goes the way of RESTORE's, nothing writes the next bit of the character on its way, and the bit on the
  line lasts two lengths ([issue #287](https://github.com/NCodeGroup/c64-roms/issues/287)).
- The test machine counts an instruction's cycles on the timers when the instruction ends
  ([simulator.md](../designs/own-roms/simulator.md#cias)), so a timer never runs out there inside the instruction that
  reads the register, and the loss shows only to a test that counts the timers up to the read itself.
- VICE's `x64sc` is exact to the cycle. On VICE 3.7.1, on 2026-12-28, a program sends 200 characters at 1200 baud and,
  while they go, enters the NMI's code at `$FE43` back to back, as an NMI that no CIA raised does, with CIA 2's timer B
  counting timer A's underflows (PRG, page 435). 200 characters are 2,002 bits' lengths. On the ROMs of `main` at
  `fc5d31e` the count is 2,050 to 2,058 in five runs on a PAL machine and 2,044 to 2,057 in five on an NTSC one. On
  the ROMs of `main` at `fc5d31e` with this change it is 2,002 in each of five runs on either.
- `$FEBC`, where the default handler ends, and a cartridge that it enters through `($8002)` find A, X and Y on the
  stack, pushed in that order ([kernal.md](../designs/own-roms/kernal.md#interrupts)).

## Decision

One NMI reads `$DD0D` once. `nmi_default` pushes A and reads the register, and pushes X and Y behind that, from the
label `nmi_passed` on. `rs_nmi`, which has pushed A and read the register, jumps to `nmi_passed` when bit 7 is 0. In
item 3 of ADR-1006 that stands in place of the jump to `nmi_default` at `$FE47` with the registers restored; the rest
of that record stands.

1. **The stack is the same.** A, X and Y lie on it in that order by either way in, so `$FEBC` and a cartridge find
   what the Context says they find.
2. **`$FE47` stays the default of `$0318`,** and `nmi_default` reads the register for an NMI that comes to it
   there. `CHROUT`'s test of `$0318` against `$FE47` and a program's handler that goes on to `$FE47` or to `rs_nmi`
   work as ADR-1006 has them.
3. **Code that is added to `rs_nmi`,** such as the receiver's, acts on the bits of the one value that the handler
   read, and reads the register nowhere else.
4. **The bytes.** `rs_nmi` takes 97 bytes of its lease's 300, one less than with the jump to `$FE47`, and `rs_io`
   stands one byte lower. `nmi_default` keeps its 38 bytes, so `tape_text` stays at `$FEE8`.

## Options considered

- **`nmi_default` reads before it pushes X and Y, and `rs_nmi` enters behind the read.** Chosen. One place pushes the
  registers, no byte is added, and no address that a program uses moves.
- **`rs_nmi` pushes X and Y too and enters behind the pushes and the read,** as the issue proposes. `nmi_default`
  stays as it is, at 3 more bytes of `rs_nmi`, and two places push the registers in an order that `$FEBC` relies on.
  Rejected.
- **`nmi_default` acts on the value it reads.** The default handler, which also serves a program's own CIA 2
  interrupts, would hold RS-232's sender. Rejected.
- **No read in `nmi_default`.** An NMI of CIA 2 that comes to the default handler would leave the line low, and a
  line that stays low brings no further NMI, RESTORE's included (PM, page 143). Rejected.
- **Both reads stay.** A press of RESTORE while the channel sends can cost the other end a character. Rejected.

## Consequences

- RESTORE's NMI clears no bit of the register behind the handler's one read, so it stretches no bit of a character on
  its way: the count on VICE in the Context shows that on an emulator that is exact to the cycle.
- `tools/roms-kernal-rs232-send.test.mjs` holds the rule on the test machine. Its test counts CIA 2's timers up to the
  cycle of each read of `$DD0D`, presses RESTORE at every part of a bit while 100 bytes go out, and checks that the
  reads are as many as the NMIs and that every byte arrives.
- RESTORE's edge that comes while CIA 2 holds the NMI line low is no edge of its own (PM, page 143, on several sources
  on that line): `rs_nmi` serves the NMI as CIA 2's, and the press does nothing. This record leaves that as it is.
- [kernal.md](../designs/own-roms/kernal.md#rs-232) describes both handlers and gives the leases' bytes.

## References

- [Issue #287](https://github.com/NCodeGroup/c64-roms/issues/287).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 433 and 435.
- The MCS6500 Microcomputer Family Programming Manual,
  <https://archive.org/details/mos_microcomputers_programming_manual>, pages 60, 142 and 143.
