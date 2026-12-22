import * as THREE from '../vendor/three.module.min.js';
import { createVisorProbe } from './visor-probe.js';

// The sewing pattern, exposure and material IDs travel in the GLB. Decode
// the IDs at the vertices: interpolating the integer itself across a taped
// seam could produce a line of shiny metal or mirror pixels.
const varyings = `
  varying vec4 vCloth, vGear;
  varying vec3 vFinish;
`;
const place = `
  #include <begin_vertex>
  float key = floor(_kit.x * 255. + .5);
  float hardShell = float(key == 4.);
  float metal = float(key == 7.);
  float tape = float(key == 8.);
  float glass = float(key == 5.);
  float rubber = float(key == 6. || key == 13.);
  float fabric = float(key < 4. || key == 9. || key > 9. && key < 13.);
  float rough = key == 2. ? .658 : key == 3. ? .712 : .817;
  rough = mix(rough, .306, hardShell);
  rough = mix(rough, .248, metal);
  rough = mix(rough, .38, tape);
  rough = mix(rough, .48, rubber);
  vGear = vec4(rough, fabric, tape, hardShell);
  vCloth = vec4(position, _kit.y);
  vFinish = vec3(glass, metal, float(key == 3. || key == 9.));
`;
const fragment = `
  uniform vec3 uSunVector, uKitSite;
  uniform float uNight, uDawn, uSnowfall, uVisorMix, uLensBlue;
  uniform vec4 uLightFrame;
  uniform sampler2D uPisteLighting, uVisor, uAtlas;
  uniform vec3 uSky[7];
  uniform float uDrift;

  float threadLine(float x) {
    float w = fwidth(x);
    return cos(6.2831853*x)*(1. - smoothstep(.21, .64, w));
  }

  float dyeGrain(vec3 p) {
    vec3 v = fract(p*vec3(.11395,.10133,.09753));
    v += dot(v,v.zxy+18.31);
    return fract((v.x+v.y)*v.z);
  }

  vec3 lensLight(vec3 ray, float facing, float pool, float width) {
    float yaw = atan(ray.x,ray.z)*.15915494;
    vec4 site = mix(textureLod(uVisor,vec2(yaw,.25),0.),
                    textureLod(uVisor,vec2(yaw,.75),0.),uVisorMix);
    vec3 elevation = site.rgb*2.-1.;
    float y = max(0.,ray.y);
    float forward = max(0.,dot(ray,uSunVector));
    float hot = 1. - forward;
    vec3 sky = mix(uSky[0], uSky[1], smoothstep(.0,.163,y));
    sky = mix(sky, uSky[2], smoothstep(.06,.48,y));
    sky = mix(sky, uSky[3], smoothstep(.39,1.,y));
    float alt = asin(clamp(y,0.,1.))*1.27324;
    vec2 uv = vec2(yaw+.25+uDrift,alt);
    vec3 atlas = textureLod(uAtlas,uv,clamp(log2(160.*width),0.,5.)).rgb;
    float cloud = smoothstep(.07,.92,atlas.r)*smoothstep(.019,.154,alt);
    sky = mix(sky,mix(uSky[4],uSky[5],atlas.g/max(.12,atlas.r)),cloud*.78);
    sky = mix(sky,uSky[4],uSnowfall*.72);
    sky += uSky[6] * (1.-.63*cloud)*(.54*exp(-hot*40.)+1.15*exp(-hot*489.));

    float edge = max(.0033,width*.55);
    float terrain = smoothstep(-edge,edge,elevation.r-ray.y);
    float farSnow = smoothstep(-edge,edge,elevation.b-ray.y);
    float trees = min(.065,abs(elevation.g-elevation.r))*(.6+.4*sin(yaw*1639.));
    float treeLine = elevation.g - trees*(1.-smoothstep(.025,.108,width));
    float cover = smoothstep(-edge,edge,treeLine-ray.y)*site.a;
    vec3 flank = mix(vec3(.144,.216,.319),vec3(.036,.057,.097),uNight);
    vec3 slope = mix(vec3(.899,.931,1.),vec3(.124,.187,.297),uNight);
    slope += uNight*pool*vec3(.762,.61,.478);
    slope *= .641+.359*smoothstep(-.5,-.024,ray.y);
    vec3 snow = mix(vec3(.286,.332,.413),slope, .39+.61*smoothstep(.09,.699,elevation.b-ray.y));
    vec3 reflected = mix(sky,flank,terrain);
    reflected = mix(reflected,flank*.46,cover);
    reflected = mix(reflected,snow,farSnow);

    // Warm and cool interference coatings, seen through curved polycarbonate.
    float t = clamp(1.-facing,0.,1.);
    float band = smoothstep(.038,.41,t);
    vec3 amber = mix(vec3(1.44,.515,.074),vec3(.91,.067,.164),band);
    vec3 blue = mix(vec3(.072,1.24,1.45),vec3(.078,.135,1.1),band);
    vec3 tint = mix(amber,blue,uLensBlue);
    vec3 coated = (reflected*.76+.022)*tint;
    coated += vec3(.022,.026,.061) * (.86+.76*t);
    coated += mix(vec3(.799,.275,.114),vec3(.18,.35,.682),uLensBlue)
              *(.23+.25*uNight)*exp(-abs(ray.y-elevation.r)*13.);
    coated = mix(coated,reflected,min(.92,.036+.96*t*t*t));
    float glint = (1.-smoothstep(.00015,.0015+width*.031,hot))*(1.-terrain);
    return coated + uSky[6]*glint*(1.-.55*cloud)*(1.-.81*uSnowfall)*3.;
  }
`;

