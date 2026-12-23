// node scripts/check-fences.mjs [--report] — check the game mesh and the
// collision hash together. Coverage is centreline metres, not mesh length.
import assert from 'node:assert/strict';
import {Scene,Vector3} from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildSafetyNetting,buildPisteGeometry} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {surveyBanks} from '../sim/js/rock-banks.js';
import {surveyShoulders} from '../sim/js/piste-shoulders.js';
import {liftSupports} from '../sim/js/lift-path.js';
import {SkiPhysics} from '../sim/js/physics.js';

const world=readWorld(),scene=new Scene();
let step=8;
world.banks=surveyBanks(world,128);
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>step);
const system=buildSafetyNetting(scene,world),spans=system.netSegments;
world.queryNearbyNets=system.queryNearbyNets;
const geo=scene.getObjectByName('piste-nets').geometry,vertices=geo.attributes.position;
const per=vertices.count/spans.length;
assert.equal(per,10);
assert.ok(system.markerPoleCount>200);
const near=world.pisteIndex.observer(),powder=world.manifest.powderZone;
const byId=new Map(world.trails.map(t=>[t.id,[]]));
let nearest=Infinity,physicalLength=0;
for(const s of spans){
  const dx=s.x2-s.x1,dz=s.z2-s.z1;
  if(s.trailId){
    byId.get(s.trailId).push(s);
    assert.ok(s.to>s.from);
  }
  physicalLength+=Math.hypot(dx,dz);
  assert.ok(Math.abs(Math.hypot(s.nx,s.nz)-1)<1e-6);
  assert.ok(Math.abs(s.nx*dx+s.nz*dz)<1e-6);
  assert.ok(world.queryNearbyNets(s.x1+.5*dx,s.z1+.5*dz).includes(s));
  for(let i=0;i<=6;i++){
    const x=s.x1+i*dx/6,z=s.z1+i*dz/6;
    assert.ok(((x-powder.center[0])/powder.radiusX)**2+((z-powder.center[2])/powder.radiusZ)**2>1);
    for(const hit of near(x,z)){
      nearest=Math.min(nearest,Math.sqrt(hit.d2));
      if(s.trailId&&hit.trail.id!==s.trailId){
        assert.ok(hit.d2>hit.trail.halfWidth**2,s.trailId+' intersects '+hit.trail.name);
      }
    }
  }
}
assert.ok(nearest>10,'Net across a playable line');
let towerClearance=Infinity;
for(const lift of world.lifts)for(const p of liftSupports(lift.points,world.getHeight)){
  for(const s of world.queryNearbyNets(p.x,p.z)){
    const dx=s.x2-s.x1,dz=s.z2-s.z1;
    const t=Math.max(0,Math.min(1,((p.x-s.x1)*dx+(p.z-s.z1)*dz)/(dx*dx+dz*dz)));
    towerClearance=Math.min(towerClearance,Math.hypot(p.x-s.x1-t*dx,p.z-s.z1-t*dz));
  }
}
assert.ok(towerClearance>2.4,'Net clips a lift support');

const rows=[];
for(const trail of world.trails){
  const length=world.trailCumMap.get(trail.id).at(-1),list=byId.get(trail.id);
  const samples=new Uint8Array(Math.ceil(length));
  for(const s of list)for(let d=s.from;d<s.to;d++)samples[d]|=s.side<0?1:2;
  const oneSide=samples.filter(s=>s===1||s===2).length;
  const both=samples.filter(s=>s===3).length;
  if(trail.isBranch||(!trail.isPark&&!/雪道引线|连接道/.test(trail.name))){
    assert.ok(list.some(s=>s.from>=length*.5),trail.name+' lost its lower fences');
  }
  if(trail.code==='H10')assert.ok(oneSide+both>length*.67&&oneSide>length*.1);
  if(trail.id==='yangguang'||trail.id==='xingguang')assert.ok(both<length*.5);
  rows.push({id:trail.id,name:trail.name,metres:Math.round(length),oneSide,both,open:Math.round(length)-oneSide-both});
}
if(process.argv.includes('--report'))console.table(rows);
const sum=key=>rows.reduce((v,r)=>v+r[key],0);
const metres=Math.round(world.trails.reduce((v,t)=>v+world.trailCumMap.get(t.id).at(-1),0));
console.log({trails:rows.length,spans:spans.length,physicalMetres:Math.round(physicalLength),
  metres,oneSide:sum('oneSide'),both:sum('both'),open:metres-sum('oneSide')-sum('both'),
  nearest:nearest.toFixed(2),towerClearance:towerClearance.toFixed(2)});

