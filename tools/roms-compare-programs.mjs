// Copyright © NCode Group
// SPDX-License-Identifier: MIT

// The programs that tools/roms-compare.mjs types on both sets of ROMs, written for it
// (docs/designs/own-roms/comparison.md). What they print goes into a report that people share, so none reads a ROM:
// none holds PEEK, POKE, SYS, USR or WAIT or sends a drive a command but I0, as ADR-1028 asks and
// tools/roms-compare-programs.test.mjs checks. A program that prints a time the clock has counted, a version or a
// maker's name would differ on every run or by choice, so there is none.

/** The keys a typed line can name in braces, as listings do, and their PETSCII codes. */
export const KEYS = {
  return: 0x0d, clr: 0x93, home: 0x13, up: 0x91, down: 0x11, left: 0x9d, right: 0x1d, del: 0x14, inst: 0x94,
  rvon: 0x12, rvof: 0x92, pi: 0xff,
};

/** The disk in the drive of a program whose `disk` is true: its name, its id and its files as [name, listing]. */
export const DISK = {
  name: 'COMPARISON',
  id: '64',
  files: [
    ['HELLO', '10 print "hello from the disk"\n'],
    ['SQUARES', '10 for i=1 to 5:print i;i*i:next\n20 end\n'],
  ],
};

/**
 * The programs. `lines` are a program's numbered lines, typed first. Then each of `typed` is typed on a cleared screen,
 * with a RETURN behind it, and the screen it leaves is compared. A key in braces is one of KEYS: what follows a
 * {return} is typed ahead: a further line, or the answer to an INPUT or a GET.
 *
 * A program with `saved` is swapped on tape. Behind `lines`, each of `saved` is typed as a line of `typed` is, on both
 * sets, and saves on the tape. Then each set's tape goes into a machine of each set that has just started, and `typed`
 * is typed there, with the tape wound back before each line that reads it. Its LIST shows whether `lines` came off the
 * tape (ADR-1052). Its `atMultiples`, a LOAD that names the first program saved and a LIST, are typed the same way for
 * each tape with its pulses at each of several multiples of their lengths (ADR-1059).
 */
