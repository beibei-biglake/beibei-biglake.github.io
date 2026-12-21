import * as THREE from '../vendor/three.module.min.js';
import { loadBeidahuWorld, buildBeidahuSceneObjects } from './terrain.js';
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

function createSkyDome() {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#1d5fa7');
  g.addColorStop(0.45, '#68b0eb');
  g.addColorStop(0.72, '#cce6fb');
  g.addColorStop(1.0, '#eaf4fc');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 16, 256);
  return new THREE.Mesh(
    new THREE.SphereGeometry(5800, 24, 16),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

const QUALITY_TIERS = [
  { id: 'high', label: '高画质', dprCap: 1.75, particleScale: 1.0, fogDensity: 0.00031 },
  { id: 'med', label: '中画质', dprCap: 1.25, particleScale: 0.7, fogDensity: 0.00035 },
  { id: 'low', label: '省电', dprCap: 1.0, particleScale: 0.45, fogDensity: 0.00044 },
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

  let qualityIdx = 0;
  function applyQuality(idx) {
    qualityIdx = (idx + QUALITY_TIERS.length) % QUALITY_TIERS.length;
    const q = QUALITY_TIERS[qualityIdx];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dprCap));
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (scene?.fog) scene.fog.density = q.fogDensity;
    ui.sbQualityBtn.textContent = `画质: ${q.label}`;
    ui.btnQuality.textContent = q.label;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bcdf5);
  scene.fog = new THREE.FogExp2(0xcde5fa, 0.00031);
  scene.add(createSkyDome());
  ui.wrap.appendChild(renderer.domElement);
  applyQuality(0);

  scene.add(new THREE.HemisphereLight(0xd9edff, 0x5c82ad, 0.86));
  const sunLight = new THREE.DirectionalLight(0xfff4df, 1.56);
  sunLight.position.set(1900, 1350, 2000);
  scene.add(sunLight);
  const fillLight = new THREE.DirectionalLight(0x7cb9f8, 0.42);
  fillLight.position.set(-1600, 850, -1400);
  scene.add(fillLight);

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.6, 7200);

  let world;
  try {
    world = await loadBeidahuWorld('../data/sim/beidahu', setProgress);
  } catch (err) {
    ui.loadingStatus.textContent = `地形数据加载失败：${err.message}`;
    return;
  }

  ui.hudAttr.textContent = world.manifest.attribution;
  const sceneAnim = buildBeidahuSceneObjects(scene, world, setProgress);

  setProgress(97, '初始化全山 3D 沙盘、粉雪公园与幽灵车系统...');
  const zones = new SpecialZonesSystem(scene, world);
  const phys = new SkiPhysics(world);
  phys.specialZones = zones;

  const riderVis = new RiderVisuals(scene);
  const ribbon = new TrailRibbon(scene);
  const spray = new SnowSprayParticles(scene, 360);
  const camRig = new DualCameraRig(camera);
  const audio = new ProceduralSkiAudio();
  const minimap = new TopoMinimap($('minimap-canvas'), $('fullmap-canvas'), world);
  const ghost = new GhostSystem(scene);

  let state = 'sandbox'; // sandbox | swoop | playing | fullmap | finished
  let selectedDropId = 'd14-qingyun';
  let selectedMission = world.manifest.missions?.[0] || null;
  let activeMission = null;
  let finishShown = false;
  let latestShareToken = null;
  let pageHidden = false;

  // 触控模式：触屏设备或 URL ?touch=1 自动启用，也支持 PC 手动预览
  const params = new URLSearchParams(window.location.search);
  const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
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
    ui.sandboxUi.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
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
      ui.hud.hidden = false;
      syncTouchUi();
      return;
    }

    // 计算起滑追尾相机落点，平滑俯冲
    const fwdX = Math.sin(phys.heading), fwdZ = Math.cos(phys.heading);
    const destPos = new THREE.Vector3(phys.pos.x - fwdX * 13, phys.pos.y + 5.8, phys.pos.z - fwdZ * 13);
    const destLook = new THREE.Vector3(phys.pos.x + fwdX * 18, phys.pos.y + 1.2, phys.pos.z + fwdZ * 18);
    state = 'swoop';
    sandbox.swoopTo(destPos, destLook, () => {
      camRig.snap(phys);
      state = 'playing';
      ui.hud.hidden = false;
      syncTouchUi();
    });
  }

  function enterSandbox() {
    state = 'sandbox';
    ui.hud.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.touchLayer.hidden = true;
    ui.sandboxUi.hidden = false;
    sandbox.enter(selectedDropId);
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
    if (e.code === 'Escape' && state === 'fullmap') { e.preventDefault(); toggleFullMap(); return; }
    if (state !== 'playing') return;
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
      version: world.manifest.version,
      state,
      quality: QUALITY_TIERS[qualityIdx].id,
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
    openSandbox: (selectId = 'd14-qingyun') => {
      selectedDropId = selectId;
      enterSandbox();
      sandbox.updateCamera(0.016);
      renderer.render(scene, camera);
      return true;
    },
    inspectDrop: (dropId, distM = 80, opts = {}) => {
      const { camMode = 'chase', board = 'snowboard', forceTouch = false, challenger = false } = opts;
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
        let acc = 0;
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i];
          const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
          if (acc + seg >= distM || i === pts.length - 1) {
            const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
            phys.spawnAt(a[0], a[2], yaw, 12.5);
            phys.elapsedSec = distM / 15.0 + 0.6;
            phys.runDistanceM = distM;
            break;
          }
          acc += seg;
        }
      }
      for (let s = 0; s < 12; s++) {
        phys.step(1 / 60, { left: s > 6, right: false, up: false, down: false, jump: false, grab: false });
        ribbon.update(phys);
      }
      ghost.update(0.05, phys, phys.runDistanceM);
      camRig.mode = camMode;
      camRig.snap(phys);
      riderVis.update(phys, world);
      updateHud();
      minimap.drawMini(phys, ghost);
      renderer.render(scene, camera);
      return true;
    },
  };

  // 帧率监控（连续 3 秒 <25fps 自动降级省电模式）
  let lowFpsSec = 0;
  const FIXED_DT = 1 / 60;
  let acc = 0, lastTs = performance.now(), hudAcc = 0, elapsedAnim = 0;

  function updateHud() {
    ui.hudSpeed.textContent = String(Math.round(phys.speed * 3.6));
    ui.hudElev.textContent = `${Math.round(phys.pos.y)} m`;
    ui.hudDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
    ui.hudTime.textContent = formatTime(phys.elapsedSec);

    if (phys.crashTimer > 0) ui.hudStance.textContent = '摔倒起身';
    else if (zones.isJibbing) ui.hudStance.textContent = '箱子道具';
    else if (phys.isGrabbing) ui.hudStance.textContent = '空中抓板';
    else if (!phys.grounded) ui.hudStance.textContent = '腾空飞跃';
    else if (phys.inPowderZone) ui.hudStance.textContent = '深粉冲浪';
    else if (phys.brakeAmount > 0.4) ui.hudStance.textContent = '横板搓雪';
    else if (phys.tuckAmount > 0.4) ui.hudStance.textContent = '抱团俯冲';
    else if (phys.carveIntensity > 0.35) ui.hudStance.textContent = '立刃走刃';
    else ui.hudStance.textContent = '顺畅滑行';

    ui.touchBtnJump.textContent = phys.grounded ? '跳 / 抓板' : '✋ 抓板';

    const tr = phys.currentTrail;
    if (tr) {
      ui.hudTrailName.textContent = phys.inPowderZone ? '🌲 大顶子山树林粉雪区' : tr.name;
      ui.hudTrailDest.textContent = `去向：${phys.inPowderZone ? '自然汇回 D14 / D9' : tr.targetBase}`;
      const dotCls = phys.inPowderZone
        ? 'level-dot--powder'
        : tr.difficulty === 'easy'
        ? 'level-dot--green'
        : tr.difficulty === 'advanced'
        ? 'level-dot--black'
        : 'level-dot--blue';
      ui.hudTrailDot.className = `level-dot ${dotCls}`;
    }

    const endPt = phys.activeTrail.points[phys.activeTrail.points.length - 1];
    const distToEnd = Math.hypot(phys.pos.x - endPt[0], phys.pos.z - endPt[2]);
    ui.hudDistLeft.textContent = distToEnd >= 1000 ? `距终点 ${(distToEnd / 1000).toFixed(2)} km` : `距终点 ${Math.round(distToEnd)} m`;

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

    // 顶部横幅（拦网缓冲 / 任务偏航 / 支道语义提示 / 岔口预告）
    if (phys.netBounceTimer > 0) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      ui.hudBannerTag.textContent = '🟠 触碰雪道防护拦网 · 已弹性缓冲回道';
      ui.hudBannerText.textContent = '顺着橙红防护网保持在压雪道内滑行，切道请走前方岔口开口！';
      ui.hudBannerBranches.innerHTML = '';
    } else if (phys.offTrailHint) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      const isMissionWrong = activeMission && !activeMission.highlightTrailIds.includes(phys.currentTrail?.id);
      ui.hudBannerTag.textContent = isMissionWrong
        ? `📍 任务偏航 · 已切入 ${phys.offTrailHint.trailName}`
        : `📍 已切入 ${phys.offTrailHint.trailName}`;
      ui.hudBannerText.textContent = isMissionWrong
        ? activeMission.offRouteHint
        : `将滑向「${phys.offTrailHint.targetBase}」；按 R 可秒回上一岔口！`;
      ui.hudBannerBranches.innerHTML = '';
    } else if (phys.upcomingJunction) {
      const { junction: j, distM } = phys.upcomingJunction;
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.toggle('is-warn', Boolean(j.isWarningGate));
      ui.hudBannerTag.textContent = `前方 ${distM}m · ${j.code} ${j.name}`;
      ui.hudBannerText.textContent = j.hudHint;
      const dirIcon = { straight: '⬇', right: '➡', left: '⬅' };
      ui.hudBannerBranches.innerHTML = j.branches
        .map((br) => {
          const cls = br.level === 'advanced' ? 'branch-tag branch-tag--warn' : br.recommended ? 'branch-tag branch-tag--rec' : 'branch-tag';
          return `<span class="${cls}">${dirIcon[br.dir] || '⬇'} ${br.label}</span>`;
        })
        .join('');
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
      // 移动端低帧率自动降级（连续 3s <25fps 自动切省电画质）
      if (isTouchDevice && rawDt > 0.04 && qualityIdx < 2) {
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
      riderVis.update(phys, world);
      ribbon.update(phys);
      spray.update(rawDt, phys, QUALITY_TIERS[qualityIdx].particleScale);
      ghost.update(rawDt, phys, phys.runDistanceM);
      camRig.update(rawDt, phys, world);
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
