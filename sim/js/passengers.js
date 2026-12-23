import * as T from '../vendor/three.module.min.js';
import {chairSeat} from './chairlift.js';
import {seatGesture,sleeveSkin,gestureShader} from './seat-gestures.js';
import {terrainReflection} from './visor-probe.js';
import {dressCrowd,wardrobeFor} from './npc-wardrobe.js';

const point=(x,y,z)=>new T.Vector3(x,y,z);
const xAxis=point(1,0,0);

// A seated rest pose in the cabin's coordinate system. All pivots are
// taken from the authored bind, so this also works after changing boards
// or attaching moving ski poles to the player's skeleton.
export function seatedPose(source,geometry){
  const {bones,boneInverses}=source.skeleton;
  const hips=point(0,.791,0);
  const bind={},joints={};
  const unit=point(1,1,1);
  const torso=new T.Quaternion().setFromAxisAngle(xAxis,-.346);
  const tilt=new T.Quaternion().setFromAxisAngle(xAxis,-.097);
  const identity=new T.Quaternion();
  for(let i=0;i<bones.length;i++){
    bind[bones[i].name]=new T.Vector3().setFromMatrixPosition(boneInverses[i].clone().invert());
  }
  function move(key,target,rotation){
    joints[key]=new T.Matrix4().compose(target,rotation,unit)
      .multiply(new T.Matrix4().makeTranslation(...bind[key].clone().negate().toArray()));
  }
  function aim(from,to,root,goal){
    const direction=bind[to].clone().sub(bind[from]);
    const reach=direction.length();
    const axis=goal.clone().sub(root).normalize();
    const q=new T.Quaternion().setFromUnitVectors(direction.normalize(),axis);
    move(from,root,q);
    return root.clone().addScaledVector(axis,reach);
  }
  move('hips',hips,torso);
  const pivot=key=>bind[key].clone().applyMatrix4(joints.hips);
  move('head',pivot('head'),tilt);
  for(const side of [-1,1]){
    const suffix=side>0?'_L':'_R';
    const thigh='thigh'+suffix,shin='shin'+suffix,shoe='foot'+suffix;
    const knee=aim(thigh,shin,pivot(thigh),point(side*.166,.734,.39));
    const ankle=aim(shin,shoe,knee,point(side*.149,.367,.446));
    ankle.y+=.017;
    move(shoe,ankle,identity);
    joints['knee_pad'+suffix]=joints[shin];
    const arm='upper_arm'+suffix,fore='forearm'+suffix,glove='hand'+suffix;
    const elbow=aim(arm,fore,pivot(arm),point(side*.209,.976,.096));
    aim(fore,glove,elbow,point(side*.108,.923,.348));
    joints[glove]=joints['fingers'+suffix]=joints['thumb'+suffix]=joints[fore];
    joints['elbow_pad'+suffix]=joints[fore];
  }
  return bakeGuest(source,geometry,joints);
}

// Both seated passengers and visitors at the finish share this reduced
// skin. Remove bindings, boards and packs before baking the rest pose.
export function bakeGuest(source,g,joints){
  const {bones}=source.skeleton;
  const {position,normal,skinIndex,skinWeight,color,_kit}=g.attributes;
  const matrices=bones.map(b=>joints[b.name]||joints.hips);
  const out=new T.BufferGeometry();
  const p=[],n=[],ids=[],kit=[],inks=[];
  const map=new Int32Array(position.count).fill(-1);
  const v=point(),q=point(),vec=point();
  const ns=matrices.map(m=>new T.Matrix3().setFromMatrix4(m));
  for(let i=0;i<position.count;i++){
    const part=Math.round(_kit.getW(i)*255);
    if(part===1||part===3||part===8||part>=10)continue;
    map[i]=p.length/3;
    v.set(0,0,0);q.set(0,0,0);
    for(let k=0;k<4;k++){
      const w=skinWeight.getComponent(i,k);
      if(!w)break;
      const j=skinIndex.getComponent(i,k);
      v.addScaledVector(vec.fromBufferAttribute(position,i).applyMatrix4(matrices[j]),w);
      q.addScaledVector(vec.fromBufferAttribute(normal,i).applyMatrix3(ns[j]),w);
    }
    if(part===9)v.z+=.076;
    q.normalize();
    p.push(v.x,v.y,v.z);
    n.push(q.x,q.y,q.z);
    for(let k=0;k<4;k++){
      kit.push(Math.round(_kit.getComponent(i,k)*255));
      inks.push(Math.round(color.getComponent(i,k)*65535));
    }
  }
  const ix=g.index.array;
  for(let i=0;i<ix.length;i+=3){
    const a=map[ix[i]],b=map[ix[i+1]],c=map[ix[i+2]];
    if(a>=0&&b>=0&&c>=0)ids.push(a,b,c);
  }
  out.setAttribute('position',new T.Float32BufferAttribute(p,3));
  out.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  out.setAttribute('color',new T.Uint16BufferAttribute(inks,4,true));
  out.setAttribute('_kit',new T.Uint8BufferAttribute(kit,4,true));
  out.setAttribute('sleeve',sleeveSkin(bones,g,map,p.length/3));
  out.setIndex(ids);
  out.computeBoundingBox();
  return out;
}

