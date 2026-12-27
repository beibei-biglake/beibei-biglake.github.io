import * as THREE from '../vendor/three.module.min.js';
import {twoBoneArm} from './alpine-motion.js';

const {clamp,smoothstep,lerp}=THREE.MathUtils;
const bankAxis=new THREE.Vector3(0,0,1);

export function skierAction(style='intermediate'){
  return {
    novice:style==='beginner'?1:0,
    expert:style==='expert'?1:0,
    park:style==='freestyle'?1:0,
    aim:0,reach:0,rise:0,load:0,bank:0,glance:0,slip:0,wave:0,
    impact:0,preload:0,landingReach:0,grab:0,anticipation:0,fold:0,flight:0,
    wind:0,lastLean:0,
  };
}

// All levels use the same signals. In particular these continue to advance
// while no skeleton is assigned, so a close pass doesn't restart the turn.
export function readSkier(a,player,dt,time,fresh){
  const v=a.action;
  const lean=clamp(a.lean/.54,-1,1);
  const rate=clamp(-Math.atan2(a.targetRate*a.speed*a.style.leanGain,9.81)/.57,-1,1);
  const ease=k=>fresh?1:1-Math.exp(-k*dt);
  const upright=1-smoothstep(a.hop,.02,.33);
  const moving=smoothstep(a.speed,.3,7);
  const pressure=Math.abs(lean);
  const release=fresh||dt===0?0:(lean-v.lastLean)/dt;
  const rollOver=smoothstep(Math.abs(release),.52,2.64)*(1-smoothstep(pressure,.08,.6));
  const shift=clamp(rate*.68+lean*.32,-1,1);
  v.aim+= (shift-v.aim)*ease(16);
  v.rise+=(moving*upright*rollOver-v.rise)*ease(17);
  v.reach+=(clamp(-release*.29,-1,1)*upright-v.reach)*ease(10);
  v.load+=((.42*pressure+.58*pressure*pressure)*moving*upright-v.load)*ease(11);
  v.slip+=(a.brake-v.slip)*ease(11);
  v.wave=Math.sin(time*(1.57+.74*v.novice)+a.look.phase)*moving;
  // The board touches down first. This pulse starts with zero slope,
  // peaks after .13 s, then takes longer to rebound than to compress.
  const settle=a.landing?Math.pow(a.landing,.667):0;
  v.impact=16*settle*settle*(1-settle)*(1-settle);
  v.preload=a.airDuration||!v.park?0:smoothstep(.46-a.waitJump,0,.23)*smoothstep(a.waitJump,.01,.22);
  const phase=a.airDuration?clamp(a.hopAge/a.airDuration,0,1):0;
  const reach=a.airDuration?smoothstep(phase,.66,.92):a.landing;
  v.landingReach+=(reach-v.landingReach)*ease(25);
  v.fold+=(a.tuck-v.fold)*ease(14);
  const flight=a.airDuration?smoothstep(a.hopAge,0,.2)*(1-smoothstep(phase,.76,.98)):0;
  v.flight+=(flight-v.flight)*ease(21);
  v.grab+=(Number(!!a.grabbing)-v.grab)*ease(10.5);
  const lead=!a.rotationDir?0:phase>0?1-smoothstep(phase,.42,.94):smoothstep(.23-a.waitJump,0,.23)-.53*v.preload;
  v.wind+=((a.rotationDir||0)*lead-v.wind)*ease(19);
  const target=clamp(rate-lean,-1,1);
  v.anticipation+=(target-v.anticipation)*ease(21);
  v.lastLean=lean;
  // Catch a passing rider in peripheral vision, then look back down the
  // run. Restrict the angle and suppress the reaction in the air.
  let glance=0;
  if(player&&upright>.85){
    const dx=player.pos.x-a.wx,dz=player.pos.z-a.wz;
    const d2=dx*dx+dz*dz;
    if(d2<12*12){
      const sin=Math.sin(a.yaw),cos=Math.cos(a.yaw);
      const across=dx*cos-dz*sin;
      const ahead=dx*sin+dz*cos;
      glance=clamp(across*.54,-1,1)*(1-smoothstep(d2,10,144))*
        smoothstep(ahead,-6,-1)*(1-smoothstep(ahead,2,7));
    }
  }
  v.glance+=(glance-v.glance)*ease(9);
}

