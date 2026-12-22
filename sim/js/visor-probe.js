import * as THREE from '../vendor/three.module.min.js';

// A lightweight polar depth profile for the two goggle coatings. R and G
// are the highest bare ridge and canopy, B is the nearer snow bank and A
// indicates how much of the view is enclosed by trees. Encoded as ray.y,
// so the shader doesn't have to undo an angular projection at each pixel.
const size = 384;
const stride = 4 * size;
const bearing = Float32Array.from({ length: 2 * size }, (_, j) => {
  const angle = Math.PI * 2 * (Math.floor(j / 2) + .5) / size;
  return j % 2 ? Math.cos(angle) : Math.sin(angle);
});
const radii = [9, 14, 20, 27, 35, 44, 55, 68, 84, 104, 129, 160, 196, 249,
  309, 384, 482, 597, 742, 909, 1128, 1380, 1690, 2086, 2590, 3200, 3980, 4700];

function inclination(height, radius) {
  return Math.round(127.5 * (1 + height / Math.sqrt(height * height + radius * radius)));
}

export function updateProfile(world, eye, data, offset = 0) {
  const height = world.renderHeight ?? world.getHeight;
  const map = world.splatData;
  const n = world.splatSize;
  const toPixel = (n - 1) / 8192;
  for (let i = 0; i < size; i++) {
    const dx = bearing[i * 2], dz = bearing[i * 2 + 1];
    let ridge = -2, canopy = -2, snow = -2, density = 0;
    for (const d of radii) {
      const x = eye.x + dx * d;
      const z = eye.z + dz * d;
      if (Math.abs(x) > 4095 || Math.abs(z) > 4095) break;
      const rise = height(x, z) - eye.y;
      const slope = rise / d;
      if (d <= 27) snow = Math.max(snow, slope);
      ridge = Math.max(ridge, slope);
      if (map && d < 320) {
        const p = 4 * (Math.round((x + 4096) * toPixel) + n * Math.round((z + 4096) * toPixel));
        if (map[p + 1] > 52 && map[p] < 134) {
          const crown = (rise + 6 + map[p + 1] * .029) / d;
          if (crown > canopy) {
            canopy = crown;
            density = Math.min(1, map[p + 1] / 113) * (1 - d / 413);
          }
        }
      }
    }
    const j = offset + 4 * i;
    data[j] = inclination(Math.max(-.19, ridge), 1);
    data[j + 1] = inclination(Math.max(ridge, canopy), 1);
    data[j + 2] = inclination(snow, 1);
    data[j + 3] = Math.round(255 * density);
  }
}

export function createVisorProbe() {
  const data = new Uint8Array(2 * stride);
  const texture = new THREE.DataTexture(data, size, 2, THREE.RGBAFormat);
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const eye = new THREE.Vector3(), previous = new THREE.Vector3();
  const mix = { value: 1 };
  let initialized = false;
  return {
    uniforms: { uVisor: { value: texture }, uVisorMix: mix },
    update(world, position, dt) {
      if (!world?.getHeight) return;
      eye.copy(position);
      eye.y += 1.53;
      mix.value = Math.min(1, mix.value + dt * 7.5);
      const distance = eye.distanceToSquared(previous);
      // Blend between two ridge profiles during a run. When teleporting
      // to the next trail the new reflection should be visible at once.
      const reset = !initialized || distance > 1600;
      if (!reset && (distance < 25 || mix.value < 1)) return;
      if (!reset) data.copyWithin(0, stride);
      updateProfile(world, eye, data, stride);
      if (reset) data.copyWithin(0, stride);
      previous.copy(eye);
      initialized = texture.needsUpdate = true;
      mix.value = reset ? 1 : 0;
    },
  };
}

// Same horizon and cloud colours in goggles, bodywork and panoramic glass.
export const terrainReflection=`
  vec3 terrainReflection(vec3 ray, float pool, float width, out vec4 horizon){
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

    horizon=vec4(elevation.r,hot,terrain,cloud);
    return reflected;
  }
`;
