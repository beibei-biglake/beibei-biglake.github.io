// Use the same planimetric centreline as the map and the trail catalogue.
// The race can stop before the run-out. These helpers never affect its clock.
export function pisteLocation(world,p){
  const trail=p.currentTrail?.points?.length>1?p.currentTrail:p.activeTrail;
  const {x,z}=p.pos,pts=trail.points,cum=world.trailCumMap.get(trail.id);
  let squared=Infinity,along=0;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i],dx=b[0]-a[0],dz=b[2]-a[2];
    const length2=dx*dx+dz*dz;
    if(length2<1e-9)continue;
    const u=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[2])*dz)/length2));
    const error=(a[0]+u*dx-x)**2+(a[2]+u*dz-z)**2;
    if(error<squared){
      squared=error;
      along=cum[i-1]+u*(cum[i]-cum[i-1]);
    }
  }
  const span=cum[cum.length-1],progress=span>0?along/span:0;
  const remaining=(1-progress)*(trail.lengthM||span);
  const onPiste=!p.inPowderZone&&squared<Math.max((trail.halfWidth??0)+10,40)**2;
  return {trail,progress,along,remaining,onPiste};
}

export function metresLabel(m){
  return m>=999.5?(m/1000).toFixed(2)+' km':Math.round(m)+' m';
}

// Axes of the screen relative to the local terrain. A heading of zero
// points uphill along +Z, as it does on the printed resort map.
export function mapProjection(x,z,px,py,scale,heading=0){
  const a=-Math.cos(heading)*scale,b=-Math.sin(heading)*scale;
  const tx=px-x*a+z*b,ty=py-x*b-z*a;
  return {
    scale,a,b,tx,ty,
    screen:(wx,wz)=>[wx*a-wz*b+tx,wx*b+wz*a+ty],
    world:(i,j)=>[((i-tx)*a+(j-ty)*b)/scale**2,((j-ty)*a-(i-tx)*b)/scale**2],
  };
}

// Share the original scoring thresholds with the projected marker on the map.
export function timingZone(trail,drop,height,distance,grounded=true,pos=null){
  if(trail.isPark){
    // The old 95 m radius stopped the run inside the rainbow box. The last
    // kicker starts at 243 m. Count the landing even if it clears the run-out.
    if(!grounded||drop<trail.verticalDrop*.77)return false;
    if(distance<=7.5)return true;
    if(!pos)return false;
    const a=trail.points[0],b=trail.points.at(-1);
    const dx=b[0]-a[0],dz=b[2]-a[2];
    return (pos.x-b[0])*dx+(pos.z-b[2])*dz>=-7.5*Math.hypot(dx,dz);
  }
  return drop>Math.min(260,(trail.verticalDrop||260)*.65)&&
    (distance<95||height<=(trail.finishElevM||555));
}

// The position shown is a centreline estimate. The real check runs on the
// skier every physics step, so a traverse or a jump can move the split.
export function timingPoint(world,trail,startElev){
  const pts=trail.points,end=pts[pts.length-1];
  const cum=world.trailCumMap.get(trail.id);
  let lowest=startElev;
  for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i];
    const x=b[0],z=b[2],height=world.getHeight(x,z);
    const dist=Math.hypot(x-end[0],z-end[2]);
    const previousLow=lowest;
    lowest=Math.min(lowest,height);
    if(!timingZone(trail,startElev-lowest,height,dist))continue;
    let lo=0,hi=1;
    for(let j=0;j<12;j++){
      const t=(hi+lo)/2;
      const u=a[0]+(x-a[0])*t,v=a[2]+(z-a[2])*t;
      const y=world.getHeight(u,v);
      if(timingZone(trail,startElev-Math.min(previousLow,y),y,Math.hypot(u-end[0],v-end[2])))hi=t;
      else lo=t;
    }
    return {x:a[0]+(x-a[0])*hi,z:a[2]+(z-a[2])*hi,along:cum[i-1]+hi*(cum[i]-cum[i-1])};
  }
  return null;
}
