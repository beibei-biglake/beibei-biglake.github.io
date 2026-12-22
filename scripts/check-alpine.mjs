// Fitted rider, sustained grab and actual slope contact. No renderer required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {RiderRigController} from '../sim/js/rider-rig.js';
import {SnowContact,snowHeightSampler} from '../sim/js/snow-contact.js';
import {fitPoles} from '../sim/js/ski-poles.js';
import {updateProfile,createVisorProbe} from '../sim/js/visor-probe.js';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {readWorld} from './terrain/read-world.mjs';

const model=name=>readFile(new URL('../sim/models/'+name,import.meta.url));
const spec=JSON.parse(await model('rig-spec.json'));
const loadKit=async type=>{
  const key='rider-'+type;
  const data=await model(key+'.glb');
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const rig=new RiderRigController(scene,key,spec);
  const {skeleton,geometry}=rig.skinnedMesh;
  assert.ok(rig.winterKit && rig.applyFootLock);
  assert.equal(skeleton.bones.length,37);
  const {position,normal,skinWeight,_kit}=geometry.attributes;
  assert.ok(position.count===_kit.count && _kit.normalized);
  scene.updateMatrixWorld(true);
  const v=new T.Vector3();
  for(let i=0;i<position.count;i++) {
    assert.ok(Math.abs(v.fromBufferAttribute(normal,i).length()-1)<.0001);
    assert.ok(Math.abs(skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i)-1)<.0001);
    v.fromBufferAttribute(position,i);
    assert.ok(rig.skinnedMesh.applyBoneTransform(i,v.clone()).distanceTo(v)<.0001);
  }
  const b=rig.bones;
  for(const name of ['hand','forearm']) {
    const diff=Math.abs(b[name+'_L'].position.length()-b[name+'_R'].position.length());
    assert.ok(diff<.0001);
  }
  const p={pos:new T.Vector3(),vel:new T.Vector3(0,0,15),heading:0,speed:15,
    boardType:type,leanAngle:0,airSpinAngle:0,airTime:0,tuckAmount:0,brakeAmount:0,grounded:true};
  return {scene,rig,b,p,c:new SnowContact()};
};

{
  const {rig,b,p,scene}=await loadKit('snowboard');
  const goal=new T.Vector3(.173,.109,-.049);
  const left=new T.Vector3(),right=new T.Vector3(),last=new T.Vector3(),wrist=new T.Vector3();
  let minSpan=1,locked=0,maxError=0,maxSpeed=0;
  for(const fps of [24,30,60,120])for(const lean of [-.5,-.25,0,.25,.5]) {
    Object.assign(p,{grounded:true,airTime:0,isGrabbing:false,leanAngle:lean});
    rig.snapFromPhysics(p);
    for(let i=0;i<2*fps;i++){
      const t=i/fps;
      p.grounded=t<=.1||t>1.43;
      p.airTime=p.grounded?0:t-.1;
      p.leanAngle=lean*Math.sin(t*8.3);
      p.isGrabbing=t>.166&&t<1.21;
      rig.update(1/fps,p);
      scene.updateMatrixWorld(true);
      b.hand_R.getWorldPosition(wrist);
      if(i>0)maxSpeed=Math.max(maxSpeed,wrist.distanceTo(last)*fps);
      last.copy(wrist);
      if(rig.smGrab>.97){
        locked++;
        maxError=Math.max(maxError,wrist.distanceTo(goal));
        minSpan=Math.min(minSpan,b.shin_L.getWorldPosition(left).z-b.shin_R.getWorldPosition(right).z);
      }
    }
  }
  assert.ok(maxError<.003 && locked>800 && minSpan>.47 && maxSpeed<9.5);
  console.log('Grab', {locked,maxError,minSpan,maxSpeed});
}


function traverseMap(world, rig, scene, poles, c, p) {
  const zAxis=new T.Vector3(0,0,1),up=new T.Vector3(0,1,0);
  let count=0,hits=0,bad=0,worst='',min=10,miss=0;
  const dt=1/30;
  const matrix=new T.Matrix4(),tip=new T.Vector3();
  for(const route of world.featuredTrails){
    const pts=route.points;
    c.reset();
    poles.reset();
    for(let j=0;j+1<pts.length;j++){
      const a=pts[j],b=pts[j+1],dx=b[0]-a[0],dz=b[2]-a[2];
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/(dt*17)));
      for(let k=0;k<n;k++){
        p.pos.set(a[0]+k*dx/n,0,a[2]+k*dz/n);
        p.pos.y=world.getHeight(p.pos.x,p.pos.z);
        p.heading=Math.atan2(dx,dz);
        p.speed=17;
        p.leanAngle=.492*Math.sin(count*dt*3.8);
        p.tuckAmount=Math.max(0,Math.cos(count*dt*2.08))**4;
        p.vel.copy(zAxis).applyAxisAngle(up,p.heading).multiplyScalar(17);
        if(k===0&&j===0)rig.snapFromPhysics(p);
        c.update(p,world,dt,true);
        scene.position.copy(c.center).addScaledVector(c.normal,c.lift);
        scene.quaternion.copy(c.ground);
        rig.edgeAngle=c.roll;
        rig.update(dt,p,c);
        poles.update(world,p,c,dt);
        for(let i=0;i<poles.poles.length;i++){
          const pole=poles.poles[i];
          if(pole.clearance<min){min=pole.clearance;worst=route.id+'/'+j}
          if(pole.clearance<-.001)bad++;
          if(pole.hit)hits++;
          poles.mesh.getMatrixAt(i,matrix);
          tip.set(0,-1.111,0).applyMatrix4(matrix).applyMatrix4(rig.bones.board_root.matrixWorld);
          miss=Math.max(miss,tip.distanceTo(pole.tip));
        }
        count++;
      }
    }
  }
  return {count, trails:world.featuredTrails.length,hits,bad,worst,min,miss};
}

{
  const world=readWorld();
  world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>8);
  const {rig,scene,c,p,b}=await loadKit('ski');
  assert.ok(Math.abs(b.hips.position.x)<.001);
  const poles=fitPoles(rig,{value:0});
  const report=traverseMap(world,rig,scene,poles,c,p);
  assert.ok(report.hits>100 && report.min>-.001 && report.miss<.00001);
  console.log('Pole contacts',report);

  const probe=createVisorProbe();
  const {uVisor,uVisorMix}=probe.uniforms;
  const {data,width,height}=uVisor.value.image;
  assert.equal(height,2);
  const row=new Uint8Array(width*4);
  const start=new T.Vector3().fromArray(world.heroTrail.points[0]);
  probe.update(world,start,.016);
  updateProfile(world,start.clone().add(new T.Vector3(0,1.53,0)),row);
  assert.deepEqual(data.subarray(0,row.length),row);
  assert.deepEqual(data.subarray(row.length),row);
  probe.update(world,start.clone().add(new T.Vector3(10,0,0)),.016);
  assert.equal(uVisorMix.value,0);
  assert.deepEqual(data.subarray(0,row.length),row);
  assert.notDeepEqual(data.subarray(row.length),row);
  probe.update(world,start.clone().add(new T.Vector3(210,0,0)),.016);
  assert.equal(uVisorMix.value,1);
  assert.deepEqual(data.subarray(0,row.length),data.subarray(row.length));
  console.log('Visor profile blends while moving and resets on a jump to a new site');
}
