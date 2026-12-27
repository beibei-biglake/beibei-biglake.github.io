import * as THREE from '../vendor/three.module.min.js';
import {blendNpcPose,poseCount} from './npc-poses.js';

// Distances are measured at a reference field of view. A close-up lens
// keeps a detailed skier even when the camera is a long way up the piste.
const levels=[
  {threshold:128,near:46,middle:138,far:720,rigs:5,guests:8},
  {threshold:64,near:34,middle:96,far:510,rigs:3,guests:5},
  {threshold:48,near:24,middle:76,far:400,rigs:2,guests:4},
  {threshold:0,near:13,middle:46,far:300,rigs:1,guests:2},
];
const priority=(a,b)=>a.rank-b.rank||a.id-b.id;

export class CrowdView {
  constructor(){
    this.matrix=new THREE.Matrix4();
    this.frustum=new THREE.Frustum();
    this.bounds=new THREE.Sphere(new THREE.Vector3(),3);
    this.list=[];
    this.rotation=new THREE.Euler();
    this.bank=new THREE.Quaternion();
    this.dummy=new THREE.Object3D();
    this.pose={morphTargetInfluences:new Float32Array(poseCount)};
    this.stats={visible:0,near:0,middle:0,far:0};
  }

  // 0: off screen, 1: silhouette, 2: patterned kit, 3: live skeleton.
  // Expand the viewing volume for the tails, airborne poses and shadows.
  choose(agents,camera,segments,rigs,middle,options){
    const {list,stats,bounds,frustum}=this;
    const profile=options||levels.find(level=>segments>=level.threshold);
    const fov=1.73/Math.max(.2,camera.projectionMatrix.elements[5]);
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(this.matrix);
    list.length=0;
    stats.near=stats.middle=stats.far=0;
    for(const a of agents){
      const last=a.level;
      a.level=0;
      a.batchSlot=-1;
      bounds.center.copy(a.contact.center);
      bounds.center.y+=a.hop+.88;
      const raw=camera.position.distanceTo(bounds.center);
      bounds.radius=raw<65?5.8:3;
      const d=raw*fov;
      if(d>profile.far+(last?28:0)||!frustum.intersectsSphere(bounds))continue;
      a.range=d;
      a.rank=d-(last===3?5:last===2?2:0);
      a.was=last;
      list.push(a);
    }
    list.sort(priority);
    for(const a of list){
      const type=Number(a.isSki);
      if(rigs[type]&&stats.near<profile.rigs&&a.range<profile.near+(a.was===3?6:0)){
        a.level=3;
        stats.near++;
      }else if(middle[type]&&stats.middle<profile.guests&&a.range<profile.middle+(a.was===2?14:0)){
        a.level=2;
        stats.middle++;
      }else{
        a.level=1;
        stats.far++;
      }
    }
    stats.visible=list.length;
  }

  // Keep the instance data in a dense prefix. Matrix, morph row and
  // fabric dyes must move together when someone enters or leaves view.
  submit(batch){
    const {dummy,pose}=this;
    const {meshes,dress,animated}=batch;
    let k=0;
    for(const a of batch.list){
      if(a.level!==batch.level)continue;
      a.batchSlot=k;
      const c=a.contact;
      dummy.scale.setScalar(a.look.height);
      dummy.position.copy(c.center).addScaledVector(c.normal,c.lift*a.look.height);
      dummy.position.y+=a.hop;
      const roll=a.isSki&&animated?0:c.roll;
      this.bank.setFromEuler(this.rotation.set(a.pitch,a.spin,roll,'YXZ'));
      dummy.quaternion.copy(c.ground).multiply(this.bank);
      dummy.updateMatrix();
      if(animated)blendNpcPose(pose.morphTargetInfluences,a.lean,a.tuck,a.hop/.42,a.action);
      for(let i=0;i<meshes.length;i++){
        const mesh=meshes[i];
        mesh.setMatrixAt(k,dummy.matrix);
        if(animated)mesh.setMorphAt(k,pose);
        dress[i]?.(k,a.look);
      }
      k++;
    }
    for(const mesh of meshes){
      mesh.count=k;
      mesh.visible=k>0;
      if(k){
        mesh.instanceMatrix.needsUpdate=true;
        if(animated)mesh.morphTexture.needsUpdate=true;
      }
    }
    // Low-detail fallback jackets use InstancedMesh colors. The color array
    // is stable between assignments, so upload it once only when a visible
    // slot actually changes rider palette.
    if(batch.colorState?.dirty){
      for(const mesh of meshes)if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      batch.colorState.dirty=false;
    }
  }
}
