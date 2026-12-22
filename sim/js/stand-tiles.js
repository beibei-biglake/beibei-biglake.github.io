import * as T from '../vendor/three.module.min.js';

// One draw for the visible forest. The immutable instance table is grouped
// into terrain tiles. Upload only a pair of indices per 32 visible crowns,
// even when the full map contains hundreds of thousands of instances.
const block=32,side=256,width=1024;
export function standTiles(geometry,anchor,shape,slope,count){
  const groups=new Map();
  for(let i=0;i<count;i++){
    const k=4*i;
    const rx=Math.floor(anchor[k]/side),rz=Math.floor(anchor[k+2]/side);
    const code=rz*256+rx;
    let g=groups.get(code);
    if(!g){
      g={cx:(rx+.5)*side,cz:(rz+.5)*side,lo:Infinity,hi:-Infinity,items:[]};
      groups.set(code,g);
    }
    g.items.push(i);
    g.lo=Math.min(g.lo,anchor[k+1]);
    g.hi=Math.max(g.hi,anchor[k+1]);
  }
  const tiles=[];
  const height=Math.max(1,Math.ceil(count*3/width));
  const table=new Float32Array(width*height*4);
  let cursor=0,blocks=0;
  for(const [,group] of [...groups].sort((a,b)=>a[0]-b[0])){
    const {cx,cz,hi,lo,items}=group;
    const start=cursor;
    for(const id of items){
      const k=cursor++*12;
      for(let lane=0;lane<4;lane++){
        table[k+lane]=anchor[id*4+lane];
        table[k+4+lane]=shape[id*4+lane];
      }
      table[k+8]=slope[2*id];table[k+9]=slope[2*id+1];
    }
    const center=new T.Vector3(cx,(hi+lo)*.5,cz);
    // Bound every billboard including its slope offset, crown and wind.
    const radius=Math.hypot(side*Math.SQRT1_2,(hi-lo)*.5)+58;
    const sphere=new T.Sphere(center,radius);
    const groupsNeeded=Math.ceil(items.length/block);
    tiles.push({start,end:cursor,sphere});
    blocks+=groupsNeeded;
  }
  const texture=new T.DataTexture(table,width,height,T.RGBAFormat,T.FloatType);
  texture.magFilter=texture.minFilter=T.NearestFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  const slots=new T.InstancedBufferAttribute(new Float32Array(blocks*2),2,false,block);
  slots.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('instanceSpan',slots);
  geometry.instanceCount=0;
  const stats={total:count,tiles:tiles.length,shown:0,trees:0};
  function select(frustum,eye,ranges){
    const range=5480*(ranges.x>40 ? 1 : ranges.x>30 ? .86 : ranges.x>20 ? .66 : .48);
    let n=0,trees=0,shown=0,dirty=false;
    for(const {start,end,sphere} of tiles){
      if(sphere.center.distanceToSquared(eye)>(range+sphere.radius)**2||
          !frustum.intersectsSphere(sphere))continue;
      for(let j=start;j<end;j+=block){
        if(slots.array[2*n]!==j||slots.array[2*n+1]!==end){
          slots.setXY(n,j,end);
          dirty=true;
        }
        n++;
      }
      trees+=end-start;
      shown++;
    }
    stats.shown=shown;
    stats.trees=trees;
    if(dirty){
      slots.clearUpdateRanges();
      slots.addUpdateRange(0,n*2);
      slots.needsUpdate=true;
    }
    geometry.instanceCount=n*block;
  }
  return {select,texture,stats};
}

export const standVertex=`
  uniform highp sampler2D uStandData;
  attribute vec2 instanceSpan;
  vec4 readStand(int index){
    return texelFetch(uStandData,ivec2(index%${width},index/${width}),0);
  }
`;

export const standLookup=`
  int id=int(instanceSpan.x)+gl_InstanceID%${block};
  if(id>=int(instanceSpan.y)){
    gl_Position=vec4(0.,0.,2.,1.);
    return;
  }
  vec4 anchor=readStand(id*3);
  vec4 shape=readStand(id*3+1);
  vec2 slope=readStand(id*3+2).xy;
`;
