// Project the working skeleton (including both skis, poles and the board)
// through the chase cameras. The samples are from the shipping ski physics.
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildRider} from './test-rider.mjs';
import {tourRun} from '../sim/js/tour-run.js';
import {DualCameraRig} from '../sim/js/chase-camera.js';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';

const world=readWorld();
world.queryNearbyNets=buildSafetyNetting(new T.Scene(),world).queryNearbyNets;
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>8);
const cases=[
  ['h6-gangliang',18,'air'],['d14-qingyun',102],['d14-qingyun',32,'air'],
  ['h18-nanlou',186],['d26-mvalley',46],['d14-qingyun',18],
];
const sizes=[16/9,21/9,1,.686,390/844,344/948];
const fps=[24,30,60,120],modes=['close','carve','standard','wide'];
const axes=['left','down','up','turn'];
const stats=modes.map(()=>({left:0,down:0,up:0,turn:0,gap:Infinity,near:Infinity,points:0,views:0}));
const v=new T.Vector3();
let peak=0;
for(const board of ['snowboard','ski']){
  const rider=await buildRider(board);
  const bones=(rider.skiRig||rider.snowboardRig).bones;
  for(const [route,index,kind] of cases){
    const run=tourRun(world,{route,index,kind},board);
    for(const hz of fps){
      const shots=modes.flatMap((key,k)=>sizes.map(aspect=>{
        const camera=new T.PerspectiveCamera(33,aspect,.1,26000);
        const rig=new DualCameraRig(camera);
        rig.setPreset(key);
        return {camera,rig,stats:stats[k],prev:new T.Quaternion()};
      }));
      const p=run.sample(0);
      rider.snapRig(p);
      rider.contact.reset();
      for(let frame=0;frame<=Math.floor(4.836*hz);frame++){
        const dt=1/hz;
        run.sample(frame*dt);
        rider.update(p,world,dt);
        rider.root.updateMatrixWorld(true);
        peak=Math.max(peak,rider.contact.air);
        const points=[];
        for(const name of ['hand_L','hand_R','head','hips']){
          const a=bones[name].getWorldPosition(new T.Vector3());
          if(name==='head')a.y+=.233;
          points.push([name,a]);
        }
        for(const side of [-1,1])for(const depth of [-1,1]){
          const q=new T.Vector3(.222*side,.01,depth*(board==='ski'?.957:.845));
          points.push(['board',q.applyMatrix4(bones.board_root.matrixWorld)]);
        }
        for(const pole of rider.poleSet?.poles||[])points.push(['pole',pole.tip]);
        for(const {camera,rig,stats:s,prev} of shots){
          if(frame===0){
            const dest=rig.destination(p);
            rig.snap(p);
            assert.equal(dest.fov,camera.fov);
            assert.ok(camera.position.distanceTo(dest.eye)<1e-6);
          }else rig.update(dt,p,world);
          camera.updateMatrixWorld();
          const {x,y,z}=camera.position;
          s.gap=Math.min(s.gap,y-world.snowHeight(x,z));
          s.near=Math.min(s.near,camera.position.distanceTo(p.pos));
          s.views++;
          const update=(key,value,b='')=>{
            if(value<=s[key])return;
            s[key]=value;
            s[key+'At']=[route,index,board,hz,frame,camera.aspect.toFixed(3),b].join('/');
          };
          if(frame)update('turn',camera.quaternion.angleTo(prev)/dt);
          prev.copy(camera.quaternion);
          for(const [b,tip] of points){
            v.copy(tip).project(camera);
            assert.ok(v.z<1&&v.z>0);
            update('left',Math.abs(v.x),b);
            update('up',v.y,b);
            update('down',-v.y,b);
            s.points++;
          }
        }
      }
    }
  }
}
for(const [k,s] of stats.entries()){
  console.log(modes[k],s.views,s.points,'floor',s.gap.toFixed(3),'range',s.near.toFixed(3));
  for(const key of axes)if(s[key]!=null)console.log('  ',key,s[key].toFixed(4),s[key+'At']);
}
console.log('peak air',peak,'views',stats.reduce((n,s)=>n+s.views,0));
assert.ok(peak>1);

for(const s of stats){
  assert.ok(s.gap>.4&&s.near>3);
  assert.ok(s.left<.97&&s.up<.64&&s.down<.945);
  assert.ok(s.turn<3);
}

// Changing lenses mid-flight and switching to overhead on the way down
// should not move the camera into a fence or clip through the snow.
const wall={x1:1.44,z1:-18,x2:1.44,z2:180,nx:-1,nz:0};
const flat={snowHeight:()=>0,getHeight:()=>0,queryNearbyNets:()=>[wall]};
const p={world:flat,boardType:'snowboard',speed:18,pos:new T.Vector3(),vel:new T.Vector3(0,0,18),heading:0,leanAngle:0,grounded:true};
const cam=new T.PerspectiveCamera(50,1,.8,26000),rig=new DualCameraRig(cam);
rig.snap(p);
for(let f=0;f<480;f++){
  p.pos.z+=p.speed/60;
  p.pos.y=Math.max(0,2.25-(f-68)**2*.005);
  p.grounded=p.pos.y===0;
  if(f===34||f===312||f===365||f===432)rig.cyclePreset();
  if(f===80||f===182)rig.toggleMode();
  if(f===230)rig.triggerShake(1);
  rig.update(1/60,p,flat);
  cam.updateMatrixWorld();
  assert.ok(cam.position.y>.19);
  assert.ok(Math.abs(v.copy(p.pos).project(cam).y)<.98);
  if(f<80)assert.ok(cam.position.x<.91);
}
assert.equal(rig.getPreset().id,'standard');
assert.equal(rig.cyclePreset().id,'wide');
assert.equal(rig.cyclePreset().id,'close');
assert.equal(rig.cyclePreset().id,'carve');
assert.equal(rig.cyclePreset().id,'standard');
