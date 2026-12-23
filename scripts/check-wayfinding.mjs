import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildSafetyNetting} from '../sim/js/trail-assets.js';
import {SkiPhysics} from '../sim/js/physics.js';
import {samplePiste} from '../sim/js/piste-index.js';
import {turnSample} from '../sim/js/piste-joins.js';

const world=readWorld(),p=new SkiPhysics(world);
const {queryNearbyNets}=buildSafetyNetting(new T.Scene(),world);
const nodes=[...world.arJunctionsByTrail.values()].flat();
const options=nodes.flatMap(n=>n.branches);
const turns=new Set();
assert.ok(world.topologyStats.trailsWithJunctions>=50&&options.length>100);
assert.equal(new Set(options.map(b=>b.key)).size,options.length);
for(const [j,id] of [['J1','d9-jiuhao'],['J2','osm-917201351'],['J3','d15-xiaoyao'],['J4','d16-beimei']]){
  const sign=world.junctions.find(e=>e.id===j);
  assert.ok(sign.exit.branches.some(b=>b.targetTrailId===id));
  assert.ok(sign.divider);
}
const minimumGap=(x,z)=>{
  let gap=Infinity;
  for(const s of queryNearbyNets(x,z)){
    const dx=s.x2-s.x1,dz=s.z2-s.z1;
    const u=Math.min(1,Math.max(0,((x-s.x1)*dx+(z-s.z1)*dz)/(dx*dx+dz*dz)));
    gap=Math.min(gap,Math.hypot(x-s.x1-u*dx,z-s.z1-u*dz));
  }
  return gap;
};
let samples=0,nearest=Infinity,traces=0,straight=0;
function take(b,mode,pinned=false,frequency=.074,amplitude=8,phase=0){
  const tr=b.hostTrail,goal=b.targetTrail;
  p.resetToTrail(tr.id);
  if(pinned)p.tracker.pin=b;
  const start=Math.min(60,b.hostDistM-2);
  const finish=mode==='turn'?Math.min(66,b.lenM-2)
    :Math.min(66,world.trailCumMap.get(tr.id).at(-1)-b.hostDistM-2);
  const path=[];
  for(let s=-start;s<finish;s+=.25){
    const point=mode==='turn'?turnSample(world,b,s):samplePiste(world,tr,b.hostDistM+s);
    const lateral=mode==='carve'?Math.sin(s*frequency+phase)*amplitude:0;
    const x=point.x-point.tz*lateral,z=point.z+point.tx*lateral;
    const yaw=Math.atan2(x-p.pos.x,z-p.pos.z);
    p.pos.set(x,world.getHeight(x,z),z);
    p.heading=yaw;
    p.vel.set(15*Math.sin(yaw),0,15*Math.cos(yaw));
    p.speed=15;
    p.tracker.step(p,1/60,mode==='carve'?-Math.sign(lateral):0);
    if(p.tracker.switched)path.push(p.tracker.switched.id);
  }
  assert.deepEqual(path,mode==='turn'?[goal.id]:[],b.key+' '+mode+(pinned?' pinned':''));
  traces++;
  if(mode!=='turn')straight++;
}
for(const b of options){
  for(let s=-Math.min(51,b.hostDistM);s<Math.min(95,b.lenM-1);s+=.5){
    const {x,z}=turnSample(world,b,s);
    const d=minimumGap(x,z);
    assert.ok(d>2.45,b.key+' net clearance '+d);
    assert.ok(world.getSurfaceInfo(x,z).piste>.24,b.key+' leaves groomed snow');
    assert.equal(world.queryNearbyTrees(x,z,1.85).length,0,b.key+' tree on turn');
    nearest=Math.min(nearest,d);
    samples++;
  }
  take(b,'turn');
  take(b,'turn',true);
  turns.add(b.key);
  if(!b.handoff){
    take(b,'straight');
    take(b,'straight',true);
    take(b,'carve');
    if(process.argv.includes('--extended')){
      for(const [rate,amp] of [[.074,8],[.051,5],[.108,7],[.045,8]]){
        for(let i=0;i<12;i++)take(b,'carve',false,rate,amp,i*Math.PI/6);
      }
    }
  }
}
console.log(world.topologyStats,{turns:turns.size,traces,straight,samples,nearest});
