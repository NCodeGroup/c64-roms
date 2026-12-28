// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Holds the KERNAL's side of the serial bus to the table "Serial Bus Timing" on page 365 of the Commodore 64
// Programmer's Reference Guide (Commodore, 1982), https://archive.org/details/c64-programmer-ref, on a PAL and an NTSC
// machine, with the screen on and off. The section "The Published Timings" of docs/designs/own-roms/iec.md gives each
// row and what the KERNAL makes of it.

import assert from 'node:assert/strict';
import { assertCounted } from './annex-figures.mjs';
import { kernalReady, label } from './c64sim/rig.mjs';
import { romTest as test } from './test-needs.mjs';

const SECOND = 0xff93;
const TKSA = 0xff96;
const ACPTR = 0xffa5;
const CIOUT = 0xffa8;
const UNLSN = 0xffae;
const LISTEN = 0xffb1;
const TALK = 0xffb4;
const STATUS = 0x90;

const MACHINES = [
  { name: 'PAL', ntsc: false, clock: 0.985248 },
  { name: 'NTSC', ntsc: true, clock: 1.022727 },
];

// The table's limits in microseconds, the least and the most, for the times the KERNAL sets. TRY's definition is Jim
// Butterfield's, "How The VIC/64 Serial Bus Works", COMPUTE! issue 38 (July 1983), page 180: once the listener releases
// DATA after its EOI answer, the talker pulls CLK "within 60 microseconds".
const LIMITS = {
  TNE: [0, 200],
  TRY: [0, 60],
  TS: [20, Infinity],
  TV: [20, Infinity],
  TBB: [100, Infinity],
  TYE: [200, Infinity],
  TEI: [60, Infinity],
  TF: [0, 1000],
  TR: [20, Infinity],
  TTK: [20, 100],
};

// The shortest and the longest of the talker's times in cycles with the screen off, as iec.md gives them, so a change
// of one of the KERNAL's delays shows even where the table leaves it room. The longest time between two bytes is the
// calling program's.
const TALKER_CYCLES = { TNE: [114, 136], TRY: [12, 18], TS: [112, 171], TV: [127, 127] };
const LEAST_BETWEEN = 270;
const LEAST_RELEASE = 182;

// A machine after start-up with interrupts on, the screen on or off, and `patch`, a list of addresses and bytes,
// written into its KERNAL.
function machine({ ntsc }, screen, patch = []) {
  const m = kernalReady({ ntsc });
  m.c64.cpu.i = false;
  m.c64.kernal = Uint8Array.from(m.c64.kernal);
  for (const [address, value] of patch) m.c64.kernal[address - 0xe000] = value;
  if (!screen) m.c64.write(0xd011, m.c64.vic[0x11] & 0xef);
  return m;
}

// Calls act(now) after every instruction of the C64, and so before the next one reads the port.
function watch(c64, act) {
  const step = c64.step.bind(c64);
  c64.step = () => {
    const added = step();
    act(c64.cycles);
    return added;
  };
}

// The VIC-II stops the CPU for 40 cycles once in 8 lines, on the last line of each group of 8.
// placeBeam places the beam so that it is `phase` cycles into such a group `ahead` cycles from now,
// so phases 0 to 8 lines' cycles less 1 put the stop at every cycle of what follows.
function placeBeam(c64, phase, ahead = 0) {
  const lines = 8 * c64.lineCycles;
  const at = (((phase - ahead) % lines) + lines) % lines;
  c64.rasterLine = 100 + Math.floor(at / c64.lineCycles);
  c64.lineCycle = at % c64.lineCycles;
}

// The shortest and the longest of each time add() is given.
function recorder() {
  const times = {};
  const add = (name, cycles) => {
    const [least, most] = times[name] ?? [Infinity, 0];
    times[name] = [Math.min(least, cycles), Math.max(most, cycles)];
  };
  return { times, add };
}

