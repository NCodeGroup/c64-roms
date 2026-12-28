# 1053. `BITTS` counts down from 11 in every RS-232 format

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1051

## Context

- `OPEN` on device 2 takes 5 to 8 data bits, no, odd, even, mark or space parity and one or two stop bits, as item 1 of
  [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md) has it, which
  runs RS-232 from CIA 2's NMI. A frame, from its start bit to its last stop bit, is then 7 to 12 bits long.
- `rs_nmi` writes a bit to Sout with the same instructions at each interrupt of timer A and makes the next one ready
  behind that, so a bit's time on the line doesn't depend on how long the next one takes to make.
- `BITTS`, `$B4`, is the sender's bit count. The Commodore 64 Programmer's Reference Guide, page 358, calls it
  "Transmitter bit count out", names it among the locations that "are used locally and are only given as a guide", and
  gives none of its values, so they are this project's choice.
- Items 1 and 4 of [ADR-1051](1051-a-hold-off-begins-between-two-characters-that-rs-232-sends.md), by which a hold-off
  begins between two characters, rest on a frame of 10 bits: `BITTS` is 9 while a character waits for its start bit and
  below 9 while one is on its way, and a call waits up to eleven bits' lengths.
- The lease `rs_nmi` has 300 bytes for sending and receiving, `rs_tables` 1 byte free and `rs_io` 44, all of them also
  for [#168](https://github.com/NCodeGroup/c64-roms/issues/168), which receives.

## Decision

`BITTS` says where a character is, with the same values in every format, and `rs_nmi` reads the format from `OPEN`'s
registers while the character goes out.

1. **The places.** `BITTS` is 11 while a character that `rs_nmi` has taken waits for its start bit. The interrupt
   that puts the start bit on the line counts it down to 10, and `rs_nmi` gives it at once the word length plus 2.
   Then, as each bit is made ready, it goes from there down to 3 for the data bits, 2 for the parity bit, 1 for the
   first of two stop bits and 0 for the last or only one. A place that the format doesn't have is left out. Below 0
   the last stop bit is on the line.
2. **The hold-off.** In items 1 and 2 of ADR-1051, `rs_hold_wait` compares `BITTS` with 11 in place of 9, so a hold-off
   begins while the last stop bit is on the line, or later. In item 4, a call waits up to thirteen bits' lengths, one
   for a start bit and twelve for the longest frame, 0.26 s at 50 baud. The rest of ADR-1051 stands.
3. **The format.** The word length is read from `$0298` with the start bit on the line, the parity from bits 7 to 5 of
   `$0294` behind the last data bit, and the number of stop bits from bit 7 of `$0293` behind that. Bits of a character
   above its word length aren't sent.
4. **The parity bit** is made bit by bit in `$BD`, `ROPRTY`, as the published memory map has it: "RS-232 Out Parity /
   Cassette Temp" (the guide, page 315). It starts at 0 with the start bit on the line, since a transfer on the
   tape uses `$BD` too and can come before a start bit but not behind one.
5. **The bytes.** `rs_nmi` takes 160 of its lease's 300, and `rs_io` stands 63 bytes higher.

## Options considered

- **Fixed places, counted down from 11.** Chosen. `rs_hold_wait` keeps its length and its two compares with one number,
  and a data bit costs two compares and its part of the parity.
- **Count the frame's bits.** `BITTS` starts at a number that depends on the format, so `rs_hold_wait` needs that number
  too: a byte of RAM of its own, which the published map doesn't have, or its sum again in 44 bytes that receiving needs
  as well. Rejected.
- **Make the whole frame ready at once,** as 16 bits to shift out. The parity is then made of up to eight data
  bits in one interrupt, and an interrupt of the receiver's timer waits that long. Rejected.
- **Let a hold-off begin at the first of two stop bits.** A call would wait one bit's length less with two stop bits,
  for two more compares in `rs_hold_wait`. Rejected.
- **Leave out mark and space parity,** the second of the capabilities that item 3 of
  [ADR-1004](1004-tape-and-rs-232-take-1800-of-the-kernals-free-bytes-in-whole-routines.md), which leases the KERNAL's
  free bytes, drops when a lease is outgrown. The lease isn't outgrown. Rejected.

## Consequences

- Every format that ADR-1006 accepts goes out, and 140 bytes of `rs_nmi`, 60 of `rs_channel` and 44 of `rs_io` stay
  free for receiving, with the spare behind the leases that item 4 of
  [ADR-1033](1033-the-tapes-read-path-gets-four-more-leases-and-its-status-is-settled.md) lets a story use.
- A program that changes `$0293`, `$0294` or `$0298` while the channel sends changes the format in the middle of what it
  sends, also of a character on its way.
- A test that stands in for the sender sets `BITTS` to `$FF`, as ADR-1051 says. With bit 0 of `ENABL` at 1 and no sender
  behind it, a call waits while `BITTS` is 11 or below.
- `tools/roms-kernal-rs232-format.test.mjs` holds the 40 formats, the length of the stop bits and the hold-off's wait
  on the test machine.

## References

- [Issue #273](https://github.com/NCodeGroup/c64-roms/issues/273).
- [ADR-1051](1051-a-hold-off-begins-between-two-characters-that-rs-232-sends.md): a hold-off begins between two
  characters that RS-232 sends.
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 315, 350, 351 and
  358, read 2026-12-28.
