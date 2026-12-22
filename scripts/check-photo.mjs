import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {buildRider} from './test-rider.mjs';
import {tourRun} from '../sim/js/tour-run.js';
import {tourStops} from '../sim/js/tour.js';
import {PhotoLens,formats,photoSize,visorCenter} from '../sim/js/photo-lens.js';
import {readWorld} from './terrain/read-world.mjs';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';

const world=readWorld();
world.snowHeight=snowHeightSampler(world,buildPisteGeometry(world),()=>8);
const v=()=>new T.Vector3(),subject=v(),aim=v(),offAxis=v(),far=v(),p=v(),q=v(),at=v();
const lens=new PhotoLens(world),camera=new T.PerspectiveCamera(46,16/9,.65,26000);
const sample=new T.PerspectiveCamera();
let count=0,error=0,minGap=Infinity,spread=0;
for(const route of world.featuredTrails){
  const [a,b]=route.points.slice(5,7);
  const yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);
  subject.fromArray(a);
  subject.y=world.snowHeight(a[0],a[2])+.825;
  camera.position.copy(subject).add(new T.Vector3(-6,4,3));
  camera.lookAt(subject);
  camera.updateMatrixWorld();
  const before=camera.matrixWorld.clone();
  for(const seat of [false,true]){
    lens.open(camera,subject,{heading:yaw,seat,rider:!seat});
    for(const [,ratio] of formats)for(let j=0;j<4;j++){
      lens.preset(j);
      lens.rotate(j*.714,-j*.15);
      lens.pan(.116,-.047);
      lens.tilt=j*3-7;
      for(const mm of [18,41,108,135]){
        lens.mm=mm;
        const [w,h]=photoSize(ratio||1.326,3840);
        assert.ok(w*h<=8403200&&Math.max(w,h)<=3840);
        lens.prepare(w/h);
        lens.sample(sample,w,h);
        const center=sample.position;
        aim.set(0,0,-lens.focus).applyMatrix4(sample.matrixWorld);
        offAxis.set(.22,.165,-lens.focus).applyMatrix4(sample.matrixWorld);
        far.set(0,0,-lens.focus*6).applyMatrix4(sample.matrixWorld);
        p.copy(offAxis).project(sample);
        q.copy(far).project(sample);
        if(j===0&&mm===18&&!seat)assert.ok(center.distanceTo(camera.position)<1e-4);
        for(let i=0;i<37;i++){
          lens.sample(sample,w,h,i,37,1.4);
          at.copy(offAxis).project(sample);
          error=Math.max(error,Math.hypot((p.x-at.x)*w/2,(p.y-at.y)*h/2));
          at.copy(aim).project(sample);
          assert.ok(Math.abs(at.x-lens.shift.x*2)<1e-9&&Math.abs(at.y+lens.shift.y*2)<1e-9);
          at.copy(far).project(sample);
          spread=Math.max(spread,Math.hypot((q.x-at.x)*w/2,(q.y-at.y)*h/2));
          if(!seat)minGap=Math.min(minGap,center.y-world.snowHeight(center.x,center.z));
          count++;
        }
      }
    }
  }
  assert.ok(before.equals(camera.matrixWorld));
}
console.log(count,'samples, focus error',error,'px, largest blur',spread,'px, ground clearance',minGap);
assert.ok(error<.001&&spread>5&&minGap>.17);

// The exact GLB face shield must stay on the plane even in a compressed grab.
let poses=0;
for(const board of ['snowboard','ski']){
  const rider=await buildRider(board);
  const rig=rider.skiRig||rider.snowboardRig;
  for(const stop of tourStops.filter(s=>s.shot)){
    const run=tourRun(world,{...stop.shot,route:stop.route},board);
    rider.snapRig(run.sample(0));
    for(let i=1;i<=121;i++){
      const p=run.sample(i/30);
      rider.update(p,world,1/30);
      rider.root.updateMatrixWorld(true);
      const glasses=visorCenter(rig);
      assert.ok(glasses&&glasses.distanceTo(rig.bones.head.getWorldPosition(v()))<.32);
      subject.copy(rider.root.position);subject.y+=p.isGrabbing ? .56 : .82;
      lens.open(camera,subject,{heading:p.heading,rider:true,targets:[glasses,rider.root.position]});
      lens.preset(i%3+1);
      for(const aspect of [.5625,1.77778]){
        lens.prepare(aspect);
        const d=glasses.clone().applyMatrix4(lens.camera.matrixWorldInverse);
        assert.ok(Math.abs(d.z+lens.focus)<1e-6);
        poses++;
      }
    }
  }
}
console.log(poses,'fitted visor focal planes');
