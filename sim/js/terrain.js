import { cutPlatforms, platformReach } from './platform-cut.js';
import {createSpindrift} from './spindrift.js';
import {createAirborne} from './airborne.js';
import {createSnowmaking} from './snowmaking.js';
import {createSummitPennantLine,createWindsockMast} from './summit-cloth.js';
import {immerse} from './mountain-air.js';
import { pisteBoundaries } from './piste-boundaries.js';
import { surveyShoulders } from './piste-shoulders.js';
import { surveyBanks, refineBankMesh } from './rock-banks.js';
import { createOutcrops } from './outcrops.js';
import { patchCliff } from './crag-material.js';
import { addFoothills } from './foothills.js';
import { createLiftSystem } from './lift-system.js';
import { plazaLight } from './resort-light.js';
import { addTerminal } from './lift-terminal.js';
import { addLiftPlatform } from './lift-platform.js';
import { liftDocks, transferLanes, clearDockTrees } from './lift-docks.js';
import { stationLayouts } from './station-layout.js';
import {createSpectators} from './spectators.js';
import {makeStartGate} from './start-gate.js';
import {makeFinishGate} from './finish-gate.js';
import { buildTerrainPark } from './terrain-park.js';
import { buildVillage, villageCuts } from './beimei-village.js';
import { buildOlympicLodge, lobbyLights, lobbyCover } from './olympic-lodge.js';
import { buildSummitCafe, cafeLights, cafeCover } from './summit-cafe.js';
import { createSnowSurface } from './snow-surface.js';
import { createWinterForest } from './winter-forest.js';
import { createMountainLight } from './mountain-light.js';
import { snowHeightSampler } from './snow-contact.js';
import * as THREE from '../vendor/three.module.min.js';
import { buildHighResTrailMeshes, buildSafetyNetting } from './trail-assets.js';
import { formatTrailInfo } from './trail-format.js';
import { buildFullMountainTopology } from './topology.js';

