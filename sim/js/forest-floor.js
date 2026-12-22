import * as THREE from '../vendor/three.module.min.js';
import { growUnderstory } from './rime-trees.js';

function snowWell(){
  const pos=[],colors=[],idx=[],n=16;
  // Slight hollow under the trunk, a snow lip, then a buried edge.
  const rings=[[.01,.044,.19],[.22,.052,.32],[.39,.116,.69],[.64,.143,.87],[1.09,.087,.88],[1.72,.034,.88],[2.03,-.12,.89]];
  rings.forEach(([radius,height,albedo],j)=>{
    for(let i=0;i<n;i++){
      const a=i*Math.PI*2/n;
      const drift=.86+.26*Math.sin(a)+.08*Math.cos(3*a)+.04*Math.sin(7*a+j);
      const r=radius*drift;
      pos.push(Math.cos(a)*r,height*(drift+.05*Math.sin(a*5)),Math.sin(a)*r);
      colors.push(albedo*.83,albedo*.93,Math.min(1,albedo*1.16));
      if(j) {
        const p=(j-1)*n+i,q=(j-1)*n+(i+1)%n;
        idx.push(p,q,p+n,q,q+n,p+n);
      }
    }
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const up=new THREE.Vector3(0,1,0);
const axis=new THREE.Vector3(), yaw=new THREE.Quaternion(), q=new THREE.Quaternion();
const center=new THREE.Vector3(),scale=new THREE.Vector3();

export function fitTreeBase(t,world) {
  const {x,z,width,angle}=t, sample=world.snowHeight;
  // Match the triangles visible at this quality tier. The normal of the
  // physics height field can be quite different on steep ground.
  const y=sample(x,z);
  axis.set(sample(x-.96,z)-sample(x+.96,z),1.92,sample(x,z-.96)-sample(x,z+.96)).normalize();
  t.matrix.elements[13]=y-.14;
  if(!t.base)t.base=new THREE.Matrix4();
  q.setFromUnitVectors(up,axis).multiply(yaw.setFromAxisAngle(up,angle));
  const size=Math.max(.68,width);
  t.base.compose(center.set(x,y,z),q,scale.set(size,.74+size*.33,size));
}

export function createForestFloor(group){
  const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85});
  const stems=new THREE.MeshLambertMaterial({vertexColors:true});
  const meshes=[snowWell(),growUnderstory(0),growUnderstory(1)].map((geo,i)=>{
    const mesh=new THREE.InstancedMesh(geo,i===0?mat:stems,512);
    mesh.name=i===0?'Tree wells':geo.name;
    mesh.castShadow=i!==0;
    mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    mesh.count=0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  });
  function put(mesh,m) {
    if(mesh.count<mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++,m);
  }
  return {
    begin(){for(const m of meshes)m.count=0},
    place(tree,d,detail){
      put(meshes[0],tree.base);
      if(!detail || d>75 || tree.floor>1) return;
      put(meshes[1+tree.floor],tree.base);
    },
    end(){
      for(const m of meshes){
        m.visible=m.count>0;
        if(!m.visible)continue;
        m.instanceMatrix.clearUpdateRanges();
        m.instanceMatrix.addUpdateRange(0,m.count*16);
        m.instanceMatrix.needsUpdate=true;
      }
    },
  };
}
