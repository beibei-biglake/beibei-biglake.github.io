import { contactShader, contactShade, contactUniforms } from './rider-shadow.js';
import { SnowPools, porticoShader } from './resort-snow.js';
import * as THREE from '../vendor/three.module.min.js';

export async function loadTurnMap(basePath) {
  try {
    const map=await new THREE.TextureLoader().loadAsync(basePath+'/old-turns.webp');
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.anisotropy=8;
    return map;
  } catch {
    // A missing optional height map leaves freshly groomed slopes.
    return null;
  }
}

// One periodic texture supplies both the normals of broken snow and the
// random fields for wind, grain and specular crystals. All samples use
// metre coordinates, independent of the renderer's resolution.
function powderTexture() {
  const size=256;
  let seed=20267;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const heights=new Float32Array(size*size);
  const idx=(x,y)=>(x&255)+((y&255)<<8);
  for(let span=32;span>=1;span>>=1) {
    const n=size/span,grid=new Float32Array(n*n);
    for(let k=0;k<grid.length;k++)grid[k]=rnd()-.5;
    const at=(x,y)=>grid[(y%n)*n+x%n];
    const strength=(span/32)**.62;
    const ease=t=>t*t*(3-2*t);
    for(let y=0;y<size;y++){
      const iy=Math.floor(y/span),v=ease(y/span-iy);
      for(let x=0;x<size;x++){
        const ix=Math.floor(x/span),u=ease(x/span-ix);
        const a=at(ix,iy)*(1-u)+at(ix+1,iy)*u;
        const b=at(ix,iy+1)*(1-u)+at(ix+1,iy+1)*u;
        heights[idx(x,y)]+=strength*(a*(1-v)+b*v);
      }
    }
  }
  const rgba=new Uint8ClampedArray(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=idx(x,y);
    rgba[4*k]=127.5+(heights[idx(x-1,y)]-heights[idx(x+1,y)])*303;
    rgba[4*k+1]=127.5+(heights[idx(x,y-1)]-heights[idx(x,y+1)])*303;
    rgba[4*k+2]=127.5+heights[k]*140;
    rgba[4*k+3]=255*rnd();
  }
  const tex=new THREE.DataTexture(new Uint8Array(rgba.buffer),size,size);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.magFilter=THREE.LinearFilter;
  tex.anisotropy=4;
  tex.generateMipmaps=tex.needsUpdate=true;
  return tex;
}

const surface=`
  uniform vec4 uGunFoot[3], uGunRime[3];
  uniform sampler2D uWindowLight;
  uniform vec4 uPortico,uFinishLine;
  uniform sampler2D uPowder;
  uniform sampler2D uCuts;
  uniform sampler2D uFresh;
  uniform vec3 uSnowRect;
  uniform vec4 uBoots, uDeck;
  ${contactShader}
  #ifdef GROOMED
    varying vec3 vSnowWorldPos;
    varying vec3 vCourse;
    varying vec2 vStripe;
  #endif

  float imprintHeight(vec3 sampleValue){
    return sampleValue.g*.023-sampleValue.r*.032;
  }

`;

