import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {SkiPhysics} from '../sim/js/physics.js';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {cabinPivot,dockFloor,rideLift} from '../sim/js/lift-path.js';
import {createLiftSystem} from '../sim/js/lift-system.js';
import {addLiftPlatform} from '../sim/js/lift-platform.js';
import {LiftRide,rideFor} from '../sim/js/lift-ride.js';
import {leftLiftExit,liftApproach,stationBounds} from '../sim/js/lift-transfer.js';
import {dockPoint} from '../sim/js/lift-docks.js';

const world=readWorld(),scene=new T.Scene(),light=createMountainLight().uniforms;
const snow=buildPisteGeometry(world);
let step=8;
world.snowHeight=snowHeightSampler(world,snow,()=>step);
world.queryNearbyNets=buildSafetyNetting(scene,world).queryNearbyNets;
const lines=createLiftSystem(scene,world,null,light);
const v=new T.Vector3(),t=new T.Vector3(),camera=new T.PerspectiveCamera(60,1.8,.12,8000);
const ride=new LiftRide(camera,world);
const pos=(d,x,z)=>{
  const a=x-d.stationX,b=z-d.stationZ;
  return [a*d.cos-b*d.sin,a*d.sin+b*d.cos];
};
const dt=1/60;
const B=world.transferLanes.find(l=>l.dock.code==='B').dock;
const D=world.transferLanes.find(l=>l.dock.code==='D').dock;
const upD=world.liftExits.find(e=>e.id===D.exitId);
const lift=(d)=>world.liftExits.find(e=>e.id===d.exitId);
assert.equal(world.liftDocks.length,4);
assert.equal(world.transferLanes.length,2);
assert.equal(D.alternate,B.link);
assert.equal(world.trails.find(tr=>tr.id===B.alternate).code,'H10');
assert.equal(world.trails.find(tr=>tr.id===lift(B).primaryTrailId).code,'H18');
assert.equal(world.trails.find(tr=>tr.id===lift(D).primaryTrailId).code,'H6');
assert.deepEqual(lines.routes.filter(r=>r.chair).map(r=>r.name),['B']);

for(const d of world.liftDocks){
  const r=lines.routes.find(r=>r.name===d.code);
  const group=addLiftPlatform(scene,world,d,light,{add(){}},r);
  assert.equal(group.levels.length,2);
  for(const {object} of group.levels)object.traverse(part=>{
    for(const attr of Object.values(part.geometry?.attributes||{}))assert.ok(attr.array.every(Number.isFinite));
  });
  const tower=d.upper?r.towers.at(-1):r.towers[0];
  assert.equal(tower.dock,d);
  assert.ok(Math.hypot(tower.x-d.stationX,tower.z-d.stationZ)<.01);
  const time=d.upper?r.path[r.endUphill].seconds:0;
  rideLift(r,time,v,t);
  for(step of [8,16,1024/48,32]){
    const floor=v.y-cabinPivot-world.snowHeight(v.x,v.z);
    assert.ok(Math.abs(floor-dockFloor)<.001,d.id+' is off its deck');
  }
  const p=new SkiPhysics(world);
  p.resetToTrail('osm-917201347');
  p.spawnAt(d.stationX,d.stationZ,d.yaw,4);
  assert.equal(!!liftApproach(p),!d.upper);
  stationBounds(p);
  assert.ok(Math.hypot(p.pos.x-d.stationX,p.pos.z-d.stationZ)>5.9);
  if(d.upper)continue;
  const car=rideFor(lines,lift(d));
  if(d.chair){
    assert.ok(car.seats.every(s=>s.index!==1&&s.index!==3));
    assert.ok(car.riderDeck);
    for(const {index,pose} of car.seats){
      assert.equal(pose.elements[12],(index-2.5)*.648);
      assert.ok(pose.elements[10]>0);
    }
  }
  assert.ok(r.seconds/r.cars>=9&&r.seconds/r.cars<16);
  for(const board of ['ski','snowboard']){
    ride.start(lift(d),car,{board});
    for(const fraction of [0,.001,.15,.7,.99,1]){
      ride.seek(fraction);
      lines.update(dt,800,ride);
      for(const mode of [0,1,2]){
        ride.setView(mode);
        ride.aim(dt);
        camera.updateMatrixWorld();
        lines.select(camera,true);
        assert.ok(camera.position.toArray().every(Number.isFinite));
        const body=lines.group.getObjectByName(d.chair?'B / open chairs':'Alpine cabins');
        assert.ok(body.count>0);
        if(mode===1)assert.equal(car.viewer,2);
      }
      assert.equal(car.riderBoard,d.chair?board:undefined);
      if(fraction===0||fraction===1){
        assert.equal(car.matrix.elements[5],1);
        assert.ok(Math.abs(car.speed-1.37)<.001);
      }
    }
    assert.ok(ride.arrived);
    ride.stop();
    assert.ok(!car.ridden&&!car.riderBoard&&car.viewer==null);
  }
  // The waiting action must be present even if the skier got here
  // from another run. No auto-boarding, jumping, falling or race hijack.
  const loc=dockPoint(d,19,-14);
  p.spawnAt(loc.x,loc.z,d.yaw,8);
  assert.equal(liftApproach(p).dock,d);
  assert.ok(liftApproach(p).ready&&!p.transfer);
  p.grounded=false;
  assert.ok(!liftApproach(p).ready);
  p.grounded=true;p.crashTimer=.42;
  assert.ok(!liftApproach(p).ready);
  p.crashTimer=0;p.activeMission={};
  assert.equal(liftApproach(p),null);
  p.activeMission=null;
  const bypass=dockPoint(d,121,0);
  p.spawnAt(bypass.x,bypass.z,d.yaw);
  assert.equal(liftApproach(p),null);
}

