### Added

- The 1541 DOS serves ATN within 500 cycles at any cycle from the turnaround on: it looks at ATN after the turnaround's 200 µs and between the parts of its status text, so a C64 that pulls ATN there has its command bytes taken inside the 1000 µs the serial bus gives a device ([#69](https://github.com/NCodeGroup/c64-roms/issues/69), [#71](https://github.com/NCodeGroup/c64-roms/issues/71)).
