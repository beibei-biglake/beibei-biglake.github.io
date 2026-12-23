import {MathUtils} from '../vendor/three.module.min.js';
const {clamp,lerp,smoothstep}=MathUtils;

// Approach an inside line through the apex of a turn. The mesh still
// follows the mapped piste. Only the line a skier aims at is smoothed.
// Keeping a continuous tangent matters at corners: even a 20 degree
// change in the centreline normal can displace a wide turn by metres.
export function buildGuide(table){
  const {total,cum,tr}=table;
  const n=Math.ceil(total/2);
  const step=total/n, p=tr.points;
  const samples=[];
  for(let i=-6,j=0;i<=n+6;i++){
    const d=i*step;
    while(j<p.length-2&&cum[j+1]<d)j++;
    const u=(d-cum[j])/Math.max(.001,cum[j+1]-cum[j]);
    samples.push([0,1,2].map(k=>lerp(p[j][k],p[j+1][k],u)));
  }
  const path=[];
  for(let i=0;i<=n;i++){
    const point={x:0,z:0},s=samples[i+6];
    for(let k=-5;k<=5;k++){
      const w=(6-Math.abs(k))/36;
      const a=samples[i+k+6];
      point.x+=a[0]*w;
      point.z+=a[2]*w;
    }
    const a=samples[i], b=samples[i+12];
    point.grade=clamp((a[1]-b[1])/(12*step),-.21,.55);
    const cross=(s[0]-a[0])*(b[2]-s[2])-(s[2]-a[2])*(b[0]-s[0]);
    point.bend=Math.abs(cross)/(6*step)**3;
    path.push(point);
  }
  for(let i=0;i<=n;i++){
    const a=path[Math.max(0,i-2)], b=path[Math.min(n,i+2)];
    const norm=1/Math.max(.001,Math.hypot(b.x-a.x,b.z-a.z));
    path[i].dx=(b.x-a.x)*norm;
    path[i].dz=(b.z-a.z)*norm;
  }
  table.path=path;
  table.step=step;
  table.margin=Math.max(2,(tr.halfWidth||18)-4.1);
}

function sample(table,d,result){
  const loc=clamp(d/table.step,0,table.path.length-1);
  const i=Math.min(Math.floor(loc),table.path.length-2);
  const u=loc-i, a=table.path[i], b=table.path[i+1];
  result.x=lerp(a.x,b.x,u);
  result.z=lerp(a.z,b.z,u);
  result.dx=lerp(a.dx,b.dx,u);
  result.dz=lerp(a.dz,b.dz,u);
  result.grade=lerp(a.grade,b.grade,u);
  result.bend=lerp(a.bend,b.bend,u);
  return result;
}

export function nearestDistance(table,x,z){
  const p=table.tr.points;
  let best=Infinity, at=0;
  for(let i=1;i<p.length;i++){
    const a=p[i-1],xp=x-a[0],zp=z-a[2];
    const dx=p[i][0]-a[0],dz=p[i][2]-a[2];
    const u=clamp((xp*dx+zp*dz)/Math.max(.0001,dx*dx+dz*dz),0,1);
    const d=(xp-u*dx)**2+(zp-u*dz)**2;
    if(d>=best)continue;
    at=lerp(table.cum[i-1],table.cum[i],u);
    best=d;
  }
  return at;
}

const here={}, look={}, approach={};
function curve(a,dist){
  const t=dist*a.swayFreq+a.swayPhase;
  const radius=a.swayAmp*(.895+.105*Math.sin(.414*t+a.look.phase));
  return a.laneBias+radius*Math.sin(t+.225*Math.sin(.351*t+a.look.phase));
}

