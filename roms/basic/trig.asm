; Ported from m6502.asm, Microsoft BASIC for 6502 Microprocessor, Version 1.1 (MIT License,
; Copyright (c) Microsoft Corporation), by tools/basic-port.mjs: Commodore configuration (REALIO=3).
; C64: this file holds that port's lines from the page of COS to the end of ATN's constants, unchanged but for the ten
; bytes of Microsoft's hidden message after SINCON's coefficients, which are left out. COS stands at its published
; address, and by Microsoft's own order and lengths so does each routine and constant up to $E37A
; (docs/designs/own-roms/addresses.md).

        #anchor $e264

; PAGE
; SUBTTL	SINE, COSINE AND TANGENT FUNCTIONS.

	;COSINE FUNCTION.
	;USE COS(X)=SIN(X+PI/2)
COS     #LDWDI PI2 ;PNTR TO PI/2.
        jsr FADD ;ADD IT IN.
				;FALL INTO SIN.


	;SINE FUNCTION.
	;USE IDENTITIES TO GET FAC IN QUADRANTS I OR IV.
	;THE FAC IS DIVIDED BY 2*PI AND THE INTEGER PART IS IGNORED
	;BECAUSE SIN(X+2*PI)=SIN(X). THEN THE ARGUMENT CAN BE COMPARED
	;WITH PI/2 BY COMPARING THE RESULT OF THE DIVISION
	;WITH PI/2/(2*PI)=1/4.
	;IDENTITIES ARE THEN USED TO GET THE RESULT IN QUADRANTS
	;I OR IV. AN APPROXIMATION POLYNOMIAL IS THEN USED TO
	;COMPUTE SIN(X).
SIN     jsr MOVAF
        #LDWDI TWOPI ;GET PNTR TO DIVISOR.
        ldx ARGSGN ;GET SIGN OF RESULT.
        jsr FDIVF
        jsr MOVAF ;GET RESULT INTO ARG.
        jsr INT ;INTEGERIZE FAC.
        #CLR ARISGN ;ALWAYS HAVE THE SAME SIGN.
        jsr FSUBT ;KEEP ONLY THE FRACTIONAL PART.
        #LDWDI FR4 ;GET PNTR TO 1/4.
        jsr FSUB ;COMPUTE 1/4-FAC.
        lda FACSGN ;SAVE SIGN FOR LATER.
        pha
        bpl SIN1 ;FIRST QUADRANT.
        jsr FADDH ;ADD 1/2 TO FAC.
        lda FACSGN ;SIGN IS NEGATIVE?
        bmi SIN2
        #COM TANSGN ;QUADRANTS II AND III COME HERE.
SIN1    jsr NEGOP ;IF POSITIVE, NEGATE IT.
SIN2    #LDWDI FR4 ;POINTER TO 1/4.
        jsr FADD ;ADD IT IN.
        pla ;GET ORIGINAL QUADRANT.
        bpl SIN3
        jsr NEGOP ;IF NEGATIVE, NEGATE RESULT.
SIN3    #LDWDI SINCON
GPOLYX  jmp POLYX ;DO APPROXIMATION POLYNOMIAL.


	;TANGENT FUNCTION.
TAN     jsr MOV1F ;MOVE FAC INTO TEMPORARY.
        #CLR TANSGN ;REMEMBER WHETHER TO NEGATE.
        jsr SIN ;COMPUTE THE SIN.
        #LDXYI TEMPF3
        jsr GMOVMF ;PUT SIGN INTO OTHER TEMP.
        #LDWDI TEMPF1
        jsr MOVFM ;PUT THIS MEMORY LOC INTO FAC.
        #CLR FACSGN ;START OFF POSITIVE.
        lda TANSGN
        jsr COSC ;COMPUTE COSINE.
        #LDWDI TEMPF3 ;ADDRESS OF SINE VALUE.
GFDIV   jmp FDIV ;DIVIDE SINE BY COSINE AND RETURN.
COSC    pha
        jmp SIN1

PI2     .byte 129 ;PI/2
        .byte 73
        .byte 15
        .byte 219-ADDPRC
        .byte 162
