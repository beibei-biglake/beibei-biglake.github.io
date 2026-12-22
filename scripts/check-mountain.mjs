// Run with node scripts/check-mountain.mjs. No browser or third-party packages.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import { GLTFLoader } from '../sim/vendor/GLTFLoader.js';
import { RiderRigController } from '../sim/js/rider-rig.js';
import { NpcSkiersSystem } from '../sim/js/npc-skiers.js';
import { blendNpcPose } from '../sim/js/npc-poses.js';
import { bakeFloodlights } from '../sim/js/mountain-light.js';

const near = (a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const pole={poolX:15,poolZ:-9,poolRadius:22,yaw:.76};
const map=bakeFloodlights([pole]);
assert.equal(map.tex.format,T.RedFormat);
assert.ok(map.sample(15,-9)>.98);
assert.equal(map.sample(-900,1),0);
assert.equal(bakeFloodlights([]).sample(0,0),0);
const double=bakeFloodlights([pole,pole]);
for (let x=15;x<80;x+=.25) {
  const value=map.sample(x,-9);
  assert.ok(value>=0 && value<=1 && value<=double.sample(x,-9)+1e-6);
  assert.ok(value>=map.sample(x+.25,-9)-.001);
  near(value,map.sample(30-x,-9));
}
const weights=new Float32Array(5);
for(const lean of [-1,-.21,0,.48,1]) for(const tuck of [0,.5,1]) for(const air of [0,.22,1,1.2]){
  blendNpcPose(weights,lean,tuck,air);
  assert.ok(weights.every(w=>w>=0 && w<=1));
  near(weights.reduce((a,b)=>a+b),1);
}

const loader=new GLTFLoader();
const asset=name=>readFile(new URL('../sim/models/'+name,import.meta.url));
async function model(name){
  const b=await asset(name+'.glb');
  const glb=await loader.parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
  glb.scene.updateMatrixWorld(true);
  return glb.scene;
}
async function parts(name){
  const scene=await model(name), result=[];
  scene.traverse(o=>{
    if(o.isMesh) result.push({geometry:o.geometry.clone().applyMatrix4(o.matrixWorld),material:o.material});
  });
  return result;
}
const slots={
  riderSki:await model('rider-ski'),
  riderSnowboard:await model('rider-snowboard'),
  npcSkiParts:await parts('npc-ski'),
  npcSnowboardParts:await parts('npc-snowboard'),
  rigSpec:JSON.parse(await asset('rig-spec.json')),
};
function poseSource(){
  const values=[];
  for(const scene of [slots.riderSki,slots.riderSnowboard]){
    scene.updateMatrixWorld(true);
    scene.traverse(o=>{if(o.isBone) values.push(...o.matrixWorld.elements)});
  }
  return values;
}
const rest=poseSource();
// A raised and sloped surface exposes use of the old, buried heightfield.
const hill=(x,z)=>10+.06*x-.21*z;
const trail={
  id:'d14-qingyun',isFeatured:true,halfWidth:20,
  points:Array.from({length:241},(_,i)=>[0,hill(0,5*i),5*i]),
};
const world={
  trails:[trail],getHeight:hill,snowHeight:(x,z)=>hill(x,z)+.38,
  getNormal:(x,z,out)=>out.set(-.06,1,.21).normalize(),
};
const player={currentTrail:trail,pos:new T.Vector3(0,hill(0,250),250)};
const system=new NpcSkiersSystem(new T.Scene(),world,slots);
assert.deepEqual(rest,poseSource());
assert.equal(system.agents.length,40);
assert.equal(system.instancedBatches.length,2);
for (const batch of system.instancedBatches) {
  assert.equal(batch.meshes.length,1);
  assert.ok(batch.animated);
  for (const mesh of batch.meshes) {
    const {position,normal}=mesh.geometry.morphAttributes;
    assert.equal(position.length,5);
    for(const attr of [...position,...normal]) assert.ok(attr.array.every(Number.isFinite));
    assert.notDeepEqual(position[1].array,position[2].array);
    assert.notDeepEqual(position[0].array,position[3].array);
    assert.notDeepEqual(position[0].array,position[4].array);
    assert.ok(mesh.morphTexture.image.data.every(Number.isFinite));
  }
}
system.seedAroundPlayer(player);
let wakes=0, airborne=0;
const m=new T.Matrix4(), v=new T.Vector3();
for (let frame=0;frame<240;frame++){
  player.pos.z+=.25;
  system.update(1/60,player);
  const local=system.agents.filter(a=>a.detail);
  assert.equal(system.wake.shadows.count,local.length);
  if(system.wake.snow.dust.mesh.visible) wakes++;
  for(const a of local){
    const c=a.contact;
    near(c.center.y,world.snowHeight(a.wx,a.wz));
    near(c.forward.dot(c.normal),0);
    near(c.ground.length(),1);
    if(a.hop>0) airborne++;
  }
  for (const batch of system.instancedBatches){
    const mesh=batch.meshes[0];
    assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
    assert.ok(mesh.morphTexture.image.data.every(Number.isFinite));
    // Grounded boards should rest on one edge, including in the middle of a turn.
    const base=mesh.geometry.attributes.position;
    const poses=mesh.geometry.morphAttributes.position;
    for(const a of batch.list){
      if(!a.detail || a.hop>0) continue;
      mesh.getMatrixAt(a.batchSlot,m);
      mesh.getMorphAt(a.batchSlot,{morphTargetInfluences:weights});
      let min=Infinity;
      for(let i=0;i<base.count;i++){
        if(base.getY(i)>.001) continue;
        v.set(0,0,0);
        for(let j=0;j<5;j++){
          v.x+=poses[j].getX(i)*weights[j];
          v.y+=poses[j].getY(i)*weights[j];
          v.z+=poses[j].getZ(i)*weights[j];
        }
        v.applyMatrix4(m);
        min=Math.min(min,v.y-world.snowHeight(v.x,v.z));
      }
      near(min,0,.032);
    }
  }
}
assert.ok(wakes>100 && airborne>0);
assert.deepEqual(rest,poseSource());
system.setEnabled(false);
assert.equal(system.wake.snow.dust.mesh.visible,false);
assert.equal(system.wake.snow.chips.mesh.visible,false);
assert.equal(system.wake.shadows.count,0);
assert.ok(system.wake.snow.dust.life.every(t=>!t));
assert.ok(system.wake.snow.chips.life.every(t=>!t));
const fallback=new NpcSkiersSystem(new T.Scene(),world);
fallback.seedAroundPlayer(player);
assert.ok(fallback.agents.every(a=>a.root.position.toArray().every(Number.isFinite)));

// Pool reuse, a moving camera while paused, switch on/off, and a
// second skier taking over a rig while the player is in an extreme pose.
function kit(source,ski){
  const rig=new RiderRigController(source,'rider-'+(ski?'ski':'snowboard'),slots.rigSpec);
  assert.ok(rig.winterKit);
  const g=new T.BoxGeometry(.1,.026,1.6);
  for(const x of ski?[-.154,.154]:[0]){
    const deck=new T.Mesh(g,new T.MeshStandardMaterial());
    deck.name=ski?'BDH ski':'BDH snowboard';
    deck.position.x=x;
    rig.bones.board_root.add(deck);
  }
  rig.snapFromPhysics({leanAngle:-.46,speed:13,tuckAmount:.56,grounded:true});
  return rig;
}
const hero={skiRig:kit(slots.riderSki,true),snowboardRig:kit(slots.riderSnowboard,false),
  kitLight:{uniforms:{}},night:{value:0}};
const held=poseSource();
const group=new T.Scene();
const busy=new NpcSkiersSystem(group,world,slots,null,undefined,undefined,hero);
const {pool,active}=busy.proximity;
const cam=new T.PerspectiveCamera(54,16/9,.1,1000);
const seen=new Set();
function checkPool(limit){
  group.updateMatrixWorld(true);
  assert.ok(active.size<=limit && pool.length<=10);
  assert.equal(pool.filter(o=>o.group.visible).length,active.size);
  for(const o of pool)if(o.guest){
    const agent=o.guest;
    seen.add(agent.id);
    assert.ok(active.has(agent));
    assert.ok(o.group.visible);
    assert.equal(o.rig.isSki,agent.isSki);
    const heroRig=agent.isSki?hero.skiRig:hero.snowboardRig;
    near(o.group.scale.x,agent.look.height);
    assert.notEqual(o.rig.bones.hips,heroRig.bones.hips);
    const geo=o.rig.skinnedMesh.geometry;
    assert.equal(geo.attributes.position,heroRig.skinnedMesh.geometry.attributes.position);
    assert.equal(geo.index.count===heroRig.skinnedMesh.geometry.index.count,agent.look.pack);
    for(const bone of Object.values(o.rig.bones))assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
    if(o.poles) for(const p of o.poles.poles)assert.ok(p.clearance>=-1e-5);
  }
  for(const batch of busy.instancedBatches)for(const a of batch.list) {
    assert.equal(a.close,active.has(a));
    const mesh=batch.meshes[0];
    mesh.getMatrixAt(a.batchSlot,m);
    if(!a.close) {
      for(let i=0;i<16;i++)near(m.elements[i],a.skierMatrix.elements[i],1e-4);
    }else assert.equal(m.elements[13],-100000);
    assert.equal(mesh.geometry.attributes.fit1.getW(a.batchSlot),Number(a.look.pack));
    assert.equal(mesh.geometry.attributes.fit0.getW(a.batchSlot),a.look.cut);
  }
}
for(let frame=0;frame<360;frame++){
  if(frame%3===0)busy.update(1/30,player);
  const t=busy.agents[(frame*13)%busy.agents.length].contact.center;
  cam.position.copy(t).add(new T.Vector3(0,2,3));
  cam.lookAt(t);
  const k=frame%4;
  busy.proximity.sync(cam,[128,64,48,32][k]);
  checkPool([5,4,2,1][k]);
}
assert.equal(seen.size,40);
busy.setEnabled(false);
checkPool(0);
assert.deepEqual(held,poseSource());
console.log('Mountain OK: 40 skiers, two animated batches, five poses, 360 moving camera views, '+pool.length+' shared rigs and no duplicate instances.');
