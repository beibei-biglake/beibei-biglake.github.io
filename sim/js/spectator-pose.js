import * as T from '../vendor/three.module.min.js';
import {bakeGuest} from './passengers.js';

// Fit winter boots to a standing stance with the knees slightly flexed.
// The shoulders and arm lengths are derived from the same bind as the
// skin. The audience can then reuse a single mesh for every gesture.
const v=(...a)=>new T.Vector3(...a),one=v(1,1,1);
const identity=new T.Quaternion(),axis=v(1,0,0);
export function visitorPose(source,geo){
  const bind={},joints={},arms=[];
  const {bones,boneInverses}=source.skeleton;
  for(const [i,b] of bones.entries())bind[b.name]=v().setFromMatrixPosition(boneInverses[i].clone().invert());
  function place(name,loc,q){
    const origin=bind[name].clone().applyQuaternion(q);
    joints[name]=new T.Matrix4().compose(loc.clone().sub(origin),q,one);
  }
  function aim(from,to,base,target){
    const rest=bind[to].clone().sub(bind[from]);
    const length=rest.length();
    const dir=target.clone().sub(base).normalize();
    const q=new T.Quaternion().setFromUnitVectors(rest.normalize(),dir);
    place(from,base,q);
    return base.clone().addScaledVector(dir,length);
  }
  const body=new T.Quaternion().setFromAxisAngle(axis,-.347);
  place('hips',v(0,.925,-.064),body);
  const forward=key=>bind[key].clone().applyMatrix4(joints.hips);
  const head=forward('head');
  place('head',head,new T.Quaternion().setFromAxisAngle(axis,-.133));
  for(const side of [-1,1]){
    const s=side>0?'_L':'_R';
    const a='thigh'+s,b='shin'+s,c='foot'+s;
    const knee=aim(a,b,forward(a),v(side*.177,.532,.051));
    const boot=aim(b,c,knee,v(side*.191,.167,-.014));
    joints['knee_pad'+s]=joints[b];
    place(c,boot,identity);
    joints['toe'+s]=joints[c];
    const arm='upper_arm'+s,fore='forearm'+s,hand='hand'+s;
    const shoulder=forward(arm);
    const elbow=aim(arm,fore,shoulder,v(side*.316,1.105,.062));
    const wrist=aim(fore,hand,elbow,v(side*.287,.859,.237));
    joints[hand]=joints['elbow_pad'+s]=joints['fingers'+s]=joints['thumb'+s]=joints[fore];
    arms.push({shoulder,elbow,wrist,side,upper:elbow.clone().sub(shoulder).normalize(),
      lower:wrist.clone().sub(elbow).normalize(),a:shoulder.distanceTo(elbow),b:elbow.distanceTo(wrist)});
  }
  const geometry=bakeGuest(source,geo,joints);
  // Clear embossed boot soles from the terrace without lifting the stance.
  const lift=-geometry.boundingBox.min.y;
  geometry.translate(0,lift,0);
  for(const arm of arms)for(const s of [arm.shoulder,arm.elbow,arm.wrist])s.y+=lift;
  head.y+=lift;
  geometry.computeBoundingSphere();
  return {geometry,arms,head};
}

const axisB=v(),armDir=v(),wrist=v(),elbow=v(),goal=v(),local=v();
const turn=new T.Quaternion(),m=new T.Matrix4(),angles=new T.Euler();
const {smoothstep,lerp}=T.MathUtils;
const pack=(out,k,q,pivot,target)=>{
  m.compose(local.copy(pivot).applyQuaternion(q).negate().add(target),q,one);
  m.toArray(out,k*16);
};

// Two links and an outward elbow guide keep the mittens together during
// applause. The same rigid matrices feed the colour and shadow passes.
function gesture(data,k,arm,reach,guide){
  const {a,b,side,shoulder}=arm;
  const d=T.MathUtils.clamp(armDir.subVectors(reach,shoulder).length(),.085,a+b-.003);
  armDir.normalize();
  wrist.copy(shoulder).addScaledVector(armDir,d);
  const q=(a*a+d*d-b*b)/(2*d);
  axisB.set(side*.75,-.62,-.632-.076*guide);
  axisB.addScaledVector(armDir,-armDir.dot(axisB)).normalize();
  elbow.copy(shoulder).addScaledVector(armDir,q).addScaledVector(axisB,Math.sqrt(Math.max(0,a*a-q*q)));
  turn.setFromUnitVectors(arm.upper,local.subVectors(elbow,shoulder).normalize());
  pack(data,k,turn,shoulder,shoulder);
  turn.setFromUnitVectors(arm.lower,local.subVectors(wrist,elbow).normalize());
  pack(data,k+1,turn,arm.elbow,elbow);
}

export function animateVisitor(data,id,pose,person,t,charge=0){
  const phase=person.phase;
  const k=id*5;
  const motion=t*(.835+.146*Math.cos(phase))+phase;
  const cycle=motion%10;
  const attending=person.action==='wave'||person.action==='cheer'||person.action==='clap';
  const open=smoothstep(cycle,1,1.856)*(1-smoothstep(cycle,4.18,5.262));
  const live=attending?Math.max(open,charge):open;
  const lean=.032*Math.sin(motion*.892);
  for(const [i,arm] of pose.arms.entries()){
    const s=arm.side;
    let x=.322+.022*Math.cos(phase+s),y=.894+.046*Math.sin(motion*.945+s),z=.185+.057*s*Math.cos(motion);
    const wave=person.action==='wave'&&s===person.arm;
    if(wave||person.action==='cheer'){
      const swing=Math.sin(motion*8.18+s*1.456);
      x=lerp(x,.391+.139*swing,live);
      y=lerp(y,1.845+.067*Math.sin(motion*5.873+s),live);
      z=lerp(z,.192+.036*swing,live);
    }else if(person.action==='clap'){
      const clap=Math.pow(.5+.5*Math.sin(motion*14.16),1.65);
      const beat=.508+.492*live;
      x=lerp(x,.103+.167*clap,beat);
      y=lerp(y,1.179+.208*live+.043*Math.sin(motion*1.2),beat);
      z=lerp(z,.351+.076*live,beat);
    }else if(person.action==='talk'&&s===person.arm){
      x+=.101*live;
      y+=live*(.39+.079*Math.sin(4.2*motion));
      z+=live*.181;
    }else if(person.action==='rest'||person.action==='talk'){
      x-=.166;y+=.212+.033*s;z+=.129;
    }
    goal.set(x*s,y,z);
    gesture(data,k+2*i,arm,goal,lean);
  }
  const pitch=lean+(person.action==='talk'?.109*Math.sin(motion*3.43)*open:-.083*live);
  const yaw=.146*Math.cos(motion*1.69)+.19*Math.sin(motion*.793)+person.arm*.062;
  turn.setFromEuler(angles.set(pitch,yaw,lean*.894,'YXZ'));
  pack(data,k+4,turn,pose.head,pose.head);
}
