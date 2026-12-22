import {surveyBanks} from '../sim/js/rock-banks.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {makeRange} from '../sim/js/foothills.js';
import {terrainHeight} from '../sim/js/snow-contact.js';
import {decodePng} from './terrain/png-codec.mjs';
import {readWorld} from './terrain/read-world.mjs';

const world=readWorld(), span=world.manifest.worldSizeM, half=span/2;
assert.equal(world.woods.width,1025);
assert.equal(world.renderHeights.length,world.heights.length);
let maxChange=0, changed=0;
for(let i=0;i<world.heights.length;i++){
  const d=Math.abs(world.heights[i]-world.renderHeights[i]);
  assert.ok(Number.isFinite(d) && d<=16);
  maxChange=Math.max(maxChange,d);
  if(d>0)changed++;
}
assert.ok(changed>world.heights.length*.55 && maxChange>4);
console.log(changed,'changed samples, max visual offset',maxChange,'m');
world.banks=surveyBanks(world,128);
console.log('Refined cells',world.banks.count);
// Erosion must not disturb marked routes. Prove this on the original
// surface AND after cutting the stations and the village into both sides.
// check-platforms and check-village independently raycast those meshes.
const stock={getHeight:world.getHeight,manifest:world.manifest};
const uncut={...world,terrainCuts:[]};
const platforms={...stock,terrainCuts:world.terrainCuts};
let excavated=0;
let samples=0;
function locked(x,z){
  assert.equal(world.renderHeight(x,z),world.getHeight(x,z),'Unprotected point '+[x,z]);
  for(const step of [8,16,1024/48,32]){
    const a=terrainHeight(stock,x,z,step);
    assert.equal(a,terrainHeight(uncut,x,z,step),'Uncut terrain offset at '+[x,z,step]);
    const expected=terrainHeight(platforms,x,z,step);
    if(expected!==a)excavated++;
    assert.equal(expected,terrainHeight(world,x,z,step),'Platform offset at '+[x,z,step]);
  }
  samples++;
}
for(const line of [...world.trails,...world.lifts]){
  const pts=line.points;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[2]-a[2],d=Math.hypot(dx,dz);
    const n=Math.ceil(d/4);
    for(let j=0;j<=n && n;j++){
      for(const side of [-1,0,1]){
        const u=side*(line.halfWidth||4)/d;
        locked(a[0]+dx*j/n-dz*u,a[2]+dz*j/n+dx*u);
      }
    }
  }
}
for(const {x,z} of world.manifest.landmarks)locked(x,z);
const powder=world.manifest.powderZone;
for(let i=0;i<360;i++){
  locked(powder.center[0]+Math.cos(i)*powder.radiusX,powder.center[2]+Math.sin(i)*powder.radiusZ);
}
assert.ok(excavated>0);
console.log(samples,'protected locations × 4 tiers,',excavated,'platform cuts. No additional erosion.');
const image=decodePng(readFileSync(new URL('../data/sim/beidahu/range.png',import.meta.url)));
const range=makeRange(world,image);
let vertices=0,triangles=0;
for(const [side,o] of range.children.entries()){
  const next=range.children[(side+1)%range.children.length];
  const v=o.geometry.attributes.position.array,n=next.geometry.attributes.position.array;
  const faces=o.geometry.index.array;
  assert.ok(v.every(Number.isFinite) && o.geometry.attributes.normal.array.every(Number.isFinite));
  triangles+=faces.length/3;vertices+=v.length/3;
  for(let j=0;j<=image.height;j++){
    const a=(j===0?512:513+(j-1)*257+256)*3;
    const b=(j===0?0:513+(j-1)*257)*3;
    for(let k=0;k<3;k++)assert.equal(v[a+k],n[b+k]);
  }
  for(let k=0;k<=512;k++){
    const m=k*3,x=v[m],z=v[m+2];
    assert.equal(Math.max(Math.abs(x),Math.abs(z)),half);
    assert.ok(Math.abs(world.renderHeight(x,z)-v[m+1])<1e-4);
  }
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3;
    const cross=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]);
    assert.ok(cross>0,'bad triangle winding');
  }
}
console.log(range.children.length,'sectors,',vertices,'vertices,',triangles,'triangles. No seam or flipped faces.');
