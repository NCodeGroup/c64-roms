// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Runs the built ROMs on VICE's x64sc, an emulator, for a check the test machine can't answer (ADR-1026), and prints
// what the machine shows. docs/designs/own-roms/emulator.md says how. ./build/test.ps1 runs no x64sc: CI does, through
// tools/vice-sample-disk.mjs, which runs this tool (ADR-1027). The C64 and the drive it starts run no ROM but this
// repository's own.
//
// Usage:
//   node tools/vice.mjs                              prints where x64sc is, or the command that installs it
//   node tools/vice.mjs --install                    installs x64sc and its display on Ubuntu where either is missing
//   node tools/vice.mjs [options] <step> [<step>...] starts the C64, waits for READY. and takes the steps in order
//
// Options:
//   --ntsc             an NTSC machine; PAL without it
//   --tape <file>      a TAP image in the deck, made when the file is missing; what it holds is printed at the end
//   --disk <file>      a D64 image, read-only, in a 1541 with this repository's ROM; without it there is no drive
//   --disk-out <file>  a file to make: the drive gets a copy of the --disk image that it can write to, and the file is
//                      that copy as the last step leaves it
//   --rs232 <baud>     a device on the user port's RS-232 lines, which this tool plays, at that rate; what the C64
//                      sends to it is printed at the end
//   --roms <folder>    the four ROMs; artifacts/roms without it
//
// Steps, each one argument:
//   type <line>      types the line and RETURN
//   wait <text>      runs until a row of the screen holds the text
//   row <text>       fails unless a row of the screen, as the screen step prints it, is the text and nothing more
//   ready            runs until BASIC waits for a key
//   deck <key>       play, record, rewind, forward or stop, a key of the tape deck; record needs --tape
//   sent <bytes>     with --rs232: runs until the C64 has sent these bytes, such as 48 49 0d, behind those of the sent
//                    step before, and fails when it sends another one, or one more right behind them
//   feed <bytes>     with --rs232: sends these bytes to the C64
//   run <ms>         runs for that many milliseconds of this computer's time
//   warp <on|off>    as fast as it goes, as it starts, or at the C64's own speed
//   screen           prints the screen's rows that aren't blank
//   monitor <line>   prints what VICE's monitor answers, and fails when that is an error, ERROR -- and what is wrong

import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodePrograms, decodeTape, pulseType, SHORT } from './c64sim/tape-format.mjs';
import { findOnPath } from './roms-build.mjs';

/** What installs x64sc and the display it draws on where no screen is, on Ubuntu, from its multiverse component. */
export const INSTALL = 'sudo apt-get update && sudo apt-get install -y --no-install-recommends vice xvfb xauth';

// The options that take a path, and the member of parseArguments' answer that holds it.
const PATHS = { '--tape': 'tape', '--disk': 'disk', '--disk-out': 'diskOut', '--roms': 'roms' };
const DECK_KEYS = { stop: 0, play: 1, forward: 2, rewind: 3, record: 4 };
const STEPS = {
  type: true, wait: true, row: true, ready: false, deck: true, sent: true, feed: true, run: true, warp: true,
  screen: false, monitor: true,
};
// The steps that are about the device of --rs232, and the highest rate that VICE's manual names for the user port.
const RS232_STEPS = ['sent', 'feed'];
const MOST_BAUD = 57600;
// A TAP image's header, the most cycles that one byte of 8 cycles gives a pulse, and the most that three bytes give.
const TAP_HEADER = 20;
const TAP_BYTE_CYCLES = 255 * 8;
const TAP_MOST_CYCLES = 0xffffff;

// x64sc attaches no TAP image without data, so a new one begins with short pulses, which belong to its first leader.
const FILLER = 64;

// The screen after a reset, and what BASIC shows that it waits with: $C6 counts the keys that wait, and the cursor
// blinks while $CC is 0 (docs/designs/own-roms/kernal.md).
const SCREEN = 0x0400;
const COLUMNS = 40;
const ROWS = 25;
const KEYS_WAITING = 0xc6;
const CURSOR_OFF = 0xcc;

