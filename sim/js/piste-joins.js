import {samplePiste} from './piste-index.js';
import {formatTrailInfo} from './trail-format.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const unnamed=/^(雪道引线|连接道|初级道|中级道|高级道|雪道)$/;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

// Find the actual point at which two edges meet. Some OSM segments are
// 66 metres long. Neither endpoint is a reliable proxy for a crossing.
function meeting(a,b){
  const x=b.x-a.x,z=b.z-a.z;
  const cross=a.tx*b.tz-a.tz*b.tx;
  if(Math.abs(cross)>1e-7){
    const u=(x*b.tz-z*b.tx)/cross,v=(x*a.tz-z*a.tx)/cross;
    if(u>=0&&u<=a.length&&v>=0&&v<=b.length)return {u,v,gap:0};
  }
  const f=x*a.tx+z*a.tz,g=-x*b.tx-z*b.tz,dot=a.tx*b.tx+a.tz*b.tz;
  let u=0,v=clamp(g,0,b.length);
  let gap=(x+b.tx*v)**2+(z+b.tz*v)**2;
  function tryPoint(s,t){
    const d2=(x+b.tx*t-a.tx*s)**2+(z+b.tz*t-a.tz*s)**2;
    if(d2<gap){u=s;v=t;gap=d2}
  }
  tryPoint(a.length,clamp(g+a.length*dot,0,b.length));
  tryPoint(clamp(f,0,a.length),0);
  tryPoint(clamp(f+b.length*dot,0,a.length),b.length);
  return {u,v,gap:Math.sqrt(gap)};
}

