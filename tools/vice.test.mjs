// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// Tests the parts of tools/vice.mjs that need no x64sc: its arguments, the TAP images it writes and reads, and how it
// reads the monitor's answers.

import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { encodeProgram } from './c64sim/tape-format.mjs';
import {
  checkAnswer, checkFiles, checkRow, copyDisk, endGroup, hexBytes, hexText, INSTALL, installPrograms, keyboardParts,
  makeTape, memoryBytes, memoryCommand, missingPrograms, monitorAnswer, newTape, parseArguments, Rs232Device,
  screenHolds, screenRows, sentAll, tapeImage, tapePulses, tapeReport, viceArguments, withDiskCopy,
} from './vice.mjs';

test('the options and the steps are read in order', () => {
  const options = parseArguments(['--ntsc', '--tape', 'a.tap', 'type RUN', 'ready', 'deck play', 'run 50', 'warp off']);
  assert.equal(options.ntsc, true);
  assert.equal(options.tape, resolve('a.tap'));
  assert.equal(options.disk, undefined);
  assert.deepEqual(options.steps.map(({ name, value }) => [name, value]),
    [['type', 'RUN'], ['ready', ''], ['deck', 'play'], ['run', '50'], ['warp', 'off']]);
});

test('an argument that is no option and no step is refused, and so is a step with a wrong value', () => {
  for (const text of ['--pal', 'press A', 'type', 'ready now', 'deck eject', 'run fast', 'warp', 'toString', '']) {
    assert.throws(() => parseArguments([text]), /is no option and no step/, text);
  }
  assert.throws(() => parseArguments(['--tape']), /--tape needs a path/);
  assert.throws(() => parseArguments(['type é']), /can't type/);
  assert.throws(() => parseArguments(['--disk-out', 'b.d64', 'ready']), /--disk-out needs --disk/);
});

test('the step deck record needs --tape, and the other keys of the deck do not', () => {
  assert.throws(() => parseArguments(['type SAVE"HI",1', 'deck record', 'ready']), /deck record needs --tape/);
  assert.deepEqual(parseArguments(['deck record', '--tape', 'a.tap']).steps, [{ name: 'deck', value: 'record' }]);
  for (const key of ['play', 'forward', 'rewind', 'stop']) {
    assert.deepEqual(parseArguments([`deck ${key}`]).steps, [{ name: 'deck', value: key }]);
  }
});

test('a typed line ends with RETURN and gives its signs by code', () => {
  assert.deepEqual(keyboardParts('SAVE"A B",1'), ['save\\x22a\\x20b\\x22\\x2c1\\x0d']);
});

test('a long line is typed in parts that the monitor takes whole, and none begins with a space', () => {
  for (const line of ['.'.repeat(79), `${'A'.repeat(60)} B`, 'A'.repeat(59), 'A'.repeat(60)]) {
    const parts = keyboardParts(line);
    assert.ok(parts.every((part) => part.length > 0 && part.length <= 253 && !part.startsWith(' ')), line);
    const typed = parts.join('').replace(/\\x(..)/g, (_, code) => String.fromCharCode(Number.parseInt(code, 16)));
    assert.equal(typed, `${line.toLowerCase()}\r`);
  }
});

test('VICE gets the ROMs of one folder for the C64 and its drive, and a drive only with a disk', () => {
  const options = { ntsc: false, roms: 'roms' };
  const alone = viceArguments(options, 6510);
  for (const [name, file] of [['-kernal', 'kernal'], ['-basic', 'basic'], ['-chargen', 'chargen'],
    ['-dos1541', 'dos1541']]) {
    assert.match(alone[alone.indexOf(name) + 1], new RegExp(`^roms[\\\\/]${file}\\.rom$`));
  }
  assert.equal(alone[alone.indexOf('-drive8type') + 1], '0');
  assert.ok(alone.includes('-pal') && alone.includes('ip4://127.0.0.1:6510') && !alone.includes('-1'));
  const both = viceArguments({ ...options, ntsc: true, tape: 'a.tap', disk: 'b.d64' }, 6510);
  assert.equal(both[both.indexOf('-drive8type') + 1], '1541');
  assert.equal(both[both.indexOf('-8') + 1], 'b.d64');
  assert.equal(both[both.indexOf('-1') + 1], 'a.tap');
  assert.ok(both.includes('-ntsc') && both.includes('-attach8ro') && !both.includes('-attach8rw'));
});

test('with --disk-out VICE gets a copy of the disk that it can write to, and the image stays as it is', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'vice-test-'));
  const image = join(folder, 'image.d64');
  t.after(() => {
    chmodSync(image, 0o644);
    rmSync(folder, { recursive: true, force: true });
  });
  const out = join(folder, 'out.d64');
  writeFileSync(image, 'the image');
  // An image that can't be written to has a copy that can.
  chmodSync(image, 0o444);
  const options = parseArguments(['--disk', image, '--disk-out', out, 'ready']);
  const started = withDiskCopy(options, folder);
  const argv = viceArguments(started, 6510);
  const copy = argv[argv.indexOf('-8') + 1];
  assert.ok(argv.includes('-attach8rw') && !argv.includes('-attach8ro') && !argv.includes(image));
  assert.equal(readFileSync(copy, 'utf8'), 'the image');
  writeFileSync(copy, 'the image, written to');
  copyDisk(started.disk, out);
  assert.equal(readFileSync(out, 'utf8'), 'the image, written to');
  assert.equal(readFileSync(image, 'utf8'), 'the image');
  const alone = parseArguments(['--disk', image, 'ready']);
  assert.equal(withDiskCopy(alone, folder), alone, 'without --disk-out VICE gets the image itself, read-only');
});

