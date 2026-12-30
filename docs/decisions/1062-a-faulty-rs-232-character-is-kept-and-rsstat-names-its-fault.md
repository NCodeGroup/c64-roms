# 1062. A character received with a fault is kept, and RSSTAT says what was wrong

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** The maintainers

## Context

- Items 1 and 5 of
  [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md), by which RS-232
  runs from CIA 2's NMI, have the channel take 5 to 8 data bits, one or two stop bits and no, odd, even, mark or space
  parity, give RSSTAT, `$0297`, its bits, and read a low stop bit as a framing error and one behind zeros as a break.
  They don't say whether a character with a fault goes into the buffer, or when RSSTAT gets its bits.
- The Commodore 64 Programmer's Reference Guide ("the guide") says that the unused bits of a character with fewer than 8
  data bits are 0 (page 353), that mark and space parity mean "parity check disabled" (page 351), and that a read of the
  status clears it (page 356). Sheldon Leemon's *Mapping the Commodore 64 & 64C* says of the KERNAL's routine that
  takes a received character: it "checks for a Receive Buffer Overrun, stores the byte just received in the RS-232
  receive buffer, and checks for Parity Error, Framing Error, or Break Detected Error" (page 226), and of a break:
  "execute a GET#2 to see what is being sent" (page 65). Neither says what is checked of two stop bits, which bits a
  break sets beside bit 7, or how a program tells which character a bit is for. Both were read on 2026-12-29.
- The guide names `$AA`, `RIDATA`, the receiver's byte assembly, `$AB`, `RIPRTY`, its parity bit storage, and `$A8`,
  `BITCI`, its bit count (page 358), and gives none of their values. The tape uses `$AB` too, and no transfer
  on it goes with a character that is being received, since it holds CIA 2's interrupts off.
- An interrupt leaves the CPU's decimal mode, in which `ADC` and `SBC` work on decimal digits, as the program has it:
  only `CLD`, `PLP`, `RTI` and `SED` change its flag (the *MCS6500 Microcomputer Family Programming Manual*, page 26).
