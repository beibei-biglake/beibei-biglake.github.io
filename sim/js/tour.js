import * as T from '../vendor/three.module.min.js';
import {rideFor,liftTime} from './lift-ride.js';
import {tourRun,followTake} from './tour-run.js';
import {GuestTake,guestStops} from './tour-guest.js';

const {lerp,clamp,smoothstep}=T.MathUtils;
const v=()=>new T.Vector3();
export const tourStops=[
  {id:'qingyun',title:'青云大道',lift:'G',route:'d14-qingyun',duration:11.8,
    shot:{index:102,arc:[.972,2.97],radius:[3.911,6.036],height:[.598,1.42],lens:[39,45],span:5.04}},
  {id:'summit',title:'顶门咖啡',lift:'G',route:'d14-qingyun',duration:11.4,
    house:'summitCafe',from:[7.37,3.88,16.63,.46,3.52,2.42,46],to:[-6.442,2.615,16.61,-.84,3.17,1.86,44]},
  {id:'cable',title:'空中索道',lift:'K',route:'d9-jiuhao',duration:12.6,
    cabin:{at:.816,rate:.76,angle:[-1.197,-.142],radius:[8.846,6.953],height:[-3.38,-1.484]}},
  {id:'ridge',title:'岗梁道',lift:'D',route:'h6-gangliang',duration:10.7,
    shot:{kind:'air',index:18,arc:[2.713,.76],radius:[6.127,5.732],height:[1.21,.61],lens:[45,42],span:4.362}},
  {id:'beimei',title:'北美时光',lift:'H',route:'d16-beimei',duration:11.9,
    house:'skiHall',from:[-4.4,8.67,39.17,-4,4.61,-2.81,49],to:[-17.6,2.931,22.87,1.67,3.54,3.6,46]},
  {id:'valley',title:'远端山谷',lift:'H',route:'d26-mvalley',duration:11.8,
    shot:{index:46,arc:[1.266,.336],radius:[4.35,6.106],height:[.75,1.164],lens:[41,46],span:4.94}},
  {id:'olympic',title:'奥体中心',lift:'E',route:'xingguang',duration:11.1,
    house:'olympicLodge',from:[-8.51,3.72,30.64,-1.644,5.441,.718,52],to:[15.94,7.45,32.891,2.633,5.642,2.381,47]},
  {id:'nanlou',title:'南楼大道',lift:'B',route:'h18-nanlou',duration:10.7,
    shot:{index:186,arc:[2.856,1.199],radius:[7.348,3.935],height:[2.829,.567],lens:[46,42],span:4.87}},
  {id:'park',title:'奥体地形公园',lift:'E',route:'zone-park',duration:11.5,
    shot:{kind:'park',span:4.32,arc:[1.29,-1.31],radius:[5.85,6.2],height:[1.73,1.02],lens:[44,43],aim:.81}},
  {id:'fox',title:'顶门雪狐',lift:'G',route:'d14-qingyun',duration:9.8,
    house:'snowFox',from:[-.858,1.958,6.542,-.029,1.746,.26,44],to:[4.201,1.452,5.756,-.059,1.799,.243,43]},
  ...guestStops,
];

function look(camera,eye,point,lens){
  camera.position.copy(eye);
  camera.lookAt(point);
  camera.near=.257;camera.fov=lens;
  camera.updateProjectionMatrix();
  return point;
}

const eye=v(),focus=v();
export function scenicView(camera,world,stop,trip,u){
  const mix=smoothstep(u,-.19,1.18);
  const portrait=1-smoothstep(camera.aspect,.461,1.26);
  if(trip){
    const {grip,dir}=trip.car;
    const {radius,height,angle}=stop.cabin;
    const yaw=Math.atan2(dir.x,dir.z)+lerp(...angle,mix);
    const r=lerp(...radius,mix)*(1+.318*portrait);
    eye.set(Math.sin(yaw)*r,lerp(...height,mix),Math.cos(yaw)*r).add(grip);
    focus.copy(grip);focus.y-=3.069;
    return look(camera,eye,focus,38+11*portrait);
  }
  const house=stop.house==='skiHall'?world.beimeiVillage.skiHall:world[stop.house];
  const value=i=>lerp(stop.from[i],stop.to[i],mix);
  house.updateWorldMatrix(true,false);
  focus.set(value(3),value(4),value(5)).applyMatrix4(house.matrixWorld);
  if(stop.house==='olympicLodge'){
    focus.set(value(3)*(1-portrait),value(4),lerp(value(5),12.47,portrait)).applyMatrix4(house.matrixWorld);
  }
  eye.set(value(0),value(1),value(2)).applyMatrix4(house.matrixWorld);
  eye.lerp(focus,-portrait*.112);
  eye.y=Math.max(world.snowHeight(eye.x,eye.z)+1.52,eye.y);
  return look(camera,eye,focus,value(6)+portrait*20.3);
}

