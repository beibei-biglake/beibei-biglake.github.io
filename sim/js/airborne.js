import * as T from '../vendor/three.module.min.js';
import {windShader,sampleWind} from './mountain-wind.js';

// A stretched chain of optically thin cross-sections forms the bulk flow.
// The plume, individual ice grains and nozzle fans share one trajectory.
// Integrating linear drag analytically keeps the animation frame-rate independent.
export function jetTravel(dst,age,dir,wind){
  const tau=(1-Math.exp(-1.18*age))/1.18;
  dst.copy(dir).multiplyScalar(25.6*tau);
  dst.x+=wind.x*(age-tau)*.742;
  dst.y+=(wind.y-5.64)*(age-tau);
  dst.z+=wind.z*(age-tau)*.742;
  return dst;
}

// Intersect the prevailing flow with the currently rendered snow, then
// approximate the small landing patch with a tangent plane. The transient
// curls can wander across it without moving the accumulated snowbank.
export function sprayContact(world,g){
  const {nozzle,jet}=g;
  const wind=sampleWind(new T.Vector3(),nozzle.x,nozzle.y,nozzle.z,0);
  const p=new T.Vector3(),snow=world.snowHeight;
  const height=age=>{
    jetTravel(p,age,jet,wind).add(nozzle);
    return p.y-snow(p.x,p.z);
  };
  let lo=0,hi=.25;
  while(height(hi)>0&&hi<8){lo=hi;hi+=.25}
  for(let i=0;i<11;i++){
    const t=(lo+hi)*.5;
    if(height(t)>0)lo=t;
    else hi=t;
  }
  height(hi);
  p.y=snow(p.x,p.z);
  const dx=snow(p.x+2,p.z)-snow(p.x-2,p.z);
  const dz=snow(p.x,p.z+2)-snow(p.x,p.z-2);
  const n=new T.Vector3(-dx,4,-dz).normalize();
  const d=n.dot(nozzle)-n.dot(p);
  return {point:p,age:hi,plane:new T.Vector4(n.x,n.y,n.z,d)};
}

export function powerAt(gun,light){
  const n=gun.number;
  if(n%5===0)return light.uNight.value ? .88 : light.uDawn.value ? .94 : .66;
  if(light.uNight.value&&n%2===0)return .86;
  if(light.uDawn.value&&n%3===0)return .74;
  return 0;
}

const stream=`
  uniform float uClock,uDawn,uNight;
  uniform vec3 uSunVector;
  uniform vec4 uLightFrame;
  uniform sampler2D uPisteLighting;
  attribute vec4 source,drive,landing;
  ${windShader}
  vec3 localWind(vec3 p,float t){
    vec2 breeze=mountainWind(p,t);
    float front=.071*p.x+.028*p.z-.51*t;
    float eddy=.059*p.z-.023*p.x+.32*t;
    float pulse=.207*p.x+.088*p.z-1.489*t;
    return vec3(breeze.x,.147*cos(eddy+pulse)+.084*sin(front),breeze.y);
  }
  float response(float age){
    return (1.-exp(-1.18*age))/1.18;
  }
  vec3 displace(vec3 launch,vec3 wind,float age){
    float span=response(age);
    return launch*span+vec3(.742*wind.x,wind.y-5.64,.742*wind.z)*(age-span);
  }
  float poolAt(vec3 p){
    if(uNight<.5)return 0.;
    vec2 uv=(p.xz-uLightFrame.xy)*uLightFrame.zw;
    return textureLod(uPisteLighting,uv,0.).r;
  }
  vec3 lightAir(vec3 center,vec3 view,float age,float smoke){
    float phase=pow(max(0.,dot(view,uSunVector)),5.);
    float lit=poolAt(center);
    vec3 noon=mix(vec3(.924,.972,1.),vec3(1.,.826,.731),uDawn);
    vec3 frost=mix(vec3(.287,.428,.635),vec3(.994,.833,.637),min(1.,lit*1.21));
    frost=mix(frost,vec3(.726,.838,1.),.29);
    frost+=vec3(.209,.148,.053)*exp(-age*4.2);
    vec3 light=mix(noon,frost,uNight)+vec3(.072,.056,.028)*phase;
    return mix(light,mix(vec3(.893,.904,.925),vec3(.482,.493,.506),uNight),smoke*.61);
  }
`;

