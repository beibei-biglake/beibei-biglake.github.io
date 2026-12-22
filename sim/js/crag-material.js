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
    vec3 faceN=normalize(cross(dFdx(p),dFdy(p)));
    wallN=normalize(mix(wallN,faceN,.39));
    float bank=1.-smoothstep(.47,.775,faceN.y);
    float rockRate=max(bank,1.-smoothstep(.46,.816,wallN.y))*(1.-smoothstep(381.,1180.,eyeDist));
  #endif
  if(rockRate>.002){
    vec2 u=vec2(p.z,p.y)*.073529;
    vec2 v=vec2(p.x,p.y)*.073529;
    vec3 pattern=texture2D(uRock,(u+v*.496)*.192).rgb;
    float warp=pattern.r-pattern.g;
    vec2 offset=vec2(.089*warp,.04*(pattern.g-.12));
    u+=offset+vec2(.0008*p.x,.0034*p.z);
    v+=offset+vec2(-.0041*p.z,-.0037*p.x);
    float f=smoothstep(.248,.882,abs(wallN.x));
    vec3 stratum=mix(texture2D(uRock,v).rgb,texture2D(uRock,u).rgb,f);
    vec2 crackZ=texture2D(uCarving,v).rg*2.-1.;
    vec2 crackX=texture2D(uCarving,u).rg*2.-1.;
    chisels=mix(vec3(crackZ,0.),vec3(0.,crackX.yx),f);
    float grain=texture2D(uRock,mix(v,u,f)*3.45).g;
    #ifdef ROCK_PROP
      blendRock=rockRate;
    #else
      // Snow catches on ledges and fills recesses with soft, broken edges.
      float catchment=clamp(.017+pattern.g*1.23+grain*.76,.04,.57);
      float amount=rockRate+.61*(stratum.r-.15)+.264*chisels.y;
      blendRock=smoothstep(catchment-.129,catchment+.32,amount);
      blendRock*=1.-smoothstep(520.,1160.,eyeDist);
    #endif
    vec3 pigment=stratum*stoneTint*clamp(.758+.72*pattern.r+.88*grain,.68,1.46);
    pigment+=vec3(.016,.018,.025);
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
