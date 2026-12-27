import {windShader} from './mountain-wind.js';
import { terrainHeight } from './snow-contact.js';
import { createForestFloor, fitTreeBase } from './forest-floor.js';
import * as THREE from '../vendor/three.module.min.js';
import { growTree, TREE_SPECIES, forestRandom } from './rime-trees.js';
import { distantForest, speciesTable } from './forest-crowns.js';

const slots=['birch1Parts','birch2Parts','deciduous1Parts','pine1Parts','pine2Parts'];
const cellSize=64;

// Match the placement file and preserve its collision coordinates. The extra
// rows along selected pistes are scenery, not additional physics obstacles.
export function collectTrees(world) {
  const result=[];
  function plant(x,y,z,sc,angle,native){
    const id=result.length;
    const species=speciesTable[(Math.imul(id,2654435761)>>>0)%10];
    const scale=sc*(native ? .76 : 1)*(species<3?1.04:.94);
    const width=scale*(.85+(id*37%17)*.017);
    const height=scale*(.91+(id*23%11)*.017);
    const data={x,y:y-.12,z,angle,species,width,height,level:0,floor:((id*34773)>>>3)%5};
    const m=new THREE.Matrix4().makeRotationY(angle);
    m.scale(new THREE.Vector3(width,height,width));
    data.matrix=m.setPosition(x,data.y,z);
    result.push(data);
  }
  for(let i=0;i<world.treeCount;i++){
    const k=i*5;
    plant(world.trees[k],world.trees[k+1],world.trees[k+2],world.trees[k+3],world.trees[k+4],true);
  }
  // Choose the same decorative trees whichever quality tier loaded first.
  // Refit the selected trunks to the visible terrain in the LOD update.
  const reference={manifest:world.manifest,getHeight:world.getHeight,renderHeight:world.renderHeight};
  function footing(x,z){
    const h=(x,z)=>terrainHeight(reference,x,z,8);
    const grade=Math.hypot(h(x+3,z)-h(x-3,z),h(x,z+3)-h(x,z-3))/6;
    return grade<.855 && world.getNormal(x,z).y>.759;
  }
  const random=forestRandom(20261221);
  const landmarks=world.manifest.landmarks || [];
  const base=landmarks.find(p=>p.id==='olympic-lodge');
  for(const tr of world.featuredTrails){
    if(tr.isPark || tr.points.length<2)continue;
    const main=tr.id==='d14-qingyun';
    const step=main?10.5:19.5,rows=main?3:1;
    let offset=step;
    for(let i=1;i<tr.points.length;i++){
      const a=tr.points[i-1],b=tr.points[i];
      const len=Math.hypot(b[0]-a[0],b[2]-a[2]);
      if(len<.5)continue;
      const dx=(b[0]-a[0])/len,dz=(b[2]-a[2])/len;
      for(;offset<=len;offset+=step) {
        for(const sign of [-1,1])for(let r=0;r<rows;r++){
          const side=sign*(tr.halfWidth+7.2+8.2*r+random(0,5.8));
          const distance=offset+random(-.39,.39)*step;
          let x=a[0]+dx*distance-dz*side, z=a[2]+dz*distance+dx*side;
          if (world.getSurfaceInfo(x,z).piste>.04)continue;
          if (world.junctions.some(j=>(x-j.x)**2+(z-j.z)**2<784))continue;
          const scale=random(0,.28)+(r===0 ? .88 : .96),angle=random(0,Math.PI*2);
          if(base && (x-base.x-36)**2+(z-base.z+28)**2<23**2)continue;
          // Seed decorative rows on the bench above a cut, never halfway
          // up its vertical face. Do not touch the recorded collider layer.
          if(!footing(x,z)){
            let moved=false;
            for(const shift of [9,16,26,35]){
              const bx=x-Math.sign(side)*dz*shift,bz=z+Math.sign(side)*dx*shift;
              if(!footing(bx,bz) || world.getSurfaceInfo(bx,bz).corridor>.68)continue;
              if(base && (bx-base.x-36)**2+(bz-base.z+28)**2<23**2)continue;
              x=bx;z=bz;moved=true;break;
            }
            if(!moved)continue;
          }
          plant(x,world.getHeight(x,z),z,scale,angle,false);
        }
      }
      offset-=len;
    }
  }
  // The upper D approach passes low over the decorative tree rows.
  // Keep the moving carrier and the outboard tracking lens clear.
  return result.filter((t,i)=>i<world.treeCount||!world.liftDocks?.some(d=>
    (t.x-d.stationX)**2+(t.z-d.stationZ)**2<19**2));
}