// Has the KERNAL send $28, $6F, two data bytes and $3F to a listener, once for each phase of the beam, and returns the
// shortest and the longest of each of its times in cycles, and what the listener received wrongly. The listener holds
// each byte off for another number of cycles, accepts it at once or after the table's 1000 us at most, and answers EOI
// after its typical 250 us with the 80 us that note 5 asks of an external device. `due` is the cycle its next change
// of DATA is due at, which the KERNAL sees from its next instruction on.
function talk(kind, screen, patch = []) {
  const m = machine(kind, screen, patch);
  const { c64 } = m;
  const { bus } = c64;
  const lines = 8 * c64.lineCycles;
  const us = (time) => Math.ceil(time * kind.clock);
  const { times, add } = recorder();
  let phase = 0;
  let state = 'off';
  let due = 0;
  let from = 0;
  let data = false;
  let atn = false;
  let bits = [];
  let last = false;
  let accepted = null;
  let received = [];
  watch(c64, (now) => {
    if (bus.atnLow && !atn) {
      bus.driveData = true;
      state = 'attention';
      accepted = null;
    } else if (!bus.atnLow && atn && received.at(-1) === 0x3f) {
      bus.driveData = false;
      state = 'off';
    }
    if (!bus.atnLow && atn) add('TR', now - accepted);
    atn = bus.atnLow;
    if (state === 'attention' && bus.c64Clk) state = 'between';
    if (state === 'between' && !bus.c64Clk) {
      if (accepted !== null) add('TBB', now - accepted);
      due = now + 60 + (phase % 27);
      placeBeam(c64, phase, due - now);
      bits = [];
      last = false;
      state = 'hold-off';
    } else if (state === 'hold-off' && now >= due) {
      bus.driveData = false;
      state = 'ready';
    } else if (state === 'ready' && bus.c64Clk) {
      add(last ? 'TRY' : 'TNE', now - due);
      from = now;
      data = bus.c64Data;
      state = 'low';
    } else if (state === 'ready' && !last && now - due >= us(250)) {
      // The KERNAL looks for the answer's end every 7 cycles: each of the 7 places in its loop meets the stop 0 to 71
      // cycles after that end.
      bus.driveData = true;
      due = now + us(80) + (phase % 7);
      placeBeam(c64, lines - c64.lineCycles - Math.floor(phase / 7), due - now);
      last = true;
      state = 'answer';
    } else if (state === 'answer' && now >= due) {
      bus.driveData = false;
      state = 'ready';
    } else if (state === 'low') {
      if (bus.c64Data !== data) {
        data = bus.c64Data;
        from = now;
      }
      if (!bus.c64Clk) {
        add('TS', now - from);
        from = now;
        bits.push(data ? 0 : 1);
        state = 'high';
      }
    } else if (state === 'high' && (bus.c64Clk || bus.c64Data !== data)) {
      add('TV', now - from);
      from = now;
      data = bus.c64Data;
      due = now + (phase & 1 ? us(1000) - (phase % 31) : phase % 31);
      state = bits.length === 8 ? 'frame' : 'low';
    } else if (state === 'frame' && now >= due) {
      bus.driveData = true;
      accepted = due;
      received.push(bits.reduce((byte, bit, n) => byte | (bit << n), 0) | (last ? 0x100 : 0));
      state = 'between';
    }
  });
  const wrong = [];
  for (; phase < lines; phase += 1) {
    received = [];
    const [one, two] = [phase & 0xff, (phase * 7) & 0xff];
    m.call(LISTEN, { a: 8 });
    m.call(SECOND, { a: 0x6f });
    m.call(CIOUT, { a: one });
    m.call(CIOUT, { a: two });
    m.call(UNLSN);
    const got = `${received.map((byte) => byte.toString(16))}, status ${c64.ram[STATUS]}`;
    if (got !== `${[0x28, 0x6f, one, two | 0x100, 0x3f].map((byte) => byte.toString(16))}, status 0`) wrong.push(got);
  }
  return { times, wrong };
}

