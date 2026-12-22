import { createMountainLight } from './mountain-light.js';
import { snowHeightSampler } from './snow-contact.js';
import * as THREE from '../vendor/three.module.min.js';
import { buildHighResTrailMeshes, buildSafetyNetting } from './trail-assets.js';
import { MAJOR_LIFT_EXITS, formatTrailInfo } from './trail-format.js';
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

export async function loadBeidahuWorld(baseUrl, onProgress = () => {}) {
  onProgress(10, '读取全山 2049 高精地形、6 条招牌道与 70 条全山拓扑...');
  const [manifest, trailsData, liftsData, treeBuf, hmImg, normImg, splatImg] = await Promise.all([
    fetch(`${baseUrl}/manifest.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trails.json`).then((r) => r.json()),
    fetch(`${baseUrl}/lifts.json`).then((r) => r.json()),
    fetch(`${baseUrl}/trees.bin`).then((r) => r.arrayBuffer()),
    loadImage(`${baseUrl}/heightmap.png`),
    loadImage(`${baseUrl}/normalmap.png`),
    loadImage(`${baseUrl}/splatmap.png`),
  ]);

  onProgress(42, '解码 2049×2049 RG16 真实高程场与烘焙山脊 AO...');
  const hmPixels = getImagePixels(hmImg);
  const normPixels = getImagePixels(normImg);
  const splatPixels = getImagePixels(splatImg);

  const hmSize = manifest.heightmapSize;
  const normSize = normImg.width;
  const splatSize = manifest.splatmapSize;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;
  const minElev = manifest.minElevM;
  const elevRange = manifest.maxElevM - minElev;

  const heights = new Float32Array(hmSize * hmSize);
  for (let i = 0; i < heights.length; i++) {
    const p = i * 4;
    const u16 = (hmPixels.data[p] << 8) | hmPixels.data[p + 1];
    heights[i] = minElev + (u16 / 65535) * elevRange;
  }

  function getHeight(x, z) {
    const u = ((x + halfWorld) / worldSize) * (hmSize - 1);
    const v = ((z + halfWorld) / worldSize) * (hmSize - 1);
    const ix = Math.max(0, Math.min(hmSize - 2, Math.floor(u)));
    const iz = Math.max(0, Math.min(hmSize - 2, Math.floor(v)));
    const fx = Math.max(0, Math.min(1, u - ix));
    const fz = Math.max(0, Math.min(1, v - iz));
    const i00 = iz * hmSize + ix;
    return (
      (heights[i00] + (heights[i00 + 1] - heights[i00]) * fx) * (1 - fz) +
      (heights[i00 + hmSize] + (heights[i00 + hmSize + 1] - heights[i00 + hmSize]) * fx) * fz
    );
  }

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

  const treeCount = treeBuf.byteLength / 8;
  const view = new DataView(treeBuf);
  const trees = new Float32Array(treeCount * 5);
  const CELL = 16;
  const treeGrid = new Map();
  for (let i = 0; i < treeCount; i++) {
    const off = i * 8;
    const tx = view.getInt16(off, true);
    const tz = view.getInt16(off + 2, true);
    const yq = view.getUint16(off + 4, true);
    const sc = view.getUint8(off + 6) / 100;
    const rot = (view.getUint8(off + 7) / 255) * Math.PI * 2;
    const ty = minElev + (yq / 65535) * elevRange;
    const ti = i * 5;
    trees[ti] = tx; trees[ti + 1] = ty; trees[ti + 2] = tz; trees[ti + 3] = sc; trees[ti + 4] = rot;

    const key = `${Math.floor(tx / CELL)},${Math.floor(tz / CELL)}`;
    let bucket = treeGrid.get(key);
    if (!bucket) { bucket = []; treeGrid.set(key, bucket); }
    bucket.push(i);
  }

  function queryNearbyTrees(x, z, radius = 4.5) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const hits = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = treeGrid.get(`${cx + dx},${cz + dz}`);
        if (!bucket) continue;
        for (const idx of bucket) {
          const ti = idx * 5;
          const d = Math.hypot(x - trees[ti], z - trees[ti + 2]);
          if (d < radius) {
            hits.push({ x: trees[ti], y: trees[ti + 1], z: trees[ti + 2], scale: trees[ti + 3], dist: d });
          }
        }
      }
    }
    return hits;
  }

  const featuredTrails = trailsData.trails.filter((t) => t.isFeatured);
  const world = {
    baseUrl,
    manifest,
    trails: trailsData.trails,
    featuredTrails,
    heroTrail: trailsData.trails.find((t) => t.id === trailsData.heroTrailId) || trailsData.trails[0],
    junctions: trailsData.d14Junctions,
    lifts: liftsData.lifts,
    trees,
    treeCount,
    heights,
    hmSize,
    normSize,
    normData: normPixels.data,
    splatSize,
    splatData: splatPixels.data,
    normImg,
    splatImg,
    getHeight,
    getNormal,
    getBakedAO,
    getSurfaceInfo,
    queryNearbyTrees,
    queryNearbyNets: () => [],
    netSegmentCount: 0,
  };
  buildFullMountainTopology(world);
  return world;
}

