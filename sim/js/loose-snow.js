import * as T from '../vendor/three.module.min.js';
import {windShader} from './mountain-wind.js';

// Released ice is shaded in output space, like the falling snow and the
// snowmaker jets. The moving cloud can span several pools of light.
export const sprayLight=`
  uniform float uTime,uNight,uDawn,uSnowfall;
  uniform vec3 uSunVector;
  uniform sampler2D uPisteLighting;
  uniform vec4 uLightFrame;
  ${windShader}
  vec3 scatter(vec3 p,vec3 n,float sparkle){
    vec3 ray=normalize(p-cameraPosition);
    float back=pow(max(0.,dot(ray,uSunVector)),6.);
    float incidence=max(0.,dot(n,uSunVector));
    float sun=(.44+.66*incidence+.296*back)*(1.-.52*uSnowfall);
    float lamp=0.;
    if(uNight>.5){
      vec2 uv=(p.xz-uLightFrame.xy)*uLightFrame.zw;
      lamp=textureLod(uPisteLighting,uv,0.).r;
    }
    vec3 cold=mix(vec3(.529,.671,.805),vec3(.576,.519,.673),uDawn);
    vec3 warm=mix(vec3(1.034,1.047,1.064),vec3(1.093,.937,.829),uDawn);
    vec3 day=mix(cold,warm,clamp(sun+.081+sparkle,0.,1.));
    vec3 moon=mix(vec3(.248,.354,.542),vec3(.486,.595,.758),incidence+.094);
    vec3 lit=mix(moon,vec3(1.,.903,.78),min(1.,lamp*(.981+.277*incidence)));
    return mix(day,lit,uNight)+sparkle*.187+vec3(.022,.021,.015)*back;
  }
`;

const launch=sprayLight+`
  attribute vec4 releasePoint,initial,plane,shape;
  // initial = velocity / lifetime. plane = normal / lip height.
  // shape = radius / density / phase / softness of the impacted snow.
  varying vec4 vGlow;
`;