test("a copy of the disk that can't be made or read back is an error that names both files", (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'vice-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const missing = join(folder, 'missing.d64');
  const image = join(folder, 'image.d64');
  writeFileSync(image, 'the image');
  const names = (from, to) => (error) => error.message.includes(from) && error.message.includes(to);
  assert.throws(() => copyDisk(missing, join(folder, 'a.d64')), names(missing, 'a.d64'));
  assert.equal(existsSync(join(folder, 'a.d64')), false);
  assert.throws(() => copyDisk(image, join(folder, 'none', 'b.d64')), names(image, 'b.d64'));
  assert.throws(() => copyDisk(image, image), names(image, image));
  assert.equal(readFileSync(image, 'utf8'), 'the image');
});

test('--rs232 takes a rate that VICE has, and the steps sent and feed take bytes and need it', () => {
  const options = parseArguments(['--rs232', '1200', 'feed 41', 'sent 48 4F 0d']);
  assert.equal(options.rs232, 1200);
  assert.deepEqual(options.steps.map(({ name, value }) => [name, value]), [['feed', '41'], ['sent', '48 4F 0d']]);
  for (const rate of [[], ['fast'], ['0'], ['134.5'], ['-300'], ['57601']]) {
    assert.throws(() => parseArguments(['--rs232', ...rate]), /--rs232 needs a rate/, rate[0]);
  }
  for (const step of ['sent', 'sent HELLO', 'sent 4', 'sent 48,4f', 'feed', 'feed 48  4f', 'feed 48 ']) {
    assert.throws(() => parseArguments(['--rs232', '1200', step]), /is no option and no step/, step);
  }
  assert.throws(() => parseArguments(['ready', 'sent 48']), /The step sent needs --rs232/);
  assert.throws(() => parseArguments(['feed 48']), /The step feed needs --rs232/);
});

