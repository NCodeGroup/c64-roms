// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the test machine's 1541 (tools/c64sim/drive1541.mjs): its memory, its VIAs, the head and the bytes under it,
// and a drive inside a machine, with small ROMs the test assembles.

import assert from 'node:assert/strict';
import { SerialBus } from './c64sim/c64.mjs';
import { Drive1541 } from './c64sim/drive1541.mjs';
import { blankDisk, d64FromDisk, decodeGcr, diskFromD64, encodeGcr, NO_BYTE, sectorsOfRing } from './c64sim/gcr.mjs';
import { Machine } from './c64sim/machine.mjs';
import { assemble, callDrive } from './c64sim/rig.mjs';
import { sampleDisk } from './c64sim/sample-disk.mjs';
import { needsTass, tassTest as test } from './test-needs.mjs';

// A 16 KB drive ROM whose code starts at $C000 and whose three vectors name it.
function rom(code) {
  return assemble([
    '        .cpu "6502"',
    '        * = $c000',
    'start',
    code,
    '        .fill $fffa - *, $ff',
    '        .word start, start, start',
    '',
  ].join('\n'));
}

// Assembled only where tassTest runs this file's tests: without 64tass they are skipped and nothing runs it.
const IDLE = needsTass() ? null : rom('        jmp start');
const SAMPLE = sampleDisk();

// A reset drive on a bus of its own.
function drive(options) {
  const result = new Drive1541({ rom: IDLE, bus: new SerialBus(), ...options });
  result.reset();
  return result;
}

// A machine whose C64 loops at $0200 and whose drive runs `code`.
function machine(code, disk) {
  const kernal = new Uint8Array(0x2000);
  kernal[0x1ffd] = 0x02;
  const result = new Machine({
    kernal,
    basic: new Uint8Array(0x2000),
    chargen: new Uint8Array(0x1000),
    drive: rom(code),
    disk,
  });
  result.c64.ram.set([0x4c, 0x00, 0x02], 0x0200);
  result.reset();
  return result;
}

// Code that finds a header block's ten bytes under the head and stores them at $0200.
function readHeader(control, latch = '$01') {
  return `        lda #$6f
        sta $1c02
        lda #$ee
        sta $1c0c
        lda #${latch}
        sta $1c0b
        lda #${control}
        sta $1c00
sync    bit $1c00
        bmi sync
        clv
first   bvc first
        lda $1c01
        cmp #$52
        bne sync
        ldx #0
store   sta $0200,x
        inx
        cpx #10
        beq done
        clv
next    bvc next
        lda $1c01
        jmp store
done    rts`;
}

test('the idle ROM is 16384 bytes with its jump and its three vectors', () => {
  assert.equal(IDLE.length, 16384);
  assert.deepEqual([...IDLE.subarray(0, 3)], [0x4c, 0x00, 0xc0]);
  assert.equal(IDLE[3], 0xff);
  assert.deepEqual([...IDLE.subarray(0x3ffa)], [0x00, 0xc0, 0x00, 0xc0, 0x00, 0xc0]);
});

test('callDrive returns the registers and throws when the routine does not return', () => {
  const m = machine(`        jmp start
add     clc
        adc #1
        inx
        dey
        sec
        rts`);
  assert.deepEqual(callDrive(m, 0xc003, { a: 4, x: 5, y: 6 }), { a: 5, x: 6, y: 5, carry: true, cycles: 16 });
  assert.equal(m.drive.cpu.pc, 0x0100);
  assert.throws(() => callDrive(m, 0xc000, {}, 1000), /the drive did not return after 1000 cycles/);
});

test('the drive has its RAM, two VIAs and the ROM twice, and nothing else', () => {
  const d = drive();
  assert.equal(d.read(0xc000), 0x4c);
  assert.equal(d.read(0x8000), 0x4c);
  assert.equal(d.read(0xfffc), 0x00);
  assert.equal(d.read(0xbffd), 0xc0);
  d.write(0x07ff, 0x12);
  assert.equal(d.read(0x07ff), 0x12);
  assert.equal(d.ram[0x07ff], 0x12);
  d.write(0x0800, 0x34);
  d.write(0xc000, 0x34);
  assert.equal(d.ram[0], 0);
  assert.equal(d.read(0xc000), 0x4c);
  for (const address of [0x0800, 0x17ff, 0x1810, 0x1bff, 0x1c10, 0x7fff]) assert.equal(d.read(address), 0xff);
});

