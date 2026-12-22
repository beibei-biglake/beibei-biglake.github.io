import {powerAt,sprayContact} from './airborne.js';
import * as T from '../vendor/three.module.min.js';
import {terrainHeight} from './snow-contact.js';
import {ResortMesh,steel,backlit,frost} from './resort-mesh.js';

// Model origin is on the base plate. The 20 nozzles form a circle around
// local +Z, pitched 20.6 degrees up. All units in metres.
export const barrel={y:2.994,z:.867,radius:.622,sine:.352,cosine:.936};

export function netClearance(world,x,z){
  let best=Infinity;
  for(const p of world.queryNearbyNets(x,z)){
    const dx=p.x2-p.x1,dz=p.z2-p.z1;
    const t=T.MathUtils.clamp(((x-p.x1)*dx+(z-p.z1)*dz)/Math.max(.001,dx*dx+dz*dz),0,1);
    best=Math.min(best,(x-p.x1-t*dx)**2+(z-p.z1-t*dz)**2);
  }
  return Math.sqrt(best);
}

export function surveySnowmakers(world,obstructed,pylons=[]){
  const machines=[];
  const reference={manifest:world.manifest,getHeight:world.getHeight,renderHeight:world.renderHeight};
  const h=(x,z,step)=>terrainHeight(reference,x,z,step);
  const blocked=obstructed||((x,z,r)=>world.queryNearbyTrees(x,z,r).length>0);
  function site(x,z,dx,dz){
    if(world.getSurfaceInfo(x,z).piste>.095||blocked(x,z,2.65))return false;
    if(netClearance(world,x,z)<1.56)return false;
    if(pylons.some(p=>(p.x-x)**2+(p.z-z)**2<5**2))return false;
    if(world.junctions.some(p=>(p.x-x)**2+(p.z-z)**2<14**2))return false;
    if(world.liftExits.some(p=>(p.stationX-x)**2+(p.stationZ-z)**2<23**2))return false;
    if(machines.some(p=>(p.x-x)**2+(p.z-z)**2<52**2))return false;
    if(blocked(x+dx*3.1,z+dz*3.1,2.4))return false;
    for(const step of [8,16,1024/48,32]){
      const y=h(x,z,step);
      const tilt=Math.hypot(h(x+.9,z,step)-h(x-.9,z,step),h(x,z+.9,step)-h(x,z-.9,step));
      if(tilt>1.24||Math.abs(y-world.getHeight(x,z))>1.92)return false;
      if(h(x+dx*9,z+dz*9,step)-y>2.23)return false;
    }
    return true;
  }
  for(const tr of world.featuredTrails){
    if(tr.isPark||tr.points.length<3)continue;
    let walked=0,at=92,number=0,seq=0;
    for(let i=1;i<tr.points.length;i++){
      const a=tr.points[i-1],b=tr.points[i];
      const length=Math.hypot(b[0]-a[0],b[2]-a[2]);
      walked+=length;
      if(walked<at||length<.01)continue;
      const u=(b[0]-a[0])/length,v=(b[2]-a[2])/length;
      const side=seq++%2===0?1:-1;
      const centerX=b[0]+(at-walked)*u,centerZ=b[2]+(at-walked)*v;
      at+=151;
      search:for(const along of [0,7,-7,14,-14,21,-21]){
        for(const sign of [side,-side]){
          const yaw=Math.atan2(v*sign+u*.47,-u*sign+v*.47);
          const dx=Math.sin(yaw),dz=Math.cos(yaw);
          for(const margin of [3.36,4.84,6.25]){
            const x=centerX+u*along-v*sign*(tr.halfWidth+margin);
            const z=centerZ+v*along+u*sign*(tr.halfWidth+margin);
            if(!site(x,z,dx,dz))continue;
            const item={x,y:0,z,yaw,dx,dz,trail:tr.id,index:machines.length,number:number++,
              matrix:new T.Matrix4(),nozzle:new T.Vector3(),jet:new T.Vector3()};
            machines.push(item);
            break search;
          }
        }
      }
    }
  }
  return machines;
}

