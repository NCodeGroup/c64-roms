### Added

- The 1541 DOS serves ATN within 500 cycles while it fills a channel's buffer from the disk: ATN going low interrupts the read of a file's next block, or of a directory sector or the BAM for the listing, through VIA 1's CA1, and the drive drops the read, serves ATN and reads again when the C64 next reads the channel, which goes on at the byte it was at. While the drive reads the disk for an open or a command, it serves ATN when that ends ([#71](https://github.com/NCodeGroup/c64-roms/issues/71)).