test("VIA 1's port B carries the serial bus", () => {
  for (const device of [8, 9, 10, 11]) {
    assert.equal(drive({ device }).read(0x1800) & 0x60, (device - 8) << 5);
  }
  const d = drive();
  const { bus } = d;
  d.write(0x1800, 0x0a);
  assert.equal(bus.driveData, false);
  assert.equal(bus.driveClk, false);
  assert.equal(d.read(0x1800), 0x1a);
  d.write(0x1800, 0);
  d.write(0x1802, 0x1a);
  assert.equal(d.read(0x1800), 0x00);
  bus.c64Clk = true;
  assert.equal(d.read(0x1800), 0x04);
  bus.c64Clk = false;
  bus.c64Data = true;
  assert.equal(d.read(0x1800), 0x01);
  bus.c64Data = false;
  d.write(0x1800, 0x02);
  assert.equal(bus.dataLow, true);
  assert.equal(d.read(0x1800), 0x03);
  d.write(0x1800, 0x08);
  assert.equal(bus.dataLow, false);
  assert.equal(bus.clkLow, true);
  assert.equal(d.read(0x1800), 0x0c);
  d.write(0x1800, 0);
  d.write(0x180c, 0x01);
  bus.c64Atn = true;
  assert.equal(bus.dataLow, false);
  assert.equal(d.read(0x180d) & 2, 0);
  d.watchBus();
  assert.equal(bus.dataLow, true);
  assert.equal(d.read(0x1800), 0x81);
  assert.equal(d.read(0x180d) & 2, 2);
  d.write(0x1800, 0x10);
  assert.equal(bus.dataLow, false);
  assert.equal(d.read(0x1800), 0x90);
  bus.c64Atn = false;
  d.watchBus();
  assert.equal(bus.dataLow, true);
  assert.equal(d.read(0x1800), 0x11);
  d.write(0x1800, 0);
  assert.equal(bus.dataLow, false);
  assert.equal(d.read(0x1800), 0x00);
  d.write(0x180d, 0x7f);
  d.write(0x180e, 0x82);
  bus.c64Atn = true;
  d.step();
  assert.equal(d.cpu.irq, true);
  d.read(0x1801);
  d.step();
  assert.equal(d.cpu.irq, false);
  d.write(0x180c, 0x00);
  bus.c64Atn = false;
  d.step();
  assert.equal(d.cpu.irq, true);
  d.write(0x180d, 0x02);
  bus.c64Atn = true;
  d.step();
  assert.equal(d.cpu.irq, false);
});

test("VIA 2's port B steps the head and switches the motor and the LED", () => {
  const d = drive();
  assert.equal(d.halfTrack, 34);
  d.write(0x1c00, 0x0d);
  assert.equal(d.halfTrack, 34);
  assert.equal(d.motor, false);
  assert.equal(d.led, false);
  assert.equal(d.read(0x1c00), 0xef);
  d.write(0x1c00, 0);
  d.write(0x1c02, 0x6f);
  assert.equal(d.read(0x1c00), 0x80);
  assert.equal(drive({ disk: diskFromD64(SAMPLE) }).read(0x1c00), 0xff);
  // Half track 34 has phase 2: a phase one more than the head's half track has takes the head up one, one less
  // down one, and the opposite phase and the same one move nothing.
  const phases = [3, 0, 1, 2, 1, 0, 3, 2, 0, 1, 0, 0, 2];
  const expected = [35, 36, 37, 38, 37, 36, 35, 34, 34, 33, 32, 32, 32];
  phases.forEach((phase, i) => {
    d.write(0x1c00, phase);
    assert.equal(d.halfTrack, expected[i], `phase write ${i}`);
  });
  for (let i = 0; i < 40; i += 1) d.write(0x1c00, (3 - i) & 3);
  assert.equal(d.halfTrack, 0);
  for (let i = 0; i < 91; i += 1) d.write(0x1c00, (1 + i) & 3);
  assert.equal(d.halfTrack, 83);
  const flags = [[0x07, true, false], [0x0b, false, true], [0x0f, true, true], [0x03, false, false]];
  for (const [value, motor, led] of flags) {
    d.write(0x1c00, value);
    assert.equal(d.motor, motor);
    assert.equal(d.led, led);
    assert.equal(d.halfTrack, 83);
  }
  d.write(0x1c00, 0x0f);
  d.reset();
  assert.equal(d.motor, false);
  assert.equal(d.led, false);
  assert.equal(d.halfTrack, 83);
  assert.equal(d.cycles, 0);
});

