import {buildPisteIndex,samplePiste} from './piste-index.js';
import {buildChoices} from './piste-joins.js';

// A roadside sign may stand well before the actual fork. Locate the
// roadworks and the player checkpoint at the split, not at the sign.
const signedExits=new Map([
  ['J1','d9-jiuhao'],['J2','osm-917201351'],['J3','d15-xiaoyao'],
  ['J4','d16-beimei'],['S-D16','osm-917201364'],
]);

function divider(world,turn){
  // Follow the bisector to the gap between the two lanes. Several of the
  // old V fences ran across the centre of the very run the arrow pointed to.
  let a,b;
  for(let d=23;d<=74;d+=2){
    a=samplePiste(world,turn.hostTrail,turn.hostDistM+d);
    b=samplePiste(world,turn.targetTrail,turn.targetEntryDistM+d);
    if(Math.hypot(a.x-b.x,a.z-b.z)>32)break;
  }
  const dx=a.tx+b.tx,dz=a.tz+b.tz,len=Math.hypot(dx,dz)||1;
  return {x:(a.x+b.x)*.5,z:(a.z+b.z)*.5,dx:dx/len,dz:dz/len};
}

function sign(world,j){
  const target=signedExits.get(j.id);
  const entries=world.arJunctionsByTrail.get(j.trailId)||[];
  const node=target&&entries.find(n=>Math.abs(n.distM-j.distM)<75&&
    n.branches.some(b=>b.targetTrailId===target));
  const straight=j.branches.filter(b=>b.dir==='straight'||b.label.includes('D14 下段'));
  if(!node){
    // Keep caution signs; never advertise a closed approach as an exit.
    const branches=['J0','S-D9','S-YG'].includes(j.id)?straight:j.branches;
    return {...j,branches,verifiedBranches:[]};
  }
  const turn=node.branches.find(b=>b.targetTrailId===target);
  node.id=j.id;node.code=j.code;node.name=j.name;node.source='manual';
  const branches=[...straight,...node.branches.map(b=>{
    const {info}=b;
    const label=info.code?info.code+' '+(info.name===info.code?info.diffText:info.name):info.name;
    return {label,dir:b.dir,level:b.levelKey,dest:info.diffText+' · '+b.destText};
  })];
  return {...j,branches,verifiedBranches:node.branches,splitterSide:turn.dir,
    divider:divider(world,turn),exit:node};
}

export function buildFullMountainTopology(world){
  const cumulative=new Map();
  for(const tr of world.trails){
    const p=tr.points;
    if(!p||p.length<2)continue;
    const cum=new Float32Array(p.length);
    for(let i=1;i<p.length;i++){
      cum[i]=cum[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][2]-p[i-1][2]);
    }
    cumulative.set(tr.id,cum);
  }
  world.trailCumMap=cumulative;
  world.pisteIndex=buildPisteIndex(world);
  const graph=buildChoices(world);
  world.trailGraph=world.arJunctionsByTrail=graph;
  world.junctions=(world.junctions||[]).map(j=>sign(world,j));
  const nodes=[...graph.values()].flat();
  world.topologyStats={
    trailsWithJunctions:graph.size,totalNodes:nodes.length,
    totalBranches:nodes.reduce((count,n)=>count+n.branches.length,0),
  };
}