function makeBranch(world,host,target,hit){
  const {hostDistM:d,targetEntryDistM:s,gap}=hit;
  const a=host.trail,b=target.trail;
  if(d<23||target.length-s<62)return;
  const handoff=host.length-d<27;
  if(gap>(handoff?14:s<3?11:7.5))return;
  const sample=(t,m)=>samplePiste(world,t,m);
  const start=sample(a,d-23),mouth=sample(a,d);
  const lead=sample(b,s+18),entry=sample(b,s);
  const side=sample(b,s+46);
  const end=sample(b,s+84);
  const height=p=>world.getHeight(p.x,p.z);
  const exitDrop=height(mouth)-height(side);
  if(exitDrop< -1.2 || height(end)>height(mouth)+1.5)return;
  const angle=(mouth.x-start.x)*(side.x-mouth.x)+(mouth.z-start.z)*(side.z-mouth.z);
  if(angle<-.28*distance(start,mouth)*distance(mouth,side))return;
  // A trail converging with us, or simply sharing the same corridor,
  // isn't a choice. Measure separation *after* the junction.
  const fork=world.pisteIndex.project(a,side.x,side.z);
  const next=world.pisteIndex.project(a,end.x,end.z);
  if(!handoff&&(next.d2<15**2||fork.d2<5**2))return;
  // Judge the turn against the incoming tangent. On D16 the host itself
  // bends sharply right. Both exits lie left of that curve, but D17 is a
  // gentle right turn from the skier's approach and D18 is a left turn.
  const aim=sample(b,s+30);
  const dx=mouth.x-start.x,dz=mouth.z-start.z;
  const rx=aim.x-mouth.x,rz=aim.z-mouth.z;
  const bearing=Math.atan2(dx*rz-dz*rx,dx*rx+dz*rz);
  const signed=(dx*rz-dz*rx)/(Math.hypot(dx,dz)||1);
  const dir=Math.abs(bearing)<.135?'straight':bearing<0?'left':'right';
  const info=formatTrailInfo(b);
  const lenM=Math.round(target.length-s);
  const destText=(b.targetBase||'').replace(/^Base-\d+\s*·\s*/,'').split(/[（(]| \/ /)[0].trim();
  const slopePct=Math.round(Math.max(0,height(entry)-height(sample(b,target.length)))/lenM*100);
  return {
    key:a.id+'@'+Math.round(d)+'>'+b.id,hostTrail:a,hostDistM:d,
    targetTrailId:b.id,targetTrail:b,targetEntryDistM:s,entryAnchor:[lead.x,height(lead),lead.z],
    dir,bearing,handoff,offset:signed,gap,info,display:info.display,levelKey:info.diffKey,
    slopePct,lenM,destText,isFeaturedTarget:!!b.isFeatured,
    detailText:info.diffText+' · '+(lenM/1000).toFixed(1)+' km · '+destText,
  };
}

// Split clusters into independent exits. D14 and D15 meet at two distinct
// positions, so de-duplicating an entire pair loses the first entrance.
export function buildChoices(world){
  const {pisteIndex:index}=world;
  const byTrail=new Map();
  const candidates=new Set([...index.tracks.values()].filter(t=>!t.trail.isPark&&
    t.length>70&&!unnamed.test(t.trail.name)));
  for(const host of index.tracks.values()){
    if(host.trail.isPark||host.length<60)continue;
    const seen=new Map();
    for(const a of host.segments){
      const cx=a.x+a.tx*a.length*.5,cz=a.z+a.tz*a.length*.5;
      for(const b of index.around(cx,cz)){
        if(host===b.track||!candidates.has(b.track))continue;
        if(Math.abs(cx-b.x-b.tx*b.length*.5)>14+.5*(a.length+b.length)||
          Math.abs(cz-b.z-b.tz*b.length*.5)>14+.5*(a.length+b.length))continue;
        const {u,v,gap}=meeting(a,b);
        if(gap>14)continue;
        const d=a.start+u,s=b.start+v;
        let sections=seen.get(b.track);
        if(!sections)seen.set(b.track,sections=[]);
        const tail=sections.at(-1);
        if(!tail||d-tail.furthest>62||Math.abs(s-tail.end)>100){
          sections.push({hostDistM:d,targetEntryDistM:s,gap,furthest:d,end:s});
        }else{
          tail.furthest=Math.max(tail.furthest,d);
          tail.end=s;
          if(gap<tail.gap-.001){
            tail.gap=gap;
            tail.hostDistM=d;
            tail.targetEntryDistM=s;
          }
        }
      }
    }
    const choices=[];
    for(const [target,sections] of seen){
      for(const section of sections){
        const choice=makeBranch(world,host,target,section);
        if(choice)choices.push(choice);
      }
    }
    const nodes=[],trail=host.trail;
    choices.sort((a,b)=>a.hostDistM-b.hostDistM);
    for(const choice of choices){
      const d=choice.hostDistM,prev=nodes.at(-1);
      if(prev&&d-prev.distM<30){
        if(!prev.branches.some(b=>b.targetTrailId===choice.targetTrailId))prev.branches.push(choice);
        continue;
      }
      const {x,z,tx,tz}=samplePiste(world,trail,d);
      const j=world.junctions.find(n=>n.trailId===trail.id&&Math.hypot(x-n.x,z-n.z)<28);
      const id=j?.id||trail.id+'@'+Math.round(d);
      nodes.push({id,code:j?.code||'',name:j?.name||choice.display+'岔口',trailId:trail.id,
        x,y:world.getHeight(x,z),z,dx:tx,dz:tz,distM:d,branches:[choice],source:j?'manual':'survey'});
    }
    if(nodes.length)byTrail.set(trail.id,nodes);
  }
  return byTrail;
}

// Distances before a split are negative. Use a short quadratic easing
// between real centrelines so a 90° exit describes a carve, not a corner.
export function turnSample(world,b,metres){
  const host=b.hostTrail,target=b.targetTrail;
  const d=b.hostDistM,s=b.targetEntryDistM,r=26;
  if(metres<=-r)return samplePiste(world,host,d+metres);
  if(metres>=r)return samplePiste(world,target,s+metres);
  if(!b.bend){
    const a=samplePiste(world,host,d-r),z=samplePiste(world,target,s+r);
    const p=samplePiste(world,host,d),q=samplePiste(world,target,s);
    b.bend={a,z,mx:(p.x+q.x)*.5,mz:(p.z+q.z)*.5};
  }
  const {a,z,mx,mz}=b.bend;
  const t=(metres+r)/(2*r),u=1-t;
  const tx=u*(mx-a.x)+t*(z.x-mx),tz=u*(mz-a.z)+t*(z.z-mz);
  const norm=Math.hypot(tx,tz)||1;
  return {x:u*u*a.x+2*u*t*mx+t*t*z.x,z:u*u*a.z+2*u*t*mz+t*t*z.z,tx:tx/norm,tz:tz/norm};
}