test("the head rests where the stepper's phase is its half track's, and the stops hold it", () => {
  // A half track's phase is its number modulo 4: 0 on track 1, half track 0, and 2 on track 18, half track 34.
  const at = (halfTrack, phase) => {
    const d = drive();
    d.write(0x1c02, 0x6f);
    d.halfTrack = halfTrack;
    d.write(0x1c00, phase);
    return d;
  };
  for (const [halfTrack, phase, expected] of [[0, 0, 0], [34, 2, 34], [34, 0, 34], [35, 3, 35], [35, 2, 34],
    [35, 0, 36], [35, 1, 35], [36, 0, 36], [36, 3, 35], [36, 1, 37], [68, 0, 68], [0, 3, 0], [83, 0, 83]]) {
    assert.equal(at(halfTrack, phase).halfTrack, expected, `half track ${halfTrack}, phase ${phase}`);
  }
  // 90 half steps outwards from the half tracks 34 to 37: against the stop of track 1 the head stays for the phases
  // 3 and 2, hops in half a track for 1 and back for 0, so it ends on track 1 with that track's phase only when
  // the last phase is 0.
  for (const [first, rest, phase] of [[34, 0, 0], [35, 1, 1], [36, 0, 2], [37, 0, 3]]) {
    const d = at(first, first & 3);
    for (let i = 1; i <= 90; i += 1) d.write(0x1c00, (first - i) & 3);
    assert.equal(d.read(0x1c00) & 3, phase, `from half track ${first}: the last phase`);
    assert.equal(d.halfTrack, rest, `from half track ${first}: the half track`);
  }
  // A head left on track 1 with phase 2 loses the first two half steps inwards: it is a track short from then on.
  const short = at(0, 2);
  [[3, 0], [0, 0], [1, 1], [2, 2]].forEach(([phase, expected], i) => {
    short.write(0x1c00, phase);
    assert.equal(short.halfTrack, expected, `from the stop, phase write ${i}`);
  });
  // The stop of the other end, half track 83, whose phase is 3.
  const top = at(83, 3);
  [[0, 83], [1, 83], [2, 82], [3, 83]].forEach(([phase, expected], i) => {
    top.write(0x1c00, phase);
    assert.equal(top.halfTrack, expected, `at the far stop, phase write ${i}`);
  });
});

test('a ROM reads header blocks from the track under the head', () => {
  const id1 = SAMPLE[0x165a2];
  const id2 = SAMPLE[0x165a3];
  const cases = [['$44', undefined, 18], ['$64', 0, 1], ['$04', 68, 35]];
  for (const [control, halfTrack, track] of cases) {
    const m = machine(readHeader(control), SAMPLE);
    if (halfTrack !== undefined) m.drive.halfTrack = halfTrack;
    callDrive(m, 0xc000);
    const bytes = m.drive.ram.slice(0x0200, 0x020a);
    assert.deepEqual([...bytes], [...m.drive.disk[track - 1].subarray(5, 15)]);
    assert.deepEqual([...decodeGcr(bytes)], [8, track ^ id1 ^ id2, 0, track, id2, id1, 15, 15]);
    assert.equal(m.drive.motor, true);
  }
});

test('no sync is seen with the wrong bit rate, no motor, no disk or between tracks', () => {
  const limit = 400000;
  const never = (control, disk, setup = () => {}) => {
    const m = machine(readHeader(control), disk);
    setup(m.drive);
    assert.throws(() => callDrive(m, 0xc000, {}, limit), /the drive did not return after 400000 cycles/);
    return m.drive;
  };
  assert.ok(never('$64', SAMPLE).position > 14000);
  assert.equal(never('$40', SAMPLE).position, 0);
  never('$44');
  never('$47', SAMPLE, (d) => { d.halfTrack = 35; });
  never('$04', SAMPLE, (d) => { d.halfTrack = 70; });
  const wrong = never('$24', SAMPLE);
  assert.equal(wrong.read(0x1c01), 0);
  assert.equal(wrong.read(0x1c00) & 0x80, 0x80);
});

