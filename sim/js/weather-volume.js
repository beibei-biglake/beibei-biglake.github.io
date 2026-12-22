import * as T from '../vendor/three.module.min.js';

// Matches models/src/atmosphere/bake_weather.py. z is altitude inside
// the 3D texture. The other two axes are periodic east and south.
export const layer={bottom:2180,depth:1250,period:23400};
const asset=name=>new URL('../models/'+name,import.meta.url).href;

function wrap(t){
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=t.minFilter=T.LinearFilter;
  t.unpackAlignment=1;
  t.needsUpdate=true;
  return t;
}

export function unpackWeather(bytes){
  const head=new DataView(bytes.buffer,bytes.byteOffset,16);
  const n=head.getUint32(4,true),h=head.getUint32(8,true),k=head.getUint32(12,true);
  if(head.getUint32(0,true)!==2||n!==256||h!==40||k!==72 ||
      (16+4*n*n*h+k**3+4*n*n)!==bytes.length)throw Error('Unsupported cloud data');
  let offset=16;
  const read=size=>{const a=bytes.subarray(offset,offset+size);offset+=size;return a};
  const slab=wrap(new T.Data3DTexture(read(n*n*h*4),n,n,h));
  const detail=wrap(new T.Data3DTexture(read(k**3),k,k,k));
  detail.format=T.RedFormat;
  detail.wrapR=T.RepeatWrapping;
  const projection=wrap(new T.DataTexture(read(n*n*4),n,n,T.RGBAFormat));
  return {slab,detail,projection};
}

async function decodeClouds(){
  const response=await fetch(asset('winter-air.bin'));
  if(!response.ok)throw Error(response.statusText);
  let bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]===31 && bytes[1]===139){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return unpackWeather(bytes);
}

export async function loadWeather(){
  const loader=new T.TextureLoader();
  const [volume,air,veil]=await Promise.all([
    decodeClouds(),loader.loadAsync(asset('airlight.png')),loader.loadAsync(asset('cirrus.webp')),
  ]);
  veil.wrapS=veil.wrapT=T.RepeatWrapping;
  air.flipY=false;
  air.generateMipmaps=false;
  air.minFilter=T.LinearFilter;
  return {...volume,air,veil};
}

export const weatherUniforms=`
  uniform highp sampler3D uSlab;
  uniform highp sampler3D uCloudNoise;
  uniform sampler2D uPathLight, uCirrus;
  uniform vec2 uWeatherOffset, uIceOffset, uCloudEddy;
  uniform int uCloudSteps;

  vec3 scatteredSky(vec3 dir,vec3 solar,float y,vec3 palette,float dawn){
    vec2 a=normalize(dir.xz+vec2(0.00001)),b=normalize(solar.xz);
    float az=acos(clamp(dot(a,b),-1.,1.))*.318309886;
    vec2 uv=vec2((.5+256.*az)/257.,(.5+128.*sqrt(y)+129.*dawn)/258.);
    vec3 path=texture2D(uPathLight,uv).rgb;
    vec3 exposure=mix(vec3(2.37,3.89,7.81),vec3(6.83,3.25,4.39),dawn);
    vec3 sky=1.-exp(-path*path*exposure);
    float nearHorizon=exp(-y*11.);
    sky=mix(sky,palette,.48+.28*nearHorizon+.16*dawn);
    return max(sky,vec3(.001));
  }

  // Integrate front-to-back in metres. RGB stores integrated sunlight,
  // ambient visibility and height. Alpha is the transmittance to space.
  vec4 cloudRay(vec3 dir,float dawn){
    float sine=max(.018,dir.y);
    float altitude=min(cameraPosition.y,1840.);
    vec2 base=cameraPosition.xz+dir.xz*((${layer.bottom}.-altitude)/sine);
    vec2 stepXZ=dir.xz*(${layer.depth}./sine);
    vec3 start=vec3(base/${layer.period}.+.5+uWeatherOffset,0.);
    vec3 span=vec3(stepXZ/${layer.period}.,1.);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    int count=uCloudSteps;
    if(sine<.22)count+=10;
    float inv=1./float(count);
    float optical=4.15*inv/sine;
    vec3 accum=vec3(0.);
    float transmission=1.;
    float cloudDistance=(${layer.bottom}.-altitude)/sine;
    float detail=1.-smoothstep(8200.,28400.,cloudDistance);
    for(int i=0;i<58;i++){
      if(i>=count||transmission<.009)break;
      float f=(float(i)+.5+(jitter-.5)*.57)*inv;
      vec3 p=start+span*f;
      vec4 volume=texture(uSlab,p);
      if(volume.r<.008)continue;
      vec3 q=vec3(p.xy*10.+uCloudEddy,p.z*.54);
      float billow=texture(uCloudNoise,q).r;
      float grain=.5;
      if(detail>.01)grain=texture(uCloudNoise,q*4.+vec3(.34,.07,.8)).r;
      float erosion=(billow-.54)*.966+(grain-.54)*.403;
      float rho=clamp(volume.r+(erosion-.025)*detail,-.03,1.)*smoothstep(.005,.19,volume.r);
      if(rho<.006)continue;
      float a=1.-exp(-rho*optical);
      vec3 light=volume.gba/max(volume.r,.01);
      float direct=mix(light.x,light.y,dawn);
      accum+=transmission*a*vec3(clamp(direct-.56*erosion,0.,1.),light.z,f);
      transmission*=1.-a;
    }
    return vec4(accum,transmission);
  }
`;

export const cloudColour=`
  if(uCloudSteps>0 && y>.0){
    if(night<.5)color=scatteredSky(dir,sun,y,color,dawn);
    vec2 upper=dir.xz/(.052+y);
    vec2 iceUV=upper*.199+cameraPosition.xz/38100.+uIceOffset;
    vec3 veil=texture2D(uCirrus,iceUV).rgb;
    float feather=veil.r*.87+veil.g*.13;
    float ice=feather*smoothstep(.04,.247,y)*(.173+.048*dawn-.12*night);
    color=mix(color,sky[5],ice);
    if(y>.023){
      vec4 trace=cloudRay(dir,dawn);
      float a=max(0.,1.-trace.a);
      vec3 energy=trace.rgb/max(.016,a);
      float sunlight=energy.x;
      float bounce=energy.y;
      float altitudeLight=energy.z;
      vec3 topLight=sky[5]*(.764+.29*bounce);
      vec3 ambient=sky[4]*(.59+.27*bounce+.298*altitudeLight);
      float silver=(1.-smoothstep(.29,1.,a))*smoothstep(.012,.25,a);
      vec3 cloud=mix(ambient,topLight,sqrt(max(.0,sunlight)));
      cloud+=sky[6]*(.094+.56*side+.127*dawn)*silver;
      cloud+=sky[6]*side*(.142+.097*dawn)*(.34+sunlight);
      cloud=mix(cloud,color,.066+.42*(1.-smoothstep(.034,.17,y)));
      coverage=a*smoothstep(.023,.127,y)*(.937-.292*night);
      color=mix(color,cloud,coverage);
    }
  }
`;