const grain=`
  #ifdef GROOMED
    vec3 snowPosition=vSnowWorldPos;
    float powder=clamp(vCourse.z,0.,1.);
  #else
    vec3 snowPosition=vTerrainWorldPos;
    float powder=1.;
  #endif
  float snowDistance=length(cameraPosition-snowPosition);
  float closeSnow=1.-smoothstep(29.,78.,snowDistance);
  float snowDetail=1.-smoothstep(12.,36.,snowDistance);
  vec2 metres=snowPosition.xz;

  vec3 slopeSnow=vec3(0.);
  float polish=0.;
  float crystals=0.;
  vec3 packedTint=vec3(1.16,.95,.58);
  // Evaluate a single branch for a whole close patch. The detail and
  // imprints have already faded to zero well before the cutoff.
  if(snowDistance<85.){
    vec4 wind=texture2D(uPowder,metres/112.);
    vec4 crust=texture2D(uPowder,metres/17.1);
    vec4 fleck=texture2D(uPowder,metres/2.93);
    float crustHeight=(crust.b-.5)*.115+(fleck.b-.5)*.089+(fleck.a-.5)*.091;
    float dirt=(wind.b-.5)*.096+crustHeight;
    vec2 slope=(fleck.rg-.5)*.18+(crust.rg-.5)*.232;
    // Fresh, irregular fans of powder soften corduroy where a snowmaker
    // lands. Keep tracks from the current run cut through the fresh layer.
    float sift=0.;
    for(int i=0;i<3;i++){
      vec4 gun=uGunFoot[i];
      if(gun.w<=0.)continue;
      vec2 delta=metres-gun.xy;
      float d2=dot(delta,delta);
      if(d2<12.){
        float ao=exp(-d2*1.44)*.73+exp(-d2*.37)*.22;
        diffuseColor.rgb*=1.-gun.w*ao;
      }
      if(gun.z<=0.)continue;
      vec4 front=uGunRime[i];
      vec2 v=metres-front.xy;
      vec2 p=vec2(dot(v,front.zw),dot(v,vec2(-front.w,front.z)));
      p+=crust.rg-.5;
      vec2 ellipse=p/vec2(8.673+2.7*wind.b,4.169+.24*max(0.,p.x));
      float r=dot(ellipse,ellipse)+.37*(wind.b-.5)+.136*(crust.b-.5);
      sift=max(sift,(1.-smoothstep(.11,1.37,r))*gun.z*gun.w);
    }
    powder=mix(mix(powder,1.,sift*.86),1.,uSnowfall*.41);
    float shapeStrength=.87+powder*.85;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.971,.987,1.),sift*.41);
    slope+=sift*((wind.rg-.5)*.153+(crust.rg-.5)*.163);
    slopeSnow.xz=slope*shapeStrength;
    crystals=smoothstep(.77,.995,fleck.a);
    float relief=dirt*shapeStrength;
    float trench=0.;
    float lip=0.;
    #ifdef GROOMED
      // Distances are measured across and along the run. Drifts bury the
      // ribbing of adjacent snowcat passes before it reaches the fence.
      vec2 m=vStripe;
      float across=m.x+.104*sin(m.y*.107)+.18*sin(m.y*.048+1.3);
      float lane=across/5.06+.54;
      float seam=(fract(lane)-.5)*5.06;
      float weld=seam+.017*sin(m.y*3.22)+.055*(crust.b-.5);
      float joint=1.-smoothstep(.018,.107,abs(weld));
      float roll=1.-smoothstep(.08,.26,abs(weld));
      float face=fract(floor(lane)*.6180339);
      float stripe=across*18.45+(wind.b-.5)*.27+(.19+.24*face)*(crust.b-.5);
      float coverage=1.-smoothstep(.245,.735,fwidth(stripe));
      float comb=(1.-powder)*max(.22,.85-.45*wind.b+.14*face-.44*(crust.b-.5));
      float ribPhase=stripe*6.2831853;
      float rib=sin(ribPhase)*coverage;
      float ridge=cos(ribPhase)*coverage;
      vec2 forward=vec2(vCourse.y,-vCourse.x);
      vec2 track=m+vec2(.51*sin(m.y*.14)+.65*sin(m.y*.076),.32*sin(m.x*.104));
      vec3 old=texture2D(uCuts,track*vec2(.02734375,.013671875)).rgb;
      float h=dot(old,vec3(.299,.587,.114));
      vec2 carve=old.rb-h;
      float traffic=mix(1.13,.46,uDawn)*(.72+.61*wind.b)*(1.-.71*powder)*(1.-.31*sift);
      float cuts=(h-.502)*traffic;
      // Less traffic at first light. Track curvatures are independent of
      // the snowcat lanes, so each crossing cuts through several passes.
      slopeSnow.xz+=.61*traffic*(vCourse.xy*carve.x-forward*carve.y);
      trench=max(0.,-cuts);
      lip=max(0.,cuts);
      comb*=1.-smoothstep(.03,.25,trench+lip);
      float groove=comb*(ridge*.174+sign(weld)*(.20*joint-.103*roll));
      slopeSnow.xz+=groove*vCourse.xy;
      slopeSnow.xz+=(wind.rg-.5)*.055+forward*(face-.5)*.029*comb;
      relief+=comb*(.068*rib+.029*(face-.5)-.12*joint+.065*roll);
      polish+=trench*.95+comb*.09;
    #endif
    if(uSnowRect.z>0.){
      vec2 loc=(metres-uSnowRect.xy)*uSnowRect.z;
      float edge=1.-smoothstep(.411,.493,max(abs(loc.x),abs(loc.y)));
      if(edge>0.){
        // Use centred differences at a fixed texel spacing to stop thin
        // ski tracks stepping in pairs of pixels at grazing view angles.
        vec2 texel=1./vec2(textureSize(uFresh,0));
        vec2 tc=loc+.5;
        vec3 live=texture2D(uFresh,tc).rgb*edge;
        float l=imprintHeight(texture2D(uFresh,tc-vec2(texel.x,0.)).rgb);
        float r=imprintHeight(texture2D(uFresh,tc+vec2(texel.x,0.)).rgb);
        float d=imprintHeight(texture2D(uFresh,tc-vec2(0.,texel.y)).rgb);
        float u=imprintHeight(texture2D(uFresh,tc+vec2(0.,texel.y)).rgb);
        trench+=live.r*.77;
        lip+=live.g*.46;
        polish+=live.b*.62;
        slopeSnow*=1.-live.r*.9;
        slopeSnow.xz+=vec2(l-r,d-u)*(.5*uSnowRect.z/texel.x)*edge;
      }
    }
    float reliefA=relief+.70*lip-.46*trench;
    diffuseColor.rgb*=max(vec3(.47),vec3(1.)+packedTint*reliefA*closeSnow);
    slopeSnow*=closeSnow;
  }
  #ifdef GROOMED
    // Dye the actual groomed mesh so ruts, specular snow, contact
    // shadows and the undulations under both edges remain continuous.
    vec2 toGate=metres-uFinishLine.xy;
    if(dot(toGate,toGate)<9800.&&uFinishLine.z!=0.){
      vec2 along=vec2(uFinishLine.w,uFinishLine.z);
      vec2 lane=vec2(dot(toGate,vec2(along.y,-along.x)),dot(toGate,along));
      float width=abs(lane.x);
      vec2 fuzz=fwidth(lane)*.55+vec2(.021,.023);
      float end=1.-smoothstep(25.33,26.05,width);
      float ruff=texture2D(uPowder,metres*.296).b-.5;
      float stripe=abs(lane.y+ruff*.085);
      float red=1.-smoothstep(.233-fuzz.y,.239+fuzz.y,stripe);
      float crossLine=1.-smoothstep(.784-fuzz.y,.806+fuzz.y,stripe);
      vec2 grid=lane*vec2(1.97,1.817);
      float check=mod(floor(grid.x)+step(0.,lane.y),2.)
         *(1.-smoothstep(.167,.576,max(fuzz.x,fuzz.y)));
      float dye=clamp(.876+ruff*.37,.42,.985);
      float edging=1.-smoothstep(.075-fuzz.x,.098+fuzz.x,abs(width-21.24));
      float runway=smoothstep(-11.,-3.,lane.y)*(1.-smoothstep(67.,72.,lane.y));
      float blue=max(crossLine*check*.86,edging*runway*.62);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.024,.141,.337),blue*dye*end);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.86,.032,.021),red*dye*end);
    }
  #endif
`;