test('port A reads the byte under the head only while VIA 2 latches it', () => {
  const m = machine(readHeader('$44', '$00'), SAMPLE);
  assert.throws(() => callDrive(m, 0xc000, {}, 400000), /the drive did not return after 400000 cycles/);
  assert.ok(m.drive.position > 14000);
  assert.equal(m.drive.read(0x1c01), 0);
  m.drive.write(0x1c0b, 0x01);
  assert.equal(m.drive.read(0x1c01), m.drive.lastByte);
  assert.notEqual(m.drive.lastByte, 0);
});

test("a byte's time is the track's", () => {
  for (const [halfTrack, time] of [[0, 26], [32, 26], [34, 28], [46, 28], [48, 30], [58, 30], [60, 32], [68, 32]]) {
    const d = drive({ disk: diskFromD64(SAMPLE) });
    d.halfTrack = halfTrack;
    d.write(0x1c02, 0x6f);
    d.write(0x1c00, 0x04);
    while (d.cycles < 3000 * time) d.step();
    assert.ok(Math.abs(d.position - 3000) <= 1, `half-track ${halfTrack}: ${d.position}`);
  }
});

test('the drive answers ATN without an instruction of its own', () => {
  const m = machine(`loop    lda $1800
        sta $10
        jmp loop`);
  m.run(100);
  assert.ok(m.drive.cycles >= m.c64.cycles);
  assert.equal(m.drive.ram[0x10], 0x1a);
  m.c64.ram.set([0xa9, 0x3f, 0x8d, 0x02, 0xdd, 0xa9, 0x08, 0x8d, 0x00, 0xdd, 0xad, 0x00, 0xdd, 0x85, 0x10, 0x4c, 0x0f,
    0x03], 0x0300);
  m.c64.cpu.pc = 0x0300;
  m.drive.via1.write(12, 0x01);
  m.run(40);
  assert.equal(m.c64.ram[0x10] & 0x80, 0);
  assert.equal(m.drive.ram[0x10], 0x9b);
  assert.equal(m.c64.bus.dataLow, true);
  assert.equal(m.drive.via1.read(13) & 2, 2);
  m.reset();
  assert.equal(m.drive.cycles, 0);
  assert.equal(m.drive.cpu.pc, 0xc000);
});

test("bit 4 of VIA 2's port B reads 0 for a protected disk and for no disk", () => {
  const d = drive({ disk: diskFromD64(SAMPLE), writeProtected: true });
  assert.equal(d.read(0x1c00) & 0x10, 0);
  d.writeProtected = false;
  assert.equal(d.read(0x1c00) & 0x10, 0x10);
  d.disk = null;
  assert.equal(d.read(0x1c00) & 0x10, 0);
  assert.equal(drive().writeProtected, false);
});

test('an unformatted disk gives no sync and reads $00', () => {
  const m = machine(readHeader('$44'));
  m.drive.disk = blankDisk();
  assert.throws(() => callDrive(m, 0xc000, {}, 400000), /the drive did not return after 400000 cycles/);
  assert.ok(m.drive.position > 14000);
  assert.equal(m.drive.read(0x1c00) & 0x90, 0x90);
  assert.equal(m.drive.read(0x1c01), 0x00);
});

// Code that finds the header whose ten bytes are at $0200 and writes the 325 bytes at $0300 behind it as a data block:
// 8 bytes of the gap pass, then the head writes a sync mark of 5 bytes $FF, the block and one $55, each byte stored at
// a byte-ready.
function writeBlock(control) {
  return `        lda #$6f
        sta $1c02
        lda #$ee
        sta $1c0c
        lda #$01
        sta $1c0b
        lda #${control}
        sta $1c00
find    bit $1c00
        bmi find
        clv
        ldx #0
match   bvc match
        clv
        lda $1c01
        cmp $0200,x
        bne find
        inx
        cpx #10
        bne match
        lda #$ff
        sta $1c01
        ldx #8
gap     bvc gap
        clv
        dex
        bne gap
        sta $1c03
        lda #$ce
        sta $1c0c
        ldx #4
mark    bvc mark
        clv
        dex
        bne mark
        ldy #0
low     bvc low
        clv
        lda $0300,y
        sta $1c01
        iny
        bne low
high    bvc high
        clv
        lda $0400,y
        sta $1c01
        iny
        cpy #69
        bne high
tail    bvc tail
        clv
        lda #$55
        sta $1c01
last    bvc last
        clv
        lda #$ee
        sta $1c0c
        lda #$00
        sta $1c03
        rts`;
}

