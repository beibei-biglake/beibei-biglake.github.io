"""Blender --background --factory-startup --python alpine.py. Coordinates X, forward, height."""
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
blue='0876d4'
navy='103862'
oak='bc7743'
beam='512f25'
gold='ffbf58'
def panel(a,b,h,k,y,depth,t,c):
    box((a+b)/2,y,h,(b-a),depth,t,c)
    for p in v[-8:]:p.z+=(p.x-a)*(k-h)/(b-a)
def ski():
    for s in (-1,1):
        x=.154*s
        for a,b,h,k,c in [(-.83,-.73,.036,0,blue),(-.73,-.47,0,0,navy),(-.47,-.36,0,0,T),(-.36,.4,0,0,W),(.4,.56,0,0,blue),(.56,.6,0,0,W),(.6,.78,0,.025,T),(.78,.895,.025,.107,navy)]:
            box(x,(a+b)/2,h+.014,.115,b-a,.028,c)
            for p in v[-8:]:
                p.z+=(-p.y-a)*(k-h)/(b-a)
                if -p.y>.88:p.x=x+(p.x-x)*.57
        box(x,0,.055,.125,.396,.054,D)
        ball(x,.026,.135,.088,.165,.082,D,8)
        rod((x,-.044,.12),(x+.026,.02,.305),.088,navy,8,.099)
        for z in (.17,.218):box(x,.1-(z-.17),z,.143,.036,.024,T)
        loft([(x+.02,0,.238,.1,.105),(x+.065,.131,.472,.111,.12),(x+.087,.188,.564,.115,.123),(x+.098,.143,.64,.118,.127),(.13+s*.109,-.104,.807,.112,.118),(.14+s*.084,-.095,.88,.097,.104)],'29374c',10)
        a=(.185+s*.213,.095,1.274)
        b=(.176+s*.367,.142,1.074+s*.047)
        g=(.123+s*.458,.417,.996+s*.049)
        ball(*a,.113,.109,.11,W,8)
        rod(a,b,.108,blue,10,.098)
        ball(*b,.099,.1,.102,blue,8)
        rod(b,g,.096,blue,10,.069)
        rod(V(b).lerp(V(g),.32),V(b).lerp(V(g),.51),.093,W,10,.088)
        tip=(s*.665,-.437,.064)
        def pole(t):return V(g).lerp(V(tip),t)
        rod(g,tip,.013,S)
        rod(pole(-.093),pole(.086),.031,D,8)
        rod(pole(.12),pole(.34),.016,T)
        rod(pole(.92),pole(.934),.062,D,8)
        ball(*g,.074,.088,.083,D,8)
        ball(g[0]-s*.051,g[1]+.036,g[2]+.019,.033,.051,.04,G,6)
    loft([(.129,-.118,.753,.269,.206),(.142,-.097,.913,.265,.214),(.166,.004,1.117,.212,.177),(.18,.084,1.285,.271,.178),(.184,.111,1.362,.192,.14)],blue,14)
    loft([(.167,.008,1.12,.218,.184),(.18,.085,1.286,.277,.183),(.184,.111,1.362,.195,.143)],W,14)
    rod((.138,.062,.814),(.182,.28,1.337),.014,navy)
    ball(.179,.041,1.339,.221,.216,.113,blue)
    ball(.19,.199,1.449,.148,.149,.154,D,12)
    ball(.19,.193,1.573,.168,.175,.153,W,14)
    ball(.19,.196,1.525,.17,.177,.044,navy,12)
    ball(.19,.338,1.528,.151,.083,.085,D)
    ball(.19,.351,1.53,.141,.081,.067,'0b91c2')
    ball(.152,.426,1.548,.045,.009,.008,I,6)
    for s in (-1,1):rod((.165+s*.135,-.16,1.214),(.185+s*.154,.211,1.349),.034,navy)
    ball(.157,-.183,1.097,.181,.153,.237,D)
    ball(.157,-.299,1.088,.145,.078,.169,navy)
    box(.157,-.376,1.088,.041,.014,.127,T)
    box(.157,-.377,1.088,.12,.014,.039,T)