/**
 * V0.2 加载北大湖全山 2049×2049 高精地形、法线阴影、6 条招牌道、13,500 雾凇林、19 条索道与四大标志地标
 */

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败: ${url}`));
    img.src = url;
  });
}

function getImagePixels(img) {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height);
}

export async function loadBeidahuWorld(baseUrl, onProgress = () => {}, options = {}) {
  const lite = Boolean(options.lite);
  let loaded=0;
  onProgress(0);
  const mark=item=>item.then(value=>{onProgress(++loaded/12);return value});
  const [manifest, trailsData, liftsData, treeBuf, hmImg, normImg, splatImg, reliefImg, woodsImg, horizonImg, rangeImg, rangeNormal] = await Promise.all([
    fetch(`${baseUrl}/manifest.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trails.json`).then((r) => r.json()),
    fetch(`${baseUrl}/lifts.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trees.bin`).then((r) => r.arrayBuffer()),
    loadImage(`${baseUrl}/heightmap.png`),
    loadImage(`${baseUrl}/normalmap.png`),
    loadImage(`${baseUrl}/splatmap.png`),
    lite ? Promise.resolve(null) : loadImage(`${baseUrl}/relief.png`).catch(()=>null),
    lite ? Promise.resolve(null) : loadImage(`${baseUrl}/woods.png`).catch(()=>null),
    lite ? Promise.resolve(null) : loadImage(`${baseUrl}/horizon.webp`).catch(()=>null),
    lite ? Promise.resolve(null) : loadImage(`${baseUrl}/range.png`).catch(()=>null),
    lite ? Promise.resolve(null) : loadImage(`${baseUrl}/range-normal.webp`).catch(()=>null),
  ].map(mark));

  const hmPixels = getImagePixels(hmImg);
  const normPixels = getImagePixels(normImg);
  const splatPixels = getImagePixels(splatImg);

  const woods = woodsImg && getImagePixels(woodsImg);
  const relief = reliefImg && getImagePixels(reliefImg);
  const world = assembleWorld({manifest,trailsData,liftsData,treeBuf,hmPixels,normPixels,splatPixels,relief,woods});
  const range=rangeImg?.width===2048 && rangeImg?.height===168 ? getImagePixels(rangeImg):null;
  return Object.assign(world,{baseUrl,normImg,splatImg,horizonImg,range,rangeNormal});
}

// Keep the world sampling code common to the game and the offline route checks.
export function assembleWorld({manifest,trailsData,liftsData,treeBuf,hmPixels,normPixels,splatPixels,relief,woods}) {
  const hmSize = manifest.heightmapSize;
  const normSize = normPixels.width;
  const splatSize = manifest.splatmapSize;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;
  const minElev = manifest.minElevM;
  const elevRange = manifest.maxElevM - minElev;

  const heights = new Float32Array(hmSize * hmSize);
  for (let i = 0; i < heights.length; i++) {
    const p = i * (hmPixels.channels || 4);
    const u16 = (hmPixels.data[p] << 8) | hmPixels.data[p + 1];
    heights[i] = minElev + (u16 / 65535) * elevRange;
  }

  function sample(grid, x, z) {
    const u = ((x + halfWorld) / worldSize) * (hmSize - 1);
    const v = ((z + halfWorld) / worldSize) * (hmSize - 1);
    const ix = Math.max(0, Math.min(hmSize - 2, Math.floor(u)));
    const iz = Math.max(0, Math.min(hmSize - 2, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - ix));
    const fz = Math.max(0, Math.min(1, v - iz));
    const i00 = iz * hmSize + ix;
    return (
      (grid[i00] + (grid[i00 + 1] - grid[i00]) * fx) * (1 - fz) +
      (grid[i00 + hmSize] + (grid[i00 + hmSize + 1] - grid[i00 + hmSize]) * fx) * fz
    );
  }

  // The erosion map covers every other sample, matching the highest mesh
  // tier. Expand it once so all four tiers use the same continuous surface.
  let renderHeights=heights;
  if(relief && relief.width*2-1===hmSize && relief.width===relief.height){
    const n=relief.width, stride=relief.channels||4;
    const field=relief.data;
    renderHeights=heights.slice();
    for(let j=0;j<hmSize;j++){
      const row=(j>>1)*n, next=row+(j&1)*n;
      for(let i=0;i<hmSize;i++){
        const a=i>>1,b=a+(i&1);
        const r=field[(row+a)*stride]+field[(row+b)*stride]+field[(next+a)*stride]+field[(next+b)*stride];
        renderHeights[j*hmSize+i]+=(r-512)/32;
      }
    }
  }
  const getHeight=(x,z)=>sample(heights,x,z);
  const renderHeight=(x,z)=>sample(renderHeights,x,z);

  function getNormal(x, z, out = new THREE.Vector3()) {
    const eps = 2.5;
    const hL = getHeight(x - eps, z);
    const hR = getHeight(x + eps, z);
    const hU = getHeight(x, z - eps);
    const hD = getHeight(x, z + eps);
    return out.set(hL - hR, 2 * eps, hU - hD).normalize();
  }

  function getBakedAO(x, z) {
    const gx = Math.max(0, Math.min(normSize - 1, Math.round(((x + halfWorld) / worldSize) * (normSize - 1))));
    const gz = Math.max(0, Math.min(normSize - 1, Math.round(((z + halfWorld) / worldSize) * (normSize - 1))));
    return normPixels.data[(gz * normSize + gx) * 4 + 3] / 255;
  }

  function getSurfaceInfo(x, z) {
    const gx = Math.max(0, Math.min(splatSize - 1, Math.round(((x + halfWorld) / worldSize) * (splatSize - 1))));
    const gz = Math.max(0, Math.min(splatSize - 1, Math.round(((z + halfWorld) / worldSize) * (splatSize - 1))));
    const idx = (gz * splatSize + gx) * 4;
    return {
      piste: splatPixels.data[idx] / 255,
      forest: splatPixels.data[idx + 1] / 255,
      rock: splatPixels.data[idx + 2] / 255,
      corridor: splatPixels.data[idx + 3] / 255,
    };
  }

  const docks=liftDocks(liftsData.lifts,getHeight);
  const treeCount = treeBuf.byteLength / 8;
  const view = new DataView(treeBuf);
  const trees = new Float32Array(treeCount * 5);
  const CELL = 16;
  const treeCellKey = (i,j) => i * 65536 + j;
  const treeGrid = new Map();
  const treeHitCache=[];
  const treeHitPool=[];
  for (let i = 0; i < treeCount; i++) {
    const off = i * 8;
    const x=view.getInt16(off,true),z=view.getInt16(off+2,true);
    const moved=clearDockTrees(docks,x,z);
    const tx=moved?.x??x,tz=moved?.z??z;
    const yq = view.getUint16(off + 4, true);
    const sc = view.getUint8(off + 6) / 100;
    const rot = (view.getUint8(off + 7) / 255) * Math.PI * 2;
    const ty = moved?getHeight(tx,tz):minElev + (yq / 65535) * elevRange;
    const ti = i * 5;
    trees[ti] = tx; trees[ti + 1] = ty; trees[ti + 2] = tz; trees[ti + 3] = sc; trees[ti + 4] = rot;

    const key = treeCellKey(Math.floor(tx / CELL),Math.floor(tz / CELL));
    let bucket = treeGrid.get(key);
    if (!bucket) { bucket = []; treeGrid.set(key, bucket); }
    bucket.push(i);
  }

  function queryNearbyTrees(x, z, radius = 4.5) {
    // Results are consumed synchronously by collision, camera, and route
    // probes. Reuse the short-lived hit objects to avoid a 60Hz GC stream.
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const hits = treeHitCache;
    hits.length = 0;
    let hitCount = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = treeGrid.get(treeCellKey(cx + dx,cz + dz));
        if (!bucket) continue;
        for (const idx of bucket) {
          const ti = idx * 5;
          const d = Math.hypot(x - trees[ti], z - trees[ti + 2]);
          if (d < radius) {
            const hit=treeHitPool[hitCount]||(treeHitPool[hitCount]={});
            hit.x=trees[ti]; hit.y=trees[ti+1]; hit.z=trees[ti+2];
            hit.scale=trees[ti+3]; hit.dist=d;
            hits.push(hit);
            hitCount++;
          }
        }
      }
    }
    return hits;
  }

  const featuredTrails = trailsData.trails.filter((t) => t.isFeatured);
  const world = {
    manifest,
    trails: trailsData.trails,
    featuredTrails,
    heroTrail: trailsData.trails.find((t) => t.id === trailsData.heroTrailId) || trailsData.trails[0],
    junctions: trailsData.d14Junctions,
    lifts: liftsData.lifts,
    trees,
    treeCount,
    heights, renderHeights, renderHeight, woods,
    hmSize,
    normSize,
    normData: normPixels.data,
    splatSize,
    splatData: splatPixels.data,
    getHeight,
    getNormal,
    getBakedAO,
    getSurfaceInfo,
    queryNearbyTrees,
    queryNearbyNets: () => [],
    netSegmentCount: 0,
  };
  world.liftExits=stationLayouts(world);
  world.liftDocks=docks;
  world.transferLanes=transferLanes(world);
  world.stations=[...world.liftExits,...docks];
  world.terrainCuts=[...world.stations,...villageCuts(world)];
  buildFullMountainTopology(world);
  return world;
}

export function loadCyclesTerrainTextures(baseUrl, texRes = '4k', maxAniso = 8) {
  const resTag = texRes === '4k' ? '4k' : '2k';
  const tl = new THREE.TextureLoader();
  const loadTex = (file, colorSpace, aniso) =>
    new Promise((resolve) => {
      tl.load(
        `${baseUrl}/${file}`,
        (tex) => {
          tex.colorSpace = colorSpace;
          tex.flipY = true;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.anisotropy = Math.min(maxAniso, aniso);
          tex.needsUpdate = true;
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });

  return Promise.all([
    loadTex(`winter-normal-${resTag}.webp`, THREE.NoColorSpace, 8),
    loadTex(`canopy-gi-${resTag}.webp`, THREE.SRGBColorSpace, 4),
    loadTex(`winter-cover-${resTag}.webp`, THREE.SRGBColorSpace, 8),
  ]).then(([normalTex, lightmapTex, albedoTex]) => ({
    resTag,
    normalTex,
    lightmapTex,
    albedoTex,
  }));
}

export function buildBeidahuSceneObjects(
  scene,
  world,
  onProgress = () => {},
  modelSlots = null,
  terrainOpts = {}
) {
  const { manifest, normImg, getHeight, getNormal, renderHeights:heights, hmSize, normData, normSize, splatData, splatSize } = world;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;
  const initialSegs = terrainOpts.terrainSegs || 128;
  const initialCycles = terrainOpts.cyclesTextures || null;
  const maxAniso = terrainOpts.maxAniso || 8;

  onProgress(71,'铺设山坡与雪面…');
  const terrainGroup = new THREE.Group();

  const fallbackNormTex = new THREE.Texture(normImg);
  fallbackNormTex.needsUpdate = true;
  fallbackNormTex.flipY = true;
  fallbackNormTex.colorSpace = THREE.NoColorSpace;
  fallbackNormTex.anisotropy = 4;

  const snow=createSnowSurface(modelSlots?.turnMap);

  const fallbackWhiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallbackWhiteTex.needsUpdate = true;
  const fallbackCyclesTex = new THREE.DataTexture(new Uint8Array([178, 178, 178, 255]), 1, 1);
  fallbackCyclesTex.colorSpace = THREE.SRGBColorSpace;
  fallbackCyclesTex.needsUpdate = true;

  const mountainLight = createMountainLight(world.horizonImg,terrainOpts.weather);
  const terrainUniforms = {
    uCyclesLightmap: { value: initialCycles?.lightmapTex || fallbackCyclesTex },
    uAlbedoDetail: { value: initialCycles?.albedoTex || fallbackWhiteTex },
    uUseCyclesTex: { value: initialCycles?.albedoTex ? 1.0 : 0.0 },
    uCyclesMix: { value: initialCycles?.lightmapTex ? 0.40 : 0.0 },
  };

  const normalGain=initialCycles?.resTag==='2k' ? .75 : .87;
  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: initialCycles?.normalTex || fallbackNormTex,
    normalScale: new THREE.Vector2(normalGain,normalGain),
    flatShading: false,
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCyclesLightmap = terrainUniforms.uCyclesLightmap;
    shader.uniforms.uAlbedoDetail = terrainUniforms.uAlbedoDetail;
    shader.uniforms.uUseCyclesTex = terrainUniforms.uUseCyclesTex;
    shader.uniforms.uCyclesMix = terrainUniforms.uCyclesMix;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vTerrainWorldPos;
        varying vec2 vTerrainWorldUv;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vTerrainWorldUv = uv;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uCyclesLightmap;
        uniform sampler2D uAlbedoDetail;
        uniform float uUseCyclesTex;
        uniform float uCyclesMix;
        varying vec3 vTerrainWorldPos;
        varying vec2 vTerrainWorldUv;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 nearSnowCol=diffuseColor.rgb;
        if (uUseCyclesTex > 0.5) {
          vec3 crown = texture2D(uAlbedoDetail, vTerrainWorldUv).rgb;
          float camDist = length(cameraPosition - vTerrainWorldPos);
          float cover = smoothstep(68.,247.,camDist);
          float edgeDist = 4096.-max(abs(vTerrainWorldPos.x),abs(vTerrainWorldPos.z));
          cover = max(cover,1.-smoothstep(0.,356.,edgeDist));
          // Preserve continuous white ski runs on the map and high views.
          diffuseColor.rgb = mix(nearSnowCol,crown,cover);
        }

        if (uCyclesMix > 0.01) {
          // 3. Blender Cycles 离线光追 GI/AO（按 README 0.44 线性亮度归一 + 冷冰蓝天光间接漫反射阴影）
          vec3 cycTex = texture2D(uCyclesLightmap, vTerrainWorldUv).rgb;
          float cycLum = dot(cycTex, vec3(0.2126, 0.7152, 0.0722));
          float cycRatio = clamp(cycLum / 0.44, 0.44, 1.38);
          float cycShadow = clamp(1.0 - cycRatio, 0.0, 0.56);
          vec3 cycCoolBounce = mix(vec3(1.0), vec3(0.84, 0.93, 1.06), cycShadow * 1.15);
          float cycGain = mix(1.0, cycRatio, uCyclesMix);
          // 核心区外缘 520m 渐隐 Cycles 调制，使未单独烘焙 GI 的 18km 外围环山无缝过渡
          float edgeDist2 = min(4096.0 - abs(vTerrainWorldPos.x), 4096.0 - abs(vTerrainWorldPos.z));
          float cycBorderFade = smoothstep(0.0, 520.0, edgeDist2);
          diffuseColor.rgb *= mix(vec3(1.0), cycCoolBounce * cycGain, cycBorderFade);
        }`
      );
    patchCliff(shader,modelSlots?.granite);
    snow.patch(shader);
    mountainLight.patch(shader,'vTerrainWorldPos','terrain');
  };
  terrainMat.customProgramCacheKey = () => modelSlots?.granite ? 'granite-v3' : 'beidahu-watershed-v1';

  // 高速内联采样构建 8×8 均匀分块地形（0 T-Junction 裂缝，支持实时按画质档重切 128/64/48/32 细分）
  const CHUNKS = 8;
  const chunkSpan = worldSize / CHUNKS;
  const hmMax = hmSize - 1;
  const normMax = normSize - 1;
  const splatMax = splatSize - 1;
  const invWorld = 1 / worldSize;
  const inv255 = 1 / 255;

  let currentTerrainSegs = 0;
  let currentTerrainTexRes = initialCycles?.resTag || '4k';
  let coreTerrainTriangles = 0;
  const cyclesCache = new Map();
  if (initialCycles?.resTag) cyclesCache.set(initialCycles.resTag, initialCycles);

  function sampleHeightFast(wx, wz) {
    const u = (wx + halfWorld) * invWorld * hmMax;
    const v = (wz + halfWorld) * invWorld * hmMax;
    const ix = u < 0 ? 0 : u >= hmMax ? hmMax - 1 : u | 0;
    const iz = v < 0 ? 0 : v >= hmMax ? hmMax - 1 : v | 0;
    const fx = u - ix;
    const fz = v - iz;
    const i00 = iz * hmSize + ix;
    const h0 = heights[i00] + (heights[i00 + 1] - heights[i00]) * fx;
    const h1 = heights[i00 + hmSize] + (heights[i00 + hmSize + 1] - heights[i00 + hmSize]) * fx;
    return h0 + (h1 - h0) * fz;
  }

  const boundaries=pisteBoundaries(world);
  function rebuildTerrainChunks(segs) {
    if (segs === currentTerrainSegs && terrainGroup.children.length > 0) return;
    while (terrainGroup.children.length > 0) {
      const child = terrainGroup.children[terrainGroup.children.length - 1];
      terrainGroup.remove(child);
      child.geometry?.dispose();
    }

    world.banks=surveyBanks(world,segs);
    world.shoulders=surveyShoulders(world,boundaries.spans,segs);
    const vertsPerRow = segs + 1;
    const gridVertCount = vertsPerRow * vertsPerRow;
    const needSkirt = segs < 128; // 极致档 128×8=1024 与 18km 外围环山逐顶点咬合；中低档加 18m 外缘裙边防任何缝隙
    const invSegs = 1 / segs;
    // The 32, 64 and 128 tiers land exactly on pixels of the 4 m grid.
    // Use exact differences of the neighbours at those interior points.
    // Keep the bilinear stencil for 48 segments and the whole outer rim.
    const stride=hmMax/(segs*CHUNKS);
    const aligned=Number.isInteger(stride)&&worldSize/hmMax>=2.5;
    const factor=2.5*hmMax/worldSize;

    // 预建共用网格索引（64 块结构相同）
    const baseIdxCount = segs * segs * 6;
    const Index=gridVertCount+2*vertsPerRow<65535?Uint16Array:Uint32Array;
    const baseIndices = new Index(baseIdxCount);
    let ii = 0;
    for (let iz = 0; iz < segs; iz++) {
      const row0 = iz * vertsPerRow;
      const row1 = row0 + vertsPerRow;
      for (let ix = 0; ix < segs; ix++) {
        const a = row0 + ix;
        const b = a + 1;
        const c = row1 + ix;
        const d = c + 1;
        baseIndices[ii++] = a; baseIndices[ii++] = c; baseIndices[ii++] = b;
        baseIndices[ii++] = b; baseIndices[ii++] = c; baseIndices[ii++] = d;
      }
    }

    const regularIndex=new THREE.BufferAttribute(baseIndices,1);
    let totalTris = 0;
    for (let cz = 0; cz < CHUNKS; cz++) {
      for (let cx = 0; cx < CHUNKS; cx++) {
        const x0 = -halfWorld + cx * chunkSpan;
        const z0 = -halfWorld + cz * chunkSpan;

        const isNorth = cz === 0;
        const isSouth = cz === CHUNKS - 1;
        const isWest = cx === 0;
        const isEast = cx === CHUNKS - 1;
        const borderEdges = needSkirt ? (isNorth + isSouth + isWest + isEast) : 0;
        const skirtVerts = borderEdges * vertsPerRow;
        const totalVerts = gridVertCount + skirtVerts;

        const positions = new Float32Array(totalVerts * 3);
        const normals = new Float32Array(totalVerts * 3);
        const colors = new Float32Array(totalVerts * 3);
        const uvs = new Float32Array(totalVerts * 2);

        let vi = 0;
        for (let iz = 0; iz <= segs; iz++) {
          const wz = z0 + iz * invSegs * chunkSpan;
          const row=(cz*segs+iz)*stride;
          const direct=aligned&&row>0&&row<hmMax;
          const vUv = 0.5 - wz * invWorld; // +V 朝北，严格对齐 Cycles 4K 贴图与 OpenGL 切线法线
          const ngz = Math.max(0, Math.min(normMax, ((wz + halfWorld) * invWorld * normMax + 0.5) | 0));
          const sgz = Math.max(0, Math.min(splatMax, ((wz + halfWorld) * invWorld * splatMax + 0.5) | 0));
          const nRowOff = ngz * normSize;
          const sRowOff = sgz * splatSize;

          for (let ix = 0; ix <= segs; ix++) {
            const wx = x0 + ix * invSegs * chunkSpan;
            const col=(cx*segs+ix)*stride;
            let wy,nx,nz,ny=5;
            if(direct&&col>0&&col<hmMax){
              const i=row*hmSize+col;
              wy=heights[i];
              nx=(heights[i-1]-heights[i+1])*factor;
              nz=(heights[i-hmSize]-heights[i+hmSize])*factor;
            }else{
              wy=sampleHeightFast(wx,wz);
              nx=sampleHeightFast(wx-2.5,wz)-sampleHeightFast(wx+2.5,wz);
              nz=sampleHeightFast(wx,wz-2.5)-sampleHeightFast(wx,wz+2.5);
            }
            const invLen=1/Math.sqrt(nx*nx+25+nz*nz);
            nx *= invLen; ny *= invLen; nz *= invLen;

            const ngx = Math.max(0, Math.min(normMax, ((wx + halfWorld) * invWorld * normMax + 0.5) | 0));
            const sgx = Math.max(0, Math.min(splatMax, ((wx + halfWorld) * invWorld * splatMax + 0.5) | 0));
            const ao = normData[(nRowOff + ngx) * 4 + 3] * inv255;
            const sIdx = (sRowOff + sgx) * 4;
            const piste = splatData[sIdx] * inv255;
            const forest = splatData[sIdx + 1] * inv255;
            const rock = splatData[sIdx + 2] * inv255;

            const p3 = vi * 3;
            positions[p3] = wx; positions[p3 + 1] = wy; positions[p3 + 2] = wz;
            normals[p3] = nx; normals[p3 + 1] = ny; normals[p3 + 2] = nz;
            uvs[vi * 2] = 0.5 + wx * invWorld; // +U 朝东
            uvs[vi * 2 + 1] = vUv;

            // 明快通透的近景雪山底色（当 Cycles 底色在近景淡出时兜底道外新鲜雪面）
            const slope = 1 - ny;
            let r = 0.90, g = 0.95, b = 1.0;
            if (piste > 0.08) {
              const pm = piste * 1.45 > 1 ? 1 : piste * 1.45;
              r = r * (1 - pm) + 1.0 * pm;
              g = g * (1 - pm) + 0.996 * pm;
              b = b * (1 - pm) + 0.992 * pm;
            } else if (forest > 0.2) {
              const fm = forest * 0.52;
              r = r * (1 - fm) + 0.74 * fm;
              g = g * (1 - fm) + 0.85 * fm;
              b = b * (1 - fm) + 0.94 * fm;
            }
            const slopeRock = slope > 0.16 && piste < 0.12 ? (slope - 0.16) * 3.2 : 0;
            const rockFactor = rock > slopeRock ? rock : slopeRock;
            if (rockFactor > 0.02 && piste < 0.14) {
              const rk = rockFactor > 0.78 ? 0.78 : rockFactor;
              r = r * (1 - rk) + 0.44 * rk;
              g = g * (1 - rk) + 0.53 * rk;
              b = b * (1 - rk) + 0.64 * rk;
            }
            const shade = 0.80 + ao * 0.24;
            const rOut = r * shade, gOut = g * shade, bOut = b * (0.83 + ao * 0.21);
            colors[p3] = rOut > 1 ? 1 : rOut;
            colors[p3 + 1] = gOut > 1 ? 1 : gOut;
            colors[p3 + 2] = bOut > 1 ? 1 : bOut;
            vi++;
          }
        }

        let finalIndices;
        if (borderEdges > 0) {
          const skirtIdxCount = borderEdges * segs * 6;
          finalIndices = new Index(baseIdxCount + skirtIdxCount);
          finalIndices.set(baseIndices, 0);
          let skIdx = baseIdxCount;
          let skVert = gridVertCount;

          const addSkirt = (getGridIdx, flipWinding) => {
            const startV = skVert;
            for (let k = 0; k <= segs; k++) {
              const src = getGridIdx(k);
              const s3 = src * 3, d3 = skVert * 3;
              positions[d3] = positions[s3];
              positions[d3 + 1] = positions[s3 + 1] - 18;
              positions[d3 + 2] = positions[s3 + 2];
              normals[d3] = normals[s3]; normals[d3 + 1] = normals[s3 + 1]; normals[d3 + 2] = normals[s3 + 2];
              colors[d3] = colors[s3]; colors[d3 + 1] = colors[s3 + 1]; colors[d3 + 2] = colors[s3 + 2];
              uvs[skVert * 2] = uvs[src * 2]; uvs[skVert * 2 + 1] = uvs[src * 2 + 1];
              skVert++;
            }
            for (let k = 0; k < segs; k++) {
              const a = getGridIdx(k), b = getGridIdx(k + 1);
              const c = startV + k, d = startV + k + 1;
              if (flipWinding) {
                finalIndices[skIdx++] = a; finalIndices[skIdx++] = b; finalIndices[skIdx++] = c;
                finalIndices[skIdx++] = b; finalIndices[skIdx++] = d; finalIndices[skIdx++] = c;
              } else {
                finalIndices[skIdx++] = a; finalIndices[skIdx++] = c; finalIndices[skIdx++] = b;
                finalIndices[skIdx++] = b; finalIndices[skIdx++] = c; finalIndices[skIdx++] = d;
              }
            }
          };
          if (isNorth) addSkirt((k) => k, true);
          if (isSouth) addSkirt((k) => segs * vertsPerRow + k, false);
          if (isWest) addSkirt((k) => k * vertsPerRow, false);
          if (isEast) addSkirt((k) => k * vertsPerRow + segs, true);
        } else {
          finalIndices = baseIndices;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geo.setIndex(finalIndices===baseIndices?regularIndex:new THREE.BufferAttribute(finalIndices,1));
        refineBankMesh(geo,world.banks||world.shoulders,cx,cz);
        cutPlatforms(geo,world.terrainCuts.filter(st=>st.stationX>x0-platformReach&&st.stationX<x0+chunkSpan+platformReach&&
          st.stationZ>z0-platformReach&&st.stationZ<z0+chunkSpan+platformReach));
        geo.computeBoundingSphere();

        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.receiveShadow = true;
        terrainGroup.add(mesh);
        totalTris += geo.index.count / 3;
      }
    }

    currentTerrainSegs = segs;
    coreTerrainTriangles = Math.round(totalTris);
  }

  rebuildTerrainChunks(initialSegs);
  scene.add(terrainGroup);

  const distantRingTriangles=addFoothills(scene,world,modelSlots,mountainLight);

  let texLoadEpoch = 0;
  async function setTerrainQuality(segs, texRes = '4k') {
    if(segs!==currentTerrainSegs){
      rebuildTerrainChunks(segs);
      netSystem.refit(segs);
      snowmaking.refit();
      spindrift.refit();
    }
    const resTag = texRes === '4k' ? '4k' : '2k';
    // Invalidate a pending load even if this selection is already visible.
    // Rapidly cycling quality must not apply an older resolution afterwards.
    const myEpoch = ++texLoadEpoch;
    if (resTag === currentTerrainTexRes && cyclesCache.has(resTag)) return;
    if (!cyclesCache.has(resTag) && world.baseUrl) {
      cyclesCache.set(resTag,loadCyclesTerrainTextures(world.baseUrl, resTag, maxAniso));
    }
    const pack=await cyclesCache.get(resTag);
    if (myEpoch !== texLoadEpoch || !pack) return;
    currentTerrainTexRes = resTag;
    if (pack.normalTex) {
      terrainMat.normalMap = pack.normalTex;
      terrainMat.normalScale.setScalar(resTag === '4k' ? .87 : .75);
      terrainMat.needsUpdate = true;
    }
    if (pack.lightmapTex) {
      terrainUniforms.uCyclesLightmap.value = pack.lightmapTex;
      terrainUniforms.uCyclesMix.value = 0.40;
    }
    if (pack.albedoTex) {
      terrainUniforms.uAlbedoDetail.value = pack.albedoTex;
      terrainUniforms.uUseCyclesTex.value = 1.0;
    }
  }

  onProgress(75,'铺设雪道与压雪纹理…');
  const piste=buildHighResTrailMeshes(scene,world,mountainLight,snow);
  world.snowHeight = snowHeightSampler(world, piste.children[0].geometry, () => chunkSpan/currentTerrainSegs);

  // 3. 全线橙红防护拦网 B-Net + 岔口开口 + V 型分流网 + D9 黑道警示门
  onProgress(76, '沿雪道架设防护拦网与岔口分流网…');
  const netSystem = buildSafetyNetting(scene, world, boundaries);
  world.queryNearbyNets = netSystem.queryNearbyNets;
  world.netSegments = netSystem.netSegments || [];
  world.netSegmentCount = netSystem.netSegmentCount;

  // Use the actual camera distance for fine branches, including photo mode.
  onProgress(82,'布置雾凇、白桦和山坡林带…');
  const outcrops=createOutcrops(scene,world,modelSlots,mountainLight,()=>currentTerrainSegs);

  onProgress(88,'架设山地索道、回转轮和吊厢…');
  const lifts=createLiftSystem(scene,world,modelSlots,mountainLight.uniforms,terrainOpts.weather);
  const forest=createWinterForest(scene,world,modelSlots,mountainLight.uniforms,()=>currentTerrainSegs,lifts.routes);

  // 6. 北大湖两大山顶实景打卡广场（大顶子山 1200M 顶门 + 南楼山 1404.8M 主峰）+ 山脚地标与终点拱门
  onProgress(93,'点亮山顶小屋与雪道灯光…');
  const landmarkGroup = new THREE.Group();
  const animatedFlags = [];
  const lmMap = Object.fromEntries((manifest.landmarks || []).map((l) => [l.id, l]));

  // 计算 D14 起点方位向量，确保大顶子山 1200M 顶门标志物精准落位在起滑广场显眼两侧且不挡道
  const d14Start = world.heroTrail.points[0];
  const d14Next = world.heroTrail.points[Math.min(3, world.heroTrail.points.length - 1)];
  let sdx = d14Next[0] - d14Start[0], sdz = d14Next[2] - d14Start[2];
  const sdl = Math.hypot(sdx, sdz) || 1;
  sdx /= sdl; sdz /= sdl;
  const srx = -sdz, srz = sdx; // 滑行右侧向量
  const d14Yaw = Math.atan2(sdx, sdz);

  // Keep the original landmark coordinates and optional GLB override.
  const chaletX = d14Start[0] + srx * 25.5 + sdx * 16.5;
  const chaletZ = d14Start[2] + srz * 25.5 + sdz * 16.5;
  const chalet = modelSlots?.landmarkChalet
    ? createSummitChaletWithGlb(modelSlots.landmarkChalet.clone())
    : buildSummitCafe(mountainLight.uniforms);
  chalet.position.set(chaletX,getHeight(chaletX,chaletZ)-(modelSlots?.landmarkChalet ? .12:0),chaletZ);
  chalet.rotation.y = Math.atan2(-srx, -srz) - 0.14; // 正面朝向顶门发车广场
  landmarkGroup.add(chalet);
  snow.pools.add(chalet,38,cafeLights,cafeCover);
  world.summitCafe=chalet;

  // (1b) 山顶打卡处的白狐雕塑，座圈略低于压雪面。
  const foxX = d14Start[0] + srx * 13.5 + sdx * 6.0;
  const foxZ = d14Start[2] + srz * 13.5 + sdz * 6.0;
  const foxObj = modelSlots?.landmarkFox ? modelSlots.landmarkFox.clone() : createFallbackSnowFox();
  foxObj.position.set(foxX,world.snowHeight(foxX,foxZ)-.146,foxZ);
  foxObj.rotation.y = Math.atan2(-srx, -srz) - 0.45;
  world.snowFox=foxObj;
  // Local spill around the plinth. The cross-shaped contact matte leaves
  // the outside corners of the round base clear even on the low preset.
  snow.pools.add(foxObj,13,[
    {x:-1.34,z:1.28,rx:2.335,rz:2.927,power:1.954},
    {x:1.34,z:1.28,rx:2.335,rz:2.927,power:1.954},
  ],[[0,0,2.566,1.328,.796,.718],[0,0,1.436,2.386,.724,.67],[0,0,2.015,1.952,.739,.558]]);
  landmarkGroup.add(plazaLight(foxObj,mountainLight.uniforms,1.149));

  // (1c) 大顶子山 1200M 高清海拔打卡立牌（与白狐狸和 J0 方向牌自然错位、互不遮挡）
  const sign1200X = d14Start[0] + srx * 21.9 + sdx * 2.7;
  const sign1200Z = d14Start[2] + srz * 21.9 + sdz * 2.7;
  const sign1200 = createAltitudeSignboard({
    eyebrow: 'BEIDAHU SKI RESORT · 北大湖滑雪度假区',
    title: '大顶子山 1200M',
    sub: '顶门小木屋 · G / K / M 索上站 · 青云大道起点',
    accent: '#38bdf8',
  });
  sign1200.position.set(sign1200X, getHeight(sign1200X, sign1200Z) - 0.15, sign1200Z);
  sign1200.rotation.y = d14Yaw + Math.PI - 0.81;
  sign1200.scale.setScalar(.82);
  landmarkGroup.add(sign1200);

  // (1d) 大顶子山山顶打卡相框门楼（Blender landmark-summit-gate.glb，正面面向发车广场）
  const gate1200X = d14Start[0] - srx * 13.5 + sdx * 13.5;
  const gate1200Z = d14Start[2] - srz * 13.5 + sdz * 13.5;
  const gate1200 = modelSlots?.landmarkSummitGate ? modelSlots.landmarkSummitGate.clone() : createFallbackSummitGate('1200M · 顶门打卡');
  gate1200.position.set(gate1200X, getHeight(gate1200X, gate1200Z) - 0.08, gate1200Z);
  gate1200.rotation.y = d14Yaw + Math.PI + 0.34;
  landmarkGroup.add(plazaLight(gate1200,mountainLight.uniforms,0.75));

  // (1e) 顶门测风袋（橙白条纹）+ 彩色三角测风旗阵（轻盈随风摆动）
  const sockX = d14Start[0] - srx * 15.5 + sdx * 25;
  const sockZ = d14Start[2] - srz * 15.5 + sdz * 25;
  const windsock1200 = createWindsockMast(mountainLight.uniforms);
  windsock1200.group.position.set(sockX, getHeight(sockX, sockZ) - 0.1, sockZ);
  windsock1200.update(0);
  landmarkGroup.add(windsock1200.group);
  animatedFlags.push(windsock1200);

  const flagPeg=(side,along)=>{
    const x=d14Start[0]+srx*side+sdx*along,z=d14Start[2]+srz*side+sdz*along;
    return [x,world.snowHeight(x,z),z];
  };
  const flagLine1200=createSummitPennantLine(flagPeg(26.6,-.24),flagPeg(11.3,9.67),mountainLight.uniforms);
  landmarkGroup.add(flagLine1200.group);
  animatedFlags.push(flagLine1200);

  // (1f) V0.85 北大湖实景设施：7 大主力索道上站大棚（lift-station.glb，4.8m 净宽出口直对雪道）、一步青云打卡石碑、红色压雪车、红底雪道参数牌、道边造雪炮阵！
  for(const dock of world.liftDocks){
    const line=lifts.routes.find(r=>r.name===dock.code);
    if(line)addLiftPlatform(landmarkGroup,world,dock,mountainLight.uniforms,snow.pools,line);
  }
  for (const exitDef of world.liftExits) {
    const tr=world.trails.find(t=>t.id===exitDef.primaryTrailId)||world.heroTrail;
    const {stationX:stX,stationZ:stZ,exitYaw,sin:edx,cos:edz}=exitDef;
    const erx=-edz,erz=edx;
    addTerminal(landmarkGroup,exitDef,world,modelSlots,mountainLight.uniforms,snow.pools);

    // 每个主力索道/雪道入口旁立起北大湖同款红底白字雪道参数公示牌
    const specBoard = createRedTrailSpecBoard(tr);
    const sbX = exitDef.id === 'lift-exit-G'
      ? stX - erx * 6.8 + edx * 9.8
      : stX - erx * Math.min(9.5, (tr.halfWidth || 12) * 0.55) + edx * 9.0;
    const sbZ = exitDef.id === 'lift-exit-G'
      ? stZ - erz * 6.8 + edz * 9.8
      : stZ - erz * Math.min(9.5, (tr.halfWidth || 12) * 0.55) + edz * 9.0;
    specBoard.position.set(sbX, getHeight(sbX, sbZ) - 0.08, sbZ);
    specBoard.rotation.y = exitYaw + 0.24;
    landmarkGroup.add(plazaLight(specBoard,mountainLight.uniforms,2.62));
  }

  const gExit=world.liftExits.find(e=>e.id==='lift-exit-G');

  // 「一步青云」打卡石碑（紧邻 G索 站房右侧出口，正面铭牌 +Z 清晰朝向出站广场）
  const qyBaseX = gExit ? gExit.stationX : d14Start[0];
  const qyBaseZ = gExit ? gExit.stationZ : d14Start[2];
  const qyX = qyBaseX + srx * 9.2 + sdx * 6.0;
  const qyZ = qyBaseZ + srz * 9.2 + sdz * 6.0;
  const qyStone = createQingyunStoneLandmark(modelSlots?.landmarkQingyunStone);
  qyStone.position.set(qyX, getHeight(qyX, qyZ) - 0.08, qyZ);
  qyStone.rotation.y = d14Yaw - 0.32;
  landmarkGroup.add(plazaLight(qyStone,mountainLight.uniforms,1.53));

  // 鲜红色履带压雪车（prop-groomer.glb）：停在 G索 站房左翼外侧广场 1 台（与红底雪道牌完全错开零遮挡）+ 奥体雪具大厅广场 1 台
  if (modelSlots?.propGroomer) {
    const grTop = modelSlots.propGroomer.clone();
    const grX = qyBaseX - srx * 14.5 + sdx * 2.2;
    const grZ = qyBaseZ - srz * 14.5 + sdz * 2.2;
    grTop.position.set(grX, getHeight(grX, grZ) - 0.06, grZ);
    grTop.rotation.y = d14Yaw + 0.58;
    landmarkGroup.add(plazaLight(grTop,mountainLight.uniforms,0.82));

    const olPos = lmMap['olympic-lodge'];
    if (olPos) {
      const grBot = modelSlots.propGroomer.clone();
      const bx = olPos.x + 14, bz = olPos.z - 12;
      grBot.position.set(bx, getHeight(bx, bz) - 0.06, bz);
      grBot.rotation.y = 0.65;
      landmarkGroup.add(plazaLight(grBot,mountainLight.uniforms,0.82));
    }
  }

  const snowmaking=createSnowmaking(world,modelSlots?.propSnowgunParts,mountainLight.uniforms,forest,lifts,snow);
  landmarkGroup.add(snowmaking.group);

  // 记录顶门广场视觉锚点供实机验收相机对焦
  world.summitPlaza = {
    x: d14Start[0],
    y: getHeight(d14Start[0], d14Start[2]),
    z: d14Start[2],
    dx: sdx,
    dz: sdz,
    rx: srx,
    rz: srz,
  };

  // (2) 南楼山 1404.8m 顶峰观景木栈道与「吉林第一峰 1404.8M」主石碑（Blender landmark-nanlou-monument.glb 按 README 下沉 0.4m 埋深防浮空，与 B 索站房错开 16m 零穿插，不重复叠加程序化 1404.8M 牌）
  const nanlouPos = lmMap['nanlou-deck'];
  if (nanlouPos) {
    const bExit = world.liftExits.find((e) => e.id === 'lift-exit-B');
    const h18Tr = world.trails.find((t) => t.id === 'h18-nanlou');
    const h18Start = h18Tr?.points?.[0];
    const h18Next = h18Tr?.points?.[Math.min(3, (h18Tr?.points?.length || 1) - 1)];
    const nlFwdYaw = bExit
      ? bExit.exitYaw
      : h18Start && h18Next
      ? Math.atan2(h18Next[0] - h18Start[0], h18Next[2] - h18Start[2])
      : Math.PI - 0.35;
    const bFwdX = Math.sin(nlFwdYaw), bFwdZ = Math.cos(nlFwdYaw);
    const bRightX = -bFwdZ, bRightZ = bFwdX;

    // 紧邻 B 索出站广场右侧开放雪坡（距站房中心侧偏 16.5m、前移 8.5m），与红银站房及闸机彻底零穿插
    const baseX = bExit ? bExit.stationX : (h18Start ? h18Start[0] : nanlouPos.x);
    const baseZ = bExit ? bExit.stationZ : (h18Start ? h18Start[2] : nanlouPos.z);
    const nlX = baseX + bRightX * 16.5 + bFwdX * 8.5;
    const nlZ = baseZ + bRightZ * 16.5 + bFwdZ * 8.5;
    const nlY = getHeight(nlX, nlZ);

    if (modelSlots?.landmarkNanlouMonument) {
      const mon = modelSlots.landmarkNanlouMonument.clone();
      // 严格按 README：总高 4.2m 含 0.4m 埋深，站点高度减 0.4m 放置，栈道面高出雪地 ~0.34m，+Z 铭牌正面朝向起滑广场
      mon.position.set(nlX, nlY - 0.40, nlZ);
      mon.rotation.y = nlFwdYaw - 0.38;
      landmarkGroup.add(mon);
    } else {
      const deck = createNanlouViewingDeck();
      deck.position.set(nlX, nlY - 0.3, nlZ);
      landmarkGroup.add(deck);

      const sign1404 = createAltitudeSignboard({
        eyebrow: 'BEIDAHU SUMMIT · 吉林第一雪峰',
        title: '南楼山 1404.8M',
        sub: '吉林第一峰 · 雾凇云海 · 南楼/岗梁起点',
        accent: '#fbbf24',
      });
      sign1404.position.set(nlX + 12, getHeight(nlX + 12, nlZ - 8) - 0.15, nlZ - 8);
      sign1404.rotation.y = Math.PI - 0.3;
      landmarkGroup.add(sign1404);
    }

    const gate1404 = modelSlots?.landmarkSummitGate ? modelSlots.landmarkSummitGate.clone() : createFallbackSummitGate('1404.8M · 南楼顶峰');
    const gX = baseX - bRightX * 13.5 + bFwdX * 12.0;
    const gZ = baseZ - bRightZ * 13.5 + bFwdZ * 12.0;
    gate1404.position.set(gX, getHeight(gX, gZ) - 0.12, gZ);
    gate1404.rotation.y = nlFwdYaw + 0.32;
    landmarkGroup.add(plazaLight(gate1404,mountainLight.uniforms,0.64));

    const sock1404 = createWindsockMast(mountainLight.uniforms);
    const sX = nlX + bRightX * 7.8 - bFwdX * 2.5;
    const sZ = nlZ + bRightZ * 7.8 - bFwdZ * 2.5;
    sock1404.group.position.set(sX, getHeight(sX, sZ) - 0.1, sZ);
    sock1404.update(0);
    landmarkGroup.add(sock1404.group);
    animatedFlags.push(sock1404);

    world.nanlouPlaza = { x: nlX, y: nlY, z: nlZ, yaw: nlFwdYaw - 0.38 };
  }

  // (3) The ski centre faces the forecourt at the Olympic base.
  const olympicPos = lmMap['olympic-lodge'];
  if (olympicPos) {
    const lodge = modelSlots?.landmarkLodge ? modelSlots.landmarkLodge.clone() : buildOlympicLodge(mountainLight.uniforms);
    lodge.position.set(olympicPos.x + 36, getHeight(olympicPos.x + 36, olympicPos.z - 28) - (modelSlots?.landmarkLodge ? .15:0), olympicPos.z - 28);
    lodge.rotation.y = -0.35;
    landmarkGroup.add(lodge);
    snow.pools.add(lodge,62,lobbyLights,lobbyCover);
    world.olympicLodge=lodge;
  }

  // (4) 北美时光度假小镇建筑群（Base-2 H/K索核心区）
  const beimeiPos = lmMap['beimei-village'];
  if (beimeiPos) {
    world.beimeiVillage=buildVillage(world,beimeiPos,mountainLight.uniforms,snow.pools);
    landmarkGroup.add(world.beimeiVillage);
  }

  const terrainPark=buildTerrainPark(world,piste.children[0].material,mountainLight.uniforms);
  if(terrainPark)scene.add(terrainPark);
  const startGate=makeStartGate(world,mountainLight.uniforms,piste.children[0].material,snow.pools);
  world.startBooth=startGate.gate;
  landmarkGroup.add(startGate.group);
  const finishGate=makeFinishGate(world,mountainLight.uniforms,snow);
  world.finishGate=finishGate.frame;
  landmarkGroup.add(finishGate.group);
  const audience=createSpectators(world,modelSlots,finishGate,mountainLight.uniforms);
  if(audience)landmarkGroup.add(audience.group);

  immerse(landmarkGroup,mountainLight.uniforms);
  immerse(lifts.group,mountainLight.uniforms);
  scene.add(landmarkGroup);
  for(const cluster of snow.pools.entries)snow.pools.bake(cluster);

  // 7. 全部 3D 方向路牌（S-D9 已用黑黄高危警示门架替代普通路牌，避免重叠）
  const signpostGroup = new THREE.Group();
  const beacons = [];
  for (const junc of world.junctions) {
    if (junc.isWarningGate) continue;
    const signObj = create3DJunctionSignpost(junc, getHeight);
    signpostGroup.add(signObj.group);
    if (signObj.beacon) beacons.push(signObj.beacon);
  }
  immerse(signpostGroup,mountainLight.uniforms);
  scene.add(signpostGroup);

  const airborne=createAirborne(world,snowmaking,mountainLight.uniforms,terrainOpts.weather);
  const spindrift=createSpindrift(world,mountainLight.uniforms,terrainOpts.weather);
  scene.add(airborne.group,spindrift.mesh);
  const previous=scene.onBeforeRender;
  const clip=new THREE.Frustum(),projection=new THREE.Matrix4(),eye=new THREE.Vector3();
  let seconds=0,spectatorTarget=null,raceTime=0;
  scene.onBeforeRender=function(renderer,sc,camera,...args){
    previous.call(this,renderer,sc,camera,...args);
    clip.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    eye.setFromMatrixPosition(camera.matrixWorld);
    netSystem.selectPoles(eye,currentTerrainSegs);
    audience?.select(eye,clip,seconds,currentTerrainSegs,spectatorTarget,raceTime);
    snowmaking.select(eye,clip,seconds,currentTerrainSegs);
    airborne.select(renderer,eye,clip,seconds,currentTerrainSegs);
    spindrift.select(eye,clip,seconds,currentTerrainSegs);
  };

  return {
    mountainLight, forest, snow, lifts, outcrops, snowmaking, airborne, spindrift,
    setTerrainQuality,
    getTerrainStats: () => ({
      segsPerChunk: currentTerrainSegs,
      texRes: currentTerrainTexRes,
      coreTerrainTriangles,
      distantRingTriangles: Math.round(distantRingTriangles),
      totalMountainTriangles: coreTerrainTriangles + Math.round(distantRingTriangles),
      cyclesActive: terrainUniforms.uUseCyclesTex.value > 0.5 && terrainUniforms.uCyclesMix.value > 0.01,
    }),
    updateAnimated(dt, timeSec, guideEnabled, camera, ride=null, runner=null) {
      terrainPark?.update(timeSec);
      startGate.update(timeSec,camera,runner);
      raceTime=finishGate.update(timeSec,camera,runner);
      spectatorTarget=runner;
      seconds=timeSec;
      forest.update(timeSec);
      lifts.update(dt,timeSec,ride);

      for(const fl of animatedFlags){
        if(!camera||fl.group.position.distanceToSquared(camera.position)<440**2)fl.update(timeSec);
      }

      for (const b of beacons) {
        b.visible = guideEnabled;
        if (guideEnabled) b.material.opacity = 0.14 + Math.sin(timeSec * 3.0) * 0.06;
      }
    },
  };
}

