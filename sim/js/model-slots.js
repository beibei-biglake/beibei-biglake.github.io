import { loadGranite } from './crag-material.js';
import { loadTurnMap } from './snow-surface.js';
import { loadForestTextures } from './forest-crowns.js';
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

/**
 * V0.85 全 Blender 精模加载器（18 套纯静态 GLB，零外链 CDN，无需 Draco）
 * 严格遵循资产原点约定：
 * - 树木（birch/deciduous）保留树干根部原点 (0,0,0)，不按树冠包围盒平移
 * - 站房（lift-station）/ 石碑（landmark-qingyun-stone）/ 道具保留原始毫米级局部坐标系
 * - 绑骨主角保留 37 骨 SkinnedMesh 绑定矩阵与 board_root=(0,0,0)
 * - 18km 外围群山环按世界绝对坐标直载
 */

const loader = new GLTFLoader();

async function tryLoadGlb(url) {
  if (!url) return null;
  try {
    const gltf = await loader.loadAsync(url);
    return gltf.scene || null;
  } catch {
    return null;
  }
}

export function normalizeGlbScene(root, targetHeight, baseY = 0) {
  const wrapper = new THREE.Group();
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const scale = size.y > 0.001 ? targetHeight / size.y : 1;
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale + baseY, -center.z * scale);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.geometry?.attributes?.color && obj.material) {
        obj.material.vertexColors = true;
      }
    }
  });
  wrapper.add(root);
  return wrapper;
}

export function extractInstancedParts(root, targetHeight) {
  const norm = normalizeGlbScene(root, targetHeight, 0);
  norm.updateMatrixWorld(true);
  const parts = [];
  norm.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      parts.push({ geometry: geo, material: obj.material });
    }
  });
  return parts.length ? parts : null;
}

/**
 * 保留原始 Blender 原点 (0,0,0) 与真实米制尺度的场景预处理（用于站房/压雪车/青云石碑等精确定位地标）
 */
function prepareOriginPreservedScene(root) {
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (obj.geometry?.attributes?.color && obj.material) {
        obj.material.vertexColors = true;
        obj.material.color?.setHex(0xffffff);
      }
    }
  });
  const wrapper = new THREE.Group();
  wrapper.add(root);
  return wrapper;
}

/**
 * 保留原始树干根部原点 (0,0,0) 与精确尺寸提取 InstancedMesh 几何体（用于白桦/蒙古栎/红吊厢/造雪炮）
 */
function extractOriginPreservedParts(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      const geo = obj.geometry.clone();
      geo.applyMatrix4(obj.matrixWorld);
      if (geo.attributes?.color && obj.material) {
        obj.material.vertexColors = true;
        obj.material.color?.setHex(0xffffff);
      }
      parts.push({ geometry: geo, material: obj.material });
    }
  });
  return parts.length ? parts : null;
}

function prepareRiggedRiderScene(root, targetHeight = 1.72) {
  let hasSkinned = false;
  root.traverse((obj) => {
    if (obj.isSkinnedMesh) hasSkinned = true;
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      if (obj.geometry?.attributes?.color && obj.material) {
        obj.material.vertexColors = true;
      }
    }
  });
  if (hasSkinned) {
    const wrapper = new THREE.Group();
    wrapper.add(root);
    return wrapper;
  }
  return normalizeGlbScene(root, targetHeight, 0.0);
}

function prepareDistantMountainsScene(root) {
  root.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      obj.geometry.computeVertexNormals();
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = false;
      if (obj.material) {
        obj.material.vertexColors = true;
        obj.material.flatShading = false;
        obj.material.roughness = 0.92;
        obj.material.metalness = 0.02;
        obj.material.needsUpdate = true;
      }
    }
  });
  return root;
}