function boardArm(bones,leading){
  const ik=twoBoneArm(bones,leading?'L':'R');
  const end=new THREE.Vector3(),elbow=new THREE.Vector3();
  const sign=leading?1:-1;
  return (v,rig,turn,bank,energy,fold)=>{
    const air=rig.smAir;
    const onSnow=1-air;
    const toe=Math.max(-turn,0),heel=Math.max(turn,0);
    const inside=(leading?toe:heel)*onSnow, outside=(leading?heel:toe)*onSnow;
    const shoulder=ik.shoulder();
    const pass=Math.max(0,-sign*v.glance)*onSnow;
    const load=inside*(.6+.4*v.expert);
    const flare=v.novice*.083+.091*v.park+.066*v.slip;
    const reach=v.reach*sign;
    // The leader points down the new line. The rear arm opens across the
    // heels. Choose targets in the snow frame, then undo the deck bank.
    const x=leading?.18+.143*inside-.267*outside:.215-.409*inside-.166*outside;
    const y=leading?-.264-.216*load+.104*outside:-.353-.118*load+.146*outside;
    const z=leading?.385:.367;
    end.set(
      x+.035*reach+.045*v.wave+.052*v.slip+.082*fold,
      y+.085*reach+.152*flare+.048*v.rise+.043*energy+.037*v.wave*sign+
        air*(leading?.175:.21)+.073*pass-.062*fold,
      sign*(z+flare-(leading?.111:.029)*load+.061*outside-.181*fold-.11*pass+.046*air)
    );
    if(air>0){
      end.x+=air*(leading?.18:-.053);
      end.z+=sign*.082*air;
    }
    end.y+=.065*v.landingReach-.144*v.impact;
    end.x+=.081*v.impact;
    if(end.length()>ik.reach-.022)end.setLength(ik.reach-.022);
    end.applyAxisAngle(bankAxis,-bank).add(shoulder);
    elbow.set(-.66-.15*fold,-.89,sign*(.43+.16*fold)).applyAxisAngle(bankAxis,-bank);
    ik.solve(end,elbow,null,1);
  };
}

// Match articulated ski graphics and IK goals in board space. Open the
// tails for a snowplough, shorten the inside leg and lead its shovel on
// a carved turn. Never rotate a boot separately from the ski below it.
function skiStance(rig){
  const bindings=rig.skiBindings=[1,-1].map(side=>({
    side,position:new THREE.Vector3(.154*side,0,0),rotation:new THREE.Quaternion(),
  }));
  const axes=new THREE.Euler(0,0,0,'YXZ');
  return (v,turn,fold,ground)=>{
    const wedge=v.novice*(.72+.28*v.slip)*(1-.33*Math.abs(turn))*(1-.72*fold)*ground;
    const lead=-turn*(.048+.048*v.expert)*(1-.82*v.novice);
    const spacing=.154+wedge*.047+.012*v.load*v.expert;
    for(const p of bindings){
      const s=p.side;
      const angle=rig.edgeAngle*(1-.29*wedge)+s*.082*wedge;
      const lift=.058*(Math.abs(angle)-Math.abs(rig.edgeAngle));
      p.position.set(s*spacing,lift,s*(lead+.009*v.wave*ground));
      p.rotation.setFromEuler(axes.set(0,-s*.135*wedge,angle));
    }
    if(rig.decks)for(const board of rig.decks){
      const p=bindings[board.position.x>0?0:1];
      board.position.copy(p.position);
      board.quaternion.copy(p.rotation);
    }
  };
}

