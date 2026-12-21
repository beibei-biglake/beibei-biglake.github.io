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

const $ = (id) => document.getElementById(id);

const ui = {
  wrap: $('canvas-wrap'),
  loading: $('loading-overlay'),
  loadingStatus: $('loading-status'),
  loadingFill: $('loading-fill'),
  loadingMeta: $('loading-meta'),
  briefing: $('briefing-overlay'),
  hud: $('hud'),
  fullmap: $('fullmap-overlay'),
  finish: $('finish-overlay'),

  hudTrailDot: $('hud-trail-dot'),
  hudTrailName: $('hud-trail-name'),
  hudTrailDest: $('hud-trail-dest'),
  hudJuncCount: $('hud-junc-count'),
  hudDistLeft: $('hud-dist-left'),
  hudGoalBadge: $('hud-goal-badge'),
  hudBanner: $('hud-banner'),
  hudBannerTag: $('hud-banner-tag'),
  hudBannerText: $('hud-banner-text'),
  hudBannerBranches: $('hud-banner-branches'),
  hudSpeed: $('hud-speed'),
  hudStance: $('hud-stance'),
  hudElev: $('hud-elev'),
  hudDrop: $('hud-drop'),
  hudTime: $('hud-time'),
  hudAttr: $('hud-attribution'),

  btnStart: $('btn-start-run'),
  btnCam: $('btn-cam'),
  btnBoardToggle: $('btn-board-toggle'),
  btnRewind: $('btn-rewind'),
  btnMap: $('btn-map'),
  btnMapExpand: $('btn-map-expand'),
  btnFullmapClose: $('btn-fullmap-close'),
  btnRestart: $('btn-restart'),
  btnAudio: $('btn-audio'),
  btnFinReplay: $('btn-fin-replay'),
  btnFinBriefing: $('btn-fin-briefing'),
  btnFinContinue: $('btn-fin-continue'),

  finBadge: $('finish-badge'),
  finTitle: $('finish-title'),
  finSub: $('finish-sub'),
  finTime: $('fin-time'),
  finMaxSpd: $('fin-maxspd'),
  finDrop: $('fin-drop'),
  finJunc: $('fin-junc'),
  finRouteChain: $('fin-route-chain'),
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

function createSkyDome() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#1d5fa7');  // 高空澄澈冬日深蓝
  g.addColorStop(0.45, '#68b0eb'); // 中空晴朗天蓝
  g.addColorStop(0.72, '#cce6fb'); // 地平线雾凇冷白霞光
  g.addColorStop(1.0, '#eaf4fc');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(5200, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
  );
  return dome;
}

const GOAL_LABELS = {
  classic: '目标：D14 回奥体大厅 (Base-1)',
  beimei: '目标：J4 左切 D16 → 北美时光',
  free: '自由探索模式（仅靠路牌与小地图）',
};

