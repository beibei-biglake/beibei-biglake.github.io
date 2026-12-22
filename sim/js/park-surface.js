// The freestyle line is raised above two separate surfaces. Physics uses the
// base height field. Rendering uses the top of the groomed piste triangles.
// Add the same profile to both and keep the original snow sampler for meshes.
import {MathUtils} from '../vendor/three.module.min.js';
const {clamp,smoothstep}=MathUtils;

export function parkProfile(f,x,z){
  const half=f.width*.5;
  const d=f.length*.5;
  const side=Math.abs(x);
  if(f.type==='jump'){
    if(z<=-d||z>=d+f.back||side>half+f.bank)return 0;
    const t=clamp((z+d)/f.length,0,1);
    const taper=1-smoothstep(side,half,half+f.bank);
    // Blend the run-in to the piste, cut the lip cleanly and roll over onto
    // the back of the table. Leave support under the nose at take-off.
    const back=1-smoothstep(z,d+.28,d+f.back);
    return f.height*Math.pow(t,1.82)*taper*back;
  }
  const slope=f.style==='rainbow';
  const height=slope?.45:f.height;
  if(z< -d-f.apron||z>d+f.exit||side>half+f.bank)return 0;
  const top=height+(slope?(f.height-height)*Math.sin(Math.PI*clamp((z+d)/f.length,0,1))**2:0);
  const ramp=smoothstep(z,-d-f.apron,-d)*(1-smoothstep(z,d,d+f.exit));
  const feather=1-smoothstep(side,half,half+f.bank);
  if(Math.abs(z)>d)return top*ramp*feather;
  const ends=1-smoothstep(d-Math.abs(z),.02,1.3);
  return side<=half?top:top*feather*Math.max(ends,1-smoothstep(side,half,half+.08));
}

export function installParkSurface(world){
  const park=world.manifest.parkZone;
  if(world.terrainPark||!park?.features?.length)return world.terrainPark;
  const bare=world.snowHeight||world.getHeight;
  const features=park.features.map((f,i)=>{
    const jump=f.type==='jump';
    const back=jump?f.height*1.24+.85:0;
    const bank=jump?1.26+f.height*.58:.83;
    const apron=jump?0:3.5,exit=jump?0:3.7;
    const reach=Math.hypot(f.width*.5+bank,f.length*.5+Math.max(apron,back,exit))+1;
    const sin=Math.sin(f.yaw),cos=Math.cos(f.yaw);
    const u=(x,z)=>(x-f.x)*cos-(z-f.z)*sin;
    const v=(x,z)=>(x-f.x)*sin+(z-f.z)*cos;
    const wx=(x,z)=>f.x+x*cos+z*sin;
    const wz=(x,z)=>f.z-x*sin+z*cos;
    const run={...f,index:i,bank,back,apron,exit,reach,sin,cos,u,v,wx,wz};
    run.base=(x,z)=>bare(wx(x,z),wz(x,z));
    run.ground=(x,z)=>run.base(x,z)+parkProfile(run,x,z);
    return run;
  });
  const x0=Math.min(...features.map(f=>f.x-f.reach));
  const x1=Math.max(...features.map(f=>f.x+f.reach));
  const z0=Math.min(...features.map(f=>f.z-f.reach));
  const z1=Math.max(...features.map(f=>f.z+f.reach));
  const near=(x,z)=>{
    if(x<x0||x>x1||z<z0||z>z1)return null;
    for(const f of features)if(Math.abs(x-f.x)<f.reach&&Math.abs(z-f.z)<f.reach)return f;
    return null;
  };
  const lift=(x,z)=>{
    const f=near(x,z);
    return f?parkProfile(f,f.u(x,z),f.v(x,z)):0;
  };
  world.terrainPark={features,bare,near,lift};
  world.snowHeight=(x,z)=>bare(x,z)+lift(x,z);
  world.supportHeight=(x,z)=>world.getHeight(x,z)+lift(x,z);
  return world.terrainPark;
}

// Queue a deliberate pop on the last part of the in-run. A miss or an
// ordinary jump away from the lip still belongs to the regular physics.
export function queueParkJump(p,x,z){
  const f=p.world.terrainPark?.near(x,z);
  if(f?.type!=='jump'||Math.abs(f.u(x,z))>f.width*.5)return false;
  const v=f.v(x,z);
  if(v<-.37*f.length||v>.5*f.length||p.speed<=5.5)return false;
  if(p.vel.x*f.sin+p.vel.z*f.cos<=3.5)return false;
  p.parkPop=f;
  return true;
}
