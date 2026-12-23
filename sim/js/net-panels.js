import * as THREE from '../vendor/three.module.min.js';

// A post-to-post panel has a shared pair of vertices per snow sample.
// Distant panels can reuse the same endpoints as a single quad.
const subdivisions=4,vertices=2*(subdivisions+1),indices=6*subdivisions;
export function netPanels(scene,spans,texture){
  const geometry=new THREE.BufferGeometry();
  const position=new THREE.BufferAttribute(new Float32Array(spans.length*vertices*3),3);
  const normal=new THREE.BufferAttribute(new Float32Array(position.array.length),3);
  const uv=new THREE.BufferAttribute(new Float32Array(spans.length*vertices*2),2);
  const full=new Uint32Array(spans.length*indices),far=new Uint32Array(spans.length*6);
  const flags=spans.filter(s=>s.pennant);
  const triangles=new THREE.BufferGeometry();
  const flagPos=new THREE.BufferAttribute(new Float32Array(flags.length*9),3);
  const colors=new THREE.BufferAttribute(new Float32Array(flags.length*9),3);

  function quad(array,i,a,b,reverse){
    if(reverse)[a,b]=[b,a];
    array[i]=a;array[i+1]=a+1;array[i+2]=b;
    array[i+3]=b;array[i+4]=a+1;array[i+5]=b+1;
  }
  let flag=0;
  for(let i=0;i<spans.length;i++){
    const {x1,z1,x2,z2,nx,nz,pennant}=spans[i];
    const dx=x2-x1,dz=z2-z1,len=Math.hypot(dx,dz);
    const reverse=nx*dz-nz*dx<0;
    const first=i*vertices;
    for(let k=0;k<=subdivisions;k++){
      const t=k/subdivisions,x=x1+t*dx,z=z1+t*dz,j=first+2*k;
      for(let row=0;row<2;row++){
        position.setXYZ(j+row,x,0,z);
        normal.setXYZ(j+row,nx,0,nz);
        uv.setXY(j+row,t*len/2.72,row);
      }
      if(k<subdivisions)quad(full,i*indices+k*6,j,j+2,reverse);
    }
    quad(far,i*6,first,first+vertices-2,reverse);
    if(pennant){
      const x=(x1+x2)*.5,z=(z1+z2)*.5,w=.28/len;
      flagPos.setXYZ(flag,x-w*dx,0,z-w*dz);
      flagPos.setXYZ(flag+1,x+w*dx,0,z+w*dz);
      flagPos.setXYZ(flag+2,x+nx*.06,0,z+nz*.06);
      const gold=Math.round(x+z)&1;
      const color=gold?[.99,.8,.12]:[.96,.24,.16];
      for(let j=0;j<3;j++)colors.setXYZ(flag++,...color);
    }
  }

  geometry.setAttribute('position',position);
  geometry.setAttribute('normal',normal);
  geometry.setAttribute('uv',uv);
  geometry.setIndex(new THREE.BufferAttribute(full.slice(),1).setUsage(THREE.DynamicDrawUsage));
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({
    map:texture,transparent:true,alphaTest:.12,roughness:.72,metalness:.02,
    emissive:0x6b0f18,emissiveIntensity:.30,side:THREE.DoubleSide,depthWrite:false
  }));
  mesh.name='piste-nets';
  mesh.material.forceSinglePass=true;
  mesh.receiveShadow=true;
  mesh.frustumCulled=false;
  scene.add(mesh);
  triangles.setAttribute('position',flagPos);
  triangles.setAttribute('color',colors);
  triangles.setIndex(new THREE.BufferAttribute(Uint32Array.from({length:flag},(_,i)=>i),1).setUsage(THREE.DynamicDrawUsage));
  const pennants=new THREE.Mesh(triangles,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));
  pennants.name='net-pennants';
  pennants.frustumCulled=false;
  if(flag)scene.add(pennants);

  const ground=new Float64Array(subdivisions+1);
  function refit(height){
    let flag=0;
    for(let i=0;i<spans.length;i++){
      const first=i*vertices;
      for(let k=0;k<=subdivisions;k++){
        const j=first+2*k;
        ground[k]=height(position.getX(j),position.getZ(j));
      }
      // Stretch the top rope between posts instead of copying every small
      // grooming ridge. Follow larger changes and bury the bottom skirt.
      for(let k=0;k<=subdivisions;k++){
        const j=first+2*k,t=k/subdivisions;
        const line=ground[0]*(1-t)+ground[subdivisions]*t;
        const y=ground[k],rise=Math.min(.25,Math.max(-.10,line-y));
        const slope=Math.abs(ground[Math.min(k+1,subdivisions)]-ground[Math.max(k-1,0)]);
        position.setY(j,y-.66-Math.min(.16,.08*slope));
        position.setY(j+1,y+rise+2.14-.115*Math.sin(t*Math.PI));
      }
      if(spans[i].pennant){
        const y=position.getY(first+subdivisions+1);
        flagPos.setY(flag++,y);
        flagPos.setY(flag++,y);
        flagPos.setY(flag++,y-.46);
      }
    }
    position.needsUpdate=flagPos.needsUpdate=true;
  }

  // Only the index buffer changes as the camera moves. Copy contiguous
  // runs of indices together; keep a single draw even at dense junctions.
  function draw(geo,n){
    geo.setDrawRange(0,n);
    geo.index.clearUpdateRanges();
    if(n)geo.index.addUpdateRange(0,n);
    geo.index.needsUpdate=true;
  }
  function select(eye,scale){
    const nearRange=(510*scale)**2,farRange=(1500*scale)**2;
    let n=0,f=0,flag=0,start=0,last=0;
    const flush=i=>{
      if(last===0||start===i)return;
      const count=last===1?indices:6;
      const src=last===1?full:far;
      geometry.index.array.set(src.subarray(start*count,i*count),n);
      n+=(i-start)*count;
    };
    for(let i=0;i<spans.length;i++){
      const s=spans[i];
      const d=(s.x1-eye.x)**2+(s.z1-eye.z)**2+(position.getY(i*vertices)-eye.y)**2;
      const level=d<nearRange?1:d<farRange?2:0;
      if(level!==last){flush(i);start=i;last=level;}
      if(s.pennant){
        if(level===1)for(let j=0;j<3;j++)triangles.index.array[f++]=flag+j;
        flag+=3;
      }
    }
    flush(spans.length);
    draw(geometry,n);
    draw(triangles,f);
  }
  return {refit,select};
}
