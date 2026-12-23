import { terrainHeight } from './snow-contact.js';
import * as T from '../vendor/three.module.min.js';

export const wheelRadius=3.55;
export const cabinPivot=4.07; // floor to rope axis, metres
export const sheaveRadius=.207;
const sheaveHeight=15.65;
export const dockFloor=.142;
const terminalRun=36;
const terminalSpeed=1.37;

export function swayFactor(route,speed){
  return route.towers[0].dock?T.MathUtils.smoothstep(speed,1.46,2.55):1;
}
const major=/^(G|大G|K|H|J|M|E|D|C|A索|B)$/;
const clamp=T.MathUtils.clamp;

// Use the measured line vertices and insert intermediate supports where
// the spacing or a convex ridge would put the sagging cable too near snow.
export function liftSupports(points,height){
  const out=[];
  const tower=(x,z)=>new T.Vector3(x,height(x,z),z);
  const append=(a,b,level)=>{
    const d=Math.hypot(a.x-b.x,a.z-b.z);
    if(d<7)return;
    let u=.5;
    if(d<=172){
      let low=8.9;
      u=0;
      const sx=(b.z-a.z)/d*wheelRadius,sz=(a.x-b.x)/d*wheelRadius;
      const steps=Math.max(4,Math.ceil(d/4));
      for(let i=1;i<steps;i++){
        const t=i/steps;
        const x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t;
        const ground=Math.max(height(x+sx,z+sz),height(x-sx,z-sz));
        const cable=a.y+(b.y-a.y)*t+sheaveHeight-sag(d)*4*t*(1-t);
        if(cable-ground<low){low=cable-ground;u=clamp(t,.22,.78)}
      }
    }
    if(u && d>40 && level<8){
      const p=tower(a.x+(b.x-a.x)*u,a.z+(b.z-a.z)*u);
      append(a,p,level+1);
      append(p,b,level+1);
    }else out.push(b);
  };
  const [x,,z]=points[0];
  out.push(tower(x,z));
  for(let i=1;i<points.length;i++)append(out.at(-1),tower(points[i][0],points[i][2]),0);
  return out.map((p,i)=>{
    const a=out[Math.max(0,i-1)],b=out[Math.min(out.length-1,i+1)];
    const yaw=Math.atan2(b.x-a.x,b.z-a.z);
    return {x:p.x,y:p.y,z:p.z,yaw,sin:Math.sin(yaw),cos:Math.cos(yaw)};
  });
}

const sag=d=>Math.min(3.95,.000125*d*d);
function grip(p,side){
  return new T.Vector3(p.x+side*wheelRadius*p.cos,p.anchor,p.z-side*wheelRadius*p.sin);
}

function span(path,a,b,side){
  const p=grip(a,side),q=grip(b,side);
  const d=Math.hypot(q.x-p.x,q.z-p.z),drop=sag(d);
  const terminal=a.dock?a:b.dock?b:null;
  const count=Math.max(6,Math.ceil(d/(terminal?1.25:11)));
  for(let j=1;j<=count;j++){
    const u=j/count;
    const v=new T.Vector3().lerpVectors(p,q,u);
    v.y-=4*drop*u*(1-u);
    if(terminal){
      // Level guide at the wheel, then a smooth compression transition
      // that rejoins the surveyed span below its first line support.
      const f=terminal===a?u:1-u;
      const mix=T.MathUtils.smoothstep(f*d,2.6,Math.min(terminalRun,d));
      v.y+=(terminal.haul-terminal.anchor)*(1-f);
      v.y=T.MathUtils.lerp(terminal.anchor,v.y,mix);
    }
    path.push({point:v});
  }
}

function turn(path,tower,side){
  for(let j=1;j<=24;j++){
    const a=j*Math.PI/24;
    const u=side*Math.cos(a)*wheelRadius,v=-side*Math.sin(a)*wheelRadius;
    path.push({point:new T.Vector3(
      tower.x+tower.cos*u+tower.sin*v,tower.anchor,tower.z-tower.sin*u+tower.cos*v,
    ),arc:j<24?Math.sin(a):0});
  }
}

