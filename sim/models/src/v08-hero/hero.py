"""Run in Blender alongside winter.py and alpine.py. No writes outside src."""
from pathlib import Path
import bpy, json, struct, bmesh
from mathutils import Matrix as M, Vector as V
from math import *
folder=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
def add(o):
    scene.collection.objects.link(o)
    return o
def source(n):return (folder.parent/(n+'.py')).read_text(encoding='utf-8-sig')
spec=dict(units='meters',up='+Y',forward='+Z',rotation='Right-handed local XYZ radians. Quaternion arrays XYZW. Pose samples are absolute parent-local transforms, interpolate from neutral with slerp and lerp. Keep board_root fixed. Apply whole-rider transforms above armature.',sides='L = positive X on skis, front leg on snowboard (+Z), snowboard chest faces +X.',models={})
def geometry():
    # Tag contiguous sections of the original procedural meshes by their construction step.
    code=source('alpine' if skiMode else 'winter')
    body=code[code.index('def ski()' if skiMode else 'def rider()'):code.index('def chalet()' if skiMode else 'bpy.ops.wm.read_factory_settings')]
    if not skiMode:
        body=body.replace("(-.152,.114*s,.89,.145,.132)","(.046,.284*s,.678,.118,.124),(-.087,.18*s,.774,.117,.117),(-.152,.114*s,.89,.119,.11)")
    keys=[('x=.154*s','board_root'),('ball(x,.026','foot'),('loft([(x+.02','leg'),('ball(*a','upper_arm'),('ball(*b','elbow'),('rod(b,g','forearm'),('rod(g,tip','hand'),('loft([(.129','body'),('ball(.179','chest'),('ball(.19,.199','head'),('for s in (-1,1):rod','chest')] if skiMode else [('last=None','board_root'),('ball(.019','foot'),('loft([(-.04','leg'),('ball(*p','upper_arm'),('ball(*e','elbow'),('rod(e,h','forearm'),('ball(*h','hand'),('loft([(-.151','body'),('ball(-.04','chest'),('ball(.119','head'),('for s in (-1,1):','chest')]
    lines=[]
    for line in body.splitlines():
        for prefix,tag in keys:
            if line.strip().startswith(prefix):
                lines.append(' '*(len(line)-len(line.lstrip()))+"marks.append((len(v),'%s',locals().get('s',0)))"%tag)
        lines.append(line)
    code=code.replace('    start=len(v)','    if n>=8:n=round(n*1.58)\n    start=len(v)')
    env=dict(v=[],f=[],colors=[],marks=[],__file__=__file__)
    exec(code[:code.index('def ski()' if skiMode else 'def tree(')]+'\n'.join(lines),env)
    env['ski' if skiMode else 'rider']()
    global helpers
    helpers=env
    return [env[k] for k in ('v','f','colors','marks')]
def point(p):return V((p[0],-p[1],p[2]))*scale
def gl(p):return [round(t,6) for t in (p.x,p.z,-p.y)]
def bone(key,parent,p,axes):
    piv[key]=point(p)
    hierarchy[key]=dict(parent=parent,pivotXYZ=gl(piv[key]),axes=axes)
    b=arm.edit_bones.new(key)
    b.head=piv[key]
    b.tail=b.head+V((0,0,.095))
    if parent:b.parent=arm.edit_bones[parent]
