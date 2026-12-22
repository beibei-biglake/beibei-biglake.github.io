// Actual fitted GLB and pole controllers for camera and replay tests.
import {readFile} from 'node:fs/promises';
import * as T from '../sim/vendor/three.module.min.js';
import {GLTFLoader} from '../sim/vendor/GLTFLoader.js';
import {RiderRigController} from '../sim/js/rider-rig.js';
import {RiderVisuals} from '../sim/js/rider-fx.js';
import {SnowContact} from '../sim/js/snow-contact.js';
import {fitBoards} from '../sim/js/rider-boards.js';
import {fitPoles} from '../sim/js/ski-poles.js';

export async function buildRider(type){
  const model=name=>readFile(new URL('../sim/models/'+name,import.meta.url));
  const spec=JSON.parse(await model('rig-spec.json'));
  const data=await model('rider-'+type+'.glb');
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  const rig=new RiderRigController(scene,'rider-'+type,spec);
  const night={value:0};
  fitBoards(rig,night);
  const ski=type==='ski',root=new T.Group(),leanGroup=new T.Group();
  root.add(leanGroup);leanGroup.add(scene);
  return Object.assign(Object.create(RiderVisuals.prototype),{
    root,leanGroup,contact:new SnowContact(),currentBoard:type,
    skiRig:ski?rig:null,snowboardRig:ski?null:rig,
    poleSet:ski?fitPoles(rig,night):null,
  });
}
