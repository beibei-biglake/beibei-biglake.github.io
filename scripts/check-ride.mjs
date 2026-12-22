import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {createLiftSystem} from '../sim/js/lift-system.js';
import {liftDistance,liftTime,LiftRide,rideFor} from '../sim/js/lift-ride.js';
import {collectTrees,fitLiftClearings} from '../sim/js/winter-forest.js';
import {TREE_SPECIES} from '../sim/js/rime-trees.js';

const world=readWorld(),scene=new T.Scene();
const geometry=buildPisteGeometry(world);
let step=8;
world.snowHeight=snowHeightSampler(world,geometry,()=>step);
const lifts=createLiftSystem(scene,world,null,createMountainLight().uniforms);
const trees=collectTrees(world);
const initial=trees.map(t=>[t.x,t.z,t.height]);
const total=fitLiftClearings(trees,world,lifts.routes);
const camera=new T.PerspectiveCamera(56,1.78,.65,26000);
const ride=new LiftRide(camera,world);
camera.position.set(2225,1509,718);
camera.lookAt(2,0,0);
camera.updateMatrixWorld();
const initialView=camera.matrixWorld.clone(),projection=camera.projectionMatrix.clone();
const point=new T.Vector3(),ray=new T.Vector3(),track=new T.Vector3();
const treeRows=new Map();
for(const [i,t] of trees.entries()){
  assert.equal(t.x,initial[i][0]);
  assert.equal(t.z,initial[i][1]);
  assert.ok(t.height>0&&t.height<=initial[i][2]);
  const y=Math.max(world.snowHeight(t.x,t.z),t.y);
  t.top=y+t.height*TREE_SPECIES[t.species].height;
  const key=Math.floor(t.x/32)*65536+Math.floor(t.z/32);
  if(!treeRows.has(key))treeRows.set(key,[]);
  treeRows.get(key).push(t);
}
console.log(total+' trees fitted below ropes, '+trees.length+' original trunk positions');
function branches(x,y,z){
  const k=Math.floor(x/32)*65536+Math.floor(z/32);
  let gap=Infinity;
  for(let i=-1;i<2;i++)for(let j=-1;j<2;j++){
    const group=treeRows.get(k+i*65536+j);
    if(!group)continue;
    for(const t of group){
      const radius=TREE_SPECIES[t.species].width*.44*t.width;
      const side=Math.hypot(x-t.x,z-t.z)-radius;
      gap=Math.min(gap,Math.max(side,y-t.top));
    }
  }
  return gap;
}

let samples=0,lowest=Infinity,cabin=Infinity,treeGap=Infinity;
for(const ex of world.liftExits){
  const car=rideFor(lifts,ex),route=car.route;
  assert.ok(car.seats.some(s=>s.index===2));
  for(let i=0;i<=10000;i++){
    const f=i/10000;
    assert.ok(Math.abs(liftDistance(route,liftTime(route,f))/route.path[route.endUphill].distance-f)<1e-8);
  }
  ride.start(ex,car);
  const second=lifts.cars.find(c=>c.route===route&&c!==car);
  const other=lifts.cars.find(c=>c.route!==route);
  let clock=0,delta;
  let gapOnRoute=Infinity,minCar=Infinity,minEye=Infinity;
  const n=Math.ceil(ride.total/1.38);
  for(let i=0;i<=n;i++){
    ride.seek(i/n);
    const dt=1/60;
    const old=other.time;
    lifts.update(dt,clock+=dt,ride);
    assert.ok(Math.abs(T.MathUtils.euclideanModulo(other.time-old,other.route.seconds)-dt)<1e-6);
    const diff=T.MathUtils.euclideanModulo(second.time-car.time,route.seconds);
    if(i===0)delta=diff;
    assert.ok(Math.abs(diff-delta)<1e-5);
    assert.ok(Math.abs(T.MathUtils.euclideanModulo(car.time-ride.time+1,route.seconds)-1)<1e-5);
    point.set(0,0,0).applyMatrix4(car.matrix);
    minCar=Math.min(minCar,branches(point.x,point.y,point.z));
    for(const shot of [0,1,2,-2.999,-2.47,-1.93,-1.571,-1.366,-1.105,-.64,-.145]){
      const mode=Math.max(0,shot);
      ride.setView(mode);
      ride.margin=shot<0?1.42:0;
      if(shot<0){ride.desiredAngle=shot;ride.turn(0,-9);}
      ride.aim(dt);
      const {x,y,z}=camera.position;
      camera.getWorldDirection(ray);
      assert.ok(Math.abs(ray.length()-1)<1e-5&&Number.isFinite(camera.fov));
      assert.ok(mode===1?car.viewer===2:car.viewer===undefined);
      for(step of [8,16,1024/48,32]){
        minEye=Math.min(minEye,y-world.snowHeight(x,z));
      }
      if(mode===0){
        for(let j=0;j<=3;j++){
          track.lerpVectors(camera.position,ride.focus,j/3);
          gapOnRoute=Math.min(gapOnRoute,branches(track.x,track.y,track.z));
        }
      }
      samples++;
    }
  }
  console.log(route.name+' '+Math.round(ride.total)+' m, '+Math.round(ride.duration)+'s, ground '+minEye.toFixed(2)+
    ' m, nearest canopy to floor '+minCar.toFixed(2)+' m, to camera ray '+gapOnRoute.toFixed(2)+' m');
  lowest=Math.min(lowest,minEye);
  cabin=Math.min(cabin,minCar);
  treeGap=Math.min(treeGap,gapOnRoute);
  assert.ok(ride.arrived&&!ride.moving);
  ride.playPause();
  assert.ok(ride.time===0&&ride.moving);
  ride.step(1/60);
  assert.ok(ride.time>0);
  ride.playPause();
  const hold=ride.time;
  ride.step(1);
  assert.equal(ride.time,hold);
  ride.turn(-75,24);
  ride.magnify(22);
  ride.aim(.05);
  ride.stop();
  lifts.update(0,0);
  camera.updateMatrixWorld();
  assert.ok(camera.matrixWorld.equals(initialView)&&camera.projectionMatrix.equals(projection));
  assert.equal(car.viewer,undefined);
}
console.log(samples+' camera samples, minimum ground gap '+lowest.toFixed(2)+' m');
assert.ok(lowest>1.5&&cabin>0&&treeGap>0);
