import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {GhostSystem,decodeGhostShareToken,encodeGhostShareToken} from '../sim/js/ghost.js';
import {sampleGhost} from '../sim/js/ghost-rider.js';
import {tourRun} from '../sim/js/tour-run.js';
import {buildRider} from './test-rider.mjs';
import {readWorld} from './terrain/read-world.mjs';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';

const spec=JSON.parse(await readFile(new URL('../sim/models/rig-spec.json',import.meta.url),'utf8'));
const world=readWorld();
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>8);
const blue=await buildRider('ski'),red=await buildRider('snowboard');
const player={skiRig:blue.skiRig,snowboardRig:red.snowboardRig};
const saved=[player.skiRig,player.snowboardRig].flatMap(r=>r.skinnedMesh.skeleton.bones.map(b=>b.quaternion.clone()));
const s=new T.Scene();
const ghost=new GhostSystem(s,player,spec);
assert.ok(ghost.pbRider&&ghost.challengerRider);

const route='h6-gangliang';
const make=board=>{
  const run=tourRun(world,{route,index:18,kind:'air',speed:board==='ski'?15:18},board);
  const record=new GhostSystem(new T.Scene());
  record.startRun(route);
  for(let i=0;i<=270;i++){
    const p=run.sample(i/60);
    p.elapsedSec=i/60;
    record.update(1/60,p,p.elapsedSec*15);
  }
  const finish=record.finishRun(run.sample(4.5),67.5);
  const frames=record.recording;
  const line={trailId:route,elapsedSec:4.5,maxSpeedKmh:64,samples:frames,boardType:board};
  assert.ok(frames.some(f=>f[7]===3));
  const result=decodeGhostShareToken(finish.shareToken,world);
  assert.ok(result&&result.samples.length===36&&result.boardType===board);
  assert.equal(decodeGhostShareToken(encodeGhostShareToken(line),world).trailId,route);
  return line;
};
const a=make('snowboard'),b=make('ski');
const p={world,pos:new T.Vector3(),elapsedSec:0,heading:0,leanAngle:0,grounded:true};
const control={pos:new T.Vector3(),vel:new T.Vector3()};
let roles=0,touches=0,height=0;
for(const [pb,challenger] of [[a,b],[b,a],[a,b]]){
  ghost.setChallenger(challenger);
  ghost.startRun(route);ghost.pbData=pb;
  let maxGrab=0;
  for(let i=0;i<=270;i++){
    p.elapsedSec=i/60;
    sampleGhost(control,pb,p.elapsedSec,world);
    p.pos.copy(control.pos);p.pos.x+=12;
    ghost.update(1/60,p,i/3);
    s.updateMatrixWorld(true);
    const pr=ghost.pbRider.actor,cr=ghost.challengerRider.actor;
    assert.ok(pr.root.visible&&cr.root.visible);
    assert.equal(pr.currentBoard,pb.boardType);
    assert.equal(cr.currentBoard,challenger.boardType);
    for(const actor of [pr,cr]){
      roles++;
      const {rig,root,contact:c}=actor;
      assert.ok(root.position.toArray().every(Number.isFinite));
      assert.ok(rig.bones.hips.matrixWorld.elements.every(Number.isFinite));
      assert.ok(rig!==player.skiRig&&rig!==player.snowboardRig);
      if(c.air<.01){
        assert.ok(Math.abs(c.center.y-world.snowHeight(c.center.x,c.center.z))<.0001);
        touches++;
      }
      height=Math.max(height,c.air);
      maxGrab=Math.max(maxGrab,rig.smGrab);
    }
  }
  assert.ok(maxGrab>.95);
  p.pos.copy(control.pos);
  ghost.update(1/60,p,100);
  assert.equal(ghost.pbRider.actor.root.visible,false,'matching runs must fade');
}
const after=[player.skiRig,player.snowboardRig].flatMap(r=>r.skinnedMesh.skeleton.bones);
for(const [i,bone] of after.entries())assert.ok(saved[i].equals(bone.quaternion));
const wrapping={samples:[[0,0,0,0,0,3.13,0],[1,1,0,0,-1,-3.13,0]]};
sampleGhost(control,wrapping,.5,world);
assert.ok(Math.abs(Math.PI-control.heading)<1e-5);
const recorder=new GhostSystem(new T.Scene());
recorder.startRun(route);
const slow={pos:new T.Vector3(),elapsedSec:0,heading:1,leanAngle:0,grounded:true};
for(let i=0;i<5800;i++){
  slow.elapsedSec=i*.22;
  recorder.update(.22,slow,i);
}
assert.ok(recorder.recording.length<=1500);
assert.ok(recorder.recording.at(-1)[0]>1273);
assert.ok(height>1.7&&touches>200);
console.log(roles,'poses,',touches,'snow contacts, peak',height.toFixed(3),'m,',saved.length,'unchanged source bones');
