import assert from 'node:assert/strict';
import {parkChallenger} from '../sim/js/park-race.js';
import {raceResult} from '../sim/js/race-clock.js';
import {buildRider} from './test-rider.mjs';
import {buildTerrainPark} from '../sim/js/terrain-park.js';
import {liftRoutes,cabinPivot} from '../sim/js/lift-path.js';
import {DualCameraRig} from '../sim/js/chase-camera.js';
import {FinishReplay,FinishTape} from '../sim/js/finish-replay.js';
import {GhostSystem,decodeGhostShareToken} from '../sim/js/ghost.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import * as T from '../sim/vendor/three.module.min.js';
import {SkiPhysics} from '../sim/js/physics.js';
import {SpecialZonesSystem} from '../sim/js/zones.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {readWorld} from './terrain/read-world.mjs';
const w=readWorld();
w.queryNearbyNets=buildSafetyNetting(new T.Scene(),w).queryNearbyNets;
let step=8;
w.snowHeight=snowHeightSampler(w,buildPisteGeometry(w),()=>step);
class Probe extends SpecialZonesSystem { _buildPowderZoneProps(){} }
const park=w.manifest.parkZone;
const {yaw,start}=park;
const sn=Math.sin(yaw),cs=Math.cos(yaw);
const rel=({x,z})=>[(x-start[0])*sn+(z-start[2])*cs,(x-start[0])*cs-(z-start[2])*sn];
const zones=new Probe(new T.Scene(),w);
const testRun=parkChallenger(w);
assert.equal(testRun.bestTime,20.4);
assert.equal(testRun.maxSpeedKmh,76);
assert.equal(testRun.trickScore,1620);
assert.ok(testRun.samples.every((s,i,arr)=>s.every(Number.isFinite)&&(!i||s[0]>arr[i-1][0])));
assert.equal(zones.trickScore,0);
assert.match(raceResult(20.36,testRun),/^同时冲线/);
assert.match(raceResult(19.94,testRun),/^领先0.5 秒/);
assert.match(raceResult(21.1,testRun),/^落后0.7 秒/);
const lift=liftRoutes(w).find(r=>r.name==='E');
const crossings=lift.towers.filter(t=>t.crossing);
assert.equal(crossings.length,2);
for(const t of crossings)for(const {side} of t.crossing){
  const [s,cross]=rel({x:t.x+t.cos*side,z:t.z-t.sin*side});
  assert.ok(Math.abs(cross)>15&&s>190);
}
const parkModels=buildTerrainPark(w,new T.MeshStandardMaterial(),createMountainLight().uniforms);
const [deck,hardware]=parkModels.children;
const solid=hardware.children[0];
let vertices=0,mismatch=0;
for(const m of [deck,solid]){
  const a=m.geometry.attributes;
  assert.ok(a.normal.array.every(Number.isFinite));
  assert.ok(a.position.array.every(Number.isFinite));
  vertices+=a.position.count;
}
const pa=deck.geometry.attributes.position;
for(let i=0;i<pa.count;i++){
  const err=Math.abs(pa.getY(i)-w.snowHeight(pa.getX(i),pa.getZ(i)));
  mismatch=Math.max(mismatch,err);
}
console.log('Park',vertices,'vertices, max mesh residual',mismatch.toFixed(5));
assert.ok(mismatch<.005);