function createQingyunStoneLandmark(glbProto) {
  const g = new THREE.Group();
  if (glbProto) {
    g.add(glbProto.clone());
  } else {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.7, 1),
      new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.92 })
    );
    rock.position.y = 1.5;
    rock.castShadow = true;
    g.add(rock);
  }

  // 按 README 精确碑面坐标 (0, 1.59, 1.01)，宽 2.06m、高 0.98m，面向 +Z 绘制「一步青云 · D14-青云大道」
  const c = document.createElement('canvas');
  c.width = 768; c.height = 368;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 768, 368);
  bg.addColorStop(0, '#1e293b');
  bg.addColorStop(1, '#334155');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 368);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, 740, 340);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 26px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText('BEIDAHU · 大顶子山 1208M', 384, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 104px "KaiTi", "STKaiti", "Microsoft YaHei", serif';
  ctx.fillText('一 步 青 云', 384, 212);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 34px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText('D14-青云大道 · 起点打卡', 384, 298);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.06, 0.98),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 })
  );
  plaque.position.set(0, 1.59, 1.015);
  g.add(plaque);
  return g;
}

/**
 * 北大湖实拍同款红底白字雪道参数公示牌（编号-道名 / 难度 / 平均坡度 % / 全长 m / 落差 m）
 */
