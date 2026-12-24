import * as T from '../vendor/three.module.min.js';
import {cloneGuest} from './npc-poses.js';
import {RiderRigController} from './rider-rig.js';
import {poseRider} from './rider-fx.js';
import {SnowContact} from './snow-contact.js';
import {fitPoles} from './ski-poles.js';
import {fitSkierBalance} from './npc-motion.js';
import {beginFreestyle,makeFreestyleAction,makeFreestyleState,resetFreestyle,updateFreestyle} from './freestyle-motion.js';

const {lerp,clamp,smoothstep}=T.MathUtils;
const palette=[
  [new T.Vector3(.021,.178,.337),new T.Vector3(.019,.823,1),new T.Vector3(.696,.994,1)],
  [new T.Vector3(.426,.097,.025),new T.Vector3(1,.582,.044),new T.Vector3(1,.964,.537)],
];

// A single shared shader for the coat, deck and instanced poles. Fresnel
// rims carry the silhouette on dark trees. The shaded centre stays legible
// over white snow. Scan lines are locked to the moving mesh, not the screen.
const vertex=`
  #include <common>
  #include <skinning_pars_vertex>
  varying vec3 vNormalEye,vEye;
  varying float vHeight,vSection;
  #ifdef USE_SKINNING
    attribute vec4 _kit;
  #endif
  void main(){
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    #include <defaultnormal_vertex>
    #include <begin_vertex>
    #include <skinning_vertex>
    #include <project_vertex>
    vNormalEye=normalize(transformedNormal);
    vEye=-mvPosition.xyz;
    vHeight=transformed.y;
    vSection=0.;
    #ifdef USE_SKINNING
      vSection=floor(_kit.w*255.+.5);
    #endif
  }
`;
const fragment=`
  uniform vec3 uDark,uInk,uGlow,uChaser,uRecorded;
  uniform float uFade,uSeconds;
  varying vec3 vNormalEye,vEye;
  varying float vHeight,vSection;
  void main(){
    vec3 n=normalize(vNormalEye);
    float edge=1.-clamp(dot(n,normalize(vEye)),0.,1.);
    float rim=edge*edge*edge;
    float light=clamp(dot(n,vec3(.272,.851,.384)),0.,1.);
    float scan=sin(vHeight*148.-uSeconds*3.4)*.5+.5;
    scan*=1.-smoothstep(.009,.028,fwidth(vHeight));
    float sweep=1.-smoothstep(.012,.087,abs(fract(vHeight*.478-uSeconds*.424)-.5));
    float fabric=step(.5,vSection);
    float tone=.467+.391*light+.057*scan+.203*sweep+.169*cos(1.85*vSection);
    vec3 c=mix(uDark,uInk,clamp(tone,0.,1.));
    c=mix(c,uGlow,clamp(.956*rim+.542*sweep+.212*light*(1.-fabric),0.,1.));
    float clip=smoothstep(.69,2.61,vEye.z);
    // A pass on the camera side can briefly put a racer between the player
    // and the lens. Ease out across the rider's line of sight.
    vec3 toEye=cameraPosition-uChaser;
    float f=clamp(dot(uRecorded-uChaser,toEye)/max(.01,dot(toEye,toEye)),0.,1.);
    float crossing=distance(mix(uChaser,cameraPosition,f),uRecorded);
    clip*=mix(1.,smoothstep(.31,1.36,crossing),smoothstep(.0,.14,f));
    float alpha=(.699+.251*rim+.051*scan+.036*sweep)*uFade*clip;
    if(alpha<.009)discard;
    gl_FragColor=vec4(c,alpha);
  }
`;

function garment(uniforms){
  return new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,uniforms,
    transparent:true,depthWrite:false,toneMapped:false,
  });
}

