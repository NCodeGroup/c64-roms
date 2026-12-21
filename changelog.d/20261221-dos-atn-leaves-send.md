### Added

- The 1541 DOS leaves a byte it is sending when ATN goes low: it looks at ATN in each bit, so at any cycle of the byte it serves ATN within 500 cycles, inside the 1000 µs the serial bus gives a device, and a C64 that pulls ATN in the middle of a byte the drive sends has its command bytes taken ([#67](https://github.com/NCodeGroup/c64-roms/issues/67)).
