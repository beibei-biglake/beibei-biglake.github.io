import * as T from '../vendor/three.module.min.js';
import {windShader} from './mountain-wind.js';

const {lerp}=T.MathUtils;
const smoothstep=(lo,hi,value)=>T.MathUtils.smoothstep(value,lo,hi);
const cell=12,sections=12,slices=8;
const halfLength=12,halfWidth=3.56;
const dirX=Math.cos(.373),dirZ=Math.sin(.373);
const hash=(i,k,s)=>{
  let v=(Math.imul(i,39784321)^Math.imul(k,701981)^s)>>>0;
  v=Math.imul(v^(v>>>16),2246822519);
  v=Math.imul(v^(v>>>13),3266489917);
  return ((v^(v>>>16))>>>0)/4294967296;
};

// Snow streamers develop on open windward slopes and at convex breaks in
// the terrain. The footprint stays fixed as the wind carries ice through it.
export function driftSite(world,i,k){
  const x=cell*(i+.13+.74*hash(i,k,533)),z=cell*(k+.13+.74*hash(i,k,249));
  const y=world.getHeight(x,z);
  if(y<625)return;
  const half=world.manifest.worldSizeM/2;
  if(Math.max(Math.abs(x),Math.abs(z))>=half-20)return;
  const mask=world.getSurfaceInfo(x,z);
  const woods=world.woods;
  let cover=mask.forest;
  if(woods){
    const unit=(woods.width-1)/(half*2);
    const index=Math.round((x+half)*unit)+woods.width*Math.round((z+half)*unit);
    cover=woods.data[index*(woods.channels||4)]/255;
  }
  if(cover>.49||mask.rock>.61)return;
  const up=world.getHeight(x-26*dirX,z-26*dirZ);
  const down=world.getHeight(x+26*dirX,z+26*dirZ);
  const sky=smoothstep(-8,5,y-up);
  const ridge=smoothstep(-1,4,y*2-up-down);
  const altitude=smoothstep(685,1290,y);
  const shelter=(1-smoothstep(.05,.52,cover))*(.13+.87*sky);
  const exposure=shelter*(.14+.65*altitude+.36*ridge);
  if(exposure<.11||hash(i,k,3976)>.44+.59*exposure)return;
  const angle=.373+.237*(hash(i,k,353)-.5);
  return {x,y,z,dx:Math.cos(angle),dz:Math.sin(angle),exposure,seed:hash(i,k,794)*63,profile:null};
}

// The raised piste and off-piste terrain have different triangulations.
// Reuse the upper surface sampler to seat three longitudinal profiles on
// both. Cross-slope interpolation keeps the cache small while the camera moves.
export function fitStream(world,site){
  const data=site.profile??=new Float32Array((sections+1)*3);
  for(let i=0;i<=sections;i++){
    const along=halfLength*(2*i/sections-1);
    const x=site.x+site.dx*along,z=site.z+site.dz*along;
    for(let a=-1;a<=1;a++){
      const u=halfWidth*a;
      data[i*3+a+1]=world.snowHeight(x-site.dz*u,z+site.dx*u);
    }
  }
  return data;
}