// Has a talker that keeps `times` send the KERNAL three bytes for each phase of the beam: in microseconds, TNE, or TRY
// for the `last` byte, from DATA's release to its first CLK pull, then for each bit TS with CLK low and TV with it
// high, and TBB from the KERNAL's accept to the next byte. Returns the shortest and the longest of the KERNAL's own
// times in cycles, and the bytes ACPTR returned wrongly, or with a status other than 0, or $40 for the last.
function read(kind, screen, last, sent, patch = []) {
  const m = machine(kind, screen, patch);
  const { c64 } = m;
  const { bus } = c64;
  const us = (time) => time * kind.clock;
  const { times, add } = recorder();
  const [low, bit] = [us(sent.TS), us(sent.TS + sent.TV)];
  let phase = 0;
  let byte = 0;
  let state = 'between';
  let from = 0;
  m.call(label('iec_data_pull'));
  bus.driveClk = true;
  watch(c64, (now) => {
    if (state === 'between' && now - from >= us(sent.TBB)) {
      bus.driveClk = false;
      state = 'send';
    } else if (state === 'send' && !bus.c64Data) {
      placeBeam(c64, phase);
      from = last ? now : now + us(sent.TNE);
      state = last ? 'end' : 'bits';
    } else if (state === 'end' && bus.c64Data) {
      add('TYE', now - from);
      from = now;
      state = 'answered';
    } else if (state === 'answered' && !bus.c64Data) {
      add('TEI', now - from);
      placeBeam(c64, phase);
      from = now + us(sent.TRY);
      state = 'bits';
    }
    if (state === 'bits' && now >= from) {
      const n = Math.floor((now - from) / bit);
      bus.driveClk = n >= 8 || now - from - n * bit < low;
      bus.driveData = n < 8 && ((byte >> n) & 1) === 0;
      if (n >= 8) {
        from += 8 * bit;
        state = 'accept';
      }
    }
    if (state === 'accept' && bus.c64Data) {
      add('TF', now - from);
      from = now;
      state = 'between';
    }
  });
  const wrong = [];
  for (; phase < 8 * c64.lineCycles; phase += 1) {
    for (byte of [0x55, 0xaa, 0x3c]) {
      c64.ram[STATUS] = 0;
      const { a } = m.call(ACPTR, {}, 30000);
      if (a !== byte || c64.ram[STATUS] !== (last ? 0x40 : 0)) wrong.push(`$${byte.toString(16)} at phase ${phase}`);
      // A byte the KERNAL lost: the talker lets go, and starts the next one from CLK low.
      if (state !== 'between') {
        [bus.driveClk, bus.driveData, state, from] = [true, false, 'between', c64.cycles];
        m.call(label('iec_data_pull'));
      }
    }
  }
  return { times, wrong };
}

// The times outside the table on this machine, such as "TRY 96-157 cycles".
function outside(times, { clock }) {
  return Object.entries(times)
    .filter(([name, [least, most]]) => least < LIMITS[name][0] * clock || most > LIMITS[name][1] * clock)
    .map(([name, [least, most]]) => `${name} ${least}-${most} cycles`);
}

for (const kind of MACHINES) {
  for (const screen of [true, false]) {
    const where = `${kind.name}, the screen ${screen ? 'on' : 'off'}`;

    test(`serial bus timing, ${where}: the KERNAL talks within the table's limits`, () => {
      const { times, wrong } = talk(kind, screen);
      assert.deepEqual(Object.keys(times).sort(), ['TBB', 'TNE', 'TR', 'TRY', 'TS', 'TV']);
      assert.deepEqual(outside(times, kind), []);
      assert.deepEqual(wrong.slice(0, 4), [], `${wrong.length} transfers received wrongly`);
      if (!screen) {
        for (const [name, cycles] of Object.entries(TALKER_CYCLES)) assert.deepEqual(times[name], cycles, name);
        assert.equal(times.TBB[0], LEAST_BETWEEN, 'TBB');
        assert.equal(times.TR[0], LEAST_RELEASE, 'TR');
      }
    });

    // Note 4 asks 60 us of an external talker: its text names TV, and its mark stands at TS too. The screen's stop is
    // 40 cycles, longer than the table's 20 us for TS, so no program sees every CLK pull that short while it is on.
    test(`serial bus timing, ${where}: the KERNAL reads a talker at the table's limits`, () => {
      const bits = { TS: screen ? 60 : 20, TV: 60, TBB: 100 };
      for (const sent of [{ TNE: 0 }, { TNE: 200 }, { TRY: 0 }, { TRY: 60 }]) {
        const last = 'TRY' in sent;
        const { times, wrong } = read(kind, screen, last, { ...bits, ...sent });
        const talker = JSON.stringify(sent);
        assert.deepEqual(Object.keys(times).sort(), last ? ['TEI', 'TF', 'TYE'] : ['TF'], talker);
        assert.deepEqual(outside(times, kind), [], talker);
        assert.deepEqual(wrong.slice(0, 4), [], `${talker}: ${wrong.length} bytes read wrongly`);
      }
    });
  }
}

