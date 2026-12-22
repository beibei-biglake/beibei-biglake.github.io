import * as T from '../vendor/three.module.min.js';
const both=[-1,1];

// Batched surface dye. Project short strips onto the piste every 30 cm
// so paint stays flush at a breakover. The skier's shadow falls over them.
export function paintLines(){
  const p=[],uv=[],color=[],course=[],indices=[];
  function stripe(f,x0,z0,x1,z1,width,shade){
    const dx=x1-x0,dz=z1-z0,length=Math.hypot(dx,dz);
    const count=Math.ceil(length/.29);
    const tx=-dz*width/(length*2),tz=dx*width/(length*2);
    for(let i=0;i<=count;i++){
      const a=x0+i/count*dx,b=z0+i/count*dz,n=p.length/3;
      for(const s of both){
        const x=a+s*tx,z=b+s*tz;
        p.push(f.wx(x,z),f.base(x,z)+.012,f.wz(x,z));
        uv.push(-x,z);course.push(-f.cos,f.sin,0);color.push(...shade);
      }
      if(i)indices.push(n-2,n-1,n,n-1,n+1,n);
    }
  }
  function build(mat){
    const geo=new T.BufferGeometry(),set=(k,d,n)=>geo.setAttribute(k,new T.Float32BufferAttribute(d,n));
    set('position',p,3);set('color',color,3);set('course',course,3);set('uv',uv,2);
    geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,mat);
    mesh.receiveShadow=true;
    return mesh;
  }
  return {stripe,build};
}

export function flags(light){
  const position=[],uv=[],index=[],kind=[],clock={value:0};
  const add=(x,y,z,s,h,style)=>{
    const w=.194*h;
    for(let i=0;i<=16;i++){
      const t=i/16;
      for(let j=0;j<=3;j++){
        const u=j/3;
        const n=position.length/3;
        const bend=t**5;
        const tail=h*(.178+t*.822)+.233*u*(1-t);
        const edge=(u+.28*bend)*w*(1-.14*t-.751*t**13);
        position.push(x+s*edge,y+tail,z+.122*t*t+.071*u);
        uv.push(u,t);kind.push(style);
        if(i&&j)index.push(n-5,n-4,n-1,n-1,n-4,n);
      }
    }
  };
  const mesh=()=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('gear',new T.Float32BufferAttribute(kind,1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    const material=new T.ShaderMaterial({
      uniforms:{clock,uNight:light.uNight,uDawn:light.uDawn},
      side:T.DoubleSide,toneMapped:false,
      vertexShader:`
        uniform float clock;
        attribute float gear;
        varying vec2 tc;
        varying vec3 col;
        void main(){
          vec3 p=position;
          float phase=clock*4.83-position.x*.195+p.z*.477-uv.x*5.8+uv.y*3.;
          float curl=.86*sin(phase)+.32*sin(phase*2.13);
          p.z+=(.218+.109*curl)*uv.x+.121*sin(clock*1.7+p.z*.391)*uv.y*uv.y;
          p.x+=.053*curl*uv.x;
          tc=uv;
          col=mix(vec3(1.,.273,.063),vec3(.027,.692,.722),gear)*(.942+.143*cos(phase));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`
        uniform float uNight,uDawn;
        varying vec2 tc;
        varying vec3 col;
        void main(){
          vec3 ink=vec3(.065,.132,.195);
          float y=tc.y+.073*tc.x;
          vec3 tint=mix(col,ink,step(.817,y));
          if(min(tc.x,1.-tc.x)<.042||tc.y<.038)tint=ink;
          float stripe=tc.y+.158*abs(tc.x-.5);
          float tick=mod(stripe,.119);
          if(tc.x>.188&&tc.x<.812&&stripe>.364&&stripe<.72&&tick<.058)tint=vec3(.99);
          if(y>.77&&y<.812)tint=vec3(.99);
          tint*=mix(vec3(.978),vec3(.56,.66,.822),uNight);
          tint*=mix(vec3(1.),vec3(1.,.849,.777),uDawn);
          gl_FragColor=vec4(tint,1.);
        }
      `,
    });
    const fabric=new T.Mesh(geo,material);
    fabric.name='Freestyle / teardrop pennants';
    return fabric;
  };
  return {add,mesh,update:seconds=>{clock.value=seconds}};
}
