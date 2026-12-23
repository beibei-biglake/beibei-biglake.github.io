// node scripts/check-outcrops.mjs — verify the visual surface, including the
// transition fans and chunk boundaries, against the runtime contact sampler.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {pisteBoundaries} from '../sim/js/piste-boundaries.js';
import {surveyShoulders} from '../sim/js/piste-shoulders.js';
import {surveyBanks,refineBankMesh} from '../sim/js/rock-banks.js';
import {surveyOutcrops,createOutcrops} from '../sim/js/outcrops.js';
import {terrainHeight} from '../sim/js/snow-contact.js';
import {collectTrees} from '../sim/js/winter-forest.js';
import {readWorld} from './terrain/read-world.mjs';

const world=readWorld();
const trees=collectTrees(world).map(t=>[t.x,t.z,t.width,t.height,t.species]);
world.banks=surveyBanks(world,128);
assert.deepEqual(collectTrees(world).map(t=>[t.x,t.z,t.width,t.height,t.species]),trees);
const edgeHeights=new Map();
let faces=0,checks=0,worst=0;
function chunk(cx,cz){
  const rawCount=129*129;
  const ox=cx*1024-4096,oz=cz*1024-4096;
  const geo=new T.BufferGeometry();
  for(const [attr,size] of [['position',3],['normal',3],['color',3],['uv',2]]){
    geo.setAttribute(attr,new T.BufferAttribute(new Float32Array(rawCount*size),size));
  }
  for(let i=0;i<rawCount;i++){
    const x=ox+(i%129)*8,z=oz+Math.floor(i/129)*8;
    geo.attributes.position.setXYZ(i,x,world.renderHeight(x,z),z);
    geo.attributes.normal.setXYZ(i,0,1,0);
  }
  refineBankMesh(geo,world.banks,cx,cz);
  if(!geo.index)return;
  const v=geo.attributes.position.array,idx=geo.index.array;
  assert.equal(idx.length%3,0);
  assert.ok(idx.every(i=>i<v.length/3));
  for(const a of Object.values(geo.attributes))assert.ok(a.array.every(Number.isFinite));
  const codes=new Uint32Array(v.length/3),opened=new Set();
  const used=new Set(idx);
  // Fan centres lie on a third-metre lattice. IDs are exact integers.
  for(let i=0;i<v.length;i+=3){
    if(!used.has(i/3))continue;
    const x=Math.round((v[i]-ox)*3),z=Math.round((v[i+2]-oz)*3);
    codes[i/3]=x+3073*z;
    if(x===0||z===0||x===3072||z===3072){
      const key=(v[i]+4096)*8193+v[i+2]+4096;
      if(edgeHeights.has(key))assert.ok(Math.abs(edgeHeights.get(key)-v[i+1])<.00015,[cx,cz,v[i],v[i+2],edgeHeights.get(key),v[i+1]]);
      else edgeHeights.set(key,v[i+1]);
    }
  }
  const base=3073**2;
  function edge(u,v){
    if(!opened.delete(v*base+u)){
      assert.ok(!opened.has(u*base+v));
      opened.add(u*base+v);
    }
  }
  let area=0;
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
    const det=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]);
    assert.ok(det>0);
    area+=det*.5;faces++;
    const A=codes[idx[i]],B=codes[idx[i+1]],C=codes[idx[i+2]];
    edge(A,B);edge(B,C);edge(C,A);
    if(a<rawCount*3 && b<rawCount*3 && c<rawCount*3)continue;
    const x=(v[a]+v[b]+v[c])/3,z=(v[a+2]+v[b+2]+v[c+2])/3;
    const y=(v[a+1]+v[b+1]+v[c+1])/3;
    const diff=Math.abs(y-terrainHeight(world,x,z,8));
    worst=Math.max(worst,diff);checks++;
    if(diff>.001)assert.fail('Collision height disagreement '+[cx,cz,x,z,diff]);
  }
  assert.ok(Math.abs(area-1024*1024)<.001);
  for(const key of opened){
    const a=Math.floor(key/base),b=key%base;
    const u=a%3073,w=b%3073,v=(a-u)/3073,t=(b-w)/3073;
    assert.ok((u===w&&(u===0||u===3072))||(v===t&&(v===0||v===3072)),'Open internal seam');
  }
}
for(let z=0;z<8;z++)for(let x=0;x<8;x++)chunk(x,z);
assert.ok(checks>world.banks.count*32);
console.log('Bank cells',world.banks.count,'checked faces',faces,'refined centroids',checks,'max error (m)',worst);

