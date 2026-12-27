import * as T from '../vendor/three.module.min.js';

const {clamp,smoothstep,lerp,degToRad,radToDeg}=T.MathUtils;
const view=(id,label,distance,extend,height,rise,fovBase,fovAdd,offset)=>({
  id,label,distance,extend,height,rise,fovBase,fovAdd,offset,
});
const presets=[
  view('close','近景',4.48,.78,1.96,.36,52,9,.354),
  view('carve','贴刃',3.04,.70,1.16,.22,46,8,.232),
  view('standard','标准',7.35,1.87,3.34,.92,56,7.5,.384),
  view('wide','远景',9.4,2.25,4.25,.9,60,8,.4),
];
const overhead=view('overhead','俯视',26,0,42,0,52,0,.386);
const v=()=>new T.Vector3();
const damp=(x,target,rate,dt)=>lerp(x,target,-Math.expm1(-rate*dt));

function closestLine(x,z,a,b,c,d){
  const dx=c-a,dz=d-b;
  const f=clamp(((x-a)*dx+(z-b)*dz)/Math.max(.0001,dx*dx+dz*dz),0,1);
  return Math.hypot(x-a-f*dx,z-b-f*dz);
}

// Guide the jib around the *inside* of the nearby fence. Slide along it
// in preference to zooming the lens or teleporting through the mesh.
function clearFence(world,eye,p,radius){
  if(!world?.queryNearbyNets)return;
  for(const s of world.queryNearbyNets(p.x,p.z)){
    const dx=s.x2-s.x1,dz=s.z2-s.z1;
    const len=dx*dx+dz*dz;
    if(len<1e-4)continue;
    const amount=((eye.x-s.x1)*dx+(eye.z-s.z1)*dz)/len;
    if(amount<-.15||amount>1.15)continue;
    const dist=(p.x-s.x1)*s.nx+(p.z-s.z1)*s.nz;
    if(dist<=0||dist>radius+1.5)continue;
    const margin=(eye.x-s.x1)*s.nx+(eye.z-s.z1)*s.nz;
    if(margin>=.78)continue;
    const lift=.78-margin;
    eye.x+=s.nx*lift;
    eye.z+=s.nz*lift;
    const range=Math.hypot(eye.x-p.x,eye.z-p.z);
    if(range<radius*.92){
      const side=(eye.x-p.x)*dx+(eye.z-p.z)*dz;
      const slide=(side<0?-1:1)*Math.sqrt((radius*.92)**2-range**2)/Math.sqrt(len);
      eye.x+=dx*slide;
      eye.z+=dz*slide;
    }
  }
}

// Trees are physical obstacles for the rider, but they also need a small
// camera clearance. Only trunks that sit on the eye-to-rider sightline move
// the lens, so normal forest passes keep their natural parallax.
function clearTrees(world,eye,p,radius,seen=new Set()){
  if(!world?.queryNearbyTrees)return;
  seen.clear();
  const process=(trees)=>{
    for(const tree of trees){
      // queryNearbyTrees returns pooled hit objects. Use object identity for
      // the second sightline sample so no coordinate key strings are built.
      if(seen.has(tree))continue;
      seen.add(tree);
      const scale=tree.scale||1;
      const threshold=1.02+scale*.22;
      const distance=closestLine(tree.x,tree.z,eye.x,eye.z,p.x,p.z);
      if(distance>=threshold)continue;
      let dx=eye.x-tree.x,dz=eye.z-tree.z;
      let len=Math.hypot(dx,dz);
      if(len<.08){
        dx=eye.x-p.x; dz=eye.z-p.z; len=Math.hypot(dx,dz)||1;
      }
      const push=(threshold-distance)*.78;
      eye.x+=dx/len*push;
      eye.z+=dz/len*push;
      eye.y+=Math.min(.42,push*.28);
    }
  };
  process(world.queryNearbyTrees(eye.x,eye.z,Math.min(10,radius+3)));
  process(world.queryNearbyTrees(p.x,p.z,4.5));
}

