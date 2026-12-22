import * as T from '../vendor/three.module.min.js';

const {lerp,clamp,smoothstep}=T.MathUtils;
const count=300,interval=1/65;
const xyz=['center','normal','forward','left'];
const values=['roll','brake','air','side','impact','lift','fall'];
const vec=new T.Vector3(),quat=new T.Quaternion(),scale=new T.Vector3();
const loc=new T.Vector3(),rot=new T.Quaternion(),matrix=new T.Matrix4();

function channels(rider){
  const ski=rider.currentBoard==='ski';
  const rig=ski?rider.skiRig:rider.snowboardRig;
  const joints=[rider.root,rider.leanGroup];
  if(rig?.ready)joints.push(...Object.values(rig.bones),...(rig.decks||[]));
  else joints.push(rider.bodyGroup,...[rider.upperGroup,rider.armL,rider.armR].filter(Boolean));
  return {joints,gear:ski?rider.poleSet:null,board:rider.currentBoard};
}

function capture(target,set,contact,runner,t){
  let k=0;
  const put=(position,rotation)=>{
    position.toArray(target,k);rotation.toArray(target,k+3);k+=7;
  };
  for(const node of set.joints)put(node.position,node.quaternion);
  if(set.gear)for(let i=0;i<2;i++){
    set.gear.mesh.getMatrixAt(i,matrix);
    matrix.decompose(vec,quat,scale);
    put(vec,quat);
    const pole=set.gear.poles[i];
    pole.tip.toArray(target,k);k+=3;
    target[k++]=pole.clearance;
    target[k++]=Number(pole.hit);
  }
  for(const key of xyz){contact[key].toArray(target,k);k+=3}
  for(const key of values)target[k++]=contact[key]||0;
  runner.vel.toArray(target,k);k+=3;
  target[k++]=runner.speed;
  target[k++]=runner.carveIntensity;
  target[k++]=runner.crashTimer;
  target[k++]=runner.inPowderZone?1:0;
  target[k++]=runner.grounded?1:0;
  target[k++]=runner.elapsedSec;
  target[k++]=t;
  return k;
}

// Interpolate rotations on the unit sphere, including the separate pair
// of instanced poles. Avoid shearing the grips by lerping matrix columns.
function interpolate(set,a,b,u,c,p,pulses){
  let k=0;
  const number=()=>{const i=k++;return lerp(a[i],b[i],u)};
  const flag=()=>Boolean((u<.5?a:b)[k++]);
  const vector=v=>{v.fromArray(a,k).lerp(vec.fromArray(b,k),u);k+=3};
  const joint=(v,q)=>{
    vector(v);
    q.fromArray(a,k).slerp(quat.fromArray(b,k),u);
    k+=4;
  };
  for(const node of set.joints)joint(node.position,node.quaternion);
  if(set.gear){
    for(let i=0;i<2;i++){
      joint(loc,rot);
      set.gear.mesh.setMatrixAt(i,matrix.compose(loc,rot,scale.setScalar(1)));
      const pole=set.gear.poles[i];
      vector(pole.tip);
      pole.clearance=number();
      pole.hit=flag()&&pulses;
    }
    set.gear.mesh.instanceMatrix.needsUpdate=true;
  }
  for(const key of xyz)vector(c[key]);
  c.normal.normalize();c.left.normalize();c.forward.normalize();
  for(const key of values)c[key]=number();
  if(!pulses)c.impact=0;
  vector(p.vel);
  p.speed=number();
  p.carveIntensity=number();
  p.crashTimer=number();
  p.inPowderZone=flag();
  p.grounded=flag();
  p.elapsedSec=number();
  p.pos.copy(c.center);
  p.boardType=set.board;
  return p;
}

const makeView=()=>({replay:true,pos:new T.Vector3(),vel:new T.Vector3()});

// Store final skinned joint transforms, NOT a second physics simulation.
// The ring is transient. Rewind and equipment changes start a new shot.
export class FinishTape {
  constructor(rider){
    this.rider=rider;
    this.view=makeView();
    this.reset();
  }

  reset(){
    this.length=this.head=this.time=0;
    this.last=-1;
    this.cursor=0;
  }

