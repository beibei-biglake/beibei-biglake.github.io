import {loadWeather,weatherUniforms,cloudColour,layer} from './weather-volume.js';
import * as THREE from '../vendor/three.module.min.js';

// Colours are specified in sRGB, converted to linear values by THREE.Color.
// horizon, low sky, mid sky, zenith, shaded cloud, lit cloud, sun glow
const palette = {
  day:     [0xe2effb, 0x99caf1, 0x3986cc, 0x0c498e, 0x9db5d5, 0xfffdf8, 0xffe7c9],
  morning: [0xffd6a5, 0xf1aaa1, 0x8478ac, 0x233566, 0x8d7194, 0xffefd5, 0xffaa60],
  night:   [0x415170, 0x182f56, 0x0b1c3d, 0x020618, 0x121c38, 0x475c88, 0x80b6fe],
};

export function createWinterSky() {
  const atlas = new THREE.TextureLoader().load(new URL('../models/winter-sky.webp',import.meta.url).href);
  atlas.wrapS = THREE.RepeatWrapping;
  // R is optical density, G is premultiplied light, B is high ice cloud.
  // One uncoloured sweep is shared between the three lighting presets.
  const colours = palette.day.map(hex => new THREE.Color(hex));
  const uniforms = {
    sky: {value:colours},
    sun: {value:new THREE.Vector3()},
    atlas: {value:atlas},
    drift: {value:0},
    uSlab:{value:null}, uCloudNoise:{value:null},
    uPathLight:{value:null}, uCirrus:{value:null},
    uWeatherOffset:{value:new THREE.Vector2()},
    uIceOffset:{value:new THREE.Vector2()},
    uCloudEddy:{value:new THREE.Vector2()},
    uMistOffset:{value:new THREE.Vector2()},
    uAirField:{value:null},
    uCloudSteps:{value:0},
    uSnowfall:{value:0}, uStormColor:{value:new THREE.Color()},
    uStormHaze:{value:new THREE.Vector4(0,0,0,0)},
    dawn: {value:0},
    night: {value:0},
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    side:THREE.BackSide, depthWrite:false, toneMapped:false,
    vertexShader:`
      varying vec2 vUv;
      varying vec3 vRay;
      void main() {
        vUv = uv;
        vRay = position;
        // The sky is at infinity. Crossing the mountain cannot move the sun.
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix)*position, 1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader:`
      varying vec2 vUv;
      varying vec3 vRay;
      uniform sampler2D atlas;
      ${weatherUniforms}
      uniform vec3 sky[7], sun;
      uniform float drift, dawn, night, uSnowfall;
      uniform vec3 uStormColor;
      void main() {
        vec3 dir = normalize(vRay);
        float y = max(0.,dir.y);
        float mu = dot(dir,sun);
        float forward = max(0.,mu);
        float side = pow(forward,4.);
        float hot = max(0.,1.-mu);
        vec3 color=mix(sky[0],sky[1],smoothstep(-.025,.18,y));
        color=mix(color,sky[2],smoothstep(.07,.50,y));
        color=mix(color,sky[3],smoothstep(.36,1.,y));
        color=mix(color,sky[6],(.17+.22*dawn)*side);
        color+=sky[6]*((.18+.30*dawn)*exp(-hot*19.));
        float coverage=0.;
        ${cloudColour}
        if(uCloudSteps<=0){
          float altitude = (vUv.y-.5)*4.;
          vec3 weather = texture2D(atlas,vec2(vUv.x+drift,altitude)).rgb;
          float high = texture2D(atlas,vec2(vUv.x+.12+drift*2.,altitude*.8)).b;
          float fade = smoothstep(.036,.147,altitude)*(1.-smoothstep(.72,1.,altitude));
          float density = smoothstep(.022,.96,weather.r);
          coverage = density*fade*(.75+.13*dawn-.52*night);
          float light = smoothstep(.14,.91,weather.g/max(.08,weather.r));
          float edge = smoothstep(.05,.45,density)*(1.-smoothstep(.46,.99,density));
          high *= smoothstep(.053,.18,altitude)*(1.-smoothstep(.80,1.20,altitude));
          color = mix(color,sky[5],high*(.17+.11*dawn-.105*night));
          vec3 cloud = mix(sky[4],sky[5],light);
          cloud += sky[6]*(.23*side+.10*dawn)*edge;
          color = mix(color,cloud,coverage);
        }
        // A short bloom and a small disc, attenuated behind dense cloud.
        float radius = mix(.011,.018,night);
        float disc = 1.-smoothstep(radius*.83,radius*1.18,sqrt(2.*hot));
        float through=max(.04,1.-coverage*(.82+.59*night));
        color += sky[6]*((.45-.31*night)*exp(-hot*135.) + (.68-.41*night)*exp(-hot*1070.))*through;
        vec3 surface=vec3(1.,.993,.934);
        if(disc>.001 && night>.5){
          // Project onto a sphere for the lit limb, dark maria and highlands.
          vec3 right=normalize(cross(sun,vec3(0.,1.,0.)));
          vec2 uv=vec2(dot(dir,right),dot(dir,cross(right,sun)))/radius;
          vec3 moon=vec3(uv,sqrt(max(0.,1.-dot(uv,uv))));
          float lit=max(0.,dot(moon,normalize(vec3(.426,.255,1.))));
          float relief=.75;
          if(uCloudSteps>0){
            float sea=textureLod(uCloudNoise,.42+moon*.172,0.).r;
            float dust=textureLod(uCloudNoise,moon*.46,0.).r;
            relief=.77+.18*smoothstep(.29,.63,sea)+.18*dust;
          }
          surface=vec3(.887,.954,1.)*relief*(.457+.59*sqrt(lit));
        }
        color=mix(color,surface,disc*through);
        // A much lower, wind-driven layer obscures the sun. Matching its
        // bottom to the extinction colour keeps the horizon continuous.
        if(uSnowfall>.001){
          float uneven=coverage-.34;
          if(uCloudSteps>0){
            vec2 base=dir.xz/(.23+y)*.155+(cameraPosition.xz/${layer.period}.+uWeatherOffset)*2.8;
            float cell=textureLod(uCloudNoise,vec3(base,.32),0.).r;
            float small=textureLod(uCloudNoise,vec3(base*3.6+uWeatherOffset,.56+cell*.18),0.).r;
            uneven=(cell-.5)*.91+(small-.5)*.38;
          }
          float lift=smoothstep(.0,.49,y);
          vec3 ice=uStormColor*(1.+lift*(uneven*.92-.372));
          float glow=exp(-hot*9.6)*(.44+.2*uneven);
          ice=mix(ice,sky[5],glow*(.81-.39*night)*smoothstep(-.05,.16,y));
          color=mix(color,ice,pow(uSnowfall,.95)*.989);
        }
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
        // Keep the shallow night gradients clean at 8-bit output.
        float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        gl_FragColor.rgb += (dither-.5)/255.;
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1,96,48),material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  let detail=0,volume,ready;
  function install(field){
    volume=field;
    uniforms.uAirField.value=field.projection;
    uniforms.uSlab.value=field.slab;
    uniforms.uCloudNoise.value=field.detail;
    uniforms.uPathLight.value=field.air;
    uniforms.uCirrus.value=field.veil;
    uniforms.uCloudSteps.value=detail;
    return field;
  }
  return {
    mesh,uniforms,
    get ready(){return ready},
    quality(segments){
      detail=segments>=128?40:segments>=64?26:segments>=48?17:0;
      if(detail&&!ready)ready=loadWeather().then(install).catch(()=>null);
      uniforms.uCloudSteps.value=volume ? detail : 0;
    },
    apply(preset) {
      palette[preset.id].forEach((hex,i)=>colours[i].setHex(hex));
      uniforms.sun.value.copy(preset.sunDir);
      uniforms.dawn.value = preset.id==='morning' ? 1 : 0;
      uniforms.night.value = preset.nightFactor;
    },
    update(dt) {
      uniforms.drift.value = (uniforms.drift.value+dt*.000105)%1;
      // Different altitude bands shear in the wind. Wrap each independent
      // UV field on its own period to avoid any visible jump during long runs.
      function advect(offset,vx,vz,span){
        offset.x=(offset.x-dt*vx/span)%1;
        offset.y=(offset.y-dt*vz/span)%1;
      }
      advect(uniforms.uWeatherOffset.value,9.36,3.67,layer.period);
      advect(uniforms.uCloudEddy.value,1.18,-.976,layer.period/10);
      advect(uniforms.uIceOffset.value,11.56,3.18,38100);
      advect(uniforms.uMistOffset.value,2.38,.74,2900);
    },
  };
}
