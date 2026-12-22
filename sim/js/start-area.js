// Local frame shared by the marker, timber platform, collision pads and jib.
// A free pass through the middle has no effect on speed or lap time.
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
export function approach(f){
  const {cos:c,sin:s}=f;
  const near=p=>Math.abs(p.x-f.x)<38&&Math.abs(p.z-f.z)<38;
  const shapes=[
    [-10.484,0,1.169,1.178],[10.484,0,1.169,1.178],
    [-14.184,.146,2.418,3.476],[-13.701,3.721,1.501,.501],
  ];
  // Resolve the distance to the rounded rectangle, including its corners.
  const local=p=>[(p.x-f.x)*c-(p.z-f.z)*s,(p.x-f.x)*s+(p.z-f.z)*c];
  const push=(p,x,z)=>{p.x+=c*x+s*z;p.z+=c*z-s*x};
  function slide(p){
    const {pos,vel}=p;
    if(!near(pos))return;
    let [x,z]=local(pos);
    for(const [u,v,a,b] of shapes){
      const dx=x-u,dz=z-v;
      if(Math.abs(dx)>a+1.28||Math.abs(dz)>b+1.28)continue;
      let nx=dx-clamp(dx,-a,a),nz=dz-clamp(dz,-b,b);
      const gap=Math.hypot(nx,nz);
      if(gap>=1.201)continue;
      if(gap>1e-6){nx/=gap;nz/=gap}
      else if(a-Math.abs(dx)<b-Math.abs(dz))nx=dx<0?-1:1;
      else nz=dz<0?-1:1;
      const lift=1.247-gap+(gap>1e-6?0:Math.min(a-Math.abs(dx),b-Math.abs(dz)));
      x+=lift*nx;z+=lift*nz;
      push(pos,lift*nx,lift*nz);
      const wx=c*nx+s*nz,wz=c*nz-s*nx;
      const vn=vel.x*wx+vel.z*wz;
      if(vn>-.02)continue;
      const tangent=-vel.x*wz+vel.z*wx;
      // A glancing touch runs along the pad. A head-on strike sheds more
      // speed, then releases toward the nearest open side of the course.
      const sign=Math.abs(tangent)>.6?Math.sign(tangent):Math.sign(-dx*nz-dz*nx)||Math.sign(u);
      const run=sign*Math.max(Math.abs(tangent)*.844,Math.min(2.729,1.452-.114*vn));
      const rebound=Math.min(2.078,.436-.104*vn);
      vel.x=wx*rebound-wz*run;
      vel.z=wz*rebound+wx*run;
      const yaw=Math.atan2(vel.x,vel.z)-p.heading;
      p.heading+=Math.atan2(Math.sin(yaw),Math.cos(yaw))*.741;
      p.carveIntensity=Math.max(p.carveIntensity,1.26);
      if(vn<-.68&&p.netGrazeCooldown<=0){
        const side=(Math.cos(p.heading)*wx-Math.sin(p.heading)*wz)>0?1:-1;
        p.collisionRecoilSide=side;
        p.collisionRecoilTimer=.312;
        p.netGrazeCooldown=.29;
        p.collisionEvent={type:'net-graze',intensity:clamp(-vn/9,.216,.984),side,shakeSec:.16};
      }
    }
  }
  function blocks(x,z,dx,dz,margin){
    // Slab intersection over the finite rider-to-lens segment.
    for(const [u,v,w,d] of shapes){
      const ix=1/(dx||1e-9),iz=1/(dz||1e-9);
      const a=(u-w-margin-x)*ix,b=(u+w+margin-x)*ix;
      const h=(v-d-margin-z)*iz,k=(v+d+margin-z)*iz;
      if(Math.max(0,Math.min(a,b),Math.min(h,k))<Math.min(1,Math.max(a,b),Math.max(h,k)))return true;
    }
    return false;
  }
  function guide(eye,p,prev,fresh,dt){
    if(!near(p)){prev.set(0,0,0);return}
    const [x,z]=local(p),[u,v]=local(eye),dx=u-x,dz=v-z;
    const margin=.566;
    if(fresh)prev.z=0;
    const radius=Math.hypot(dx,dz);
    const reach=radius+1.585;
    const probe=reach/Math.max(.01,radius);
    if(!prev.z&&!blocks(x,z,probe*dx,probe*dz,margin))return;
    // Keep the same side of the post while the board rebounds. Seed the
    // search with the previous visible ray, so a tiny steering change cannot
    // send the lens to the opposite side in one frame.
    let aim=Math.atan2(dz,dx);
    if(!fresh&&prev.z){
      const delta=aim-prev.x;
      const rad=Math.atan2(Math.sin(delta),Math.cos(delta));
      const turn=Math.max(.001,dt*3.39);
      if(Math.abs(rad)<=turn&&!blocks(x,z,dx*probe,dz*probe,margin)){prev.z=0;return}
      aim=prev.x+clamp(rad,-turn,turn);
    }
    const valid=a=>!blocks(x,z,reach*Math.cos(a),reach*Math.sin(a),margin);
    if(!valid(aim)){
      for(let j=1;j<=121;j++){
        const angle=j*.026;
        let side=0;
        if(valid(aim-angle))side=-1;
        else if(valid(aim+angle))side=1;
        if(!side)continue;
        let low=angle-.026,high=angle;
        for(let k=0;k<6;k++){
          const mid=(low+high)*.5;
          if(valid(aim+side*mid))high=mid;
          else low=mid;
        }
        aim+=side*high;
        break;
      }
    }
    // Release the last bit of clearance gradually when the far end of
    // the extended probe slides off a corner.
    if(prev.z){
      const d=aim-prev.x;
      const limit=Math.max(.001,dt*4);
      const held=prev.x+clamp(Math.atan2(Math.sin(d),Math.cos(d)),-limit,limit);
      if(!blocks(x,z,radius*Math.cos(held),radius*Math.sin(held),.414))aim=held;
    }
    push(eye,radius*Math.cos(aim)-dx,radius*Math.sin(aim)-dz);
    prev.set(aim,radius,1);
  }
  return {slide,guide,blocks,local,shapes};
}