export function fitSnowmakers(world,machines){
  for(const g of machines){
    const h=world.snowHeight;
    const {x,z,dx,dz}=g;
    const level=Math.max(h(x,z),h(x-.62,z),h(x+.62,z),h(x,z-.62),h(x,z+.62));
    g.y=level-.067;
    g.matrix.makeRotationY(g.yaw).setPosition(x,g.y,z);
    g.nozzle.set(x+barrel.z*dx,g.y+barrel.y,z+barrel.z*dz);
    g.jet.set(dx*barrel.cosine,barrel.sine,dz*barrel.cosine).normalize();
    g.contact=sprayContact(world,g);
  }
}

function pedestal(uniforms){
  const m=new ResortMesh('Snowmaking skid',uniforms);
  const dark=steel(0x27323c),metal=steel(0x899aa4),hose=0x191f29;
  m.post(0,-1.094,.042,.661,2.276,dark,.95,20);
  m.post(0,.08,.04,.728,.091,metal,.977,20);
  for(let n=0;n<8;n++){
    m.at(0,0,.041,n*Math.PI/4,()=>{
      m.post(0,.146,.619,.038,.052,dark,1,6);
      m.box(0,.221,.535,.131,.045,.036,0xabb5bb);
    });
  }
  m.box(0,.91,-.563,.552,.636,.229,dark);
  m.box(0,.91,-.684,.484,.564,.043,metal);
  m.box(0,.97,-.713,.366,.179,.016,0x142940);
  m.box(0,.967,-.724,.264,.047,.009,backlit(0x38bfad));
  for(const sign of [-1,1]){
    m.box(sign*.118,.789,-.737,.056,.052,.068,sign<0?0xe04622:0x32403f);
    const points=[
      [sign*.19,.65,-.604],[sign*.353,.433,-.686],[sign*.603,.522,-.609],
      [sign*.629,1.29,-.314],[sign*.446,1.694,-.313],[sign*.661,1.984,-.322],
      [sign*.815,2.431,-.209],[sign*.812,2.662,.029],
    ];
    const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    m.shape(new T.TubeGeometry(curve,25,.043,6),hose);
    const c=curve.getPoint(.51);
    m.post(c.x,c.y,c.z,.064,.117,metal,1,8);
    m.box(sign*.785,2.707,.029,.069,.249,.248,dark);
    m.box(sign*.892,2.706,.029,.037,.098,.119,metal);
  }
  const ring=new T.TorusGeometry(.557,.018,6,40);
  ring.rotateX(-Math.asin(barrel.sine));ring.translate(0,barrel.y-.018,barrel.z-.046);
  m.shape(ring,metal);
  // The beacon and the small work lamp sit outside the fan housing.
  m.beam([.688,2.708,.043],[1.024,2.963,-.04],.073,.064,dark);
  m.post(1.024,3.049,-.04,.069,.213,metal);
  m.post(1.024,3.143,-.04,.085,.148,backlit(0xff8a21),.804);
  m.ball(1.024,3.225,-.04,.07,.027,.07,frost);
  m.box(.846,2.364,.121,.232,.118,.128,dark,-.18);
  m.box(.846,2.379,.192,.206,.079,.025,backlit(0xffefbc),-.18);
  return m.build().children[0];
}

function rotor(uniforms){
  const m=new ResortMesh('Impeller',uniforms);
  for(let j=0;j<9;j++){
    m.at(0,0,0,0,()=>{
      m.box(.31,0,0,.397,.106,.021,steel(0x425965),.418,0,.214);
      m.box(.464,.034,.01,.069,.103,.026,steel(0x768594),.418,0,.214);
    },j*2*Math.PI/9);
  }
  m.post(0,0,.017,.147,.122,steel(0x96aeba),.79,16,Math.PI/2);
  m.post(0,0,.083,.047,.052,steel(0x15232f),1,8,Math.PI/2);
  return m.build().children[0];
}

