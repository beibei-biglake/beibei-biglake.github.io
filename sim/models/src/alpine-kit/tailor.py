"""Geometric tools for the ski suits. Right handed coordinates in metres,
Y up, Z towards the tips. Same bone hierarchy as rig-spec.json.
Run build.py in Blender, without setting up a UI or add-ons.
"""
from pathlib import Path
from math import *
from mathutils import Vector as V, Matrix as M
from mathutils.bvhtree import BVHTree
from functools import lru_cache
import json, struct, bpy, numpy as np

HERE = Path(__file__).resolve().parent
MODELS = HERE.parent.parent
UP, X, Z=V((0,1,0)),V((1,0,0)),V((0,0,1))
TEXTILE, SHELL, WEBBING, HELMET, MIRROR, RUBBER, METAL, TAPE, KNIT, TRIM, STITCH, EMBLEM, VENT = range(1,14)

def sat(x):
    return min(1,max(0,x))

def eased(v):
    t=sat(v)
    return t*t*(3-2*t)

def blend(a,b,w):
    v=sat(w)
    return {a:1-v,b:v} if a!=b else {a:1}

def power(x,p):
    return copysign(abs(x)**p,x)

def rot(theta):
    return M.Rotation(theta,3,'Y')

def frame(direction,across=X):
    u=direction.normalized()
    b=across.cross(u)
    if b.length<.001:b=u.orthogonal()
    b.normalize()
    return u.cross(b).normalized(),u,b

def oval(a,r,w,e=1):
    return power(cos(a),e)*r,power(sin(a),e)*w

@lru_cache(maxsize=512)
def color(mat):
    if isinstance(mat,str): mat=(mat,TEXTILE)
    v,tag=mat
    rgb=[]
    for i in (0,2,4):
        x=int(v[i:i+2],16)/255
        rgb.append(x/12.92 if x<.04045 else pow((x+.055)/1.055,2.4))
    return (*rgb,1),tag

