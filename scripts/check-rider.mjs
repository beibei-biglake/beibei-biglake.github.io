// Run with "node scripts/check-rider.mjs". Uses the shipped GLBs, no WebGL context required.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import { GLTFLoader } from '../sim/vendor/GLTFLoader.js';
import { DualCameraRig } from '../sim/js/rider-fx.js';
import { RiderRigController } from '../sim/js/rider-rig.js';
import { SnowContact, snowHeightSampler } from '../sim/js/snow-contact.js';
import { TrailRibbon } from '../sim/js/snow-tracks.js';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+' != '+b);
const dt = 1/60;
const world = { manifest:{worldSizeM:100}, getHeight:(x,z)=>.1*x-.2*z };
const piste = new T.BufferGeometry();
const points = [];
for (const h of [.28,.14]) {
  for (const x of [-5,5]) for (const z of [-5,5]) points.push(x,world.getHeight(x,z)+h,z);
}
piste.setAttribute('position',new T.Float32BufferAttribute(points,3));
piste.setIndex([0,1,2, 2,1,3, 4,5,6, 6,5,7]);
let grid = 2;
world.snowHeight = snowHeightSampler(world,piste,()=>grid);
for (grid of [1,2,4]) {
  for (const x of [-9,-4,-1,0,4,9]) {
    close(world.snowHeight(x,1),world.getHeight(x,1)+(Math.abs(x)<5 ? .28 : 0));
  }
}
const state = () => ({
  pos:new T.Vector3(), vel:new T.Vector3(0,-3,15), grounded:true, boardType:'snowboard',
  airSpinAngle:0, heading:0, airTime:0, speed:15, leanAngle:0, brakeAmount:0, tuckAmount:0
});
const contact = new SnowContact(), p = state();
const tracks = new TrailRibbon(new T.Scene(),contact,world,6);
function advance(z,air=false) {
  p.grounded = !air;
  p.pos.set(0,world.getHeight(0,z)+(air ? 1 : 0),z);
  p.vel.y = air ? -10 : -3;
  contact.update(p,world,dt);
  tracks.update(p);
  close(contact.forward.dot(contact.normal),0);
  close(contact.left.dot(contact.normal),0);
  close(contact.ground.length(),1);
}
advance(0);
advance(.5);
close(tracks.count,1);
advance(1,true);
close(contact.air,1);
advance(2);
assert.ok(contact.impact>.8);
close(tracks.count,1);
advance(2.5);
close(contact.impact,0);
close(tracks.count,2);
advance(14);
close(tracks.count,0);
p.boardType = 'ski';
advance(15);
advance(16);
close(tracks.count,2);
for (let z=17; z<24; z++) advance(z);
close(tracks.count,6);
close(tracks.geometry.drawRange.count,36);
for (let i=0; i<tracks.positions.count; i++) {
  const pt = new T.Vector3().fromBufferAttribute(tracks.positions,i);
  close(pt.y,world.snowHeight(pt.x,pt.z)+.009);
}
console.log('OK  snow height, impact, trail breaks and wraparound');

// A landing after a partial spin must recover without an instantaneous
// heading reset, and old rotations must not leak into the next run.
const landing = new SnowContact();
const turning = {...state(), grounded:false, airSpinAngle:.62};
landing.update(turning,world,dt);
turning.grounded = true;
turning.airSpinAngle = 0;
landing.update(turning,world,dt);
assert.ok(landing.spin>.4);
for (let i=0; i<50; i++) landing.update(turning,world,dt);
close(landing.spin,0);
// A full or near-full rotation is intentionally absorbed on touchdown. It
// must not turn a harmless landing into a forced 180-degree heading snap.
const largeLanding = new SnowContact();
const largeTurning = {...state(), grounded:false, airSpinAngle:4.5};
largeLanding.update(largeTurning,world,dt);
largeTurning.grounded = true;
largeTurning.airSpinAngle = 0;
largeLanding.update(largeTurning,world,dt);
close(largeLanding.spin,0);
landing.reset();
turning.brakeAmount = 1;
landing.update(turning,world,dt);
assert.ok(Math.abs(landing.skid)>.8);
turning.speed = 0;
landing.reset();
landing.update(turning,world,dt);
close(landing.skid,0);

const slope = {snowHeight:(x,z)=>Math.max(0,-z*.8)+.28};
for (const aspect of [390/844,1366/768]) {
  const cam = new T.PerspectiveCamera(56,aspect,.65,26000);
  const follow = new DualCameraRig(cam);
  const rider = state();
  follow.snap(rider,slope);
  cam.updateMatrixWorld();
  const boots = new T.Vector3(0,.28,0).project(cam);
  const helmet = new T.Vector3(0,1.93,0).project(cam);
  assert.ok(boots.y>-.9 && helmet.y<.62 && Math.abs(boots.x)<.9);
  for (const preset of ['wide','standard','close']) {
    follow.setPreset(preset);
    follow.update(dt,rider,slope);
    assert.ok(cam.position.toArray().every(Number.isFinite));
  }
}
console.log('OK  spin recovery, brake reset, crest framing (portrait and landscape)');

const model = name => readFile(new URL('../sim/models/'+name,import.meta.url));
const spec = JSON.parse(await model('rig-spec.json'));
const localZ = new T.Vector3(0,0,1);
for (const board of ['snowboard','ski']) {
  const key = 'rider-'+board;
  const bin = await model(key+'.glb');
  const { scene } = await new GLTFLoader().parseAsync(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength),'');
  const rig = new RiderRigController(scene,key,spec);
  const { board_root:root, foot_L, foot_R } = rig.bones;
  assert.ok(rig.ready && rig.applyFootLock);
  const position = b => root.worldToLocal(b.getWorldPosition(new T.Vector3()));
  const legs = [foot_L,foot_R].map(foot => ({
    foot, target:position(foot), lower:foot.position.length(), upper:foot.parent.position.length()
  }));
  const rider = {...state(),boardType:board};
  contact.reset();
  rig.snapFromPhysics(rider);
  let maxDrift = 0, compression = 0;
  for (let i=0; i<360; i++) {
    rider.leanAngle = i<145 ? .60*Math.sin(i/16) : 0;
    rider.brakeAmount = i>=145 && i<175 ? 1 : 0;
    rider.tuckAmount = i>=190 && i<220 ? 1 : 0;
    rider.grounded = i<230 || i>=280;
    rider.airTime = rider.grounded ? 0 : (i-230)*dt;
    rider.isGrabbing = i>=242 && i<260;
    rider.vel.y = rider.grounded ? -3 : 4-(i-230)*.25;
    contact.update(rider,world,dt,true);
    rig.edgeAngle = rig.isSki && rider.grounded ? contact.roll : 0;
    rig.update(dt,rider,contact);
    scene.updateMatrixWorld(true);
    compression = Math.max(compression,rig.landSquash);
    for (const { foot,target,upper,lower } of legs) {
      close(foot.position.length(),lower);
      close(foot.parent.position.length(),upper);
      const pivot = new T.Vector3(Math.sign(target.x)*.154,0,0);
      const binding = target.clone().sub(pivot).applyAxisAngle(localZ,rig.edgeAngle).add(pivot);
      maxDrift = Math.max(maxDrift,position(foot).distanceTo(binding));
    }
    for (const bone of Object.values(rig.bones)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
  }
  console.log(board,'max ankle drift (mm)',(maxDrift*1000).toFixed(4),'landing compression',compression.toFixed(3));
  assert.ok(maxDrift < .001);
  assert.ok(compression>.1 && rig.landSquash<.005);
}
