import * as T from '../vendor/three.module.min.js';

// Emitters attach to the lower rear chord of the truss. A gate crossing
// has its own time, independent of the end-of-run elevation threshold.
export const launchers=[-20,-12,-4,4,12,20];
export function splitTimer(frame){
  let lastTime=-1,lastZ=0,release=-1,freeStart=null;
  function sample(now,runner){
    const {pos,elapsedSec}=runner;
    const x=pos.x-frame.x,z=pos.z-frame.z;
    const ahead=x*frame.sin+z*frame.cos;
    const side=x*frame.cos-z*frame.sin;
    if((elapsedSec<lastTime&&ahead>0)||ahead>3||elapsedSec<release)release=-1;
    if(ahead<=0&&lastZ>0&&Math.abs(side)<frame.halfSpan-1.83&&
       elapsedSec>=lastTime&&elapsedSec-lastTime<.125&&lastZ-ahead<5){
      release=T.MathUtils.lerp(lastTime,elapsedSec,lastZ/(lastZ-ahead));
    }
    if(runner.replay&&runner.split>=0)release=runner.split;
    // After continuing into the base the stopwatch stays fixed, but the
    // attraction, spectators and paper keep moving in real time.
    if(!runner.finished||runner.replay)freeStart=null;
    else if(freeStart===null)freeStart=now;
    lastZ=ahead;lastTime=elapsedSec;
    return elapsedSec+(freeStart===null?0:Math.max(0,now-freeStart));
  }
  return {sample,age:t=>release<0?-1:t-release};
}

const vertex=`
  attribute vec4 nozzle,flight;
  attribute vec3 dye;
  uniform float seconds;
  varying vec3 tint;
  mat2 spin(float a){
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
  void main(){
    float dt=seconds-nozzle.y;
    // Linear air drag gives a constant terminal velocity without storing
    // any previous frames. Paused and reversed playback are deterministic.
    float t=max(0.,dt),k=(1.-exp(-2.34*t))/2.34;
    vec3 center=vec3(nozzle.x,7.553,-1.216)+flight.xyz*k;
    center.y-=4.19*(t-k);
    float phase=flight.w+t*nozzle.z;
    float sweep=smoothstep(0.,.548,t);
    center.xz+=sweep*vec2(.43*sin(phase*.57)+.557*t,.285*cos(phase*.71));
    center.y+=sweep*.203*cos(phase*.963);
    float fade=step(0.,dt)*smoothstep(.25,1.15,center.y)*(1.-smoothstep(1.87,2.44,t));
    float curl=sin(phase*.87)*1.866;
    vec3 p=position;
    p.z+=curl*p.y*p.y;
    vec3 n=normalize(vec3(0.,-2.*curl*p.y,1.));
    p*=fade*vec3(.048+nozzle.w*.058,.096+nozzle.w*.244,.176);
    mat2 roll=spin(phase),pitch=spin(1.214*phase),yaw=spin(flight.w-.304*phase);
    p.xy=roll*p.xy;p.yz=pitch*p.yz;p.xz=yaw*p.xz;
    n.xy=roll*n.xy;n.yz=pitch*n.yz;n.xz=yaw*n.xz;
    vec3 normalEye=normalize(normalMatrix*n);
    vec4 mv=modelViewMatrix*vec4(center+p,1.);
    float spec=abs(dot(normalEye,normalize(vec3(-.3,.61,.94)-normalize(mv.xyz))));
    tint=dye*(.63+.826*abs(normalEye.y))+vec3(2.,1.88,1.52)*pow(spec,13.);
    gl_Position=projectionMatrix*mv;
  }
`;

export function finishRibbons(){
  const base=new T.PlaneGeometry(1,1,1,3);
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',base.attributes.position);
  geo.setIndex(base.index);
  const colors=[0xff4c19,0xffba36,0xffde7e,0xfffcdb,0xe43223,0xff942f,0x75defa];
  const nozzle=[],flight=[],dye=[];
  let seed=5573;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(const x of launchers){
    for(let i=0;i<62;i++){
      nozzle.push(x,rnd()**2*.287,8.425+rnd()*15.4,rnd());
      flight.push((rnd()-.5)*29.4,-1-rnd()*10.2,-1.33-rnd()*9.689,6.283*rnd());
      dye.push(...new T.Color(colors[i%colors.length]).toArray());
    }
  }
  geo.instanceCount=nozzle.length/4;
  geo.setAttribute('nozzle',new T.InstancedBufferAttribute(new Float32Array(nozzle),4));
  geo.setAttribute('flight',new T.InstancedBufferAttribute(new Float32Array(flight),4));
  geo.setAttribute('dye',new T.InstancedBufferAttribute(new Float32Array(dye),3));
  const uniforms={seconds:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms,vertexShader:vertex,side:T.DoubleSide,toneMapped:false,
    fragmentShader:`
      varying vec3 tint;
      void main(){
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='D14 / Foil ribbons';
  mesh.frustumCulled=false;
  mesh.visible=false;
  return {mesh,seek(seconds){
    mesh.visible=seconds>=0&&seconds<2.73;
    uniforms.seconds.value=seconds;
  }};
}
