import * as THREE from '../vendor/three.module.min.js';

// The bundled riders use a vertex-coloured skinned mesh without UVs.
// Use bind-space coordinates, so trims stay stitched to a sleeve through a grab.
export function finishGear(rig, night) {
  const mesh = rig?.skinnedMesh;
  if (!mesh || !mesh.geometry.attributes.skinIndex || !mesh.geometry.attributes.color || Array.isArray(mesh.material) || mesh.material.map) return;
  const {skinIndex,position} = mesh.geometry.attributes;
  const parts = new Float32Array(position.count);
  const ids = mesh.skeleton.bones.map(({name}) => {
    if (name==='board_root') return 1;
    if (name==='head') return 2;
    if (name==='pack_sway') return 3;
    if (/^(upper_arm|forearm|elbow_pad)/.test(name)) return 4;
    if (/^(spine|hips|chest|hood_tip|jacket_hem)/.test(name)) return 5;
    return 0;
  });
  for(let i=0;i<parts.length;i++) parts[i]=ids[skinIndex.getX(i)];
  mesh.geometry.setAttribute('gearPart',new THREE.BufferAttribute(parts,1));
  const mat = mesh.material = mesh.material.clone();
  mat.color.setHex(0xffffff);
  mat.roughness = .78;
  mat.customProgramCacheKey = ()=>'beidahu-gear-1';
  mat.onBeforeCompile = shader => {
    shader.uniforms.uNight=night;
    shader.uniforms.uSki={value:rig.isSki ? 1 : 0};
    shader.vertexShader='attribute float gearPart; varying vec4 vGear;\n'+shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGear=vec4(position,gearPart);');
    shader.fragmentShader='uniform float uNight,uSki; varying vec4 vGear;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        vec3 p=vGear.xyz;
        float part=vGear.w;
        float gloss=0.;
        vec3 ice=vec3(.78,.93,.96);
        vec3 navy=vec3(.019,.052,.094);
        vec3 signal=mix(vec3(1.,.42,.053),vec3(.06,.95,.88),uSki);
        float lateral=mix(p.z-.075,p.x-.15,uSki);
        if(part>.5 && part<1.5){
          gloss=.76;
          if(abs(p.z)>.43){
            float stripe=abs(p.z)+lateral*.37;
            diffuseColor.rgb=mix(navy,signal,smoothstep(.58,.59,stripe));
            if(abs(stripe-.55)<.022 || abs(stripe-.75)<.014) diffuseColor.rgb=ice;
          }
        } else if(part>1.5 && part<2.5){
          gloss=.67;
          if(diffuseColor.b>.16 && diffuseColor.r<.08 && diffuseColor.g<.22){
            diffuseColor.rgb=mix(vec3(.008,.053,.125),vec3(.12,.79,.97),smoothstep(1.48,1.59,p.y));
            gloss=1.;
          }
          if(p.y>1.568 && diffuseColor.r>.51){
            float band=abs(p.x-mix(.065,.142,uSki));
            if(band<.028) diffuseColor.rgb=navy;
            else if(band<.042) diffuseColor.rgb=signal;
          }
        } else if(part>2.5 && part<3.5){
          float panel=p.y-.65*abs(lateral);
          if(panel>1.018 && panel<1.046) diffuseColor.rgb=ice;
          if(panel>1.05 && panel<1.096) diffuseColor.rgb=signal;
          diffuseColor.rgb+=vec3(.005,.013,.021);
        } else if(part>3.5 && diffuseColor.r+diffuseColor.b>.33){
          float seam=p.y+abs(lateral)*.25;
          if(part<4.5){
            if(seam>1.312 && seam<1.361) diffuseColor.rgb=ice;
            if(seam>1.303 && seam<=1.312) diffuseColor.rgb=navy;
            if(seam<1.285) diffuseColor.rgb=mix(diffuseColor.rgb,navy,.74);
          }else{
            if(seam<.93) diffuseColor.rgb=navy;
            if(seam>.93 && seam<.951) diffuseColor.rgb=signal;
            if(seam>1.315) diffuseColor.rgb=mix(diffuseColor.rgb,signal,.50);
          }
        }
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.16,gloss);
      `)
      .replace('#include <opaque_fragment>',`
        // Sky wrap and rim on the rider only. No full-screen pass or extra lights.
        float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        float sky=.5+.5*normal.y;
        outgoingLight+=diffuseColor.rgb*mix(.072,.145,uNight);
        outgoingLight+=vec3(.057,.106,.16)*rim*(.28+sky)*mix(.63,1.15,uNight);
        outgoingLight+=vec3(.010,.018,.036)*sky*uNight;
        #include <opaque_fragment>
      `);
  };
}

export function contactShade() {
  const plane = new THREE.PlaneGeometry(1,1);
  plane.rotateX(-Math.PI/2);
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-2,
    uniforms:{opacity:{value:0}},
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float opacity;
      varying vec2 coord;
      void main(){
        float f=1.-smoothstep(.05,1.,dot(coord,coord));
        gl_FragColor=vec4(.045,.105,.19,f*f*opacity);
      }`,
  });
  const mesh = new THREE.Mesh(plane,mat);
  mesh.renderOrder=2;
  return mesh;
}
