"""Helmet, full-width cylindrical goggles, load straps and winter boots."""
from tailor import *

def deck(s):
    # A light stand-in keeps the asset directly viewable in a DCC application.
    # In the simulator, fitBoards() supplies independent skis and profiled edges.
    for x in ([-.154,.154] if s.ski else [0]):
        s.pad(V((x,.013,0)),(.114 if s.ski else .286,.026,1.713 if s.ski else 1.56),
              s.navy,'board_root',bevel=.003,n=16,e=.235)

def boots(s):
    metal=('8FA7B1',METAL)
    black=('0C1522',RUBBER)
    grey=('415266',RUBBER)
    for sign,suffix in ((1,'_L'),(-1,'_R')):
        bone='foot'+suffix
        yaw=0 if s.ski else pi*.5-radians(12 if sign>0 else -8)
        l=rot(yaw)@X
        f=rot(yaw)@Z
        axes=(l,UP,f)
        pos=V((sign*.154,0,0) if s.ski else (0,0,sign*.297))
        def local(u,h,v):return pos+l*u+UP*h+f*v
        sole=[(.064,0,.068,.159),(.069,.001,.071,.162),(.082,.002,.071,.163),(.09,.003,.07,.161)]
        s.loft([(local(0,h,v),r,d) for h,v,r,d in sole],lambda i,j,p:black if i!=2 else grey,bone,24,axes,.631)
        # Rolled toe, rigid heel cup and the forward lean of the cuff.
        boot=[(.089,0,.068,.154),(.107,0,.07,.157),(.13,0,.069,.155),
              (.145,-.001,.068,.145),(.154,-.017,.068,.126),(.158,-.037,.068,.104),
              (.183,-.048,.068,.09),(.206,-.049,.073,.085),(.237,-.043,.074,.086),
              (.262,-.038,.076,.09),(.315,-.024,.077,.088)]
        if s.ski:
            boot=boot[:-4]+[(.207,-.027,.076,.089),(.234,-.018,.078,.096),
                           (.246,-.007,.074,.093)]
        else:boot=boot[:-2]+[(.264,-.009,.071,.072)]
        def paint(i,j,p):
            if i<2:return black
            if i<4 and j<12:return ('344353',RUBBER)
            return s.navy if s.ski else ('1B2531',KNIT)
        s.loft([(local(0,h,v),r,d) for h,v,r,d in boot],paint,bone,32,axes,.784)
        if s.ski:
            # A pivoting power cuff follows the shaft of the leg while
            # the sole and the binding retain the edge angle of the ski.
            ankle=s.P[bone]
            shin='shin'+suffix
            direction=(s.P[shin]-ankle).normalized()
            across,up,out=frame(direction,l)
            basis=(across,up,out)
            sections=[(-.049,.069,.073),(-.028,.08,.085),
                      (.007,.083,.089),(.047,.083,.09),(.063,.084,.09),
                      (.071,.087,.09),(.095,.088,.092),(.101,.088,.092),(.106,.085,.09)]
            s.loft([(ankle+up*h,r,d) for h,r,d in sections],
                   lambda i,j,p:grey if i==1 else s.navy if i<5 else s.strap if i<7 else black,
                   shin,24,basis,.803)
            for off,tint in ((.027,grey),(.08,s.bright)):
                path=[ankle+up*off+out*(.093*power(cos(j*pi/22),.811))+
                      across*(.088*power(sin(j*pi/22),.811)) for j in range(-11,12)]
                s.tape_on(path,up,.016 if off<.05 else .021,tint,shin,out)
                s.cord([q-up*.009 for q in path],.0031,metal,shin,6)
                p=path[11+7*sign]
                a=frame(up,across*.741-out*sign*.69)
                s.pad(p,(.04,.027,.017),black,shin,a)
                s.pad(p+a[2]*.009,(.032,.018,.014),metal,shin,a)
            p=ankle+up*.02-out*.092
            s.pad(p,(.041,.063,.013),s.strap,shin,basis)
            s.pad(p-out*.008,(.033,.029,.007),grey,shin,basis)
            s.pad(p-out*.012,(.018,.015,.005),s.bright,shin,basis)
        # Raised TPU heel and toe guards.
        for end,h,r,center in [(1,.113,.047,.113),(-1,.136,.042,-.107)]:
            s.pad(local(0,h,center),(.131,.077 if end<0 else .046,r*2),grey,bone,axes,.01,20,.549)
        for h,v in [(.104,.158),(.114,-.154)]:
            s.pad(local(0,h,v),(.101,.01,.015),s.bright,bone,axes,.003,8)
        for i in range(3):
            path=[]
            for j in range(13):
                a=pi*(j/12-.5)
                path.append(local(.072*sin(a),.116+.027*i+.045*cos(a),.107-.042*i-.021*sin(a)**2))
            s.cord(path,.0047,metal if s.ski else s.strap,bone,6)
        # One-part ski shell buckles versus two separate ratchet straps.
        for i in (0,1):
            c=.093-.109*i
            h=.093+.027*i
            crest=.075+.041*i
            w=.04+.016*i
            arcs=[]
            for j in range(17):
                a=pi*(j/16-.5)
                x=.083*power(sin(a),.78)
                y=h+crest*power(cos(a),.75)
                z=c+.021*i*cos(a)
                arcs.append([local(x,y,z-w*.5),local(x,y+.005*cos(a),z-w*.339),
                             local(x,y+.005*cos(a),z+w*.339),local(x,y,z+w*.5)])
            s.panel(arcs,lambda j,k,p:s.strap if k in (0,3) else grey,bone,loop=False,caps=False,flip=True)
            s.cord([r[1] for r in arcs],.0038,s.bright if s.ski else s.tape,bone,5)
            p=local(.079*sign,h+.039,c)
            s.pad(p,(.026,.042,w+.011),black,bone,axes,.005)
            s.pad(p+l*.014*sign,(.013,.034,w*.74),metal,bone,axes,.003)
            s.pad(p+l*.022*sign,(.009,.019,w*.681),s.bright,bone,axes,.001)
        for k in (-1,1):
            p=local(.081*k,.221 if s.ski else .187,-.043 if s.ski else -.071)
            s.ball(p,(.011,.024,.024),black,bone,10,5,axes)
            s.ball(p+.009*l*k,(.008,.014,.014),s.metal,bone,9,4,axes)