function createRedTrailSpecBoard(tr) {
  const g = new THREE.Group();
  const info = formatTrailInfo(tr, false);
  const lenM = Math.round(tr.lengthM || 1800);
  const dropM = Math.round(tr.verticalDrop || 380);
  const slopePct = Math.max(6, Math.min(42, Math.round((dropM / Math.max(100, lenM)) * 100)));

  const postMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.45 });
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 3.2, 6), postMat);
  pL.position.set(-1.35, 1.6, 0);
  const pR = pL.clone();
  pR.position.x = 1.35;
  pL.castShadow = pR.castShadow = true;
  g.add(pL, pR);

  const c = document.createElement('canvas');
  c.width = 640; c.height = 360;
  const ctx = c.getContext('2d');
  // 醒目北大湖正红底色 + 白色边框
  const grad = ctx.createLinearGradient(0, 0, 640, 360);
  grad.addColorStop(0, '#c8102e');
  grad.addColorStop(1, '#9e0b22');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 360);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 616, 336);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 24px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText('北大湖雪道信息 · TRAIL INFO', 320, 64);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 58px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(info.display, 320, 146);

  // 难度小胶囊
  const diffBg = info.diffKey === 'easy' ? '#16a34a' : info.diffKey === 'advanced' ? '#111827' : '#2563eb';
  ctx.fillStyle = diffBg;
  ctx.fillRect(210, 174, 220, 44);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(210, 174, 220, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(info.diffText, 320, 205);

  // 三项实测核心参数
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 30px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(`平均坡度 ${slopePct}%  ·  全长 ${lenM}m  ·  落差 ${dropM}m`, 320, 286);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 1.92, 0.14),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 })
  );
  panel.position.set(0, 2.55, 0);
  panel.castShadow = true;
  g.add(panel);
  return g;
}

