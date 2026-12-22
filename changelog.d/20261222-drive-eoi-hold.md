### Added

- The 1541 DOS answers the last byte it receives the way the serial bus asks of an external device that listens: when the talker leaves CLK high, the drive pulls DATA 313 cycles after it released it and holds it 85 cycles, 85 µs on a 1541, where note 5 of the table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference Guide asks at least 80 µs ([#136](https://github.com/NCodeGroup/c64-roms/issues/136)).
