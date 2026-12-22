import { readFileSync } from 'node:fs';
import { decodePng } from './png-codec.mjs';
import { assembleWorld } from '../../sim/js/terrain.js';

// No browser or remote data needed. The heightmap is stored as RGB, while the
// in-game Canvas API supplies RGBA. The two colour channels carry elevation.
export function readWorld() {
  const read=file=>readFileSync(new URL('../../data/sim/beidahu/'+file,import.meta.url));
  const trees=read('trees.bin');
  return assembleWorld({
    manifest:JSON.parse(read('manifest.json')),
    trailsData:JSON.parse(read('trails.json')),
    liftsData:JSON.parse(read('lifts.json')),
    treeBuf:trees.buffer.slice(trees.byteOffset,trees.byteOffset+trees.byteLength),
    hmPixels:decodePng(read('heightmap.png')),
    relief:decodePng(read('relief.png')),
    woods:decodePng(read('woods.png')),
    normPixels:decodePng(read('normalmap.png')),
    splatPixels:decodePng(read('splatmap.png')),
  });
}
