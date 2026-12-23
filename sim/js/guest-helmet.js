import * as THREE from '../vendor/three.module.min.js';

// Optional head attachments share two geometries across the close-up pool.
// Each attachment is a single draw, including its rolled brim or lens stack.
function combine(pieces) {
  const p=[],n=[],color=[],tag=[],idx=[];
  for(const [g,hex,id=0] of pieces){
    const start=p.length/3, tint=new THREE.Color(hex);
    const {position,normal}=g.attributes;
    p.push(...position.array);
    n.push(...normal.array);
    for(let i=0;i<position.count;i++){
      color.push(tint.r,tint.g,tint.b);
      tag.push(id);
    }
    if(g.index)for(const i of g.index.array)idx.push(start+i);
    else for(let i=0;i<position.count;i++)idx.push(start+i);
  }
  const kit=new THREE.BufferGeometry();
  kit.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  kit.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  kit.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  kit.setAttribute('panel',new THREE.Float32BufferAttribute(tag,1));
  kit.setIndex(idx);
  return kit;
}

function cover(){
  const outline=[
    [.132,.14],[.145,.133],[.154,.134],[.157,.138],[.159,.148],
    [.158,.172],[.155,.181],[.151,.184],[.148,.183],[.146,.186],
    [.142,.199],[.133,.213],[.12,.229],[.106,.24],[.087,.249],
    [.064,.258],[.038,.265],[.014,.268],[0,.267],
  ];
  const hat=new THREE.LatheGeometry(outline.map(p=>new THREE.Vector2(...p)),44);
  hat.scale(1,1,1.093).translate(0,0,-.012);
  const pom=new THREE.IcosahedronGeometry(.053,5);
  const s=pom.attributes.position,v=new THREE.Vector3();
  // Displace identical vertices identically at the seams of the wool ball.
  for(let i=0;i<s.count;i++){
    v.fromBufferAttribute(s,i);
    const fluff=Math.sin(v.x*813+v.y*403)*Math.sin(v.z*317-v.y*702);
    v.multiplyScalar(1+.116*fluff);
    s.setXYZ(i,v.x,.296+.96*v.y,v.z-.025);
  }
  return combine([[hat,0xffffff,1],[pom,0xffffff,2]]);
}

function camera(){
  const pieces=[];
  const rounded=(w,h,d,r,x,y,z,tint)=>{
    const a=w/2-.0015,b=h/2-.0015;
    const frame=new THREE.Shape();
    frame.moveTo(-a+r,-b);
    frame.lineTo(a-r,-b);
    frame.quadraticCurveTo(a,-b,a,-b+r);
    frame.lineTo(a,b-r);
    frame.quadraticCurveTo(a,b,a-r,b);
    frame.lineTo(-a+r,b);
    frame.quadraticCurveTo(-a,b,-a,b-r);
    frame.lineTo(-a,-b+r);
    frame.quadraticCurveTo(-a,-b,-a+r,-b);
    const body=new THREE.ExtrudeGeometry(frame,{depth:d-.003,bevelSegments:1,
      curveSegments:3,bevelSize:.0015,bevelThickness:.0015});
    pieces.push([body.translate(x,y,z-d*.5+.0015),tint]);
  };
  rounded(.061,.014,.056,.004,0,.245,.02,0x182431);
  rounded(.034,.027,.022,.003,0,.26,.024,0x242b33);
  pieces.push([new THREE.CylinderGeometry(.0065,.0065,.049,10)
    .rotateZ(Math.PI/2).translate(0,.26,.025),0x8092a5]);
  rounded(.086,.061,.041,.008,0,.296,.029,0x17212e);
  rounded(.074,.049,.0035,.004,0,.296,.007,0x2c4555);
  rounded(.032,.027,.0035,.005,-.021,.299,.05,0x384c5d);
  rounded(.039,.039,.011,.006,.018,.301,.054,0x344151);
  rounded(.015,.004,.011,.001,-.022,.326,.025,0xdf5748);
  for(const [r,z,c] of [[.018,.061,0x111d22],[.015,.064,0x576375],[.013,.066,0x091328],[.009,.067,0x194065]]){
    pieces.push([new THREE.CylinderGeometry(r,r,.003,18).rotateX(Math.PI/2).translate(.018,.301,z),c]);
  }
  pieces.push([new THREE.SphereGeometry(.003,10,5).translate(.014,.304,.068),0x98e9ff,3]);
  pieces.push([new THREE.SphereGeometry(.0027,8,4).translate(-.032,.277,.049),0xff503f,3]);
  return combine(pieces);
}

