import * as T from '../vendor/three.module.min.js';

// Small local light maps sit directly on the displaced snow. They require
// neither a transparent plane above the piste nor additional point lights.
export class SnowPools {
  constructor(){
    this.entries=[];
    this.uniforms={
      uPortico:{value:new T.Vector4()},
      uWindowLight:{value:null},
    };
  }

  add(group,extent,sources,cover=[]){
    group.updateWorldMatrix(true,false);
    const center=group.getWorldPosition(new T.Vector3());
    const x=center.x,z=center.z;
    const inv=group.matrixWorld.clone().invert();
    let cluster=this.entries.find(p=>Math.hypot(p.x-x,p.z-z)<105);
    if(!cluster){
      cluster={x,z,items:[]};
      this.entries.push(cluster);
    }
    cluster.items.push({x,z,inv,extent,sources,cover});
    const left=Math.min(...cluster.items.map(v=>v.x-v.extent*.5));
    const right=Math.max(...cluster.items.map(v=>v.x+v.extent*.5));
    const back=Math.min(...cluster.items.map(v=>v.z-v.extent*.5));
    const front=Math.max(...cluster.items.map(v=>v.z+v.extent*.5));
    cluster.x=.5*(left+right);
    cluster.z=.5*(back+front);
    cluster.w=Math.max(right-left,front-back);
    cluster.map?.dispose();
    cluster.map=null;
  }

  // Buildings that share a plaza also share a light map. Walking halfway
  // between the cafe and the terminal cannot turn off the other window.
  bake(cluster){
    const {x:cx,z:cz,w:extent}=cluster;
    const size=extent>65?512:256;
    const pixels=new Uint8Array(size*size*2);
    for(const item of cluster.items){
      const {sources,cover,x,z,inv}=item;
      const r=item.extent*.5;
      const texel=d=>Math.min(size,Math.max(0,Math.floor(size*(d/extent+.5))));
      const i0=texel(z-r-cz),i1=texel(z+r-cz);
      const j0=texel(x-r-cx),j1=texel(x+r-cx);
      const s=new T.Vector3();
      for(let i=i0;i<i1;i++)for(let j=j0;j<j1;j++){
        s.set(cx+extent*((j+.5)/size-.5),0,cz+extent*((i+.5)/size-.5));
        s.applyMatrix4(inv);
        let sum=0;
        for(const l of sources){
          const v=(s.z-l.z)/l.rz;
          if(v<-1 || v>1)continue;
          const u=(s.x-l.x)/(l.rx*(l.spread ? 1+l.spread*v:1));
          const r2=v*v+u*u;
          if(r2>=1)continue;
          let gain=(1-r2)**2*(l.power??1);
          if(l.mullions){
            const stripe=Math.cos(u*Math.PI*l.mullions);
            gain*=1-.47*Math.max(stripe,0)**4*(1-Math.max(v-.31,0));
          }
          sum+=gain;
        }
        let occlusion=0;
        for(const [x,z,w,d,fade,amount] of cover){
          const dx=Math.max(0,Math.abs(s.x-x)-w*.5);
          const dz=Math.max(0,Math.abs(s.z-z)-d*.5);
          const block=1-T.MathUtils.smoothstep(Math.sqrt(dx*dx+dz*dz),0,fade);
          occlusion+=(1-occlusion)*block*amount;
        }
        const k=(i*size+j)*2;
        pixels[k]=Math.max(pixels[k],Math.round(255*(1-Math.exp(-sum))*(1-occlusion)**2));
        pixels[k+1]=Math.max(pixels[k+1],Math.round(255*occlusion));
      }
    }
    const map=new T.DataTexture(pixels,size,size,T.RGFormat);
    map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.magFilter=T.LinearFilter;
    map.needsUpdate=true;
    cluster.map=map;
  }

  follow(position){
    let best=null,r=Infinity;
    for(const pool of this.entries){
      const d=Math.hypot(position.x-pool.x,position.z-pool.z);
      if(d<r){best=pool;r=d}
    }
    const u=this.uniforms;
    if(!best||r>155){
      u.uPortico.value.w=0;
      return;
    }
    if(!best.map)this.bake(best);
    u.uPortico.value.set(best.x,best.z,1/best.w,1-T.MathUtils.smoothstep(r,102,155));
    u.uWindowLight.value=best.map;
  }
}

export const porticoShader=`
  if(uPortico.w>0.){
    vec2 porticoUv=(metres-uPortico.xy)*uPortico.z+.5;
    float border=max(abs(porticoUv.x-.5),abs(porticoUv.y-.5));
    vec2 pool=texture2D(uWindowLight,porticoUv).rg*uPortico.w*(1.-smoothstep(.455,.5,border));
    float glow=pool.r;
    vec3 transmission=vec3(1.)-pool.g*vec3(.85,.77,.65);
    outgoingLight*=transmission;
    diffuseColor.rgb*=transmission;
    outgoingLight+=diffuseColor.rgb*glow*(uNight+.21*uDawn)*vec3(.62,.241,.057);
  }
`;
