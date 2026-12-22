import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {SnowSprayParticles,snowLoad} from '../sim/js/snow-spray.js';
import {NpcWake} from '../sim/js/npc-wake.js';
import {createMountainLight} from '../sim/js/mountain-light.js';

const light=createMountainLight().uniforms;
const near=(a,b,tol=.0001)=>assert.ok(Math.abs(a-b)<tol,`${a} should be near ${b}`);
const c={
  center:new T.Vector3(),normal:new T.Vector3(0,1,0),left:new T.Vector3(1,0,0),
  forward:new T.Vector3(0,0,1),side:1,roll:0,impact:0,brake:0,ground:new T.Quaternion(),
};
const p={speed:14.3,vel:new T.Vector3(0,0,14.3),boardType:'snowboard',grounded:true,carveIntensity:.7};
const spray=new SnowSprayParticles(new T.Scene(),c,light,{});
const {dust,chips}=spray.snow;
const edge=spray.edge.mesh;
const dt=1/60;
const go=(seconds,rate=60)=>{
  for(let j=0;j<Math.round(seconds*rate);j++){
    c.center.z+=p.speed/rate;
    spray.update(1/rate,p);
  }
};
const finite=()=>{
  for(const m of [dust.mesh,chips.mesh,edge]){
    for(const attr of Object.values(m.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
    assert.equal(m.material.uniforms.uNight,light.uNight);
    assert.equal(m.material.uniforms.uSnowfall,light.uSnowfall);
  }
};
assert.equal(snowLoad(p,c),0);
go(.5);
for(const m of [dust.mesh,chips.mesh,edge])assert.ok(!m.visible);
c.roll=-.42;
const amounts=[];
for(const hz of [20,24,30,60,120,144]){
  spray.clear();
  c.center.z=0;
  go(.5,hz);
  const ice=chips.mesh.geometry,powder=dust.mesh.geometry;
  amounts.push(ice.instanceCount+powder.instanceCount);
  assert.ok(edge.visible&&ice.instanceCount>120&&powder.instanceCount>54);
  for(const geo of [ice,powder]){
    const {initial,releasePoint,plane}=geo.attributes;
    for(let j=0;j<geo.instanceCount;j++){
      assert.ok(initial.getX(j)<0,'spray should go outside the turn');
      near(releasePoint.getY(j),plane.getW(j));
      assert.ok(initial.getW(j)>0);
      if(j)assert.ok(releasePoint.getW(j)>=releasePoint.getW(j-1));
    }
  }
  const attrs=edge.geometry.attributes;
  for(let j=1;j<edge.geometry.instanceCount;j++){
    for(const n of ['X','Y','Z','W']){
      const read='get'+n;
      near(attrs.startAt[read](j),attrs.endAt[read](j-1));
    }
    assert.ok(Math.abs(attrs.startAt.getZ(j)-attrs.endAt.getZ(j))<.25);
  }
  finite();
}
assert.ok(Math.max(...amounts)-Math.min(...amounts)<=1);
const prev=edge.geometry.instanceCount;
c.roll=.42;
go(dt);
assert.equal(edge.geometry.instanceCount,prev,'do not bridge an edge change');
go(dt);
assert.ok(edge.geometry.instanceCount>prev);
c.center.x+=25;
const n=edge.geometry.instanceCount;
go(dt);
assert.equal(edge.geometry.instanceCount,n,'do not bridge a teleport');
p.grounded=false;
go(1.6);
for(const m of [dust.mesh,chips.mesh,edge])assert.ok(!m.visible);
p.grounded=true;
c.impact=1;
c.roll=0;
go(dt);
c.impact=0;
for(const type of [dust,chips]){
  const g=type.mesh.geometry;
  let left=0,right=0;
  for(let j=0;j<g.instanceCount;j++)g.attributes.initial.getX(j)>0?left++:right++;
  assert.ok(left>8&&right>8);
}
p.boardType='ski';
c.roll=.416;
go(.45);
finite();
const start=edge.geometry.attributes.startAt;
assert.ok(edge.geometry.instanceCount>=4);
near(start.getX(0)-start.getX(1),.308);
spray.clear();
assert.equal(edge.geometry.instanceCount,0);
for(const m of [dust,chips])assert.ok(m.life.every(v=>!v));
const crowd=new NpcWake(new T.Group(),4,light);
const rider={contact:c,id:0,hop:0,style:{sprayScale:1},emit:0};
for(let i=0;i<90;i++){
  c.center.z+=.143;
  crowd.update(dt);
  crowd.follow(rider,dt,7,false);
}
assert.ok(crowd.snow.chips.mesh.visible&&crowd.snow.dust.mesh.visible);
crowd.reset();
crowd.follow(rider,dt,94,true);
assert.ok(!crowd.snow.chips.mesh.visible&&crowd.snow.dust.mesh.visible);
console.log('Snow spray passed. Emissions at 20–144Hz:',amounts,'plus impact, ski separation, airtime, NPC LOD and reset.');
