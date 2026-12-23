// The queue, terrain, vehicle and proximity hint share the measured rope
// endpoints. Local +Z always faces along the line, away from the bullwheel.
const lines={
  B:{
    title:'南楼山顶',vehicle:'六人吊椅',chair:true,interval:11,
    link:'osm-1245451201',alternate:'osm-917201347',altName:'滑追风',primary:'滑南楼',
  },
  D:{
    title:'半山站',vehicle:'八人吊厢',chair:false,interval:15,
    link:'osm-1245451203',access:'osm-1245451205',alternate:'osm-1245451201',altName:'去 B 索',primary:'滑岗梁',
  },
};

export function dockPoint(d,u,v){
  return {x:d.stationX+u*d.cos+v*d.sin,z:d.stationZ-u*d.sin+v*d.cos};
}

export function liftDocks(lifts,height){
  const docks=[];
  for(const {name,points} of lifts){
    const line=lines[name];
    if(!line||points.length<2)continue;
    for(const upper of [false,true]){
      const [x,,z]=points.at(upper?-1:0),[a,,b]=points.at(upper?-2:1);
      const yaw=Math.atan2(a-x,b-z);
      const bed=height(x,z)+(upper ? .69 : line.chair ? .86 : .59);
      const d={...line,dock:true,upper,code:name,id:name+(upper?'-unload':'-load'),
        exitId:'lift-exit-'+name,stationX:x,stationZ:z,stationY:bed,
        yaw,sin:Math.sin(yaw),cos:Math.cos(yaw)};
      d.gate=dockPoint(d,1.7,-13.6);
      docks.push(d);
    }
  }
  return docks;
}

// Groom the last gap to the queue without altering the measured OSM
// lines, timing gates, saved route ids or race distances.
export function transferLanes(world){
  const lanes=[];
  for(const dock of world.liftDocks){
    if(dock.upper)continue;
    const source=world.trails.find(t=>t.id===dock.link);
    if(!source)continue;
    const points=dock.chair?source.points.slice():source.points.slice(0,2);
    if(dock.chair){
      // The survey starts at the H6 trailhead. Its first chord cuts
      // straight back through the D summit hut. Start on its east apron,
      // clear of the piste sign, then merge onto the measured traverse.
      const exit=world.liftExits.find(e=>e.id==='lift-exit-D');
      if(exit){
        const skirt=[[16.8,13.8],[16.8,-12.6]].map(([u,v])=>{
          const {x,z}=dockPoint(exit,u,v);
          return [x,world.getHeight(x,z),z];
        });
        points.splice(0,1,...skirt);
      }
    }
    const bend=dock.chair?[[23,-16],[11,-14]]:[[21,6],[21,-18],[14,-16]];
    for(const [u,v] of bend){
      const {x,z}=dockPoint(dock,u,v);
      points.push([x,world.getHeight(x,z),z]);
    }
    const {x,z}=dock.gate;
    points.push([x,world.getHeight(x,z),z]);
    lanes.push({dock,points,halfWidth:7.5,lengthM:points.slice(1).reduce((s,p,i)=>
      s+Math.hypot(p[0]-points[i][0],p[2]-points[i][2]),0)});
  }
  return lanes;
}

// Retain the same set of trees and collider indices. A trunk immediately
// outside the old B pylon would now sit on the edge of the loading deck.
export function clearDockTrees(docks,x,z){
  for(const d of docks){
    const dx=x-d.stationX,dz=z-d.stationZ;
    // On the left turn out of H10 the open strip leads to B's apron.
    // Keep the trees on its uphill edge clear of the skier's line.
    if(d.chair&&!d.upper&&dz>-54&&dz<-23&&Math.abs(dx+.39*dz)<11)
      return {x:d.stationX-.39*dz+22,z};
    if(Math.abs(dx)>16||Math.abs(dz)>16)continue;
    const u=dx*d.cos-dz*d.sin,v=dx*d.sin+dz*d.cos;
    if(Math.abs(u)<13&&v>-16&&v<12)return dockPoint(d,u<0?-21:24,v);
  }
}