- The RS-232 leases of fragment B hold 720 of their 750 bytes with a receiver of 8 data bits alone, and 50 spare bytes
  stand behind them, which item 4 of
  [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md), which says what a story does
  when a lease is outgrown, lets a story use. `rs_tables` has 11 free bytes behind it.
  [#325](https://github.com/NCodeGroup/c64-roms/issues/325), which has the channel go on receiving behind a hold-off,
  needs bytes too.

## Decision

A character that arrives goes into the buffer whatever is wrong with it, and the NMI that stores it sets the bits of
RSSTAT that say what was wrong.

1. **Kept.** A character with a wrong parity bit, a low stop bit or both is stored as its data bits were read, and a
   break is stored as one character of 0, as Leemon's account has it. A full buffer alone loses one, and RSSTAT then
   gets the character's own faults with bit 2, the overrun.
2. **The faults.** A wrong parity bit sets bit 0. A low stop bit sets bit 1, framing, and with data bits that are all 0
   bit 7, break, too. Each is judged by itself, so a break sets bit 0 as well under odd parity, whose parity bit for
   zeros is 1. Mark's and space's bit is received and not judged. These are the project's own readings where the
   Context names no source.
3. **Two stop bits.** The receiver looks at the first and waits for the next start bit from its middle on. So a channel
   with two stop bits also receives characters that have one.
4. **After a break,** or any low stop bit, the receiver waits as behind every character: a start bit is a falling edge
   of Sin, so none comes before the line has gone high. A break gives one character however long it lasts.
5. **The places.** `BITCI` says which bit the next sample is, with the same values in every format, as `BITTS` does for
   the sender by [ADR-1053](1053-bitts-counts-down-from-11-in-every-rs-232-format.md): `$41` is the start bit, then the
   word length plus 1 down to 2 are the data bits, 1 is the parity bit, or the stop bit in a format without one, and 0
   is the stop bit behind a parity bit. The parity is made bit by bit in bit 7 of `RIPRTY`. The word length is read from
   `$0298` with the start bit, the choice of odd or even from `$0294` with it, and whether there is a parity bit behind
   the last data bit.
6. **The timing.** The receiver's part of the handler reads each sample first, with the same instructions, so a sample's
   time doesn't depend on the format, and it lets FLAG's interrupt through before it works on the character. What a
   format needs stands behind the sample, so the handler's timing is the one ADR-1006 gives it.
7. **The room.** `rs_nmi` takes 350 bytes, its lease's 300 and the 50 spare ones of fragment B. The way back to waiting
   for a start bit is a routine of its own, `rs_listen`, in `rs_channel`, which has 279 of its 280 bytes. 16 bytes stay
   free behind `rs_io` and 11 behind `rs_tables` for #325, whose release of a hold-off can call `rs_listen`.
8. **Decimal mode.** A program in decimal mode opens the channel, sends and receives as any other, and keeps that mode.
   `rs_nmi` ends the mode before its sums, and its `rti` gives it back. `rs_open` ends it for the sum that makes the
   length of a bit and gives it back. `rs_chrout` takes the 1 off the timer's latch with `dey`, which counts in binary
   in either mode.

## Options considered

- **Keep the character and set the bits when it is stored.** Chosen. A program that reads `ST` behind the character
  finds its fault, and one that doesn't care gets every byte, as the published account has it.
- **Drop a character with a fault.** The program would find a fault and no character, and lose count of what was sent.
  Rejected, since the published account stores the byte.
- **Set bit 0 at the parity bit's sample.** It saves the byte that holds the fault up to the stop bit. The bit would
  come a bit's length before the character, so a program that empties the buffer could read and clear it before the
  character is there. Rejected.
- **Collect the whole frame and work it out behind the stop bit.** Fewer bytes, but a loop over the data bits in the one
  interrupt that has the least time before the next character. Rejected.
- **Leave out mark and space parity,** the second of the capabilities that item 3 of
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which leases the KERNAL's
  free bytes, drops when a lease is outgrown. The spare bytes are enough. Rejected.
- **Check both stop bits.** The receiver would be ready for the next start bit half a bit before it, in place of one and
  a half, and would lose characters of a peer that sends one stop bit. Rejected.
- **Leave decimal mode to the program,** which would end it before each call and while the channel runs. It saves a few
  bytes, but an interrupt comes at any place in a program, so one sum in that mode could spoil a character. Rejected.

## Consequences

- Every format that ADR-1006 accepts is received. `tools/roms-kernal-rs232-receive-format.test.mjs` holds the 40
  formats, each with characters both ways at once, and the status.
- `tools/roms-kernal-rs232.test.mjs`, `tools/roms-kernal-rs232-send.test.mjs` and
  `tools/roms-kernal-rs232-receive-format.test.mjs` hold item 8, for `OPEN`, for `CHROUT` and for the handler. A change
  that puts an `adc` or `sbc` into a routine of the channel has to keep it.
- The status belongs to the channel and not to a character: faults add up until a read clears them. A program that reads
  `ST` behind each `GET#` keeps bits 0, 1 and 7 also when bit 3 says that no character was there, since they can be for
  one that came right behind the `GET#`.
- `READST` and `GETIN` change RSSTAT with a read and a write, and a bit that the handler sets between the two, a few
  cycles apart, is lost, as bit 2 is. The bytes to rule that out are not there.
- The formats make the handler longer. On the test machine, with characters both ways at once that begin at 16 places
  of a bit, the channel keeps up with a bit of 678 cycles or more on a PAL machine and 716 on an NTSC one in the slowest
  format, 5 data bits, no parity and one stop bit, and with 628 and 652 with 8 data bits, no parity and one stop bit:
  counted on 2026-12-29 on the ROMs of `main` at `d65445d` with this change. A receiver of 8 data bits alone keeps up
  with 568 and 562: counted on 2026-12-29 on the ROMs of `main` at `d65445d`. A bit at 1200 baud is 822 cycles on PAL
  and 852 on NTSC. #325 records the highest user rate.
- A receiver's NMI that comes between the sender's read of `$DD0D` and its write of Sout holds that one bit back while
  it runs. With 8 data bits, no parity and one stop bit, characters both ways at once at 1200 baud on a PAL machine have
  a bit up to 314 cycles behind its interrupt: counted on 2026-12-29 on the ROMs of `main` at `d65445d` with this
  change, where a receiver of 8 data bits alone gives 252: counted on 2026-12-29 on the ROMs of `main` at `d65445d`.
  Most bits come about 45 behind theirs. The other end reads such a bit right while its clock is near the channel's: in
  every format, 128,000 exchanges of 12 characters each way with a clock half a percent fast or slow have no fault, and
  with one 1 percent fast 12 of 5,000 with 8 data bits and no parity have one, on the same ROMs with this change. A
  write that no NMI can come before needs another design of the handler's timing, which is a story of its own.
- Where this may differ from a C64: the published sources don't say what a C64 does with a break's parity bit or a
  second stop bit. No comparison with Commodore's ROMs is made, and none of these choices fixes anything that such a
  comparison could not change.

## References

- [Issue #324](https://github.com/NCodeGroup/c64-roms/issues/324).
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 350, 351, 353, 355,
  356 and 358.
- Sheldon Leemon, *Mapping the Commodore 64 & 64C*,
  <https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>, pages 65
  and 226.
- *MCS6500 Microcomputer Family Programming Manual*, MOS Technology, January 1976,
  <https://archive.org/details/mos_microcomputers_programming_manual>, page 26.
- [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md): RS-232 runs
  from CIA 2's NMI.
