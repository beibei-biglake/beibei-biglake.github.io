import {formatTrailInfo} from './trail-format.js';

// The piste tracker may cross several survey segments with the same public
// name. Keep the last named piste through unlabelled links between them.
export function arrivalLabel(trail,powder){
  if(!trail&&!powder)return null;
  const {name,code}=formatTrailInfo(trail,powder);
  if(!code&&/^(?:雪道引线|(?:.*索)?连接道|初级道|雪道)$/.test(name))return null;
  const title=name==='雪道'?code:name;
  return {title,code:code===title?'':code,key:code+'|'+title};
}

export class TrailArrival {
  constructor(element){
    this.root=element;
    this.name=element.querySelector('.arrival-name');
    this.code=element.querySelector('.arrival-code');
    element.addEventListener('animationend',event=>{
      if(event.target===element)element.hidden=true;
    });
  }

  dismiss(){
    this.pending=null;
    if(!this.root.hidden)this.root.hidden=true;
  }

  start(p,quiet=!!p.practiceGate){
    this.dismiss();
    this.spawn=p.tracker.spawn;
    this.trail=p.currentTrail;
    this.powder=p.inPowderZone;
    const label=arrivalLabel(this.trail,this.powder);
    this.last=quiet?label?.key:null;
    this.pending=quiet?null:label;
    // Let the camera clear the large lettering over the three start gates.
    // The park and powder arches are 18 m and 24 m from their drop points.
    const gate=this.trail===p.world.heroTrail&&p.world.startBooth?.position;
    this.afterMetres=gate?Math.hypot(gate.x-p.pos.x,gate.z-p.pos.z):
      this.powder?27:this.trail?.isPark?22:0;
    this.wait=.22;
  }

  update(p,dt,guides){
    // R restores a checkpoint, including the incoming lane. Only startChase
    // announces a new run. A pin or a change of heading is not a lane change.
    if(this.spawn!==p.tracker.spawn)this.start(p,true);
    if(this.trail!==p.currentTrail||this.powder!==p.inPowderZone){
      this.trail=p.currentTrail;
      this.powder=p.inPowderZone;
      const label=arrivalLabel(this.trail,this.powder);
      this.pending=label?.key===this.last?null:label;
      this.afterMetres=0;
      this.wait=.16;
    }
    if(this.pending&&p.runDistanceM>=this.afterMetres&&(this.wait-=dt)<=0){
      const {title,code,key}=this.pending;
      this.pending=null;
      this.last=key;
      this.name.textContent=title;
      this.code.textContent=code;
      this.root.style.setProperty('--letters',title.length);
      // Only restart if the previous title is still on screen. No delayed
      // callback from the previous trail can shorten the new animation.
      if(this.root.hidden)this.root.hidden=false;
      else for(const animation of this.root.getAnimations({subtree:true}))animation.currentTime=0;
      this.box=null;
    }
    if(this.root.hidden||!guides.markers.length)return;
    // The sign positions are already projected. Measure the stationary title
    // just once per viewport/guide layout, never on each animation frame.
    if(this.box!==guides.box){
      this.box=guides.box;
      this.bounds=this.root.getBoundingClientRect();
    }
    const {left,right,bottom}=this.bounds;
    const {width,height}=this.box;
    for(const {x,y} of guides.markers){
      if(y-height/2<bottom+8&&x+width/2>left-8&&x-width/2<right+8){
        this.dismiss();
        break;
      }
    }
  }
}
