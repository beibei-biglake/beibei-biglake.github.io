import * as T from '../vendor/three.module.min.js';
import {terraces} from './finish-gate.js';
import {visitorPose,animateVisitor} from './spectator-pose.js';
import {dressCrowd,wardrobeFor} from './npc-wardrobe.js';

const vertex=`
  uniform highp sampler2D uAudience;
  attribute vec4 sleeve;
  mat4 poseAt(int n){
    int y=gl_InstanceID,x=n*4;
    return mat4(texelFetch(uAudience,ivec2(x,y),0),
                texelFetch(uAudience,ivec2(x+1,y),0),
                texelFetch(uAudience,ivec2(x+2,y),0),
                texelFetch(uAudience,ivec2(x+3,y),0));
  }
  vec3 fittedPose(vec3 v,float w){
    vec3 result=v;
    float upper=sleeve.x,lower=sleeve.y+sleeve.z;
    if(abs(_kit.w*255.-7.)<.5){
      result=(poseAt(4)*vec4(v,w)).xyz;
    }else if(upper+lower>.001){
      int side=sleeve.a>.5?2:0;
      vec4 base=vec4(v,w);
      result=(1.-upper-lower)*v+upper*(poseAt(side)*base).xyz+lower*(poseAt(side+1)*base).xyz;
    }
    return result;
  }
`;

// Each skier needs only five extra rigid transforms. A small palette
// texture avoids exceeding 16 vertex attributes on integrated graphics.
function audienceBatch(group,source,geometry,light,count,detail){
  const pose=visitorPose(source,geometry);
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.74,side:T.DoubleSide});
  const data=new Float32Array(count*80);
  const palette=new T.DataTexture(data,20,count,T.RGBAFormat,T.FloatType);
  const mesh=new T.InstancedMesh(pose.geometry,mat,count);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.name=detail?'Spectators / close':'Spectators / stands';
  mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh);
  const assign=dressCrowd(mesh,new Array(count),light.uNight,false);
  const init=(material,depth)=>{
    const apply=material.onBeforeCompile;
    material.customProgramCacheKey=()=>depth?'stands-depth-1':'stands-clothing-1';
    material.onBeforeCompile=shader=>{
      apply(shader);
      Object.assign(shader.uniforms,light,{uAudience:{value:palette}});
      shader.vertexShader=shader.vertexShader.replace('attribute vec4 _kit;','attribute vec4 _kit;\n'+vertex)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          transformed=fittedPose(transformed,1.);
        `);
      if(!depth){
        shader.vertexShader=shader.vertexShader
          .replace('#include <beginnormal_vertex>',`
            #include <beginnormal_vertex>
            objectNormal=normalize(fittedPose(objectNormal,0.));
          `)
          .replace('#include <color_vertex>',`
            #include <color_vertex>
            vGlass=step(abs(_kit.x*255.-5.),.5);
          `);
        shader.vertexShader='varying float vGlass;\n'+shader.vertexShader;
        shader.fragmentShader='varying float vGlass;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
          outgoingLight+=diffuseColor.rgb*vec3(.215,.132,.08)*uNpcNight;
          if(vGlass>.5){
            vec3 ray=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
            float glint=smoothstep(.14,.56,ray.y);
            float rimBand=exp(-37.*abs(ray.y-.18));
            outgoingLight=diffuseColor.rgb*(.12+.82*glint);
            outgoingLight+=vec3(.219,.479,.572)*rimBand+.06;
          }
          #include <opaque_fragment>
        `);
      }
    };
  };
  init(mat,false);
  init(mesh.customDepthMaterial,true);
  mesh.count=0;
  return {
    reset(){mesh.count=0},
    put(guest,time,strength){
      const id=mesh.count++;
      assign(id,guest.look);
      mesh.setMatrixAt(id,guest.matrix);
      animateVisitor(data,id,pose,guest,time,strength);
    },
    flush(){
      mesh.visible=mesh.count>0;
      if(!mesh.count)return;
      palette.needsUpdate=true;
      mesh.instanceMatrix.needsUpdate=true;
    },
  };
}

