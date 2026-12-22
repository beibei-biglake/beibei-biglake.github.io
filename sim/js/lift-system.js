import * as T from '../vendor/three.module.min.js';
import {liftRoutes,rideLift} from './lift-path.js';
import {ResortMesh,steel,backlit,frost} from './resort-mesh.js';

// All haul ropes share a single mesh. Expand in view space with a subpixel
// fade so a distant cable has a fine silhouette without breaking into dots.
function cableMesh(routes,uniforms){
  const pos=[],dir=[],sign=[],indices=[];
  for(const line of routes){
    let k=pos.length/3;
    for(let i=0;i<line.path.length;i++){
      const {point,direction}=line.path[i];
      for(const s of [-1,1]){
        pos.push(point.x,point.y,point.z);
        dir.push(direction.x,direction.y,direction.z);
        sign.push(s);
      }
      if(i)indices.push(k-2,k-1,k,k-1,k+1,k);
      k+=2;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('rope',new T.Float32BufferAttribute(dir,3));
  geo.setAttribute('bank',new T.Float32BufferAttribute(sign,1));
  geo.setIndex(indices);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{...uniforms,resolution:{value:new T.Vector2(800,600)}},
    vertexShader:`
      attribute vec3 rope;
      attribute float bank;
      uniform vec2 resolution;
      varying float across,alpha,d;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        vec3 tangent=mat3(modelViewMatrix)*rope;
        vec2 screen=tangent.xy*p.z-p.xy*tangent.z;
        vec2 n=normalize(vec2(-screen.y,screen.x)+vec2(.000001));
        d=length(p.xyz);
        float r=.0165*projectionMatrix[1][1]*resolution.y/max(.12,-p.z);
        float halfWidth=max(.88,r+.56);
        across=bank;
        alpha=min(1.,r*.96+.32)*(1.-smoothstep(207.,514.,d));
        p=projectionMatrix*p;
        p.xy+=n*bank*halfWidth*2.*p.w/resolution;
        gl_Position=p;
      }`,
    fragmentShader:`
      varying float across,alpha,d;
      uniform float uNight;
      void main(){
        float a=alpha*(1.-smoothstep(.2,1.,abs(across)));
        if(a<.005)discard;
        vec3 col=mix(vec3(.067,.107,.146),vec3(.31,.419,.526),smoothstep(125.,460.,d));
        gl_FragColor=vec4(col*(1.-uNight*.63),a);
      }`,
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geo,material);
  mesh.name='Haul ropes';
  mesh.onBeforeRender=renderer=>{renderer.getDrawingBufferSize(material.uniforms.resolution.value)};
  return mesh;
}

function wheelHead(uniforms){
  const m=new ResortMesh('Return sheave',uniforms);
  const dark=steel(0x344755),pale=steel(0x9fadb3);
  m.post(0,.195,0,.692,1.014,dark);
  m.post(0,.571,0,1.086,.297,pale);
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    m.at(0,0,0,a,()=>{
      m.box(0,.081,3.362,.719,.328,.279,dark);
      m.box(0,.284,3.381,.708,.086,.313,pale);
      if(i%4===0)m.box(0,.049,1.874,.212,.26,2.731,dark);
    });
  }
  m.box(0,.885,0,7.945,.449,1.624,dark);
  m.box(0,1.161,0,7.92,.153,1.751,frost);
  for(const side of [-1,1])m.box(side*3.732,.882,0,.506,.48,1.667,backlit(0xd73427));
  return m.build().children[0];
}

function pylonMaterial(uniforms){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.14});
  mat.customProgramCacheKey=()=>'lift-towers-3';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader='uniform float uNight;\n'+shader.fragmentShader
      .replace('#include <fog_fragment>',`
        #include <fog_fragment>
        float farTower=smoothstep(440.,1270.,length(vViewPosition));
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,.66*farTower);
      `);
  };
  return mat;
}

function batch(group,geo,mat,capacity,name){
  const inst=new T.InstancedMesh(geo,mat,Math.max(1,capacity));
  inst.name=name;
  inst.frustumCulled=false;
  inst.castShadow=inst.receiveShadow=true;
  inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
  inst.count=0;
  group.add(inst);
  return inst;
}

function fallbackTower(){
  const m=new ResortMesh('support',{});
  m.post(0,8,0,.714,16,steel(0x61768c),.639);
  m.box(0,15.33,0,8.1,.624,.877,steel(0x405a71));
  m.post(0,1.19,0,1.097,2.49,0xe87528,.967);
  return [{geometry:m.solid.compile()}];
}