test('VICE gets the RS-232 device of the user port, its rate and where to connect only with --rs232', () => {
  const options = { ntsc: false, roms: 'roms' };
  const argv = viceArguments({ ...options, rs232: 300 }, 6510, 6526);
  assert.equal(argv[argv.indexOf('-userportdevice') + 1], '2');
  assert.equal(argv[argv.indexOf('-rsuserdev') + 1], '0');
  assert.equal(argv[argv.indexOf('-rsuserbaud') + 1], '300');
  assert.equal(argv[argv.indexOf('-rsdev1') + 1], '127.0.0.1:6526');
  assert.equal(viceArguments(options, 6510).some((argument) => /^-(userport|rs)/.test(argument)), false);
});

test('the bytes sent are all of those expected or more are to come, and any other byte is an error', () => {
  assert.deepEqual(hexBytes('00 4F ff'), [0x00, 0x4f, 0xff]);
  assert.equal(hexText([0x00, 0x4f, 0xff]), '00 4f ff');
  assert.equal(sentAll([], [0x48, 0x0d]), false);
  assert.equal(sentAll([0x48], [0x48, 0x0d]), false);
  assert.equal(sentAll([0x48, 0x0d], [0x48, 0x0d]), true);
  assert.throws(() => sentAll([0x49], [0x48, 0x0d]), { message: 'The C64 sent 49, not 48 0d.' });
  assert.throws(() => sentAll([0x48, 0x0d, 0x0a], [0x48, 0x0d]), { message: 'The C64 sent 48 0d 0a, not 48 0d.' });
});

test('the RS-232 device keeps what it gets, and sends what it was fed, also before a connection', async (t) => {
  const device = new Rs232Device();
  const port = await device.listen();
  device.feed([0x41, 0x00]);
  const socket = connect(port, '127.0.0.1');
  t.after(() => {
    socket.destroy();
    device.close();
  });
  const fed = [];
  socket.on('data', (data) => { fed.push(...data); });
  const until = async (done) => {
    for (let tries = 0; !done() && tries < 1000; tries += 1) await new Promise((next) => { setTimeout(next, 5); });
  };
  await until(() => fed.length === 2);
  device.feed([0xff]);
  await until(() => fed.length === 3);
  assert.deepEqual(fed, [0x41, 0x00, 0xff]);
  socket.write(Buffer.from([0x48, 0x0d]));
  await until(() => device.sent.length === 2);
  assert.equal(device.has([0x48, 0x0d]), true);
  assert.throws(() => device.has([0x48]), /The C64 sent 48 0d, not 48/);
  device.take();
  assert.equal(device.has([0x49]), false);
  socket.write(Buffer.from([0x49]));
  await until(() => device.sent.length === 3);
  assert.equal(device.has([0x49]), true);
  assert.deepEqual(device.sent, [0x48, 0x0d, 0x49]);
});

test('a new tape is a TAP image of short pulses that says how long it is', () => {
  for (const ntsc of [false, true]) {
    const tape = newTape(ntsc);
    assert.equal(tape.readUInt32LE(16), tape.length - 20);
    assert.equal(tape[14], ntsc ? 1 : 0);
    assert.deepEqual([...new Set(tapePulses(tape))], [360]);
  }
});

test('a tape is made where no file is, and a file that is there stays as it is', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'vice-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  makeTape(join(folder, 'new.tap'), true);
  assert.deepEqual(readFileSync(join(folder, 'new.tap')), newTape(true));
  writeFileSync(join(folder, 'old.tap'), 'recorded');
  makeTape(join(folder, 'old.tap'), true);
  assert.equal(readFileSync(join(folder, 'old.tap'), 'utf8'), 'recorded');
  assert.throws(() => makeTape(join(folder, 'none', 'new.tap'), true), { code: 'ENOENT' });
});

test('a TAP image gives a pulse for each byte and for each 0 with its three bytes', () => {
  const header = newTape(false).subarray(0, 20);
  const tape = Buffer.concat([header, Buffer.from([45, 0, 0x34, 0x12, 0x01, 86])]);
  assert.deepEqual(tapePulses(tape), [360, 0x011234, 688]);
  assert.deepEqual(tapePulses(Buffer.concat([tape, Buffer.from([0, 1])])), [360, 0x011234, 688]);
  assert.throws(() => tapePulses(Buffer.alloc(40)), /no TAP image/);
});

