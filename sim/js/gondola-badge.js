import * as T from '../vendor/three.module.min.js';

// One atlas for the wordmark, door warnings and the actual line and car
// numbers. The serial follows the cabin as it changes instancing slots.
const W=2048, head=288, strideX=128, strideY=72, cols=W/strideX;
function graphics(fleet,height) {
  if(typeof document==='undefined')return new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  const c=document.createElement('canvas');
  c.width=W;c.height=height;
  const p=c.getContext('2d');
  p.fillStyle='#fffdef';
  p.save();
  p.translate(27,32);
  // Three slopes and a negative-space ski track under the wordmark.
  const facet=points=>{
    p.beginPath();
    points.forEach(([x,y])=>p.lineTo(x,y));
    p.closePath();p.fill();
  };
  facet([[0,188],[122,17],[151,56],[125,95],[100,85],[61,150]]);
  facet([[75,173],[183,0],[273,156],[213,123],[179,71],[138,149]]);
  facet([[3,209],[57,171],[164,159],[231,150],[283,171],[178,176],[95,188]]);
  p.font='900 132px "Microsoft YaHei", sans-serif';
  p.textBaseline='alphabetic';
  p.fillText('北大湖',308,124);
  p.font='bold 51px Arial,sans-serif';
  p.fillText('B E I D A H U',319,199,380);
  p.restore();
  p.fillStyle='#fff8db';
  p.font='900 111px Arial,sans-serif';
  p.fillText('B E I D A H U',797,138,684);
  p.fillStyle='#efd34e';
  p.fillRect(1598,33,425,181);
  p.fillStyle='#192637';
  facet([[1610,186],[1673,58],[1736,186]]);
  p.font='bold 66px Arial';p.fillStyle='#fee055';p.fillText('!',1661,165);
  p.textAlign='center';p.fillStyle='#1c2536';
  p.font='bold 44px "Microsoft YaHei", sans-serif';p.fillText('请勿倚靠',1875,115,248);
  p.font='bold 29px Arial';p.fillText('DO NOT LEAN',1875,165);
  p.textBaseline='middle';
  for(const [i,car] of fleet.entries()){
    const x=(i%cols)*strideX,y=head+Math.floor(i/cols)*strideY;
    const code=car.route.name.replace('索','');
    p.fillStyle='#fff6dd';
    p.beginPath();p.roundRect(x+6,y+7,116,58,11);p.fill();
    p.fillStyle='#142734';
    p.beginPath();p.roundRect(x+10,y+11,108,50,8);p.fill();
    p.fillStyle='#fff9e3';
    p.font='bold 38px Arial,"Microsoft YaHei"';
    p.fillText(code+' '+String(car.id+1).padStart(2,'0'),x+64,y+39,96);
  }
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=8;
  return tex;
}

function badgeGeometry(h,count,chair=false){
  const xyz=[],uv=[],n=[],idx=[],number=[];
  const v=new T.Vector3();
  function glue(yaw,x,y,z,w,height,l,top,r,b,serial=0){
    const i=number.length;
    const normal=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw));
    for(const [a,c] of [[0,0],[1,0],[0,1],[1,1]]){
      v.set(x+w*(a-.5)*Math.cos(yaw),y+height*(c-.5),z-w*(a-.5)*Math.sin(yaw));
      xyz.push(...v.toArray());n.push(...normal.toArray());number.push(serial);
      uv.push((a?r:l)/W,1-(c?top:b)/h);
    }
    idx.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  if(chair){
    glue(Math.PI,0,1.135,-.619,.894,.312,0,0,778,271);
    glue(Math.PI,-.862,1.135,-.619,.358,.201,0,head,128,head+72,1);
    glue(0,0,2.272,-.42,.391,.218,0,head,128,head+72,1);
  }else{
    for(const side of [-1,1]){
      const theta=side<0?Math.PI:0;
      glue(theta,0,.391,side*1.067,.753,.262,0,0,778,271);
      glue(theta,-.578*side,.449,side*1.064,.242,.136,0,head,128,head+72,1);
    }
    glue(Math.PI/2,1.172,.405,-.334,.419,.087,778,24,1510,170);
    glue(Math.PI/2,1.172,.412,.347,.303,.171,0,head,128,head+72,1);
    glue(-Math.PI/2,-1.177,.955,-.353,.228,.101,1587,24,2036,224);
    glue(-Math.PI/2,-1.177,.955,.354,.181,.102,0,head,128,head+72,1);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('numbered',new T.Float32BufferAttribute(number,1));
  geo.setAttribute('serialLocation',new T.InstancedBufferAttribute(new Float32Array(count*2),2));
  geo.setIndex(idx);
  return geo;
}

export function badges(fleet,light,add){
  const h=head+Math.ceil(fleet.length/cols)*strideY;
  const map=graphics(fleet,h);
  const geo=badgeGeometry(h,fleet.length);
  const mat=new T.MeshStandardMaterial({map,alphaTest:.29,roughness:.56});
  mat.customProgramCacheKey=()=>'cabin-numbers';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,light);
    shader.vertexShader='attribute float numbered; attribute vec2 serialLocation;\n'+shader.vertexShader
      .replace('#include <uv_vertex>',`
        #include <uv_vertex>
        vMapUv+=numbered*serialLocation;
      `);
    shader.fragmentShader='uniform float uNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight+=diffuseColor.rgb*(.268+.316*uNight);
      #include <opaque_fragment>
    `);
  };
  fleet.forEach((car,k)=>{car.badge=k;});
  const numbers=(geometry,n,name)=>{
    const mesh=add(geometry,mat,n,name);
    mesh.castShadow=false;
    const locations=geometry.attributes.serialLocation;
    locations.setUsage(T.DynamicDrawUsage);
    return {mesh,locations};
  };
  const count=fleet.filter(c=>c.route.chair).length;
  const cabins=numbers(geo,fleet.length,'Car numbers');
  const chairs=count&&numbers(badgeGeometry(h,count,true),count,'Chair numbers');
  return car=>{
    const {mesh,locations}=car.route.chair?chairs:cabins;
    const i=car.badge;
    locations.setXY(mesh.count,i%cols/cols,-Math.floor(i/cols)*strideY/h);
    if(!mesh.count)locations.needsUpdate=true;
    mesh.setMatrixAt(mesh.count++,car.matrix);
  };
}
