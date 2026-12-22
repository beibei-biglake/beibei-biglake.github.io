import * as T from '../vendor/three.module.min.js';
import {ResortMesh,steel,timber,frost,backlit} from './resort-mesh.js';
import {sampleWind} from './mountain-wind.js';

const V=T.Vector3,{cos,sin,PI}=Math;
const silver=steel(0xb9cedb),dark=steel(0x314657),red=backlit(0xd93c21);
const paint=new T.Color();

function fabric(name,colors,indices){
  const geo=new T.BufferGeometry();
  const points=new T.BufferAttribute(new Float32Array(colors.length),3);
  points.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',points);
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.79});
  mat.customProgramCacheKey=()=>'wind-cloth-v1';
  mat.onBeforeCompile=shader=>{
    // Diffuse light scattered by the cloth, still visible on its back face.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float fuzz=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
      outgoingLight+=diffuseColor.rgb*(.108+.24*fuzz);
      #include <opaque_fragment>
    `);
  };
  const mesh=new T.Mesh(geo,mat);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  const flush=()=>{
    points.needsUpdate=true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
  };
  return {mesh,points,flush};
}

export function createWindsockMast(uniforms){
  const m=new ResortMesh('Summit anemoscope',uniforms);
  m.post(0,2.934,0,.092,6.44,silver,.646,12);
  m.post(0,.55,0,.183,1.768,dark);
  m.post(0,.73,0,.202,1.356,red);
  m.post(0,.96,0,.206,.163,frost);
  m.ball(0,.12,0,.51,.24,.49,frost);
  for(const h of [1.48,3.63,5.87,6.14])m.post(0,h,0,.098,.088,dark);
  const group=m.build();
  const turn=new ResortMesh('Windsock bearing',uniforms);
  turn.post(0,0,0,.073,.404,silver);
  turn.ball(0,.245,0,.111,.093,.111,red);
  const mouth=.662,rad=.377;
  const rim=new T.TorusGeometry(rad,.022,8,28);
  rim.rotateY(.5*PI);rim.translate(mouth,0,0);
  turn.shape(rim,dark);
  for(let k=0;k<5;k++){
    const a=k*2*PI/5;
    turn.beam([0,.097,0],[mouth,rad*cos(a),rad*sin(a)],.014,.014,silver);
  }
  const swivel=turn.build();
  swivel.position.y=6.21;
  group.add(swivel);

  const colors=[],indices=[],lengths=[];
  const sections=5,sides=24;
  for(let i=0;i<sections;i++){
    for(const f of [0,.057,.217,.402,.608,.792,.939]){
      const u=(i+f)/sections;
      lengths.push(u);
    }
  }
  lengths.push(1);
  for(let row=0;row<lengths.length;row++){
    const u=lengths[row];
    const white=Math.floor(u*sections+1.e-4)%2===1&&u<1;
    for(let i=0;i<sides;i++){
      const hem=(row%7===0||i===18);
      paint.setHex(white?0xf4fbff:0xff4816).multiplyScalar(hem ? .81 : 1.04);
      colors.push(paint.r,paint.g,paint.b);
      const k=row*sides+i,j=row*sides+(i+1)%sides;
      if(row>0)indices.push(k-sides,j-sides,k,k,j-sides,j);
    }
  }
  const cloth=fabric('Ripstop windsock',colors,indices);
  swivel.add(cloth.mesh);
  const wind=new V(),axis=new V(),across=new V(),up=new V(),center=new V();
  function update(t){
    const p=group.position;
    sampleWind(wind,p.x,p.y+6,p.z,t);
    const speed=wind.length();
    swivel.rotation.y=-Math.atan2(wind.z,wind.x)+.031*sin(t*2.1+p.x*.2);
    center.set(mouth,0,0);
    const cycle=t*6.54+.17*p.z;
    for(let row=0;row<lengths.length;row++){
      const u=lengths[row];
      const phase=cycle-u*7.93;
      const drop=-u*(.195+Math.max(0,6.5-speed)*.174)+.178*u*sin(phase);
      const flutter=u*(.211*cos(phase*.87)+.091*sin(phase*1.81));
      axis.set(1,drop,flutter).normalize();
      if(row)center.addScaledVector(axis,(u-lengths[row-1])*2.77);
      across.set(-axis.z,0,axis.x).normalize();
      up.crossVectors(across,axis);
      const radius=rad-.248*u;
      for(let k=0;k<sides;k++){
        const angle=k*2*PI/sides;
        const seam=.045*cos(angle*5+phase*.56)+.069*sin(phase*1.63+angle*3);
        const fold=.204*sin(phase*1.49)*cos(2*angle);
        const r=radius*(1+u*(seam+fold));
        const v=cos(angle)*r,w=sin(angle)*r;
        cloth.points.setXYZ(row*sides+k,center.x+up.x*v+across.x*w,
          center.y+up.y*v,center.z+up.z*v+across.z*w);
      }
    }
    cloth.flush();
  }
  update(0);
  return {group,update,cloth:cloth.mesh};
}

export function createSummitPennantLine(pA,pB,uniforms){
  const a=new V(...pA),b=new V(...pB);
  const origin=a.clone().lerp(b,.5);
  a.sub(origin);b.sub(origin);
  const m=new ResortMesh('Summit bunting',uniforms);
  const total=a.distanceTo(b);
  const count=Math.max(3,Math.floor(total/1.064)-1);
  const fix=5.24;
  for(const p of [a,b]){
    m.post(p.x,p.y+2.355,p.z,.121,6.12,timber(0x886346),.823,12);
    m.post(p.x,p.y+.285,p.z,.169,1.54,dark);
    m.post(p.x,p.y+.665,p.z,.174,.205,red);
    m.ball(p.x,p.y+.06,p.z,.535,.204,.539);
    m.post(p.x,p.y+fix,p.z,.151,.146,silver);
    m.ball(p.x,p.y+fix+.195,p.z,.186,.064,.18);
  }
  const start=new V();
  function joint(u,point){
    point.lerpVectors(a,b,u);
    point.y+=fix-4*u*(1-u)*Math.min(.813,total*.046);
    return point;
  }
  joint(0,start);
  for(let j=1;j<=48;j++){
    const end=joint(j/48,new V());
    m.beam(start.toArray(),end.toArray(),.023,.024,dark);
    start.copy(end);
  }
  const group=m.build();
  group.position.copy(origin);
  const colors=[],indices=[],flags=[];
  const hues=[0xd82c2c,0xff9c21,0x0ea9c7,0xf1f5fe,0x145a96,0xf4482b];
  const rows=9,cols=6;
  for(let i=0;i<count;i++){
    const anchor=joint((i+1)/(count+1),new V());
    const tangent=joint((i+1.1)/(count+1),new V()).sub(anchor).normalize();
    const first=colors.length/3;
    const length=.755+.09*sin(i*2.361);
    flags.push({anchor,tangent,first,length});
    for(let j=0;j<=rows;j++)for(let k=0;k<=cols;k++){
      const hem=j===0||k===0||k===cols;
      paint.setHex(hues[i%hues.length]).multiplyScalar(hem ? .766 : 1.036);
      if(j===1&&i%3===0)paint.lerp(new T.Color(0xffedbc),.61);
      colors.push(paint.r,paint.g,paint.b);
      if(j&&k){
        const id=first+j*(cols+1)+k;
        indices.push(id-cols-2,id-cols-1,id-1,id-1,id-cols-1,id);
      }
    }
  }
  const cloth=fabric('Stitched pennants',colors,indices);
  group.add(cloth.mesh);
  const wind=new V(),tip=new V(),ribbon=new V(),cross=new V();
  function update(t){
    for(const {anchor,tangent,first,length} of flags){
      const x=anchor.x+origin.x,z=anchor.z+origin.z;
      sampleWind(wind,x,anchor.y+origin.y,z,t);
      const along=wind.dot(tangent);
      wind.addScaledVector(tangent,-along*.777);
      cross.set(-tangent.z,0,tangent.x).normalize();
      const phase=t*7.9-x*.95-z*.369;
      tip.copy(anchor);
      for(let j=0;j<=rows;j++){
        const u=j/rows;
        const flap=sin(phase-4.32*u)+.38*sin(phase*1.57-6.16*u);
        ribbon.copy(wind).multiplyScalar(.89+.061*flap);
        ribbon.y=-4.5+1.72*u*flap;
        ribbon.addScaledVector(cross,1.647*u*flap+.56*sin(phase*.63+u));
        if(j)tip.addScaledVector(ribbon.normalize(),length/rows);
        const twist=u*(.54*sin(phase-u*3.09)+.21*cos(phase*.384));
        for(let k=0;k<=cols;k++){
          const f=k/cols;
          const span=(f-.5)*.694*(1-.982*u);
          const arch=sin(f*PI)*u*(1-u)*.143;
          const along=span*cos(twist);
          const bend=arch+span*sin(twist);
          cloth.points.setXYZ(first+j*(cols+1)+k,
            tip.x+tangent.x*along+cross.x*bend,tip.y+tangent.y*along+.29*bend,
            tip.z+tangent.z*along+cross.z*bend);
        }
      }
    }
    cloth.flush();
  }
  update(0);
  return {group,update,cloth:cloth.mesh};
}
