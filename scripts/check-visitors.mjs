import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {buildOlympicLodge} from '../sim/js/olympic-lodge.js';
import {buildSummitCafe} from '../sim/js/summit-cafe.js';
import {buildVillage} from '../sim/js/beimei-village.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {createSnowSurface} from '../sim/js/snow-surface.js';
import {makeFinishGate,terraces} from '../sim/js/finish-gate.js';
import {makeStartGate} from '../sim/js/start-gate.js';
import {arrangeAudience} from '../sim/js/spectators.js';
import {visitorPose,animateVisitor} from '../sim/js/spectator-pose.js';

const world=readWorld(),piste=buildPisteGeometry(world);
let n=128;
world.snowHeight=snowHeightSampler(world,piste,()=>1024/n);
const snow=createSnowSurface(),{uniforms}=createMountainLight();
const gate=makeFinishGate(world,uniforms,snow);
world.summitCafe=buildSummitCafe(uniforms);
world.olympicLodge=buildOlympicLodge(uniforms);
const site=world.manifest.landmarks.find(p=>p.id==='beimei-village');
world.beimeiVillage=buildVillage(world,site,uniforms,snow.pools);
world.startBooth=makeStartGate(world,uniforms,new T.MeshBasicMaterial(),snow.pools).gate;
const venues=[gate.group,world.startBooth,world.summitCafe,world.olympicLodge,world.beimeiVillage.skiHall];
const people=arrangeAudience(world,gate);
assert.equal(people.length,34);
assert.equal(people.filter(p=>p.trackside).length,20);
let lowest=Infinity,checks=0;
const v=(...a)=>new T.Vector3(...a);
for(n of [32,48,64,128]){
  for(const [lo,hi,y] of terraces)for(const side of [-1,1]){
    for(let u=0;u<=20;u++)for(let j=0;j<=25;j++){
      const p=v(side*(28.05+.226*u),y,lo+(hi-lo)*j/25).applyMatrix4(gate.group.matrixWorld);
      lowest=Math.min(lowest,p.y-world.snowHeight(p.x,p.z));
      checks++;
    }
  }
}
console.log(checks,'snow heights. Thinnest margin',lowest.toFixed(3),'m');

const load=async key=>{
  const b=await readFile(new URL('../sim/models/'+key+'-ski.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  let body;
  scene.traverse(o=>{if(o.isSkinnedMesh&&o.geometry.attributes._kit)body=o});
  return body;
};
const skin=await load('rider'),stand=visitorPose(skin,skin.geometry);
const far=visitorPose(skin,(await load('npc')).geometry);
for(const pose of [stand,far]){
  assert.ok(Math.abs(pose.geometry.boundingBox.min.y)<1e-6);
  assert.ok(Math.abs(pose.geometry.boundingBox.max.y-1.85)<.08);
}
const data=new Float32Array(80),upper=new T.Matrix4(),lower=new T.Matrix4();
const goal=v(),delta=v(),wrist=v(),palm=v(),armJoint=v(),end=v();
let joints=0,tightest=Infinity,elbowError=0;
const nearFaces=(g,person)=>{
  const faces=[],origin=person.position.clone();
  origin.y+=.94;
  g.updateWorldMatrix(true,true);
  g.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry.attributes.stock)return;
    const {position}=o.geometry.attributes;
    const index=o.geometry.index.array;
    const get=(p,k)=>p.fromBufferAttribute(position,index[k]).applyMatrix4(o.matrixWorld);
    const tri=new T.Triangle();
    for(let k=0;k<index.length;k+=3){
      get(tri.a,k);get(tri.b,k+1);get(tri.c,k+2);
      if(tri.closestPointToPoint(origin,goal).distanceTo(origin)<1.29)faces.push(tri.clone());
    }
  });
  return faces;
};
for(const [i,person] of people.entries()){
  const {matrix,position}=person;
  const venue=venues.find(g=>g.name===person.venue);
  const faces=nearFaces(venue,person);
  assert.ok(faces.length);
  let margin=Infinity,part,tri,pt;
  const size=matrix.getMaxScaleOnAxis();
  const probe=(p,r,id)=>{
    delta.copy(p).applyMatrix4(matrix);
    for(const t of faces){
      const gap=t.closestPointToPoint(delta,goal).distanceTo(delta)-size*r;
      if(gap<margin){margin=gap;part=id;tri=t;pt=delta.clone()}
    }
  };
  const local=venue.worldToLocal(position.clone());
  for(const side of [-1,1]){
    probe(v(side*.19,.18,0),.105,'boot');
    probe(v(side*.19,.18,.164),.092,'toe');
    probe(v(side*.18,.54,.065),.133,'knee');
    const sole=v(side*.19,0,0).applyMatrix4(matrix);
    const gap=Math.min(...faces.map(t=>t.closestPointToPoint(sole,goal).distanceTo(sole)));
    assert.ok(gap<.008,'boot is above the floor at visitor '+i);
  }
  probe(v(0,1.1,0),.238,'chest');
  probe(stand.head,.18,'helmet');
  for(let j=0;j<360;j++){
    const t=j/24;
    animateVisitor(data,0,stand,person,t,person.trackside&&j>272?1:0);
    for(const [k,arm] of stand.arms.entries()){
      upper.fromArray(data,32*k);lower.fromArray(data,32*k+16);
      armJoint.copy(arm.elbow).applyMatrix4(upper);
      end.copy(arm.elbow).applyMatrix4(lower);
      wrist.copy(arm.wrist).applyMatrix4(lower);
      palm.copy(wrist).lerp(end,-.282);
      elbowError=Math.max(elbowError,armJoint.distanceTo(end));
      assert.ok(Math.abs(armJoint.distanceTo(arm.shoulder)-arm.a)<1e-6);
      assert.ok(Math.abs(end.distanceTo(wrist)-arm.b)<1e-6);
      if(j%3===0){
        probe(armJoint,.103,'elbow');
        probe(wrist,.086,'wrist');
        probe(palm,.087,'palm');
      }
      joints++;
    }
  }
  tightest=Math.min(tightest,margin);
  if(margin<.026)console.log(i,part,margin.toFixed(3),local.toArray(),tri,pt);
}
console.log('Joints',joints,'max seam',elbowError.toFixed(8),'m, nearest surface',tightest.toFixed(3));
assert.ok(elbowError<1e-6&&lowest>.05&&tightest>.01);
