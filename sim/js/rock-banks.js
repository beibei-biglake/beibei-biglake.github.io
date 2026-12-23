import * as T from '../vendor/three.module.min.js';

// Refine only the steep cuts *outside* the piste. Transition edges have
// zero displacement, so adjacent chunks can still use the original DEM.
// Reconstructible on quality changes without an additional asset request.
const n=1024,half=4096,span=8,sub=4,small=5,per=small*small;
const clamp=T.MathUtils.clamp, smooth=T.MathUtils.smoothstep;
const linear=(a,b,c,d,u,v)=>a*(1-u)*(1-v)+b*u*(1-v)+c*(1-u)*v+d*u*v;
const triangle=(a,b,c,d,u,v)=>u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+b*(1-v)+c*(1-u);

function roughen(x,y,z,slope){
  // Tilt the beds through the cut. Compress heights at a ledge and steepen
  // their transitions. The two bands do not share the original grid period.
  const a=.376*x+.138*z;
  const b=.529*z-.224*x;
  const joint=.33*Math.sin(a+.47*Math.sin(b))+.21*Math.sin(b+.076*y);
  const shift=joint-.28*Math.abs(Math.sin(.958*x+.327*z)+.36*Math.cos(.72*z));
  const step=y*.76+.16*x+.086*z+joint*.37;
  const strata=.493*Math.sin(step)+.122*Math.sin(2*step);
  const chip=.174*Math.sin(1.416*z-.79*x+.33*y);
  return -.22+strata+(shift+chip)*Math.min(2.69,slope);
}

// Paint a narrow buffer on the actual 2 m refinement lattice. The pad
// includes a full triangle diagonal and the distance between line samples.
// A soft edge lets broken rock reach the verge without a straight 8 m cut.
function clearance(world){
  const size=n*sub, unit=span/sub;
  const grid=new Uint8Array((size+1)**2);
  const pad=3.54,fade=5.1;
  const mark=(x,z,radius)=>{
    const r=radius+pad+fade, r0=(radius+pad)**2;
    const i0=Math.max(0,Math.ceil((x-r+half)/unit)), i1=Math.min(size,(x+r+half)/unit);
    for(let j=Math.max(0,Math.ceil((z-r+half)/unit));j<=size&&j*unit-half<=z+r;j++){
      const dz=(j*unit-half-z)**2;
      const k=j*(size+1);
      for(let i=i0;i<=i1;i++){
        if(grid[k+i]===255)continue;
        const d2=(i*unit-half-x)**2+dz;
        if(d2>=r*r)continue;
        const mask=d2<=r0?255:Math.round(255*smooth(r-Math.sqrt(d2),0,fade));
        if(mask>grid[k+i])grid[k+i]=mask;
      }
    }
  };
  for(const line of [...world.trails,...world.lifts]){
    const r=line.halfWidth||4;
    for(let i=1;i<line.points.length;i++){
      const [x,,z]=line.points[i-1],end=line.points[i];
      const dx=end[0]-x,dz=end[2]-z;
      const pieces=Math.max(1,Math.ceil(Math.hypot(dx,dz)/3.9));
      for(let j=0;j<=pieces;j++)mark(x+dx*j/pieces,z+dz*j/pieces,r);
    }
  }
  for(const p of world.manifest.landmarks)mark(p.x,p.z,81);
  const powder=world.manifest.powderZone;
  if(powder)mark(powder.center[0],powder.center[2],Math.max(powder.radiusX,powder.radiusZ)+20);
  return (x,z)=>1-grid[((z+half)/unit)*(size+1)+(x+half)/unit]/255;
}