export function startLine(a){
  a.speed=a.cruise;
  a.rate=a.lean=a.emit=a.pitch=a.hop=a.landing=a.hopAge=a.spin=a.vy=0;
  a.airDuration=a.transitionLat=a.avoidOffset=a.lockDistance=0;
  a.grabbing=false;
  a.rotationDir=0;
  a.rest=a.backPass=a.outward=a.baySide=a.bayAt=0;
  a.skidX=a.skidZ=0;
  a.waitJump=1.06+4.9*(a.hopPhase/(2*Math.PI));
  a.lastJuncId='';
  a.contact.reset();
  const s=sample(a.table,a.dist,here);
  const lat=clamp(curve(a,a.dist),-a.table.margin,a.table.margin);
  a.wx=s.x-lat*s.dz;
  a.wz=s.z+lat*s.dx;
  const slope=(curve(a,a.dist+1)-curve(a,a.dist-1))*.5;
  a.yaw=Math.atan2(s.dx-s.dz*slope,s.dz+s.dx*slope);
  a.vx=a.speed*Math.sin(a.yaw);
  a.vz=a.speed*Math.cos(a.yaw);
  a.relocate=false;
}

// Changing routes changes the steering goal alone. Preserve position,
// heading, momentum and turn phase until the new course is acquired.
export function joinLine(a,table,entry){
  const s=sample(table,entry,here);
  const at=Math.max(0,entry+(a.wx-s.x)*s.dx+(a.wz-s.z)*s.dz);
  sample(table,at,s);
  const lat=(a.wx-s.x)*-s.dz+(a.wz-s.z)*s.dx;
  if(Math.hypot(a.wx-s.x,a.wz-s.z)>table.margin+2)return false;
  if(s.dx*Math.sin(a.yaw)+s.dz*Math.cos(a.yaw)<.325)return false;
  a.swayPhase+=(a.dist-at)*a.swayFreq;
  a.table=table;
  a.bayAt=a.baySide=0;
  a.dist=at;
  const half=table.tr.halfWidth||18;
  a.swayAmp=Math.min(Math.max(2.8,half*a.style.ampRatio),9);
  a.laneBias=clamp(a.laneBias,-half*.25,half*.25);
  a.transitionLat=lat-curve(a,at)-a.avoidOffset;
  a.lockDistance=at+Math.max(56,a.speed*4);
  return true;
}

// Evaluate closest approach in the local frame of the trail. A high
// closing speed calls for an earlier pass. A skier travelling alongside
// should stay on the same side as long as the gap is small.
function yieldTo(a,dx,dz,vx,vz,rival=-1) {
  const isPlayer=rival===-1;
  const along=dx*here.dx+dz*here.dz;
  const side=dz*here.dx-dx*here.dz;
  if(along<(isPlayer?-23:-11) || Math.abs(side)>19)return 0;
  const closing=-(vx*here.dx+vz*here.dz);
  const seconds=clamp(-(vx*dx+vz*dz)/Math.max(.01,vx*vx+vz*vz),0,isPlayer?1.53:1.32);
  const miss2=(dx+vx*seconds)**2+(dz+vz*seconds)**2;
  // A short controlled skid can open the last metre when a faster
  // rider changes edge during a pass. Correct perpendicular to the
  // relative velocity. Never move or slow down the human player.
  // A slow catch-up needs more lead time than overtaking at race speed.
  // At 24 Hz, two skiers can each cover a boot length in a single tick.
  const target=isPlayer?1.93:1.81;
  const horizon=isPlayer?.68:.97;
  if(seconds>0&&seconds<horizon&&miss2<target*target&&!a.airDuration){
    const length=Math.max(1,Math.hypot(vx,vz));
    const normalX=-vz/length,normalZ=vx/length;
    const miss=dx*normalX+dz*normalZ;
    const scale=(isPlayer?1:.79)*(1-smoothstep(seconds,isPlayer?.42:.58,horizon));
    const drift=scale*clamp((target-Math.abs(miss))/(seconds+.042),0,isPlayer?4.83:3.2);
    const sign=miss<0?1:-1;
    a.correctX+=sign*normalX*drift;
    a.correctZ+=sign*normalZ*drift;
  }
  if(isPlayer&&closing< -1.4&&along<.7&&miss2<4.8**2){
    if(a.backPass<=0){
      const course=side+seconds*( (vz+a.vz)*here.dx - (vx+a.vx)*here.dz );
      a.outward=Math.abs(course)<.035 ? (a.id%2===1?1:-1) : Math.sign(course);
    }
    a.backPass=.51;
  }
  if(miss2<4.1**2){
    const strength=1-smoothstep(miss2,1.8**2,4.1**2);
    // When two turns converge side by side, cancelling a lane change
    // early works better than steering hard when shoulders already touch.
    const sign=Math.abs(side)<.09?(a.id>rival?1:-1):Math.sign(side);
    const priority=isPlayer||along>1.5||(along>=-1.5&&a.id>rival);
    if(priority)a.giveWay=Math.max(a.giveWay,strength*(isPlayer?1.56:1.23));
    if(strength>a.caution){
      a.caution=strength;
      a.passSide=sign;
    }
  }
  if(along< -3.8||Math.abs(side)>10)return 0;
  const t=clamp(along/Math.max(1.2,closing),0,isPlayer?1.43:1.16);
  const distance=Math.abs(along-t*closing);
  const priority=isPlayer?1:.84;
  if(distance>9*priority)return 0;
  const lateral=side+clamp((vz*here.dx-vx*here.dz)*t,-6,6);
  const gap=Math.min(Math.abs(side),Math.abs(lateral));
  if(gap>=5.6*priority)return 0;
  const danger=(1-smoothstep(distance,1,9*priority))*(1-smoothstep(gap,1.2,5.6*priority));
  const sign=Math.abs(side)<.06?(a.id%2?1:-1):Math.sign(side);
  if(along>0&&closing>0&&Math.abs(side)<2.9){
    a.giveWay=Math.max(a.giveWay,danger*smoothstep(closing,0,8));
  }
  return -sign*danger*(isPlayer?5.8:3.75);
}