// Free skiing down Zhuifeng should show the turn before B is in reach.
// A brief left turn past the sign leads into the queue without a tree hit.
// Continuing straight must never offer boarding or take control.
const h10=world.trails.find(t=>t.id===B.alternate);
for(const board of ['ski','snowboard'])for(const speed of [12,20,26]){
  for(const turn of [true,false]){
    const p=new SkiPhysics(world);
    p.setBoardType(board);
    p.resetToTrail(h10.id);
    const from=h10.points.findIndex(a=>a[0]<B.stationX+150);
    const [x,,z]=h10.points[from],[a,,b]=h10.points[from+1];
    p.spawnAt(x,z,Math.atan2(a-x,b-z),speed);
    let hint=0,start=-1,boardable=false;
    for(let i=0;i<960;i++){
      if(start<0&&p.pos.x<=B.stationX+43)start=i;
      if(start<0&&leftLiftExit(p)===B)hint++;
      p.step(dt,{left:turn&&start>=0&&i<start+16});
      assert.ok(!p.transfer&&!p.crashTimer&&!p.netBounceTimer&&!p.collisionEvent);
      if(liftApproach(p)?.ready){boardable=true;break;}
      if(p.pos.x<B.stationX-64)break;
    }
    assert.ok(hint>=100&&start>0);
    assert.equal(boardable,turn);
    assert.equal(leftLiftExit(p),null);
  }
}
console.log('12 H10 approaches: left to B or straight past, both skis and boards');

let runs=0,clearance=Infinity;
for(const d of [B,D]){
  for(const board of ['ski','snowboard'])for(const short of [false,true])for(const up of [false,true]){
    const p=new SkiPhysics(world);
    p.setBoardType(board);
    p.resetToTrail(d.link,null,short);
    assert.ok(p.transfer&&!liftApproach(p).ready);
    let ready=false,rest=0;
    for(let i=0;i<60*45;i++){
      p.step(dt,{up});
      const {x,z}=p.pos;
      const location=liftApproach(p);
      assert.equal(location?.dock,d);
      assert.ok(!p.collisionEvent&&!p.crashTimer&&!p.finished&&p.grounded);
      const [u,v]=pos(d,x,z);
      if(d===B){
        const [a,b]=pos(upD,x,z);
        assert.ok(Math.abs(a)>8||Math.abs(b)>9,'traverse entered D upper terminal');
        assert.ok(Math.hypot(a-9.5,b-9)>3.5,'traverse hit the H6 sign');
      }
      if(u<12.4&&v<0){
        const gap=2.5+Math.max(0,u-2)*.161-Math.abs(v+13.6);
        assert.ok(gap>1.9,'skier outside queue');
        clearance=Math.min(clearance,gap);
      }
      if(ready)assert.ok(location.ready,'prompt flickered');
      if(location.ready)ready=true;
      if(p.speed===0)rest++;
    }
    assert.ok(ready&&rest>300&&p.speed===0);
    const stopDistance=liftApproach(p).distance;
    assert.ok(stopDistance>6.2&&stopDistance<6.5);
    p.step(dt,{right:true});
    assert.equal(p.transfer,null);
    p.resetToTrail(lift(d).primaryTrailId);
    assert.ok(!p.transfer&&!liftApproach(p));
    runs++;
  }
  const stop=new SkiPhysics(world);
  stop.resetToTrail(d.link);
  for(let i=0;i<180;i++)stop.step(dt,{down:true});
  assert.equal(stop.speed,0);
  for(let i=0;i<80;i++)stop.step(dt,{});
  assert.ok(stop.speed>4);
  stop.step(dt,{left:true});
  assert.equal(stop.transfer,null);
}
console.log(runs+' ski/board approaches, both terminals, closest fence margin '+clearance.toFixed(2)+' m');
