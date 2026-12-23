// Verify the actual mountain and synthetic contact paths. No DOM required.
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry,makeOpeningMask} from '../sim/js/trail-assets.js';
import {snowHeightSampler,SnowContact} from '../sim/js/snow-contact.js';
import {createSnowSurface} from '../sim/js/snow-surface.js';
import {SnowImprints} from '../sim/js/snow-imprints.js';
import {snapShadowTarget} from '../sim/js/mountain-light.js';

const eq=(a,b,e=1e-5)=>assert.ok(Math.abs(a-b)<e,a+' differs from '+b);
const main={points:[[0,0,100],[0,0,-100]],halfWidth:19,isFeatured:true};
const branch={points:[[-100,0,0],[100,0,0]],halfWidth:25,isBranch:true};
const mask=makeOpeningMask([main,branch]);
eq(mask(19,2,main),0);
eq(mask(19,45,main),1);
eq(mask(25,25,branch),T.MathUtils.smoothstep(6,2,9));
const flat={manifest:{worldSizeM:512},trails:[main,branch],getHeight:()=>0,getNormal:(x,z,v)=>v.set(0,1,0)};
const g=buildPisteGeometry(flat),snow=snowHeightSampler(flat,g,()=>4);
for(let z=-92;z<93;z++)eq(snow(0,z),.28);
for(let x=-90;x<=90;x++)eq(snow(x,0),.28);
let peak=0,low=2;
for(let z=35;z<85;z++){
  const crown=Math.max(...[18,19,20].map(x=>snow(x,z)));
  peak=Math.max(crown,peak);
  low=Math.min(crown,low);
}
assert.ok(peak>.78&&low>.34&&peak-low>.26);
assert.ok(snow(19,2)<.29);
eq(snow(40,40),0);
const world=readWorld(),piste=buildPisteGeometry(world);
const {normal,position,course,uv}=piste.attributes;
for(let i=0;i<position.count;i++){
  const x=position.getX(i),y=position.getY(i),z=position.getZ(i);
  assert.ok(Number.isFinite(x+y+z+uv.getX(i)+uv.getY(i)));
  const off=y-world.getHeight(x,z);
  assert.ok(i<piste.userData.pisteCount ? off>=-.40&&off<=1.33 : Math.abs(off)<4);
  // The two 15 m-wide connectors have the same shoulders (3.7 m in).
  const core=i<piste.userData.transferStart?13:3.8;
  if(i<piste.userData.pisteCount && Math.abs(uv.getX(i))<core)eq(off,.28,.001);
  eq(Math.hypot(normal.getX(i),normal.getY(i),normal.getZ(i)),1);
  const amount=course.getZ(i);
  assert.ok(amount>=0&&amount<=1);
}
assert.ok(piste.index.array.every(i=>i>=0&&i<position.count));
console.log(position.count,'piste vertices on',world.trails.filter(t=>t.isFeatured||t.isBranch).length,'runs, open junctions and level crossings');

