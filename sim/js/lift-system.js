import * as T from '../vendor/three.module.min.js';
import {liftRoutes,rideLift,cabinPivot,wheelRadius,swayFactor} from './lift-path.js';
import { gondolas, parkedCabins } from './gondolas.js';
import { supports } from './lift-support.js';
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
      m.box(0,.081,3.317,.674,.328,.231,dark);
      m.box(0,.284,3.337,.666,.086,.229,pale);
      if(i%4===0)m.box(0,.049,1.874,.212,.26,2.731,dark);
    });
  }
  m.post(0,-.244,0,.512,1.265,dark);
  for(let i=0;i<16;i++)m.at(0,0,0,i*Math.PI/8,()=>{
    m.box(0,.429,2.146,.069,.097,2.37,dark);
    m.box(0,.468,3.32,.113,.113,.095,i%2===0?backlit(0xe23b2a):frost);
  });
  return m.build().children[0];
}

function pylonMaterial(uniforms){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.14});
  mat.customProgramCacheKey=()=>'lift-towers-4';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='attribute vec3 stock; varying float beacon;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        beacon=1.-step(.5,abs(stock.z-4.));
      `);
    shader.fragmentShader='uniform float uNight; varying float beacon;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float rim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);
        vec3 n=normal*mat3(viewMatrix);
        vec3 bounce=vec3(.184,.252,.369)*(.68-.34*n.y);
        outgoingLight+=diffuseColor.rgb*bounce*(.57+.39*uNight);
        outgoingLight+=vec3(.039,.055,.087)*rim*(.61+.38*uNight);
        outgoingLight+=diffuseColor.rgb*beacon*(1.14+1.72*uNight);
        #include <opaque_fragment>
      `)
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

export function createLiftSystem(scene,world,slots,uniforms,weather){
  const routes=liftRoutes(world);
  const group=new T.Group();
  group.name='Mountain lifts';
  group.add(cableMesh(routes,uniforms));
  const pylons=routes.flatMap(r=>r.towers);
  for(const route of routes){
    route.clock={time:0};
    for(const t of route.towers)t.clock=route.clock;
  }
  const cars=routes.flatMap((route,j)=>Array.from({length:route.cars},(_,i)=>({
    route,phase:route.seconds*((i+.29+(j*.376)%1)/route.cars),
    id:i,grip:new T.Vector3(),dir:new T.Vector3(),matrix:new T.Matrix4(),
    clamp:new T.Matrix4(),roll:0,pitch:0,sway:0,surge:0,speed:0,
  })));
  const steelwork=pylonMaterial(uniforms);
  const batches=[];
  function add(geometry,material,capacity,name){
    const mesh=batch(group,geometry,material,capacity,name);
    batches.push(mesh);
    return mesh;
  }
  const towers=supports(routes,add,steelwork);
  const wheel=wheelHead(uniforms);
  const wheelMesh=add(wheel.geometry,wheel.material,routes.length*2,'Return wheels');
  const parked=parkedCabins(world,routes);
  const fleet=cars.concat(parked);
  const vehicles=gondolas(world,uniforms,weather,add,fleet,slots,steelwork);
  const unit=new T.Vector3(1,1,1),q=new T.Quaternion(),e=new T.Euler(),v=new T.Vector3();
  const wheelTurn=new T.Matrix4(),hub=new T.Matrix4();
  const stats={cars:0,pylons:0,routeCount:routes.length};
  const vp=new T.Matrix4(),frustum=new T.Frustum(),sphere=new T.Sphere();
  const eye=new T.Vector3();
  let seconds=0,lastRender=0;
  function update(dt,t,ride=null){
    seconds+=Math.max(0,dt);
    // The observation ride controls only its own rope. Other lines and
    // weather keep their normal time, even during a scrub or pause.
    for(const route of routes){
      route.clock.time=ride?.route===route?ride.time-ride.car.phase:seconds;
    }
    for(let i=0;i<cars.length;i++){
      const c=cars[i];
      const time=c===ride?.car?ride.time:c.route.clock.time+c.phase;
      const curve=rideLift(c.route,time,c.grip,c.dir,c);
      const yaw=Math.atan2(c.dir.x,c.dir.z);
      // A detachable grip runs parallel to the rope. The lower body is
      // suspended below a pivot and does not tip with the incline.
      const grade=Math.asin(T.MathUtils.clamp(c.dir.y,-1,1));
      c.clamp.makeRotationFromEuler(e.set(-grade,yaw,0,'YXZ')).setPosition(c.grip);
      const wind=.018*Math.sin(t*1.52+i*.688)+.012*Math.sin(t*.631+c.grip.z*.015);
      const desired=wind-.047*curve;
      const fore=.008*Math.sin(t*1.42+i*.376)+T.MathUtils.clamp(c.accel*.049,-.057,.057);
      if(dt<=0||dt>.18||(ride?.skip&&c.route===ride.route)){
        c.roll=desired;c.pitch=fore;c.sway=c.surge=0;
      }else{
        const k=Math.min(dt,.053);
        c.sway+=(4.23*(desired-c.roll)-1.257*c.sway)*k;
        c.surge+=(4.88*(fore-c.pitch)-1.428*c.surge)*k;
        c.roll+=c.sway*k;
        c.pitch+=c.surge*k;
      }
      // Platform guide rollers hold the carrier level while boarding.
      const damp=swayFactor(c.route,c.speed);
      q.setFromEuler(e.set(c.pitch*damp,yaw,c.roll*damp,'YXZ'));
      v.set(0,-cabinPivot,0).applyQuaternion(q).add(c.grip);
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
      if(!visible(t.center,t.crossing?26:t.anchor-t.center.y+(t.wheel?5:3),shadows))continue;
      towers.put(t,eye,t.clock.time);
      if(t.wheel){
        wheelTurn.makeRotationY(t.clock.time*1.37/wheelRadius);
        wheelMesh.setMatrixAt(wheelMesh.count++,hub.multiplyMatrices(t.wheel,wheelTurn));
      }
    }
    vehicles.begin();
    for(const c of fleet){
      if(!visible(c.grip,5.36,shadows))continue;
      vehicles.put(c,eye,seconds);
    }
    vehicles.finish(seconds-lastRender);
    lastRender=seconds;
    for(const b of batches){
      b.visible=b.count>0;
      if(!b.visible)continue;
      const buf=b.instanceMatrix;
      buf.clearUpdateRanges();buf.addUpdateRange(0,16*b.count);
      buf.needsUpdate=true;
    }
    stats.cars=vehicles.count;
    stats.near=vehicles.near;
    stats.pylons=towers.count();
  }
  scene.add(group);
  const previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,renderScene,camera,...rest){
    previous.call(this,renderer,renderScene,camera,...rest);
    select(camera,renderer.shadowMap.enabled);
  };
  update(0,0);
  return {routes,cars,parked,stats,group,pylons,select,update};
}