// Grow short stands under the haul ropes. Preserve every original trunk
// and collider. Interpolate along the actual sagging segments on each
// side, including each return curve and the outward ski pockets.
export function fitLiftClearings(trees,world,routes){
  const cells=new Map();
  const key=(i,j)=>i*65536+j;
  for(const tree of trees){
    const id=key(Math.floor(tree.x/32),Math.floor(tree.z/32));
    if(!cells.has(id))cells.set(id,[]);
    cells.get(id).push(tree);
  }
  const changed=new Map();
  for(const route of routes){
    for(let i=1;i<route.path.length;i++){
      const a=route.path[i-1].point,b=route.path[i].point;
      const dx=b.x-a.x,dz=b.z-a.z;
      const span=dx*dx+dz*dz;
      const x0=Math.floor((Math.min(a.x,b.x)-14)/32),x1=Math.floor((Math.max(a.x,b.x)+14)/32);
      const z0=Math.floor((Math.min(a.z,b.z)-14)/32),z1=Math.floor((Math.max(a.z,b.z)+14)/32);
      for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
        const list=cells.get(key(k,j));
        if(!list)continue;
        for(const t of list){
          const x=t.x-a.x,z=t.z-a.z;
          const u=THREE.MathUtils.clamp((x*dx+z*dz)/span,0,1);
          const d2=(x-u*dx)**2+(z-u*dz)**2;
          if(d2>14**2)continue;
          const level=a.y+u*(b.y-a.y);
          const right=(x*dz-z*dx)/Math.sqrt(span);
          const edge=route.cars ? (right<0?10.32:5.05) : 2.78;
          const crown=TREE_SPECIES[t.species];
          const margin=Math.min(6.4,t.width*crown.width*.437);
          const fade=THREE.MathUtils.smoothstep(Math.sqrt(d2),edge,edge+margin);
          if(fade===1)continue;
          // Uphill, the forward part of the exterior camera orbit can
          // be several metres lower than the rope above the same tree.
          const slope=Math.abs(b.y-a.y)/Math.sqrt(span);
          const angle=Math.max(0,slope*8.54-.657);
          const high=level-(route.cars?5.73+angle:1.45);
          let slot=changed.get(t);
          if(!slot){
            let base=world.snowHeight(t.x,t.z);
            for(const step of [8,16,1024/48,32])base=Math.max(base,terrainHeight(world,t.x,t.z,step));
            slot={base,scale:1};
            changed.set(t,slot);
          }
          const room=(high-slot.base)/(crown.height*t.height*1.09);
          const variance=.937+.047*Math.sin(33.1*t.x+4.7*t.z);
          const fit=THREE.MathUtils.clamp(room*variance,.106,1);
          slot.scale=Math.min(slot.scale,fit+(1-fit)*fade);
        }
      }
    }
  }
  let count=0;
  for(const [t,{scale}] of changed){
    if(scale>=1)continue;
    const trunk=Math.pow(scale,.733);
    t.width*=trunk;
    t.height*=scale;
    t.matrix.scale(new THREE.Vector3(trunk,scale,trunk));
    count++;
  }
  return count;
}

