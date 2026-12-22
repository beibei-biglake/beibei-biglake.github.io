"""Distance mesh for shared crowd animation. All panels, bone weights and
dyes come from the close-up pattern. Run from build.py with --crowd.
"""
from tailor import *

class Crowd(Suit):
    def __init__(self, ski):
        super().__init__(ski)
        self.name=self.name.replace('rider-','npc-')

    # Trim and embroidered seams are subpixel beyond the changeover.
    def cord(self,*args,**kw): pass
    def tape_on(self,*args,**kw): pass

    def panel(self,rows,paint,bone,loop=True,caps=True,flip=False):
        m,n=len(rows),len(rows[0])
        garment=self.part
        shape=None
        if garment==2 and loop and m>=8 and n>=24:
            shape=(4,8)
        elif garment==4 and loop:
            shape=(11,8) if m>30 else (4,9)
        elif garment==5 and loop:
            if m>30:shape=(12,12)
            elif n>=28:shape=(3,8)
        elif garment==9 and m>24:shape=(11,6)
        elif garment==6 and loop:
            if m>30:shape=(10,7)
            elif m==8 and n>=20:shape=(4,6)
        elif garment==7:
            if n==36:shape=(5,10) # face
            elif n==56:shape=(7,14) # helmet
            elif n==64:shape=(4,14) # visor
        elif garment==8:
            if n==32:shape=(5,8)
            elif not loop and n==8:shape=(6,2)
        if not shape:return
        a,b=shape
        I=[round(i*(m-1)/(a-1)) for i in range(a)]
        J=[round(j*(n if loop else n-1)/(b if loop else b-1)) for j in range(b)]
        def remap(field):
            if not callable(field):return field
            return lambda i,j,p:field(I[i],J[j],p)
        super().panel([[rows[i][j] for j in J] for i in I],
                      remap(paint),remap(bone),loop,caps,flip)

def boards(s):
    ski=s.ski
    for side in ([1,-1] if ski else [0]):
        bone=('foot_L' if side>0 else 'foot_R') if ski else 'board_root'
        x=.154*side
        rows=[]
        for t in [-1,-.975,-.89,-.72,0,.72,.89,.975,1]:
            tail=ski and t<0
            begin=.89 if tail else .715
            cap=.977 if tail else .84
            w=(.052+.016*t*t if ski else .136+.025*t*t)*sqrt(1-.968*sat((abs(t)-cap)/(1-cap))**2)
            y=sat((abs(t)-begin)/(1-begin))**2*(.033 if tail else .091)
            z=t*(.865 if ski else .826)+(.024 if ski else 0)
            rows.append([V((x+w*i,y+h,z)) for i,h in [(1,.026),(1,0),(-1,0),(-1,.026)]])
        def tint(i,j,p):
            if j in (1,2):return s.black
            return s.shell if i in (1,2,6,7) else s.navy
        Suit.panel(s,rows,tint,bone)
        # Raised binding platform under each sole.
        for z in ([0] if ski else [.297,-.297]):
            w,d=(.06,.186) if ski else (.155,.077)
            rings=[[V((x+i*w,h,z+j*d)) for i,j in [(1,1),(-1,1),(-1,-1),(1,-1)]]
                   for h in [.023,.102]]
            Suit.panel(s,rings,s.black,bone)

def poles(s):
    if not s.ski:return
    # Straight shafts authored in handle space. During pose sampling
    # the same socket and tip solver as the close-up skier sets the angle.
    for i,side in enumerate([1,-1]):
        s.part=10+i
        centre=V((.47*side,1.14,.435))
        sections=[(-1.111,.008),(-1.05,.009),(-1.044,.036),(-1.032,.009),
                  (-.7,.011),(-.41,.012),(-.109,.012),(-.074,.019),(.094,.019)]
        rings=[[centre+V((r*cos(a*tau/4),y,r*sin(a*tau/4))) for a in range(4)] for y,r in sections]
        Suit.panel(s,rings,lambda i,j,p:s.bright if i==4 else s.metal if i==5 else s.black,'board_root')
