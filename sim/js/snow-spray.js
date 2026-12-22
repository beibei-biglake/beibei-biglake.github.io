import * as THREE from '../vendor/three.module.min.js';

// A feathered centre and a broken, powdery fringe. Only built at startup.
function powderMask() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  function puff(x,y,r,a) {
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0, 'rgba(255,255,255,'+a+')');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x-r,y-r,r*2,r*2);
  }
  puff(64,64,57,0.84);
  for (let i=0;i<74;i++) {
    const t=i*2.39996, d=12+32*(i/74);
    puff(64+Math.sin(t)*d,64+Math.cos(t)*d,7+11*Math.abs(Math.sin(i*17)),0.27);
  }
  return new THREE.CanvasTexture(canvas);
}

const {clamp,lerp} = THREE.MathUtils;
const rand = Math.random;
export class SnowSprayParticles {
  constructor(scene, contact, floodlights) {
    this.contact = contact;
    this.floodlights = floodlights;
    this.count = 768;
    this.previous = new THREE.Vector3();
    this.vel = new Float32Array(this.count*3);
    this.life = new Float32Array(this.count);
    this.duration = new Float32Array(this.count);
    this.pos = new Float32Array(this.count*3);
    this.data = new Float32Array(this.count*4);
    const geo = this.geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos,3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('grain', new THREE.BufferAttribute(this.data,4).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = {
      mask:{value:powderMask()}, resolution:{value:720},
      shadow:{value:new THREE.Color()}, highlight:{value:new THREE.Color()},
      light:{value:0}, night:{value:0},
    };
    const mat = new THREE.ShaderMaterial({
      uniforms:this.uniforms,
      transparent:true, depthWrite:false,
      vertexShader:`
        attribute vec4 grain;
        uniform float resolution;
        varying vec4 v;
        void main(){
          if(grain.x<=0.){
            gl_Position=vec4(2.,2.,2.,1.);
            gl_PointSize=1.;
            v=vec4(0.);
            return;
          }
          vec4 view=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*view;
          float age=1.-grain.x;
          float fog=1.-step(.5,grain.z);
          float size=grain.y*mix(.94, .57+1.8*age, fog);
          float px=size*resolution*.5*projectionMatrix[1][1]/max(.12,-view.z);
          gl_PointSize=clamp(px,1.,180.);
          v=vec4(grain.x,grain.z,grain.w, smoothstep(.24,1.4,-view.z)*min(1.,px));
        }`,
      fragmentShader:`
        varying vec4 v;
        uniform vec3 shadow,highlight;
        uniform float light,night;
        uniform sampler2D mask;
        void main(){
          vec2 st=gl_PointCoord-.5;
          float t=v.z+(1.-v.x)*1.2;
          vec2 uv=mat2(cos(t),-sin(t),sin(t),cos(t))*st;
          float a;
          float bright;
          if(v.y<.5){
            a=texture2D(mask,uv+.5).a*.245*v.x*v.x;
            bright=.36+.26*v.x-uv.y*.45;
          }else{
            a=(1.-smoothstep(.15,.50,length(uv*vec2(1.,1.36))))*smoothstep(0.,.45,v.x);
            bright=.75+.23*sin(v.z*9.);
          }
          vec3 color=mix(shadow,highlight,bright);
          color=mix(color,vec3(.95,.85,.74),night*light*.52);
          gl_FragColor=vec4(color,a*v.w);
          #include <colorspace_fragment>
        }`,
    });
    const points = this.points = new THREE.Points(geo,mat);
    const res = new THREE.Vector2();
    points.onBeforeRender = renderer => { this.uniforms.resolution.value=renderer.getDrawingBufferSize(res).y; };
    points.renderOrder=3;
    points.frustumCulled=false;
    scene.add(points);
    this.setLight('day');
    this.clear();
  }

  setLight(mode) {
    const u=this.uniforms, night=mode==='night', morning=mode==='morning';
    u.night.value=night ? 1 : 0;
    u.shadow.value.setHex(night ? 0x354d73 : morning ? 0xa998b5 : 0x95b1d2);
    u.highlight.value.setHex(night ? 0x9eb9de : morning ? 0xffecdc : 0xf7fcff);
    this.syncPool();
  }

  syncPool() {
    this.uniforms.light.value=this.floodlights?.nearLight || 0;
  }

  clear() {
    this.cursor=0;
    this.data.fill(0);
    this.life.fill(0);
    this.points.visible=false;
    this.pending=0;
    this.link=false;
    this.collision=0;
  }

  // Scatter from the cutting edge. Crystals follow a ballistic path,
  // fine powder drifts and expands. The burst on impact travels both ways.
  spawn(p, power, impact, index, ratio) {
    const c=this.contact, ski=p.boardType==='ski';
    const i=this.cursor, j=i*3, k=i*4;
    this.cursor=(i+1)%this.count;
    const sign=impact ? (index%2 ? 1 : -1) : Math.sign(c.roll || c.side);
    const powder=p.inPowderZone;
    const fog=rand()<0.38;
    const chunk=!fog && rand()<0.16;
    const fan=0.3+rand()*0.85;
    const edge=ski ? (rand()<.7 ? sign : -sign)*.154 - sign*.049 : -sign*.13;
    const z=-.64+rand()*(.49+.88*c.brake+(impact ? .42 : 0));
    const side=edge + sign*rand()*.08;
    const lift=.032+rand()*.035;
    const vSide=sign*fan*(1.5+power*(fog ? 4.6 : 5.7));
    const vUp=(.42+rand()*(fog ? 1.7 : 3.1))*power*(powder ? 1.38 : 1);
    const vBack=-(.35+rand()*1.25);
    const f=c.forward, l=c.left, n=c.normal;
    this.pos[j]   = lerp(this.previous.x,c.center.x,ratio)+l.x*side+f.x*z+n.x*lift;
    this.pos[j+1] = lerp(this.previous.y,c.center.y,ratio)+l.y*side+f.y*z+n.y*lift;
    this.pos[j+2] = lerp(this.previous.z,c.center.z,ratio)+l.z*side+f.z*z+n.z*lift;
    this.vel[j]   = f.x*vBack + l.x*vSide + n.x*vUp;
    this.vel[j+1] = f.y*vBack + l.y*vSide + n.y*vUp;
    this.vel[j+2] = f.z*vBack + l.z*vSide + n.z*vUp;
    this.life[i]=this.duration[i]=(fog ? .43+rand()*.34 : .24+rand()*.34)*(powder ? 1.2 : 1);
    this.data[k]=1;
    this.data[k+1]=fog ? (.24+rand()*.45)*(.63+power*.50)*(powder ? 1.36 : 1) :
      (chunk ? .040+rand()*.035 : .009+rand()*.027);
    this.data[k+2]=fog ? 0 : 1;
    this.data[k+3]=rand()*6.28;
  }

  update(dt,p,density=1) {
    const c=this.contact;
    this.syncPool();
    if (!this.link || this.previous.distanceToSquared(c.center)>64) this.previous.copy(c.center);
    let alive=false;
    const drag=Math.exp(-dt*2.65);
    for (let i=0;i<this.count;i++) {
      if (this.life[i]<=0) continue;
      const j=i*3,k=i*4;
      this.life[i]-=dt;
      this.data[k]=Math.max(0,this.life[i]/this.duration[i]);
      if(this.life[i]<=0) continue;
      alive=true;
      if(this.data[k+2]===0) {
        this.vel[j]*=drag; this.vel[j+1]*=drag; this.vel[j+2]*=drag;
        this.vel[j+1]-=dt*.64;
      } else {
        this.vel[j+1]-=dt*10.8;
      }
      this.pos[j]+=this.vel[j]*dt;
      this.pos[j+1]+=this.vel[j+1]*dt;
      this.pos[j+2]+=this.vel[j+2]*dt;
    }
    // Budget by seconds rather than by render frames. Suppress straight-line
    // glitter and taper the plume to zero as the rider crosses between edges.
    const load=clamp(Math.abs(c.roll)*2.6,0,1);
    const speed=clamp((p.speed-1.0)/10,0,1);
    const energy=clamp(Math.max(load*(.4+p.carveIntensity*.68),c.brake*1.12,p.inPowderZone ? .24 : 0)*speed,0,1.3);
    if(p.grounded && !p.crashTimer && energy>.035) {
      this.pending+=Math.min(dt,.05)*energy*density*(p.inPowderZone ? 1040 : 760);
      const count=Math.floor(this.pending);
      this.pending-=count;
      for(let i=0;i<count;i++) this.spawn(p,energy,false,i,(i+rand())/count);
      alive ||= count>0;
    } else this.pending=0;
    const burst=Math.max(c.impact,this.collision);
    if(burst>0) {
      const count=Math.ceil(125*burst*density);
      for(let i=0;i<count;i++) this.spawn(p,burst,true,i,1);
      alive=true;
    }
    this.collision=0;
    this.previous.copy(c.center);
    this.link=p.grounded;
    this.points.visible=alive;
    if(alive) this.geo.attributes.grain.needsUpdate=this.geo.attributes.position.needsUpdate=true;
  }
}
