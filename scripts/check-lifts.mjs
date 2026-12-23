import {seatGesture} from '../sim/js/seat-gestures.js';
import {readFile} from 'node:fs/promises';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {seatedPose} from '../sim/js/passengers.js';
import {rackFrames} from '../sim/js/ski-rack.js';
import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {readWorld} from './terrain/read-world.mjs';
import {createLiftSystem} from '../sim/js/lift-system.js';
import {rideLift,cabinPivot,sheaveRadius,swayFactor} from '../sim/js/lift-path.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {snowHeightSampler} from '../sim/js/snow-contact.js';
import {buildPisteGeometry} from '../sim/js/trail-assets.js';

const world=readWorld(), geo=buildPisteGeometry(world);
let step=8;
world.snowHeight=snowHeightSampler(world,geo,()=>step);
const scene=new T.Scene();
const lift=createLiftSystem(scene,world,null,createMountainLight().uniforms);
const {routes,cars,pylons}=lift;
const undercarriage=[];
for(const s of [-1,1]){
  for(const x of [-1.161,0,1.161])undercarriage.push(new T.Vector3(x,-.034-cabinPivot,s*1.095));
  undercarriage.push(new T.Vector3(-1.36,.154-cabinPivot,s*.634));
  undercarriage.push(new T.Vector3(-1.68,.75-cabinPivot,s*.671));
}
const chairEdges=[];
for(const x of [-2.1,-1.78,0,1.78,2.1])for(const z of [-.65,1.24]){
  chairEdges.push(new T.Vector3(x,-cabinPivot,z));
}
const rotation=new T.Euler(0,0,0,'YXZ'),pose=new T.Quaternion(),edge=new T.Vector3();
const p=new T.Vector3(),d=new T.Vector3(),last=new T.Vector3();
assert.equal(routes.length,world.lifts.filter(({points})=>Math.hypot(
  points[0][0]-points.at(-1)[0],points[0][2]-points.at(-1)[2])>=120).length);
assert.ok(cars.length>100 && pylons.length>=100);
let maxSpeed=0, minSpeed=Infinity, maxPivotError=0;
for(const r of routes){
  const origin=r.path[0].point;
  for(const q of [-1,0,1,2]){
    rideLift(r,q*r.seconds,p,d);
    assert.ok(p.distanceTo(origin)<1e-6,r.name+' loop');
  }
  for(const n of r.path){
    rideLift(r,n.seconds,p,d);
    assert.ok(p.distanceTo(n.point)<1e-6 && d.distanceTo(n.direction)<1e-6,r.name+' cable fit');
  }
  rideLift(r,0,last,d);
  const dt=.094;
  for(let t=dt;t<=r.seconds;t+=dt){
    rideLift(r,t,p,d);
    const speed=last.distanceTo(p)/dt;
    maxSpeed=Math.max(maxSpeed,speed);minSpeed=Math.min(minSpeed,speed);
    assert.ok(speed<r.cruise+.001 && speed>1.11 && Math.abs(d.length()-1)<1e-6,r.name+' velocity');
    last.copy(p);
  }
}
let time=0;
for(let i=0;i<135;i++){
  const dt=i<68?.016:6.69;
  lift.update(dt,time+=dt);
  for(const c of cars){
    const delta=p.set(0,cabinPivot,0).applyMatrix4(c.matrix).distanceTo(c.grip);
    maxPivotError=Math.max(maxPivotError,delta);
  }
}
assert.ok(maxPivotError<1e-6);
console.log(routes.length+' routes, '+pylons.length+' supports, '+cars.length+' cabins, pivot error '+maxPivotError.toExponential(2)+
  ' m, '+minSpeed.toFixed(2)+'–'+maxSpeed.toFixed(2)+' m/s');