// The last park table sits below the E line. An ordinary central mast
// would land inside the approach to the lip. Preserve the measured plan
// alignment and support the head above the run from two outside footings.
function parkCrossing(p,park,lower){
  if(!park)return;
  const {yaw,start}=park,s=Math.sin(yaw),c=Math.cos(yaw);
  const x=p.x-start[0],z=p.z-start[2];
  const along=x*s+z*c,cross=x*c-z*s;
  if(along<180||along>335||Math.abs(cross)>8)return;
  const alignment=p.cos*c+p.sin*s;
  if(Math.abs(alignment)<.8)return;
  p.anchor=Math.max(p.anchor,p.y+21.65);
  p.crossing=[-1,1].map(sign=>{
    const side=-cross/alignment+sign*15.68;
    const foot=lower(p.x+side*p.cos,p.z-side*p.sin)-.29;
    return {side,foot};
  });
}

function fitClearance(towers,upper,lower,park){
  for(const p of towers){
    p.anchor=Math.max(p.y+sheaveHeight,upper(p.x,p.z)+11);
    p.foot=lower(p.x,p.z)-.46;
    if(p!==towers[0]&&p!==towers.at(-1))parkCrossing(p,park,lower);
  }
  for(let i=1;i<towers.length;i++){
    const a=towers[i-1],b=towers[i];
    const steps=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/1.59);
    let raise=0;
    for(const side of [-1,1]){
      const lo=grip(a,side),hi=grip(b,side);
      const drop=sag(Math.hypot(hi.x-lo.x,hi.z-lo.z));
      for(let j=0;j<=steps;j++){
        const t=j/steps;
        const y=lo.y+(hi.y-lo.y)*t-4*drop*t*(1-t);
        // The floor and an outward ski rack follow the cross slope
        // up to 1.85 m away from the centre of the rope. A bank in
        // that strip can be much higher than a centre sample suggests.
        const x=lo.x+(hi.x-lo.x)*t,z=lo.z+(hi.z-lo.z)*t;
        const dx=1.85*T.MathUtils.lerp(a.cos,b.cos,t);
        const dz=-1.85*T.MathUtils.lerp(a.sin,b.sin,t);
        const ground=Math.max(upper(x,z),upper(x+dx,z+dz),upper(x-dx,z-dz));
        raise=Math.max(raise,ground+10.46-y);
      }
    }
    a.anchor+=raise;
    b.anchor+=raise;
  }
  // A tower next to a sharp ridge also needs enough height to avoid
  // pitching the following span steeply down the far side.
  const adjust=(a,b)=>{a.anchor=Math.max(a.anchor,b.anchor-.79*Math.hypot(b.x-a.x,b.z-a.z))};
  for(let i=1;i<towers.length;i++)adjust(towers[i],towers[i-1]);
  for(let i=towers.length-2;i>=0;i--)adjust(towers[i],towers[i+1]);
}

export function buildLiftPath(line,height,upper=height,lower=height,park=null,docks=[]){
  const towers=liftSupports(line.points,height);
  if(towers.length<2)return null;
  fitClearance(towers,upper,lower,park);
  const first=towers[0],last=towers.at(-1);
  for(const dock of docks){
    if(dock.code!==line.name)continue;
    const p=dock.upper?last:first;
    p.haul=p.anchor;
    p.anchor=dock.stationY+cabinPivot+dockFloor;
    p.dock=dock;
  }
  const path=[{point:grip(first,-1)}];
  for(const tower of towers)tower.saddles=[];
  for(let i=1;i<towers.length;i++){
    span(path,towers[i-1],towers[i],-1);
    if(i<towers.length-1)towers[i].saddles.push(path.length-1);
  }
  const endUphill=path.length-1;
  turn(path,last,-1);
  const top=path.length-1;
  for(let i=towers.length-2;i>=0;i--){
    span(path,towers[i+1],towers[i],1);
    if(i>0)towers[i].saddles.push(path.length-1);
  }
  const endDownhill=path.length-1;
  turn(path,first,1);
  path.at(-1).point.copy(path[0].point);
  const cruise=line.name==='大G'||line.name==='G'?6.05:5.19;
  let total=0;
  for(let i=0;i<path.length;i++){
    const n=path[i],prev=path[i===0?path.length-2:i-1],next=path[i+1]||path[1];
    n.distance=(i?prev.distance+n.point.distanceTo(prev.point):0);
    n.direction=new T.Vector3().subVectors(next.point,prev.point).normalize();
    if(i===endUphill||i===top)n.direction.set(last.sin,0,last.cos).multiplyScalar(i===top?-1:1);
    if(!i||i===endDownhill||i===path.length-1)n.direction.set(first.sin,0,first.cos).multiplyScalar(i===endDownhill?-1:1);
  }
  for(let i=0;i<path.length;i++){
    const n=path[i];
    const fromWheel=i<=endUphill ? Math.min(n.distance,path[endUphill].distance-n.distance):
      i>=top && i<=endDownhill ? Math.min(n.distance-path[top].distance,path[endDownhill].distance-n.distance):0;
    n.speed=terminalSpeed+(cruise-terminalSpeed)*T.MathUtils.smoothstep(fromWheel,1.7,48);
    if(i>0){
      const prev=path[i-1];
      total+=2*(n.distance-prev.distance)/(n.speed+prev.speed);
    }
    n.seconds=total;
  }
  const interval=first.dock?.interval||32;
  return {
    name:line.name,chair:!!first.dock?.chair,towers,path,seconds:total,cruise,
    distance:path.at(-1).distance,endUphill,startDownhill:top,endDownhill,
    // Keep a carrier in sight from the queue even during a short stop.
    cars:major.test(line.name)?Math.max(5,Math.round(total/interval)):0,
  };
}

