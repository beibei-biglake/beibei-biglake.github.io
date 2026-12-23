import * as THREE from '../vendor/three.module.min.js';

const {Vector3, Quaternion, Matrix4, MathUtils} = THREE;

// Poses have already been blended, but the scene graph may not yet have
// been traversed. Work entirely in board space, including during spins.
function position(bone, board, out) {
  out.set(0,0,0);
  for (let b=bone; b && b!==board; b=b.parent) out.applyQuaternion(b.quaternion).add(b.position);
  return out;
}

function orientation(bone, board, out) {
  out.identity();
  for (let b=bone; b && b!==board; b=b.parent) out.premultiply(b.quaternion);
  return out;
}

export function palmBasis(bones, side) {
  const along = bones['hand_'+side].position.clone().normalize();
  const across = bones['forearm_'+side].position.clone().cross(along).normalize();
  if (across.y < 0) across.negate();
  return { along, across, back:across.clone().cross(along) };
}

// Closed-form shoulder and elbow solve. Keep the authored forearm twist
// and change the flexion in the plane through the elbow guide.
export function twoBoneArm(bones, side) {
  const upper = bones['upper_arm_'+side], elbow = bones['forearm_'+side];
  const wrist = bones['hand_'+side], board = bones.board_root;
  const a = elbow.position.length(), b = wrist.position.length();
  const first = elbow.position.clone().normalize(), second = wrist.position.clone().normalize();
  const origin = new Vector3(), axis = new Vector3(), elbowDir = new Vector3();
  const joint = new Vector3(), lowerDir = new Vector3(), current = new Vector3();
  const base = new Quaternion(), u = new Quaternion(), v = new Quaternion();
  const swing = new Quaternion(), goal = new Quaternion();
  return {
    shoulder() { return position(upper,board,origin); },
    reach: a+b,
    solve(target, guide, grip, weight) {
      const d = MathUtils.clamp(axis.subVectors(target,origin).length(), Math.abs(a-b)+.001, a+b-.0001);
      const x = (a*a-b*b+d*d)/(2*d);
      const h = Math.sqrt(Math.max(0,a*a-x*x));
      axis.normalize();
      elbowDir.copy(guide).addScaledVector(axis,-axis.dot(guide)).normalize();
      joint.copy(axis).multiplyScalar(x).addScaledVector(elbowDir,h);
      lowerDir.copy(axis).multiplyScalar(d).sub(joint).normalize();
      orientation(upper.parent,board,base);
      u.multiplyQuaternions(base,upper.quaternion);
      v.multiplyQuaternions(u,elbow.quaternion);
      current.copy(first).applyQuaternion(u);
      u.premultiply(swing.setFromUnitVectors(current,joint.normalize()));
      current.copy(second).applyQuaternion(v);
      v.premultiply(swing.setFromUnitVectors(current,lowerDir));
      upper.quaternion.slerp(goal.copy(base).invert().multiply(u),weight);
      elbow.quaternion.slerp(goal.copy(u).invert().multiply(v),weight);
      if(grip)wrist.quaternion.slerp(goal.copy(v).invert().multiply(grip),weight);
    },
  };
}

export function boardGrab(rig) {
  const bones = rig.bones, arm = twoBoneArm(bones,'R');
  const { along, across, back } = palmBasis(bones,'R');
  const m = new Matrix4().makeBasis(across,along,back);
  const initial = new Quaternion().setFromRotationMatrix(m).invert();
  const fingerDir = new Vector3(.173,-1,-.041).normalize();
  const knuckles = new Vector3(.1,0,-1).normalize();
  const cuff = knuckles.clone().cross(fingerDir).normalize();
  knuckles.crossVectors(fingerDir,cuff);
  const grip = new Quaternion().setFromRotationMatrix(m.makeBasis(knuckles,fingerDir,cuff)).multiply(initial);
  const guide = new Vector3(.79,-.214,.056);
  const target = new Vector3(.173,.109,-.049);
  const waypoint = new Vector3();
  const curl = new Quaternion().setFromAxisAngle(across,.272);
  const thumb = new Quaternion().setFromAxisAngle(across,.52);
  return () => {
    const weight = MathUtils.smoothstep(rig.smGrab,0,.492);
    const progress = Math.min(1,rig.smGrab/.964);
    const t = MathUtils.lerp(progress,MathUtils.smoothstep(progress,0,1),.158);
    if (!weight) return;
    const shoulder = arm.shoulder();
    // Recover the final centimetres by squatting into the grab, without
    // elongating an arm. Leg IK runs after this, keeping the boots planted.
    const reserve = arm.reach-.009;
    const radius2 = (target.x-shoulder.x)**2 + (target.z-shoulder.z)**2;
    const align = target.y + Math.sqrt(Math.max(0, reserve*reserve-radius2));
    const squat = MathUtils.clamp(shoulder.y-align,0,.058)*t*t;
    shoulder.y -= squat;
    bones.hips.position.y -= squat;
    // Sweep around the bent knee on both approach and release.
    const arc = 4*t*(1-t);
    const release = 1-t;
    waypoint.set(target.x+.243*arc+.421*release,
      target.y+.573*release**1.418, target.z-.74*release);
    arm.solve(waypoint,guide,grip,weight);
    bones.fingers_R.quaternion.slerp(curl,t);
    bones.thumb_R.quaternion.slerp(thumb,t);
  };
}

