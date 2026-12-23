import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {buildRider} from './test-rider.mjs';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry,buildSafetyNetting} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {liftRoutes,rideLift} from '../sim/js/lift-path.js';
import {collectTrees,fitLiftClearings} from '../sim/js/winter-forest.js';
import {TREE_SPECIES} from '../sim/js/rime-trees.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {SnowPools} from '../sim/js/resort-snow.js';
import {buildVillage} from '../sim/js/beimei-village.js';
import {Tour,tourStops} from '../sim/js/tour.js';
import {NpcSkiersSystem} from '../sim/js/npc-skiers.js';

const world=readWorld();
let step=8;
world.queryNearbyNets=buildSafetyNetting(new T.Scene(),world).queryNearbyNets;
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>step);
const routes=liftRoutes(world),trees=collectTrees(world);
fitLiftClearings(trees,world,routes);
for(const t of trees){
  t.radius=.44*t.width*TREE_SPECIES[t.species].width;
  t.top=Math.max(world.snowHeight(t.x,t.z),t.y)+t.height*TREE_SPECIES[t.species].height;
}
const object=()=>new T.Group(),point=()=>new T.Vector3();
const cameras=[[1920,1080],[700,700],[320,568],[390,844],[360,810],[1024,768],[344,948],[844,390]];
const camera=new T.PerspectiveCamera(56,16/9,.65,26000);
const npc=new NpcSkiersSystem(new T.Scene(),world),ghost={pbMesh:object(),challengerMesh:object()};
const spray={clear(){},update(dt,p){assert.ok(dt>=0&&Number.isFinite(p.speed))}};
const lifts={routes,cars:routes.map(route=>({route,grip:point(),dir:point(),seats:[]}))};
const data={world,camera,lifts,npc,ghost,spray,effects:object(),ribbon:{clear(){},update(){}}};

const [a,,,b]=world.heroTrail.points;
const front=point().fromArray(b).sub(point().fromArray(a));
front.y=0;front.normalize();
const chalet=world.summitCafe=object();
chalet.position.fromArray(a).addScaledVector(front,16.5).add(new T.Vector3(-front.z,0,front.x).multiplyScalar(25.5));
chalet.position.y=world.getHeight(chalet.position.x,chalet.position.z);
chalet.rotation.y=Math.atan2(front.z,-front.x)-.14;
const fox=world.snowFox=object();
fox.position.fromArray(a).addScaledVector(front,6).add(new T.Vector3(-front.z,0,front.x).multiplyScalar(13.5));
fox.position.y=world.snowHeight(fox.position.x,fox.position.z)-.146;
fox.rotation.y=Math.atan2(front.z,-front.x)-.45;
const site=name=>world.manifest.landmarks.find(o=>o.id===name);
const lodge=world.olympicLodge=object(),base=site('olympic-lodge');
lodge.position.set(base.x+36,world.getHeight(base.x+36,base.z-28),base.z-28);
lodge.rotation.y=-.35;
world.beimeiVillage=buildVillage(world,site('beimei-village'),createMountainLight().uniforms,new SnowPools());

