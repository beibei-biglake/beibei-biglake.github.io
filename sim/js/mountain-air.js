import * as THREE from '../vendor/three.module.min.js';
import {layer} from './weather-volume.js';

// Shared by the terrain, snow, cliffs and crowns. Keep the actual uniforms
// so a live quality change or a late volume load also reaches compiled shaders.
export function airUniforms(source={}){
  return {
    uSnowfall:source.uSnowfall??{value:0},
    uStormHaze:source.uStormHaze??{value:new THREE.Vector4(0,0,0,0)},
    uCloudSteps:source.uCloudSteps??{value:0},
    uAirField:source.uAirField??{value:null},
    uWeatherOffset:source.uWeatherOffset??{value:new THREE.Vector2()},
    uMistOffset:source.uMistOffset??{value:new THREE.Vector2()},
  };
}

export const mountainAir=`
  uniform highp sampler2D uAirField;
  uniform vec2 uWeatherOffset, uMistOffset;
  uniform int uCloudSteps;
  uniform float uSnowfall;

  float cloudShadow(vec3 site){
    if(uCloudSteps<=0||uNight>.5)return 0.;
    vec2 xz=site.xz+uSunVector.xz*clamp((${layer.bottom}.-site.y)/uSunVector.y,0.,18000.);
    vec2 uv=xz/${layer.period}.+.5+uWeatherOffset;
    vec2 sunlit=textureLod(uAirField,uv,0.).rg;
    return (1.-mix(sunlit.x,sunlit.y,uDawn))*(1.-uSnowfall);
  }

  // Integrate only over the part of the ray that crosses the cold air
  // below the inversion. This keeps clear mountaintops above a foggy valley.
  float suspendedIce(vec3 p){
    vec2 uv=p.xz/2900.+uMistOffset;
    vec2 eddy=textureLod(uAirField,uv,0.).ba;
    float tendrils=textureLod(uAirField,uv*3.+.36,0.).a;
    float warp=(eddy.x-.5)*191.+(eddy.y-.5)*78.+(tendrils-.5)*36.;
    float top=573.+163.*uDawn+warp;
    float lid=1.-smoothstep(top-78.,top+86.,p.y);
    float floorFade=.52+.48*smoothstep(372.,top-5.,p.y);
    return lid*floorFade*(.565+.52*eddy.x+.19*eddy.y);
  }

  // Output space after the ordinary perspective fog. Integrate in metres.
  vec4 valleyAir(vec3 site,float d){
    if(uCloudSteps<=0||d<75.||cameraPosition.y>3800.)return vec4(0.);
    float cap=810.+166.*uDawn;
    if(min(site.y,cameraPosition.y)>cap)return vec4(0.);
    vec3 dir=(site-cameraPosition)/d;
    float begin=0.,end=d;
    if(cameraPosition.y>cap)begin=(cap-cameraPosition.y)/dir.y;
    else if(site.y>cap)end=(cap-cameraPosition.y)/dir.y;
    float dist=end-begin;
    vec3 mid=cameraPosition+dir*(.5*(end+begin));
    float fog=suspendedIce(mid);
    #ifndef CROWN_RANGE
      if(uCloudSteps>=26&&dist>285.){
        vec3 span=dir*(dist*.387298);
        float around=suspendedIce(mid+span)+suspendedIce(mid-span);
        fog=mix(fog,fog*.444444+around*.277778,smoothstep(285.,810.,dist));
      }
    #endif
    float absorb=dist*(.000245+.000514*uDawn+.000125*uNight)*fog;
    float ramp=smoothstep(75.,490.,d)*(1.-smoothstep(7100.,15500.,d));
    float forward=pow(max(0.,dot(dir,uSunVector)),5.);
    vec3 cold=mix(vec3(.633,.769,.891),vec3(.763,.707,.805),uDawn);
    vec3 warm=mix(vec3(.969,.994,1.),vec3(1.,.825,.713),uDawn);
    vec3 mist=mix(cold,warm,.29+.66*forward);
    mist=mix(mist,vec3(.159,.238,.378),uNight);
    float opacity=(1.-exp(-absorb))*ramp*(1.-smoothstep(1970.,3800.,cameraPosition.y));
    return vec4(mist,opacity*(1.-uSnowfall));
  }
`;

const treated = new WeakSet();

// Structures behind a valley fog bank otherwise remain dark cutouts on top
// of it. Compute one optical path per vertex, including instanced gondolas.
export function immerse(root,light){
  function patch(mat){
    if(!mat||treated.has(mat)||mat.isShaderMaterial||!mat.fog)return;
    if(!mat.isMeshStandardMaterial&&!mat.isMeshBasicMaterial&&!mat.isMeshLambertMaterial)return;
    treated.add(mat);
    const hook=mat.onBeforeCompile;
    const key=mat.customProgramCacheKey()+'|inversion-1';
    mat.customProgramCacheKey=()=>key;
    mat.onBeforeCompile=function(shader,renderer){
      hook.call(this,shader,renderer);
      Object.assign(shader.uniforms,light);
      shader.vertexShader=`
        uniform float uDawn,uNight;
        uniform vec3 uSunVector;
        varying vec4 vDistantAir;
        varying float vSunGap;
        #define CROWN_RANGE
        ${mountainAir}
      `+shader.vertexShader.replace('#include <project_vertex>',`
        #include <project_vertex>
        vec3 worldEye=cameraPosition+mvPosition.xyz*mat3(viewMatrix);
        float farEye=length(mvPosition.xyz);
        vDistantAir=valleyAir(worldEye,farEye);
        vSunGap=cloudShadow(worldEye)*(1.-smoothstep(2100.,4200.,cameraPosition.y));
        // Match the scattering already applied over the mountains.
        float farCover=smoothstep(150.,2100.,farEye);
        vec3 horizon=mix(vec3(.58,.727,.867),vec3(.952,.711,.662),uDawn);
        horizon=mix(horizon,vec3(.117,.202,.337),uNight);
        float alpha=vDistantAir.a;
        float base=(1.-alpha)*farCover*.246*(1.-uSnowfall);
        vDistantAir.rgb=(vDistantAir.rgb*alpha+horizon*base)/max(.001,alpha+base);
        vDistantAir.a=alpha+base;
      `);
      shader.fragmentShader=`
        varying vec4 vDistantAir;
        varying float vSunGap;
      `+shader.fragmentShader.replace('#include <fog_fragment>',`
        #include <fog_fragment>
        gl_FragColor.rgb*=mix(vec3(1.),vec3(.916,.953,.992),vSunGap);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,vDistantAir.rgb,vDistantAir.a);
      `);
    };
  }
  root.traverse(part=>{
    if(!part.isMesh)return;
    if(Array.isArray(part.material))part.material.forEach(patch);
    else patch(part.material);
  });
}
