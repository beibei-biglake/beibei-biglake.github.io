"""Cycles skylight and diffuse bounce for the runtime forest positions.
Run scripts/terrain/prepare-gi.mjs first. Use -- proof for a 640 px bake.
"""
import bpy
import numpy as np
from pathlib import Path
import sys

work = Path(__file__).resolve().parent/'work'
proof = 'proof' in sys.argv
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 5 if proof else 16
scene.cycles.max_bounces = 3
scene.cycles.diffuse_bounces = 3
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.cycles.use_auto_tile = True
scene.cycles.tile_size = 512
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_min_samples = 4
scene.cycles.adaptive_threshold = .035
scene.render.resolution_x = scene.render.resolution_y = 640 if proof else 4096
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '8'
scene.render.filepath = str(work/('sky-proof.png' if proof else 'sky-bounce.png'))
scene.view_settings.view_transform = 'Standard'
scene.view_settings.exposure = 0


def mesh(name, vertices, faces, color):
    geo = bpy.data.meshes.new(name)
    geo.vertices.add(vertices.size//3)
    geo.vertices.foreach_set('co', np.ascontiguousarray(vertices,dtype='f').ravel())
    geo.loops.add(faces.size)
    geo.loops.foreach_set('vertex_index', np.ascontiguousarray(faces,dtype='i').ravel())
    geo.polygons.add(len(faces))
    geo.polygons.foreach_set('loop_start', np.arange(0,faces.size,faces.shape[1],dtype='i'))
    geo.polygons.foreach_set('use_smooth',np.ones(len(faces),dtype=bool))
    geo.update(calc_edges=True)
    obj = bpy.data.objects.new(name,geo)
    scene.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes=True
    tree = mat.node_tree
    diff = tree.nodes.new('ShaderNodeBsdfDiffuse')
    diff.inputs['Color'].default_value = (*color,1)
    tree.links.new(diff.outputs[0],tree.nodes.get('Material Output').inputs[0])
    geo.materials.append(mat)
    print(name,len(geo.vertices),len(geo.polygons),flush=True)
    return obj


def terrain():
    h = np.fromfile(work/'surface.bin',dtype='<f4').reshape(1025,1025)
    z,x=np.indices(h.shape,dtype='f')
    points=np.stack((x*8-4096,4096-z*8,h),axis=2)
    ix=np.arange(h.size,dtype='i').reshape(h.shape)[:-1,:-1].ravel()
    faces=ix[:,None]+np.array([0,1025,1,1,1025,1026],dtype='i')
    mesh('Snow',points,faces.reshape(-1,3),(.73,.77,.81))


def crown_volumes():
    # A coarse volume of ice-covered branches for light transport only.
    # It may cast shadows and bounce light, but never appears to the camera.
    trees=np.fromfile(work/'canopy.bin',dtype='<f4').reshape(-1,6)
    count=len(trees)
    hull=np.array([[1,0,.48],[0,1,.48],[-1,0,.48],[0,-1,.48],[0,0,1],[0,0,.13]],dtype='f')
    points=hull[None,:,:]*trees[:,None,[3,3,4]]+trees[:,None,:3]
    k=np.arange(count,dtype='i')*6
    faces=np.array([[a,(a+1)%4,4] for a in range(4)]+[[(a+1)%4,a,5] for a in range(4)],dtype='i')
    obj=mesh('Winter canopy',points,(faces[None,:,:]+k[:,None,None]).reshape(-1,3),(.29,.308,.324))
    obj.visible_camera=False


terrain()
crown_volumes()
scene.world=bpy.data.worlds.new('Overcast sky')
if scene.world.node_tree is None:
    scene.world.use_nodes=True
sky=scene.world.node_tree.nodes['Background']
sky.inputs[0].default_value=(.915,.967,1,1)
sky.inputs[1].default_value=.64
cam=bpy.data.objects.new('Ortho',bpy.data.cameras.new('Scan'))
scene.collection.objects.link(cam)
scene.camera=cam
cam.location=(0,0,4300)
cam.data.clip_end=9000
cam.data.type='ORTHO'
cam.data.ortho_scale=8192
bpy.ops.render.render(write_still=True)
