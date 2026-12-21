### Added

- The 1541 DOS leaves a byte it is receiving when the talker gives up on it: at any cycle of the byte it serves ATN within 500 cycles of ATN going low, inside the 1000 µs the serial bus gives a device, so a KERNAL that gives up on a byte and pulls ATN has its command bytes taken; and it leaves a command byte when ATN goes high in the middle of it ([#20](https://github.com/NCodeGroup/c64-roms/issues/20)).