class Suit:
    def __init__(self,ski):
        self.ski=ski
        self.name='rider-ski' if ski else 'rider-snowboard'
        self.skeleton=json.loads((MODELS/'rig-spec.json').read_text(encoding='utf-8-sig'))['models'][self.name]['bones']
        self.keys=list(self.skeleton)
        self.idx={k:i for i,k in enumerate(self.keys)}
        self.P={}
        for name,item in self.skeleton.items():
            point=V(item['restLocal'][:3])+self.P.get(item['parent'],V((0,0,0)))
            self.P[name]=point
            assert (V(item['pivotXYZ'])-point).length<.00002
        self.fit_skeleton()
        self.pos=[];self.tint=[];self.tris=[];self.kit=[]
        self.indices=[];self.weights=[]
        self.left=X.copy() if ski else -Z
        self.front=Z.copy() if ski else X.copy()
        # Contrasting warm and cool mountain palettes.
        self.shell=('167BC3' if ski else 'E3432C',SHELL)
        self.deep=('124A86' if ski else '9F2527',SHELL)
        self.bright=('45DBD5' if ski else 'FFAB3B',SHELL)
        self.tape=('A4FAF5' if ski else 'FFEEC1',TAPE)
        self.ice=('D7EDF2' if ski else 'FFF1D8',SHELL)
        self.navy=('182D45',SHELL)
        self.black=('0F1A2A',RUBBER)
        self.strap=('18273A',WEBBING)
        self.metal=('93ADBB',METAL)
        self.part=0
        # Dye numbers let the NPC wardrobe recolour cloth without turning
        # buckles, gloves, reflective tape or woven zips the same colour.
        self.dyes={self.shell:1,self.deep:2,self.bright:3,self.ice:4,
                   self.tape:5,self.navy:6,self.strap:7}

    def fit_skeleton(self):
        # The motion reference was sketched in a partial turn. Author an
        # actual neutral bind, with an equal reach on either side, retaining
        # the 37 names and hierarchy so local rotations can be retargeted.
        p=self.P
        if self.ski:
            for key in ['hips','spine_01','spine_02','spine_03','chest',
                        'neck_01','neck_02','head','hood_tip','pack_sway']:
                p[key].x=0
        for sign,side in [(1,'_L'),(-1,'_R')]:
            if self.ski:
                for joint,x in [('thigh',.109),('shin',.159),('foot',.154),
                                ('clavicle',.088),('upper_arm',.213)]:
                    p[joint+side].x=x*sign
                p['forearm'+side]=V((.373*sign,1.012,.148))
                p['hand'+side]=V((.449*sign,.939,.411))
            else:
                elbow=p['forearm'+side]
                lower=(p['hand'+side]-elbow).normalized()
                upper=(elbow-p['upper_arm'+side]).normalized()
                p['forearm'+side]=p['upper_arm'+side]+upper*.335
                p['hand'+side]=p['forearm'+side]+lower*.295
            for key,joint in [('fingers','hand'),('thumb','hand'),('elbow_pad','forearm'),
                              ('knee_pad','shin'),('jacket_hem','thigh')]:
                p[key+side]=p[joint+side].copy()
        for name,item in self.skeleton.items():
            local=p[name]-p.get(item['parent'],V((0,0,0)))
            item['restLocal'][:3]=list(local)

    def vert(self,p,paint,weights):
        if isinstance(weights,str):weights={weights:1.}
        pairs=sorted([(self.idx[b],w) for b,w in weights.items() if w>1e-6],key=lambda a:-a[1])
        assert 0<len(pairs)<=4
        total=sum(w for i,w in pairs)
        pairs.extend([(0,0)]*(4-len(pairs)))
        self.indices.append([i for i,w in pairs])
        self.weights.append([w/total for i,w in pairs])
        tint,tag=color(paint)
        dye=self.dyes.get(paint,0)
        if self.part==7 and tag==HELMET:
            dye=8 if tint[0]>.8 and tint[1]>.8 else (9 if max(tint[:3])>.44 else 10)
        if self.part==4 and tag==TEXTILE:dye=11
        if self.part==8 and tag==TEXTILE:dye=12
        self.kit.append([tag,255,dye,self.part])
        self.tint.append(tint)
        self.pos.append(tuple(p))
        return len(self.pos)-1

    def panel(self,rows,paint,bone,loop=True,caps=True,flip=False):
        # Along a section, angles run from +X towards +Z. Consecutive
        # sections advance upwards or along a swept centreline.
        m=len(rows);n=len(rows[0])
        start=len(self.pos)
        def face(a,b,c):
            self.tris.append((a,c,b) if flip else (a,b,c))
        for i,row in enumerate(rows):
            assert len(row)==n
            for j,p in enumerate(row):
                col=paint(i,j,p) if callable(paint) else paint
                w=bone(i,j,p) if callable(bone) else bone
                self.vert(p,col,w)
        for i in range(m-1):
            for j in range(n if loop else n-1):
                a=start+i*n+j; b=start+i*n+(j+1)%n
                face(a,a+n,b)
                face(a+n,b+n,b)
        if caps and loop:
            for i,reverse in ((0,False),(m-1,True)):
                p0=start+i*n
                # Independent cap normals retain scraped ice, cuff and buckle edges.
                center=sum((V(p) for p in rows[i]),V((0,0,0)))/n
                def emit(p,k):
                    src=p0+k
                    self.pos.append(tuple(p));self.tint.append(self.tint[src])
                    self.kit.append(self.kit[src].copy())
                    self.indices.append(self.indices[src]);self.weights.append(self.weights[src])
                    return len(self.pos)-1
                c=emit(center,0)
                ring=[emit(p,j) for j,p in enumerate(rows[i])]
                for j,a in enumerate(ring):
                    b=ring[(j+1)%n]
                    if reverse:face(c,b,a)
                    else:face(c,a,b)

    def loft(self,steps,paint,bone,n=24,axes=None,e=1,distort=None,caps=True):
        side,up,front=axes or (X,UP,Z)
        rows=[]
        for i,(p,r,w) in enumerate(steps):
            row=[]
            for j in range(n):
                a=2*pi*j/n
                u,v=oval(a,r,w,e)
                point=V(p)+side*u+front*v
                if distort:point=distort(point,i,a,u,v)
                row.append(point)
            rows.append(row)
        self.panel(rows,paint,bone,caps=caps)

    def cord(self,points,r,paint,bone,n=7,closed=False):
        line=list(map(V,points))
        along=(line[1]-line[0]).normalized()
        u=along.orthogonal().normalized()
        rows=[]
        for i,point in enumerate(line):
            before=line[i-1] if i or closed else point
            after=line[(i+1)%len(line)] if i+1<len(line) or closed else point
            u,along,z=frame(after-before,u)
            width=r(i) if callable(r) else r
            rows.append([point+u*(width*cos(j*tau/n))+z*(width*sin(j*tau/n)) for j in range(n)])
        if closed:rows.append(rows[0])
        self.panel(rows,paint,bone,caps=not closed)

    def ball(self,center,size,paint,bone,n=16,k=8,axes=None,e=1):
        u,h,d=size
        side,up,front=axes or (X,UP,Z)
        rings=[]
        for i in range(k+1):
            a=1.5625*(i*2/k-1)
            radius=power(cos(a),e)
            rings.append((V(center)+up*h*power(sin(a),e),radius*u,radius*d))
        self.loft(rings,paint,bone,n,(side,up,front),e,caps=False)

    def pad(self,center,size,paint,bone,axes=None,bevel=.003,n=12,e=.27):
        u,h,d=(x*.5 for x in size)
        side,up,front=axes or (X,UP,Z)
        b=min(bevel,min(u,h,d)*.76)
        c=V(center)
        self.loft([(c-up*h,u-b,d-b),(c-up*(h-b),u,d),
                   (c+up*(h-b),u,d),(c+up*h,u-b,d-b)],paint,bone,n,(side,up,front),e)

    def tape_on(self,pts,across,w,paint,bone,normal=None):
        rows=[]
        for i,p in enumerate(pts):
            width=w(i) if callable(w) else w
            d=(across(i) if callable(across) else across)*(.5*width)
            rows.append([p-d,p+d])
        invert=False
        if normal:
            invert=(V(pts[1])-V(pts[0])).cross(rows[0][1]-rows[0][0]).dot(normal)<0
        self.panel(rows,paint,bone,loop=False,caps=False,flip=invert)

    def bake(self,samples):
        # Blender area normals for shared rings. The vertices of hard
        # caps are split so a buckle face doesn't shade like a sphere.
        m=bpy.data.meshes.new(self.name)
        m.from_pydata(self.pos,[],self.tris)
        m.update()
        normal=np.empty(3*len(self.pos),dtype=np.float32)
        m.vertices.foreach_get('normal',normal)
        normal=normal.reshape(-1,3)
        lengths=np.linalg.norm(normal,axis=1)
        assert np.isfinite(normal).all()
        assert lengths.min()>.95, (lengths.min(),np.where(lengths<.9)[0][:12])
        if samples:
            tree=BVHTree.FromPolygons(self.pos,self.tris,all_triangles=True)
            rays=[]
            for k in range(samples):
                v=(k+.5)/samples
                a=k*2.39996322972865
                rays.append((sqrt(v)*cos(a),sqrt(v)*sin(a),sqrt(1-v)))
            total=0
            for i,pt in enumerate(self.pos):
                n=V(normal[i])
                tangent=n.orthogonal().normalized()
                b=n.cross(tangent)
                start=V(pt)+n*.002
                occluded=0
                for x,y,z in rays:
                    direction=n*z+tangent*x+b*y
                    hit=tree.ray_cast(start,direction,.16)[3]
                    if hit is not None:
                        occluded+=1-eased(hit/.16)
                f=1-.823*(occluded/samples)
                self.kit[i][1]=round(f*255)
                total+=f
            print(self.name,'indirect visibility',round(total/len(self.pos),3),flush=True)
        bpy.data.meshes.remove(m)
        return normal

    def export(self,output,samples=0):
        # Single primitive, with a compact material index, local occlusion
        # and dye and garment identifiers in one normalized, four-byte custom attribute.
        normal=self.bake(samples)
        views=[];accessors=[];binary=bytearray()
        def accessor(values,kind='VEC3',fmt=5126,normalized=False,bounds=False):
            dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[fmt]
            raw=np.asarray(values,dtype=dtype)
            entry=dict(bufferView=len(views),componentType=fmt,type=kind,count=len(raw))
            if normalized:entry['normalized']=True
            if bounds:
                entry['min']=raw.min(axis=0).tolist()
                entry['max']=raw.max(axis=0).tolist()
            views.append(dict(buffer=0,byteOffset=len(binary),byteLength=raw.nbytes))
            accessors.append(entry)
            binary.extend(raw.tobytes())
            while len(binary)%4:binary.append(0)
            return len(accessors)-1
        colors=np.rint(np.array(self.tint)*65535)
        weights=np.rint(np.array(self.weights)*65535)
        weights[:,0]+=65535-weights.sum(axis=1)
        assert np.min(weights)>=0 and np.max(weights)<=65535
        attrs={
            'POSITION':accessor(self.pos,bounds=True),
            'NORMAL':accessor(normal),
            'COLOR_0':accessor(colors,'VEC4',5123,True),
            'JOINTS_0':accessor(self.indices,'VEC4',5121),
            'WEIGHTS_0':accessor(weights,'VEC4',5123,True),
            '_KIT':accessor(self.kit,'VEC4',5121,True),
        }
        triangles=accessor(np.array(self.tris).ravel(),'SCALAR',5123 if len(self.pos)<65535 else 5125)
        nodes=[]
        inverse=[]
        for key in self.keys:
            bones=self.skeleton
            p=bones[key]
            assert abs(p['restLocal'][6]-1)<1e-6
            node=dict(name=key,translation=p['restLocal'][:3])
            children=[k for k,name in enumerate(self.keys) if bones[name]['parent']==key]
            if children:node['children']=children
            nodes.append(node)
            inverse.append(np.array(M.Translation(-self.P[key])).T.flatten())
        model=self.name+'-winter'
        mesh_node=len(nodes)
        nodes.append(dict(mesh=0,name=model,skin=0,extras=dict(beidahuKit=1)))
        skin=dict(name='Mountain kit',skeleton=self.idx['board_root'],
             joints=list(range(len(self.keys))),inverseBindMatrices=accessor(inverse,'MAT4'))
        material=dict(name='Technical outerwear',doubleSided=True,pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.78))
        meta=dict(asset=dict(version='2.0',generator='Beidahu / Alpine kit'),scene=0,
            scenes=[dict(nodes=[self.idx['board_root'],mesh_node])],nodes=nodes,skins=[skin],
            meshes=[dict(name=model,primitives=[dict(attributes=attrs,indices=triangles,material=0)])],
            materials=[material],bufferViews=views,accessors=accessors,buffers=[dict(byteLength=len(binary))])
        header=json.dumps(meta,ensure_ascii=True,separators=(',',':')).encode()
        header+=b' '*(len(header)*-1%4)
        file=struct.pack('<4sIIII',b'glTF',2,28+len(header)+len(binary),len(header),0x4e4f534a)+header
        file+=struct.pack('<I4s',len(binary),b'BIN\0')+binary
        output.write_bytes(file)
        print('CHECK',self.name,len(self.pos),'vertices',len(self.tris),'triangles',len(file),'bytes',flush=True)