// Runs writeBlock on the sample disk for sector 5 of track 18, with `setup` done to the drive first, and lets the cell
// pass in which the program switched the head back.
function written(setup = () => {}) {
  const m = machine(writeBlock('$44'), SAMPLE);
  const before = m.drive.disk.map((ring) => ring.slice());
  const id1 = SAMPLE[0x165a2];
  const id2 = SAMPLE[0x165a3];
  const data = Uint8Array.from({ length: 256 }, (_, index) => (index * 13 + 5) & 0xff);
  const block = encodeGcr([0x07, ...data, data.reduce((sum, byte) => sum ^ byte, 0), 0x00, 0x00]);
  m.drive.ram.set(encodeGcr([0x08, 5 ^ 18 ^ id2 ^ id1, 5, 18, id2, id1, 0x0f, 0x0f]), 0x0200);
  m.drive.ram.set(block, 0x0300);
  setup(m.drive);
  const { cycles } = callDrive(m, 0xc000);
  m.drive.turn(28);
  return { drive: m.drive, before, id1, id2, data, block, cycles };
}

test('a program on the drive writes a sector that decodes to the same bytes', () => {
  const { drive: d, before, id1, id2, data, block } = written();
  // Sector 5 is bytes 1815 to 2177 of the ring: its sync mark, its header, 9 bytes of gap, then the data block's sync
  // mark at 1839, the block at 1844 and the tail gap at 2169. A byte stored at a byte-ready is written in the cell
  // after the one passing then, so the mark and the block lie where they lay, and the cells in which the head was
  // switched, the gap's last and the tail gap's first, hold no byte.
  const expected = before[17].slice();
  expected[1838] = NO_BYTE;
  expected.set(block, 1844);
  expected[2169] = NO_BYTE;
  assert.deepEqual(d.disk[17], expected);
  d.disk.forEach((ring, index) => {
    if (index !== 17) assert.deepEqual(ring, before[index]);
  });
  assert.deepEqual(sectorsOfRing(d.disk[17])[5], { track: 18, sector: 5, id1, id2, data, error: null });
  const image = SAMPLE.slice();
  image.set(data, 0x16500 + 5 * 256);
  assert.deepEqual(d64FromDisk(d.disk), image);
  assert.equal(d.via2.pcr, 0xee);
  assert.equal(d.via2.ddra, 0x00);
});

test('a protected disk stays unchanged, and the program that writes takes the same cycles', () => {
  const { drive: d, before, cycles } = written((drive) => { drive.writeProtected = true; });
  assert.deepEqual(d.disk, before);
  assert.deepEqual(d64FromDisk(d.disk), SAMPLE);
  assert.equal(d.read(0x1c00) & 0x10, 0);
  assert.equal(cycles, written().cycles);
});

// Code that waits for a byte-ready, switches the head to writing with 1 in port A, stores 2 to 50 at the byte-readys
// that follow, and switches the head back two byte-readys after the one at which it stored 50.
function writeCount(control) {
  return `        lda #$6f
        sta $1c02
        lda #$ee
        sta $1c0c
        lda #${control}
        sta $1c00
        lda #1
        sta $1c01
        clv
ready   bvc ready
        clv
        lda #$ff
        sta $1c03
        lda #$ce
        sta $1c0c
        ldx #2
count   bvc count
        clv
        stx $1c01
        inx
        cpx #51
        bne count
        ldx #2
rest    bvc rest
        clv
        dex
        bne rest
        lda #$ee
        sta $1c0c
        lda #$00
        sta $1c03
        rts`;
}

test('a write longer than the track goes on over its start', () => {
  // 50 bytes onto a ring of 40 cells: 40 to 50 lie over 1 to 11, the cell after them is the one the head was switched
  // back in, and 12 to 39 stay.
  const m = machine(writeCount('$44'));
  m.drive.disk = blankDisk();
  m.drive.disk[17] = new Uint8Array(40).fill(0x55);
  callDrive(m, 0xc000);
  m.drive.turn(28);
  const ring = [...m.drive.disk[17]];
  const start = ring.indexOf(40);
  const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
  assert.deepEqual([...ring.slice(start), ...ring.slice(0, start)], [...numbers(40, 50), NO_BYTE, ...numbers(12, 39)]);
  // Track 35 of a disk made from an image is 6171 cells: a turn and three cells of one byte fill every one.
  const d = drive({ disk: diskFromD64(SAMPLE) });
  d.halfTrack = 68;
  d.write(0x1c02, 0x6f);
  d.write(0x1c00, 0x04);
  d.write(0x1c03, 0xff);
  d.write(0x1c01, 0xaa);
  d.write(0x1c0c, 0xce);
  d.turn(32 * 6174);
  assert.equal(d.position, 6174);
  assert.equal(d.disk[34].length, 6171);
  assert.ok(d.disk[34].every((byte) => byte === 0xaa));
});

