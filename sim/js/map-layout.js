import * as T from '../vendor/three.module.min.js';

const {clamp}=T.MathUtils;
const tmp=new T.Vector3();

// Include the far valley as well as both summits. Measure the perspective
// projection first, then move the principal point into the usable rectangle.
// This keeps the terrain under the pins even with a phone's bottom drawer.
export function mapBounds(world){
  const points=[];
  for(const tr of world.featuredTrails){
    for(let i=0;i<tr.points.length;i+=12)points.push(new T.Vector3(...tr.points[i]));
    points.push(new T.Vector3(...tr.points.at(-1)));
  }
  for(const p of [...world.manifest.peaks,...world.manifest.baseAreas]){
    points.push(new T.Vector3(p.x,p.y+21,p.z));
  }
  for(const s of world.liftExits)points.push(new T.Vector3(s.stationX,s.stationY+12,s.stationZ));
  return points;
}

export function frameMap(camera,points,rect,w,h,distance){
  camera.clearViewOffset();
  camera.zoom=1;
  camera.aspect=w/h;
  camera.fov=45;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const p of points){
    tmp.copy(p).project(camera);
    x0=Math.min(x0,tmp.x);x1=Math.max(x1,tmp.x);
    y0=Math.min(y0,tmp.y);y1=Math.max(y1,tmp.y);
  }
  const sx=Math.max(1,rect.width-Math.min(rect.width*.184,128));
  const sy=Math.max(1,rect.height-Math.min(rect.height*.207,125));
  const zoom=Math.min(2*sx/w/(x1-x0),2*sy/h/(y1-y0))*4050/distance;
  camera.zoom=clamp(zoom,.18,4);
  const cx=rect.left+rect.width*.5,cy=rect.top+rect.height*.508;
  const dx=w*.5-cx+(x0+x1)*w*.25*camera.zoom;
  const dy=h*.5-cy-(y0+y1)*h*.25*camera.zoom;
  camera.setViewOffset(w,h,dx,dy,w,h);
  return {dx,dy,zoom:camera.zoom};
}

function overlap(x,y,w,h,boxes){
  for(const b of boxes){
    if(Math.abs(b.x-x)<(b.w+w)*.5+4&&Math.abs(b.y-y)<(b.h+h)*.5+3)return true;
  }
  return false;
}

// Several routes share their first coordinates. Work in screen pixels,
// with a stem back to the actual point. A selected trail always gets
// first choice. Optional context labels give way to the skiable routes.
export function spreadLabels(markers,rect,avoid=[]){
  const boxes=[];
  const list=markers.slice().sort((a,b)=>b.priority-a.priority||a.order-b.order);
  const edge=rect.left+rect.width,bottom=rect.top+rect.height;
  for(const item of list){
    const {w,h,ax,ay}=item;
    if(ax<rect.left-13||ax>edge+13||ay<rect.top-13||ay>bottom+13)continue;
    const l=rect.left+w*.5+2,r=edge-w*.5-2,top=rect.top+h*.5+2,base=bottom-h*.5-2;
    if(l>r||top>base)continue;
    let best=Infinity,px=0,py=0;
    const around=item.priority===0?1:6;
    for(let j=0;j<around;j++){
      const radius=h*.5+11+j*22;
      if(radius>best+23)break;
      for(let i=0;i<16;i++){
        const angle=i*Math.PI/8;
        const x=clamp(Math.round(ax+Math.sin(angle)*radius),l,r);
        const y=clamp(Math.round(ay-Math.cos(angle)*radius),top,base);
        if(overlap(x,y,w,h,boxes))continue;
        let score=Math.hypot(ax-x,ay-y)+6*(1-Math.cos(angle))+j*3;
        if(score>=best)continue;
        for(const p of avoid){
          if(Math.abs(p.x-x)<w*.5+6&&Math.abs(p.y-y)<h*.5+6)score+=40;
        }
        for(const p of markers){
          if(Math.abs(p.ax-x)<w*.5+4&&Math.abs(p.ay-y)<h*.5+4)score+=32;
        }
        if(score<best){best=score;px=x;py=y}
      }
    }
    if(best===Infinity&&item.priority>0){
      // On very small screens a tight cluster can exhaust the rings.
      // Test the exact remaining gaps, including all four corners.
      const xs=[l,r,clamp(ax,l,r)],ys=[top,base,clamp(ay,top,base)];
      for(const b of boxes)for(const s of [-1,1]){
        xs.push(clamp(b.x+s*((b.w+w)*.5+4),l,r));
        ys.push(clamp(b.y+s*((b.h+h)*.5+3),top,base));
      }
      for(const x of xs)for(const y of ys){
        const cost=(x-ax)**2+(y-ay)**2;
        if(cost>=best||overlap(x,y,w,h,boxes))continue;
        best=cost;px=x;py=y;
      }
    }
    if(best!==Infinity)boxes.push({...item,x:px,y:py});
  }
  return boxes;
}

// Cut cross-trail challenges at their physical joins. A highlighted list
// of whole pistes would show a second, incorrect descent to the base.
export function missionPath(world,mission){
  const trails=world.featuredTrails;
  const begin=trails.find(t=>t.id===mission.startTrailId);
  const first=begin.points;
  const closest=(points,p)=>{
    let d=Infinity,index=0;
    points.forEach(([x,y,z],i)=>{
      const distance=(p[0]-x)**2+(p[1]-y)**2+(p[2]-z)**2;
      if(distance<d){d=distance;index=i}
    });
    return {gap:Math.sqrt(d),index};
  };
  const from=begin.id;
  if(mission.id==='mission-rime'){
    // The end of H6 lies on E14. C1 runs on a separate ridge.
    const trail=trails.find(t=>t.id==='xingguang');
    const join=closest(trail.points,first.at(-1));
    return {from,to:trail.id,junction:first.at(-1),points:first.concat(trail.points.slice(join.index+1))};
  }
  const branch=trails.find(t=>t.id===mission.targetTrailId);
  const next=branch.points;
  const start=closest(first,next[0]);
  const merge=closest(first,next.at(-1));
  const tail=merge.gap<15&&merge.index>start.index?first.slice(merge.index+1):[];
  return {from,to:branch.id,junction:next[0],points:first.slice(0,start.index).concat(next,tail)};
}
