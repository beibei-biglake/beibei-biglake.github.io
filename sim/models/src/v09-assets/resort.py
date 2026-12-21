"""Blender --background --factory-startup --python resort.py. Coordinates X, forward, height."""
import bpy, bmesh, random, json, struct
from math import *
from mathutils import Vector as V
from pathlib import Path
root=Path(__file__).resolve().parent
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
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def add(o):
    scene.collection.objects.link(o)
    return o

J='ffffff'
K='101927'
def pod(p,a,b,h,c,n=7):
    n=max(4,n-2)
    x,y,z=p
    loft([(x,y,z+h*t,a*r,b*r) for t,r in [(-1,.46),(-.27,1),(.52,.92),(1,.38)]],c,n)
def board(x,w):
    prev=None
    for y,r,h,c in [(-.84,.45,.081,D),(-.79,.95,.044,A),(-.64,1,0,A),(-.42,.96,0,W),(.4,.9,0,D),(.61,1,0,T),(.73,1,.026,W),(.825,.75,.086,T),(.85,.32,.099,T)]:
        k=len(v)
        v.extend(V((x+u*w*r,-y,h+z)) for u,z in [(-1,0),(1,0),(1,.025),(-1,.025)])
        if prev is not None:
            for i in range(4):
                j=(i+1)%4
                f.append((k-4+i,k-4+j,k+j,k+i))
                colors.append(c if i==2 else D)
        else:
            f.append(tuple(range(k,k+4)));colors.append(D)
        prev=k
    f.append(tuple(range(k,k+4)));colors.append(T)
def rider():
    ski=index==1
    if not ski:board(0,.153)
    for s in (-1,1):
        if ski:
            x=s*.151
            board(x,.064)
            ankle=(x,0); knee=(x+.08,.192); hip=(.117+s*.109,-.097)
            a=(.165+s*.197,.09,1.274);b=(.167+s*.35,.153,1.058+s*.054);g=(.134+s*.463,.399,1.015+s*.042)
            tip=(s*.69,-.448,.151)
            rod(g,tip,.014,S,4)
            rod(V(g).lerp(V(tip),.91),V(g).lerp(V(tip),.927),.053,K,5)
        else:
            ankle=(0,.291*s);knee=(.136,.347*s);hip=(-.122,.116*s)
            a=(.057,.077+s*.188,1.264);b=(.119,.068+s*.428,1.092+.1*s);g=(.267,.083+s*.636,1.012+.12*s)
        box(*ankle,.052,.124 if ski else .299,.321 if ski else .152,.053,T)
        pod((*ankle,.131),.084 if ski else .15,.154 if ski else .086,.084,K,6)
        loft([(*ankle,.163,.091,.098),(*ankle,.245,.1,.105),(*knee,.515,.104,.115),(*knee,.615,.114,.121),(*hip,.853,.124,.132)],'303c50',7)
        rod(a,b,.109,J,5,.091)
        pod(b,.109,.108,.111,J,5)
        rod(b,V(b).lerp(V(g),.82),.091,J,5,.074)
        rod(V(b).lerp(V(g),.64),V(b).lerp(V(g),.82),.106,D,4)
        pod(g,.089,.083,.087,K,6)
    if ski:
        loft([(.111,-.101,.747,.24,.193),(.13,-.06,.94,.235,.193),(.165,.085,1.271,.276,.171),(.18,.123,1.356,.21,.132)],J,9)
        pack=(.139,-.16,1.108);hood=(.16,.018,1.327);x,y=.19,.19
    else:
        loft([(-.128,0,.751,.187,.232),(-.097,.021,.94,.191,.217),(.051,.08,1.265,.17,.272),(.077,.1,1.359,.144,.221)],J,9)
        pack=(-.214,.024,1.105);hood=(-.049,.059,1.33);x,y=.116,.118
    pod(pack,.17,.17,.236,D)
    pod((pack[0]-(0 if ski else .104),pack[1]-(.104 if ski else 0),1.076),.102,.101,.153,G,6)
    pod(hood,.204,.196,.104,J)
    pod((x,y,1.449),.142,.143,.155,K)
    pod((x,y,1.57),.168,.17,.155,W,9)
    pod((x,y+.137,1.525),.159,.074,.079,D,8)
    pod((x,y+.163,1.53),.145,.069,.061,'2195cb',8)
