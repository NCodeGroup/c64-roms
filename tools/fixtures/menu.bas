10 rem c64 roms sample disk: the menu
20 print "{clr}{wht}{down}  sample disk":print
30 print "  1 sample":print "  2 sample basic"
40 get k$:if k$<>"1" and k$<>"2" then 40
50 n$="sample":if k$="2" then n$="sample basic"
60 print "load";chr$(34);n$;chr$(34);",8"
70 end