def chalet():
    box(0,-.92,1.96,11.9,6.76,3.92,beam)
    for j in range(15):box(0,-.92,.54+.239*j,12.04,6.86,.225,[B,oak,'ab6133'][j%3])
    for j in range(9):box(0,-.91,4.12+j*.23,11.8-j*1.27,6.81,.222,oak if j%2 else B)
    for s in (-1,1):
        a,b=sorted([0,s*7])
        h,k=(3.69,6.14) if s<0 else (6.14,3.69)
        for dz,t,c in [(0,.32,beam),(.21,.12,G),(.465,.39,W)]:
            panel(a,b,h+dz,k+dz,-.8,8.4,t,c)
        for x in (1.19,5.69):
            box(s*x,2.69,2.16,.3,.36,3.62,beam)
            rod((s*x,2.73,2.79),(s*(x+.79*(1 if x<2 else -1)),2.73,3.61),.137,beam,4)
        box(s*3.44,2.57,1.96,4.15,.18,2.9,D)
        for j in range(4):
            x=s*(1.93+j*1.01)
            box(x,2.68,1.71,.91,.07,2.16,gold if j%2 else 'ffda88')
            box(x,2.68,3.08,.91,.07,.41,'ffebac')
        for j in range(3):
            box(s*6.045,-3+j*2,2,.12,1.52,1.78,beam)
            box(s*6.11,-3+j*2,2,.05,1.29,1.54,gold)
        box(s*.49,2.63,1.69,.945,.22,2.55,beam)
        box(s*.49,2.75,1.94,.74,.05,1.71,gold)
        box(s*.13,2.82,1.53,.049,.08,.45,S)
        box(s*3.79,4.43,1.43,5,.14,.13,beam)
        for j in range(7):box(s*(1.38+.8*j),4.43,.918,.107,.107,.988,oak)
        box(s*6.18,3.48,1.43,.14,2.04,.13,beam)
        for y in (2.56,3.65):box(s*6.18,y,.918,.107,.107,.988,oak)
    box(0,2.76,3.59,12.34,.29,.28,beam)
    box(0,2.594,4.87,2.12,.13,1.19,beam)
    for x in (-.68,0,.68):box(x,2.68,4.87,.56,.07,1.018,gold)
    box(0,.01,.19,12.72,8.98,.38,G)
    for j in range(9):box(0,2.56+j*.231,.409,12.74,.224,.088,oak)
    box(0,4.74,.121,2.48,.52,.242,B)
    for j in range(9):box(-4,-2.36,4.25+j*.275,1.04,1.1,.269,[S,G,'667588'][j%3])
    box(-4,-2.36,6.67,1.22,1.28,.17,D)
    for x in (2,4.3):box(x,3.4,.68,.16,.53,.49,beam)
    box(3.15,3.4,.93,2.89,.51,.12,B)
    box(3.15,3.19,1.22,2.89,.11,.54,oak)
    for z in (.59,1.65):box(-3.58,3.57,z,3,.18,.135,beam)
    for j in range(8):
        x=-4.79+j*.34
        loft([(x,3.72,.445,.117,.042),(x,3.72,2.21,.116,.041),(x,3.85,2.42,.066,.035)],[A,T,blue,gold][j//2],6)
        box(x,3.77,1.21,.198,.07,.31,D)
def lodge():
    box(0,-.77,.432,24,10.82,.864,G)
    box(0,-.77,3.82,23.62,10.4,5.94,navy)
    for j in range(15):
        x=(j-7)*1.56
        for y in (-6.03,4.49):
            box(x,y,2.01,1.46,.14,2.58,gold if j%4==0 or abs(x)<2 else '4686ac')
            box(x,y,4.83,1.46,.14,2.57,'88cee5' if j%5 else 'ffdb94')
            box(x,y,6.47,1.46,.14,.48,'bce3ed')
    for s in (-1,1):
        for j in range(6):
            box(11.85*s,-5.07+j*1.72,3.78,.11,1.61,5.69,'78b9d3')
        for j in range(8):
            x=s*(.78+j*1.56)
            box(x,4.67,3.62,.148,.28,6.49,oak)
        for z in ((.64,3.42,6.16) if s==1 else ()):box(0,-.77,z,23.94,10.91,.176,D if z!=3.42 else B)
        for x in (3.3,10.1):
            for d in (-1,1):rod((s*x,5.07,.55),(s*x+1.65*d,5.07,6.85),.224,oak,4)
            box(s*x,5.07,.68,.81,.84,1.36,G)
        for x in (.69,2.09):
            box(s*x,4.82,1.76,1.37,.31,3.11,D)
            box(s*x,5,1.76,1.22,.11,2.88,'ffd996')
            box(s*x,5.09,1.76,.073,.08,1.17,beam)
    for a,b,h,k in [(-13,-8,7.14,8.51),(-8,-4,8.51,7.14),(-4,0,7.14,9),(0,4,9,7.14),(4,8,7.14,8.51),(8,13,8.51,7.14)]:
        panel(max(a,-11.8),min(b,11.8),h-1.42,k-1.42,-.77,10.4,2.52,B)
        for dz,t,c in [(-.18,.46,beam),(.12,.2,G),(.36,.28,W)]:panel(a,b,h+dz,k+dz,-.46,13.08,t,c)
        for j in range(5):
            u=(j+.5)/5
            z=h+(k-h)*u-.56
            box(a+(b-a)*u,4.68,(6.52+z)/2,(b-a)/5-.09,.12,max(.11,z-6.52),gold)
    for j in range(3):box(0,5.82-j*.32,.098+j*.186,8.31-j*.32,2.36-j*.64,.196,S)
    for s in (-1,1):
        rod((s*3.46,6.46,.38),(s*3.46,6.46,3.82),.112,D,8)
    for j in range(13):box((j-6)*.66,5.69,3.72,.114,2.52,.25,oak)
    box(0,5.7,3.96,8.82,2.6,.26,G)
    box(0,5.7,4.16,8.8,2.58,.15,W)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def add(o):
    scene.collection.objects.link(o)
    return o
for index,(name,fn,height,limit) in enumerate([('rider-ski',ski,1.72,4500),('landmark-chalet',chalet,6.8,3500),('landmark-lodge',lodge,9.5,4000)]):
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
        size=1.92/max(obj.dimensions) if not row else factor
        factor=size
        o.scale=(size,)*3
        o.location=((index-1)*2.36,0,1.13-row*2.22-height*size/2)
        o.rotation_euler.z=((-.62 if index==0 else .53) if not row else (2.45 if index==0 else -2.52))
cam=add(bpy.data.objects.new('View',bpy.data.cameras.new('View')))
scene.camera=cam
cam.location=(0,-16,4)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=7.15
sun=add(bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN')))
sun.rotation_euler=(.69,-.61,0)
sun.data.energy=2.25
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.32,.46,.65,1)
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.render.resolution_x=1440
scene.render.resolution_y=896
scene.render.resolution_percentage=100
scene.render.filepath=str(root/'src/alpine.png')
bpy.ops.render.render(write_still=True)




