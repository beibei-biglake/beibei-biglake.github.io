import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {SkiPhysics} from '../sim/js/physics.js';
import {RiderRigController} from '../sim/js/rider-rig.js';
import {RiderVisuals} from '../sim/js/rider-fx.js';
import {SnowContact,snowHeightSampler} from '../sim/js/snow-contact.js';
import {fitBoards} from '../sim/js/rider-boards.js';
import {fitPoles} from '../sim/js/ski-poles.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {createSnowSurface} from '../sim/js/snow-surface.js';
import {liftRoutes,rideLift} from '../sim/js/lift-path.js';
import {makeFinishGate} from '../sim/js/finish-gate.js';
import {timeTenths} from '../sim/js/race-clock.js';
import {FinishTape,FinishReplay} from '../sim/js/finish-replay.js';

const world=readWorld(),geo=buildPisteGeometry(world);
let step=8;
const nets=buildSafetyNetting(new T.Scene(),world);
world.queryNearbyNets=nets.queryNearbyNets;
world.snowHeight=snowHeightSampler(world,geo,()=>step);
const snow=createSnowSurface();
const gate=makeFinishGate(world,createMountainLight().uniforms,snow);
const frame=world.finishGate=gate.frame;
const ribbons=gate.group.getObjectByName('D14 / Foil ribbons');
assert.equal(ribbons.geometry.instanceCount,372);
assert.equal(ribbons.visible,false);
gate.group.updateMatrixWorld();
const {index,cos,sin,x,z,y,halfSpan}=frame;
const pts=world.heroTrail.points;
const project=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
const local=(a,b)=>[(a-x)*cos-(b-z)*sin,(a-x)*sin+(b-z)*cos];
const eye=new T.Vector3(),velocity=new T.Vector3();
let clearance=Infinity,ropeGap=Infinity;
for(const n of [128,64,48,32]){
  step=1024/n;
  for(let i=-54;i<=54;i++)for(let j=-4;j<=4;j++){
    const h=world.snowHeight(...project(i*.5,j*.5));
    clearance=Math.min(clearance,y+7.12-h);
  }
}
assert.ok(clearance>5);
assert.ok(halfSpan-1.87>world.heroTrail.halfWidth);
for(const line of liftRoutes(world))for(let t=0;t<line.seconds;t+=.16){
  rideLift(line,t,eye,velocity);
  const [u,v]=local(eye.x,eye.z);
  const range=Math.hypot(Math.max(0,Math.abs(u)-halfSpan-1.92),Math.max(0,Math.abs(v)-1.9));
  ropeGap=Math.min(ropeGap,range);
}
assert.ok(ropeGap>5);
assert.equal(timeTenths(59.94),'0:59.9');
assert.equal(timeTenths(59.98),'1:00.0');
assert.equal(timeTenths(125.21),'2:05.2');
console.log('Qingyun gantry',index,'overhead',clearance.toFixed(2),'m, rope gap',ropeGap.toFixed(2),'m');

async function buildRider(type){
  const model=name=>readFile(new URL('../sim/models/'+name,import.meta.url));
  const spec=JSON.parse(await model('rig-spec.json'));
  const data=await model('rider-'+type+'.glb');
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const rig=new RiderRigController(scene,'rider-'+type,spec);
  const night={value:0};
  fitBoards(rig,night);
  const ski=type==='ski',root=new T.Group(),leanGroup=new T.Group();
  root.add(leanGroup);leanGroup.add(scene);
  return Object.assign(Object.create(RiderVisuals.prototype),{
    root,leanGroup,contact:new SnowContact(),currentBoard:type,
    skiRig:ski?rig:null,snowboardRig:ski?null:rig,
    poleSet:ski?fitPoles(rig,night):null,
  });
}