function barkMap(){
  const side=256, pixels=new Uint8Array(side*side), random=forestRandom(5981);
  for (let i=0;i<pixels.length;i++)pixels[i]=random(0,256);
  const map=new THREE.DataTexture(pixels,side,side,THREE.RedFormat);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

function forestMaterials(light,time,needles){
  const noise=barkMap();
  const foliage=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.92});
  const tips=new THREE.MeshLambertMaterial({
    map:needles||null,alphaTest:.28,alphaToCoverage:true,side:THREE.DoubleSide,vertexColors:true,
  });
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  const wind=shader=>{
    shader.uniforms.uTime=time;
    shader.vertexShader=windShader+'uniform float uTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec2 anchor=instanceMatrix[3].xz;
      float bend=clamp(position.y/17.,0.,1.);
      vec2 asymmetry=sin(anchor.yx*vec2(.618,.317)+anchor.xy*.24);
      transformed.xz+=asymmetry*bend*bend*1.12;
      vec2 flow=mountainWind(instanceMatrix[3].xyz,uTime);
      float pulse=sin(uTime*2.032+dot(anchor,vec2(-.123,-.049))-position.y*.15);
      float k=dot(position.xz,vec2(.48,.97))+position.y*.903;
      float ripple=sin(uTime*3.681+k+dot(anchor,vec2(-.526,-.11)));
      float tips=clamp(length(position.xz)*.377,0.,1.);
      vec2 delta=flow*(bend*bend*(.028+.016*pulse)+.006*ripple*tips*bend);
      // Convert the common east/south displacement back into the randomly
      // rotated frame of each tree, for both its colour and shadow passes.
      vec2 ax=instanceMatrix[0].xz,az=instanceMatrix[2].xz;
      transformed.xz+=vec2(dot(delta,ax),dot(delta,az))/max(.03,dot(ax,ax));
      transformed.y+=.027*ripple*tips*bend;
    `);
  };
  depth.onBeforeCompile=wind;
  foliage.onBeforeCompile=shader=>{
    wind(shader);
    shader.uniforms.uLenticels={value:noise};
    shader.uniforms.uNight=light.uNight;
    shader.uniforms.uDawn=light.uDawn;
    shader.uniforms.uPisteLighting=light.uPisteLighting;
    shader.uniforms.uLightFrame=light.uLightFrame;
    shader.vertexShader='attribute float bark, coverage; varying vec4 vLocal; varying vec3 vForest;\n'+
      shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        vLocal=vec4(position,bark);
        vForest=vec3((instanceMatrix*vec4(transformed,1.)).xz,coverage);
      `);
    shader.fragmentShader=`
      uniform sampler2D uLenticels,uPisteLighting;
      uniform float uNight,uDawn;
      uniform vec4 uLightFrame;
      varying vec4 vLocal;
      varying vec3 vForest;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if (vForest.z<1.){
        float screen=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(vForest.z>0. ? screen<1.-vForest.z : screen>-vForest.z) discard;
      }
      float bark=vLocal.w;
      vec2 q=vec2(vLocal.x+.68*vLocal.z,vLocal.y);
      if (bark>.5) {
        // White birch has dark horizontal lenticels. Fir and oak have
        // long vertical fissures. Both are local, stable in a moving camera.
        float grain=texture2D(uLenticels,q*vec2(.18,.049)).r;
        float streaks=texture2D(uLenticels,q*vec2(.033,.37)).r;
        float scars=texture2D(uLenticels,q*vec2(.017,.075)).r;
        float ring=smoothstep(.54,.75,streaks*.65+scars*.35);
        float patina=smoothstep(.05,2.7+scars,vLocal.y);
        float value=bark>1.5 ? mix(.44,1.,patina)*(1.-.87*ring):.64+.69*grain;
        diffuseColor.rgb*=value;
      } else {
        float frost=texture2D(uLenticels,q*.16).r;
        diffuseColor.rgb*=.85+frost*.3;
      }
    `).replace('#include <opaque_fragment>',`
      float glow=0.;
      if(uNight>.5)glow=texture2D(uPisteLighting,(vForest.xy-uLightFrame.xy)*uLightFrame.zw).r;
      outgoingLight+=diffuseColor.rgb*(mix(vec3(.055),vec3(.011,.021,.046),uNight)
        +glow*vec3(.19,.139,.093)+uDawn*vec3(.024,.012,.006));
      #include <opaque_fragment>
    `);
  };
  tips.onBeforeCompile=shader=>{
    wind(shader);
    shader.uniforms.uNight=light.uNight;
    shader.vertexShader='attribute float coverage; varying float vCoverage;\n'+
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoverage=coverage;');
    shader.fragmentShader='uniform float uNight; varying float vCoverage;\n'+shader.fragmentShader
      .replace('#include <alphatest_fragment>', 'diffuseColor.a*=vCoverage;\n#include <alphatest_fragment>')
      .replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*(.15-.12*uNight);\n#include <opaque_fragment>');
  };
  return {foliage,depth,tips};
}