function createAltitudeSignboard({ eyebrow, title, sub, accent = '#38bdf8' }) {
  const g = new THREE.Group();
  const timberMat = new THREE.MeshStandardMaterial({ color: 0x6f4729, roughness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.45 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf6fbff, roughness: 0.65 });

  // 双木钢立柱 + 底部踏雪木台 + 顶部积雪檐
  const base = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 1.8), timberMat);
  base.position.y = 0.22;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.32, 4.7, 0.32), steelMat);
  postL.position.set(-2.95, 2.4, 0);
  const postR = postL.clone();
  postR.position.x = 2.95;
  const beam = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.36, 0.56), timberMat);
  beam.position.set(0, 4.72, 0);
  const snowCap = new THREE.Mesh(new THREE.BoxGeometry(7.05, 0.24, 0.68), snowMat);
  snowCap.position.set(0, 4.98, 0);

  const c = document.createElement('canvas');
  c.width = 768; c.height = 384;
  const ctx = c.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 768, 384);
  bg.addColorStop(0, '#0b1e39');
  bg.addColorStop(1, '#163861');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 768, 384);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, 744, 360);

  // 山峰简笔画装饰线
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, 290); ctx.lineTo(150, 200); ctx.lineTo(240, 250);
  ctx.lineTo(390, 140); ctx.lineTo(520, 240); ctx.lineTo(630, 185); ctx.lineTo(728, 290);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.font = 'bold 26px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(eyebrow, 384, 78);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(title, 384, 198);

  ctx.fillStyle = '#e2f1ff';
  ctx.font = 'bold 28px "Microsoft YaHei", system-ui, sans-serif';
  ctx.fillText(sub, 384, 286);

  // 底部暖色标签条
  ctx.fillStyle = accent;
  ctx.fillRect(190, 322, 388, 10);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  const board = new THREE.Mesh(
    new THREE.BoxGeometry(5.6, 2.8, 0.24),
    [
      steelMat, steelMat, steelMat, steelMat,
      new THREE.MeshBasicMaterial({ map: tex }),
      new THREE.MeshBasicMaterial({ map: tex }),
    ]
  );
  board.position.set(0, 3.05, 0);

  [base, postL, postR, beam, snowCap, board].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
  g.add(base, postL, postR, beam, snowCap, board);
  return g;
}

