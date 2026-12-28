// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The cases that hold BASIC to the published descriptions of BASIC V2, a table for each kind of word and one for its
// known faults (docs/designs/own-roms/basic.md, section "What BASIC V2 Is Known For").
// tools/roms-basic-conformance.test.mjs runs them. A case is [words, source, title, typed, shown]:
//
// - words: the keywords of tools/basic-tokenize.mjs the case is for, with a space between two; a test asks for a case
//   for each keyword.
// - source: the published description the expected rows come from.
// - typed: a string is one line typed without a number, short enough for one row of the screen; an array is the lines
//   of a program, typed and run, each of at most 79 characters, the most that RETURN enters.
// - shown: the rows on the screen between RUN, or the line, and READY., the empty ones left out.

const wiki = (page) => `C64-Wiki, https://www.c64-wiki.com/wiki/${page}`;
// The German page says more than the English one of what GET does with a number, and gives its error without a line.
const WIKI_DE_GET = 'C64-Wiki, German, https://www.c64-wiki.de/wiki/GET';
const PRG = "Commodore 64 Programmer's Reference Guide (Commodore, 1982), https://archive.org/details/c64-programmer-ref";
const prg = (entry) => `${PRG}, chapters 1 and 2, "${entry}"`;
const PRG_ERRORS = `${PRG}, appendix K, "Error Messages"`;
// Mapping lists the messages of BASIC's error table, the KERNAL's I/O errors among them: it names the ones that the
// C64-Wiki pages of LOAD, SAVE and VERIFY don't.
const MAPPING_ERRORS = 'Mapping the Commodore 64 & 64C (Sheldon Leemon, COMPUTE! Publications), '
  + 'https://archive.org/details/Compute_s_Mapping_the_64_and_64C';

