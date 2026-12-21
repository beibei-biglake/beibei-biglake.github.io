"""Blender --background --factory-startup --python winter.py. Coordinates X, forward, height."""
import bpy, bmesh, random, json, struct
from math import *
from mathutils import Vector as V
from pathlib import Path
root=Path(__file__).resolve().parents[1]
W='f4fbff'; I='acd5ee'; D='182538'; G='485b71'; A='ff523e'; T='17cfc1'; O='ff7018'; B='995331'; S='98acbd'
def loft(rows,c,n=10,phase=0):
    start=len(v)
    for j,(x,y,z,a,b) in enumerate(rows):
        k=len(v)
        for i in range(n):
            t=phase+tau*i/n
            v.append(V((x+a*cos(t),-y-b*sin(t),z)))
        if j:
            for i in range(n):
                h=(i+1)%n
                f.append((k-n+i,k-n+h,k+h,k+i))
    f.extend([tuple(range(start,start+n)),tuple(range(k,k+n))])
    colors.extend([c]*(len(f)-len(colors)))
def ball(x,y,z,a,b,d,c,n=10):
    loft([(x,y,z+d*sin(t),a*cos(t),b*cos(t)) for t in (-1.4,-.85,-.38,.12,.65,1.16,1.45)],c,n)
def rod(p,q,r,c,n=6,end=None):
    k=len(v)
    length=(V(q)-V(p)).length
    loft([(0,0,0,r,r),(0,0,length,end or r,end or r)],c,n)
    def vec(p):return V((p[0],-p[1],p[2]))
    rot=V((0,0,1)).rotation_difference(vec(q)-vec(p))
    for i in range(k,len(v)):v[i]=vec(p)+rot@v[i]
def box(x,y,z,a,b,d,c):
    loft([(x,y,z+h*d,a/sqrt(2),b/sqrt(2)) for h in (-.5,.5)],c,4,pi/4)
def tree(thin):
    rand=random.Random(253+thin).uniform
    rod((0,0,0),(0,0,11),.24,'594037',8,.045)
    for j in range(8 if thin else 6):
        u=j/(8 if thin else 6)
        for i in range(5 if thin else (6 if j>3 else 7)):
            t=j*2.45+i*tau/(5 if thin else (6 if j>3 else 7))+rand(-.16,.16)
            l=(1.9 if thin else 3.15)*(1-.78*u)*rand(.84,1.13)
            z=2.9+7.9*u+rand(-.32,.32)
            for snow in (1,):
                rows=[]
                for r,h,w in [(.94,-.48,.105),(.83,-.445,.253),(.43,-.09,.391),(.03,.45,.08)]:
                    rows.append((r*l*cos(t),r*l*sin(t),z+h*l+(0 if r>.9 else .17+.09*l),w*l*(1.14 if thin else 1),w*l))
                loft(rows,randcolor(snow,i+j),4,t)
                colors[-14:-10]=[randcolor(0,i+j)]*4
                colors[-2]=randcolor(0,i+j)
    loft([(0,0,9.3,.52,.52),(0,0,10.3,.41,.41),(0,0,11.45,.02,.02)],W,7)
def randcolor(s,i):return ([W,'deeffa','e8f6ff'] if s else ['164751','235b61','153f49'])[i%3]
def tower():
    rod((0,0,0),(0,0,2.55),1.44,O,14)
    for h in (.24,2.22):rod((0,0,h),(0,0,h+.095),1.46,D,14)
    def corner(i,j):return ((1-.06*j)*(1 if i%4<2 else -1),(1-.06*j)*(1 if i%4 in (1,2) else -1),2.48+1.93*j)
    for i in range(4):
        rod(corner(i,0),corner(i,6),.139,G,4)
        for j in range(6):
            rod(corner(i,j),corner(i+1,j),.08,S,4)
            rod(corner(i,j),corner(i+(-1)**j,j+1),.094,S,4)
    box(0,0,14.4,8,.84,.62,G)
    box(0,0,14.74,8.2,1,.11,S)
    for s in (-1,1):
        rod((0,0,11.7),(3.25*s,0,14.32),.19,S,4)
        x=s*3.55
        box(x,0,14.94,.41,3.68,.23,S)
        for y in (-1.44,-.48,.48,1.44):
            rod((x-.21,y,15.46),(x+.21,y,15.46),.436,D,8)
            rod((x-.24,y,15.46),(x+.24,y,15.46),.31,S,6)
            rod((x-.28,y,15.46),(x+.28,y,15.46),.12,G,6)
            rod((x-.23,y,15.46),(x-.23,y,14.91),.071,G,4)
