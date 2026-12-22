"""Technical shells, articulated sleeves and folded ski trousers."""
from tailor import *

def sample(stations,h):
    for (lo,*a),(hi,*b) in zip(stations,stations[1:]):
        if h<=hi:
            t=sat((h-lo)/(hi-lo))
            return [x+(y-x)*t for x,y in zip(a,b)]
    return stations[-1][1:]

def torso(i,j,p):
    h=p.y
    chain=['hips','spine_01','spine_02','spine_03','chest']
    f=3.999*sat((h-.868)/.357)
    k=int(f)
    return blend(chain[k],chain[k+1],f-k)

class Cut:
    def __init__(self,s):
        self.k=s
        self.base=s.P['hips']
        self.top=s.P['neck_01']
        self.F=s.front
        self.L=s.left
        self.sections=[
            (.783,.196,.145),(.798,.221,.153),(.823,.229,.156),
            (.841,.226,.154),(.854,.23,.157),(.891,.231,.163),
            (.945,.219,.166),(.991,.217,.157),(1.034,.215,.155),
            (1.09,.222,.157),(1.165,.236,.163),(1.211,.246,.158),
            (1.261,.243,.154),(1.297,.228,.142),(1.327,.199,.13),
            (1.352,.167,.124),(1.381,.144,.118),
        ]

    def point(self,h,a,padding=0):
        # The shell falls freely to a longer hem at the back.
        hem=1-eased((h-.833)/.097)
        c=self.base.lerp(self.top,sat((h-.841)/.525))
        c.y=h
        dx,dz=sample(self.sections,h)
        u,v=oval(a,dx,dz,.882)
        above=sin(a)
        side=cos(a)
        fold=.0041*sin(7*a+h*3.3)+.0023*cos(13*a-h*8.1)
        for n,level in enumerate([.853,.902,.967,1.014,1.099,1.228]):
            width=.027-.003*(n%3)
            z=h-level-.046*sin(a+n*2.14)-.011*sin(4*a+n)-.017*side
            depth=.015 if n<4 else .008
            fold+=depth*(.55+.39*sin(3*a+n*1.86))*(exp(-((z/width)**2))-1.414*exp(-(((z+.014)/.011)**2)))
        d=fold+padding+.014*(1-eased((h-.85)/.127))
        c-=self.F*(.031*max(0,-above)*(1-eased((h-.9)/.112)))
        c+=self.L*(u+d*side)+self.F*(v+d*above)
        c.y+=(.022*above-.008+.004*cos(5*a))*hem
        c.y+=(.0114*side+.013*cos(a*2))*exp(-((h-1.225)*10)**2)
        c.y-=.009*sin(a*2.7)*sin(a)*sin(h*12)**2
        return c

    def angle(self,h,u):
        return acos(power(max(-1,min(1,u/sample(self.sections,h)[0])),1/.882))

    def front(self,h,u,padding=.003):
        return self.point(h,self.angle(h,u),padding)

