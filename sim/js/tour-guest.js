import * as T from '../vendor/three.module.min.js';
import {samplePiste} from './piste-index.js';

const {lerp,smoothstep}=T.MathUtils;

// Follow one of the live skiers on the same run as the player. The camera
// is not a collision target. Other skiers keep their own lines and timing.
export const guestStops=[
  {id:'freestyle',title:'腾空抓板',duration:8.9,
    guest:{id:3,span:3.27,start:.55,angle:[2.84,1.94],range:[4.17,3.49],height:[1.08,.67],lift:.74}},
  {id:'edges',title:'双板换刃',duration:9.3,
    guest:{id:6,span:3.72,start:.26,angle:[3.52,2.26],range:[3.98,4.24],height:[1.02,.87]}},
  {id:'cruise',title:'单板刻滑',duration:9.1,
    guest:{id:2,span:3.83,start:.44,angle:[-1.36,-3.26],range:[3.74,3.71],height:[.74,1.01]}},
].map(s=>({...s,route:'d14-qingyun',lift:'G'}));

export class GuestTake {
  constructor(npc,stop){
    this.npc=npc;
    this.spec=stop.guest;
    this.span=this.spec.span;
    const a=this.skier=npc.agents[this.spec.id];
    const activeTrail=npc.trailTables.get(stop.route).tr;
    const pos=samplePiste(npc.world,activeTrail,599);
    this.enabled=npc.enabled;
    if(!npc.enabled)npc.setEnabled(true);
    // Start the freestyle pass in a long-grab cycle, even on a second visit.
    this.phase=a.hopPhase;
    if(a.style.id==='freestyle')a.hopPhase=.989;
    npc.seedAroundPlayer({activeTrail,pos});
    this.origin=this.heading=a.yaw;
    this.point=new T.Vector3();
    this.time=0;
  }
  step(progress){
    const {skier,npc,spec}=this;
    const end=spec.start+progress*this.span;
    // Seeking a shot from a link must also simulate takeoff and landing.
    while(this.time+1e-7<end){
      const dt=Math.min(1/60,end-this.time);
      npc.update(dt,null,skier);
      const d=skier.yaw-this.heading;
      this.heading+=Math.atan2(Math.sin(d),Math.cos(d))*(1-Math.exp(-5*dt));
      this.time+=dt;
    }
  }
  aim(camera,world,u){
    const {skier:a,point,spec}=this;
    const mix=smoothstep(u,-.15,1.15);
    const portrait=1-smoothstep(camera.aspect,.44,1.17);
    const yaw=this.origin+(this.heading-this.origin)*.62;
    const direction=yaw+lerp(...spec.angle,mix);
    const range=lerp(...spec.range,mix)*(1+(a.isSki?.68:.52)*portrait);
    const {x,z}=a.contact.center;
    const sx=x-range*Math.sin(direction),sz=z-range*Math.cos(direction);
    const base=world.snowHeight(sx,sz);
    camera.position.set(sx,base+lerp(...spec.height,mix)+a.hop*.26,sz);
    point.set(x+.1*Math.sin(yaw),a.contact.center.y+.84+a.hop*(spec.lift??.85),z+.1*Math.cos(yaw));
    camera.lookAt(point);
    const lens=46+portrait*9;
    camera.fov=2*T.MathUtils.radToDeg(Math.atan(Math.tan(T.MathUtils.degToRad(lens*.5))*Math.max(1,.455/camera.aspect)));
    camera.near=.14;
    camera.updateProjectionMatrix();
    return point;
  }
  close(){
    this.skier.hopPhase=this.phase;
    if(!this.enabled)this.npc.setEnabled(false);
  }
}
