import * as T from '../vendor/three.module.min.js';
import {sprayLight} from './loose-snow.js';

const vertex=sprayLight+`
  attribute vec4 startAt,endAt,startSide,endSide,startUp,endUp,startData,endData;
  uniform int uCloudSteps;
  uniform highp sampler3D uCloudNoise;
  varying vec4 vFlow;
  varying vec3 vTint;
  void main(){
    float along=position.x,across=position.y;
    vec4 lip=mix(startAt,endAt,along);
    vec4 side=mix(startSide,endSide,along);
    vec4 up=mix(startUp,endUp,along);
    vec4 data=mix(startData,endData,along);
    float age=max(0.,uTime-lip.w);
    float speed=side.w;
    float trail=data.x;
    float soft=data.y;
    float t=min(1.,age/(.365+.102*soft));
    vec3 q=vec3(trail*.21,across*.352,age*.454);
    float curl=uCloudSteps>0?textureLod(uCloudNoise,q,0.).r:.5;
    float pulse=.913+.426*(curl-.42)+.091*sin(trail*6.);
    float force=(speed*pulse)*(.87+.52*soft+.238*data.z);
    float arc=across*1.798;
    float time=(1.-exp(-1.78*age))*.5618;
    float reach=time*(.09+1.05*sin(arc))*force*4.38;
    float lift=force*(.22+.773*across+.273*sin(arc))*time*3.884;
    lift-=4.905*age*age*(.79-.38*soft);
    float h=max(.0,lift);
    vec2 wind=mountainWind(lip.xyz,lip.w);
    vec3 p=lip.xyz+up.xyz*h+side.xyz*reach+vec3(wind.x,0.,wind.y)*(age-time)*.408;
    vec4 eye=viewMatrix*vec4(p,1.);
    float sheer=smoothstep(.45,1.485,-eye.z);
    float strength=up.w*(1.-smoothstep(.106,1.,t))*sheer;
    vFlow=vec4(trail,across,t,strength);
    vTint=scatter(p,normalize(up.xyz*.88-side.xyz*(across-.34)),(across-.68)*.28);
    gl_Position=projectionMatrix*eye;
  }
`;
const fragment=`
  varying vec4 vFlow;
  varying vec3 vTint;
  uniform int uCloudSteps;
  uniform highp sampler3D uCloudNoise;
  void main(){
    vec3 f=vFlow.xyz;
    float across=f.y;
    vec3 q=vec3(f.x*.383,across*.712,f.z*.341);
    float a=.48+.119*cos(22.*q.y-9.*q.x);
    float b=.42+.162*sin(q.y*62.+45.*q.x);
    if(uCloudSteps>0){
      a=textureLod(uCloudNoise,q,0.).r;
      b=textureLod(uCloudNoise,q*3.172+vec3(0.,a*.12,.21),0.).r;
    }
    float noise=(a-.5)*.632+(b-.5)*.472;
    float edge=1.-smoothstep(.27,1.,across+.78*noise);
    float breakUp=smoothstep(-.046,.24,across)*(1.-smoothstep(.73,1.,across));
    float mass=max(.01,.66+noise*1.373)*edge*breakUp;
    vec3 tint=vTint*(.898+.178*across+.249*noise);
    gl_FragColor=vec4(tint,(1.-exp(-vFlow.w*mass)));
  }
`;