def jacket(s):
    cut=Cut(s)
    n=48
    l,f=s.left,s.front
    heights=sorted(set([.783,.788,.798,.805,.811,.817,.826,.831,1.196,1.211,1.221,1.228,1.306,1.327,1.354,1.381]+[round(.834+j*.009,4) for j in range(53)]))
    rows=[[cut.point(h,j*tau/n) for j in range(n)] for h in heights]
    def paint(i,j,p):
        h=heights[i]
        a=j*tau/n
        if h<=.798:return s.navy
        if h<=.805:return s.bright
        if h<=.817:return s.deep
        if h>1.228:
            return s.ice if s.ski else s.deep
        if h>=1.221:return s.tape
        if h>=1.211:return s.bright
        if abs(cos(a))>.934 and h<1.17:return s.deep
        return s.shell
    s.panel(rows,paint,torso)
    # Recessed centre zip, double placket and a sliding pull.
    path=[cut.front(h,0,.004) for h in heights]
    s.tape_on(path,l,.025,s.navy,torso,f)
    s.tape_on([p+f*.0017 for p in path],l,.004,('879299',METAL),torso,f)
    for sign in (-1,1):
        s.cord([cut.front(h,.014*sign,.0047) for h in heights[::2]],.00236,s.deep,torso,5)
    for h in (1.097,1.313):
        p=cut.front(h,0,.01)
        s.pad(p,(.016,.026,.009),s.black,torso,(l,UP,f))
        s.cord([p+f*.005,p+f*.011-UP*.027],.0045,s.metal,torso,5)
        s.pad(p+f*.012-UP*.036,(.012,.027,.01),s.bright,torso,(l,UP,f))
    # Waterproof diagonal pockets. Sample their seams on the same fold field.
    for sign in (-1,1):
        pts=[cut.front(.886+i*.0094,sign*(.159-.00382*i),.0057) for i in range(17)]
        s.tape_on(pts,l,.021,s.deep,torso,f)
        s.cord([p+f*.0018 for p in pts],.0043,s.navy,torso,6)
        p=pts[-1]+f*.008
        s.cord([p,p-UP*.036+l*(.005*sign)],.0044,s.bright,torso,6)
        s.pad(p,(.011,.017,.009),s.metal,torso,(l,UP,f))
    zipper=[cut.front(1.088+i*.009,.077-.00053*i,.0061) for i in range(13)]
    s.tape_on(zipper,l,.018,s.deep,torso,f)
    s.cord(zipper,.0038,s.black,torso)
    s.pad(zipper[-1]+f*.008,(.012,.019,.009),s.bright,torso,(l,UP,f))
    # Windproof neck gaiter and a gathered high collar.
    neck=s.P['neck_01']
    s.loft([(neck+UP*y,r,r*.84) for y,r in [(-.062,.129),(-.015,.127),(.03,.113),(.096,.099),(.126,.092)]],
        ('182435',KNIT),lambda i,j,p:blend('neck_01','neck_02',i/4),28)
    collar=[(neck+UP*y+f*.007,r,d) for y,r,d in [(-.063,.157,.134),(-.024,.168,.15),(.005,.163,.147),(.032,.154,.14),(.045,.147,.136),(.049,.137,.123)]]
    def high(p,i,a,u,v):
        return p+UP*(i*.2*(.023*sin(a)+.004*sin(a*5))-.008*cos(a))
    s.loft(collar,lambda i,j,p: s.navy if i>3 else s.deep if i==3 else s.shell,blend('chest','neck_01',.42),36,(l,UP,f),.841,high)
    for sign in (-1,1):
        tie=[cut.front(1.306-i*.012,sign*(.063-.0025*i),.018) for i in range(8)]
        s.cord(tie,.0046,s.strap,torso)
        s.cord(tie[-2:],.0064,s.metal,torso)
        s.ball(tie[2],(.01,.012,.01),s.navy,torso,8,4)
    previous=s.part
    s.part=9
    hood(s,cut)
    s.part=previous

def hood(s,cut):
    # A doubled-over empty hood. A deep fold and a raised binding follow the
    # opening, with the loose centre swinging independently of the shoulders.
    l,f=s.left,s.front
    neck=s.P['neck_01']
    rows=[]
    def line(a):
        c=neck-l*.005+l*.167*sin(a)-f*(.245*cos(a)+.101)
        c.y-=.047+.029*cos(a)+.011*cos(3*a+.617)
        n=l*sin(a)-f*cos(a)
        return c,n
    count=47
    for i in range(count):
        a=(i*2/(count-1)-1)*2.25
        c,n=line(a)
        w=1-.577*eased((abs(a)-.73)/1.48)
        row=[]
        for j in range(24):
            t=j*tau/24
            u,v=oval(t,.109,.088,.817)
            v+=.009*sin(a*6.37+1.44*sin(t))+.006*sin(t*4+a*5)
            ridge=a+.151*sin(1.3*t)-.201*cos(t*2+.705)
            v+=.011*cos(11*a+2*t)+.009*sin(15*a-3*t)-.016*exp(-((ridge-.73)*14)**2)
            v+=.008*sin(8*t-2*a)*exp(-((a+.38)*2)**2)
            u+=.006*sin(a*4+2*t)+.004*sin(t*4-5*a)
            q=c+UP*(u*w)+n*(v*w)
            row.append(q)
        rows.append(row)
    def weights(i,j,p):
        return blend('chest','hood_tip',.85*(1-abs(i*2/(count-1)-1)**2))
    def color(i,j,p):
        if j in (0,1,2,22,23):return s.navy
        if j in (3,21):return s.tape
        return s.bright if j<13 else s.deep
    s.panel(rows,color,weights)
    for k in (2,4,9):
        path=[row[k]+(row[k]-row[(k+12)%24])*.013 for row in rows]
        s.cord(path,.00381 if k!=4 else .00231,s.navy if k==2 else s.deep,weights,5)

    # Pressed seam down the centre and a pair of drawcord eyelets.
    for i in (16,23,30):
        row=rows[i]
        w=weights(i,0,row[0])
        line=[row[j]+(row[j]-row[j+12])*.008 for j in range(3,11)]
        s.cord(line,.00192,s.deep if i==23 else s.bright,w,5)
        if i!=23:
            p=line[1]
            s.ball(p,(.0075,.009,.0075),s.navy,w,10,6)
            s.cord([p,p-f*.007-UP*.018,p-UP*.029],.00254,s.tape,w,5)