export const STATEMENTS = [
  ['clr', wiki('CLR'), 'CLR takes no parameter', 'CLR 1', ['?SYNTAX  ERROR']],
  ['clr dim', prg('CLR'), 'CLR forgets variables, arrays and functions', [
    '10 DIM A(20):A(20)=1:B$="X":DEF FNA(X)=X:CLR',
    '20 DIM A(3):PRINT A(3);B$;"!":PRINT FNA(1)',
  ], [' 0 !', "?UNDEF'D FUNCTION  ERROR IN 20"]],
  ['clr gosub return', prg('CLR'), 'CLR forgets the open GOSUBs', ['10 GOSUB 20', '20 CLR:RETURN'], [
    '?RETURN WITHOUT GOSUB  ERROR IN 20',
  ]],
  ['close', wiki('CLOSE'), 'CLOSE of a file that is not open does nothing', ['10 CLOSE 7:PRINT "OK"'], ['OK']],
  ['close', wiki('CLOSE'), "CLOSE takes OPEN's parameters and uses the file number alone", [
    '10 OPEN 1,3:CLOSE 1,15:OPEN 1,3:CLOSE 1,8,15,"X":OPEN 1,3:PRINT "OK"',
  ], ['OK']],
  ['close', wiki('CLOSE'), 'CLOSE takes 0 to 255', 'CLOSE 256', ['?ILLEGAL QUANTITY  ERROR']],
  ['cmd', wiki('CMD'), 'CMD needs an open file', 'CMD 5', ['?FILE NOT OPEN  ERROR']],
  ['cmd print# open close', wiki('CMD'), 'CMD and PRINT# take a semicolon right behind the comma', [
    '100 OPEN 3,3',
    '110 CMD 3,"TEST";',
    '120 PRINT "TEXT"',
    '130 PRINT "DEMO";',
    '140 PRINT#3,;',
    '150 CLOSE 3',
    '160 PRINT "END";',
  ], ['TESTTEXT', 'DEMOEND']],
  ['cont', wiki('CONT'), 'CONT with nothing to go on with', 'CONT', ["?CAN'T CONTINUE  ERROR"]],
  ['cont', wiki('CONT'), 'CONT takes no parameter', 'CONT 1', ['?SYNTAX  ERROR']],
  ['data read', wiki('DATA'), 'spaces before an item go and those behind it stay, unless quotes hold them', [
    '10 DATA COMMODORE 64',
    '11 DATA COMMODORE 64 :',
    '12 DATA COMMODORE 64 , COMMODORE 64',
    '13 DATA " COMMODORE 64 "',
    '20 FOR I=1 TO 5:READ A$:PRINT LEN(A$);:NEXT',
  ], [' 12  13  13  12  14']],
  ['data read', wiki('DATA'), 'quotes inside an item are part of it', [
    '10 DATA ."IN-DOUBLE-QUOTES"', '20 READ A$:PRINT A$',
  ], ['."IN-DOUBLE-QUOTES"']],
  ['data read', wiki('DATA'), 'an empty item, a dot and a minus sign are 0', [
    '10 FOR I=1 TO 11:READ A:PRINT A;:NEXT', '20 DATA 10,20,.,40,50,,70,80,0,100,-,110',
  ], [' 10  20  0  40  50  0  70  80  0  100  0']],
  ['data', prg('DATA'), 'a comma and a colon inside quotes are part of the item', [
    '10 READ A$,B$:PRINT A$;B$', '20 DATA "A,B:":PRINT "NEXT"', '30 DATA C',
  ], ['A,B:C', 'NEXT']],
  ['data read', wiki('READ'), "an item that doesn't fit a number is an error of its DATA line", [
    '10 READ A', '20 DATA X',
  ], ['?SYNTAX  ERROR IN 20']],
  ['read', wiki('READ'), 'READ past the last item', ['10 READ A,B', '20 DATA 1'], ['?OUT OF DATA  ERROR IN 10']],
  ['restore read data', wiki('RESTORE_(BASIC)'), 'RESTORE goes back to the first item', [
    '10 READ A,B:RESTORE:READ C:PRINT A;B;C', '20 DATA 1,2,3',
  ], [' 1  2  1']],
  ['restore', wiki('RESTORE_(BASIC)'), 'RESTORE takes no line number', 'RESTORE 10', ['?SYNTAX  ERROR']],
  ['def fn', wiki('DEF'), 'two characters of a function name count, and its parameter is its own', [
    '10 DEF FNA(X)=X*2:DEF FNAB(X)=X+1:DEF FNABC(X)=X+5', '20 X=9:PRINT FNA(3);FNAB(3);X',
  ], [' 6  8  9']],
  ['def fn', wiki('DEF'), 'a function can use another', [
    '10 DEF FNA(X)=X+1:DEF FNB(X)=FNA(X)*2:PRINT FNB(3)',
  ], [' 8']],
  ['def', wiki('DEF'), 'DEF is not for direct mode', 'DEF FNA(X)=X', ['?ILLEGAL DIRECT  ERROR']],
  ['def', wiki('DEF'), "a function's parameter is a number", ['10 DEF FNA(X$)=1'], ['?TYPE MISMATCH  ERROR IN 10']],
  ['dim', prg('Integer, Floating-Point and String Arrays'), 'an array of three dimensions, and one asked for with two',
    ['10 DIM A(1,1,1),B%(2),C$(3):A(1,1,1)=1:PRINT A(1,1,1):A(1,1)=1'], [' 1', '?BAD SUBSCRIPT  ERROR IN 10']],
  ['dim', wiki('DIM'), 'the first use of an array gives it 11 elements, and a DIM behind it is an error', [
    '10 A(10)=1:DIM A(10)',
  ], ["?REDIM'D ARRAY  ERROR IN 10"]],
  ['dim', wiki('DIM'), 'a dimension is not negative', 'DIM C(-1)', ['?ILLEGAL QUANTITY  ERROR']],
  ['end cont', wiki('CONT'), 'CONT goes on behind an END', [
    '10 PRINT "PART 1"', '20 END:PRINT "AFTER END"', '30 PRINT "PART 2"',
  ], ['PART 1']],
  ['for to next', wiki('FOR'), 'the variable ends one step past the limit', [
    '10 FOR I=1 TO 3:NEXT:PRINT I', '20 FOR I=1 TO 3 STEP 2:NEXT:PRINT I',
  ], [' 4', ' 5']],
  ['for step', wiki('FOR'), 'with STEP 0 the loop ends when the variable is the limit', [
    '10 FOR I=1 TO 5 STEP 0:N=N+1:IF N=3 THEN I=5', '20 NEXT:PRINT N',
  ], [' 3']],
  ['for', wiki('FOR'), "a loop's variable is not an integer variable", 'FOR A%=1 TO 2', ['?SYNTAX  ERROR']],
  ['for', prg('FOR'), 'nine loops fit in each other, and a tenth does not', [
    '10 FOR A=0 TO 1:FOR B=0 TO 1:FOR C=0 TO 1:FOR D=0 TO 1:FOR E=0 TO 1',
    '20 FOR F=0 TO 1:FOR G=0 TO 1:FOR H=0 TO 1:FOR I=0 TO 1:PRINT "NINE"',
    '30 FOR J=0 TO 1:PRINT "TEN"',
  ], ['NINE', '?OUT OF MEMORY  ERROR IN 30']],
  ['next', wiki('NEXT'), 'a NEXT for the outer loop ends the inner one', [
    '10 FOR I=1 TO 2:FOR J=1 TO 2:NEXT I:NEXT J',
  ], ['?NEXT WITHOUT FOR  ERROR IN 10']],
  ['gosub return', wiki('NEXT'), 'a RETURN ends the loops the subroutine opened', [
    '10 GOSUB 20:NEXT:END', '20 FOR I=1 TO 2:RETURN',
  ], ['?NEXT WITHOUT FOR  ERROR IN 10']],
  ['gosub return', wiki('GOSUB'), 'text behind the line number is ignored', [
    '10 GOSUB 30 HELLO:PRINT "BACK":END', '30 PRINT "THERE":RETURN',
  ], ['THERE', 'BACK']],
  ['goto', wiki('GOTO'), 'text behind the line number is ignored', [
    '10 GOTO 30 COMMENT', '20 PRINT "NO"', '30 PRINT "YES"',
  ], ['YES']],
  ['goto', wiki('GOTO'), 'the highest line number is 63999', 'GOTO 64000', ['?SYNTAX  ERROR']],
  ['go to', wiki('GO'), 'GO TO is GOTO', ['10 GO TO 30', '20 PRINT "NO"', '30 PRINT "YES"'], ['YES']],
  ['go if', wiki('GOTO'), 'IF takes GOTO for THEN, but not GO TO', ['10 IF 1 GO TO 10'], ['?SYNTAX  ERROR IN 10']],
  ['if then', wiki('IF'), 'a false condition skips the rest of the line', [
    '10 IF 1=0 THEN PRINT "HELLO":PRINT "WORLD"', '20 IF .1 THEN PRINT "NOT 0"',
  ], ['NOT 0']],
  ['get', wiki('GET'), 'GET with no key gives an empty string and 0', [
    '10 A$="X":A=5:GET A$:GET A:PRINT LEN(A$);A',
  ], [' 0  0']],
  ['get', wiki('GET'), 'GET takes a key typed ahead into each variable', [
    '10 POKE 631,65:POKE 632,66:POKE 198,2:GET A$,B$:PRINT B$;A$',
  ], ['BA']],
  ['get', WIKI_DE_GET, 'GET of a letter into a number ends the program', ['10 POKE 631,65:POKE 198,1:GET A'], [
    '?SYNTAX  ERROR',
  ]],
  ['get', WIKI_DE_GET, 'GET of a sign or a dot into a number gives 0', [
    '10 POKE 631,43:POKE 632,45:POKE 633,46:POKE 198,3:A=5:B=5:C=5', '20 GET A,B,C:PRINT A;B;C',
  ], [' 0  0  0']],
  ['get', WIKI_DE_GET, 'GET of a comma or a colon into a number goes on with a message', [
    '10 POKE 631,44:POKE 632,58:POKE 198,2:GET A:GET B:PRINT "ON"',
  ], ['?EXTRA IGNORED', '?EXTRA IGNORED', 'ON']],
  ['get cmd open', wiki('CMD'), 'GET ends CMD', [
    '10 OPEN 1,3:CMD 1:GET A$:PRINT PEEK(19)',
  ], [' 0']],
  ['input# open close', wiki('INPUT(hash)'), 'INPUT# reads a row of the screen up to a comma', [
    '10 PRINT CHR$(147)"HELLO,WORLD"CHR$(19);', '20 OPEN 1,3:INPUT#1,A$,B$:CLOSE 1:PRINT:PRINT B$:PRINT A$',
  ], ['WORLD', 'HELLO']],
  ['input#', wiki('OPEN'), 'INPUT# needs an open file', ['10 INPUT#2,A$'], ['?FILE NOT OPEN  ERROR IN 10']],
  ['get open', wiki('GET(hash)'), 'GET# reads the screen a character at a time, and a return behind the last', [
    '10 PRINT CHR$(147)"HI"CHR$(19);',
    '20 OPEN 1,3:FOR I=1 TO 3:GET#1,A$:B$=B$+STR$(ASC(A$)):NEXT:CLOSE 1',
    '30 PRINT:PRINT B$',
  ], [' 72 73 13']],
  ['input', wiki('INPUT'), 'INPUT is not for direct mode', 'INPUT A', ['?ILLEGAL DIRECT  ERROR']],
  ['let', wiki('LET'), 'LET is optional, and a string is no number', [
    '10 LET A$="MY ":B$="COMMODORE":LET C$=A$+B$:LET D1=64:LET A1%=128',
    '20 PRINT C$;" ";D1;"AND";A1%:LET A=B$',
  ], ['MY COMMODORE  64 AND 128', '?TYPE MISMATCH  ERROR IN 20']],
  ['list', wiki('LIST'), 'LIST ends the program that runs it', ['10 PRINT "A"', '20 LIST 30', '30 PRINT "B"'], [
    'A', '30 PRINT "B"',
  ]],
  ['load', `${wiki('LOAD')}; ${MAPPING_ERRORS}`, 'LOAD from the disk needs a name', 'LOAD "",8', [
    '?MISSING FILE NAME  ERROR',
  ]],
  ['save', `${wiki('SAVE')}; ${MAPPING_ERRORS}`, 'SAVE on the disk needs a name', 'SAVE "",8', [
    '?MISSING FILE NAME  ERROR',
  ]],
  ['verify', `${wiki('VERIFY')}; ${MAPPING_ERRORS}`, 'VERIFY has no use for the screen', 'VERIFY "X",3', [
    '?ILLEGAL DEVICE NUMBER  ERROR',
  ]],
  ['new', wiki('NEW'), 'NEW takes no parameter', 'NEW 1', ['?SYNTAX  ERROR']],
  ['new', wiki('NEW'), 'NEW deletes the program that runs it', ['10 PRINT "A":NEW:PRINT "B"'], ['A']],
  ['on goto', prg('ON'), 'ON cuts its number off and picks the line', [
    '10 ON 2.9 GOTO 20,30,40', '20 PRINT 2:END', '30 PRINT 3:END', '40 PRINT 4',
  ], [' 3']],
  ['on gosub', prg('ON'), 'ON with 0 or a number past the list goes on behind it', [
    '10 ON 0 GOSUB 30:ON 2 GOSUB 30:PRINT "ON":END', '30 PRINT "NO":RETURN',
  ], ['ON']],
  ['on', prg('ON'), 'ON takes no negative number', ['10 ON -1 GOTO 10'], ['?ILLEGAL QUANTITY  ERROR IN 10']],
  ['open', wiki('OPEN'), 'a file that is open already', ['10 OPEN 1,3:OPEN 1,3'], ['?FILE OPEN  ERROR IN 10']],
  ['open', wiki('OPEN'), 'ten files are open at once, and an eleventh is not', [
    '10 FOR I=1 TO 10:OPEN I,3:NEXT:PRINT "TEN":OPEN 11,3',
  ], ['TEN', '?TOO MANY FILES  ERROR IN 10']],
  ['poke peek', wiki('POKE'), 'POKE writes 0 to 255 and nothing else', [
    '10 POKE 49152,255:PRINT PEEK(49152):POKE 49152,256',
  ], [' 255', '?ILLEGAL QUANTITY  ERROR IN 10']],
  ['print', prg('PRINT'), 'a comma goes to the next zone of ten, a semicolon stays', [
    '10 PRINT "A",,"B":PRINT ,"C"', '20 PRINT "ONE";:PRINT "TWO",:PRINT "THREE":PRINT -1;1;-1',
  ], ['A                   B', '          C', 'ONETWO    THREE', '-1  1 -1']],
  ['print', prg('PRINT'), 'nothing is needed between a string and a number', [
    '10 PRINT -1"X"1"Y":A=2:PRINT "A="A"!"',
  ], ['-1 X 1 Y', 'A= 2 !']],
  ['print#', prg('PRINT#'), 'PRINT# prints as PRINT does', [
    '10 OPEN 1,3:PRINT#1,"A","B":PRINT#1,"C";"D":PRINT#1,1;2',
  ], ['A         B', 'CD', ' 1  2']],
  ['print# spc(', wiki('CMD'), 'PRINT# takes SPC( and a comma right behind its own comma', [
    '10 OPEN 1,3:PRINT#1,SPC(3)"A":PRINT#1,,"B"',
  ], ['   A', '          B']],
  ['print#', wiki('OPEN'), 'PRINT# needs an open file', 'PRINT#9,"A"', ['?FILE NOT OPEN  ERROR']],
  ['rem', wiki('REM'), 'everything behind REM is ignored', ['10 REM A:PRINT "B"', '20 PRINT "C"'], ['C']],
  ['run', wiki('RUN_(BASIC)'), 'RUN with a line number clears the variables and starts there', [
    '10 A=1:RUN 30', '20 PRINT "NO"', '30 PRINT A',
  ], [' 0']],
  ['stop', wiki('STOP'), 'STOP says where', ['10 PRINT "A"', '20 STOP:PRINT "B"'], ['A', 'BREAK IN 20']],
  ['sys peek poke', wiki('SYS'), "SYS hands over A from 780 and stores it back", [
    '10 POKE 780,65:SYS 65490:PRINT:PRINT PEEK(780)',
  ], ['A', ' 65']],
  ['sys', wiki('SYS'), 'SYS takes 0 to 65535', 'SYS 65536', ['?ILLEGAL QUANTITY  ERROR']],
  ['wait', wiki('WAIT'), 'WAIT turns over the bits of its third number first', [
    '10 POKE 49152,0:WAIT 49152,1,1:POKE 49152,2:WAIT 49152,3:PRINT "ON"',
  ], ['ON']],
  ['wait', wiki('WAIT'), 'WAIT needs a mask', 'WAIT 1024', ['?SYNTAX  ERROR']],
  ['fn', wiki('Variable'), 'a name holds no keyword', 'TOTAL=1', ['?SYNTAX  ERROR']],
  ['print', wiki('Variable'), 'two characters of a name count', [
    '10 A$="1"', '20 AA$="2"', '30 AAA$="3"', '40 PRINT A$, AA$, AAA$',
  ], ['1         3         3']],
  ['print', wiki('Variable'), 'A, A%, A$ and A( are four variables', [
    '10 A=5:A%=6:A$="7":A(1)=8:PRINT A;A%;A$;A(1)',
  ], [' 5  6 7 8']],
];