// V0.85 实拍东北暖灰褐混交冬林 + 71 条耀眼白雪道提亮曲线（通透自然不发脏发黑）
const ALPINE_WINTER_LIFT_GLSL = `
vec3 liftAlpineWinter(vec3 cLin) {
  vec3 g = pow(clamp(cLin, 0.0, 1.0), vec3(0.70));
  return mix(vec3(0.32, 0.29, 0.27), vec3(1.01, 1.01, 1.03), g);
}
`;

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
    loadTex(`mountain-normal-${resTag}.webp`, THREE.NoColorSpace, 8),
    loadTex(`mountain-lightmap-cycles-${resTag}.webp`, THREE.SRGBColorSpace, 4),
    loadTex(`mountain-albedo-detail-${resTag}.webp`, THREE.SRGBColorSpace, 8),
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
  const { manifest, normImg, getHeight, getNormal, heights, hmSize, normData, normSize, splatData, splatSize } = world;
  const worldSize = manifest.worldSizeM;
  const halfWorld = worldSize * 0.5;
  const initialSegs = terrainOpts.terrainSegs || 128;
  const initialCycles = terrainOpts.cyclesTextures || null;
  const maxAniso = terrainOpts.maxAniso || 8;

  onProgress(56, '构建 8×8 高密雪山网格与 Cycles 4K 离线光追材质...');
  const terrainGroup = new THREE.Group();

  const fallbackNormTex = new THREE.Texture(normImg);
  fallbackNormTex.needsUpdate = true;
  fallbackNormTex.flipY = true;
  fallbackNormTex.colorSpace = THREE.NoColorSpace;
  fallbackNormTex.anisotropy = 4;

  // 近景道外细雪微纹（按世界坐标平铺，解决近处地面清晰度）
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 128; snowCanvas.height = 128;
  const sctx = snowCanvas.getContext('2d');
  sctx.fillStyle = '#f2f7fd';
  sctx.fillRect(0, 0, 128, 128);
  let seed = 4242;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 1800; i++) {
    sctx.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.42)' : 'rgba(155,190,224,0.22)';
    sctx.fillRect(rnd() * 128, rnd() * 128, 2, 2);
  }
  const offPisteTex = new THREE.CanvasTexture(snowCanvas);
  offPisteTex.colorSpace = THREE.SRGBColorSpace;
  offPisteTex.wrapS = offPisteTex.wrapT = THREE.RepeatWrapping;

  const fallbackWhiteTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  fallbackWhiteTex.needsUpdate = true;
  const fallbackCyclesTex = new THREE.DataTexture(new Uint8Array([178, 178, 178, 255]), 1, 1);
  fallbackCyclesTex.colorSpace = THREE.SRGBColorSpace;
  fallbackCyclesTex.needsUpdate = true;

  const mountainLight = createMountainLight();
  const terrainUniforms = {
    uCyclesLightmap: { value: initialCycles?.lightmapTex || fallbackCyclesTex },
    uAlbedoDetail: { value: initialCycles?.albedoTex || fallbackWhiteTex },
    uDetailSnowMap: { value: offPisteTex },
    uUseCyclesTex: { value: initialCycles?.albedoTex ? 1.0 : 0.0 },
    uCyclesMix: { value: initialCycles?.lightmapTex ? 0.40 : 0.0 },
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.02,
    normalMap: initialCycles?.normalTex || fallbackNormTex,
    normalScale: new THREE.Vector2(initialCycles?.normalTex ? 1.25 : 1.5, initialCycles?.normalTex ? 1.25 : 1.5),
    flatShading: false,
  });

  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uCyclesLightmap = terrainUniforms.uCyclesLightmap;
    shader.uniforms.uAlbedoDetail = terrainUniforms.uAlbedoDetail;
    shader.uniforms.uDetailSnowMap = terrainUniforms.uDetailSnowMap;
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
        uniform sampler2D uDetailSnowMap;
        uniform float uUseCyclesTex;
        uniform float uCyclesMix;
        varying vec3 vTerrainWorldPos;
        varying vec2 vTerrainWorldUv;
        ${ALPINE_WINTER_LIFT_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 1. 近景道外压雪/粉雪细纹（世界坐标平铺），避免近距离糊斑
        vec3 nearDetail = texture2D(uDetailSnowMap, vTerrainWorldPos.xz * 0.085).rgb;
        vec3 nearSnowCol = diffuseColor.rgb * mix(vec3(1.0), nearDetail * 1.05, 0.55);

        if (uUseCyclesTex > 0.5) {
          // 2. 4K/2K 林海+71条雪道+32°裸岩底色，经统一晴冬曲线提亮为明快雾凇蓝白
          vec3 rawAlbedo = texture2D(uAlbedoDetail, vTerrainWorldUv).rgb;
          vec3 alpineAlbedo = liftAlpineWinter(rawAlbedo);

          // 近景（<160m）平滑淡出宏观测绘林色、保留清透道外雪面与 3D 树木护栏；中远景及沙盘鸟瞰全量展示 71 条雪道与雾凇林海
          float camDist = length(cameraPosition - vTerrainWorldPos);
          float distBlend = smoothstep(55.0, 210.0, camDist);
          // 靠核心区 4096m 外缘 550m 内始终切到 alpineAlbedo，确保与 18km 外围群山环色温 100% 无缝衔接
          float edgeDist = min(4096.0 - abs(vTerrainWorldPos.x), 4096.0 - abs(vTerrainWorldPos.z));
          float edgeForce = 1.0 - smoothstep(0.0, 560.0, edgeDist);
          float albWeight = clamp(max(distBlend, edgeForce), 0.16, 1.0);
          diffuseColor.rgb = mix(nearSnowCol, alpineAlbedo, albWeight);
        } else {
          diffuseColor.rgb = nearSnowCol;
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
    mountainLight.patch(shader,'vTerrainWorldPos','terrain');
  };
  terrainMat.customProgramCacheKey = () => 'beidahu-cycles-terrain-v07';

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

  function rebuildTerrainChunks(segs) {
    if (segs === currentTerrainSegs && terrainGroup.children.length > 0) return;
    while (terrainGroup.children.length > 0) {
      const child = terrainGroup.children[terrainGroup.children.length - 1];
      terrainGroup.remove(child);
      child.geometry?.dispose();
    }

    const vertsPerRow = segs + 1;
    const gridVertCount = vertsPerRow * vertsPerRow;
    const needSkirt = segs < 128; // 极致档 128×8=1024 与 18km 外围环山逐顶点咬合；中低档加 18m 外缘裙边防任何缝隙
    const invSegs = 1 / segs;

    // 预建共用网格索引（64 块结构相同）
    const baseIdxCount = segs * segs * 6;
    const baseIndices = new Uint32Array(baseIdxCount);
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
          const vUv = 0.5 - wz * invWorld; // +V 朝北，严格对齐 Cycles 4K 贴图与 OpenGL 切线法线
          const ngz = Math.max(0, Math.min(normMax, ((wz + halfWorld) * invWorld * normMax + 0.5) | 0));
          const sgz = Math.max(0, Math.min(splatMax, ((wz + halfWorld) * invWorld * splatMax + 0.5) | 0));
          const nRowOff = ngz * normSize;
          const sRowOff = sgz * splatSize;

          for (let ix = 0; ix <= segs; ix++) {
            const wx = x0 + ix * invSegs * chunkSpan;
            const wy = sampleHeightFast(wx, wz);

            const hL = sampleHeightFast(wx - 2.5, wz);
            const hR = sampleHeightFast(wx + 2.5, wz);
            const hU = sampleHeightFast(wx, wz - 2.5);
            const hD = sampleHeightFast(wx, wz + 2.5);
            let nx = hL - hR, ny = 5.0, nz = hU - hD;
            const invLen = 1 / Math.hypot(nx, ny, nz);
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
          finalIndices = new Uint32Array(baseIdxCount + skirtIdxCount);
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
        geo.setIndex(new THREE.BufferAttribute(finalIndices, 1));
        geo.computeBoundingSphere();

        const mesh = new THREE.Mesh(geo, terrainMat);
        mesh.receiveShadow = true;
        terrainGroup.add(mesh);
        totalTris += finalIndices.length / 3;
      }
    }

    currentTerrainSegs = segs;
    coreTerrainTriangles = Math.round(totalTris);
  }

  rebuildTerrainChunks(initialSegs);
  scene.add(terrainGroup);

  // 1b. 18km 360° 真实连绵外围群山环（世界原点绝对坐标挂载，共用晴冬提亮曲线 + 外缘天空柔和消融）
  let distantRingTriangles = 0;
  if (modelSlots?.distantMountains) {
    const ringRoot = modelSlots.distantMountains;
    ringRoot.position.set(0, 0, 0);
    ringRoot.rotation.set(0, 0, 0);
    ringRoot.scale.set(1, 1, 1);
    ringRoot.traverse((obj) => {
      if (obj.isMesh && obj.geometry) {
        if (obj.geometry.index) distantRingTriangles += obj.geometry.index.count / 3;
        else if (obj.geometry.attributes.position) distantRingTriangles += obj.geometry.attributes.position.count / 3;
        const mat = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.90,
          metalness: 0.02,
          flatShading: false,
        });
        mat.onBeforeCompile = (shader) => {
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec3 vRingWorldPos;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRingWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
          shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\nvarying vec3 vRingWorldPos;\n${ALPINE_WINTER_LIFT_GLSL}`)
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
              // 与核心区 4096m 暖灰褐东北混交冬林边界自然融合，远峰高海拔覆盖纯净冬雪
              float ringLum = dot(diffuseColor.rgb, vec3(0.30, 0.50, 0.20));
              vec3 warmForest = mix(vec3(0.44, 0.40, 0.37), vec3(0.90, 0.93, 0.97), smoothstep(0.14, 0.56, ringLum));
              float farSnowBoost = smoothstep(820.0, 1260.0, vRingWorldPos.y) * smoothstep(4200.0, 7400.0, length(vRingWorldPos.xz));
              diffuseColor.rgb = mix(warmForest, vec3(0.94, 0.96, 1.00), farSnowBoost * 0.42);`
            )
            .replace(
              '#include <fog_fragment>',
              `#include <fog_fragment>
              // 14.5km -> 18km 外缘平滑融入冬日淡蓝天际，杜绝圆盘硬边
              float radialFade = smoothstep(14200.0, 17900.0, length(vRingWorldPos.xz));
              gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, radialFade * 0.92);`
            );
          mountainLight.patch(shader,'vRingWorldPos','ring');
        };
        mat.customProgramCacheKey = () => 'beidahu-distant-ring-v08';
        obj.material = mat;
        obj.castShadow = false;
        obj.receiveShadow = false;
        obj.frustumCulled = false;
      }
    });
    scene.add(ringRoot);
  }

  let texLoadEpoch = 0;
  async function setTerrainQuality(segs, texRes = '4k') {
    rebuildTerrainChunks(segs);
    const resTag = texRes === '4k' ? '4k' : '2k';
    if (resTag === currentTerrainTexRes && cyclesCache.has(resTag)) return;
    const myEpoch = ++texLoadEpoch;
    let pack = cyclesCache.get(resTag);
    if (!pack && world.baseUrl) {
      pack = await loadCyclesTerrainTextures(world.baseUrl, resTag, maxAniso);
      cyclesCache.set(resTag, pack);
    }
    if (myEpoch !== texLoadEpoch || !pack) return;
    currentTerrainTexRes = resTag;
    if (pack.normalTex) {
      terrainMat.normalMap = pack.normalTex;
      terrainMat.normalScale.set(resTag === '4k' ? 1.25 : 1.12, resTag === '4k' ? 1.25 : 1.12);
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

  // 2. 全部 6 条核心招牌道高精度压雪道面
  onProgress(68, '铺设 6 条招牌道 2.5m 高精度压雪道面...');
  const piste = buildHighResTrailMeshes(scene, world, mountainLight);
  world.snowHeight = snowHeightSampler(world, piste.children[0].geometry, () => chunkSpan/currentTerrainSegs);

  // 3. 全线橙红防护拦网 B-Net + 岔口开口 + V 型分流网 + D9 黑道警示门
  onProgress(76, '架设全 6 条招牌道防护拦网与岔口分流网...');
  const netSystem = buildSafetyNetting(scene, world);
  world.queryNearbyNets = netSystem.queryNearbyNets;
  world.netSegments = netSystem.netSegments || [];
  world.netSegmentCount = netSystem.netSegmentCount;

  // 4. 全山吉林雾凇松林 + 核心雪道拦网外侧（8m–35m）近景加密林带（完全复用 sim/models/ GLB 槽位，0 额外 Draw Call）
  onProgress(82, '布置全山与核心道两侧近景雾凇松林...');
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  // 沿 D14 与核心精修道两侧拦网外 8m–35m 补充确定性近景林带（严格避开所有雪道面与岔口开口）
  const extraTrees = [];
  let tSeed = 20261221;
  const tRnd = () => ((tSeed = (tSeed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const junctions = world.junctions || [];

  for (const tr of world.featuredTrails) {
    if (tr.isPark || !tr.points || tr.points.length < 2) continue;
    const isHero = tr.id === 'd14-qingyun';
    const spacing = isHero ? 10.5 : 19.5;
    const rowsPerSide = isHero ? 3 : 1;
    let carry = 0;

    for (let i = 1; i < tr.points.length; i++) {
      const a = tr.points[i - 1], b = tr.points[i];
      const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (seg < 0.5) continue;
      const dx = (b[0] - a[0]) / seg, dz = (b[2] - a[2]) / seg;
      const rx = -dz, rz = dx;

      let d = spacing - carry;
      while (d <= seg) {
        const t = d / seg;
        const cx = a[0] + (b[0] - a[0]) * t;
        const cz = a[2] + (b[2] - a[2]) * t;

        for (const side of [-1, 1]) {
          for (let r = 0; r < rowsPerSide; r++) {
            const lat = tr.halfWidth + 7.2 + r * 8.2 + tRnd() * 5.8; // 护栏外 7.2m–30m 蓬松高大冷杉林廊（零遮挡雪道）
            const along = (tRnd() - 0.5) * spacing * 0.78;
            const tx = cx + rx * side * lat + dx * along;
            const tz = cz + rz * side * lat + dz * along;

            // 严禁落入任何雪道面（含邻道/引线）或岔口开口区
            const surf = world.getSurfaceInfo(tx, tz);
            if (surf.piste > 0.04) continue;
            let nearJunc = false;
            for (const j of junctions) {
              const jx = tx - j.x, jz = tz - j.z;
              if (jx * jx + jz * jz < 28 * 28) { nearJunc = true; break; }
            }
            if (nearJunc) continue;

            const ty = getHeight(tx, tz);
            // 适配新版 16.5m / 18.5m 蓬松雾凇冷杉真实比例（最终树高 ~15m–21.5m，长树影修长自然）
            const sc = (r === 0 ? 0.88 : 0.96) + tRnd() * 0.28;
            const rot = tRnd() * Math.PI * 2;
            extraTrees.push(tx, ty, tz, sc, rot);
          }
        }
        d += spacing;
      }
      carry = seg - (d - spacing);
    }
  }

  const totalTreeCount = world.treeCount + extraTrees.length / 5;
  const allTrees = new Float32Array(totalTreeCount * 5);
  allTrees.set(world.trees, 0);
  if (extraTrees.length > 0) allTrees.set(extraTrees, world.trees.length);

  // V0.85 东北真实 70% 落叶白桦/蒙古栎 + 30% 蓬松雾凇冷杉混交林配置（树干根部原地挂载，清晨阳光投出修长条状树影）
  const speciesDefs = [];
  if (modelSlots?.birch1Parts) speciesDefs.push({ parts: modelSlots.birch1Parts, weight: 3, isBroadleaf: true });
  if (modelSlots?.birch2Parts) speciesDefs.push({ parts: modelSlots.birch2Parts, weight: 2, isBroadleaf: true });
  if (modelSlots?.deciduous1Parts) speciesDefs.push({ parts: modelSlots.deciduous1Parts, weight: 2, isBroadleaf: true });
  if (modelSlots?.pine1Parts) speciesDefs.push({ parts: modelSlots.pine1Parts, weight: 2, isBroadleaf: false });
  if (modelSlots?.pine2Parts) speciesDefs.push({ parts: modelSlots.pine2Parts, weight: 1, isBroadleaf: false });

  if (speciesDefs.length > 0) {
    // 构造 10 槽加权表实现精确 70% 白桦/蒙古栎 + 30% 雾凇冷杉分布
    const weightedTable = [];
    speciesDefs.forEach((sp, spIdx) => {
      for (let w = 0; w < sp.weight; w++) weightedTable.push(spIdx);
    });

    const nearShadowIndices = [];
    const midGlbIndices = [];
    const farTreeIndices = [];

    const corridorPts = [];
    for (const tr of world.trails) {
      if ((!tr.isFeatured && !tr.isBranch) || !tr.points) continue;
      const stride = tr.isFeatured ? 3 : 5;
      for (let i = 0; i < tr.points.length; i += stride) corridorPts.push(tr.points[i]);
    }
    const SHADOW_R2 = 78 * 78;
    const MID_R2 = 220 * 220;
    const nearCandidates = [];
    const midCandidates = [];

    for (let i = 0; i < world.treeCount; i++) {
      const ti = i * 5;
      const tx = allTrees[ti], tz = allTrees[ti + 2];
      let minD2 = Infinity;
      for (let c = 0; c < corridorPts.length; c++) {
        const dx = tx - corridorPts[c][0], dz = tz - corridorPts[c][2];
        const d2 = dx * dx + dz * dz;
        if (d2 < minD2) minD2 = d2;
      }
      if (minD2 <= SHADOW_R2) nearCandidates.push({ idx: i, d2: minD2 });
      else if (minD2 <= MID_R2) midCandidates.push({ idx: i, d2: minD2 });
      else farTreeIndices.push(i);
    }

    for (let i = world.treeCount; i < totalTreeCount; i++) nearShadowIndices.push(i);
    nearCandidates.sort((a, b) => a.d2 - b.d2);
    const MAX_NEAR_SHADOW = 2600;
    for (let k = 0; k < nearCandidates.length; k++) {
      if (nearShadowIndices.length < MAX_NEAR_SHADOW) nearShadowIndices.push(nearCandidates[k].idx);
      else midCandidates.push(nearCandidates[k]);
    }

    midCandidates.sort((a, b) => a.d2 - b.d2);
    const MAX_MID_GLB = 1500;
    const SAFE_MID_R2 = 135 * 135;
    for (let k = 0; k < midCandidates.length; k++) {
      if (k < MAX_MID_GLB || midCandidates[k].d2 <= SAFE_MID_R2) midGlbIndices.push(midCandidates[k].idx);
      else farTreeIndices.push(midCandidates[k].idx);
    }

    const spawnGlbTreeBatch = (idxList, castShadowFlag) => {
      if (!idxList.length) return;
      const buckets = speciesDefs.map(() => []);
      for (let i = 0; i < idxList.length; i++) {
        const treeIdx = idxList[i];
        // 确定性哈希均匀混种，避免同类扎堆成条带
        const slot = weightedTable[((treeIdx * 2654435761) >>> 0) % weightedTable.length];
        buckets[slot].push(treeIdx);
      }
      speciesDefs.forEach((sp, bIdx) => {
        const indices = buckets[bIdx];
        if (!indices.length) return;
        for (const part of sp.parts) {
          if (part.geometry?.attributes?.color && part.material) {
            part.material.vertexColors = true;
            part.material.color?.setHex(0xffffff);
            if (typeof part.material.roughness === 'number') part.material.roughness = Math.max(0.75, part.material.roughness);
          }
          const inst = new THREE.InstancedMesh(part.geometry, part.material, indices.length);
          inst.castShadow = castShadowFlag;
          inst.receiveShadow = true;
          inst.frustumCulled = false;
          indices.forEach((treeIdx, k) => {
            const ti = treeIdx * 5;
            const rawSc = allTrees[ti + 3];
            const baseSc = treeIdx < world.treeCount ? rawSc * 0.76 : rawSc;
            const sc = sp.isBroadleaf ? baseSc * 1.04 : baseSc * 0.94;
            dummy.position.set(allTrees[ti], allTrees[ti + 1] - 0.18, allTrees[ti + 2]);
            dummy.rotation.set(0, allTrees[ti + 4], 0);
            dummy.scale.set(sc, sc * (0.94 + (treeIdx % 5) * 0.04), sc);
            dummy.updateMatrix();
            inst.setMatrixAt(k, dummy.matrix);
            const tint = treeIdx % 4;
            colorTmp.setHex(
              sp.isBroadleaf
                ? (tint === 0 ? 0xffffff : tint === 1 ? 0xfbf8f4 : tint === 2 ? 0xf6f3ee : 0xfffdfa)
                : (tint === 0 ? 0xffffff : tint === 1 ? 0xf7fbff : tint === 2 ? 0xf4f8ff : 0xfcfdff)
            );
            inst.setColorAt(k, colorTmp);
          });
          inst.instanceMatrix.needsUpdate = true;
          if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          scene.add(inst);
        }
      });
    };

    spawnGlbTreeBatch(nearShadowIndices, true);
    spawnGlbTreeBatch(midGlbIndices, false);

    // 远山背景树群：匹配 V0.85 暖灰褐东北混交冬林 + 薄雪霜色调，远近无缝衔接
    if (farTreeIndices.length > 0) {
      const mergeFarCones = (specs) => {
        const pos = [], norm = [], idx = [];
        let base = 0;
        for (const [r, h, y, rotY] of specs) {
          const g = new THREE.ConeGeometry(r, h, 5);
          g.rotateY(rotY);
          g.translate(0, y, 0);
          const p = g.attributes.position.array;
          const n = g.attributes.normal.array;
          for (let k = 0; k < p.length; k++) { pos.push(p[k]); norm.push(n[k]); }
          if (g.index) for (let k = 0; k < g.index.count; k++) idx.push(g.index.array[k] + base);
          base += g.attributes.position.count;
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
        out.setIndex(idx);
        return out;
      };
      const farPineGeo = mergeFarCones([
        [2.45, 3.0, 3.3, 0.0],
        [1.95, 2.7, 5.7, 0.52],
        [1.35, 2.3, 7.8, 1.04],
      ]);
      const farSnowGeo = mergeFarCones([
        [2.52, 2.4, 3.9, 0.0],
        [2.02, 2.3, 6.2, 0.52],
        [1.42, 2.5, 8.4, 1.04],
      ]);
      const farPineInst = new THREE.InstancedMesh(farPineGeo, new THREE.MeshLambertMaterial({ color: 0x7b6f66 }), farTreeIndices.length);
      const farSnowInst = new THREE.InstancedMesh(farSnowGeo, new THREE.MeshLambertMaterial({ color: 0xedeae6 }), farTreeIndices.length);
      farTreeIndices.forEach((treeIdx, k) => {
        const ti = treeIdx * 5;
        const sc = allTrees[ti + 3];
        dummy.position.set(allTrees[ti], allTrees[ti + 1] - 0.3, allTrees[ti + 2]);
        dummy.rotation.set(0, allTrees[ti + 4], 0);
        dummy.scale.set(sc, sc * (0.9 + (treeIdx % 5) * 0.05), sc);
        dummy.updateMatrix();
        farPineInst.setMatrixAt(k, dummy.matrix);
        farSnowInst.setMatrixAt(k, dummy.matrix);
      });
      farPineInst.instanceMatrix.needsUpdate = true;
      farSnowInst.instanceMatrix.needsUpdate = true;
      farPineInst.frustumCulled = false;
      farSnowInst.frustumCulled = false;
      scene.add(farPineInst, farSnowInst);
    }
  } else {
    // V0.4 升级版程序化 4 层层叠锯齿雪檐雾凇松树（相比 V0.3 简单双圆锥更具松枝轮廓与逼真树影！）
    const trunkGeo = new THREE.CylinderGeometry(0.24, 0.44, 3.6, 5);
    trunkGeo.translate(0, 1.8, 0);

    // 合并 4 层错落旋转的深绿针叶下层 + 4 层覆厚雪雾凇上层（保持仅 3 个 Draw Call！）
    const mergeCones = (specs) => {
      const pos = [], norm = [], idx = [];
      let base = 0;
      for (const [r, h, y, rotY, radSeg] of specs) {
        const g = new THREE.ConeGeometry(r, h, radSeg);
        g.rotateY(rotY);
        g.translate(0, y, 0);
        const p = g.attributes.position.array;
        const n = g.attributes.normal.array;
        for (let k = 0; k < p.length; k++) { pos.push(p[k]); norm.push(n[k]); }
        if (g.index) {
          for (let k = 0; k < g.index.count; k++) idx.push(g.index.array[k] + base);
        }
        base += g.attributes.position.count;
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      out.setIndex(idx);
      return out;
    };

    const pineGeo = mergeCones([
      [3.1, 3.6, 4.0, 0.0, 7],
      [2.6, 3.3, 6.2, 0.45, 7],
      [2.05, 3.0, 8.2, 0.9, 7],
      [1.35, 2.6, 10.0, 0.2, 6],
    ]);
    const rimeGeo = mergeCones([
      [2.95, 2.3, 4.7, 0.0, 7],
      [2.48, 2.2, 6.85, 0.45, 7],
      [1.92, 2.0, 8.8, 0.9, 7],
      [1.22, 2.2, 10.45, 0.2, 6],
    ]);

    const trunkInst = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x4e3929, roughness: 0.95 }), totalTreeCount);
    const pineInst = new THREE.InstancedMesh(pineGeo, new THREE.MeshStandardMaterial({ color: 0x264d4b, roughness: 0.88 }), totalTreeCount);
    const rimeInst = new THREE.InstancedMesh(rimeGeo, new THREE.MeshStandardMaterial({ color: 0xf4faff, roughness: 0.62 }), totalTreeCount);
    trunkInst.castShadow = true;
    pineInst.castShadow = true;
    rimeInst.castShadow = true;
    pineInst.receiveShadow = true;
    rimeInst.receiveShadow = true;

    for (let i = 0; i < totalTreeCount; i++) {
      const ti = i * 5;
      const tx = allTrees[ti], ty = allTrees[ti + 1], tz = allTrees[ti + 2];
      const sc = allTrees[ti + 3], rot = allTrees[ti + 4];
      dummy.position.set(tx, ty - 0.35, tz);
      dummy.rotation.set(0, rot, 0);
      dummy.scale.set(sc, sc * (0.9 + (i % 5) * 0.05), sc);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      pineInst.setMatrixAt(i, dummy.matrix);
      rimeInst.setMatrixAt(i, dummy.matrix);

      const altBoost = Math.max(0, Math.min(1, (ty - 650) / 550));
      colorTmp.setHSL(0.49 + (i % 7) * 0.007, 0.30 - altBoost * 0.14, 0.24 + altBoost * 0.20);
      pineInst.setColorAt(i, colorTmp);
      colorTmp.setHSL(0.57, 0.20, 0.92 + altBoost * 0.07);
      rimeInst.setColorAt(i, colorTmp);
    }
    trunkInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceMatrix.needsUpdate = true;
    rimeInst.instanceMatrix.needsUpdate = true;
    pineInst.instanceColor.needsUpdate = true;
    rimeInst.instanceColor.needsUpdate = true;
    trunkInst.frustumCulled = false;
    pineInst.frustumCulled = false;
    rimeInst.frustumCulled = false;
    scene.add(trunkInst, pineInst, rimeInst);
  }

  // 5. 19 条真实索道缆车 + 动态吊箱（塔架与吊箱全部 InstancedMesh，极大压缩 Draw Calls）
  onProgress(88, '架设全山 19 条索道塔架与动态吊厢...');
  const liftGroup = new THREE.Group();
  const pylonGeo = new THREE.CylinderGeometry(0.45, 0.75, 16, 6);
  const crossGeo = new THREE.BoxGeometry(6.4, 0.65, 0.8);
  const pylonMat = new THREE.MeshLambertMaterial({ color: 0x64748b });
  // V0.8 距离渐隐冷灰钢缆材质（≤220m 清晰呈现，220m→540m 平滑消融，彻底消灭远山黑色铁轨线！）
  const cableMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(0x4b5f75) },
      uFogColor: { value: new THREE.Color(0xd0e6fa) },
    },
    vertexShader: `
      varying float vCamDist;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vCamDist = length(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uFogColor;
      varying float vCamDist;
      void main() {
        float fade = 1.0 - smoothstep(210.0, 540.0, vCamDist);
        if (fade <= 0.015) discard;
        vec3 col = mix(uColor, uFogColor, smoothstep(140.0, 480.0, vCamDist) * 0.72);
        gl_FragColor = vec4(col, fade * 0.78);
      }
    `,
  });

  const animatedCabins = [];
  const majorLiftRegex = /^(G|大G|K|H|J|M|E|D|C|A索|B)$/;
  const pylonTransforms = [];

  for (const lift of world.lifts) {
    if (lift.points.length < 2) continue;
    const a = lift.points[0], b = lift.points[lift.points.length - 1];
    const totalLen = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (totalLen < 120) continue;

    const cablePtsL = [];
    const cablePtsR = [];
    const pylonCount = Math.max(3, Math.min(14, Math.floor(totalLen / 180)));
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
    const perpX = Math.cos(yaw), perpZ = -Math.sin(yaw);
    const sheaveOff = 3.55; // 与 lift-tower.glb 宽 8.25m 顶部双侧滑轮组精准对齐
    for (let k = 0; k <= pylonCount; k++) {
      const t = k / pylonCount;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[2] + (b[2] - a[2]) * t;
      const py = getHeight(px, pz);
      cablePtsL.push(new THREE.Vector3(px - perpX * sheaveOff, py + 15.65, pz - perpZ * sheaveOff));
      cablePtsR.push(new THREE.Vector3(px + perpX * sheaveOff, py + 15.65, pz + perpZ * sheaveOff));
      pylonTransforms.push({ x: px, y: py, z: pz, yaw });
    }
    liftGroup.add(
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(cablePtsL), cableMat),
      new THREE.Line(new THREE.BufferGeometry().setFromPoints(cablePtsR), cableMat)
    );

    if (majorLiftRegex.test(lift.name)) {
      const cabinCount = Math.min(8, Math.max(3, Math.floor(totalLen / 280)));
      const isRed = lift.name.includes('G') || lift.name === 'M' || lift.name === 'D';
      for (let c = 0; c < cabinCount; c++) {
        const upSide = c % 2 === 0;
        animatedCabins.push({
          pts: upSide ? cablePtsL : cablePtsR,
          t: c / cabinCount,
          speed: (upSide ? 1 : -1) * (0.009 + (c % 2) * 0.0005),
          isRed,
        });
      }
    }
  }

  if (pylonTransforms.length > 0) {
    if (modelSlots?.liftTowerParts) {
      for (const part of modelSlots.liftTowerParts) {
        if (part.geometry?.attributes?.color && part.material) {
          part.material.vertexColors = true;
          part.material.color?.setHex(0xffffff);
        }
        // 远景（>700m）索道塔架柔和融入大气雾，避免远山出现暗黑斑点
        if (part.material && !part.material.userData?._v08HazePatched) {
          part.material.userData = { ...(part.material.userData || {}), _v08HazePatched: true };
          part.material.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader
              .replace('#include <common>', '#include <common>\nvarying float vTowerCamDist;')
              .replace(
                '#include <worldpos_vertex>',
                `#include <worldpos_vertex>
                vec4 twPos = vec4(transformed, 1.0);
                #ifdef USE_INSTANCING
                  twPos = instanceMatrix * twPos;
                #endif
                twPos = modelMatrix * twPos;
                vTowerCamDist = length(cameraPosition - twPos.xyz);`
              );
            shader.fragmentShader = shader.fragmentShader
              .replace('#include <common>', '#include <common>\nvarying float vTowerCamDist;')
              .replace(
                '#include <fog_fragment>',
                `#include <fog_fragment>
                float towerHaze = smoothstep(650.0, 1650.0, vTowerCamDist);
                gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.76, 0.85, 0.94), towerHaze * 0.78);`
              );
          };
          part.material.customProgramCacheKey = () => 'beidahu-tower-haze-v08';
        }
        const inst = new THREE.InstancedMesh(part.geometry, part.material, pylonTransforms.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        pylonTransforms.forEach((pt, idx) => {
          dummy.position.set(pt.x, pt.y - 0.15, pt.z);
          dummy.rotation.set(0, pt.yaw, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        liftGroup.add(inst);
      }
    } else {
      const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, pylonTransforms.length);
      const crossInst = new THREE.InstancedMesh(crossGeo, pylonMat, pylonTransforms.length);
      const basePadInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(0.95, 1.05, 2.2, 8),
        new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.65 }),
        pylonTransforms.length
      );
      pylonInst.castShadow = true;
      crossInst.castShadow = true;
      basePadInst.castShadow = true;
      pylonTransforms.forEach((pt, idx) => {
        dummy.position.set(pt.x, pt.y + 7.5, pt.z);
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
        pylonInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(pt.x, pt.y + 1.1, pt.z);
        dummy.updateMatrix();
        basePadInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(pt.x, pt.y + 15.3, pt.z);
        dummy.rotation.set(0, pt.yaw, 0); dummy.updateMatrix();
        crossInst.setMatrixAt(idx, dummy.matrix);
      });
      pylonInst.instanceMatrix.needsUpdate = true;
      crossInst.instanceMatrix.needsUpdate = true;
      basePadInst.instanceMatrix.needsUpdate = true;
      liftGroup.add(pylonInst, crossInst, basePadInst);
    }
  }

  // 所有动态吊厢合并为 InstancedMesh（完整支持多子网格 Blender lift-cabin.glb 热替换 + 顺索道朝向！）
  const cabinInstList = [];
  const cabinIsGlb = Boolean(modelSlots?.liftCabinParts?.length);
  if (cabinIsGlb) {
    for (const part of modelSlots.liftCabinParts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, Math.max(1, animatedCabins.length));
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      liftGroup.add(inst);
      cabinInstList.push(inst);
    }
  } else {
    const cabinInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.5, 2.3, 3.0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.2 }),
      Math.max(1, animatedCabins.length)
    );
    cabinInst.castShadow = true;
    animatedCabins.forEach((cab, idx) => {
      colorTmp.setHex(cab.isRed ? 0xe11d48 : 0x0284c7);
      cabinInst.setColorAt(idx, colorTmp);
    });
    if (cabinInst.instanceColor) cabinInst.instanceColor.needsUpdate = true;
    cabinInst.frustumCulled = false;
    liftGroup.add(cabinInst);
    cabinInstList.push(cabinInst);
  }
  scene.add(liftGroup);

  // 6. 北大湖两大山顶实景打卡广场（大顶子山 1200M 顶门 + 南楼山 1404.8M 主峰）+ 山脚地标与终点拱门
  onProgress(93, '搭建北大湖山顶打卡标志物（海拔牌、顶门咖啡、雪狐、测风旗）...');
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

  // (1) 大顶子山 1200M 顶门小木屋（Blender landmark-chalet.glb 1:1 高度 6.8m，自带露台/长椅/插板架，仅补门檐招牌）
  const chaletX = d14Start[0] + srx * 25.5 + sdx * 16.5;
  const chaletZ = d14Start[2] + srz * 25.5 + sdz * 16.5;
  const chalet = modelSlots?.landmarkChalet
    ? createSummitChaletWithGlb(modelSlots.landmarkChalet.clone())
    : createSummitChalet();
  chalet.position.set(chaletX, getHeight(chaletX, chaletZ) - 0.12, chaletZ);
  chalet.rotation.y = Math.atan2(-srx, -srz) - 0.14; // 正面朝向顶门发车广场
  landmarkGroup.add(chalet);

  // (1b) 北大湖顶门网红白狐狸雕塑（Blender landmark-fox.glb，稳落小木屋前广场 C 位面向滑手）
  const foxX = d14Start[0] + srx * 13.5 + sdx * 6.0;
  const foxZ = d14Start[2] + srz * 13.5 + sdz * 6.0;
  const foxObj = modelSlots?.landmarkFox ? modelSlots.landmarkFox.clone() : createFallbackSnowFox();
  foxObj.position.set(foxX, getHeight(foxX, foxZ) - 0.06, foxZ);
  foxObj.rotation.y = Math.atan2(-srx, -srz) - 0.45;
  landmarkGroup.add(foxObj);

  // (1c) 大顶子山 1200M 高清海拔打卡立牌（与白狐狸和 J0 方向牌自然错位、互不遮挡）
  const sign1200X = d14Start[0] + srx * 16.5 + sdx * 15.5;
  const sign1200Z = d14Start[2] + srz * 16.5 + sdz * 15.5;
  const sign1200 = createAltitudeSignboard({
    eyebrow: 'BEIDAHU SKI RESORT · 北大湖滑雪度假区',
    title: '大顶子山 1200M',
    sub: '顶门小木屋 · G / K / M 索上站 · 青云大道起点',
    accent: '#38bdf8',
  });
  sign1200.position.set(sign1200X, getHeight(sign1200X, sign1200Z) - 0.15, sign1200Z);
  sign1200.rotation.y = d14Yaw + Math.PI - 0.32;
  landmarkGroup.add(sign1200);

  // (1d) 大顶子山山顶打卡相框门楼（Blender landmark-summit-gate.glb，正面面向发车广场）
  const gate1200X = d14Start[0] - srx * 13.5 + sdx * 13.5;
  const gate1200Z = d14Start[2] - srz * 13.5 + sdz * 13.5;
  const gate1200 = modelSlots?.landmarkSummitGate ? modelSlots.landmarkSummitGate.clone() : createFallbackSummitGate('1200M · 顶门打卡');
  gate1200.position.set(gate1200X, getHeight(gate1200X, gate1200Z) - 0.08, gate1200Z);
  gate1200.rotation.y = d14Yaw + Math.PI + 0.34;
  landmarkGroup.add(gate1200);

  // (1e) 顶门测风袋（橙白条纹）+ 彩色三角测风旗阵（轻盈随风摆动）
  const sockX = d14Start[0] - srx * 15.5 + sdx * 25;
  const sockZ = d14Start[2] - srz * 15.5 + sdz * 25;
  const windsock1200 = createWindsockMast(d14Yaw + 0.6);
  windsock1200.group.position.set(sockX, getHeight(sockX, sockZ) - 0.1, sockZ);
  landmarkGroup.add(windsock1200.group);
  animatedFlags.push(windsock1200);

  const flagLine1200 = createSummitPennantLine(
    [sign1200X - srx * 2.5, getHeight(sign1200X, sign1200Z) + 4.4, sign1200Z - srz * 2.5],
    [foxX + srx * 3.5, getHeight(foxX, foxZ) + 4.6, foxZ + srz * 3.5]
  );
  landmarkGroup.add(flagLine1200.group);
  animatedFlags.push(flagLine1200);

  // (1f) V0.85 北大湖实景设施：7 大主力索道上站大棚（lift-station.glb，4.8m 净宽出口直对雪道）、一步青云打卡石碑、红色压雪车、红底雪道参数牌、道边造雪炮阵！
  world.liftExits = [];
  for (const exitDef of MAJOR_LIFT_EXITS) {
    const tr = world.trails.find((t) => t.id === exitDef.primaryTrailId) || world.heroTrail;
    const p0 = tr.points[0];
    const p1 = tr.points[Math.min(3, tr.points.length - 1)];
    let edx = p1[0] - p0[0], edz = p1[2] - p0[2];
    const elen = Math.hypot(edx, edz) || 1;
    edx /= elen; edz /= elen;
    const erx = -edz, erz = edx;
    const exitYaw = Math.atan2(edx, edz);

    let stX = p0[0] - edx * (exitDef.stationOffsetBackM || 12.0) + erx * (exitDef.stationOffsetSideM || 0);
    let stZ = p0[2] - edz * (exitDef.stationOffsetBackM || 12.0) + erz * (exitDef.stationOffsetSideM || 0);
    // 防挡道自检：除最高峰 G索/B索外，检查是否侵入其他雪道中心线，若侵入则顺外侧推离雪道
    if (exitDef.id !== 'lift-exit-G' && exitDef.id !== 'lift-exit-B') {
      for (const other of world.featuredTrails) {
        if (other.id === tr.id || !other.points) continue;
        let minD = Infinity;
        for (let k = 0; k < other.points.length; k += 2) {
          const d = Math.hypot(stX - other.points[k][0], stZ - other.points[k][2]);
          if (d < minD) minD = d;
        }
        if (minD < (other.halfWidth || 14) + 8) {
          const sideSign = (exitDef.stationOffsetSideM || -1) < 0 ? -1 : 1;
          stX += erx * sideSign * 14;
          stZ += erz * sideSign * 14;
        }
      }
    }
    const stY = getHeight(stX, stZ);

    if (modelSlots?.liftStation) {
      const stObj = modelSlots.liftStation.clone();
      // 按 README 约定下沉 0.274m 使站房平台与地面齐平，+Z 朝向出站方向
      stObj.position.set(stX, stY - 0.274, stZ);
      stObj.rotation.y = exitYaw;
      landmarkGroup.add(stObj);
    }

    // 玩家出站起点位于站房局部 (0, 0.274, 6.8) 前的 4.8m 净宽平台正中，避开左右闸机
    const spawnX = stX + edx * 6.8;
    const spawnZ = stZ + edz * 6.8;
    world.liftExits.push({
      ...exitDef,
      stationX: stX,
      stationY: stY,
      stationZ: stZ,
      spawnX,
      spawnZ,
      exitYaw,
    });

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
    landmarkGroup.add(specBoard);
  }

  // G索大顶子山顶门站房专属：在进站一侧悬停 1 台鲜红 8 人大吊厢（lift-cabin.glb）呈现真实进出站氛围
  const gExit = world.liftExits.find((e) => e.id === 'lift-exit-G');
  if (gExit && modelSlots?.liftCabin) {
    const cabDock = modelSlots.liftCabin.clone();
    const cx = gExit.stationX + srx * 1.9 + sdx * 0.2;
    const cz = gExit.stationZ + srz * 1.9 + sdz * 0.2;
    cabDock.position.set(cx, gExit.stationY + 0.95, cz);
    cabDock.rotation.y = gExit.exitYaw;
    landmarkGroup.add(cabDock);
  }

  // 「一步青云」打卡石碑（紧邻 G索 站房右侧出口，正面铭牌 +Z 清晰朝向出站广场）
  const qyBaseX = gExit ? gExit.stationX : d14Start[0];
  const qyBaseZ = gExit ? gExit.stationZ : d14Start[2];
  const qyX = qyBaseX + srx * 9.2 + sdx * 6.0;
  const qyZ = qyBaseZ + srz * 9.2 + sdz * 6.0;
  const qyStone = createQingyunStoneLandmark(modelSlots?.landmarkQingyunStone);
  qyStone.position.set(qyX, getHeight(qyX, qyZ) - 0.08, qyZ);
  qyStone.rotation.y = d14Yaw - 0.32;
  landmarkGroup.add(qyStone);

  // 鲜红色履带压雪车（prop-groomer.glb）：停在 G索 站房左翼外侧广场 1 台（与红底雪道牌完全错开零遮挡）+ 奥体雪具大厅广场 1 台
  if (modelSlots?.propGroomer) {
    const grTop = modelSlots.propGroomer.clone();
    const grX = qyBaseX - srx * 14.5 + sdx * 2.2;
    const grZ = qyBaseZ - srz * 14.5 + sdz * 2.2;
    grTop.position.set(grX, getHeight(grX, grZ) - 0.06, grZ);
    grTop.rotation.y = d14Yaw + 0.58;
    landmarkGroup.add(grTop);

    const olPos = lmMap['olympic-lodge'];
    if (olPos) {
      const grBot = modelSlots.propGroomer.clone();
      const bx = olPos.x + 14, bz = olPos.z - 12;
      grBot.position.set(bx, getHeight(bx, bz) - 0.06, bz);
      grBot.rotation.y = 0.65;
      landmarkGroup.add(grBot);
    }
  }

  // 工业造雪炮阵（prop-snowgun.glb）：沿核心精修雪道一侧每隔 ~140m 矗立 1 台（InstancedMesh 仅 1 Draw Call！）
  if (modelSlots?.propSnowgunParts) {
    const gunTransforms = [];
    for (const tr of world.featuredTrails) {
      if (tr.isPark || !tr.points || tr.points.length < 3) continue;
      let accG = 55;
      for (let i = 1; i < tr.points.length - 1; i++) {
        const a = tr.points[i - 1], b = tr.points[i];
        const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
        accG += seg;
        if (accG >= 140) {
          accG = 0;
          let dx = b[0] - a[0], dz = b[2] - a[2];
          const dl = Math.hypot(dx, dz) || 1;
          dx /= dl; dz /= dl;
          const rx = -dz, rz = dx;
          const side = (gunTransforms.length % 2 === 0) ? 1 : -1;
          const gx = b[0] + rx * side * (tr.halfWidth + 2.8);
          const gz = b[2] + rz * side * (tr.halfWidth + 2.8);
          if (world.getSurfaceInfo(gx, gz).piste > 0.12) continue;
          const gy = getHeight(gx, gz);
          const aimYaw = Math.atan2(-rx * side + dx * 0.35, -rz * side + dz * 0.35);
          gunTransforms.push({ x: gx, y: gy, z: gz, yaw: aimYaw });
        }
      }
    }
    if (gunTransforms.length > 0) {
      for (const part of modelSlots.propSnowgunParts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, gunTransforms.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        gunTransforms.forEach((gt, idx) => {
          dummy.position.set(gt.x, gt.y - 0.08, gt.z);
          dummy.rotation.set(0, gt.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        landmarkGroup.add(inst);
      }
    }
  }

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
    landmarkGroup.add(gate1404);

    const sock1404 = createWindsockMast(0.8);
    const sX = nlX + bRightX * 7.8 - bFwdX * 2.5;
    const sZ = nlZ + bRightZ * 7.8 - bFwdZ * 2.5;
    sock1404.group.position.set(sX, getHeight(sX, sZ) - 0.1, sZ);
    landmarkGroup.add(sock1404.group);
    animatedFlags.push(sock1404);

    world.nanlouPlaza = { x: nlX, y: nlY, z: nlZ, yaw: nlFwdYaw - 0.38 };
  }

  // (3) 奥体中心滑雪综合服务中心（Blender landmark-lodge.glb 1:1 高度 9.5m，正面朝向奥体山脚广场）
  const olympicPos = lmMap['olympic-lodge'];
  if (olympicPos) {
    const lodge = modelSlots?.landmarkLodge ? modelSlots.landmarkLodge.clone() : createOlympicSkiLodge();
    lodge.position.set(olympicPos.x + 36, getHeight(olympicPos.x + 36, olympicPos.z - 28) - 0.15, olympicPos.z - 28);
    lodge.rotation.y = -0.35;
    landmarkGroup.add(lodge);
  }

  // (4) 北美时光度假小镇建筑群（Base-2 H/K索核心区）
  const beimeiPos = lmMap['beimei-village'];
  if (beimeiPos) {
    const village = createBeimeiVillage(getHeight, beimeiPos.x, beimeiPos.z);
    landmarkGroup.add(village);
  }

  // D14 & 星光共同汇入的奥体中心终点拱门
  const endPt = world.heroTrail.points[world.heroTrail.points.length - 1];
  const endPrev = world.heroTrail.points[world.heroTrail.points.length - 2];
  const finishArch = createFinishArch('奥体中心 · G索下站 终点');
  finishArch.position.set(endPt[0], getHeight(endPt[0], endPt[2]), endPt[2]);
  finishArch.rotation.y = Math.atan2(endPt[0] - endPrev[0], endPt[2] - endPrev[2]);
  landmarkGroup.add(finishArch);

  scene.add(landmarkGroup);

  // 7. 全部 3D 方向路牌（S-D9 已用黑黄高危警示门架替代普通路牌，避免重叠）
  const signpostGroup = new THREE.Group();
  const beacons = [];
  for (const junc of world.junctions) {
    if (junc.isWarningGate) continue;
    const signObj = create3DJunctionSignpost(junc, getHeight);
    signpostGroup.add(signObj.group);
    if (signObj.beacon) beacons.push(signObj.beacon);
  }
  scene.add(signpostGroup);

  return {
    mountainLight,
    setTerrainQuality,
    getTerrainStats: () => ({
      segsPerChunk: currentTerrainSegs,
      texRes: currentTerrainTexRes,
      coreTerrainTriangles,
      distantRingTriangles: Math.round(distantRingTriangles),
      totalMountainTriangles: coreTerrainTriangles + Math.round(distantRingTriangles),
      cyclesActive: terrainUniforms.uUseCyclesTex.value > 0.5 && terrainUniforms.uCyclesMix.value > 0.01,
    }),
    updateAnimated(dt, timeSec, guideEnabled) {
      const safeDt = Math.max(0, dt);
      // 鲜红 8 人大吊厢抱索器中心 (0, 2.90, 0)，精准挂接钢缆
      const cabinYOff = cabinIsGlb ? 2.90 : 2.3;
      for (let idx = 0; idx < animatedCabins.length; idx++) {
        const item = animatedCabins[idx];
        item.t = ((item.t + item.speed * safeDt) % 1 + 1) % 1;
        const pts = item.pts;
        const scaled = item.t * (pts.length - 1);
        const i0 = Math.max(0, Math.min(pts.length - 1, Math.floor(scaled)));
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const f = scaled - i0;
        const p0 = pts[i0], p1 = pts[i1];
        const yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        dummy.position.set(
          p0.x + (p1.x - p0.x) * f,
          p0.y + (p1.y - p0.y) * f - cabinYOff,
          p0.z + (p1.z - p0.z) * f
        );
        dummy.rotation.set(0, yaw, Math.sin(timeSec * 1.4 + idx) * 0.03);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        for (const inst of cabinInstList) inst.setMatrixAt(idx, dummy.matrix);
      }
      if (animatedCabins.length > 0) {
        for (const inst of cabinInstList) inst.instanceMatrix.needsUpdate = true;
      }

      for (const fl of animatedFlags) fl.update(timeSec);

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

function createWindsockMast(baseYaw = 0) {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.5 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8), poleMat);
  mast.position.y = 3.1;
  mast.castShadow = true;
  group.add(mast);

  // 橙白相间条纹测风袋（4 节随风轻微摇曳）
  const pivot = new THREE.Group();
  pivot.position.set(0, 5.95, 0);
  pivot.rotation.y = baseYaw;
  const segColors = [0xff5500, 0xf8fafc, 0xff5500, 0xf8fafc];
  const segs = [];
  for (let i = 0; i < 4; i++) {
    const r0 = 0.34 - i * 0.055;
    const r1 = 0.285 - i * 0.055;
    const geo = new THREE.CylinderGeometry(r1, r0, 0.62, 10, 1, true);
    geo.rotateZ(-Math.PI / 2);
    geo.translate(0.31, 0, 0);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: segColors[i], roughness: 0.65, side: THREE.DoubleSide })
    );
    mesh.castShadow = true;
    const node = new THREE.Group();
    node.position.x = i === 0 ? 0.18 : 0.60;
    node.add(mesh);
    (i === 0 ? pivot : segs[i - 1]).add(node);
    segs.push(node);
  }
  group.add(pivot);

  return {
    group,
    update(t) {
      pivot.rotation.y = baseYaw + Math.sin(t * 1.1) * 0.18;
      for (let i = 0; i < segs.length; i++) {
        segs[i].rotation.y = Math.sin(t * 4.2 - i * 0.75) * (0.08 + i * 0.03);
        segs[i].rotation.z = -0.10 + Math.cos(t * 3.5 - i * 0.6) * 0.05;
      }
    },
  };
}