def helmet(s):
    # The head is authored looking along the board. Its gaze is driven by
    # the neck, independently from the snowboard stance of the shoulders.
    head=s.P['head']
    def local(x,y,z):return head+V((x,y,z))
    black=('09111D',RUBBER)
    knit=('16283D',KNIT)
    rim=('172432',RUBBER)
    pearl=('F5F6EE' if not s.ski else 'EDF5FF',HELMET)
    paint=('EE6A27' if not s.ski else '00C6C7',HELMET)
    tag='head'
    heights=[(-.091,-.013,.071,.064),(-.066,-.005,.089,.086),(-.038,.004,.093,.099),
        (-.019,.014,.089,.112),(.008,.015,.093,.116),(.047,.012,.101,.117),
        (.093,.006,.109,.117),(.145,-.009,.096,.105),(.193,-.011,.061,.074)]
    s.loft([(local(0,h,z),u,w) for h,z,u,w in heights],
           lambda i,j,p:('2C4257',KNIT) if i<4 else knit,
           lambda i,j,p:blend('neck_02','head',eased((p.y-head.y+.077)/.077)),36,e=.856)
    # Stretch fabric across the lower face, with a bound nose and perforations.
    jaw=[]
    for j in range(8):
        row=[]
        for i in range(29):
            a=(i-14)*.0857
            h=-.047+.0121*j+.012*cos(a)-.018*abs(sin(a))+.01*exp(-a*a*12)
            row.append(local(.0968*sin(a),h,.018+.121*cos(a)+.00136*sin(j*3.46+a*4)))
        jaw.append(row)
    s.panel(jaw,knit,tag,loop=False,caps=False,flip=True)
    s.cord(jaw[-1],.0024,black,tag)
    for y in range(2):
        for i in range(-4,5):
            p=jaw[1+y*2][14+i]+Z*.001
            s.ball(p,(.00192,.00246,.00136),black,tag,6,3)

    # ABS shell with lower protective lip, twin intake vents, top ribs
    # and an elastic webbing band standing a few millimetres off the rim.
    crown=[
        (.028,.12,.135),(.038,.132,.146),(.053,.136,.15),(.066,.137,.153),
        (.082,.139,.156),(.11,.14,.156),(.135,.138,.151),(.16,.132,.146),
        (.182,.123,.137),(.203,.108,.12),(.22,.085,.097),(.234,.063,.074),
        (.243,.041,.048),(.248,.018,.02),(.249,.0045,.005),
    ]
    def dome(h,a,r,d):
        x,z=oval(a,r,d,.93)
        visor=max(0,sin(a))**2
        lift=(.08*visor+.016*cos(a*2)-.014*max(0,-sin(a)))*(1-eased((h-.032)/.129))
        return local(x,h+lift,z-.014+.008*visor)
    shell=[]
    for h,r,d in crown:
        shell.append([dome(h,j*tau/56,r,d) for j in range(56)])
    def shell_color(i,j,p):
        if i<3:return rim
        if i==3:return paint
        return pearl
    s.panel(shell,shell_color,tag)
    def on_shell(t,u,front,delta=.001):
        # Parameter t walks from the bottom to the crown along a meridian.
        h,r,d=crown[t]
        a=acos(power(min(.998,max(-.998,u/r)),1/.93))
        a=a if front else -a
        p=dome(h,a,r,d)
        return p+(p-head-UP*.082).normalized()*delta
    for k in (-1,1):
        for front in (True,False):
            pattern=[]
            for t in range(3,13):
                pattern.append([on_shell(t,k*a,front,.0014) for a in (0,.015,.019,.026)])
            s.panel(pattern,lambda i,j,p:(
                ('223E56',HELMET) if j<2 else paint),tag,loop=False,caps=False,flip=front==(k>0))
        cap=[]
        for j in range(9):
            v=j/8
            group=[]
            for u in (0,.015,.019,.026):
                p=on_shell(12,k*u,True,.0014).lerp(on_shell(12,k*u,False,.0014),v)
                p.y+=4*v*(1-v)*(.0068-.0027*(u/.026)**2)
                group.append(p)
            cap.append(group)
        s.panel(cap,lambda i,j,p:('223E56',HELMET) if j<2 else paint,tag,
                loop=False,caps=False,flip=k>0)
        for side in (-1,1):
            for a in (.053,.078):
                end=10 if a<.075 else 9
                p=[on_shell(t,k*a,side>0,.002) for t in range(8 if side>0 else 7,end+1)]
                if len(p)>=2:s.cord(p,.0075,('23394B',VENT),tag,8)
        p=local(.109*k,.049,-.018)
        s.ball(p,(.023,.069,.071),rim,tag,20,10,e=.741)
        s.ball(p+X*(k*.012),(.014,.052,.059),('334961',WEBBING),tag,20,9,e=.714)
        s.ball(p+X*(k*.023),(.007,.028,.028),black,tag,16,7)
        for side in (-1,1):
            pt=local(k*.101,-.017,.023)
            s.cord([p+Z*(.044*side),pt,local(k*.048,-.046,.088)],.0061,rim,tag,7)
        # Rigid side anchors for the goggle strap.
        s.pad(local(k*.139,.103,.052),(.021,.049,.045),rim,tag,bevel=.006)
        s.pad(local(k*.15,.106,.051),(.005,.017,.03),paint,tag,bevel=.0012)
    band=[]
    for i in range(49):
        a=.544-i*(pi+1.088)/48
        band.append([local(.148*power(cos(a),.916),.096+y+.005*cos(a*2),.165*power(sin(a),.916)-.013)
                      for y in (-.023,-.017,-.014,.013,.018,.022)])
    s.panel(band,lambda i,j,p:s.strap if j!=3 else ('395165',WEBBING),tag,loop=False,caps=False)
    for j in (0,5):s.cord([row[j] for row in band],.00228,black,tag,6)
    # Double-chevron woven mark in the elastic behind the side anchors.
    for sign in (-1,1):
        def on_band(t,h):
            a=sign*t-pi*.5
            return local(.15*power(cos(a),.916),.096+h+.005*cos(a*2),
                         .167*power(sin(a),.916)-.013)
        for v in (.539,.663):
            path=[on_band(v-.082,-.009),on_band(v,.009),on_band(v+.081,-.009)]
            s.cord(path,.00321,paint if v>.6 else s.tape,tag,6)
    s.pad(local(0,.084,-.174),(.046,.068,.013),black,tag)
    s.pad(local(0,.084,-.182),(.033,.006,.004),s.tape,tag,bevel=.001)
    # A thin curved shield with a real nasal cutout. The inner foam,
    # double gasket and lens are separate skins with shared coverage.
    def shield(a,scale,depth):
        u,v=oval(a,1.,1.,.546)
        u*=scale;v*=scale
        phi=u*.981
        x=.15*sin(phi)
        y=.077+.052*v*(1-.146*abs(u)**3)+.009*u*u
        y+=.016*exp(-38*u*u)*max(0,-v)**2
        z=.018+.154*cos(phi)-.017*v*v+depth
        return local(x,y,z)
    def ring(r,d):return [shield(tau*j/64,r,d) for j in range(64)]
    s.panel([ring(1.066,-.043),ring(1.121,-.023),ring(1.14,-.005),ring(1.092,.004),ring(.982,.005)],
            lambda i,j,p: black if i<4 else rim,tag,caps=False)
    s.cord(ring(1.071,.006),.00227,paint,tag,6,closed=True)
    rows=[ring(.001,.006)]
    for j in range(1,14):rows.append(ring(j/13,.006))
    s.panel(rows,('83C8DC' if s.ski else 'E89345',MIRROR),tag,caps=False)
    s.cord(ring(1,.006),.00234,black,tag,6,closed=True)