function makeBatch(group,geometry,materials,limit) {
  const geo=geometry;
  // Artist-supplied replacement meshes may not have procedural bark tags.
  const vertices=geo.attributes.position.count;
  if(!geo.attributes.bark)geo.setAttribute('bark',new THREE.Uint8BufferAttribute(new Uint8Array(vertices),1));
  if(!geo.attributes.color)geo.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(vertices*3).fill(1),3));
  const coverage=new THREE.InstancedBufferAttribute(new Float32Array(limit),1);
  coverage.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('coverage',coverage);
  const inst=new THREE.InstancedMesh(geo,materials.foliage,limit);
  inst.name=geo.name;
  inst.frustumCulled=false;
  inst.castShadow=inst.receiveShadow=true;
  inst.customDepthMaterial=materials.depth;
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.count=0;
  group.add(inst);
  return {
    inst,
    push(matrix,alpha){
      // A denser custom stand can exceed the built-in budget. Drop the
      // excess instead of writing outside the instance buffers.
      if(inst.count>=limit)return;
      inst.setMatrixAt(inst.count,matrix);
      coverage.setX(inst.count++,alpha);
    },
    upload(){
      inst.visible=inst.count>0;
      if(!inst.visible)return;
      for(const buf of [inst.instanceMatrix,coverage]){
        buf.clearUpdateRanges();
        buf.addUpdateRange(0,inst.count*buf.itemSize);
        buf.needsUpdate=true;
      }
    },
  };
}

