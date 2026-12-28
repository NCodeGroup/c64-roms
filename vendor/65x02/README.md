# SingleStepTests' 6502 tests

A subset of the 6502 tests of SingleStepTests' 65x02 test set: tests of one instruction each, randomly generated,
with the processor's registers and memory before and after the instruction and its bus cycles.
Its repository is <https://github.com/SingleStepTests/65x02>, at commit `2f6980a2d95757486c7bee24355c360e40e2a224`.
The licence is MIT, Copyright (c) 2024 Thomas Harte et al, in `LICENSE`.

`6502.jsonl` holds, for each of the 151 documented opcodes in opcode order, the first 25 tests of its file
`6502/v1/<opcode>.json`, that file's lines 2 to 26: one test per line, byte for byte as the file holds it, without
the comma that ends it. That is 3,775 of the 1,510,000 tests of those 151 files, about 1.5 MB, where the whole set
is 3 to 5 MB per opcode. Each opcode that can take an extra cycle, for a page crossed or a branch taken, takes one
in at least one of its 25 tests. The files of the undocumented opcodes are left out: the test machine's 6502 throws
on an undocumented opcode.

`tools/c64sim-cpu.test.mjs` runs each test on `Cpu6502` and compares the registers, the flags but bits 4 and 5, the
memory the test lists and the number of cycles, and checks that the instruction touches no address the test
doesn't list. `Cpu6502` runs an instruction at once and makes only the accesses the instruction needs, so the test
doesn't ask for each bus cycle: it checks that each access `Cpu6502` makes is the test's bus cycle at the place that
`elapsed` gives it, with its address, its value and whether it reads or writes.

`tools/vendor-65x02.test.mjs`, which `./build/test.ps1` runs, fails unless each file's SHA-256 is the one below and
the folder holds only those two files and this README. `node tools/vendor-65x02.mjs`, run from the repository's
root, downloads them again from the pinned commit and writes them here.

| File | Source | SHA-256 |
| --- | --- | --- |
| `6502.jsonl` | The first 25 tests of each documented opcode's file in <https://github.com/SingleStepTests/65x02/tree/2f6980a2d95757486c7bee24355c360e40e2a224/6502/v1> | `7ce2350ee90898ef41de99c7914461f56a53e260f9ac5c5d335a14dccfb7e7cf` |
| `LICENSE` | <https://raw.githubusercontent.com/SingleStepTests/65x02/2f6980a2d95757486c7bee24355c360e40e2a224/LICENSE> | `5fb64d1f2e4d74fabc85c768e1f6ffa73b95dc93e217c55acfe7e4a89ba32b04` |

Only `node tools/vendor-65x02.mjs` writes the two files; they are never edited by hand.
