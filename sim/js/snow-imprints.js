import * as THREE from '../vendor/three.module.min.js';

// Only the nearby 36–56 metres of snow need full resolution. The CPU retains
// a fixed ring of stroke segments. Reprojecting them avoids readback and keeps
// the texture stationary against the ground, including when travelling uphill.
const sizes={128:[1536,56],64:[1024,47],48:[768,36]};
const seconds=22;
const createPath=()=>({linked:false, x:0, z:0, left:new Float32Array(6), right:new Float32Array(6)});

// The renderer uses a max blend per channel. Two skiers crossing one another
// produce a compacted patch, with no double darkening or order dependency.
function imprintMesh(capacity,clock,frame,texture){
  const geo=new THREE.BufferGeometry();
  const index=new Uint16Array(capacity*6);
  for(let i=0;i<capacity;i++){
    const j=i*4;
    index.set([j,j+1,j+2,j+1,j+3,j+2],6*i);
  }
  geo.setIndex(new THREE.BufferAttribute(index,1));
  geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(capacity*12),3).setUsage(THREE.DynamicDrawUsage));
  const mat=new THREE.ShaderMaterial({
    uniforms:{clock,frame,pattern:texture},
    vertexShader:`
      uniform float clock;
      uniform vec3 frame;
      attribute vec3 pressure;
      varying vec2 strip,world;
      varying vec3 load;
      void main(){
        strip.x=position.z;
        load=pressure;
        world=position.xy;
        strip.y=1.-smoothstep(13.,${seconds.toFixed(1)}, clock-uv.x);
        strip.y*=uv.y;
        gl_Position=vec4((position.xy-frame.xy)*frame.z*2.,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D pattern;
      varying vec2 strip,world;
      varying vec3 load;
      void main(){
        vec2 frost=texture2D(pattern,world*.36).ba-.5;
        float bias=load.x;
        float shift=(.087*frost.x+.053*frost.y)*abs(bias);
        float r=abs(strip.x+shift);
        float valley=1.-smoothstep(.04,.59,r);
        float ridge=1.-smoothstep(.04,.354,abs(r-.619));
        float compact=1.-smoothstep(.14,.76,r);
        ridge*=1.+bias*strip.x*.683+abs(bias)*(.44*frost.x+.29*frost.y);
        if(load.z>2.5){
          float hole=length(vec2(strip.x,load.y));
          valley=1.-smoothstep(.056,.48,hole);
          ridge=(1.-smoothstep(.056,.31,abs(hole-.513)))*.65;
          compact=1.-smoothstep(.14,.85,hole);
        }else if(load.z>.5){
          float along=load.y;
          float arrest=1.-smoothstep(.53,.94,abs(along));
          float stamp=abs(strip.x)+frost.y*.079+frost.x*.081;
          float ski=step(1.5,load.z);
          float gap=abs(stamp-.204*ski);
          valley=(1.-smoothstep(.027,mix(.391,.197,ski),gap))*arrest;
          float debris=length(vec2(stamp*1.28,along*1.14))-.128*frost.x-.056*frost.y;
          float side=1.-smoothstep(.018,.308,abs(stamp-.453-.089*frost.x));
          ridge=(side*arrest*.89+.497*(1.-smoothstep(.0,.192,abs(debris-.855))))*
            smoothstep(.235,.793,stamp+.154)*(1.08+.97*frost.x+.83*frost.y);
          compact=(1.-smoothstep(.35,.93,debris))*arrest;
        }
        gl_FragColor=vec4(valley,ridge*.77,compact,1.)*strip.y;
      }`,
    depthWrite:false,depthTest:false,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendEquation:THREE.MaxEquation,
    blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,toneMapped:false,
  });
  geo.setAttribute('pressure',new THREE.BufferAttribute(new Float32Array(capacity*12),3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(capacity*8),2).setUsage(THREE.DynamicDrawUsage));
  const mesh=new THREE.Mesh(geo,mat);
  mesh.frustumCulled=false;
  return mesh;
}

export class SnowImprints {
  constructor(surface,segments,capacity=8192){
    this.uniforms=surface.uniforms;
    this.blank=this.uniforms.uFresh.value;
    this.frame=this.uniforms.uSnowRect;
    this.capacity=Math.min(16384,capacity);
    this.paths=new Map();
    this.clock={value:0};
    this.scene=new THREE.Scene();
    this.scene.background=new THREE.Color(0);
    this.camera=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
    const mesh=imprintMesh(this.capacity,this.clock,this.frame,this.uniforms.uPowder);
    this.landing=new Float32Array(6);
    this.scene.add(mesh);
    this.geometry=mesh.geometry;
    this.setQuality(segments);
  }

  setQuality(segments){
    if(this.quality===segments)return;
    this.quality=segments;
    const q=sizes[segments];
    this.target?.dispose();
    this.target=null;
    this.span=0;
    if(q){
      this.span=q[1];
      this.target=new THREE.WebGLRenderTarget(q[0],q[0],{
        depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
        minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
      });
    }
    this.clear();
  }

  clear(){
    this.count=this.first=this.pending=this.cursor=0;
    this.dirty=false;
    this.paths.clear();
    this.clock.value=0;
    this.geometry.setDrawRange(0,0);
    this.frame.value.set(0,0,0);
    this.uniforms.uFresh.value=this.blank;
  }

  advance(dt,snowfall=0){
    if(!this.target)return;
    this.clock.value+=Math.max(0,dt)*(1+1.764*snowfall*snowfall);
    if(this.count&&this.clock.value-this.lastStroke>=seconds)this.clear();
    else if(this.count)this.dirty=true;
  }

  detach(id){
    const path=this.paths.get(id);
    if(path)path.linked=false;
  }

