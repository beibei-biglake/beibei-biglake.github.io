import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {MapPicker,placeReading} from '../sim/js/map-picker.js';
import {RouteSection,projectReading} from '../sim/js/route-profile.js';
import {readWorld} from './terrain/read-world.mjs';
import {mapBounds,frameMap,spreadLabels,missionPath} from '../sim/js/map-layout.js';

const world=readWorld(),bounds=mapBounds(world),center=new T.Vector3(380,760,260);
for(const mission of world.manifest.missions){
  const {from,to,junction,points}=missionPath(world,mission);
  const first=world.featuredTrails.find(t=>t.id===from);
  const next=world.featuredTrails.find(t=>t.id===to);
  const end=world.manifest.baseAreas.find(b=>mission.targetBaseKeyword.toLowerCase()===b.id);
  assert.equal(points[0],first.points[0]);
  assert.ok(next&&points.includes(junction)&&points.some(p=>p===next.points.at(-1)));
  let gap=0;
  for(let i=1;i<points.length;i++){
    gap=Math.max(gap,new T.Vector3(...points[i]).distanceTo(new T.Vector3(...points[i-1])));
  }
  const [x,,z]=points.at(-1);
  assert.ok(Math.hypot(end.x-x,end.z-z)<180);
  assert.ok(gap<20);
  console.log(mission.id,from,to,points.length,'points. Longest step',gap.toFixed(2),'m');
}
const camera=new T.PerspectiveCamera(56,1,.65,26000);
const screens=[
  [320,568,9,57,302,186],[390,844,9,57,372,340],[568,320,9,54,295,204],
  [667,375,55,62,312,254],[1180,820,77,82,735,681],[1920,1080,90,95,1376,928],
];
const stations=world.liftExits.map(s=>new T.Vector3(s.stationX,s.stationY+10,s.stationZ));
const trails=world.featuredTrails.map(t=>new T.Vector3(...t.points[0]));
trails.push(new T.Vector3(...world.manifest.powderZone.start));
let views=0,pins=0,identified=0;
const paths=new Map(world.featuredTrails.map(t=>[t.id,{points:t.points,meta:t}]));
const picker=new MapPicker();
let samples=0,gates=0;
for(const [id,route] of paths){
  const s=route.section=new RouteSection(route.points,world.arJunctionsByTrail.get(id));
  assert.ok(Math.abs(s.total-route.meta.lengthM)<2);
  assert.ok(!/NaN|Infinity/.test(s.path()));
  for(let k=0;k<s.points.length;k++){
    const p=s.read(s.metres[k]);
    assert.ok(Number.isFinite(p.grade)&&Math.abs(p.grade)<78);
    assert.ok(Math.abs(p.y-route.points[k][1])<.001);
    samples++;
  }
  for(const node of s.nodes){
    assert.equal(s.read(node.distM+.07,3).gate,node);
    gates++;
  }
}
const d14=paths.get('d14-qingyun').section;
assert.equal(Math.round(d14.read(518,4).m),517);
assert.equal(d14.read(536,4).gate,null);
assert.deepEqual(d14.read(517,2).gate.branches.map(b=>b.info.code).sort(),['D13','D9']);
for(const [w,h,left,top,width,height] of screens){
  const rect={left,top,width,height,right:left+width,bottom:top+height};
  for(let j=0;j<36;j++){
    const angle=.121+j*Math.PI/18;
    const tilt=width<578?.958:.692;
    const d=4225*Math.cos(tilt);
    camera.position.set(center.x-Math.sin(angle)*d,center.y+4225*Math.sin(tilt),center.z-Math.cos(angle)*d);
    camera.lookAt(center);
    frameMap(camera,bounds,rect,w,h,4050);
    const xy=p=>{
      const q=p.clone().project(camera);
      return {ax:(.5+.5*q.x)*w,ay:(.5-.5*q.y)*h};
    };
    picker.project(paths,camera,rect,w,h);
    assert.equal(picker.closest(rect.left-1,rect.top,true),null);
    const picked=new Set();
    for(const s of picker.segments){
      if(picked.has(s.id))continue;
      const x=s.x+s.dx*.5,y=s.y+s.dy*.5;
      const hit=picker.closest(x,y,false);
      if(hit?.id!==s.id)continue;
      const point=projectReading(hit.reading,camera,w,h,rect);
      assert.ok(point&&Math.hypot(x-point.x,y-point.y)<.12);
      const box=placeReading(hit,rect,[],null,true);
      assert.ok(box.left>=left&&box.left+box.w<=rect.right&&box.top>=top&&box.top+box.h<=rect.bottom);
      assert.equal(picker.closest(x+1,y-1,true,s.id)?.id,s.id);
      picked.add(s.id);
      identified++;
    }
    assert.equal(picked.size,paths.size);
    for(const p of bounds){
      const {ax,ay}=xy(p);
      assert.ok(ax>=left&&ax<=left+width&&ay>=top&&ay<=top+height);
    }
    for(const group of [stations,trails]){
      for(const [index] of group.entries()){
        const compact=width<578;
        const markers=group.map((p,order)=>({
          ...xy(p),order,priority:order===index?4:2,
          w:compact?44:order===index||group===stations?130:52,h:compact?29:32,
        }));
        const avoid=world.featuredTrails[index%11].points.filter((_,i)=>i%6===0)
          .map(([x,y,z])=>xy(new T.Vector3(x,y,z))).map(({ax:x,ay:y})=>({x,y}));
        const placed=spreadLabels(markers,rect,avoid);
        assert.equal(placed[0].order,index);
        assert.equal(placed.length,markers.length);
        for(const [k,a] of placed.entries()){
          for(const b of placed.slice(k+1)){
            assert.ok(Math.abs(a.x-b.x)>=(a.w+b.w)*.5+3||Math.abs(a.y-b.y)>=(a.h+b.h)*.5+2);
          }
          assert.ok(a.x-a.w*.5>=left&&a.x+a.w*.5<=left+width);
          assert.ok(a.y-a.h*.5>=top&&a.y+a.h*.5<=top+height);
          pins++;
        }
        views++;
      }
    }
  }
}
console.log(samples,'elevation samples,',gates,'map gates with profile snap');
console.log(views,'map selections,',pins,'labels without overlap');
console.log(identified,'route hits at 36 rotations on each display');