export const FUNCTIONS = [
  ['abs', wiki('ABS'), 'ABS drops the sign', 'PRINT ABS(-10);ABS(-10-11+5)', [' 10  16']],
  ['abs', wiki('ABS'), 'ABS takes a number', 'PRINT ABS("TEXT")', ['?TYPE MISMATCH  ERROR']],
  ['asc', wiki('ASC'), 'ASC gives the code of the first character', 'PRINT ASC("ABC")', [' 65']],
  ['asc', wiki('ASC'), 'ASC of an empty string', 'PRINT ASC("")', ['?ILLEGAL QUANTITY  ERROR']],
  ['atn', wiki('ATN'), 'ATN(1) is a quarter of pi', 'PRINT ATN(1)', [' .785398163']],
  ['chr$', wiki('CHR$'), 'CHR$ takes 0 to 255', 'PRINT CHR$(65);CHR$(256)', ['A', '?ILLEGAL QUANTITY  ERROR']],
  ['cos', wiki('COS'), 'COS of 0', 'PRINT COS(0)', [' 1']],
  ['exp', prg('EXP'), 'EXP goes up to 88.0296919', [
    '10 PRINT EXP(0);EXP(1):PRINT EXP(88.0296919):PRINT EXP(88.0296920)',
  ], [' 1  2.71828183', ' 1.70141183E+38', '?OVERFLOW  ERROR IN 10']],
  ['fn', wiki('FN'), 'FN of a function that is not defined', 'PRINT FNZ(1)', ["?UNDEF'D FUNCTION  ERROR"]],
  ['fre', wiki('FRE'), 'FRE is negative while more than 32767 bytes are free', [
    '10 PRINT FRE(0)<0;FRE("A")-65536*(FRE(0)<0)>38000',
  ], ['-1 -1']],
  ['int', prg('INT'), 'INT goes down to the next integer', 'PRINT INT(99.4343);INT(-12.34)', [' 99 -13']],
  ['int', wiki('INT'), 'INT rounds to three places', 'PRINT INT(3.14159265*1000+.5)/1000', [' 3.142']],
  ['left$ right$ mid$', prg('LEFT$'), 'parts of a string', [
    '10 A$="HELLO":PRINT MID$(A$,2,3);LEFT$(A$,2);RIGHT$(A$,2);MID$(A$,4)',
    '20 PRINT LEFT$(A$,0);"-";LEFT$(A$,9);"-";RIGHT$(A$,9);"-";MID$(A$,9);"-"',
  ], ['ELLHELOLO', '-HELLO-HELLO--']],
  ['left$', wiki('LEFT$'), 'LEFT$ takes 0 to 255 characters', 'PRINT LEFT$("ABC",256)', ['?ILLEGAL QUANTITY  ERROR']],
  ['mid$', wiki('MID$'), 'MID$ begins at 1', 'PRINT MID$("ABC",0)', ['?ILLEGAL QUANTITY  ERROR']],
  ['len', wiki('LEN'), 'LEN counts the characters', 'PRINT LEN("ABC");LEN("")', [' 3  0']],
  ['log', prg('LOG'), 'LOG is the natural logarithm', 'PRINT LOG(45/7)', [' 1.86075234']],
  ['log', wiki('LOG'), 'LOG takes a positive number', 'PRINT LOG(-1)', ['?ILLEGAL QUANTITY  ERROR']],
  ['peek', wiki('PEEK'), 'PEEK takes 0 to 65535', 'PRINT PEEK(65536)', ['?ILLEGAL QUANTITY  ERROR']],
  ['pos tab(', wiki('POS'), 'POS gives the column', ['10 PRINT TAB(30);POS(0):PRINT "ABC";POS(0)'], [
    `${' '.repeat(31)}30`, 'ABC 3',
  ]],
  ['rnd', prg('RND'), 'the same negative number starts the same sequence', [
    '10 A=RND(-5):A=RND(1):B=RND(-5):B=RND(1):PRINT A=B;A=RND(1);A>=0 AND A<1',
  ], ['-1  0 -1']],
  ['sgn', wiki('SGN'), 'SGN gives the sign', 'PRINT SGN(-5);SGN(0);SGN(7)', ['-1  0  1']],
  ['sin', wiki('SIN'), 'SIN of pi over 6', 'PRINT SIN(\xff/6)', [' .5']],
  ['spc(', wiki('SPC'), 'SPC( moves from where the cursor is', 'PRINT "A"SPC(5)"B"SPC(0)"C"', ['A     BC']],
  ['spc(', wiki('SPC'), 'SPC( takes 0 to 255', 'PRINT SPC(-1)', ['?ILLEGAL QUANTITY  ERROR']],
  ['sqr', wiki('SQR'), 'SQR of a square', 'PRINT SQR(4);SQR(15+10)', [' 2  5']],
  ['str$', wiki('STR$'), 'STR$ writes a number as PRINT does', 'PRINT STR$(1E11);STR$(-1000);STR$(5)', [' 1E+11-1000 5']],
  ['tab(', wiki('TAB'), 'TAB( counts from the left edge and never goes back', [
    '10 PRINT TAB(5)"A"TAB(5)"B"TAB(10)"C"',
  ], ['     AB   C']],
  ['tan', wiki('TAN'), 'TAN of a quarter of pi', 'PRINT TAN(.785398163)', [' 1']],
  ['usr', wiki('USR'), 'USR has no routine at first', 'PRINT USR(1)', ['?ILLEGAL QUANTITY  ERROR']],
  ['usr', wiki('USR'), 'USR calls the routine 785 and 786 point at', [
    '10 POKE 785,254:POKE 786,186:PRINT USR(64)',
  ], [' 6.4']],
  ['val', wiki('VAL'), 'VAL reads as far as a number goes, spaces left out', [
    '10 PRINT VAL("A1");VAL("$10");VAL("");VAL("1051 E-3 -1.051 C")', '20 PRINT VAL("- 1 2 3 . 2 3 4 E + 23")',
  ], [' 0  0  0  1.051', '-1.23234E+25']],
  ['print', wiki('TI$'), 'TI$ takes six characters and TI counts 60 a second', [
    '10 TI$="000001":A=TI:PRINT A>=60 AND A<62', '20 TI$="235959":FOR I=1 TO 1500:NEXT:PRINT TI$:TI$="12345"',
  ], ['-1', '000000', '?ILLEGAL QUANTITY  ERROR IN 20']],
  ['print', wiki('STATUS'), 'ST is the byte at 144 with its sign, and no program sets it', [
    '10 POKE 144,64:PRINT ST;STATUS:POKE 144,128:PRINT ST', '20 ST=1',
  ], [' 64  64', '-128', '?SYNTAX  ERROR IN 20']],
];

