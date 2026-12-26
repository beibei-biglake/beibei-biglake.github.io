import {SkiPhysics} from './physics.js';
import {SpecialZonesSystem} from './zones.js';
import {snapshot} from './ghost.js';

// A repeatable 60 Hz reference run. Keep scores, contacts and checkpoints
// separate from the player. No renderer, storage or sharing token required.
export function parkLine(world,board,observe){
  const racer=new SkiPhysics(world);
  racer.setBoardType(board);
  racer.resetToTrail('zone-park');
  racer.specialZones=new SpecialZonesSystem(null,world);
  observe(racer,0);
  for(let i=1;i<=60*40&&!racer.finished;i++){
    racer.step(1/60,{left:!racer.grounded&&racer.airTime<.743,grab:true,airSteer:false});
    observe(racer,i);
  }
  return racer;
}

export function parkChallenger(world){
  const samples=[];
  const p=parkLine(world,'snowboard',(r,i)=>{
    if(!(i%3)||r.finished)samples.push(snapshot(r,r.runDistanceM));
  });
  if(!p.finished)return null;
  return {trailId:'zone-park',nick:'公园试滑员',boardType:p.boardType,
    bestTime:samples.at(-1)[0],maxSpeedKmh:Math.round(p.maxSpeedReached*3.6),
    trickScore:p.specialZones.trickScore,samples};
}
