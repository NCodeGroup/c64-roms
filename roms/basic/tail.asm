; Ported from m6502.asm, Microsoft BASIC for 6502 Microprocessor, Version 1.1 (MIT License,
; Copyright (c) Microsoft Corporation), by tools/basic-port.mjs: Commodore configuration (REALIO=3).
; C64: this file holds that port's lines from the page of SQR to the end of RND, and a comment names each change;
; roms/c64.asm places them at $E006, after roms/kernal/head.asm. roms/basic/trig.asm goes on from there.

; PAGE
; SUBTTL	EXPONENTIATION AND SQUARE ROOT FUNCTION.
	;SQUARE ROOT FUNCTION --- SQR(A)
	;USE SQR(X)=X^.5
SQR     jsr MOVAF ;MOVE FAC INTO ARG.
        #LDWDI FHALF
        jsr MOVFM ;PUT MEMORY INTO FAC.
				;LAST THING FETCHED IS FACEXP. INTO ACCX.
;	JMP	FPWRT		;FALL INTO FPWRT.

	;EXPONENTIATION ---  X^Y.
	;N.B.  0^0=1
	;FIRST CHECK IF Y=0. IF SO, THE RESULT IS 1.
	;NEXT CHECK IF X=0. IF SO THE RESULT IS 0.
	;THEN CHECK IF X.GT.0. IF NOT CHECK THAT Y IS AN INTEGER.
	;IF SO, NEGATE X, SO THAT LOG DOESN'T GIVE FCERR.
	;IF X IS NEGATIVE AND Y IS ODD, NEGATE THE RESULT
	;RETURNED BY EXP.
	;TO COMPUTE THE RESULT USE X^Y=EXP((Y*LOG(X)).
FPWRT   beq EXP ;IF FAC=0, JUST EXPONENTIATE THAT.
        lda ARGEXP ;IS X=0?
        bne FPWRT1
        jmp ZEROF1 ;ZERO FAC.
FPWRT1  #LDXYI TEMPF3 ;SAVE FOR LATER IN A TEMP.
        jsr MOVMF
	;Y=0 ALREADY. GOOD IN CASE NO ONE CALLS INT.
        lda ARGSGN
        bpl FPWR1 ;NO PROBLEMS IF X.GT.0.
        jsr INT ;INTEGERIZE THE FAC.
        #LDWDI TEMPF3 ;GET ADDR OF COMPERAND.
        jsr FCOMP ;EQUAL?
        bne FPWR1 ;LEAVE X NEG. LOG WILL BLOW HIM OUT.
				;A=-1 AND Y IS IRRELEVANT.
        tya ;NEGATE X. MAKE POSITIVE.
        ldy INTEGR ;GET EVENNESS.
FPWR1   jsr MOVFA1 ;ALTERNATE ENTRY POINT.
        tya
        pha ;SAVE EVENNESS FOR LATER.
        jsr LOG ;FIND LOG.
        #LDWDI TEMPF3 ;MULTIPLY FAC TIMES LOG(X).
        jsr FMULT
        jsr EXP ;EXPONENTIATE THE FAC.
        pla
        lsr a ;IS IT EVEN?
        bcc NEGRTS ;YES. OR X.GT.0.
	;NEGATE THE NUMBER IN FAC.
NEGOP   lda FACEXP
        beq NEGRTS
        #COM FACSGN
NEGRTS  rts

; PAGE
; SUBTTL	EXPONENTIATION FUNCTION.
	;FIRST SAVE THE ORIGINAL ARGUMENT AND MULTIPLY THE FAC BY
	;LOG2(E). THE RESULT IS USED TO DETERMINE IF OVERFLOW
	;WILL OCCUR SINCE EXP(X)=2^(X*LOG2(E)) WHERE
	;LOG2(E)=LOG(E) BASE 2. THEN SAVE THE INTEGER PART OF
	;THIS TO SCALE THE ANSWER AT THE END. SINCE
	;2^Y=2^INT(Y)*2^(Y-INT(Y)) AND 2^INT(Y) IS EASY TO COMPUTE.
	;NOW COMPUTE 2^(X*LOG2(E)-INT(X*LOG2(E)) BY
	;P(LN(2)*(INT(X*LOG2(E))+1)-X) WHERE P IS AN APPROXIMATION
	;POLYNOMIAL. THE RESULT IS THEN SCALED BY THE POWER OF 2
	;PREVIOUSLY SAVED.

LOGEB2  .byte 129 ;LOG(E) BASE 2.
        .byte 56
        .byte 170
        .byte 59
        .byte 41





EXPCON  .byte 7 ;DEGREE-1
        .byte 113 ; .000021498763697
        .byte 52
        .byte 88
        .byte 62
        .byte 86
        .byte 116 ; .00014352314036
        .byte 22
        .byte 126
        .byte 179
        .byte 27
        .byte 119 ; .0013422634824
        .byte 47
        .byte 238
        .byte 227
        .byte 133
        .byte 122 ; .0096140170119
        .byte 29
        .byte 132
        .byte 28
        .byte 42
        .byte 124 ; .055505126860
        .byte 99
        .byte 89
        .byte 88
        .byte 10
        .byte 126 ; .24022638462
        .byte 117
        .byte 253
        .byte 231
        .byte 198
        .byte 128 ; .69314718608
        .byte 49
        .byte 114
        .byte 24
        .byte 16
        .byte 129 ; 1.0
        .byte 0
        .byte 0
        .byte 0
        .byte 0

EXP
        #LDWDI LOGEB2 ;MULTIPLY BY LOG(E) BASE 2.
        jsr FMULT
        lda FACOV
        #ADCI 80
        bcc STOLD
        jsr INCRND
STOLD   sta OLDOV
        jsr MOVEF ;TO SAVE IN ARG WITHOUT ROUND.
        lda FACEXP
        #CMPI 136 ;IF ABS(FAC) .GE. 128, TOO BIG.
        bcc EXP1
GOMLDV  jsr MLDVEX ;OVERFLOW OR OVERFLOW.
EXP1    jsr INT
        lda INTEGR ;GET LOW PART.
        clc
        #ADCI 129
        beq GOMLDV ;OVERFLOW OR OVERFLOW !!
        sec
        #SBCI 1 ;SUBTRACT 1.
        pha ;SAVE A WHILE.
        #LDXI 4+ADDPRC ;PREP TO SWAP FAC AND ARG.
SWAPLP  lda ARGEXP,x
        ldy FACEXP,x
        sta FACEXP,x
        sty ARGEXP,x
        dex
        bpl SWAPLP
        lda OLDOV
        sta FACOV
        jsr FSUBT
        jsr NEGOP ;NEGATE FAC.
        #LDWDI EXPCON
        jsr POLY
        #CLR ARISGN ;MULTIPLY BY POSITIVE 1.0.
        pla ;GET SCALE FACTOR.
        jsr MLDEXP ;MODIFY FACEXP AND CHECK FOR OVERFLOW.
        rts ;HAS TO DO JSR DUE TO PULAS IN MULDIV.


; PAGE
; SUBTTL	POLYNOMIAL EVALUATOR AND THE RANDOM NUMBER GENERATOR.
	;EVALUATE P(X^2)*X
	;POINTER TO DEGREE IS IN [Y,A].
	;THE CONSTANTS FOLLOW THE DEGREE.
	;FOR X=FAC, COMPUTE:
	; C0*X+C1*X^3+C2*X^5+C3*X^7+...+C(N)*X^(2*N+1)
POLYX   #STWD POLYPT ;RETAIN POLYNOMIAL POINTER FOR LATER.
        jsr MOV1F ;SAVE FAC IN FACTMP.
        #LDAI TEMPF1
        jsr FMULT ;COMPUTE X^2.
        jsr POLY1 ;COMPUTE P(X^2).
        #LDWDI TEMPF1
        jmp FMULT ;MULTIPLY BY FAC AGAIN.

	;POLYNOMIAL EVALUATOR.
	;POINTER TO DEGREE IS IN [Y,A].
	;COMPUTE:
	; C0+C1*X+C2*X^2+C3*X^3+C4*X^4+...+C(N-1)*X^(N-1)+C(N)*X^N.
POLY    #STWD POLYPT
POLY1   jsr MOV2F ;SAVE FAC.
        #LDADY POLYPT
        sta DEGREE
        ldy POLYPT
        iny
        tya
        bne POLY3
        inc POLYPT+1
POLY3   sta POLYPT
        ldy POLYPT+1
POLY2   jsr FMULT
        #LDWD POLYPT ;GET CURRENT POINTER.
        clc
        #ADCI 4+ADDPRC
        bcc POLY4
        iny
POLY4   #STWD POLYPT
        jsr FADD ;ADD IN CONSTANT.
        #LDWDI TEMPF2 ;MULTIPLY THE ORIGINAL FAC.
        dec DEGREE ;DONE?
        bne POLY2
RANDRT  rts ;YES.

	;PSUEDO-RANDOM NUMBER GENERATOR.
	;IF ARG=0, THE LAST RANDOM NUMBER GENERATED IS RETURNED.
	;IF ARG .LT. 0, A NEW SEQUENCE OF RANDOM NUMBERS IS
	;STARTED USING THE ARGUMENT.
	;   TO FORM THE NEXT RANDOM NUMBER IN THE SEQUENCE,
	;MULTIPLY THE PREVIOUS RANDOM NUMBER BY A RANDOM CONSTANT
	;AND ADD IN ANOTHER RANDOM CONSTANT. THE THEN HO
	;AND LO BYTES ARE SWITCHED, THE EXPONENT IS PUT WHERE
	;IT WILL BE SHIFTED IN BY NORMAL, AND THE EXPONENT IN THE FAC
	;IS SET TO 200 SO THE RESULT WILL BE LESS THAN 1. THIS
	;IS THEN NORMALIZED AND SAVED FOR THE NEXT TIME.
	;THE HO AND LOW BYTES WERE SWITCHED SO THERE WILL BE A
	;RANDOM CHANCE OF GETTING A NUMBER LESS THAN OR GREATER
	;THAN .5 .

RMULZC  .byte 152
        .byte 53
        .byte 68
        .byte 122
; C64: a number is five bytes here, and Microsoft's source gives these two constants four: the 0 behind each is the
; fifth, and puts RND at its published address.
        .byte 0
RADDZC  .byte 104
        .byte 40
        .byte 177
        .byte 70
        .byte 0

RND     jsr SIGN ;GET SIGN INTO ACCX.
			;GET INTO ACCX, SINCE "MOVFM" USES ACCX.
        bmi RND1 ;START NEW SEQUENCE IF NEGATIVE.

        bne QSETNR
		;TIMERS ARE AT 9044(L0),45(HI),48(LO),49(HI) HEX.
		;FIRST TWO ARE ALWAYS FREE RUNNING.
		;SECOND PAIR IS NOT. LO IS FREER THAN HI THEN.
		;SO ORDER IN FAC IS 44,48,45,49.
        lda CQHTIM
        sta FACHO
        lda CQHTIM+4
        sta FACMOH
        lda CQHTIM+1
        sta FACMO
        lda CQHTIM+5
        sta FACLO
        jmp STRNEX
QSETNR  #LDWDI RNDX ;GET LAST ONE INTO FAC.
        jsr MOVFM
		;RESTORE LAST ONE.
        #LDWDI RMULZC ;MULTIPLY BY RANDOM CONSTANT.
        jsr FMULT
        #LDWDI RADDZC
        jsr FADD ;ADD RANDOM CONSTANT.
RND1    ldx FACLO
        lda FACHO
        sta FACLO
        stx FACHO ;REVERSE HO AND LO.

        ldx FACMOH
        lda FACMO
        sta FACMOH
        stx FACMO
STRNEX  #CLR FACSGN ;MAKE NUMBER POSITIVE.
        lda FACEXP ;PUT EXP WHERE IT WILL
        sta FACOV ;BE SHIFTED IN BY NORMAL.
        #LDAI 128
        sta FACEXP ;MAKE RESULT BETWEEN 0 AND 1.
        jsr NORMAL ;NORMALIZE.
        #LDXYI RNDX
GMOVMF  jmp MOVMF ;PUT NEW ONE INTO MEMORY.
