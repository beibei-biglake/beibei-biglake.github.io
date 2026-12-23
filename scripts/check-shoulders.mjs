// Check the stitched shoulders independently of snowHeightSampler. Probe
// actual mesh triangles, including both sides of the 1024 m chunk seams.
import assert from 'node:assert/strict';
import {BufferGeometry,BufferAttribute} from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {pisteBoundaries} from '../sim/js/piste-boundaries.js';
import {refineBankMesh} from '../sim/js/rock-banks.js';
import {surveyShoulders} from '../sim/js/piste-shoulders.js';
import {terrainHeight} from '../sim/js/snow-contact.js';

const world=readWorld(),{spans}=pisteBoundaries(world);
world.terrainCuts=[]; // Platform cutting is separate, after refinement.
assert.equal(surveyShoulders(world,spans,128),null);
for(const segs of [64,48,32]){
  const detail=world.shoulders=surveyShoulders(world,spans,segs);
  const row=segs+1,count=row**2,step=1024/segs;
  const edges=new Map();
  let maxError=0,extra=0,triangles=0;
  for(let cz=0;cz<8;cz++)for(let cx=0;cx<8;cx++){
    const geo=new BufferGeometry();
    for(const [name,size] of [['position',3],['normal',3],['color',3],['uv',2]]){
      geo.setAttribute(name,new BufferAttribute(new Float32Array(count*size),size));
    }
    const pos=geo.attributes.position;
    for(let j=0;j<row;j++)for(let i=0;i<row;i++){
      const x=(cx-4)*1024+i*step,z=(cz-4)*1024+j*step;
      pos.setXYZ(j*row+i,x,world.renderHeight(x,z),z);
    }
    // A sentinel face checks that the terrain skirt indices survive.
    const source=new Uint16Array(segs*segs*6+3);
    source.set([1,2,3],source.length-3);
    geo.setIndex(new BufferAttribute(source,1));
    refineBankMesh(geo,detail,cx,cz);
    const idx=geo.index.array;
    if(idx===source)continue;
    assert.deepEqual(Array.from(idx.slice(-3)),[1,2,3]);
    extra+=(idx.length-source.length)/3;
    const v=geo.attributes.position;
    const point=i=>[v.getX(i),v.getY(i),v.getZ(i)];
    for(let k=0;k<idx.length-3;k+=3){
      const [x,y,z]=point(idx[k]),[u,vh,w]=point(idx[k+1]),[a,b,c]=point(idx[k+2]);
      assert.ok((u-x)*(c-z)-(a-x)*(w-z)<0,'inverted or degenerate face');
      const h=terrainHeight(world,(x+u+a)/3,(z+w+c)/3,step);
      maxError=Math.max(maxError,Math.abs(h-(y+vh+b)/3));
      triangles++;
      for(let i=0;i<3;i++){
        const from=idx[k+i],to=idx[k+(i+1)%3];
        const x1=v.getX(from),x2=v.getX(to),z1=v.getZ(from),z2=v.getZ(to);
        if(!(x1===x2&&x1%1024===0||z1===z2&&z1%1024===0))continue;
        const key=[x1,z1,x2,z2].map(n=>Math.round(n*100)).join(',');
        const back=[x2,z2,x1,z1].map(n=>Math.round(n*100)).join(',');
        if(edges.has(back)){
          const [h1,h2]=edges.get(back);
          assert.ok(Math.abs(h2-v.getY(from))<.001&&Math.abs(h1-v.getY(to))<.001);
          edges.delete(back);
        }else edges.set(key,[v.getY(from),v.getY(to)]);
      }
    }
  }
  // Unchanged chunks have no extra vertices at the border.
  for(const key of edges.keys()){
    const [x,z,a,b]=key.split(',').map(Number);
    assert.ok(Math.abs(Math.hypot(x-a,z-b)*.01-step)<.02,'unmatched subdivided edge '+key);
  }
  assert.ok(maxError<.002&&extra>0&&extra<55000);
  console.log({segs,triangles,extra,maxError});
}
