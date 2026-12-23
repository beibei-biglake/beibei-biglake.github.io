// Full bone sweeps on the two fitted GLBs. No GPU or recorded pose arrays.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {RiderRigController} from '../sim/js/rider-rig.js';
import {skierAction,readSkier,fitSkierBalance} from '../sim/js/npc-motion.js';
import {animateSkier} from '../sim/js/npc-line.js';
import {blendNpcPose,poseCount} from '../sim/js/npc-poses.js';

const model=f=>readFile(new URL('../sim/models/'+f,import.meta.url));
const spec=JSON.parse(await model('rig-spec.json'));
async function rider(ski) {
  const name='rider-'+(ski?'ski':'snowboard'),b=await model(name+'.glb');
  const scene=(await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')).scene;
  const rig=new RiderRigController(scene,name,spec);
  fitSkierBalance(rig);
  return rig;
}

const axis=new T.Vector3(0,0,1);
const take=bone=>bone.getWorldPosition(new T.Vector3());
const roles=['beginner','intermediate','expert','freestyle'];
const flat=()=>0;
let frames=0,peakFoot=0,kneeGap=Infinity,maxChange=0;
function sweep(rig,id,hz){
  const ski=rig.isSki,dt=1/hz,b=rig.bones;
  const agent={
    action:skierAction(id),style:{id,leanGain:id==='expert'?1.48:1},
    wx:0,wz:0,yaw:0,lean:0,targetRate:0,speed:id==='beginner'?8:16,rate:0,
    brake:0,hop:0,airDuration:0,hopAge:0,vx:0,vz:16,vy:0,giveWay:0,
    look:{phase:.314},dist:120,table:{total:900},waitJump:1.51,hopPhase:.783,
    landing:0,pitch:0,spin:0,
  };
  const a=agent,v=a.action;
  const toes=['L','R'];
  if(ski)rig.decks=[1,-1].map(side=>{
    const deck=new T.Object3D();
    deck.position.x=.154*side;
    b.board_root.add(deck);
    return deck;
  });
  const feet=toes.map(s=>take(b['foot_'+s]));
  const m={foot:0,head:0,hand:0,knee:3,minY:4,maxY:0,grab:5,shift:0,rise:0,glance:0,angle:0};
  let last=null,spin=0,lowest=Infinity,contact=null;
  let closest=1,lead=0;
  const weights=new Float32Array(poseCount);
  for(let i=0;i<6*hz;i++){
    frames++;
    // Slow linked turns, then a much faster edge switch and a passing rider.
    const t=i*dt,d=t<3?Math.sin(t*Math.PI*1.38):Math.sin((t-3)*3.51*Math.PI+3*1.38*Math.PI);
    const force=v.park?T.MathUtils.smoothstep(t,2.43,2.9):1;
    a.lean=d*(v.novice?.28:.54)*force;
    a.targetRate=-(d+.4*Math.cos(4*t))*force;
    a.brake=(t>4&&t<5.1)?.72:0;
    const landed=animateSkier(a,flat,dt);
    readSkier(a,{pos:new T.Vector3(1.9,0,(t-3.33)*14)},dt,t,i===0);
    const edge=a.lean*(ski?.66:.73);
    v.bank=edge;
    const phys={speed:a.speed,vel:new T.Vector3(0,a.vy,a.speed),grounded:a.hop<.002,
      leanAngle:a.lean,tuckAmount:a.tuck,brakeAmount:a.brake,airTime:a.hopAge,
      isGrabbing:!!a.grabbing,action:v};
    if(!i)rig.snapFromPhysics(phys);
    rig.edgeAngle=ski?edge:0;
    rig.update(dt,phys);
    b.board_root.updateWorldMatrix(true,true);
    const pts=['head','hand_L','hand_R','hips'].map(k=>take(b[k]));
    const aim=axis.clone().applyQuaternion(b.head.getWorldQuaternion(new T.Quaternion()));
    if(landed)contact=pts[3].y;
    if(contact&&a.landing>.18)lowest=Math.min(lowest,pts[3].y);
    if(last)spin+=Math.atan2(Math.sin(a.spin-last.spin),Math.cos(a.spin-last.spin));
    if(ski){
      const [left,right]=rig.decks;
      const tip=deck=>new T.Vector3(0,0,.895).applyQuaternion(deck.quaternion).add(deck.position);
      closest=Math.min(closest,tip(left).x-tip(right).x);
      lead=Math.max(lead,Math.abs(left.position.z-right.position.z));
    }
    m.minY=Math.min(m.minY,pts[3].y);
    m.maxY=Math.max(m.maxY,pts[3].y);
    m.rise=Math.max(m.rise,v.rise);
    m.glance=Math.max(m.glance,v.glance);
    if(a.grabbing)m.grab=Math.min(m.grab,pts[2].distanceTo(new T.Vector3(.173,.109,-.049)));
    for(let j=0;j<2;j++){
      const k=toes[j],toe=take(b['foot_'+k]);
      const target=feet[j].clone();
      if(ski){
        const deck=rig.decks[j];
        target.x-=.154*Math.sign(target.x);
        target.applyQuaternion(deck.quaternion).add(deck.position);
        const rot=b['foot_'+k].getWorldQuaternion(new T.Quaternion());
        assert.ok(rot.angleTo(deck.quaternion)<1e-5);
      }
      m.foot=Math.max(m.foot,toe.distanceTo(target));
      const knee=take(b['shin_'+k]);
      m.knee=Math.min(m.knee,knee.distanceTo(pts[1]),knee.distanceTo(pts[2]));
    }
    blendNpcPose(weights,a.lean,a.tuck,a.hop/.42,v);
    assert.ok(weights.every(x=>x>=0&&x<=1));
    assert.ok(Math.abs(weights.reduce((s,n)=>s+n,0)-1)<1e-6);
    if(last){
      m.angle=Math.max(m.angle,aim.angleTo(last.aim)/dt);
      m.head=Math.max(m.head,pts[0].distanceTo(last.pts[0])/dt);
      for(const j of [1,2])m.hand=Math.max(m.hand,pts[j].distanceTo(last.pts[j])/dt);
      m.shift=Math.max(m.shift,...weights.map((w,j)=>Math.abs(w-last.w[j])));
    }
    last={pts,aim,w:weights.slice(),spin:a.spin};
  }
  const label=(ski?'ski':'snowboard')+' '+id+' '+hz+'Hz';
  assert.ok(m.foot<.0001,label+' foot drift '+m.foot);
  assert.ok(m.knee>.16,label+' hand/knee clearance '+m.knee);
  assert.ok(m.hand<8.5&&m.head<4.8&&m.angle<10.8,label+' joint discontinuity');
  assert.ok(m.maxY-m.minY>.057&&m.glance>.7&&m.rise>.54,label+' missing weight transfer');
  assert.ok(m.shift*hz<14,label+' morph discontinuity '+m.shift);
  if(ski){
    assert.ok(closest>.146,label+' crossed tips');
    if(v.novice)assert.ok(closest<.226&&lead<.04,label+' lost snowplough');
    if(v.expert)assert.ok(closest>.3&&lead>.14,label+' parallel lead');
  }
  if(v.park){
    assert.ok(Math.abs(spin-2*Math.PI)<1e-5,label+' broken rotation');
    assert.ok(m.grab<.008,label+' missed edge grip');
    assert.ok(contact-lowest>.075,label+' stiff landing');
  }
  peakFoot=Math.max(peakFoot,m.foot);
  kneeGap=Math.min(kneeGap,m.knee);
  if(hz===60)maxChange=Math.max(maxChange,m.shift);
}
for(const ski of [false,true]){
  for(const role of roles){
    if(role==='freestyle'&&ski)continue;
    for(const hz of [30,60,120])sweep(await rider(ski),role,hz);
  }
}
console.log('Guest motion OK:',frames,'frames, 30/60/120Hz. Max boot drift',
  (peakFoot*1000).toFixed(4)+'mm, minimum wrist/knee distance',kneeGap.toFixed(3)+'m,',
  'largest 60Hz pose blend step',maxChange.toFixed(3));