def gate():
    for j in range(9):box(0,(j-4)*.2,.1,5.7,.193,.2,[B,'ac683c','bc7848'][j%3])
    for s in (-1,1):
        x=s*2.22
        box(x,0,2,.43,.54,3.6,B)
        box(x,.275,2,.31,.03,3.2,'c17c48')
        for z in (.46,3.45):
            box(x,0,z,.49,.61,.48,D)
            for a in (-.14,.14):rod((x+a,.3,z),(x+a,.35,z),.044,S)
        rod((x,0,2.74),(1.37*s,0,3.64),.146,G,4)
        for j in (-1,1):
            a=x+j*.105
            loft([(a,.39,.21,.085,.034),(a,.39,1.52,.068,.034),(a,.41,2.4,.096,.034),(a,.49,2.53,.06,.028),(a,.52,2.57,.015,.018)],T if s<0 else A,8)
            for z in (.95,1.34,2.17,2.25):box(a,.434,z,.15,.045,.105 if z<2 else .038,D if z<2 else W)
    box(0,0,3.74,5.74,.75,.45,B)
    box(0,.38,3.74,5.46,.05,.31,D)
    box(0,0,4,6,.92,.12,G)
    loft([(0,0,4.04,4.26,.69),(0,0,4.19,4.2,.64),(0,0,4.25,3.98,.54)],W,4,pi/4)
    for i in range(-2,3):
        for s in (-1,1):rod((i*.29+s*.14,.43,3.65),(i*.29,.43,3.85),.024,W,5)
def fox():
    rod((0,0,0),(0,0,.18),1.57,G,16)
    rod((0,0,.18),(0,0,.23),1.53,D,16)
    loft([(0,-.23,.21,.65,.69),(0,-.23,.74,.86,.79),(0,-.13,1.44,.68,.62),(0,.08,2.24,.46,.5)],'d6ebfc',12)
    ball(0,.27,1.72,.62,.54,.72,W)
    for s in (-1,1):
        ball(.54*s,-.24,.77,.47,.57,.57,'c3def4')
        rod((.32*s,.52,.37),(.38*s,.38,1.57),.18,W,8,.235)
        ball(.32*s,.65,.36,.24,.35,.16,W,8)
        for inner in (0,1):
            loft([(.54*s,.13+inner*.18,2.79,.41,.32-inner*.24),(.69*s,.15+inner*.16,3.17,.26,.21-inner*.12),(.83*s,.17+inner*.07,3.73-inner*.19,.026,.03)],'87b6d9' if inner else W,7)
    loft([(0,.36,1.98,.29,.29),(0,.24,2.32,.93,.62),(0,.17,2.54,1.04,.7),(0,.18,2.88,.75,.62),(0,.13,3.11,.37,.32)],W,12)
    rod((0,.67,2.48),(0,1.11,2.31),.33,W,9,.135)
    ball(0,1.116,2.33,.144,.102,.095,D,8)
    for s in (-1,1):
        ball(.374*s,.787,2.63,.086,.063,.113,D,8)
        ball(.374*s-.019,.842,2.672,.023,.018,.023,W,6)
    loft([(-.48,-.68,.35,.31,.27),(-.96,-.33,.47,.42,.47),(-1.19,.17,.69,.46,.55),(-1.24,.63,1,.41,.49),(-1.09,.94,1.3,.29,.3),(-.79,1.12,1.57,.022,.02)],'e7f6ff',10)