const seatedTurn=`
  float phase=fit3.a;
  float gaze=sin(phase*1.79);
  float target=sin(uRide*.69+phase*3.3);
  float look=.89*gaze+.463*smoothstep(-.54,.75,target)*sin(phase+uRide*1.41);
  float lift=.047*sin(phase*3.4+uRide*.721);
  float head=float(abs(_kit.w*255.-7.)<.5);
  float torso=smoothstep(.85,1.45,position.y);
  float yaw=look*head+.055*torso*sin(uRide*.628+phase);
  float greet=smoothstep(.26,.538,abs(movement.x));
  yaw=mix(yaw,-.262,greet*head);
  float nod=(lift+.087*greet)*head;
  mat2 tilt=mat2(cos(nod),sin(nod),-sin(nod),cos(nod));
  mat2 glance=mat2(cos(yaw),-sin(yaw),sin(yaw),cos(yaw));
`;

function passengerBatch(geometry,count,add,light,probe,clock,name){
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.74});
  const mesh=add(geometry,mat,count,name);
  const assign=dressCrowd(mesh,new Array(count),light.uNight,false);
  const movement=new T.InstancedBufferAttribute(new Float32Array(count*4),4);
  movement.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('movement',movement);
  const control=new T.Vector4();
  const depth=mesh.customDepthMaterial;
  const shadow=depth.onBeforeCompile;
  depth.customProgramCacheKey=()=>'seated-shadow-2';
  depth.onBeforeCompile=shader=>{
    shadow(shader);
    shader.uniforms.uRide=clock;
    shader.vertexShader=gestureShader+'uniform float uRide;attribute vec4 fit3;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        ${seatedTurn}
        transformed=liftArm(transformed,1.);
        vec3 pivot=vec3(0.,1.453,.042);
        transformed-=pivot;
        transformed.yz=tilt*transformed.yz;
        transformed.xz=glance*transformed.xz;
        transformed+=pivot;
        transformed.y+=torso*.0074*sin(phase+uRide*1.99);
      `);
  };
  const wardrobe=mat.onBeforeCompile;
  mat.customProgramCacheKey=()=>'cabin-passengers-2';
  mat.onBeforeCompile=shader=>{
    wardrobe(shader);
    Object.assign(shader.uniforms,light,probe?.uniforms);
    shader.uniforms.uRide=clock;
    shader.vertexShader=gestureShader+'uniform float uRide; varying vec2 headGlass;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        ${seatedTurn}
        objectNormal=liftArm(objectNormal,0.);
        objectNormal.yz=tilt*objectNormal.yz;
        objectNormal.xz=glance*objectNormal.xz;
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed=liftArm(transformed,1.);
        vec3 pivot=vec3(0.,1.453,.042);
        transformed-=pivot;
        transformed.yz=tilt*transformed.yz;
        transformed.xz=glance*transformed.xz;
        transformed+=pivot;
        transformed.y+=torso*.0074*sin(phase+uRide*1.99);
        headGlass=vec2(float(abs(_kit.x*255.-5.)<.5),fit2.a);
      `)
      .replace('#include <project_vertex>',`
        #include <project_vertex>
        // The seat camera can see its own gloves, legs and bindings.
        // Exclude the helmet only in this view. Its shadow stays intact.
        if(movement.w>8.&&head>.5)gl_Position=vec4(2.,2.,2.,1.);
      `);
    shader.fragmentShader=`
      varying vec2 headGlass;
      uniform float uNight,uDawn,uSnowfall,uVisorMix,uDrift;
      uniform vec3 uSunVector,uSky[7];
      uniform sampler2D uVisor,uAtlas;
      ${terrainReflection}
    `+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        vec3 y=normal*mat3(viewMatrix);
        vec3 warmth=vec3(1.,.671,.445)*(.37+.938*uNpcNight)*(.74+.421*y.y);
        outgoingLight=outgoingLight*vec3(.732,.749,.788)+warmth*diffuseColor.rgb*.613;
        if(headGlass.x>.5){
          vec3 r=reflect(-normalize(vViewPosition),normal)*mat3(viewMatrix);
          vec4 rim;
          vec3 range=terrainReflection(r,.05,.011,rim);
          vec3 gold=vec3(1.29,.462,.074),blue=vec3(.056,.61,1.318);
          float facing=saturate(dot(normal,normalize(vViewPosition)));
          vec3 coat=mix(gold,blue,headGlass.y);
          float band=1.-smoothstep(.079,.661,abs(r.y));
          vec3 ceiling=mix(vec3(.021,.041,.09),vec3(.07,.129,.23),facing);
          vec3 bounce=vec3(1.,.726,.448)*exp(-78.*abs(r.y-.496));
          outgoingLight=coat*(ceiling+.032+.421*range*band);
          outgoingLight+=bounce*.545+vec3(.025,.047,.092);
          outgoingLight+=smoothstep(.74,.96,r.y)*.153;
          outgoingLight+=pow(1.-facing,3.)*vec3(.2,.3,.38);
        }
        #include <opaque_fragment>
      `);
  };
  return (frame,seat,uniform=seat.look,viewer=false)=>{
    assign(mesh.count,uniform);
    if(viewer)control.set(0,0,0,9);
    else seatGesture(control,seat,clock.value);
    movement.setXYZW(mesh.count,control.x,control.y,control.z,control.w);
    if(!mesh.count){
      movement.clearUpdateRanges();
      movement.needsUpdate=true;
    }
    mesh.setMatrixAt(mesh.count++,frame);
  };
}

const seatOrder=[
  [2,0,5,4,3,1],
  [3,4,0,1,2,5],
  [5,0,2,3,1,4],
  [0,2,1,3,4,5],
];

export function prepareSeats(fleet){
  const seats=Array.from({length:6},(_,i)=>{
    const s=i>=3?-1:1;
    const x=(i%3-1)*.648;
    return new T.Matrix4().makeRotationY(s>0?0:Math.PI).setPosition(x,0,-.664*s);
  });
  const bench=Array.from({length:6},(_,i)=>new T.Matrix4()
    .makeScale(.975,.975,.975).setPosition(chairSeat(i),-.125,-.163));
  for(const [k,c] of fleet.entries()){
    const row=seatOrder[(k*11+c.id*2)%seatOrder.length];
    const occupancy=c.parked?1+k%2:[3,2,5,4,3,1,2,3,2,4,6,2][(k*11+3)%12];
    c.seats=row.slice(0,occupancy).map((index,j)=>{
      const id=(k*7+j*17+(k%3)*2)%40;
      const look=wardrobeFor(id);
      look.pack=false;
      const arm=index%3===2?-1:index%3===0?1:(j%2?1:-1);
      const offset=(k*3.689+j*5.836+index*.311)%18.7;
      const pose=(c.route.chair?bench:seats)[index];
      return {index,pose,look,ski:c.route.chair||(id+j*2)%5!==2,arm,offset,wave:(k+j*3)%5===0};
    });
  }
}

export function travellers(slots,fleet,add,light,probe){
  let source;
  slots?.riderSki?.traverse(o=>{if(o.isSkinnedMesh&&o.userData.beidahuKit)source=o;});
  const low=slots?.npcSkiParts?.[0].geometry;
  if(!source||!low?.attributes._kit)return null;
  const clock={value:0};
  const player={...wardrobeFor(8),helmet:0,pack:false,cut:0,
    palette:[0xda2e31,0x20293a,0xffbd47,0x26384a,0xf5ece4,0xffbd47,.14]};
  const skier={...player,palette:[0x259aca,0x243d56,0xd1fcf5,0x28405a,0xf1faff,0x23304c,.71]};
  const near=passengerBatch(seatedPose(source,source.geometry),fleet.length*6,add,light,probe,clock,'Passengers near');
  const far=passengerBatch(seatedPose(source,low),fleet.length*6,add,light,probe,clock,'Passengers');
  const world=new T.Matrix4();
  return {
    put(car,d,time,exclude){
      if(d>69**2)return;
      clock.value=time;
      // At a busy dock up to three carriers can be in view. Reserve
      // the full rider mesh for the occupied car or a genuine close-up.
      const radius=car.route.towers[0].dock&&!car.ridden?6:14;
      const show=d<radius*radius?near:far;
      for(const seat of car.seats){
        if(seat.index===5&&exclude===2&&!car.route.chair){
          if(seat.greetAt==null)seat.greetAt=time;
        }else seat.greetAt=null;
        const viewer=seat.index===exclude;
        if(viewer&&!car.route.chair)continue;
        const look=car.riderBoard&&seat.index===2?(car.riderBoard==='ski'?skier:player):seat.look;
        show(world.multiplyMatrices(car.matrix,seat.pose),seat,look,viewer);
      }
    }
  };
}
