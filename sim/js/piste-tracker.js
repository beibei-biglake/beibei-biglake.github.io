import {samplePiste} from './piste-index.js';

// Visual route recognition is independent of the race clock. A crossing
// only changes the HUD and guide when the trajectory enters its other arm.
export class PisteTracker {
  constructor(world){
    this.world=world;
    this.near=world.pisteIndex.observer();
    this.reset();
  }
  reset(){
    this.spawn=(this.spawn||0)+1;
    this.pending=null;
    this.hold=0;
    this.aligned=null;
    this.settled=0;
    this.steered=0;
    this.sinceSteer=Infinity;
    this.course=null;
    this.gate=null;
    this.skipThrough=-Infinity;
    this.switched=null;
    this.pin=null;
  }

  step(p,dt,steer=0){
    const {x,z}=p.pos;
    const current=p.currentTrail;
    const vx=p.vel.x,vz=p.vel.z;
    const speed=Math.hypot(vx,vz);
    const dx=speed>1?vx/speed:Math.sin(p.heading);
    const dz=speed>1?vz/speed:Math.cos(p.heading);
    this.switched=null;
    this.sinceSteer+=dt;
    if(steer&&p.grounded){
      this.steered=steer;
      this.sinceSteer=0;
    }
    let best=null,here=null;
    const lane=p.departure;
    if(lane){
      const x0=x-lane.spawnX,z0=z-lane.spawnZ;
      const forward=x0*lane.sin+z0*lane.cos;
      if(forward<-.5||forward>lane.approachLengthM||Math.abs(x0*lane.cos-z0*lane.sin)>6.5)p.departure=null;
    }
    for(const h of this.near(x,z)){
      const tr=h.trail;
      if(h.d2>55*55)continue;
      const d=Math.sqrt(h.d2);
      const dot=dx*h.tx+dz*h.tz;
      const connector=!tr.code&&!tr.isFeatured&&/^(连接道|雪道引线|初级道)$/.test(tr.name);
      const isCurrent=tr===current;
      const pin=this.pin?.targetTrail===tr&&d<11;
      const end=h.length-h.along<.15;
      const past=end?Math.max(0,(x-h.x)*h.tx+(z-h.z)*h.tz):0;
      h.distance=d;
      h.dot=dot;
      h.cost=d+3.6*(1-dot)+(connector?3:0)+Math.min(11,past*.85)
        -(isCurrent?1.95:pin?1.05:0);
      if(isCurrent)here=h;
      if(!best||h.cost<best.cost)best=h;
    }
    // Keep the route on a normal S turn through the centre of a wide
    // shared piste. A pinned exit needs less separation, but a tap alone
    // can never change the current course.
    const aligned=best&&best!==here&&best.dot>0.997&&best.distance<0.7?best.trail:null;
    this.settled=aligned&&aligned===this.aligned?this.settled+speed*dt:0;
    this.aligned=aligned;
    if(best&&here&&best!==here){
      const chosen=this.pin?.targetTrail===best.trail;
      const leaving=here.length-here.along<1;
      const endsSoon=best.length-best.along<27;
      // A skier who has just steered into a surveyed fork needn't wait to
      // cross half of a wide piste. Require both the steering direction
      // and the new tangent. Passive drift keeps the larger safety band.
      const gate=this.gate;
      const guided=gate&&gate.trailId===current.id&&this.sinceSteer<1.6&&
        this.steered*here.offset>2.5&&this.steered*(here.tx*dz-here.tz*dx)>.085&&
        best.distance<2.8&&best.dot>.98&&best.dot>here.dot+.007&&
        gate.branches.some(b=>b.targetTrail===best.trail&&
          Math.abs(b.hostDistM-here.along)<32&&Math.sign(b.bearing)===this.steered);
      const band=chosen?2.8:guided?3.2:this.settled>17?3.6:Math.min(9.2,here.trail.halfWidth*.46);
      if(!leaving&&(here.distance<band||best.dot<.46&&here.distance<16
          ||endsSoon&&here.distance<here.trail.halfWidth*.8))best=here;
      if(leaving&&endsSoon&&here.distance<8)best=here;
    }
    if(p.departure||p.inPowderZone||!p.grounded||!best||best===here){
      this.pending=null;
      this.hold=0;
    }else{
      if(this.pending!==best.trail){
        this.pending=best.trail;
        this.hold=0;
      }
      this.hold+=dt;
      const lead=here?here.cost-best.cost:Infinity;
      // Two physics ticks for a decisive turn. Reject short-lived ties
      // on a shared start and while carving across a parallel lane.
      if(this.hold>=(lead>3?.032:lead>1?.065:.116)||!here){
        this.switched=best.trail;
        // A fork may also be indexed from the other lane. After joining
        // D13 via D14, don't suggest D14 again or overwrite the R checkpoint.
        this.skipThrough=best.along+7;
        p.currentTrail=best.trail;
        here=best;
        this.pending=null;
        this.hold=0;
        const label=best.trail.name;
        if(p.routeChain.at(-1)!==label)p.routeChain.push(label);
        p.offTrailHint=best.trail===p.activeTrail?null:{
          trailName:label,difficulty:best.trail.difficulty,targetBase:best.trail.targetBase,
          isFeatured:Boolean(best.trail.isFeatured),
        };
      }
    }
    this.course=here;
    if(!here||p.inPowderZone||p.departure)return;
    const nodes=this.world.arJunctionsByTrail.get(here.trail.id);
    if(!nodes||here.distance>here.trail.halfWidth+5)return;
    // R must restore the incoming lane even after the trail id changes.
    for(const n of nodes){
      const left=n.distM-here.along;
      if(left>32)break;
      if(n.distM<=this.skipThrough||left< -9||this.gate===n||here.dot<.15)continue;
      this.gate=n;
      const t=samplePiste(this.world,here.trail,n.distM-51);
      p.lastCheckpoint={x:t.x,z:t.z,yaw:Math.atan2(t.tx,t.tz),label:n.name,trail:here.trail};
    }
  }
}