const powderVertex=launch+`
  varying vec2 vUv;
  varying vec3 vGrain;
  varying float vClear;
  void main(){
    float age=uTime-releasePoint.w;
    if(age<-.0001||age>=initial.w){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float t=clamp(age/initial.w,0.,1.);
    float seed=shape.z;
    float drag=3.38+.75*sin(seed*1.787);
    float coast=(1.-exp(-drag*age))/drag;
    vec2 air=mountainWind(releasePoint.xyz,releasePoint.w);
    vec3 drift=vec3(air.x,-1.72,air.y)*(.274+.22*t);
    vec3 offset=initial.xyz*coast+drift*(age-coast);
    float billow=seed+age*(2.851+.76*sin(seed));
    offset+=vec3(cos(billow),.67*sin(billow*1.5),sin(billow))*t*.111;
    vec3 n=plane.xyz;
    float radius=shape.x*(.597+1.659*t+1.27*t*(1.-t));
    float rise=dot(offset,n)+plane.w;
    float settle=max(0.,radius*.237-rise);
    offset+=n*settle;
    rise+=settle;
    vec3 p=releasePoint.xyz+offset;
    vec4 eye=viewMatrix*vec4(p,1.);
    if(eye.z>-.075){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vec3 viewN=mat3(viewMatrix)*n;
    vec3 tangent=mat3(viewMatrix)*initial.xyz;
    vec2 axis=normalize(tangent.xy+vec2(.0001));
    vec2 puff=position.xy;
    // Initial shearing by the tail gives way to a rolling, spreading eddy.
    puff+=axis*dot(puff,axis)*(.58-.32*t);
    float pinch=(1.-smoothstep(.025,.827,rise/radius))*.46;
    puff-=viewN.xy*dot(puff,viewN.xy)*pinch;
    vClear=rise/radius+dot(puff,viewN.xy);
    float light=dot(puff,(mat3(viewMatrix)*uSunVector).xy)*.16-.079;
    vec3 tint=scatter(p,n,light)*mix(vec3(.956,.967,.99),vec3(1.),uNight);
    float thin=pow(1.-t,1.53);
    float nearClip=smoothstep(.24,1.04+radius,-eye.z);
    vGlow=vec4(tint,nearClip*thin*shape.y);
    vUv=position.xy;
    vGrain=vec3(billow*.52,seed,t);
    eye.xy+=radius*puff;
    gl_Position=projectionMatrix*eye;
  }
`;
const powderFragment=`
  varying vec2 vUv;
  varying vec3 vGrain;
  varying vec4 vGlow;
  varying float vClear;
  uniform int uCloudSteps;
  uniform highp sampler3D uCloudNoise;
  void main(){
    float radial=dot(vUv,vUv);
    if(radial>=1.||vClear<-.12)discard;
    float a=vGrain.x;
    mat2 roll=mat2(cos(a),sin(a),-sin(a),cos(a));
    vec2 uv=roll*vUv;
    vec3 q=vec3(uv*.396,vGrain.y+vGrain.z*.151);
    float eddy=.54;
    float fine=.5;
    if(uCloudSteps>0){
      eddy=textureLod(uCloudNoise,q,0.).r;
      fine=textureLod(uCloudNoise,q*2.927+vec3(0.,eddy*.16,.31),0.).r;
    }else{
      eddy+=.118*sin(12.*uv.x+vGrain.y)*cos(14.*uv.y);
    }
    float turbulent=eddy*.69+fine*.31;
    float density=max(0.,1.-radial+1.48*(turbulent-.51));
    float edge=smoothstep(.0,.37,1.-radial)*smoothstep(-.12,.27,vClear);
    float alpha=1.-exp(-vGlow.a*density*density*edge);
    vec3 tint=vGlow.rgb*(.879+.181*eddy+.087*vUv.y+.064*fine);
    gl_FragColor=vec4(tint,alpha);
  }
`;

// These fragments are irregular tumbling solids with a real silhouette.
// Their trajectories are ballistic with air drag and a short inelastic skip.
const chipVertex=launch+`
  vec3 turn(vec3 p,vec3 axis,float a){
    float co=cos(a);
    return p*co+cross(axis,p)*sin(a)+axis*dot(axis,p)*(1.-co);
  }
  void main(){
    float age=uTime-releasePoint.w;
    if(age<-.0001||age>=initial.w){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float seed=shape.z;
    vec3 up=plane.xyz;
    float drag=.36+.97*(1.-smoothstep(.005,.031,shape.x));
    float coast=(1.-exp(-drag*age))/drag;
    vec3 w=vec3(.0,-9.81,.0);
    vec3 offset=initial.xyz*coast+w*((age-coast)/drag);
    float t=age/initial.w;
    float above=dot(offset,up)+plane.w;
    float skip=1.-smoothstep(.015,.45,-above);
    offset+=up*(max(0.,-above)*1.286);
    vec3 p=releasePoint.xyz+offset;
    vec3 axis=normalize(vec3(sin(seed*1.43),cos(seed*.84),sin(seed*.758+.261)));
    float angle=seed+age*(35.+22.*cos(seed*.49));
    float cut=.96+.31*sin(dot(position,vec3(7.,16.3,19.5))+seed*3.);
    vec3 scale=vec3(1.133,.623+.174*sin(seed),.881);
    vec3 grain=turn(position*scale*cut,axis,angle);
    vec3 face=turn(normal/scale,axis,angle);
    float fade=skip*(1.-smoothstep(.67,1.,t));
    vec3 q=p+grain*shape.x*sqrt(fade);
    vec4 eye=viewMatrix*vec4(q,1.);
    float nearClip=smoothstep(.46,1.32,-eye.z);
    vec3 n=normalize(face);
    float glint=pow(max(0.,dot(reflect(-uSunVector,n),normalize(cameraPosition-p))),14.);
    vec3 lit=scatter(p,n,glint);
    float shade=.901+.086*n.y+.107*max(dot(n,uSunVector),0.);
    vGlow=vec4(lit*shade+glint*.272+.034+.064*uNight,fade*nearClip*shape.y);
    gl_Position=projectionMatrix*eye;
  }
`;
const chipFragment=`
  varying vec4 vGlow;
  void main(){
    gl_FragColor=vGlow;
  }
`;