def rider():
    for s in (-1,1):
        last=None
        for y,w,z,c in [(0,.14,0,T),(.39,.155,0,T),(.49,.16,0,W),(.64,.153,.009,A),(.76,.13,.046,D),(.81,.084,.08,T),(.82,.033,.09,W)]:
            ring=[(x,s*y,h+z) for x,h in [(-w,0),(w,0),(w,.027),(-w,.027)]]
            if last:
                k=len(v)
                v.extend(V((a,-b,d)) for a,b,d in last+ring)
                f.extend(tuple(k+i for i in face) for face in [(0,1,2,3),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
                colors.extend([c]*6)
            last=ring
        y=.296*s
        box(.005,y,.055,.305,.154,.052,G)
        ball(.019,y,.13,.153,.086,.082,D)
        box(.046,y,.178,.065,.175,.04,T)
        loft([(-.04,y,.146,.102,.089),(-.03,y,.28,.124,.112),(.126,y*1.17,.514,.118,.114),(.129,y*1.16,.604,.121,.12),(-.152,.114*s,.89,.145,.132)],'303c52',12)
        rod((.074,y*1.1,.415),(.096,y*1.14,.46),.121,G,10)
        p=(.061,.085+s*.195,1.274)
        e=(.116,.085+s*.437,1.084+.063*s)
        h=(.293,.075+s*.626,.995+.106*s)
        ball(*p,.112,.114,.103,A,8)
        rod(p,e,.111,A,10,.094)
        ball(*e,.1,.097,.1,A,8)
        rod(e,h,.095,A,10,.078)
        rod(V(e).lerp(V(h),.66),V(e).lerp(V(h),.77),.088,W,10)
        ball(*h,.09,.077,.083,D,8)
        ball(h[0]+.063,h[1]+s*.052,h[2]-.045,.068,.056,.078,D,8)
    loft([(-.151,0,.758,.19,.219),(-.13,0,.85,.217,.241),(-.057,.05,1.026,.184,.22),(.036,.075,1.23,.185,.276),(.076,.082,1.326,.153,.231),(.094,.089,1.38,.11,.147)],A,14)
    rod((.062,0,.97),(.253,.074,1.32),.014,D)
    ball(-.04,.055,1.33,.219,.211,.119,'c52935')
    ball(.119,.12,1.445,.141,.139,.153,D,12)
    ball(.111,.108,1.559,.164,.164,.152,W,14)
    ball(.111,.108,1.518,.167,.168,.041,D,14)
    ball(.119,.239,1.521,.152,.078,.077,D,12)
    ball(.119,.256,1.523,.14,.069,.062,'17608d',12)
    ball(.068,.319,1.543,.045,.009,.009,I,8)
    for s in (-1,1):
        rod((-.19,.061+s*.115,1.22),(.127,.067+s*.146,1.345),.035,D)
    ball(-.209,.04,1.105,.153,.182,.236,D,12)
    ball(-.315,.04,1.08,.075,.146,.155,G,10)
    box(-.39,.04,1.119,.012,.132,.021,T)
    box(-.391,.04,1.061,.013,.039,.04,W)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def add(o):
    scene.collection.objects.link(o)
    return o
for index,(name,fn,height,limit) in enumerate([('rider-snowboard',rider,1.72,4500),('pine-1',lambda:tree(False),11.2,1200),('pine-2',lambda:tree(True),11.2,1200),('lift-tower',tower,16,1500),('landmark-fox',fox,3.6,2500),('landmark-summit-gate',gate,4.2,2000)]):
    v,f,colors=[],[],[]
    fn()
    scale=height/max(p.z for p in v)
    m=bpy.data.meshes.new(name)
    m.from_pydata([p*scale for p in v],[],f)
    bm=bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges) and bm.calc_volume(signed=True)>0
    bm.to_mesh(m)
    bm.free()
    attr=m.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='CORNER')
    for face,c in zip(m.polygons,colors):
        for l in face.loop_indices:attr.data[l].color_srgb=(*[a/255 for a in bytes.fromhex(c)],1)
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(1,1,1,1)
    mat.metallic=.43 if index==3 else .03
    mat.roughness=.46 if index in (0,3) else .78
    m.materials.append(mat)
    obj=add(bpy.data.objects.new(name,m))
    bpy.context.view_layer.update()
    print(name,len(v),len(m.loop_triangles),obj.dimensions,flush=True)
    assert len(v)<65535 and len(m.loop_triangles)<=limit and abs(obj.dimensions.z-height)<.0001
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    path=root/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
    raw=path.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw)) and len(raw)<400000
    data=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    [prim]=data['meshes'][0]['primitives']
    acc=data['accessors']
    bb=acc[prim['attributes']['POSITION']]
    count=acc[prim['indices']]['count']//3
    assert 'COLOR_0' in prim['attributes'] and count<=limit and abs(bb['min'][1])<1e-5 and abs(bb['max'][1]-height)<1e-5
    print('PASS',name,count,len(raw),[round(b-a,3) for a,b in zip(bb['min'],bb['max'])],flush=True)
    mat.use_nodes=True
    nt=mat.node_tree
    nt.links.new(nt.nodes.new('ShaderNodeVertexColor').outputs[0],nt.nodes.get('Principled BSDF').inputs[0])
    for row in range(2):
        o=add(obj.copy()) if row else obj
        size=1.78/max(obj.dimensions) if not row else factor
        factor=size
        o.scale=(size,)*3
        o.location=((index-2.5)*2,0,1.13-row*2.22-height*size/2)
        o.rotation_euler.z=((-.39 if index==0 else .53) if not row else (2.45 if index==0 else -2.24))
cam=add(bpy.data.objects.new('View',bpy.data.cameras.new('View')))
scene.camera=cam
cam.location=(0,-16,3)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=12.2
sun=add(bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN')))
sun.rotation_euler=(.69,-.61,0)
sun.data.energy=2.25
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.32,.46,.65,1)
scene.render.engine='CYCLES'
scene.cycles.samples=24
scene.cycles.use_denoising=True
scene.render.resolution_x=1536
scene.render.resolution_y=576
scene.render.resolution_percentage=100
scene.render.filepath=str(root/'src/winter.png')
bpy.ops.render.render(write_still=True)


