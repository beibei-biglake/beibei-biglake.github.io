import * as THREE from '../vendor/three.module.min.js';

// The main shadow map is shared across 152 m. A small second projection
// preserves the rapid motion and much narrower silhouette of poles and
// ski tips. Both night lights share one texture and one sampler.
const radius = 1.75;

export function contactUniforms() {
  return {
    uRiderMask: {value:null},
    uRiderView: {value:[new THREE.Matrix4(),new THREE.Matrix4()]},
    uRiderBeam: {value:new THREE.Vector2()},
    uPoleTip: {value:[new THREE.Vector4(),new THREE.Vector4()]},
    uRunner: {value:new THREE.Vector4()},
  };
}

export function createRiderShadow(rider, uniforms, light, lamps) {
  const sun = new THREE.OrthographicCamera(-radius,radius,radius,-radius,.2,30);
  const lamp = new THREE.PerspectiveCamera(36,1,.15,60);
  const mat = new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    vertexShader:`
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }`,
    fragmentShader:`
      void main(){gl_FragColor=vec4(1.,gl_FragCoord.z,0.,1.);}
    `,
  });
  const root = rider.root;
  const beam = uniforms.uRiderBeam.value;
  const focus = new THREE.Vector3(), ray = new THREE.Vector3();
  const clear = new THREE.Color();
  let target;

  function project(renderer,index,camera) {
    camera.up.set(0,1,0);
    if(Math.abs(ray.y)>.97) camera.up.set(0,0,1);
    camera.lookAt(focus);
    camera.updateMatrixWorld(true);
    uniforms.uRiderView.value[index].multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const w=target.height;
    target.viewport.set(index*w,0,w,w);
    renderer.setRenderTarget(target);
    renderer.render(root,camera);
  }

  function draw(renderer,viewer,segments) {
    beam.set(0,0);
    const c=rider.contact;
    if (!root.visible || c.fresh || segments<64) return;
    const strength=1-THREE.MathUtils.smoothstep(viewer.position.distanceTo(root.position),19,39);
    if (strength<=0) return;
    const night=light.uNight.value>.5;
    const size=segments>=128 ? 512:256;
    focus.copy(root.position).addScaledVector(c.normal,.811);
    if (!night) {
      ray.copy(light.uSunVector.value);
      const elevation=THREE.MathUtils.smoothstep(c.normal.dot(ray),.019,.204);
      beam.x=strength*elevation*(1-.78*light.uSnowfall.value)*.237;
    } else {
      for(let i=0;i<2;i++) {
        const source=lamps[i];
        ray.subVectors(source.position,focus).normalize();
        const elevation=THREE.MathUtils.smoothstep(c.normal.dot(ray),.05,.341);
        beam.setComponent(i,Math.min(.598,source.intensity*.026)*strength*elevation);
      }
    }
    if(beam.x+beam.y<.006) {beam.set(0,0);return;}
    if(!target || size!==target.height){
      target?.dispose();
      target=new THREE.WebGLRenderTarget(2*size,size,{
        generateMipmaps:false, minFilter:THREE.LinearFilter,
        magFilter:THREE.LinearFilter, depthBuffer:true,
      });
      target.texture.name='Rider shadow atlas';
      uniforms.uRiderMask.value=target.texture;
    }
    const saved=renderer.getRenderTarget();
    const auto=renderer.autoClear, alpha=renderer.getClearAlpha(), oldMat=root.overrideMaterial;
    renderer.getClearColor(clear);
    try {
      root.overrideMaterial=mat;
      renderer.autoClear=false;
      renderer.setClearColor(0x000000,0);
      renderer.setRenderTarget(target);
      renderer.clear();
      if(night){
        for(let i=0;i<2;i++){
          if (beam.getComponent(i)<.003) {beam.setComponent(i,0);continue;}
          lamp.position.copy(lamps[i].position);
          ray.subVectors(lamp.position,focus);
          const distance=ray.length();
          ray.normalize();
          lamp.near=Math.max(.1,distance-3.6);
          lamp.far=distance+26;
          lamp.fov=2*Math.atan2(radius,distance)*THREE.MathUtils.RAD2DEG;
          lamp.updateProjectionMatrix();
          project(renderer,i,lamp);
        }
      } else {
        sun.position.copy(focus).addScaledVector(ray,4);
        project(renderer,0,sun);
      }
    } finally {
      renderer.setRenderTarget(saved);
      renderer.setClearColor(clear,alpha);
      renderer.autoClear=auto;
      root.overrideMaterial=oldMat;
    }
  }
  return { draw };
}

