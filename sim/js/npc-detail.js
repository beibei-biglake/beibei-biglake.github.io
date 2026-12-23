import {helmetFit} from './guest-helmet.js';
import {fitSkierBalance} from './npc-motion.js';
import {CrowdView} from './crowd-view.js';
import * as THREE from '../vendor/three.module.min.js';
import { RiderRigController } from './rider-rig.js';
import { cloneGuest } from './npc-poses.js';
import { finishKit } from './alpine-material.js';
import { fitPoles } from './ski-poles.js';
import { wardrobeUniforms } from './npc-wardrobe.js';

// A geometry view with the same attributes and a smaller index buffer.
// All shoulder webbing, chest ties and clips belong to the pack group.
function lightJacket(full) {
  const g=new THREE.BufferGeometry();
  for(const [key,value] of Object.entries(full.attributes))g.setAttribute(key,value);
  const kit=full.attributes._kit, faces=full.index.array;
  const keep=[];
  for(let i=0;i<faces.length;i+=3) {
    if(Math.round(kit.getW(faces[i])*255)!==8)keep.push(faces[i],faces[i+1],faces[i+2]);
  }
  g.setIndex(keep);
  return g;
}

function wardrobeSource(rig) {
  if (!rig?.winterKit) return null;
  const full=rig.skinnedMesh.geometry;
  const decks=rig.bones.board_root.children.filter(o=>o.name==='BDH ski'||o.name==='BDH snowboard');
  if (!decks.length) return null;
  return {rig,full,light:lightJacket(full),decks};
}

function makeGuest(source, player, spec) {
  const template=source.rig;
  const ski=template.isSki;
  const {group,mesh}=cloneGuest(template.skinnedMesh);
  const rig=new RiderRigController(group,template.modelKey,spec);
  fitSkierBalance(rig);
  const palette=wardrobeUniforms();
  const site={value:group.position};
  const light={uniforms:{...player.kitLight.uniforms,uKitSite:site}};
  finishKit(rig,light,palette);
  const material=palette.deck(source.decks[0].material,player.night);
  const decks=source.decks.map(src=>{
    const board=new THREE.Mesh(src.geometry,material);
    board.castShadow=board.receiveShadow=true;
    board.position.copy(src.position);
    rig.bones.board_root.add(board);
    return board;
  });
  if(ski)rig.decks=decks;
  const headwear=helmetFit(rig.bones.head,player.night);
  const poles=fitPoles(rig,player.night);
  const phys={pos:group.position,vel:new THREE.Vector3(),grounded:true,
    speed:0,leanAngle:0,tuckAmount:0,brakeAmount:0,isGrabbing:false,airTime:0,
    boardType:ski?'ski':'snowboard'};
  const bank=new THREE.Quaternion(), rotation=new THREE.Euler();
  let assigned=null,last=-1;
  return {
    group,rig,poles,source,
    get guest() {return assigned;},
    release() {
      if(assigned) assigned.close=false;
      assigned=null;
      group.visible=false;
    },
    update(ag,world,time) {
      const c=ag.contact, look=ag.look;
      const fresh=assigned!==ag || time-last>.14 || group.position.distanceToSquared(c.center)>64;
      const dt=fresh?1/60:THREE.MathUtils.clamp(time-last,0,.05);
      if (!dt) return;
      const isNovice=ag.style.id==='beginner';
      const advanced=ag.style.id==='expert';
      if(fresh){
        assigned=ag;
        group.visible=true;
        group.scale.setScalar(look.height);
        group.name='Skier '+ag.id;
        mesh.geometry=look.pack?source.full:source.light;
        palette.assign(look);
        headwear.fit(look);
        rig.time=time+look.phase;
        poles?.reset();
      }
      last=time;
      ag.close=true;
      group.position.copy(c.center).addScaledVector(c.normal,c.lift*look.height);
      group.position.y+=ag.hop;
      group.quaternion.copy(c.ground);
      bank.setFromEuler(rotation.set(ag.pitch,ag.spin||0,ski?0:c.roll));
      group.quaternion.multiply(bank);
      phys.vel.copy(c.forward).multiplyScalar(ag.speed);
      phys.vel.y+=ag.vy;
      phys.speed=ag.speed;
      phys.action=ag.action;
      phys.grounded=ag.hop<.002;
      phys.leanAngle=ag.lean*Math.max(0,1-ag.hop);
      phys.tuckAmount=Math.min(1,ag.tuck*(advanced?1.21:.97));
      phys.brakeAmount=Math.max(ag.brake,isNovice ? .11+.064*Math.sin(time*1.637+look.phase):0);
      phys.airTime=ag.hopAge||0;
      phys.isGrabbing=Boolean(ag.grabbing);
      if(fresh)rig.snapFromPhysics(phys);
      rig.edgeAngle=ski?c.roll:0;
      if(ski)for(const deck of decks)deck.rotation.z=c.roll;
      rig.update(dt,phys,c);
      if(!look.pack) {
        const hood=rig.bones.hood_tip;
        if(ski)hood.position.z+=.053;
        else hood.position.x+=.053;
        hood.position.y-=.025;
      }
      headwear.update(ag,dt);
      poles?.update(world,phys,c,dt);
    },
  };
}

export function nearSkiers(system,player,spec) {
  const sources=player?.kitLight
    ?[wardrobeSource(player.snowboardRig),wardrobeSource(player.skiRig)]
    :[null,null];
  const view=new CrowdView(),middle=[false,false];
  for(const batch of system.instancedBatches){
    if(batch.level===2)middle[Number(batch.isSki)]=true;
  }
  const pool=[];
  function reset(){
    for(const slot of pool)slot.release();
    for(const a of system.agents){a.level=0;a.batchSlot=-1}
    Object.assign(view.stats,{visible:0,near:0,middle:0,far:0});
    for(const batch of system.instancedBatches)for(const mesh of batch.meshes){
      mesh.visible=false;
      mesh.count=0;
    }
  }
  return {
    pool,reset,stats:view.stats,
    sync(camera,segments,options){
      if(!system.enabled||!system.group.visible)return;
      view.choose(system.agents,camera,segments,sources,middle,options);
      for(const slot of pool)if(slot.guest&&slot.guest.level!==3)slot.release();
      for(const a of view.list){
        if(a.level!==3)continue;
        const source=sources[Number(a.isSki)];
        let slot=pool.find(o=>o.guest===a)||pool.find(o=>!o.guest&&o.source===source);
        if(!slot){
          slot=makeGuest(source,player,spec);
          pool.push(slot);
          system.group.add(slot.group);
        }
        slot.update(a,system.world,system.elapsed);
      }
      for(const batch of system.instancedBatches)view.submit(batch);
    },
  };
}