export function liftRoutes(world){
  const routes=[];
  const bound=(x,z,fn,initial)=>{
    let h=initial;
    for(const step of [8,16,1024/48,32])h=fn(h,terrainHeight(world,x,z,step));
    return h;
  };
  const upper=(x,z)=>bound(x,z,Math.max,Math.max(world.getHeight(x,z),world.snowHeight(x,z)));
  const lower=(x,z)=>bound(x,z,Math.min,world.getHeight(x,z));
  for(const lift of world.lifts){
    const a=lift.points[0],b=lift.points.at(-1);
    if(!a||!b||Math.hypot(a[0]-b[0],a[2]-b[2])<120)continue;
    const route=buildLiftPath(lift,world.getHeight,upper,lower,world.manifest.parkZone,world.liftDocks);
    if(route)routes.push(route);
  }
  return routes;
}

// Each segment has a constant acceleration. Integrating it makes both the
// position and speed continuous at a change in grade or terminal slowdown.
export function rideLift(route,seconds,position,direction,car=null){
  const time=T.MathUtils.euclideanModulo(seconds,route.seconds);
  const path=route.path;
  let low=0,high=path.length-1;
  while(low+1<high){
    const m=(low+high)>>1;
    if(time<path[m].seconds)high=m;
    else low=m;
  }
  const a=path[low],b=path[high];
  const elapsed=time-a.seconds,duration=b.seconds-a.seconds;
  const v=a.speed+(b.speed-a.speed)*elapsed/duration;
  if(car){
    car.speed=v;
    car.accel=(b.speed-a.speed)/duration;
    car.time=time;
    car.segment=low;
  }
  const f=clamp(.5*(a.speed+v)*elapsed/(b.distance-a.distance),0,1);
  position.lerpVectors(a.point,b.point,f);
  direction.lerpVectors(a.direction,b.direction,f).normalize();
  return T.MathUtils.lerp(a.arc||0,b.arc||0,f);
}

// Arc-length sample a short train of rollers on each side of a support.
// The longitudinal separation stays constant even on a steep span.
export function supportFrame(route,node,offset=0){
  const path=route.path;
  const at=path[node].distance+offset;
  let k=node;
  while(k>0&&path[k].distance>at)k--;
  while(k<path.length-2&&path[k+1].distance<at)k++;
  const a=path[k],b=path[k+1];
  const f=(at-a.distance)/(b.distance-a.distance);
  const t=b.point.clone().sub(a.point).normalize();
  if(offset===0)t.copy(path[node].direction);
  const x=new T.Vector3(t.z,0,-t.x).normalize();
  const y=new T.Vector3().crossVectors(t,x).normalize();
  return new T.Matrix4().makeBasis(x,y,t).setPosition(a.point.clone().lerp(b.point,f));
}
