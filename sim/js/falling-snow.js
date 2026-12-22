import * as T from '../vendor/three.module.min.js';
import {sampleWind} from './mountain-wind.js';

// The three times of day and precipitation are independent. Lighting changes
// smoothly when a squall arrives. The trail physics and replay clock do not.
export const weatherModes=[
  {id:'clear',label:'无雪',amount:0},
  {id:'flurry',label:'飘雪',amount:.374},
  {id:'snow',label:'风雪',amount:1},
];

const vertex=`
  attribute vec4 initial,grain;
  uniform float uAirTime,uPixels,uSnowfall,uNight,uDawn,uShelter;
  uniform vec3 uWind,uCameraSpeed,uSunVector;
  uniform vec2 uTravel;
  uniform sampler2D uPisteLighting;
  uniform vec4 uLightFrame;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec2 vBlur;
  void main(){
    float intensity=uSnowfall;
    float rank=initial.w;
    float visible=1.-smoothstep(intensity*.885,intensity+.001,rank);
    if(intensity<.001||visible<.001){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    float tier=step(.738,grain.z);
    float box=mix(39.,110.,tier);
    // Parallel periodic volumes with independent flake velocities. The
    // camera moves through them. Recycling occurs outside the visible ball.
    float speed=.78+.86*grain.w;
    float drift=uAirTime*(.64+grain.x*.63)+grain.y*53.;
    vec3 offset=vec3(uTravel.x*speed,-uAirTime*(.65+grain.x+grain.y*.66),uTravel.y*speed);
    offset+=vec3(sin(drift),cos(drift*1.189)*.237,sin(drift*.839))*(.34+grain.z*.287);
    vec3 delta=mod(initial.xyz*box+offset-cameraPosition+.5*box,box)-box*.5;
    float d=length(delta);
    float viewFade=smoothstep(.466+uShelter,1.31+uShelter,d)*(1.-smoothstep(.312*box,.494*box,d));
    if(viewFade<.001){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    vec3 point=cameraPosition+delta;
    vec4 eye=vec4(mat3(viewMatrix)*delta,1.);
    float depth=max(.27,-eye.z);
    if(eye.z>-.26){
      gl_Position=vec4(0.,0.,2.,1.);
      return;
    }
    // Exposure streak in the direction of the flake relative to the lens.
    vec3 velocity=uWind*speed-uCameraSpeed;
    velocity.y-=.65+grain.x+.66*grain.y;
    velocity.xz+=vec2(cos(drift),.814*cos(drift*.839))*.43;
    vec3 motion=mat3(viewMatrix)*velocity;
    vec2 tangent=motion.xy+eye.xy*(motion.z/depth);
    vec2 along=normalize(tangent+vec2(.00001));
    vec2 across=vec2(-along.y,along.x);
    float pixel=2.*depth/(uPixels*projectionMatrix[1][1]);
    float focus=1.-smoothstep(.6,3.38,d);
    float grainSize=.0079+pow(grain.w,3.3)*.0226;
    grainSize*=1.001+.289*intensity+.422*tier;
    float radius=clamp(grainSize/pixel,.778,8.63)+focus*4.65;
    float travel=min(length(tangent)*.0038/pixel,.462+radius*2.486);
    vUv=position.xy;
    eye.xy+=pixel*(along*vUv.y*(travel+radius)+across*vUv.x*radius);
    gl_Position=projectionMatrix*eye;
    float lamp=0.;
    if(uNight>.5){
      vec2 uv=(point.xz-uLightFrame.xy)*uLightFrame.zw;
      lamp=textureLod(uPisteLighting,uv,0.).r;
    }
    float warm=smoothstep(.06,.916,lamp);
    float phase=pow(max(0.,dot(delta/d,uSunVector)),8.);
    float glint=pow(max(0.,cos(3.67*drift+grain.z*83.)),5.);
    vec3 cold=mix(vec3(.836,.928,1.),vec3(1.,.882,.787),uDawn);
    vec3 pool=mix(vec3(.54,.706,.959),vec3(1.,.914,.731),warm);
    vec3 lit=mix(cold,pool,uNight);
    float fade=visible*viewFade*min(1.,grainSize/(pixel*.69));
    float reflectance=.486+grain.y*.445+glint*.182;
    float transmittance=mix(1.,.767+warm*.449,uNight);
    float blur=mix(1.,.383,focus)*(.64+.36*radius/(radius+travel));
    vTint=vec4(lit+.092*phase+.082*glint,reflectance*fade*transmittance*blur);
    vBlur=vec2(focus,radius/(radius+travel));
  }
`;
const fragment=`
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec2 vBlur;
  void main(){
    vec2 p=vUv;
    p.y=max(0.,abs(vUv.y)-(1.-vBlur.y))/vBlur.y;
    float r=dot(p,p);
    if(r>=1.)discard;
    float soft=exp(-2.02*r)*(1.-smoothstep(.72,1.,r));
    float disc=(1.-smoothstep(.34,.99,r))*(.65+.36*r);
    gl_FragColor=vec4(vTint.rgb,vTint.a*mix(soft,disc,vBlur.x));
  }
`;

