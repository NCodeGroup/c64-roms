10 rem c64 roms sample disk: basic v2 at work
20 poke 53280,0:poke 53281,6:print "{clr}{wht}{down}  sample basic":print
30 dim n(8),w$(3):def fn sq(x)=x*x
40 for i=1 to 8:read n(i):next:for i=1 to 3:read w$(i):next
50 data 3,1,4,1,5,9,2,6,"one","two","three"
60 t=0:for i=1 to 8:t=t+fn sq(n(i)):next:print "sum of squares";t
70 for i=1 to 3:print left$(w$(i),2);mid$(w$(i),2,1);right$(w$(i),1):next
80 a=int(rnd(1)*10):on a/5+1 goto 90,100
90 print "low";a;len(w$(1)):goto 110
100 print "high";a
110 gosub 200:if peek(197)=64 and not (a>9) or a<0 then print "no key"
120 x=sqr(16)+abs(-2)+sgn(-5)+val("12")+asc("a")+exp(0)+log(1)
130 y=sin(0)+cos(0)+tan(0)+atn(1):print x;y;str$(x);chr$(65)
140 print tab(20);"tab";spc(2);"spc";pos(0);fre(0)
150 get k$:if k$="" then wait 198,1:get k$
160 restore:read z:print z:end
200 print "in the subroutine":return