  // A freshly landed, still rotating deck is excluded from the regular
  // strip. Stamp the entire base once, in its actual touchdown orientation.
  impact(c,ski,soft,force){
    if(!this.target||force<=0)return;
    const f=c.forward,l=c.left,p=c.center;
    const width=(ski ? .697:.426)+.091*force+(soft ? .183:0);
    const length=(ski?1.076:.944)+.127*force;
    const weight=Math.min(1,Math.pow(force,.69)*(soft?1.099:.94));
    const end=this.landing;
    end[0]=p.x-f.x*length;
    end[1]=p.z-f.z*length;
    end[2]=l.x*width;
    end[3]=l.z*width;
    end[4]=weight;
    this.segment(end,p.x+f.x*length,p.z+f.z*length,end[2],end[3],weight,0,ski?2:1);
  }

  player(p,c){
    if(!this.target)return;
    if(!p.grounded || p.crashTimer>0 || Math.abs(c.spin)>.76){
      this.detach(-1);
      return;
    }
    if(c.poles)for(const pole of c.poles){
      if(!pole.hit)continue;
      const f=c.forward,l=c.left,q=pole.tip,end=this.landing;
      const w=p.inPowderZone ? .115 : .084;
      end[0]=q.x-f.x*.136;
      end[1]=q.z-f.z*.136;
      end[2]=l.x*w;
      end[3]=l.z*w;
      end[4]=.837;
      this.segment(end,q.x+f.x*.136,q.z+f.z*.136,end[2],end[3],end[4],0,3);
    }
    this.sample(-1,c,p.boardType==='ski',p.inPowderZone,1);
  }

  skier(a,fresh,px,pz){
    if(!this.target)return;
    if(fresh || a.hop>.002 || (a.wx-px)**2+(a.wz-pz)**2>63*63){
      this.detach(a.id);
      return;
    }
    if(a.landing===1)this.impact(a.contact,a.isSki,false,.48);
    this.sample(a.id,a.contact,a.isSki,false,.79);
  }

  sample(id,c,ski,soft,intensity){
    let path=this.paths.get(id);
    if(!path){path=createPath();this.paths.set(id,path)}
    const x=c.center.x-c.forward.x*.47, z=c.center.z-c.forward.z*.47;
    const d2=(path.x-x)**2+(path.z-z)**2;
    if(path.ski!==ski||d2>3.2**2)path.linked=false;
    if(path.linked&&d2<(id<0 ? .20:.44)**2)return;
    const carve=Math.min(1,Math.abs(c.roll)*2.5);
    const brake=c.brake||0;
    const force=intensity*Math.min(1,.56+carve*.26+brake*.13+(soft ? .18:0)+(c.impact||0)*.18);
    const bias=Math.sign(c.roll||c.side||0)*Math.min(1,carve*.71+brake*.87);
    const width=ski ? .127+brake*.103+(soft ? .051:0) : .262-.119*carve+.337*brake+(soft ? .141:0);
    const shift=-(c.edge||0)*(ski ? .049:.12*(1-brake));
    for(let side=0;side<(ski?2:1);side++){
      const off=shift+(ski?(side===0 ? .154:-.154):0);
      const end=side?path.right:path.left;
      const ex=x+c.left.x*off, ez=z+c.left.z*off;
      const rx=c.left.x*width, rz=c.left.z*width;
      if(path.linked)this.segment(end,ex,ez,rx,rz,force,bias);
      end[5]=bias;
      end[0]=ex; end[1]=ez; end[2]=rx; end[3]=rz; end[4]=path.linked ? force:force*.23;
    }
    path.linked=true;
    path.x=x; path.z=z; path.ski=ski;
  }

  segment(p,x,z,dx,dz,force,bias=0,kind=0){
    const {position,uv,pressure}=this.geometry.attributes,k=this.cursor*4;
    if(!this.pending)this.first=this.cursor;
    for(let j=0;j<2;j++){
      const s=j*2-1;
      position.setXYZ(k+j,p[0]+s*p[2],p[1]+s*p[3],s);
      position.setXYZ(k+j+2,x+s*dx,z+s*dz,s);
      uv.setXY(k+j,this.clock.value,p[4]);
      uv.setXY(k+j+2,this.clock.value,force);
      pressure.setXYZ(k+j,p[5],-1,kind);
      pressure.setXYZ(k+j+2,bias,1,kind);
    }
    this.lastStroke=this.clock.value;
    this.cursor=(this.cursor+1)%this.capacity;
    this.count=Math.min(this.capacity,this.count+1);
    this.pending++;
    this.dirty=true;
  }

  upload(){
    if(!this.pending)return;
    const {position,uv,pressure}=this.geometry.attributes;
    for(const buf of [position,uv,pressure]){
      const stride=4*buf.itemSize;
      buf.clearUpdateRanges();
      if(this.pending>=this.capacity)buf.addUpdateRange(0,stride*this.capacity);
      else{
        const n=Math.min(this.pending,this.capacity-this.first);
        buf.addUpdateRange(this.first*stride,n*stride);
        if(n<this.pending)buf.addUpdateRange(0,(this.pending-n)*stride);
      }
      buf.needsUpdate=true;
    }
    this.geometry.setDrawRange(0,this.count*6);
    this.pending=0;
  }

  draw(renderer,center){
    if(!this.target||!this.dirty||!this.count)return;
    this.upload();
    const pitch=this.span/this.target.width;
    const snap=x=>Math.round(x/pitch)*pitch;
    this.frame.value.set(snap(center.x),snap(center.z),1/this.span);
    this.uniforms.uFresh.value=this.target.texture;
    const previous=renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    try{
      renderer.render(this.scene,this.camera);
      this.dirty=false;
    } finally {
      renderer.setRenderTarget(previous);
    }
  }
}
