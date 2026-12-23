// The preview, number keys and route tracker all refer to the same exit.
// Never advance the race, steer, or change the current piste on selection.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const side=b=>b.dir==='left'?-1:b.dir==='right'?1:0;
const noExits=Object.freeze([]);
export const sightRange=225;

// On approach show the surveyed fork. Near the gate, a rider may already
// have followed the bend or aimed down one arm. Read the correction in
// the rider's travel frame, independent of a panning spectator camera.
export function turnBearing(p,exit,mark,remaining){
  if(remaining>=46||!p.grounded)return exit.bearing;
  const x=mark.x-p.pos.x,z=mark.z-p.pos.z;
  const vx=p.vel.x,vz=p.vel.z;
  if(vx*vx+vz*vz<1||x*x+z*z<4)return exit.bearing;
  const angle=Math.atan2(vx*z-vz*x,vx*x+vz*z);
  const t=clamp((46-remaining)/36,0,1);
  const offset=angle-exit.bearing;
  const delta=Math.atan2(Math.sin(offset),Math.cos(offset));
  return exit.bearing+t*t*(3-2*t)*delta;
}

// A rider needs time to read a steering cue, but an early sustained
// press can overshoot a narrow fork. Only prompt in the final second.
// Actual left/right is relative to the moving skier, never the number key.
export function steeringCue(remaining,speed,grounded,direction,touch){
  if(!grounded||speed<1.5||remaining>clamp(speed,9,27))return '已锁定';
  if(direction==='straight')return '已对准';
  if(direction==='left')return touch?'向左转':'轻点 A';
  return touch?'向右转':'轻点 D';
}

export class JunctionGuidance {
  constructor(world,phys){
    this.world=world;
    this.phys=phys;
    this.clear();
  }
  clear(){
    this.phys.tracker.pin=null;
    this.tap=null;
    this.node=this.focus=this.suggested=null;
    this.exits=noExits;
    this.along=0;
    this.intent=0;
    this.intentTime=0;
    this.hold=0;
  }
  // A quick press and release can both arrive between renders. Keep
  // exactly the requested edge for at most six physics steps, exclusively
  // on the displayed cue. A pin by itself cannot generate an input.
  tapEdge(key,cue){
    const {tracker}=this.phys;
    this.tap=null;
    if(!tracker.pin||!this.node||cue!==key)return;
    this.tap={exit:tracker.pin,key,steps:6,trail:this.phys.currentTrail};
  }
  consumeTap(keys){
    const tap=this.tap;
    if(!tap)return;
    const p=this.phys;
    if(tap.exit!==p.tracker.pin||tap.trail!==p.currentTrail||!p.grounded||
      p.crashTimer>0||keys.down||keys.jump||keys[tap.key==='left'?'right':'left']){
      this.tap=null;
      return;
    }
    keys[tap.key]=true;
    if(!--tap.steps)this.tap=null;
  }
  toggle(index){
    const b=this.exits[index];
    if(!b)return false;
    const tracker=this.phys.tracker;
    this.tap=null;
    tracker.pin=tracker.pin===b?null:b;
    this.focus=tracker.pin||this.suggested;
    return true;
  }
  update(dt,steer=0){
    const p=this.phys,t=p.currentTrail;
    const nodes=t&&this.world.arJunctionsByTrail.get(t.id);
    if(!nodes||p.inPowderZone||p.crashTimer>0)return this.clear();
    const {tracker}=p;
    const h=tracker.course?.trail===t?tracker.course:this.world.pisteIndex.project(t,p.pos.x,p.pos.z);
    if(!h||h.d2>(t.halfWidth+8)**2)return this.clear();
    let next=null;
    for(const n of nodes){
      const left=n.distM-h.along;
      if(left>sightRange)break;
      if(n.distM<=tracker.skipThrough)continue;
      const pin=tracker.pin;
      const committed=tracker.sinceSteer<1.6&&tracker.steered*h.offset>1.5&&
        n.branches.some(b=>side(b)===tracker.steered);
      const hold=pin&&n.branches.includes(pin)?26:committed?22:13;
      if(n.branches.at(-1).hostDistM+hold>=h.along){
        next=n;
        this.hold=hold;
        break;
      }
    }
    if(!next)return this.clear();
    if(next!==this.node){
      const hold=this.hold;
      this.clear();
      this.hold=hold;
      this.node=next;
      // Keep keys in skier's left-to-right order even through a hard pan.
      this.exits=[...next.branches].sort((a,b)=>a.bearing-b.bearing);
      const goal=p.activeMission?.id==='mission-rime'?'xingguang':p.activeMission?.targetTrailId;
      this.suggested=t.id===p.activeMission?.startTrailId&&this.exits.find(b=>b.targetTrailId===goal)||null;
    }
    this.along=h.along;
    // Keep a short release tail so tapping to carve doesn't flash the signs.
    if(steer){
      this.intent=steer;
      this.intentTime=.24;
    }else if((this.intentTime-=dt)<=0)this.intent=0;

    let aim=null;
    if(this.intent&&next.distM-h.along<105){
      const across=(h.tx*p.vel.z-h.tz*p.vel.x)/Math.max(p.speed,1);
      const desire=(h.offset||0)+across*32+this.intent*15;
      for(const b of this.exits){
        if(side(b)!==this.intent)continue;
        if(!aim||Math.abs(b.offset-desire)+5<Math.abs(aim.offset-desire))aim=b;
      }
    }
    this.focus=tracker.pin||this.suggested||aim;
    return next;
  }
}

// Card rectangles are independent of label lengths. The leader follows the
// ground every frame, the button only moves part way with it (a stable tap).
export function guideLayout(w,h,count){
  const small=w<=680||h<=510;
  const edge=Math.max(8,Math.min(w*.028,36));
  const gap=Math.min(22,w*.037);
  const width=Math.floor(Math.min((w-edge*2-gap)/count,small?174:w<1060?196:212));
  const height=small?50:w<1060?56:62;
  const top=w<640&&h>510?132:h<=510?Math.min(76,h*.22):108;
  return {w,h,edge,gap,small,width,height,top};
}

export function placeGuide(box,exits,index,ax,ay){
  const {w,h,edge,gap,small,width,height,top}=box;
  const half=width*.5,mid=w*.5;
  const b=exits[index],pair=exits.length===2;
  const dir=side(b);
  const flank=pair?index?1:-1:dir||Math.sign(ax-mid)||1;
  const both=pair&&dir&&dir===side(exits[1-index]);
  const parallel=both&&mid>width*2+gap+edge+24;
  // When two turns leave the same side keep the inner arm nearer the
  // centre. On a portrait display the arrows still indicate the real turn.
  let x;
  if(parallel){
    x=mid+dir*(half+20+(dir===flank?width+gap:0));
  }else{
    const margin=Math.min(w*.095,108);
    const pull=clamp((ax-mid)*.44,-w*.15,w*.15);
    const distance=Math.max(half+gap*.5,half+margin+flank*pull);
    x=mid+flank*distance;
  }
  const rest=h*(small?.335:.354);
  const y=clamp(Math.min(rest+(ay-h*.53)*.28,ay-height*.5-h*.065),top+height*.5,
    Math.max(top+height*.5,h*.41));
  return {x:clamp(x,edge+half,w-edge-half),y};
}
