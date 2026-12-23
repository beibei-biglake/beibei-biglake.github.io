import assert from 'node:assert/strict';
import {readWorld} from './terrain/read-world.mjs';
import {SkiPhysics} from '../sim/js/physics.js';
import {JunctionGuidance,guideLayout,placeGuide,steeringCue,turnBearing} from '../sim/js/junction-guidance.js';
import {samplePiste} from '../sim/js/piste-index.js';
import {TurnRibbon} from '../sim/js/turn-ribbon.js';
import {GhostSystem} from '../sim/js/ghost.js';
import {Group,Raycaster,Vector3} from '../sim/vendor/three.module.min.js';

const world=readWorld();
const p=new SkiPhysics(world);
const g=new JunctionGuidance(world,p);
const nodes=[...world.arJunctionsByTrail.values()].flat();
const dt=1/60;
function approach(node,remaining=10){
  const trail=node.branches[0].hostTrail;
  p.resetToTrail(trail.id);
  const a=samplePiste(world,trail,node.distM-remaining);
  p.spawnAt(a.x,a.z,Math.atan2(a.tx,a.tz),15);
  g.clear();
  g.update(dt);
  assert.ok(g.node===node,'Missing approach to '+node.id);
}
const ribbon=new TurnRibbon(new Group());
const cursor=new Raycaster(new Vector3(),new Vector3(0,-1,0)),results=[];
const dimensions=[[320,568],[360,800],[430,932],[844,390],[568,320],[768,1024],[912,540],
  [1024,768],[1280,720],[1366,768],[1920,1080],[3440,1440]];
let layouts=0,choices=0,vertices=0;
for(const node of nodes){
  approach(node);
  const exits=g.exits;
  assert.ok(exits.length>=1&&exits.length<=2);
  assert.equal(g.toggle(exits.length),false);
  for(let i=0;i<exits.length;i++){
    const b=exits[i];
    if(i)assert.ok(b.bearing>exits[i-1].bearing);
    const incoming=samplePiste(world,b.hostTrail,b.hostDistM-24);
    const gate=samplePiste(world,b.hostTrail,b.hostDistM);
    const aim=samplePiste(world,b.targetTrail,b.targetEntryDistM+30);
    const lateral=(gate.x-incoming.x)*(aim.z-gate.z)-(gate.z-incoming.z)*(aim.x-gate.x);
    const aligned={pos:gate,vel:{x:aim.x-gate.x,z:aim.z-gate.z},grounded:true};
    assert.equal(turnBearing(aligned,b,aim,60),b.bearing);
    assert.ok(Math.abs(turnBearing(aligned,b,aim,0))<1e-5,'arrow should be straight when aligned');
    if(b.dir!=='straight')assert.equal(Math.sign(lateral),b.dir==='left'?-1:1,b.key);
    assert.ok(g.toggle(i));
    g.update(dt,b.dir==='left'?1:-1);
    assert.ok(g.focus===b&&p.tracker.pin===b,'pin lost during countersteer');
    assert.ok(p.currentTrail===b.hostTrail,'selecting must not teleport');
    g.toggle(i);
    assert.equal(p.tracker.pin,null);
    ribbon.draw(world,b,exits.length===1?0:i?1:-1,18,.7,1,3,0);
    const {position:pos,uv}=ribbon.mesh.geometry.attributes;
    let index=0;
    for(let k=2;k<pos.count;k+=5)if(Math.abs(uv.getY(k)-6)<.4){index=k;break}
    assert.ok(index>0);
    cursor.ray.origin.fromBufferAttribute(pos,index);
    cursor.ray.origin.y+=9;
    assert.ok(ribbon.pick(cursor,results),'missed painted centre '+b.key);
    ribbon.mesh.visible=false;
    assert.equal(ribbon.pick(cursor,results),null);
    for(let j=0;j<pos.count;j++){
      const clearance=pos.getY(j)-world.getHeight(pos.getX(j),pos.getZ(j));
      assert.ok(clearance>.07&&clearance<.076,b.key+' paint clearance');
      vertices++;
    }
    choices++;
  }
  for(const [w,h] of dimensions)for(const x of [.01,.5,.98])for(const y of [.05,.47,.87]){
    const box=guideLayout(w,h,exits.length);
    let prev=0;
    for(let i=0;i<exits.length;i++){
      const slot=placeGuide(box,exits,i,(i?1-x:x)*w,y*h);
      assert.ok(slot.x-box.width/2>=prev-1e-6&&slot.x+box.width/2<=w-box.edge+1e-6,'overlap '+node.id+' '+w);
      assert.ok(slot.y-box.height/2>=box.top-1e-6&&slot.y+box.height/2<h*.54,'height '+node.id+' '+h);
      prev=slot.x+box.width/2+box.gap;
    }
    layouts++;
  }
}
const junction=id=>world.junctions.find(n=>n.id===id).exit;
approach(junction('S-D16'));
assert.deepEqual(g.exits.map(b=>[b.info.code,b.dir]),[['D18','left'],['D17','right']]);
const curve=samplePiste(world,p.currentTrail,g.node.distM+6);
const late={pos:curve,vel:{x:curve.tx,z:curve.tz},grounded:true};
for(const b of g.exits){
  const correction=turnBearing(late,b,samplePiste(world,b.targetTrail,b.targetEntryDistM+24),-6);
  assert.ok(correction<0,'a missed D16 turn should point back to the left');
}
approach(junction('J1'),80);
assert.deepEqual(g.exits.map(b=>b.info.code),['D13','D9']);
g.update(dt,-1);
assert.equal(g.focus.info.code,'D13');
g.update(dt,1);
assert.equal(g.focus.info.code,'D9');
g.toggle(0);
assert.equal(g.focus.info.code,'D13');
g.toggle(1);
assert.equal(g.focus.info.code,'D9');
p.rewindToLastJunction();
g.update(dt);
assert.equal(p.tracker.pin,null);
assert.equal(g.node,null);