function guidePass(a,agents,phys,dt){
  a.correctX=a.correctZ=0;
  a.backPass=Math.max(0,a.backPass-dt);
  a.giveWay=a.caution=a.passSide=0;
  let shift=0;
  if(phys){
    const dx=phys.pos.x-a.wx,dz=phys.pos.z-a.wz;
    if(Math.abs(dx)<38&&Math.abs(dz)<38){
      shift=yieldTo(a,dx,dz,(phys.vel?.x||0)-a.vx,(phys.vel?.z||0)-a.vz);
    }
  }
  for(const other of agents){
    if(other===a||other.relocate)continue;
    const x=other.wx-a.wx,z=other.wz-a.wz;
    if(Math.abs(x)>22||Math.abs(z)>22)continue;
    shift+=yieldTo(a,x,z,other.vx-a.vx,other.vz-a.vz,other.id);
  }
  if(a.backPass>0){
    a.giveWay=0;
    a.caution=smoothstep(a.backPass,0,.41);
    a.passSide=a.outward;
    shift=-a.passSide*6.2;
  }
  const respond=1-Math.exp(-dt*16);
  a.skidX+=(clamp(a.correctX,-5,5)-a.skidX)*respond;
  a.skidZ+=(clamp(a.correctZ,-5,5)-a.skidZ)*respond;
  const target=clamp(shift,-6.2,6.2);
  a.avoidOffset+=(target-a.avoidOffset)*(1-Math.exp(-dt*(Math.abs(target)>.4?4.7:2.24)));
}

