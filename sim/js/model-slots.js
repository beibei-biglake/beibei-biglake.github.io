import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

/**
 * V0.4.5 精模插槽加载器（纯静态自托管 GLTFLoader，零外链 CDN）
 * 通过读取 sim/models/slots.json 按需加载 Blender 产出的轻量化 GLB 精模，
 * 未配置槽位静默跳过（零 404 网络报错），平滑降级到优化版程序化低模。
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

/**
 * 将加载的 GLB 场景按包围盒归一化到指定高度，底部居中对齐 y = baseY，并统一开启阴影投射
 */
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

/**
 * 从 GLB 中提取全部 Mesh 的几何体与材质（用于全山雾凇松树 / 索道塔架 / 吊厢 InstancedMesh 实例化复用）
 */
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
 * 专门预处理绑骨滑手 GLB（保留 board_root 原点 y=0 与 1.72m 原始标尺，绝不破坏 SkinnedMesh 蒙皮与骨骼层级）
 */
function prepareRiggedRiderScene(root, targetHeight = 1.72) {
  let hasSkinned = false;
  root.traverse((obj) => {
    if (obj.isSkinnedMesh) hasSkinned = true;
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false; // 防止骨骼动画变形后被包围盒误裁剪
      if (obj.geometry?.attributes?.color && obj.material) {
        obj.material.vertexColors = true;
      }
    }
  });
  if (hasSkinned) {
    // 绑骨模型已在 Blender 精确归一化至 1.72m 且 board_root=(0,0,0)，直接包裹防破坏绑定矩阵
    const wrapper = new THREE.Group();
    wrapper.add(root);
    return wrapper;
  }
  return normalizeGlbScene(root, targetHeight, 0.0);
}

/**
 * 预处理 18km 360° 外围真实群山环（严格按绝对坐标放于世界原点，勿缩放/归零，平滑法线 + 顶点色）
 */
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

/**
 * 读取 sim/models/slots.json 并行加载已启用的 Blender GLB 精模与骨骼姿态规范
 */
export async function loadOptionalModelSlots(basePath = './models') {
  let manifest = {};
  let rigSpec = null;
  try {
    const mRes = await fetch(`${basePath}/slots.json`, { cache: 'no-cache' });
    if (mRes?.ok) manifest = await mRes.json();
    const specFile = manifest.rigSpec || 'rig-spec.json';
    const rRes = await fetch(`${basePath}/${specFile}`, { cache: 'no-cache' }).catch(() => null);
    if (rRes?.ok) rigSpec = await rRes.json();
  } catch {
    manifest = {};
  }

  const resolveUrl = (file) => (typeof file === 'string' && file.trim() ? `${basePath}/${file.trim()}` : null);

  const [
    riderSnowboard,
    riderSki,
    pine1,
    pine2,
    liftTower,
    liftCabin,
    landmarkFox,
    landmarkSummitGate,
    landmarkChalet,
    landmarkLodge,
    distantMountains,
  ] = await Promise.all([
    tryLoadGlb(resolveUrl(manifest.riderSnowboard)),
    tryLoadGlb(resolveUrl(manifest.riderSki)),
    tryLoadGlb(resolveUrl(manifest.pine1)),
    tryLoadGlb(resolveUrl(manifest.pine2)),
    tryLoadGlb(resolveUrl(manifest.liftTower)),
    tryLoadGlb(resolveUrl(manifest.liftCabin)),
    tryLoadGlb(resolveUrl(manifest.landmarkFox)),
    tryLoadGlb(resolveUrl(manifest.landmarkSummitGate)),
    tryLoadGlb(resolveUrl(manifest.landmarkChalet)),
    tryLoadGlb(resolveUrl(manifest.landmarkLodge)),
    tryLoadGlb(resolveUrl(manifest.distantMountains)),
  ]);

  const loadedNames = [];
  if (riderSnowboard) loadedNames.push(manifest.riderSnowboard);
  if (riderSki) loadedNames.push(manifest.riderSki);
  if (pine1) loadedNames.push(manifest.pine1);
  if (pine2) loadedNames.push(manifest.pine2);
  if (liftTower) loadedNames.push(manifest.liftTower);
  if (liftCabin) loadedNames.push(manifest.liftCabin);
  if (landmarkFox) loadedNames.push(manifest.landmarkFox);
  if (landmarkSummitGate) loadedNames.push(manifest.landmarkSummitGate);
  if (landmarkChalet) loadedNames.push(manifest.landmarkChalet);
  if (landmarkLodge) loadedNames.push(manifest.landmarkLodge);
  if (distantMountains) loadedNames.push(manifest.distantMountains);

  return {
    loadedNames,
    rigSpec,
    riderSnowboard: riderSnowboard ? prepareRiggedRiderScene(riderSnowboard, 1.72) : null,
    riderSki: riderSki ? prepareRiggedRiderScene(riderSki, 1.72) : null,
    pine1Parts: pine1 ? extractInstancedParts(pine1, 16.5) : null,
    pine2Parts: pine2 ? extractInstancedParts(pine2, 18.5) : null,
    liftTowerParts: liftTower ? extractInstancedParts(liftTower, 16.0) : null,
    liftCabinParts: liftCabin ? extractInstancedParts(liftCabin, 3.2) : null,
    landmarkFox: landmarkFox ? normalizeGlbScene(landmarkFox, 3.6, 0) : null,
    landmarkSummitGate: landmarkSummitGate ? normalizeGlbScene(landmarkSummitGate, 4.2, 0) : null,
    landmarkChalet: landmarkChalet ? normalizeGlbScene(landmarkChalet, 6.8, 0) : null,
    landmarkLodge: landmarkLodge ? normalizeGlbScene(landmarkLodge, 9.5, 0) : null,
    distantMountains: distantMountains ? prepareDistantMountainsScene(distantMountains) : null,
  };
}