def pack(s):
    from outerwear import Cut
    cut=Cut(s)
    l,f=s.left,s.front
    axes=(l,UP,f)
    tag='pack_sway'
    # A curved back panel follows the jacket rather than a rigid, spherical
    # envelope. All outer pockets and lash tabs inherit its pitch and sway.
    base=s.P['chest']-UP*.082
    def back(u,y,d):
        return base+l*u+UP*(y-base.y)+f*((y-base.y)*.406-d)
    gun=('243A50',TEXTILE)
    graphite=('182838',SHELL)
    highlight=('426077',TEXTILE)
    padding=('132031',KNIT)
    sections=[(.879,.093,.036),(.896,.134,.058),(.92,.151,.073),(.973,.159,.085),
              (1.042,.161,.093),(1.126,.156,.091),(1.186,.142,.078),
              (1.235,.132,.068),(1.268,.115,.051),(1.285,.088,.032)]
    s.loft([(back(0,h,.218),r,d) for h,r,d in sections],lambda i,j,p:(
        padding if j<16 else gun if i<6 else graphite),tag,32,axes,.632)
    cover=[(.903,.094,.013,.272),(.921,.129,.026,.277),(.954,.144,.032,.285),
           (.994,.142,.035,.289),(1.039,.142,.036,.293),(1.073,.137,.034,.294),
           (1.124,.119,.029,.292),(1.146,.096,.023,.289),(1.15,.073,.016,.28)]
    s.loft([(back(0,h,o),r,d) for h,r,d,o in cover],
        lambda i,j,p:highlight if i in (1,2) else gun if i>5 else graphite,tag,32,axes,.622)
    # Zipped external pocket and elastic compression lacing. Avoid a flat
    # decal on the pack by walking each section of the outermost pocket.
    from outerwear import sample,torso
    def pocket(u,y,d=.0037):
        r,t,z=sample(cover,y)
        wing=min(.998,abs(u)/r)
        return back(u,y,z+d+t*(1-wing**(2/.622))**(.622/2))
    def trim(p,q,r,mat,part=tag):
        s.cord([p,q],r,mat,part,6)
    def slider(p,step):
        s.pad(p,(.016,.021,.011),s.metal,tag,axes)
        q=p-f*.01-UP*.044+l*step
        trim(p-f*.007,q,.0045,s.bright)
        s.pad(q,(.014,.019,.011),s.black,tag,axes)
        s.pad(q-f*.006,(.012,.004,.003),s.tape,tag,axes)
    for k in (-1,1):
        side=[pocket(k*u,h) for u,h in [
            (.025,.911),(.081,.922),(.117,.944),(.134,.963),(.136,.99),
            (.135,1.029),(.131,1.071),(.117,1.106),(.091,1.131),(.035,1.144),(0,1.145)]]
        s.cord(side,.0079,s.black,tag)
        s.cord([q-f*.0065 for q in side],.00297,highlight,tag,6)
        runner=[pocket(k*(.105-m*.0027),.953+.0158*m,.009) for m in range(11)]
        s.tape_on(runner,l,.026,highlight,tag,-f)
        for a in (-1,1):
            s.cord([q+l*(a*.012)-f*.001 for q in runner],.00244,s.strap,tag,5)
        for j in (1,5,9):
            p=runner[j]-f*.003
            s.pad(p,(.024,.026,.01),s.black,tag,axes)
            s.pad(p-f*.005,(.019,.01,.005),s.bright,tag,axes)
            s.pad(p-f*.009-l*.004*k,(.006,.011,.004),s.strap,tag,axes)
        # Compression buckles on a dark, raised side rail.
        s.cord([back(k*(r+.001),h,.224) for h,r,d in sections[1:-1]],.004,highlight,tag,5)
        for j,h in enumerate((.955,1.117)):
            path=[back(k*u,h+v,d) for u,v,d in [(.11,.039,.169),(.144,.026,.181),
                (.159,.016,.205),(.161,.005,.248),(.151,.001,.275),(.139,0,.298),(.11,0,.305)]]
            s.tape_on(path,UP,.029,s.strap,tag,k*l)
            p=path[3]+k*l*.003
            s.pad(p,(.019,.037,.045),s.black,tag,axes)
            s.pad(p+l*(k*.01),(.006,.022,.027),highlight,tag,axes)
            s.pad(p+l*(k*.014),(.005,.016,.011),s.bright,tag,axes)
        path=[pocket(k*(.096-.184*t/10),.971+.063*t/10,.017) for t in range(11)]
        s.cord(path,.0046,s.bright,tag,7)
        # A folded reflective strip along the bottom.
        path=[pocket(k*i*.011,.945+i*.00034,.007) for i in range(10)]
        s.tape_on(path,UP,.012,s.tape,tag,-f)
        s.cord([p-UP*.008 for p in path],.0031,s.strap,tag,5)
    slider(pocket(-.117,1.105,.015),.014)
    slider(pocket(-.106,1.114,.017),.024)
    clip=pocket(0,1.004,.02)
    s.pad(clip,(.034,.034,.014),s.black,tag,axes,.005)
    s.pad(clip-f*.01,(.023,.017,.007),s.metal,tag,axes)
    # Embroidered mountain patch with two ridges and a rising sun.
    c=pocket(0,1.087,.006)
    b=frame(UP+f*.45,l)
    u,v,z=b
    s.pad(c,(.114,.064,.012),s.strap,tag,b,.004,18,.532)
    s.pad(c-z*.006,(.108,.057,.007),('253E53',EMBLEM),tag,b,.002,18,.514)
    def patch(x,y):return c+u*x+v*y-z*.012
    s.cord([patch(x,y) for x,y in [(-.046,-.016),(-.019,.016),(-.002,-.005),
        (.009,.006),(.029,-.017)]],.00383,s.tape,tag,7)
    s.cord([patch(-.035,-.016),patch(-.017,.001),patch(.0,-.016)],.0028,s.bright,tag,5)
    s.ball(patch(.03,.011),(.0083,.0083,.0039),s.bright,tag,14,8,b)

    # Shoulder harness. The padded front sections use the same weights as
    # the shell and wrap over the shoulder into the articulated bag.
    for sign in (-1,1):
        track=[(.927,.201,.017),(.957,.198,.017),(1.,.187,.019),(1.036,.172,.019),
               (1.067,.157,.018),(1.109,.149,.02),(1.15,.14,.019),
               (1.2,.14,.017),(1.248,.147,.02),(1.289,.156,.026),(1.327,.165,.037)]
        rows=[]
        widths=[-.032,-.03,-.022,-.015,.015,.022,.03,.032]
        for i,(h,span,offset) in enumerate(track):
            row=[]
            for x in widths:
                width=x*(.55+.45*eased((h-.93)/.17))
                q=cut.front(h,span*sign+width,offset+.007*(1-(x/.036)**2))
                row.append(q)
            rows.append(row)
        start=rows[-1]
        end=back(sign*.129,1.225,.221)
        for i in range(1,10):
            t=i/9
            rows.append([p.lerp(end+l*x,t)+UP*(sin(t*pi)*.112) for p,x in zip(start,widths)])
        def anchor(i,j,p):
            if i<11:return torso(i,j,p)
            return blend('chest',tag,eased((i-10)/8))
        s.panel(rows,lambda i,j,p:graphite if j in (0,7) else s.strap if j in (2,5) else highlight,
                anchor,loop=False,caps=False)
        for k in (0,7):
            s.cord([row[k] for row in rows],.0044,s.strap,anchor,6)
        for h,r,w in [(1.018,.179,.047),(1.136,.143,.057),(1.261,.15,.054)]:
            a=sign*.445
            side=l*cos(a)-f*sin(a)
            front=f*cos(a)+l*sin(a)
            basis=(side,UP,front)
            p=cut.front(h,sign*r,.03)
            b=torso(0,0,p)
            s.pad(p,(w,.032,.018),s.black,b,basis,.004)
            s.pad(p+front*.009,(w*.7,.017,.007),s.strap if h<1.24 else s.tape,b,basis)
            if h<1.24:s.pad(p+front*.014,(w*.57,.008,.007),s.bright,b,basis)
        # Continuous waist tie returns to the bag, underneath the arm.
        stow=[]
        for j in range(13):
            a=.55-j*.128
            p=cut.point(.955-.019*sin(j*.235),a if sign>0 else pi-a,.012)
            stow.append(p)
        stow.append(back(sign*.147,.955,.198))
        s.tape_on(stow,UP,.034,s.strap,torso,l*sign)
        p=stow[3]+l*(.01*sign)
        s.pad(p,(.018,.044,.054),s.black,torso,axes)
        s.pad(p+l*(sign*.011),(.009,.028,.021),highlight,torso,axes)
    y=1.136
    link=[]
    for i in range(21):
        x=(i-10)/10
        row=[cut.front(y+v-.007*(1-x*x),x*.141,.034) for v in (-.0125,-.01,.01,.0125)]
        link.append(row)
    s.panel(link,lambda i,j,p:s.strap if j in (0,3) else highlight,torso,loop=False,caps=False,flip=False)
    c=cut.front(y-.007,0,.039)
    s.pad(c,(.056,.037,.019),s.black,torso,axes)
    s.pad(c+f*.01,(.024,.029,.009),s.bright,torso,axes)
    for q in (-1,1):s.pad(c+f*.009+l*(q*.019),(.007,.026,.005),s.metal,torso,axes)
