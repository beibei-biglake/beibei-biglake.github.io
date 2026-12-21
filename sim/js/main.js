import * as THREE from '../vendor/three.module.min.js';
import { loadBeidahuWorld, loadCyclesTerrainTextures, buildBeidahuSceneObjects } from './terrain.js';
import { SkiPhysics } from './physics.js';
import {
  RiderVisuals,
  TrailRibbon,
  SnowSprayParticles,
  DualCameraRig,
  ProceduralSkiAudio,
} from './rider-fx.js';
import { TopoMinimap } from './minimap.js';
import { GhostSystem, encodeGhostShareToken, decodeGhostShareToken } from './ghost.js';
import { MountainSandbox } from './sandbox.js';
import { SpecialZonesSystem } from './zones.js';
import { loadOptionalModelSlots } from './model-slots.js';

const $ = (id) => document.getElementById(id);

const ui = {
  wrap: $('canvas-wrap'),
  loading: $('loading-overlay'),
  loadingStatus: $('loading-status'),
  loadingFill: $('loading-fill'),
  loadingMeta: $('loading-meta'),

  sandboxPins: $('sandbox-pins'),
  sandboxUi: $('sandbox-ui'),
  sbFreeView: $('sb-free-view'),
  sbMissionsView: $('sb-missions-view'),
  sbCardDiff: $('sb-card-diff'),
  sbCardPb: $('sb-card-pb'),
  sbCardTitle: $('sb-card-title'),
  sbCardDesc: $('sb-card-desc'),
  sbCardLen: $('sb-card-len'),
  sbCardLift: $('sb-card-lift'),
  sbCardBase: $('sb-card-base'),
  sbQuickList: $('sb-quick-list'),
  sbMissionList: $('sb-mission-list'),
  btnSbDrop: $('btn-sb-drop'),
  btnSbStartMission: $('btn-sb-start-mission'),
  sbBoardBtn: $('sb-board-btn'),
  sbQualityBtn: $('sb-quality-btn'),
  sbTouchBtn: $('sb-touch-btn'),

  chalOverlay: $('challenger-overlay'),
  chalTitle: $('chal-title'),
  chalDesc: $('chal-desc'),
  btnChalAccept: $('btn-chal-accept'),
  btnChalSandbox: $('btn-chal-sandbox'),

  hud: $('hud'),
  fullmap: $('fullmap-overlay'),
  finish: $('finish-overlay'),
  switcherOverlay: $('switcher-overlay'),
  switcherGrid: $('switcher-grid'),
  btnSwitcher: $('btn-switcher'),
  btnSwitcherFull: $('btn-switcher-full'),
  btnSandboxQuick: $('btn-sandbox-quick'),
  btnHudMore: $('btn-hud-more'),
  btnWingPin: $('btn-wing-pin'),
  btnCamDist: $('btn-cam-dist'),
  btnSwClose: $('btn-sw-close'),
  btnSwResume: $('btn-sw-resume'),
  btnSwRestart: $('btn-sw-restart'),
  btnSwSandbox: $('btn-sw-sandbox'),
  hudMiniSpeed: $('hud-mini-speed'),
  hudMiniStance: $('hud-mini-stance'),
  hudMiniDrop: $('hud-mini-drop'),
  hudMiniDist: $('hud-mini-dist'),
  hudTrailHero: $('hud-trail-hero'),
  hudTriwing: $('hud-triwing'),
  arTrailLayer: $('ar-trail-layer'),
  twProg: $('tw-prog'), twProgFill: $('tw-prog-fill'),
  hudHeroShape: $('hud-hero-shape'),
  hudHeroCode: $('hud-hero-code'),
  hudHeroSep: $('hud-hero-sep'),
  hudHeroName: $('hud-hero-name'),
  hudHeroMeta: $('hud-hero-meta'),
  minimapCanvas: $('minimap-canvas'),

  hudTrailDot: $('hud-trail-dot'),
  hudTrailName: $('hud-trail-name'),
  hudTrailDest: $('hud-trail-dest'),
  hudDistLeft: $('hud-dist-left'),
  hudTrickScore: $('hud-trick-score'),
  hudPowderBadge: $('hud-powder-badge'),
  hudGhostSplit: $('hud-ghost-split'),
  hudMissionCue: $('hud-mission-cue'),
  hudBanner: $('hud-banner'),
  hudBannerTag: $('hud-banner-tag'),
  hudBannerText: $('hud-banner-text'),
  hudBannerBranches: $('hud-banner-branches'),
  trickToast: $('trick-toast'),
  hudSpeed: $('hud-speed'),
  hudStance: $('hud-stance'),
  hudElev: $('hud-elev'),
  hudDrop: $('hud-drop'),
  hudTime: $('hud-time'),
  hudAttr: $('hud-attribution'),

  btnSandbox: $('btn-sandbox'),
  btnCam: $('btn-cam'),
  btnBoardToggle: $('btn-board-toggle'),
  btnRewind: $('btn-rewind'),
  btnMap: $('btn-map'),
  btnMapExpand: $('btn-map-expand'),
  btnFullmapClose: $('btn-fullmap-close'),
  btnQuality: $('btn-quality'),
  btnRestart: $('btn-restart'),
  btnAudio: $('btn-audio'),

  touchLayer: $('touch-layer'),
  touchLeft: $('touch-left'),
  touchRight: $('touch-right'),
  touchBrakePill: $('touch-brake-pill'),
  touchBtnTuck: $('touch-btn-tuck'),
  touchBtnJump: $('touch-btn-jump'),

  finBadge: $('finish-badge'),
  finPbBadge: $('finish-pb-badge'),
  finTitle: $('finish-title'),
  finSub: $('finish-sub'),
  finTime: $('fin-time'),
  finMaxSpd: $('fin-maxspd'),
  finDrop: $('fin-drop'),
  finTrick: $('fin-trick'),
  finPbDelta: $('fin-pb-delta'),
  finRouteChain: $('fin-route-chain'),
  finReplayCanvas: $('finish-replay-canvas'),
  shareBox: $('share-box'),
  shareStatus: $('share-status'),
  btnCopyShare: $('btn-copy-share'),
  btnFinReplay: $('btn-fin-replay'),
  btnFinSandbox: $('btn-fin-sandbox'),
  btnFinContinue: $('btn-fin-continue'),
};

