// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The published addresses the ROMs honour, as data for tools/addresses.test.mjs: the rows of the first four tables of
// docs/designs/own-roms/addresses.md, in their order. That annex says how a program calls each address and where it is
// known from. A story that places an address marks its row as placed here and there.

// The addresses of routines, tables and constants. `label` is the label of artifacts/roms/c64.lbl that stands at the
// address, or that `story` puts there; null while no label of the ROMs names the place, and then the story gives it
// one. Where the story puts a stub at the address, the label is the stub's. `name` is the annex's, without its
// backticks.
export const ADDRESSES = [
  { address: 0xa002, name: 'warm start vector', label: 'WRMVEC', story: 'holds now', placed: true },
  { address: 0xa437, name: 'ERROR', label: 'ERROR', story: '#96', placed: false },
  { address: 0xa447, name: 'ERROR+16 (A)', label: null, story: '#96', placed: false },
  { address: 0xa462, name: 'print "IN" (Y listing comment)', label: null, story: '#96', placed: false },
  { address: 0xa474, name: 'READY', label: 'READY', story: '#96', placed: false },
  { address: 0xa483, name: 'IMAIN default', label: 'IMAIN', story: '#96', placed: false },
  { address: 0xa486, name: '"EXEC IT" entry (W)', label: null, story: '#96', placed: false },
  { address: 0xa57c, name: 'ICRNCH default (CRNCH in A)', label: 'ICRNCH', story: '#96', placed: false },
  { address: 0xa659, name: 'routine called before $A7AE (W)', label: 'RUNC', story: '#96', placed: false },
  { address: 0xa6ef, name: 'PRIT4 (A)', label: 'PRIT4', story: '#96', placed: false },
  { address: 0xa6f3, name: 'PLOOP (A)', label: 'PLOOP', story: '#96', placed: false },
  { address: 0xa71a, name: 'IQPLOP default', label: 'IQPLOP', story: '#96', placed: false },
  { address: 0xa7ae, name: 'NEWSTT', label: 'NEWSTT', story: '#96', placed: false },
  { address: 0xa7e4, name: 'GONE', label: 'IGONE', story: '#96', placed: false },
  { address: 0xaaa0, name: 'PRINT', label: 'PRINT', story: '#97', placed: false },
  { address: 0xab1e, name: 'STROUT', label: 'STROUT', story: '#97', placed: false },
  { address: 0xab47, name: 'OUTDO (A)', label: 'OUTDO', story: '#97', placed: false },
  { address: 0xad8a, name: 'FRMNUM', label: 'FRMNUM', story: '#97', placed: false },
  { address: 0xad8d, name: 'CHKNUM (A)', label: 'CHKNUM', story: '#97', placed: false },
  { address: 0xae86, name: 'IEVAL default', label: 'IEVAL', story: '#97', placed: false },
  { address: 0xaea8, name: 'PIVAL', label: 'PIVAL', story: '#97', placed: false },
  { address: 0xaef1, name: 'PARCHK', label: 'PARCHK', story: '#97', placed: false },
  { address: 0xaef7, name: 'CHKCLS', label: 'CHKCLS', story: '#97', placed: false },
  { address: 0xaefd, name: 'check and skip comma', label: 'CHKCOM', story: '#97', placed: false },
  { address: 0xaf08, name: 'SNERR', label: 'SNERR', story: '#97', placed: false },
  { address: 0xb08b, name: 'PTRGET', label: 'PTRGET', story: '#97', placed: false },
  { address: 0xb1a5, name: 'N32768', label: 'N32768', story: '#97', placed: false },
  { address: 0xb1aa, name: 'FAC1 to signed 16-bit (ADRAY1 target)', label: null, story: '#97', placed: false },
  { address: 0xb1bf, name: 'AYINT', label: 'AYINT', story: '#97', placed: false },
  { address: 0xb391, name: 'GIVAYF', label: 'GIVAYF', story: '#97', placed: false },
  { address: 0xb79b, name: 'GETBYTC', label: 'GTBYTC', story: '#97', placed: false },
  { address: 0xb79e, name: 'expression 0-255 into X', label: 'GETBYT', story: '#97', placed: false },
  { address: 0xb7b5, name: 'STRVAL (X2)', label: null, story: '#97', placed: false },
  { address: 0xb7eb, name: 'GETNUM', label: 'GETNUM', story: '#97', placed: false },
  { address: 0xb7f7, name: 'GETADR', label: 'GETADR', story: '#97', placed: false },
  { address: 0xb80d, name: 'PEEK', label: 'PEEK', story: '#97', placed: false },
  { address: 0xb850, name: 'FSUB', label: 'FSUB', story: '#94', placed: false },
  { address: 0xb853, name: 'FSUBT', label: 'FSUBT', story: '#94', placed: false },
  { address: 0xb867, name: 'FADD', label: 'FADD', story: '#94', placed: false },
  { address: 0xb86a, name: 'FADDT', label: 'FADDT', story: '#94', placed: false },
  { address: 0xb9bc, name: 'FONE', label: 'FONE', story: '#94', placed: false },
  { address: 0xb9d6, name: 'constant SQR(0.5)', label: 'SQRHLF', story: '#94', placed: false },
  { address: 0xb9db, name: 'constant SQR(2)', label: 'SQRTWO', story: '#94', placed: false },
  { address: 0xb9e0, name: 'constant -0.5', label: 'NEGHLF', story: '#94', placed: false },
  { address: 0xb9ea, name: 'LOG', label: 'LOG', story: '#94', placed: false },
  { address: 0xba28, name: 'FMULT', label: 'FMULT', story: '#94', placed: false },
  { address: 0xba2b, name: 'multiply FAC1 by FAC2', label: 'FMULTT', story: '#94', placed: false },
  { address: 0xba8c, name: 'CONUPK', label: 'CONUPK', story: '#94', placed: false },
  { address: 0xbafe, name: 'DIV10', label: 'DIV10', story: '#94', placed: false },
  { address: 0xbb0f, name: 'FDIV', label: 'FDIV', story: '#94', placed: false },
  { address: 0xbb12, name: 'FDIVT', label: 'FDIVT', story: '#94', placed: false },
  { address: 0xbba2, name: 'MOVFM', label: 'MOVFM', story: '#94', placed: false },
  { address: 0xbbd4, name: 'FAC1 to memory', label: 'MOVMF', story: '#94', placed: false },
  { address: 0xbc0c, name: 'MOVAF', label: 'MOVAF', story: '#94', placed: false },
  { address: 0xbc39, name: 'SGN', label: 'SGN', story: '#94', placed: false },
  { address: 0xbc3c, name: 'A to FAC1', label: 'FLOAT', story: '#94', placed: false },
  { address: 0xbc49, name: 'FLOATC (A)', label: 'FLOATC', story: '#94', placed: false },
  { address: 0xbc58, name: 'ABS', label: 'ABS', story: '#94', placed: false },
  { address: 0xbc5b, name: 'FCOMP', label: 'FCOMP', story: '#94', placed: false },
  { address: 0xbccc, name: 'INT', label: 'INT', story: '#94', placed: false },
  { address: 0xbcf3, name: 'FIN', label: 'FIN', story: '#94', placed: false },
  { address: 0xbdb3, name: 'N0999', label: 'NZ0999', story: '#94', placed: false },
  { address: 0xbdb8, name: 'constant 999999999', label: 'NZ9999', story: '#94', placed: false },
  { address: 0xbdbd, name: 'constant 1000000000', label: 'NZMIL', story: '#94', placed: false },
  { address: 0xbdcd, name: 'LINPRT', label: 'LINPRT', story: '#94', placed: false },
  { address: 0xbddd, name: 'FOUT', label: 'FOUT', story: '#94', placed: false },
  { address: 0xbf11, name: 'FHALF', label: 'FHALF', story: '#94', placed: false },
  { address: 0xbf71, name: 'SQR', label: 'SQR', story: '#95', placed: false },
  { address: 0xbf7b, name: 'FPWRT', label: 'FPWRT', story: '#95', placed: false },
  { address: 0xbfe8, name: 'constant 1', label: null, story: '#95', placed: false },
  { address: 0xbfed, name: 'EXP', label: 'EXP', story: '#95', placed: false },
  { address: 0xe097, name: 'RND', label: 'RND', story: '#95', placed: false },
  { address: 0xe1d4, name: 'LOAD/SAVE parameters', label: 'basic_params', story: '#95', placed: false },
  { address: 0xe264, name: 'COS', label: 'COS', story: '#95', placed: false },
  { address: 0xe26b, name: 'SIN', label: 'SIN', story: '#95', placed: false },
  { address: 0xe2b4, name: 'TAN', label: 'TAN', story: '#95', placed: false },
  { address: 0xe2e0, name: 'PI2', label: 'PI2', story: '#95', placed: false },
  { address: 0xe2e5, name: 'TWOPI', label: 'TWOPI', story: '#95', placed: false },
  { address: 0xe30e, name: 'ATN', label: 'ATN', story: '#95', placed: false },
  { address: 0xe544, name: 'build line table, clear screen', label: 'clear_entry', story: 'holds now', placed: true },
  { address: 0xe566, name: 'home cursor', label: 'control_home', story: '#93', placed: true },
  { address: 0xe716, name: 'screen part of CHROUT', label: 'print_screen', story: '#93', placed: true },
  { address: 0xea31, name: 'IRQ handler, CINV default', label: 'irq_handler', story: 'holds now', placed: true },
  { address: 0xea7e, name: 'acknowledge and leave IRQ', label: 'irq_release', story: '#93', placed: true },
  { address: 0xea81, name: 'register restore and RTI', label: 'irq_exit', story: 'holds now', placed: true },
  { address: 0xfce2, name: 'power-on reset', label: 'reset_entry', story: 'holds now', placed: true },
  { address: 0xfd15, name: 'RESTOR', label: 'restor', story: '#93', placed: false },
  { address: 0xa09e, name: 'RESLST', label: 'RESLST', story: 'holds now', placed: true },
  { address: 0xa533, name: 'LINKPRG', label: 'LNKPRG', story: '#118', placed: false },
  { address: 0xa579, name: 'CRUNCH', label: 'CRUNCH', story: '#118', placed: false },
  { address: 0xa65e, name: 'CLEAR', label: 'CLEAR', story: '#118', placed: false },
  { address: 0xa7e7, name: 'GONE+3 (A)', label: null, story: '#118', placed: false },
  { address: 0xab7e, name: 'GET entry (W)', label: null, story: '#118', placed: false },
  { address: 0xad9e, name: 'FRMEVL', label: 'FRMEVL', story: '#118', placed: false },
  { address: 0xae8d, name: 'EVAL+7 (A)', label: null, story: '#118', placed: false },
  { address: 0xaefa, name: 'CHKOPN', label: 'CHKOPN', story: '#118', placed: false },
  { address: 0xb3a2, name: 'unsigned byte in Y to FAC1', label: 'SNGFLT', story: '#118', placed: false },
  { address: 0xb6a3, name: 'FRESTR', label: 'FRESTR', story: '#118', placed: false },
  { address: 0xb7a1, name: 'FAC1 to byte in X', label: 'CONINT', story: '#118', placed: false },
  { address: 0xbc44, name: 'integer in $62/$63 to FAC1', label: 'FLOATS', story: '#118', placed: false },
  { address: 0xbc9b, name: 'QINT', label: 'QINT', story: '#118', placed: false },
  { address: 0xe0f9, name: "BASIC's error-checked Kernal calls", label: null, story: '#119', placed: false },
  { address: 0xe1c1, name: 'inside OPEN', label: null, story: '#119', placed: false },
  { address: 0xe1cc, name: 'inside CLOSE', label: null, story: '#119', placed: false },
  { address: 0xe2ea, name: 'FR4', label: 'FR4', story: '#118', placed: false },
  { address: 0xeae0, name: 'decode key, store in buffer', label: null, story: '#119', placed: false },
  { address: 0xebc2, name: 'shifted table', label: 'scan_shifted', story: '#119', placed: false },
  { address: 0xf5c1, name: 'print filename', label: 'ls_print_name', story: '#119', placed: false },
  { address: 0xb1b2, name: 'INTIDX', label: 'INTIDX', story: '#97', placed: false },
  { address: 0xb248, name: 'FCERR', label: 'FCERR', story: '#97', placed: false },
  { address: 0xbffd, name: 'jmp STOLD', label: null, story: '#95', placed: false },
  { address: 0xe000, name: 'STOLD', label: 'STOLD', story: '#95', placed: false },
  { address: 0xe38b, name: 'IERROR default', label: null, story: '#96', placed: false },
  { address: 0xeb48, name: 'KEYLOG default', label: null, story: '#119', placed: false },
  { address: 0xeb81, name: 'first decode table', label: 'scan_plain', story: '#119', placed: false },
  { address: 0xf13e, name: 'GETIN', label: 'getin', story: '#93', placed: false },
  { address: 0xf157, name: 'CHRIN', label: 'chrin', story: '#93', placed: false },
  { address: 0xf1ca, name: 'CHROUT', label: 'chrout', story: '#93', placed: false },
  { address: 0xf20e, name: 'CHKIN', label: 'chkin', story: '#93', placed: false },
  { address: 0xf250, name: 'CHKOUT', label: 'chkout', story: '#93', placed: false },
  { address: 0xf291, name: 'CLOSE', label: 'close', story: '#93', placed: false },
  { address: 0xf32f, name: 'CLALL', label: 'clall', story: '#93', placed: false },
  { address: 0xf333, name: 'CLRCHN', label: null, story: '#93', placed: false },
  { address: 0xf34a, name: 'OPEN', label: 'open', story: '#93', placed: false },
  { address: 0xf4a5, name: 'LOAD', label: 'load', story: '#93', placed: false },
  { address: 0xf5ed, name: 'SAVE', label: 'save', story: '#93', placed: false },
];