// Terrace floors receive static contact shadows as a single instanced
// draw. A broad penumbra and two boot imprints also work beyond the
// follow camera's high-resolution shadow map.
function contactShadows(group,max){
  const geometry=new T.PlaneGeometry(1.253,1.036).rotateX(-Math.PI/2);
  geometry.translate(0,.008,.026);
  const material=new T.MeshBasicMaterial({color:0x061333,depthWrite:false,transparent:true});
  material.polygonOffset=true;
  material.polygonOffsetFactor=-1;
  material.polygonOffsetUnits=-1;
  material.defines={USE_UV:''};
  material.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 p=vUv-.5;
      vec2 offset=vec2(abs(p.x)-.149,p.y)*vec2(7.14,4.436);
      diffuseColor.a=(1.-smoothstep(.034,.492,length(p)))*
        (.424+.547*(1.-smoothstep(.301,1.25,length(offset))));
      #include <opaque_fragment>
    `);
  };
  const mesh=new T.InstancedMesh(geometry,material,max);
  mesh.name='Boot contact shadows';
  mesh.frustumCulled=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count=0;
  group.add(mesh);
  return mesh;
}

const ob=new T.Object3D();
export function arrangeAudience(world,gate){
  const guests=[];
  const at=(house,x,y,z,face,action,arm=1,size=1)=>{
    if(!house)return;
    const id=guests.length,k=(id*11+Math.floor(id/5)*2+6)%39;
    const look=wardrobeFor(k);
    look.pack=false;
    const pos=house.localToWorld(new T.Vector3(x,y,z));
    ob.position.copy(pos);
    ob.rotation.set(0,house.rotation.y+face,0);
    ob.scale.setScalar(size*(.943+.024*Math.sin(id*4.372)));
    ob.updateMatrix();
    guests.push({trackside:house===gate.group,look,arm,action,phase:.171+id*2.963,matrix:ob.matrix.clone(),
      position:ob.position.clone(),close:false,venue:house.name});
  };
  // Leave the 54 m grooming width, tower footings and return cables clear.
  for(const s of [-1,1]){
    const join=s<0?.273:0;
    for(const [i,z] of [4.53,5.84,7.647,9.084,10.435,12.247,15.614,16.875,19.791,20.967].entries()){
      const x=s*(29.288+.314*Math.sin(7.581*i+join));
      const [,,floor]=terraces.find(([lo,hi])=>z+join>=lo&&z+join<hi);
      at(gate.group,x,floor,z+join,-s*(1.13+.293*Math.sin(5.14*i)),
        ['clap','wave','cheer','clap','rest','wave'][(i+(s<0?2:0))%6],i%2?1:-1,.899+(i*13%9)*.018);
    }
  }
  const cafe=world.summitCafe;
  at(cafe,2.768,1.144,5.876,-.271,'wave',-1,.984);
  at(cafe,5.223,1.144,5.883,-.782,'rest');
  at(cafe,-2.049,1.144,4.687,-1.318,'talk',1,.959);
  at(cafe,-3.988,1.165,.819,.451,'talk',-1,.977);
  at(cafe,3.669,1.165,.688,.172,'rest',1,.915);
  const lodge=world.olympicLodge;
  at(lodge,-4.698,2.125,11.613,1.168,'talk',1,.949);
  at(lodge,-3.469,2.125,11.713,-1.237,'rest',-1);
  at(lodge,4.183,2.125,11.094,-.353,'wave',1,.968);
  at(lodge,3.279,2.125,10.823,.131,'rest',1,.919);
  const hall=world.beimeiVillage?.skiHall;
  at(hall,-6.952,.033,8.875,-1.21,'talk',-1);
  at(hall,-8.162,.033,8.868,1.131,'rest',1,.921);
  at(hall,6.531,.034,8.146,.498,'wave',1,.983);
  const booth=world.startBooth;
  at(booth,-14.286,.353,2.296,.752,'wave',-1,.988);
  at(booth,-12.881,.353,1.973,-.528,'talk',1,.958);
  return guests;
}

export function createSpectators(world,slots,gate,uniforms){
  let source;
  slots?.riderSki?.traverse(part=>{if(part.isSkinnedMesh&&part.userData.beidahuKit)source=part});
  const low=slots?.npcSkiParts?.[0]?.geometry;
  if(!source||!low?.attributes._kit)return null;
  const group=new T.Group(),guests=arrangeAudience(world,gate);
  group.name='Terraces and finish spectators';
  const close=audienceBatch(group,source,source.geometry,uniforms,guests.length,true);
  const far=audienceBatch(group,source,low,uniforms,guests.length,false);
  const shadows=contactShadows(group,guests.length);
  const sphere=new T.Sphere(new T.Vector3(),1.579);
  function select(eye,clip,time,segments,runner,clock){
    const high=segments>=64,near=segments>=128?13.5:high?9.1:0;
    const max=segments>=128?270:high?221:segments>=48?151:92;
    close.reset();far.reset();shadows.count=0;
    for(const guest of guests){
      const p=guest.position;
      const d=eye.distanceTo(p);
      if(d>max)continue;
      sphere.center.set(p.x,p.y+.893,p.z);
      if(!clip.intersectsSphere(sphere))continue;
      if(d<56)shadows.setMatrixAt(shadows.count++,guest.matrix);
      guest.close=near>0&&d<near+(guest.close?2.157:0);
      const racing=runner&&guest.trackside&&runner.activeTrail===world.heroTrail;
      const charge=racing?1-T.MathUtils.smoothstep(runner.pos.distanceTo(p),34,74):0;
      (guest.close?close:far).put(guest,racing?clock:time,charge);
    }
    shadows.visible=shadows.count>0;
    if(shadows.visible)shadows.instanceMatrix.needsUpdate=true;
    close.flush();far.flush();
  }
  return {group,guests,select};
}