function createSummitPennantLine(pA, pB) {
  const group = new THREE.Group();
  const a = new THREE.Vector3(...pA);
  const b = new THREE.Vector3(...pB);
  const ropePts = [];
  const flags = [];
  const palette = [0x0ea5e9, 0xf97316, 0xfacc15, 0x22c55e, 0xf43f5e];
  const COUNT = 11;

  for (let i = 0; i <= COUNT; i++) {
    const t = i / COUNT;
    const pt = new THREE.Vector3().lerpVectors(a, b, t);
    pt.y -= Math.sin(t * Math.PI) * 0.65;
    ropePts.push(pt);
    if (i > 0 && i < COUNT) {
      const fGeo = new THREE.ConeGeometry(0.24, 0.56, 3);
      fGeo.rotateX(Math.PI);
      fGeo.translate(0, -0.28, 0);
      const fm = new THREE.Mesh(
        fGeo,
        new THREE.MeshBasicMaterial({ color: palette[i % palette.length], side: THREE.DoubleSide })
      );
      fm.position.copy(pt);
      group.add(fm);
      flags.push({ mesh: fm, phase: i * 0.65 });
    }
  }
  const rope = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(ropePts),
    new THREE.LineBasicMaterial({ color: 0x334155 })
  );
  group.add(rope);
  return {
    group,
    update(t) {
      for (const f of flags) {
        f.mesh.rotation.z = Math.sin(t * 4.8 + f.phase) * 0.24;
        f.mesh.rotation.x = Math.cos(t * 3.6 + f.phase) * 0.18;
      }
    },
  };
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

