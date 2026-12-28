# C64 ROMs: the Serial Bus

An annex of [the ROMs' design](../own-roms.md). It specifies the Commodore serial bus as the KERNAL in
`roms/kernal/serial.asm` and the drive's ROM in `roms/dos1541/` speak it: the standard protocol, at standard speed, so
each side also works with another maker's ROM on the other end. The tests whose names start with "counted cycles" hold
cycle figures below to a count on the built ROMs, as [the design](../own-roms.md#verification) says, and fail when a
change of the ROMs' code moves one. A figure that no test holds, such as the length of a loop, is read from the
routine's instructions.

## The Lines

Three lines, ATN, CLK and DATA. Each is high until a device pulls it low. Below, "pull" means drive low and
"release" means stop pulling; a released line is high only when every device has released it.

| Line | C64, CIA 2 port A `$DD00` | Drive, VIA 1 port B `$1800` |
| --- | --- | --- |
| ATN | bit 3 written 1 pulls | bit 7 reads 1 while ATN is low |
| CLK | bit 4 written 1 pulls; bit 6 reads 1 while CLK is high | bit 3 written 1 pulls; bit 2 reads 1 while CLK is low |
| DATA | bit 5 written 1 pulls; bit 7 reads 1 while DATA is high | bit 1 written 1 pulls; bit 0 reads 1 while DATA is low |

The C64 sets `$DD02`, the direction register, to `$3F`, and keeps bits 0 to 2 of `$DD00` as they are (the VIC-II's
bank and the RS-232 output). The drive sets `$1802` to `$1A`. Note the two sides read with opposite sense.

The drive's bit 4, ATNA, answers ATN in hardware: the drive pulls DATA whenever ATNA differs from bit 7. So the
moment the C64 pulls ATN, a drive whose ATNA is 0 pulls DATA without running any code.

Read a line twice until two reads agree before trusting it, on both sides: a line can change between the two halves of a
read. A look at one line alone, as in step 4 of [a byte](#a-byte), needs one read: one bit can't be half read. So does
the KERNAL's look at a bit of a byte: the read that sees CLK high also has DATA, which the talker set 20 µs or more
before. So do the drive's looks in a byte it receives, since two reads that agree take longer than the 20 µs for which a
talker may hold CLK, as [dos1541.md](dos1541.md#receiving-a-byte) says: a look there has ATN in the same read, a bit of
its own, and an ATN that changes right after a read is seen by the next look at it. So does the drive's look for the end
of the C64's answer to the last byte, which has ATN and DATA in one read: each is a bit of its own, and an ATN that goes
low right after that read is seen by the drive's look at ATN in the byte's first bit.

## Roles and Commands

The C64 is the controller. It pulls ATN and sends command bytes, to which every device listens:

| Byte | Command |
| --- | --- |
| `$20 + device` | LISTEN |
| `$3F` | UNLISTEN |
| `$40 + device` | TALK |
| `$5F` | UNTALK |
| `$60 + channel` | Secondary address: the data channel that follows |
| `$E0 + channel` | CLOSE the channel |
| `$F0 + channel` | OPEN the channel: the bytes that follow are its file name |

After a LISTEN and its secondary address the C64 releases ATN and talks: file-name or data bytes. After a TALK
and its secondary address the roles turn around and the drive talks.

## A Byte

Between bytes the talker pulls CLK and the listener pulls DATA.

1. **Ready to send.** The talker releases CLK.
2. **Ready for data.** The listener releases DATA, whenever it is ready: the talker waits without limit, and
   from step 1 until the byte is sent it serves no interrupt. The listener counts steps 3 and 4 from the moment
   it releases DATA: a talker away in an interrupt then makes the byte look like the last one, or misses the
   listener's answer in step 4.
3. **Not the last byte:** the talker pulls CLK within 200 µs of seeing DATA high. The drive's ROM here pulls it 105 to
   128 cycles after DATA is high, as [dos1541.md](dos1541.md#the-published-timings) says, and the KERNAL 114 to 176, as
   [the published timings](#the-published-timings) say.
4. **The last byte (EOI):** the talker leaves CLK high. When the listener has seen CLK high for 250 µs, which is typical
   and never less than 200 µs, it pulls DATA for at least 60 µs and releases it; the Programmer's Reference Guide asks
   an external device that listens for at least 80 µs. The talker sees DATA go low and high again, and pulls CLK within
   60 µs of that, as [the published timings](#the-published-timings) say. The talker looks at DATA often enough to see
   an answer of 60 µs, and records a write time-out when none comes within 2500 µs. The drive's ROM here counts 296
   cycles and holds DATA 85, as [dos1541.md](dos1541.md#receiving-a-byte) says. The KERNAL here counts 329 cycles and
   holds DATA 102, as [the C64 listening](#the-c64-listening) says.
5. **Eight bits, lowest first.** For each bit the talker, holding CLK, sets DATA: released for a 1, pulled for a 0.
   It waits at least 70 µs, releases CLK, holds everything for at least 80 µs, then pulls CLK and releases DATA.
   The listener reads DATA when it sees CLK go high.
6. **Accepted.** After the eighth bit the talker holds CLK and has released DATA. The listener pulls DATA within
   1000 µs. That time is the listener's, so a talker waits longer before it gives up on the byte: the C64 then records a
   write time-out, and the drive's ROM here stops sending after a wait of 1406 cycles, as
   [dos1541.md](dos1541.md#sending-a-byte) says. Once ATN is low, a talker with ATNA clear, as the drive has while it
   sends, has DATA pulled by its own hardware and can't tell the listener's answer from it: a controller that pulls ATN
   before the talker has seen DATA low leaves the byte unaccepted for the talker, which sends it again when it is asked
   to talk. The drive's ROM here sees an accept that ATN follows 20 cycles or more later, and the KERNAL pulls ATN later
   than that, as dos1541.md says and counts there too.
7. The talker waits at least 100 µs before the next byte.

The C64's CPU stops for 40 cycles at a time while the screen is on. So the KERNAL reads a bit from a talker that holds
CLK 60 µs each way, and the drive here, which holds it 70 µs low and 80 µs high, leaves room. For the answer in step 4
the KERNAL reads DATA alone in a loop of 11 cycles, 256 times at most: with a stop between two looks they are 51 µs
apart, where a loop that reads the port twice, 31 cycles, is 71 µs apart and lets a 60 µs answer pass unseen. It then
waits for DATA high in a loop of 7 cycles and pulls CLK in the instructions behind it, at most 18 cycles after the
answer's end, and 58 with a stop: 60 µs are 59 cycles on a PAL machine.

A published minimum or maximum of the bus is a limit on the party that takes it, never a figure to match
([ADR-1031](../../decisions/1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md):
a protocol's limit binds the party it names). So each ROM is to keep the minimums and maximums of its own role, with no
tolerance, to give up on the other side only after that side's maximum, such as the 200 µs of step 3 or the 1000 µs of
step 6, however much later, and to work with a side that takes only its minimum. A typical value judges nothing.
[The published timings](#the-published-timings) set the KERNAL beside the whole table, and
[dos1541.md](dos1541.md#the-published-timings) sets the drive's ROM beside it.

## Under ATN

- **Start.** The C64 pulls CLK, then ATN, and releases DATA: CLK is low before ATN is, so a device that answers
  ATN at once never takes a CLK that is still high for "ready to send". Before LISTEN and TALK it then waits
  1000 µs and reads DATA. If DATA is high, no device answered: the status gets bit 7, "device not present", and the
  C64 releases ATN and CLK.
- **A number no device has.** Every device acknowledges every command byte, so beside another device the start
  finds DATA low and the command bytes are accepted. After such a LISTEN and its secondary address the C64 finds no
  listener, as "After LISTEN" below says: status bit 7. After such a TALK [the turnaround](#the-turnaround) finds
  no talker: status bit 7.
- **A command byte** is sent as [a byte](#a-byte), never with EOI, with ATN held low throughout.
- **A device** that sees ATN low stops what it is doing on the bus within 1000 µs, releases CLK, pulls DATA and listens:
  the drive's ROM here leaves a byte it is receiving or sending, at any cycle of the byte, and serves ATN at any cycle
  from the turnaround to its first byte and between the bytes of a file, all within 500 cycles, which the tests in
  `tools/roms-dos-bus.test.mjs` hold. While it fills a channel's buffer from the disk, ATN interrupts it, as
  [dos1541.md](dos1541.md#the-interrupt) says: it serves ATN within 500 cycles there too, and the stream goes on at the
  byte it was at. While it runs a command or an open, ATN interrupts it the same way: the work starts again from its top
  once ATN is served, or, when it is a command that has begun to write, goes on at the step it left, where the 35 tracks
  of a format are one step, and where the C64 then asks for what needs it whole, the drive holds DATA as a listener or
  CLK as a talker until it is, as dos1541.md says of [a command](dos1541.md#the-pending-command) and of [an
  open](dos1541.md#the-pending-open). A close that comes meanwhile is kept, and its channel is closed when the work
  ends. When the byte is not for it (another device's number, or a secondary address while it is not addressed), it
  stops pulling DATA within 1000 µs of ATN going high and stays off the bus until ATN is pulled again: the drive's ROM
  here takes under 100 cycles, which the test "after commands for another device the drive lets go of DATA within 100
  cycles of ATN high" in `tools/roms-dos-status.test.mjs` holds. A device told to listen keeps DATA low, without a gap,
  from ATN going high until the talker is ready to send.
- **A late answer.** While the drive's head writes, its CPU's interrupts are off, for up to 11,168 cycles for a block
  and up to 213,856 for a track of a format, and the ROM here serves ATN within 500 cycles of their end: later than the
  1000 µs above, by
  [ADR-1021](../../decisions/1021-atn-waits-while-the-head-writes-and-work-goes-on-at-the-step-it-left.md), by which ATN
  waits while the head writes. That is a delay and no error. The drive's hardware pulls DATA the moment ATN goes low, as
  [The Lines](#the-lines) says, so the start finds the device, and the C64 waits with its command byte for "ready for
  data", without limit, as step 2 of [a byte](#a-byte) says. Only a command that writes has such a stretch, and
  [dos1541.md](dos1541.md#the-pending-command) gives its steps. The test "ATN low at any time of N:name: the drive
  serves ATN, and the command goes on at the step it left" in `tools/roms-dos-bus.test.mjs` holds the cycles, for a
  block, and "ATN pulled anywhere in N:name leaves the same disk" in `tools/roms-dos-files.test.mjs` that the KERNAL
  here waits them out, PAL and NTSC. "N:name,id that ATN interrupts once leaves the disk of one left alone" in
  `tools/roms-dos-format.test.mjs` holds both for a track.
- **After LISTEN** and its secondary address, the C64 releases ATN, keeps CLK low, waits 1000 µs and reads DATA. The
  listener still pulls it, and every other device has let go. If DATA is high, no device took the listener's role: the
  status gets bit 7, "device not present", and the C64 releases CLK. Otherwise the C64 sends bytes as the talker. A
  CLOSE has none to send: the KERNAL here pulls ATN again for UNLISTEN right after that look, and
  [dos1541.md](dos1541.md#the-pending-command) counts the cycles. A device that takes longer than 1000 µs to let go
  hides a missing listener from this look. A byte sent with no listener ends in a write time-out, status bit 0.
- **After UNLISTEN or UNTALK**, the C64 releases ATN, then CLK and DATA, after 100 µs.

## The Turnaround

After TALK and its secondary address, with ATN still low and the last byte accepted:

1. The C64 pulls DATA, releases ATN, then releases CLK 20 to 100 µs after ATN.
2. The drive holds DATA until it has seen ATN and CLK high. Then it pulls CLK and releases DATA within 1000 µs, and
   holds CLK for at least 100 µs before it releases it, for its first byte or because it has nothing to send. The C64
   watches CLK with interrupts off, so it sees those 100 µs, for at least 2000 µs. When CLK stays high all that time, no
   device took the talker's role: the status gets bit 7, "device not present", and the C64 releases DATA.
3. The drive is the talker and the C64 the listener: the drive sends [bytes](#a-byte).

A drive with nothing to send on that channel, such as after a file that wasn't found, does step 2, holds CLK for 100 µs,
then releases CLK and DATA and goes idle. The C64, waiting in step 2 of [a byte](#a-byte) and then in step 4, sees no
CLK in the 30 looks after its EOI answer, as [the C64 listening](#the-c64-listening) says, and records a read time-out:
status bit 1.

## The C64 Listening

`ACPTR`, the KERNAL's "read a byte", is the listener's half of [a byte](#a-byte):

1. Wait for CLK high (step 1), without limit.
2. Release DATA. Look for CLK low 30 times, 11 cycles apart, the first of them 14 cycles after the release, which is 329
   cycles from the first look to giving up. If it comes, go to 4.
3. EOI: pull DATA 26 cycles later for 102 cycles, set status bit 6 meanwhile, release DATA, and look for CLK low 30
   times again, the first of them 12 cycles after the release. If it doesn't come, pull DATA 26 cycles after giving up,
   then set status bit 1, the read time-out, and return 13 (`$0D`).
4. Read eight bits: for each, wait for CLK high, read DATA, wait for CLK low. A bit has 255 looks at the port for its
   two waits together. When a bit uses them up, the byte is lost: set status bits 1 and 6, leave DATA released and
   return 13.
5. Pull DATA: accepted.

The wait of step 1 needs no limit: the talker's CLK stays high until the C64 releases DATA, so nothing hides it, and
interrupts are served until it comes. From step 2 on `ACPTR` keeps interrupts off so that it sees every bit, but the
RESTORE key's NMI isn't masked. With the STOP key up the KERNAL's handler takes 128 cycles, and the drive's ROM here
holds CLK high for 97 cycles of a bit, so an NMI can hide a whole bit. On the test machine the handler's cycles run from
`restoreKey()` between two instructions of a program to the program's next instruction, less the 40 cycles of the
screen's stop when it falls in them, and the bit's, at each bit of the status text's first byte, from the drive's write
that releases CLK to the one that pulls it. `ACPTR` is then a bit behind: the talker has sent its eight bits and waits
for the accept, and `ACPTR` waits for one more bit. The count of step 4 ends that byte. A look reads the port once and
takes 13 cycles while CLK is low and 11 while it is high, so a bit's 255 looks take 2805 to 3315 cycles, 2.8 to 3.4 ms
on a PAL machine and 2.7 to 3.2 ms on an NTSC one, and longer where the screen stops the CPU. A talker gives up on its
byte before the last one: the drive's ROM here 1406 cycles after its first look for the accept, as
[dos1541.md](dos1541.md#sending-a-byte) says. So when `ACPTR` returns 13 the talker has let go of the bus. `ACPTR`
leaves DATA released as well, since DATA low would accept a byte it didn't read: the talker counts the byte as not
accepted and sends it again when it is next asked to talk. The status gets bit 6 beside bit 1, as in step 3, so a
program that reads to the end of the file stops there.

No published figure limits a bit: the table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference
Guide, one of [the design's references](../own-roms.md#references), gives the talker's bit set-up and data valid times a
minimum and a typical value, and no maximum. The 255 looks are this ROM's own figure, and
[ADR-1016](../../decisions/1016-acptr-counts-255-looks-at-each-bit-and-ends-a-lost-byte-in-a-read-time-out.md) gives its
reasons; [ADR-1032](../../decisions/1032-acptr-reads-the-port-once-a-look-so-it-sees-a-clk-of-60-us.md) makes a look one
read of the port. The test "RESTORE with the STOP key up while ACPTR reads a byte: the byte comes or a read time-out" in
`tools/roms-dos-status.test.mjs` holds that `ACPTR` returns at each of the 480 places it takes the NMI at, with the byte
or with the time-out, and "ACPTR gives a bit 255 looks at the port, then returns 13 with status bits 1 and 6 and DATA
released" in `tools/roms-kernal-serial.test.mjs` holds the count.

The wait of step 2 is the listener's EOI response time. The same table gives it, as Tye, 200 µs at least and 250 µs
typically, with no maximum, and gives the response to a byte that is not the last, Tne, 200 µs at most, as
[dos1541.md](dos1541.md#receiving-a-byte) says of the drive's own wait. So the 200 µs are the bus's: a talker that sends
a byte that is not the last pulls CLK within them, and a listener that waited less would take that byte for the last.
The KERNAL's figures are counts of the CPU's cycles, which the screen's stops only lengthen. Its 30 looks make 329
cycles, about 334 µs on a PAL machine and 322 µs on an NTSC one, longer than the typical 250 µs: a talker that is a
little slow with its CLK pull still sends a byte that is not the last. `ACPTR` pulls DATA 369 cycles after it released
it, about 375 µs on a PAL machine and 361 µs on an NTSC one, and a talker of the last byte waits longer than that for
the answer: a C64 2500 µs, as step 4 of [a byte](#a-byte) says, and the drive's ROM here until ATN goes low, as
[dos1541.md](dos1541.md#sending-a-byte) says. `ACPTR` holds DATA 102 cycles, about 104 µs on a PAL machine and 100 µs on
an NTSC one: the table gives that hold, as Tei, 60 µs at least, and its note 5 asks 80 µs at least of an external device
that listens. After the answer the talker pulls CLK within 60 µs, and the 30 looks of step 3 give it 329 cycles again:
with none, `ACPTR` pulls DATA for the read time-out 367 cycles after it released it. On the test machine, where an
instruction sees the port as it stood when the instruction began, the last CLK pull the looks of step 2 see comes 333
cycles after the release, about 326 µs on an NTSC machine, and one a cycle later makes the byte the last; a 6502 reads
the port in the fourth cycle of an instruction, so on a C64 that figure is a few cycles higher. The test "the last byte:
30 looks for CLK low in 329 cycles, then DATA pulled 26 cycles later and held 102" in
`tools/roms-kernal-serial.test.mjs` holds the 14, the 329, the 26, the 102 and the 12 cycles, and "CLK pulled up to 333
cycles after ACPTR releases DATA: the byte is not the last; from 334 on: the last" there holds the 333.

## The Published Timings

The table "Serial Bus Timing" on page 365 of the Commodore 64 Programmer's Reference Guide, one of
[the design's references](../own-roms.md#references), gives the bus's times in µs, and Figure 6-4 on its pages 364 and
365 draws the edges they run between. A cycle is 1.015 µs on a PAL machine and 0.978 µs on an NTSC one. The KERNAL's own
times, the shortest and the longest in cycles on the [test machine](simulator.md), lie within the table on both:

| Time | Symbol | Minimum | Typical | Maximum | Screen off | Screen on |
| --- | --- | --- | --- | --- | --- | --- |
| Talking: from DATA high, "ready for data", to the CLK pull | Tne | - | 40 | 200 | 114 to 136 | 114 to 176 |
| Talking: from a bit's set-up to CLK high | Ts | 20 | 70 | - | 112 to 171 | 112 to 211 |
| Talking: CLK high, the bit valid | Tv | 20 | 20 | - | 127 | 127 to 167 |
| Talking: from the listener's accept to CLK high for the next byte | Tbb | 100 | - | - | 270 or more | 270 or more |
| Talking: from the end of the EOI answer to the CLK pull | Try | 0 | 30 | 60 | 12 to 18 | 12 to 58 |
| Listening: from DATA high to the EOI answer | Tye | 200 | 250 | - | 369 | 369 to 409 |
| Listening: the EOI answer's hold | Tei | 60 | - | - | 102 | 102 to 142 |
| Listening: from the last bit's CLK pull to the accept | Tf | 0 | 20 | 1000 | 27 to 36 | 26 to 77 |
| Under ATN: from the accept of the last command byte to ATN high | Tr | 20 | - | - | 182 or more | 182 or more |
| Turnaround: from ATN high to CLK high | Ttk | 20 | 30 | 100 | 22 | 22 to 62 |

Ts runs from the later of the CLK pull before the bit and DATA's last change: 112 cycles for a bit that changes DATA,
more for one that leaves it. The longest screen-on times are those of a stop of 40 cycles, the test machine's. Both
columns are what `talk`, `read` and `turnaround` in `tools/roms-kernal-serial-timing.test.mjs` return in its tests, PAL
and NTSC, Tf rounded outwards to whole cycles. Try is the time Jim Butterfield's article, another of the references,
gives on page 180: the listener releases DATA, and "within 60 microseconds" the talker pulls CLK.

`tools/roms-kernal-serial-timing.test.mjs` holds the KERNAL to the table on a PAL and an NTSC machine, with the screen
on and off and the stop at every cycle of a byte, and with the screen off to the counts above. It also shortens or
lengthens each delay: Tne, Try, Tye and Tei then leave the table and the test sees it, while Ts, Tv and Tbb stay inside
with the shortest delay there is, 42, 42 and 165 cycles, so there the counts are what holds the delay.

The same tests have the KERNAL read a talker that keeps to the limits: Tne of 0 and of 200 µs, Try of 0 and of 60 µs,
Tbb of 100 µs, and bits as short as the table's note 4 lets an external device send them. The note's text asks 60 µs at
least of Tv, and the table marks the note at Ts, not at Tv, so the KERNAL is held to 60 µs of each with the screen on.
Every talker the KERNAL hears is an external device, so this design reads the note as that talker's minimum for Ts and
for Tv: it is the minimum the KERNAL works with, as
[ADR-1031](../../decisions/1031-a-protocols-limit-binds-the-party-it-names-and-is-no-figure-to-match.md) asks: a
protocol's limit binds the party it names.
The article gives the reason on the same page: the video chip "may interrupt the processor for 42 microseconds at a
time". A CLK pull of 20 µs, the table's minimum for Ts, can fall inside such a stop, where no program sees it, so the
KERNAL reads a talker whose Ts is 20 µs with the screen off alone.

The table's other rows are the other side's, or ask nothing of the KERNAL that a row above doesn't. Of the other side's,
the KERNAL waits without limit for Th, "ready for data", 1138 cycles for Tat, a device's answer to ATN, and 1240 cycles
or more for Tf, the listener's accept, where the table allows 1000 µs for each of the last two. In
`roms/kernal/serial.asm` the 1138 are the wait of `iec_delay` that `iec_command` makes with 225, and the 1240 the 40
looks of `iec_send_taken`, 31 cycles apart. The screen's stops add to them. Tdc and Tda, a device's answer in
[the turnaround](#the-turnaround) and its hold, are the talker's to be, and
[dos1541.md](dos1541.md#the-published-timings) gives the drive's. Tfr, from the last byte's accept to the release of the
lines, is no shorter than Tbb where the KERNAL talks, since CLK stays low until its next byte, and where it listens DATA
stays low until the talker releases CLK or a command's ATN comes, 124 cycles or more after the accept, as
[dos1541.md](dos1541.md#sending-a-byte) says. The figure draws no Tpr, "byte-acknowledge", which note 4 gives to the
talker: the KERNAL changes no line for 182 cycles after an accept.

## Status

The KERNAL keeps the bus's status in `$90`, which `READST` returns and BASIC's `ST` reads, unless the RS-232 channel
was the last I/O used ([kernal.md](kernal.md#rs-232)):

| Bit | Value | Meaning |
| --- | --- | --- |
| 0 | 1 | Write time-out: the listener didn't accept a byte |
| 1 | 2 | Read time-out: the talker sent nothing, or a bit of a byte didn't come |
| 6 | 64 | End of file: the byte just read was the last |
| 7 | 128 | Device not present |

A new `TALK` sets the status to 0 and a new `LISTEN` clears bits 0 and 7, as [kernal.md](kernal.md#channels) says.
