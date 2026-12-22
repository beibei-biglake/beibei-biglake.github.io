import assert from 'node:assert/strict';
import {FramePacing,pixelRatio} from '../sim/js/frame-pacing.js';

const schedule=new FramePacing();
const feed=(ms,n,auto=true)=>{for(let i=0;i<n;i++)schedule.sample(ms,auto)};
feed(16.67,150);
assert.equal(schedule.step,0);
feed(1500,1);
feed(16.67,12);
assert.equal(schedule.step,0);
for(let i=0;i<100;i++){feed(16.67,1);feed(33.33,1)}
assert.equal(schedule.step,3);
feed(16.67,740);
assert.equal(schedule.step,2);
feed(16.67,1400);
assert.equal(schedule.step,0);
schedule.reset();
feed(31.25,138);
assert.equal(schedule.step,0);
schedule.reset();
feed(26,68,false);
assert.equal(schedule.step,0);
for(const [w,h,dpr] of [[3840,2160,1],[1920,1080,2],[390,844,3],[1280,720,1]]){
  let prev=dpr;
  for(let step=0;step<4;step++){
    const ratio=pixelRatio(w,h,dpr,1.6,1,true,step);
    assert.ok(ratio<=prev&&ratio>0&&w*h*ratio**2<=1700001);
    prev=ratio;
  }
}
console.log('Frame pacing, capped host, recovery and physical pixel budget passed');
