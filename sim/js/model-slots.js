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
 * 读取 sim/models/slots.json 并行加载已启用的 Blender GLB 精模
 */
export async function loadOptionalModelSlots(basePath = './models') {
  let manifest = {};
  try {
    const res = await fetch(`${basePath}/slots.json`, { cache: 'no-cache' });
    if (res.ok) manifest = await res.json();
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

  return {
    loadedNames,
    riderSnowboard: riderSnowboard ? normalizeGlbScene(riderSnowboard, 1.72, 0.0) : null,
    riderSki: riderSki ? normalizeGlbScene(riderSki, 1.72, 0.0) : null,
    pine1Parts: pine1 ? extractInstancedParts(pine1, 11.2) : null,
    pine2Parts: pine2 ? extractInstancedParts(pine2, 11.2) : null,
    liftTowerParts: liftTower ? extractInstancedParts(liftTower, 16.0) : null,
    liftCabinParts: liftCabin ? extractInstancedParts(liftCabin, 3.2) : null,
    landmarkFox: landmarkFox ? normalizeGlbScene(landmarkFox, 3.6, 0) : null,
    landmarkSummitGate: landmarkSummitGate ? normalizeGlbScene(landmarkSummitGate, 4.2, 0) : null,
    landmarkChalet: landmarkChalet ? normalizeGlbScene(landmarkChalet, 6.8, 0) : null,
    landmarkLodge: landmarkLodge ? normalizeGlbScene(landmarkLodge, 9.5, 0) : null,
  };
}