  add(runner,dt){
    if(!this.set||this.set.board!==this.rider.currentBoard){
      this.reset();
      this.set=channels(this.rider);
      this.stride=this.set.joints.length*7+(this.set.gear?24:0)+xyz.length*3+values.length+10;
      // Float64 retains sub-mm deck positions far from world origin.
      this.frames=Array.from({length:count},()=>new Float64Array(this.stride));
    }
    const p=this.rider.root.position;
    if(this.length){
      const last=this.at(this.length-1);
      if(Math.hypot(p.x-last[0],p.z-last[2])>7.5)this.reset();
    }
    this.time+=dt;
    if(!runner.finished&&this.time-this.last<interval)return;
    const frame=this.frames[this.head];
    capture(frame,this.set,this.rider.contact,runner,this.time);
    this.last=this.time;
    this.head=(this.head+1)%count;
    this.length=Math.min(count,this.length+1);
  }

  at(i){return this.frames[(this.head-this.length+i+count)%count]}
  stamp(i){return this.at(i)[this.stride-1]}

  crossing(gate){
    if(!gate)return -1;
    const {cos,sin,x,z,halfSpan}=gate;
    const stamp=this.stride-2;
    for(let i=this.length-1;i>0;i--){
      const a=this.at(i-1),b=this.at(i);
      const from=(a[0]-x)*sin+(a[2]-z)*cos;
      const to=(b[0]-x)*sin+(b[2]-z)*cos;
      if(to>0||from<=0||Math.abs((b[0]-x)*cos-(b[2]-z)*sin)>halfSpan-1.83)continue;
      return lerp(a[stamp],b[stamp],from/(from-to));
    }
    return -1;
  }

  sample(t){
    let i=clamp(this.cursor,0,this.length-2);
    while(i>0&&this.stamp(i)>t)i--;
    while(i<this.length-2&&this.stamp(i+1)<t)i++;
    const u=clamp((t-this.stamp(i))/Math.max(.00001,this.stamp(i+1)-this.stamp(i)),0,1);
    const step=i+(u>=.5?1:0);
    this.cursor=i;
    const p=interpolate(this.set,this.at(i),this.at(i+1),u,this.rider.contact,this.view,step!==this.step);
    this.step=step;
    return p;
  }
}

const mid=new T.Vector3(),p0=new T.Vector3(),p1=new T.Vector3(),dir=new T.Vector3();
const sight=new T.Vector3(),eye=new T.Vector3(),probe=new T.Vector3();

function samplePath(tape,time,out){
  let lo=0,hi=tape.length-1;
  while(hi-lo>1){
    const k=(hi+lo)>>1;
    if(tape.stamp(k)<time)lo=k;else hi=k;
  }
  const f=clamp((time-tape.stamp(lo))/Math.max(.00001,tape.stamp(hi)-tape.stamp(lo)),0,1);
  const a=tape.at(lo),b=tape.at(hi);
  return out.set(lerp(a[0],b[0],f),lerp(a[1],b[1],f),lerp(a[2],b[2],f));
}

// Look along the actual line of travel over half a second. A grab, brake
// slide or board spin must not suddenly rotate the camera through 180°.
function cameraPath(tape,time,side,front,phase,tall){
  samplePath(tape,time,mid);
  samplePath(tape,time-.285,p0);
  samplePath(tape,time+.285,p1);
  dir.subVectors(p1,p0);
  dir.y=0;
  if(dir.lengthSq()<.06){
    dir.subVectors(samplePath(tape,tape.last,p1),samplePath(tape,tape.last-2.4,p0));
    dir.y=0;
    if(dir.lengthSq()<.04)dir.set(0,0,-1);
  }
  dir.normalize();
  if(tape.view.activeTrail?.isPark){
    // Enter the first cut just outside the lead shoulder and swing across
    // the takeoff. A lower second arc catches the base graphic at the apex
    // before rising above the snow for the touchdown.
    const angle=front?lerp(1.227,-.381,phase):lerp(2.783,3.225,phase);
    const range=(front?lerp(4.732,4.015,phase):lerp(5.74,4.206,phase))*(tall?1.54:1);
    const x=side*Math.sin(angle)*range,z=Math.cos(angle)*range;
    const height=front?lerp(.672,1.146,phase)-1.923*Math.sin(phase*Math.PI):lerp(1.682,.948,phase);
    eye.set(mid.x+dir.z*x+dir.x*z,mid.y+height,mid.z-dir.x*x+dir.z*z);
    sight.copy(mid);
    sight.y+=front?lerp(.671,.813,phase):.931;
    return;
  }
  const z=front?lerp(5.428,4.259,phase):lerp(-7.35,-5.148,phase);
  const x=side*(front?lerp(3.363,.735,phase):lerp(1.347,1.968,phase));
  const dist=tall?1.194:1;
  const height=front?lerp(.942,.717,phase):lerp(2.917,1.674,phase);
  eye.set(mid.x+(dir.z*x+dir.x*z)*dist,mid.y+height,mid.z+(-dir.x*x+dir.z*z)*dist);
  const forward=front?.041:1.323*(1-phase);
  sight.set(mid.x+dir.x*forward,mid.y+(front?1.385:1.246),mid.z+dir.z*forward);
}