// Probe every span over or beside the course, regardless of the current
// position of a specific cabin. Include the hangers, racks and deck.
function checkRope(q){
  const [d]=rel(q);
  if(d<20||d>325)return Infinity;
  let min=Infinity;
  for(let j=1;j<lift.path.length;j++){
    const a=lift.path[j-1].point,b=lift.path[j].point;
    const dx=b.x-a.x,dz=b.z-a.z;
    const u=T.MathUtils.clamp(((q.x-a.x)*dx+(q.z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);
    if(Math.hypot(q.x-a.x-u*dx,q.z-a.z-u*dz)>2.26)continue;
    min=Math.min(min,a.y+u*(b.y-a.y)-cabinPivot-.35-q.y);
  }
  for(const t of crossings){
    if(Math.abs((q.x-t.x)*t.sin+(q.z-t.z)*t.cos)<1.5)min=Math.min(min,t.anchor-9.43-q.y);
  }
  return min;
}

const saves=new Map([['beibei_beidahu_pb_v2_zone-park','{"trailId":"zone-park","bestTime":11}']]);
Object.defineProperty(globalThis,'localStorage',{value:{
  get length(){return saves.size},
  key:i=>Array.from(saves.keys())[i],
  getItem:k=>saves.get(k)||null,
  setItem:(k,v)=>saves.set(k,v),
}});
const point=new T.Vector3();
let views=0,groundGap=Infinity,riderGap=Infinity,lensGap=Infinity;
const peaks={};
let lipError=0,airMax=0,turnRate=0,wide=0,caption='',frames=0;
let watched=0,wideFilm=0,peakAfter=0;
function runtime(){
  const p=new SkiPhysics(w);
  p.specialZones=zones;
  zones.resetRun();
  p.resetToTrail('zone-park');
  return p;
}
const pb=new GhostSystem(new T.Scene());
assert.equal(pb.loadPB('zone-park'),null);
assert.deepEqual(pb.getAllPBs(),{});
function frame(rider,cam,prefix,film=false){
  const rig=rider.skiRig||rider.snowboardRig;
  function project(v,name){
    v.project(cam);
    const a=Math.max(Math.abs(v.x),Math.abs(v.y));
    if(film){wideFilm=Math.max(wideFilm,a);return}
    const key=prefix.split('/')[3]+'-'+(Number(prefix.split('/')[2])<30?'start':'run')+'-'+(cam.aspect<.75?'mobile':'pc');
    if(!peaks[key]||peaks[key].a<a)peaks[key]={a:a.toFixed(3),at:prefix+' '+name};
    if(a>wide){wide=a;caption=prefix+' '+name}
  }
  for(const b of ['head','hand_L','hand_R','hips']){
    rig.bones[b].getWorldPosition(point);
    if(b==='head')point.y+=.239;
    project(point,b);
  }
  for(const s of [-1,1])for(const k of [-1,1]){
    project(point.set(k*.166,0,s*(rider.skiRig?.925:.81)).applyMatrix4(rig.bones.board_root.matrixWorld),'board');
  }
  for(const p of rider.poleSet?.poles||[])project(point.copy(p.tip),'pole');
}
const scores=[];
for(const board of ['ski','snowboard']){
  const rider=await buildRider(board);
  for(const [test,type] of ['easy','speed','boost','spin'].entries()){
    const p=runtime(),hz=[24,60,30,120][test];
    step=[8,16,32,1024/48][test];
    p.setBoardType(board);
    const tape=new FinishTape(rider);
    rider.snapRig(p);
    pb.startRun('zone-park');
    const rigs=[];
    for(const aspect of [16/9,1,390/844,344/948])for(const lens of ['close','carve']){
      const cam=new T.PerspectiveCamera(57,aspect,.65,26000);
      const rig=new DualCameraRig(cam);
      rig.setPreset(lens);
      rig.snap(p);
      rigs.push({cam,rig,prev:cam.quaternion.clone(),lens});
    }
    let acc=0,launches=0,boxes=0,height=0,lastBox=false,disarmed=null;
    for(let i=0;i<hz*38;i++){
      const dt=1/hz;
      acc+=dt;
      while(acc>=1/60-1e-9){
        const f=zones.surface.near(p.pos.x,p.pos.z);
        const jump=type==='boost'&&p.grounded&&f?.type==='jump'&&f.v(p.pos.x,p.pos.z)>0&&f!==disarmed;
        if(jump)disarmed=f;
        const ground=p.grounded;
        p.step(1/60,{up:type!=='easy',jump,grab:true,left:type==='spin'&&!p.grounded&&p.airTime<.744,airSteer:false});
        acc-=1/60;
        if(ground&&!p.grounded){
          launches++;
          assert.equal(f?.type,'jump');
          assert.ok(Math.abs(f.v(p.pos.x,p.pos.z)-f.length*.5)<.377);
          const expected=f.boostVel*(type==='boost'?1.25:1);
          assert.ok(Math.abs(p.vel.y-expected)<.01);
        }
        if(p.onBox&&!lastBox)boxes++;
        lastBox=p.onBox;
        if(p.grounded){
          const h=w.supportHeight(p.pos.x,p.pos.z);
          lipError=Math.max(lipError,Math.abs(h-p.pos.y));
        }
      }
      rider.update(p,w,dt);
      rider.root.updateMatrixWorld(true);
      frames++;
      tape.add(p,dt);
      pb.update(dt,p,p.runDistanceM);
      const rig=rider.skiRig||rider.snowboardRig;
      rig.bones.head.getWorldPosition(point);
      point.y+=.28;
      riderGap=Math.min(riderGap,checkRope(point));
      const [d]=rel(p.pos);
      height=Math.max(height,rider.contact.air);
      for(const {cam,rig,prev,lens} of rigs){
        rig.update(dt,p,w);
        cam.updateMatrixWorld();
        views++;
        const rate=prev.angleTo(cam.quaternion)/dt;
        if(rate>turnRate)peaks.turn=[board,type,d.toFixed(2),lens,cam.aspect.toFixed(2),rate];
        turnRate=Math.max(turnRate,rate);
        prev.copy(cam.quaternion);
        const {x,y,z}=cam.position;
        groundGap=Math.min(groundGap,y-w.snowHeight(x,z));
        lensGap=Math.min(lensGap,checkRope(cam.position));
        frame(rider,cam,[board,type,d.toFixed(2),lens,cam.aspect.toFixed(3)].join('/'));
      }
      if(p.finished)break;
    }
    console.log(board,type,rel(p.pos)[0].toFixed(1)+'m',p.elapsedSec.toFixed(2)+'s',launches,boxes,zones.trickScore,'peak',height.toFixed(2));
    airMax=Math.max(airMax,height);
    assert.ok(p.finished&&p.grounded&&rel(p.pos)[0]>287);
    assert.equal(launches,3);
    assert.equal(boxes,2);
    scores.push(zones.trickScore);
    const outcome=pb.finishRun(p,p.runDistanceM);
    const share=decodeGhostShareToken(outcome.shareToken,w);
    assert.ok(share.bestTime>15&&share.samples.length===96);
    const ghostAir=share.samples.reduce((a,s)=>Math.max(a,s[3]-w.getHeight(s[2],s[4])),0);
    assert.ok(ghostAir>5.2);
    assert.equal(saves.size,2);
    assert.ok(pb.loadPB('zone-park').bestTime>15);
    assert.equal(JSON.parse(saves.get('beibei_beidahu_pb_v2_zone-park')).bestTime,11);
    const camera=new T.PerspectiveCamera(56,16/9,.32,26000);
    const film=new FinishReplay({world:w,camera,tape,rider,ghost:pb,npc:{group:new T.Group()},spray:{clear(){},update(){}}});
    assert.ok(film.begin(p));
    for(const aspect of [16/9,390/844]){
      camera.aspect=aspect;
      film.fit();film.play();
      for(let j=0;j<480&&film.playing;j++){
        film.frame(1/48,1);
        camera.updateMatrixWorld();
        rider.root.updateMatrixWorld(true);
        frame(rider,camera,'',true);
        watched++;
        peakAfter=Math.max(peakAfter,rider.contact.air);
        lensGap=Math.min(lensGap,checkRope(camera.position));
      }
    }
    film.close();
  }
}
console.log(peaks);console.log({scores,frames,watched,views,lipError,airMax,peakAfter,wide,wideFilm,caption,riderGap,lensGap,groundGap,turnRate});

assert.ok(lipError<.001);
assert.ok(riderGap>1.8&&lensGap>1.3&&groundGap>.4);
assert.ok(airMax>10&&Math.abs(peakAfter-airMax)<.12);
assert.ok(wide<.984&&wideFilm<.99);
assert.ok(turnRate<5);
assert.deepEqual(scores,[1170,1170,1170,1620,1170,1170,1170,1620]);