export const contactShader=`
  uniform highp sampler2D uRiderMask;
  uniform mat4 uRiderView[2];
  uniform vec2 uRiderBeam;
  uniform vec4 uPoleTip[2],uRunner;
  float riderCast(vec3 p,int index) {
    vec4 clip=uRiderView[index]*vec4(p,1.);
    if(clip.w<=.001)return 0.;
    vec3 q=clip.xyz/clip.w;
    if(max(abs(q.x),abs(q.y))>.987 || abs(q.z)>1.)return 0.;
    vec2 uv=(q.xy*.5+.5)*vec2(.5,1.)+vec2(.5*float(index),0.);
    // Five bilinear taps avoid rebuilding the whole atlas mip chain on
    // each light pass. Preserve the sharp pole contact at the base.
    vec2 at=textureLod(uRiderMask,uv,0.).rg;
    float behind=q.z*.5+.5-at.y/max(.00001,at.x);
    float r=clamp(.00146+.022*max(0.,behind),.00146,.0063);
    vec2 e=vec2(.5*r,r);
    vec2 sum=at+textureLod(uRiderMask,uv+e*vec2(.48,1.),0.).rg
               +textureLod(uRiderMask,uv+e*vec2(-1.,.48),0.).rg
               +textureLod(uRiderMask,uv-e*vec2(.48,1.),0.).rg
               +textureLod(uRiderMask,uv-e*vec2(-1.,.48),0.).rg;
    behind=q.z*.5+.5-sum.y/max(.00001,sum.x);
    float cover=sum.x*.2;
    float fade=1.-smoothstep(.863,.984,max(abs(q.x),abs(q.y)));
    return cover*fade*smoothstep(-.003,.003,behind);
  }
`;

export const contactShade=`
  vec2 delta=metres-uBoots.xy;
  if(uBoots.w>0. && dot(delta,delta)<351.){
    float h=uBoots.z;
    float cast0=uRiderBeam.x>0.?riderCast(snowPosition,0)*uRiderBeam.x:0.;
    float cast1=uRiderBeam.y>0.?riderCast(snowPosition,1)*uRiderBeam.y:0.;
    float shade=(1.-(1.-cast0)*(1.-cast1))*(1.-smoothstep(13.,18.,length(delta)));
    if(dot(delta,delta)<32.){
      float across=dot(delta,uDeck.xy)+uRunner.z;
      float along=dot(delta,uRunner.xy);
      float width=uDeck.z+.096*h;
      float offset=mix(abs(across),abs(abs(across)-.154),uDeck.w);
      float lateral=exp(-pow(offset/width,2.)*1.54);
      float narrow=lateral*(1.-smoothstep(.51,.884+.11*h,abs(along)));
      float wide=exp(-dot(delta,delta)/(.54+.58*h));
      float occlusion=(.58*narrow/(1.+4.*h)+.215*wide)*uBoots.w;
      for(int i=0;i<2;i++){
        vec4 tip=uPoleTip[i];
        vec2 diff=metres-tip.xy;
        float shadow=exp(-dot(diff,diff)*325./(1.+8.*tip.z));
        occlusion+=shadow*tip.w*.537;
      }
      shade=1.-(1.-shade)*(1.-min(.843,occlusion));
    }
    vec3 transmission=vec3(1.)-shade*vec3(1.017,.96,.899);
    outgoingLight*=transmission;
    diffuseColor.rgb*=transmission;
  }
`;
