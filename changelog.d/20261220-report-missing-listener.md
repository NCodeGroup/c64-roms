### Added

- The KERNAL reports a serial device that isn't there beside one that is: after `LISTEN`, `SECOND` sets status bit 7, device not present, when no device stays as the listener once ATN is released, so `OPEN` with a name, `PRINT#`, `CMD`, `LOAD` and `SAVE` to a number no device has end in `?DEVICE NOT PRESENT  ERROR`, as on an empty bus ([#19](https://github.com/NCodeGroup/c64-roms/issues/19)).