test('an image made from pulses gives a byte where 8 cycles divide a pulse, and else a 0 and three bytes', () => {
  for (const ntsc of [false, true]) {
    const image = tapeImage([360, 8, 2040, 252.4, 361, 2048, 0x011234, 0xffffff], ntsc);
    assert.deepEqual([...image.subarray(0, 20)],
      [...Buffer.from('C64-TAPE-RAW', 'latin1'), 1, 0, ntsc ? 1 : 0, 0, 23, 0, 0, 0]);
    assert.deepEqual([...image.subarray(20)], [45, 1, 255, 0, 252, 0, 0, 0, 0x69, 0x01, 0, 0, 0, 0x08, 0, 0, 0x34, 0x12,
      0x01, 0, 0xff, 0xff, 0xff]);
    assert.deepEqual(tapePulses(image), [360, 8, 2040, 252, 361, 2048, 0x011234, 0xffffff]);
  }
});

test("an image of the encoder's pulses gives them back, and one of a pulse that no image holds is refused", () => {
  const pulses = encodeProgram({ name: 'A', start: 0x0801, bytes: [1, 2, 3] });
  assert.deepEqual(tapePulses(tapeImage(pulses)), pulses);
  for (const pulse of [0, 0.4, -360, 0x1000000, Number.NaN]) {
    assert.throws(() => tapeImage([360, pulse]), { name: 'RangeError', message: /holds no pulse of/ }, String(pulse));
  }
});

test('the report on a tape counts its pulses and names each copy', () => {
  const lines = tapeReport(encodeProgram({ name: 'A', start: 0x0801, bytes: [1, 2, 3], leader: 100, blockLeader: 50 }));
  assert.match(lines[1], /^ {2}S: 360 x\d+$/);
  assert.equal(lines.filter((line) => line.startsWith('copy ')).length, 4);
  assert.equal(lines[4], 'copy 1: leader 100, 192 bytes, checksum right, 0 parity errors, end marker there');
});

test("an answer of the monitor ends with the C64's prompt or a drive's, and is given without prompts", () => {
  assert.equal(monitorAnswer('(C:$07e8) >C:00c0  7f\n(C:$00c1) '), '>C:00c0  7f');
  assert.equal(monitorAnswer("Setting default device to `Disk8'\n(8:$c062) "), "Setting default device to `Disk8'");
  assert.equal(monitorAnswer('(8:$C064) VIA2:\n(8:$1c10) '), 'VIA2:');
  assert.equal(monitorAnswer('(11:$0000) '), '');
  for (const text of ['', 'VIA2:\n', '(8:$c064) VIA2:\n', '(8:$1c1']) assert.equal(monitorAnswer(text), null, text);
});

test('an answer with a row that begins ERROR -- is an error that names the line, and any other is given', () => {
  const row = '>C:c000  45 52 52 4f  52 20 2d 2d  20                         ERROR -- ';
  for (const answer of ['', row, "Unknown bank name `frob'"]) assert.equal(checkAnswer('m c000', answer), answer);
  const refused = 'ERROR -- Unexpected token:\n  > c000 78 zz\n            ^';
  assert.throws(() => checkAnswer('> c000 78 zz', refused),
    { message: `VICE's monitor refused "> c000 78 zz":\n${refused}` });
  assert.throws(() => checkAnswer('m c000 c001 ; frob', '>C:c000  11 22\nERROR -- Wrong syntax:'),
    /refused "m c000 c001 ; frob"/);
});

test("the tool's own reads name the C64's memory, so they hold while the monitor is turned to the drive", () => {
  assert.equal(memoryCommand(0x0400, 200), 'm c:400 4c7');
  assert.equal(memoryCommand(0xc6, 7), 'm c:c6 cc');
});

