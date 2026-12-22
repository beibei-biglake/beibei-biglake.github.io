import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {createLiftSystem} from '../sim/js/lift-system.js';
import {rideLift} from '../sim/js/lift-path.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';

const world=readWorld(), geo=buildPisteGeometry(world);
let step=8;
world.snowHeight=snowHeightSampler(world,geo,()=>step);
const scene=new T.Scene();
const lift=createLiftSystem(scene,world,null,createMountainLight().uniforms);
const {routes,cars,pylons}=lift;
const p=new T.Vector3(),d=new T.Vector3(),last=new T.Vector3();
assert.equal(routes.length,world.lifts.filter(({points})=>Math.hypot(
  points[0][0]-points.at(-1)[0],points[0][2]-points.at(-1)[2])>=120).length);
assert.ok(cars.length>100 && pylons.length>=100);
let maxSpeed=0, minSpeed=Infinity, maxPivotError=0;
for(const r of routes){
  const origin=r.path[0].point;
  for(const q of [-1,0,1,2]){
    rideLift(r,q*r.seconds,p,d);
    assert.ok(p.distanceTo(origin)<1e-6,r.name+' loop');
  }
  for(const n of r.path){
    rideLift(r,n.seconds,p,d);
    assert.ok(p.distanceTo(n.point)<1e-6 && d.distanceTo(n.direction)<1e-6,r.name+' cable fit');
  }
  rideLift(r,0,last,d);
  const dt=.094;
  for(let t=dt;t<=r.seconds;t+=dt){
    rideLift(r,t,p,d);
    const speed=last.distanceTo(p)/dt;
    maxSpeed=Math.max(maxSpeed,speed);minSpeed=Math.min(minSpeed,speed);
    assert.ok(speed<r.cruise+.001 && speed>1.11 && Math.abs(d.length()-1)<1e-6,r.name+' velocity');
    last.copy(p);
  }
}
let time=0;
for(let i=0;i<135;i++){
  const dt=i<68?.016:6.69;
  lift.update(dt,time+=dt);
  for(const c of cars){
    const delta=p.set(0,2.9,0).applyMatrix4(c.matrix).distanceTo(c.grip);
    maxPivotError=Math.max(maxPivotError,delta);
  }
}
assert.ok(maxPivotError<1e-6);
console.log(routes.length+' routes, '+pylons.length+' supports, '+cars.length+' cabins, pivot error '+maxPivotError.toExponential(2)+
  ' m, '+minSpeed.toFixed(2)+'–'+maxSpeed.toFixed(2)+' m/s');
for(const segs of [128,64,48,32]){
  step=1024/segs;
  let min=Infinity,place,count=0;
  for(const r of routes){
    for(const t of r.towers){
      assert.ok(t.foot<=world.snowHeight(t.x,t.z),r.name+' footing');
    }
    for(let i=1;i<r.path.length;i++){
      const a=r.path[i-1],b=r.path[i],n=Math.ceil((b.distance-a.distance)/1.25);
      for(let j=0;j<n;j++){
        p.lerpVectors(a.point,b.point,j/n);
        const clear=p.y-2.9-world.snowHeight(p.x,p.z);
        assert.ok(Number.isFinite(clear));
        count++;
        if(clear<min){min=clear;place=[r.name,Math.round(p.x),Math.round(p.z)]}
      }
    }
  }
  console.log(segs+' segments, '+count+' tests, minimum cabin center clearance '+min.toFixed(2)+' m at '+place);
  assert.ok(min>5.5);
}