def detail(env):
    rod,ball,loft,box=[env[k] for k in ('rod','ball','loft','box')]
    dark='172339'; ice='87eaff'; white='f5ffff'; accent='31ddcc'
    shell='1082ee' if skiMode else 'ff5745'
    def tag(k): marks.append((len(v),k,1))
    def back(x,y,z):
        return (.157+x,-.18-y,z) if skiMode else (-.209-y,.04+x,z)
    tag('pack_sway')
    for s in (-1,1):
        for k in range(5):
            a=k*.46-1.15;b=a+.46
            rod(back(s*.125*cos(a),.158,1.09+.159*sin(a)),back(s*.125*cos(b),.158,1.09+.159*sin(b)),.009,'66849b',5)
        rod(back(s*.086,.135,1.26),back(s*.097,.155,1.18),.014,dark)
        rod(back(s*.09,.161,1.245),back(s*.09,.162,1.219),.018,accent,6)
        rod(back(s*.088,.151,.991),back(s*.081,.154,.921),.013,dark)
    rod(back(-.065,.175,1.023),back(.065,.175,1.023),.009,ice)
    tag('hood_tip')
    for i in range(12):
        def hood(t):
            return back(.195*sin(t),-.108+.085*cos(t),1.317+.043*cos(t))
        rod(hood(i*pi/6),hood((i+1)*pi/6),.031,shell,7)
    tag('head')
    cx,cy=(.19,.193) if skiMode else (.111,.108)
    for s in (-1,1):
        ball(cx+.144*s,cy,1.47,.033,.068,.074,dark,7)
        for j in range(2):
            ball(cx+s*(.048+j*.046),cy-.018,1.709-j*.019,.012,.045,.008,'456784',6)
        rod((cx+s*.13,cy+.073,1.57),(cx+s*.105,cy+.155,1.57),.017,dark)
    for j in range(6):
        def lens(k):
            t=(k-3)*.34
            return (cx+sin(t)*.139,cy+.15+.083*cos(t),1.529+.012*sin(t))
        rod(lens(j),lens(j+1),.005,ice,5)
    for s,l in sides:
        tag('foot'+l)
        def boot(u,t,h):
            return (.154*s+u,t,h) if skiMode else (t,.296*s+u,h)
        for z in (.125,.163,.205):
            rod(boot(-.075,.092,z),boot(.075,.092,z),.019,'50647f',6)
            box(*boot(s*.052,.112,z),.04,.04,.022,accent)
        tag('board_root')
        for t in (-.122,.142):
            box(*boot(0,t,.082),.125 if skiMode else .062,.061 if skiMode else .153,.062,dark)
            box(*boot(0,t,.11),.092 if skiMode else .032,.032 if skiMode else .124,.022,accent)
        for j in range(3):
            box(s*.154 if skiMode else 0,s*.56+j*.021,.031 if skiMode else .038,.09 if skiMode else .235,.009,.005,white)
        tag('knee_pad'+l)
        for j in range(3):
            z=.487+j*.041
            if skiMode:
                p=(.154*s+.08,.157+j*.012,z)
            else:p=(.116,.342*s,z)
            loft([(*p,.114,.115),(p[0],p[1],z+.017,.126,.126),(p[0],p[1],z+.035,.115,.115)],'35435a',12)
        a,b,g=[V((q.x,-q.y,q.z))/scale for q in [piv[t+l] for t in ('upper_arm','forearm','hand')]]
        tag('elbow_pad'+l)
        for i in range(3):
            rod(b.lerp(g,i*.081),b.lerp(g,i*.081+.067),.102-i*.003,shell,10,.095-i*.003)
        tag('thumb'+l)
        ball(*(g+V((-.055*s,.045,0) if skiMode else (.055,.035*s,-.03))),.041,.038,.045,dark,7)
        tag('fingers'+l)
        for i in range(4):
            ball(*(g+V(((i-1.5)*.028,.052,-.03) if skiMode else (.063,(i-1.5)*.029,-.049))),.021,.034,.037,'273950',6)
        tag('jacket_hem'+l)
        if skiMode:
            rod((.14+s*.205,.021,.88),(.16+s*.128,.151,1.03),.013,dark)
        else:rod((.006,s*.16,.89),(.118,.05+s*.079,1.048),.012,'ab2632')
    tag('chest')
    for s in (-1,1):
        p=(.18+s*.132,.216,1.312) if skiMode else (.199,.08+s*.124,1.302)
        rod(p,V(p)+V((0,.022,-.119)),.007,white,6)
        ball(*(V(p)+V((0,.022,-.119))),.013,.013,.02,dark,6)