// Reproduce the formerly invisible catch 1.5 km down D15. Keep the camera
// still while switching tiers; an unchanged eye must not leave stale posts.
const probe=spans.find(s=>s.trailId==='d15-xiaoyao'&&s.side===1&&s.from<=1500&&s.to>1500);
assert.ok(probe);
const x=(probe.x1+probe.x2)*.5,z=(probe.z1+probe.z2)*.5;
const eye=new Vector3(-883,707.4,-59);
const nearIndex=spans.indexOf(probe)*per;
const reference=JSON.stringify(spans);
let peakTriangles=0;
for(const segs of [128,64,48,32,128]){
  step=1024/segs;
  world.banks=surveyBanks(world,segs);
  world.shoulders=surveyShoulders(world,spans,segs);
  system.refit(segs);
  system.selectPoles(eye,segs);
  const draw=geo.index.array.subarray(0,geo.drawRange.count);
  assert.ok(draw.includes(nearIndex));
  assert.ok(draw.every(i=>i<vertices.count));
  peakTriangles=Math.max(peakTriangles,draw.length/3);
  assert.ok(draw.length<geo.index.count*.4);
  for(const name of ['net-posts','net-caps','net-pads','piste-markers','marker-discs']){
    const group=scene.getObjectByName(name),mat=group.instanceMatrix.array;
    assert.ok(group.count<group.instanceMatrix.count);
    if(name==='net-posts')assert.ok(group.count>0);
    const offset=name==='net-pads'?0:name.startsWith('net-')?-.05:-.04;
    for(let i=12;i<group.count*16;i+=16){
      const expected=world.snowHeight(mat[i],mat[i+2])+offset;
      assert.ok(Math.abs(mat[i+1]-expected)<.002,name+' refit');
    }
  }
  assert.ok(JSON.stringify(spans)===reference,'Changing terrain quality moved a collider');
  const p=new SkiPhysics(world);
  p.resetToTrail(probe.trailId);
  p.spawnAt(x+3*probe.nx,z+3*probe.nz,Math.atan2(-probe.nx,-probe.nz),16);
  for(let k=0;k<24&&!p.netBounceTimer;k++)p.step(1/60,{});
  assert.equal(p.collisionEvent?.type,'net-catch');
  let minTop=Infinity,maxSkirt=-Infinity;
  for(let i=0;i<spans.length;i++){
    const first=i*per,s=spans[i];
    assert.ok(Math.hypot(vertices.getX(first)-s.x1,vertices.getZ(first)-s.z1)<.001);
    assert.ok(Math.hypot(vertices.getX(first+per-1)-s.x2,vertices.getZ(first+per-1)-s.z2)<.001);
    for(let j=first;j<first+per-2;j+=2){
      // Interpolate the actual triangles, also sampling between vertices.
      for(const t of [0,.25,.5,.75,1]){
        const x=vertices.getX(j)*(1-t)+vertices.getX(j+2)*t;
        const z=vertices.getZ(j)*(1-t)+vertices.getZ(j+2)*t;
        const y=world.snowHeight(x,z);
        const skirt=vertices.getY(j)*(1-t)+vertices.getY(j+2)*t-y;
        const top=vertices.getY(j+1)*(1-t)+vertices.getY(j+3)*t-y;
        minTop=Math.min(minTop,top);
        maxSkirt=Math.max(maxSkirt,skirt);
      }
    }
  }
  assert.ok(minTop>1.2&&maxSkirt<.01,'Buried or floating net at '+segs);
  console.log({segs,minTop:minTop.toFixed(2),maxSkirt:maxSkirt.toFixed(2),triangles:draw.length/3});
}
// Camera culling may suppress all drawing; collision queries stay intact.
system.selectPoles(new Vector3(7500,3000,7500));
assert.equal(geo.drawRange.count,0);
assert.ok(world.queryNearbyNets(x,z).includes(probe));
system.selectPoles(eye);
assert.ok(geo.drawRange.count>0&&peakTriangles<40000);
