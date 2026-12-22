"""Blender rock modules. 1 Blender unit = 1 m. The local -Y face looks downhill.

Vertex channels carry stone value, snow mask and snow occlusion. Projection and
lighting are done in world space by the WebGL material, not the asset exporter.
"""
from pathlib import Path
from itertools import combinations
from math import pi, cos, sin
from random import Random

import bpy
import bmesh
import numpy as np

out = Path(__file__).resolve().parents[2]/'granite-ledges.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
rng = Random(40339)
rnd = rng.uniform
count = 0


def slab(w,d,h):
    # Intersect oblique planes. Strongest cleavages run near the bedding
    # plane, with a secondary set of vertical fracture planes.
    plane = []
    for dx,dy in [(1,0),(0,1),(-1,0),(0,-1)]:
        plane.append([dx,dy,rnd(-.325,.36),1])
        plane.append([dx+dy,dy-dx,rnd(-.44,.33),rnd(1.08,1.77)])
    for dz in [1,-1]:
        plane.append([rnd(-.25,.25),rnd(-.27,.27),dz,1])
        for a in [.25,1.83,3.43,5.08]:
            plane.append([cos(a),sin(a),dz,rnd(1.13,1.87)])
    planes=np.array(plane)
    systems=planes[np.array(list(combinations(range(len(plane)),3)))]
    systems=systems[abs(np.linalg.det(systems[:,:,:3]))>1.e-8]
    pts=np.linalg.solve(systems[:,:,:3],systems[:,:,3:])[:,:,0]
    inside=np.all(pts@planes[:,:3].T <= planes[:,3]+1.e-6,axis=1)
    extent=np.array([w,d,h])*.5
    planes[:,:3]/=extent
    return pts[inside]*extent,planes.tolist()


class Group:
    def __init__(self):
        self.points=[]
        self.col=[]
        self.faces=[]
        self.smooth=[]

    def add(self,p,c):
        self.points.append(tuple(p))
        self.col.append(c)
        return len(self.points)-1

    def face(self,f,smooth=False):
        self.faces.append(tuple(f))
        self.smooth.append(smooth)

    def block(self,x,y,z,w,d,h,dip,yaw=0,snow=.24,tint=.84,ice=False):
        # Small bevels give a narrow changing highlight in low winter sun.
        bm=bmesh.new()
        points,envelope=slab(w,d,h)
        vertices=[bm.verts.new(p) for p in points]
        bmesh.ops.convex_hull(bm,input=vertices)
        bmesh.ops.remove_doubles(bm,verts=list(bm.verts),dist=.024)
        bmesh.ops.dissolve_limit(bm,angle_limit=.037,verts=list(bm.verts),edges=list(bm.edges))
        bmesh.ops.bevel(bm,geom=list(bm.edges),offset=min(.068,w*.022,h*.044),segments=1,
                        affect='EDGES',clamp_overlap=True)
        bm.normal_update()
        bmesh.ops.triangulate(bm,faces=list(bm.faces))
        c,s=cos(yaw),sin(yaw)

        def point(u,v,t):
            return (x+u*c-v*s,y+v*c+u*s,z+t+u*dip)

        ids={}
        for v in bm.verts:
            u,vv,t=v.co
            shade=(.78+.19*(t/h+.5))*rnd(.88,1.05)
            ids[v]=self.add(point(u,vv,t),(tint*shade,0.,1.,1.))
        for poly in bm.faces:
            self.face([ids[q] for q in poly.verts])
        bm.free()
        if not snow:
            return
        # Fit the cornice to the actual fault planes. Find the extent at
        # shoulder height, then cast down onto the top of the bevelled slab.
        def roof(u,v):
            # A little windward overhang remains beyond a near-vertical side.
            hit=min((t-a*u-b*v)/k for a,b,k,t in envelope if k*h>.12)
            return max(h*.148,min(h*.668,hit))

        rings=[]
        segments=17
        phases=[(i+rnd(-.225,.225))*2*pi/segments for i in range(segments)]
        axis=[]
        for a in phases:
            u,v=cos(a)*w,sin(a)*d
            reach=min((t-k*h*.249)/(p*u+q*v) for p,q,k,t in envelope if p*u+q*v>.001)
            radius=reach*rnd(.896,1.051)
            axis.append((u*radius,v*radius))
        tilt=rnd(-.012,.012)
        for r,level in [(.62,-.86),(.932,-.42),(1.,.15),(.936,.818),(.689,.993),(.41,1.025)]:
            row=[]
            for a,(du,dv) in zip(phases,axis):
                u,v=du*r,dv*r
                top=roof(u,v)
                if level>0:
                    top=max(h*.24,top*.77+roof(u*.8,v*.8)*.23)
                t=top+snow*(level+.081*sin(4*a)+.039*cos(7*a))+tilt*u
                shade=min(.995,.757+.222*level+.06*cos(a))
                row.append(self.add(point(u,v,t),(.98,1.,shade,1.)))
            rings.append(row)
        for a,b in zip(rings,rings[1:]):
            for i in range(segments):
                j=(i+1)%segments
                self.face([a[i],a[j],b[j],b[i]],True)
        peak=self.add(point(0,0,roof(0,0)+snow*1.08),(1.,1.,1.,1.))
        base=self.add(point(0,0,.15*h),(1.,1.,.74,1.))
        for i in range(segments):
            j=(i+1)%segments
            self.face([rings[-1][i],rings[-1][j],peak],True)
            self.face([rings[0][j],rings[0][i],base],True)
        if ice:
            for i in range(10):
                n=12
                f=i/10
                u=(axis[n][0]*(1-f)+axis[n+1][0]*f)*.983
                v=(axis[n][1]*(1-f)+axis[n+1][1]*f)*.983
                top=max(h*.24,roof(u,v))+.27*snow
                r=rnd(.016,.046)
                tip=self.add(point(u,v,top-rnd(.21,.85)),(.86,1.,.49,1.))
                rim=[self.add(point(u+r*cos(k*1.257),v+r*sin(k*1.257),top),
                              (.98,1.,.91,1.)) for k in range(5)]
                for k in range(5):
                    self.face([rim[(k+1)%5],rim[k],tip],True)

    def finish(self,name):
        global count
        assert np.isfinite(self.points).all() and np.max(np.abs(self.points))<5,name
        geom=bpy.data.meshes.new(name)
        geom.from_pydata(self.points,[],self.faces)
        geom.validate()
        geom.update()
        for face,smooth in zip(geom.polygons,self.smooth):
            face.use_smooth=smooth
        attr=geom.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
        attr.data.foreach_set('color',np.asarray(self.col,dtype='f').ravel())
        geom.color_attributes.active_color_index=0
        obj=bpy.data.objects.new(name,geom)
        bpy.context.collection.objects.link(obj)
        count+=sum(len(face)-2 for face in self.faces)
        print(name,len(self.points),len(self.faces),flush=True)

        # Simplify the assembled piece, including its conforming snow cap.
        # Reusing the very same silhouette avoids a second random generation.
        far=obj.copy()
        far.data=geom.copy()
        far.name=name+'Far'
        bpy.context.collection.objects.link(far)
        mod=far.modifiers.new('Distant silhouette','DECIMATE')
        mod.ratio=.193 if name.startswith('Shelf') else .151
        mod.use_collapse_triangulate=True
        bpy.context.view_layer.objects.active=far
        bpy.ops.object.modifier_apply(modifier=mod.name)
        far.data.name=far.name
        far.data.update()
        far.data.color_attributes.active_color_index=0
        print(far.name,len(far.data.vertices),len(far.data.polygons),flush=True)