export const PROGRAMS = [
  {
    name: 'numbers as PRINT shows them',
    typed: [
      'PRINT 0;-5;.5;-.25;100;1/3;2/3',
      'PRINT 999999999;1E9;1234567890;.01;.001;1E-5',
      'PRINT 1E38;-1E38;1E-38;1E-39;1.5E10;123456.789',
      'PRINT .1+.2;1-.9;3*1.1;1E9+1;65536*65536',
      'PRINT 1,2,3,4,5',
      'PRINT 1;"A";2;"B",3',
    ],
  },
  {
    name: 'arithmetic and its order',
    typed: [
      'PRINT 2+3*4;(2+3)*4;2^3^2;-2^2;7/2;10-4-3',
      'PRINT 2^.5;2^-1;0^0;(-2)^3;(-2)^2;5^3',
      'PRINT 1=1;1=2;1<2;2<=1;1<>2;3>2;2>=3',
      'PRINT 5 AND 3;5 OR 3;NOT 0;NOT 5;-1 AND 255',
      'PRINT NOT 1=2;1=1 AND 2=2;1=1 OR 1=2;-32768 AND -1',
    ],
  },
  {
    name: 'functions of numbers',
    typed: [
      'PRINT SIN(1);COS(1);TAN(1);ATN(1)',
      'PRINT SIN(0);COS(0);SIN({pi}/2);COS({pi});TAN({pi}/4);SIN(100)',
      'PRINT EXP(1);EXP(0);EXP(-5);LOG(10);LOG(1);LOG(.5)',
      'PRINT SQR(2);SQR(16);SQR(0);SQR(.01);SQR(1E10)',
      'PRINT INT(3.7);INT(-3.7);ABS(-2);SGN(-9);SGN(0);SGN(4)',
      'PRINT {pi};4*ATN(1);{pi}*2',
      'PRINT RND(-1);RND(1);RND(1)',
      'PRINT INT(RND(-5)*1000);INT(RND(1)*1000);INT(RND(1)*1000)',
    ],
  },
  {
    name: 'the first random numbers after a start',
    typed: ['PRINT RND(1);RND(1);RND(1)'],
  },
  {
    name: 'strings',
    typed: [
      'PRINT LEFT$("COMMODITY",3);MID$("COMMODITY",4,2);RIGHT$("COMMODITY",3)',
      'PRINT MID$("ABC",2);MID$("ABC",5);"!";LEFT$("ABC",9);RIGHT$("ABC",0)',
      'PRINT LEN("TANK");LEN("");ASC("A");CHR$(65);STR$(5);STR$(-5);LEN(STR$(5))',
      'PRINT VAL("12AB");VAL("-3.5E2");VAL("X");VAL("");VAL(" 7 8")',
      'A$="AB":B$=A$+"CD":PRINT B$;A$<B$;A$=B$;"B">"A";""<"A"',
      'PRINT ASC("")',
      'PRINT LEFT$("ABC",-1)',
      'PRINT CHR$(256)',
      'PRINT "A"+1',
    ],
  },
  {
    name: 'the place of what PRINT shows',
    typed: [
      'PRINT TAB(5);"A";TAB(3);"B";SPC(4);"C"',
      'PRINT "ABC";POS(0);TAB(20);POS(0)',
      'PRINT "A","B","C","D","E"',
      'PRINT:PRINT "X",:PRINT "Y";:PRINT "Z"',
      'PRINT "0123456789012345678901234567890123456789";:PRINT "X"',
      'PRINT TAB(45);"A"',
      'PRINT "{down}A{left}B{right}C{rvon}D{rvof}E"',
    ],
  },
  {
    name: 'variables and arrays',
    typed: [
      'A=1:A%=2.9:A$="S":AB=3:ABC=4:PRINT A;A%;A$;AB;ABC',
      'A%=-3.5:PRINT A%:A%=32767:PRINT A%:A%=32768',
      'DIM M(2,3):M(2,3)=7:PRINT M(2,3);M(0,0):DIM M(1)',
      'N(10)=4:PRINT N(10);N(0):PRINT N(11)',
      'DIM W$(3):W$(3)="C":PRINT W$(0);"-";W$(3):PRINT W$(4)',
      'PRINT M(-1)',
      'PRINT M(1)',
      'CLR:PRINT A;A$;"-"',
      'DIM Z(100,100)',
      'TI$="123456":PRINT TI$',
      'TI$="12345"',
    ],
  },
  {
    name: 'the bytes free',
    typed: [
      'PRINT FRE(0);FRE(0)+65536',
      'A$="X"+"Y":PRINT FRE(0)',
      'DIM A(100):PRINT FRE(0)',
      'NEW{return}PRINT FRE(0)',
    ],
  },
  {
    name: 'error messages',
    typed: [
      'HELLO',
      'PRINT 1/0',
      'PRINT SQR(-1)',
      'PRINT LOG(0)',
      'PRINT 1E38*10',
      'PRINT EXP(89)',
      'GOTO 5',
      'RUN 5',
      'NEXT',
      'RETURN',
      'READ A',
      'INPUT A',
      'GET A$',
      'DEF FNA(X)=X',
      'CONT',
      'PRINT FNA(1)',
      'PRINT (1',
      'PRINT 1+',
      'FOR I=1 TO',
      'A$=5',
      'PRINT "ABC',
      'ON -1 GOTO 10',
      'PRINT TAB(256)',
      '64000 PRINT',
      'GO TO 10',
      'STOP',
      'END',
      'REM NOTHING',
    ],
  },
  {
    name: 'errors of files and devices',
    typed: [
      'PRINT#1,"A"',
      'CLOSE 1',
      'OPEN 0,3',
      'OPEN 1,3:OPEN 1,3',
      'INPUT#1,A',
      'CLOSE 1:OPEN 2,3:PRINT#2,"TO THE SCREEN":CLOSE 2',
      'OPEN 3,9:PRINT#3,"A"',
      'CLOSE 3:LOAD "A",9',
      'LOAD "A",3',
      'LOAD "",8',
      'OPEN 4,3:CMD 4:PRINT "A"',
      'PRINT#4:CLOSE 4:PRINT ST',
    ],
  },
  {
    name: 'an error in a program',
    lines: ['10 PRINT "A"', '20 X=5', '30 PRINT 1/0', '40 PRINT "B"'],
    typed: ['RUN', 'PRINT X', 'CONT', 'GOTO 40', 'RUN 40', 'LIST 30'],
  },
  {
    name: 'loops',
    lines: [
      '10 FOR I=1 TO 5 STEP 2:PRINT I;:NEXT:PRINT I',
      '20 FOR I=3 TO 1 STEP -1:PRINT I;:NEXT:PRINT I',
      '30 FOR I=0 TO 1 STEP .1:PRINT I;:NEXT:PRINT',
      '40 FOR I=5 TO 1:PRINT I;:NEXT:PRINT I',
      '50 FOR J=1 TO 2:FOR I=1 TO 2:PRINT J*10+I;:NEXT I,J:PRINT',
      '60 FOR I=1 TO 3:FOR J=1 TO 3:NEXT I:PRINT I;J',
      '70 NEXT J',
    ],
    typed: ['RUN'],
  },
  {
    name: 'branches and subroutines',
    lines: [
      '10 GOSUB 100:PRINT "D":IF 1=1 THEN 30',
      '20 PRINT "SKIPPED"',
      '30 FOR I=0 TO 3:ON I GOTO 200,210',
      '40 PRINT "NEITHER";I',
      '50 NEXT:IF 0 THEN PRINT "NO":PRINT "NEVER"',
      '60 IF "A"="A" GOTO 70',
      '70 ON 2 GOSUB 100,110:PRINT "END":RETURN',
      '100 PRINT "A":GOSUB 110:PRINT "C":RETURN',
      '110 PRINT "B":RETURN',
      '200 PRINT "ONE":GOTO 50',
      '210 PRINT "TWO":GOTO 50',
    ],
    typed: ['RUN'],
  },
  {
    name: 'subroutines nested too deep',
    lines: ['10 N=N+1:GOSUB 10'],
    typed: ['RUN', 'PRINT N'],
  },
  {
    name: 'DATA, READ and RESTORE',
    lines: [
      '10 READ A,B$,C$,D$:PRINT A;B$;"-";C$;"-";D$;"-"',
      '20 RESTORE:READ A$:PRINT A$:READ B:PRINT B',
      '30 DATA 1.5, TWO WORDS ,"A, B",',
    ],
    typed: ['RUN'],
  },
  {
    name: 'READ past the last DATA',
    lines: ['10 READ A:PRINT A:GOTO 10', '20 DATA 1,2,3'],
    typed: ['RUN'],
  },
  {
    name: 'functions of a program',
    lines: ['10 DEF FNA(X)=X*X+Y', '20 DEF FNB(X)=FNA(X)+1', '30 X=9:Y=2:PRINT FNA(3);FNB(4);X', '40 PRINT FNC(1)'],
    typed: ['RUN'],
  },
  {
    name: 'INPUT and its answers',
    lines: ['10 INPUT "A AND B";A,B:PRINT A+B', '20 INPUT A$:PRINT A$;LEN(A$)'],
    typed: [
      'RUN{return}5,6{return}HELLO',
      'RUN{return}5{return}6{return}"A, B"',
      'RUN{return}X,1{return}2,3{return}  A  ',
      'RUN{return}1,2,3{return}A,B',
      'RUN{return}{return}4{return}',
    ],
  },
  {
    name: 'GET and the keys typed ahead',
    lines: ['10 GET A$:IF A$="" THEN 10', '20 PRINT ASC(A$);A$:IF A$<>"Q" THEN 10'],
    typed: ['RUN{return}A5Q', 'RUN{return} {return}Q'],
  },
  {
    name: 'STOP, CONT and END',
    lines: ['10 PRINT "A":STOP', '20 PRINT "B":END', '30 PRINT "C"'],
    typed: ['RUN', 'CONT', 'CONT', 'CONT'],
  },
  {
    name: 'LIST',
    lines: [
      '10 REM A REMARK: PRINT',
      '20 ?"SHORT FOR PRINT":GO TO 40',
      '30 FORI=1TO10STEP2:NEXTI:IFA=BTHENEND',
      '40 A=B+C-D*E/F^G:A$=CHR$(65):DATA 1,TWO',
      '05 PRINTTAB(5);SPC(2)',
      '50 DEFFNA(X)=SIN(X):ONAGOSUB10,20:GET#1,A$',
    ],
    typed: ['LIST', 'LIST 20', 'LIST -20', 'LIST 40-', 'LIST 20-40', 'LIST 25', 'LIST X'],
  },
  {
    name: 'lines replaced, deleted and out of order',
    lines: ['30 PRINT "C"', '10 PRINT "A"', '20 PRINT "B"', '10 PRINT "Z"', '20'],
    typed: ['LIST', 'RUN', '30{return}LIST', 'NEW{return}LIST'],
  },
  {
    name: 'the screen editor',
    typed: [
      'PRINT "ABC"{left}{left}{left}{left}X',
      'PRINT "ABCD"{left}{left}{del}{del}',
      'PRINT "AD"{left}{left}{inst}{inst}BC',
      'PRINT "ONE"{return}{up}{up}{up}{up}PRINT "TWO"',
      '1 ?"A"{return}2 ?"B"{return}LIST{return}{home}1 ?"C"{return}{down}{down}{down}{down}{down}{down}RUN',
      'PRINT "A LINE LONGER THAN THE 40 COLUMNS OF A ROW":PRINT "AND ITS END"',
      'PRINT "{home}TOP{clr}CLEAR"',
      'FOR I=1 TO 30:PRINT I:NEXT',
    ],
  },
  {
    name: 'long strings and the space they take',
    lines: [
      '10 A$="":FOR I=1 TO 255:A$=A$+"X":NEXT:PRINT LEN(A$)',
      '20 DIM B$(200):FOR I=0 TO 200:B$(I)=STR$(I)+"!":NEXT',
      '30 FOR J=1 TO 200:C$=LEFT$(A$,J)+"Y":NEXT:PRINT B$(0);B$(200);LEN(C$)',
      '40 PRINT A$+"Z"',
    ],
    typed: ['RUN'],
  },
  {
    name: 'a disk loaded from and listed',
    disk: true,
    typed: [
      'LOAD "$",8',
      'LIST',
      'LOAD "HELLO",8',
      'LIST{return}RUN',
      'LOAD "S*",8',
      'RUN',
      'VERIFY "SQUARES",8',
      'VERIFY "HELLO",8',
      'LOAD "MISSING",8',
      'LOAD "*",8,1',
      'PRINT ST',
    ],
  },
  {
    name: 'files read from a disk',
    disk: true,
    lines: [
      '10 OPEN 15,8,15,"I0":INPUT#15,E,E$,T,S:PRINT E;E$;T;S',
      '20 OPEN 2,8,2,"HELLO,P,R":N=0',
      '30 GET#2,A$:N=N+1:IF ST=0 THEN 30',
      '40 PRINT N;ST:CLOSE 2',
      '50 OPEN 2,8,2,"NONE,S,R":INPUT#15,E,E$,T,S:PRINT E;E$;T;S',
      '60 CLOSE 2:CLOSE 15',
    ],
    typed: ['RUN'],
  },
  {
    name: 'a program swapped on tape',
    lines: ['10 PRINT "HELLO FROM THE TAPE"', '20 FOR I=1 TO 5:PRINT I;I*I:NEXT', '30 END'],
    saved: ['SAVE "FIRST"', 'SAVE "SECOND",1,3'],
    typed: ['LOAD', 'PRINT ST', 'LIST', 'RUN', 'VERIFY "SECOND"', 'LOAD "THIRD"'],
    atMultiples: ['LOAD "FIRST"', 'LIST'],
  },
];