export function surveyBanks(world,segs){
  if(segs!==128 || world.manifest.worldSizeM!==8192)return null;
  const indices=new Uint32Array(n*n);
  const strength=new Float32Array((n+1)*(n+1));
  const grades=new Float32Array(strength.length);
  const h=world.renderHeight;
  const splat=world.splatData, size=world.splatSize;
  const at=(x,z)=>x+z*(n+1);
  const cells=[],free=clearance(world);
  for(let j=1;j<n;j++){
    const z=j*span-half,offset=Math.round(j*(size-1)/n)*size;
    for(let i=1;i<n;i++){
      const corridor=splat[(offset+Math.round(i*(size-1)/n))*4+3];
      if(corridor<36 || corridor>238)continue;
      const x=i*span-half;
      const slope=Math.hypot(h(x+8,z)-h(x-8,z),h(x,z+8)-h(x,z-8))/16;
      if(slope<.542)continue;
      if(!free(x,z)&&!free(x+6,z)&&!free(x-6,z)&&!free(x,z+6)&&!free(x,z-6))continue;
      const weight=smooth(slope,.54,.915)*smooth(corridor,35,95);
      const v=at(i,j);
      strength[v]=weight;
      grades[v]=weight*slope;
      for(let dz=-1;dz<=0;dz++)for(let dx=-1;dx<=0;dx++){
        const id=i+dx+n*(j+dz);
        if(indices[id])continue;
        cells.push(id);
        indices[id]=cells.length;
      }
    }
  }
  const heights=new Float32Array((1+cells.length)*per);
  const normal=new Int16Array(heights.length*3);
  const cover=new Float32Array(heights.length);
  for(const id of cells){
    const base=indices[id]*per;
    const i=id%n,j=id>>10,x0=i*span-half,z0=j*span-half;
    const a=at(i,j),b=a+1,c=a+n+1,d=c+1;
    const A=h(x0,z0),B=h(x0+span,z0),C=h(x0,z0+span),D=h(x0+span,z0+span);
    for(let row=0;row<=sub;row++)for(let col=0;col<=sub;col++){
      const u=col/sub,v=row/sub,k=base+col+row*small;
      const x=x0+span*u,z=z0+span*v;
      const w=linear(strength[a],strength[b],strength[c],strength[d],u,v);
      const coarse=triangle(A,B,C,D,u,v);
      let value=coarse;
      if(w>0){
        const slope=linear(grades[a],grades[b],grades[c],grades[d],u,v)/w;
        const blend=smooth(w,0,.84)*free(x,z);
        const fine=h(x,z);
        const delta=clamp((fine-coarse)*.78,-4.2,4.2)+roughen(x,fine,z,slope);
        value+=delta*blend;
        cover[k]=blend;
      }
      heights[k]=value;
    }
  }
  function altitude(x,z,original){
    const a=(x+half)/span,b=(z+half)/span;
    const i=Math.floor(a),j=Math.floor(b);
    if(i<0 || i>=n || j<0 || j>=n)return original;
    const index=indices[j*n+i];
    if(!index)return original;
    const sx=sub*(a-i),sz=sub*(b-j);
    const u=sx|0,v=sz|0,k=index*per+v*small+u;
    if((sx-u)+(sz-v)<=1){
      if(!(cover[k]||cover[k+1]||cover[k+small]))return original;
    }else if(!(cover[k+1]||cover[k+small]||cover[k+small+1]))return original;
    return triangle(heights[k],heights[k+1],heights[k+small],heights[k+small+1],sx-u,sz-v);
  }
  // Sample the same coarse triangle at an unmodified edge when calculating
  // normals. Its height between grid points can differ from the 4 m DEM.
  const y=(x,z)=>{
    const x0=Math.floor(x/span)*span,z0=Math.floor(z/span)*span;
    const coarse=triangle(h(x0,z0),h(x0+span,z0),h(x0,z0+span),h(x0+span,z0+span),
      (x-x0)/span,(z-z0)/span);
    return altitude(x,z,coarse);
  };
  for(const id of cells){
    const base=indices[id]*per;
    const x0=(id%n)*span-half,z0=(id>>10)*span-half;
    for(let row=0;row<=sub;row++)for(let col=0;col<=sub;col++){
      const k=base+col+row*small,x=x0+2*col,z=z0+2*row;
      const dx=y(x-1.8,z)-y(x+1.8,z),dz=y(x,z-1.8)-y(x,z+1.8);
      const r=32767/Math.hypot(dx,3.6,dz);
      normal[3*k]=Math.round(dx*r);
      normal[3*k+1]=Math.round(3.6*r);
      normal[3*k+2]=Math.round(dz*r);
    }
  }
  return {altitude,indices,normal,heights,cover,count:cells.length};
}

