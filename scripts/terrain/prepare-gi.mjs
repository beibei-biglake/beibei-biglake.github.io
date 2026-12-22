import {mkdirSync,writeFileSync} from 'node:fs';
import * as T from '../../sim/vendor/three.module.min.js';
import {readWorld} from './read-world.mjs';
import {distantForest} from '../../sim/js/forest-crowns.js';
import {collectTrees} from '../../sim/js/winter-forest.js';
import {createMountainLight} from '../../sim/js/mountain-light.js';

const world=readWorld();
const dir=new URL('../../sim/models/src/terrain-ultra/work/',import.meta.url);
mkdirSync(dir,{recursive:true});
const grid=new Float32Array(1025*1025);
for(let z=0;z<=1024;z++)for(let x=0;x<=1024;x++){
  grid[z*1025+x]=world.renderHeights[2*z*world.hmSize+2*x];
}
writeFileSync(new URL('surface.bin',dir),grid);
const trees=collectTrees(world);
const light=createMountainLight().uniforms;
const mesh=distantForest(world,trees,new T.Texture(),light,{value:new T.Vector4()});
const {anchor,shape}=mesh.geometry.attributes;
const markers=new Float32Array(6*anchor.count);
for(let i=0;i<anchor.count;i++){
  const x=anchor.getX(i),y=anchor.getY(i),z=anchor.getZ(i);
  const kind=anchor.getW(i), width=Math.hypot(shape.getX(i),shape.getY(i));
  const radius=kind<3?3.7:kind<5?2.78:8.8;
  markers.set([x,-z,y,width*radius,shape.getZ(i)*(kind<5?15.8:13.6),kind],6*i);
}
writeFileSync(new URL('canopy.bin',dir),markers);
console.log(grid.length,'height samples,',anchor.count,'Blender crown locations.');
