import bpy,numpy as np,sys,json
from pathlib import Path
from math import radians
from mathutils import Vector
root=Path(__file__).resolve().parent
preview='preview' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene
sc.render.engine='CYCLES'
sc.cycles.device='CPU'
sc.cycles.samples=6 if preview else 4
sc.cycles.max_bounces=3
sc.cycles.diffuse_bounces=3
sc.cycles.use_denoising=True
sc.cycles.denoiser='OPENIMAGEDENOISE'
sc.cycles.use_auto_tile=True
sc.cycles.tile_size=512
sc.render.resolution_x,sc.render.resolution_y=(1280,720) if preview else (4096,4096)
sc.render.resolution_percentage=100
sc.render.image_settings.color_mode='RGB'
sc.render.image_settings.file_format='PNG'
sc.render.image_settings.color_depth='8'
def obj(d):
    o=bpy.data.objects.new(d.name,d)
    sc.collection.objects.link(o)
    return o
h=np.load(root/'work/mesh.npy')
N=len(h)
m=bpy.data.meshes.new('Core')
y,x=np.indices(h.shape,dtype='f')
v=np.stack((x*8-4096,4096-y*8,h),axis=2)
m.vertices.add(N*N)
m.vertices.foreach_set('co',v.ravel())
ix=np.arange(N*N,dtype='i').reshape(h.shape)[:-1,:-1].ravel()
f=ix[:,None]+np.array([0,N,N+1,1],dtype='i')
m.loops.add(f.size)
m.loops.foreach_set('vertex_index',f.ravel())
m.polygons.add(len(f))
m.polygons.foreach_set('loop_start',np.arange(0,f.size,4,dtype='i'))
m.polygons.foreach_set('use_smooth',np.ones(len(f),dtype=bool))
m.update(calc_edges=True)
core=obj(m)
mat=bpy.data.materials.new('Winter')
mat.use_nodes=True
nt=mat.node_tree
new=nt.nodes.new
link=nt.links.new
diff=new('ShaderNodeBsdfDiffuse')
link(diff.outputs[0],nt.nodes.get('Material Output').inputs[0])
m.materials.append(mat)
if preview:
    uv=m.uv_layers.new()
    uv.data.foreach_set('uv',np.stack([x/(N-1),1-y/(N-1)],axis=2).reshape(-1,2)[f.ravel()].ravel())
    def tex(path): 
        t=new('ShaderNodeTexImage')
        t.image=bpy.data.images.load(str(root/path))
        return t
    link(tex('mountain-albedo-detail.png').outputs[0],diff.inputs[0])
    t=tex('mountain-normal-4k.png')
    t.image.colorspace_settings.name='Non-Color'
    nm=new('ShaderNodeNormalMap')
    link(t.outputs[0],nm.inputs['Color'])
    link(nm.outputs[0],diff.inputs['Normal'])
else:
    ao=new('ShaderNodeAmbientOcclusion')
    ao.inputs['Distance'].default_value=380
    ao.inputs['Color'].default_value=(.69,.69,.69,1)
    ao.samples=2
    link(ao.outputs['Color'],diff.inputs[0])
bpy.ops.import_scene.gltf(filepath=str(root/'distant-mountains.glb'))
ring=bpy.context.selected_objects[0]
for p in ring.data.polygons:p.use_smooth=True
print('RING',len(ring.data.polygons),ring.dimensions,flush=True)
sc.world=bpy.data.worlds.new('Winter sky')
sc.world.use_nodes=True
w=sc.world.node_tree
sky=w.nodes.new('ShaderNodeTexSky')
sky.sky_type='SINGLE_SCATTERING'
sky.sun_elevation=radians(22)
sky.sun_rotation=radians(125)
sky.sun_disc=False
sky.altitude=1000
w.links.new(sky.outputs[0],w.nodes['Background'].inputs[0])
w.nodes['Background'].inputs[1].default_value=.32
sun=obj(bpy.data.lights.new('Low sun','SUN'))
sun.data.energy=4.2
sun.data.color=(1,.84,.66)
sun.data.angle=radians(2.2)
sun.rotation_euler=Vector((.76,-.53,-.375)).to_track_quat('-Z','Y').to_euler()
cam=obj(bpy.data.cameras.new('Camera'))
sc.camera=cam
cam.data.clip_end=45000
if preview:
    cam.location=(-1113,-1202,1212)
    cam.rotation_euler=(Vector((-630,420,765))-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=24
    sc.render.filepath=str(root/'cycles-preview.png')
    if 'ring' in sys.argv:
        cam.location=(5800,-11600,26100)
        cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
        cam.data.type='ORTHO'
        cam.data.ortho_scale=63000
        sc.render.filepath=str(root/'ring-preview.png')
        sc.cycles.samples=2
else:
    cam.location=(0,0,3500)
    cam.data.type='ORTHO'
    cam.data.ortho_scale=8192
    sc.view_settings.view_transform='Standard'
    sc.view_settings.exposure=-.8
    sc.render.filepath=str(root/'mountain-lightmap-cycles.png')
bpy.ops.render.render(write_still=True)

