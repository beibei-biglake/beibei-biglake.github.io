from pathlib import Path
base=(Path(__file__).resolve().parent.parent/'winter.py').read_text(encoding='utf-8-sig')
exec(base[:base.index('def tree(')])
root=Path(__file__).resolve().parent
exec(base[base.index('bpy.ops.wm.read_factory_settings'):base.index('for index,(name')])
R='ed182d';K='101d2b';Y='ffbb13';L='c9d8de';glass='214765'
def tree():
    rand=random.Random(277+index).uniform
    fork=index==1
    oak=index==2
    bark='665046' if oak else 'e8e2d8'
    tw='604c41' if oak else '79695f'
    def trunk(z):return V((.23*sin(z*.52),.16*(cos(z*.64)-1),z))
    def limb(p,q,a,b,c,n=4):rod(p,q,a,c,n,b)
    top=5 if fork else 11
    for j in range(top):
        limb(trunk(j),trunk(j+1),.235-.012*j,.227-.012*j,bark,7)
        for h in range(3):
            t=rand(0,tau)
            p=trunk(j).lerp(trunk(j+1),rand(.1,.91))
            a=.239-.012*j
            limb(p+V((a*cos(t),a*sin(t),0)),p+V((a*cos(t+.78),a*sin(t+.78),.026)),.035,.015,'4d413e',3)
    for s in ([-1,1] if fork else [1]):
        def main(z):
            if not fork and z<=11:return trunk(z)
            return trunk(top)+V((s*(z-top)*(.18 if fork else .11),.29*sin(z-top),z-top))
        for j in range(top,15):
            limb(main(j),main(j+1),.14-(j-top)*.012,max(.021,.13-(j-top)*.014),bark if j<9 else tw)
        for j in range(8 if fork else 16):
            z=(5.1 if fork else 3.8)+j*(1 if fork else .63)
            t=2.4*j+s*1.44+rand(-.3,.3)
            if fork and cos(t)*s<0:t=pi-t
            p=main(z)
            length=(5.3 if oak else 4.15)*rand(.65,1.14)*(1-.052*(z-4))
            def step(t,d,h):return V((cos(t)*d,sin(t)*d,h))
            a=p+step(t,length*.47,rand(.56,1.45))
            b=a+step(t+rand(-.48,.48),length*.37,rand(.6,1.33))
            c=b+step(t,length*.19,rand(.48,1.49))
            limb(p,a,.102,.071,bark if z<9 else tw)
            limb(a,b,.074,.043,tw)
            limb(b,c,.046,.013,tw,3)
            if j%2==0:limb(p+V((0,0,.09)),a+V((0,0,.059)),.05,.022,W,3)
            for k in (-1,1):
                q=a if k<0 else b
                e=q+step(t+k*.88,length*.4,rand(.66,1.38))
                limb(q,e,.047,.018,tw,3)
                for sign in (-1,1):
                    limb(e,e+step(t+k*.88+sign*.52,rand(.26,.84),rand(.29,.86)),.022,.008,tw,3)
                limb(b.lerp(c,.6),c+step(t+k*1.1,.53,.38),.021,.009,tw,3)
def rounded(z,h,w,d,c,offset=0):
    k=len(v)
    loft([(0,offset,z,w/2,d/2),(0,offset,z+h,w/2,d/2)],c,20)
    for p in v[k:]:
        p.x=copysign((abs(p.x)/(w/2))**.46*w/2,p.x)
        p.y=copysign((abs(p.y+offset)/(d/2))**.46*d/2,p.y+offset)-offset
def cabin():
    for args in [(0,.12,1.94,1.62,K),(.12,.12,2.09,1.82,R),(.24,.41,2.17,1.88,R),(.65,.055,2.18,1.89,L),(.705,.12,2.18,1.89,K),(.825,.65,2.18,1.89,glass),(1.475,.22,2.18,1.89,'39617d'),(1.695,.12,2.17,1.88,K),(1.815,.18,2.21,1.93,R),(1.995,.08,2.09,1.83,S)]:rounded(*args)
    for s in (-1,1):
        for x in (0,-.59,.59):
            box(x,.933*s,1.26,.048,.058,1.12,K)
            box(x,.933*s,.41,.021,.034,.53,'9c1422')
        for y in (-.48,0,.48):box(1.074*s,y,1.26,.048,.05,1.11,K)
        box(.73*s,.884,.438,.22,.057,.094,W)
        box(.73*s,.886,.435,.14,.064,.056,Y)
        box(.77*s,0,2.094,.125,1.36,.108,G)
        rod((.76*s,0,2.14),(0,0,2.32),.086,S,8)
    for a,b in [((0,0,2.3),(-.25,0,2.58)),((-.25,0,2.58),(-.21,0,2.79)),((-.21,0,2.79),(0,0,2.88))]:rod(a,b,.092,L,10)
    box(0,0,2.885,.19,.62,.14,G)
    for y in (-.23,.23):rod((0,y-.052,2.9),(0,y+.052,2.9),.1,K,12)