const normals=`
  vec3 geomSnow=normal;
  vec3 slopeEye=mat3(viewMatrix)*slopeSnow;
  normal=normalize(geomSnow+slopeEye-geomSnow*dot(slopeEye,geomSnow));
`;

const shine=porticoShader+`
  ${contactShade}
  vec3 viewSnowDir=normalize(cameraPosition-snowPosition);
  vec3 snowHalf=normalize(viewSnowDir+uSunVector);
  vec3 snowN=normalize((vec4(normal,0.)*viewMatrix).xyz);
  float sparkles=crystals*snowDetail*pow(clamp(dot(snowHalf,snowN)*.72+.28,0.,1.),12.);
  // A restrained grazing sheen sells compressed ice on low camera angles.
  // It stays below the crystal glints so groomed ribs keep their shape.
  float grazing=pow(1.-clamp(dot(viewSnowDir,snowN),0.,1.),3.)*snowDetail;
  float sunGlint=pow(max(0.,dot(reflect(-uSunVector,snowN),viewSnowDir)),18.)
    *snowDetail*(1.-.62*uSnowfall);
  vec3 iceLight=mix(vec3(1.,.982,.98),vec3(1.,.84,.72),uDawn);
  outgoingLight+=iceLight*(sparkles*.52+grazing*.055+sunGlint*.045)*(1.-uNight);
`;

