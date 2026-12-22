import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {makeStartGate} from '../sim/js/start-gate.js';
import {SkiPhysics} from '../sim/js/physics.js';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {SnowPools} from '../sim/js/resort-snow.js';
import {DualCameraRig} from '../sim/js/chase-camera.js';

const world=readWorld();
const frames=[24,30,60,120];
world.queryNearbyNets=buildSafetyNetting(new T.Scene(),world).queryNearbyNets;
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>8);
const gate=makeStartGate(world,createMountainLight().uniforms,new T.MeshStandardMaterial(),new SnowPools());
const f=gate.frame,area=world.startArea;
const gates=gate.gate.children.find(o=>o.isInstancedMesh);
const dye=gate.group.children[2].geometry.attributes.position;
let worst;
let residual=0,checks=0,lens=Infinity,gap=Infinity,impact=0,trigger=0,maxRot=0,through=Infinity;
for(let i=0;i<dye.count;i++){
  const h=world.snowHeight(dye.getX(i),dye.getZ(i));
  residual=Math.max(residual,Math.abs(dye.getY(i)-h-.012));
}
assert.ok(residual<.001);
for(const board of ['snowboard','ski'])for(const hz of frames){
  for(const slope of [0,-5,5,-7.7,7.7,-10.5,10.5,-14.184]){
    const p=new SkiPhysics(world);
    p.setBoardType(board);
    p.resetToTrail('d14-qingyun');
    if(slope!==0)p.spawnAt(f.wx(slope,19),f.wz(slope,19),f.yaw+Math.PI,8);
    const shots=['close','carve','standard','wide'].flatMap(key=>[.413,1.7778].map(aspect=>{
      const camera=new T.PerspectiveCamera(55,aspect,.4,24000);
      const rig=new DualCameraRig(camera);
      rig.setPreset(key);rig.snap(p);
      return {camera,rig,last:camera.quaternion.clone()};
    }));
    for(let i=0;i<7*hz;i++){
      p.step(1/hz,{up:true,jump:i===Math.round(2.83*hz)&&!slope});
      const [x,z]=area.local(p.pos);
      if(z< -18)break;
      if(p.collisionEvent)impact++;
      for(const [u,v,w,d] of area.shapes){
        gap=Math.min(gap,Math.hypot(Math.max(0,Math.abs(x-u)-w),Math.max(0,Math.abs(z-v)-d)));
      }
      gate.update(i/hz,null,p);
      if(gates.instanceColor.getY(0)>.99&&gates.instanceColor.getY(1)>.99&&gates.instanceColor.getY(2)>.99)trigger++;
      if(Math.abs(z)<1.42&&Math.abs(x)<f.half){
        through=Math.min(through,f.lintel-(p.pos.y-f.y+2.114));
      }
      for(const {camera,rig,last} of shots){
        rig.update(1/hz,p,world);
        const [u,v]=area.local(camera.position);
        assert.ok(!area.blocks(x,z,u-x,v-z,.331),[board,hz,slope,i,x,z,u,v].join(' '));
        if(camera.quaternion.angleTo(last)*hz>maxRot){
          maxRot=camera.quaternion.angleTo(last)*hz;
          worst=[board,hz,slope,i,rig.getPreset().id,camera.aspect,x,z,u,v];
        }
        last.copy(camera.quaternion);
        if(Math.abs(v)<1&&Math.abs(u)<f.half)lens=Math.min(lens,f.lintel-(camera.position.y-f.y));
        checks++;
      }
    }
  }
}
console.log({worst,checks,impact,trigger,lens,gap,through,residual,maxRot});
assert.ok(checks>40000&&impact>0&&trigger>0&&gap>1.17&&lens>.52&&through>1&&maxRot<5.33);
