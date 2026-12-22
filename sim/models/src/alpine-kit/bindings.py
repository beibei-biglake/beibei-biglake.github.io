"""Rigid binding parts. Bind to the boot, whose transform is solved in
the rolled deck frame, so that a loaded ski can roll independently."""
from tailor import *

carbon=('101927',TRIM)
cobalt=('344C63',TRIM)
gunmetal=('687F91',METAL)
steel=('B8CDDA',METAL)
rubber=('101A27',RUBBER)

def mount(s,tag,origin,yaw=0):
    l=rot(yaw)@X
    f=rot(yaw)@Z
    axes=(l,UP,f)
    def point(u,h,v):
        return origin+l*u+UP*h+f*v
    def pad(u,h,v,w,t,d,mat,lean=0):
        a=axes
        if lean:
            transform=M.Rotation(lean,3,l)
            a=(l,transform@UP,transform@f)
        s.pad(point(u,h,v),(w,t,d),mat,tag,a,bevel=.006,n=12,e=.383)
    def bolt(u,h,v,k):
        p=point(u,h,v)
        a=(UP,l*k,-f*k)
        for d,r,w,c in [(.003,.015,.009,carbon),(.009,.0106,.007,steel),(.013,.0051,.003,gunmetal)]:
            q=p+l*(k*d)
            s.loft([(q-a[1]*w*.5,r,r),(q+a[1]*w*.5,r,r)],c,tag,8,a)
    return axes,point,pad,bolt

def snowboard(s,sign,tag):
    origin=V((0,0,sign*.297))
    axes,point,pad,bolt=mount(s,tag,origin,pi*.5-radians(12 if sign>0 else -8))
    l,u,f=axes
    # Adjustable heel cup on an inset disk and a separate EVA footbed.
    s.loft([(point(0,.026,0),.069,.069),(point(0,.038,0),.071,.071)],
            carbon,tag,20,axes)
    pad(0,.041,-.011,.165,.018,.273,cobalt)
    pad(0,.054,-.001,.148,.022,.302,rubber)
    pad(0,.049,.133,.136,.018,.037,carbon)
    pad(0,.052,.15,.112,.013,.009,s.bright)
    for k in (-1,1):
        edge=[point(k*x,y,z) for x,y,z in [(.06,.052,.13),(.076,.054,.083),
            (.08,.059,.011),(.082,.074,-.064),(.079,.107,-.127),(.051,.119,-.153),
            (.025,.121,-.163),(0,.121,-.166)]]
        s.cord(edge,.0132,carbon,tag,9)
        s.cord([q-UP*.008+l*(k*.005) for q in edge],.0044,gunmetal,tag,6)
        pad(.078*k,.084,-.054,.022,.066,.132,carbon,-.29)
        pad(.078*k,.081,.092,.021,.06,.042,carbon,.25)
        bolt(k*.085,.087,-.094,k)
        bolt(k*.081,.083,.097,k)

    # Slotted highback. Side flanges curve around the cuff, a floating
    # padded spine carries a separate forward-lean adjuster.
    def curve(t,a):
        h=.108+.184*t-.034*t*abs(a)**3
        pos=-.159+.031*t+(.066+.012*t)*a*a
        return point((.089-.011*t)*sin(a*1.11),h,pos)
    for k in (-1,1):
        path=[curve(j/9,k) for j in range(10)]
        s.cord(path,lambda i:.0136-.005*i/9,cobalt,tag,7)
        for lo,hi in [(0,.194),(.382,.572),(.861,1.)]:
            strip=[[curve(t,k*i*.125) for i in range(9)] for t in (lo,(lo+hi)*.5,hi)]
            s.panel(strip,lambda i,j,p:s.bright if i==2 and hi==1 else carbon,
                tag,loop=False,caps=False,flip=k<0)
            s.cord(strip[-1],.006 if hi==1 else .0046,s.bright if hi==1 else cobalt,tag,7)
        for wing in [(0,.168),(.74,.98)]:
            strip=[[curve(t*.1,k*a) for a in (wing[0],sum(wing)*.5,wing[1])] for t in range(11)]
            s.panel(strip,carbon,tag,loop=False,caps=False,flip=k<0)
        s.cord([curve(t*.1,k*.785) for t in range(11)],.0059,carbon,tag,6)
    pad(0,.174,-.162,.043,.079,.021,rubber,.168)
    pad(0,.186,-.175,.031,.036,.012,gunmetal,.168)
    pad(0,.202,-.181,.033,.016,.011,s.bright,.168)
    pad(0,.272,-.139,.052,.009,.008,s.tape,.102)

def skis(s,sign,tag):
    axes,point,pad,bolt=mount(s,tag,V((sign*.154,0,0)))
    l,u,f=axes
    # Two-piece rail with a low centre section and sliding toe and heel
    # pieces. Lift the heel brake wires above the steel edge when clipped in.
    pad(0,.034,0,.088,.017,.435,carbon)
    for k in (-1,1):
        pad(k*.039,.041,0,.013,.008,.441,gunmetal)
        pad(k*.043,.042,-.043,.009,.009,.072,s.bright)
    pad(0,.051,-.128,.117,.027,.166,cobalt)
    pad(0,.052,.132,.111,.026,.161,cobalt)
    pad(0,.046,-.219,.083,.023,.073,carbon)
    pad(0,.07,.192,.094,.037,.068,rubber)
    pad(0,.092,.196,.078,.03,.041,steel,.374)
    pad(0,.107,.19,.062,.02,.042,cobalt,.357)
    pad(0,.117,.192,.041,.011,.023,s.bright,.357)
    pad(0,.088,-.186,.091,.061,.066,cobalt)
    pad(0,.123,-.193,.06,.051,.067,carbon,-.421)
    pad(0,.152,-.206,.05,.031,.055,gunmetal,-.421)
    pad(0,.168,-.217,.039,.021,.04,carbon,-.421)
    pad(0,.179,-.221,.031,.011,.032,s.bright,-.421)
    pad(0,.1,-.228,.064,.018,.03,steel)
    for k in (-1,1):
        p=[point(k*x,y,z) for x,y,z in [(.025,.094,.186),(.046,.096,.169),
            (.058,.099,.158),(.062,.099,.141),(.064,.093,.131)]]
        s.cord(p,.014,gunmetal,tag,8)
        s.cord([q+UP*.011 for q in p],.0045,s.bright,tag,7)
        pad(k*.044,.103,-.188,.026,.044,.065,gunmetal,.247)
        bolt(k*.05,.109,-.194,k)
        stop=[point(k*x,y,z) for x,y,z in [(.03,.058,-.066),(.059,.059,-.067),
            (.063,.067,-.09),(.063,.085,-.151),(.063,.092,-.169)]]
        s.cord(stop,.004,steel,tag,7)
        pad(k*.063,.089,-.16,.012,.017,.053,rubber,.27)
        pad(k*.062,.094,-.177,.014,.013,.017,s.bright,.27)

def bindings(s):
    for sign,tag in [(1,'foot_L'),(-1,'foot_R')]:
        (skis if s.ski else snowboard)(s,sign,tag)