export function advanceSkier(a,agents,phys,dt) {
  const table=a.table, speed=a.speed;
  const s=sample(table,a.dist,here);
  const dx=a.wx-s.x, dz=a.wz-s.z;
  // Project onto the current section only. A sharp bend can have
  // several points on the same piste next to one another in the valley.
  const along=dx*s.dx+dz*s.dz;
  const side=dz*s.dx-dx*s.dz;
  // On a hairpin the projection can run backwards as its normal
  // rotates past us. Carry the aim through the apex in route order.
  a.dist=clamp(a.dist+clamp(along,speed*dt*.46,speed*dt*2.14),0,table.total);
  a.transitionLat*=Math.exp(-dt*1.51);
  guidePass(a,agents,phys,dt);
  const reach=clamp(1.95+speed*.474,5.9,11.4);
  const q=sample(table,a.dist+reach,look);
  const future=sample(table,a.dist+reach*2.2,approach);
  const pin=1-smoothstep(s.dx*future.dx+s.dz*future.dz,-.27,.68);
  const tight=Math.max(s.bend*.75,q.bend,future.bend*.815);
  const straight=1-smoothstep(tight,.014,.061);
  const width=table.margin*lerp(.61,1,straight);
  // Pick a free spot on the nearer shoulder. Keep space between
  // stationary riders, including those already slowing ahead.
  if(!a.baySide&&a.dist>table.total-101){
    a.baySide=Math.abs(side)>1.2?Math.sign(side):(a.id%2?1:-1);
    for(let k=0;k<9;k++){
      a.bayAt=table.total-(18+((a.id*7+k)%9)*3.9);
      if(agents.every(b=>b===a||b.table!==table||b.baySide!==a.baySide||Math.abs(b.bayAt-a.bayAt)>3.45))break;
    }
  }
  const finish=a.bayAt||table.total-18;
  const left=finish-a.dist;
  const pullOver=1-smoothstep(left,4,58);
  const bay=a.baySide*table.margin*(.693+.136*((a.id*17)%9)/8);
  const line=curve(a,a.dist+reach)*(.73+.27*straight)*(1-.87*pin)+a.transitionLat;
  const lane=lerp(line,bay,pullOver)+a.avoidOffset;
  const evasive=side-a.passSide*(a.backPass>0?6.14:2.63);
  const safer=a.passSide>0?Math.min(lane,evasive):Math.max(lane,evasive);
  const lat=lerp(clamp(lerp(lane,safer,a.caution),-width,width),bay,pullOver**3);
  const x=q.x-q.dz*lat-a.wx, z=q.z+q.dx*lat-a.wz;

  // Pure pursuit. Keep the speed and heading bounded independently of
  // map sample spacing and of how far away a new steering target lies.
  const gap=clamp(Math.hypot(x,z),3,reach*1.29);
  const angle=Math.atan2(x,z)-a.yaw;
  const limit=a.backPass>0?1.62:a.style.id==='beginner'?1.04:1.38;
  const inward=1+smoothstep(Math.abs(side),table.margin-2,table.margin+.6)*.53;
  const sine=Math.sin(angle);
  const steering=2*speed*(Math.cos(angle)>0?sine:Math.sign(sine))/gap;
  const targetRate=clamp(steering,-limit*inward,limit*inward);
  a.targetRate=targetRate;
  const airborne=a.airDuration>0;
  if(airborne) a.rate*=Math.exp(-dt*12);
  else a.rate+=clamp((targetRate-a.rate)*(1-Math.exp(-dt*13.8)),-dt*6.4,dt*6.4);
  const grade=clamp(.92+.403*q.grade,.8,1.121);
  const gradeSpeed=a.cruise*grade;
  const turn=1-.155*smoothstep(Math.abs(a.rate),.31,1.23);
  const bendSpeed=Math.min(lerp(24,6.6,Math.sqrt(pin)),Math.sqrt(7.3/Math.max(.001,tight)));
  const targetSpeed=Math.min(gradeSpeed*turn*(1-.31*a.giveWay),bendSpeed);
  // Finish at the edge of the run instead of vanishing ahead of a player.
  const braking=Math.min(Math.sqrt(2*3.6*Math.max(0,left)),Math.max(0,left)*1.6);
  const desired=Math.min(targetSpeed,braking);
  const gain=desired<speed?3.65:1.83;
  if(!airborne)a.speed+=clamp((desired-speed)*(1-Math.exp(-gain*dt)),-dt*5.68,dt*3.18);
  if(left<.2&&a.speed<.42)a.speed=0;
  if(a.speed<.15)a.rest+=dt;
  const yawChange=a.rate*dt;
  const heading=a.yaw+yawChange*.5;
  a.vx=Math.sin(heading)*a.speed;
  a.vz=Math.cos(heading)*a.speed;
  const grip=airborne?0:smoothstep(a.speed,0,4);
  a.wx+=(a.vx+a.skidX*grip)*dt;
  a.wz+=(a.vz+a.skidZ*grip)*dt;
  a.yaw+=yawChange;
  const bank=clamp(-Math.atan2(a.rate*a.speed*a.style.leanGain,9.81),-.54,.54);
  a.lean+=(bank-a.lean)*(1-Math.exp(-dt*9.83));
  const slip=(Math.abs(a.skidX)+Math.abs(a.skidZ))*.064;
  a.brake=Math.min(.89,Math.max(0,(a.speed-desired)*.16)+pullOver*.4+slip)*smoothstep(speed,0,3);
}