// The most bytes that one m command of the monitor is asked for.
const MONITOR_BYTES = 200;

// The most characters that one keybuf command types. Each takes up to four of the 253 that the monitor takes behind
// the command's name.
const KEYS_TYPED = 60;

// The monitor's prompt: the memory that its dev command chose, the C64's or a drive's, and an address there.
const PROMPT = /\((?:C|8|9|10|11):\$[0-9a-f]{4}\) /i;

const START_MS = 30_000;
const WAIT_MS = 120_000;
const TYPE_MS = 400;
const POLL_MS = 150;

/** The programs of `names` that aren't on PATH. */
export function missingPrograms(env = process.env, names = ['x64sc', 'xvfb-run']) {
  return names.filter((name) => findOnPath([name], env) === null);
}

/** Installs x64sc and its display with INSTALL when a program is `missing`, and does nothing when none is. */
export function installPrograms(missing = missingPrograms(), run = execFileSync) {
  if (missing.length === 0) return;
  console.log(`Running ${INSTALL}`);
  run('sh', ['-c', INSTALL], { stdio: ['ignore', 'inherit', 'inherit'] });
}

/** The options and steps of a command line, or an error that names the first argument that is neither. */
export function parseArguments(argv) {
  const options = { ntsc: false, roms: join(import.meta.dirname, '..', 'artifacts', 'roms'), steps: [] };
  for (let at = 0; at < argv.length; at += 1) {
    const argument = argv[at];
    if (argument === '--ntsc') {
      options.ntsc = true;
    } else if (Object.hasOwn(PATHS, argument)) {
      at += 1;
      if (argv[at] === undefined) throw new Error(`${argument} needs a path.`);
      options[PATHS[argument]] = resolve(argv[at]);
    } else if (argument === '--rs232') {
      at += 1;
      options.rs232 = /^\d+$/.test(argv[at] ?? '') ? Number(argv[at]) : 0;
      if (options.rs232 < 1 || options.rs232 > MOST_BAUD) {
        throw new Error(`--rs232 needs a rate, a whole number of baud from 1 to ${MOST_BAUD}.`);
      }
    } else {
      options.steps.push(parseStep(argument));
    }
  }
  if (options.diskOut && !options.disk) throw new Error('--disk-out needs --disk, the image to copy.');
  const step = options.steps.find(({ name }) => RS232_STEPS.includes(name));
  if (step && !options.rs232) throw new Error(`The step ${step.name} needs --rs232, the device it is about.`);
  // Without an image VICE's RECORD doesn't go down, so a SAVE would wait at its prompt until a later step gives up.
  if (!options.tape && options.steps.some(({ name, value }) => name === 'deck' && value === 'record')) {
    throw new Error('The step deck record needs --tape, the image to record on.');
  }
  return options;
}

function parseStep(text) {
  const [, name, value] = /^(\S*) ?(.*)$/s.exec(text);
  const valid = Object.hasOwn(STEPS, name) && STEPS[name] === (value !== '')
    && (name !== 'deck' || Object.hasOwn(DECK_KEYS, value))
    && (!RS232_STEPS.includes(name) || /^[\da-f]{2}( [\da-f]{2})*$/i.test(value))
    && (name !== 'run' || /^\d+$/.test(value))
    && (name !== 'warp' || ['on', 'off'].includes(value));
  if (!valid) throw new Error(`"${text}" is no option and no step: tools/vice.mjs lists them at its top.`);
  // Called for its error alone, so a line that can't be typed is refused before x64sc starts.
  if (name === 'type') keyboardParts(value);
  return { name, value };
}

/**
 * A line and RETURN in parts that the monitor's keybuf command takes one after the other: all but letters and digits
 * by code, spaces too, since keybuf drops those that a part begins with.
 */