def monument():
    for j in range(3):
        box(0,0,.127+j*.255,4.25-j*.46,4.5-j*.61,.254,['67717d',G,S][j])
    for s in (-1,1):
        for j in range(7):
            box(s*3.382,(j-3)*.462,.64,2.836,.45,.204,['945432','b57c4e'][j%2])
        for y in (-1.489,1.489):
            for x in (2.1,3.35,4.636):
                rod((s*x,y,0),(s*x,y,1.97),.118,B,8)
                rod((s*x,y,1.96),(s*x,y,2.023),.131,W,8)
            for z in (1.19,1.799):
                rod((s*1.97,y,z),(s*4.763,y,z),.091,'784631',7)
            rod((s*1.98,y,1.873),(s*4.76,y,1.873),.057,W,6)
        for h in (1.19,1.799):
            rod((s*4.636,-1.49,h),(s*4.636,1.49,h),.087,B,7)
        rod((s*4.636,-1.49,1.876),(s*4.636,1.49,1.876),.055,W,6)
    k=len(v)
    loft([(0,0,.72,1.746,.989),(.017,0,1.29,1.682,.87),(-.047,0,2.966,1.538,.791),(.11,0,3.76,1.32,.744),(.166,0,4.062,.961,.562)],G,11)
    rand=random.Random(55)
    for p in v[k:]:
        p.x+=rand.uniform(-.093,.093)
        p.z+=rand.uniform(-.078,.078)
    for j in range(-46,0):colors[j]=rand.choice(['505760','454d58','626872','384250'])
    loft([(.113,0,3.839,1.331,.756),(.155,0,4.119,1.14,.71),(.154,0,4.2,.792,.444)],W,11)
    box(0,.802,2.473,2.72,.291,1.21,'a67c42')
    box(0,.955,2.473,2.638,.057,1.116,K)
    def stroke(x,y,u,w,r=.039):
        rod((x,.999,y),(u,.999,w),r,'ffdd8b',5)
    for j,ch in enumerate('14048'):
        x=[-1.105,-.75,-.388,-.023,.48][j]
        for h in {'1':'bc','4':'bcfg','0':'abcdef','8':'abcdefg'}[ch]:
            a,b,c,d=dict(a=(0,1,1,1),b=(1,1,1,0),c=(1,0,1,-1),d=(0,-1,1,-1),e=(0,-1,0,0),f=(0,0,0,1),g=(0,0,1,0))[h]
            stroke(x+a*.221,2.481+b*.301,x+c*.221,2.481+d*.301)
    box(.328,1.001,2.208,.085,.057,.089,'ffdd8b')
    for s in (-1,1):
        x=1.013+s*.17
        stroke(x,2.18,x,2.78)
        stroke(x,2.78,1.013,2.449)
def light():
    for z,h,a,b,c in [(0,.235,.59,.48,G),(.235,.967,.46,.369,S),(1.202,.197,.335,.335,D),(1.399,8.81,.167,.092,S),(9.63,.39,.158,.158,G)]:
        rod((0,0,z),(0,0,z+h),a,c,10,b)
    for s in (-1,1):
        rod((0,0,9.188),(s*1.275,0,10.26),.066,G)
        rod((0,0,10.116),(s*1.833,0,10.32),.087,G)
        for j in (1,3):
            x=s*j*.447
            z=10.59+j*.048
            rod((x,0,10.1),(x,0,z),.055,D)
            k=len(v)
            box(x,.104,z,.797,.26,.519,D)
            box(x,.252,z,.716,.067,.437,J)
            for i in (-1,0,1):box(x+i*.204,-.058,z,.077,.131,.431,G)
            for p in v[k:]:
                y=p.y+.104;h=p.z-z
                p.y=-.104+y*.819-h*.574;p.z=z+y*.574+h*.819
