"""Build the summit snow fox. Blender --background --factory-startup --python snowfox.py"""
from math import sin,cos,pi,tau,sqrt
from pathlib import Path
import json,struct
import bpy
from mathutils import Vector as V
bpy.ops.wm.read_factory_settings(use_empty=True)
OUT=Path(__file__).resolve().parents[1]/'landmark-snowfox.glb'
vertices,faces,tints=[],[],[]
W='ffffff'; PORCELAIN='f4fbff'; FAWN='dceefe'; BLUE='a5cde6'; SHADOW='90b6d3'
NAVY='143553'; CHAR='0c1829'; OCHRE='ffaf44'; GOLD='ffcb56'; CARMINE='be1e27'
RED='ec421e'; BRIGHT='ff6026'; CREAM='fff3cf'; METAL='405c73'; TURQ='46d6d9'
def vertex(p,ink):
    x,y,z=p
    vertices.append((x,-z,y))
    tints.append(ink)
def skin(start,rows,n,closed=False):
    for k in range(rows if closed else rows-1):
        a=start+k*n;b=start+((k+1)%rows)*n
        for i in range(n):
            j=(i+1)%n
            faces.append((a+i,b+i,b+j,a+j))
    if not closed:
        faces.append(tuple(start+i for i in range(n)))
        faces.append(tuple(start+rows*n-1-i for i in range(n)))
def loft(rows,ink,n=24,bend=None):
    start=len(vertices)
    for j,(x,y,z,w,d) in enumerate(rows):
        for i in range(n):
            t=tau*i/n
            p=(x+w*cos(t),y,z+d*sin(t))
            vertex(bend(*p,t,j) if bend else p,ink if isinstance(ink,str) else ink[j])
    skin(start,len(rows),n)
def ball(x,y,z,w,h,d,ink,n=20,steps=12):
    rows=[]
    for i in range(steps+1):
        t=(i/steps-.5)*3.123
        rows.append((x,y+h*sin(t),z,w*cos(t),d*cos(t)))
    loft(rows,ink,n)
def path(points,radii,ink,n=10):
    start=len(vertices);pts=list(map(V,points))
    tangent=V((0,1,0))
    for j,q in enumerate(pts):
        d=(pts[min(j+1,len(pts)-1)]-pts[max(j-1,0)]).normalized()
        if abs(tangent.dot(d))>.984:tangent=V((1,0,0))
        # In the runtime's Y-up coordinates, w cross u points backwards.
        tangent=(tangent-d.dot(tangent)*d).normalized()
        other=tangent.cross(d)
        r=radii if isinstance(radii,(float,int)) else radii[j]
        for i in range(n):
            a=tau*i/n
            vertex(q+tangent*(r*cos(a))+other*(r*sin(a)),ink if isinstance(ink,str) else ink[j])
    skin(start,len(pts),n)
def stroke(a,b,r,ink,n=8):path([a,b],r,ink,n)
def pin(center,r,ink):
    x,y,z=center
    path([(x,y,z-.02),(x,y,z),(x,y,z+.034),(x,y,z+.041)],
         [r*.89,r,r,r*.95],ink,32)

# Snow-covered basalt footing, with a pair of inlaid ski-edging bands.
loft([(0,0,0,1.62,1.51),(0,.09,0,1.67,1.55),(0,.329,0,1.67,1.55),
      (0,.38,0,1.594,1.49)],METAL,64)
for y,color in [(.185,TURQ),(.235,NAVY),(.288,W)]:
    loft([(0,y,0,1.683,1.559),(0,y+.039,0,1.682,1.56)],color,64)
loft([(0,.32,0,1.66,1.542),(0,.37,0,1.704,1.581),(0,.457,0,1.652,1.523),
      (0,.471,0,1.464,1.424)],PORCELAIN,64,lambda x,y,z,t,j:(x,y+(.014*sin(17*t)+.012*sin(11*t))*(j==1),z))

