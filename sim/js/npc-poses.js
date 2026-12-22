import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';
import { fitPoles } from './ski-poles.js';

export function cloneGuest(model,geometry=model.geometry){
  const rest=model.skeleton;
  const group=new THREE.Group();
  const bones=rest.bones.map((b,i)=>{
    // A rig may be lent out after the player has started skiing. Rebuild
    // from inverse bind matrices, never copy a running player's pose.
    const joint=new THREE.Bone();
    joint.name=b.name;
    const matrix=rest.boneInverses[i].clone().invert();
    const parent=rest.bones.indexOf(b.parent);
    if(parent>=0)matrix.premultiply(rest.boneInverses[parent]);
    matrix.decompose(joint.position,joint.quaternion,joint.scale);
    return joint;
  });
  rest.bones.forEach((b,i)=>{
    const parent=rest.bones.indexOf(b.parent);
    (parent>=0?bones[parent]:group).add(bones[i]);
  });
  group.updateMatrixWorld(true);
  const mesh=new THREE.SkinnedMesh(geometry,model.material);
  mesh.userData.beidahuKit=1;
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.bind(new THREE.Skeleton(bones,rest.boneInverses.slice()),model.bindMatrix);
  group.add(mesh);
  return {group,mesh};
}

export function blendNpcPose(weights,lean,tuck,air) {
  tuck = THREE.MathUtils.clamp(tuck,0,1);
  const flight = THREE.MathUtils.clamp(air,0,1);
  const carve = THREE.MathUtils.clamp(lean/.54,-1,1)*(1-flight);
  const spare = Math.max(0,1-flight-Math.abs(carve));
  weights[0]=spare*(1-tuck);
  weights[1]=Math.max(0,-carve);
  weights[2]=Math.max(0,carve);
  weights[3]=spare*tuck;
  weights[4]=flight;
}

// Bake absolute positions and normals only once. All far skiers in a
// discipline can then share a single animated batch. Use a private rig
// reconstructed at bind even if a course is loaded while mid-turn.
export function makeNpcPoses(parts,isSki,slots) {
  const source=isSki?slots.riderSki:slots.riderSnowboard;
  if(!source||!slots.rigSpec||parts.length!==1)return null;
  const {geometry:low,material}=parts[0];
  if(!low.attributes._kit||!low.attributes.skinIndex)return null;
  let model;
  source.traverse(o=>{if(o.isSkinnedMesh&&o.userData.beidahuKit)model=o;});
  if(!model || model.skeleton.bones.length!==37)return null;
  const {group,mesh}=cloneGuest(model,low);
  const rig=new RiderRigController(group,isSki?'rider-ski':'rider-snowboard',slots.rigSpec);
  const poles=fitPoles(rig,{value:0});
  const g=low.clone();
  g.deleteAttribute('skinIndex');
  g.deleteAttribute('skinWeight');
  const {position,normal,skinIndex,skinWeight,_kit}=low.attributes;
  const {bones,boneInverses}=mesh.skeleton;
  const transforms=bones.map(()=>new THREE.Matrix4());
  const dirs=transforms.map(()=>new THREE.Matrix3());
  const v=new THREE.Vector3(), p=new THREE.Vector3(), n=new THREE.Vector3();
  const flat={getHeight:()=>0};
  g.morphAttributes.position=[];
  g.morphAttributes.normal=[];
  for(const [lean,tuck,air] of [[0,0,false],[-.54,0,false],[.54,0,false],[0,1,false],[0,0,true]]) {
    const input={speed:14,leanAngle:lean,tuckAmount:tuck,brakeAmount:0,grounded:!air,airTime:air ? .28 : 0};
    rig.time=0;
    rig.snapFromPhysics(input);
    rig.edgeAngle=isSki?lean*.66:0;
    rig.update(1/60,input);
    group.updateMatrixWorld(true);
    for(let i=0;i<bones.length;i++)transforms[i].multiplyMatrices(bones[i].matrixWorld,boneInverses[i]);
    if(poles) {
      poles.reset();
      poles.update(flat,input,{lift:0},1/60);
      for(let i=0;i<2;i++){
        const j=bones.length+i;
        const m=transforms[j]??=new THREE.Matrix4();
        poles.mesh.getMatrixAt(i,m);
        m.multiply(new THREE.Matrix4().makeTranslation(i ? .47 : -.47,-1.14,-.435));
        dirs[j]??=new THREE.Matrix3();
      }
    }
    for(let i=0;i<dirs.length;i++)dirs[i].getNormalMatrix(transforms[i]);
    const points=position.clone(), normals=normal.clone();
    for(let i=0;i<position.count;i++){
      const part=Math.round(_kit.getW(i)*255);
      p.set(0,0,0);
      n.set(0,0,0);
      for(let k=0;k<4;k++){
        const weight=skinWeight.getComponent(i,k);
        if(!weight)break;
        const j=part>=10?bones.length+part-10:skinIndex.getComponent(i,k);
        p.addScaledVector(v.fromBufferAttribute(position,i).applyMatrix4(transforms[j]),weight);
        n.addScaledVector(v.fromBufferAttribute(normal,i).applyMatrix3(dirs[j]),weight);
      }
      n.normalize();
      points.setXYZ(i,p.x,p.y,p.z);
      normals.setXYZ(i,n.x,n.y,n.z);
    }
    g.morphAttributes.position.push(points);
    g.morphAttributes.normal.push(normals);
  }
  return [{geometry:g,material}];
}
