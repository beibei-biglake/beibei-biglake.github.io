import * as T from '../vendor/three.module.min.js';

const {clamp,lerp}=T.MathUtils;
const frameKeys=['outside','inside','front'];
export const views=['外景','车内','车头'];
export const rates=[1,2,4,8];
const end=r=>r.path[r.endUphill];
function interval(route,by,value){
  const nodes=route.path;
  let a=0,b=route.endUphill;
  while(a+1<b){
    const i=(a+b)>>1;
    if(nodes[i][by]<=value)a=i;else b=i;
  }
  return a;
}

// Seek by ground covered. Linear time interpolation would overshoot at
// both terminals, where the cable's velocity changes along each segment.
export function liftTime(route,fraction){
  if(fraction<=0)return 0;
  if(fraction>=1)return end(route).seconds;
  const distance=end(route).distance*fraction;
  const i=interval(route,'distance',distance);
  const a=route.path[i],b=route.path[i+1];
  const ds=distance-a.distance;
  const speed=Math.sqrt(lerp(a.speed**2,b.speed**2,ds/(b.distance-a.distance)));
  return a.seconds+2*ds/(a.speed+speed);
}

export function liftDistance(route,time){
  if(time<=0)return 0;
  if(time>=end(route).seconds)return end(route).distance;
  const i=interval(route,'seconds',time);
  const a=route.path[i],b=route.path[i+1],t=time-a.seconds;
  const v=lerp(a.speed,b.speed,t/(b.seconds-a.seconds));
  return a.distance+.5*t*(a.speed+v);
}

export function rideFor(lifts,station){
  if(!station)return;
  const route=lifts.routes.find(r=>r.name===station.liftCode[0]);
  const cars=lifts.cars.filter(c=>c.route===route);
  // Reserve the right-hand seat, leaving a direct view of the other
  // bench, the ski rack behind the doors and descending gondolas.
  const eligible=cars.filter(c=>c.seats.length===4&&c.seats.some(s=>s.index===2));
  // A board on one foot spans the vacant places either side of the rider.
  if(route?.chair){
    const clear=eligible.find(c=>!c.seats.some(s=>s.index===1||s.index===3));
    if(clear)return clear;
  }
  return eligible[Math.floor(eligible.length/2)]||cars[0];
}

export class LiftRide {
  constructor(camera,world){
    this.camera=camera;
    this.world=world;
    this.car=null;
    this.rate=4;
    this.mode=0;
    this.margin=0;
    this.visibleMargin=0;
    this.eye=new T.Vector3();
    this.forward=new T.Vector3();
    this.focus=new T.Vector3();
    this.tilt=new T.Quaternion();
  }

  start(station,car,options={}){
    if(this.car)this.stop();
    const {position,quaternion,up,fov,near,zoom}=this.camera;
    this.previous={position:position.clone(),quaternion:quaternion.clone(),up:up.clone(),fov,near,zoom};
    this.station=station;
    this.car=car;
    this.route=car.route;
    car.ridden=true;
    if(this.route.chair)car.riderBoard=options.board;
    this.duration=end(this.route).seconds;
    this.total=end(this.route).distance;
    this.rate=rates.includes(+options.rate)?+options.rate:this.rate;
    this.paused=!!options.paused;
    this.scrub=false;
    this.camera.zoom=1;
    this.camera.up.set(0,1,0);
    this.seek(+options.progress||0);
    const mode=frameKeys.indexOf(options.view);
    this.setView(mode>=0?mode:this.mode);
    this.saddles=this.route.towers.slice(1,-1).map(t=>this.route.path[t.saddles[0]].distance);
  }

  setView(index){
    this.mode=T.MathUtils.euclideanModulo(index,views.length);
    this.car.viewer=this.mode===1?2:undefined;
    if(this.mode!==1)for(const seat of this.car.seats)seat.greetAt=null;
    this.resetAngle();
  }

  resetAngle(){
    const i=this.mode;
    const windowView=this.route.chair?0:this.camera.aspect<.86?1.163:.664;
    this.azimuth=this.desiredAngle=[-.76,windowView,0][i];
    this.pitch=this.desiredPitch=[.108,-.111,-.083][i];
    this.zoom=this.desiredZoom=1;
    this.fresh=true;
  }