// The vectors and the default each holds. Where the default is an address of ADDRESSES, the label is that row's, and
// `label` is null; the other defaults carry their label here. $0310 is a jump, whose address follows the $4C.
export const VECTORS = [
  { address: 0x0003, name: 'ADRAY1', default: 0xb1aa, label: null, story: '#97', placed: false },
  { address: 0x0005, name: 'ADRAY2', default: 0xb391, label: null, story: '#97', placed: false },
  { address: 0x028f, name: 'KEYLOG', default: 0xeb48, label: null, story: '#93', placed: false },
  { address: 0x0300, name: 'IERROR', default: 0xe38b, label: null, story: '#96', placed: false },
  { address: 0x0302, name: 'IMAIN', default: 0xa483, label: null, story: '#96', placed: false },
  { address: 0x0304, name: 'ICRNCH', default: 0xa57c, label: null, story: '#96', placed: false },
  { address: 0x0306, name: 'IQPLOP', default: 0xa71a, label: null, story: '#96', placed: false },
  { address: 0x0308, name: 'IGONE', default: 0xa7e4, label: null, story: '#96', placed: false },
  { address: 0x030a, name: 'IEVAL', default: 0xae86, label: null, story: '#97', placed: false },
  { address: 0x0310, name: 'USR jump, $0310 to $0312', default: 0xb248, label: null, story: '#97', placed: false },
  { address: 0x0314, name: 'CINV (IRQ)', default: 0xea31, label: null, story: '#93', placed: true },
  { address: 0x0316, name: 'CBINV (BRK)', default: 0xfe66, label: 'warm_start', story: '#93', placed: true },
  { address: 0x0318, name: 'NMINV (NMI)', default: 0xfe47, label: 'nmi_entry', story: '#93', placed: true },
  { address: 0x031a, name: 'IOPEN', default: 0xf34a, label: null, story: '#93', placed: false },
  { address: 0x031c, name: 'ICLOSE', default: 0xf291, label: null, story: '#93', placed: false },
  { address: 0x031e, name: 'ICHKIN', default: 0xf20e, label: null, story: '#93', placed: false },
  { address: 0x0320, name: 'ICKOUT', default: 0xf250, label: null, story: '#93', placed: false },
  { address: 0x0322, name: 'ICLRCH', default: 0xf333, label: null, story: '#93', placed: false },
  { address: 0x0324, name: 'IBASIN', default: 0xf157, label: null, story: '#93', placed: false },
  { address: 0x0326, name: 'IBSOUT', default: 0xf1ca, label: null, story: '#93', placed: false },
  { address: 0x0328, name: 'ISTOP', default: 0xf6ed, label: 'stop_entry', story: '#93', placed: true },
  { address: 0x032a, name: 'IGETIN', default: 0xf13e, label: null, story: '#93', placed: false },
  { address: 0x032c, name: 'ICLALL', default: 0xf32f, label: null, story: '#93', placed: false },
  { address: 0x032e, name: 'USRCMD', default: 0xfe66, label: 'warm_start', story: '#93', placed: true },
  { address: 0x0330, name: 'ILOAD', default: 0xf4a5, label: null, story: '#93', placed: false },
  { address: 0x0332, name: 'ISAVE', default: 0xf5ed, label: null, story: '#93', placed: false },
];