for(const segs of [128,64,48,32]){
  step=1024/segs;
  let min=Infinity,place,count=0,corners=Infinity,cornerSite,dockMin=Infinity;
  const closeToDeck=(q,t)=>t.dock&&Math.hypot(q.x-t.x,q.z-t.z)<25;
  for(const r of routes){
    for(const t of r.towers){
      assert.ok(t.foot<=world.snowHeight(t.x,t.z),r.name+' footing');
    }
    for(let i=1;i<r.path.length;i++){
      const a=r.path[i-1],b=r.path[i],n=Math.ceil((b.distance-a.distance)/1.25);
      for(let j=0;j<n;j++){
        p.lerpVectors(a.point,b.point,j/n);
        d.lerpVectors(a.direction,b.direction,j/n);
        const yaw=Math.atan2(d.x,d.z);
        const platform=closeToDeck(p,r.towers[0])||closeToDeck(p,r.towers.at(-1));
        const sway=swayFactor(r,T.MathUtils.lerp(a.speed,b.speed,j/n));
        for(const sign of [-1,1]){
          pose.setFromEuler(rotation.set(.054*sign*sway,yaw,.081*sign*sway));
          for(const q of r.chair?chairEdges:undercarriage){
            edge.copy(q).applyQuaternion(pose).add(p);
            const gap=edge.y-world.snowHeight(edge.x,edge.z);
            if(platform)dockMin=Math.min(dockMin,gap);
            else if(gap<corners){
              corners=gap;
              cornerSite=[r.name,i,Math.round(p.x),Math.round(p.z),q.toArray()];
            }
          }
        }
        const clear=p.y-cabinPivot-world.snowHeight(p.x,p.z);
        assert.ok(Number.isFinite(clear));
        count++;
        if(platform)assert.ok(clear>.135,r.name+' boarding ramp');
        else if(clear<min){min=clear;place=[r.name,Math.round(p.x),Math.round(p.z)]}
      }
    }
  }
  console.log(segs+' segments, '+count+' tests, minimum cabin center clearance '+min.toFixed(2)+' m at '+place);
  console.log('Minimum under floor edges and rack',corners.toFixed(3),cornerSite);
  console.log('Lowest corner in loading or unloading run',dockMin.toFixed(3));
  assert.ok(dockMin>.08&&dockMin<.15);
  assert.ok(min>5.5);
  assert.ok(corners>5.5);
}

// Put the hull beneath each of the four wheel pairs on both sides of
// every intermediate support. Check both extreme lean and pitch angles.
const roof=new T.Box3(new T.Vector3(-1.25,-.04,-1.114),new T.Vector3(1.241,2.23,1.114));
const mount=new T.Box3(new T.Vector3(-.69,2.19,-.361),new T.Vector3(.434,2.482,.361));
const skis=new T.Box3(new T.Vector3(-1.77,.12,-.729),new T.Vector3(-1.108,2.171,.729));
const center=new T.Vector3(),axis=new T.Vector3();
let rollerGap=Infinity,checks=0;
for(const r of routes)for(const tower of r.towers){
  for(const [i,trucks] of tower.rollerFrames.entries()){
    const start=r.path[tower.saddles[i]].seconds;
    for(const wheel of trucks.wheels){
      center.setFromMatrixPosition(wheel);
      for(let t=-.91;t<.91;t+=.013){
        rideLift(r,start+t,p,d);
        const yaw=Math.atan2(d.x,d.z);
        for(const sign of [-1,1])for(const slope of [-1,1]){
          pose.setFromEuler(rotation.set(slope*.054,yaw,.081*sign)).invert();
          axis.copy(center).sub(p).applyQuaternion(pose);
          axis.y+=cabinPivot;
          const margin=Math.min(roof.distanceToPoint(axis),mount.distanceToPoint(axis),skis.distanceToPoint(axis));
          rollerGap=Math.min(rollerGap,margin-sheaveRadius-.044);
          checks++;
        }
      }
    }
  }
}
console.log('Roller checks',checks,'minimum roof or equipment gap',rollerGap.toFixed(3));
assert.ok(rollerGap>.05);

