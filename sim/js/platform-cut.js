import * as T from '../vendor/three.module.min.js';

// Represent a station excavation as a horizontal floor and four sloping
// cuts. The maximum of these five planes is continuous across each seam.
// Apply the same cut to both the 8–32 m terrain and the finer piste mesh.
// The original DEM still drives the runs and replay coordinates.
const halfWidth=6.984,back=6.07,front=5.957,grade=1.162;
export const platformReach=32;
const reach=platformReach;
const dockEdge=8.05,dockGrade=.345;
const dockSide=st=>st.upper?dockEdge:10.453;
// Cut further into the bank under the outer seat of the B return lane.
const dockFront=st=>st.chair&&!st.upper?11.8:dockEdge;
export function platformHeight(world,x,z,value,deck=false) {
  const list=world.terrainCuts??world.liftExits;
  if(!list)return value;
  for(let i=0;i<list.length;i++){
    const st=list[i];
    const a=x-st.stationX,b=z-st.stationZ;
    if(Math.abs(a)>reach||Math.abs(b)>reach)continue;
    const u=a*st.cos-b*st.sin,v=a*st.sin+b*st.cos;
    if(st.dock){
      const edge=Math.max(0,u-dockSide(st),-u-dockEdge,-v-dockEdge,v-dockFront(st));
      value=Math.min(value,st.stationY-.185+dockGrade*edge);
      continue; // D summit and its piste exit share a terrain tile.
    }
    if(deck&&!st.court&&Math.abs(u)<6.764&&v>-5.892&&v<5.918)return st.stationY-.004;
    const edge=Math.max(0,Math.abs(u)-halfWidth,-v-back,v-front);
    value=Math.min(value,st.stationY-.185+grade*edge);
  }
  return value;
}

function faces(st,piste){
  const {sin,cos,stationX,stationY,stationZ}=st;
  const h=stationY-(piste ? .104 : .185);
  const w=st.dock?dockEdge:halfWidth,slope=st.dock?dockGrade:grade;
  return [[0,0,0],[cos,-sin,st.dock?dockSide(st):w],[-cos,sin,w],[-sin,-cos,st.dock?w:back],[sin,cos,st.dock?dockFront(st):front]]
    .map(([a,b,edge])=>{
      const x=a*slope,z=b*slope;
      const n=new T.Vector3(-x,1,-z).normalize();
      return {n,y:v=>h+x*(v[0]-stationX)+z*(v[2]-stationZ)-edge*slope};
    });
}

// Split a convex polygon into the closed half spaces of a linear function.
// Keep all the original interpolants, including groom direction and masks.
function divide(poly,height){
  const hi=[],lo=[];
  let a=poly.at(-1),d=height(a);
  for(const b of poly){
    const e=height(b);
    if(d*e<0){
      const t=d/(d-e);
      const q=a.map((v,i)=>v+t*(b[i]-v));
      hi.push(q);lo.push(q);
    }
    if(e>=0)hi.push(b);
    if(e<=0)lo.push(b);
    a=b;d=e;
  }
  return [hi,lo];
}

// Later half-space cuts can split an earlier edge. Use every point on
// that edge, in order, on BOTH polygons, before converting to float32.
// A fan through the centroid keeps collinear vertices in the mesh.
function seal(polys,emit){
  const vertices=polys.flatMap(({poly})=>poly);
  for(const {poly,face} of polys){
    const ring=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length];
      const dx=q[0]-p[0],dz=q[2]-p[2],sq=dx*dx+dz*dz;
      if(sq<1e-14)continue;
      ring.push(p);
      const line=[];
      for(const v of vertices){
        const u=v[0]-p[0],w=v[2]-p[2];
        if(Math.abs(u*dz-w*dx)>1e-8)continue;
        const t=(u*dx+w*dz)/sq;
        if(t>1e-7&&t<1-1e-7)line.push({v,t});
      }
      line.sort((a,b)=>a.t-b.t);
      for(let j=0;j<line.length;j++){
        if(!j||line[j].t>line[j-1].t+1e-7)ring.push(line[j].v);
      }
    }
    if(ring.length<=3){emit(ring,face);continue;}
    const center=ring[0].map((_,j)=>ring.reduce((s,v)=>s+v[j],0)/ring.length);
    emit([center,...ring,ring[0]],face);
  }
}