  turn(dx,dy){
    if(!this.car)return;
    const i=this.mode;
    const scale=(i===0?2.8:2.31)/this.desiredZoom;
    // Stay on the outboard side of the cable for exterior tracking shots.
    // Inside the cabin the passenger can turn all the way around.
    this.desiredAngle+=scale*dx;
    if(i===0)this.desiredAngle=clamp(this.desiredAngle,-Math.PI+.14,-.14);
    if(i===2)this.desiredAngle=clamp(this.desiredAngle,-1.575,1.575);
    this.desiredPitch=clamp(this.desiredPitch+scale*dy,i===0?-.226:-1.065,i===0?.478:.892);
  }
  magnify(step){
    this.desiredZoom=clamp(this.desiredZoom*Math.exp(step),.77,1.856);
  }
  seek(fraction){
    this.time=liftTime(this.route,clamp(fraction,0,1));
    this.skip=this.fresh=true;
  }
  playPause(){
    if(this.arrived){this.seek(0);this.paused=false;}
    else this.paused=!this.paused;
  }
  get arrived(){return this.time>=this.duration;}
  get moving(){return !this.paused&&!this.scrub&&!this.arrived;}
  get distance(){return liftDistance(this.route,this.time);}
  get fraction(){return this.distance/this.total;}
  step(dt){
    if(this.moving)this.time=Math.min(this.duration,this.time+dt*this.rate);
  }

  // Resolve after the rope update so the lens follows the same pose as
  // the visible car. Preserve high precision near the glazing and reset
  // camera parameters before going back to the sandbox or downhill run.
  aim(dt){
    const {camera,car,eye,focus,forward,tilt,mode}=this;
    const alpha=this.fresh?1:1-Math.exp(-dt*16);
    this.azimuth=lerp(this.azimuth,this.desiredAngle,alpha);
    this.pitch=lerp(this.pitch,this.desiredPitch,alpha);
    this.zoom=lerp(this.zoom,this.desiredZoom,alpha);
    const horizontal=Math.atan2(car.dir.x,car.dir.z);
    const angle=this.azimuth;
    const grade=Math.asin(clamp(car.dir.y,-1,1));
    if(this.fresh)this.slope=grade;
    this.slope=lerp(this.slope,grade,1-Math.exp(-dt*2.2));
    this.visibleMargin=lerp(this.visibleMargin,this.margin,this.fresh?1:1-Math.exp(-dt*6.8));
    this.fresh=this.skip=false;
    const portrait=clamp((1.475-camera.aspect)*.896,0,1);
    let near,fov;
    if(mode===0){
      // A slight downward bias keeps both the hanger and the ski rack in
      // frame. Anchor the horizon to the valley instead of pitching it
      // with each cable joint.
      const inset=this.visibleMargin;
      const bench=this.route.chair;
      focus.set(0,bench?1.795-inset*.528:1.884-inset*.392,0).applyMatrix4(car.matrix);
      const orbit=horizontal+angle;
      // Draw in on the broadside arc, retaining the field of view at
      // the cabin plane. This keeps side and low shots clear of treetops.
      const span=8.54-.716*portrait;
      const along=Math.abs(Math.sin(angle));
      const radius=span-1.825*T.MathUtils.smoothstep(along,.687,.987);
      const r=radius-.92*T.MathUtils.smoothstep(-this.pitch,.03,.3);
      eye.set(Math.sin(orbit),Math.tan(this.pitch),Math.cos(orbit)).multiplyScalar(r).add(focus);
      const headroom=this.route.towers[0].dock&&car.speed<2.6?2.12:1.657;
      eye.y=Math.max(eye.y,this.world.snowHeight(eye.x,eye.z)+headroom);
      near=.426;
      const vertical=40+22.6*portrait+(4.98-1.82*portrait)*inset+(bench?6.1+5*portrait:0);
      fov=360/Math.PI*Math.atan(Math.tan(vertical*Math.PI/360)*span/r);
    }else{
      if(mode===1){
        if(this.route.chair)eye.set(-.327,1.455,.077);
        else eye.set(.587,1.512,-.536);
        eye.applyMatrix4(car.matrix);
        const pitch=this.pitch;
        forward.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch));
        tilt.setFromRotationMatrix(car.matrix);
        forward.applyQuaternion(tilt);
        near=.054;
        fov=78+16*portrait;
      }else{
        eye.set(0,1.473,1.267).applyMatrix4(car.matrix);
        const pitch=this.pitch+this.slope*.716*Math.cos(angle);
        forward.set(Math.sin(horizontal+angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(horizontal+angle)*Math.cos(pitch));
        near=.317;
        fov=61+18*portrait;
      }
      focus.copy(eye).add(forward);
    }
    camera.position.copy(eye);
    camera.lookAt(focus);
    if(camera.near!==near||camera.fov!==fov||camera.zoom!==this.zoom){
      camera.near=near;
      camera.fov=fov;
      camera.zoom=this.zoom;
      camera.updateProjectionMatrix();
    }
  }

  stop(){
    if(!this.car)return;
    const c=this.camera,p=this.previous;
    c.position.copy(p.position);
    c.up.copy(p.up);
    c.quaternion.copy(p.quaternion);
    c.fov=p.fov;
    c.near=p.near;
    c.zoom=p.zoom;
    c.updateProjectionMatrix();
    this.car.viewer=undefined;
    this.car.riderBoard=undefined;
    this.car.ridden=false;
    for(const seat of this.car.seats)seat.greetAt=null;
    this.car=null;
    this.route=null;
  }
}