report=[]
for index,(name,fn,height,limit,kb) in enumerate([('npc-snowboard',rider,1.72,950,60),('npc-ski',rider,1.72,950,60),('landmark-nanlou-monument',monument,4.2,2600,150),('prop-floodlight',light,11,900,60)]):
    v,f,colors=[],[],[]
    fn()
    scale=height/max(p.z for p in v)
    m=bpy.data.meshes.new(name)
    m.from_pydata([p*scale for p in v],[],f)
    bm=bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(m)
    bm.free()
    special='NPC_Jacket' if index<2 else 'Floodlight_Lamp'
    mats=[]
    for label in [name]+([special] if J in colors else []):
        mat=bpy.data.materials.new(label)
        mat.diffuse_color=(1,1,1,1)
        mat.roughness=.68
        mat.use_nodes=True
        sh=mat.node_tree.nodes.get("Principled BSDF")
        sh.inputs[0].default_value=(1,1,1,1)
        sh.inputs["Roughness"].default_value=.68
        m.materials.append(mat)
        mats.append(mat)
    attr=m.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='CORNER')
    for face,c in zip(m.polygons,colors):
        face.material_index=int(c==J)
        face.use_smooth=index<2 and min(m.vertices[i].co.z for i in face.vertices)>.094
        for l in face.loop_indices:attr.data[l].color_srgb=(*[a/255 for a in bytes.fromhex(c)],1)
    obj=add(bpy.data.objects.new(name,m))
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    path=root/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
    raw=path.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
    data=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    [mesh]=data['meshes']
    prim=mesh['primitives']
    acc=data['accessors']
    bb=[acc[p['attributes']['POSITION']] for p in prim]
    count=sum(acc[p['indices']]['count']//3 for p in prim)
    lo=[min(a['min'][i] for a in bb) for i in range(3)]
    hi=[max(a['max'][i] for a in bb) for i in range(3)]
    dims=[round(b-a,3) for a,b in zip(lo,hi)]
    print('STAT',name,count,len(raw),dims,lo[1],flush=True)
    report.append((name,count,len(raw),dims,limit,kb))
    assert abs(lo[1])<1e-5 and abs(hi[1]-height)<.0001
    assert all('COLOR_0' in p['attributes'] for p in prim)
    if J in colors:
        [target]=[a for a in data['materials'] if a['name']==special]
        pbr=target['pbrMetallicRoughness']
        print(pbr,flush=True)
        assert pbr.get('baseColorFactor',[1]*4)==[1]*4 and abs(pbr['roughnessFactor']-.68)<.001
        mats[1].name='preview'+str(index)
    for i,mat in enumerate(mats):
        mat.use_nodes=True
        nt=mat.node_tree
        bs=nt.nodes.get('Principled BSDF')
        if not i:nt.links.new(nt.nodes.new('ShaderNodeVertexColor').outputs[0],bs.inputs[0])
        else:bs.inputs[0].default_value=[(1,.09,.023,1),(.013,.45,.91,1),None,(1,.84,.46,1)][index]
    factor=2.26/max(obj.dimensions)
    for row in range(2):
        o=add(obj.copy()) if row else obj
        o.scale=(factor,)*3
        o.location=([-3.54,-1.22,1.62,4.09][index],0,1.3-row*2.6-height*factor/2)
        o.rotation_euler.z=([-.69,.49,.17,.45] if not row else [1.29,-2.44,-2.55,-2.33])[index]
        if index==2:
            o.scale*=1.27
            o.location.z-=height*factor*.135
assert all(c<=limit and n<kb*1000 for _,c,n,_,limit,kb in report)
cam=add(bpy.data.objects.new('View',bpy.data.cameras.new('View')))
scene.camera=cam
cam.location=(0,-16,3)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=9.98
sun=add(bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN')))
sun.rotation_euler=(.69,-.61,0)
sun.data.energy=2.25
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.32,.46,.65,1)
scene.render.engine='CYCLES'
scene.cycles.samples=6
scene.cycles.use_denoising=True
scene.render.resolution_x=1920
scene.render.resolution_y=1024
scene.render.resolution_percentage=100
scene.render.filepath=str(root/'v09-preview.png')
bpy.ops.render.render(write_still=True)