# Pear-shaped haunches sit behind the tapered front paws.
loft([(0,.464,-.085,.398,.408),(0,.604,-.123,.576,.559),(0,.833,-.137,.651,.621),
      (0,1.085,-.054,.65,.613),(0,1.392,.003,.587,.567),(0,1.680,.074,.546,.549),
      (0,1.927,.106,.47,.494),(0,2.186,.146,.36,.371)],
     [BLUE,FAWN,FAWN,FAWN,FAWN,PORCELAIN,W,W],36)
for side in [-1,1]:
    ball(side*.564,.866,-.112,.387,.442,.479,FAWN)
    ball(side*.603,.612,.179,.296,.177,.491,PORCELAIN)
    loft([(side*.281,.488,.494,.188,.20),(side*.271,.654,.464,.174,.176),
          (side*.254,.909,.443,.170,.167),(side*.243,1.214,.356,.198,.229),
          (side*.276,1.427,.249,.231,.260),(side*.34,1.566,.171,.162,.166)],
          [FAWN,FAWN,PORCELAIN,W,PORCELAIN,FAWN],20)
    ball(side*.28,.619,.602,.225,.162,.288,W,18,10)
    for k in [-1,0,1]:
        ball(side*.28+k*.122,.579,.784-abs(k)*.033,.102,.119,.127,PORCELAIN,12,7)
loft([(0,.93,.491,.022,.022),(0,1.099,.485,.188,.12),(0,1.37,.46,.375,.211),
      (0,1.597,.379,.501,.314),(0,1.745,.32,.496,.335),(0,2.064,.259,.421,.322)],W,28)
# Plume wraps around the hindquarters. The upturned tip is white.
sweep=[(.316,.729,-.379),(-.323,.83,-.573),(-.817,.878,-.463),
       (-1.061,.939,-.204),(-1.151,1.039,.144),(-1.197,1.186,.422),
       (-1.206,1.328,.641),(-1.177,1.481,.761),(-1.132,1.638,.859),
       (-1.022,1.787,.904),(-.873,1.941,.92),(-.827,2.017,.909)]
path(sweep,[.13,.243,.338,.379,.422,.409,.357,.34,.277,.209,.078,.012],
     [BLUE,BLUE,FAWN,FAWN,FAWN,BLUE,FAWN,W,W,PORCELAIN,PORCELAIN,W],28)

# High triangular ears. The inner ice is set into a broad white rim.
for s in [-1,1]:
    loft([(s*.589,2.677,.083,.351,.276),(s*.636,2.928,.077,.327,.252),
          (s*.704,3.183,.067,.256,.212),(s*.783,3.433,.053,.163,.14),
          (s*.858,3.624,.027,.075,.076),(s*.882,3.691,.02,.027,.029),(s*.889,3.703,.016,.008,.011)],
         [BLUE,PORCELAIN,W,W,PORCELAIN,PORCELAIN,FAWN],28)
    loft([(s*.653,2.863,.274,.189,.069),(s*.686,3.013,.272,.211,.082),
          (s*.74,3.196,.226,.171,.076),(s*.796,3.361,.178,.11,.05),
          (s*.845,3.504,.139,.043,.018),(s*.854,3.538,.126,.008,.014)],
         ['679abf','739dbd','94bfdb','9bc6e0','8cb7d6',BLUE],20)
    for i in range(3):
        x=s*(.542+i*.116)
        path([(x,2.899,.342),(x+.023*s,2.959,.37),(x+.061*s,3.031+.029*i,.349)],
              [.082,.068,.004],PORCELAIN,10)
loft([(0,1.952,.213,.22,.317),(0,2.036,.217,.557,.517),(0,2.178,.211,.785,.638),
      (0,2.374,.176,.936,.719),(0,2.559,.149,.906,.736),(0,2.757,.14,.837,.661),
      (0,2.928,.128,.719,.564),(0,3.063,.117,.556,.453),(0,3.149,.097,.372,.31),
      (0,3.202,.09,.136,.128),(0,3.209,.09,.018,.019)],
     [BLUE,FAWN,W,W,PORCELAIN,PORCELAIN,PORCELAIN,W,W,W,W],48)