test("the monitor's rows give their bytes and not the text beside them", () => {
  const answer = '>C:0400  41 42 43 44  45 46 47 48  49 4a 4b 4c  4d 4e 4f 50   ab cd efghijklmn\n>C:0410  41 42   ab';
  assert.deepEqual(memoryBytes(answer), [...Array.from({ length: 16 }, (_, at) => 0x41 + at), 0x41, 0x42]);
  assert.deepEqual(memoryBytes('>C:00c0  7f'), [0x7f]);
});

test("the monitor's rows for the drive's memory give their bytes as the C64's do", () => {
  const answer = "Setting default device to `Disk8'\n"
    + '>8:0200  4e 3a 05 2a  4f 74 99 be   n:e*oT..\n>8:0208  d3 f8                       S.\n';
  assert.deepEqual(memoryBytes(answer), [0x4e, 0x3a, 0x05, 0x2a, 0x4f, 0x74, 0x99, 0xbe, 0xd3, 0xf8]);
});

test("a screen's codes give 25 rows without the spaces at their ends", () => {
  const codes = new Array(1000).fill(0x20);
  codes.splice(40, 6, 0x12, 0x05, 0x01, 0x04, 0x19, 0x2e);
  codes.splice(80, 3, 0x80, 0x31, 0x5f);
  const rows = screenRows(codes);
  assert.equal(rows.length, 25);
  assert.deepEqual(rows.slice(0, 4), ['', 'READY.', '@1.', '']);
});

test('a text is found on the screen whatever its case', () => {
  assert.equal(screenHolds(['', 'PRESS RECORD & PLAY ON TAPE'], 'press record'), true);
  assert.equal(screenHolds(['READY.'], 'LOADING'), false);
});

test('a row is checked whole, with the spaces before it, whatever its case', () => {
  assert.deepEqual(parseArguments(['row  3']).steps, [{ name: 'row', value: ' 3' }]);
  assert.throws(() => parseArguments(['row']), /is no option and no step/);
  const rows = ['LOW 1  3', '', ' 3', 'READY.'];
  checkRow(rows, ' 3');
  checkRow(rows, 'ready.');
  assert.throws(() => checkRow(rows, '3'), { message: 'No row is "3". The screen:\nLOW 1  3\n 3\nREADY.' });
});

test('--install stands alone, and runs the install command only where a program is missing', (t) => {
  assert.throws(() => parseArguments(['--install', 'ready']), /"--install" is no option and no step/);
  t.mock.method(console, 'log', () => {});
  const run = t.mock.fn();
  installPrograms([], run);
  assert.equal(run.mock.callCount(), 0);
  installPrograms(['x64sc'], run);
  assert.equal(run.mock.callCount(), 1);
  assert.deepEqual(run.mock.calls[0].arguments.slice(0, 2), ['sh', ['-c', INSTALL]]);
});

test('a disk image or a ROM that is missing is named, and so is a file where the written disk is to go', () => {
  assert.throws(() => checkFiles({ roms: 'no-such-folder', disk: 'no-such.d64' }), /no disk image at no-such\.d64/);
  assert.throws(() => checkFiles({ roms: 'no-such-folder' }), /holds no kernal\.rom/);
  const file = import.meta.filename;
  assert.throws(() => checkFiles({ roms: 'no-such-folder', disk: file, diskOut: file }), /--disk-out makes a new one/);
});

test('ending a process group that has ended is no error, and any other failure is one', (t) => {
  let code = 'ESRCH';
  const kill = t.mock.method(process, 'kill', () => { throw Object.assign(new Error(code), { code }); });
  endGroup(6510);
  assert.deepEqual(kill.mock.calls[0].arguments, [-6510]);
  code = 'EPERM';
  assert.throws(() => endGroup(6510), { code: 'EPERM' });
});

test('the programs that are missing are named', () => {
  assert.deepEqual(missingPrograms({ PATH: '' }), ['x64sc', 'xvfb-run']);
});