export function keyboardParts(text) {
  if (!/^[ -Z\[\]a-z]*$/.test(text)) throw new Error(`"${text}" holds a character that this tool can't type.`);
  const keys = [...text.toLowerCase(), '\r'].map((key) => (
    /[a-z0-9]/.test(key) ? key : `\\x${key.charCodeAt(0).toString(16).padStart(2, '0')}`));
  const parts = [];
  while (keys.length > 0) parts.push(keys.splice(0, KEYS_TYPED).join(''));
  return parts;
}

/** The bytes that a sent or a feed step names. */
export function hexBytes(text) {
  return text.split(' ').map((byte) => Number.parseInt(byte, 16));
}

/** Bytes as a sent or a feed step names them. */
export function hexText(bytes) {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ');
}

/** Whether `sent` is all of `expected`, or false while more is to come. A byte that differs or is one more throws. */
export function sentAll(sent, expected) {
  if (sent.some((byte, at) => byte !== expected[at])) {
    throw new Error(`The C64 sent ${hexText(sent)}, not ${hexText(expected)}.`);
  }
  return sent.length === expected.length;
}

/** A version 1 TAP image that holds only a few short pulses, for a tape to record on. */
export function newTape(ntsc) {
  return tapeImage(new Array(FILLER).fill(SHORT), ntsc);
}

