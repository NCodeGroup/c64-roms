; Ported from m6502.asm, Microsoft BASIC for 6502 Microprocessor, Version 1.1 (MIT License,
; Copyright (c) Microsoft Corporation), by tools/basic-port.mjs: Commodore configuration (REALIO=3).
; C64: this file holds that port's lines from STOLD, inside EXP, to the end of RND, and a comment names each change.
; roms/c64.asm places them at $E000: the KERNAL's ROM begins with STOLD, whose first three bytes, $85 $56 $20, are what
; an emulator knows it by. roms/basic/basic.asm ends with the lines before these, and roms/basic/trig.asm goes on.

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