export class DualCameraRig{
  constructor(camera){
    this.camera=camera;
    this.mode='chase';
    this.presetIdx=presets.findIndex(lens=>lens.id==='standard');
    this.initialized=false;
    this.curPos=v();
    this.curLook=v();
    this.desiredPos=v();
    this.lastRider=v();
    this.padView=v();
    this.time=this.shakeTimer=this.shakeIntensity=0;
    this.shakeDuration=.18;
    this.treeClearTimer=0;
    this.treeSeen=new Set();
  }
  triggerShake(intensity=.7,duration=.18){
    this.shakeIntensity=Math.max(this.shakeIntensity,intensity);
    this.shakeDuration=Math.max(.1,duration);
    this.shakeTimer=Math.max(this.shakeTimer,duration);
  }
  toggleMode(){
    this.mode=this.mode==='chase'?'overhead':'chase';
    return this.mode;
  }
  cyclePreset(){
    this.presetIdx=(this.presetIdx+1)%presets.length;
    return this.getPreset();
  }
  setPreset(id){
    const idx=presets.findIndex(p=>p.id===id);
    if(idx>=0)this.presetIdx=idx;
    return this.getPreset();
  }
  getPreset(){return presets[this.presetIdx]}

  // Swoop and play must share the same pose *and* lens, including on
  // portrait phones. Compute the landing frame without affecting the map.
  destination(p){
    const target=new T.PerspectiveCamera(55,this.camera.aspect,.4,26000);
    const rig=new DualCameraRig(target);
    rig.mode=this.mode;
    rig.presetIdx=this.presetIdx;
    rig.snap(p);
    return {eye:target.position,look:rig.curLook,fov:target.fov};
  }
  snap(p,world=p.world){
    this.initialized=false;
    this.time=this.curRoll=this.landing=this.shakeTimer=this.shakeIntensity=0;
    this.lastVy=0;
    this.treeClearTimer=0;
    this.onSnow=p.grounded;
    this.lastRider.copy(p.pos);
    this.update(0,p,world);
  }

