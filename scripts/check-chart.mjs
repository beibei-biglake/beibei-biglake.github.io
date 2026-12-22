import assert from 'node:assert/strict';
import {readWorld} from './terrain/read-world.mjs';
import {mapProjection,metresLabel,pisteLocation,timingPoint,timingZone} from '../sim/js/piste-distance.js';

const world=readWorld();
let points=0,plans=0,tests=0,errors=0;
for(const trail of world.trails){
  const cum=world.trailCumMap.get(trail.id);
  let left=Infinity;
  for(const [i,p] of trail.points.entries()){
    const info=pisteLocation(world,{currentTrail:trail,pos:{x:p[0],z:p[2]}});
    assert.ok(Math.abs(info.along-cum[i])<.002&&info.onPiste);
    assert.ok(info.remaining<=left+.0001);
    if(i===0)assert.equal(info.remaining,trail.lengthM);
    left=info.remaining;
    points++;
    const max=trail.verticalDrop||260;
    for(const damage of [0,110,260,max*.65,500])for(const distance of [7.49,7.5,7.51,94.99,95,96,110,500]){
      const original=trail.isPark?damage>=trail.verticalDrop*.77&&distance<=7.5:damage>Math.min(260,max*.65)&&
        (distance<95||p[1]<=(trail.finishElevM||555));
      assert.equal(timingZone(trail,damage,p[1],distance),original);
      tests++;
    }
    if(i===0)continue;
    const a=trail.points[i-1],x=(a[0]+p[0])/2,z=(a[2]+p[2])/2;
    const mid=pisteLocation(world,{activeTrail:trail,pos:{x,z}});
    assert.ok(Math.abs(mid.along-(cum[i]+cum[i-1])/2)<.003);
  }
  assert.equal(left,0);
  if(!trail.isFeatured)continue;
  const end=timingPoint(world,trail,trail.elevStart);
  assert.ok(end&&end.along<cum.at(-1));
  const found=pisteLocation(world,{activeTrail:trail,pos:end});
  assert.ok(Math.abs(found.along-end.along)<.01);
  plans++;
}
for(let n=0;n<1800;n++){
  const heading=n*.037;
  const map=mapProjection(37,-453,80,94,.443,heading);
  const [dx,dy]=map.screen(37+Math.sin(heading)*100,-453+Math.cos(heading)*100);
  assert.ok(Math.abs(dx-80)<.0001&&Math.abs(dy-49.7)<.0001);
  const x=(n%180)*17.348-1409,z=n*1.636-681;
  const [u,v]=map.world(...map.screen(x,z));
  errors=Math.max(errors,Math.hypot(u-x,v-z));
}
assert.ok(errors<1e-6);
assert.equal(metresLabel(2911),'2.91 km');
assert.equal(metresLabel(0),'0 m');
console.log(world.trails.length,'trails',points,'centreline points',plans,'timing flags',tests,'scoring rules, transform error',errors);