for(const [host,id,target] of [
  ['d14-qingyun','mission-d9','d9-jiuhao'],
  ['d14-qingyun','mission-beimei','d16-beimei'],
  ['d14-qingyun','mission-aoti','d15-xiaoyao'],
  ['h6-gangliang','mission-rime','xingguang'],
]){
  const n=nodes.find(n=>n.trailId===host&&n.branches.some(b=>b.targetTrailId===target));
  p.activeMission={id,startTrailId:host,targetTrailId:id==='mission-rime'?host:target};
  approach(n);
  assert.equal(g.suggested?.targetTrailId,target);
}
console.log({choices,layouts,vertices,missions:4});

// Use the actual physics integration to check slight turns, countersteer,
// straight travel after a pin, and returning to the same gate with R.
p.activeMission=null;
const first=junction('J1');
const samples=[];
for(const board of ['snowboard','ski'])for(const pinned of [false,true]){
  for(const [side,n,code] of [[1,board==='ski'?12:14,'D9'],[-1,board==='ski'?4:5,'D13'],[0,0,'D14']]){
    p.setBoardType(board);
    approach(first,6);
    const a=samplePiste(world,p.currentTrail,first.distM-6);
    p.spawnAt(a.x,a.z,Math.atan2(a.tx,a.tz),14.5);
    if(pinned)g.toggle(side<0?0:1);
    const changes=[];
    for(let i=0;i<175;i++){
      const key=i<n?side:0;
      p.step(dt,{left:key===-1,right:key===1});
      const node=g.update(dt,key);
      if(p.tracker.switched)changes.push(i+1);
      if(changes.length)assert.ok(!node||node.distM>p.tracker.course.along+4,'reverse prompt');
    }
    assert.equal(p.currentTrail.code,code);
    assert.equal(changes.length,side?1:0);
    assert.equal(p.tracker.pin,null);
    if(side)assert.ok(changes[0]<=(side===1?45:85),'delayed change to '+code);
    samples.push([board,code,pinned,changes[0]||0]);
    p.rewindToLastJunction();
    g.update(dt);
    assert.equal(p.currentTrail.code,'D14');
    assert.ok(g.node===first);
    assert.ok(Math.abs(first.distM-g.along-51)<.2);
  }
}
console.log('J1 switch frames',samples.map(s=>s[3]).join(' '));