const vaporVertex=stream+`
  uniform float uSlices;
  varying vec4 vFlow;
  varying vec2 vUv;
  varying vec3 vAir;
  varying float vSeed,vLanding;
  void main(){
    float j=position.z;
    if(j>=uSlices){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float s=(uSlices-j-.5)/uSlices;
    float smoke=step(.5,drive.w);
    float life=mix(max(3.75,1.28*(-drive.w)),6.25,smoke);
    float age=life*s*s;
    float release=uClock-age;
    vec3 flow=localWind(source.xyz,release);
    float seed=dot(source.xz,vec2(.136,.628));
    float swirl=release*2.387+seed;
    vec3 p=source.xyz;
    float radius,thick,ds;
    if(smoke>.5){
      float lag=age-(1.-exp(-age*1.26))*.793651;
      p.xz+=flow.xz*lag*.727;
      p.y+=age*1.04+1.81*(1.-exp(-age*.871));
      radius=.304+.624*age;
      ds=life*2.*s*(1.44+length(flow)*.51)/uSlices;
      thick=.733*(1.-smoothstep(.28,life,age));
    }else{
      p+=displace(drive.xyz*25.6,flow,age);
      float span=response(age);
      radius=.468+2.96*span+.659*age;
      ds=life*2.*s*(21.3*exp(-1.23*age)+4.1)/uSlices;
      thick=mix(1.286,.303,smoothstep(.018,.87,age));
      thick*=smoothstep(.0,.036,age)*(1.-smoothstep(1.163,life,age));
    }
    float roll=smoothstep(.02,.806,age);
    vec3 drift=vec3(sin(swirl),.61*cos(swirl*.868),.89*sin(swirl*.83+.24));
    drift+=.28*vec3(cos(swirl*2.71),sin(swirl*3.087),cos(swirl*2.61));
    p+=drift*(radius*roll*.187);
    float rise=dot(p-source.xyz,landing.xyz)+landing.w;
    float settle=(1.-smoke)*smoothstep(1.,2.4,age);
    float push=max(0.,.29*radius-rise)*settle;
    p+=landing.xyz*push;
    rise+=push;
    vec4 eye=viewMatrix*vec4(p,1.);
    float d=distance(p,cameraPosition);
    float nearFade=smoothstep(.38*radius,1.7*radius+.283,d);
    float depth=source.w*thick*ds/max(.01,radius)*nearFade;
    if(depth<.001||eye.z>-.15){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vSeed=seed;
    vFlow=vec4(release,age,depth,smoke);
    vAir=lightAir(p,(p-cameraPosition)/max(d,.1),age,smoke);
    vUv=position.xy;
    vec3 normalEye=mat3(viewMatrix)*landing.xyz;
    vec2 puffXY=vUv*radius;
    // Flatten and spread the lingering eddies as they hit the snow.
    puffXY-=normalEye.xy*dot(puffXY,normalEye.xy)*clamp(push/radius,0.,.64);
    vLanding=mix(12.,(rise+dot(puffXY,normalEye.xy))/radius,settle);
    eye.xy+=puffXY;
    gl_Position=projectionMatrix*eye;
  }
`;

const vaporFragment=`
  varying vec4 vFlow;
  varying vec2 vUv;
  varying vec3 vAir;
  varying float vSeed,vLanding;
  uniform highp sampler3D uCloudNoise;
  uniform int uCloudSteps;
  void main(){
    float radial=dot(vUv,vUv);
    if(radial>=1.)discard;
    float release=vFlow.x,age=vFlow.y;
    float motion=.41*release+vSeed;
    mat2 roll=mat2(cos(motion),sin(motion),-sin(motion),cos(motion));
    vec3 coord=vec3(roll*vUv,0.)*.391+vec3(.074*release,vSeed,.267*release);
    float a=.5,b=.5;
    if(uCloudSteps>0){
      a=texture(uCloudNoise,coord).r;
      b=texture(uCloudNoise,coord*2.77+.171).r;
    }
    float rough=.67*(a-.515)+.39*(b-.51);
    float body=max(0.,1.-radial+rough*.763);
    float grain=smoothstep(0.,.237,1.-radial);
    float alpha=(1.-exp(-vFlow.z*body*body*grain))*smoothstep(-.019,.21,vLanding);
    vec3 scattering=vAir*(.973+.081*rough+.031*vUv.y);
    gl_FragColor=vec4(scattering,alpha);
  }
`;