function createSummitChalet() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b5a34, roughness: 0.86 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x5c3a20, roughness: 0.9 });
  const snowRoofMat = new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.62 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });

  const body = new THREE.Mesh(new THREE.BoxGeometry(16, 6.8, 11), woodMat);
  body.position.y = 3.4;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(12.8, 5.8, 4), snowRoofMat);
  roof.position.y = 9.5; roof.rotation.y = Math.PI / 4;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(20, 0.75, 16), darkWood);
  deck.position.set(0, 0.38, 1.5);
  [body, roof, deck].forEach((m) => { m.castShadow = true; m.receiveShadow = true; });
  g.add(body, roof, deck);

  // 温暖发光木窗（朝向 +Z 广场正面）
  for (let i = -1; i <= 1; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.9, 0.25), winMat);
    w.position.set(i * 4.4, 3.8, 5.55);
    g.add(w);
  }

  // 「顶门咖啡 · 热饮驿站」木招牌
  const c = document.createElement('canvas');
  c.width = 512; c.height = 112;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#3b2413'; ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 6; ctx.strokeRect(6, 6, 500, 100);
  ctx.fillStyle = '#fef3c7'; ctx.font = 'bold 42px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('☕ 顶门咖啡 · 热饮驿站', 256, 56);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.75, 0.24), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  sign.position.set(0, 6.1, 5.65);
  sign.castShadow = true;
  g.add(sign);

  // 露台木长椅（2 组）
  for (const bx of [-4.2, 4.2]) {
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.16, 0.65), woodMat);
    benchTop.position.set(bx, 1.15, 7.6);
    const legL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.45, 0.55), darkWood);
    legL.position.set(bx - 1.0, 0.92, 7.6);
    const legR = legL.clone(); legR.position.x = bx + 1.0;
    benchTop.castShadow = true;
    g.add(benchTop, legL, legR);
  }

  // 室外彩色插雪板架（5 块斜靠雪板）
  const rackBar = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.14, 0.14), darkWood);
  rackBar.position.set(-7.2, 1.65, 7.5);
  const rackL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.5), darkWood);
  rackL.position.set(-9.2, 1.2, 7.5);
  const rackR = rackL.clone(); rackR.position.x = -5.2;
  g.add(rackBar, rackL, rackR);
  const boardCols = [0x0ea5e9, 0xf05445, 0xfacc15, 0x14b8a6, 0xa855f7];
  boardCols.forEach((hex, idx) => {
    const sb = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 1.65, 0.06),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.32 })
    );
    sb.position.set(-8.6 + idx * 0.72, 1.55, 7.65);
    sb.rotation.x = -0.18;
    sb.rotation.z = (idx % 2 === 0 ? 1 : -1) * 0.06;
    sb.castShadow = true;
    g.add(sb);
  });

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