const cloth = `
  #include <color_fragment>
  vec3 fibre = vCloth.xyz;
  float knit = vFinish.z;
  float weaveScale = mix(645.,374.,knit);
  float warp = dot(fibre,vec3(.684,.071,.683));
  float weft = dot(fibre,vec3(.131,.971,-.073));
  float rib = threadLine(warp*weaveScale) + threadLine(weft*weaveScale);
  float grid = threadLine(warp*131.) + threadLine(weft*131.);
  float dither = dyeGrain(floor(fibre*382.))-.5;
  float footprint = length(fwidth(fibre));
  float printGrain = dither*(1.-smoothstep(.001,.004,footprint));
  float finish = vGear.y*(.056*rib+.027*grid+.124*printGrain);
  diffuseColor.rgb *= 1.+finish;
  // Light from the snow returns into the blue-black outer layers.
  float dark = 1. - smoothstep(.033,.25,max3(diffuseColor.rgb));
  diffuseColor.rgb += (.004+.012*vGear.y)*dark*vec3(.68,.82,1.);
`;

const reflected = `
  float opening = smoothstep(.081,.976,vCloth.w);
  float ao = mix(.32,1.,opening);
  vec3 view = normalize(vViewPosition);
  vec3 n = normalize((vec4(normal,0.)*viewMatrix).xyz);
  vec3 ray = (vec4(reflect(-view,normal),0.)*viewMatrix).xyz;
  float nv = saturate(dot(view,normal));
  float rim = (1.-nv)*(1.-nv);
  float beam = saturate(dot(n,uSunVector));
  float pool = 0.;
  if(uNight>.002){
    vec2 lampUv = (uKitSite.xz-uLightFrame.xy)*uLightFrame.zw;
    pool = textureLod(uPisteLighting,lampUv,0.).r;
  }
  vec3 tint = diffuseColor.rgb;
  vec3 bounce = tint*vec3(.272,.297,.376)*(.67-.327*n.y);
  vec3 strobe = vec3(1.,.814,.578)*uNight*(.181+.812*pool)*(.66+.34*n.y);
  outgoingLight += bounce*(1.-.466*uNight)+tint*strobe;
  outgoingLight += tint*(.045+.113*uSnowfall);
  // Sheen on the nylon fibres, glossier laminated helmet, brushed buckles
  // and strong retroreflection from the pale tape.
  vec3 sky = mix(vec3(.388,.543,.843),vec3(.975,.766,.602),uDawn);
  vec3 key = mix(sky,vec3(.18,.316,.524)+strobe,uNight);
  outgoingLight += (tint*.23+.157*key)*vGear.y*rim*(.61+.39*beam);
  outgoingLight += key*vGear.w*(.017+.35*rim)*(.72+.28*ray.y);
  outgoingLight += tint*(.136+.45*uNight+.27*pool)*vGear.z;
  outgoingLight += vFinish.y*(.056+.25*rim+.12*abs(ray.y))*key;
  // A very light dusting settles into the shoulder fabric during snowfall.
  float catchSnow = smoothstep(.44,.95,n.y)*vGear.y*uSnowfall;
  float flecks = smoothstep(.32,.5,dither)*(1.-smoothstep(.002,.006,footprint));
  outgoingLight += key*catchSnow*(.071+.259*flecks);
  outgoingLight *= ao;

  float width = clamp(length(fwidth(ray)),.0001,.247);
  if(vFinish.x>.5) outgoingLight = lensLight(ray,nv,pool,width);
  #include <opaque_fragment>
`;

export function createKitLight(light, sky) {
  if (!light || !sky) return null;
  const probe = createVisorProbe();
  const site = new THREE.Vector3();
  return {
    uniforms: {
      ...probe.uniforms,
      uKitSite: { value: site },
      uSky: sky.sky, uAtlas: sky.atlas, uDrift: sky.drift,
      uSnowfall: light.uSnowfall,
      uNight: light.uNight, uDawn: light.uDawn, uSunVector: light.uSunVector,
      uLightFrame: light.uLightFrame, uPisteLighting: light.uPisteLighting,
    },
    update(world, position, dt) {
      site.copy(position);
      probe.update(world, position, dt);
    },
  };
}

export function finishKit(rig, light, wardrobe=null) {
  const mesh = rig.skinnedMesh;
  if (!light || !mesh.geometry.attributes._kit) return;
  const material = mesh.material = mesh.material.clone();
  material.color.setHex(0xffffff);
  material.roughness = .74;
  material.metalness = 0;
  material.vertexColors = true;
  material.customProgramCacheKey = () => wardrobe ? 'alpine-wardrobe-1' : 'alpine-material-1';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, light.uniforms, { uLensBlue: { value: Number(rig.isSki) } });
    shader.vertexShader = 'attribute vec4 _kit;\n' + varyings + shader.vertexShader
      .replace('#include <begin_vertex>', place);
    shader.fragmentShader = varyings + fragment + shader.fragmentShader
      .replace('#include <color_fragment>', cloth)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(vGear.x + finish*.65, .202, .93);`)
      .replace('#include <metalnessmap_fragment>', `
        #include <metalnessmap_fragment>
        metalnessFactor = vFinish.y*.58;`)
      .replace('#include <opaque_fragment>', reflected);
    wardrobe?.paint(shader);
  };
}