export async function loadOptionalModelSlots(basePath='./models',surveyedRange=false,progress=()=>{},options={}){
  const lite = Boolean(options.lite);
  // Start GLBs and the ski rig without waiting for the elevation tiles.
  // Only the legacy mountain ring depends on the available height data.
  const needsRing=Promise.resolve(surveyedRange).then(v=>!v,()=>false);
  const textures=lite ? Promise.resolve({crowns:null,needles:null}) : loadForestTextures();
  const granite=lite ? Promise.resolve(null) : loadGranite();
  const turns=lite ? Promise.resolve(null) : loadTurnMap(basePath);
  let manifest = {};
  try {
    const response=await fetch(basePath+'/slots.json',{cache:'no-cache'});
    if(response.ok)manifest=await response.json();
  } catch {}
  const binding=fetch(basePath+'/'+(manifest.rigSpec||'rig-spec.json'),{cache:'no-cache'})
    .then(r=>r.ok?r.json():null).catch(()=>null);

  const resolveUrl = (file) => (typeof file === 'string' && file.trim() ? `${basePath}/${file.trim()}` : null);
  const keys = [
    'riderSnowboard',
    'riderSki',
    'pine1',
    'pine2',
    'birch1',
    'birch2',
    'deciduous1',
    'ledges',
    'liftStation',
    'propSnowgun',
    'propGroomer',
    'landmarkFox',
    'landmarkSummitGate',
    'landmarkChalet',
    'landmarkLodge',
    'landmarkQingyunStone',
    'distantMountains',
    'guestSnowboard',
    'guestSki',
    'npcSnowboard',
    'npcSki',
    'landmarkNanlouMonument',
    'propFloodlight',
  ];

  let ready=0;
  const loaded=await Promise.all(keys.map(async key=>{
    const model=key==='distantMountains'&&!(await needsRing)?null:await tryLoadGlb(resolveUrl(manifest[key]));
    progress(++ready/keys.length);
    return model;
  }));
  const rigSpec=await binding;
  const raw = Object.fromEntries(keys.map((k, i) => [k, loaded[i]]));
  const loadedNames = keys.filter((k) => Boolean(raw[k])).map((k) => manifest[k]);

  return {
    loadedNames, ledges:raw.ledges, granite:await granite, forestTextures:await textures, turnMap:await turns,
    rigSpec,
    riderSnowboard: raw.riderSnowboard ? prepareRiggedRiderScene(raw.riderSnowboard, 1.72) : null,
    riderSki: raw.riderSki ? prepareRiggedRiderScene(raw.riderSki, 1.72) : null,
    pine1Parts: raw.pine1 ? extractInstancedParts(raw.pine1, 16.5) : null,
    pine2Parts: raw.pine2 ? extractInstancedParts(raw.pine2, 18.5) : null,
    birch1Parts: raw.birch1 ? extractOriginPreservedParts(raw.birch1) : null,
    birch2Parts: raw.birch2 ? extractOriginPreservedParts(raw.birch2) : null,
    deciduous1Parts: raw.deciduous1 ? extractOriginPreservedParts(raw.deciduous1) : null,
    liftStation: raw.liftStation ? prepareOriginPreservedScene(raw.liftStation) : null,
    propSnowgunParts: raw.propSnowgun ? extractOriginPreservedParts(raw.propSnowgun) : null,
    propGroomer: raw.propGroomer ? prepareOriginPreservedScene(raw.propGroomer) : null,
    landmarkFox: raw.landmarkFox ? normalizeGlbScene(raw.landmarkFox, 3.6, 0) : null,
    landmarkSummitGate: raw.landmarkSummitGate ? normalizeGlbScene(raw.landmarkSummitGate, 4.2, 0) : null,
    landmarkChalet: raw.landmarkChalet ? normalizeGlbScene(raw.landmarkChalet, 6.8, 0) : null,
    landmarkLodge: raw.landmarkLodge ? normalizeGlbScene(raw.landmarkLodge, 9.5, 0) : null,
    landmarkQingyunStone: raw.landmarkQingyunStone ? prepareOriginPreservedScene(raw.landmarkQingyunStone) : null,
    distantMountains: raw.distantMountains ? prepareDistantMountainsScene(raw.distantMountains) : null,
    guestSnowboardParts: raw.guestSnowboard ? extractOriginPreservedParts(raw.guestSnowboard) : null,
    guestSkiParts: raw.guestSki ? extractOriginPreservedParts(raw.guestSki) : null,
    npcSnowboardParts: raw.npcSnowboard ? extractOriginPreservedParts(raw.npcSnowboard) : null,
    npcSkiParts: raw.npcSki ? extractOriginPreservedParts(raw.npcSki) : null,
    landmarkNanlouMonument: raw.landmarkNanlouMonument ? prepareOriginPreservedScene(raw.landmarkNanlouMonument) : null,
    propFloodlightParts: raw.propFloodlight ? extractOriginPreservedParts(raw.propFloodlight) : null,
  };
}
