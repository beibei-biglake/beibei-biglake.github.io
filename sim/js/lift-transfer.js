import {MathUtils as M} from '../vendor/three.module.min.js';

export function beginTransfer(p,lane,short=false){
  const {points}=lane;
  const start=short?Math.max(0,points.length-5):0;
  const [x,,z]=points[start],[a,,b]=points[start+1];
  p.spawnAt(x,z,Math.atan2(a-x,b-z),6.65);
  p.transfer={lane,next:start+1};
}

// Only an explicitly chosen transfer gets a guided glide. Target a point
// ahead of the skier to round corners without moving the camera abruptly.
// Down holds a stop. A manual turn or jump hands control back for good.
export function transferSteering(p,input){
  const guide=p.transfer;
  if(!guide)return 0;
  if(input.left||input.right||input.jump||p.crashTimer||!p.grounded){
    p.transfer=null;
    return 0;
  }
  const {points,dock}=guide.lane,{x,z}=p.pos;
  const range=Math.hypot(x-dock.gate.x,z-dock.gate.z);
  const ahead=M.clamp(p.speed*1.26,5.4,13);
  while(guide.next<points.length-1){
    const [a,,b]=points[guide.next];
    if(Math.hypot(a-x,b-z)>ahead)break;
    guide.next++;
  }
  const [a,,b]=points[guide.next];
  const diff=Math.atan2(a-x,b-z)-p.heading;
  guide.speed=input.down||range<6.425?0:Math.min(input.up?13.7:9.8,Math.max(0,range-6.2)*.77);
  return M.clamp(Math.atan2(Math.sin(diff),Math.cos(diff))*2.716,-.9,.9);
}

export function transferGlide(p,dt,forward){
  const target=p.transfer.speed;
  // Low-speed skate pushes across the almost level connector. The last
  // metres are coasted, ending in a stationary wait outside the turnstile.
  if(!target&&p.speed<1.13)return 0;
  const rate=target>forward?4.72:7.6;
  return M.lerp(forward,target,1-Math.exp(-rate*dt));
}

// Clip inward motion only. A tangential skate or a turn can always leave
// the station, and skiing past either queue never triggers a ride.
function stopAt(p,d,u,v,left,right,back,front){
  if(u<=left||u>=right||v<=back||v>=front)return;
  const depth=Math.min(u-left,right-u,v-back,front-v);
  const nx=depth===u-left?-1:depth===right-u?1:0;
  const nz=nx?0:depth===v-back?-1:1;
  const x=nx*d.cos+nz*d.sin,z=nz*d.cos-nx*d.sin;
  p.pos.x+=x*(depth+.001);
  p.pos.z+=z*(depth+.001);
  if(p.grounded)p.pos.y=(p.world.supportHeight||p.world.getHeight)(p.pos.x,p.pos.z);
  const approach=Math.min(0,p.vel.x*x+p.vel.z*z);
  p.vel.x-=approach*x;
  p.vel.z-=approach*z;
  return true;
}

export function stationBounds(p){
  for(const d of p.world.liftDocks||[]){
    const x=p.pos.x-d.stationX,z=p.pos.z-d.stationZ;
    if(Math.abs(x)>24||Math.abs(z)>24||p.pos.y>d.stationY+8.2)continue;
    const u=x*d.cos-z*d.sin,v=x*d.sin+z*d.cos;
    if(stopAt(p,d,u,v,-6.92,d.upper?6.92:10.85,-7.41,5.97))continue;
    if(!d.upper)stopAt(p,d,u,v,-6.84,3.38,-17.34,-7.34);
  }
}

// A skier staying on H10 needs advance notice of the side exit. Keep the
// normal run, controls and finish distance until the skier turns off.
export function leftLiftExit(p){
  if(p.activeMission||p.practiceGate||p.inPowderZone||p.finished||
      p.transfer||p.tracker?.pin||!p.grounded||p.crashTimer)return null;
  for(const d of p.world.liftDocks||[]){
    if(!d.chair||d.upper||p.currentTrail?.id!==d.alternate)continue;
    const dx=d.gate.x-p.pos.x,dz=d.gate.z-p.pos.z;
    if(Math.hypot(dx,dz)>165)continue;
    const s=Math.sin(p.heading),c=Math.cos(p.heading);
    if(dx*s+dz*c>12&&dx*c-dz*s>14)return d;
  }
  return null;
}

export function liftApproach(p){
  if(p.activeMission||p.practiceGate||p.inPowderZone||p.finished)return null;
  for(const d of p.world.liftDocks||[]){
    if(d.upper)continue;
    const guiding=p.transfer?.lane.dock===d;
    const dx=d.stationX-p.pos.x,dz=d.stationZ-p.pos.z;
    if(!guiding&&(Math.abs(dx)>104||Math.abs(dz)>104))continue;
    const fromLine=p.currentTrail?.id===d.link||p.activeTrail?.id===d.link;
    const center=Math.hypot(dx,dz);
    if(!guiding&&center>(fromLine?102:69))continue;
    const distance=Math.hypot(p.pos.x-d.gate.x,p.pos.z-d.gate.z);
    const ready=(distance<=(d.chair?40:32)||center<=32)&&p.grounded&&!p.crashTimer&&!p.netCatchTimer;
    return {dock:d,distance,ready,guiding};
  }
  return null;
}
