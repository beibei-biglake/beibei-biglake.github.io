// Exercises the real 14,000-tree placement file and 11 main routes at all
// four quality settings. The camera changes between buttons, runs, and maps.
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import { readWorld } from './terrain/read-world.mjs';
import { createWinterForest, collectTrees } from '../sim/js/winter-forest.js';
import { createMountainLight } from '../sim/js/mountain-light.js';
import { TREE_SPECIES, growTree } from '../sim/js/rime-trees.js';

for(let i=0;i<TREE_SPECIES.length;i++){
  const close=growTree(i,true), mid=growTree(i,false);
  for(const geo of [close,mid,close.userData.sprays].filter(Boolean)){
    for(const att of Object.values(geo.attributes)){
      assert.ok(att.array.every(Number.isFinite),geo.name);
      assert.equal(att.count,geo.attributes.position.count);
    }
    assert.ok(geo.index.array.every(n=>n<geo.attributes.position.count));
    assert.ok(geo.index.count%3===0);
  }
  assert.ok(close.index.count>mid.index.count);
  assert.ok(close.boundingBox.min.y<=-1 && mid.boundingBox.min.y<=-1);
  assert.ok(Math.abs(close.boundingBox.max.y-mid.boundingBox.max.y)<1.5);
}
const world=readWorld();
const placements=collectTrees(world);
assert.equal(world.treeCount,14000);
for (let i=0;i<world.treeCount;i++){
  const t=placements[i],j=5*i;
  assert.equal(t.x,world.trees[j]);
  assert.equal(t.z,world.trees[j+2]);
  assert.equal(t.angle,world.trees[j+4]);
}
for (const t of placements.slice(world.treeCount)) {
  assert.ok(world.getSurfaceInfo(t.x,t.z).piste<=.04);
}
const scene=new T.Scene(), camera=new T.PerspectiveCamera(58,16/9,.65,26000);
const light=createMountainLight();
const forestTextures={crowns:new T.Texture(),needles:new T.Texture()};
let segments=128;
world.snowHeight=world.getHeight;
const forest=createWinterForest(scene,world,{forestTextures},light.uniforms,()=>segments);
const {group,stats}=forest;
const meshes=group.children.filter(m=>m.isInstancedMesh);
const m=new T.Matrix4();
assert.ok(stats.remote>placements.length);
console.log(placements.length,'placed trees including',world.treeCount,'colliders');
for(segments of [128,64,48,32]){
  let peakNear=0,peakMid=0,peakCount=0,peakTris=0;
  let views=0;
  const run=(x,y,z,tx,ty,tz)=>{
    camera.position.set(x,y,z);
    camera.lookAt(tx,ty,tz);
    camera.updateMatrixWorld(true);
    forest.select(camera,segments!==32);
    let tris=0;
    for (const inst of meshes){
      assert.ok(inst.count<inst.instanceMatrix.count,inst.name);
      assert.equal(inst.visible,inst.count>0);
      if(!inst.count) continue;
      tris+=inst.count*(inst.geometry.index.count/3);
      if(views%79===0) {
        for (let k=0;k<inst.count;k++) {
          inst.getMatrixAt(k,m);
          assert.ok(m.elements.every(Number.isFinite));
          assert.ok(m.determinant()>0);
          const c=inst.geometry.attributes.coverage;
          if(c) assert.ok(Math.abs(c.getX(k))<=1);
        }
      }
      peakCount=Math.max(peakCount,inst.count);
    }
    if(segments===32)assert.equal(stats.near,0);
    peakNear=Math.max(peakNear,stats.near);
    peakMid=Math.max(peakMid,stats.mid);
    peakTris=Math.max(peakTris,tris);
    views++;
  };
  for (const {points} of world.featuredTrails) {
    for(let i=0;i<points.length-1;i+=3) {
      const [x,y,z]=points[i],[a,b,c]=points[i+1];
      run(x,y+2.5,z,a,b+1.65,c);
      run(x,y+2.5,z,x+(z-c),y+3.5,z+(a-x));
    }
  }
  // The summit sandbox has no near meshes. Return to a tree root and
  // ensure the right base is resampled on a quality change.
  run(0,6400,0,0,0,0);
  assert.equal(stats.near+stats.mid,0);
  const t=placements[0];
  run(t.x,t.y+1.2,t.z-4,t.x,t.y+1.5,t.z);
  assert.ok(stats.near+stats.mid>0);
  assert.ok(peakCount<500);
  console.log(segments,views,'views | peak close/mid',peakNear,peakMid,'max batch',peakCount,'max 3D tree triangles',peakTris);
}