for i in range(4):
    model=Group()
    dip=[-.175,.297,.084,-.252][i]
    n=[2,1,3,1][i]
    z=-2.19
    for j in range(n):
        h=(4.45/n)*rnd(.88,1.082)
        model.block(rnd(-.48,.43),rnd(-.14,.142),z+h*.5,rnd(4.6,6.7),rnd(3.65,4.48),
                    h+.23,dip,rnd(-.214,.217),snow=rnd(.16,.412) if j==n-1 else 0.,
                    tint=rnd(.68,.963),ice=i==1 and j==n-1)
        z+=h
    # A detached column, a low broken spur and an angled slab tied into
    # the wall behind both. Vary their dip and grain relative to the bed.
    for k in range(3):
        sign=1 if (i+k)%2 else -1
        tall=[3.94,2.73,1.12][k]
        w=[2.67,2.58,4.49][k]
        x=sign*[1.97,2.28,.517][k]
        y=[-.374,-.593,-1.07][k]
        z=[-.67,.013,-1.482][k]
        model.block(x,y,z,w*rnd(.77,1.24),rnd(1.92,2.99),tall*rnd(.868,1.25),
                    dip+rnd(-.174,.21),rnd(-.443,.378),
                    snow=rnd(.139,.298) if k!=1 else 0,tint=rnd(.63,.946),ice=i==3 and k==2)
    model.finish('Shelf'+str(i))

for i in range(3):
    model=Group()
    count_rocks=[4,5,3][i]
    dip=rnd(-.19,.17)
    for j in range(count_rocks):
        size=.73**j
        model.block(rnd(-.27,.27) if not j else rnd(-1.14,1.21),rnd(-.55,.527) if j else 0.,0.,
                    rnd(1.74,2.81)*size,rnd(1.4,2.21)*size,rnd(1.42,2.18)*size,dip,
                    rnd(-.9,.92),snow=rnd(.11,.34)*size if j<2 else 0,tint=rnd(.72,1.))
    model.finish('Talus'+str(i))
print('Triangles',count)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
                          export_materials='NONE',export_vertex_color='ACTIVE',
                          export_all_vertex_colors=True,export_animations=False)
print(out, out.stat().st_size)
