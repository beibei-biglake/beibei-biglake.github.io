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
      uniform vec3 sky[7], sun;
      uniform float drift, dawn, night;
      void main() {
        vec3 dir = normalize(vRay);
        float y = max(0.,dir.y);
        float mu = dot(dir,sun);
        float forward = max(0.,mu);
        float side = pow(forward,4.);
        float hot = max(0.,1.-mu);
        float altitude = (vUv.y-.5)*4.;
        // Project the two wind layers onto the spherical horizon.
        vec3 weather = texture2D(atlas,vec2(vUv.x+drift,altitude)).rgb;
        float high = texture2D(atlas,vec2(vUv.x+.12+drift*2.,altitude*.8)).b;
        float fade = smoothstep(.036,.147,altitude)*(1.-smoothstep(.72,1.,altitude));
        float density = smoothstep(.022,.96,weather.r);
        float coverage = density*fade*(.75+.13*dawn-.52*night);
        float light = smoothstep(.14,.91,weather.g/max(.08,weather.r));
        float edge = smoothstep(.05,.45,density)*(1.-smoothstep(.46,.99,density));
        vec3 color = mix(sky[0],sky[1],smoothstep(-.025,.18,y));
        color = mix(color,sky[2],smoothstep(.07,.50,y));
        color = mix(color,sky[3],smoothstep(.36,1.,y));
        color = mix(color,sky[6],(.17+.22*dawn)*side);
        color += sky[6]*(.18+.30*dawn)*exp(-hot*19.);
        high *= smoothstep(.053,.18,altitude)*(1.-smoothstep(.80,1.20,altitude));
        color = mix(color,sky[5],high*(.17+.11*dawn-.105*night));
        vec3 cloud = mix(sky[4],sky[5],light);
        cloud += sky[6]*(.23*side+.10*dawn)*edge;
        color = mix(color,cloud,coverage);
        // A short bloom and a small disc, attenuated behind dense cloud.
        float radius = mix(.011,.018,night);
        float disc = 1.-smoothstep(radius*.83,radius*1.18,sqrt(2.*hot));
        float through = 1.-coverage*.85;
        color += sky[6]*(.41*exp(-hot*210.) + .72*exp(-hot*1700.))*through;
        color = mix(color,mix(vec3(1.,.99,.92),vec3(.91,.966,1.),night),disc*through);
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
  return {
    mesh,
    apply(preset) {
      palette[preset.id].forEach((hex,i)=>colours[i].setHex(hex));
      uniforms.sun.value.copy(preset.sunDir);
      uniforms.dawn.value = preset.id==='morning' ? 1 : 0;
      uniforms.night.value = preset.nightFactor;
    },
    update(dt) {
      uniforms.drift.value = (uniforms.drift.value+dt*.000105)%1;
    },
  };
}