// Test the fitted, seated geometry, not an estimate of a rider capsule.
async function rider(name){
  const bytes=await readFile(new URL('../sim/models/'+name+'.glb',import.meta.url));
  const {scene}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  scene.updateMatrixWorld(true);
  let mesh;
  scene.traverse(o=>{if(o.isMesh)mesh=o;});
  return mesh;
}
const source=await rider('rider-ski'),low=await rider('npc-ski');
for(const mesh of [source,low]){
  const body=seatedPose(source,mesh.geometry);
  checkGesture(body);
  const {min,max}=body.boundingBox;
  assert.ok(min.x>-.324&&max.x<.324,'adjacent elbows');
  assert.ok(min.y>=.197&&min.y<.25&&max.y<1.787,'floor or overhead rail');
  assert.ok(max.z<.664&&min.z>-.33,'knees or backrest');
  assert.ok(body.attributes.normal.array.every(Number.isFinite));
  console.log('Seated model',body.index.count/3,'triangles, nearest floor gap',(min.y-.197).toFixed(3));
}
assert.equal(lift.parked.length,world.liftExits.length);
const ids=new Set();
for(const c of [...cars,...lift.parked]){
  assert.equal(new Set(c.seats.map(s=>s.index)).size,c.seats.length);
  assert.ok(c.seats.length<=6);
  assert.ok(!ids.has(c.badge));
  ids.add(c.badge);
}
for(const c of lift.parked){
  const st=world.liftExits.find(x=>x.liftCode[0]===c.route.name);
  assert.ok(Math.abs(c.grip.y-st.stationY-3.567)<1e-6);
  for(const s of [-1,1]){
    const corner=p.set(1.149,0,1.076*s).applyMatrix4(c.matrix);
    const across=(corner.x-st.stationX)*st.cos-(corner.z-st.stationZ)*st.sin;
    assert.ok(across<-2.399,'exit obstructed');
  }
}
for(const type of [true,false])for(const side of [-1,1]){
  for(const frame of rackFrames(type,side,3)){
    const h=type ? .841 : .826;
    p.set(0,0,-h).applyMatrix4(frame);
    d.set(0,0,h).applyMatrix4(frame);
    assert.ok(Math.abs(p.x+1.26)<.001&&Math.abs(p.y-.387)<.001,'rack socket');
    assert.ok(d.x> -1.65&&d.x< -1.365&&d.y<2.181,'ski overhang');
  }
}
console.log(ids.size+' unique serials, '+lift.parked.length+' clear doorways');

// Evaluate sleeve articulation at 60 Hz on the original bone weights.
// Opposing riders sit 1.328 m apart. Adjacent centres are 648 mm apart.
function checkGesture(body){
  const {sleeve,position}=body.attributes;
  const control=new T.Vector4();
  const S=new T.Vector3(.213,1.2584,.0382),E=new T.Vector3(.2087,.9562,.1001);
  const W=new T.Vector3(.1029,.9213,.3606);
  const X=new T.Vector3(1,0,0),Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
  const visor=new T.Box3(new T.Vector3(-.166,1.397,-.119),new T.Vector3(.166,1.679,.244));
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),p=a.clone(),target=a.clone();
  let width=0,forward=0,clear=Infinity,peak=0,count=0;
  const hands=[];
  for(let i=0;i<position.count;i++)if(sleeve.getX(i)+sleeve.getY(i)+sleeve.getZ(i)>0)hands.push(i);
  const upper=new T.Quaternion(),fore=upper.clone(),spin=upper.clone(),palm=upper.clone();
  const elbow=E.clone(),wrist=W.clone();
  for(const arm of [-1,1])for(const wave of [true,false]){
    const seat={arm,wave,offset:0};
    for(let frame=0;frame<=212;frame++){
      seatGesture(control,seat,frame/60);
      upper.setFromAxisAngle(X,-Math.abs(control.x));
      fore.setFromAxisAngle(X,-control.y).multiply(spin.setFromAxisAngle(Y,control.z));
      palm.setFromAxisAngle(Z,-control.w);
      elbow.copy(E).sub(S).applyQuaternion(upper).add(S);
      wrist.copy(W).sub(E).applyQuaternion(fore).add(elbow);
      assert.ok(Math.abs(elbow.distanceTo(S)-E.distanceTo(S))<1e-8);
      assert.ok(Math.abs(wrist.distanceTo(elbow)-W.distanceTo(E))<1e-8);
      for(const i of hands){
        if((sleeve.getW(i)>.5?1:-1)!==arm)continue;
        const u=sleeve.getX(i),v=sleeve.getY(i),h=sleeve.getZ(i);
        p.fromBufferAttribute(position,i);p.x*=arm;
        a.copy(p).sub(S).applyQuaternion(upper).add(S);
        b.copy(p).sub(E).applyQuaternion(fore).add(elbow);
        c.copy(b).sub(wrist).applyQuaternion(palm).add(wrist);
        target.copy(p).multiplyScalar(1-u-v-h).addScaledVector(a,u).addScaledVector(b,v).addScaledVector(c,h);
        width=Math.max(width,Math.abs(target.x));
        forward=Math.max(forward,target.z);
        if(h>.73){
          peak=Math.max(peak,target.y);
          clear=Math.min(clear,visor.distanceToPoint(target));
        }
        count++;
      }
    }
  }
  console.log(count+' sleeve points, lateral reach '+width.toFixed(3)+' m, forward '+forward.toFixed(3)+' m, hand peak '+peak.toFixed(3)+' m, lens gap '+clear.toFixed(3)+' m');
  assert.ok(width<.324 && forward<.66 && clear>.009 && peak>1.4);
}
