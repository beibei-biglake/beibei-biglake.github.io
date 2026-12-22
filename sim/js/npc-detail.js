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
      poles?.update(world,phys,c,dt);
    },
  };
}

export function nearSkiers(system,player,spec) {
  if(!player?.kitLight)return null;
  const sources=[wardrobeSource(player.snowboardRig),wardrobeSource(player.skiRig)];
  if(!sources.some(Boolean))return null;
  const pool=[], nearby=[], active=new Set();
  const hidden=new THREE.Matrix4().makeTranslation(0,-100000,0);
  const heading=new THREE.Vector3(), delta=new THREE.Vector3();
  const saved=new Map();
  function reset(){
    for(const slot of pool)slot.release();
    active.clear();
    for(const batch of system.instancedBatches)for(const a of batch.list){
      if(saved.has(a))for(const mesh of batch.meshes){
        mesh.setMatrixAt(a.batchSlot,saved.get(a));
        mesh.instanceMatrix.needsUpdate=true;
      }
    }
    saved.clear();
  }
  return {
    pool,active,reset,
    sync(camera,segments){
      if(!system.enabled||!system.group.visible)return;
      const budget=segments>=128?5:segments>=64?4:segments>=48?2:1;
      const radius=segments>=128?49:segments>=64?38:segments>=48?26:13;
      camera.getWorldDirection(heading);
      nearby.length=0;
      for(const a of system.agents){
        if(!sources[Number(a.isSki)])continue;
        delta.subVectors(a.contact.center,camera.position);
        const d=delta.length();
        // Hold a slot through a pass, even as two riders cross one
        // another. Drop anyone comfortably behind the camera.
        if(d>radius+(a.close?7:0)||delta.dot(heading)<-4)continue;
        a.priority=d-(a.close?5:0);
        nearby.push(a);
      }
      nearby.sort((a,b)=>a.priority-b.priority);
      active.clear();
      for(let i=0;i<Math.min(budget,nearby.length);i++)active.add(nearby[i]);
      for(const slot of pool)if(slot.guest&&!active.has(slot.guest))slot.release();
      for(const a of active){
        const source=sources[Number(a.isSki)];
        let slot=pool.find(o=>o.guest===a) || pool.find(o=>!o.guest&&o.source===source);
        if(!slot) {
          slot=makeGuest(source,player,spec);
          pool.push(slot);
          system.group.add(slot.group);
        }
        slot.update(a,system.world,system.elapsed);
      }
      // Swap only the matching instance. This also works when the camera
      // is moved around during a paused photograph or a cable-car ride.
      for(const batch of system.instancedBatches)for(const a of batch.list){
        if(!saved.has(a)&&!a.close)continue;
        const matrix=a.close?hidden:saved.get(a);
        if(a.close)saved.set(a,a.skierMatrix);
        else saved.delete(a);
        for(const mesh of batch.meshes){
          mesh.setMatrixAt(a.batchSlot,matrix);
          mesh.instanceMatrix.needsUpdate=true;
        }
      }
    },
  };
}
