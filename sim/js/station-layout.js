import {MAJOR_LIFT_EXITS} from './trail-format.js';
import * as T from '../vendor/three.module.min.js';

// H and K sit at forks on the edge of Qingyun. Offset from the centre of
// the approach, turning the ramp back towards its own marked piste.
export function stationLayouts(world){
  return MAJOR_LIFT_EXITS.map(def=>{
    const tr=world.trails.find(t=>t.id===def.primaryTrailId)||world.heroTrail;
    const a=tr.points[0],b=tr.points[Math.min(3,tr.points.length-1)];
    const dir=Math.atan2(b[0]-a[0],b[2]-a[2]);
    const dx=Math.sin(dir),dz=Math.cos(dir);
    const side=def.stationOffsetSideM,back=def.stationOffsetBackM;
    const stationX=a[0]-dx*back-dz*side;
    const stationZ=a[2]-dz*back+dx*side;
    const exitYaw=dir+(def.exitAngle||0);
    const sin=Math.sin(exitYaw),cos=Math.cos(exitYaw);
    const height=(x,z)=>world.getHeight(stationX+x*cos+z*sin,stationZ-x*sin+z*cos);
    const deck=height(0,0),edge=height(0,6);
    // On a steep approach recess the uphill portion into the slope.
    const stationY=deck+T.MathUtils.clamp((edge-deck)*.46,-.86,.24)+.153;
    const launch=6.8+Math.min(3.7,Math.max(0,stationY-edge-.4)*5.7);
    return {approachLengthM:8,...def,stationX,stationY,stationZ,exitYaw,
      sin,cos,launch,spawnX:stationX+launch*sin,spawnZ:stationZ+launch*cos};
  });
}

// Test the apron in station coordinates. A short margin lets the final net
// pole stand clear of the roof instead of hanging through the platform.
export function inStation(x,z,exits){
  for(const st of exits){
    const a=x-st.stationX,b=z-st.stationZ;
    if(Math.abs(a)>23||Math.abs(b)>23)continue;
    const u=a*st.cos-b*st.sin,v=a*st.sin+b*st.cos;
    if(Math.abs(u)<9.9 && v>-9.3 && v<16.3)return true;
  }
  return false;
}

export const apronWidth=17,apronDepth=14;

// Splice the access ramp into the same geometry used for board contact.
// The surface falls below the snow at the far lip. A buried skirt at
// each side keeps the foundation watertight over a cross slope.
export function addApron(world,st,buffers,start,write){
  const {pos,normal,color,course,uv,index}=buffers;
  const {sin,cos,stationX,stationY,stationZ}=st;
  const C=apronWidth,D=apronDepth;
  let k=start;
  // Rope terminals need a full-width level deck on both sides of the
  // turning wheel. Blend the apron into the cross slope on all four edges.
  const apronEdge=t=>Math.sign(t)*T.MathUtils.lerp(8,21,Math.abs(t)*2-1);
  const extent=t=>Math.abs(t)<=.5?t*16:apronEdge(t);
  const origin=4.6, length=9.7;
  for(let i=0;i<D;i++){
    const t=i/(D-1),z=st.dock?extent(2*t-1):origin+length*t;
    const ease=T.MathUtils.smoothstep(t,.08,.94);
    for(let j=0;j<C;j++,k++){
      const side=j===0||j===C-1;
      const u=(j-8)/7;
      const w=Math.max(-1,Math.min(1,u));
      const across=st.dock?extent((j-8)/8):w*(6.798-1.449*t)+(side ? .156*Math.sign(u):0);
      const x=stationX+z*sin-across*cos;
      const y=stationZ+z*cos+across*sin;
      const ground=world.getHeight(x,y);
      const target=ground+.212-.54*T.MathUtils.smoothstep(t,.76,1);
      let h=stationY+.037+T.MathUtils.smoothstep(t,0,.19)*.042;
      h+=(target-h)*ease;
      if(st.dock){
        const radius=Math.max(across,-across-(st.upper?0:2.4),Math.abs(z));
        h=T.MathUtils.lerp(stationY,ground+.155,T.MathUtils.smoothstep(radius,8,19.2));
        if(side||i===0||i===D-1)h=Math.min(ground-1,h-.48);
      }else if(side)h=Math.min(ground-1,h-.44);
      pos[k*3]=x;pos[k*3+1]=h;pos[k*3+2]=y;
      uv[k*2]=across;uv[k*2+1]=z;
      course[k*3]=-cos;course[k*3+1]=sin;
      course[k*3+2]=side?1:.22+.58*w*w;
      color[k*3]=side?139:240;
      color[k*3+1]=side?164:246;
      color[k*3+2]=side?191:255;
      if(i+1<D&&j+1<C){
        index[write++]=k; index[write++]=k+1; index[write++]=k+C;
        index[write++]=k+1; index[write++]=k+C+1; index[write++]=k+C;
      }
    }
  }
  const a=new T.Vector3(),b=new T.Vector3(),delta=new T.Vector3();
  for(let i=0;i<D;i++)for(let j=0;j<C;j++){
    const at=start+i*C+j;
    a.fromArray(pos,3*(j>=C-2?at:at+1)).sub(delta.fromArray(pos,3*(j<=1?at:at-1)));
    b.fromArray(pos,3*(i===D-1?at:at+C)).sub(delta.fromArray(pos,3*(i===0?at:at-C)));
    a.cross(b).normalize().toArray(normal,at*3);
  }
  return write;
}