for s in (-1,1):
    # Tapering cheek tufts.
    for j in range(2):
        path([(s*.531,2.305,.263),(s*.773,2.326+.055*j,.237),(s*.925,2.373+.119*j,.239),
              (s*(1.04+j*.036),2.41+.195*j,.245)],
             [.261,.208,.127,.006],[FAWN,W,W,PORCELAIN],16)
    ball(s*.351,2.503,.811,.104,.137,.071,NAVY,24)
    ball(s*.345,2.496,.839,.088,.113,.062,CHAR,20)
    ball(s*.337-.009,2.559,.891,.034,.039,.018,W,12,7)
    ball(s*.361+.012,2.476,.9,.013,.012,.006,BLUE,10,5)
    path([(s*.251,2.728,.78),(s*.319,2.754,.763),(s*.391,2.765,.73),(s*.449,2.753,.691)],
         [.012,.031,.031,.007],BLUE,9)
    # Snow cheeks narrow into the base of the muzzle.
    ball(s*.145,2.237,.858,.229,.144,.209,W,20)
    for k in range(3):
        ball(s*(.43+.056*k),2.321+.024*(k%2),.8-.028*k,.024,.02,.015,BLUE,10,5)
ball(0,2.174,.853,.194,.132,.187,FAWN)
ball(0,2.341,.921,.228,.171,.227,PORCELAIN)
loft([(0,2.259,1.116,.017,.028),(0,2.283,1.137,.064,.051),
      (0,2.346,1.142,.122,.061),(0,2.388,1.126,.12,.062),(0,2.415,1.117,.084,.043),
      (0,2.419,1.106,.033,.021)],CHAR,20)
ball(-.031,2.378,1.188,.044,.014,.009,METAL,12,7)
for s in (-1,1):
    path([(0,2.279,1.121),(0,2.206,1.061),(s*.046,2.17,1.026),
          (s*.111,2.153,1.029),(s*.195,2.177,1.052),(s*.265,2.228,1.037)],
         [.011,.014,.017,.017,.014,.005],NAVY,9)

# Vermilion knitted muffler. All bands follow the same sloped surface.
def drape(x,y,z,t,j):
    return (x,y-.101*sin(t)+.046*cos(t),z)
loft([(0,1.698,.086,.587,.637),(0,1.725,.086,.661,.675),
      (0,1.784,.086,.678,.686),(0,1.885,.086,.674,.679),
      (0,1.966,.086,.661,.654),(0,2.011,.086,.693,.691),
      (0,2.05,.086,.671,.655),(0,2.071,.086,.627,.616)],
     [CARMINE,CARMINE,RED,BRIGHT,RED,CARMINE,RED,RED],64,drape)
for h,w,c in [(1.752,.023,GOLD),(1.927,.031,CREAM),(1.977,.014,CREAM)]:
    loft([(0,h,.086,.679,.689),(0,h+w,.086,.679,.689)],c,64,drape)
def band(t,y):return (.681*cos(t),y-.101*sin(t)+.046*cos(t),.086+.691*sin(t))
for j in range(32):
    t=tau*j/32
    for k in [-1,1]:
        stroke(band(t-.068,1.851),band(t,1.851+k*.047),.0098,CREAM,6)
        stroke(band(t,1.851+k*.047),band(t+.068,1.851),.0098,CREAM,6)
# Folded, notched end and small tassels, with a sky blue stripe.
path([(.465,1.872,.56),(.604,1.722,.583),(.674,1.546,.575),(.697,1.371,.516),
      (.739,1.253,.466),(.785,1.187,.436),(.844,1.135,.386)],
     [.124,.147,.146,.141,.137,.132,.129],[CARMINE,RED,RED,BRIGHT,GOLD,CREAM,CARMINE],16)
