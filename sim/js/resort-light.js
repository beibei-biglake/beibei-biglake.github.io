import * as T from '../vendor/three.module.min.js';

// A shared shader uses the grain orientation of each cut piece of wood.
// Material IDs are constant across a primitive, including its end caps.
export function structureMaterial(uniforms,locals=[]) {
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.76});
  const count=locals.length;
  mat.customProgramCacheKey=()=>'beidahu-resort-wood-2:'+count;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    if(count){
      shader.defines.LAMPS=count;
      shader.uniforms.uFixtures={value:locals};
    }
    shader.vertexShader=`
      attribute vec3 stock;
      varying vec3 vStock,vSpace;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vStock=stock;
      vSpace=position;
    `);
    shader.fragmentShader=`
      varying vec3 vStock,vSpace;
      uniform float uNight,uDawn;
      #ifdef LAMPS
        uniform vec4 uFixtures[LAMPS];
      #endif
      uniform sampler2D uWoods;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      float category=floor(.5+vStock.z);
      vec2 uvWood=vStock.xy;
      float knot=0.;
      float warm=mix(.09,1.,uNight)+.21*uDawn;
      float speck=texture2D(uWoods,uvWood*.041).r-.5;
      if(category==1.){
        float bend=texture2D(uWoods,uvWood*vec2(.0031,.016)).r-.5;
        vec2 fibre=uvWood+vec2(0.,bend*.043+.006*sin(uvWood.x*8.));
        float streak=texture2D(uWoods,fibre*vec2(.0044,.44)).r-.5;
        float cut=texture2D(uWoods,fibre*vec2(.0082,.112)).r-.5;
        knot=.46*cut+.62*streak+.19*bend;
        diffuseColor.rgb*=1.+knot+.095*speck;
      }else if(category==2.){
        diffuseColor.rgb*=1.+speck*.085;
      }else if(category==6.){
        diffuseColor.rgb*=1.+speck*.39+(texture2D(uWoods,uvWood*.21).r-.5)*.16;
      }
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      if(category==3.||category==8.)roughnessFactor=.36;
      else if(category==1.)roughnessFactor=.65+knot*.23;
    `).replace('#include <metalnessmap_fragment>',`
      #include <metalnessmap_fragment>
      if(category==3.)metalnessFactor=.39;
      if(category==8.)metalnessFactor=.6;
    `).replace('#include <opaque_fragment>',`
      float trim=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
      if(category==4.){
        // Exposed bulbs still have warm glass when the sun is out.
        outgoingLight=diffuseColor.rgb*(1.68+warm*4.3);
      }else if(category==5.){
        vec2 a=vSpace.xy*vec2(1.83,1.07);
        float spill=.66+.17*sin(a.y)+.16*cos(a.x);
        outgoingLight=diffuseColor.rgb*vec3(1.32,.873,.54)*spill*(.55+1.19*warm)+outgoingLight*.18;
      }else if(category==7.){
        outgoingLight+=diffuseColor.rgb*(.17+warm*.94);
      }else if(category==8.||category==3.){
        outgoingLight+=diffuseColor.rgb*(.19+.6*trim);
      }else if(category==1.){
        outgoingLight+=diffuseColor.rgb*vec3(.20,.125,.09)*(.46+warm*.46);
      }else if(category==6.){
        outgoingLight+=diffuseColor.rgb*vec3(.047,.056,.07);
      }
      #ifdef LAMPS
        float amber=0.;
        for(int i=0;i<LAMPS;i++){
          vec3 v=uFixtures[i].xyz-vSpace;
          float r=uFixtures[i].w;
          float d2=dot(v,v)/r;
          // Do not let downlights shine straight through a snow roof.
          float shade=1.-smoothstep(.25,1.12,-v.y*inversesqrt(r));
          amber+=shade*max(0.,1.-.124*d2)/(.72+d2);
        }
        if(category!=4.&&category!=5.){
          outgoingLight+=vec3(1.,.51,.195)*warm*amber*(diffuseColor.rgb*1.23+vec3(.021,.013,.008));
        }
      #endif
      #include <opaque_fragment>
    `);
  };
  return mat;
}

