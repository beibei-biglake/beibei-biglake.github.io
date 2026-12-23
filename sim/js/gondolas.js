import * as T from '../vendor/three.module.min.js';
import {prepareSeats,travellers} from './passengers.js';
import {skiRack} from './ski-rack.js';
import {badges} from './gondola-badge.js';
import {createKitLight} from './alpine-material.js';
import {gondolaShell,gripMesh} from './gondola-shell.js';
import {carriageFinish,panoramicGlass} from './gondola-finish.js';
import {chairFleet} from './chairlift.js';
import {cabinPivot} from './lift-path.js';

const dockHeight=.085,dockPivot=3.567-dockHeight;

// The transfer grip uses a shorter carrier under the platform ceiling.
// The outside rack stays behind the queue, clear of the 4.8 m exit.
export function parkedCabins(world,routes){
  const fleet=[];
  for(const st of world.liftExits||[]){
    const route=routes.find(r=>r.name===st.liftCode[0]);
    if(!route)continue;
    const matrix=new T.Matrix4().makeRotationY(st.exitYaw).setPosition(st.stationX,st.stationY,st.stationZ)
      .multiply(new T.Matrix4().makeTranslation(route.chair?-4.254:-3.55,dockHeight,route.chair?-.414:1.581));
    if(route.chair)matrix.scale(new T.Vector3(.855,1,1));
    const clamp=matrix.clone().multiply(new T.Matrix4().makeTranslation(0,dockPivot,0));
    fleet.push({matrix,route,id:route.cars,parked:true,clamp,grip:new T.Vector3().setFromMatrixPosition(clamp)});
  }
  return fleet;
}

export function gondolas(world,light,weather,add,fleet,slots,metal){
  prepareSeats(fleet);

  const count=fleet.length;
  const chairs=chairFleet(add,fleet,metal,dockPivot);
  const racks=skiRack(fleet,add,light);
  const plate=badges(fleet,light,add);
  const hull=carriageFinish(light);
  const probe=createKitLight(light,weather);
  const passengers=travellers(slots,fleet,add,light,probe);
  const glass=panoramicGlass(light,probe);
  const distant=gondolaShell(false),near=gondolaShell(true);
  const cars=add(near.hull,hull,count,'Alpine cabins');
  const short=gondolaShell(true,dockPivot);
  short.glass.dispose();
  const docked=add(short.hull,hull,fleet.filter(c=>c.parked).length,'Platform cabins');
  const panes=add(near.glass,glass,count,'Panoramic glazing');
  const clamps=add(gripMesh(),hull,count,'Grips');
  const remote=add(distant.hull,hull,count,'Distant cabins');
  panes.castShadow=panes.receiveShadow=false;
  panes.renderOrder=2;
  const site=new T.Vector3();
  let closest=Infinity;
  return {
    begin(){closest=Infinity;},
    put(car,camera,time){
      const d=camera.distanceToSquared(car.grip);
      car.detailed=d<(car.detailed?126**2:114**2);
      if(car.parked&&!car.detailed)return;
      if(car.route.chair)chairs.put(car);
      if(!car.detailed){
        if(car.route.chair)return;
        remote.setMatrixAt(remote.count++,car.matrix);
        return;
      }
      if(!car.route.chair||(!car.parked&&car.time<=car.route.path[car.route.endUphill].seconds+.85)){
        passengers?.put(car,d,time,car.viewer);
        if(!car.route.chair||d<69**2)racks(car);
      }
      plate(car);
      if(!car.route.chair){
        const body=car.parked?docked:cars;
        body.setMatrixAt(body.count++,car.matrix);
        panes.setMatrixAt(panes.count++,car.matrix);
      }
      clamps.setMatrixAt(clamps.count++,car.clamp);
      if(d<closest){
        closest=d;
        site.copy(car.grip);
        site.y-=car.parked?dockPivot:cabinPivot;
      }
    },
    finish(dt){
      if(closest<Infinity)probe?.update(world,site,dt);
    },
    get count(){return remote.count+cars.count+docked.count+(chairs?.count||0);},
    get near(){return cars.count+docked.count+(chairs?.near||0);},
  };
}
