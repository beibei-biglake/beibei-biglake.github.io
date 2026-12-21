from pathlib import Path
import bpy,json
from mathutils import Quaternion,Vector
root=Path(__file__).resolve().parent
spec=json.loads((root/'rig-spec-v2.json').read_text())
for name,model in spec['models'].items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(root/(name+'-hd.glb')),bone_heuristic='BLENDER')
    arm=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
    obj=next(o for o in bpy.context.scene.objects if o.type=='MESH')
    assert len(arm.pose.bones)==37
    poses=model['poses']
    for a,b in [('neutral','carve'),('carve','tuck'),('tuck','air'),('air','neutral')]:
        floor=0; drift=0
        for j in range(13):
            t=j/12
            for k,x in poses[a].items():
                y=poses[b][k]
                p=arm.pose.bones[k]
                p.rotation_quaternion=Quaternion((x[6],*x[3:6])).slerp(Quaternion((y[6],*y[3:6])),t)
                p.location=Vector(x[:3]).lerp(Vector(y[:3]),t)-Vector(poses['neutral'][k][:3])
            bpy.context.view_layer.update()
            for side in ('L','R'):
                key='foot_'+side
                p=arm.pose.bones[key]
                x,y,z=model['bones'][key]['pivotXYZ']
                p.location+=(arm.matrix_world@p.parent.matrix).inverted().to_3x3()@(Vector((x,-z,y))-arm.matrix_world@p.head)
            bpy.context.view_layer.update()
            mesh=obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
            floor=min(floor,min((mesh.matrix_world@v.co).z for v in mesh.data.vertices))
            for side in ('L','R'):
                key='foot_'+side
                x,y,z=model['bones'][key]['pivotXYZ']
                drift=max(drift,(arm.matrix_world@arm.pose.bones[key].head-Vector((x,-z,y))).length)
        assert drift<.00001 and floor>-.00001
        print('TEST',name,a,b,floor,drift,flush=True)

