### Added

- The test machine's 1541 writes a disk: its head writes while VIA 2 holds CB2 low, byte-ready paces the bytes it takes from `$1C01`, and a disk can be write protected or start unformatted. `sectorsOfRing` and `d64FromDisk` decode a written track to its sectors and a disk to a `.d64` image, and [docs/designs/own-roms/simulator.md](docs/designs/own-roms/simulator.md#drive) gives the model and the published documents it rests on ([#81](https://github.com/NCodeGroup/c64-roms/issues/81)).
