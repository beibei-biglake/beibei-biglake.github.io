import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {createSpindrift,driftSite,fitStream} from '../sim/js/spindrift.js';
import {createMountainLight} from '../sim/js/mountain-light.js';

const world=readWorld();
let segments=128;
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>1024/segments);
const light=createMountainLight(null,{uCloudSteps:{value:40}}).uniforms;
const {mesh,select,stats,refit}=createSpindrift(world,light,{uCloudNoise:{value:null}});
const cam=new T.PerspectiveCamera(61,16/9,.08,22000),clip=new T.Frustum();
const profile=mesh.material.uniforms.uProfiles.value;
function visit(trail,i,t){
  const [x,y,z]=trail.points[i],[a,b,c]=trail.points[i+1];
  cam.position.set(x,y+1.9,z);
  cam.lookAt(a,b+2,c);
  cam.updateMatrixWorld();
  clip.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  select(cam.position,clip,t,segments);
  assert.equal(mesh.visible,stats.visible>0);
  if(mesh.visible)assert.equal(mesh.geometry.instanceCount,stats.visible);
  return stats.visible;
}
const summary=[];
let count=0,maxError=0;
for(segments of [128,64,48,32]){
  refit();
  light.uSnowfall.value=0;
  let active=0,peak=0;
  for(const trail of world.trails.slice(0,10)){
    let upper=0;
    for(let i=0;i<trail.points.length-1;i+=4){
      const n=visit(trail,i,i);
      if(n)active++;
      if(i<13)upper+=n;
      peak=Math.max(peak,n);
      assert.ok(n<mesh.geometry.attributes.stream.count);
      if(segments<48)assert.equal(n,0);
    }
    if(segments>=48&&trail.points[0][1]>1060)assert.ok(upper>15,trail.id);
  }
  summary.push({segments,active,peak});
  if(segments===32)continue;
  visit(world.heroTrail,5,0);
  let version=profile.version;
  visit(world.heroTrail,5,4);
  assert.equal(profile.version,version);
  for(const trail of world.trails.slice(0,10)){
    for(let n=0;n<trail.points.length-1;n+=14){
      const [x,,z]=trail.points[n];
      const i=Math.floor(x/12),k=Math.floor(z/12);
      const site=driftSite(world,i,k);
      if(!site)continue;
      const points=fitStream(world,site);
      assert.ok(site.exposure>0);
      for(let j=0;j<=12;j++)for(let r=-1;r<=1;r++){
        const along=(j-6)*2;
        const h=world.snowHeight(site.x+along*site.dx-r*3.56*site.dz,site.z+along*site.dz+r*3.56*site.dx);
        maxError=Math.max(maxError,Math.abs(h-points[3*j+r+1]));
        count++;
      }
    }
  }
  cam.position.y=2880;
  select(cam.position,clip,9,segments);
  assert.equal(mesh.visible,false);
  light.uCloudSteps.value=0;
  assert.equal(visit(world.heroTrail,8,3),0);
  light.uCloudSteps.value=40;
  light.uSnowfall.value=1;
  assert.ok(visit(world.heroTrail,8,4)>0);
}
assert.ok(count>6000&&maxError<.00008);
console.log('Windblown snow on ten pistes',summary,{count,maxError});
