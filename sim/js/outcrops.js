import * as T from '../vendor/three.module.min.js';
import {terrainHeight} from './snow-contact.js';
import {forestRandom} from './rime-trees.js';
import {patchCliff} from './crag-material.js';

const cell=96;
const cellKey=(x,z)=>x*4096+z;
const {smoothstep}=T.MathUtils;

// Find the flanks of engineered cuts, then cast downslope to the toe of
// each cut for the smaller blocks. Anchors are re-fitted on every LOD change.
// This is a visual layer, with no changes to the groomed trail or colliders.
export function surveyOutcrops(world,segments){
  const grid=new Map(), counts=new Uint32Array(7);
  const n=world.splatSize, span=world.manifest.worldSizeM, step=span/(8*segments);
  const data=world.splatData;
  const h=(x,z)=>terrainHeight(world,x,z,step);
  const bush=world.manifest.powderZone;
  const court=world.manifest.landmarks?.find(p=>p.id==='beimei-village');
  const safe=(x,z,limit)=>{
    if(bush && (x-bush.center[0])**2+(z-bush.center[2])**2<240**2)return false;
    const info=world.getSurfaceInfo(x,z);
    return info.piste<.02 && info.corridor<limit;
  };
  const place=(x,z,index,w,v,d,yaw,sink)=>{
    // Excavations can create new steep faces on coarse grids. Leave the
    // hotel forecourt, terrace and passage clear on every quality tier.
    if(court){
      const radius=Math.max(w,v,d);
      if(Math.abs(x-court.x)<66+radius&&Math.abs(z-court.z)<60+radius)return;
    }
    const key=cellKey(Math.floor(x/cell),Math.floor(z/cell));
    if(!grid.has(key))grid.set(key,[]);
    const y=h(x,z);
    const position=new T.Vector3(x,y,z);
    const matrix=new T.Matrix4().makeRotationY(yaw);
    matrix.scale(new T.Vector3(w,v,d));
    const xAxis=Math.sin(yaw),zAxis=Math.cos(yaw);
    const tilt=.17*Math.sin(x*.024-z*.022)+.123*Math.cos(x*.21+z*.14);
    const setback=index<4 ? (.512+.247*Math.sin(y*.328+x*.175))*d : 0;
    if(index<4){
      // Bed the top of each shelf into the parent wall. The dip follows
      // the local outcrop for several metres, crossing individual seams.
      const lean=.196+.143*Math.cos(z*.14+y*.34);
      matrix.elements[4]-=xAxis*lean*v;
      matrix.elements[6]-=zAxis*lean*v;
    }
    matrix.elements[1]=w*tilt;
    if(index>=4){
      // Let the rock fan follow the toe, including the loose side stones.
      const dx=(h(x+1,z)-h(x-1,z))*.5;
      const dz=(h(x,z+1)-h(x,z-1))*.5;
      const e=matrix.elements;
      const adapt=Math.min(.765,.45/Math.max(.001,Math.hypot(dx,dz)));
      e[1]=.44*w*tilt+adapt*(dx*e[0]+dz*e[2]);
      e[9]=adapt*(dx*e[8]+dz*e[10]);
    }
    matrix.setPosition(x-xAxis*setback,y-sink,z-zAxis*setback);
    const span=Math.max(w,v,d);
    grid.get(key).push({index,matrix,position,sink,span,full:false});
    counts[index]++;
  };
  for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
    const edge=data[4*(i+j*n)+3];
    if(edge<15 || edge>212)continue;
    // Stable local seed: adding one shelf cannot move the next valley.
    const code=i+j*n;
    const random=forestRandom(Math.imul(code^(code>>>9),0x7feb352d)^109418);
    const x=span*(i/(n-1)-.5)+random(-2.88,2.88);
    const z=span*(j/(n-1)-.5)+random(-2.88,2.88);
    const dx=h(x-4,z)-h(x+4,z),dz=h(x,z-4)-h(x,z+4);
    const slope=Math.hypot(dx,dz)/8;
    if(slope<.46 || !safe(x,z,.855))continue;
    const nx=dx/(slope*8),nz=dz/(slope*8);
    const yaw=Math.atan2(nx,nz);
    const field=.5+.27*Math.sin(.053*x-.028*z)+.23*Math.cos(.191*x+.169*z);
    const raw=r=>h(x+r*nx,z+r*nz);
    const drop=raw(-4)-raw(4);
    const rise=smoothstep(drop,4.9,14.);
    const variety=smoothstep(slope,.46,1.4);
    if(drop>3.9 && random()<.14+.51*variety+.31*field){
      const layers=1+Math.min(3,Math.floor((drop/10.5)*random(.52,1.08)));
      for(let r=0;r<layers;r++){
        const offset=8*((r+.5)/layers-.5);
        const shift=random(-2,2);
        const px=x+offset*nx+shift*nz,pz=z+offset*nz-shift*nx;
        if(!safe(px,pz,.86))continue;
        const w=random(.74,1.57)*(.764+.485*rise);
        const v=random(.62,1.08)*(.71+1.03*rise);
        const d=random(.61,1.07)*(.74+.374*variety);
        const sink=v*(.52+1.24*(1.-variety));
        place(px,pz,Math.floor(random(0,4)),w,v,d,yaw+random(-.289,.289),sink);
      }
    }
    if(random()>.46*variety+.24*field)continue;
    // Avoid a floating pile on a very steep bank. Keep small fragments
    // inside the rocky verge above the net and clear of piste junctions.
    for(let t=2;t<=16;t+=2.3){
      const grade=(raw(t-1.75)-raw(t+1.75))/3.5;
      if(grade>.69 || grade<-.22)continue;
      const pitch=random(-1.8,1.8);
      const px=x+t*nx+nz*pitch,pz=z+t*nz-nx*pitch;
      if(!safe(px,pz,.903))break;
      const w=random(.43,1.48);
      place(px,pz,4+Math.floor(random(0,3)),w,w*random(.71,1.11),w,yaw+random(-.6,.6),w*.29);
      break;
    }
  }
  return {counts,grid};
}

