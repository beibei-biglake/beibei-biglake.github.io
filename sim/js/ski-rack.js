import * as T from '../vendor/three.module.min.js';
import { makeDeck } from './rider-boards.js';

// The same sidecut, mounting hardware and laminated top sheets used on
// the snow. Skis travel in pairs, a single board spans two rack pockets.
export function rackFrames(ski,side,variation){
  const x=-1.26, z=side*(.373+.041*Math.sin(variation*3.54));
  const angle=.117+.021*Math.sin(variation);
  const u=Math.cos(angle),v=Math.sin(angle);
  const a=new T.Vector3(0,0,-1);
  const front=new T.Vector3(-v,u,0);
  const up=new T.Vector3(-u,-v,0);
  const length=ski ? .998 : .94;
  const half=ski ? .841 : .826;
  const lift=half*length;
  const center=new T.Vector3(x-lift*v,.387+lift*u,z);
  const base=new T.Matrix4().makeBasis(a,up,front);
  base.scale(new T.Vector3(ski ? .934 : 1,1,length));
  const offset=ski ? .074 : 0;
  base.setPosition(center.x,center.y,center.z+offset);
  if(!ski)return [base];
  return [base,base.clone().setPosition(center.x,center.y,center.z-offset)];
}

function rackBatch(ski,add,count,light){
  const {geometry,material}=makeDeck(ski,false);
  const tint=new T.InstancedBufferAttribute(new Float32Array(count*3),3);
  tint.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('coat',tint);
  material.customProgramCacheKey=()=>'rack-topsheet';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,light);
    shader.vertexShader='attribute vec3 coat;varying vec3 vInk;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvInk=coat;');
    shader.fragmentShader='uniform float uNight;varying vec3 vInk;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        float spread=max3(diffuseColor.rgb)-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
        float dye=smoothstep(.18,.54,spread);
        diffuseColor.rgb=mix(diffuseColor.rgb,vInk*(.45+.55*max3(diffuseColor.rgb)),dye*.93);
      `)
      .replace('#include <opaque_fragment>',`
        outgoingLight+=diffuseColor.rgb*(.18+.247*uNight);
        #include <opaque_fragment>
      `);
  };
  const mesh=add(geometry,material,count,ski?'Rack skis':'Rack boards');
  const world=new T.Matrix4();
  return(car,slot)=>{
    for(const frame of slot.matrices){
      const c=slot.tone;
      tint.setXYZ(mesh.count,c.r,c.g,c.b);
      if(!mesh.count)tint.needsUpdate=true;
      mesh.setMatrixAt(mesh.count++,world.multiplyMatrices(car.matrix,frame));
    }
  };
}

export function skiRack(fleet,add,light){
  const chairCount=fleet.filter(c=>c.route.chair).length;
  const skis=rackBatch(true,add,(fleet.length-chairCount)*4+chairCount*12,light);
  const boards=rackBatch(false,add,fleet.length*2,light);
  for(const [i,car] of fleet.entries()){
    if(car.route.chair){
      const rider=car.seats.find(s=>s.index===2);
      if(rider){
        const frame=new T.Matrix4().makeRotationY(-Math.PI/2).setPosition(-.148,.185,.421);
        car.riderDeck={matrices:[rider.pose.clone().multiply(frame)],tone:new T.Color(0xe23336)};
      }
      car.gear=car.seats.map(({pose,look,index})=>({
        rider:index===2,
        matrices:[-1,1].map(side=>pose.clone().multiply(new T.Matrix4().makeTranslation(.149*side,.19,.49))),
        tone:new T.Color(look.palette[0]),ski:true,
      }));
      continue;
    }
    car.gear=car.seats.slice(0,2).map(({look,ski},j)=>({
      matrices:rackFrames(ski,(j?1:-1)*(i%2?1:-1),i+.74*j),
      tone:new T.Color(look.palette[0]), ski,
    }));
  }
  return car=>{
    for(const set of car.gear){
      if(set.rider&&car.riderBoard==='snowboard')boards(car,car.riderDeck);
      else (set.ski?skis:boards)(car,set);
    }
  };
}

// Static stands share the very same deck art, bindings and colour batches
// as the gondolas. Their matrices are local to the terrace, not the cabin.
export function displayDecks(group,uniforms,x,y,z,layout){
  const add=(geo,material,count,name)=>{
    const row=new T.InstancedMesh(geo,material,count);
    row.count=0;
    row.castShadow=row.receiveShadow=true;
    row.name=name;
    group.add(row);
    return row;
  };
  const stand={matrix:new T.Matrix4().makeTranslation(x,y,z)};
  for(const ski of [true,false]){
    const units=layout.filter(v=>v.ski===ski);
    if(!units.length)continue;
    const place=rackBatch(ski,add,units.length*(ski?2:1),uniforms);
    for(const unit of units){
      const angle=.087+.026*Math.sin(unit.dx*1.7);
      const right=new T.Vector3(-1,0,0);
      const face=new T.Vector3(0,Math.sin(angle),Math.cos(angle));
      const tip=new T.Vector3(0,Math.cos(angle),-Math.sin(angle));
      const factor=unit.length??1;
      const h=factor*(ski?.841:.826);
      const frame=new T.Matrix4().makeBasis(right,face,tip);
      frame.scale(new T.Vector3(1,1,factor));
      const matrices=(ski?[-.077,.077]:[0]).map(d=>
        frame.clone().setPosition(unit.dx+d,h*tip.y,h*tip.z));
      place(stand,{matrices,tone:new T.Color(unit.tint)});
    }
  }
}