let total=0,closest=Infinity,nearest=Infinity,widest=0;
const v=point(),clip=point();
const kits={ski:await buildRider('ski'),snowboard:await buildRider('snowboard')};
for(const stop of tourStops)for(const board of stop.shot?['ski','snowboard']:['snowboard']){
  let widestX=0,widestY=0,tag='',minTree=Infinity,gap=Infinity,air=0;
  const rider=kits[board],rig=rider.skiRig||rider.snowboardRig;
  const tour=new Tour({...data,rider});
  function project(p,what,pad=0){
    clip.copy(p).project(camera);
    const x=Math.abs(clip.x)+pad;
    if(x>widestX){widestX=x;tag=what+'@'+tour.progress.toFixed(2)+'/'+camera.aspect.toFixed(2)}
    widestY=Math.max(widestY,Math.abs(clip.y)+pad);
    assert.ok(clip.z<1&&clip.z>0);
  }
  for(const segments of [128,64,48,32]){
    step=1024/segments;
    tour.open(stop.id,{pause:false});
    assert.ok(!ghost.pbMesh.visible&&!ghost.challengerMesh.visible);
    if(stop.shot){
      assert.equal(tour.run.impacts,0);
      assert.ok(tour.run.minSpeed>1);
    }
    const n=Math.ceil(stop.duration*30);
    let nearby=null;
    for(let frame=0;frame<=n;frame++){
      const dt=frame===0?0:stop.duration/n;
      tour.step(dt,1,true);
      if(tour.trip){
        const {car,time}=tour.trip;
        rideLift(car.route,time,car.grip,car.dir);
      }
      if(tour.guest){
        const a=tour.guest.skier;
        assert.equal(a.table.tr.id,stop.route);
        assert.equal(a.detail,true);
        air=Math.max(air,a.hop);
      }
      if(tour.run){
        rider.root.updateMatrixWorld(true);
        air=Math.max(air,rider.contact.air);
      }
      for(const [width,height] of cameras){
        camera.aspect=width/height;
        tour.aim(width,height);
        camera.updateMatrixWorld();
        total++;
        const {x,y,z}=camera.position;
        if(!nearby)nearby=trees.filter(t=>Math.hypot(t.x-x,t.z-z)<190);
        gap=Math.min(gap,y-world.snowHeight(x,z));
        if(frame%5===0)for(const t of nearby){
          if(y>t.top+minTree)continue;
          minTree=Math.min(minTree,Math.max(y-t.top,Math.hypot(t.x-x,t.z-z)-t.radius));
        }
        if(tour.guest){
          const a=tour.guest.skier,c=a.contact;
          v.copy(c.center);
          v.y+=a.hop+1.69;
          project(v,'helmet');
          for(const sign of [-1,1]){
            v.copy(c.center).addScaledVector(c.forward,sign*(a.isSki?.94:.81));
            v.y+=a.hop;
            project(v,'tail');
          }
        }
        if(tour.run){
          for(const name of ['head','hand_L','hand_R','hips']){
            rig.bones[name].getWorldPosition(v);
            if(name==='head')v.y+=.21;
            project(v,name);
          }
          for(const side of [-1,1])for(const depth of [-1,1]){
            const m=rig.bones.board_root.matrixWorld;
            project(v.set(.186*side,.041,depth*(board==='ski' ? .91 : .824)).applyMatrix4(m),'board');
          }
          for(const p of rider.poleSet?.poles||[])project(p.tip,'pole',.018);
        }
      }
    }
    assert.ok(tour.progress>.999);
    const progress=tour.progress;
    const guestPos=tour.guest?.skier.contact.center.clone();
    tour.paused=true;
    assert.equal(tour.step(.1,1,false),0);
    assert.equal(tour.progress,progress);
    if(guestPos)assert.ok(guestPos.equals(tour.guest.skier.contact.center));
    tour.paused=false;
    tour.step(.1,1,false);
    assert.notEqual(tour.stop,stop);
    tour.close();
    assert.ok(!tour.active&&ghost.pbMesh.visible&&ghost.challengerMesh.visible);
  }
  if(stop.shot?.kind==='air')assert.ok(air>1);
  if(stop.id==='freestyle')assert.ok(air>.72);
  console.log(stop.id,board,...[gap,minTree,widestX,widestY].map(x=>x.toFixed(3)),tag);
  widest=Math.max(widest,widestX,widestY);
  closest=Math.min(closest,gap);
  nearest=Math.min(nearest,minTree);
}
// A direct link may start in the air. A skier previously disabled in
// normal play must not leave the preview empty or persist after exiting.
npc.setEnabled(false);
const portrait=new Tour({...data,rider:kits.snowboard});
portrait.open('freestyle',{pause:true,progress:.513});
portrait.step(0,1,false);
assert.ok(portrait.guest.skier.hop>.45&&npc.group.visible);
assert.ok(portrait.guest.skier.grabbing);
portrait.choose(tourStops.findIndex(s=>s.id==='edges'));
portrait.step(0,1,false);
assert.ok(portrait.guest.skier.isSki&&npc.group.visible);
portrait.close();
assert.ok(!npc.enabled&&!npc.group.visible);
console.log(total,'views, closest snow',closest,'tree',nearest,'max absolute NDC',widest);
assert.ok(closest>.32&&nearest>.2&&widest<.992);