function closestLine(x,z,a,b,c,d){
  const dx=c-a,dz=d-b;
  const f=clamp(((x-a)*dx+(z-b)*dz)/Math.max(.0001,dx*dx+dz*dz),0,1);
  return Math.hypot(x-a-f*dx,z-b-f*dz);
}

// Pick the unobstructed shoulder once per cut. A mid-shot flip is much
// more distracting than a slightly high lens near a bank or a catch net.
function collisionCost(world){
  let penalty=0;
  const y=(world.snowHeight||world.getHeight)(eye.x,eye.z);
  penalty+=Math.max(0,y+.48-eye.y);
  const trees=world.queryNearbyTrees?.(eye.x,eye.z,10);
  if(trees)for(const tree of trees){
    const d=closestLine(tree.x,tree.z,eye.x,eye.z,sight.x,sight.z);
    if(d<1.584)penalty+=10*(1.584-d);
  }
  const nets=world.queryNearbyNets?.(eye.x,eye.z);
  if(nets)for(const n of nets){
    const d=closestLine(eye.x,eye.z,n.x1,n.z1,n.x2,n.z2);
    if(d<2)penalty+=3*(2-d);
    const a=(n.x2-n.x1)*(eye.z-n.z1)-(n.z2-n.z1)*(eye.x-n.x1);
    const b=(n.x2-n.x1)*(sight.z-n.z1)-(n.z2-n.z1)*(sight.x-n.x1);
    if(a*b<0&&d<5)penalty+=7;
  }
  return penalty;
}

function clearLens(world){
  const terrain=world.snowHeight||world.getHeight;
  for(let i=1;i<=6;i++){
    const f=i/6;
    probe.lerpVectors(sight,eye,f);
    const floor=terrain(probe.x,probe.z)+.529;
    if(probe.y<floor)eye.y+=(floor-probe.y)/f;
  }
}

function pace(u){return 1-(1-u)**1.538}
// If the timing gantry is behind the line, bring its clock over the
// athlete's shoulder. Take the angular extent of the frame and of the
// nearest ski tip into account before moving the lens, not just the torso.
function finishComposition(world,tape,fov,phase,tall){
  const gate=world.finishGate;
  if(!gate||phase<=.41)return fov;
  const last=tape.at(tape.length-1),x=last[0]-gate.x,z=last[2]-gate.z;
  const d=Math.hypot(x,z);
  if(d<4||d>33||x*gate.sin+z*gate.cos>=0||Math.abs(x*gate.cos-z*gate.sin)>24)return fov;
  const w=smoothstep(phase,.41,.995);
  const r=Math.hypot(mid.x-eye.x,mid.z-eye.z);
  const a=(x*.998+z*.066)/d,b=(z*.998-x*.066)/d;
  const toward=((eye.x-mid.x)*a+(eye.z-mid.z)*b)/r;
  if(toward<.04)return fov;
  eye.x=lerp(eye.x,mid.x+a*r,w);
  eye.z=lerp(eye.z,mid.z+b*r,w);
  const top=Math.atan2(gate.y+12.03-eye.y,Math.hypot(eye.x-gate.x,eye.z-gate.z)-1.57);
  const base=Math.atan2(mid.y-eye.y-.121,Math.max(1.15,r-.947));
  const pitch=(top+base)*.5;
  sight.y=lerp(sight.y,mid.y+clamp(eye.y-mid.y+r*Math.tan(pitch),1.1,1.85),w);
  const fit=T.MathUtils.radToDeg(top-base)/(tall?.639:.789);
  return lerp(fov,clamp(fit,53,tall?73:67),w);
}