  update(dt,p,world){
    const lens=this.mode==='chase'?this.getPreset():overhead;
    const low=lens.id==='carve',close=lens.id==='close',behind=low||close;
    const ski=p.boardType==='ski',fresh=!this.initialized;
    const {camera,desiredPos:eye,curPos:at,curLook:aim}=this;
    const {pos,leanAngle:lean,vel}=p;
    const sample=world?.snowHeight||world?.getHeight;
    const velocity=clamp(p.speed/24,0,1);
    const slow=1-smoothstep(p.speed,5.5,17);
    const tall=1-smoothstep(camera.aspect,.47,1.04);
    const ground=sample?sample(pos.x,pos.z):pos.y;
    const base=world?.supportHeight||world?.getHeight||sample;
    const air=p.grounded||!base?0:Math.max(0,pos.y-base(pos.x,pos.z));
    const rise=smoothstep(air,0,1.76);
    const follow=(x,y,k)=>fresh?y:damp(x,y,k,dt);

    this.landing*=Math.exp(-9*dt);
    if(!this.onSnow&&p.grounded)this.landing=clamp(Math.abs(this.lastVy)/9,0,1);
    this.onSnow=p.grounded;
    this.lastVy=vel.y;
    this.flight=follow(this.flight,rise,air>.8?10:8);
    const fly=this.flight;

    // Independently ease the operator's yaw and the side of the lens.
    // The board spins under the torso in a grab. The camera never inherits it.
    const glide=smoothstep(p.speed,1,7)*(low?.74:.55);
    const fx=lerp(Math.sin(p.heading),vel.x/Math.max(.1,p.speed),glide);
    const fz=lerp(Math.cos(p.heading),vel.z/Math.max(.1,p.speed),glide);
    const direction=Math.atan2(fx,fz);
    if(fresh)this.yaw=direction;
    const delta=direction-this.yaw;
    this.yaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(-Math.expm1(-dt*(low?5.3:7.75)));
    let side=0;
    if(low)side=((ski?.432:-.535)+lean*.509+(ski?.44:-.458)*fly)*(1-.39*tall);
    else if(close)side=((ski?0:-.281)*(1-clamp(Math.abs(lean)*1.45,0,1))+lean*.317)*(1-.32*tall);
    else if(lens!==overhead)side=lean*(lens.id==='wide'?.056:.15);
    this.side=follow(this.side,side,low?4.85:6.5);
    const heading=this.yaw+this.side;
    const margin=low?(ski?.667:.358):close?(ski?.26:.16):.09;
    const feature=world?.terrainPark?.near(pos.x,pos.z);
    const onRamp=feature?.type==='jump'&&Math.abs(feature.u(pos.x,pos.z))<feature.width*.5+2.8;
    this.kicker=follow(this.kicker,onRamp?1:0,5.2);
    const extra=slow*(low?.696:close?.228:0)+(low?.402:0)*this.kicker;
    const targetRange=(lens.distance+lens.extend*velocity+extra)*(1+margin*tall);
    // Give a snowboard trick a little breathing room. The rider stays the
    // visual anchor, while the extra range reveals the deck, grab and landing
    // line instead of cropping the action at the bottom of the frame.
    const actionAir=p.boardType==='snowboard'
      ? clamp((p.action?.flight||0)*.92,0,1)
      : 0;
    const actionRange=actionAir*(lens.id==='close'?.34:lens.id==='carve'?.5:.68);
    const framedRange=targetRange+actionRange;
    const width=Math.max(1,.445/camera.aspect);
    this.range=follow(this.range,framedRange,5.2);
    const range=this.range;
    eye.set(pos.x-range*Math.sin(heading),0,pos.z-range*Math.cos(heading));
    // Safety netting is a camera obstacle in every chase lens. Restricting
    // this to close/carve views let the standard mobile framing drift behind
    // a foreground net and hide the rider at exactly the moment a turn needs
    // to be readable.
    if(lens!==overhead&&range<12){
      clearFence(world,eye,pos,range);
      // The tree grid returns small objects for each hit. Sample it at a
      // steady 12 Hz so the visual fix does not become a new frame-time cost.
      this.treeClearTimer-=dt;
      if(this.treeClearTimer<=0){
        clearTrees(world,eye,pos,range,this.treeSeen);
        this.treeClearTimer=.083;
      }
    }
    const floor=sample?sample(eye.x,eye.z):ground;
    const height=lens.height+lens.rise*velocity+actionAir*.14;
    // Stay near the snow at take-off and rise with a fraction of the
    // jump. Bias the line of sight upward, then return on compression.
    const bounce=low?.435:close?.729:1;
    const clearance=low?.578:close?1.111:1.345;
    // Use the unshaped base for the aerial camera path. The deck
    // still clears the actual lip when the operator crosses it later.
    const ramp=world?.terrainPark?.lift(pos.x,pos.z)||0;
    if(p.grounded||fresh)this.lip=ramp;
    const table=p.grounded?ramp:this.lip*(1-smoothstep(p.airTime||0,.05,.84));
    const over=Math.max(0,air+ramp-table);
    eye.y=Math.max(floor+clearance,ground+air+height-over*(1-bounce));
    const density=low?10:8.2;
    if(fresh)at.copy(eye);
    else{
      at.x+=pos.x-this.lastRider.x;
      at.z+=pos.z-this.lastRider.z;
      const liftDelta=ground-ramp+table-this.lastGround;
      // Share most of the vertical travel with the jumper, leaving the
      // spring to take up the rest. This keeps the pitch change continuous
      // when a fast descent spans several physics steps between draws.
      at.y+=clamp(liftDelta+(over-this.lastOver)*bounce,-1.25,1.25)*.867;
      at.lerp(eye,-Math.expm1(-density*dt));
    }
    this.lastGround=ground-ramp+table;
    this.lastOver=over;
    this.lastRider.copy(pos);
    if(sample){
      const limit=sample(at.x,at.z)+(low?.473:1.06);
      at.y=Math.max(at.y,limit);
    }

    this.time+=dt;
    camera.position.copy(at);
    if(lens!==overhead&&p.grounded){
      camera.position.y-=this.landing*(low?.159:.112);
      const micro=clamp((p.speed-9)/16,0,1)*(low?.009:.012);
      camera.position.y+=Math.sin(this.time*23)*micro;
      camera.position.x+=Math.cos(this.time*17.5)*micro*.6;
    }
    if(this.shakeTimer>0){
      this.shakeTimer=Math.max(0,this.shakeTimer-dt);
      const shake=(this.shakeTimer/this.shakeDuration)*this.shakeIntensity;
      camera.position.x+=Math.sin(this.time*68)*.16*shake;
      camera.position.y+=Math.cos(this.time*54)*.12*shake;
      if(!this.shakeTimer)this.shakeIntensity=0;
    }

    if(lens!==overhead)world?.startArea?.guide(camera.position,pos,this.padView,fresh,dt);
    else this.padView.z=0;
    if(sample&&low){
      const floor=sample(camera.position.x,camera.position.z);
      camera.position.y=Math.max(camera.position.y,floor+.457);
    }
    // A small aerial lens bloom sells the authored snowboard pop without
    // changing the chase distance or throwing the rider out of frame.
    const freestyleFov = p.boardType === 'snowboard'
      ? Math.min(1.35, (p.action?.pop || 0) * (p.action?.flight || 0) * .85)
      : 0;
    const fov=lens.fovBase+velocity*lens.fovAdd+freestyleFov+(low?5.3*tall+3.6*slow-1.85*fly:0);
    const targetFov=radToDeg(2*Math.atan(Math.tan(degToRad(fov*.5))*width));
    const next=follow(camera.fov,targetFov,6.7);
    if(fresh||Math.abs(camera.fov-next)>.0004||camera.near!==.32){
      camera.near=.32;
      camera.fov=next;
      camera.updateProjectionMatrix();
    }

    // Set the eye line from the live snow surface, then convert a screen
    // offset into a pitch angle. A convex crest can lift the lens without
    // throwing the boots off the bottom of the image.
    const tan=Math.tan(degToRad(camera.fov*.5));
    const dx=pos.x-camera.position.x,dz=pos.z-camera.position.z;
    const horizontal=Math.max(.1,Math.hypot(dx,dz));
    const chest=ground+air+.737;
    const upward=Math.atan2(chest-camera.position.y,horizontal);
    const framing=lens.offset-(behind?.113:.044)*tall-(low?.297:close?.154:.05)*fly
      -slow*(low?.051:close?.029:0)-(low?.052:0)*this.kicker;
    this.frameY=follow(this.frameY,framing,8.1);
    const targetPitch=upward+Math.atan(this.frameY*tan);
    // The first frames of a landing see a big change in vertical velocity.
    // Absorb it in pitch, within a lens-relative safe zone above the boots.
    this.pitch=follow(this.pitch,targetPitch,low?13:18);
    const pitch=this.pitch=clamp(this.pitch,targetPitch-.274*tan,targetPitch+.143*tan);
    const xBias=behind?-this.side*(low?.223:.241)*(1-.89*tall)*(1-.53*fly):0;
    const lateral=Math.atan(xBias*Math.min(camera.aspect,1.8)*tan*Math.cos(pitch));
    const aimYaw=Math.atan2(dx,dz)+lateral;
    // A small look-ahead opens the line of travel without changing the
    // camera distance. It is strongest on standard/wide lenses and fades in
    // during acceleration, so a slow carve still keeps the rider as the
    // visual anchor.
    const speedLead = clamp(p.speed / 24, 0, 1);
    const leadMax = lens.id === 'wide' ? 1.65 : lens.id === 'standard' ? 1.15 : lens.id === 'close' ? .35 : .52;
    const lead = leadMax * speedLead * (1 - .42 * fly);
    let leadX = Math.sin(this.yaw), leadZ = Math.cos(this.yaw);
    const horizontalSpeed = Math.hypot(vel.x, vel.z);
    if (horizontalSpeed > 1.5) {
      const velocityWeight = .62;
      leadX = lerp(leadX, vel.x / horizontalSpeed, velocityWeight);
      leadZ = lerp(leadZ, vel.z / horizontalSpeed, velocityWeight);
      const leadLength = Math.hypot(leadX, leadZ) || 1;
      leadX /= leadLength; leadZ /= leadLength;
    }
    aim.set(camera.position.x+Math.sin(aimYaw)*horizontal+leadX*lead,
      camera.position.y+Math.tan(pitch)*horizontal+air*lead*.08,
      camera.position.z+Math.cos(aimYaw)*horizontal+leadZ*lead);
    camera.lookAt(aim);
    this.curRoll=follow(this.curRoll,lens===overhead?0:-lean*(low?.119:.095),6.5);
    if(Math.abs(this.curRoll)>.0005)camera.rotateZ(this.curRoll);
    this.initialized=true;
  }
}