const surface=createSnowSurface();
const c=new SnowContact();
c.left.set(1,0,0); c.forward.set(0,0,1); c.edge=0; c.brake=0;
const p={boardType:'ski',grounded:true,crashTimer:0};
const tracks=new SnowImprints(surface,128,9);
let current=null,calls=0;
const fake={
  getRenderTarget:()=>current,
  setRenderTarget:value=>{current=value},
  render(scene){
    assert.equal(current,tracks.target);
    assert.equal(scene.children.length,1);
    calls++;
  }
};
const advance=(z,draw=true)=>{
  c.center.set(0,0,z);
  tracks.advance(1/30);
  tracks.player(p,c);
  if(draw)tracks.draw(fake,c.center);
  assert.equal(current,null);
};
advance(0); advance(.35);
assert.equal(tracks.count,2);
assert.equal(calls,1);
assert.equal(tracks.geometry.drawRange.count,12);
const buf=tracks.geometry.attributes.position;
eq((buf.getX(0)+buf.getX(1))*.5,.154);
eq((buf.getX(4)+buf.getX(5))*.5,-.154);
const rect=surface.uniforms.uSnowRect.value;
eq(rect.z,1/56);
eq(rect.y*1536/56,Math.round(rect.y*1536/56));
assert.equal(surface.uniforms.uFresh.value,tracks.target.texture);
tracks.draw(fake,c.center);
assert.equal(calls,1);
p.grounded=false;advance(1);
p.grounded=true;advance(1.3);
assert.equal(tracks.count,2,'must not cut through the air');
advance(1.7);advance(67);
assert.equal(tracks.count,4,'must break on teleport');
p.boardType='snowboard';
advance(68); advance(69);
assert.equal(tracks.count,5);
const npc={id:0,isSki:true,contact:c,wx:0,wz:69,hop:0};
tracks.skier(npc,false,0,69);
c.center.z+=.84;
tracks.skier(npc,false,0,69);
assert.equal(tracks.count,7);
npc.hop=.052; tracks.skier(npc,false,0,69);
c.center.z+=.8;
npc.hop=0; tracks.skier(npc,false,0,69);
assert.equal(tracks.count,7);
for(let i=0;i<50;i++)advance(70+i*.41,false);
tracks.draw(fake,c.center);
assert.equal(tracks.count,9);
assert.equal(buf.updateRanges[0].count,108);
assert.ok(buf.array.every(Number.isFinite));
for(let i=0;i<36;i+=4)assert.ok(Math.abs(buf.getY(i)-buf.getY(i+2))<1.2);
tracks.advance(23);
assert.equal(tracks.count,0);
assert.equal(rect.z,0);
for(const segs of [64,48,32,128]){
  tracks.setQuality(segs);
  advance(0); advance(.7);
  assert.equal(tracks.count,segs===32?0:1);
  if(segs===32)assert.equal(tracks.target,null);
}
tracks.setQuality(32);
console.log('Imprints OK for skis, board, NPC, jump, reset, expiry, ring wrap and 4 quality tiers');

const v=new T.Vector3();
for(const dir of [new T.Vector3(.86,.3,-.38),new T.Vector3(.95,.16,-.27),new T.Vector3(-.42,.56,.71)]){
  dir.normalize();
  const dx=new T.Vector3(dir.z,0,-dir.x).normalize();
  const dy=new T.Vector3().crossVectors(dir,dx);
  for(let i=0;i<600;i++){
    const step=152/2048;
    const pt=new T.Vector3(-1803+i*.51,1131-i*.208,578-i*.601);
    snapShadowTarget(v,pt.x,pt.y,pt.z,dir,step);
    assert.ok(pt.distanceTo(v)<step*.708);
    eq(v.dot(dir),pt.dot(dir));
    for(const axis of [dx,dy])eq(v.dot(axis)/step,Math.round(v.dot(axis)/step));
  }
}
console.log('Sun shadow grid locked for 1800 sloped camera movements');

const {TrailRibbon}=await import('../sim/js/snow-tracks.js');
const imprint=new SnowImprints(surface,128,96);
const ribbon=new TrailRibbon(new T.Scene(),c,flat,48,imprint);
function leave(z,grounded,spin,impact=0,age=.016){
  p.grounded=grounded;
  c.center.z=z;
  c.spin=spin;
  c.impact=impact;
  c.settleTime=age;
  imprint.advance(1/30);
  ribbon.update(p);
}
for(const board of ['ski','snowboard']){
  p.boardType=board;
  const n=board==='ski'?2:1;
  ribbon.clear();
  leave(1,true,0);leave(1.56,true,0);
  assert.equal(imprint.count,n);
  leave(2.2,false,0);
  leave(14,false,-1.92);
  leave(18,true,-1.7,.78);
  assert.equal(imprint.count,n+1,'preserve takeoff marks and record the rotating touchdown');
  const {position,pressure}=imprint.geometry.attributes;
  assert.equal(pressure.getZ(n*4),n);
  assert.ok(position.getY(0)<1);
  assert.ok(position.getY(n*4)>16);
  leave(18.22,true,-1.17,0,.06);
  leave(18.45,true,-.59,0,.09);
  leave(18.71,true,-.28,0,.15);
  leave(19.07,true,-.12,0,.19);
  assert.equal(imprint.count,n*3+4);
  for(let i=0;i<imprint.count;i++)assert.ok(Math.abs(position.getY(i*4)-position.getY(i*4+2))<3.0);
  assert.ok(pressure.array.every(Number.isFinite));
  imprint.advance(9,1);
  assert.equal(imprint.count,0,'heavy snow should fill the tracks sooner');
}
console.log('Landing marks OK for both boards, including a 16 m jump, spin recovery and fresh snowfall');