// Each instance spans consecutive observations of one loaded steel edge.
// The arc rises out of the imprinted groove and breaks up into the loose
// particles in loose-snow.js. Never join across a jump or an edge change.
export function edgeSpray(scene,uniforms){
  const geo=new T.InstancedBufferGeometry();
  const cap=224,attrs={};
  const v=[],idx=[];
  for(let k=0;k<=10;k++){
    const i=k*2;
    v.push(0,k/10,0,1,k/10,0);
    if(k<10)idx.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(v,3));
  geo.setIndex(idx);
  for(const key of ['startAt','endAt','startUp','endUp','startSide','endSide','startData','endData']){
    attrs[key]=new T.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage);
    geo.setAttribute(key,attrs[key]);
  }
  const attributes=Object.values(attrs);
  const mat=new T.ShaderMaterial({
    uniforms,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,toneMapped:false,forceSinglePass:true,side:T.DoubleSide,
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.frustumCulled=false;
  mesh.name='Curl from steel edges';
  mesh.renderOrder=3;
  scene.add(mesh);
  const center=new T.Vector3(),tail=new T.Vector3();
  const old=[new T.Vector3(),new T.Vector3()],side=new T.Vector3(),up=new T.Vector3();
  let axis=0,force=0,travel=0,cursor=0,linked=false,time=-1;
  function clear(){
    geo.instanceCount=cursor=travel=0;
    time=-1;
    linked=mesh.visible=false;
  }
  clear();
  function update(p,c,power,dt){
    const now=uniforms.uTime.value;
    if(now-time>.488)clear();
    if(power<.116||p.speed<1.52||!p.grounded||dt<=0){
      linked=false;
      return;
    }
    const sign=Math.sign(c.roll||c.side)||1;
    const ski=p.boardType==='ski',soft=p.inPowderZone;
    const id=sign*(ski?2:1);
    const d=center.distanceTo(c.center);
    if(id!==axis||d>2.65||now-time>.092||c.impact)linked=false;
    const segs=linked?Math.max(1,Math.ceil(d/.239)):0;
    for(let i=0;i<(ski?2:1);i++){
      const share=ski ? (i ? .58 : .94) : 1;
      const edge=sign*(ski?(i?-.201:.107):-.132);
      tail.copy(c.center).addScaledVector(c.forward,ski?-.674:-.591)
        .addScaledVector(c.left,edge).addScaledVector(c.normal,.026);
      const src=old[i];
      for(let k=0;k<segs;k++){
        const j=cursor;
        cursor=(cursor+1)%cap;
        const a=k/segs,b=(k+1)/segs;
        const sx=src.x,sy=src.y,sz=src.z,dx=tail.x-sx,dy=tail.y-sy,dz=tail.z-sz;
        const strengthA=force+(power-force)*a,strengthB=force+(power-force)*b;
        const n=c.normal,l=c.left;
        const nx=n.x-up.x,ny=n.y-up.y,nz=n.z-up.z;
        const lx=l.x-side.x,ly=l.y-side.y,lz=l.z-side.z;
        attrs.startAt.setXYZW(j,sx+a*dx,sy+a*dy,sz+a*dz,time+(now-time)*a);
        attrs.endAt.setXYZW(j,sx+b*dx,sy+b*dy,sz+b*dz,time+(now-time)*b);
        attrs.startUp.setXYZW(j,up.x+a*nx,up.y+a*ny,up.z+a*nz,share*strengthA*1.14);
        attrs.endUp.setXYZW(j,up.x+b*nx,up.y+b*ny,up.z+b*nz,share*strengthB*1.14);
        attrs.startSide.setXYZW(j,sign*(side.x+a*lx),sign*(side.y+a*ly),sign*(side.z+a*lz),share*strengthA);
        attrs.endSide.setXYZW(j,sign*(side.x+b*lx),sign*(side.y+b*ly),sign*(side.z+b*lz),share*strengthB);
        attrs.startData.setXYZW(j,travel+a*d,soft?1:0,c.brake,0);
        attrs.endData.setXYZW(j,travel+b*d,soft?1:0,c.brake,0);
        geo.instanceCount=Math.max(geo.instanceCount,j+1);
      }
      src.copy(tail);
    }
    if(segs){
      mesh.visible=true;
      travel+=d;
      for(const attr of attributes)attr.needsUpdate=true;
    }
    axis=id;
    force=power;
    time=now;
    linked=true;
    center.copy(c.center);
    side.copy(c.left);
    up.copy(c.normal);
  }
  return {update,clear,mesh};
}