// A single short tap on seeing the cue takes either line from practice.
assert.equal(steeringCue(31,32,true,'right',false),'已锁定');
assert.equal(steeringCue(15,10,true,'right',false),'已锁定');
assert.equal(steeringCue(6,18,false,'left',false),'已锁定');
assert.equal(steeringCue(8,14,true,'straight',false),'已对准');
assert.equal(steeringCue(12,18,true,'right',true),'向右转');
for(const board of ['snowboard','ski'])for(const side of [-1,1])for(const duration of [0,8]){
  p.setBoardType(board);
  p.resetToTrail('d14-qingyun',first);
  g.clear();g.update(dt);
  const index=side===1?1:0,b=g.exits[index];
  g.toggle(index);
  let pressed=0;
  for(let i=0;i<510;i++){
    const cue=steeringCue(b.hostDistM-g.along,p.speed,p.grounded,b.dir,false);
    if(!pressed&&cue!=='已锁定'){
      assert.equal(cue,side===1?'轻点 D':'轻点 A');
      pressed=i;
      const key=side<0?'left':'right';
      g.tapEdge(key,null);
      assert.equal(g.tap,null);
      g.tapEdge(key,key);
      const cancel={down:true};
      g.consumeTap(cancel);
      assert.deepEqual(cancel,{down:true});
      assert.equal(g.tap,null);
      g.tapEdge(key,key);
    }
    const tap=pressed&&i-pressed<duration?side:0;
    const keys={left:tap<0,right:tap>0};
    g.consumeTap(keys);
    const value=Number(keys.right)-Number(keys.left);
    assert.equal(value,pressed&&i-pressed<Math.max(duration,6)?side:0);
    p.step(dt,keys);
    g.update(dt,value);
    if(pressed&&i>pressed+125)break;
  }
  assert.ok(pressed);
  assert.equal(p.currentTrail,b.targetTrail);
}

// Practice drops must start with the requested choice, including on runs
// where two turnoffs are less than one approach length apart.
const ghost=new GhostSystem(new Group());
let tested=0;
for(const tr of world.featuredTrails){
  for(const node of world.arJunctionsByTrail.get(tr.id)||[]){
    for(const board of ['snowboard','ski']){
      p.setBoardType(board);
      p.resetToTrail(tr.id,node);
      const start=p.pos.clone();
      assert.ok(p.practiceGate===node);
      assert.equal(p.verticalDrop,0);
      g.clear();
      g.update(dt);
      assert.ok(g.node===node);
      assert.ok(node.distM-g.along>38&&node.distM-g.along<77);
      g.toggle(0);
      let arrived=false;
      for(let i=0;i<720;i++){
        p.step(dt,{});
        g.update(dt);
        assert.ok(!p.finished&&!p.netBounceTimer&&!p.crashTimer,node.id);
        assert.ok(p.currentTrail===tr&&g.node===node,node.id+' lost during approach');
        if(node.distM-g.along<=6){arrived=true;break}
      }
      assert.ok(arrived,node.id);
      p.rewindToLastJunction();
      g.clear();g.update(dt);
      assert.ok(g.node===node&&p.pos.distanceTo(start)<.001);
      assert.equal(p.tracker.pin,null);
      assert.equal(p.elapsedSec,0);
      assert.equal(p.runDistanceM,0);
      tested++;
    }
    // Even a previously initialized competition cannot persist a cut run.
    ghost.startRun(tr.id);
    p.elapsedSec=20;
    const result=ghost.finishRun(p,120);
    assert.equal(result.isNewPB,false);
    assert.equal(result.shareToken,null);
    assert.equal(ghost.recording.length,0);
    ghost.startRun(null);
    assert.equal(ghost.ghostVisible,false);
    p.resetToTrail(tr.id);
    assert.equal(p.practiceGate,null);
  }
}
console.log(tested,'practice drops with R, no accidental records or share tokens');