function createFallbackSnowFox() {
  // 北大湖顶门网红巨型坐姿白狐狸雕塑（几何切面风格占位，等 Blender landmark-fox.glb 自动热替换）
  const g = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
  const foxMat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.36, metalness: 0.04, flatShading: true });
  const earTipMat = new THREE.MeshStandardMaterial({ color: 0xcbdcf0, roughness: 0.48, flatShading: true });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35 });

  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.65, 0.42, 8), baseMat);
  pedestal.position.y = 0.21;
  const body = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.15, 7), foxMat);
  body.position.set(0, 1.48, -0.1);
  const chest = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 0), foxMat);
  chest.position.set(0, 1.25, 0.26); chest.scale.set(0.95, 1.15, 0.85);
  const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.66, 0), foxMat);
  head.position.set(0, 2.55, 0.22); head.scale.set(1.05, 0.92, 1.25);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 5), foxMat);
  snout.rotation.x = Math.PI / 2; snout.position.set(0, 2.42, 0.88);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), noseMat);
  nose.position.set(0, 2.42, 1.24);

  const earGeo = new THREE.ConeGeometry(0.24, 0.82, 4);
  const earL = new THREE.Mesh(earGeo, earTipMat);
  earL.position.set(-0.34, 3.22, 0.14); earL.rotation.z = 0.22;
  const earR = new THREE.Mesh(earGeo, earTipMat);
  earR.position.set(0.34, 3.22, 0.14); earR.rotation.z = -0.22;

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.54, 1.95, 6), foxMat);
  tail.position.set(0.58, 1.05, -0.68); tail.rotation.set(-0.62, 0.4, -0.58);

  [pedestal, body, chest, head, snout, nose, earL, earR, tail].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
  g.add(pedestal, body, chest, head, snout, nose, earL, earR, tail);
  return g;
}