// Apply after the authored pose blend but before grab, pole and foot IK.
// Never lean the entire spine a second time on top of a rolled snowboard.
export function fitSkierBalance(rig){
  if(!rig)return;
  const {bones:b,isSki:ski}=rig;
  const placeSkis=ski?skiStance(rig):null;
  const arms=ski?null:[boardArm(b,true),boardArm(b,false)];
  const desired=new THREE.Quaternion(),parent=new THREE.Quaternion();
  const roll=new THREE.Quaternion(),rotation=new THREE.Euler();
  rig.guestBalance=(phys,unweight,dt=1/60)=>{
    const v=phys.action;
    if(!v)return;
    const air=rig.smAir,ground=1-air;
    const turn=clamp(rig.smLean,-1,1)*ground;
    const heel=Math.max(turn,0),toe=Math.max(-turn,0);
    const energy=clamp(v.rise+.43*unweight,0,1);
    const fold=rig.smTuck*ground;
    const weight=v.load*ground;
    const fill=smoothstep(phys.speed,2,14);
    const freestyle=clamp(v.freestyle||0,0,1);
    const pop=clamp(v.pop||0,0,1);
    const butter=clamp(v.butter||0,0,1);
    const press=clamp(Math.abs(v.tailPress||0),0,1);
    const pressDirection=v.pressDirection || (v.tailPress < 0 ? -1 : 1);
    const flatRotation=v.flatRotation||0;
    const rebound=clamp(v.rebound||0,0,1);
    const trickSide=v.side||1;
    // Keep the balance overlay frame-rate independent. These rates are fast
    // enough to hold the boots to the deck while easing a new trick pose over
    // several render frames instead of applying a fixed per-frame snap.
    const easeGround=1-Math.exp(-20*Math.max(.001,Math.min(.05,dt)));
    const low=.031*v.expert+.012*v.park;
    const flex=weight*(.032+.021*v.expert)+.083*v.preload;
    const angle=ski?0:v.bank;
    const hips=b.hips.position;
    if(!ski){
      // Stay over the effective edge with a bent front leg and pressure
      // on both bindings, including the end of a heel-side turn.
      const x=-.114-.084*heel+.124*toe-.039*v.slip-.052*fold
        +trickSide*.026*freestyle*(.35+.65*air);
      const y=.844-.023*heel-.048*toe-flex*(1-.47*heel)+.052*energy-low*fill
        -.106*fold-.041*v.slip+.013*v.novice
        +(.055*v.flight-.048*v.preload-.024*butter
          -.026*press*pressDirection+.032*rebound)*freestyle;
      const z=.027+.026*toe+.019*heel+.015*v.aim+.021*fill
        +(.032*press*pressDirection-.022*rebound)*freestyle
        -.022*pop*freestyle*air;
      hips.x=lerp(hips.x,x,ground*easeGround);
      hips.y=lerp(hips.y,y,ground*easeGround*.94);
      hips.y+=.053*v.landingReach-.173*v.impact;
      hips.z=lerp(hips.z,z,ground*easeGround*.82)+.038*v.impact;
    }else{
      placeSkis(v,turn,fold,ground);
      hips.x-=turn*(.018+.066*v.expert)*ground;
      hips.y+=(.028*v.novice-low*fill+.057*energy-.58*flex)*ground;
      hips.z+=(.031*fill+.032*weight-.018*v.novice)*ground;
    }
    const yaw=-v.aim*(ski?.135:.213)-.138*v.anticipation+.12*v.glance
      +(!ski ? flatRotation*.055*(1-air) : 0)
      +(!ski ? trickSide*.075*freestyle*air : 0);
    const pitch=(ski?.063:.082)*fill+.12*v.expert+.079*v.impact-.055*v.novice
      +(!ski ? (.085*v.flight-.045*v.preload+.10*press*pressDirection-.07*rebound)*freestyle : 0);
    const bend=ski?(-.104+.062*v.expert)*turn:-.128*heel+.153*toe
      +(!ski ? trickSide*.10*butter*air : 0);
    for(const name of rig.spineBones){
      const s=b[name];
      s.rotateX(pitch*.33*ground);
      s.rotateY((yaw-(ski?0:.127))*.33*ground+.078*v.wind);
      s.rotateZ(bend*.33*ground);
    }
    b.chest.rotateY(.21*yaw*ground);
    b.chest.rotateX(.055*v.slip+.12*v.impact);
    // Aim across the next edge before the hips move, keeping the goggles
    // close to the horizon. The helmet mesh looks along local +Z.
    parent.identity();
    for(let joint=b.head.parent;joint&&joint!==b.board_root;joint=joint.parent)
      parent.premultiply(joint.quaternion);
    roll.setFromAxisAngle(bankAxis,-angle);
    const look=-.36*v.aim-.089*v.anticipation+.47*v.glance+.64*v.wind;
    rotation.set(.061+.057*v.slip+.035*fold+.13*air,look,turn*.076+.023*v.wave,'YXZ');
    desired.setFromEuler(rotation).premultiply(roll).premultiply(parent.invert());
    b.head.quaternion.slerp(desired,1-Math.exp(-(air?150:118)*Math.max(.001,Math.min(.05,dt))));
    if(arms)for(const solve of arms)solve(v,rig,turn,angle,energy,fold);
  };
}
