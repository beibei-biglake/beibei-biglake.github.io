import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {SnowPools} from '../sim/js/resort-snow.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {buildVillage,villageCuts} from '../sim/js/beimei-village.js';
import {liftRoutes,rideLift} from '../sim/js/lift-path.js';
import {surveyOutcrops} from '../sim/js/outcrops.js';
import {collectTrees} from '../sim/js/winter-forest.js';

const world=readWorld(),pools=new SnowPools(),site=world.manifest.landmarks.find(p=>p.id==='beimei-village');
const tracks=buildPisteGeometry(world),ground=new T.Vector3();
world.terrainCuts=[...world.liftExits,...villageCuts(world)];
let step=8;
world.snowHeight=snowHeightSampler(world,tracks,()=>step);
const root=buildVillage(world,site,createMountainLight().uniforms,pools);
const roads=liftRoutes(world),trees=collectTrees(world),nets=buildSafetyNetting(new T.Scene(),world).netSegments;
root.updateMatrixWorld();
let tris=0,windows=0,panes=0,chimneys=0;
root.traverse(o=>{
  if(o.userData.chimney)chimneys++;
  if(!o.geometry)return;
  const g=o.geometry,n=g.attributes.position.count;
  for(const a of Object.values(g.attributes)){
    assert.ok(a.array.every(Number.isFinite),o.name+' invalid attribute');
    if(!a.isInstancedBufferAttribute)assert.equal(a.count,n);
  }
  if(g.index)assert.ok(g.index.array.every(i=>i>=0&&i<n));
  if(o.isMesh)tris+=(g.index?.count??n)/3*(o.count??1);
  if(g.attributes.room)windows+=n/4;
  if(o.name.endsWith('/ glazing')){
    const uv=g.attributes.uv;
    assert.ok(uv&&uv.count===n);
    for(let i=0;i<n;i+=4){
      const a=new Set();
      for(let k=i;k<i+4;k++)a.add(uv.getX(k)+uv.getY(k)*2);
      assert.deepEqual(a,new Set([0,1,2,3]));
      panes++;
    }
  }
});
assert.ok(windows>900&&panes>20&&tris<190000&&chimneys===5);
const mass=root.children.filter(obj=>!obj.isLOD);
const bounds=mass.map(o=>new T.Box3().setFromObject(o,true));
assert.equal(bounds.length,6);
function clearance(x,z){
  let min=Infinity;
  for(const b of bounds){
    const d=b.distanceToPoint(ground.set(x,b.min.y,z));
    min=Math.min(min,d);
  }
  return min;
}
let trail=Infinity,line=Infinity,trunk=Infinity;
for(const road of world.trails){
  for(let i=1;i<road.points.length;i++){
    const [u,,v]=road.points[i-1],[x,,z]=road.points[i];
    const steps=Math.ceil(Math.hypot(x-u,z-v)/.25);
    for(let j=0;j<=steps;j++){
      trail=Math.min(trail,clearance(u+(x-u)*j/steps,v+(z-v)*j/steps)-road.halfWidth);
    }
  }
}
const rope=new T.Vector3(),vector=new T.Vector3();
for(const path of roads){
  for(let t=0;t<path.seconds;t+=.16){
    rideLift(path,t,rope,vector);
    line=Math.min(line,clearance(rope.x,rope.z));
  }
}
for(const tree of trees)trunk=Math.min(trunk,clearance(tree.x,tree.z));
for(const n of nets)assert.ok(clearance(n.x1,n.z1)>12);
assert.ok(trail>1&&line>36&&trunk>2);
console.log('Building bounds to piste edge / rope / trunk (m)',...[trail,line,trunk].map(k=>k.toFixed(2)));

let count=0,lowest=Infinity;
for(const segments of [128,64,48,32]){
  step=1024/segments;
  for(const [i,wall] of [8,8,8.5,6.5,6.675].entries()){
    const landing=i===4?.036:.209;
    for(let u=-3.95;u<4;u+=.1)for(let v=.5;v<3.69;v+=.113){
      const p=ground.set(u,landing,wall+v).applyMatrix4(mass[i].matrixWorld);
      const gap=p.y-world.snowHeight(p.x,p.z);
      assert.ok(gap>.07,mass[i].name+' buried porch at '+step+'m');
      count++;lowest=Math.min(lowest,gap);
    }
  }
  const stones=surveyOutcrops(world,segments);
  for(const group of stones.grid.values())for(const {position:p,span} of group){
    assert.ok(clearance(p.x,p.z)>span,'talus on steps at '+step+'m');
  }
}
pools.follow(mass[4].getWorldPosition(ground));
const map=pools.uniforms.uWindowLight.value.image.data;
let lit=0,shaded=0;
for(let i=0;i<map.length;i+=2){
  if(map[i]>50)lit++;
  if(map[i+1]>85)shaded++;
}
assert.ok(lit>500&&shaded>500);
console.log({windows,panes,tris,chimneys,lit,shaded,porchSamples:count,minGap:lowest.toFixed(3)});