def station():
    box(0,0,.12,13.6,12,.24,G)
    box(0,0,.254,13.58,11.98,.04,L)
    for s in (-1,1):
        for y in (-4,-.5,3.2):
            box(5.72*s,y,2.41,.61,.64,4.3,S)
            box(5.72*s,y,.94,.79,.8,1.37,R)
            rod((5.72*s,y,3.24),(4.37*s,y,4.56),.173,G,4)
        box(s*5.79,-2.41,1.84,1.84,5.25,3.2,K)
        box(s*5.79,-2.41,.841,1.88,5.32,1.16,R)
        for j in range(4):box(s*6.728,-4.32+j*1.27,2.39,.08,1.19,1.71,glass)
        box(s*5.79,.25,2.45,1.68,.1,1.68,glass)
        for j in range(3):
            x=(2.54+j*1.158)*s
            box(x,3.5,.91,.256,1.12,1.27,G)
            box(x,3.5,1.5,.292,1.16,.183,R)
            box(x,4.096,1.5,.183,.063,.123,T)
            rod((x,3.53,1.13),(x+.81*s,3.53,1.13),.053,L)
            for y in (4.35,5.76):rod((x,y,.27),(x,y,1.38),.043,S)
            for z in (.73,1.33):rod((x,4.35,z),(x,5.76,z),.042,R)
        box(3.55*s,-1,4.11,.82,9.6,.62,G)
        for j in range(8):rod((s*3.36,j*1.14-5,3.88),(s*3.74,j*1.14-5,3.88),.258,K,8)
    rounded(4.33,.27,13.7,11,G,-.36)
    rounded(4.6,1.03,14,11.23,R,-.36)
    rounded(5.63,.17,14,11.23,L,-.36)
    for j in range(6):
        t=j/6
        rounded(5.8+t*.4,.4/6,13.94*sqrt(1-t*t),11.18-.65*t,W,-.36)
    box(0,5.27,5.08,4.2,.08,.58,K)
    for i in (-1,0,1):
        for s in (-1,1):rod((i*.92+s*.29,5.33,4.97),(i*.92,5.33,5.27),.054,W)
def gun():
    for z,h,r,c in [(0,.15,.71,G),(.15,1.24,.54,O),(.36,.066,.55,K),(1.13,.066,.55,K),(1.39,.41,.264,S),(1.8,.19,.45,G)]:
        rod((0,0,z),(0,0,z+h),r,c,12)
    for s in (-1,1):
        rod((0,0,1.9),(.782*s,0,2.22),.119,G)
        rod((.782*s,0,2.22),(.782*s,0,2.78),.114,S)
        rod((.61*s,0,2.73),(.904*s,0,2.73),.187,D,10)
    def p(t,x=0,z=0):return (x,t*.936-z*.352,2.71+t*.352+z*.936)
    for t,u,r,q,c in [(-.98,-.87,.61,.66,K),(-.87,-.61,.68,.68,Y),(-.61,-.53,.69,.69,S),(-.53,.45,.69,.631,Y),(.45,.62,.65,.65,K),(.62,.72,.71,.71,L),(.72,.78,.674,.674,R),(.78,.81,.59,.59,D),(.81,.822,.46,.46,K)]:
        rod(p(t),p(u),r,c,20,q)
    for j in range(20):
        x=.628*cos(j*pi/10);z=.628*sin(j*pi/10)
        rod(p(.773,x,z),p(.892,x,z),.041,L,5,.028)
    for j in range(8):rod(p(-.99),p(-.99,.56*cos(j*pi/4),.56*sin(j*pi/4)),.026,S,4)
    box(0,-1.01,2.36,.34,.15,.31,Y)