export function createLiftSystem(scene,world,slots,uniforms,paint){
  const routes=liftRoutes(world);
  const group=new T.Group();
  group.name='Mountain lifts';
  group.add(cableMesh(routes,uniforms));
  const pylons=routes.flatMap(r=>r.towers);
  const cars=routes.flatMap((route,j)=>Array.from({length:route.cars},(_,i)=>({
    route,phase:route.seconds*((i+.29+(j*.376)%1)/route.cars),
    grip:new T.Vector3(),dir:new T.Vector3(),matrix:new T.Matrix4(),
  })));
  const steelwork=pylonMaterial(uniforms);
  const towerMeshes=(slots?.liftTowerParts||fallbackTower()).map(p=>batch(group,p.geometry,steelwork,pylons.length,'Pylons'));
  const wheel=wheelHead(uniforms);
  const wheelMesh=batch(group,wheel.geometry,wheel.material,routes.length*2,'Return wheels');
  const fallback=new T.BoxGeometry(2.22,2.11,1.907).translate(0,1.055,0);
  const vehicles=slots?.liftCabinParts?.length?
    slots.liftCabinParts.map(p=>batch(group,p.geometry,paint,cars.length,'Aerial cabins')):
    [batch(group,fallback,new T.MeshStandardMaterial({color:0xc72234}),cars.length,'Fallback cabins')];
  const batches=[...towerMeshes,wheelMesh,...vehicles];
  const unit=new T.Vector3(1,1,1),q=new T.Quaternion(),e=new T.Euler(),v=new T.Vector3();
  for(const line of routes){
    for(const t of line.towers){
      const height=t.anchor-t.foot;
      t.matrix=new T.Matrix4().makeRotationY(t.yaw);
      t.matrix.scale(v.set(1,height/15.8,1)).setPosition(t.x,t.foot,t.z);
      t.center=new T.Vector3(t.x,t.foot+height*.5,t.z);
      if(t===line.towers[0]||t===line.towers.at(-1)){
        t.wheel=new T.Matrix4().makeRotationY(t.yaw).setPosition(t.x,t.anchor,t.z);
      }
    }
  }
  const stats={cars:0,pylons:0,routeCount:routes.length};
  const vp=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere();
  const eye=new T.Vector3();
  let seconds=0;
  function update(dt,t){
    seconds+=Math.max(0,dt);
    for(let i=0;i<cars.length;i++){
      const c=cars[i];
      const curve=rideLift(c.route,seconds+c.phase,c.grip,c.dir);
      const yaw=Math.atan2(c.dir.x,c.dir.z);
      const roll=.024*Math.sin(t*1.754+i*.688)+.011*Math.sin(t*.631+c.grip.z*.015)-.047*curve;
      const pitch=.011*Math.sin(t*1.42+i*.376);
      q.setFromEuler(e.set(pitch,yaw,roll,'YXZ'));
      // Pendulum pivot is the grip at y=2.90 in the GLB, never its floor.
      v.set(0,-2.9,0).applyQuaternion(q).add(c.grip);
      c.matrix.compose(v,q,unit);
    }
  }
  function visible(position,radius,shadow){
    const d2=eye.distanceToSquared(position);
    if(shadow&&d2<148**2)return true;
    if(d2>1750**2&&eye.y<2300)return false;
    sphere.center.copy(position);sphere.radius=radius;
    return frustum.intersectsSphere(sphere);
  }
  function select(camera,shadows){
    eye.setFromMatrixPosition(camera.matrixWorld);
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    for(const b of batches)b.count=0;
    for(const t of pylons){
      if(!visible(t.center,t.anchor-t.center.y+3,shadows))continue;
      for(const b of towerMeshes)b.setMatrixAt(b.count++,t.matrix);
      if(t.wheel)wheelMesh.setMatrixAt(wheelMesh.count++,t.wheel);
    }
    for(const c of cars){
      if(!visible(c.grip,3.9,shadows))continue;
      for(const b of vehicles)b.setMatrixAt(b.count++,c.matrix);
    }
    for(const b of batches){
      b.visible=b.count>0;
      if(!b.visible)continue;
      const buf=b.instanceMatrix;
      buf.clearUpdateRanges();buf.addUpdateRange(0,16*b.count);
      buf.needsUpdate=true;
    }
    stats.cars=vehicles[0].count;
    stats.pylons=towerMeshes[0].count;
  }
  scene.add(group);
  const previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,renderScene,camera,...rest){
    previous.call(this,renderer,renderScene,camera,...rest);
    select(camera,renderer.shadowMap.enabled);
  };
  update(0,0);
  return {routes,cars,stats,group,pylons,select,update};
}