export const OPERATORS = [
  ['+ - * / ^', prg('Arithmetic Operations'), 'powers first, then the sign, then * and /, then + and -', [
    '10 PRINT 2+3*4;(2+3)*4;8/2/2;2-3-4', '20 PRINT -2^2;(-2)^2;2^-1;0^0', '30 PRINT 5--3;5*-3;5---3',
  ], [' 14  20  2 -5', '-4  4  .5  1', ' 8 -15  2']],
  ['/', PRG_ERRORS, 'a division by 0', 'PRINT 1/0', ['?DIVISION BY ZERO  ERROR']],
  ['+', prg('String Operations'), '+ joins strings', 'PRINT "A"+"B"+"C"', ['ABC']],
  ['> = <', prg('Relational Operators'), 'a comparison is -1 when it is true and 0 when it is not', [
    '10 PRINT 3>2;3<2;3=3;3<>3;2<=2;2>=3', '20 PRINT 1=<1;1=>2;1><1', '30 A=1:B=2:A=B=2:PRINT A',
  ], ['-1  0 -1  0 -1  0', '-1  0  0', '-1']],
  ['> = <', prg('Relational Operators'), 'strings compare by their characters, then by their lengths', [
    '10 PRINT "ABC"="ABC";"A"+"B">"AA";"A"<"";"AB">"A"',
  ], ['-1 -1  0 -1']],
  ['=', prg('Relational Operators'), 'a string and a number do not compare', 'PRINT "A"=1', ['?TYPE MISMATCH  ERROR']],
  ['and', wiki('AND_(BASIC)'), 'AND works on bits', 'PRINT 5 AND 3;199 AND 64;1.9 AND 1', [' 1  64  1']],
  ['and', wiki('AND_(BASIC)'), 'AND takes -32768 to 32767', 'PRINT 32768 AND 1', ['?ILLEGAL QUANTITY  ERROR']],
  ['and', wiki('AND_(BASIC)'), 'AND takes numbers', 'PRINT "A" AND "B"', ['?TYPE MISMATCH  ERROR']],
  ['or', wiki('OR'), 'OR works on bits', 'PRINT 3<2 OR 5<6;3=2 OR 3<2;1 OR 0', ['-1  0  1']],
  ['not', prg('Logical Operators'), 'NOT is one less than the number with its sign turned over', [
    '10 PRINT NOT 96;NOT 2;NOT 0;NOT -1;NOT -2',
  ], ['-97 -3 -1  0  1']],
  ['not and or', prg('Hierarchy of Operations'), 'NOT comes behind the comparisons, then AND, then OR', [
    '10 PRINT NOT 1=2;NOT 1+1;1 OR 2 AND 0;(1 OR 2) AND 0',
  ], ['-1 -3  1  0']],
  ['print', prg('Hierarchy of Operations'), 'ten levels of parentheses', 'PRINT((((((((((1))))))))))', [' 1']],
  ['print', wiki('Variable'), 'spaces inside a number are left out, and a dot is 0', [
    '10 PRINT 1 000;10 20+10;.;1..2;1.2.3;5E-1',
  ], [' 1000  1030  0  1  .2  1.2  .3  .5']],
];