function createFallbackSummitGate(label) {
  // 山顶打卡相框/门楼（占位版，等 Blender landmark-summit-gate.glb 自动热替换）
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c4d2b, roughness: 0.82 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.42 });
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.62 });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.36, 2.2), woodMat);
  deck.position.y = 0.18;
  const pL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 3.9, 0.42), woodMat);
  pL.position.set(-2.15, 2.1, 0);
  const pR = pL.clone(); pR.position.x = 2.15;
  const top = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.48, 0.72), woodMat);
  top.position.set(0, 4.02, 0);
  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.26, 0.86), snowMat);
  roofSnow.position.set(0, 4.35, 0);
  const braceL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.0, 0.16), steelMat);
  braceL.position.set(-1.72, 3.45, 0); braceL.rotation.z = -0.78;
  const braceR = braceL.clone(); braceR.position.x = 1.72; braceR.rotation.z = 0.78;

  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#fef08a'; ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.72, 0.18), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  banner.position.set(0, 3.65, 0.28);

  [deck, pL, pR, top, roofSnow, braceL, braceR].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
  g.add(deck, pL, pR, top, roofSnow, braceL, braceR, banner);
  return g;
}

function createSummitChaletWithGlb(glbRoot) {
  const g = new THREE.Group();
  g.add(glbRoot);
  // 贴合 Blender 木屋门廊横梁（不遮挡二层山墙窗与自带露台/长椅/雪板架）
  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2a190e'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, 502, 86);
  ctx.fillStyle = '#fef3c7'; ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('☕ 顶门咖啡 · 热饮驿站', 256, 48);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(4.5, 0.84, 0.16),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
  );
  sign.position.set(0, 3.85, 4.65);
  sign.castShadow = true;
  g.add(sign);
  return g;
}