def limb(s,joints,keys,profile,across,paint,arm,side):
    a,k,b=joints
    A,K,B=keys
    n=20 if arm else 24
    def centre(t):
        # Rounded shoulder / elbow / wrist (or hip / knee / ankle).
        gap=.252 if arm else .209
        if t<=1-gap:return a+(k-a)*t
        if t>=1+gap:return k+(b-k)*(t-1)
        u=(t-1+gap)/(2*gap)
        return k.lerp(a,gap).lerp(k,u).lerp(k.lerp(k.lerp(b,gap),u),u)

    def point(t,a):
        c=centre(t)
        u,v,w=frame(centre(t+.013)-centre(t-.013),across)
        r,d=sample(profile,t)
        x,z=oval(a,r,d,.907)
        scale=.74 if arm else 1.
        folds=(.004*sin(a*3+side*3*t)+.0029*sin(a*6-1.37*t))*(.31+.69*sin(1.58*t)**2)
        # Offset crease lines around the joint. Lead with the fold shadow
        # and round out the raised part as the cloth turns over.
        for i,y in enumerate([.43,.71,.832,1.072,1.248,1.604,1.784]):
            hh=t-y-.095*sin(a+side*.7+i+.031*t)-.024*cos(3*a+i*2.14)
            mask=.47+.53*cos(a*2+i*2.617+side)
            width=.042 if i in (1,2,4,5) else .062
            folds+=(.016+.003*sin(i*2.8))*mask*(.768*exp(-((hh/width)**2))-exp(-(((hh-.059)/.039)**2)))
        if t>1.86:folds*=1-eased((t-1.86)*14)
        p=c+u*(x+cos(a)*folds*scale)+w*(z+sin(a)*folds*scale)
        return p

    times=sorted(set([t for t,r,d in profile]+[j/25 for j in range(1,48)]))
    def weights(i,j,p):
        t=times[i]
        if t<.296:return blend(A,K,eased((t+.22)/.516) if arm else eased((t+.188)/.521))
        if t<.817:return K
        if t<1.204:
            f=eased((t-.817)/.387)
            anchor=('elbow_pad' if arm else 'knee_pad')+('_L' if side>0 else '_R')
            return {K:1-f,B:.746*f,anchor:.254*f}
        return B
    rows=[[point(t,j*tau/n) for j in range(n)] for t in times]
    def shade(i,j,p):return paint(times[i],j*tau/n)
    s.panel(rows,shade,weights)
    def seam(k,low,high,r,material):
        points=[];refs=[]
        for i,row in enumerate(rows):
            if low<=times[i]<=high:
                p=row[k]
                points.append(p+(p-row[(k+n//2)%n]).normalized()*(.32*r))
                refs.append(i)
        if len(points)>1:s.cord(points,r,material,lambda i,j,p:weights(refs[i],j,p),5)
    return point,seam

def trousers(s):
    hip=s.P['hips']
    l,f=s.left,s.front
    c=hip-f*.016
    s.loft([(c+UP*h,w,d) for h,w,d in [(-.127,.124,.094),(-.101,.174,.135),(-.062,.202,.147),
            (-.013,.205,.155),(.04,.187,.126),(.09,.154,.101)]],('203049',TEXTILE),'hips',32,(l,UP,f),.842)
    for side,key in [(1,'_L'),(-1,'_R')]:
        leg=['thigh'+key,'shin'+key,'foot'+key]
        hip,knee,ankle=[s.P[t] for t in leg]
        toe=Z if s.ski else X
        profile=[
           (-.141,.061,.064),(-.081,.105,.108),(.034,.116,.129),(.228,.121,.129),
           (.422,.121,.117),(.568,.114,.114),(.831,.102,.111),(.967,.105,.116),
           (1.029,.104,.113),(1.176,.094,.098),(1.39,.1,.11),(1.545,.096,.105),
           (1.762,.102,.106),(1.793,.099,.101),(1.87,.098,.097),(1.91,.101,.098),
           (1.952,.102,.101),(1.979,.097,.1),(2.001,.087,.092),
        ]
        if s.ski:
            profile=[q for q in profile if q[0]<1.61]+[
                (1.61,.099,.103),(1.689,.106,.107),(1.711,.104,.105),
                (1.73,.101,.098),(1.745,.086,.085),(1.76,.071,.076),
                (1.81,.064,.064),(1.92,.053,.055),(1.99,.046,.048)]
        def col(t,a):
            if s.ski and t>1.705:return s.deep if t<1.738 else s.navy
            if t>1.952:return ('111D2C',RUBBER)
            if t>=1.91:return s.deep if s.ski else ('334963',TEXTILE)
            if t>=1.755 and cos(a)*side<-.51:return ('132137',RUBBER)
            if t>1.12:return ('22364E',TEXTILE)
            if t>.759 and sin(a)<-.12:return ('2F4660',TEXTILE)
            if t>.686 and sin(a)>.342:return ('142332',TEXTILE)
            return ('293F56',TEXTILE)
        # Work down the leg. Lateral points towards the outside of the left
        # leg in either stance. Use a contrasting, reinforced knee panel.
        axis=X if s.ski else Z
        point,seam=limb(s,(hip,knee,ankle),['hips']+leg[:2],profile,axis,col,False,side)
        seam(0 if side>0 else 12,.167,1.89,.00265,s.navy)
        seam(11 if side>0 else 23,1.13,1.86,.00256,s.strap)
        # Zipped pocket following the actual thigh, raised at the corners.
        a0=0 if side>0 else pi
        outward=axis*side
        sign=side*(1 if s.ski else -1)
        pocket=[]
        for j,t in enumerate([.171,.19,.248,.31,.393,.483,.557,.623,.646]):
            row=[]
            for k in range(11):
                u=k/5-1
                a=a0+.57*u-.192*sign
                q=point(t,a)
                q+=outward*(.009+.013*(1-u*u)*sin(j*pi/8))
                row.append(q)
            pocket.append(row)
        s.panel(pocket,lambda i,j,p: ('162B42',TEXTILE) if i<2 else ('364D61',TEXTILE),
                leg[0],loop=False,caps=False)
        s.cord([pt+outward*.002 for pt in pocket[1]],.0044,s.black,leg[0],6)
        pull=pocket[1][8]+outward*.009
        s.cord([pull,pull-UP*.031],.0043,s.bright,leg[0])
        s.cord([pt+outward*.002 for pt in pocket[-1][1:-1]],.0026,('758B98',STITCH),leg[0],5)

def sleeves(s):
    for side,suffix in [(1,'_L'),(-1,'_R')]:
        names=['upper_arm'+suffix,'forearm'+suffix,'hand'+suffix]
        a,b,c=[s.P[name] for name in names]
        profile=[
          (-.324,.068,.062),(-.206,.094,.094),(-.093,.108,.104),(.012,.11,.106),
          (.195,.106,.105),(.272,.104,.102),(.32,.102,.101),(.427,.099,.095),(.502,.094,.09),
          (.645,.091,.089),(.831,.083,.087),(.99,.083,.089),(1.066,.083,.089),
          (1.206,.077,.081),(1.436,.08,.078),(1.684,.072,.073),
          (1.738,.069,.071),(1.785,.065,.066),(1.834,.065,.064),(1.868,.061,.063),
          (1.909,.054,.052),(1.943,.055,.055),
        ]
        def col(t,q):
            if t<.272:return s.ice if s.ski else s.deep
            if t<.32:return s.bright
            if t<.427:return s.navy if s.ski else s.ice
            if t<1.006:return s.deep if sin(q)<-.56 else s.shell
            if t<1.64:return s.navy if cos(q)>.652 else s.deep
            if t<1.738:return s.navy
            if t<1.785:return s.tape
            if t<1.834:return s.bright
            return ('15263B',KNIT)
        axis=(a-b).cross(b-c).normalized()
        if axis.dot(UP)<0:axis=-axis
        point,seam=limb(s,(a,b,c),['clavicle'+suffix]+names[:2],profile,axis,col,True,side)
        seam(2,.087,1.71,.00241,s.deep)
        seam(12,.272,1.79,.00232,s.strap)
        # A thermal glove, its thumb and four grouped fingers wrap around
        # the local hand axis. The wrist and fingers have separate weights.
        d=(c-b).normalized()
        u,d,v=frame(d,UP*side if s.ski else axis)
        hand=names[2]
        axes=(u,d,v)
        s.loft([(c+d*h,r,w) for h,r,w in [(-.071,.051,.046),(-.038,.057,.055),(-.019,.055,.049),(.008,.05,.048),
                 (.036,.057,.055),(.07,.054,.047),(.095,.041,.038),(.106,.028,.023)]],
            lambda i,j,p:s.strap if i==1 else ('25384D',RUBBER) if j<9 else s.black,hand,20,axes,.83)
        for k in range(4):
            q=c+d*(.077+.013*cos(k-1))+u*((k-1.5)*.023)
            s.ball(q,(.015,.04,.034),('172637',RUBBER),'fingers'+suffix,10,6,axes,.75)
        s.ball(c+u*(.045*side if s.ski else -.045)+v*.014+d*.028,(.021,.049,.027),('253946',RUBBER),'thumb'+suffix,12,6,axes,.814)
        s.pad(c-d*.021+v*.052,(.076,.027,.011),s.strap,hand,axes,.004)
        s.pad(c-d*.021+v*.058,(.04,.008,.003),s.tape,hand,axes,.0007,8)
