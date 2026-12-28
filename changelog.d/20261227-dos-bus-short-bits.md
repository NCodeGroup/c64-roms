### Added

- The 1541 DOS, as the listener, reads a talker that takes only the minimums of the table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference Guide: command bytes and data bytes whose bits hold CLK low for 20 µs and high for 20 µs. It looks at the port with one read, every 16 cycles or sooner in a bit. [docs/designs/own-roms/dos1541.md](docs/designs/own-roms/dos1541.md#receiving-a-byte) says how ([#224](https://github.com/NCodeGroup/c64-roms/issues/224), [ADR-1031](docs/decisions/1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md)).