export function windowMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 point,norm;
      varying vec2 pane;
      void main(){
        vec4 wp=modelMatrix*vec4(position,1.);
        point=wp.xyz;
        norm=normalize(mat3(modelMatrix)*normal);
        pane=uv;
        gl_Position=projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader:`
      varying vec3 point,norm;
      varying vec2 pane;
      uniform float uNight,uDawn;
      uniform vec3 uSunVector;
      uniform sampler2D uWoods;
      void main(){
        vec3 v=normalize(cameraPosition-point);
        vec3 n=normalize(norm);
        vec3 ray=reflect(-v,n);
        float yaw=atan(ray.x,ray.z);
        float peak=.06*sin(yaw*5.)+.048*cos(yaw*9.-.72)+.018*cos(yaw*21.);
        float detail=texture2D(uWoods,ray.xz*.92).r;
        float air=smoothstep(-.017,.014,ray.y-peak-detail*.06);
        float hill=smoothstep(-.09,.02,ray.y-peak);
        float ice=texture2D(uWoods,(pane+point.y*.3)*.84).r;
        vec3 blue=mix(vec3(.135,.30,.49),vec3(.31,.57,.74),1.-ray.y);
        vec3 sky=mix(blue,vec3(.91,.54,.38),uDawn*(1.-smoothstep(-.13,.38,ray.y)));
        vec3 trees=mix(vec3(.23,.33,.45),vec3(.021,.069,.12),hill);
        vec3 reflection=mix(trees,sky,air);
        reflection=mix(reflection,vec3(.017,.042,.104)+.26*reflection,uNight);
        float feather=min(min(pane.x,1.-pane.x),min(pane.y,1.-pane.y));
        float frost=1.-smoothstep(.003,.014+ice*.022,feather);
        float fresnel=pow(1.-clamp(dot(v,n),0.,1.),3.);
        float sun=pow(max(0.,dot(ray,uSunVector)),83.);
        reflection+=vec3(1.,.8,.6)*sun*(1.-uNight)*1.3;
        reflection+=frost*vec3(.29,.33,.37)*(.55-.36*uNight);
        float opacity=mix(.44,.13,uNight)+.41*fresnel+.088*air+.13*frost;
        opacity*=1.-smoothstep(215.,649.,distance(cameraPosition,point));
        gl_FragColor=vec4(reflection,min(.97,opacity));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

export function glowMaterial(uniforms){
  return new T.ShaderMaterial({
    uniforms:{...uniforms,screenHeight:{value:720}},
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false,
    vertexShader:`
      uniform float uNight,uDawn,screenHeight;
      attribute vec3 bulb;
      varying vec2 radiance;
      void main(){
        vec4 cam=modelViewMatrix*vec4(position,1.);
        float d=max(.35,-cam.z);
        gl_Position=projectionMatrix*cam;
        gl_PointSize=clamp(.5*screenHeight*projectionMatrix[1][1]*bulb.x/d,2.,222.);
        radiance=vec2((.091+.33*uDawn+uNight*.95)*bulb.y*(1.-smoothstep(70.,310.,d)),bulb.z);
      }`,
    fragmentShader:`
      varying vec2 radiance;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r2=dot(p,p);
        float glow=.50*exp(-30.*r2)+.26*exp(-6.*r2)+.29*exp(-140.*r2);
        gl_FragColor=vec4(mix(vec3(1.,.53,.16),vec3(.56,.81,1.),radiance.y),radiance.x*glow);
      }`,
  });
}

// Albedo-preserving fill for props near a lit landmark. The amount is set
// per prop and shared across its parts. A clone keeps imported materials
// reusable on moving vehicles and on the original model slot.
export function plazaLight(root,uniforms,power=1){
  root.traverse(obj=>{
    if(!obj.isMesh || !obj.material?.isMeshStandardMaterial)return;
    const mat=obj.material=obj.material.clone();
    mat.customProgramCacheKey=()=>'summit-practicals-v1';
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms,{uWash:{value:power}});
      shader.fragmentShader='uniform float uNight,uDawn,uWash;\n'+shader.fragmentShader
        .replace('#include <opaque_fragment>',`
          vec3 wN=normalize((vec4(normal,0.)*viewMatrix).xyz);
          float side=clamp(.63+.49*wN.y+.09*wN.x,.14,1.);
          vec3 key=mix(vec3(.36,.25,.17),vec3(.189,.23,.317),smoothstep(.3,.9,wN.y));
          outgoingLight+=diffuseColor.rgb*uWash*side*(key*(uNight+.31*uDawn)+vec3(.056,.056,.064));
          #include <opaque_fragment>
        `);
    };
  });
  return root;
}