export class FinishReplay {
  constructor({world,rider,camera,spray,npc,ghost,tape}){
    Object.assign(this,{world,rider,camera,spray,npc,ghost,tape});
    this.active=false;
    this.sides=[1,1];
    this.saved=[];
    this.playing=false;
    this.runningTime=0;
  }

  begin(runner){
    if(this.active)this.close();
    const tape=this.tape;
    if(tape.length<4||tape.last-tape.stamp(0)<.3)return false;
    this.duration=Math.min(3.76,tape.last-tape.stamp(0));
    this.length=this.duration*1.714;
    this.active=true;
    tape.view.activeTrail=runner.activeTrail;
    tape.view.split=tape.crossing(this.world.finishGate);
    this.saved=[this.ghost.pbMesh,this.ghost.challengerMesh,this.npc.group].map(o=>{
      const visible=o.visible;
      o.visible=false;
      return {o,visible};
    });
    this.fit();
    return true;
  }

  fit(){
    const tape=this.tape;
    // For a short clip retain a single front shot.
    this.cut=this.duration>1.65?.376:0;
    for(let shot=0;shot<=1;shot++){
      let best=Infinity;
      for(const sign of [-1,1]){
        let cost=0;
        for(let i=0;i<=18;i++){
          const phase=i/18;
          const f=shot?lerp(this.cut,1,phase):phase*this.cut;
          cameraPath(tape,tape.last-this.duration*(1-pace(f)),sign,shot,phase,this.camera.aspect<.95);
          cost+=collisionCost(this.world);
        }
        if(cost<best){best=cost;this.sides[shot]=sign}
      }
    }
  }

  play(skip=false){
    if(!this.active)return;
    this.seek(skip?1:0,1);
  }

  seek(fraction,density){
    if(!this.active||!Number.isFinite(fraction))return;
    this.runningTime=clamp(fraction,0,1)*this.length;
    const tape=this.tape;
    tape.cursor=0;tape.step=-1;
    this.spray.clear();
    // Restore the powder plume from the preceding half-second of contact.
    // No particles or pole hits from the previous position survive a seek.
    const target=tape.last-this.duration*(1-pace(this.runningTime/this.length));
    const start=Math.max(tape.stamp(0),target-.569);
    const steps=Math.ceil((target-start)*42);
    for(let j=1;j<=steps;j++){
      const p=tape.sample(lerp(start,target,j/steps));
      this.spray.update((target-start)/steps,p,density);
    }
    this.frame(0,density);
  }

  frame(dt,density){
    if(!this.active)return null;
    const old=this.runningTime/this.length;
    this.runningTime=Math.min(this.length,this.runningTime+dt);
    this.progress=this.runningTime/this.length;
    const front=this.progress>=this.cut;
    const span=front?1-this.cut:this.cut;
    const phase=smoothstep(this.progress-(front?this.cut:0),0,span);
    const at=this.tape.last-this.duration*(1-pace(this.progress));
    const period=this.duration*(pace(this.progress)-pace(old));
    const replay=this.tape.sample(at);
    replay.finished=this.progress===1;
    replay.deltaTime=period;
    if(period>0)this.spray.update(period,replay,density);
    cameraPath(this.tape,at,this.sides[+front],front,phase,this.camera.aspect<.95);
    const lens=this.tape.view.activeTrail?.isPark?(this.camera.aspect<.95?50:front?42:45):front?finishComposition(this.world,this.tape,lerp(45,58,phase),phase,this.camera.aspect<.95):lerp(50,48,phase);
    clearLens(this.world);
    this.camera.position.copy(eye);
    this.camera.lookAt(sight);
    this.camera.fov=lens;
    this.camera.updateProjectionMatrix();
    this.playing=this.progress<1;
    return replay;
  }

  close(){
    if(!this.active)return;
    this.active=false;
    this.playing=false;
    this.tape.sample(this.tape.last);
    for(const {o,visible} of this.saved)o.visible=visible;
    this.saved.length=0;
    this.spray.clear();
    this.camera.zoom=1;
    this.camera.clearViewOffset();
  }
}