def groomer():
    box(0,0,.78,2.58,4.73,.61,G)
    for s in (-1,1):
        x=1.42*s
        box(x,0,.53,1,4.2,.862,K)
        for j in range(5):
            y=(j-2)*.98
            rod((x-.51,y,.53),(x+.51,y,.53),.48,D,10)
            rod((x-.523,y,.53),(x+.523,y,.53),.349,G,10)
            rod((x-.535,y,.53),(x+.535,y,.53),.158,S,6)
        for j in range(16):
            for z in (.057,.994):box(x,j*.28-2.1,z,1.105,.105,.114,'374456')
        for j in (-1,1):
            for z in (.29,.53,.77):box(x,2.39*j,z,1.085,.11,.103,G)
        box(x,0,1.118,1.115,4.37,.126,R)
        rod((.68*s,1.96,.946),(1.47*s,3.27,.53),.096,S)
        rod((.58*s,-2,.78),(1.18*s,-3,.34),.115,G)
    rounded(1.08,.39,2.61,4.28,R)
    rounded(1.47,.26,2.4,2.54,R,.806)
    rounded(1.73,.85,2.37,2.52,glass,.806)
    rounded(2.58,.115,2.46,2.59,K,.806)
    rounded(2.695,.12,2.53,2.61,R,.806)
    for s in (-1,1):
        for y in (-.12,1.76):box(1.054*s,y,2.15,.142,.18,.926,K)
        box(s*1.18,.76,2.15,.073,.099,.916,D)
        box(s*.83,2.06,1.58,.438,.126,.15,W)
        box(s*.78,2.047,2.65,.48,.19,.103,W)
        rod((s*.865,.42,2.81),(s*.865,.42,3),.124,O,8)
        rod((s*1.11,1.56,2.48),(s*1.56,1.63,2.49),.049,K)
        box(s*1.55,1.63,2.32,.15,.109,.36,K)
        for j in range(4):box(s*.876,-.85-j*.278,1.54,.595,.126,.158,K)
    box(0,2.064,2.15,.068,.072,.89,D)
    for z,y in [(.27,3.48),(.65,3.342),(1.03,3.42)]:
        box(0,y,z,4.4,.232,.419,S)
    box(0,3.516,.095,4.4,.168,.15,D)
    box(0,3.423,1.24,4.39,.231,.08,R)
    rod((-2.17,-3.2,.409),(2.17,-3.2,.409),.39,G,12)
    box(0,-3.08,.799,4.4,.855,.14,R)
    for i in range(21):box((i-10)*.209,-3.48,.207,.058,.234,.264,D)
def stone():
    rng=random.Random(63)
    k=len(v)
    loft([(0,0,0,1.89,.83),(-.1,0,.44,2.04,.97),(.04,0,1.74,1.81,.845),(-.14,0,2.76,1.54,.751),(-.27,0,3.06,1.14,.635)],G,12,.12)
    for p in v[k:]:
        p.x+=rng.uniform(-.14,.14)
        if p.z:p.z+=rng.uniform(-.095,.095)
    for j in range(len(f)):colors[j]=rng.choice(['525b66','636975','545867','4a5663','414d5b'])
    loft([(-.25,0,2.87,1.37,.72),(-.25,0,3.092,1.256,.685),(-.27,0,3.2,.917,.55)],W,12,.12)
    box(0,.836,1.59,2.49,.255,1.45,'98836a')
    box(0,.97,1.59,2.386,.039,1.337,'313943')
    for s in (-1,1):
        for t in (-1,1):rod((s*1.096,.98,1.59+t*.572),(s*1.096,1.013,1.59+t*.572),.038,'dbb97a',8)
    for i in range(6):
        x=(-1)**i*(1.14+i*.112)
        ball(x,.559,.246,.382,.344,.244,G,6)
        ball(x,.559,.373,.363,.354,.164,W,6)
report=[]
for index,(name,fn,height,limit,kb) in enumerate([('birch-1',tree,15.5,2200,160),('birch-2',tree,17.5,2200,160),('deciduous-1',tree,14.5,2200,160),('lift-cabin-red',cabin,3,2400,200),('lift-station',station,6.2,3500,280),('prop-snowgun',gun,3.6,1800,140),('prop-groomer',groomer,3,3200,250),('landmark-qingyun-stone',stone,3.2,1500,130)]):
    v,f,colors=[],[],[]
    fn()
    lo=[min(p[i] for p in v) for i in range(3)]
    hi=[max(p[i] for p in v) for i in range(3)]
    for p in v:
        for i in range(2):
            if index>=3:p[i]-=(lo[i]+hi[i])/2
            if index==6:p[i]*=[4.4,7.2][i]/(hi[i]-lo[i])
        p.z-=lo[2]
    code=base[base.index('    scale=height/max'):base.index('    for row in range(2)')]
    code=code.replace('len(raw)<400000','len(raw)<=kb*1000').replace('index==3','index in (3,4,5,6)')
    code=code.replace('for l in face.loop_indices:', 'face.use_smooth=index<3 and len(face.vertices)==4\n        for l in face.loop_indices:')
    exec('if True:\n'+code)
    report.append([name,count,len(raw),*[round(b-a,3) for a,b in zip(bb['min'],bb['max'])]])
    factor=1.85/max(obj.dimensions)
    for row in range(2):
        o=add(obj.copy()) if row else obj
        o.scale=(factor,)*3
        o.location=((index%4-1.5)*2.38,0,3.21-(index//4*2+row)*2.14-height*factor/2)
        o.rotation_euler.z=.49 if not row else -2.36
(root/'metrics.json').write_text(json.dumps(report,indent=2))
exec(base[base.index('cam=add('):].replace('12.2','9.7').replace('1536','1632').replace('576','1472').replace('samples=24','samples=5').replace('src/winter.png','v085-assets-preview.png'))