async function init() {
  // 1. 初始化 WebGL2 渲染器
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    ui.loadingStatus.textContent = '当前浏览器不支持 WebGL，请使用新版 Chrome / Edge 体验 3D 模拟滑雪。';
    ui.loadingMeta.textContent = err.message;
    return;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  ui.wrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bcdf5);
  scene.fog = new THREE.FogExp2(0xcde5fa, 0.00034);
  scene.add(createSkyDome());

  // 吉林晴朗冬日低斜角光照：清晨暖阳（~26° 仰角）最大化全山山脊、雪埂与压雪面条雪立体感
  const hemiLight = new THREE.HemisphereLight(0xd9edff, 0x5c82ad, 0.85);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff4df, 1.55);
  sunLight.position.set(1900, 1350, 2000);
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x7cb9f8, 0.42);
  fillLight.position.set(-1600, 850, -1400);
  scene.add(fillLight);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.6, 6200);

  // 2. 加载北大湖真实全山数据与构建场景
  let world;
  try {
    world = await loadBeidahuWorld('../data/sim/beidahu', setProgress);
  } catch (err) {
    ui.loadingStatus.textContent = `地形数据加载失败：${err.message}`;
    return;
  }

  ui.hudAttr.textContent = world.manifest.attribution;
  const sceneAnim = buildBeidahuSceneObjects(scene, world, setProgress);

  setProgress(98, '初始化滑雪物理与拓扑小地图...');
  const phys = new SkiPhysics(world);
  const riderVis = new RiderVisuals(scene);
  const ribbon = new TrailRibbon(scene);
  const spray = new SnowSprayParticles(scene);
  const camRig = new DualCameraRig(camera);
  const audio = new ProceduralSkiAudio();
  const minimap = new TopoMinimap($('minimap-canvas'), $('fullmap-canvas'), world);

  camRig.snap(phys);
  riderVis.setBoardType(phys.boardType);
  riderVis.update(phys, world);
  minimap.drawMini(phys);

  // 3. 状态与输入管理
  let state = 'briefing'; // briefing | playing | fullmap | finished
  let guideMode = 'classic';
  let finishShown = false;

  const input = { left: false, right: false, up: false, down: false, jump: false };
  let jumpQueued = false;

  const keyMap = {
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
  };

  function startRun(reset = true) {
    audio.unlock();
    if (reset) {
      phys.resetToSummit();
      ribbon.clear();
      camRig.snap(phys);
      finishShown = false;
    }
    state = 'playing';
    ui.briefing.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.hud.hidden = false;
    ui.hudGoalBadge.textContent = GOAL_LABELS[guideMode];
  }

  function toggleFullMap() {
    if (state === 'playing') {
      state = 'fullmap';
      ui.fullmap.hidden = false;
      minimap.drawFull(phys);
    } else if (state === 'fullmap') {
      state = 'playing';
      ui.fullmap.hidden = true;
    }
  }

  function toggleCamera() {
    const m = camRig.toggleMode();
    ui.btnCam.textContent = m === 'chase' ? '🎥 追尾视角' : '🦅 斜俯视';
  }

  function toggleBoard() {
    const next = phys.boardType === 'snowboard' ? 'ski' : 'snowboard';
    phys.setBoardType(next);
    riderVis.setBoardType(next);
    ui.btnBoardToggle.textContent = next === 'snowboard' ? '🏂 单板' : '🎿 双板';
    document.querySelectorAll('#board-switch .board-btn').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.board === next);
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Enter' && state === 'briefing') {
      e.preventDefault();
      startRun(true);
      return;
    }
    if (e.code === 'KeyM' && (state === 'playing' || state === 'fullmap')) {
      e.preventDefault();
      toggleFullMap();
      return;
    }
    if (e.code === 'Escape' && state === 'fullmap') {
      e.preventDefault();
      toggleFullMap();
      return;
    }
    if (state !== 'playing') return;

    if (e.code === 'Tab' || e.code === 'KeyC') {
      e.preventDefault();
      toggleCamera();
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      phys.rewindToLastJunction();
      ribbon.clear();
      camRig.snap(phys);
      return;
    }
    if (e.code === 'KeyT') {
      e.preventDefault();
      startRun(true);
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      jumpQueued = true;
      return;
    }
    const action = keyMap[e.code];
    if (action) {
      e.preventDefault();
      input[action] = true;
    }
  });

  window.addEventListener('keyup', (e) => {
    const action = keyMap[e.code];
    if (action) input[action] = false;
  });

  // UI 按钮绑定
  document.querySelectorAll('#guide-mode-list input[name="guideMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      guideMode = radio.value;
      document.querySelectorAll('#guide-mode-list .mode-item').forEach((el) => {
        el.classList.toggle('is-active', el.querySelector('input').checked);
      });
    });
  });

  document.querySelectorAll('#board-switch .board-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const bType = btn.dataset.board;
      phys.setBoardType(bType);
      riderVis.setBoardType(bType);
      ui.btnBoardToggle.textContent = bType === 'snowboard' ? '🏂 单板' : '🎿 双板';
      document.querySelectorAll('#board-switch .board-btn').forEach((b) => {
        b.classList.toggle('is-active', b === btn);
      });
    });
  });

  ui.btnStart.addEventListener('click', () => startRun(true));
  ui.btnCam.addEventListener('click', toggleCamera);
  ui.btnBoardToggle.addEventListener('click', toggleBoard);
  ui.btnRewind.addEventListener('click', () => {
    phys.rewindToLastJunction();
    ribbon.clear();
    camRig.snap(phys);
  });
  ui.btnMap.addEventListener('click', toggleFullMap);
  ui.btnMapExpand.addEventListener('click', toggleFullMap);
  ui.btnFullmapClose.addEventListener('click', toggleFullMap);
  ui.btnRestart.addEventListener('click', () => startRun(true));
  ui.btnAudio.addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    ui.btnAudio.textContent = muted ? '🔇' : '🔊';
  });

  ui.btnFinReplay.addEventListener('click', () => startRun(true));
  ui.btnFinBriefing.addEventListener('click', () => {
    ui.finish.hidden = true;
    ui.hud.hidden = true;
    ui.briefing.hidden = false;
    state = 'briefing';
  });
  ui.btnFinContinue.addEventListener('click', () => {
    ui.finish.hidden = true;
    state = 'playing';
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  // 4. 加载完成，切入开滑导览面板（并支持 URL 参数 ?autostart=1 用于自动化测试）
  setProgress(100, '准备就绪！');
  ui.loading.hidden = true;
  const params = new URLSearchParams(window.location.search);
  if (params.get('autostart') === '1') {
    startRun(true);
  } else {
    ui.briefing.hidden = false;
  }

  // 暴露轻量调试探针供自动化验证脚本读取渲染与物理健康状态（支持跳转任意岔口拍实机验收图）
  window.__BEIDAHU_SIM__ = {
    getStatus: () => ({
      version: world.manifest.version,
      state,
      boardType: phys.boardType,
      heightmapSize: world.manifest.heightmapSize,
      netSegments: world.netSegmentCount,
      pos: [Math.round(phys.pos.x), Math.round(phys.pos.y), Math.round(phys.pos.z)],
      speedKmh: Math.round(phys.speed * 3.6),
      trailCount: world.trails.length,
      liftCount: world.lifts.length,
      treeCount: world.treeCount,
      junctionCount: world.junctions.length,
      currentTrail: phys.currentTrail?.name || '',
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    jumpToDist: (distM, camMode = 'chase') => {
      const pts = world.heroTrail.points;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (acc + seg >= distM || i === pts.length - 1) {
          const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
          phys.spawnAt(a[0], a[2], yaw, 11.5);
          phys.updateTopologyAwareness();
          camRig.mode = camMode;
          camRig.snap(phys);
          riderVis.update(phys, world);
          updateHud();
          minimap.drawMini(phys);
          renderer.render(scene, camera);
          return true;
        }
        acc += seg;
      }
      return false;
    },
  };

  // 5. 固定 60Hz 物理累加器 + 渲染主循环
  const FIXED_DT = 1 / 60;
  let acc = 0;
  let lastTs = performance.now();
  let hudAcc = 0;
  let elapsedAnim = 0;

  function updateHud() {
    const kmh = Math.round(phys.speed * 3.6);
    ui.hudSpeed.textContent = String(kmh);
    ui.hudElev.textContent = `${Math.round(phys.pos.y)} m`;
    ui.hudDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
    ui.hudTime.textContent = formatTime(phys.elapsedSec);

    if (phys.crashTimer > 0) ui.hudStance.textContent = '摔倒起身中';
    else if (!phys.grounded) ui.hudStance.textContent = '腾空飞跃';
    else if (phys.brakeAmount > 0.4) ui.hudStance.textContent = '横板搓雪';
    else if (phys.tuckAmount > 0.4) ui.hudStance.textContent = '抱团俯冲';
    else if (phys.carveIntensity > 0.35) ui.hudStance.textContent = '立刃走刃';
    else ui.hudStance.textContent = '顺畅滑行';

    // 当前雪道与落点
    const tr = phys.currentTrail;
    if (tr) {
      ui.hudTrailName.textContent = tr.name;
      ui.hudTrailDest.textContent = `当前去向：${tr.targetBase}`;
      const dotCls =
        tr.difficulty === 'easy'
          ? 'level-dot--green'
          : tr.difficulty === 'advanced'
          ? 'level-dot--black'
          : 'level-dot--blue';
      ui.hudTrailDot.className = `level-dot ${dotCls}`;
    }

    // 岔口进度与距 D14 终点直线距离
    ui.hudJuncCount.textContent = `已认岔口 ${phys.visitedJunctions.size} / ${world.junctions.length}`;
    const endPt = world.heroTrail.points[world.heroTrail.points.length - 1];
    const distToEnd = Math.hypot(phys.pos.x - endPt[0], phys.pos.z - endPt[2]);
    ui.hudDistLeft.textContent =
      distToEnd >= 1000 ? `距奥体终点 ${(distToEnd / 1000).toFixed(2)} km` : `距奥体终点 ${Math.round(distToEnd)} m`;

    // 顶部岔口预告 / 拦网缓冲提示 / 拐道语义提示条
    if (phys.netBounceTimer > 0) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      ui.hudBannerTag.textContent = '🟠 触碰雪道防护拦网 · 已弹性缓冲回道';
      ui.hudBannerText.textContent = '顺着两侧橙红防护网保持在压雪道内滑行，想切往支道请从前方岔口开口处转出！';
      ui.hudBannerBranches.innerHTML = '';
    } else if (phys.offTrailHint) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      const diffTxt =
        phys.offTrailHint.difficulty === 'easy'
          ? '初级绿道'
          : phys.offTrailHint.difficulty === 'advanced'
          ? '高级黑道 ⚠'
          : '中级蓝道';
      ui.hudBannerTag.textContent = `📍 已切入支道 · ${phys.offTrailHint.trailName}（${diffTxt}）`;
      ui.hudBannerText.textContent = `当前路线将滑向「${phys.offTrailHint.targetBase}」；想回 D14 青云主道请随时按 R 秒回上一岔口！`;
      ui.hudBannerBranches.innerHTML = '';
    } else if (guideMode !== 'free' && phys.upcomingJunction) {
      const { junction: j, distM } = phys.upcomingJunction;
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.remove('is-warn');
      ui.hudBannerTag.textContent = `前方 ${distM}m · ${j.code} ${j.name}`;
      ui.hudBannerText.textContent = j.hudHint;
      const dirIcon = { straight: '⬇', right: '➡', left: '⬅' };
      ui.hudBannerBranches.innerHTML = j.branches
        .map((br) => {
          const isTarget =
            (guideMode === 'classic' && br.recommended) ||
            (guideMode === 'beimei' && ((j.id === 'J4' && br.dir === 'left') || (j.id !== 'J4' && br.recommended)));
          const cls = br.level === 'advanced' ? 'branch-tag branch-tag--warn' : isTarget ? 'branch-tag branch-tag--rec' : 'branch-tag';
          return `<span class="${cls}">${dirIcon[br.dir] || '⬇'} ${br.label}</span>`;
        })
        .join('');
    } else {
      ui.hudBanner.hidden = true;
    }

    // 冲线复盘弹窗
    if (phys.finished && !finishShown) {
      finishShown = true;
      state = 'finished';
      ui.finish.hidden = false;
      ui.finBadge.textContent = `抵达 ${phys.finishBase}`;
      const goalHit =
        guideMode === 'free' ||
        (guideMode === 'classic' && phys.finishBase.includes('Base-1')) ||
        (guideMode === 'beimei' && (phys.finishBase.includes('Base-2') || phys.finishBase.includes('Base-3')));
      ui.finTitle.textContent = goalHit ? '冲线成功 · 认路达成！' : `已滑抵 ${phys.finishBase}`;
      ui.finSub.textContent = goalHit
        ? `你已顺利完成本次路线认路滑行，成功识别 ${phys.visitedJunctions.size} 处核心岔口。`
        : `你中途切入了支道，最终落点为 ${phys.finishBase}——这正是北大湖最容易滑岔的地方，再试一次就能彻底记牢！`;
      ui.finTime.textContent = formatTime(phys.elapsedSec);
      ui.finMaxSpd.textContent = `${Math.round(phys.maxSpeedReached * 3.6)} km/h`;
      ui.finDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
      ui.finJunc.textContent = `${phys.visitedJunctions.size} / ${world.junctions.length}`;
      ui.finRouteChain.innerHTML = phys.routeChain
        .map((step, i) => `${i > 0 ? '<span class="route-arrow">→</span>' : ''}<span class="route-node">${step}</span>`)
        .join('');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
    lastTs = now;
    elapsedAnim += rawDt;

    if (state === 'playing') {
      acc += rawDt;
      while (acc >= FIXED_DT) {
        phys.step(FIXED_DT, { ...input, jump: jumpQueued });
        jumpQueued = false;
        acc -= FIXED_DT;
      }
      riderVis.update(phys, world);
      ribbon.update(phys);
      spray.update(rawDt, phys);
      camRig.update(rawDt, phys, world);
      audio.update(phys, true);

      hudAcc += rawDt;
      if (hudAcc >= 0.08) {
        hudAcc = 0;
        updateHud();
        minimap.drawMini(phys);
      }
    } else {
      audio.update(phys, false);
      // 暂停/预览时缓慢环视顶门雪山氛围
      if (state === 'briefing') {
        const angle = elapsedAnim * 0.14;
        const p = phys.pos;
        camera.position.set(p.x + Math.sin(angle) * 28, p.y + 14, p.z + Math.cos(angle) * 28);
        camera.lookAt(p.x, p.y + 1.5, p.z - 40);
      }
    }

    sceneAnim.updateAnimated(rawDt, elapsedAnim, guideMode !== 'free');
    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

init();
