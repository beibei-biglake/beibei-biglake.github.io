import { samplePiste } from './piste-index.js';
import { liftSupports } from './lift-path.js';

// No surveyed fence inventory is available. Keep the layout in plan view:
// changing the terrain mesh must never change where a skier can turn.
const pitch=6; // nominal spacing along the centreline, in metres
const link=trail=>/雪道引线|连接道|林海雪原/.test(trail.name);

// Protect the skiable width of intersecting runs, including the ones without
// their own raised piste mesh. Transfer lanes also have off-centre approaches.
function passages(world){
  const nearby=world.pisteIndex.observer();
  const lanes=[],turnoffs=[];
  // Some terminals have no selectable spawn or playable loading deck.
  // Their mapped entrances still need an unobstructed approach.
  const ends=world.lifts.flatMap(l=>[l.points[0],l.points.at(-1)]);
  function lane(a,b,width){
    const dx=b.x-a.x,dz=b.z-a.z;
    const inv=1/Math.max(.01,dx*dx+dz*dz);
    lanes.push({x:a.x,z:a.z,dx,dz,inv,width});
  }
  for(const {points,halfWidth,dock} of world.transferLanes){
    for(let i=1;i<points.length;i++){
      const [x,,z]=points[i-1],[u,,v]=points[i];
      lane({x,z},{x:u,z:v},halfWidth+4);
    }
    // Skiers on Zhuifeng reach the B chair from the other side of the
    // queue. Leave room to peel off before arriving abreast of the gate.
    if(dock.chair){
      const approach=world.trails.find(t=>t.id===dock.alternate);
      const entry=world.pisteIndex.project(approach,dock.stationX,dock.stationZ);
      // The piste bends away here. Leave the whole loading approach on
      // the gate side open, so a straight glide also clears the far lip.
      turnoffs.push({dock,approach,side:Math.sign(entry.offset)});
      lane(samplePiste(world,approach,entry.along-48),dock.gate,21);
    }
  }
  const powder=world.manifest.powderZone;
  const village=world.manifest.landmarks.find(p=>p.id==='beimei-village');
  return (x,z,own,side,offset)=>{
    if(powder&&((x-powder.center[0])/(powder.radiusX+6))**2+
        ((z-powder.center[2])/(powder.radiusZ+6))**2<1)return true;
    if(village&&(x-village.x)**2+(z-village.z)**2<88**2)return true;
    for(const p of ends){
      if((x-p[0])**2+(z-p[2])**2<23**2)return true;
    }
    for(const s of world.stations){
      if((x-s.stationX)**2+(z-s.stationZ)**2<27**2)return true;
    }
    for(const t of turnoffs){
      if(t.approach===own&&t.side===side&&
          (x-t.dock.stationX)**2+(z-t.dock.stationZ)**2<104**2)return true;
    }
    for(const l of lanes){
      const a=x-l.x,b=z-l.z;
      const t=Math.max(0,Math.min(1,(a*l.dx+b*l.dz)*l.inv));
      if((a-t*l.dx)**2+(b-t*l.dz)**2<l.width**2)return true;
    }
    for(const j of world.junctions){
      if(j.trailId===own.id&&j.openSides?.includes(side<0?'left':'right')&&
          (x-j.x)**2+(z-j.z)**2<42**2)return true;
    }
    for(const hit of nearby(x,z)){
      if(hit.trail===own){
        // A tight inside bend can fold the offset line onto its own piste.
        if(hit.d2<(.91*offset)**2)return true;
      }else if(hit.d2<(hit.trail.halfWidth+4)**2)return true;
    }
    return false;
  };
}

// Project each physical support once. A curve can change the tangent
// by several degrees between posts; all of them must pass the same side.
function supportsByTrail(world){
  const nearby=world.pisteIndex.observer(),byTrail=new Map(world.trails.map(t=>[t,[]]));
  for(const lift of world.lifts){
    const a=lift.points[0],b=lift.points.at(-1);
    if(!a||Math.hypot(a[0]-b[0],a[2]-b[2])<120)continue;
    for(const t of liftSupports(lift.points,world.getHeight)){
      for(const {trail,along,offset,d2} of nearby(t.x,t.z)){
        if(d2<(trail.halfWidth+14)**2)byTrail.get(trail).push({x:t.x,z:t.z,along,offset});
      }
    }
  }
  return byTrail;
}

function sections(world,trail){
  const len=world.trailCumMap.get(trail.id).at(-1);
  const lines=[];
  const at=d=>samplePiste(world,trail,d);
  const height=p=>world.getHeight(p.x,p.z);
  // Compare over 36m, not just two vertices of a digitised line. The
  // shorter baseline smooths the normal without rounding off tight turns.
  for(let d=pitch*3;d<len-24;d+=pitch){
    const p=at(d),a=at(d-18),b=at(d+18),u=at(d-10),v=at(d+10);
    const norm=Math.hypot(v.x-u.x,v.z-u.z)||1;
    const turn=((p.x-a.x)*(b.z-p.z)-(p.z-a.z)*(b.x-p.x))/324;
    lines.push({x:p.x,z:p.z,d,tx:(v.x-u.x)/norm,tz:(v.z-u.z)/norm,
      turn,grade:(height(a)-height(b))/36});
  }
  return lines;
}

