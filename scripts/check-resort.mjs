// Validate station exits with the real heightfield, terrain contacts and nets.
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {SnowContact,snowHeightSampler} from '../sim/js/snow-contact.js';
import {SkiPhysics} from '../sim/js/physics.js';
import {collectTrees} from '../sim/js/winter-forest.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {SnowPools} from '../sim/js/resort-snow.js';
import {buildOlympicLodge,lobbyLights,lobbyCover} from '../sim/js/olympic-lodge.js';
import {buildSummitCafe,cafeLights,cafeCover} from '../sim/js/summit-cafe.js';
import {addTerminal,cabinPaint} from '../sim/js/lift-terminal.js';

const world=readWorld();
const scene=new T.Scene();
const nets=buildSafetyNetting(scene,world);
world.queryNearbyNets=nets.queryNearbyNets;
const geo=buildPisteGeometry(world);
let segments=128;
world.snowHeight=snowHeightSampler(world,geo,()=>1024/segments);
const p=new SkiPhysics(world),contact=new SnowContact();
const trees=collectTrees(world);
const {uniforms}=createMountainLight();
const pools=new SnowPools();
assert.equal(world.liftExits.length,7);
const cafe=buildSummitCafe(uniforms),lodge=buildOlympicLodge(uniforms);
const paint=cabinPaint(uniforms);
cafe.position.set(-1045.785,1205.16,1411.967);
cafe.rotation.y=-1.782;
lodge.position.set(-190.4,532.73,-628.1);
lodge.rotation.y=-.35;
scene.add(cafe,lodge);
pools.add(cafe,38,cafeLights,cafeCover);
pools.add(lodge,62,lobbyLights,lobbyCover);
let trials=0;
for(const st of world.liftExits){
  const group=addTerminal(scene,st,world,null,uniforms,paint,pools);
  assert.ok(Math.abs(st.sin**2+st.cos**2-1)<1e-5);
  const within=trees.filter(t=>{
    const dx=t.x-st.stationX,dz=t.z-st.stationZ;
    const u=dx*st.cos-dz*st.sin,v=dx*st.sin+dz*st.cos;
    return Math.abs(u)<7.33 && v>-6.3 && v<11;
  });
  assert.equal(within.length,0,st.id+' tree through station');
  let minTravel=Infinity,peak=0;
  for(const board of ['ski','snowboard'])for(const up of [true,false])for(segments of [128,64,48,32]){
    p.setBoardType(board);
    p.resetToLiftExit(st);
    contact.reset();
    const origin=p.pos.clone();
    for(let i=0;i<480;i++){
      p.step(1/60,{up});
      contact.update(p,world,1/60);
      assert.equal(p.collisionEvent,null,st.id+' collision on frame '+i);
      assert.equal(p.currentTrail?.id,st.primaryTrailId,st.id+' trail sign changed at '+i);
      assert.ok(Number.isFinite(contact.center.y));
      assert.ok(contact.normal.y>.59,st.id+' steep contact normal at '+i);
      peak=Math.max(peak,contact.center.y-p.pos.y);
    }
    const travel=p.pos.distanceTo(origin);
    minTravel=Math.min(minTravel,travel);
    assert.ok(travel>26);
    assert.ok(!p.departure);
    trials++;
  }
  console.log(group.name,Math.round(minTravel)+'m or more, max visual snow lift',peak.toFixed(2)+'m');
  if(st.approachLengthM){
    // Leaving the marked departure lane by choice immediately restores
    // the normal nearest-trail logic at the next navigation sample.
    p.resetToLiftExit(st);
    p.pos.x+=9*st.cos;
    p.pos.z-=9*st.sin;
    p.pos.y=world.getHeight(p.pos.x,p.pos.z);
    for(let i=0;i<30&&p.departure;i++)p.step(1/60,{up:true});
    assert.ok(!p.departure);
    p.resetToTrail('d14-qingyun');
    assert.ok(!p.departure);
  }
}
assert.equal(trials,112);
console.log(trials,'clear launches over',nets.netSegments.length,'net sections');
let tris=0;
for(const group of scene.children.filter(g=>g.name)){
  group.traverse(obj=>{
    if(!obj.geometry)return;
    const geo=obj.geometry,xyz=geo.attributes.position;
    for(const attr of Object.values(geo.attributes))assert.ok(attr.array.every(Number.isFinite),obj.name);
    if(geo.index){
      assert.ok(geo.index.array.every(i=>i>=0&&i<xyz.count));
      tris+=geo.index.count/3;
    }
  });
}
pools.follow(cafe.position);
assert.equal(pools.uniforms.uPortico.value.w,1);
assert.ok(pools.uniforms.uWindowLight.value.image.data.some(v=>v>0));
pools.follow(new T.Vector3(10000,0,10000));
assert.equal(pools.uniforms.uPortico.value.w,0);
console.log('Landmarks OK,',tris,'triangles including fallback terminals');