for k in range(-3,4):
    x=.825+.032*k
    path([(x,1.137+.018*k,.426),(x+.021,1.051+.019*k,.409),
          (x+.009,.975+.023*k,.417)],[.022,.019,.01],RED if k%2 else CARMINE,7)
pin((0,1.739,.777),.194,OCHRE)
pin((0,1.739,.818),.165,CREAM)
pin((0,1.739,.851),.148,'125277')
for i in range(6):
    t=i*pi/3+pi/2
    def spoke(r,offset=0):return (r*cos(t)-offset*sin(t),1.739+r*sin(t)+offset*cos(t),.898)
    stroke(spoke(0),spoke(.12),.01,CREAM)
    for s in [-1,1]:stroke(spoke(.068),spoke(.088,.029*s),.008,CREAM,6)
pin((0,1.739,.875),.026,CREAM)
# Snow tuft over the forehead.
for i in range(3):
    x=(i-1)*.142
    path([(x,3.018,.414),(x+.009,3.125,.383),(x+.093,3.237-.032*i,.303),
          (x+.151,3.279-.037*i,.246)],[.111,.106,.053,.004],W,16)

mesh=bpy.data.meshes.new('Snow fox 1200')
mesh.from_pydata(vertices,[],faces)
mesh.validate()
mesh.update()
for p in mesh.polygons:p.use_smooth=len(p.vertices)==4
from mathutils.bvhtree import BVHTree

# Bake a small-radius accessibility field. Open hemisphere samples leave
# the polished outer snow white and darken the boots, folds and medallion
# where even the resort's low graphics preset needs contact shadows.
bvh=BVHTree.FromPolygons(vertices,faces)
count=48
hemi=[]
for i in range(count):
    t=(i+.5)/count
    a=2.39996323*i
    hemi.append(V((sqrt(t)*cos(a),sqrt(t)*sin(a),sqrt(1.-t))))
colors=mesh.color_attributes.new(name='Snow',type='BYTE_COLOR',domain='POINT')
for i,ink in enumerate(tints):
    normal=mesh.vertices[i].normal
    origin=mesh.vertices[i].co+normal*.0021
    rotate=V((0,0,1)).rotation_difference(normal)
    shade=0.
    for d in hemi:
        hit=bvh.ray_cast(origin,rotate@d,.463)
        if hit[0] is not None:shade+=(1.-hit[3]/.463)**1.38
    ambient=1.-min(.55,shade/count*.792)
    colors.data[i].color_srgb=(*[int(ink[j:j+2],16)/255*ambient**(1.-j*.092) for j in (0,2,4)],1.)
obj=bpy.data.objects.new('Fox / Qingyun',mesh)
bpy.context.scene.collection.objects.link(obj)
obj.scale=(3.60/3.703,)*3
bpy.context.view_layer.objects.active=obj
obj.select_set(True)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
mat=bpy.data.materials.new('Snow glaze')
mat.use_nodes=True
mat.use_backface_culling=True
nt=mat.node_tree
bsdf=nt.nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value=.41
nt.links.new(nt.nodes.new('ShaderNodeVertexColor').outputs[0],bsdf.inputs['Base Color'])
mesh.materials.append(mat)
bpy.ops.export_scene.gltf(filepath=str(OUT),export_format='GLB',
                          export_yup=True,export_materials='EXPORT')
raw=OUT.read_bytes()
data=json.loads(raw[20:20+struct.unpack_from('<I',raw,12)[0]])
[prim]=data['meshes'][0]['primitives']
acc=data['accessors']
bb=acc[prim['attributes']['POSITION']]
count=acc[prim['indices']]['count']//3
print('Snow fox',len(raw),'bytes',count,'triangles',bb['min'],bb['max'])
assert abs(bb['max'][1]-3.6)<.002 and abs(bb['min'][1])<.001
assert 'COLOR_0' in prim['attributes'] and count<52000
