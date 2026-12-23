import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';
import {fitSkierBalance,skierAction} from './npc-motion.js';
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

// Neutral, two loaded edges, fast tuck, open flight, two edge changes,
// compression and a fully reached grab. The deck and cuffs are sampled
// from the same bind matrices as the live skeleton.
const poses=[
  {lean:0},{lean:-.54},{lean:.54},{tuck:1,speed:22},{air:true},
  {reach:1,aim:-.66},{reach:-1,aim:.66},
  {impact:1,tuck:.57,brake:.13},{air:true,grab:true},
  {novice:1,brake:.24,speed:8},
];
export const poseCount=poses.length;

export function blendNpcPose(weights,lean,tuck,air,action){
  const {clamp}=THREE.MathUtils;
  const fold=clamp(action?.fold??tuck,0,1),flight=clamp(action?.flight??air,0,1);
  const grab=action?.grab||0;
  const compression=action?Math.max(action.impact,action.preload,action.slip*.57):0;
  const shift=action?clamp(action.reach+action.wave*.082,-1,1):0;
  const carve=clamp(lean/.54,-1,1);
  const load=(1-flight)*clamp(compression,0,1);
  const edge=(1-flight-load)*(1-.21*fold)*Math.abs(carve);
  const free=Math.max(0,1-flight-load-edge);
  const release=free*Math.min(1,Math.abs(shift)+(action?.rise||0)*.53)*(1-fold);
  weights[0]=Math.max(0,free*(1-fold)-release);
  weights[1]=carve<0?edge:0;
  weights[2]=carve>0?edge:0;
  weights[3]=free*fold;
  weights[4]=flight*(1-grab);
  // Pressure can be low while the torso is still rising. Cross-fade
  // through that instant so the pole hand never swaps in a single frame.
  const across=THREE.MathUtils.smoothstep(shift,-.19,.19);
  weights[5]=release*across;
  weights[6]=release*(1-across);
  weights[7]=load;
  weights[8]=flight*grab;
  // Beginners carry the open stance into a turn. Keep the tuck,
  // landing and aerial poses independent of the snowplough.
  const novice=(action?.novice||0)*(.79+.21*(action?.slip||0));
  weights[9]=0;
  if(novice){
    for(const i of [0,1,2,5,6]){
      const part=weights[i]*novice*(i===0?1:.43);
      weights[i]-=part;
      weights[9]+=part;
    }
  }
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
  fitSkierBalance(rig);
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
  for(const pose of poses){
    const {lean=0,tuck=0,speed=14,brake=0,air=false,grab=false,reach=0,aim=lean/.54,impact=0,novice=0}=pose;
    const action=skierAction();
    Object.assign(action,{load:Math.abs(lean/.54),bank:isSki?0:lean*.73,aim,
      reach,rise:Math.abs(reach),impact,grab:Number(grab),novice,expert:novice?0:.64,slip:brake});
    const input={speed,action,leanAngle:lean,tuckAmount:tuck,brakeAmount:brake,
      grounded:!air,airTime:air?.33:0,isGrabbing:grab};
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
        const j=(part===10||part===11)?bones.length+part-10:skinIndex.getComponent(i,k);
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
