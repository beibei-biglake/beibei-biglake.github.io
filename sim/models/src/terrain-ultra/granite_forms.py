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
        plane.append([dx,dy,rnd(-.18,.19),1])
        plane.append([dx+dy,dy-dx,rnd(-.44,.33),rnd(1.21,1.84)])
    for dz in [1,-1]:
        plane.append([rnd(-.13,.13),rnd(-.14,.14),dz,1])
        for a in [.25,1.83,3.43,5.08]:
            plane.append([cos(a),sin(a),dz,rnd(1.21,1.91)])
    planes=np.array(plane)
    systems=planes[np.array(list(combinations(range(len(plane)),3)))]
    systems=systems[abs(np.linalg.det(systems[:,:,:3]))>1.e-8]
    pts=np.linalg.solve(systems[:,:,:3],systems[:,:,3:])[:,:,0]
    inside=np.all(pts@planes[:,:3].T <= planes[:,3]+1.e-6,axis=1)
    return pts[inside]*np.array([w,d,h])*.5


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
        vertices=[bm.verts.new(p) for p in slab(w,d,h)]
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
        # A rounded lens, buried into the upper bevel. Vary its overhang
        # and windward thickness independently from the rock below it.
        rings=[]
        segments=19
        phases=[(i+rnd(-.22,.22))*2*pi/segments for i in range(segments)]
        edge=[rnd(.88,1.045) for _ in range(segments)]
        tilt=rnd(-.035,.035)
        for r,level in [(.56,-.25*h),(.864,-.123*h),(1.,-.03*h),(.981,.52*snow),(.852,.905*snow),(.52,snow)]:
            row=[]
            for i,a in enumerate(phases):
                k=(abs(sin(a))**3.8+abs(cos(a))**3.8)**(-1/3.8)
                radius=r*edge[i]*k
                u,v=cos(a)*w*.51*radius,sin(a)*d*.497*radius
                t=h*.49+level+tilt*u + snow*.061*sin(4*a)
                shade=min(.995,.74+(t/h-.4)*.78)
                row.append(self.add(point(u,v,t),(.98,1.,shade,1.)))
            rings.append(row)
        for a,b in zip(rings,rings[1:]):
            for i in range(segments):
                j=(i+1)%segments
                self.face([a[i],a[j],b[j],b[i]],True)
        peak=self.add(point(0,0,h*.5+snow*1.034),(1.,1.,1.,1.))
        base=self.add(point(0,0,.15*h),(1.,1.,.74,1.))
        for i in range(segments):
            j=(i+1)%segments
            self.face([rings[-1][i],rings[-1][j],peak],True)
            self.face([rings[0][j],rings[0][i],base],True)
        if ice:
            for i in range(12):
                u=w*(-.23+i*.021)
                v=-d*rnd(.425,.461)
                top=h*.49+.13*snow
                r=rnd(.016,.047)
                tip=self.add(point(u,v,top-rnd(.21,.85)),(.86,1.,.49,1.))
                rim=[self.add(point(u+r*cos(k*1.257),v+r*sin(k*1.257),top),
                              (.98,1.,.91,1.)) for k in range(5)]
                for k in range(5):
                    self.face([rim[(k+1)%5],rim[k],tip],True)

    def finish(self,name):
        global count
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

for i in range(4):
    model=Group()
    dip=rnd(-.17,.14)
    n=[3,2,4,2][i]
    z=-2.17
    for j in range(n):
        h=(4.5/n)*rnd(.86,1.1)
        model.block(rnd(-.55,.47),rnd(-.19,.4),z+h*.5,rnd(4.8,6.34),rnd(2.95,4.28),
                    h+.21,dip,rnd(-.16,.19),snow=rnd(.12,.275) if j==n-1 or j==0 else 0.,
                    tint=rnd(.74,.998),ice=i==1 and j==0)
        z+=h
    for k in range(2):
        model.block((1 if k else -1)*rnd(1.96,2.77),rnd(-.79,.15),rnd(-.82,.76),
                    rnd(1.33,2.66),rnd(1.61,3.06),rnd(2.05,3.13),dip,
                    rnd(-.34,.267),snow=.14 if not k else 0,tint=rnd(.63,.92))
    model.finish('Shelf'+str(i))

for i in range(3):
    model=Group()
    count_rocks=[4,5,3][i]
    dip=rnd(-.19,.17)
    for j in range(count_rocks):
        size=.73**j
        model.block(rnd(-.27,.27) if not j else rnd(-1.64,1.68),rnd(-.83,.65) if j else 0.,0.,
                    rnd(1.74,2.81)*size,rnd(1.4,2.21)*size,rnd(1.42,2.18)*size,dip,
                    rnd(-.9,.92),snow=rnd(.11,.34)*size if j<2 else 0,tint=rnd(.72,1.))
    model.finish('Talus'+str(i))
print('Triangles',count)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',export_yup=True,
                          export_materials='NONE',export_vertex_color='ACTIVE',
                          export_all_vertex_colors=True,export_animations=False)
print(out, out.stat().st_size)