const grainVertex=stream+`
  uniform float uGrains,uPixels;
  varying vec4 vColor;
  varying vec2 vUv;
  float rand(float seed){return fract(52.982*fract(seed*.06711056));}
  void main(){
    float i=position.z;
    if(i>=uGrains||drive.w>.5){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float seed=i+dot(source.xz,vec2(.0173,.057));
    float index=mod(i,20.);
    float phase=6.28318531*index/20.;
    bool water=i<100.;
    vec3 dir=drive.xyz;
    vec3 side=normalize(vec3(dir.z,0.,-dir.x));
    vec3 up=cross(dir,side);
    vec3 normal=side*cos(phase)+up*sin(phase);
    vec3 start=source.xyz+normal*.621;
    float t0=floor(i/20.)*.019;
    float age=t0;
    float speed=25.6;
    float h=rand(seed*1.39),k=rand(seed*11.432);
    vec3 direction=dir-normal*.078;
    if(!water){
      float life=max(3.45,1.08*(-drive.w));
      age=fract(uClock/life+rand(seed*1.842))*life;
      float theta=rand(seed*5.016)*6.283185;
      vec3 radial=cos(theta)*side+sin(theta)*up;
      direction+=radial*sqrt(k)*.168;
      speed*=.826+.248*h;
    }
    vec3 flow=localWind(source.xyz,uClock-age);
    vec3 p=start+displace(direction*speed,flow,age);
    vec3 q=start+displace(direction*speed,flow,age+(water?.019:.006));
    vec4 eye=viewMatrix*vec4(p,1.);
    float d=max(.17,-eye.z);
    if(eye.z>-.56){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vec3 nextEye=(viewMatrix*vec4(q,1.)).xyz;
    vec2 slant=nextEye.xy-eye.xy+(nextEye.z-eye.z)*eye.xy/d;
    vec2 crossTrack=normalize(vec2(-slant.y,slant.x)+.00001);
    float pixels=2.*d/(projectionMatrix[1][1]*uPixels);
    float along=position.y*.5+.5;
    float width=water ? .012+age*.82 : mix(.0053,.024,k*k);
    float envelope=water ? .44*(1.-smoothstep(.0,.113,t0)) :
      (.294+.67*h)*smoothstep(.0,.069,age)*(1.-smoothstep(.71,max(3.24,-drive.w),age));
    float clearance=dot(p-source.xyz,landing.xyz)+landing.w;
    envelope*=mix(1.,smoothstep(.0,.157,clearance),smoothstep(.93,1.61,age));
    envelope*=source.w*smoothstep(.55,3.82,d)*min(1.,width/(pixels*.476));
    vColor=vec4(lightAir(p,normalize(p-cameraPosition),age,0.)*1.076,envelope);
    vUv=vec2(position.x,position.y*(water ? .46:1.));
    eye.xyz=mix(eye.xyz,nextEye,along);
    eye.xy+=crossTrack*position.x*max(width,pixels*.677);
    if(!water)eye.xy+=normalize(slant+.00001)*position.y*pixels*.85;
    gl_Position=projectionMatrix*eye;
  }
`;

const grainFragment=`
  varying vec4 vColor;
  varying vec2 vUv;
  void main(){
    float fade=max(0.,1.-dot(vUv,vUv));
    gl_FragColor=vec4(vColor.rgb,vColor.a*fade);
  }
`;