function createNanlouViewingDeck() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x7c5334 });
  const stone = new THREE.MeshLambertMaterial({ color: 0x64748b });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(13, 14, 1.4, 8), wood);
  platform.position.y = 0.7;
  const monument = new THREE.Mesh(new THREE.BoxGeometry(4.5, 6.5, 1.2), stone);
  monument.position.set(0, 4.2, 0);

  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a'; ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = '#fef08a'; ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.fillText('南楼山顶峰', 128, 52);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 28px sans-serif'; ctx.fillText('1404.8 M', 128, 96);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  plaque.position.set(0, 4.8, -0.65); plaque.rotation.y = Math.PI;
  g.add(platform, monument, plaque);
  return g;
}

function create3DJunctionSignpost(junc, getHeight) {
  const group = new THREE.Group();
  const rx = -junc.dz, rz = junc.dx;
  const advance=junc.id==='J0'?-4:-12;
  const split=junc.divider;
  const sx=split?split.x+split.dx*4:junc.x+rx*17+junc.dx*advance;
  const sz=split?split.z+split.dz*4:junc.z+rz*17+junc.dz*advance;
  const sy = getHeight(sx, sz);

  // A single sRGB face with a raised rim. Keep the lettering the same size
  // on short and long signs, taking unused rows off the bottom of the board.
  const c = document.createElement('canvas');
  const rowH=112, width=896;
  const height=120+rowH*junc.branches.length;
  c.width=width; c.height=height;
  const ctx = c.getContext('2d');
  const rect=(x,y,w,h,color)=>{
    ctx.fillStyle=color;
    ctx.fillRect(x,y,w,h);
  };
  function text(label,x,y,limit,size,color,weight=700) {
    ctx.fillStyle=color;
    ctx.font=weight+' '+size+'px "Microsoft YaHei", system-ui, sans-serif';
    ctx.fillText(label,x,y,limit);
  }
  ctx.textBaseline='middle';
  rect(0,0,width,height,'#142237');
  rect(4,4,width-8,height-8,'#bed1da');
  rect(9,9,width-18,height-18,'#09233a');
  rect(0,0,width,10,'#eaf6ff');
  rect(16,16,118,80,'#ffcc4e');
  ctx.textAlign='center';
  text(junc.code,75,57,102,48,'#09233a',900);
  ctx.textAlign='left';
  text(junc.signHeader,159,58,710,38,'#ffffff');

  const levelColor={easy:'#17b36d',intermediate:'#1685eb',advanced:'#e44958',lift:'#8456c7'};
  junc.branches.forEach((br,i)=>{
    const y=104+i*rowH;
    rect(16,y,width-32,rowH-5,br.recommended ? '#125077' : '#123453');
    const accent=levelColor[br.level] || levelColor.intermediate;
    rect(16,y,11,rowH-5,accent);
    ctx.save();
    ctx.translate(82,y+53);
    ctx.fillStyle=accent;
    ctx.beginPath();
    ctx.arc(0,0,39,0,2*Math.PI);
    ctx.fill();
    ctx.rotate(br.dir==='right' ? Math.PI/2 : br.dir==='left' ? -Math.PI/2 : 0);
    ctx.strokeStyle='#fff';
    ctx.lineCap=ctx.lineJoin='round';
    ctx.lineWidth=8;
    ctx.beginPath();
    ctx.moveTo(0,21); ctx.lineTo(0,-21);
    ctx.moveTo(-18,-3); ctx.lineTo(0,-21); ctx.lineTo(18,-3);
    ctx.stroke();
    ctx.restore();
    text(br.label,148,y+33,711,43,'#ffffff',800);
    text(br.dest,149,y+81,711,27,'#cce6f7',500);
  });
  const tex=new THREE.CanvasTexture(c);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.anisotropy=8;
  const postMat=new THREE.MeshStandardMaterial({color:0x43576c,metalness:.22,roughness:.65});
  for(const x of [-4,4]){
    const ground=getHeight(sx+rx*x,sz+rz*x)-sy;
    const h=Math.max(.5,6.9-ground);
    const post=new THREE.Mesh(new THREE.CylinderGeometry(.185,.25,h,8),postMat);
    post.position.set(x,6.4-h*.5,-.32);
    post.castShadow=true;
    group.add(post);
  }
  const boardH=height*10.5/width;
  const geometry=new THREE.BoxGeometry(10.5,boardH,.46);
  const {normal,uv}=geometry.attributes;
  // Reuse the trim pixels on the sides and top instead of stretching text.
  for(let i=0;i<uv.count;i++){
    if (normal.getY(i)>.5) uv.setXY(i,.6,.992);
    else if (Math.abs(normal.getZ(i))<.5) uv.setXY(i,.002,.35);
  }
  const board=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:tex,toneMapped:false}));
  board.position.set(0,6.2,.08);
  board.castShadow=true;
  group.add(board);

  const beaconMat=new THREE.MeshBasicMaterial({
    color:0x69d5ff,transparent:true,opacity:.14,depthWrite:false,
  });
  beaconMat.onBeforeCompile=shader=>{
    shader.vertexShader='varying float signal;\n'+shader.vertexShader.replace(
      '#include <project_vertex>',`
        #include <project_vertex>
        signal=smoothstep(20.,115.,-mvPosition.z)*smoothstep(.08,.26,uv.y)*(1.-smoothstep(.26,1.,uv.y));
      `
    );
    shader.fragmentShader='varying float signal;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>','diffuseColor.a*=signal;\n#include <opaque_fragment>'
    );
  };
  const beacon=new THREE.Mesh(new THREE.CylinderGeometry(.32,1.06,40,8,8,true),beaconMat);
  beacon.position.set(0,20,-1.4);
  group.add(beacon);

  group.position.set(sx, sy - 0.4, sz);
  group.rotation.y = Math.atan2(-junc.dx, -junc.dz);
  return { group, beacon };
}