const vertex=`
  ${windShader}
  attribute vec4 cellData;
  attribute vec4 stream;
  uniform highp sampler2D uProfiles;
  uniform float uTime,uSnowfall,uDawn,uNight;
  uniform vec3 uSunVector;
  uniform vec4 uLightFrame;
  uniform sampler2D uPisteLighting;
  varying vec4 vProfile,vSignal;
  varying vec3 vTint;
  void main(){
    vec3 lane=position;
    int j=int(lane.x*6.+6.5);
    vec3 profile=texelFetch(uProfiles,ivec2(j,gl_InstanceID),0).rgb;
    float elevation=mix(profile.g,lane.z>0.?profile.b:profile.r,abs(lane.z));
    vec2 dx=stream.zw;
    vec2 crosswind=vec2(-dx.y,dx.x);
    vec2 ground=stream.xy+lane.x*12.*dx+lane.z*3.56*crosswind;
    vec3 base=vec3(ground.x,elevation,ground.y);
    float seed=cellData.w;
    vec2 wind=mountainWind(base,uTime);
    float speed=length(wind);
    float exposed=cellData.x;
    float puff=smoothstep(3.52,6.53,speed+uSnowfall*1.73);
    float pulse=.5+.5*sin(.112*base.x+.039*base.z-.895*uTime+seed);
    float lift=puff*mix(.29,1.,pulse);
    float height=(.43+.89*exposed)*(.44+.89*lift+.363*uSnowfall);
    vec3 p=base+vec3(0.,height*lane.y,0.);
    float d=distance(cameraPosition,p);
    vec3 ray=(p-cameraPosition)/max(d,.01);
    float side=abs(dot(ray.xz,crosswind));
    float depth=smoothstep(.006,.414,side)/max(.39,side);
    float fade=smoothstep(1.38,6.417,d)*cellData.y;
    float amount=exposed*(.016+.292*lift+.168*uSnowfall)*(.48+.52*puff);
    amount*=1.-.29*uNight;
    // Integrate the along-wind component of the same oscillating gusts
    // used by cloth, trees and the snow machines. Coordinates stay in metres.
    float nominal=cellData.z;
    float front=.071*base.x+.028*base.z-.51*uTime;
    float eddy=.059*base.z-.023*base.x+.32*uTime;
    float gust=.419608*cos(front)-.396875*cos(eddy);
    float travel=nominal*(.73*uTime+.46*gust);
    vProfile=vec4(lane.x,lane.y,lane.z,depth*fade*amount);
    vSignal=vec4(travel,seed,uTime*.188,wind.y*.063+gust*.243);
    float lit=0.;
    if(uNight>.5)lit=textureLod(uPisteLighting,(base.xz-uLightFrame.xy)*uLightFrame.zw,0.).r;
    float phase=pow(max(dot(ray,uSunVector),0.),4.);
    vec3 day=mix(vec3(.928,.978,1.),vec3(1.,.892,.814),uDawn);
    vec3 night=mix(vec3(.326,.477,.706),vec3(.98,.873,.717),smoothstep(.01,.88,lit));
    vTint=mix(day,night,uNight)+phase*vec3(.073,.045,.025);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;

const fragment=`
  varying vec4 vProfile,vSignal;
  varying vec3 vTint;
  uniform highp sampler3D uCloudNoise;
  void main(){
    vec3 s=vProfile.xyz;
    float edge=(1.-smoothstep(.63,1.,abs(s.x)))*(1.-smoothstep(.57,1.,abs(s.z)));
    float thick=vProfile.w*edge;
    if(thick<.001)discard;
    float x=s.x*12.-vSignal.x;
    float z=s.z+vSignal.w*.79;
    float seed=vSignal.y;
    float t=vSignal.z;
    vec3 path=vec3(.029*x+seed,z*.38+t*.02,seed*.257+t*.389+s.y*.114);
    float swell=textureLod(uCloudNoise,path,0.).r;
    float curl=textureLod(uCloudNoise,path*vec3(3.2,2.71,2.54)+vec3(t*.267,swell*.28,t*.051),0.).r;
    float ice=textureLod(uCloudNoise,vec3(.163*x+s.y*.38,1.45*z+.21*swell,seed+t*.55+s.y*2.11),0.).r;
    float gust=smoothstep(.407,.726,swell*.62+curl*.38+.249*(ice-.49));
    float wisp=clamp(.142+.96*gust+.58*(ice-.493),.061,1.);
    float h=abs(s.y-.054)/wisp;
    float depth=exp(-3.286*h*h)*smoothstep(-.022,.046,s.y);
    float spume=textureLod(uCloudNoise,vec3(x*.061+seed,z*1.518+swell*.228,s.y*2.16+t*.11),0.).r;
    float smoke=depth*(.008+.467*gust+.463*ice*gust)*(.62+.76*spume);
    float wisps=1.-smoothstep(.695,1.,s.y);
    float density=1.-exp(-smoke*thick*.694*wisps);
    gl_FragColor=vec4(vTint*(.963+.129*ice),density);
  }
