import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {cutPlatforms} from '../sim/js/platform-cut.js';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {terrainHeight,snowHeightSampler} from '../sim/js/snow-contact.js';

// Mesh and ray checks are independent of platformHeight. Include terrain
// triangles larger than a whole station and stations across chunk seams.
const world=readWorld(),piste=buildPisteGeometry(world);
let step,error=0,checks=0;
const snow=snowHeightSampler(world,piste,()=>step);
const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
for(const sections of [128,64,48,32])for(const st of world.stations){
  step=1024/sections;
  const n=Math.ceil(27/step), w=n*2+1;
  const x0=Math.round((st.stationX+4096)/step)-n;
  const z0=Math.round((st.stationZ+4096)/step)-n;
  const values=[],indices=[];
  for(let j=0;j<w;j++)for(let i=0;i<w;i++){
    const x=(x0+i)*step-4096,z=(z0+j)*step-4096;
    values.push(x,world.renderHeight(x,z),z);
    const a=i+w*j;
    if(i+1<w&&j+1<w)indices.push(a,a+w,a+1,a+1,a+w,a+w+1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(values,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  cutPlatforms(geo,world.terrainCuts);
  const mesh=new T.Mesh(geo);
  const pos=geo.attributes.position;
  for(const buf of Object.values(geo.attributes))assert.ok(buf.array.every(Number.isFinite));
  const index=geo.index.array;
  const edges=new Map();
  const v=id=>[pos.getX(id),pos.getZ(id)].join(',');
  for(let i=0;i<index.length;i+=3)for(let k=0;k<3;k++){
    const a=v(index[i+k]),b=v(index[i+(k+1)%3]);
    if(a===b)continue;
    const key=a<b?[a,b].join('|'):[b,a].join('|');
    edges.set(key,(edges.get(key)||0)+(a<b?1:-1));
  }
  const outside=(k,j)=>k===pos.getComponent(0,j)||k===pos.getComponent(values.length/3-1,j);
  const bad=[...edges.entries()].filter(([key,n])=>{
    if(!n)return false;
    const [[x,z],[a,b]]=key.split('|').map(p=>p.split(',').map(Number));
    if(x===a&&outside(x,0)||z===b&&outside(z,2))return false;
    return true;
  });
  assert.equal(bad.length,0,'unpaired edge at '+st.id+' '+sections);
  let area=0;
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    const cross=(pos.getZ(b)-pos.getZ(a))*(pos.getX(c)-pos.getX(a))-
      (pos.getZ(c)-pos.getZ(a))*(pos.getX(b)-pos.getX(a));
    assert.ok(cross>=-.002,'folded cut, '+st.id);
    area+=cross/2;
  }
  assert.ok(Math.abs(area/(step*(w-1))**2-1)<.00003,'hole in '+st.id);
  for(let u=-11.51;u<11;u+=.47)for(let v=-9.27;v<11;v+=.513){
    const x=st.stationX+st.cos*u+st.sin*v,z=st.stationZ-st.sin*u+st.cos*v;
    ray.ray.origin.set(x,st.stationY+32,z);
    const hit=ray.intersectObject(mesh,false)[0];
    assert.ok(hit,st.id+' unsealed station');
    const delta=Math.abs(hit.point.y-terrainHeight(world,x,z,step));
    error=Math.max(error,delta);
    assert.ok(delta<.002,st.id+' floor error '+delta);
    if(Math.abs(u)<6.44&&v>=-5.66&&v<4.55){
      assert.ok(Math.abs(snow(x,z)-(st.stationY-(st.dock?0:.004)))<.001,st.id+' snow protrusion');
      assert.ok(hit.point.y<st.stationY-.17,st.id+' foundation');
    }
    checks++;
  }
}
console.log(checks+' platform ray tests, '+world.stations.length+' stations, four terrain settings, max error '+(error*1000).toFixed(2)+' mm');
