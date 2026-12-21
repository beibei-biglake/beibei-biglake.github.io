"""Lake 08. Run with Python 3.11 + bpy 4.3 + numpy<2 + Pillow.
Build one atlas, one mesh and one material. Pass --blend to keep the packed source.
"""
from pathlib import Path
import math as m
import sys, json, struct, tempfile
from PIL import Image, ImageDraw, ImageColor
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[1]
W, H = 1536, 704
S = 2
palette = dict(rubber='#131f30', graphite='#253747', edge='#475e6e', steel='#849dad',
               silver='#c6d8da', snow='#fff6e5', paint='#fc412c', wine='#b61e22',
               ice='#6de6d9', amber='#ffac28')
front, door, corner = (32,672), (704,1216), (1248,1440)

def atlas(path):
    im = Image.new('RGB',(W*S,H*S),'#141f2e')
    d = ImageDraw.Draw(im)
    def rect(x,y,r,b,c,rad=0):
        d.rounded_rectangle((x*S,y*S,r*S,b*S),rad*S,c)
    def poly(points,c):
        d.polygon([(round(x*S),round(y*S)) for x,y in points],c)
    def grad(l,t,r,b,a,z):
        a,z = [ImageColor.getrgb(c) if isinstance(c,str) else c for c in (a,z)]
        for y in range(t,b):
            f=(y-t)/(b-t)
            rect(l,y,r,y+1,tuple(round(x*(1-f)+w*f) for x,w in zip(a,z)))
    for i,c in enumerate(palette.values()):
        rect(1472,16+64*i,1520,64+64*i,c)
    dark='#0f1f2c'
    white=palette['snow']
    for l,r in (front,door,corner):
        mid=(l+r)//2
        grad(l-12,0,r+12,505,'#680f1a','#ff3e26')
        grad(l-12,505,r+12,640,'#ff492d','#b00c20')
        rect(l-12,58,r+12,493,dark)
        rect(l-12,492,r+12,499,white)
        rect(l-12,500,r+12,504,'#f69c73')
        rect(l-12,593,r+12,596,'#fc6341')
        if l==door[0]:
            for x in (l+8,mid+3):
                rect(x,61,x+245,609,'#101d29',10)
                rect(x+3,66,x+242,601,'#c52623',9)
                rect(x+4,68,x+241,583,'#172936',9)
                rect(x+11,77,x+234,575,'#050e18',11)
            panes=[(l+25,mid-19),(mid+19,r-25)]
            bottom=561
        elif l==front[0]:
            panes=[(l+8,r-8)]
            bottom=477
        else:
            panes=[(l-10,r+10)]
            bottom=477
        for a,b in panes:
            top=85 if l==door[0] else 73
            w,h=b-a,bottom-top
            glass=Image.new('RGB',(w*S,h*S))
            draw=ImageDraw.Draw(glass)
            # Sky gradient, two distant ridges and a cool low horizon
            def ramp(t,j,c1,c2):
                c1,c2=map(ImageColor.getrgb,(c1,c2))
                for k in range(t,j):
                    f=(k-t)/(j-t)
                    draw.rectangle((0,k*S,w*S,k*S+S),tuple(round(x+(y-x)*f) for x,y in zip(c1,c2)))
            ramp(0,48,'#1b435e','#356887')
            ramp(48,240,'#356887','#78bacc')
            ramp(240,h,'#78bacc','#316284')
            def overlay(points,color):
                draw.polygon([(round(x*S),round(y*S)) for x,y in points],color)
            for j,col in enumerate(['#407396','#224866','#152f49']):
                ridge=[]
                for x in range(-10,w+12,5):
                    t=x+a+j*81
                    y=204+j*41+27*m.sin(t*.022)+10*m.cos(t*.06)+6*m.sin(t*.17)+3*m.cos(t*.52)
                    ridge.append((x,y))
                overlay(ridge+[(w,h),(0,h)],col)
            ramp(326,h,'#152f49','#091e34')
            gloss=glass.copy()
            pen=ImageDraw.Draw(gloss)
            for k,wide in [(0.33,0.21),(0.58,0.035),(1.21,.32)]:
                x=w*k
                pen.polygon([(x*S,0),((x+w*wide)*S,0),((x+w*wide-156)*S,h*S),((x-156)*S,h*S)],'#c3edff')
            glass=Image.blend(glass,gloss,0.096)
            mask=Image.new('L',glass.size)
            ImageDraw.Draw(mask).rounded_rectangle((0,0,w*S-1,h*S-1),14*S if l!=corner[0] else 0,255)
            im.paste(glass,(a*S,top*S),mask)
            rect(a+8,top+2,b-8,top+4,'#7798a4')
        if l==door[0]:
            for x in [mid-32,mid+32]:
                rect(x-6,315,x+6,392,dark,6)
                rect(x-3,320,x+3,385,'#a7c2cc',3)
            for x in [l+23,mid+17]:
                rect(x,401,x+217,408,white)
                rect(x,410,x+217,414,palette['ice'])
        if l==front[0]:
            # Etched twin summit emblem and individually drawn fleet number
            for n,x in enumerate([mid-44,mid-5]):
                poly([(x,565),(x+26,523+n*7),(x+52-n*4,565),
                      (x+37-n*4,565),(x+26,546+n*5),(x+14,565)],white)
            rect(mid-44,570,mid+42,574,white)
            for x in [r-130,r-94]:
                rect(x,530,x+29,571,white,10)
                rect(x+8,537,x+21,564,'#d52b20',4)
            rect(r-91,547,r-69,553,white)
            for x in [l+25,r-111]:
                rect(x,117,x+86,136,dark,7)
                for i in range(6):
                    rect(x+8+12*i,121,x+13+12*i,132,'#465c6b',2)
            for i in range(3):
                x=l+60+17*i
                poly([(x,558),(x+11,538),(x+21,538),(x+10,558)],white)
    im=im.resize((W,H),Image.Resampling.LANCZOS)
    im.quantize(240,dither=Image.Dither.NONE).convert('RGB').save(path,optimize=True)