TWOPI   .byte 131 ;2*PI.
        .byte 73
        .byte 15
        .byte 219-ADDPRC
        .byte 162
FR4     .byte 127 ;1/4
        .byte 0
        .byte 0
        .byte 0
        .byte 0



SINCON  .byte 5 ;DEGREE-1.
        .byte 132 ; -14.381383816
        .byte 230
        .byte 26
        .byte 45
        .byte 27
        .byte 134 ; 42.07777095
        .byte 40
        .byte 7
        .byte 251
        .byte 248
        .byte 135 ; -76.704133676
        .byte 153
        .byte 104
        .byte 137
        .byte 1
        .byte 135 ; 81.605223690
        .byte 35
        .byte 53
        .byte 223
        .byte 225
        .byte 134 ; -41.34170209
        .byte 165
        .byte 93
        .byte 231
        .byte 40
        .byte 131 ; 6.2831853070
        .byte 73
        .byte 15
        .byte 218
        .byte 162
; C64: the ten bytes of Microsoft's hidden message, which stood here, are not in the ROMs (ADR-1012), so ATN stands 31
; bytes after SINCON, as published.
; PAGE
; SUBTTL	ARCTANGENT FUNCTION.
	;USE IDENTITIES TO GET ARG BETWEEN 0 AND 1 AND THEN USE AN
	;APPROXIMATION POLYNOMIAL TO COMPUTE ARCTAN(X).
ATN     lda FACSGN ;WHAT IS SIGN?
        pha ;(MEANWHILE SAVE FOR LATER.)
        bpl ATN1
        jsr NEGOP ;IF NEGATIVE, NEGATE FAC.
				;USE ARCTAN(X)=-ARCTAN(-X) .
ATN1    lda FACEXP
        pha ;SAVE THIS TOO FOR LATER.
        #CMPI 129 ;SEE IF FAC .GE. 1.0 .
        bcc ATN2 ;IT IS LESS THAN 1.
        #LDWDI FONE ;GET PNTR TO 1.0 .
        jsr FDIV ;COMPUTE RECIPROCAL.
				;USE ARCTAN(X)=PI/2-ARCTAN(1/X) .
ATN2    #LDWDI ATNCON ;PNTR TO ARCTAN CONSTANTS.
        jsr POLYX
        pla
        #CMPI 129 ;WAS ORIGINAL ARGUMENT .LT. 1 ?
        bcc ATN3 ;YES.
        #LDWDI PI2
        jsr FSUB ;SUBTRACT ARCTAGN FROM PI/2.
ATN3    pla ;WAS ORIGINAL ARGUMENT POSITIVE?
        bpl ATN4 ;YES.
        jmp NEGOP ;IF NEGATIVE, NEGATE RESULT.
ATN4    rts ;ALL DONE.




ATNCON  .byte 11 ;DEGREE-1.
        .byte 118 ; -.0006847939119
        .byte 179
        .byte 131
        .byte 189
        .byte 211
        .byte 121 ; .004850942156
        .byte 30
        .byte 244
        .byte 166
        .byte 245
        .byte 123 ; -.01611170184
        .byte 131
        .byte 252
        .byte 176
        .byte 16
        .byte 124 ; .03420963805
        .byte 12
        .byte 31
        .byte 103
        .byte 202
        .byte 124 ; -.05427913276
        .byte 222
        .byte 83
        .byte 203
        .byte 193
        .byte 125 ; .07245719654
        .byte 20
        .byte 100
        .byte 112
        .byte 76
        .byte 125 ; -.08980239538
        .byte 183
        .byte 234
        .byte 81
        .byte 122
        .byte 125 ; .1109324134
        .byte 99
        .byte 48
        .byte 136
        .byte 126
        .byte 126 ; -.1428398077
        .byte 146
        .byte 68
        .byte 153
        .byte 58
        .byte 126 ; .1999991205
        .byte 76
        .byte 204
        .byte 145
        .byte 199
        .byte 127 ; -.3333333157
        .byte 170
        .byte 170
        .byte 170
        .byte 19
        .byte 129 ; 1.0
        .byte 0
        .byte 0
        .byte 0
        .byte 0