const wool=`
  #include <color_fragment>
  vec3 p=vBobble.xyz;
  if(vBobble.w>.5 && vBobble.w<2.5){
    float fluff=fract(sin(dot(floor(p*385.),vec3(8.139,17.38,11.524)))*2184.115);
    float size=length(fwidth(p));
    float thread=(fluff-.5)*(1.-smoothstep(.001,.004,size));
    if(vBobble.w<1.5){
      float u=atan(p.x,(p.z+.012)/1.093)/6.2831853;
      float rib=cos(u*6.2831853*88.)*(1.-smoothstep(.001,.008,size));
      float saw=abs(fract(u*16.)-.5);
      float band=abs(p.y-.216+.038*(saw-.25));
      float px=max(.001,.62*size);
      float stitch=1.-smoothstep(.005-px,.005+px,band);
      float dotRow=1.-smoothstep(.003-px,.003+px,length(vec2((saw-.24)*.039,p.y-.233)));
      vec3 yarn=mix(uWool[0],vec3(.987,.958,.861),.94*max(stitch,dotRow));
      float turn=1.-smoothstep(.182-px,.182+px,p.y);
      float trim=1.-smoothstep(.0026-px,.0026+px,abs(p.y-.172));
      vec3 folded=mix(uWool[1],uWool[2],trim);
      diffuseColor.rgb=mix(yarn,folded,turn)*(1.+.098*rib+.28*thread);
    }else diffuseColor.rgb=uWool[2]*(1.+.66*thread);
  }
`;
const cache=[];
export function helmetFit(head,night){
  const dyes=Array.from({length:3},()=>new THREE.Color());
  const offset=new THREE.Vector2();
  const material=new THREE.MeshStandardMaterial({vertexColors:true});
  material.customProgramCacheKey=()=>'guest-helmet-1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.uWool={value:dyes};
    shader.uniforms.uBobble={value:offset};
    shader.uniforms.uNpcNight=night;
    shader.vertexShader='attribute float panel; varying vec4 vBobble; uniform vec2 uBobble;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vBobble=vec4(position,panel);
        if(panel==2.) transformed.xz+=uBobble*smoothstep(.246,.319,position.y);`);
    shader.fragmentShader='uniform vec3 uWool[3]; varying vec4 vBobble; uniform float uNpcNight;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',wool)
      .replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*(.209+.126*uNpcNight+1.32*step(2.5,vBobble.w));
        #include <opaque_fragment>`);
  };
  let mesh=null;
  const dv=new THREE.Vector2();
  function fit(look){
    offset.set(0,0);
    dv.set(0,0);
    if(!look.helmet){
      if(mesh)mesh.visible=false;
      return;
    }
    const g=cache[look.helmet]??=(look.helmet===1?cover:camera)();
    if(!mesh){
      mesh=new THREE.Mesh(g,material);
      mesh.castShadow=mesh.receiveShadow=true;
      head.add(mesh);
    }
    mesh.visible=true;
    mesh.geometry=g;
    mesh.name=look.helmet===1?'Knit helmet cover':'Trail camera';
    material.roughness=look.helmet===1?.84:.42;
    dyes.forEach((color,i)=>color.setHex(look.palette[i]));
  }
  function update(a,dt){
    if(a.look.helmet!==1)return;
    // A soft tuft briefly lags an edge change or landing.
    const v=a.action;
    const x=.027*a.lean+.011*v.reach;
    const z=-.014*Math.min(1,a.speed/14)+.013*v.impact-.01*v.rise;
    const drag=Math.exp(-14*dt);
    dv.x=(dv.x+(x-offset.x)*410*dt)*drag;
    dv.y=(dv.y+(z-offset.y)*410*dt)*drag;
    offset.addScaledVector(dv,dt).clampLength(0,.029);
  }
  return {fit,update};
}
