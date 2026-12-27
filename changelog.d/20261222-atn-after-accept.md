### Added

- The 1541 DOS counts a byte it sends as accepted when it sees DATA low with ATN high, looking at the port every 21 cycles: a C64 that pulls ATN 20 cycles or more after it pulls DATA to accept the byte has it counted, a C64 that pulls ATN sooner can have it sent again, and the KERNAL pulls ATN 124 cycles or more after an accept ([#72](https://github.com/NCodeGroup/c64-roms/issues/72)).
