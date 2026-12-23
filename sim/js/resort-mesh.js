import * as T from '../vendor/three.module.min.js';
import {structureMaterial,windowMaterial,glowMaterial} from './resort-light.js';

// Finish is packed with the colour while modelling, then unpacked into
// separate GPU attributes. Ordinary sRGB hex colours are painted surfaces.
const finish=i=>hex=>hex+i*0x1000000;
export const timber=finish(1),snow=finish(2),steel=finish(3),light=finish(4);
export const interior=finish(5),stone=finish(6),backlit=finish(7),copper=finish(8);
export const frost=snow(0xf3f9ff);
const boxMesh=new T.BoxGeometry(1,1,1);
const plane=new T.PlaneGeometry(1,1);
const roundMesh=new T.SphereGeometry(1,10,6);
const cylinders=new Map();
const up=new T.Vector3(0,1,0);
const vec=new T.Vector3(),normal=new T.Vector3(),matNormal=new T.Matrix3(),col=new T.Color();
const q=new T.Quaternion(),m=new T.Matrix4(),euler=new T.Euler(),scale=new T.Vector3();

class Batch {
  constructor(glazing=false){
    this.uv=glazing?[]:null;
    this.pos=[]; this.norm=[]; this.rgb=[]; this.grain=[]; this.index=[];
  }
  append(geo,mt,paint,dims,offset){
    const {position:p,normal:n}=geo.attributes,idx=geo.index?.array;
    const base=this.pos.length/3;
    matNormal.getNormalMatrix(mt);
    col.setHex(paint&0xffffff);
    const id=paint>>>24;
    const axis=dims.x>=dims.y&&dims.x>=dims.z ? 0:dims.y>=dims.z ? 1:2;
    for(let i=0;i<p.count;i++){
      vec.fromBufferAttribute(p,i).applyMatrix4(mt);
      normal.fromBufferAttribute(n,i).applyNormalMatrix(matNormal);
      this.pos.push(vec.x,vec.y,vec.z);
      this.norm.push(normal.x,normal.y,normal.z);
      // Curved gondola glazing uses world reflections, no pane edge UVs.
      if(this.uv)this.uv.push(geo.attributes.uv?.getX(i)??.5,geo.attributes.uv?.getY(i)??.5);
      this.rgb.push(col.r,col.g,col.b);
      const x=p.getX(i)*dims.x,y=p.getY(i)*dims.y,z=p.getZ(i)*dims.z;
      const u=axis===0?x:axis===1?y:z;
      const v=axis===0?y+z:axis===1?x+z:x+y;
      this.grain.push(u+offset,v-offset*.27,id);
    }
    if(idx)for(let i=0;i<idx.length;i++)this.index.push(base+idx[i]);
    else for(let i=0;i<p.count;i++)this.index.push(base+i);
  }
  compile(){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(this.norm,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    if(this.uv)geo.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2));
    geo.setAttribute('stock',new T.Float32BufferAttribute(this.grain,3));
    geo.setIndex(this.index);
    geo.computeBoundingSphere();
    return geo;
  }
}

// Model each landmark in local metres, with its entrance facing +Z.
// Static joinery is flattened once, glass and bulbs each have a single pass.
export class ResortMesh {
  constructor(name,uniforms,seed=419){
    this.group=new T.Group();
    this.group.name=name;
    this.uniforms=uniforms;
    this.solid=new Batch();this.panes=new Batch(true);
    this.fixtures=[];
    this.glints=[]; this.sizes=[]; this.seed=seed;
    this.frame=new T.Matrix4();
    this.part=0;
  }

  random(lo=0,hi=1){
    this.seed=(Math.imul(this.seed,1664525)+1013904223)>>>0;
    return lo+(hi-lo)*(this.seed/4294967296);
  }

  // Nested frames let the same window assembly fit any side of a building.
  at(x,y,z,yaw,fn,roll=0,pitch=0){
    const saved=this.frame;
    const move=new T.Matrix4().makeRotationFromEuler(euler.set(pitch,yaw,roll,'YXZ'));
    move.setPosition(x,y,z);
    this.frame=saved.clone().multiply(move);
    fn(this);
    this.frame=saved;
  }