export function refineBankMesh(geo,banks,cx,cz){
  if(!banks)return;
  const cells=banks.indices;
  // The same stitched topology serves coarse piste shoulders. Preserve
  // the outer mountain skirts, which only exist at those lower tiers.
  const seg=banks.segs||128,sub=banks.sub||4,small=sub+1,per=small*small;
  const m=seg+1,grid=seg*seg,n=8*seg;
  const skirt=geo.index?.array.subarray(grid*6);
  const fine=new Uint32Array(grid),stitch=new Uint8Array(grid);
  let extra=0,faces=2*grid+(skirt?.length||0)/3;
  const count=geo.attributes.position.count;
  for(let z=0;z<seg;z++)for(let x=0;x<seg;x++){
    const i=cx*seg+x,j=cz*seg+z,id=j*n+i,k=z*seg+x;
    if(cells[id]){
      fine[k]=cells[id]*per;
      extra+=per;faces+=2*sub*sub-2;
    }else{
      const flags=(!i||!cells[id-1]?0:1)|(cells[id-n]?2:0)|
        (cells[id+n]?4:0)|(i===n-1||!cells[id+1]?0:8);
      if(!flags)continue;
      stitch[k]=flags;
      for(const bits of [flags&3,flags>>2]){
        if(!bits)continue;
        const split=bits===3?2:1;
        extra+=1+split*(sub-1);faces+=2+split*(sub-1);
      }
    }
  }
  if(!extra)return;
  const attrs=['position','normal','color','uv'].map(name=>{
    const att=geo.attributes[name],size=att.itemSize;
    const dst=new Float32Array((count+extra)*size);
    dst.set(att.array);
    return {name,size,dst};
  });
  const [pos,norm]=attrs.map(s=>s.dst);
  const indices=count+extra<65535?new Uint16Array(faces*3):new Uint32Array(faces*3);
  let k=count,o=0;
  const tri=(a,b,c)=>{indices[o++]=a;indices[o++]=b;indices[o++]=c};
  // Fan only the triangle sharing a subdivided edge. Preserve its plane
  // and all neighbouring heights while avoiding T-junctions at the seam.
  function join(a,b,c,left,right){
    if(!left&&!right){tri(a,b,c);return}
    const center=k++;
    for(const {size,dst} of attrs){
      for(let l=0;l<size;l++)dst[center*size+l]=(dst[a*size+l]+dst[b*size+l]+dst[c*size+l])/3;
    }
    function edge(v,w,split){
      let before=v;
      if(split)for(let i=1;i<sub;i++){
        const t=i/sub;
        for(const {size,dst} of attrs){
          for(let l=0;l<size;l++)dst[k*size+l]=(1-t)*dst[v*size+l]+t*dst[w*size+l];
        }
        tri(before,k,center);
        before=k++;
      }
      tri(before,w,center);
    }
    edge(a,b,left);edge(b,c,false);edge(c,a,right);
  }
  for(let z=0;z<seg;z++)for(let x=0;x<seg;x++){
    const a=z*m+x,b=a+1,c=a+m,d=c+1;
    const id=z*seg+x,offset=fine[id];
    if(!offset){
      const f=stitch[id];
      join(a,c,b,f&1,f&2);
      join(d,b,c,f&8,f&4);
      continue;
    }
    const first=k;
    for(let j=0;j<=sub;j++)for(let i=0;i<=sub;i++,k++){
      const u=i/sub,v=j/sub,source=offset+j*small+i;
      for(const {size,dst} of attrs){
        for(let l=0;l<size;l++){
          dst[k*size+l]=linear(dst[a*size+l],dst[b*size+l],dst[c*size+l],dst[d*size+l],u,v);
        }
      }
      pos[3*k+1]=banks.heights[source];
      const strength=banks.cover?.[source];
      if(strength)for(let l=0;l<3;l++)norm[3*k+l]+=(banks.normal[3*source+l]/32767-norm[3*k+l])*strength;
      if(i!==sub && j!==sub){
        const p=first+j*small+i;
        tri(p,p+small,p+1);tri(p+1,p+small,p+small+1);
      }
    }
  }
  if(skirt?.length){indices.set(skirt,o);o+=skirt.length;}
  if(k!==count+extra || o!==indices.length)throw new Error('Bad bank topology');
  for(const {name,size,dst} of attrs)geo.setAttribute(name,new T.BufferAttribute(dst,size));
  geo.setIndex(new T.BufferAttribute(indices,1));
}