function flakes(count){
  const geo=new T.InstancedBufferGeometry();
  const seed=new Float32Array(4*count),grain=new Float32Array(4*count);
  let state=799149;
  const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for(let j=0;j<seed.length;j++){
    seed[j]=rnd();grain[j]=rnd();
  }
  geo.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3));
  geo.setIndex([0,1,2,2,1,3]);
  geo.setAttribute('initial',new T.InstancedBufferAttribute(seed,4));
  geo.setAttribute('grain',new T.InstancedBufferAttribute(grain,4));
  geo.instanceCount=count;
  return geo;
}

export function createSnowfall(scene,uniforms,air){
  const max=27648;
  const geo=flakes(max);
  const travel=new T.Vector2(),wind=new T.Vector3(),motion=new T.Vector3();
  const old=new T.Vector3(),velocity=new T.Vector3(),buffer=new T.Vector2();
  const values={
    uAirTime:{value:0},uShelter:{value:0},uPixels:{value:720},uCameraSpeed:{value:motion},
    uWind:{value:wind},uTravel:{value:travel},
    uPisteLighting:uniforms.uPisteLighting,uLightFrame:uniforms.uLightFrame,
    uNight:uniforms.uNight,uDawn:uniforms.uDawn,uSunVector:uniforms.uSunVector,uSnowfall:air.uSnowfall,
  };
  const material=new T.ShaderMaterial({
    uniforms:values,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthWrite:false,toneMapped:false,side:T.DoubleSide,forceSinglePass:true,
  });
  const field=new T.Mesh(geo,material);
  field.name='Falling snow';
  field.renderOrder=6;
  field.frustumCulled=false;
  field.visible=false;
  field.onBeforeRender=renderer=>{values.uPixels.value=renderer.getDrawingBufferSize(buffer).y};
  scene.add(field);
  function update(dt,cam,segments,amount,inside=false){
    values.uShelter.value=inside?2.19:0;
    const p=cam.position;
    const t=values.uAirTime.value+=dt;
    field.visible=amount>.003;
    if(!field.visible){
      motion.set(0,0,0);old.copy(p);
      return;
    }
    geo.instanceCount=segments>=128 ? max : segments>=64 ? 20160 : segments>=48 ? 14464 : 9216;
    sampleWind(wind,p.x,p.y,p.z,t).multiplyScalar(.087+.645*amount);
    travel.x+=wind.x*dt;travel.y+=wind.z*dt;
    if(dt>.0001){
      velocity.subVectors(p,old).multiplyScalar(1/dt);
      if(velocity.lengthSq()>56**2)motion.set(0,0,0);
      else motion.lerp(velocity,1-Math.exp(-dt*17));
      old.copy(p);
    }
  }
  return {field,update};
}
