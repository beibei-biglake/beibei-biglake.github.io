"""The moving middle distance, between full riders and chairlift silhouettes.
Cut the real garment patterns before baking. Boundaries of each fabric,
visor and glove keep their original weights and material codes.
"""
from tailor import *

class Guest(Suit):
    def __init__(self,ski):
        super().__init__(ski)
        self.name=self.name.replace('rider-','guest-')

    def cord(self,points,r,paint,bone,n=7,closed=False):
        # The visor rim, binding rails and cuffs change the silhouette.
        # Individual zip teeth and piping are only visible at arm's length.
        if self.part==3 and (callable(r) or r>=.006):
            return super().cord(points,r,paint,bone,5,closed)
        if self.part==7 and closed:
            return super().cord(points[::3],r*1.41,paint,bone,4,closed)
        if self.part==8 and (callable(r) or r>.006):
            return super().cord(points,r,paint,bone,4,closed)

    def pad(self,center,size,paint,bone,axes=None,bevel=.003,n=12,e=.27):
        dims=sorted(size)
        if dims[2]<.041 or (dims[2]<.1 and dims[1]<.018):return
        return super().pad(center,size,paint,bone,axes,bevel,8,e)

    def panel(self,rows,paint,bone,loop=True,caps=True,flip=False):
        m,n=len(rows),len(rows[0])
        part=self.part
        a,b=m,n
        if part==2:
            if loop and n>=20:
                a,b=(7,14) if m>8 else (4,10)
            else:a,b=(5,7) if loop else (9,4)
        elif part==3:
            if m==2 and n==8:return
            a,b=(3,8) if m<=4 else (6,5)
        elif part==4:
            if m>40:a,b=32,15
            elif not loop:a,b=6,7
            else:a,b=5,14
        elif part==5:
            if m==68 and loop:a,b=35,24
            elif m>35 and loop:a,b=23,15
            elif not loop:a,b=16,2
            else:a,b=5,12
        elif part==6:
            if m>32:a,b=28,13
            elif n>=20:a,b=7,10
            else:a,b=5,7
        elif part==7:
            if n==4 and m>18:a,b=m,4
            elif n==56:a,b=12,26
            elif n==64:a,b=(7,32)
            elif n==36:a,b=7,16
            elif not loop:a,b=(24,4) if m>=40 else (6,9)
            else:a,b=6,8
        elif part==8:
            if n==32:a,b=8,16
            elif m>=18 and not loop:a,b=14,6
            else:a,b=5,8
        a,b=min(a,m),min(b,n)
        # Preserve the two open edges of all tape and straps. Closed
        # rings have no repeated last vertex. Never blend joint indices.
        ii=[round(i*(m-1)/(a-1)) for i in range(a)]
        jj=[round(j*(n if loop else n-1)/(b if loop else b-1)) for j in range(b)]
        def resample(field):
            if not callable(field):return field
            return lambda i,j,p:field(ii[i],jj[j],p)
        return super().panel([[rows[i][j] for j in jj] for i in ii],
                             resample(paint),resample(bone),loop,caps,flip)


def boards(s):
    # Rounded, upturned shovel, thinner sidecut and a steel running edge.
    # Keep the footprint and boot pivots of the separate high detail decks.
    ski=s.ski
    for side in ([1,-1] if ski else [0]):
        bone=('foot_L' if side>0 else 'foot_R') if ski else 'board_root'
        x=.154*side
        rows=[]
        samples=[0,.24,.43,.61,.715,.79,.84,.89,.92,.95,.97,.986,.996,1]
        for t in [-q for q in samples[:0:-1]]+samples:
            tail=ski and t<0
            begin=.89 if tail else .715
            cap=.977 if tail else .84
            w=(.052+.016*t*t if ski else .136+.025*t*t)*sqrt(1-.992*sat((abs(t)-cap)/(1-cap))**2)
            y=sat((abs(t)-begin)/(1-begin))**2*(.033 if tail else .092)
            z=t*(.865 if ski else .826)+(.024 if ski else 0)
            cross=[(1,.021),(1,.006),(.94,0),(-.94,0),(-1,.006),(-1,.021),(-.91,.026),(.91,.026)]
            rows.append([V((x+w*i,y+h,z)) for i,h in cross])
        def tint(i,j,p):
            if j in (2,3):return s.black
            if j in (1,4):return s.metal
            end=min(i,len(rows)-i-1)
            if end==6 or i==11:return s.bright
            if end<6:return s.shell
            return s.navy
        s.panel(rows,tint,bone)


def headwear(s):
    # Optional silhouettes for the second distance band. Keep the original
    # helmet and the lens under the knit. Codes 10/11 are reserved for poles.
    head=s.P['head']
    def at(x,y,z):return head+V((x,y,z))
    s.part=12
    brim=[(.135,.148),(.144,.158),(.177,.156),(.187,.147),
          (.207,.137),(.22,.125),(.236,.104),(.256,.071),(.267,.014)]
    rings=[[at(r*cos(a*tau/16),h,1.093*r*sin(a*tau/16)-.012)
            for a in range(16)] for h,r in brim]
    Suit.panel(s,rings,lambda i,j,p:(
        s.navy if i<3 else s.tape if i==4 else s.shell),'head')
    s.ball(at(0,.296,-.025),(.055,.051,.054),s.bright,'head',10,5)
    s.part=13
    Suit.pad(s,at(0,.253,.023),(.058,.038,.056),s.black,'head',n=6)
    Suit.pad(s,at(0,.296,.029),(.085,.061,.044),s.black,'head',n=8)
    s.ball(at(.018,.3,.05),(.016,.016,.009),('364D62',HELMET),'head',8,4)