function skiArm(rig, side) {
  const key = side > 0 ? 'L' : 'R';
  const bones = rig.bones;
  const hand = bones['hand_'+key];
  const arm = twoBoneArm(bones,key);
  const along = hand.position.clone().normalize();
  const back = new Vector3(side*along.z,0,-side*along.x).normalize();
  const across = along.clone().cross(back);
  const basis = new Matrix4().makeBasis(across,along,back);
  const initial = new Quaternion().setFromRotationMatrix(basis).invert();
  const grip = new Quaternion(), current = new Quaternion();
  const forward = new Vector3(), u = new Vector3(), v = new Vector3();
  const waypoint = new Vector3(), elbow = new Vector3(), socket = new Vector3();
  const local = along.clone().multiplyScalar(.061).addScaledVector(back,-.009);
  const smooth = MathUtils.smoothstep;
  let timer=1;
  return {
    side, socket, touch:0, windup:0, release:0, lead:0, inside:0,
    reset() { timer=1; },
    update(unweight,dt,phys,plant) {
      if (plant === side) timer=0;
      timer+=dt;
      const lean = rig.smLean;
      const tuck = rig.smTuck * (1-rig.smAir);
      const brake = rig.smBrake;
      const inside = this.inside = Math.max(0,-side*lean);
      const outer = Math.max(0,side*lean);
      const air = rig.smAir;
      const speed = smooth(phys.speed||0,1.2,14);
      const use = (1-air)*(1-tuck)*(1-brake);
      const prepare = smooth(timer,0,.152);
      const through = smooth(timer,.177,.394);
      const open = this.windup = prepare*(1-through)*use;
      this.touch = smooth(timer,.039,.166)*(1-smooth(timer,.216,.365))*use;
      this.release = through*(1-smooth(timer,.39,.64))*use;
      const drive = this.lead = .061*open-.034*this.release;
      const cycle = Math.sin(3.5*rig.time+side*1.61)*.016;
      // Let the downhill hand come forward, free the inside elbow and
      // tuck both hands just below the visor when the skier streamlines.
      const shoulder = arm.shoulder();
      const spread = .205+.083*inside-.048*outer+.083*brake+.153*air;
      const lift = .064*open+.034*outer-.031*inside;
      waypoint.set(
        shoulder.x+side*MathUtils.lerp(spread,-.106,tuck),
        shoulder.y+MathUtils.lerp(-.339+.027*speed+lift+cycle+.138*air,.034,tuck)
          +.026*unweight+.043*rig.landSquash,
        shoulder.z+MathUtils.lerp(.309+.056*outer-.084*inside+drive-cycle-.14*air,.381,tuck)
      );
      const action=phys.action;
      if(action){
        const beat=side*action.reach;
        const danger=Math.max(0,side*action.glance);
        waypoint.x+=side*(.054*action.novice-.024*action.expert-.092*danger+.052*inside)*use;
        waypoint.z+=(.102*beat+.034*outer-.048*inside+.038*action.expert-.065*danger)*use;
        waypoint.y+=(.06*beat+.049*action.rise-.073*inside+.053*outer+.035*action.wave*side+
          .049*action.novice+.068*danger)*use;
      }
      elbow.set(side*(.351+.13*inside+.28*tuck),-.883,-.61);
      forward.set(side*(.15-.44*tuck+.062*inside),-.119-.132*speed+.224*open-.193*tuck+.32*air,1).normalize();
      v.set(side*forward.z,0,-side*forward.x).normalize();
      u.crossVectors(forward,v);
      grip.setFromRotationMatrix(basis.makeBasis(u,forward,v)).multiply(initial);
      arm.solve(waypoint,elbow,grip,1-.86*Math.min(1,Math.abs(rig.spRecoil.x)));
      position(hand,bones.board_root,socket);
      orientation(hand,bones.board_root,current);
      socket.add(forward.copy(local).applyQuaternion(current));
    },
  };
}

export function skiReach(rig) {
  const arms = rig.poleArms = [skiArm(rig,1),skiArm(rig,-1)];
  let last=0, neutral=0;
  function update(unweight,dt,phys) {
    const turn = Math.abs(phys.leanAngle)>.063 ? -Math.sign(phys.leanAngle) : 0;
    neutral = turn ? 0 : neutral+dt;
    if (neutral>.44) last=0;
    const plant = phys.grounded && turn!==last && phys.speed>2.3 ? turn : 0;
    if (turn) last=turn;
    for (const arm of arms) arm.update(unweight,dt,phys,plant);
  }
  update.reset = phys => {
    neutral=0;
    last=Math.abs(phys.leanAngle)>.063 ? -Math.sign(phys.leanAngle) : 0;
    for (const arm of arms) arm.reset();
  };
  return update;
}
