import * as T from '../vendor/three.module.min.js';
import { terrainReflection } from './visor-probe.js';

// Paint, upholstery, satin aluminium, rubber seals and light fittings
// all share a program. Only the enamel body takes a clear-coat highlight.
export function carriageFinish(light){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.374,side:T.DoubleSide});
  mat.customProgramCacheKey=()=>'gondola-aluminium';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,light);
    const vars='varying vec3 cab,finishData;\n';
    shader.vertexShader=vars+'attribute vec3 stock;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      cab=position;
      finishData=stock;
    `);
    shader.fragmentShader=vars+`
      uniform float uNight,uDawn,uSnowfall;
      uniform vec3 uSunVector;
      uniform sampler2D uWoods;
    `+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        int kind=int(floor(finishData.z+.5));
        bool alloy=kind==3;
        bool enamel=kind==0 && diffuseColor.r>.24 && diffuseColor.g<.049;
        bool leather=kind==5;
        vec2 surface=finishData.xy;
        float grain=texture2D(uWoods,surface*vec2(.21,1.83)).r-.5;
        roughnessFactor=alloy ? .366+.16*grain : enamel ? .256 : leather ? .824 : .579;
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=alloy ? .322 : enamel ? .171 : .038;
      `)
      .replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        vec3 n=normal*mat3(viewMatrix);
        vec3 ray=reflect(-view,normal)*mat3(viewMatrix);
        float rim=pow(1.-saturate(dot(normal,view)),2.);
        float sheen=smoothstep(.01,.17,ray.y);
        float v=abs(ray.y-.23);
        vec3 sky=mix(vec3(.313,.641,1.),vec3(1.,.637,.424),uDawn);
        vec3 skyLight=mix(sky,vec3(.143,.233,.384),uNight);
        vec3 snow=mix(vec3(.783,.91,1.),vec3(.173,.177,.253),uNight);
        vec3 horizon=mix(snow*(.43+.42*abs(ray.y)),skyLight*1.3,sheen);
        vec3 env=horizon*(.42+.58*rim)+skyLight*.326*exp(-15.*v);
        float sun=pow(max(0.,dot(ray,uSunVector)),124.)*(1.-uNight);
        vec3 base=diffuseColor.rgb;
        vec3 warm=vec3(1.,.68,.411);
        outgoingLight+=base*(.273+.125*uNight);
        if(enamel){
          float edge=.792+.208*smoothstep(.0,.44,cab.y);
          outgoingLight*=edge;
          outgoingLight+=base*(.223+.34*n.y+.29*uNight)+env*(.074+.408*rim);
          outgoingLight+=vec3(1.7,1.26,.99)*sun;
        }else if(alloy){
          outgoingLight+=env*(.18+.47*rim+.12*grain);
          outgoingLight+=sun*vec3(1.1,.92,.76);
        }else if(leather){
          // In the distance the dark blue window band is opaque.
          if(base.b>base.r*3. && cab.y>.66 && cab.y<1.95){
            outgoingLight=vec3(.011,.04,.083)+horizon*(.141+.365*rim);
            outgoingLight+=warm*uNight*(.24+.183*cab.y);
          }else{
            outgoingLight=(outgoingLight*.67+base*.194)*(.741+.396*smoothstep(.22,1.,cab.y));
            outgoingLight+=base*warm*(.364+uNight*1.63);
          }
        }else if(kind==4){
          outgoingLight+=base*(1.39+1.36*uNight);
        }else if(kind==7){
          outgoingLight+=base*(.37+.74*uNight);
        }else{
          outgoingLight+=rim*skyLight*.101;
        }
        #include <opaque_fragment>
      `);
  };
  return mat;
}

export function panoramicGlass(light,probe){
  const mat=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{...light,...probe?.uniforms},
    vertexShader:`
      varying vec3 outside,worldSite,cab;
      void main(){
        vec4 p=vec4(position,1.);
        vec3 n=normal;
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
          n=mat3(instanceMatrix)*n;
        #endif
        outside=mat3(modelMatrix)*n;
        vec4 world=modelMatrix*p;
        worldSite=world.xyz;
        cab=position;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader:`
      #include <common>
      varying vec3 outside,worldSite,cab;
      uniform float uNight,uDawn,uSnowfall,uVisorMix,uDrift;
      uniform vec3 uSunVector,uSky[7];
      uniform sampler2D uVisor,uAtlas,uWoods;
      ${terrainReflection}
      void main(){
        vec3 view=normalize(cameraPosition-worldSite);
        vec3 n=normalize(outside);
        float facing=abs(dot(n,view));
        vec3 ray=reflect(-view,n);
        // A thin iridescent reflection from the second laminate.
        vec4 ridge;
        float blur=clamp(length(fwidth(ray)),.0001,.18);
        vec3 reflected=terrainReflection(ray,.05,blur,ridge);
        vec2 p=vec2(cab.x+cab.z,cab.y);
        float grain=texture2D(uWoods,p*vec2(1.47,.32)).r;
        float swipe=texture2D(uWoods,p*vec2(.37,.012)).r;
        float grazing=pow(1.-facing,3.);
        float mask=smoothstep(1.727,1.935,cab.y);
        float line=1.-smoothstep(.0,.041,abs(cab.y-1.809));
        float edge=smoothstep(.72,.93,cab.y)*(1.-mask*.39);
        float light=1.-smoothstep(.0003,.0014+blur*.024,ridge.y);
        float sun=light*(1.-ridge.z)*(1.-.75*ridge.w)*(1.-uSnowfall);
        vec3 coat=mix(vec3(.006,.029,.047),vec3(.024,.071,.086),edge);
        vec3 tint=mix(vec3(.62,.854,1.),vec3(.766,.85,.931),uNight);
        vec3 outsideLight=coat+tint*reflected*(.458+.514*grazing);
        outsideLight+=uSky[6]*(sun*2.04);
        float led=max(0.,1.-abs(ray.y-.236)*55.);
        outsideLight+=vec3(.5,.313,.166)*led*led*uNight;
        outsideLight*=.9+.102*grain+.098*swipe;
        // Frost begins at the lower rubber seal. A narrow clear band
        // remains for riders looking out from a seated viewpoint.
        float chill=1.-smoothstep(.698,.832+.094*uSnowfall,cab.y-.069*swipe);
        float crystal=chill*chill*grain*(.43+.57*uSnowfall);
        outsideLight+=vec3(.439,.583,.703)*crystal;
        float opacity=.519+.359*grazing+.174*mask+.157*(1.-edge);
        opacity+=.051*line+.16*crystal-.093*uNight;
        if(!gl_FrontFacing){
          outsideLight=mix(coat,vec3(.033,.047,.061),.629);
          outsideLight+=vec3(1.,.693,.369)*(1.-smoothstep(.0,.043,abs(cab.y-1.765)))*.686*uNight;
          opacity=.141+.111*grazing+.196*mask+.13*chill;
        }
        gl_FragColor=vec4(outsideLight,clamp(opacity,.09,.987));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  return mat;
}
