// node scripts/check-traffic.mjs [--all]
// All coordinates are horizontal metres. Do not measure respawns as
// velocity spikes or assume a speed limit on a player-driven trajectory.
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import { readWorld } from './terrain/read-world.mjs';
import { NpcSkiersSystem } from '../sim/js/npc-skiers.js';
import { startLine, advanceSkier, animateSkier } from '../sim/js/npc-line.js';

const all=process.argv.includes('--all');
const world=readWorld();
const system=()=>new NpcSkiersSystem(new T.Scene(),world);
const runs=system();
let total=0, traces=0, landings=0, grabs=0, spare=Infinity;

// Turn every profile through the hairpins in both directions. Compare
// against the original mapped segments, not the smoothed guide.
function measureMargin(table,a){
  const {tr,cum}=table;
  const i=Math.round(a.dist/table.step);
  const q=table.path[i];
  const width=tr.halfWidth||18;
  if((q.x-a.wx)**2+(q.z-a.wz)**2<(width-6)**2)return;
  let range=Infinity;
  for(let k=1;k<cum.length;k++){
    if(cum[k]<a.dist-60||cum[k-1]>a.dist+60)continue;
    const p=tr.points[k-1],b=tr.points[k];
    const x=b[0]-p[0],z=b[2]-p[2];
    const dx=a.wx-p[0],dz=a.wz-p[2];
    const f=T.MathUtils.clamp((dx*x+dz*z)/Math.max(.00001,x*x+z*z),0,1);
    range=Math.min(range,Math.hypot(dx-f*x,dz-f*z));
  }
  if(width-range<1.5) assert.fail(tr.id+' skier '+a.id+' dist '+a.dist+' clearance '+(width-range));
  spare=Math.min(spare,width-range);
}
for(const table of runs.trailTables.values()){
  const {tr}=table;
  if(!all&&!tr.isFeatured)continue;
  for(const a of runs.agents){
    a.table=table;
    a.dist=0;
    a.swayAmp=Math.min(tr.halfWidth*a.style.ampRatio,9.5);
    a.laneBias=(a.id%3-1)*Math.min(tr.halfWidth*.28,4.8);
    a.swayPhase=a.id*.7548;
    a.hopPhase=((a.id*278.594)%360)*Math.PI/180;
    startLine(a);
    const one=[a],dt=1/30;
    for(let n=0;n*dt<1.7*table.total/a.cruise+7;n++){
      const x=a.wx,z=a.wz,air=a.hopAge>0;
      advanceSkier(a,one,null,dt);
      const landing=animateSkier(a,world.getHeight,dt);
      assert.ok(Math.abs(Math.hypot(a.wx-x,a.wz-z)-a.speed*dt)<1e-8);
      assert.ok(a.speed>=0&&a.speed<=a.cruise*1.121+.0001);
      assert.ok(Math.abs(a.rate)<2.12);
      assert.ok(a.hop>=0&&a.hop<1.4);
      if(landing){assert.ok(air&&a.hop===0&&a.landing===1);landings++;}
      if(a.grabbing){assert.ok(a.hopAge>0&&!a.isSki);grabs++;}
      measureMargin(table,a);
      total++;
      if(a.rest)break;
    }
    assert.ok(a.rest>0&&table.total-a.dist<54,tr.id+' skier '+a.id+' did not reach the runout');
    traces++;
  }
}
assert.ok(landings>0&&grabs>0);
console.log('Runs', {traces,total,landings,grabs,spare});

// Overtake through the mapped network. Track *both* ends of a change
// of course so that recycling cannot hide an abrupt jump near the camera.
function follow(tr,hz,speed){
  const s=system(),table=s.trailTables.get(tr.id);
  const previous=s.agents.map(()=>new T.Vector2());
  const last=s.agents.map(()=>null);
  const player={currentTrail:tr,pos:new T.Vector3(),vel:new T.Vector3(),speed};
  const end=Math.min(table.total-12,2300);
  let close=0,joins=0,shortest=Infinity,gap=Infinity;
  for(let i=0;i<end*hz/speed;i++){
    const dist=i/hz*speed+10, t=dist/table.step;
    const j=Math.min(table.path.length-2,Math.floor(t));
    const p=table.path[j],q=table.path[j+1];
    const at=key=>p[key]+(t-j)*(q[key]-p[key]);
    const lane=Math.sin(dist*.043)*Math.min(7.3,tr.halfWidth*.38);
    const x=at('x')-at('dz')*lane,z=at('z')+at('dx')*lane;
    player.vel.set((x-player.pos.x)*hz,0,(z-player.pos.z)*hz);
    player.pos.set(x,world.getHeight(x,z),z);
    if(i)s.update(1/hz,player);
    else{
      player.vel.set(0,0,0);
      s.seedAroundPlayer(player);
    }
    for(const a of s.agents){
      const v=previous[a.id];
      const before=Math.hypot(x-v.x,z-v.y),after=Math.hypot(x-a.wx,z-a.wz);
      shortest=Math.min(shortest,after);
      if(i&&Math.min(before,after)<53){
        assert.ok(Math.hypot(v.x-a.wx,v.y-a.wz)*hz<27,tr.id+' visible jump by '+a.id);
        if(last[a.id]!==a.table)joins++;
        close++;
      }
      if(after<90)for(const b of s.agents)if(b.id<a.id){
        gap=Math.min(gap,Math.hypot(a.wx-b.wx,a.wz-b.wz));
      }
      v.set(a.wx,a.wz);
      last[a.id]=a.table;
    }
  }
  if(shortest<.79||gap<.79)assert.fail(JSON.stringify({name:tr.id,hz,speed,shortest,gap}));
  return {close,joins,shortest,gap};
}
const scenarios=all?[[24,9.6],[45,14],[30,19.8],[60,23.5],[60,15.5]]:[[30,19.8]];
for(const [hz,speed] of scenarios){
  const list=world.featuredTrails.filter(t=>!t.isPark).map(t=>follow(t,hz,speed));
  const min=k=>Math.min(...list.map(r=>r[k])).toFixed(2);
  const sum=k=>list.reduce((s,r)=>s+r[k],0);
  console.log('Passes', {hz,speed,routes:list.length,near:sum('close'),changes:sum('joins'),
    playerDistance:min('shortest'),pairDistance:min('gap')});
}