verts, faces, uvs = [],[],[]
def vertex(p):
    verts.append(tuple(p))
    return len(verts)-1
def face(indices,c):
    faces.append(indices)
    if isinstance(c,str):
        c=[(1496,40+64*list(palette).index(c))]*len(indices)
    uvs.extend([(u/W,1-v/H) for u,v in c])

def body():
    # Each ring gives height, half-width, half-depth, fillet and coating above.
    rings=[
        (0,1.02,.80,.25,'graphite'),(.045,1.10,.88,.26,'rubber'),
        (.100,1.15,.93,.28,'edge'),
        (.156,1.135,.915,.28,None),(.224,1.19,.97,.29,None),
        (.49,1.25,1.03,.30,None),(.56,1.26,1.04,.30,None),
        (1.12,1.274,1.054,.30,None),(1.79,1.225,1.005,.30,None),
        (1.864,1.20,.98,.30,'rubber'),(1.88,1.235,1.015,.30,'silver'),
        (1.903,1.25,1.03,.30,'snow'),(1.962,1.24,1.02,.30,'snow'),
        (2.007,1.175,.955,.30,'silver'),(2.022,1.08,.86,.28,'snow')]
    layers=[]
    for z,x,y,r,c in rings:
        ids=[]
        for k,(sx,sy) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
            for j in range(4):
                a=m.pi/2*(k+j/3)
                ids.append(vertex((sx*(x-r)+r*m.cos(a),sy*(y-r)+r*m.sin(a),z)))
        layers.append(ids)
    face(layers[0][::-1],'rubber')
    face(layers[-1],'snow')
    # Split across the door seam so the tapered body does not skew it.
    mids={(k,i):vertex((verts[ids[i]][0],0,rings[k][0]))
          for i in (7,15) for k,ids in enumerate(layers) if rings[k][-1] is None or
          (k>0 and rings[k-1][-1] is None)}
    for k,(low,high) in enumerate(zip(layers,layers[1:])):
        for i in range(16):
            j=(i+1)%16
            mat=rings[k][-1]
            if mat is None:
                if i%4==3:
                    l,r=front if i in (3,11) else door
                else:
                    l=corner[0]+i%4*64
                    r=l+64
                b,t=[664-320*rings[a][0] for a in (k,k+1)]
                if i in (7,15):
                    ml,mh=mids[k,i],mids[k+1,i]
                    mid=(l+r)/2
                    face([low[i],ml,mh,high[i]],[(l,b),(mid,b),(mid,t),(l,t)])
                    face([ml,low[j],high[j],mh],[(mid,b),(r,b),(r,t),(mid,t)])
                    continue
                mat=[(l,b),(r,b),(r,t),(l,t)]
            quad=[low[i],low[j],high[j],high[i]]
            if (k,i) in mids:
                quad.insert(1,mids[k,i])
            if (k+1,i) in mids:
                quad.insert(-1,mids[k+1,i])
            face(quad,mat)

def prism(a,b,width,depth,coat,axis=(0,1,0),n=4):
    a,b=Vector(a),Vector(b)
    along=(b-a).normalized()
    u=Vector(axis).cross(along).normalized()
    v=along.cross(u)
    assert u.length>.99
    if n==4:
        section=[(-1,-1),(1,-1),(1,1),(-1,1)]
    else:
        section=[(m.cos(i*m.tau/n),m.sin(i*m.tau/n)) for i in range(n)]
    ends=[[vertex(p+u*(x*width/2)+v*(y*depth/2)) for x,y in section] for p in (a,b)]
    lo,hi=ends
    face(lo[::-1],coat)
    face(hi,coat)
    for i in range(n):
        j=(i+1)%n
        face([lo[i],lo[j],hi[j],hi[i]],coat)