/** Makes a new tape at `file`, and leaves a file that is there as it is. */
export function makeTape(file, ntsc) {
  try {
    writeFileSync(file, newTape(ntsc), { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

/**
 * The version 1 TAP image, for a PAL machine or an NTSC one, that tapePulses reads `pulses` from, a list of cycles. A
 * pulse is a byte of 8 cycles each where that gives its length, and else a 0 and the cycles in three bytes. One that is
 * no whole number of cycles, as on a tape off its speed, is rounded to one.
 */
export function tapeImage(pulses, ntsc = false) {
  const data = pulses.flatMap((pulse) => {
    const cycles = Math.round(pulse);
    if (!(cycles >= 1 && cycles <= TAP_MOST_CYCLES)) {
      throw new RangeError(`A TAP image holds no pulse of ${pulse} cycles.`);
    }
    if (cycles % 8 === 0 && cycles <= TAP_BYTE_CYCLES) return [cycles / 8];
    return [0, cycles & 0xff, (cycles >> 8) & 0xff, cycles >> 16];
  });
  const header = Buffer.alloc(TAP_HEADER);
  header.write('C64-TAPE-RAW', 0, 'latin1');
  header[12] = 1;
  header[14] = ntsc ? 1 : 0;
  header.writeUInt32LE(data.length, 16);
  return Buffer.concat([header, Buffer.from(data)]);
}

/** A version 1 TAP image's pulses in cycles: a byte of 8 cycles each, or a 0 and the cycles in three bytes. */
export function tapePulses(bytes) {
  if (bytes.toString('latin1', 0, 12) !== 'C64-TAPE-RAW' || bytes[12] !== 1) {
    throw new Error('The tape is no TAP image of version 1.');
  }
  const pulses = [];
  for (let at = TAP_HEADER; at < bytes.length; at += 1) {
    if (bytes[at] !== 0) {
      pulses.push(bytes[at] * 8);
    } else if (at + 3 < bytes.length) {
      pulses.push(bytes.readUIntLE(at + 1, 3));
      at += 3;
    } else {
      break;
    }
  }
  return pulses;
}

/** What a tape holds, as lines: its pulses' lengths by kind, each copy of a block, and each program. */
export function tapeReport(pulses) {
  const lengths = { S: new Map(), M: new Map(), L: new Map() };
  for (const pulse of pulses) {
    const kind = lengths[pulseType(pulse)];
    kind.set(pulse, (kind.get(pulse) ?? 0) + 1);
  }
  const lines = [`${pulses.length} pulses`];
  for (const [kind, counts] of Object.entries(lengths)) {
    const text = [...counts].sort(([a], [b]) => a - b).map(([cycles, count]) => `${cycles} x${count}`).join(', ');
    lines.push(`  ${kind}: ${text || 'none'}`);
  }
  for (const { leader, second, payload, checksum, parity, ended } of decodeTape(pulses)) {
    lines.push(`copy ${second ? 2 : 1}: leader ${leader}, ${payload.length} bytes, `
      + `checksum ${checksum ? 'right' : 'wrong'}, ${parity} parity errors, end marker ${ended ? 'there' : 'missing'}`);
  }
  return lines;
}

/** What the monitor printed, without its prompts, or null while that doesn't end with a prompt. */
export function monitorAnswer(text) {
  const parts = text.split(PROMPT);
  return parts.length > 1 && parts.at(-1) === '' ? parts.join('').trim() : null;
}

/** The monitor's answer to a line. One that refuses the line or a part of it, in a row that begins ERROR --, throws. */
export function checkAnswer(line, answer) {
  if (/^ERROR -- /m.test(answer)) throw new Error(`VICE's monitor refused "${line}":\n${answer}`);
  return answer;
}

/** The m command for `size` bytes of the C64's memory, which it names, since dev may have chosen a drive's. */
export function memoryCommand(from, size) {
  return `m c:${from.toString(16)} ${(from + size - 1).toString(16)}`;
}

/**
 * The bytes in the monitor's answer to an m command: those of its rows for the C64's memory, which begin >C:, and for
 * the drive's, which begin >8:. A row ends with the same bytes as text, three spaces on.
 */
export function memoryBytes(answer) {
  const rows = [...answer.matchAll(/^>[C8]:[0-9a-f]{4} +((?:[0-9a-f]{2} {1,2})*[0-9a-f]{2})(?= |$)/gim)];
  return rows.flatMap((row) => row[1].split(/\s+/)).map((hex) => Number.parseInt(hex, 16));
}

/** A screen's codes as its rows: letters, digits and signs, and "." for every other character. */
export function screenRows(codes) {
  const rows = [];
  for (let at = 0; at < ROWS * COLUMNS; at += COLUMNS) {
    const row = codes.slice(at, at + COLUMNS).map((code) => {
      const c = code & 0x7f;
      if (c === 0) return '@';
      if (c <= 26) return String.fromCharCode(64 + c);
      return c >= 32 && c < 64 ? String.fromCharCode(c) : '.';
    });
    rows.push(row.join('').trimEnd());
  }
  return rows;
}

/** Whether a row of the screen holds the text. The screen's letters are capitals, so the text's case doesn't count. */
export function screenHolds(rows, text) {
  return rows.some((row) => row.includes(text.toUpperCase()));
}

// The screen's rows that aren't blank, as lines.
function shown(rows) {
  return rows.filter((row) => row !== '').join('\n');
}

/** Throws, with the screen, unless a row of it is the text and nothing more. As in screenHolds, case doesn't count. */
export function checkRow(rows, text) {
  if (!rows.includes(text.toUpperCase())) throw new Error(`No row is "${text}". The screen:\n${shown(rows)}`);
}

/**
 * Throws when the disk image or a ROM is missing, since x64sc starts without a disk image it can't find, and when there
 * is a file where the written disk is to go, which may be the image itself under another name.
 */
export function checkFiles({ roms, disk, diskOut }) {
  if (disk && !existsSync(disk)) throw new Error(`There is no disk image at ${disk}.`);
  if (diskOut && existsSync(diskOut)) throw new Error(`There is a file at ${diskOut}: --disk-out makes a new one.`);
  for (const name of ['kernal', 'basic', 'chargen', 'dos1541']) {
    if (!existsSync(join(roms, `${name}.rom`))) {
      throw new Error(`${roms} holds no ${name}.rom: run ./build/build.ps1 first.`);
    }
  }
}

/** Copies a disk image to a new file, or throws and names both. The copy can be written to when the image can't. */
export function copyDisk(from, to) {
  try {
    writeFileSync(to, readFileSync(from), { flag: 'wx' });
  } catch (error) {
    throw new Error(`The disk image ${from} can't be copied to ${to}: ${error.message}`, { cause: error });
  }
}

/**
 * The options x64sc starts with: with --disk-out its disk is a copy of the image in the run's folder, and without it
 * the options as they are.
 */
export function withDiskCopy(options, folder) {
  if (!options.diskOut) return options;
  const disk = join(folder, 'disk.d64');
  copyDisk(options.disk, disk);
  return { ...options, disk };
}

/**
 * x64sc's arguments: no settings of the user's, no sound, and no ROM but those of `roms`. There is no -logfile among
 * them: with it, x64sc 3.9 often aborts as it starts. The drive can write to its disk only with --disk-out. With
 * --rs232 the user port has VICE's RS-232 device, 2, which connects to the Rs232Device at `devicePort`.
 */
export function viceArguments({ ntsc, roms, tape, disk, diskOut, rs232 }, port, devicePort) {
  const rom = (name) => join(roms, `${name}.rom`);
  return ['-default', ntsc ? '-ntsc' : '-pal', '-kernal', rom('kernal'), '-basic', rom('basic'),
    '-chargen', rom('chargen'), '-dos1541', rom('dos1541'),
    ...(disk ? ['-drive8type', '1541', '-drive8truedrive', '+virtualdev8',
      diskOut ? '-attach8rw' : '-attach8ro', '-8', disk]
      : ['-drive8type', '0']),
    ...(tape ? ['-tapeport1device', '1', '-dstapewobbleamp', '0', '-dstapeerror', '0', '-1', tape] : []),
    ...(rs232 ? ['-userportdevice', '2', '-rsuserdev', '0', '-rsuserbaud', String(rs232),
      '-rsdev1', `127.0.0.1:${devicePort}`] : []),
    '+saveres', '+confirmonexit', '+sound', '-warp',
    '-remotemonitor', '-remotemonitoraddress', `ip4://127.0.0.1:${port}`];
}

/** Ends the process group `pid` leads. One that has ended already is no error. */
export function endGroup(pid) {
  try {
    process.kill(-pid);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

const sleep = (ms) => new Promise((done) => { setTimeout(done, ms); });

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer().on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/**
 * The device at the other end of the user port's RS-232 lines. x64sc connects to it, turns the levels that the C64
 * sends into bytes for it, and turns the bytes it is fed into levels for the C64.
 */
export class Rs232Device {
  #server;
  #socket;
  #held = [];
  #taken = 0;
  /** Every byte that the C64 has sent. */
  sent = [];

  /** Waits for a connection, and gives the port to connect to. */
  listen() {
    return new Promise((done, fail) => {
      this.#server = createServer((socket) => {
        this.#socket = socket;
        socket.on('data', (data) => { this.sent.push(...data); });
        // An x64sc that is ended may cut the connection. One that ends by itself is an error of the step it ends in.
        socket.on('error', () => {});
        this.feed(this.#held.splice(0));
      }).on('error', fail);
      this.#server.listen(0, '127.0.0.1', () => done(this.#server.address().port));
    });
  }

  /** Sends bytes to the C64, once x64sc has connected. */
  feed(bytes) {
    if (this.#socket) this.#socket.write(Buffer.from(bytes));
    else this.#held.push(...bytes);
  }

  /** What sentAll says of `expected` and the bytes behind those that take() took. */
  has(expected) {
    return sentAll(this.sent.slice(this.#taken), expected);
  }

  /** Takes the bytes that the C64 has sent, so has() goes on behind them. */
  take() {
    this.#taken = this.sent.length;
  }

  close() {
    this.#socket?.destroy();
    this.#server?.close();
  }
}

// An x64sc of this process's own, and the connection to its monitor. A command stops the C64, and go() lets it run.
class Vice {
  static async start(options, folder, device) {
    const vice = new Vice();
    vice.device = device;
    vice.baud = options.rs232;
    try {
      await vice.#open(options, folder);
      return vice;
    } catch (error) {
      await vice.stop();
      throw error;
    }
  }

  async #open(options, folder) {
    const port = await freePort();
    const devicePort = await this.device?.listen();
    this.exited = false;
    this.text = '';
    // A process group of its own, so stop() ends the display with x64sc and nothing else.
    this.child = spawn('xvfb-run', ['-a', 'x64sc', ...viceArguments(options, port, devicePort)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
      // Its window opens on xvfb-run's display. What it writes at home, and xvfb-run's own files, go with the folder.
      env: {
        ...process.env,
        GDK_BACKEND: 'x11',
        HOME: folder,
        TMPDIR: folder,
        XDG_CACHE_HOME: folder,
        XDG_CONFIG_HOME: folder,
        XDG_STATE_HOME: folder,
      },
    });
    // x64sc logs to standard output: the end of both streams is kept for the error on an x64sc that ends.
    let log = '';
    for (const stream of [this.child.stdout, this.child.stderr]) {
      stream.on('data', (data) => { log = `${log}${data}`.slice(-1000); });
    }
    this.child.on('exit', () => { this.exited = true; });
    this.child.on('error', () => { this.exited = true; });
    for (const signal of ['SIGHUP', 'SIGINT', 'SIGTERM']) {
      process.once(signal, () => {
        this.kill();
        rmSync(folder, { recursive: true, force: true });
        process.exit(1);
      });
    }
    const end = Date.now() + START_MS;
    while (!this.socket) {
      if (this.exited) throw new Error(`x64sc ended as it started.\n${log}`);
      if (Date.now() > end) throw new Error(`x64sc's monitor didn't answer within ${START_MS / 1000} seconds.`);
      await sleep(250);
      this.socket = await new Promise((done) => {
        const socket = connect(port, '127.0.0.1', () => done(socket));
        socket.on('error', () => done(null));
      });
    }
    this.socket.on('data', (data) => { this.text += data.toString('latin1'); });
    await this.until(async () => (await this.screen()).includes('READY.'), START_MS, 'READY.');
  }

  // An answer ends with a prompt that nothing follows for a while: stopping the C64 prints a prompt of its own first.
  async command(line) {
    this.text = '';
    this.socket.write(`${line}\n`);
    let length = 0;
    let quiet = 0;
    for (const end = Date.now() + 10_000; Date.now() < end && !this.exited;) {
      await sleep(5);
      quiet = this.text.length === length ? quiet + 1 : 0;
      length = this.text.length;
      const answer = quiet >= 8 ? monitorAnswer(this.text) : null;
      if (answer !== null) return checkAnswer(line, answer);
    }
    throw new Error(`VICE's monitor didn't answer "${line}".`);
  }

  async go(ms) {
    this.socket.write('x\n');
    await sleep(ms);
    if (this.exited) throw new Error('x64sc ended during a step.');
  }

  async memory(from, count) {
    const bytes = [];
    while (bytes.length < count) {
      const at = from + bytes.length;
      const size = Math.min(MONITOR_BYTES, count - bytes.length);
      const read = memoryBytes(await this.command(memoryCommand(at, size)));
      if (read.length < size) throw new Error(`VICE's monitor gave no memory at $${at.toString(16)}.`);
      bytes.push(...read.slice(0, size));
    }
    return bytes;
  }

  async screen() {
    return screenRows(await this.memory(SCREEN, ROWS * COLUMNS));
  }

  async until(test, ms, what) {
    for (const end = Date.now() + ms; Date.now() < end;) {
      if (await test()) return;
      await this.go(POLL_MS);
    }
    throw new Error(`No ${what} within ${ms / 1000} seconds. The screen:\n${shown(await this.screen())}`);
  }

  // What a step prints, or nothing.
  async take({ name, value }) {
    switch (name) {
      case 'type':
        for (const part of keyboardParts(value)) await this.command(`keybuf ${part}`);
        return this.go(TYPE_MS);
      case 'wait':
        return this.until(async () => screenHolds(await this.screen(), value), WAIT_MS, `"${value}"`);
      case 'row':
        return checkRow(await this.screen(), value);
      case 'ready':
        return this.until(async () => {
          const bytes = await this.memory(KEYS_WAITING, CURSOR_OFF - KEYS_WAITING + 1);
          return bytes[0] === 0 && bytes[CURSOR_OFF - KEYS_WAITING] === 0;
        }, WAIT_MS, 'cursor');
      case 'deck':
        await this.command(`tapectrl ${DECK_KEYS[value]}`);
        return this.go(POLL_MS);
      case 'sent': {
        const expected = hexBytes(value);
        await this.until(() => this.device.has(expected), WAIT_MS, `${value} from the C64`);
        // A character more would come right behind the last one: two characters' time, of 10 bits each, shows it.
        await this.go(POLL_MS + 20_000 / this.baud);
        // Called for its error alone, which a byte too many throws.
        this.device.has(expected);
        return this.device.take();
      }
      case 'feed':
        this.device.feed(hexBytes(value));
        return this.go(POLL_MS);
      case 'run':
        return this.go(Number(value));
      case 'warp':
        await this.command(`warp ${value}`);
        return undefined;
      case 'screen':
        return shown(await this.screen());
      default:
        return this.command(value);
    }
  }

  // Prints what goes wrong and throws nothing, so the error that led here is the one the caller reports.
  async stop() {
    try {
      if (!this.exited) this.socket?.write('quit\n');
      for (let i = 0; i < 20 && !this.exited; i += 1) await sleep(100);
      this.socket?.destroy();
      this.kill();
    } catch (error) {
      console.error(`x64sc may still run: ${error.message}`);
    }
  }

  kill() {
    if (!this.exited && this.child?.pid) endGroup(this.child.pid);
  }
}

async function check(options) {
  checkFiles(options);
  if (options.tape) makeTape(options.tape, options.ntsc);
  const folder = mkdtempSync(join(tmpdir(), 'vice-'));
  const device = options.rs232 ? new Rs232Device() : undefined;
  let vice;
  try {
    const started = withDiskCopy(options, folder);
    vice = await Vice.start(started, folder, device);
    for (const step of options.steps) {
      console.log(`> ${step.name} ${step.value}`.trimEnd());
      const output = await vice.take(step);
      if (output) console.log(output);
    }
    if (options.tape) {
      // Taking the image out of the deck writes it to its file.
      await vice.command('detach 1');
      await vice.go(POLL_MS);
      const pulses = tapePulses(readFileSync(options.tape));
      console.log(['> the tape', ...tapeReport(pulses)].join('\n'));
      for (const { type, name, start, end, bytes } of decodePrograms(pulses)) {
        const memory = await vice.memory(start, end - start);
        const same = bytes !== null && bytes.length === memory.length && memory.every((byte, at) => byte === bytes[at]);
        console.log(`program "${name}": type ${type}, $${start.toString(16)} to $${end.toString(16)}, `
          + `${bytes === null ? 'no sound copy' : `${bytes.length} bytes`}, ${same ? 'the same as' : 'not'} in memory`);
      }
    }
    if (options.diskOut) {
      // As with a tape, taking the image out of the drive writes it to its file.
      await vice.command('detach 8');
      await vice.go(POLL_MS);
      copyDisk(started.disk, options.diskOut);
      console.log(`> the disk\n${options.diskOut}`);
    }
  } finally {
    // After a step that failed too, since what the C64 sent says why a sent step did.
    if (device) console.log(`> the user port\nsent ${hexText(device.sent) || 'nothing'}`);
    try {
      await vice?.stop();
    } finally {
      device?.close();
      rmSync(folder, { recursive: true, force: true });
    }
  }
}

async function main(argv) {
  const install = argv.length === 1 && argv[0] === '--install';
  const options = parseArguments(install ? [] : argv);
  if (install) installPrograms();
  const missing = missingPrograms();
  if (missing.length > 0) {
    throw new Error(`${missing.join(' and ')} not found on PATH. On Ubuntu, node tools/vice.mjs --install runs: `
      + INSTALL);
  }
  if (options.steps.length === 0) {
    const version = execFileSync('x64sc', ['-version'], { encoding: 'utf8' }).trim();
    console.log(`${findOnPath(['x64sc'])}: ${version}`);
    return;
  }
  await check(options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