test('byte-ready paces a write, and a cell the head cannot write whole holds no byte', () => {
  // A drive whose head is over a ring of eight cells on track 18, with the motor on and $A5 in port A.
  const made = (control = 0x44, options = {}) => {
    const d = drive({ disk: blankDisk(), ...options });
    if (d.disk) d.disk[17] = new Uint8Array(8).fill(0x55);
    d.write(0x1c02, 0x6f);
    d.write(0x1c00, control);
    d.write(0x1c03, 0xff);
    d.write(0x1c01, 0xa5);
    return d;
  };
  // Two cells' time with the head writing from the first cycle.
  const twoCells = (pcr, ...rest) => {
    const d = made(...rest);
    d.write(0x1c0c, pcr);
    d.turn(56);
    return d;
  };

  // The head reads for 10 cycles of a cell and writes from then on: byte-ready comes when the cell's 28 cycles are up.
  let d = made();
  d.write(0x1c0c, 0xee);
  d.turn(10);
  d.write(0x1c0c, 0xce);
  d.cpu.v = false;
  d.turn(17);
  assert.equal(d.cpu.v, false);
  d.turn(1);
  assert.equal(d.cpu.v, true);
  // $5A, stored in the second cell, is written in the third, and the head is switched back 10 cycles into the fourth.
  d.write(0x1c01, 0x5a);
  d.turn(56);
  assert.equal(d.read(0x1c00) & 0x80, 0x80);
  assert.equal(d.read(0x1c01), 0x5a);
  d.turn(10);
  d.write(0x1c0c, 0xee);
  d.turn(18);
  assert.deepEqual([...d.disk[17]], [NO_BYTE, 0xa5, 0x5a, NO_BYTE, 0x55, 0x55, 0x55, 0x55]);

  // A head switched where one cell ends and the next begins has written none of the next, or all of it.
  d = twoCells(0xce);
  d.write(0x1c0c, 0xee);
  d.turn(28);
  assert.deepEqual([...d.disk[17]], [NO_BYTE, 0xa5, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55]);
  d = made();
  d.write(0x1c0c, 0xee);
  d.turn(28);
  d.write(0x1c0c, 0xce);
  d.turn(28);
  assert.deepEqual([...d.disk[17]], [0x55, 0xa5, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55]);

  // With CA2 not held high the head writes all the same, and no byte is ready.
  d = twoCells(0xc0);
  assert.equal(d.cpu.v, false);
  assert.equal(d.disk[17][1], 0xa5);
  // At another bit rate than the track's, the cells it passes hold no byte.
  d = twoCells(0xce, 0x04);
  assert.equal(d.cpu.v, true);
  assert.deepEqual([...d.disk[17]], [NO_BYTE, NO_BYTE, 0x55, 0x55, 0x55, 0x55, 0x55, 0x55]);
  // A protected disk, no disk and a head between two tracks: byte-ready comes, and nothing is written.
  d = twoCells(0xce, 0x44, { writeProtected: true });
  assert.equal(d.cpu.v, true);
  assert.ok(d.disk[17].every((byte) => byte === 0x55));
  assert.equal(twoCells(0xce, 0x44, { disk: null }).cpu.v, true);
  d = made();
  d.halfTrack = 35;
  d.write(0x1c0c, 0xce);
  d.turn(56);
  assert.equal(d.cpu.v, true);
  assert.ok(d.disk[17].every((byte) => byte === 0x55));
  assert.ok(d.disk[18].every((byte) => byte === NO_BYTE));
  // With the motor off the disk stands still.
  d = twoCells(0xce, 0x40);
  assert.equal(d.cpu.v, false);
  assert.equal(d.position, 0);
  assert.ok(d.disk[17].every((byte) => byte === 0x55));
});
