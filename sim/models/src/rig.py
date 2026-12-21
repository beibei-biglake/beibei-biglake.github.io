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
def source(n):return (folder/(n+'.py')).read_text(encoding='utf-8-sig')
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
    env=dict(v=[],f=[],colors=[],marks=[],__file__=__file__)
    exec(code[:code.index('def ski()' if skiMode else 'def tree(')]+'\n'.join(lines),env)
    env['ski' if skiMode else 'rider']()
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
def rig():
    bpy.context.view_layer.objects.active=rigObj
    bpy.ops.object.mode_set(mode='EDIT')
    bone('board_root',None,(0,0,0),'fixed')
    bone('hips','board_root',(.13,-.1,.846) if skiMode else (-.15,0,.846),'translate Y for compression with leg IK')
    bone('spine','hips',(.15,-.03,.99) if skiMode else (-.08,.03,.99),'X pitch, Z lean, Y twist')
    bone('chest','spine',(.17,.04,1.18) if skiMode else (.01,.06,1.18),'Y twist, X pitch, Z lean')
    bone('neck','chest',(.19,.14,1.36) if skiMode else (.1,.1,1.36),'X pitch')
    bone('head','neck',(.19,.18,1.46) if skiMode else (.11,.11,1.46),'Y look, X pitch')
    for s,l in sides:
        if skiMode:
            x=s*.154
            a,b,g=(.185+s*.213,.095,1.274),(.176+s*.367,.142,1.074+s*.047),(.123+s*.458,.417,.996+s*.049)
            hip,knee,ankle=(.13+s*.109,-.104,.83),(x+.087,.188,.564),(x+.02,0,.245)
        else:
            a,b,g=(.061,.085+s*.195,1.274),(.116,.085+s*.437,1.084+.063*s),(.293,.075+s*.626,.995+.106*s)
            hip,knee,ankle=(-.152,.114*s,.85),(.128,.344*s,.56),(-.035,.296*s,.19)
        bone('shoulder'+l,'chest',tuple(V(a).lerp(((.18,.08,1.28) if skiMode else (.06,.08,1.28)),.63)),'Y,Z' if skiMode else 'Y,X')
        bone('upper_arm'+l,'shoulder'+l,a,'Z,X' if skiMode else 'X,Z')
        bone('forearm'+l,'upper_arm'+l,b,'X,Y' if skiMode else 'Z,Y')
        bone('hand'+l,'forearm'+l,g,'X pole pitch, Y sweep')
        bone('thigh'+l,'hips',hip,'X flex, Z lateral' if skiMode else 'Z flex, X lateral')
        bone('shin'+l,'thigh'+l,knee,'X flex' if skiMode else 'Z flex')
        bone('foot'+l,'shin'+l,ankle,'cancel parent rotation, lock ankle')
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
                w=blend('hips','spine',(z-.85)/.22) if z<1.07 else blend('spine','chest',(z-1.07)/.16)
            elif tag=='elbow':w=blend('upper_arm'+l,'forearm'+l,.5)
            elif tag=='upper_arm':w=blend('shoulder'+l,'upper_arm'+l,min(1,.65+(v[i]*scale-piv['upper_arm'+l]).length*2.4))
            elif tag=='head':w=blend('neck','head',(z-1.32)/.105)
            else:w={tag if tag in piv else tag+l:1}
            assert abs(sum(w.values())-1)<1e-6
            for k,t in w.items():
                if t>0:groups[k].add([i],t,'REPLACE')
    obj.parent=rigObj
    obj.modifiers.new('Skin','ARMATURE').object=rigObj
    assert all(len(a.groups)>0 for a in m.vertices)