function setProgress(pct, text) {
  ui.loadingFill.style.width = `${pct}%`;
  if (text) ui.loadingStatus.textContent = text;
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatTimeTenths(sec) {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

function createSkyDome(sunDir) {
  const W = 2048, H = 1024;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // V0.8 深钴蓝天顶 -> 湛蓝高空 -> 暖白地平线（拉开概念图级东北冬日晴空反差）
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, '#093474');
  g.addColorStop(0.20, '#195db5');
  g.addColorStop(0.37, '#4a98e2');
  g.addColorStop(0.465, '#a0d2f7');
  g.addColorStop(0.51, '#dcf0fc');
  g.addColorStop(0.56, '#eef6fd');
  g.addColorStop(1.0, '#ddebf7');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 柔和地平线暖阳大气散射（沿太阳方位轻铺一层暖白柔晕）
  const az = Math.atan2(sunDir.z, sunDir.x);
  const el = Math.asin(Math.max(-1, Math.min(1, sunDir.y)));
  const sx = ((az / (Math.PI * 2)) + 1.5) % 1 * W;
  const sy = (0.5 - el / Math.PI) * H;
  const horizGlow = ctx.createRadialGradient(sx, H * 0.495, 20, sx, H * 0.495, W * 0.34);
  horizGlow.addColorStop(0.0, 'rgba(255, 248, 232, 0.52)');
  horizGlow.addColorStop(0.45, 'rgba(255, 245, 224, 0.18)');
  horizGlow.addColorStop(1.0, 'rgba(255, 245, 224, 0.0)');
  ctx.fillStyle = horizGlow;
  ctx.fillRect(0, 0, W, H);

  // 自然飘逸的 FBM 噪波拉丝卷云（彻底告别规则椭圆块，无缝环绕 360° 天穹）
  const hash2 = (ix, iy, p) => {
    const wx = ((ix % p) + p) % p;
    const h = Math.sin(wx * 127.1 + iy * 311.7) * 43758.5453123;
    return h - Math.floor(h);
  };
  const vnoise = (x, y, period) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, period);
    const b = hash2(ix + 1, iy, period);
    const c0 = hash2(ix, iy + 1, period);
    const d = hash2(ix + 1, iy + 1, period);
    return (a + (b - a) * ux) * (1 - uy) + (c0 + (d - c0) * ux) * uy;
  };
  const fbmCirrus = (u, v) => {
    let val = 0, amp = 0.52;
    let fx = u * 8, fy = v * 28, p = 8;
    for (let oct = 0; oct < 4; oct++) {
      // 轻度域扭曲产生风吹卷云丝缕感
      const warp = vnoise(fx * 0.7 + 3.1, fy * 0.5, p) * 1.1;
      val += vnoise(fx + warp, fy, p) * amp;
      fx *= 2; fy *= 2.15; p *= 2; amp *= 0.5;
    }
    return val;
  };

  // 将卷云逐像素合成到天穹可见仰角带（0.34H ~ 0.49H），边缘羽化如真丝
  const yMin = Math.floor(H * 0.34);
  const yMax = Math.floor(H * 0.495);
  const img = ctx.getImageData(0, yMin, W, yMax - yMin);
  const px = img.data;
  for (let row = 0; row < yMax - yMin; row++) {
    const vNorm = (yMin + row) / H;
    // 顶部与地平线平滑渐隐包络
    const topFade = Math.min(1, Math.max(0, (vNorm - 0.34) / 0.055));
    const botFade = Math.min(1, Math.max(0, (0.495 - vNorm) / 0.032));
    const bandMask = topFade * topFade * botFade;
    if (bandMask <= 0.002) continue;

    for (let col = 0; col < W; col++) {
      const u = col / W;
      const n = fbmCirrus(u, vNorm);
      // 仅保留高分位轻薄云丝，形成通透蓝天间飘逸淡白卷云
      const wisps = Math.max(0, (n - 0.50) / 0.36);
      const alpha = Math.min(0.68, wisps * wisps * 0.85 * bandMask);
      if (alpha <= 0.004) continue;
      const idx = (row * W + col) * 4;
      px[idx] = Math.round(px[idx] * (1 - alpha) + 253 * alpha);
      px[idx + 1] = Math.round(px[idx + 1] * (1 - alpha) + 254 * alpha);
      px[idx + 2] = Math.round(px[idx + 2] * (1 - alpha) + 255 * alpha);
    }
  }
  ctx.putImageData(img, 0, yMin);

  // 与主光源方向对齐的冬日暖阳晕环
  const sg = ctx.createRadialGradient(sx, sy, 8, sx, sy, 220);
  sg.addColorStop(0.0, 'rgba(255,253,242,0.92)');
  sg.addColorStop(0.16, 'rgba(255,246,222,0.48)');
  sg.addColorStop(0.50, 'rgba(255,238,200,0.14)');
  sg.addColorStop(1.0, 'rgba(255,238,200,0)');
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, W, H);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(
    new THREE.SphereGeometry(23500, 40, 26),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

const QUALITY_TIERS = [
  { id: 'ultra', label: '极致', terrainSegs: 128, texRes: '4k', dprCap: 2.0, particleScale: 1.15, fogDensity: 0.000095, shadows: true },
  { id: 'high', label: '高画质', terrainSegs: 64, texRes: '2k', dprCap: 1.6, particleScale: 1.0, fogDensity: 0.000105, shadows: true },
  { id: 'med', label: '中画质', terrainSegs: 48, texRes: '2k', dprCap: 1.25, particleScale: 0.72, fogDensity: 0.000125, shadows: true },
  { id: 'low', label: '省电', terrainSegs: 32, texRes: '2k', dprCap: 1.0, particleScale: 0.45, fogDensity: 0.000155, shadows: false },
];

const DIFF_LABELS = {
  easy: '绿 · 初级道',
  intermediate: '蓝 · 中级道',
  advanced: '黑 · 高级陡道',
  powder: '黄 · 树林粉雪',
  park: '紫 · 地形公园',
};

async function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (err) {
    ui.loadingStatus.textContent = '当前浏览器不支持 WebGL，请使用新版 Chrome / Edge / Safari 体验。';
    ui.loadingMeta.textContent = err.message;
    return;
  }

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // V0.8 清晨东北侧斜暖阳：顺坡明亮照亮北坡压雪道与对岸南楼山，把 14–19m 高雾凇冷杉的长冰蓝树影斜铺压雪道！
  const SUN_DIR = new THREE.Vector3(0.86, 0.30, -0.38).normalize();
  const SHADOW_EXTENT = 76; // 152m x 152m 玩家周边高精实时长树影盒
  const SHADOW_MAP_SIZE = 2048;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bcdf5);
  scene.fog = new THREE.FogExp2(0xd0e6fa, 0.000095);
  scene.add(createSkyDome(SUN_DIR));
  ui.wrap.appendChild(renderer.domElement);

  // V0.8 强冬日侧斜暖阳 + 冰蓝冷天光（拉满阳面雪道暖白高光与树影冰蓝冷暖对比）
  scene.add(new THREE.HemisphereLight(0xcbe6ff, 0x4b77ad, 0.80));
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.22);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
  sunLight.shadow.camera.left = -SHADOW_EXTENT;
  sunLight.shadow.camera.right = SHADOW_EXTENT;
  sunLight.shadow.camera.top = SHADOW_EXTENT;
  sunLight.shadow.camera.bottom = -SHADOW_EXTENT;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 360;
  sunLight.shadow.bias = -0.00025;
  sunLight.shadow.normalBias = 0.025;
  sunLight.position.copy(SUN_DIR).multiplyScalar(180);
  scene.add(sunLight);
  scene.add(sunLight.target);

  const fillLight = new THREE.DirectionalLight(0x88c0fa, 0.40);
  fillLight.position.set(-1600, 880, -1400);
  scene.add(fillLight);

  function updateSunFollow(px, py, pz) {
    const texel = (SHADOW_EXTENT * 2) / SHADOW_MAP_SIZE;
    const sx = Math.round(px / texel) * texel;
    const sz = Math.round(pz / texel) * texel;
    sunLight.target.position.set(sx, py, sz);
    sunLight.position.set(sx + SUN_DIR.x * 165, py + SUN_DIR.y * 165, sz + SUN_DIR.z * 165);
    sunLight.target.updateMatrixWorld();
  }

  const params = new URLSearchParams(window.location.search);
  // 严格区分真实移动触屏与带触屏的 Windows 笔记本，杜绝桌面端误弹触控按钮压住左下速度数字！
  const isCoarsePointer = Boolean(
    window.matchMedia?.('(pointer: coarse)')?.matches &&
    !window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches
  );
  const isTouchDevice = Boolean(isCoarsePointer && window.innerWidth <= 960);
  const reqQuality = params.get('quality');
  const reqIdx = reqQuality ? QUALITY_TIERS.findIndex((q) => q.id === reqQuality) : -1;
  let qualityIdx = reqIdx >= 0 ? reqIdx : isTouchDevice ? 2 : 0;
  let state = 'sandbox'; // sandbox | swoop | playing | switcher | fullmap | finished
  let sceneAnim = null;

  function syncShadowActive() {
    const allow = QUALITY_TIERS[qualityIdx].shadows && state !== 'sandbox';
    sunLight.castShadow = allow;
  }

  function applyQuality(idx) {
    qualityIdx = (idx + QUALITY_TIERS.length) % QUALITY_TIERS.length;
    const q = QUALITY_TIERS[qualityIdx];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dprCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (scene?.fog) scene.fog.density = q.fogDensity;
    syncShadowActive();
    ui.sbQualityBtn.textContent = `画质: ${q.label}`;
    ui.btnQuality.textContent = q.label;
    if (sceneAnim?.setTerrainQuality) {
      sceneAnim.setTerrainQuality(q.terrainSegs, q.texRes);
    }
  }
  applyQuality(qualityIdx);

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.65, 26000);

  let world;
  try {
    world = await loadBeidahuWorld('../data/sim/beidahu', setProgress);
  } catch (err) {
    ui.loadingStatus.textContent = `地形数据加载失败：${err.message}`;
    return;
  }

  ui.hudAttr.textContent = world.manifest.attribution;
  const initQ = QUALITY_TIERS[qualityIdx];
  setProgress(50, `加载 Blender 精模、18km 外围群山环与 ${initQ.texRes.toUpperCase()} Cycles 光追贴图…`);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() || 4);
  const [modelSlots, initialCyclesTex] = await Promise.all([
    loadOptionalModelSlots('./models'),
    loadCyclesTerrainTextures('../data/sim/beidahu', initQ.texRes, maxAniso),
  ]);
  sceneAnim = buildBeidahuSceneObjects(scene, world, setProgress, modelSlots, {
    terrainSegs: initQ.terrainSegs,
    cyclesTextures: initialCyclesTex,
    maxAniso,
  });

  setProgress(97, '初始化全山 3D 沙盘、粉雪公园与幽灵车系统...');
  const zones = new SpecialZonesSystem(scene, world);
  const phys = new SkiPhysics(world);
  phys.specialZones = zones;

  const riderVis = new RiderVisuals(scene, modelSlots);
  const ribbon = new TrailRibbon(scene);
  const spray = new SnowSprayParticles(scene, 420);
  const camRig = new DualCameraRig(camera);
  const audio = new ProceduralSkiAudio();
  const minimap = new TopoMinimap($('minimap-canvas'), $('fullmap-canvas'), world);
  const ghost = new GhostSystem(scene);

  let selectedDropId = 'd14-qingyun';
  let minimalHud = true;
  let arMarkersEnabled = true;
  function setMinimalHud(flag) {
    minimalHud = Boolean(flag);
    document.body.classList.toggle('hud-minimal', minimalHud);
    ui.btnHudMore.textContent = minimalHud ? '⚙ 更多' : '✕ 精简';
  }
  setMinimalHud(true);

  function setArMarkersEnabled(flag) {
    arMarkersEnabled = Boolean(flag);
    if (ui.btnWingPin) ui.btnWingPin.textContent = arMarkersEnabled ? '📍 AR标: 开' : '📍 AR标: 关';
    if (!arMarkersEnabled && ui.arTrailLayer) ui.arTrailLayer.hidden = true;
  }
  setArMarkersEnabled(true);
  let selectedMission = world.manifest.missions?.[0] || null;
  let activeMission = null;
  let finishShown = false;
  let latestShareToken = null;
  let pageHidden = false;

  // 触控模式：触屏设备或 URL ?touch=1 自动启用，也支持 PC 手动预览
  let touchMode = params.get('touch') === '1' ? 'on' : isTouchDevice ? 'auto' : 'off';

  function syncTouchUi() {
    const show = state === 'playing' && (touchMode === 'on' || (touchMode === 'auto' && isTouchDevice));
    ui.touchLayer.hidden = !show;
    ui.sbTouchBtn.textContent = `📱 触控: ${touchMode === 'on' ? '开启' : touchMode === 'off' ? '关' : '自动'}`;
  }

  // 全山 3D 沙盘控制器
  const sandbox = new MountainSandbox(scene, camera, renderer.domElement, ui.sandboxPins, world, (meta) => {
    selectedDropId = meta.id;
    updateSandboxCard(meta);
  });

  function updateSandboxCard(meta) {
    ui.sbCardDiff.textContent = DIFF_LABELS[meta.difficulty] || '雪道';
    ui.sbCardTitle.textContent = meta.title;
    ui.sbCardDesc.textContent = meta.tagline;
    ui.sbCardLen.textContent = `${(meta.lengthM / 1000).toFixed(2)} km · 落差 ${meta.verticalDrop} m`;
    ui.sbCardLift.textContent = meta.startLift;
    ui.sbCardBase.textContent = meta.targetBase;

    const pb = ghost.loadPB(meta.id);
    if (pb) {
      ui.sbCardPb.hidden = false;
      ui.sbCardPb.textContent = `👻 PB ${formatTimeTenths(pb.bestTime)}`;
    } else {
      ui.sbCardPb.hidden = true;
    }

    ui.sbQuickList.querySelectorAll('.sb-quick-chip').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.id === meta.id);
    });
  }

  // 渲染沙盘快速切换条 & 4 条跨道认路任务卡
  function buildSandboxLists() {
    ui.sbQuickList.innerHTML = '';
    const allDrops = [
      ...world.featuredTrails.map((t) => ({ id: t.id, label: t.isPark ? '⚡公园' : t.code || t.name })),
      { id: 'zone-powder', label: '🌲粉雪区' },
    ];
    for (const d of allDrops) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sb-quick-chip';
      btn.dataset.id = d.id;
      btn.textContent = d.label;
      btn.addEventListener('click', () => sandbox.selectDropPoint(d.id));
      ui.sbQuickList.appendChild(btn);
    }

    ui.sbMissionList.innerHTML = '';
    for (const m of world.manifest.missions || []) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mission-card${selectedMission?.id === m.id ? ' is-active' : ''}`;
      card.innerHTML = `
        <div class="mission-card__top"><strong>${m.name}</strong><span>${m.stars}</span></div>
        <p>${m.routeCue}</p>
      `;
      card.addEventListener('click', () => {
        selectedMission = m;
        ui.sbMissionList.querySelectorAll('.mission-card').forEach((c) => c.classList.remove('is-active'));
        card.classList.add('is-active');
        sandbox.highlightMission(m);
      });
      ui.sbMissionList.appendChild(card);
    }
  }
  buildSandboxLists();

  // 空降开滑（带 0.8s 沙盘俯冲切入动画）
  function launchDrop(dropId, mission = null, immediate = false) {
    audio.unlock();
    activeMission = mission;
    phys.activeMission = mission;
    zones.resetRun();
    ribbon.clear();
    finishShown = false;
    latestShareToken = null;

    if (dropId === 'zone-powder') {
      phys.resetToPowderZone();
      ghost.startRun('zone-powder');
    } else {
      phys.resetToTrail(dropId);
      ghost.startRun(dropId);
    }

    riderVis.update(phys, world);
    updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
    ui.sandboxUi.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.switcherOverlay.hidden = true;
    ui.chalOverlay.hidden = true;

    if (mission) {
      ui.hudMissionCue.hidden = false;
      ui.hudMissionCue.textContent = `🧭 任务「${mission.name}」：${mission.routeCue}`;
    } else {
      ui.hudMissionCue.hidden = true;
    }

    if (immediate) {
      sandbox.exitImmediate();
      camRig.snap(phys);
      state = 'playing';
      syncShadowActive();
      ui.hud.hidden = false;
      syncTouchUi();
      return;
    }

    // 计算起滑追尾相机落点，平滑俯冲
    const fwdX = Math.sin(phys.heading), fwdZ = Math.cos(phys.heading);
    const destPos = new THREE.Vector3(phys.pos.x - fwdX * 9.5, phys.pos.y + 3.8, phys.pos.z - fwdZ * 9.5);
    const destLook = new THREE.Vector3(phys.pos.x + fwdX * 22, phys.pos.y + 1.0, phys.pos.z + fwdZ * 22);
    state = 'swoop';
    syncShadowActive();
    sandbox.swoopTo(destPos, destLook, () => {
      camRig.snap(phys);
      state = 'playing';
      syncShadowActive();
      ui.hud.hidden = false;
      syncTouchUi();
    });
  }

  function enterSandbox() {
    state = 'sandbox';
    syncShadowActive();
    ui.hud.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.switcherOverlay.hidden = true;
    ui.touchLayer.hidden = true;
    ui.sandboxUi.hidden = false;
    sandbox.enter(selectedDropId);
  }

  // V0.4 滑行中途「重选雪道」暂停浮层
  function renderSwitcherList() {
    const activeId = phys.inPowderZone ? 'zone-powder' : phys.currentTrail?.id || selectedDropId;
    const items = [
      ...world.featuredTrails.map((t) => ({
        id: t.id,
        title: t.name,
        difficulty: t.isPark ? 'park' : t.difficulty,
        meta: `${(t.lengthM / 1000).toFixed(2)} km · 落差 ${t.verticalDrop} m`,
        base: `${t.startLift} → ${t.targetBase}`,
      })),
      {
        id: 'zone-powder',
        title: '🌲 大顶子山树林粉雪区',
        difficulty: 'powder',
        meta: '深粉雪穿林 · 单板浮力优化',
        base: 'G 索顶门小木屋旁 → 汇回 D14 / D9',
      },
    ];

    ui.switcherGrid.innerHTML = '';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isCur = item.id === activeId;
      btn.className = `sw-item${isCur ? ' is-current' : ''}`;
      const dotCls =
        item.difficulty === 'easy' ? 'level-dot--green'
        : item.difficulty === 'advanced' ? 'level-dot--black'
        : item.difficulty === 'powder' ? 'level-dot--powder'
        : 'level-dot--blue';
      const pb = ghost.loadPB(item.id);
      const badgeText = isCur ? '当前所在' : pb ? `👻 ${formatTimeTenths(pb.bestTime)}` : '';
      btn.innerHTML = `
        <div class="sw-item__top">
          <span class="sw-item__title"><span class="level-dot ${dotCls}"></span>${item.title}</span>
          ${badgeText ? `<span class="sw-item__badge">${badgeText}</span>` : ''}
        </div>
        <div class="sw-item__meta">${item.meta}</div>
        <div class="sw-item__base">${item.base}</div>
      `;
      btn.addEventListener('click', () => {
        selectedDropId = item.id;
        launchDrop(item.id, null, true);
      });
      ui.switcherGrid.appendChild(btn);
    }
  }

  function openSwitcher() {
    if (state !== 'playing') return;
    state = 'switcher';
    input.left = input.right = input.up = input.down = input.grab = false;
    touchState.leftCount = touchState.rightCount = 0;
    touchState.tuck = touchState.jump = false;
    renderSwitcherList();
    ui.switcherOverlay.hidden = false;
    ui.touchLayer.hidden = true;
  }

  function closeSwitcher() {
    if (state !== 'switcher') return;
    ui.switcherOverlay.hidden = true;
    state = 'playing';
    syncTouchUi();
  }

  // 检查 URL #g=<Base64URL> 雪友幽灵车短链
  let pendingChallenger = null;
  function parseChallengerFromHash() {
    const hash = window.location.hash || '';
    const m = hash.match(/g=([A-Za-z0-9_-]+)/);
    if (!m) return null;
    return decodeGhostShareToken(m[1], world);
  }

  // 键盘与手机双区多点触控输入
  const input = { left: false, right: false, up: false, down: false, jump: false, grab: false };
  const touchState = { leftCount: 0, rightCount: 0, tuck: false, jump: false };
  let jumpQueued = false;

  const keyMap = {
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
    KeyE: 'grab', ShiftLeft: 'grab', ShiftRight: 'grab',
  };

  function getMergedInput() {
    const bothTouch = touchState.leftCount > 0 && touchState.rightCount > 0;
    ui.touchBrakePill.hidden = !bothTouch;
    return {
      left: input.left || (!bothTouch && touchState.leftCount > 0),
      right: input.right || (!bothTouch && touchState.rightCount > 0),
      up: input.up || touchState.tuck,
      down: input.down || bothTouch,
      jump: jumpQueued,
      grab: input.grab || (!phys.grounded && touchState.jump),
    };
  }

  // 绑定手机左右半屏压刃与 2 个圆形浮钮
  function bindTouchZone(el, sideKey) {
    const pointers = new Set();
    const sync = () => {
      touchState[sideKey] = pointers.size;
      el.classList.toggle('is-pressed', pointers.size > 0);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      audio.unlock();
      pointers.add(e.pointerId);
      sync();
    });
    const end = (e) => { pointers.delete(e.pointerId); sync(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('pointerleave', end);
  }
  bindTouchZone(ui.touchLeft, 'leftCount');
  bindTouchZone(ui.touchRight, 'rightCount');

  ui.touchBtnTuck.addEventListener('pointerdown', (e) => {
    e.preventDefault(); touchState.tuck = true; ui.touchBtnTuck.classList.add('is-pressed');
  });
  const endTuck = () => { touchState.tuck = false; ui.touchBtnTuck.classList.remove('is-pressed'); };
  ui.touchBtnTuck.addEventListener('pointerup', endTuck);
  ui.touchBtnTuck.addEventListener('pointercancel', endTuck);

  ui.touchBtnJump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    touchState.jump = true;
    if (phys.grounded) jumpQueued = true;
    ui.touchBtnJump.classList.add('is-pressed');
  });
  const endJump = () => { touchState.jump = false; ui.touchBtnJump.classList.remove('is-pressed'); };
  ui.touchBtnJump.addEventListener('pointerup', endJump);
  ui.touchBtnJump.addEventListener('pointercancel', endJump);

  function toggleBoard() {
    const next = phys.boardType === 'snowboard' ? 'ski' : 'snowboard';
    phys.setBoardType(next);
    riderVis.setBoardType(next);
    const lbl = next === 'snowboard' ? '🏂 单板' : '🎿 双板';
    ui.btnBoardToggle.textContent = lbl;
    ui.sbBoardBtn.textContent = lbl;
  }

  function toggleCamera() {
    const m = camRig.toggleMode();
    ui.btnCam.textContent = m === 'chase' ? '🎥 追尾' : '🦅 斜俯视';
  }

  function cycleCamPreset() {
    const p = camRig.cyclePreset();
    if (ui.btnCamDist) ui.btnCamDist.textContent = `📷 机位: ${p.label}`;
  }

  function toggleFullMap() {
    if (state === 'playing') {
      state = 'fullmap';
      ui.fullmap.hidden = false;
      minimap.drawFull(phys, ghost);
    } else if (state === 'fullmap') {
      state = 'playing';
      ui.fullmap.hidden = true;
    }
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM' && (state === 'playing' || state === 'fullmap')) { e.preventDefault(); toggleFullMap(); return; }
    if (e.code === 'KeyL' && (state === 'playing' || state === 'switcher')) {
      e.preventDefault();
      if (state === 'playing') openSwitcher(); else closeSwitcher();
      return;
    }
    if (e.code === 'Escape') {
      if (state === 'fullmap') { e.preventDefault(); toggleFullMap(); return; }
      if (state === 'switcher') { e.preventDefault(); closeSwitcher(); return; }
      if (state === 'playing') { e.preventDefault(); openSwitcher(); return; }
    }
    if (state !== 'playing') return;
    if (e.code === 'KeyH') { e.preventDefault(); setMinimalHud(!minimalHud); return; }
    if (e.code === 'KeyV') { e.preventDefault(); cycleCamPreset(); return; }
    if (e.code === 'Tab' || e.code === 'KeyC') { e.preventDefault(); toggleCamera(); return; }
    if (e.code === 'KeyR') { e.preventDefault(); phys.rewindToLastJunction(); ribbon.clear(); camRig.snap(phys); return; }
    if (e.code === 'KeyT') { e.preventDefault(); launchDrop(selectedDropId, activeMission, true); return; }
    if (e.code === 'Space') { e.preventDefault(); jumpQueued = true; return; }
    const action = keyMap[e.code];
    if (action) { e.preventDefault(); input[action] = true; }
  });
  window.addEventListener('keyup', (e) => {
    const action = keyMap[e.code];
    if (action) input[action] = false;
  });

  // UI 按钮事件
  document.querySelectorAll('#sandbox-tabs .sb-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('#sandbox-tabs .sb-tab').forEach((t) => t.classList.toggle('is-active', t === tab));
      const isMission = tab.dataset.tab === 'missions';
      ui.sbFreeView.hidden = isMission;
      ui.sbMissionsView.hidden = !isMission;
      if (isMission && selectedMission) sandbox.highlightMission(selectedMission);
      else sandbox.selectDropPoint(selectedDropId);
    });
  });

  ui.btnSbDrop.addEventListener('click', () => launchDrop(selectedDropId, null, false));
  ui.btnSbStartMission.addEventListener('click', () => {
    if (selectedMission) launchDrop(selectedMission.startTrailId, selectedMission, false);
  });
  ui.sbBoardBtn.addEventListener('click', toggleBoard);
  ui.sbQualityBtn.addEventListener('click', () => applyQuality(qualityIdx + 1));
  ui.btnQuality.addEventListener('click', () => applyQuality(qualityIdx + 1));
  ui.sbTouchBtn.addEventListener('click', () => {
    touchMode = touchMode === 'on' ? 'off' : 'on';
    syncTouchUi();
  });

  ui.btnSandbox.addEventListener('click', enterSandbox);
  ui.btnSandboxQuick.addEventListener('click', enterSandbox);
  ui.btnSwitcher.addEventListener('click', openSwitcher);
  ui.btnSwitcherFull.addEventListener('click', openSwitcher);
  ui.btnHudMore.addEventListener('click', () => setMinimalHud(!minimalHud));
  if (ui.btnWingPin) ui.btnWingPin.addEventListener('click', () => { setArMarkersEnabled(!arMarkersEnabled); updateArTrailMarkers(); });
  if (ui.btnCamDist) ui.btnCamDist.addEventListener('click', cycleCamPreset);
  ui.btnSwClose.addEventListener('click', closeSwitcher);
  ui.btnSwResume.addEventListener('click', closeSwitcher);
  ui.btnSwRestart.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnSwSandbox.addEventListener('click', enterSandbox);
  ui.minimapCanvas.addEventListener('click', () => {
    if (minimalHud && state === 'playing') toggleFullMap();
  });
  ui.btnCam.addEventListener('click', toggleCamera);
  ui.btnBoardToggle.addEventListener('click', toggleBoard);
  ui.btnRewind.addEventListener('click', () => { phys.rewindToLastJunction(); ribbon.clear(); camRig.snap(phys); });
  ui.btnMap.addEventListener('click', toggleFullMap);
  ui.btnMapExpand.addEventListener('click', toggleFullMap);
  ui.btnFullmapClose.addEventListener('click', toggleFullMap);
  ui.btnRestart.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnAudio.addEventListener('click', () => {
    audio.unlock();
    ui.btnAudio.textContent = audio.toggleMute() ? '🔇' : '🔊';
  });

  ui.btnFinReplay.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnFinSandbox.addEventListener('click', enterSandbox);
  ui.btnFinContinue.addEventListener('click', () => { ui.finish.hidden = true; state = 'playing'; });

  ui.btnCopyShare.addEventListener('click', async () => {
    if (!latestShareToken) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const url = `${baseUrl}#g=${latestShareToken}`;
    const text = `我在「北北的大湖」3D 北大湖滑完了【${phys.activeTrail.name}】（${formatTimeTenths(phys.elapsedSec)} · 极速 ${Math.round(phys.maxSpeedReached * 3.6)} km/h${zones.trickScore > 0 ? ` · 特技 ${zones.trickScore} 分` : ''}），点链接直接和我的金橙幽灵车同屏飙一趟：${url}`;
    try {
      await navigator.clipboard.writeText(text);
      ui.shareStatus.textContent = '✓ 挑战短链与战绩文案已复制，快去群里发给雪友！';
    } catch {
      ui.shareStatus.textContent = `短链已就绪：${url.slice(0, 68)}...`;
    }
  });

  ui.btnChalAccept.addEventListener('click', () => {
    if (!pendingChallenger) return;
    ghost.setChallenger(pendingChallenger);
    selectedDropId = pendingChallenger.trailId;
    launchDrop(pendingChallenger.trailId, null, false);
  });
  ui.btnChalSandbox.addEventListener('click', () => {
    ui.chalOverlay.hidden = true;
    enterSandbox();
  });

  // 切后台自动暂停渲染与音效防手机发热
  document.addEventListener('visibilitychange', () => {
    pageHidden = document.hidden;
    if (pageHidden) audio.update(phys, false);
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    applyQuality(qualityIdx);
  });

  // 初始入口决策：#g= 短链挑战 > ?autostart=1 > 默认全山 3D 沙盘
  setProgress(100, '准备就绪！');
  ui.loading.hidden = true;
  pendingChallenger = parseChallengerFromHash();

  if (pendingChallenger) {
    enterSandbox();
    const tr = world.trails.find((t) => t.id === pendingChallenger.trailId);
    ui.chalTitle.textContent = `${pendingChallenger.nick} 向你发起【${tr?.name || pendingChallenger.trailId}】幽灵车挑战！`;
    ui.chalDesc.textContent = `TA 滑出了 ${formatTimeTenths(pendingChallenger.bestTime)}（最高时速 ${pendingChallenger.maxSpeedKmh} km/h），点击应战将同屏加载金橙色雪友幽灵车！`;
    ui.chalOverlay.hidden = false;
  } else if (params.get('autostart') === '1') {
    const startId = params.get('trail') || 'd14-qingyun';
    launchDrop(startId, null, true);
  } else {
    enterSandbox();
  }

  // 自动化全量验收探针
  window.__BEIDAHU_SIM__ = {
    getStatus: () => ({
      version: '0.8.0',
      dataVersion: world.manifest.version,
      state,
      quality: QUALITY_TIERS[qualityIdx].id,
      qualityLabel: QUALITY_TIERS[qualityIdx].label,
      terrain: sceneAnim?.getTerrainStats ? sceneAnim.getTerrainStats() : null,
      camPreset: camRig.getPreset().id,
      minimalHud,
      arMarkersEnabled,
      arMarkersCount: lastArMarkers.length,
      arMarkers: lastArMarkers,
      arDebug: lastArDebug,
      rig: riderVis.getRigInfo(),
      shadowsEnabled: Boolean(renderer.shadowMap.enabled && sunLight.castShadow),
      loadedModels: modelSlots.loadedNames,
      touchVisible: !ui.touchLayer.hidden,
      activeTrailId: phys.activeTrail.id,
      activeTrailName: phys.activeTrail.name,
      featuredCount: world.featuredTrails.length,
      inPowderZone: phys.inPowderZone,
      trickScore: zones.trickScore,
      challengerLoaded: Boolean(pendingChallenger || ghost.isChallengerActive),
      ghostVisible: ghost.ghostVisible,
      netSegments: world.netSegmentCount,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      pos: [Math.round(phys.pos.x), Math.round(phys.pos.y), Math.round(phys.pos.z)],
    }),
    inspectSummit: () => {
      touchMode = 'off';
      launchDrop('d14-qingyun', null, true);
      state = 'inspect';
      ui.touchLayer.hidden = true;
      const sp = world.summitPlaza;
      if (sp) {
        updateSunFollow(sp.x + sp.dx * 14, sp.y, sp.z + sp.dz * 14);
        const camX = sp.x - sp.dx * 13 - sp.rx * 3;
        const camZ = sp.z - sp.dz * 13 - sp.rz * 3;
        const camY = world.getHeight(camX, camZ) + 4.8;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(sp.x + sp.dx * 15 + sp.rx * 5, sp.y + 3.0, sp.z + sp.dz * 15 + sp.rz * 5);
        sceneAnim.updateAnimated(0.016, 1.2, false);
        updateHud();
        minimap.drawMini(phys, ghost);
        renderer.render(scene, camera);
      }
      return true;
    },
    openSwitcher: () => {
      openSwitcher();
      renderer.render(scene, camera);
      return state === 'switcher';
    },
    closeSwitcher: () => {
      closeSwitcher();
      renderer.render(scene, camera);
      return state === 'playing';
    },
    setQuality: async (id) => {
      const idx = QUALITY_TIERS.findIndex((q) => q.id === id);
      if (idx < 0) return false;
      applyQuality(idx);
      const q = QUALITY_TIERS[qualityIdx];
      if (sceneAnim?.setTerrainQuality) await sceneAnim.setTerrainQuality(q.terrainSegs, q.texRes);
      renderer.render(scene, camera);
      return QUALITY_TIERS[qualityIdx].id;
    },
    setMinimalHud: (flag) => {
      setMinimalHud(flag);
      return minimalHud;
    },
    setWingPinned: (flag) => {
      setArMarkersEnabled(flag);
      updateArTrailMarkers();
      return arMarkersEnabled;
    },
    setCamPreset: (id) => {
      const p = camRig.setPreset(id);
      if (ui.btnCamDist) ui.btnCamDist.textContent = `📷 机位: ${p.label}`;
      camRig.snap(phys);
      renderer.render(scene, camera);
      return p.id;
    },
    inspectRidge: () => {
      touchMode = 'off';
      launchDrop('d14-qingyun', null, true);
      phys.spawnAt(-880, 960, 1.32, 13.0);
      for (let s = 0; s < 26; s++) {
        phys.step(1 / 60, { left: false, right: true, up: false, down: false, jump: false, grab: false });
        riderVis.update(phys, world, 1 / 60);
      }
      state = 'inspect';
      ui.touchLayer.hidden = true;
      updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
      // 复现图 2 远眺南楼山与对岸雪道群山视角，验证远山 0 黑线
      camera.position.set(phys.pos.x - 4.6, phys.pos.y + 1.85, phys.pos.z - 1.5);
      camera.lookAt(phys.pos.x + 1400, phys.pos.y - 60, phys.pos.z - 380);
      camera.fov = 54;
      camera.updateProjectionMatrix();
      updateHud();
      updateArTrailMarkers();
      minimap.drawMini(phys, ghost);
      renderer.render(scene, camera);
      return true;
    },
    openSandbox: (selectId = 'd14-qingyun') => {
      selectedDropId = selectId;
      enterSandbox();
      sandbox.updateCamera(0.016);
      renderer.render(scene, camera);
      return true;
    },
    inspectDrop: (dropId, distM = 80, opts = {}) => {
      const {
        camMode = 'chase',
        board = 'snowboard',
        forceTouch = false,
        challenger = false,
        carveSteps = 22,
        poseInput = null,
        freezeFrame = false,
      } = opts;
      touchMode = forceTouch ? 'on' : 'off';
      phys.setBoardType(board);
      riderVis.setBoardType(board);
      if (challenger) {
        const tr = world.trails.find((t) => t.id === dropId) || world.heroTrail;
        ghost.seedDemoPBFromTrail(tr);
        const token = ghost.pbData?.samples
          ? encodeGhostShareToken({
              trailId: tr.id, boardType: 'snowboard', elapsedSec: ghost.pbData.bestTime,
              maxSpeedKmh: 66, nick: '阿北', samples: ghost.pbData.samples,
            })
          : null;
        if (token) {
          const decoded = decodeGhostShareToken(token, world);
          ghost.setChallenger(decoded);
          pendingChallenger = decoded;
        }
      }
      launchDrop(dropId, null, true);
      if (dropId !== 'zone-powder') {
        const tr = world.trails.find((t) => t.id === dropId) || world.heroTrail;
        const pts = tr.points;
        let accD = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
          if (accD + seg >= distM || i === pts.length - 1) {
            const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
            phys.spawnAt(a[0], a[2], yaw, 14.5);
            phys.elapsedSec = distM / 15.0 + 0.6;
            phys.runDistanceM = distM;
            break;
          }
          accD += seg;
        }
      }
      for (let s = 0; s < carveSteps; s++) {
        const stepIn = poseInput
          ? poseInput
          : { left: s >= Math.floor(carveSteps * 0.25), right: false, up: false, down: false, jump: false, grab: false };
        phys.step(1 / 60, stepIn);
        riderVis.update(phys, world, 1 / 60);
        ribbon.update(phys);
        spray.update(1 / 60, phys, 1.0);
      }
      updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
      ghost.update(0.05, phys, phys.runDistanceM);
      camRig.mode = camMode;
      camRig.snap(phys);
      riderVis.update(phys, world, 1 / 60);
      updateHud();
      updateArTrailMarkers();
      minimap.drawMini(phys, ghost);
      if (freezeFrame) state = 'inspect';
      renderer.render(scene, camera);
      return true;
    },
  };

  // 顶部高级感雪道 HUD 状态跟踪与平滑坡度采样
  const slopeNormalTmp = new THREE.Vector3();
  let smoothedSlopeDeg = 12;
  let lastHeroTrailKey = '';
  let heroSwitchTimer = null;

  function parseTrailCodeAndName(tr, inPowder) {
    if (inPowder) return { code: 'POWDER', name: '大顶子山树林粉雪区', diffKey: 'powder', diffText: '野雪粉雪区' };
    if (tr.isPark) return { code: 'PARK', name: '奥体轻量地形公园', diffKey: 'park', diffText: '单双板公园' };
    const raw = (tr.name || '').trim();
    const m = raw.match(/^([A-Z]\d+[A-Z]?)\s+(.+)$/);
    const code = m ? m[1] : (tr.code && tr.code !== raw ? tr.code : '');
    const name = m ? m[2] : raw;
    const diffKey = tr.difficulty === 'easy' ? 'easy' : tr.difficulty === 'advanced' ? 'advanced' : 'intermediate';
    const diffText = tr.difficulty === 'easy' ? '初级绿道' : tr.difficulty === 'advanced' ? '高级黑道' : '中级蓝道';
    return { code, name, diffKey, diffText };
  }

  function triggerHeroTrailSwitch() {
    ui.hudTrailHero.classList.remove('is-switching');
    void ui.hudTrailHero.offsetWidth;
    ui.hudTrailHero.classList.add('is-switching');
    if (heroSwitchTimer) clearTimeout(heroSwitchTimer);
    heroSwitchTimer = setTimeout(() => {
      ui.hudTrailHero.classList.remove('is-switching');
    }, 1050);
  }

  // V0.8 3D 世界空间 AR 悬浮雪道标系统（直接投影并钉在前方可拐入/可见雪道正上方）
  const AR_POOL_SIZE = 4;
  const arSlots = [];
  if (ui.arTrailLayer) {
    ui.arTrailLayer.innerHTML = '';
    for (let i = 0; i < AR_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'ar-pin ar-pin--intermediate';
      el.hidden = true;
      el.innerHTML = `
        <div class="ar-card">
          <div class="ar-card__top">
            <i class="tw-dot tw-dot--intermediate"></i>
            <span class="ar-code"></span>
            <strong class="ar-name"></strong>
            <span class="ar-dist"></span>
          </div>
          <div class="ar-card__detail"></div>
        </div>
        <div class="ar-stem"></div>
        <div class="ar-anchor"></div>
      `;
      ui.arTrailLayer.appendChild(el);
      arSlots.push({
        el,
        dot: el.querySelector('.tw-dot'),
        code: el.querySelector('.ar-code'),
        name: el.querySelector('.ar-name'),
        dist: el.querySelector('.ar-dist'),
        detail: el.querySelector('.ar-card__detail'),
      });
    }
  }

  let lastArMarkers = [];
  let lastArDebug = { totalBranches: 0, rejectedDist: 0, rejectedCone: 0, rejectedOccluded: 0, rejectedScreen: 0, rejectedOverlap: 0 };
  const _arCamFwd = new THREE.Vector3();
  const _arProj = new THREE.Vector3();
  const _arToPt = new THREE.Vector3();

  function resolveTrailForBranch(br, currentTrail) {
    const lbl = br.label || '';
    const codeMatch = lbl.match(/\b([A-Z]\d+[A-Z]?)\b/);
    if (codeMatch) {
      const code = codeMatch[1];
      const found = world.trails.find(
        (t) => t.code === code || t.id.startsWith(code.toLowerCase()) || (t.name && t.name.startsWith(code))
      );
      if (found) return found;
    }
    if (lbl.includes('地形公园')) return world.trails.find((t) => t.isPark) || null;
    if (lbl.includes('星光')) return world.trails.find((t) => t.id === 'xingguang') || null;
    if (lbl.includes('阳光')) return world.trails.find((t) => t.id === 'yangguang') || null;
    if (br.dir === 'straight' && currentTrail) return currentTrail;
    return null;
  }

  /**
   * 门禁 1 辅助：沿真连通岔口支道前进 15–25m 取真实入口地表锚点（紧贴 terrainY + 0.35m，不漂浮不插坡）
   */
  function sampleBranchEntryPoint(tr, junc, br) {
    if (tr && tr.points && tr.points.length >= 2) {
      let bestI = 0, bestD = Infinity;
      for (let i = 0; i < tr.points.length; i++) {
        const d = Math.hypot(tr.points[i][0] - junc.x, tr.points[i][2] - junc.z);
        if (d < bestD) { bestD = d; bestI = i; }
      }
      // 若最近点本身已偏离岔口过远（>45m），说明该折线起点未接在岔口处，改用岔口实测方向偏移 20m
      if (bestD <= 45) {
        let accD = 0;
        let targetIdx = bestI;
        for (let i = bestI + 1; i < tr.points.length; i++) {
          accD += Math.hypot(tr.points[i][0] - tr.points[i - 1][0], tr.points[i][2] - tr.points[i - 1][2]);
          targetIdx = i;
          if (accD >= 20) break;
        }
        const p = tr.points[targetIdx];
        const py = world.getHeight(p[0], p[2]);
        return [p[0], py, p[2]];
      }
    }
    const rx = -(junc.dz || -1), rz = junc.dx || 0;
    const sideSign = br.dir === 'left' ? -1 : br.dir === 'right' ? 1 : 0;
    const ax = junc.x + rx * sideSign * 20 + (junc.dx || 0) * 18;
    const az = junc.z + rz * sideSign * 20 + (junc.dz || -1) * 18;
    return [ax, world.getHeight(ax, az), az];
  }

  /**
   * 门禁 4：真实地形高度场视线遮挡检测（18 点射线采样，只要被前方山坡/翻坎/山脊遮挡立刻隐藏，杜绝穿山透视）
   */
  function hasTerrainLineOfSight(camPos, tx, ty, tz) {
    const SAMPLES = 18;
    for (let s = 0; s < SAMPLES; s++) {
      const t = 0.06 + (s / (SAMPLES - 1)) * 0.88; // t = 0.06 .. 0.94
      const rx = camPos.x + (tx - camPos.x) * t;
      const ry = camPos.y + (ty - camPos.y) * t;
      const rz = camPos.z + (tz - camPos.z) * t;
      if (ry < world.getHeight(rx, rz) + 0.65) {
        return false;
      }
    }
    return true;
  }

  function buildArMeta(tr, br, anchorGround, distM, priority) {
    const levelKey = tr?.isPark ? 'park' : (br?.level || tr?.difficulty || 'intermediate');
    const rawName = (tr?.name || (br?.label || '').replace(/^[⚠★⚡]\s*/, '').replace(/\s*\([^)]*\)/g, '')).trim();
    const m = rawName.match(/^([A-Z]\d+[A-Z]?)\s+(.+)$/);
    const code = m ? m[1] : (tr?.code && tr.code !== rawName ? tr.code : '');
    const name = m ? m[2] : rawName;
    const lenM = tr?.lengthM || 1400;
    const dropM = tr?.verticalDrop || Math.round(lenM * (levelKey === 'advanced' ? 0.27 : levelKey === 'easy' ? 0.12 : 0.19));
    const slopePct = Math.max(6, Math.min(42, Math.round((dropM / Math.max(100, lenM)) * 100)));
    const destRaw = (tr?.targetBase || br?.dest || '奥体中心').replace(/^Base-\d\s*·\s*/, '');
    const detailText = tr
      ? `坡 ${slopePct}% · ${(lenM / 1000).toFixed(1)}km · 往${destRaw}`
      : destRaw;
    return {
      key: tr?.id || `${code}:${name}`,
      levelKey,
      code,
      name: name || '支道',
      distM: Math.round(distM),
      detail: detailText,
      anchorGround,
      priority,
    };
  }

  function updateArTrailMarkers() {
    if (!ui.arTrailLayer) return;
    const dbg = { totalBranches: 0, rejectedDist: 0, rejectedCone: 0, rejectedOccluded: 0, rejectedScreen: 0, rejectedOverlap: 0 };
    if (!arMarkersEnabled || (state !== 'playing' && state !== 'inspect') || ui.hud.hidden) {
      ui.arTrailLayer.hidden = true;
      lastArMarkers = [];
      lastArDebug = dbg;
      return;
    }
    ui.arTrailLayer.hidden = false;

    const w = window.innerWidth, h = window.innerHeight;
    camera.getWorldDirection(_arCamFwd);
    camera.updateMatrixWorld();

    const curTrail = phys.currentTrail;
    const activeTrailId = phys.activeTrail?.id || curTrail?.id;
    const riderFwdX = Math.sin(phys.heading);
    const riderFwdZ = Math.cos(phys.heading);

    // 门禁 1：只从当前所在雪道前方最近 1–2 个真实连通分岔口提取可切入分支（彻底禁止全山无差别扫描）
    const upcomingJuncs = [];
    for (const j of world.junctions || []) {
      const matchesCurrent =
        (curTrail && j.trailId === curTrail.id) ||
        (activeTrailId && j.trailId === activeTrailId);
      if (!matchesCurrent) continue;
      const dx = j.x - phys.pos.x;
      const dz = j.z - phys.pos.z;
      const distToJ = Math.hypot(dx, dz);
      if (distToJ < 12 || distToJ > 245) continue;
      // 必须在滑行前进方向前方
      if (dx * riderFwdX + dz * riderFwdZ <= 0) continue;
      upcomingJuncs.push({ j, distToJ });
    }
    upcomingJuncs.sort((a, b) => a.distToJ - b.distToJ);
    const nearJuncs = upcomingJuncs.slice(0, 2);

    const candidates = [];
    const seenKeys = new Set();

    for (const { j } of nearJuncs) {
      for (const br of j.branches || []) {
        if (br.dir === 'straight') continue;
        const tr = resolveTrailForBranch(br, curTrail);
        if (tr && curTrail && tr.id === curTrail.id) continue;
        dbg.totalBranches++;

        const ground = sampleBranchEntryPoint(tr, j, br);
        const ax = ground[0], ay = ground[1], az = ground[2];
        const dx = ax - phys.pos.x, dz = az - phys.pos.z;
        const dist = Math.hypot(dx, dz);

        // 门禁 2：严格距离窗口 25m ~ 220m（彻底消灭 >220m 远标）
        if (dist < 25 || dist > 220) {
          dbg.rejectedDist++;
          continue;
        }

        // 门禁 3a：正前方 ±50° 视野锥过滤（cos 50° ≈ 0.6428）
        const hDot = (dx * riderFwdX + dz * riderFwdZ) / Math.max(0.001, dist);
        _arToPt.set(ax - camera.position.x, (ay + 2.2) - camera.position.y, az - camera.position.z).normalize();
        const camDot = _arToPt.dot(_arCamFwd);
        if (hDot < 0.64 || camDot < 0.64) {
          dbg.rejectedCone++;
          continue;
        }

        // 门禁 4：18 点地形高度场视线遮挡检测（被前坡、翻坎或山脊挡住即刻隐藏，严禁穿山透视）
        if (!hasTerrainLineOfSight(camera.position, ax, ay + 2.2, az)) {
          dbg.rejectedOccluded++;
          continue;
        }

        const meta = buildArMeta(tr, br, ground, dist, 1000 - dist);
        if (seenKeys.has(meta.key)) continue;
        seenKeys.add(meta.key);
        candidates.push(meta);
      }
    }

    candidates.sort((a, b) => b.priority - a.priority);

    // 门禁 3b + 门禁 5：屏幕安全内框（横 10%~90%、纵 14%~76%）+ 同屏最多 2 个 + 严格 >=20px 防重叠互斥
    const placed = [];
    for (const cand of candidates) {
      if (placed.length >= 2) break;
      const [ax, ay, az] = cand.anchorGround;
      // 垂直引导光针底部锚点精准贴在真实地表 terrainY + 0.35m
      _arProj.set(ax, ay + 0.35, az).project(camera);
      if (_arProj.z >= 1 || _arProj.z < -1) {
        dbg.rejectedScreen++;
        continue;
      }
      const sx = (_arProj.x * 0.5 + 0.5) * w;
      const sy = (-_arProj.y * 0.5 + 0.5) * h;

      const isFar = cand.distM > 175;
      const stemH = isFar ? 44 : 56;
      const cardH = isFar ? 32 : 50;
      const cardHalfW = isFar ? 78 : 112;
      const topY = sy - stemH - cardH;

      // 严格屏幕安全内框（横 10%~90%，纵 14%~76%）+ 顶部中央胶囊/底部速度/右下小地图/主角中心安全隔离
      if (
        sx < w * 0.10 || sx > w * 0.90 ||
        sy < h * 0.14 || sy > h * 0.76 ||
        topY < Math.max(88, h * 0.12) ||
        (sx > w - 215 && sy > h - 245) ||
        (sx < 265 && sy > h - 145) ||
        (Math.abs(sx - w * 0.5) < 76 && sy > h * 0.52)
      ) {
        dbg.rejectedScreen++;
        continue;
      }

      // 门禁 5：任意两个 AR 标包围盒至少保留 20px 净空，绝不上下叠罗汉
      let collided = false;
      for (const prev of placed) {
        const horizGap = Math.abs(sx - prev.sx) - (cardHalfW + prev.cardHalfW);
        const vertGap = Math.max(topY - (prev.topY + prev.cardH), prev.topY - (topY + cardH));
        if (horizGap < 20 && vertGap < 20) {
          collided = true;
          break;
        }
      }
      if (collided) {
        dbg.rejectedOverlap++;
        continue;
      }

      // 门禁 2 平滑淡入淡出：180–220m 淡入 (0→1)，25–45m 淡出 (0→1)
      let alpha = 1.0;
      if (cand.distM > 180) alpha = Math.max(0, Math.min(1, (220 - cand.distM) / 40));
      else if (cand.distM < 45) alpha = Math.max(0, Math.min(1, (cand.distM - 25) / 20));
      if (alpha <= 0.04) {
        dbg.rejectedDist++;
        continue;
      }

      placed.push({ ...cand, sx, sy, topY, stemH, cardH, cardHalfW, isFar, alpha });
    }

    lastArDebug = dbg;
    lastArMarkers = placed.map((p) => ({
      key: p.key,
      code: p.code,
      name: p.name,
      distM: p.distM,
      sx: Math.round(p.sx),
      sy: Math.round(p.sy),
      opacity: +p.alpha.toFixed(2),
      isFar: p.isFar,
    }));

    for (let i = 0; i < arSlots.length; i++) {
      const slot = arSlots[i];
      const item = placed[i];
      if (!item) {
        slot.el.hidden = true;
        continue;
      }
      slot.el.hidden = false;
      slot.el.className = `ar-pin ar-pin--${item.levelKey}${item.isFar ? ' is-far' : ' is-near'}`;
      slot.dot.className = `tw-dot tw-dot--${item.levelKey === 'lift' ? 'intermediate' : item.levelKey}`;
      slot.code.hidden = !item.code;
      slot.code.textContent = item.code;
      slot.name.textContent = item.name;
      slot.dist.textContent = `${item.distM}m`;
      slot.detail.textContent = item.detail;
      slot.el.style.setProperty('--stem-h', `${item.stemH}px`);
      slot.el.style.transform = `translate3d(${item.sx.toFixed(1)}px, ${item.sy.toFixed(1)}px, 0) translate(-50%, calc(-100% + 4.5px))`;
      slot.el.style.opacity = String(+item.alpha.toFixed(2));
    }
  }

  function updateTriwingHud(slopeDisplay, tr, destText) {
    const info = parseTrailCodeAndName(tr, phys.inPowderZone);
    const hasOffTrail = Boolean(phys.offTrailHint);
    const isMissionWrong = hasOffTrail && activeMission && !activeMission.highlightTrailIds.includes(tr?.id);

    // 顶部居中极简通透冰玻主道胶囊（切道扫光动效 + 实时坡度与落点）
    const heroKey = `${info.diffKey}:${info.code}:${info.name}:${hasOffTrail ? 'off' : 'on'}`;
    if (heroKey !== lastHeroTrailKey) {
      const isSubsequent = lastHeroTrailKey !== '';
      lastHeroTrailKey = heroKey;
      ui.hudTrailHero.className = `tw-center tw-center--${info.diffKey}${hasOffTrail ? ' is-alert' : ''}`;
      ui.hudHeroShape.className = `tw-dot tw-dot--${info.diffKey}`;
      ui.hudHeroCode.hidden = !info.code;
      ui.hudHeroSep.hidden = !info.code;
      ui.hudHeroCode.textContent = hasOffTrail ? (info.code || '支道') : info.code;
      ui.hudHeroName.textContent = hasOffTrail ? `已进入 ${info.name}` : info.name;
      if (isSubsequent) triggerHeroTrailSwitch();
    }

    if (hasOffTrail) {
      const shortBase = (phys.offTrailHint.targetBase || destText).replace(/^Base-\d\s*·\s*/, '');
      ui.hudHeroMeta.textContent = isMissionWrong
        ? `${activeMission.offRouteHint}`
        : `将滑向「${shortBase}」 · 坡度 ${slopeDisplay}° · 按 R 退回上一路口`;
    } else if (phys.upcomingJunction) {
      const j = phys.upcomingJunction.junction;
      ui.hudHeroMeta.textContent = `实时坡度 ${slopeDisplay}° · 距 ${j.code} ${j.name.split('（')[0]} ${phys.upcomingJunction.distM}m`;
    } else {
      const shortBase = destText.replace(/^Base-\d\s*·\s*/, '');
      ui.hudHeroMeta.textContent = `${info.diffText} · 实时坡度 ${slopeDisplay}° · 往 ${shortBase}`;
    }

    // 岔口接近进度细条
    if (phys.upcomingJunction) {
      ui.twProg.hidden = false;
      const pct = Math.max(6, Math.min(100, Math.round((1 - phys.upcomingJunction.distM / 265) * 100)));
      ui.twProgFill.style.width = `${pct}%`;
    } else {
      ui.twProg.hidden = true;
    }
  }

  // 帧率监控（连续 3 秒 <25fps 自动降级省电模式）
  let lowFpsSec = 0;
  const FIXED_DT = 1 / 60;
  let acc = 0, lastTs = performance.now(), hudAcc = 0, elapsedAnim = 0;

  function updateHud() {
    const spdKmh = Math.round(phys.speed * 3.6);
    const dropM = Math.round(phys.verticalDrop);
    ui.hudSpeed.textContent = String(spdKmh);
    ui.hudMiniSpeed.textContent = String(spdKmh);
    ui.hudElev.textContent = `${Math.round(phys.pos.y)} m`;
    ui.hudDrop.textContent = `${dropM} m`;
    ui.hudMiniDrop.textContent = `↓ -${dropM} m`;
    ui.hudTime.textContent = formatTime(phys.elapsedSec);

    let stanceText = '顺畅滑行';
    if (phys.crashTimer > 0) stanceText = '摔倒起身';
    else if (zones.isJibbing) stanceText = '箱子道具';
    else if (phys.isGrabbing) stanceText = '空中抓板';
    else if (!phys.grounded) stanceText = '腾空飞跃';
    else if (phys.inPowderZone) stanceText = '深粉冲浪';
    else if (phys.brakeAmount > 0.4) stanceText = '横板搓雪';
    else if (phys.tuckAmount > 0.4) stanceText = '抱团俯冲';
    else if (phys.carveIntensity > 0.35) stanceText = '立刃走刃';
    ui.hudStance.textContent = stanceText;
    ui.hudMiniStance.textContent = stanceText;

    ui.touchBtnJump.textContent = phys.grounded ? '跳 / 抓板' : '✋ 抓板';

    // 实时地形坡度角平滑计算
    world.getNormal(phys.pos.x, phys.pos.z, slopeNormalTmp);
    const rawSlopeDeg = Math.acos(Math.max(0, Math.min(1, slopeNormalTmp.y))) * (180 / Math.PI);
    smoothedSlopeDeg = smoothedSlopeDeg * 0.72 + rawSlopeDeg * 0.28;
    const slopeDisplay = Math.max(2, Math.round(smoothedSlopeDeg));

    const tr = phys.currentTrail;
    if (tr) {
      ui.hudTrailName.textContent = phys.inPowderZone ? '🌲 大顶子山树林粉雪区' : tr.name;
      const destText = phys.inPowderZone ? '自然汇回 D14 / D9' : tr.targetBase;
      ui.hudTrailDest.textContent = `去向：${destText}`;
      const dotCls = phys.inPowderZone
        ? 'level-dot--powder'
        : tr.difficulty === 'easy'
        ? 'level-dot--green'
        : tr.difficulty === 'advanced'
        ? 'level-dot--black'
        : 'level-dot--blue';
      ui.hudTrailDot.className = `level-dot ${dotCls}`;

      updateTriwingHud(slopeDisplay, tr, destText);
    }

    const endPt = phys.activeTrail.points[phys.activeTrail.points.length - 1];
    const distToEnd = Math.hypot(phys.pos.x - endPt[0], phys.pos.z - endPt[2]);
    const distLabel = distToEnd >= 1000 ? `${(distToEnd / 1000).toFixed(2)} km` : `${Math.round(distToEnd)} m`;
    ui.hudDistLeft.textContent = `距终点 ${distLabel}`;
    ui.hudMiniDist.textContent = `剩 ${distLabel}`;

    ui.hudPowderBadge.hidden = !phys.inPowderZone;
    ui.hudTrickScore.hidden = zones.trickScore <= 0 && !phys.activeTrail.isPark;
    ui.hudTrickScore.textContent = `⚡ 特技 ${zones.trickScore}`;

    if (zones.lastEventTimer > 0) {
      ui.trickToast.hidden = false;
      ui.trickToast.textContent = zones.lastEventText;
    } else {
      ui.trickToast.hidden = true;
    }

    if (ghost.ghostVisible) {
      ui.hudGhostSplit.hidden = false;
      if (ghost.splitDeltaSec !== null) {
        const d = ghost.splitDeltaSec;
        ui.hudGhostSplit.textContent = `👻 ${ghost.ghostLabel} ${d <= 0 ? '' : '+'}${d.toFixed(1)}s`;
        ui.hudGhostSplit.className = `mini-chip ${d <= 0 ? 'mini-chip--ahead' : 'mini-chip--behind'}`;
      } else {
        ui.hudGhostSplit.textContent = `👻 ${ghost.ghostLabel} 同屏竞速`;
        ui.hudGhostSplit.className = 'mini-chip mini-chip--ghost';
      }
    } else {
      ui.hudGhostSplit.hidden = true;
    }

    // 顶部横幅仅在触碰防护网时轻显（岔口预告与切道提醒已由风格 A 三翼 HUD 统一承接，避免重复叠加）
    if (phys.netBounceTimer > 0) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      ui.hudBannerTag.textContent = '🟠 触碰雪道防护拦网 · 已弹性缓冲回道';
      ui.hudBannerText.textContent = '顺着透光防护网保持在压雪道内滑行，切道请走前方岔口开口！';
      ui.hudBannerBranches.innerHTML = '';
    } else {
      ui.hudBanner.hidden = true;
    }

    if (phys.finished && !finishShown) {
      finishShown = true;
      state = 'finished';
      ui.touchLayer.hidden = true;
      const pbRes = ghost.finishRun(phys, phys.runDistanceM);
      latestShareToken = pbRes.shareToken;
      ui.finish.hidden = false;
      ui.finBadge.textContent = `${phys.activeTrail.name} → ${phys.finishBase}`;
      ui.finPbBadge.hidden = !pbRes.isNewPB;
      ui.finTitle.textContent = pbRes.isNewPB ? '冲线成功 · 创造新纪录！' : '冲线完成！';
      ui.finSub.textContent = activeMission
        ? `任务「${activeMission.name}」结束，终点落点：${phys.finishBase}。`
        : '轨迹已保存为历史最佳幽灵车，还可一键复制短链邀请雪友同屏应战！';
      ui.finTime.textContent = formatTimeTenths(phys.elapsedSec);
      ui.finMaxSpd.textContent = `${Math.round(phys.maxSpeedReached * 3.6)} km/h`;
      ui.finDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
      ui.finTrick.textContent = String(zones.trickScore);
      ui.finPbDelta.textContent = pbRes.deltaSec === null ? '已存幽灵车' : `${pbRes.deltaSec <= 0 ? '' : '+'}${pbRes.deltaSec.toFixed(1)}s`;
      ui.finRouteChain.innerHTML = phys.routeChain
        .map((step, i) => `${i > 0 ? '<span class="route-arrow">→</span>' : ''}<span class="route-node">${step}</span>`)
        .join('');
      ui.shareBox.hidden = !latestShareToken;
      ui.shareStatus.textContent = `已生成 ${latestShareToken ? latestShareToken.length : 0} 字符紧凑挑战短链，发群里直接同屏飙车！`;
      minimap.drawFinishReplay(ui.finReplayCanvas, phys);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (pageHidden) { lastTs = now; return; }
    const rawDt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
    lastTs = now;
    elapsedAnim += rawDt;

    if (state === 'playing') {
      // 移动端低帧率自动降级（连续 3s <25fps 自动降一档至省电画质）
      if (isTouchDevice && rawDt > 0.04 && qualityIdx < QUALITY_TIERS.length - 1) {
        lowFpsSec += rawDt;
        if (lowFpsSec >= 3.0) {
          lowFpsSec = 0;
          applyQuality(qualityIdx + 1);
        }
      } else {
        lowFpsSec = Math.max(0, lowFpsSec - rawDt);
      }

      acc += rawDt;
      while (acc >= FIXED_DT) {
        const merged = getMergedInput();
        phys.step(FIXED_DT, merged);
        jumpQueued = false;
        acc -= FIXED_DT;
      }
      riderVis.update(phys, world, rawDt);
      updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
      ribbon.update(phys);
      spray.update(rawDt, phys, QUALITY_TIERS[qualityIdx].particleScale);
      ghost.update(rawDt, phys, phys.runDistanceM);
      camRig.update(rawDt, phys, world);
      updateArTrailMarkers();
      audio.update(phys, true);

      hudAcc += rawDt;
      if (hudAcc >= 0.08) {
        hudAcc = 0;
        updateHud();
        minimap.drawMini(phys, ghost);
      }
    } else {
      audio.update(phys, false);
      if (state === 'sandbox' || state === 'swoop') {
        sandbox.updateCamera(rawDt);
      }
    }

    sceneAnim.updateAnimated(rawDt, elapsedAnim, true);
    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

init();
