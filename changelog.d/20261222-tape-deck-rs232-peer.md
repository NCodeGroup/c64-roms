### Added

- The test machine has a tape deck and an RS-232 peer, so a test plays, records and decodes a tape and exchanges RS-232 bytes with no emulator: both CIAs take edges on their FLAG pin, the CPU port carries the cassette's write, sense and motor lines, `TapeDeck` plays and records a tape's pulses, `tools/c64sim/tape-format.mjs` writes and reads the published Datassette format, and `Rs232Peer` sends and receives frames at a chosen rate, word length and parity ([#82](https://github.com/NCodeGroup/c64-roms/issues/82)).