export function createSnowSurface(turnMap) {
  const blank=new THREE.DataTexture(new Uint8Array([128,128,128,255]),1,1);
  blank.needsUpdate=true;
  const pools=new SnowPools();
  const uniforms={
    ...pools.uniforms,
    uFinishLine:{value:new THREE.Vector4()},
    ...contactUniforms(),
    uGunFoot:{value:Array.from({length:3},()=>new THREE.Vector4(0,0,0,0))},
    uGunRime:{value:Array.from({length:3},()=>new THREE.Vector4())},
    uBoots:{value:new THREE.Vector4(0,0,0,0)},uDeck:{value:new THREE.Vector4()},
    uCuts:{value:turnMap||blank}, uPowder:{value:powderTexture()},
    uSnowRect:{value:new THREE.Vector3()}, uFresh:{value:blank},
  };
  return {
    uniforms,pools,
    setRider(c,board,visible){
      const h=c.air||0;
      const amount=visible&&!c.fresh ? 1/(1+.34*h+.038*h*h):0;
      uniforms.uBoots.value.set(c.center.x,c.center.z,h,amount);
      const ski=board==='ski';
      const width=ski ? .083 : .174;
      const offset=Math.sin(c.roll||0)*width;
      // Transform the ground XZ displacement back to the two local axes.
      // The projected basis is shorter and skewed on a steep traverse.
      const l=c.left,f=c.forward;
      const scale=1/Math.max(.16,l.x*f.z-l.z*f.x);
      uniforms.uDeck.value.set(f.z*scale,-f.x*scale,width,ski?1:0);
      uniforms.uRunner.value.set(-l.z*scale,l.x*scale,offset,0);
      uniforms.uPoleTip.value.forEach((uniform,i)=>{
        const p=c.poles?.[i];
        if (!p || !p.initialized) uniform.set(0,0,0,0);
        else {
          const d=Math.max(0,p.clearance);
          uniform.set(p.tip.x,p.tip.z,d,amount/(1+12*d));
        }
      });
    },
    patch(shader,groomed=false){
      Object.assign(shader.uniforms,uniforms);
      if(groomed){
        shader.vertexShader=`
          varying vec3 vSnowWorldPos, vCourse;
          varying vec2 vStripe;
          attribute vec3 course;
        `+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vSnowWorldPos=(modelMatrix*vec4(transformed,1.)).xyz;
          vCourse=course;
          vStripe=uv;
        `);
      }
      shader.fragmentShader=(groomed?'#define GROOMED\n':'')+surface+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>',grain+`
          #include <roughnessmap_fragment>
          roughnessFactor=clamp(roughnessFactor-.30*polish*closeSnow,.36,.91);
        `)
        .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+normals)
        .replace('#include <opaque_fragment>',shine+'\n#include <opaque_fragment>');
    }
  };
}
