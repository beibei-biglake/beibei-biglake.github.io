import * as T from '../vendor/three.module.min.js';

export async function loadGranite(){
  const loader=new T.TextureLoader();
  async function load(file,space){
    const url=new URL('../../data/sim/beidahu/'+file,import.meta.url);
    const t=await loader.loadAsync(url.href);
    t.colorSpace=space;
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.anisotropy=4;
    t.needsUpdate=true;
    return t;
  }
  return Promise.all([load('granite.webp',T.SRGBColorSpace),load('granite-normal.webp',T.NoColorSpace)]).catch(()=>null);
}

// Project along the two vertical planes of a cut, independent of the UVs
// on the survey mesh. Use the same bedding on the Blender ledges and their
// exposed backing wall so the rock does not stretch below steep snow banks.
const stone=`
  vec3 wallN=normalize(vWallNormal);
  vec3 p=SITE;
  float eyeDist=length(cameraPosition-p);
  float blendRock=0.;
  vec3 chisels=vec3(0.);
  #ifdef ROCK_PROP
    float stoneTint=diffuseColor.r*1.23;
    float cap=diffuseColor.g;
    diffuseColor.rgb=vec3(.862,.923,.985)*diffuseColor.b;
    float rockRate=1.-cap;
  #else
    float stoneTint=.95;
    // The blended slope is continuous across the diagonal of an 8 m cell.
    // A face derivative here makes the snow line follow triangle edges.
    float rockRate=(1.-smoothstep(.471,.886,wallN.y))*(1.-smoothstep(381.,1180.,eyeDist));
  #endif
  if(rockRate>.002){
    vec2 u=vec2(p.z,p.y)*.073529;
    vec2 v=vec2(p.x,p.y)*.073529;
    // Follow a shallow regional dip. Vary the bedding slowly so adjacent
    // slopes have common strata but never exactly repeat a 13.6 m tile.
    vec2 bed=vec2(.046*p.x-.073*p.z,.064*p.y+.0071*p.z+.0031*p.x);
    vec3 pattern=texture2D(uRock,bed*.232).rgb;
    float wet=texture2D(uRock,vec2(.086*p.x+.056*p.z,.009*p.y+.005*p.x)).r;
    float vein=.71*pattern.g+.29*wet;
    float offsetY=.086*sin(.78*bed.x+2.5*vein)+.11*vein;
    float warp=pattern.r-pattern.g;
    vec2 offset=vec2(.089*warp+.03*sin(bed.y),offsetY);
    u+=offset+vec2(.0008*p.x,.0034*p.z);
    v+=offset+vec2(-.0041*p.z,-.0037*p.x);
    float f=smoothstep(.248,.882,abs(wallN.x));
    vec3 stratum=mix(texture2D(uRock,v).rgb,texture2D(uRock,u).rgb,f);
    vec2 crackZ=texture2D(uCarving,v).rg*2.-1.;
    vec2 crackX=texture2D(uCarving,u).rg*2.-1.;
    chisels=mix(vec3(crackZ,0.),vec3(0.,crackX.yx),f);
    float grain=mix(texture2D(uRock,v*3.451).g,texture2D(uRock,u*3.451).g,f);
    vec3 stain=texture2D(uRock,bed*vec2(.311,1.36)).rgb;
    #ifdef ROCK_PROP
      blendRock=rockRate;
    #else
      // Snow catches on ledges and fills recesses with soft, broken edges.
      float catchment=clamp(.029+pattern.g*.68+grain*.68+.55*stain.g,.05,.54);
      float amount=rockRate+.85*(stratum.r-.136)+.296*chisels.y+.562*(wet-.148);
      blendRock=smoothstep(catchment-.129,catchment+.32,amount);
      blendRock*=1.-smoothstep(520.,1160.,eyeDist);
    #endif
    float occlusion=smoothstep(.035,.326,stain.r+.276*vein);
    float veins=1.-smoothstep(.027,.15,abs(.257-stratum.b-grain*.42));
    vec3 pigment=stratum*stoneTint*clamp(.674+.56*vein+.718*grain+.28*occlusion,.62,1.41);
    pigment+=vec3(.012,.015,.019);
    vec3 iron=mix(vec3(.89,.997,1.12),vec3(1.103,1.,.946),smoothstep(.077,.284,vein));
    pigment*=iron;
    // Sintered snow in fissures, with streaks left by thaw and refreeze.
    float ledge=clamp(.5+chisels.y*.7,.0,1.);
    float rime=smoothstep(.44,.77,ledge+grain*.86+stain.r*.24-.21);
    float melt=smoothstep(.251,.543,wet+grain*.245+.052*veins);
    pigment=mix(pigment,vec3(.579,.72,.863),.268*melt*rime+.031*veins);
    pigment+=vec3(.132,.164,.195)*rime*occlusion;
    #ifndef ROCK_PROP
      // Break up stretches where snow meets the foot of the rock face.
      vec3 cliffSnow=vec3(.809,.852,.906)*(.844+.13*occlusion+.285*grain);
      diffuseColor.rgb=mix(diffuseColor.rgb,cliffSnow,smoothstep(.137,.619,rockRate));
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,pigment,blendRock);
  }
`;

export function patchCliff(shader,textures,prop=false){
  if(!textures)return;
  shader.uniforms.uRock={value:textures[0]};
  shader.uniforms.uCarving={value:textures[1]};
  const prefix=prop?'#define ROCK_PROP\nvarying vec3 vWallPos;\n':'';
  shader.vertexShader=prefix+'varying vec3 vWallNormal;\n'+shader.vertexShader
    .replace('#include <normal_vertex>',`
      #include <normal_vertex>
      vWallNormal=inverseTransformDirection(transformedNormal,viewMatrix);
    `)
    .replace('#include <worldpos_vertex>',`
      #include <worldpos_vertex>
      #ifdef ROCK_PROP
        vWallPos=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
      #endif
    `);
  shader.fragmentShader=prefix+`
    uniform sampler2D uRock,uCarving;
    varying vec3 vWallNormal;
  `+shader.fragmentShader
    .replace('#include <roughnessmap_fragment>',stone.replace('SITE',prop?'vWallPos':'vTerrainWorldPos')+`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(roughnessFactor,.83,blendRock);
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      if(blendRock>.0) {
        vec3 engrave=chisels-wallN*dot(wallN,chisels);
        vec3 facet=mat3(viewMatrix)*normalize(wallN+.75*engrave);
        normal=normalize(mix(normal,facet,.94*blendRock));
      }
    `);
}
