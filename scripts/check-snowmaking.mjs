import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildSafetyNetting,buildPisteGeometry} from '../sim/js/trail-assets.js';
import {surveyBanks} from '../sim/js/rock-banks.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {createWinterForest} from '../sim/js/winter-forest.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {liftRoutes} from '../sim/js/lift-path.js';
import {barrel,createSnowmaking,netClearance} from '../sim/js/snowmaking.js';
import {createAirborne,jetTravel,powerAt} from '../sim/js/airborne.js';
import {ATMOSPHERE_PRESETS} from '../sim/js/atmosphere.js';
import {sampleWind} from '../sim/js/mountain-wind.js';
import {createSnowSurface} from '../sim/js/snow-surface.js';

const world=readWorld(),scene=new T.Scene();
const light=createMountainLight();
const snow=createSnowSurface();
const g=buildPisteGeometry(world);
let segs=128;
world.banks=surveyBanks(world,segs);
world.snowHeight=snowHeightSampler(world,g,()=>1024/segs);
const forest=createWinterForest(scene,world,null,light.uniforms,()=>segs);
const net=buildSafetyNetting(scene,world);
world.queryNearbyNets=net.queryNearbyNets;
const pylons=liftRoutes(world).flatMap(l=>l.towers);
const file=readFileSync(new URL('../sim/models/prop-snowgun.glb',import.meta.url));
const obj=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),'');
obj.scene.updateMatrixWorld(true);
const parts=[];
obj.scene.traverse(o=>{
  if(o.isMesh)parts.push({geometry:o.geometry.clone().applyMatrix4(o.matrixWorld),material:o.material});
});

// Check the measured nozzle plane against the actual GLB in model metres.
const axis=new T.Vector3(0,barrel.sine,barrel.cosine);
const tip=new T.Vector3(0,barrel.y,barrel.z);
const v=new T.Vector3(),center=new T.Vector3();
let points=0;
for(const {geometry} of parts){
  const {position}=geometry.attributes;
  for(let j=0;j<position.count;j++){
    v.fromBufferAttribute(position,j);
    const delta=v.dot(axis)-tip.dot(axis);
    assert.ok(delta<.001);
    if(Math.abs(delta)>.001)continue;
    center.add(v);points++;
    assert.ok(Math.abs(v.distanceTo(tip)-barrel.radius)<.032);
  }
}
assert.ok(points>99);
assert.ok(center.multiplyScalar(1/points).distanceTo(tip)<.001);

const system=createSnowmaking(world,parts,light.uniforms,forest,{pylons},snow);
const {guns}=system;
assert.ok(guns.length>70&&guns.length<170);
for(const tr of world.featuredTrails)if(!tr.isPark)assert.ok(guns.some(item=>item.trail===tr.id));
for(const {x,z} of guns){
  assert.ok(netClearance(world,x,z)>=1.56);
  assert.ok(!forest.obstructed(x,z,2.65));
  assert.ok(!pylons.some(p=>(p.x-x)**2+(p.z-z)**2<25));
  assert.ok(world.getSurfaceInfo(x,z).piste<.1);
}
const air=createAirborne(world,system,light.uniforms);
const camera=new T.PerspectiveCamera(53,16/9,.2,26000);
const frustum=new T.Frustum(),pv=new T.Matrix4();
const renderer={getDrawingBufferSize:out=>out.set(1280,720)};
const wind=new T.Vector3();
for(segs of [128,64,48,32]){
  if(segs!==128)world.banks=surveyBanks(world,segs);
  system.refit();
  let min=8,max=0;
  for(const a of guns){
    for(let k=0;k<24;k++){
      const angle=k*Math.PI/12;
      const y=world.snowHeight(a.x+.663*Math.sin(angle),a.z+.663*Math.cos(angle));
      assert.ok(y-a.y> -2.2&&y-a.y<.29,'Footing at '+[a.x,a.z]);
    }
    const {nozzle,jet,contact}=a;
    assert.ok(v.copy(tip).applyMatrix4(a.matrix).distanceTo(nozzle)<.001);
    assert.ok(v.copy(axis).transformDirection(a.matrix).distanceTo(jet)<.001);
    sampleWind(wind,nozzle.x,nozzle.y,nozzle.z,0);
    jetTravel(v,contact.age,jet,wind).add(nozzle);
    assert.ok(v.distanceTo(contact.point)<.003);
    assert.ok(Math.abs(v.y-world.snowHeight(v.x,v.z))<.003);
    assert.ok(Math.abs(contact.plane.dot(new T.Vector4(...v.sub(nozzle),1)))<.003);
    min=Math.min(min,contact.age);max=Math.max(max,contact.age);
  }
  assert.ok(min>1&&max<7);
  const started=[];
  for(const mode of ATMOSPHERE_PRESETS){
    light.setMode(mode);
    started.push(guns.filter(gun=>powerAt(gun,light.uniforms)>0).length);
    for(const gun of guns.filter(gun=>gun.number===0)){
      camera.position.copy(gun.nozzle).add(new T.Vector3(6,2,-2));
      camera.lookAt(gun.nozzle);camera.updateMatrixWorld();
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
      system.select(camera.position,frustum,42,segs);
      air.select(renderer,camera.position,frustum,42,segs);
      assert.ok(air.stats.jets>=1);
      assert.ok(snow.uniforms.uGunFoot.value.some(u=>u.x===gun.x&&u.y===gun.z&&u.z>0));
      for(const b of system.group.children)assert.ok(b.count>0&&b.count<=guns.length);
      for(const b of air.group.children){
        const geo=b.geometry;
        assert.ok(b.visible&&geo.instanceCount>0);
        for(const x of ['source','drive','landing']){
          const attr=geo.attributes[x];
          assert.ok(attr.count>=geo.instanceCount&&attr.array.every(Number.isFinite));
        }
      }
    }
  }
  assert.ok(started[0]<started[1]&&started[1]<started[2]);
  console.log(segs,guns.length,'snowmakers, day/morning/night running',started.join('/'),
    'time to surface',min.toFixed(2),max.toFixed(2),'s');
}