def box(x,y,z,w,d,h,c):
    prism((x,y,z-h/2),(x,y,z+h/2),w,d,c)
def fittings():
    for s in (-1,1):
        # Door thresholds, anti-slip treads, sill brackets and vertical seals
        box(s*1.24,0,.135,.188,1.46,.062,'graphite')
        box(s*1.259,0,.17,.142,1.408,.016,'silver')
        box(s*1.337,0,.14,.01,1.32,.023,'amber')
        for t in (-1,1):
            box(s*1.167,t*.46,.093,.20,.093,.058,'edge')
            for z0,x0,z1,x1 in [(.21,1.18,.56,1.26),(.56,1.26,1.12,1.274),(1.12,1.274,1.853,1.205)]:
                prism((s*x0,t*.716,z0),(s*x1,t*.716,z1),.039,.041,'graphite')
            # reflective markers
            box(t*.878,s*1.011,.361,.076,.042,.032,'amber')
        box(0,s*.665,2.031,1.79,.054,.033,'silver')
        box(s*.572,0,2.047,.25,.72,.062,'edge')
        for t in (-1,1):
            prism((s*.64,t*.22,2.059),(s*.169,t*.114,2.241),.111,.099,'steel')
    # Detachable grip. Cable travels on the local Y axis at z=2.30.
    box(0,0,2.189,.525,.42,.084,'graphite')
    box(0,0,2.237,.32,.76,.067,'edge')
    box(0,0,2.36,.315,.745,.065,'silver')
    for t in (-1,1):
        box(t*.123,0,2.301,.06,.75,.075,'graphite')
        prism((-.19,t*.221,2.34),(.19,t*.221,2.34),.108,.108,'edge',n=6)
    box(0,0,2.418,.132,.53,.062,'paint')
    box(0,0,2.472,.578,.095,.106,'steel')
    for s in (-1,1):
        prism((s*.185,0,2.473),(s*.292,0,2.473),.254,.254,'rubber',n=12)
        prism((s*.29,0,2.473),(s*.30,0,2.473),.146,.146,'silver',n=9)

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body()
    fittings()
    mesh=bpy.data.meshes.new('Gondola')
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    print('Triangles',sum(len(f)-2 for f in faces),flush=True)
    mesh.uv_layers.new(name='Livery').data.foreach_set('uv',[v for uv in uvs for v in uv])
    ob=bpy.data.objects.new('Lake 08',mesh)
    bpy.context.scene.collection.objects.link(ob)
    mat=bpy.data.materials.new('Vermilion | Alpine')
    mat.use_nodes=True
    mat.use_backface_culling=True
    nodes=mat.node_tree.nodes
    bsdf=nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value=.39
    bsdf.inputs['Metallic'].default_value=.085
    img=nodes.new('ShaderNodeTexImage')
    img.location=(-430,300)
    with tempfile.TemporaryDirectory(dir=OUT) as folder:
        path=Path(folder)/'alpine.png'
        atlas(path)
        img.image=bpy.data.images.load(str(path))
        img.image.pack()
        img.image.filepath_raw='//alpine.png'
        img.image.packed_files[0].filepath='//alpine.png'
    mat.node_tree.links.new(img.outputs['Color'],bsdf.inputs['Base Color'])
    mesh.materials.append(mat)
    bpy.context.view_layer.objects.active=ob
    ob.select_set(True)
    if '--blend' in sys.argv:
        # Keep the source portable, including Blender's saved file browser state.
        for screen in bpy.data.screens:
            for area in screen.areas:
                for space in area.spaces:
                    if space.type=='FILE_BROWSER' and space.params:
                        # The fixed-size field preserves bytes after the terminator.
                        space.params.directory=b'/'*len(space.params.directory)
                        space.params.directory=b'//'
                    if space.type=='VIEW_3D':
                        space.shading.color_type='TEXTURE'
                        space.region_3d.view_location=(0,0,1.3)
                        space.region_3d.view_distance=5.7
                        space.region_3d.view_rotation=Vector((-.65,1,-.42)).to_track_quat('-Z','Y')
        ob.select_set(False)
        bpy.context.preferences.filepaths.save_version=0
        bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'src/lift-cabin.blend'),compress=True)
    target=OUT/'lift-cabin.glb'
    bpy.ops.export_scene.gltf(filepath=str(target),export_format='GLB', export_yup=True,
                              export_image_format='AUTO',export_materials='EXPORT')
    raw=target.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw))
    data=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
    [mesh]=data['meshes']
    [prim]=mesh['primitives']
    bb=data['accessors'][prim['attributes']['POSITION']]
    tris=data['accessors'][prim['indices']]['count']//3
    print('GLB',len(raw),'triangles',tris,'bbox',bb['min'],bb['max'])
    assert abs(bb['min'][1])<1e-5 and abs(bb['max'][1]-2.60)<1e-5
    assert len(data['materials'])==len(data['images'])==1
    assert tris<=1200 and len(raw)<=250000

if __name__=='__main__':
    build()