// Join a convex cut to its enclosing triangle without subdividing the
// unmodified outer edges. Sweep the outward normal of each inner edge,
// connecting it to the support vertex of the outer triangle. A change
// of support sweeps one or two outer edges about the shared corner.
function apron(tri,cut,emit){
  const orient=(a,b,c)=>(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  const sign=Math.sign(orient(...tri));
  if(!sign)return;
  const connect=(a,b,c)=>{
    if(sign*orient(a,b,c)>1e-8)emit([a,b,c]);
  };
  const corners=cut.map((p,i)=>{
    const q=cut[(i+1)%cut.length];
    let best=0,d=Infinity;
    for(let k=0;k<3;k++){
      const value=sign*orient(p,q,tri[k]);
      if(value<d-1e-9){best=k;d=value;}
    }
    return best;
  });
  for(let i=0;i<cut.length;i++){
    const j=(i+1)%cut.length;
    connect(cut[j],cut[i],tri[corners[i]]);
    for(let k=corners[i];k!==corners[j];k=(k+1)%3){
      connect(tri[k],tri[(k+1)%3],cut[j]);
    }
  }
}

// Re-index only affected chunks. This avoids cutting a hole in a facade
// when a 32 m triangle crosses the entire building without a vertex inside.
export function cutPlatforms(geo,exits,apronStart=Infinity){
  if(!exits?.length)return;
  const piste=Number.isFinite(apronStart);
  const src=geo.index.array,p=geo.attributes.position.array;
  const specs=exits.map(st=>({st,planes:faces(st,piste)}));
  const attr=['position','normal',...Object.keys(geo.attributes).filter(k=>k!=='normal'&&k!=='position')].map(k=>({
    name:k,source:geo.attributes[k],values:[],
  }));
  let count=geo.attributes.position.count,from=0;
  const indices=[];
  const take=id=>{
    const q=[];
    for(const {source:{array,itemSize}} of attr)for(let j=0;j<itemSize;j++)q.push(array[id*itemSize+j]);
    return q;
  };
  function emit(poly,face){
    if(poly.length<3)return;
    const base=count;
    for(const v of poly){
      const vec=face?.n||new T.Vector3(v[3],v[4],v[5]).normalize();
      const a=v.slice();
      if(face)a[1]=face.y(v);
      vec.toArray(a,3);
      let i=0;
      for(const {values,source:{itemSize}} of attr){
        for(let j=0;j<itemSize;j++)values.push(a[i++]);
      }
      count++;
    }
    for(let j=2;j<poly.length;j++)indices.push(base,base+j-1,base+j);
  }
  function footprint(tri,planes){
    let cut=tri;
    for(const face of planes){
      const delta=p=>p[1]-face.y(p);
      if(!cut.some(p=>delta(p)>1e-6))return null;
      if(cut.some(p=>delta(p)<0))cut=divide(cut,delta)[0];
      if(cut.length<3)return null;
    }
    return cut;
  }
  // On the 32 m grid a single triangle can reach both the D unloading
  // platform and the trailhead. Keep trimming its uncut pieces so the
  // neighbouring triangle gets exactly the same vertices on shared edges.
  function excavate(tri,cut,i){
    const {planes}=specs[i];
    apron(tri,cut,part=>{
      for(let j=i+1;j<specs.length;j++){
        const {st,planes:other}=specs[j];
        if(part.every(v=>v[0]<st.stationX-reach)||part.every(v=>v[0]>st.stationX+reach)||
           part.every(v=>v[2]<st.stationZ-reach)||part.every(v=>v[2]>st.stationZ+reach))continue;
        const next=footprint(part,other);
        if(next)return excavate(part,next,j);
      }
      emit(part);
    });
    const regions=[];
    for(const face of planes){
      let part=cut;
      for(const other of planes){
        if(other===face)continue;
        part=divide(part,p=>face.y(p)-other.y(p))[0];
        if(part.length<3)break;
      }
      if(part.length>=3)regions.push({poly:part,face});
    }
    seal(regions,emit);
  }
  for(let t=0;t<src.length&&src[t]<apronStart;t+=3){
    const a=src[t]*3,b=src[t+1]*3,c=src[t+2]*3;
    const left=Math.min(p[a],p[b],p[c])-reach,right=Math.max(p[a],p[b],p[c])+reach;
    const top=Math.min(p[a+2],p[b+2],p[c+2])-reach,bottom=Math.max(p[a+2],p[b+2],p[c+2])+reach;
    for(let i=0;i<specs.length;i++){
      const {st,planes}=specs[i];
      if(st.stationX<left||st.stationX>right||st.stationZ<top||st.stationZ>bottom)continue;
      const tri=[take(src[t]),take(src[t+1]),take(src[t+2])];
      const cut=footprint(tri,planes);
      if(!cut)continue;
      for(;from<t;from++)indices.push(src[from]);
      from=t+3;
      excavate(tri,cut,i);
      break;
    }
  }
  if(!from)return;
  const index=new Uint32Array(indices.length+src.length-from);
  index.set(indices);
  index.set(src.subarray(from),indices.length);
  geo.setIndex(new T.BufferAttribute(index,1));
  for(const {name,source,values} of attr){
    const v=new source.array.constructor(values.length+source.array.length);
    v.set(source.array);v.set(values,source.array.length);
    geo.setAttribute(name,new T.BufferAttribute(v,source.itemSize,source.normalized));
  }
}