// Keep the skier and the horizon clear of the caption and launch buttons.
// No cropping or postprocess pass is needed for the offset composition.
export function composeTour(camera,stop,clean,w,h){
  const portrait=1-smoothstep(w/h,.74,1.23);
  const x=stop.shot||stop.guest ? .148 : stop.cabin||stop.id==='fox' ? .114 : .068;
  const dx=clean?0:-w*x*smoothstep(w/h,.86,1.53);
  const dy=clean?0:h*lerp(.024,.111,portrait);
  camera.setViewOffset(w,h,dx,dy,w,h);
}

export class Tour {
  constructor(parts){
    Object.assign(this,parts);
    this.active=false;
    this.index=0;
    this.envScale=1;
    this.subject=v();
    this.reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  }

  open(key,options={}){
    this.active=true;
    this.paused=Boolean(options.pause??this.reduced?.matches);
    this.clean=!!options.clean;
    this.saved=[this.rider.root,this.effects,this.ghost.pbMesh,this.ghost.challengerMesh,this.npc.group]
      .map(o=>({o,visible:o.visible}));
    this.near=this.camera.near;
    this.ghost.pbMesh.visible=this.ghost.challengerMesh.visible=false;
    const sought=tourStops.findIndex(s=>s.id===key);
    this.choose(sought>=0?sought:this.index,options.progress);
  }

  choose(index,progress=0){
    this.guest?.close();
    this.guest=null;
    this.index=(index+tourStops.length)%tourStops.length;
    const stop=this.stop=tourStops[this.index];
    this.progress=clamp(Number(progress)||0,0,1);
    this.elapsed=this.progress*stop.duration;
    this.rider.root.visible=this.effects.visible=!!stop.shot;
    this.npc.group.visible=!stop.shot&&this.npc.enabled;
    this.run=this.trip=this.runner=null;
    this.last=-1;
    this.spray.clear();
    this.ribbon.clear();
    if(stop.shot){
      this.board=this.rider.currentBoard;
      this.run=tourRun(this.world,{...stop.shot,route:stop.route},this.board);
    }else if(stop.guest){
      this.guest=new GuestTake(this.npc,stop);
    }else if(stop.cabin){
      const station=this.world.liftExits.find(s=>s.liftCode[0]===stop.lift);
      const car=rideFor(this.lifts,station);
      const start=liftTime(car.route,stop.cabin.at);
      this.trip={route:car.route,car,time:start,start,skip:true};
    }
    this.envScale=(this.run?.span??this.guest?.span??stop.duration)/stop.duration;
    this.onChange?.(stop);
  }

  advance(t){
    const p=this.run.sample(t);
    const step=t-Math.max(0,this.last);
    if(this.last<0)this.rider.snapRig(p);
    this.rider.update(p,this.world,Math.max(.0001,step));
    this.spray.update(step,p,this.density);
    this.ribbon.update(p);
    this.last=t;
    this.runner=p;
  }

  step(dt,density,reading){
    const stop=this.stop;
    if(this.run&&this.board!==this.rider.currentBoard)this.choose(this.index,this.progress);
    let seconds=this.paused?0:dt;
    this.elapsed+=seconds;
    if(this.elapsed>=stop.duration){
      // Never swap the launch destination under the user's hand.
      if(this.paused||reading){
        this.elapsed=stop.duration;
        seconds=0;
      }else this.choose(this.index+1,0);
    }
    this.density=density;
    this.progress=this.elapsed/this.stop.duration;
    if(this.run){
      const t=(this.stop.shot.kind==='air' ? .15 : .281)+this.progress*this.run.span;
      if(this.last<0){
        for(let s=Math.max(t-.55,0);s<t-.003;s+=1/60)this.advance(s);
      }
      if(t>this.last+1e-6)this.advance(t);
    }else if(this.guest)this.guest.step(this.progress);
    else if(this.trip)this.trip.time=this.trip.start+this.elapsed*this.stop.cabin.rate;
    return seconds*this.envScale;
  }

  aim(width=innerWidth,height=innerHeight){
    if(this.trip)this.trip.skip=false;
    const {camera,world,run,stop}=this;
    const p=run?followTake(camera,world,run,stop.shot,this.runner,this.rider.contact,this.progress)
      :this.guest?this.guest.aim(camera,world,this.progress)
      :scenicView(camera,world,stop,this.trip,this.progress);
    this.subject.copy(p);
    composeTour(camera,stop,this.clean,width,height);
  }

  close(){
    if(!this.active)return;
    this.active=false;
    this.guest?.close();
    this.guest=null;
    this.trip=this.run=this.runner=null;
    this.spray.clear();this.ribbon.clear();
    for(const {o,visible} of this.saved)o.visible=visible;
    this.camera.near=this.near;
    this.camera.zoom=1;
    this.camera.clearViewOffset();
  }
}
