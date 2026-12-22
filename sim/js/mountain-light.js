import {mountainAir,airUniforms} from './mountain-air.js';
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

export function createMountainLight(horizonImage,weather) {
  const horizon=horizonImage ? new THREE.Texture(horizonImage):
    new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  horizon.needsUpdate=true;
  const uniforms = {
    uPisteLighting:{value:null},
    uLightFrame:{value:new THREE.Vector4()},
    uHorizon:{value:horizon},
    uWoods:{value:forestTexture()},
    ...airUniforms(weather),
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
      const lit = zone !== 'ring';
      shader.fragmentShader = `
        uniform sampler2D uPisteLighting, uWoods, uHorizon;
        uniform vec4 uLightFrame;
        uniform float uNight, uDawn;
        uniform vec3 uSunVector;
        ${mountainAir}
      ` + shader.fragmentShader;
      // Cover, tree shadows and the aerial perspective use the same world
      // coordinates for the piste mesh, the landscape and the horizon.
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
        vec3 site=${pos};
        float rangeM=length(cameraPosition-site);
        float farM=smoothstep(110.,1670.,rangeM);
        float overview=1.-smoothstep(2100.,4200.,cameraPosition.y);
        float edge=max(abs(site.x),abs(site.z));
        vec3 skyVis=texture2D(uHorizon,vec2(site.x,-site.z)/8192.+.5).rgb;
        float occluded=(1.-mix(skyVis.r,skyVis.g,uDawn))*(1.-uNight);
        occluded*=smoothstep(0.,75.,4096.-edge)*(.42+.58*farM)*overview;
        float enclosed=(1.-skyVis.b)*smoothstep(0.,230.,4096.-edge);
        #ifdef RANGE_PROFILE
          vec3 rangeTexel=texture2D(uRange,vec2(site.x,-site.z)/36360.+.5).rgb;
          float blocking=1.-mix(diffuseColor.r,diffuseColor.g,uDawn);
          occluded=blocking*smoothstep(4096.,4220.,edge)*(1.-uNight)*overview;
        #endif
        if(edge>3670.){
          float farForest=smoothstep(3670.,4130.,edge);
          vec2 q=site.xz;
          float band=texture2D(uWoods,q/63000.).r;
          float grove=texture2D(uWoods,q/17100.).r;
          float canopy=texture2D(uWoods,q/2160.).r;
          float patches=.38*band+.29*grove+.33*canopy;
          #ifdef RANGE_PROFILE
            patches=mix(patches,rangeTexel.b,.56*smoothstep(4096.,4670.,edge));
          #endif
          float rime=smoothstep(846.,1320.,site.y+(patches-.5)*318.);
          vec3 trees=mix(vec3(.063,.087,.093),vec3(.248,.233,.214),smoothstep(.17,.82,patches));
          vec3 distant=mix(trees,vec3(.63,.707,.757),rime*(.55+.37*patches));
          diffuseColor.rgb=mix(diffuseColor.rgb,distant,farForest);
        }
        #include <roughnessmap_fragment>
      `);
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        // Ray visibility is independent of local grade. Tint the shaded
        // slopes toward sky blue while keeping local snow texture readable.
        vec3 shade=mix(vec3(.47,.606,.801),vec3(.456,.558,.824),uDawn);
        outgoingLight*=mix(vec3(1.),shade,occluded*(1.-.72*uSnowfall));
        float driftShade=cloudShadow(site)*overview*(1.-.78*occluded);
        vec3 cloudTint=mix(vec3(.688,.805,.953),vec3(.739,.779,.934),uDawn);
        outgoingLight*=mix(vec3(1.),cloudTint,driftShade*(.68+.32*farM));
        outgoingLight*=1.-enclosed*(.09+.194*farM);
        #include <opaque_fragment>
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `
        #include <fog_fragment>
        // Low valleys fill with cool air. Keep the top of a ridge more
        // legible than its base, even when two ranges overlap on screen.
        float floorMist=1.-smoothstep(480.,1030.,site.y);
        float coverM=(.092+.185*floorMist+.065*uDawn)*farM;
        coverM*=overview*(1.-uSnowfall)*(1.-smoothstep(7100.,14300.,rangeM));
        vec3 air=mix(vec3(.58,.727,.867),vec3(.952,.711,.662),uDawn);
        air=mix(air,vec3(.117,.202,.337),uNight);
        if(uCloudSteps>0)coverM*=1.-.283*floorMist;
        gl_FragColor.rgb=mix(gl_FragColor.rgb,air,coverM);
        vec4 inversion=valleyAir(site,rangeM);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,inversion.rgb,inversion.a);
      `);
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