// Only lod cells around the active camera need to be considered. Nearby
// off-screen trees still matter for directional shadows on the piste.
export function createWinterForest(scene,world,modelSlots,light,getSegments,routes=[]) {
  const group=new THREE.Group();
  group.name='Winter forest';
  const time={value:0}, ranges={value:new THREE.Vector4()};
  const {crowns,needles}=modelSlots?.forestTextures||{};
  const materials=forestMaterials(light,time,needles);
  const floor=createForestFloor(group);
  const trees=collectTrees(world);
  fitLiftClearings(trees,world,routes);
  const grid=new Map();
  const cellKey=(x,z)=>x*65536+z;
  for(const t of trees){
    const cell=cellKey(Math.floor(t.x/cellSize),Math.floor(t.z/cellSize));
    if (!grid.has(cell))grid.set(cell,[]);
    grid.get(cell).push(t);
  }
  function obstructed(x,z,r){
    const i0=Math.floor((x-r)/cellSize),j0=Math.floor((z-r)/cellSize);
    const i1=Math.floor((x+r)/cellSize),j1=Math.floor((z+r)/cellSize);
    for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
      const list=grid.get(cellKey(i,j));
      if(list?.some(t=>(x-t.x)**2+(z-t.z)**2<r*r))return true;
    }
    return false;
  }
  const makeLevel=fine=>TREE_SPECIES.map((s,i)=>{
    const artist=modelSlots?.[slots[i]];
    const geos=artist?.length?artist.map(p=>p.geometry.clone()):[growTree(i,fine)];
    const entries=[];
    for (const geo of geos){
      entries.push(makeBatch(group,geo,materials,fine?320:1024));
      if(needles && geo.userData.sprays){
        const tips=makeBatch(group,geo.userData.sprays,materials,320);
        tips.inst.material=materials.tips;
        tips.inst.castShadow=false;
        entries.push(tips);
      }
    }
    return entries;
  });
  const near=makeLevel(true),mid=makeLevel(false);
  const midBatches=mid.flat();
  // Mid-distance crowns provide depth and snow colour. Keep their shadow
  // pass on the extreme quality tier, and drop it at lower tiers where the
  // extra map draw costs more than it contributes visually.
  for(const b of midBatches)b.inst.castShadow=false;
  let midShadowState=false;
  const batches=[...near.flat(),...mid.flat()];
  const backdrop=crowns ? distantForest(world,trees,crowns,light,ranges):null;
  if(backdrop)group.add(backdrop);
  scene.add(group);
  const vp=new THREE.Matrix4(),frustum=new THREE.Frustum(),bound=new THREE.Sphere();
  const eye=new THREE.Vector3();
  const lastSelectEye=new THREE.Vector3(Infinity,Infinity,Infinity);
  const lastSelectQuat=new THREE.Quaternion();
  let lastSelectSegments=-1,lastSelectShadows=false,hasSelection=false;
  const tiles=backdrop?.userData.tiles;
  const stats={near:0,mid:0,remote:tiles?.stats.total||0,shown:0};
  function select(camera,shadows){
    const segs=getSegments();
    const allowMidShadows=Boolean(shadows&&segs>=128);
    if(allowMidShadows!==midShadowState){
      for(const b of midBatches)b.inst.castShadow=allowMidShadows;
      midShadowState=allowMidShadows;
    }
    eye.setFromMatrixPosition(camera.matrixWorld);
    const moved=hasSelection?eye.distanceTo(lastSelectEye):Infinity;
    const turned=hasSelection?2*Math.acos(Math.min(1,Math.abs(camera.quaternion.dot(lastSelectQuat)))):Infinity;
    // Tree instances are expensive to repack. A small camera move or a tiny
    // turn does not change the visible forest enough to justify another full
    // frustum scan, so keep the last selection for a short visual hysteresis.
    if(hasSelection && segs===lastSelectSegments && shadows===lastSelectShadows && moved<1.45 && turned<.035)return;
    const r=ranges.value;
    lastSelectEye.copy(eye);
    lastSelectQuat.copy(camera.quaternion);
    lastSelectSegments=segs;
    lastSelectShadows=shadows;
    hasSelection=true;
    if(segs>=128)r.set(46,58,158,189);
    else if(segs>=64)r.set(37,49,127,152);
    else if(segs>=48)r.set(24,34,103,121);
    else r.set(0,0,76,96);
    floor.begin();
    for(const b of batches)b.inst.count=0;
    stats.near=stats.mid=0;
    vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    if(tiles){
      tiles.select(frustum,eye,r);
      stats.shown=tiles.stats.trees;
    }
    const extent=Math.max(r.w,shadows?155:0);
    const x0=Math.floor((eye.x-extent)/cellSize),x1=Math.floor((eye.x+extent)/cellSize);
    const z0=Math.floor((eye.z-extent)/cellSize),z1=Math.floor((eye.z+extent)/cellSize);
    const up=light.uSunVector.value;
    for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
      const cell=grid.get(cellKey(x,z));
      if(!cell)continue;
      for(const t of cell) {
        const dx=t.x-eye.x,dz=t.z-eye.z,dy=t.y-eye.y;
        const d2=dx*dx+dz*dz+dy*dy;
        if (d2>extent**2)continue;
        const d=Math.sqrt(d2);
        const h=t.height*TREE_SPECIES[t.species].height;
        bound.center.set(t.x,t.y+h*.5,t.z);
        bound.radius=.59*h+2.8;
        const visible=frustum.intersectsSphere(bound);
        const shadow=shadows && d<155 && (d<93 || dx*up.x+dy*up.y+dz*up.z>0);
        if(!visible && !shadow)continue;
        if(t.level!==segs){
          fitTreeBase(t,world);
          t.level=segs;
        }
        if(visible && d<Math.min(118,r.z))floor.place(t,d,segs>=48);
        const close=visible && d<r.y ? 1-THREE.MathUtils.smoothstep(d,r.x,r.y):0;
        if(close>0){
          for(const b of near[t.species])b.push(t.matrix,close);
          stats.near++;
        }
        if(close<1 && d<r.w){
          const fade=close>0 ? -(1-close) : 1-THREE.MathUtils.smoothstep(d,r.z,r.w);
          for(const b of mid[t.species])b.push(t.matrix,fade);
          stats.mid++;
        }
      }
    }
    floor.end();
    for(const b of batches)b.upload();
  }
  const previous=scene.onBeforeRender;
  scene.onBeforeRender=function(renderer,renderScene,camera,...args) {
    previous.call(this,renderer,renderScene,camera,...args);
    select(camera,renderer.shadowMap.enabled && getSegments()>32);
  };
  return {group,stats,select,obstructed,update(t){time.value=t;}};
}