function articulated(template,spec,material){
  if(!template?.winterKit||!template.skinnedMesh||!spec)return null;
  const {group}=cloneGuest(template.skinnedMesh);
  const rig=new RiderRigController(group,template.modelKey,spec);
  fitSkierBalance(rig);
  if(!rig.ready)return null;
  const ski=rig.isSki;
  const source=template.bones.board_root.children.filter(o=>o.name==='BDH ski'||o.name==='BDH snowboard');
  if(!source.length)return null;
  const decks=source.map(o=>{
    const board=new T.Mesh(o.geometry,material);
    board.position.copy(o.position);
    rig.bones.board_root.add(board);
    return board;
  });
  if(ski)rig.decks=decks;
  const poles=fitPoles(rig,{value:0});
  if(poles)poles.mesh.material.dispose();
  // Lots of overlapping surfaces (pack straps, clips, padding, glove
  // fingers) would each contribute their own alpha. Keep only the nearest
  // layer. Reuse the live bone palette and instance matrices in both draws.
  const hide=garment(material.uniforms);
  hide.colorWrite=false;
  hide.depthWrite=true;
  const pieces=[];
  group.traverse(m=>{
    if(!m.isMesh)return;
    m.castShadow=m.receiveShadow=false;
    m.material=material;
    m.frustumCulled=false;
    m.renderOrder=7;
    pieces.push(m);
  });
  for(const m of pieces){
    let mask;
    if(m.isSkinnedMesh){
      mask=new T.SkinnedMesh(m.geometry,hide);
      mask.bind(m.skeleton,m.bindMatrix);
    }else if(m.isInstancedMesh){
      mask=new T.InstancedMesh(m.geometry,hide,m.count);
      mask.instanceMatrix=m.instanceMatrix;
    }else mask=new T.Mesh(m.geometry,hide);
    mask.renderOrder=6;
    mask.frustumCulled=false;
    m.add(mask);
  }
  const root=new T.Group(),leanGroup=new T.Group();
  root.add(leanGroup);leanGroup.add(group);
  return {
    root,leanGroup,rig,contact:new SnowContact(),poleSet:poles,
    skiRig:ski?rig:null,snowboardRig:ski?null:rig,currentBoard:ski?'ski':'snowboard',
  };
}