export function createSnowmaking(world,parts,uniforms,forest,lifts,snow){
  const group=new T.Group();
  group.name='Snowmaking';
  const guns=parts?.length ? surveySnowmakers(world,forest.obstructed,lifts.pylons):[];
  const refit=()=>fitSnowmakers(world,guns);
  refit();
  if(!guns.length)return {group,guns,refit,select(){}};
  function batch({geometry,material},name){
    const b=new T.InstancedMesh(geometry,material,guns.length);
    b.name=name;
    b.frustumCulled=false;
    b.castShadow=b.receiveShadow=true;
    b.instanceMatrix.setUsage(T.DynamicDrawUsage);
    b.count=0;
    group.add(b);
    return b;
  }
  const units=parts.map(part=>{
    const material=part.material.clone();
    material.customProgramCacheKey=()=>'snowmaking-light-v1';
    material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms);
      shader.vertexShader='varying vec3 vPump;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvPump=position;');
      shader.fragmentShader='varying vec3 vPump;uniform float uDawn,uNight;\n'+shader.fragmentShader
        .replace('#include <opaque_fragment>',`
          float ring=dot(vPump-vec3(0.,2.994,.867),vec3(0.,.352,.936));
          vec3 lamp=mix(vec3(.123,.201,.33),vec3(.62,.398,.188),smoothstep(1.76,3.42,vPump.y));
          outgoingLight+=diffuseColor.rgb*(.048+lamp*(.77*uNight+.191*uDawn));
          outgoingLight+=vec3(.362,.327,.204)*smoothstep(-.071,.007,ring)*uNight;
          #include <opaque_fragment>
        `);
    };
    return batch({geometry:part.geometry,material},'snow-guns');
  });
  const feet=batch(pedestal(uniforms),'Hydraulics and footing');
  const fans=batch(rotor(uniforms),'Fan impellers');
  fans.castShadow=false;
  const rotation=new T.Matrix4(),pose=new T.Matrix4();
  const axis=new T.Matrix4().makeRotationX(-Math.asin(barrel.sine));
  axis.setPosition(0,barrel.y-.015,barrel.z-.04);
  const list=[...units,feet,fans];
  const bounds=new T.Sphere(new T.Vector3(),3.21);
  function select(eye,frustum,time,segments){
    for(const part of list)part.count=0;
    const range=segments>=64?752:426;
    const feetMap=snow.uniforms.uGunFoot.value;
    for(const spot of feetMap)spot.w=0;
    let nearby=0;
    for(const g of guns){
      bounds.center.set(g.x,g.y+1.62,g.z);
      const d2=bounds.center.distanceToSquared(eye);
      if(d2<79**2 && nearby<feetMap.length){
        const contact=g.contact.point;
        const fade=1.-T.MathUtils.smoothstep(Math.sqrt(d2),44,79);
        feetMap[nearby].set(g.x,g.z,powerAt(g,uniforms),fade);
        snow.uniforms.uGunRime.value[nearby++].set(contact.x,contact.z,g.dx,g.dz);
      }
      if(d2>range*range||(d2>128**2&&!frustum.intersectsSphere(bounds)))continue;
      for(const b of units)b.setMatrixAt(b.count++,g.matrix);
      if(d2<123**2)feet.setMatrixAt(feet.count++,g.matrix);
      if(d2<63**2){
        const spin=powerAt(g,uniforms)>0?time*11.826:0;
        pose.multiplyMatrices(g.matrix,axis).multiply(rotation.makeRotationZ(spin+g.index));
        fans.setMatrixAt(fans.count++,pose);
      }
    }
    for(const part of list){
      part.visible=!!part.count;
      if(!part.count)continue;
      part.instanceMatrix.clearUpdateRanges();
      part.instanceMatrix.addUpdateRange(0,part.count*16);
      part.instanceMatrix.needsUpdate=true;
    }
  }
  return {group,guns,refit,select};
}
