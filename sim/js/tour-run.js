import * as T from '../vendor/three.module.min.js';
import {parkLine} from './park-race.js';
import {SkiPhysics} from './physics.js';

// An independent skier, driven by the same keys and collisions as a run.
// Precompute a few seconds of motion for a steady operator at slow speed.
// A preview cannot finish a mission, set a PB or collect a passport stamp.
const rate=120;
const {lerp,clamp,smoothstep}=T.MathUtils;
const numbers=['heading','speed','tuckAmount','brakeAmount','leanAngle','airTime','airSpinAngle','carveIntensity','elapsedSec','boxSlide'];
const flags=['grounded','isGrabbing','inPowderZone','finished'];
function capture(p){
  const s={pos:p.pos.clone(),vel:p.vel.clone()};
  for(const k of numbers)s[k]=p[k];
  for(const k of flags)s[k]=p[k];
  return s;
}

function steer(p,yaw,t,kind,sign){
  if(kind==='air'){
    if(t<1.217)return {up:true};
    if(t<1.237)return {jump:true};
    if(!p.grounded)return {grab:p.airTime>.064};
    if(t<3.263)return {};
  }
  const turn=t-(kind==='air'?3.263:0);
  const i=Math.floor(turn/1.347);
  const angle=yaw+(i%2?-sign:sign)*.537;
  const delta=angle-p.heading;
  const tucked=turn>.429&&turn<1.232;
  return {left:delta>.023,right:delta<-.023,up:tucked};
}

export function tourRun(world,spec,board){
  const {route,index,kind='carve',sign=1,speed=15.8,span=5.36}=spec;
  if(kind==='park'){
    const frames=[];
    const p=parkLine(world,board,r=>frames.push(capture(r)));
    const path=frames.slice(-Math.ceil((span+.32)*60)-1);
    const yaw=world.manifest.parkZone.yaw;
    return takeFromPath(p,path,60,yaw,0,Math.min(...path.map(f=>f.speed)),span);
  }
  const p=new SkiPhysics(world);
  p.setBoardType(board);
  p.resetToTrail(route);
  const pts=p.activeTrail.points;
  const [x,,z]=pts[index],[endX,,endZ]=pts[index+7];
  const yaw=Math.atan2(endX-x,endZ-z)+(spec.correction||0);
  p.spawnAt(x,z,yaw-(kind==='air'?0:sign*.514),speed);
  const path=[capture(p)];
  let impacts=0,minSpeed=speed;
  for(let j=0;j<Math.ceil((span+.6)*rate);j++){
    p.step(1/rate,steer(p,yaw,j/rate,kind,sign));
    if(p.crashTimer>0||p.netCatchTimer>0||p.collisionEvent)impacts++;
    minSpeed=Math.min(minSpeed,p.speed);
    path.push(capture(p));
  }
  return takeFromPath(p,path,rate,yaw,impacts,minSpeed,span);
}

function takeFromPath(p,path,rate,yaw,impacts,minSpeed,span){
  function sample(seconds){
    const loc=clamp(seconds*rate,0,path.length-1);
    const j=Math.min(Math.floor(loc),path.length-2);
    const a=path[j],b=path[j+1],u=loc-j;
    p.pos.lerpVectors(a.pos,b.pos,u);
    p.vel.lerpVectors(a.vel,b.vel,u);
    for(const k of numbers)p[k]=lerp(a[k],b[k],u);
    for(const k of flags)p[k]=(u<.5?a:b)[k];
    return p;
  }
  return {sample,yaw,impacts,minSpeed,span,path};
}

const mark=new T.Vector3();
export function followTake(camera,world,take,spec,runner,contact,u){
  const move=smoothstep(u,-.16,1.14);
  const {arc=[-.8,1.164],radius=[3.686,5.74],height=[.581,1.149],lens=[37,43]}=spec;
  const angle=take.yaw+lerp(arc[0],arc[1],move);
  const tall=1-smoothstep(camera.aspect,.49,1.14);
  // Wide extensions (poles, a hand on the outside of the turn) need extra
  // room at the near end of a portrait shot. Keep the landscape edit intact.
  const near=1-smoothstep(lerp(radius[0],radius[1],move),3.96,5.78);
  const margin=(runner.boardType==='ski' ? .318 : .255)+near*(runner.boardType==='ski' ? .382 : .229);
  const range=lerp(radius[0],radius[1],move)*(1+margin*tall);
  const pos=runner.pos;
  const x=pos.x+range*Math.sin(angle),z=pos.z+range*Math.cos(angle);
  const ground=world.snowHeight(x,z);
  const base=contact.center.y;
  const rise=lerp(height[0],height[1],move);
  camera.position.set(x,Math.max(ground+.348,base+rise+contact.air*.391),z);
  mark.copy(pos);
  mark.y=base+(spec.aim??.83)+contact.air*.93;
  camera.lookAt(mark);
  const fov=lerp(lens[0],lens[1],move)+tall*9;
  const width=Math.max(1,.46/camera.aspect);
  camera.fov=2*T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(fov*.5))*width));
  camera.near=.136;
  camera.updateProjectionMatrix();
  return mark;
}
