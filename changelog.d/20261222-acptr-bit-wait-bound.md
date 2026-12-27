### Added

- The KERNAL's `ACPTR` ends a byte it can't finish: each bit has 255 looks at the serial port, about 3 ms, and a bit that uses them up, as when the RESTORE key's NMI hides one, ends the read with status bits 1 and 6, the read time-out, 13 as the byte and DATA released, so the drive sends the byte again at the next `TALK` ([#114](https://github.com/NCodeGroup/c64-roms/issues/114), [#80](https://github.com/NCodeGroup/c64-roms/issues/80)).