function snapshot(tape){
  const set=tape.set;
  return set.joints.flatMap(o=>[...o.position.toArray(),...o.quaternion.toArray()])
    .concat(Array.from(set.gear?.mesh.instanceMatrix.array||[]));
}
const camera=new T.PerspectiveCamera(56,1.75,.65,26000);
let runs=0,replayed=0,minGap=Infinity,maxError=0,maxRestore=0;
const object=()=>new T.Group();
const npc={group:object()},ghost={pbMesh:object(),challengerMesh:object()};
const spray={clear(){},update(dt,p){assert.ok(dt>0&&Number.isFinite(p.speed))}};
for(const board of ['ski','snowboard']){
  const rider=await buildRider(board);
  for(const rate of [24,30,60,120]){
    const tape=new FinishTape(rider),film=new FinishReplay({world,rider,camera,spray,npc,ghost,tape});
    const runner=new SkiPhysics(world);
    runner.setBoardType(board);
    runner.resetToTrail(world.heroTrail.id);
    const start=pts[index-12],next=pts[index-11];
    runner.spawnAt(start[0],start[2],Math.atan2(next[0]-start[0],next[2]-start[2]),14.5);
    runner.elapsedSec=164.847;
    runner.runDistanceM=2589;
    rider.snapRig(runner);
    let crossed=false,sim=0;
    for(let f=0;f<rate*12;f++){
      sim+=1/rate;
      while(sim>=1/120){
        runner.step(1/120,{up:true});sim-=1/120;
        const [u,v]=local(runner.pos.x,runner.pos.z);
        if(v<0&&Math.abs(u)<27)crossed=true;
      }
      rider.update(runner,world,1/rate);
      tape.add(runner,1/rate);
      gate.update(f/rate,null,runner);
      if(!crossed)assert.equal(ribbons.visible,false);
      if(runner.finished)break;
    }
    assert.ok(crossed&&runner.finished,'no crossing '+board+' '+rate);
    assert.ok(tape.length<=300);
    assert.ok(ribbons.visible);
    const seek=ribbons.material.uniforms.seconds;
    const live=seek.value;
    assert.ok(live>.12&&live<1.5);
    assert.ok(tape.frames.every(f=>f.every(Number.isFinite)));
    const saved=snapshot(tape),end=runner.pos.clone(),score=runner.elapsedSec;
    assert.ok(film.begin(runner));
    assert.ok(!npc.group.visible&&!ghost.pbMesh.visible&&!ghost.challengerMesh.visible);
    for(const aspect of [16/9,.462]){
      camera.aspect=aspect;
      film.fit();
      film.play();
      let last=0;
      for(let f=0;f<700&&film.playing;f++){
        const p=film.frame(1/60,1);
        assert.ok(p.elapsedSec>=last-1e-9&&p.elapsedSec<=score+.001);
        last=p.elapsedSec;
        gate.update(f/60,camera,p);
        camera.updateMatrixWorld();
        const lens=camera.position;
        const gap=lens.y-world.snowHeight(lens.x,lens.z);
        minGap=Math.min(minGap,gap);
        assert.ok(gap>.49);
        const target=rider.root.position.clone();target.y+=.823;
        target.project(camera);
        maxError=Math.max(maxError,Math.abs(target.x),Math.abs(target.y));
        assert.ok(Number.isFinite(target.y)&&Math.abs(target.x)<.66&&Math.abs(target.y)<.65);
        assert.ok(p.boardType===board&&p.vel.length()<50);
        replayed++;
      }
      assert.ok(!film.playing&&film.progress===1);
      assert.ok(Math.abs(last-score)<1e-7);
      assert.ok(ribbons.visible&&Math.abs(live-seek.value)<.023);
      const time=seek.value;
      const paused=film.frame(0,1);
      gate.update(217.8,camera,paused);
      assert.equal(seek.value,time,'foil drifted in a paused replay');
      for(const where of [.02,.933,.36,.44,.12,1,0,1]){
        film.seek(where,1);
        const picked=film.frame(0,1);
        gate.update(224.7,camera,picked);
        assert.ok(Math.abs(film.progress-where)<1e-9);
        assert.equal(picked.deltaTime,0);
        assert.equal(ribbons.visible,picked.elapsedSec>=picked.split);
        if(where===1)assert.ok(Math.abs(time-seek.value)<1e-7);
        assert.ok(picked.elapsedSec<=score);
      }
    }
    film.close();
    gate.update(228,null,runner);
    assert.equal(ribbons.visible,true);
    gate.update(231,null,runner);
    assert.equal(ribbons.visible,false,'foil beside a past finish');
    assert.deepEqual(runner.pos,end);
    assert.equal(runner.elapsedSec,score);
    assert.ok(npc.group.visible&&ghost.pbMesh.visible&&ghost.challengerMesh.visible);
    const current=snapshot(tape);
    for(let j=0;j<saved.length;j++)maxRestore=Math.max(maxRestore,Math.abs(current[j]-saved[j]));
    assert.ok(maxRestore<.00001,'pose changed after replay '+maxRestore);
    rider.root.position.x+=50;
    tape.add(runner,1/rate);
    assert.equal(tape.length,1,'teleport must cut history');
    runs++;
  }
}
console.log('Finish replay',{runs,replayed,minGap,maxError,maxRestore});
