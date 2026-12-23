// Piste distances use the horizontal centreline, as do the trail chart,
// vehicle guidance and recorded course lengths. Positive offsets are right.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const cellSize=48, reach=56;
const cellKey=(x,z)=>Math.floor(x/cellSize)*65536+Math.floor(z/cellSize);
const empty=[];

export function samplePiste(world,trail,metres){
  const cum=world.trailCumMap.get(trail.id),points=trail.points;
  const along=clamp(metres,0,cum[cum.length-1]);
  let lo=0,hi=cum.length-1;
  while(hi-lo>1){
    const mid=(lo+hi)>>1;
    if(cum[mid]<=along)lo=mid;
    else hi=mid;
  }
  const a=points[lo],b=points[hi];
  const dx=b[0]-a[0],dz=b[2]-a[2];
  const t=(along-cum[lo])/Math.max(.0001,cum[hi]-cum[lo]);
  const len=Math.hypot(dx,dz)||1;
  return {x:a[0]+t*dx,z:a[2]+t*dz,tx:dx/len,tz:dz/len,along};
}

function nearest(out,s,x,z){
  const u=clamp((x-s.x)*s.tx+(z-s.z)*s.tz,0,s.length);
  const wx=s.x+u*s.tx,wz=s.z+u*s.tz;
  const ex=x-wx,ez=z-wz,d2=ex*ex+ez*ez;
  if(d2>=out.d2)return;
  out.d2=d2;
  out.x=wx;
  out.z=wz;
  out.tx=s.tx;
  out.tz=s.tz;
  out.offset=ez*s.tx-ex*s.tz;
  out.index=s.index;
  out.along=s.start+u;
}

export function buildPisteIndex(world){
  const cells=new Map(),tracks=new Map();
  for(const trail of world.trails){
    const cum=world.trailCumMap.get(trail.id);
    if(!cum?.length)continue;
    const track={trail,segments:[],length:cum[cum.length-1],id:tracks.size};
    tracks.set(trail.id,track);
    for(let i=1;i<trail.points.length;i++){
      const a=trail.points[i-1],b=trail.points[i];
      const dx=b[0]-a[0],dz=b[2]-a[2],length=Math.hypot(dx,dz);
      if(length<.0001)continue;
      const s={x:a[0],z:a[2],tx:dx/length,tz:dz/length,length,start:cum[i-1],index:i-1,track};
      track.segments.push(s);
      // Expand buckets once, instead of looking through every point of all
      // pistes on every turn. A segment is present exactly once per bucket.
      const x0=Math.floor((Math.min(a[0],b[0])-reach)/cellSize);
      const x1=Math.floor((Math.max(a[0],b[0])+reach)/cellSize);
      const z0=Math.floor((Math.min(a[2],b[2])-reach)/cellSize);
      const z1=Math.floor((Math.max(a[2],b[2])+reach)/cellSize);
      for(let j=x0;j<=x1;j++)for(let k=z0;k<=z1;k++){
        const key=j*65536+k;
        let list=cells.get(key);
        if(!list)cells.set(key,list=[]);
        list.push(s);
      }
    }
  }
  const around=(x,z)=>cells.get(cellKey(x,z))||empty;
  function project(trail,x,z){
    const track=tracks.get(trail.id);
    if(!track)return null;
    const out={d2:Infinity,trail};
    for(const s of track.segments)nearest(out,s,x,z);
    return out;
  }
  // Each observer owns its own scratch space. Do not retain query results
  // across calls. A snapshot or a second skier needs its own observer.
  function observer(){
    const scratch=Array.from(tracks.values(),t=>({trail:t.trail,tag:0,length:t.length}));
    const hits=[];
    let tag=0;
    return function find(x,z){
      tag++;
      hits.length=0;
      for(const s of around(x,z)){
        const hit=scratch[s.track.id];
        if(hit.tag!==tag){
          hit.tag=tag;
          hit.d2=Infinity;
          hits.push(hit);
        }
        nearest(hit,s,x,z);
      }
      return hits;
    };
  }
  return {around,tracks,project,observer};
}