  primitive(geo,x,y,z,w,h,d,paint,rx=0,ry=0,rz=0,batch=this.solid){
    q.setFromEuler(euler.set(rx,ry,rz,'YXZ'));
    m.compose(vec.set(x,y,z),q,scale.set(w,h,d)).premultiply(this.frame);
    batch.append(geo,m,paint,scale,(this.part++*3.7585)%91);
  }

  box(x,y,z,w,h,d,paint,rx=0,ry=0,rz=0){
    this.primitive(boxMesh,x,y,z,w,h,d,paint,rx,ry,rz);
  }
  pane(x,y,z,w,h,ry=0){
    this.primitive(plane,x,y,z,w,h,1,0xffffff,0,ry,0,this.panes);
  }
  ball(x,y,z,rx,ry,rz,paint=frost){
    this.primitive(roundMesh,x,y,z,rx,ry,rz,paint);
  }
  post(x,y,z,r,h,paint,top=1,sides=10,rx=0,rz=0){
    const key=top+'x'+sides;
    if(!cylinders.has(key))cylinders.set(key,new T.CylinderGeometry(top,1,1,sides));
    this.primitive(cylinders.get(key),x,y,z,r,h,r,paint,rx,0,rz);
  }

  beam(a,b,width,depth,paint){
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2];
    const length=Math.hypot(dx,dy,dz);
    if(length<1e-6)return;
    q.setFromUnitVectors(up,vec.set(dx,dy,dz).normalize());
    vec.set(a[0]+dx*.5,a[1]+dy*.5,a[2]+dz*.5);
    m.compose(vec,q,scale.set(width,length,depth)).premultiply(this.frame);
    this.solid.append(boxMesh,m,paint,scale,(this.part++*3.7585)%91);
  }

  // The caller owns the original geometry. Bake its normals and discard it.
  shape(geo,paint){
    if(!geo.attributes.normal)geo.computeVertexNormals();
    this.solid.append(geo,this.frame,paint,scale.setScalar(1),this.part++%17);
    geo.dispose();
  }
  triangle(a,b,c,paint){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c],3));
    this.shape(geo,paint);
  }

  fixture(x,y,z,radius){
    vec.set(x,y,z).applyMatrix4(this.frame);
    this.fixtures.push(new T.Vector4(vec.x,vec.y,vec.z,radius*radius));
  }

  glow(x,y,z,size=.72,brightness=1,cool=0){
    vec.set(x,y,z).applyMatrix4(this.frame);
    this.glints.push(vec.x,vec.y,vec.z);
    this.sizes.push(size,brightness,cool);
  }

  // Text is kept in its own texture so it remains readable at oblique angles.
  label(x,y,z,w,h,draw,size=1024){
    if(typeof document==='undefined')return;
    const c=document.createElement('canvas');
    c.width=size;c.height=Math.round(size*h/w);
    draw(c.getContext('2d'),c.width,c.height);
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=8;
    const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
    const sign=new T.Mesh(new T.PlaneGeometry(w,h),mat);
    sign.position.set(x,y,z);
    sign.applyMatrix4(this.frame);
    sign.renderOrder=3;
    this.group.add(sign);
    return sign;
  }

  build(){
    const body=new T.Mesh(this.solid.compile(),structureMaterial(this.uniforms,this.fixtures));
    body.name=this.group.name+' / timber and fittings';
    body.castShadow=body.receiveShadow=true;
    this.group.add(body);
    if(this.panes.pos.length){
      const glass=new T.Mesh(this.panes.compile(),windowMaterial(this.uniforms));
      glass.name=this.group.name+' / glazing';
      glass.renderOrder=2;
      this.group.add(glass);
    }
    if(this.glints.length){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(this.glints,3));
      geo.setAttribute('bulb',new T.Float32BufferAttribute(this.sizes,3));
      const shine=new T.Points(geo,glowMaterial(this.uniforms));
      shine.name=this.group.name+' / lamp halos';
      shine.renderOrder=4;
      const res=new T.Vector2();
      shine.onBeforeRender=renderer=>{
        shine.material.uniforms.screenHeight.value=renderer.getDrawingBufferSize(res).y;
      };
      this.group.add(shine);
    }
    return this.group;
  }
}