// Has the KERNAL ask a device to talk, once for each phase of the beam, and returns the shortest and the longest time
// from its release of ATN to its release of CLK, in cycles, and how often it found no talker. The device accepts the
// two command bytes at once, and takes the talker's role 80 cycles after CLK is high.
function turnaround(kind, screen) {
  const m = machine(kind, screen);
  const { c64 } = m;
  const { bus } = c64;
  const { times, add } = recorder();
  let phase = 0;
  let atn = false;
  let clk = false;
  let edges = 0;
  let from = null;
  let due = null;
  watch(c64, (now) => {
    if (bus.atnLow && !atn) {
      [bus.driveClk, bus.driveData, edges] = [false, true, 0];
    } else if (!bus.atnLow && atn) {
      from = now;
    } else if (atn && !bus.c64Clk && clk) {
      if (edges === 0) bus.driveData = false;
    } else if (atn && bus.c64Clk && !clk && !bus.driveData) {
      // The CLK pull before the first bit, then one after each bit.
      edges += 1;
      if (edges === 9) {
        [bus.driveData, edges] = [true, 0];
        placeBeam(c64, phase, 192);
      }
    }
    if (from !== null && !bus.c64Clk) {
      add('TTK', now - from);
      [from, due] = [null, now + 80];
    }
    if (due !== null && now >= due) [bus.driveClk, bus.driveData, due] = [true, false, null];
    atn = bus.atnLow;
    clk = bus.c64Clk;
  });
  let missing = 0;
  for (; phase < 8 * c64.lineCycles; phase += 1) {
    m.call(TALK, { a: 8 });
    m.call(TKSA, { a: 0x6f });
    if (c64.ram[STATUS] !== 0) missing += 1;
  }
  return { times, missing };
}

for (const kind of MACHINES) {
  test(`serial bus timing, ${kind.name}: the KERNAL turns the talker and the listener around within the limits`, () => {
    for (const screen of [true, false]) {
      const { times, missing } = turnaround(kind, screen);
      assert.deepEqual(times, { TTK: [22, screen ? 62 : 22] }, `cycles, the screen ${screen ? 'on' : 'off'}`);
      assert.deepEqual(outside(times, kind), []);
      assert.equal(missing, 0, 'turnarounds without a talker');
    }
  });
}

// The address of the first `bytes` in the 48 bytes of the KERNAL from the label `name` on.
function findBytes(name, ...bytes) {
  const { c64 } = kernalReady();
  const start = label(name);
  for (let at = start; at < start + 48; at += 1) {
    if (bytes.every((byte, n) => c64.read(at + n) === byte)) return at;
  }
  throw new Error(`no ${bytes} behind ${name}`);
}

// Each patch writes another operand, or nop, into one of the KERNAL's delays; $A9 is lda #, $A0 ldy #.
test('serial bus timing: a delay of the KERNAL moved outside its limit is seen', () => {
  const [pal] = MACHINES;
  const names = (times) => outside(times, pal).map((text) => text.split(' ')[0]);
  const talks = (patch) => names(talk(pal, true, patch).times);
  const reads = (patch) => names(read(pal, true, true, { TRY: 0, TS: 60, TV: 60, TBB: 100 }, patch).times);
  const wait = findBytes('iec_send_ready', 0xa9, 11);
  assert.deepEqual(talks([[wait + 1, 27]]), ['TNE'], 'the wait after "ready for data"');
  // Without the ora # and the sta $DD00 behind the wait, CLK goes low with iec_send_bits's call of iec_clk_pull.
  const pull = findBytes('iec_send_acked', 0x09, 0x10, 0x8d, 0x00, 0xdd);
  assert.deepEqual(talks([0, 1, 2, 3, 4].map((n) => [pull + n, 0xea])), ['TRY'], 'the CLK pull after the EOI answer');
  assert.deepEqual(reads([[findBytes('iec_ready', 0xa0, 30) + 1, 10]]), ['TYE'], 'the looks for CLK low');
  assert.deepEqual(reads([[findBytes('iec_ready', 0xa9, 11) + 1, 1]]), ['TEI'], 'the hold of the EOI answer');
});

// The code around these three delays is longer than the table's limit, so the table can't be missed by a shorter one:
// the counts of TALKER_CYCLES and LEAST_BETWEEN are what sees them move.
test('serial bus timing: set-up, data valid and the time between bytes stay inside with the shortest delay', () => {
  const [pal] = MACHINES;
  for (const [time, name, units, least] of [
    ['TS', 'iec_send_set', 15, 42], ['TV', 'iec_send_set', 18, 42], ['TBB', 'iec_send_end', 22, LEAST_BETWEEN - 105],
  ]) {
    const { times } = talk(pal, false, [[findBytes(name, 0xa9, units) + 1, 1]]);
    assert.equal(times[time][0], least, time);
    assert.deepEqual(outside(times, pal), [], time);
  }
});