def pose(j):
    # Construct target transforms in armature space with analytic two-link leg IK.
    lean=j==1
    tuck=j==2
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
    put('hips',pos=piv['hips']+offset)
    r=put('spine',Y(-18)@Z(12) if lean else (X(28) if skiMode else Y(23)@X(12)) if tuck else X(0))
    r=put('chest',r@(Z(9) if lean else X(12) if tuck else X(0)))
    n=put('neck',r@Y(-19 if tuck and not skiMode else 0)@X(-23 if tuck and skiMode else 0))
    put('head',n@Z(9 if lean else 0)@X(-9 if tuck else 0))
    for s,l in sides:
        put('shoulder'+l)
        u=put('upper_arm'+l,r@((Y(-s*14) if skiMode else X(-s*22)) if lean else (X(-35)@Z(-s*23) if skiMode else X(s*34)@Z(-21)) if tuck else X(0)))
        put('forearm'+l,u@((X(-42)@Z(-s*15) if skiMode else Z(-s*38)) if tuck else X(0)))
        if tuck and not skiMode:
            a,b,c=[piv[k+l] for k in ('upper_arm','forearm','hand')]
            put('upper_arm'+l,(b-a).rotation_difference(V((.85,-s*.76,-.44))).to_matrix())
            put('forearm'+l,(c-b).rotation_difference(V((.95,s*.28,.16))).to_matrix())
        put('hand'+l,X(38 if tuck else 33 if lean else 0) if skiMode else None)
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
    arm=bpy.data.armatures.new(name+'Rig')
    rigObj=add(bpy.data.objects.new(name+'Rig',arm))
    piv,hierarchy={},{}
    rig()
    weights()
    obj.select_set(True)
    rigObj.select_set(True)
    path=folder/(name+'-rigged.glb')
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
    assert count<=4500 and len(raw)<350000 and abs(bb['min'][1])<1e-5 and abs(bb['max'][1]-1.72)<1e-5
    assert {'COLOR_0','JOINTS_0','WEIGHTS_0'}<=set(prim['attributes'])
    [skin]=data['skins']
    nodes=data['nodes']
    assert len(skin['joints'])==20 and {nodes[i]['name'] for i in skin['joints']}==set(piv)
    assert acc[skin['inverseBindMatrices']]['count']==20
    assert any(n.get('skin')==0 and n.get('mesh')==0 for n in nodes)
    def read(key):
        a=acc[prim['attributes'][key]]
        buf=data['bufferViews'][a['bufferView']]
        fmt='<4'+{5126:'f',5121:'B',5123:'H'}[a['componentType']]
        offset=28+size+buf.get('byteOffset',0)+a.get('byteOffset',0)
        for i in range(a['count']):yield struct.unpack_from(fmt,raw,offset+i*buf.get('byteStride',struct.calcsize(fmt)))
    for ids,w in zip(read('JOINTS_0'),read('WEIGHTS_0')):
        assert max(ids)<20 and min(w)>=0 and abs(sum(w)-1)<1e-5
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
    for j,key in enumerate(('neutral','carve','tuck')):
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
        o.location=((j-1)*2.28,0,.15-skiMode*2.03)
        o.rotation_euler.z=([-.76,.46,-1.03] if skiMode else [-.67,-2.47,-.54])[j]
    pose(0)
    obj.hide_render=True
    rigObj.hide_render=True
(folder/'rig_spec.json').write_text(json.dumps(spec,indent=2),encoding='utf8')
cam=add(bpy.data.objects.new('View',bpy.data.cameras.new('View')))
scene.camera=cam
cam.location=(0,-16,2)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'
cam.data.ortho_scale=6.84
sun=add(bpy.data.objects.new('Key',bpy.data.lights.new('Key','SUN')))
sun.rotation_euler=(.69,-.61,0)
sun.data.energy=2.25
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get("Background").inputs[0].default_value=(.32,.46,.65,1)
scene.render.engine='CYCLES'
scene.cycles.samples=5
scene.cycles.use_denoising=True
scene.render.resolution_x=1152
scene.render.resolution_y=728
scene.render.resolution_percentage=100
scene.render.filepath=str(folder/'rigged-poses.png')
bpy.ops.render.render(write_still=True)