function createOlympicSkiLodge() {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const glassMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x1e3a5f });
  const snowMat = new THREE.MeshLambertMaterial({ color: 0xf8fbff });

  const mainHall = new THREE.Mesh(new THREE.BoxGeometry(48, 11, 24), wallMat);
  mainHall.position.y = 5.5;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(52, 2.2, 27), roofMat);
  roof.position.y = 12.1;
  const roofSnow = new THREE.Mesh(new THREE.BoxGeometry(51, 0.9, 26), snowMat);
  roofSnow.position.y = 13.6;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(40, 6.2, 0.5), glassMat);
  glass.position.set(0, 5.2, 12.1);

  const c = document.createElement('canvas');
  c.width = 512; c.height = 80;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c1f3a'; ctx.fillRect(0, 0, 512, 80);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('奥体中心 · 滑雪综合服务中心', 256, 40);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(28, 3.2, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  sign.position.set(0, 10.6, 12.4);

  g.add(mainHall, roof, roofSnow, glass, sign);
  return g;
}

function createBeimeiVillage(getHeight, bx, bz) {
  const g = new THREE.Group();
  const wallCols = [0xd6b89c, 0xcbd5e1, 0xe7d3ba];
  const roofMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const offsets = [
    [-34, -22, 18, 10, 14, 0.2],
    [28, -28, 22, 11, 15, -0.15],
    [-22, 24, 16, 9, 13, 0.4],
    [34, 18, 20, 10, 14, -0.3],
  ];
  offsets.forEach(([ox, oz, w, h, d, rot], idx) => {
    const house = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: wallCols[idx % wallCols.length] }));
    body.position.y = h / 2;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 5.2, 4), roofMat);
    roof.position.y = h + 2.6; roof.rotation.y = Math.PI / 4;
    const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, h * 0.35, d + 0.3), winMat);
    win.position.y = h * 0.55;
    house.add(body, roof, win);
    const wx = bx + ox, wz = bz + oz;
    house.position.set(wx, getHeight(wx, wz) - 0.5, wz);
    house.rotation.y = rot;
    g.add(house);
  });
  return g;
}

function createFinishArch(label) {
  const g = new THREE.Group();
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x0284c7 });
  const leftP = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.5, 1.4), pillarMat);
  leftP.position.set(-14, 4.75, 0);
  const rightP = leftP.clone(); rightP.position.x = 14;
  g.add(leftP, rightP);

  const c = document.createElement('canvas');
  c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0f294a'; ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, 504, 88);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, 48);

  const banner = new THREE.Mesh(new THREE.BoxGeometry(29.4, 3.4, 0.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) }));
  banner.position.set(0, 8.6, 0);
  g.add(banner);
  return g;
}

function create3DJunctionSignpost(junc, getHeight) {
  const group = new THREE.Group();
  const rx = -junc.dz, rz = junc.dx;
  const sideSign = junc.splitterSide === 'left' ? -1 : 1;
  const isSplitter = ['J1', 'J2', 'J3', 'J4', 'S-D16'].includes(junc.id);
  const sx = isSplitter ? junc.x + rx * sideSign * 22 + junc.dx * 24 : junc.x + rx * 17 - junc.dx * 12;
  const sz = isSplitter ? junc.z + rz * sideSign * 22 + junc.dz * 24 : junc.z + rz * 17 - junc.dz * 12;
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
