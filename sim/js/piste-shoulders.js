// A 16–32 m terrain triangle can bridge a whole cut on a traverse. Correct
// only the cells where this happens at a fence. Outside the affected strips
// the coarse terrain, chunk boundaries and collision heightfield are unchanged.
const triangle=(a,b,c,d,u,v)=>u+v<=1?a*(1-u-v)+b*u+c*v:d*(u+v-1)+b*(1-v)+c*(1-u);

export function surveyShoulders(world,spans,segs){
  if(segs>=128)return null;
  const n=segs*8,half=world.manifest.worldSizeM/2,step=2*half/n;
  // Cap the low tier at 3x3 (10.7 m spacing), rather than rebuilding
  // every affected 32 m cell at the maximum terrain resolution.
  const sub=Math.min(3,Math.ceil(step/8)),size=sub+1,per=size*size;
  const tolerance=Math.max(1,step/22);
  const indices=new Uint32Array(n*n),cells=[];
  const h=world.renderHeight;
  function mark(id){
    if(indices[id])return;
    cells.push(id);
    indices[id]=cells.length;
  }
  function sample(x,z){
    const i=Math.floor((x+half)/step),j=Math.floor((z+half)/step);
    const x0=i*step-half,z0=j*step-half,u=(x-x0)/step,v=(z-z0)/step;
    const y=triangle(h(x0,z0),h(x0+step,z0),h(x0,z0+step),h(x0+step,z0+step),u,v);
    if(Math.abs(h(x,z)-y)<tolerance)return;
    const id=i+j*n;
    mark(id);
    // Near an edge the adjacent cell has to share the displaced vertices.
    if(u*sub<1)mark(id-1);
    if((1-u)*sub<1)mark(id+1);
    if(v*sub<1)mark(id-n);
    if((1-v)*sub<1)mark(id+n);
  }
  for(const s of spans){
    if(!s.trailId)continue;
    sample(s.x1,s.z1);
    sample((s.x1+s.x2)*.5,(s.z1+s.z2)*.5);
    sample(s.x2,s.z2);
  }
  const heights=new Float32Array((cells.length+1)*per);
  for(const id of cells){
    const x=(id%n)*step-half,z=Math.floor(id/n)*step-half,k=indices[id]*per;
    const a=h(x,z),b=h(x+step,z),c=h(x,z+step),d=h(x+step,z+step);
    for(let j=0;j<=sub;j++)for(let i=0;i<=sub;i++){
      const u=i/sub,v=j/sub;
      const seam=(!i&&!indices[id-1])||(i===sub&&!indices[id+1])||
        (!j&&!indices[id-n])||(j===sub&&!indices[id+n]);
      heights[k+j*size+i]=seam?triangle(a,b,c,d,u,v):h(x+step*u,z+step*v);
    }
  }
  function altitude(x,z,original){
    const a=(x+half)/step,b=(z+half)/step,i=Math.floor(a),j=Math.floor(b);
    const id=indices[j*n+i];
    if(!id)return original;
    const u=(a-i)*sub,v=(b-j)*sub,col=Math.floor(u),row=Math.floor(v),k=id*per+row*size+col;
    return triangle(heights[k],heights[k+1],heights[k+size],heights[k+size+1],u-col,v-row);
  }
  return {indices,heights,altitude,segs,sub,step,count:cells.length};
}
