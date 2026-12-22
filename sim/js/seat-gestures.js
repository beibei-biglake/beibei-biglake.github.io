import * as T from '../vendor/three.module.min.js';

const {smoothstep}=T.MathUtils;

// Each occupied place keeps its own gesture clock. The passenger opposite
// an occupied viewing seat occasionally responds to the viewer. Other
// guests hold their gloves together or turn to the window.
export function seatGesture(out,seat,seconds){
  const elapsed=seconds-(seat.greetAt??-100);
  const dt=(seat.greetAt!=null&&elapsed>=0)?elapsed%21.3:(seconds+seat.offset)%18.7;
  const wave=seat.greetAt!=null||seat.wave;
  const reach=smoothstep(dt,.31,.94)*(1-smoothstep(dt,2.32,3.08));
  const lift=smoothstep(dt,.17,.84)*(1-smoothstep(dt,2.48,3.24));
  const flick=Math.sin((dt-.96)*9.8)*smoothstep(dt,.81,1.22)*(1-smoothstep(dt,2.16,2.438));
  const rest=.5+.5*Math.sin(1.17*seconds+seat.offset*.83);
  const shoulder=.021+.072*rest+reach*(wave ? .89 : .128);
  const elbow=.019+.106*(1-rest)+lift*(wave?1.482:.353);
  const yaw=wave?lift*(.191+.093*flick):-.057*lift;
  const wrist=wave ? .357*flick : .192*lift;
  return out.set(seat.arm*shoulder,elbow,yaw,wrist);
}

export function sleeveSkin(bones,geometry,map,count){
  const weight=geometry.attributes.skinWeight,index=geometry.attributes.skinIndex;
  const arm=bones.map(({name})=>{
    const side=name.endsWith('_L')?1:-1;
    if(/^upper_arm_/.test(name))return side;
    if(/^(forearm|elbow_pad)_/.test(name))return side*2;
    if(/^(hand|thumb|fingers)_/.test(name))return side*3;
    return 0;
  });
  const data=new Uint8Array(4*count);
  for(let i=0;i<map.length;i++){
    const j=map[i]*4;
    if(j<0)continue;
    for(let k=0;k<4;k++){
      const w=weight.getComponent(i,k);
      if(w===0)continue;
      const bone=arm[index.getComponent(i,k)];
      if(!bone)continue;
      const slot=j+Math.abs(bone)-1;
      data[slot]=Math.min(255,data[slot]+Math.round(w*255));
      data[j+3]=bone===Math.abs(bone)?255:0;
    }
  }
  return new T.Uint8BufferAttribute(data,4,true);
}

// The three rotations act about the fitted shoulder, elbow and wrist.
// Mirroring X shares the same axes between mittens. Reusing this vertex
// function for the shadow map keeps the glove attached to its shadow.
export const gestureShader=`
  attribute vec4 sleeve,movement;
  mat2 hinge(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}
  vec3 liftArm(vec3 v,float point){
    float side=2.*sleeve.a-1.;
    if(side*movement.x<=0.||dot(sleeve.xyz,vec3(1.))<.001)return v;
    v.x*=side;
    vec3 S=vec3(.213,1.2584,.0382)*point;
    vec3 E=vec3(.2087,.9562,.1001)*point;
    vec3 W=vec3(.1029,.9213,.3606)*point;
    mat2 upper=hinge(abs(movement.x));
    mat2 fore=hinge(movement.y);
    mat2 spin=hinge(movement.z);
    mat2 palm=hinge(movement.w);
    vec3 a=v-S,b=v-E,c=W-E,offset=E-S;
    a.yz=upper*a.yz;
    offset.yz=upper*offset.yz;
    b.xz=spin*b.xz;
    b.yz=fore*b.yz;
    c.xz=spin*c.xz;
    c.yz=fore*c.yz;
    vec3 h=b-c;
    h.xy=palm*h.xy;
    vec3 delta=(a+S-v)*sleeve.x+(S+offset+b-v)*sleeve.y+(S+offset+c+h-v)*sleeve.z;
    v+=delta;
    v.x*=side;
    return v;
  }
`;
