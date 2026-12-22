import * as THREE from '../vendor/three.module.min.js';

// A single red channel over the lit part of the resort. Splat on the XZ
// plane and look it up on the actual surface. Independent of terrain LOD.
export function bakeFloodlights(poles, spacing = 2) {
  const bounds = new THREE.Box2();
  const spot = new THREE.Vector2();
  for (const p of poles) {
    bounds.expandByPoint(spot.set(p.poolX,p.poolZ));
  }
  if (!poles.length) bounds.expandByPoint(spot.set(0,0));
  bounds.expandByScalar(68);
  const w = Math.ceil((bounds.max.x-bounds.min.x)/spacing);
  const h = Math.ceil((bounds.max.y-bounds.min.y)/spacing);
  const data = new Uint8Array(w*h);
  const {x:x0,y:z0} = bounds.min;
  for (const p of poles) {
    const x = (p.poolX-x0)/spacing-.5, z = (p.poolZ-z0)/spacing-.5;
    const radius = Math.min(60,p.poolRadius*1.68)/spacing;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    for (let j=Math.ceil(z-radius); j<=z+radius; j++) {
      for (let i=Math.ceil(x-radius); i<=x+radius; i++) {
        const u = ((i-x)*c-(j-z)*s)/radius;
        const v = ((i-x)*s+(j-z)*c)/(radius*.82);
        const r2 = u*u+v*v;
        if (r2>=1) continue;
        const power = (1-r2)**2 * (.57+.43*Math.exp(-6*r2));
        const k = j*w+i;
        data[k] = Math.round(data[k]+(255-data[k])*power);
      }
    }
  }
  const tex = new THREE.DataTexture(data,w,h,THREE.RedFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return {
    tex,
    uv: new THREE.Vector4(x0,z0,1/(spacing*w),1/(spacing*h)),
    sample(x,z) {
      const u = (x-x0)/spacing-.5, v = (z-z0)/spacing-.5;
      const i = Math.floor(u), j = Math.floor(v), k = j*w+i;
      if(i<0 || j<0 || i+1>=w || j+1>=h) return 0;
      const mix = THREE.MathUtils.lerp;
      return mix(mix(data[k],data[k+1],u-i),mix(data[k+w],data[k+w+1],u-i),v-j)/255;
    },
  };
}

// Small repeating noise map. World-space sampling keeps forest detail still
// when the chase camera banks, and texture mips filter the distant foothills.
function forestTexture() {
  const side = 256, bytes = new Uint8Array(side*side);
  let seed = 1702;
  for (let i=0; i<bytes.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    bytes[i] = seed>>>24;
  }
  const tex = new THREE.DataTexture(bytes,side,side,THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}

export function createMountainLight() {
  const uniforms = {
    uPisteLighting:{value:null},
    uLightFrame:{value:new THREE.Vector4()},
    uWoods:{value:forestTexture()},
    uNight:{value:0}, uDawn:{value:0},
    uSunVector:{value:new THREE.Vector3(.86,.3,-.38).normalize()},
  };
  return {
    uniforms,
    setMode(preset) {
      uniforms.uNight.value = preset.nightFactor;
      uniforms.uDawn.value = preset.id==='morning' ? 1 : 0;
      uniforms.uSunVector.value.copy(preset.sunDir);
    },
    setLights(map) {
      uniforms.uPisteLighting.value = map.tex;
      uniforms.uLightFrame.value.copy(map.uv);
    },
    patch(shader,pos,zone) {
      Object.assign(shader.uniforms,uniforms);
      const terrain = zone !== 'piste', lit = zone !== 'ring';
      shader.fragmentShader = `
        uniform sampler2D uPisteLighting, uWoods;
        uniform vec4 uLightFrame;
        uniform float uNight, uDawn;
        uniform vec3 uSunVector;
      ` + shader.fragmentShader;
      if (terrain) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
          float rangeM = length(cameraPosition-${pos});
          float farM = smoothstep(350.,2700.,rangeM);
          // Avoid tinting the overhead map or painting over its marked trails.
          farM *= 1.-smoothstep(1800.,3700.,cameraPosition.y);
          if (farM>.001) {
            vec2 q = ${pos}.xz;
            float bands = texture2D(uWoods,q/78000.).r;
            float groves = texture2D(uWoods,q/12600.).r;
            float canopy = texture2D(uWoods,q/2450.).r;
            float woods = .43*bands+.32*groves+.25*canopy;
            float ice = smoothstep(870.,1270.,${pos}.y+(woods-.5)*330.);
            vec3 forest = mix(vec3(.145,.225,.33),vec3(.55,.64,.75),smoothstep(.22,.77,woods));
            vec3 frost = mix(forest,vec3(.91,.955,1.),ice*.84);
            diffuseColor.rgb *= mix(vec3(1.),frost,farM);
          }
          #include <roughnessmap_fragment>
        `);
        shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
          #include <fog_fragment>
          // A valley inversion fades out on the ridgeline. Use output-space
          // colours like the Three.js fog chunk immediately above.
          float low = 1.-smoothstep(490.,990.,${pos}.y);
          float mist = (.105+.19*low+.085*uDawn)*farM*(1.-smoothstep(9000.,15000.,rangeM));
          vec3 air = mix(vec3(.68,.814,.935),vec3(1.,.79,.72),uDawn);
          air = mix(air,vec3(.19,.30,.49),uNight);
          gl_FragColor.rgb = mix(gl_FragColor.rgb,air,mist);
        `);
      }
      if (lit) {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          if (uNight>.5) {
            vec2 lightUv = (${pos}.xz-uLightFrame.xy)*uLightFrame.zw;
            float pool = texture2D(uPisteLighting,lightUv).r;
            outgoingLight += diffuseColor.rgb*vec3(.27,.203,.139)*pool;
          }
          #include <opaque_fragment>
        `);
      }
    },
  };
}

// Snap the shadow camera *perpendicular* to the light. Rounding world X/Z
// alone lets every shadow slide a fraction of a texel as altitude changes.
const right=new THREE.Vector3(),up=new THREE.Vector3();
export function snapShadowTarget(dst,x,y,z,dir,texel){
  right.set(dir.z,0,-dir.x);
  if(right.lengthSq()<1e-8)right.set(1,0,0);
  right.normalize();
  up.crossVectors(dir,right).normalize();
  dst.set(x,y,z);
  const u=right.dot(dst),v=up.dot(dst);
  return dst.addScaledVector(right,Math.round(u/texel)*texel-u)
    .addScaledVector(up,Math.round(v/texel)*texel-v);
}