def rig():
    bpy.context.view_layer.objects.active=rigObj
    bpy.ops.object.mode_set(mode='EDIT')
    bone('board_root',None,(0,0,0),'fixed')
    bone('hips','board_root',(.13,-.1,.846) if skiMode else (-.15,0,.846),'translate Y for compression with leg IK')
    bone('spine_01','hips',(.15,-.03,.99) if skiMode else (-.08,.03,.99),'X pitch, Z lean, Y twist')
    bone('spine_02','spine_01',(.155,0,1.055) if skiMode else (-.05,.04,1.055),'X,Z,Y')
    bone('spine_03','spine_02',(.165,.026,1.122) if skiMode else (-.02,.05,1.122),'X,Z,Y')
    bone('chest','spine_03',(.17,.04,1.18) if skiMode else (.01,.06,1.18),'Y twist, X pitch, Z lean')
    bone('neck_01','chest',(.19,.14,1.36) if skiMode else (.1,.1,1.36),'X pitch')
    bone('hood_tip','chest',(.17,-.06,1.31) if skiMode else (-.15,.055,1.31),'X,Z')
    bone('pack_sway','chest',(.16,-.14,1.22) if skiMode else (-.2,.04,1.22),'Z,X')
    bone('neck_02','neck_01',(.19,.16,1.41) if skiMode else (.11,.11,1.41),'Y,X')
    bone('head','neck_02',(.19,.18,1.46) if skiMode else (.11,.11,1.46),'Y look, X pitch')
    for s,l in sides:
        if skiMode:
            x=s*.154
            a,b,g=(.185+s*.213,.095,1.274),(.176+s*.367,.142,1.074+s*.047),(.123+s*.458,.417,.996+s*.049)
            hip,knee,ankle=(.13+s*.109,-.104,.83),(x+.087,.188,.564),(x+.02,0,.245)
        else:
            a,b,g=(.061,.085+s*.195,1.274),(.116,.085+s*.437,1.084+.063*s),(.293,.075+s*.626,.995+.106*s)
            hip,knee,ankle=(-.152,.114*s,.85),(.128,.344*s,.56),(-.035,.296*s,.19)
        bone('clavicle'+l,'chest',tuple(V(a).lerp(((.18,.08,1.28) if skiMode else (.06,.08,1.28)),.63)),'Y,Z' if skiMode else 'Y,X')
        bone('upper_arm'+l,'clavicle'+l,a,'Z,X' if skiMode else 'X,Z')
        bone('forearm'+l,'upper_arm'+l,b,'X,Y' if skiMode else 'Z,Y')
        bone('hand'+l,'forearm'+l,g,'X pole pitch, Y sweep')
        bone('thigh'+l,'hips',hip,'X flex, Z lateral' if skiMode else 'Z flex, X lateral')
        bone('shin'+l,'thigh'+l,knee,'X flex' if skiMode else 'Z flex')
        bone('foot'+l,'shin'+l,ankle,'cancel parent rotation, lock ankle')
        bone('fingers'+l,'hand'+l,g,'X curl')
        bone('thumb'+l,'hand'+l,g,'Z curl')
        bone('elbow_pad'+l,'forearm'+l,b,'Y twist')
        bone('knee_pad'+l,'shin'+l,knee,'Y twist')
        bone('toe'+l,'foot'+l,(x,.081,.11) if skiMode else (.088,.296*s,.11),'X or Z; fixed while strapped')
        bone('jacket_hem'+l,'hips',hip,'Z,X')
    bpy.ops.object.mode_set(mode='OBJECT')
def blend(a,b,t):
    t=max(0,min(1,t))
    return {a:1-t,b:t}