function pool(root,uniforms,capacity,powder){
  const geo=new T.InstancedBufferGeometry();
  const form=powder?new T.PlaneGeometry(2,2):new T.IcosahedronGeometry(1,0);
  geo.setAttribute('position',form.attributes.position);
  if(powder)geo.setIndex(form.index);
  else geo.setAttribute('normal',form.attributes.normal);
  const attr=()=>new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const origin=attr(),kick=attr(),plane=attr(),shape=attr();
  geo.setAttribute('releasePoint',origin);
  geo.setAttribute('initial',kick);
  geo.setAttribute('plane',plane);
  geo.setAttribute('shape',shape);
  const material=new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:powder?powderVertex:chipVertex,
    fragmentShader:powder?powderFragment:chipFragment,
  });
  const mesh=new T.Mesh(geo,material);
  mesh.name=powder?'Suspended powder':'Broken snow';
  mesh.renderOrder=powder?3:4;
  mesh.frustumCulled=mesh.visible=false;
  root.add(mesh);
  let cursor=0,last=0;
  const clock=uniforms.uTime;
  const life=new Float32Array(capacity);
  const all=[origin,kick,plane,shape];
  let dirty=false;
  function clear(){
    mesh.visible=false;
    geo.instanceCount=cursor=last=0;
    life.fill(0);
  }
  clear();
  function add(x,y,z,vx,vy,vz,n,offset,radius,alpha,seed,duration,lag=0){
    const t=clock.value-lag;
    const i=cursor;
    origin.setXYZW(i,x,y,z,t);
    kick.setXYZW(i,vx,vy,vz,duration);
    plane.setXYZW(i,n.x,n.y,n.z,offset);
    shape.setXYZW(i,radius,alpha,seed,0);
    life[i]=t+duration;
    last=Math.max(last,life[i]);
    cursor=(i+1)%capacity;
    geo.instanceCount=Math.max(geo.instanceCount,i+1);
    if(!dirty)for(const a of all)a.needsUpdate=true;
    mesh.visible=dirty=true;
  }
  function advance(){
    dirty=false;
    if(mesh.visible && clock.value>last){
      mesh.visible=false;
      geo.instanceCount=cursor=0;
    }
  }
  return {mesh,add,clear,advance,life};
}

export function looseSnow(group,light={},air={},dustCount=640,chipCount=1216){
  const uniforms={
    uTime:{value:0},uPisteLighting:light.uPisteLighting??{value:null},
    uLightFrame:light.uLightFrame??{value:new T.Vector4()},
    uNight:light.uNight??{value:0},uDawn:light.uDawn??{value:0},
    uSnowfall:light.uSnowfall??{value:0},
    uSunVector:light.uSunVector??{value:new T.Vector3(.86,.3,-.38).normalize()},
    uCloudSteps:light.uCloudSteps??{value:0},uCloudNoise:air.uCloudNoise??{value:null},
  };
  const dust=pool(group,uniforms,dustCount,true);
  const chips=pool(group,uniforms,chipCount,false);
  function setLight(id){
    if(!light.uNight)uniforms.uNight.value=Number(id==='night');
    if(!light.uDawn)uniforms.uDawn.value=Number(id==='morning');
  }
  function update(dt){
    uniforms.uTime.value+=dt;
    dust.advance();chips.advance();
  }
  function clear(){
    dust.clear();chips.clear();
  }
  return {uniforms,dust,chips,setLight,clear,update};
}
