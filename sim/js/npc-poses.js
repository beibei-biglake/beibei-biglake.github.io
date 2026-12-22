import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';

// Each NPC GLB is a collection of closed pieces, with split normals at
// hard edges. Weld only for labelling, keeping the original vertex data.
function components(geo) {
  const p = geo.attributes.position, faces = geo.index.array;
  const parent = Array.from({length:p.count},(_,i)=>i);
  const root = i => parent[i]===i ? i : (parent[i]=root(parent[i]));
  const join = (i,j) => { parent[root(i)]=root(j); };
  const points = new Map();
  for (let i=0; i<p.count; i++) {
    const key = [p.getX(i),p.getY(i),p.getZ(i)].map(v=>Math.round(v*10000)).join();
    if (points.has(key)) join(i,points.get(key));
    else points.set(key,i);
  }
  for (let t=0; t<faces.length; t+=3) {
    join(faces[t],faces[t+1]);
    join(faces[t+1],faces[t+2]);
  }
  const groups = new Map();
  for (let i=0; i<p.count; i++) {
    const id = root(i);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(i);
  }
  return groups.values();
}

function bindSegments(geo,isSki,jacket) {
  const p = geo.attributes.position;
  const bindings = new Array(p.count);
  const v = new THREE.Vector3();
  for (const indices of components(geo)) {
    const box = new THREE.Box3();
    for (const i of indices) box.expandByPoint(v.fromBufferAttribute(p,i));
    const c = box.getCenter(v);
    const lateral = isSki ? c.x : c.z;
    const side = lateral>0 ? '_L' : '_R';
    const min = box.min.y, max = box.max.y;
    const wingspan = Math.abs(lateral-(isSki ? .165 : .08));
    // Measurements of the two 1.72 m models in models/src/v09-assets.
    let bone;
    if (isSki && min<.24 && (max>.90 || Math.abs(c.x)>.5)) bone='hand'+side;
    else if (max<.25) bone=isSki ? 'foot'+side : 'board_root';
    else if (min<.2 && max<.9) bone='leg';
    else if (c.y>1.4) bone='head';
    else if (jacket && max-min>.50) bone='torso';
    else if (jacket && c.y>1.29 && wingspan<.14) bone='hood_tip';
    else if (!jacket && wingspan<.265) bone='pack_sway';
    else if (!jacket) bone=(wingspan>(isSki ? .414 : .595) ? 'hand':'forearm')+side;
    else bone=(wingspan<(isSki ? .30 : .36) ? 'upper_arm':'forearm')+side;
    for (const i of indices) {
      const y=p.getY(i);
      if (bone==='leg') {
        bindings[i] = ['shin'+side,'thigh'+side,THREE.MathUtils.smoothstep(y,.50,.63)];
      } else if (bone==='torso') {
        bindings[i] = ['hips','chest',THREE.MathUtils.smoothstep(y,.81,1.26)];
      } else bindings[i] = [bone,bone,0];
    }
  }
  return bindings;
}

// Clone bones only. Sampling poses cannot affect the active player, their
// board meshes or the source GLB. No skeletons run per NPC during play.
function sampler(source, isSki, spec) {
  const rest = source.getObjectByName('board_root');
  if (!rest) return null;
  const group = new THREE.Group(), bones=[];
  function copy(src) {
    const joint = new THREE.Bone().copy(src,false);
    bones.push(joint);
    for (const child of src.children) if (child.isBone) joint.add(copy(child));
    return joint;
  }
  group.add(copy(rest));
  if (bones.length!==37) return null;
  group.updateMatrixWorld(true);
  const mesh = new THREE.SkinnedMesh();
  const skeleton = new THREE.Skeleton(bones);
  mesh.bind(skeleton);
  group.add(mesh);
  const rig = new RiderRigController(group,isSki?'rider-ski':'rider-snowboard',spec);
  function sample(lean,tuck=0,air=false) {
    rig.time=0;
    rig.edgeAngle=0;
    const input={speed:14,leanAngle:lean,tuckAmount:tuck,brakeAmount:0,grounded:!air,airTime:air ? .28 : 0};
    rig.snapFromPhysics(input);
    rig.edgeAngle=isSki ? lean*.66 : 0;
    rig.update(1/60,input);
    group.updateMatrixWorld(true);
    const pose={};
    bones.forEach((b,i)=>{
      const matrix=new THREE.Matrix4().multiplyMatrices(b.matrixWorld,skeleton.boneInverses[i]);
      if (b.name==='head') {
        // The small models already look downhill in their rest pose. The
        // hero's snowboard helmet starts side-on. Retarget about the visor
        // centre so this extra yaw doesn't twist their heads backwards.
        const pivot = new THREE.Vector3(isSki ? .19:.116,1.53,isSki ? .19:.118).applyMatrix4(matrix);
        const forward = new THREE.Vector3(0,0,1).transformDirection(matrix);
        const yaw = -lean*.44 - Math.atan2(forward.x,forward.z);
        const correction = new THREE.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z)
          .multiply(new THREE.Matrix4().makeRotationY(yaw))
          .multiply(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
        matrix.premultiply(correction);
      }
      pose[b.name]={matrix,normal:new THREE.Matrix3().getNormalMatrix(matrix)};
    });
    return pose;
  }
  return [sample(0),sample(-.54),sample(.54),sample(0,1),sample(0,0,true)];
}

export function makeNpcPoses(parts, isSki, slots) {
  const source = isSki ? slots.riderSki : slots.riderSnowboard;
  if (!source || !slots.rigSpec || parts.length!==2 ||
      !parts.every(p=>p.geometry.index && p.geometry.attributes.normal)) return null;
  const poses = sampler(source,isSki,slots.rigSpec);
  if (!poses) return null;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return parts.map(({geometry:original,material})=>{
    const geometry=original.clone();
    const bindings=bindSegments(geometry,isSki,material.name==='NPC_Jacket');
    const {position,normal}=geometry.attributes;
    geometry.morphAttributes.position=[];
    geometry.morphAttributes.normal=[];
    for (const pose of poses) {
      const out=position.clone(), normals=normal.clone();
      bindings.forEach(([from,to,t],i)=>{
        const start=pose[from], end=pose[to];
        a.fromBufferAttribute(position,i).applyMatrix4(start.matrix);
        b.fromBufferAttribute(position,i).applyMatrix4(end.matrix);
        a.lerp(b,t);
        out.setXYZ(i,a.x,a.y,a.z);
        a.fromBufferAttribute(normal,i).applyMatrix3(start.normal);
        b.fromBufferAttribute(normal,i).applyMatrix3(end.normal);
        a.lerp(b,t).normalize();
        normals.setXYZ(i,a.x,a.y,a.z);
      });
      geometry.morphAttributes.position.push(out);
      geometry.morphAttributes.normal.push(normals);
    }
    return {material,geometry};
  });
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
