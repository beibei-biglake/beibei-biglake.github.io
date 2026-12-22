// Render the 3D scene at a bounded physical pixel count. HUD and map are
// separate DOM layers and retain their native resolution at every step.
export function pixelRatio(width,height,dpr,cap,tier,auto,step){
  const budget=auto?1700000:[4200000,2600000,1650000,1060000][tier];
  const native=Math.min(dpr||1,cap);
  const base=Math.min(native,Math.sqrt(budget/Math.max(1,width*height)));
  const floor=Math.min(base,Math.max(640/width,380/height));
  return Math.max(floor,base*(auto?[1,.86,.74,.63][step]:1));
}

// Measure rAF intervals before the physics clamp. Skip focus changes, initial
// compilation and isolated stalls. Keep the terrain mesh intact while moving.
export class FramePacing {
  constructor(){this.reset()}
  reset(step=0){
    this.step=step;
    this.good=0;
    this.samples=0;
    this.ms=0;
    this.slow=0;
    this.warm=8;
    this.lock=0;
    this.average=0;
    this.previous=0;
    this.peak=0;
  }
  sample(delta,adaptive){
    if(!(delta>0)||delta>250){this.reset(this.step);return false}
    if(this.warm>0){this.warm--;return false}
    this.samples++;
    this.ms+=delta;
    this.peak=Math.max(this.peak,delta);
    if(delta>21)this.slow++;
    if(this.ms<1050||this.samples<10)return false;
    const avg=this.average=this.ms/this.samples;
    const stressed=avg>20&&this.slow>this.samples*.23;
    const stable=avg<17.7&&this.slow<=this.samples*.06;
    // A capped host can deliver exactly 30 or 32 Hz even on an idle GPU.
    // Undo a fruitless downscale instead of getting stuck at minimum detail.
    const capped=stressed&&this.peak<avg*1.09&&Math.abs(this.previous-avg)<.65;
    this.ms=this.samples=this.slow=this.peak=0;
    this.previous=avg;
    if(!adaptive)return true;
    this.good=stable?this.good+1:0;
    if(this.lock>0)this.lock--;
    if(capped){
      if(this.step>0)this.step--;
      this.lock=9;
    }else if(stressed&&this.step<3){
      this.step++;
      this.lock=9;
      this.warm=4;
    }else if(this.step>0&&this.good>=6&&!this.lock){
      this.step--;
      this.good=0;
      this.lock=9;
      this.warm=4;
    }
    return true;
  }
}
