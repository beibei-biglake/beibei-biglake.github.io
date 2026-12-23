import assert from 'node:assert/strict';
import {readWorld} from './terrain/read-world.mjs';
import {SkiPhysics} from '../sim/js/physics.js';
import {JunctionGuidance,steeringCue} from '../sim/js/junction-guidance.js';
import {arrivalLabel,TrailArrival} from '../sim/js/trail-arrival.js';

const world=readWorld(),p=new SkiPhysics(world),nav=new JunctionGuidance(world,p);
const labels=world.trails.map(t=>arrivalLabel(t,false)).filter(Boolean);
for(const {title,code} of labels){
  assert.ok(title&&title!==code);
  assert.ok(!/(连接道|雪道引线)/.test(title));
}
assert.ok(labels.some(l=>l.title==='H7'&&!l.code));
assert.ok(labels.some(l=>l.title==='凌云大道'&&!l.code));

let end,measured=0;
const name={},code={},animation={};
const view={
  hidden:true, style:{setProperty(){}},
  querySelector:s=>s==='.arrival-name'?name:code,
  addEventListener:(event,fn)=>{assert.equal(event,'animationend');end=fn},
  getAnimations:()=>[animation],
  getBoundingClientRect:()=>{measured++;return {left:100,right:260,bottom:180}},
};
const arrival=new TrailArrival(view);
const signs={markers:[],box:{width:160,height:50}};
function advance(frames){
  while(frames-->0)arrival.update(p,1/60,signs);
}
function showing(title,id){
  assert.equal(view.hidden,false);
  assert.equal(name.textContent,title);
  assert.equal(code.textContent,id);
}

p.resetToTrail('h18-nanlou');
arrival.start(p);
advance(5);
assert.ok(view.hidden);
advance(10);
showing('南楼大道','H18');
end({target:code}); // A rule finishing is not the end of the title.
showing('南楼大道','H18');
end({target:view});
advance(80);
assert.ok(view.hidden);
const saved=p.currentTrail;
p.currentTrail={name:'雪道引线'};
advance(25);
p.currentTrail=saved;
advance(20);
assert.ok(view.hidden);
p.inPowderZone=true;
advance(3);
p.inPowderZone=false;
advance(20);
assert.ok(view.hidden);
p.inPowderZone=true;
advance(15);
showing('大顶子山粉雪区','POWDER');
p.inPowderZone=false;
advance(15);
showing('南楼大道','H18');
assert.equal(animation.currentTime,0);
assert.equal(measured,0);
signs.markers.push({x:140,y:240});
advance(20);
assert.equal(measured,1);
showing('南楼大道','H18');
signs.markers[0].y=183;
advance(1);
assert.ok(view.hidden);
signs.markers.length=0;
advance(40);
assert.ok(view.hidden);

// Direct starts in the two signposted zones leave room for the entry arch.
for(const [id,title,code] of [['zone-park','奥体地形公园','PARK'],['zone-powder','大顶子山粉雪区','POWDER']]){
  if(id==='zone-park')p.resetToTrail(id);
  else p.resetToPowderZone();
  arrival.start(p);
  p.runDistanceM=16;
  advance(60);
  assert.ok(view.hidden);
  p.runDistanceM=30;
  advance(16);
  showing(title,code);
}

const gate=world.arJunctionsByTrail.get('d14-qingyun')[0];
const dt=1/60;
for(const side of [0,1]){
  p.resetToTrail('d14-qingyun',gate);
  arrival.start(p);
  nav.clear();
  nav.update(dt);
  nav.toggle(side);
  const exit=nav.exits[side];
  let pressed=false;
  for(let i=0;i<510;i++){
    if(!pressed&&steeringCue(exit.hostDistM-nav.along,p.speed,p.grounded,exit.dir,false)!=='已锁定'){
      const key=side?'right':'left';
      nav.tapEdge(key,key);
      pressed=true;
    }
    const keys={left:false,right:false};
    nav.consumeTap(keys);
    p.step(dt,keys);
    nav.update(dt,Number(keys.right)-Number(keys.left));
    advance(1);
    if(!view.hidden)break;
  }
  assert.ok(pressed&&p.currentTrail===exit.targetTrail);
  if(side)showing('九号道','D9');
  else showing('闪电道','D13');
  p.rewindToLastJunction();
  advance(60);
  assert.ok(view.hidden);
}
console.log('Trail arrivals:',world.trails.length,'segments,',labels.length,'labelled, H18, powder, AR priority, both J1 branches and R passed.');