export function createOutcrops(scene,world,slots,light,getSegments){
  const root=slots?.ledges;
  if(!root || !slots.granite)return null;
  root.updateMatrixWorld(true);
  const forms=[],distant=[];
  for(const name of ['Shelf0','Shelf1','Shelf2','Shelf3','Talus0','Talus1','Talus2']){
    const obj=root.getObjectByName(name);
    if(!obj?.geometry?.attributes?.color)return null;
    forms.push(obj.geometry.clone().applyMatrix4(obj.matrixWorld));
    const low=root.getObjectByName(name+'Far');
    if(low?.geometry?.attributes?.color)distant.push(low.geometry.clone().applyMatrix4(low.matrixWorld));
  }
  const group=new T.Group();
  group.name='Exposed rock and powder';
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.85});
  mat.customProgramCacheKey=()=>'beidahu-shelves-v1';
  mat.onBeforeCompile=shader=>{
    patchCliff(shader,slots.granite,true);
    light.patch(shader,'vWallPos','cliff');
  };
  const stats={count:0,faces:0,total:0};
  const lod=distant.length===forms.length;
  const batches=(lod ? forms.concat(distant):forms).map((geo,i)=>{
    const b=new T.InstancedMesh(geo,mat,512);
    b.instanceMatrix.setUsage(T.DynamicDrawUsage);
    b.name=(i%7<4?'Snow shelves':'Talus fans')+(i>=7?' far':'');
    b.count=0;
    b.castShadow=b.receiveShadow=true;
    b.frustumCulled=false;
    group.add(b);
    return b;
  });
  const vp=new T.Matrix4(),eye=new T.Vector3(),frustum=new T.Frustum();
  const test=new T.Sphere(),scaled=new T.Matrix4(),factor=new T.Vector3();
  let grid,segments=0;
  function select(camera,shadows){
    const tier=getSegments();
    if(tier!==segments){
      const survey=surveyOutcrops(world,tier);
      grid=survey.grid;
      stats.total=survey.counts.reduce((a,b)=>a+b,0);
      segments=tier;
    }
    const max=tier>=128 ? 505 : tier>=64 ? 387 : tier>=48 ? 271 : 181;
    eye.setFromMatrixPosition(camera.matrixWorld);
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    const zoom=T.MathUtils.clamp(camera.projectionMatrix.elements[5]/1.89,.73,2.7);
    const near=zoom*(tier>=128 ? 101:tier>=64 ? 78:tier>=48 ? 58:39);
    const x0=Math.floor((eye.x-max)/cell),x1=Math.floor((eye.x+max)/cell);
    const z0=Math.floor((eye.z-max)/cell),z1=Math.floor((eye.z+max)/cell);
    for(const b of batches)b.count=0;
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const cluster=grid.get(cellKey(x,z));
      if(!cluster)continue;
      for(const rock of cluster){
        const {index,matrix,position}=rock;
        const shelf=index<4;
        const cutoff=shelf?max:.56*max;
        const d2=position.distanceToSquared(eye);
        if(d2>cutoff*cutoff)continue;
        test.center.copy(position);test.radius=(shelf?7.2:3.4)*rock.span;
        if(!(shadows && d2<138**2) && !frustum.intersectsSphere(test))continue;
        // Hysteresis keeps a standing or tracking camera from repeatedly
        // exchanging the same mesh at the detail boundary.
        const distance=Math.sqrt(d2);
        const transition=near*(shelf ? 1:.64)*(.53+.47*rock.span);
        rock.full=!lod||distance<transition*(rock.full?1.107:.994);
        const b=batches[index+(rock.full?0:7)];
        if(b.count>=b.instanceMatrix.count)continue;
        const scale=1.-smoothstep(distance,cutoff*.59,cutoff);
        if(scale<.03)continue;
        if(scale>.999)b.setMatrixAt(b.count++,matrix);
        else {
          scaled.copy(matrix).scale(factor.setScalar(scale));
          scaled.elements[12]=position.x+(matrix.elements[12]-position.x)*scale;
          scaled.elements[13]=position.y-rock.sink*scale;
          scaled.elements[14]=position.z+(matrix.elements[14]-position.z)*scale;
          b.setMatrixAt(b.count++,scaled);
        }
      }
    }
    stats.count=stats.faces=0;
    for(const b of batches){
      b.visible=b.count>0;
      if(!b.visible)continue;
      b.instanceMatrix.clearUpdateRanges();
      b.instanceMatrix.addUpdateRange(0,b.count*16);
      b.instanceMatrix.needsUpdate=true;
      stats.count+=b.count;stats.faces+=b.count*b.geometry.index.count/3;
    }
  }
  scene.add(group);
  const prev=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,sc,camera,...args){
    prev.call(this,renderer,sc,camera,...args);
    select(camera,renderer.shadowMap.enabled);
  };
  return {group,stats,select};
}
