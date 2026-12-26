import {edgeSpray} from './edge-spray.js';
import * as T from '../vendor/three.module.min.js';
import {looseSnow} from './loose-snow.js';

const {clamp,lerp}=T.MathUtils;
const seed=923517;

// The compressive load produces the fine spray. The transverse velocity of
// a skidding board brings up heavier clods, even at a shallower edge angle.
export function snowLoad(p,c){
  const pressure=clamp(Math.abs(c.roll)*2.78,0,1);
  const speed=clamp((p.speed-.84)/11,0,1);
  const sideSpeed=Math.abs(p.vel.dot(c.left));
  const slip=clamp((sideSpeed-.19)/4.85,0,1);
  const action=p.action||{};
  // Presses and butters drag the loaded end of a snowboard across the snow.
  // Giving that contact a small spray contribution makes flatland tricks read
  // in the world even when the rider is moving too slowly to carve.
  const press= p.boardType==='snowboard' && p.grounded
    ? Math.min(1, Math.abs(action.press||action.tailPress||0)) * (.16 + .14*(action.flatland||0))
    : 0;
  const impact = p.boardType==='snowboard' && p.grounded ? Math.min(1, action.impact||0) * .22 : 0;
  const cut=pressure*(.38+.548*p.carveIntensity+.327*slip) + press + impact;
  return clamp(Math.max(cut,c.brake*1.14,p.inPowderZone ? .234 : 0)*speed,0,1.31);
}

export class SnowSprayParticles {
  constructor(scene,contact,light,air){
    this.contact=contact;
    this.previous=new T.Vector3();
    this.snow=looseSnow(scene,light,air);
    this.edge=edgeSpray(scene,this.snow.uniforms);
    this.clear();
  }

  setLight(mode){
    this.snow.setLight(mode);
  }

  clear(){
    this.snow.clear();
    this.edge.clear();
    this.state=seed;
    this.pending=0;
    this.link=false;
    this.collision=0;
  }

  rand(){
    return (this.state=(Math.imul(this.state,1664525)+1013904223)>>>0)/4294967296;
  }

  spawn(p,power,impact,index,ratio,lag,density){
    const c=this.contact, ski=p.boardType==='ski';
    const soft=p.inPowderZone;
    const weather=this.snow.uniforms.uSnowfall.value;
    const side=Math.sign(c.roll||c.side)||1;
    const sign=impact || (soft && Math.abs(c.roll)<.06) ? (index%2 ? 1 : -1) : side;
    const dust=this.rand()<.296;
    const flake=this.rand();
    const skate=ski ? (this.rand()<.647?sign:-sign)*.154-sign*.049 : -sign*.132;
    const start=impact?-.57:-.725;
    const along=start+this.rand()*(impact?1.14:.387+.926*c.brake);
    const across=skate+sign*(.007+.034*this.rand());
    const height=.024+this.rand()*.03;
    const f=c.forward,l=c.left,n=c.normal;
    const x=lerp(this.previous.x,c.center.x,ratio)+l.x*across+f.x*along+n.x*height;
    const y=lerp(this.previous.y,c.center.y,ratio)+l.y*across+f.y*along+n.y*height;
    const z=lerp(this.previous.z,c.center.z,ratio)+l.z*across+f.z*along+n.z*height;
    const fan=.29+this.rand()*.89;
    const load=power*(soft?1.177:1);
    const out=sign*fan*(1.035+load*(dust?4.729:5.44));
    const loft=impact ? .36+.749*this.rand() : this.rand();
    const lift=(.549+loft*(dust?2.584:3.745))*load*(soft?1.23:1);
    const behind=.717*(this.rand()-.768)+.088*power*p.speed;
    const vx=f.x*behind+l.x*out+n.x*lift;
    const vy=f.y*behind+l.y*out+n.y*lift;
    const vz=f.z*behind+l.z*out+n.z*lift;
    const phase=this.rand()*63;
    if(dust){
      const radius=(.118+flake*.287)*(.716+load*.54)*(soft?1.32:1);
      const gain=(.103+.087*this.rand())*(1+.21*weather)*Math.min(1.38,1/Math.sqrt(density));
      const time=(.46+.36*this.rand())*(soft?1.31:1);
      this.snow.dust.add(x,y,z,vx,vy,vz,n,height,radius,gain,phase,time,lag);
    }else{
      const radius=(.0037+.0063*flake+.0147*Math.pow(flake,10))*(soft?1.218:1);
      const alpha=.716+.208*flake;
      const time=.25+.38*this.rand()+.193*power;
      this.snow.chips.add(x,y,z,vx,vy,vz,n,height,radius,alpha,phase,time,lag);
    }
  }

  poleTap(pole,density,soft){
    const {normal:n,left:l,forward:f}=this.contact;
    const p=pole.tip;
    const count=Math.ceil((soft?38:24)*density);
    for(let i=0;i<count;i++){
      const powder=i%5===0;
      const angle=this.rand()*Math.PI*2;
      const radius=powder ? .081+.05*this.rand():.003+.006*this.rand();
      const across=.803*Math.cos(angle)+.38*pole.arm.side;
      const along=.867*Math.sin(angle)-.411;
      const lift=(.59+1.324*this.rand())*(soft?1.23:1);
      const life=(powder ? .312:.179)+this.rand()*.17;
      const pool=powder?this.snow.dust:this.snow.chips;
      pool.add(p.x,p.y+.016,p.z,
        l.x*across+f.x*along+n.x*lift,l.y*across+f.y*along+n.y*lift,
        l.z*across+f.z*along+n.z*lift,n,.016,radius,powder ? .138:.89,this.rand()*63,life);
    }
  }

  update(dt,p,density=1){
    const c=this.contact;
    this.snow.update(dt);
    if(!this.link||this.previous.distanceToSquared(c.center)>64)this.previous.copy(c.center);
    const power=snowLoad(p,c);
    const grounded=p.grounded&&!p.crashTimer&&!p.onBox;
    const amount=grounded?power:0;
    this.edge.update(p,c,amount,dt);
    if(grounded && c.poles)for(const pole of c.poles){
      if(pole.hit)this.poleTap(pole,density,p.inPowderZone);
    }
    if(amount>.042){
      const rate=amount*density*(p.inPowderZone?1480:1210)*(.58+.032*clamp(p.speed,6,25));
      const period=Math.min(dt,.05);
      this.pending+=period*rate;
      const count=Math.floor(this.pending);
      this.pending-=count;
      for(let i=0;i<count;i++){
        const ratio=(i+this.rand())/count;
        this.spawn(p,power,false,i,ratio,period*(1-ratio),density);
      }
    }else this.pending=0;
    const burst=Math.max(c.impact,this.collision);
    if(burst>0){
      const count=Math.ceil(225*burst*density);
      for(let i=0;i<count;i++)this.spawn(p,burst,true,i,1,0,density);
    }
    this.collision=0;
    this.previous.copy(c.center);
    this.link=p.grounded;
  }
}