export function animateSkier(a,height,dt){
  const tuck=Math.min(.59,(a.speed/24)**2)*(1-Math.abs(a.lean)*1.6);
  a.landing*=Math.exp(-8*dt);
  a.tuck=Math.max(tuck,a.landing*.83);
  if(a.style.id!=='freestyle')return false;
  if(!a.airDuration){
    a.waitJump-=dt;
    if(a.waitJump>.49)return false;
    if(a.speed<8||a.giveWay>.4||Math.abs(a.rate)>.49||a.table.total-a.dist<76){
      a.rotationDir=0;
      a.waitJump=.68;
      return false;
    }
    // Flex to pre-load the tail. Extend through takeoff before the legs
    // retract again. Long, straight approaches permit a longer grab.
    const preload=smoothstep(.49-a.waitJump,0,.22)*smoothstep(a.waitJump,0,.218);
    a.tuck=Math.max(tuck,.796*preload);
    const q=a.hopPhase;
    const length=.55+.339*(.5+.5*Math.sin(q*1.934));
    const direction=Math.cos(q*1.736)>0?1:-1;
    // A long straight takeoff allows a full rotation. Wind the shoulders
    // before the pop. Short hops keep a small counter-rotated shifty.
    if(a.waitJump>.2||a.rotationDir==null){
      a.rotationDir=length>.839&&a.speed>10&&Math.abs(a.rate)<.39&&q<Math.PI?direction:0;
    }
    if(a.waitJump>0)return false;
    a.airDuration=length;
    a.hopAge=0;
    a.trick=direction*(.29+.473*Math.abs(Math.sin(q*1.66)));
    a.takeoff=height(a.wx,a.wz);
    a.downhill=height(a.wx+a.vx*length,a.wz+a.vz*length)-a.takeoff;
    a.hopPhase=(q+2.397)%(Math.PI*2);
  }
  a.hopAge+=dt;
  const t=a.hopAge, duration=a.airDuration, u=t/duration;
  if(u>=1){
    a.waitJump=6.83+Math.sin(2.3*a.hopPhase)*1.69+2.1*Math.cos(a.hopPhase);
    a.pitch=a.spin=a.vy=a.airDuration=a.hop=a.hopAge=0;
    a.grabbing=false;
    a.rotationDir=0;
    a.landing=1;
    a.tuck=.84;
    return true;
  }
  const lift=4.905*t*(duration-t);
  const bend=a.takeoff+a.downhill*u-height(a.wx,a.wz);
  a.hop=Math.max(lift*.57,lift+clamp(bend,-.27,.27)*smoothstep(1-u,0,.28));
  a.vy=4.905*(duration-2*t);
  a.grabbing=duration>.763 && u<.65;
  const arch=Math.sin(Math.PI*u);
  // Slow the spin as the body opens up for the landing. An entire
  // revolution is orientation-continuous with the zero on the next tick.
  a.spin=a.rotationDir?2*Math.PI*a.rotationDir*u*u*(3-2*u):a.trick*arch*arch;
  a.pitch=-(.155+.181*Math.cos(Math.PI*u))*arch;
  a.tuck=0;
  return false;
}