// The rows of the table in "The Published Timings" of iec.md: the text before a row's two columns, and what each
// column shows of the shortest and the longest time, with the screen off and with it on.
const RANGE = ['# to #', (times) => times];
const SAME = ['#', ([least, most]) => (least === most ? [least] : [least, most])];
const LEAST = ['# or more', ([least]) => [least]];
const ROWS = {
  TNE: ['Tne | - | 40 | 200', RANGE, RANGE],
  TS: ['Ts | 20 | 70 | -', RANGE, RANGE],
  TV: ['Tv | 20 | 20 | -', SAME, RANGE],
  TBB: ['Tbb | 100 | - | -', LEAST, LEAST],
  TRY: ['Try | 0 | 30 | 60', RANGE, RANGE],
  TYE: ['Tye | 200 | 250 | -', SAME, RANGE],
  TEI: ['Tei | 60 | - | -', SAME, RANGE],
  TF: ['Tf | 0 | 20 | 1000', RANGE, RANGE],
  TR: ['Tr | 20 | - | -', LEAST, LEAST],
  TTK: ['Ttk | 20 | 30 | 100', SAME, RANGE],
};

// Every time the KERNAL sets, PAL and NTSC, as talk, read and turnaround give it with the talkers of the test at the
// table's limits, rounded outwards to whole cycles.
function columns(screen) {
  const { times, add } = recorder();
  const bits = { TS: screen ? 60 : 20, TV: 60, TBB: 100 };
  for (const kind of MACHINES) {
    const reads = [{ TNE: 0 }, { TNE: 200 }, { TRY: 0 }, { TRY: 60 }].map((sent) => {
      const last = 'TRY' in sent;
      return [last ? ['TEI', 'TF', 'TYE'] : ['TF'], read(kind, screen, last, { ...bits, ...sent })];
    });
    const talks = [['TBB', 'TNE', 'TR', 'TRY', 'TS', 'TV'], talk(kind, screen)];
    // Each run sees each of its times and no transfer goes wrong, so no column comes from only some of the runs.
    for (const [names, run] of [talks, [['TTK'], turnaround(kind, screen)], ...reads]) {
      const where = `${kind.name}, the run of ${names.join(', ')}`;
      assert.deepEqual(Object.keys(run.times).sort(), names, where);
      assert.equal(run.wrong?.length ?? run.missing, 0, `${where}: transfers that went wrong`);
      for (const [name, [least, most]] of Object.entries(run.times)) {
        add(name, Math.floor(least));
        add(name, Math.ceil(most));
      }
    }
  }
  return times;
}

test("counted cycles: the KERNAL's columns in the table of the published timings", () => {
  const [off, on] = [columns(false), columns(true)];
  assert.deepEqual(Object.keys(off).sort(), Object.keys(ROWS).sort());
  const rows = Object.entries(ROWS).map(([name, [row, [offText, offOf], [onText, onOf]]]) => (
    ['iec.md', `| ${row} | ${offText} | ${onText} |`, [...offOf(off[name]), ...onOf(on[name])]]
  ));
  // The prose beside the tables gives some of these times again: step 3 of "A Byte" Tne, with the screen off and on
  // together, and other paragraphs Try's longest, Ts's and Tv's shortest, Tr, and Tye and Tei with the screen off.
  assertCounted(
    ...rows,
    ['iec.md', 'says, and the KERNAL # to #, as', [off.TNE[0], on.TNE[1]]],
    ['iec.md', "at most # cycles after the answer's end, and # with a stop", [off.TRY[1], on.TRY[1]]],
    ['iec.md', '# cycles for a bit that changes DATA', [off.TS[0]]],
    ['iec.md', 'changes no line for # cycles after an accept', [off.TR[0]]],
    ['dos1541.md', '# cycles or more low and # or more high', [off.TS[0], off.TV[0]]],
    ['iec.md', '`ACPTR` pulls DATA # cycles after it released it, about', [off.TYE[0]]],
    ['iec.md', 'and holds DATA #, as [the C64 listening]', [off.TEI[0]]],
    ['iec.md', '`ACPTR` holds DATA # cycles, about', [off.TEI[0]]],
  );
});