const file=readFileSync(new URL('../sim/models/granite-ledges.glb',import.meta.url));
const {scene:ledges}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
ledges.updateMatrixWorld(true);
const parts=[];
for(const name of ['Shelf0','Shelf1','Shelf2','Shelf3','Talus0','Talus1','Talus2']){
  const mesh=ledges.getObjectByName(name);
  const g=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
  g.computeBoundingBox();
  assert.ok(g.index.count<6400);
  const {position,normal,color}=g.attributes;
  assert.ok(position.array.every(x=>Number.isFinite(x)&&Math.abs(x)<5));
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(color.count===position.count);
  let snow=0;
  for(let j=0;j<color.count;j++)snow+=+(color.getY(j)>.5);
  assert.ok(snow>90&&snow<color.count*.75);
  const far=ledges.getObjectByName(name+'Far');
  const flat=far.geometry.clone().applyMatrix4(far.matrixWorld);
  flat.computeBoundingBox();
  assert.ok(flat.attributes.color);
  assert.ok(flat.index.count<g.index.count*.24);
  for(const corner of ['min','max'])assert.ok(g.boundingBox[corner].distanceTo(flat.boundingBox[corner])<.15);
  parts.push(g);
}
const v=new T.Vector3();
let seg=128;
const sc=new T.Scene(),slots={ledges,granite:[new T.Texture(),new T.Texture()]};
const system=createOutcrops(sc,world,slots,{},()=>seg);
const camera=new T.PerspectiveCamera(57,16/9,.18,26000);
const {spans}=pisteBoundaries(world);
for(seg of [128,64,48,32]){
  if(seg!==128)world.banks=surveyBanks(world,seg);
  world.shoulders=surveyShoulders(world,spans,seg);
  const step=1024/seg;
  const {grid,counts}=surveyOutcrops(world,seg);
  const total=counts.reduce((a,b)=>a+b);
  assert.ok(total>4000&&total<18000);
  let peak=0;
  for(const cluster of grid.values())for(const {position:p,index,matrix} of cluster){
    assert.ok(matrix.determinant()>.001);
    assert.ok(world.getSurfaceInfo(p.x,p.z).piste<.02);
    assert.equal(p.y,terrainHeight(world,p.x,p.z,step));
    let bottom=Infinity;
    const att=parts[index].attributes.position;
    for(let j=0;j<att.count;j+=31){
      v.fromBufferAttribute(att,j).applyMatrix4(matrix);
      bottom=Math.min(bottom,v.y-terrainHeight(world,v.x,v.z,step));
      if(bottom<-.05)break;
    }
    assert.ok(bottom<=.001,'Floating rock at '+[p.x,p.z]);
  }
  for(const line of world.featuredTrails){
    for(let j=0;j<line.points.length-1;j+=15){
      const [x,y,z]=line.points[j];
      camera.position.set(x,y+2.4,z);
      camera.lookAt(...line.points[j+1]);
      camera.updateMatrixWorld();
      system.select(camera,true);
      peak=Math.max(peak,system.stats.faces);
      assert.equal(system.stats.total,total);
      for(const batch of system.group.children){
        assert.ok(batch.count<=batch.instanceMatrix.count);
        assert.equal(batch.visible,batch.count>0);
      }
    }
  }
  assert.ok(peak>0&&peak<(seg===128?520000:seg===64?401000:seg===48?285000:170000));
  console.log(seg,total,'anchored outcrops, peak faces',peak);
}
