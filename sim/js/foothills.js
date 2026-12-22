import * as T from '../vendor/three.module.min.js';

// Polar grid stored by models/src/terrain-ultra/foothills.py. The first
// 4096 vertices come from the exact boundary of the highest terrain tier.
// Subsequent rows are 2048 quarter-metre heights and two 4-bit visibilities.
const sides=[[-1,-1,1,0],[1,-1,0,1],[1,1,-1,0],[-1,1,0,-1]];
const outerRadius=18000;

export function makeRange(world,image){
  const side=image.width/4, rows=image.height, stride=image.channels||4;
  if(side!==512 || rows!==168)throw new Error('Unexpected outer mountain dimensions');
  const group=new T.Group();
  group.name='18 km mountain range';
  const half=world.manifest.worldSizeM/2;
  // Two sectors on each side. The renderer can skip the entire half of the
  // range outside the camera without recalculating visible indices per frame.
  const count=side/2, step=2/side;
  const vertices=2*count+1+(count+1)*rows;
  const faces=count*(rows*2+1);
  const placeholder=new T.MeshBasicMaterial();
  for(let sector=0;sector<8;sector++){
    const start=sector*count;
    const [x0,z0,dx,dz]=sides[sector>>1];
    const pos=new Float32Array(3*vertices), color=new Uint8Array(3*vertices);
    const indices=new Uint16Array(3*faces);
    let k=0,offset=0;
    const vertex=(x,y,z,sky)=>{
      pos[k]=x;pos[k+1]=y;pos[k+2]=z;
      color[k]=(sky>>4)*17;color[k+1]=(sky&15)*17;color[k+2]=255;
      k+=3;
    };
    const tri=(a,b,c)=>{indices[offset++]=a;indices[offset++]=b;indices[offset++]=c};
    for(let i=0;i<=count*2;i++){
      const u=((start%side)+.5*i)*step;
      const x=(x0+u*dx)*half,z=(z0+u*dz)*half;
      vertex(x,world.getHeight(x,z),z,255);
    }
    for(let j=0;j<rows;j++){
      const t=(j+1)/rows, blend=t*(.252+.748*t);
      for(let i=0;i<=count;i++){
        const u=((start%side)+i)*step;
        const x=x0+u*dx,z=z0+u*dz;
        const r=half+(outerRadius/Math.hypot(x,z)-half)*blend;
        const pixel=(j*image.width+(start+i)%image.width)*stride;
        const h=((image.data[pixel]<<8)+image.data[pixel+1])*.25;
        const id=k/3;
        vertex(x*r,h,z*r,image.data[pixel+2]);
        if(!i)continue;
        if(j===0){
          const n=(i-1)*2;
          tri(n,n+1,id-1);tri(n+1,id,id-1);tri(n+1,n+2,id);
        }else{
          const n=id-count-2;
          tri(n,n+1,id-1);tri(n+1,id,id-1);
        }
      }
    }
    const geom=new T.BufferGeometry();
    geom.setAttribute('position',new T.BufferAttribute(pos,3));
    geom.setAttribute('color',new T.BufferAttribute(color,3,true));
    geom.setIndex(new T.BufferAttribute(indices,1));
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    const mesh=new T.Mesh(geom,placeholder);
    mesh.name='Range sector '+sector;
    group.add(mesh);
  }
  return group;
}

// A GLB can still be supplied instead, for a custom range or if one of
// the new optional maps is absent.
export function addFoothills(scene,world,slots,light){
  const high=world.range && world.rangeNormal;
  const group=high ? makeRange(world,world.range) : slots?.distantMountains;
  if(!group)return 0;
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.94});
  const detail=high ? new T.Texture(world.rangeNormal) : null;
  if(detail)detail.needsUpdate=true;
  mat.customProgramCacheKey=()=>high?'outer-mountains-12':'outer-mountains-11';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRingWorldPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRingWorldPos=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 vRingWorldPos;\n'+shader.fragmentShader;
    if(high){
      shader.uniforms.uRange={value:detail};
      shader.fragmentShader='#define RANGE_PROFILE\nuniform sampler2D uRange;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        vec2 slope=rangeTexel.rg*2.-1.;
        vec3 relief=vec3(slope.x,sqrt(max(.01,1.-dot(slope,slope))),slope.y);
        vec3 eyeSlope=mat3(viewMatrix)*relief;
        normal=normalize(mix(normal,eyeSlope,.84*smoothstep(4096.,4320.,edge)));
      `);
    }
    light.patch(shader,'vRingWorldPos','ring');
    shader.fragmentShader=shader.fragmentShader.replace('#include <dithering_fragment>',`
      #ifdef USE_FOG
        float rim=smoothstep(13800.,17920.,length(vRingWorldPos.xz));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,rim);
      #endif
      #include <dithering_fragment>
    `);
  };
  let triangles=0;
  group.traverse(o=>{
    if(!o.isMesh)return;
    triangles+=(o.geometry.index||o.geometry.attributes.position).count/3;
    o.material=mat;
    o.castShadow=o.receiveShadow=false;
  });
  scene.add(group);
  return triangles;
}