// Store two fine edge traces on the real snow, or at release height in
// flight. Break the strip across a rewind or a discontinuity in old data.
function traces(uniforms){
  const size=34,geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(12*size),3).setUsage(T.DynamicDrawUsage);
  const uv=new T.BufferAttribute(new Float32Array(8*size),2);
  const idx=[];
  for(let n=0;n<size;n++)for(let j=0;j<4;j++){
    const k=4*n+j;
    uv.setXY(k,j%2,n/(size-1));
    if(n&&j%2)idx.push(k-5,k-4,k,k-5,k,k-1);
  }
  geo.setAttribute('position',pos);
  geo.setAttribute('uv',uv);
  geo.setIndex(idx);
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 tc;
      void main(){
        tc=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec3 uInk,uGlow;
      uniform float uFade;
      varying vec2 tc;
      void main(){
        float w=1.-abs(tc.x*2.-1.);
        float edge=smoothstep(.553,1.,w);
        float alpha=(.366*w+.409*edge)*pow(1.-tc.y,2.)*uFade;
        gl_FragColor=vec4(mix(uInk,uGlow,edge),alpha);
      }`,
  });
  const mesh=new T.Mesh(geo,mat);
  mesh.name='Ghost / contact traces';
  mesh.frustumCulled=mesh.visible=false;
  mesh.renderOrder=5;
  const last=new T.Vector3();
  let count=0;
  function reset(){
    count=0;mesh.visible=false;
  }
  function put(c,world,ski){
    const d=last.distanceToSquared(c.center);
    if(count&&d<.048)return;
    if(d>4.1)count=0;
    last.copy(c.center);
    pos.array.copyWithin(12,0,12*(size-1));
    for(let i=0;i<4;i++){
      const span=(i<2?-1:1)*(ski?.188:.122)+(i%2?.061:-.061);
      const x=c.center.x+c.left.x*span,z=c.center.z+c.left.z*span;
      const y=c.air>.05?c.center.y+c.air:(world.snowHeight||world.getHeight)(x,z);
      pos.setXYZ(i,x,y+.047,z);
    }
    count=Math.min(size,count+1);
    geo.setDrawRange(0,12*(count-1));
    pos.needsUpdate=true;
    mesh.visible=count>1;
  }
  return {mesh,put,reset};
}

// Local replays carry the lift, take-off rotation and pose. An old shared
// line only has x and z. Infer its heading on the shortest arc and seat
// the runner on the current surface. Interpolate positions in sample time.
export function sampleGhost(out,data,time,world){
  const samples=data.samples;
  let lo=0,hi=samples.length-1;
  while(lo+1<hi){
    const mid=(lo+hi)>>1;
    if(samples[mid][0]<=time)lo=mid;
    else hi=mid;
  }
  const a=samples[lo],b=samples[hi];
  const span=Math.max(.001,b[0]-a[0]);
  const u=clamp((time-a[0])/span,0,1);
  const mix=k=>lerp(a[k]||0,b[k]||0,u);
  const flags=(u<.5?a:b)[7];
  const x=mix(2),z=mix(4);
  const base=(world.supportHeight||world.getHeight)(x,z);
  const air=Math.max(0,mix(3)-base);
  out.grounded=flags===undefined?air<.158:!(flags&1);
  out.pos.set(x,base+(out.grounded?0:air),z);
  out.vel.set((b[2]-a[2])/span,(b[3]-a[3])/span,(b[4]-a[4])/span);
  const delta=b[5]-a[5];
  const arc=Math.atan2(Math.sin(delta),Math.cos(delta));
  out.heading=a[5]+arc*u;
  out.boardType=data.boardType==='ski'?'ski':'snowboard';
  out.speed=Math.min(40,Math.hypot(out.vel.x,out.vel.z));
  out.leanAngle=mix(6);
  out.tuckAmount=mix(9);
  out.brakeAmount=mix(10);
  out.airTime=mix(11);
  out.boxSlide=mix(12);
  out.stanceTarget=mix(13)>.5?-1:1;
  out.stanceBlend=Number.isFinite(mix(14))?mix(14):(out.stanceTarget<0?1:0);
  out.isGrabbing=!out.grounded&&!!(flags&2);
  out.airSpinAngle=out.grounded?0:((a[7]&1)&&(b[7]&1)?mix(8):((a[7]&1?a:b)[8]||0));
  return out;
}

export function ghostRider(player,spec,amber=false){
  const [dark,ink,glow]=palette[Number(amber)];
  const uniforms={
    uDark:{value:dark},uInk:{value:ink},uGlow:{value:glow},uSeconds:{value:0},uFade:{value:1},
    uChaser:{value:new T.Vector3()},uRecorded:{value:new T.Vector3()},
  };
  const group=new T.Group(),mat=garment(uniforms),marks=traces(uniforms);
  const pool={};
  const phys={pos:new T.Vector3(),vel:new T.Vector3(),action:makeFreestyleAction(),freestyle:makeFreestyleState()};
  group.name=amber?'Ghost / challenger':'Ghost / personal best';
  group.add(marks.mesh);
  let prev=null,actor=null,previousTime=-1;
  function reset(){
    marks.reset();
    if(actor)actor.root.visible=false;
    resetFreestyle(phys.action,phys.freestyle);
    prev=null;
    previousTime=-1;
  }
  function update(data,p,dt,out){
    const world=p.world,now=p.elapsedSec;
    sampleGhost(phys,data,now,world);
    // Recorded runs do not carry pose keys. Rebuild the same compact action
    // signal from lean, braking and airborne transitions before the rig is
    // snapped, keeping ghost and live-player poses visually compatible.
    if(!phys.grounded&&phys.freestyle.lastGrounded)
      beginFreestyle(phys,phys.freestyle,phys.action,Math.sign(phys.airSpinAngle)||Math.sign(phys.leanAngle)||1);
    updateFreestyle(phys,phys.freestyle,phys.action,dt);
    out.copy(phys.pos);
    const distance=p.pos.distanceTo(phys.pos);
    const fade=smoothstep(distance,.627,2.646)*(1-smoothstep(distance,167,248));
    const ski=phys.boardType==='ski';
    if(fade<.012){
      if(prev)reset();
      return;
    }
    const key=phys.boardType;
    if(!pool[key]){
      const model=articulated(ski?player.skiRig:player.snowboardRig,spec,mat);
      if(!model)return;
      pool[key]=model;
      group.add(model.root);
    }
    const fresh=data!==prev||pool[key]!==actor||Math.abs(now-previousTime)>.19||now<previousTime;
    if(fresh){
      reset();
      actor=pool[key];
      actor.contact.reset();
      actor.rig.snapFromPhysics(phys);
      actor.poleSet?.reset();
    }
    actor.root.visible=true;
    prev=data;
    previousTime=now;
    actor.leanGroup.rotation.y = phys.boardType === 'snowboard'
      ? T.MathUtils.clamp(phys.stanceBlend || 0, 0, 1) * Math.PI
      : 0;
    uniforms.uChaser.value.copy(p.pos).y+=1.044;
    uniforms.uRecorded.value.copy(phys.pos).y+=1.044;
    uniforms.uFade.value=fade;
    uniforms.uSeconds.value=now;
    poseRider(actor,phys,world,dt);
    marks.put(actor.contact,world,ski);
  }
  return {group,reset,update,get actor(){return actor}};
}
