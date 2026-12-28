# 1051. A hold-off begins between two characters that RS-232 sends

- **Status:** Accepted (amended by 1053)
- **Date:** 2026-12-28
- **Deciders:** The maintainers
- **Amends:** 1006

## Context

- Item 6 of
  [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md), by which
  RS-232 runs from CIA 2's NMI and holds off during the serial bus and the tape, has `rs_hold` mask CIA 2 at once and
  says that a character in flight when a hold-off begins is lost. For a character that is being sent, timer A runs on,
  the bits whose interrupts fall into the hold-off are not written, and Sout keeps the level of the bit on the line.
  The other end reads that character wrong and, since one frame follows another with no pause, some of those behind
  it.
- `LOAD` calls `ACPTR` for every byte. On the test machine, a PAL one, a load of 656 bytes from the drive while 255
  characters wait leaves 16 of them damaged at 1200 baud and 20 at 50 baud. A call of `ACPTR` holds CIA 2 for 1981
  cycles in the middle, and the next one begins 75 cycles behind it, where a bit at 1200 baud takes 822 cycles and a
  frame 8220: counted on 2026-12-28 on the ROMs of main at fc5d31e.
- The published sources say nothing of a character that is being sent. Sheldon Leemon's *Mapping the Commodore 64 &
  64C* says of the routine at `$F0A4` that it "turns off the NMIs that drive the RS-232 routines before any I/O is
  done using the serial bus or cassette device"
  (<https://archive.org/stream/Compute_s_Mapping_the_64_and_64C/Compute_s_Mapping_the_64_and_64C_djvu.txt>, read
  2026-12-28), and the Programmer's Reference Guide, on page 349, that data cannot be received then. So what
  Commodore's ROM does with such a character is not known here, and the way is this project's choice.
- The serial bus sets no limit on the time between two of its routines: the Guide's table "Serial Bus Timing", on
  page 365, gives no maximum to Tbb, a talker's time between two bytes, and to Th, a listener's hold-off
  ([iec.md](../designs/own-roms/iec.md#the-published-timings)).

## Decision

A hold-off begins only between two characters, so it cuts none: every character that `CHROUT` took arrives whole, once
and in order. The rule of ADR-1006's item 6 that a character in flight is lost holds for receiving alone.

1. **The wait.** While bit 0 of `ENABL` is 1, `rs_hold` waits before it masks CIA 2. It waits while `BITTS` is 9,
   which is while a character that `rs_nmi` has taken waits for its start bit, and then while `BITTS` is below 9,
   which is while a start bit or a data bit is on the line. The first wait lets each call pass one character that
   waits, so calls that follow each other within a bit's length, as `LOAD`'s do, never hold the sender back for good.
2. **The second look.** Behind its write of `$7F` to `$DD0D`, `rs_hold` reads `ENABL` and `BITTS` again, three
   instructions later. An interrupt can keep it from the write until the next start bit is out, and an NMI that the
   timer raises as the mask is written is taken before that read. With a character begun it writes `ENABL`'s bits
   back as the mask and waits again.
3. **What a hold-off does.** Sout is high all through it, so it lengthens a stop bit. `rs_release` reads `$DD0D` and
   writes `$80` ORed with `ENABL`, as item 6 says, and the next start bit follows at timer A's next interrupt. Bit 0
   of `ENABL` stays 1 until the last character has gone.
4. **What it costs.** A call of a serial bus routine, and the start of a tape transfer, waits up to eleven bits'
   lengths while the channel sends: one for a start bit and ten for the frame, 0.22 s at 50 baud. The wait stands
   before the routine's first edge on the bus, and the routines' own times are those
   [iec.md](../designs/own-roms/iec.md) gives. With `ENABL` at 0 neither of the pair waits or touches CIA 2, so the
   counted figures of the drive's and the bus's annexes hold. RUN/STOP with RESTORE ends the wait, as it ends
   `CHROUT`'s wait for room.
5. **Where the code stands.** The wait is the routine `rs_hold_wait`, whole in the lease `rs_io`, which `rs_hold`
   jumps to while `ENABL` is not 0. `rs_tables` keeps `rs_hold` and `rs_release`
   ([kernal.md](../designs/own-roms/kernal.md#rs-232)).

## Options considered

- **Wait for a character that waits and for the one on its way.** Chosen. No frame is cut, so the other end sees no
  damaged character, and the handler's timing stays as it is.
- **Cut the frame and send the character again.** The other end still reads a damaged character and falls out of step
  with the frames behind it, so a pause of ten bits' lengths would have to come before each character sent again. In
  `LOAD`'s loop no frame would end at all, and only damaged characters would arrive until the load is over.
- **Wait until the buffer is empty.** A call would wait up to 51 s at 50 baud, and a tape transfer would begin that
  much later while the tape moves.
- **Wait for the character on its way alone.** A start bit would go out only when the timer's interrupt falls into
  the 75 cycles between two calls of `LOAD`'s loop. With that wait alone 131 and 175 of the 255 characters go out
  during the load at 1200 baud, on PAL and NTSC, and 4 and 5 at 50 baud, where the first wait lets all of them out:
  counted on 2026-12-28 on the test machine, on the ROMs of main at fc5d31e with this change.
- **Start the waiting character in `rs_release`.** The bus would wait less at the low rates. It needs the timer
  loaded anew and a start bit written outside the handler, which changes the handler's timing; a later record can add
  it.
- **A limit on the wait.** It would cut the frame after all, and needs a count of 16 bits, since a frame at the
  slowest user rate takes 655,350 cycles.

## Consequences

- A program that sends while it uses the serial bus gets about one byte from the bus for each character until the
  buffer is empty.
- With bit 0 of `ENABL` at 1 and no sender behind it, as when a program sets the bit itself, a call waits while
  `BITTS` is 9 or below, until RUN/STOP with RESTORE. A test that stands in for the sender sets `BITTS` to `$FF`.
- `tools/roms-kernal-rs232-hold.test.mjs` holds the rule on the test machine, with its drive and its peer. On VICE a
  device on the user port receives every byte when a load begins while bytes are still to go out
  ([kernal.md](../designs/own-roms/kernal.md#rs-232)).
- A character that is being received is still lost to a hold-off, as ADR-1006 says.

## References

- [Issue #272](https://github.com/NCodeGroup/c64-roms/issues/272).
- [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md): RS-232 runs
  from CIA 2's NMI and holds off during the serial bus and the tape.
- The Programmer's Reference Guide, <https://archive.org/details/c64-programmer-ref>, pages 349 and 365, as ADR-1006
  and [iec.md](../designs/own-roms/iec.md#the-published-timings) cite it.