function buildBatch(name,capacity,count,uniforms,vertexShader,fragmentShader){
  const geo=new T.InstancedBufferGeometry();
  const points=[],index=[];
  for(let k=0;k<count;k++){
    const i=points.length/3;
    points.push(-1,-1,k,1,-1,k,-1,1,k,1,1,k);
    index.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setIndex(index);
  const make=key=>{
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4);
    a.setUsage(T.DynamicDrawUsage);geo.setAttribute(key,a);return a;
  };
  const source=make('source'),drive=make('drive'),landing=make('landing');
  const mat=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,toneMapped:false,
    side:T.DoubleSide,forceSinglePass:true,vertexShader,fragmentShader,
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name=name;
  mesh.frustumCulled=false;
  mesh.visible=false;
  return {
    mesh,
    reset(){geo.instanceCount=0},
    // Positive identifies a chimney. Negative stores time to snow contact.
    add(p,dir,amount,type,plane){
      const i=geo.instanceCount++;
      source.setXYZW(i,p.x,p.y,p.z,amount);
      drive.setXYZW(i,dir.x,dir.y,dir.z,type);
      if(plane)landing.setXYZW(i,plane.x,plane.y,plane.z,plane.w);
      else landing.setXYZW(i,0,1,0,16);
    },
    finish(){
      mesh.visible=geo.instanceCount>0;
      if(!mesh.visible)return;
      for(const attr of [source,drive,landing]){
        attr.clearUpdateRanges();
        attr.addUpdateRange(0,geo.instanceCount*4);
        attr.needsUpdate=true;
      }
    },
  };
}

export function createAirborne(world,machines,light,weather={}){
  const group=new T.Group();
  group.name='Airborne ice and woodsmoke';
  const uniforms={
    ...light,
    uCloudNoise:weather.uCloudNoise??{value:null},
    uPixels:{value:720},uClock:{value:0},uSlices:{value:64},uGrains:{value:735},
  };
  const plumes=buildBatch('Powder and steam',machines.guns.length+8,64,uniforms,vaporVertex,vaporFragment);
  const flecks=buildBatch('Spray jets',machines.guns.length+1,735,uniforms,grainVertex,grainFragment);
  plumes.mesh.renderOrder=3;flecks.mesh.renderOrder=4;
  group.add(plumes.mesh,flecks.mesh);
  const chimneys=[];
  function flue(house){
    if(!house?.userData?.chimney)return;
    chimneys.push(house.localToWorld(new T.Vector3(...house.userData.chimney)));
  }
  flue(world.summitCafe);
  flue(world.olympicLodge);
  world.beimeiVillage?.children.forEach(flue);
  const up=new T.Vector3(0,1,0),area=new T.Sphere(),screen=new T.Vector2();
  const stats={jets:0,chimneys:0};
  function select(renderer,eye,frustum,time,segments){
    stats.jets=stats.chimneys=0;
    plumes.reset();flecks.reset();
    const fine=segments>=64,ultra=segments>=128;
    const far=ultra?344:fine?255:segments>=48?162:85;
    uniforms.uClock.value=time;
    uniforms.uPixels.value=renderer.getDrawingBufferSize(screen).y;
    uniforms.uSlices.value=ultra?64:fine?49:segments>=48?33:22;
    uniforms.uGrains.value=ultra?735:fine?530:segments>=48?317:100;
    for(const gun of machines.guns){
      const d=gun.nozzle.distanceTo(eye);
      if(d>=far)continue;
      const power=powerAt(gun,light);
      if(power<=0)continue;
      area.center.copy(gun.nozzle).addScaledVector(gun.jet,10);
      area.radius=37;
      if(!frustum.intersectsSphere(area))continue;
      stats.jets++;
      const gain=power*(1.-T.MathUtils.smoothstep(d,.648*far,far));
      plumes.add(gun.nozzle,gun.jet,gain,-gun.contact.age,gun.contact.plane);
      if(d<96){
        const bright=1.-T.MathUtils.smoothstep(d,51,96);
        flecks.add(gun.nozzle,gun.jet,bright*gain,-gun.contact.age,gun.contact.plane);
      }
    }
    for(const p of chimneys){
      const d=p.distanceTo(eye);
      if(d>=far*1.5)continue;
      area.center.copy(p).addScaledVector(up,4);area.radius=36;
      if(!frustum.intersectsSphere(area))continue;
      const gain=(.776+.097*light.uDawn.value+.12*light.uNight.value)*
        (1.-T.MathUtils.smoothstep(d,far*.782,far*1.5));
      plumes.add(p,up,gain,1);
      stats.chimneys++;
    }
    plumes.finish();flecks.finish();
  }
  return {group,chimneys,select,stats};
}