`;

function meshFor(light,air,cap){
  const profile=new T.DataTexture(new Float32Array(cap*(sections+1)*4),sections+1,cap,T.RGBAFormat,T.FloatType);
  const geo=new T.InstancedBufferGeometry();
  const indices=[],positions=[];
  for(let r=0;r<slices;r++){
    const across=(2*r+1)/slices-1;
    for(let i=0;i<=sections;i++){
      const v=positions.length/3;
      const length=i*2/sections-1;
      positions.push(length,-.047,across,length,1,across);
      if(i<sections)indices.push(v,v+1,v+2,v+2,v+1,v+3);
    }
  }
  geo.setIndex(indices);
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  for(const attr of ['stream','cellData']){
    geo.setAttribute(attr,new T.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage));
  }
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    uniforms:{...light,uProfiles:{value:profile},uCloudNoise:air.uCloudNoise,uTime:{value:0}},vertexShader:vertex,fragmentShader:fragment,
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Windblown snow';
  mesh.frustumCulled=false;
  mesh.renderOrder=2;
  mesh.visible=false;
  return mesh;
}

export function createSpindrift(world,light,air={}){
  const capacity=224;
  const mesh=meshFor(light,air,capacity);
  const geo=mesh.geometry;
  const {stream,cellData}=geo.attributes;
  const profile=mesh.material.uniforms.uProfiles.value;
  const data=profile.image.data,loaded=new Array(capacity);
  const sphere=new T.Sphere(new T.Vector3(),15);
  const sites=new Map();
  let cx=Infinity,cz=Infinity,span=0;
  const stats={fields:0,visible:0};
  function refit(){
    sites.clear();
    cx=Infinity;
  }
  function locate(x,z,reach){
    const ix=Math.floor(x/cell),iz=Math.floor(z/cell);
    if(ix===cx&&iz===cz&&reach===span)return;
    cx=ix;cz=iz;span=reach;
    for(const [key,site] of sites){
      if(Math.max(Math.abs(cx-site.i),Math.abs(cz-site.k))>span)sites.delete(key);
    }
    for(let k=cz-span;k<=cz+span;k++)for(let i=cx-span;i<=cx+span;i++){
      const key=i*65536+k;
      if(sites.has(key))continue;
      sites.set(key,{i,k,site:driftSite(world,i,k)});
    }
    stats.fields=sites.size;
  }
  function select(eye,clip,t,segments){
    mesh.visible=false;
    stats.visible=0;
    if(segments<48||!light.uCloudSteps.value||eye.y>1820||eye.y<483)return;
    const distance=segments===128?153:segments>=64?115:73;
    locate(eye.x,eye.z,Math.ceil(distance/cell)+1);
    let dirty=false;
    const snow=light.uSnowfall.value;
    for(const item of sites.values()){
      const site=item.site;
      if(!site)continue;
      const {x,y,z,dx,dz,exposure,seed}=site;
      if(y<715&&snow<=.007)continue;
      sphere.center.set(x,y,z);
      const d=sphere.center.distanceTo(eye);
      if(d>distance||!clip.intersectsSphere(sphere))continue;
      const fade=(1-smoothstep(distance*.67,distance,d))*lerp(smoothstep(715,1028,y),1,snow);
      if(fade<.001)continue;
      const ground=site.profile||fitStream(world,site);
      const n=stats.visible;
      const nominal=3.02+T.MathUtils.clamp((y-490)/900,0,1)*2.81;
      stream.setXYZW(n,x,z,dx,dz);
      cellData.setXYZW(n,exposure,fade,nominal,seed);
      if(loaded[n]!==site){
        for(let j=0;j<=sections;j++){
          const v=(n*(sections+1)+j)*4;
          data[v]=ground[3*j];
          data[v+1]=ground[3*j+1];
          data[v+2]=ground[3*j+2];
        }
        loaded[n]=site;
        dirty=true;
      }
      if(++stats.visible>=capacity)break;
    }
    if(!stats.visible)return;
    if(dirty)profile.needsUpdate=true;
    for(const attr of [stream,cellData]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,stats.visible*attr.itemSize);
      attr.needsUpdate=true;
    }
    geo.instanceCount=stats.visible;
    mesh.material.uniforms.uTime.value=t;
    mesh.visible=true;
  }
  return {mesh,select,refit,stats};
}