export const FAULTS = [
  ['*', wiki('Multiply_bug'), 'the multiply bug', ['10 X=1+255/2^31', '20 PRINT X*1-X', '30 PRINT 1*X-X'], [
    ' 0', '-5.91389835E-08',
  ]],
  ['cos', wiki('COS'), 'COS(X) and COS(-X) differ in their last bits', [
    '10 A=.9:B=-.9:X=COS(A):Y=COS(B):PRINT X-Y',
  ], ['-6.98491931E-10']],
  ['pos', wiki('BASIC'), 'POS("") leaves its string on the stack, and the third is one too many', [
    '10 A=POS(""):A=POS(""):PRINT "TWO":A=POS("")',
  ], ['TWO', '?FORMULA TOO COMPLEX  ERROR IN 10']],
  ['if', wiki('BASIC'), 'IF with a string looks at the last number worked out', [
    '10 A$="X":A=0:IF A$ THEN PRINT "NO"', '20 A=1:IF A$ THEN PRINT "YES"',
  ], ['YES']],
  ['if', wiki('BASIC'), 'IF with a sum of strings leaves it on the stack, and the third is one too many', [
    '10 A$="X":FOR I=1 TO 3:IF A$+A$ THEN PRINT I', '20 NEXT',
  ], [' 1', ' 2', '?FORMULA TOO COMPLEX  ERROR IN 10']],
  ['+', wiki('BASIC'), 'a string plus a negative number ends the program without an error', [
    '10 PRINT ""+-1', '20 PRINT "NO"',
  ], []],
  ['goto', wiki('GOTO'), 'a line number that begins with 35072 to 35327 and has a digit more ends the program', [
    '10 GOTO 350720', '20 PRINT "NO"',
  ], []],
  ['print', wiki('TI$'), 'TI$ takes a time past 235959 and wraps it', ['10 TI$="888888":PRINT TI$'], ['114907']],
];