def weights():
    groups={k:obj.vertex_groups.new(name=k) for k in piv}
    for (start,tag,s),(end,_,_) in zip(marks,marks[1:]+[(len(v),'',0)]):
        l='_L' if s>0 else '_R'
        for i in range(start,end):
            z=v[i].z
            if tag=='leg':
                if z>.71:w=blend('thigh'+l,'hips',(z-.71)/.18)
                elif z<.33:w=blend('foot'+l,'shin'+l,(z-.16)/.17)
                else:w=blend('shin'+l,'thigh'+l,(z-.47)/.18)
            elif tag=='body':
                w=blend('hips','spine_01',(z-.85)/.22) if z<1.07 else blend('spine_01','chest',(z-1.07)/.16)
            elif tag=='elbow':w=blend('upper_arm'+l,'forearm'+l,.5)
            elif tag=='upper_arm':w=blend('clavicle'+l,'upper_arm'+l,min(1,.65+(v[i]*scale-piv['upper_arm'+l]).length*2.4))
            elif tag=='head':w=blend('neck_01','head',(z-1.32)/.105)
            else:w={tag if tag in piv else tag+l:1}
            if tag=='body':
                chain=['hips','spine_01','spine_02','spine_03','chest']
                t=max(0,min(3.999,(z-.84)*10.5))
                w=blend(chain[int(t)],chain[int(t)+1],t%1)
                if z<.82:w=blend('hips','jacket_hem'+('_L' if (v[i].x>.13 if skiMode else v[i].y<0) else '_R'),.38)
            if tag=='foot' and (-v[i].y if skiMode else v[i].x)>.09:w=blend('foot'+l,'toe'+l,.65)
            if tag=='chest' and z<1.225 and (v[i].y>.15 if skiMode else v[i].x<-.16):w={'pack_sway':1}
            if tag=='head' and z<1.425:w=blend('neck_01','neck_02',.65)
            assert abs(sum(w.values())-1)<1e-6
            for k,t in w.items():
                if t>0:groups[k].add([i],t,'REPLACE')
    obj.parent=rigObj
    obj.modifiers.new('Skin','ARMATURE').object=rigObj
    assert all(len(a.groups)>0 for a in m.vertices)
def pose(j):
    # Construct target transforms in armature space with analytic two-link leg IK.
    lean=j==1
    tuck=j>=2
    def rot(axis,angle):return M.Rotation(radians(angle),3,axis)
    X=lambda a:rot('X',a)
    Y=lambda a:rot('Y',a)
    Z=lambda a:rot('Z',a)
    target={}
    def put(k,r=None,pos=None):
        par=hierarchy[k]['parent']
        P=target.get(par,M.Identity(4))
        R=P.to_3x3() if r is None else r
        q=R.to_4x4()
        q.translation=(P@piv[k] if pos is None else pos)-R@piv[k]
        target[k]=q
        return R
    put('board_root')
    offset=V((-.215,.025,-.123) if lean else ((0,.043,-.175) if skiMode else (-.05,0,-.166)) if tuck else (0,0,0))
    if j==3 and not skiMode:offset=V((-.06,0,-.371))
    put('hips',pos=piv['hips']+offset)
    r=put('spine_01',Y(-18)@Z(12) if lean else (X(28) if skiMode else Y(39 if j==3 else 23)@X(12)) if tuck else X(0))
    for k,t in [('spine_01',.38),('spine_02',.7),('spine_03',1)]:
        put(k,X(0).lerp(r,t))
    r=put('chest',r@(Z(9) if lean else X(12) if tuck else X(0)))
    n=put('neck_01',r@Y(-19 if tuck and not skiMode else 0)@X(-23 if tuck and skiMode else 0))
    put('neck_02')
    put('head',n@Z(9 if lean else 0)@X(-9 if tuck else 0))
    for s,l in sides:
        put('clavicle'+l)
        u=put('upper_arm'+l,r@((Y(-s*14) if skiMode else X(-s*22)) if lean else (X(-35)@Z(-s*23) if skiMode else X(s*34)@Z(-21)) if tuck else X(0)))
        put('forearm'+l,u@((X(-42)@Z(-s*15) if skiMode else Z(-s*38)) if tuck else X(0)))
        if tuck and not skiMode:
            a,b,c=[piv[k+l] for k in ('upper_arm','forearm','hand')]
            put('upper_arm'+l,(b-a).rotation_difference(V((.85,-s*.76,-.44))).to_matrix())
            put('forearm'+l,(c-b).rotation_difference(V((.95,s*.28,.16))).to_matrix())
        put('hand'+l,Z(-s*33 if tuck or lean else 0)@X(31 if tuck else 33 if lean else 0) if skiMode else None)
        a,b,c=[piv[k+l] for k in ('thigh','shin','foot')]
        d=a+offset
        axis=(c-d).normalized()
        length=(c-d).length
        along=((b-a).length_squared-(c-b).length_squared+length**2)/(2*length)
        bend=(b-a)-axis*(b-a).dot(axis)
        mid=d+axis*along+bend.normalized()*sqrt(max(0,(b-a).length_squared-along**2))
        put('thigh'+l,(b-a).rotation_difference(mid-d).to_matrix(),d)
        put('shin'+l,(c-b).rotation_difference(c-mid).to_matrix(),mid)
        put('foot'+l,X(0),c)
    if j==3:
        for s,l in sides:
            a=target['clavicle'+l]@piv['upper_arm'+l]
            b=piv['forearm'+l]
            g=piv['hand'+l]
            if not skiMode and s<0:
                axis=(V((.15,0,.08))-a).normalized()
                put('upper_arm'+l,(b-piv['upper_arm'+l]).rotation_difference(axis).to_matrix())
                put('forearm'+l,(g-b).rotation_difference(axis).to_matrix())
                put('hand'+l)
            elif skiMode:
                put('hand'+l,Z(-s*32)@X(49))
    for k in piv:
        if k not in target:put(k)
    if j==3 and not skiMode:print('reach',target['hand_R']@piv['hand_R'],flush=True)
    samples={}
    for k,q in target.items():
        b=rigObj.pose.bones[k]
        B=b.bone.matrix_local
        parent=hierarchy[k]['parent']
        local=(target[parent]@arm.bones[parent].matrix_local).inverted()@q@B if parent else q@B
        b.matrix_basis=B.inverted()@target.get(parent,M.Identity(4)).inverted()@q@B
        if parent:
            t,quat,_=local.decompose()
            samples[k]=[round(x,6) for x in (*t,quat.x,quat.y,quat.z,quat.w)]
    bpy.context.view_layer.update()
    for k,q in target.items():assert (rigObj.pose.bones[k].head-q@piv[k]).length<1e-5,k
    return samples