// On a traverse the nominal width can extend past a rock cut or over
// the lip of a ravine. Move the posts up to the shoulder. Keep room for
// two skiers to carve and taper the adjustment over the adjacent posts.
function edgeOffsets(world,trail,line,side,towers){
  const max=trail.halfWidth-.6,min=Math.max(11.5,max*.53);
  const widths=line.map(p=>{
    const center=world.getHeight(p.x,p.z);
    const height=r=>world.getHeight(p.x-p.tz*side*r,p.z+p.tx*side*r);
    let r=max;
    while(r>min){
      const y=height(r);
      if(Math.abs(y-center)<2.6&&Math.abs(y-height(r-4))<1.35)break;
      r-=1;
    }
    r=Math.max(r,min);
    // Wrap outside the skiable lane, with the tower and its padded foot
    // on the far side. The two nearest posts protect the entire chord.
    for(const tower of towers){
      const across=tower.offset*side;
      if(Math.abs(tower.along-p.d)<11&&across>13)r=Math.min(r,Math.max(10.5,across-4));
    }
    return r;
  });
  const taper=pitch*.25;
  for(let i=1;i<widths.length;i++)widths[i]=Math.min(widths[i],widths[i-1]+taper);
  for(let i=widths.length-2;i>=0;i--)widths[i]=Math.min(widths[i],widths[i+1]+taper);
  return widths.map((w,i)=>((widths[i-1]??w)+2*w+(widths[i+1]??w))*.25);
}

// Compare the *outer* ground on each side. A steep valley edge gets a
// continuous net even on an easy traverse. The open side of a wide, gentle
// run only needs markers. D13 and D15 average 12 m in the resort guide,
// much narrower than their playable ribbons. Keep the existing courses
// and use that distinction only when deciding where to add a net.
function exposure(world,towers,trail,p,side,x,z,nx,nz){
  const edge=world.getHeight(x,z);
  const drop=edge-world.getHeight(x-12*nx,z-12*nz);
  const bend=-side*p.turn;
  const tower=towers.some(t=>(t.x-x)**2+(t.z-z)**2<12**2);
  const advanced=trail.difficulty==='advanced';
  const traverse=trail.code==='D13'||trail.code==='D15';
  if(link(trail))return tower||drop>1.6||bend>.14||(bend>.10&&p.grade>.11) ? 2 : 0;
  if(tower||(advanced&&p.grade>.30)||drop>1.8||bend>.085)return 2;
  const outer=world.getSurfaceInfo(x-6*nx,z-6*nz);
  const obstacle=drop< -3.2||outer.rock>.35||world.queryNearbyTrees(x-3*nx,z-3*nz,6).length>0;
  const wooded=outer.forest>.58;
  if(obstacle||p.grade>.26||bend>.035||drop>1.4)return 1;
  if(advanced&&(wooded||p.grade>.16))return 1;
  if(traverse&&(Math.abs(drop)>1.1||wooded&&(p.grade>.11||bend>.008)))return 1;
  if(wooded&&(p.grade>.19||bend>.02)||drop>.8&&p.grade>.12)return 1;
  return 0;
}

// Join short, sheltered gaps and lead into each hazard before the apex.
// A break in the chain is an actual passage and can never be bridged.
function finish(chain,trail,side,out){
  const n=chain.length;
  if(n<2)return;
  let last=-Infinity;
  for(let i=0;i<n;i++){
    if(!chain[i].risk)continue;
    const begin=i-last<=5?last:Math.max(0,i-2);
    for(let k=begin;k<=Math.min(n-1,i+2);k++)chain[k].net=true;
    last=i;
  }
  let sinceMarker=Infinity;
  for(let i=0;i<n;i++){
    const a=chain[i],b=chain[i+1];
    if(!a.net||n<3){
      if(sinceMarker>=3&&!chain[i+1]?.net&&!chain[i+2]?.net){
        out.markers.push({x:a.x,z:a.z,difficulty:trail.isPark?'park':trail.difficulty,yaw:Math.atan2(a.nx,a.nz)});
        sinceMarker=0;
      }
      sinceMarker++;
      continue;
    }
    sinceMarker=1;
    const high=a.risk===2;
    out.poles.push({x:a.x,z:a.z,isHighRisk:high});
    if(high&&i%6===3&&b?.net&&chain[i-1]?.net)out.pads.push({x:a.x+a.nx*.4,z:a.z+a.nz*.4});
    if(!b?.net)continue;
    const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
    // The contact normal must be perpendicular to this actual chord.
    out.spans.push({x1:a.x,z1:a.z,x2:b.x,z2:b.z,nx:side*dz/len,nz:-side*dx/len,
      trailId:trail.id,side,from:a.d,to:b.d,pennant:high&&i%3===0});
  }
}

export function pisteBoundaries(world){
  const passage=passages(world),supports=supportsByTrail(world);
  const out={spans:[],poles:[],markers:[],pads:[]};
  for(const trail of world.trails){
    const line=sections(world,trail),towers=supports.get(trail);
    for(const side of [-1,1]){
      let chain=[];
      const flush=()=>{finish(chain,trail,side,out);chain=[];};
      const widths=edgeOffsets(world,trail,line,side,towers);
      for(let i=0;i<line.length;i++){
        const p=line[i],nx=p.tz*side,nz=-p.tx*side,offset=widths[i];
        const x=p.x-nx*offset,z=p.z-nz*offset;
        if(passage(x,z,trail,side,offset)){flush();continue;}
        const prev=chain.at(-1);
        if(prev){
          const dx=x-prev.x,dz=z-prev.z;
          const len=Math.hypot(dx,dz);
          if(len<2)continue;
          if(len>11||dx*p.tx+dz*p.tz<.7*len||
              passage((prev.x+x)/2,(prev.z+z)/2,trail,side,(prev.offset+offset)*.5))flush();
        }
        const risk=exposure(world,towers,trail,p,side,x,z,nx,nz);
        chain.push({x,z,nx,nz,d:p.d,risk,offset});
      }
      flush();
    }
  }
  return out;
}
