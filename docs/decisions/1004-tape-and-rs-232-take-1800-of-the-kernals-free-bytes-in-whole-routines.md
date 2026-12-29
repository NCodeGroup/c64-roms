# 1004. Tape and RS-232 take 1,800 of the KERNAL's free bytes in whole routines

- **Status:** Accepted (amended by 1016, 1022, 1025, 1033, 1042, 1054 and 1060)
- **Date:** 2026-12-22
- **Deciders:** The maintainers

## Context

- The KERNAL ROM is 8192 bytes at `$E000`-`$FFFF`. `roms/c64.asm` assembles it in source order, and each region ends at
  an anchor: `#anchor` fails the build when the code before it runs past its address and fills the gap with `$FF`
  ([kernal.md](../designs/own-roms/kernal.md#layout)).
- 2,582 bytes are free, in 13 fragments. They are the `.fill` lines at `$E000` and above in the listing
  `./build/build.ps1` writes to `artifacts/roms/c64.lst`, read on 2026-12-22, and with the 5,610 bytes of code they
  make the 8,192:

  | Fragment | Bytes | What ends there |
  | --- | --- | --- |
  | `$E2A1`-`$E37A` | 218 | BASIC's last routines, `basic/tail.asm` |
  | `$E37E`-`$E393` | 22 | The jump to BASIC's warm start |
  | `$E4B9`-`$E543` | 139 | BASIC's start-up, `basic_init.asm` |
  | `$E9BB`-`$EA30` | 118 | The screen, `screen.asm` |
  | `$EA74`-`$EA80` | 13 | The interrupt handler, `irq.asm` |
  | `$F38E`-`$F6BB` | 814 | The keyboard, editor, channels, serial bus, `LOAD` and `SAVE` (fragment A) |
  | `$F6C7`-`$F6EC` | 38 | `read_stop_row` |
  | `$F907`-`$FCE1` | 987 | The clock, BASIC's I/O statements and the pool (fragment B) |
  | `$FE41`-`$FE42` | 2 | Reset's code |
  | `$FE4A`-`$FE65` | 28 | The NMI entry |
  | `$FE73`-`$FEBB` | 73 | `warm_start` |
  | `$FEE8`-`$FF47` | 96 | `nmi_default` |
  | `$FF5E`-`$FF7F` | 34 | `jmp cint` |

- The code that exists gives the sizes to compare with, measured the same way: the serial bus's byte send is 128
  bytes and its receive 98, `serial.asm` 503, `LOAD` 182, `SAVE` 125, `loadsave.asm` 485, `open` 123, `close` 63 and
  `channel.asm` 473.
- Nothing places one file's routines in several gaps: the layout is source order plus anchors, and the overflow rule
  moves whole routines to `kernal/pool.asm`. 64tass places code in several places with sections: `.section` collects a
  file's routines, and `.dsection` puts them where it stands ([64tass manual](https://tass64.sourceforge.net/)). A
  section placed before an anchor is guarded by it.
- Every fragment is at `$E000` or above, where the interrupt handler may call: it calls nothing below `$E000`, because
  programs switch BASIC's ROM out ([kernal.md](../designs/own-roms/kernal.md#interrupts)).
- [#12](https://github.com/NCodeGroup/c64-roms/issues/12) places BASIC's and the KERNAL's documented entry points at
  their published addresses, beyond the anchors that `kernal.md` lists (phase 3 of
  [own-roms.md](../designs/own-roms.md#rollout-and-phases)). It needs free bytes in the same ROM, and its addresses
  are not known until it is planned.
- A rough estimate puts both devices with every feature at about 2,200 bytes, and the tape alone, data files
  included, at about 1,200, which is larger than any fragment
  ([issue #78](https://github.com/NCodeGroup/c64-roms/issues/78)).

## Decision

The tape and RS-232 are built from whole routines, spread over the fragments below, with no existing routine moved,
and each leaves part of its scope out (item 4). The budgets are estimates, made by analogy with the sizes above, and
add up to 1,800 bytes of the 2,582.

| Lease | Holds | Bytes | Fragment |
| --- | --- | --- | --- |
| Growth in place | Device 1 and 2 checks in `channel.asm` and `loadsave.asm`, hold-off calls in `serial.asm` | 150 | A |
| `rs_channel` | RS-232 `OPEN`, `CLOSE`, `CHKIN`, `CHKOUT` and the status | 280 | A |
| `tape_file` | `LOAD`, `VERIFY` and `SAVE` on tape: header, name search, secondary addresses, prompts | 270 | A |
| `tape_motor` | Motor, key sense, screen blanking, CIA 1's set-up and restore | 90 | A |
| `tape_line` | The tape's pulse, byte and block layer | 420 | B |
| `rs_io` | `CHRIN`, `GETIN` and `CHROUT` on RS-232 | 170 | B |
| `rs_nmi` | RS-232's NMI handler | 300 | B |
| `tape_text` | The tape's messages | 70 | `$FEE8`-`$FF47` |
| `rs_tables` | RS-232's baud tables and its hold-off pair | 50 | `$FE73`-`$FEBB` |

The tape's four leases come to 850 bytes, RS-232's four to 800, and the growth in place to 150. Fragment A holds 790 of
its 814 bytes, fragment B 890 of its 987, `$FEE8` 70 of 96 and `$FE73` 50 of 73.

1. **How code is placed.** Each device is one source file, `roms/kernal/tape.asm` and `roms/kernal/rs232.asm`, whose
   routines are in `.section`s named as the leases. The file whose code ends a fragment's region holds the lease's
   `.dsection`, just before the region's next anchor. A story guards each lease with a `.cerror` on its size.
2. **Kept for #12.** The five fragments below `$EA87`, `$E2A1`-`$E37A`, `$E37E`-`$E393`, `$E4B9`-`$E543`,
   `$E9BB`-`$EA30` and `$EA74`-`$EA80`, 510 bytes, hold no device code. They lie in BASIC's last routines, its
   start-up, the screen and the interrupt handler, where #12 places BASIC's routines and the screen's at their
   published addresses. The 38, 2, 28 and 34 bytes of the other four fragments stay free too. #12 may move a device
   routine between leases, since none has a published address but the entry points the vectors name.
3. **When a lease outgrows its bytes.** A story may use its fragment's spare bytes: A 24, B 37, `$FEE8` 26 and
   `$FE73` 15, after the 60 and 8 bytes that
   [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md) takes for
   BASIC's `OPEN` and `CLOSE` and for the hold-off's check. Beyond that it drops capabilities in this order, each of
   them named in its device's record, and only one that frees bytes in the fragment that overflows: RS-232's user baud
   rate, RS-232's mark and space parity and the end-of-tape block of `SAVE`. When that is not enough, the story stops
   and asks, as `kernal.md` says of the pool.
4. **What is left out.** Data files on tape, the X-line handshake, half duplex, rates above 1200 baud as standard
   rates, the tape's speed correction and its merge of the two copies. The records of the devices give the reasons.

## Options considered

- **Move existing routines to join the fragments.** The anchored routines stay, and the others can join only the four
  small fragments that devices do not need. The move changes addresses that #12 places.
- **Leave out a device.** The tape's programs and RS-232 fit together within the free bytes, so neither goes.
- **Leave out parts of both devices.** Chosen. The parts are the ones the sources leave open or that cost most for
  least use: data files alone would take about 400 bytes.
- **Spread whole routines.** Chosen. Fragments A and B hold 1,801 of the 2,582 bytes, and each device's routines
  are small enough to fill them: the largest, a byte's send or receive, is about 130 bytes.
- **One source file for each fragment.** Each device's routines would be split by place and not by purpose. Sections
  keep a device in one file and the anchors guard each place.

## Consequences

- 714 bytes stay free: 510 kept for #12, 102 spare in the fragments devices use, and 102 untouched. The spare is 170
  less the 68 bytes that ADR-1006 takes.
- Fragments A and B are nearly full. #12 and the devices both draw on them when #12 pins KERNAL routines at published
  addresses; whichever lands second checks its fit against what the first left, and a device routine may move.
- A budget is an estimate. A device routine that grows past its lease costs the spare, and then a capability from the
  list above.
- The build's anchors fail an overflow, so a story learns of it when it builds.
- Each story's change to [kernal.md](../designs/own-roms/kernal.md#layout) lists its leases' address ranges.

## References

- [Issue #78](https://github.com/NCodeGroup/c64-roms/issues/78) and the open question Q1 of
  [own-roms.md](../designs/own-roms.md#open-questions).
- [ADR-1005](1005-programs-on-tape-use-the-published-datassette-format-and-data-files-are-left-out.md):
  programs on tape use the published Datassette format, and data files are left out.
- [ADR-1006](1006-rs-232-runs-from-cia-2s-nmi-with-eight-standard-rates-and-a-three-line-handshake.md):
  RS-232 runs from CIA 2's NMI with eight standard rates and a three-line handshake.