sides=((1,'_L'),(-1,'_R'))
for skiMode,name in enumerate(('rider-snowboard','rider-ski')):
    bpy.ops.object.select_all(action='DESELECT')
    v,f,colors,marks=geometry()
    scale=1.72/max(p.z for p in v)
    arm=bpy.data.armatures.new(name+'Rig')
    rigObj=add(bpy.data.objects.new(name+'Rig',arm))
    piv,hierarchy={},{}
    rig()
    detail(helpers)
    for (lo,tag,s),(hi,_,_) in zip(marks,marks[1:]):
        if tag=='leg':
            for a in v[lo:hi]:
                if .61<a.z<.81 and not skiMode:
                    a.z+=(a.x-(.046 if a.z<.71 else -.087))*.56
    m=bpy.data.meshes.new(name)
    m.from_pydata([p*scale for p in v],[],f)
    bm=bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    assert all(e.is_manifold for e in bm.edges)
    bm.to_mesh(m)
    bm.free()
    color=m.color_attributes.new(name='Tint',type='BYTE_COLOR',domain='CORNER')
    for face,c in zip(m.polygons,colors):
        face.use_smooth=len(face.vertices)==4 and min(m.vertices[i].co.z for i in face.vertices)>.09
        for l in face.loop_indices:color.data[l].color_srgb=(*[x/255 for x in bytes.fromhex(c)],1)
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(1,1,1,1)
    mat.roughness=.46
    m.materials.append(mat)
    obj=add(bpy.data.objects.new(name,m))
    weights()
    bpy.context.view_layer.objects.active=obj
    obj.select_set(True)
    crease=m.attributes.new('crease_edge','FLOAT','EDGE')
    for e in m.edges:
        a,b=[m.vertices[i].co for i in e.vertices]
        crease.data[e.index].value=1 if max(a.z,b.z)<.105 else .59 if (a-b).length>.12 else .24
    mod=obj.modifiers.new('Tailoring','SUBSURF')
    mod.levels=1
    bpy.ops.object.modifier_move_up(modifier=mod.name)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    m=obj.data
    high=max(a.co.z for a in m.vertices)
    for a in m.vertices:
        if a.co.z>1.6:a.co.z+=(1.72-high)*(a.co.z-1.6)/(high-1.6)
    for face in m.polygons:face.use_smooth=True
    assert all(any(g.group==k and g.weight>0 for a in m.vertices for g in a.groups) for k in range(len(piv)))
    obj.select_set(True)
    rigObj.select_set(True)
    path=folder/(name+'-hd.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),use_selection=True,export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True,export_animations=False,export_skins=True)
    raw=path.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
    size=struct.unpack_from('<I',raw,12)[0]
    data=json.loads(raw[20:20+size])
    [prim]=data['meshes'][0]['primitives']
    acc=data['accessors']
    bb=acc[prim['attributes']['POSITION']]
    count=acc[prim['indices']]['count']//3
    print('CHECK',name,count,len(raw),bb['min'],bb['max'],flush=True)
    assert 25000<=count<=36000 and len(raw)<2200000 and abs(bb['min'][1])<1e-5 and abs(bb['max'][1]-1.72)<1e-5
    assert {'COLOR_0','JOINTS_0','WEIGHTS_0'}<=set(prim['attributes'])
    [skin]=data['skins']
    nodes=data['nodes']
    assert len(skin['joints'])==len(piv) and {nodes[i]['name'] for i in skin['joints']}==set(piv)
    assert acc[skin['inverseBindMatrices']]['count']==len(piv)
    assert any(n.get('skin')==0 and n.get('mesh')==0 for n in nodes)
    def read(key):
        a=acc[prim['attributes'][key]]
        buf=data['bufferViews'][a['bufferView']]
        fmt='<4'+{5126:'f',5121:'B',5123:'H'}[a['componentType']]
        offset=28+size+buf.get('byteOffset',0)+a.get('byteOffset',0)
        for i in range(a['count']):yield struct.unpack_from(fmt,raw,offset+i*buf.get('byteStride',struct.calcsize(fmt)))
    for ids,w in zip(read('JOINTS_0'),read('WEIGHTS_0')):
        assert max(ids)<len(piv) and min(w)>=0 and abs(sum(w)-1)<1e-5
    for i in skin['joints']:
        node=nodes[i]
        h=hierarchy[node['name']]
        h['restLocal']=node.get('translation',[0,0,0])+node.get('rotation',[0,0,0,1])
        if h['parent']:assert i in next(n for n in nodes if n.get('name')==h['parent'])['children']
    poses={}
    spec['models'][name]=dict(bones=hierarchy,poses=poses)
    mat.use_nodes=True
    nt=mat.node_tree
    nt.links.new(nt.nodes.new('ShaderNodeVertexColor').outputs[0],nt.nodes.get('Principled BSDF').inputs[0])
    for j,key in enumerate(('neutral','carve','tuck','air')):
        poses[key]=pose(j)
        if not j:
            for k,trs in poses[key].items():
                assert max(abs(a-b) for a,b in zip(trs,hierarchy[k]['restLocal']))<.0001,(k,trs,hierarchy[k])
        dep=bpy.context.evaluated_depsgraph_get()
        mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(dep))
        err=max((a.co-b.co).length for a,b in zip(mesh.vertices,m.vertices) if not j or obj.vertex_groups[b.groups[0].group].name=="board_root")
        print('CHECK',key,err,min(a.co.z for a in mesh.vertices),flush=True)
        assert err<.00001 and min(a.co.z for a in mesh.vertices)>-1e-5
        o=add(bpy.data.objects.new(key,mesh))
        o.location=((j-1.5)*2.23,0,.15-skiMode*2.03)
        o.rotation_euler.z=([2.56,.46,-1.03,1.28] if skiMode else [1.16,-2.47,-.54,-1.32])[j]
    pose(0)
    obj.hide_render=True
    rigObj.hide_render=True
(folder/'rig-spec-v2.json').write_text(json.dumps(spec,indent=2),encoding='utf8')
cam=add(bpy.data.objects.new('View',bpy.data.cameras.new('View')))
scene.camera=cam
cam.location=(0,-16,2)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=9.05
sun=add(bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN')))
sun.rotation_euler=(.69,-.61,0)
sun.data.energy=2.25
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.32,.46,.65,1)
scene.render.engine='CYCLES'
scene.cycles.samples=5
scene.cycles.use_denoising=True
scene.render.resolution_x=2048
scene.render.resolution_y=1024
scene.render.resolution_percentage=100
scene.render.filepath=str(folder/'rider-hd-poses.png')
bpy.ops.render.render(write_still=True)