const ADDRESS = /^`\$([0-9A-F]{4})`/;
const STATES = ['placed', 'to place', 'no place'];

function readAddress(cell, line) {
  const match = ADDRESS.exec(cell);
  if (!match) throw new Error(`no address in the cell ${JSON.stringify(cell)} of the row: ${line}`);
  return parseInt(match[1], 16);
}

/**
 * The rows of addresses.md whose State is `placed` or `to place`, in the annex's order and in the shape of ADDRESSES
 * and VECTORS without their labels. Throws on a row it can't read.
 */
export function readAnnex(text) {
  const addresses = [];
  const vectors = [];
  let columns = null;
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('| ')) {
      columns = null;
      continue;
    }
    const cells = line.slice(2).replace(/ \|$/, '').split(' | ');
    if (!columns) {
      columns = cells;
      continue;
    }
    if (!columns.includes('State') || cells[0] === '---') continue;
    if (cells.length !== columns.length) throw new Error(`${cells.length} cells, not ${columns.length}: ${line}`);
    const cell = (column) => cells[columns.indexOf(column)];
    const state = cell('State');
    if (!STATES.includes(state)) throw new Error(`no State ${JSON.stringify(state)}: ${line}`);
    if (state === 'no place') continue;
    const row = {
      address: readAddress(cells[0], line),
      name: cell('Name').replaceAll('`', ''),
      story: cell('Story'),
      placed: state === 'placed',
    };
    if (columns[0] === 'Vector') vectors.push({ ...row, default: readAddress(cell('Default'), line) });
    else addresses.push(row);
  }
  return { addresses, vectors };
}
