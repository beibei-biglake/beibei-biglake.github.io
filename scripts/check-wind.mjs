import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {sampleWind} from '../sim/js/mountain-wind.js';
import {createWindsockMast,createSummitPennantLine} from '../sim/js/summit-cloth.js';

const wind=new T.Vector3(),center=new T.Vector3();
const mast=createWindsockMast({});
mast.group.position.set(-1086,1204,1401);
const banners=createSummitPennantLine([-1046,1206,1429],[-1060,1206,1418],{});
const sock=mast.cloth.geometry.attributes.position,flags=banners.cloth.geometry.attributes.position;
const v=new T.Vector3(),w=new T.Vector3();
const first=new Float32Array(flags.array);
let min=Infinity,max=0,maxLength=0,maxMotion=0;
const checked=[mast.cloth.geometry,banners.cloth.geometry];
for(let j=0;j<600;j++){
  const t=j/24;
  sampleWind(wind,-1086,1210,1401,t);
  min=Math.min(min,wind.length());max=Math.max(max,wind.length());
  mast.update(t);banners.update(t);
  for(const geo of checked){
    assert.ok(geo.attributes.position.array.every(Number.isFinite));
    assert.ok(geo.attributes.normal.array.every(Number.isFinite));
  }
  let length=0;
  for(let i=0;i<sock.count;i+=24){
    center.set(0,0,0);
    for(let k=0;k<24;k++)center.add(v.fromBufferAttribute(sock,i+k));
    center.multiplyScalar(1/24);
    if(!i)assert.ok(Math.abs(center.x-.662)<.0001&&Math.hypot(center.y,center.z)<.0001);
    else length+=w.distanceTo(center);
    w.copy(center);
  }
  maxLength=Math.max(maxLength,length);
  assert.ok(Math.abs(length-2.77)<.002);
  for(let k=0;k<flags.count;k++){
    const motion=v.fromBufferAttribute(flags,k).distanceTo(w.fromArray(first,3*k));
    if(k%70<7)assert.equal(motion,0,'Moved a stitch on the cable');
    maxMotion=Math.max(maxMotion,motion);
  }
  for(let i=0;i<flags.count;i+=70){
    for(let r=0;r<9;r++){
      const k=i+r*7+3;
      const len=v.fromBufferAttribute(flags,k).distanceTo(w.fromBufferAttribute(flags,k+7));
      assert.ok(len>.049&&len<.129);
    }
  }
}
assert.ok(min>2&&max<9&&max-min>1.9&&maxMotion>.22);
console.log('Wind OK: 600 frames, range',min.toFixed(2),max.toFixed(2),'m/s, windsock length',
  maxLength.toFixed(4),'m, pennant travel',maxMotion.toFixed(2),'m');
