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
import { GhostSystem } from './ghost.js';

const $ = (id) => document.getElementById(id);

const ui = {
  wrap: $('canvas-wrap'),
  loading: $('loading-overlay'),
  loadingStatus: $('loading-status'),
  loadingFill: $('loading-fill'),
  loadingMeta: $('loading-meta'),
  briefing: $('briefing-overlay'),
  trailGrid: $('trail-select-grid'),
  hud: $('hud'),
  fullmap: $('fullmap-overlay'),
  finish: $('finish-overlay'),

  hudTrailDot: $('hud-trail-dot'),
  hudTrailName: $('hud-trail-name'),
  hudTrailDest: $('hud-trail-dest'),
  hudJuncCount: $('hud-junc-count'),
  hudDistLeft: $('hud-dist-left'),
  hudGhostSplit: $('hud-ghost-split'),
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
  btnTrails: $('btn-trails'),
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
  finPbBadge: $('finish-pb-badge'),
  finTitle: $('finish-title'),
  finSub: $('finish-sub'),
  finTime: $('fin-time'),
  finMaxSpd: $('fin-maxspd'),
  finDrop: $('fin-drop'),
  finPbDelta: $('fin-pb-delta'),
  finRouteChain: $('fin-route-chain'),
  finReplayCanvas: $('finish-replay-canvas'),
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
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  return new THREE.Mesh(
    new THREE.SphereGeometry(5400, 24, 16),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide, fog: false, depthWrite: false })
  );
}

async function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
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
  scene.fog = new THREE.FogExp2(0xcde5fa, 0.00032);
  scene.add(createSkyDome());

  const hemiLight = new THREE.HemisphereLight(0xd9edff, 0x5c82ad, 0.86);
  scene.add(hemiLight);
  const sunLight = new THREE.DirectionalLight(0xfff4df, 1.56);
  sunLight.position.set(1900, 1350, 2000);
  scene.add(sunLight);
  const fillLight = new THREE.DirectionalLight(0x7cb9f8, 0.42);
  fillLight.position.set(-1600, 850, -1400);
  scene.add(fillLight);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.6, 6600);

  let world;
  try {
    world = await loadBeidahuWorld('../data/sim/beidahu', setProgress);
  } catch (err) {
    ui.loadingStatus.textContent = `地形数据加载失败：${err.message}`;
    return;
  }

  ui.hudAttr.textContent = world.manifest.attribution;
  const sceneAnim = buildBeidahuSceneObjects(scene, world, setProgress);

  setProgress(98, '初始化 6 道物理引擎、双轨雪痕与幽灵车系统...');
  const phys = new SkiPhysics(world);
  const riderVis = new RiderVisuals(scene);
  const ribbon = new TrailRibbon(scene);
  const spray = new SnowSprayParticles(scene);
  const camRig = new DualCameraRig(camera);
  const audio = new ProceduralSkiAudio();
  const minimap = new TopoMinimap($('minimap-canvas'), $('fullmap-canvas'), world);
  const ghost = new GhostSystem(scene);

  let state = 'briefing';
  let guideMode = 'classic';
  let selectedTrailId = world.heroTrail.id;
  let finishShown = false;

  function renderTrailSelector() {
    const pbs = ghost.getAllPBs();
    ui.trailGrid.innerHTML = '';
    for (const tr of world.featuredTrails) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `trail-card${tr.id === selectedTrailId ? ' is-active' : ''}`;
      const dotCls =
        tr.difficulty === 'easy'
          ? 'level-dot--green'
          : tr.difficulty === 'advanced'
          ? 'level-dot--black'
          : 'level-dot--blue';
      const diffTxt = tr.difficulty === 'easy' ? '初级' : tr.difficulty === 'advanced' ? '高级' : '中级';
      const pb = pbs[tr.id];
      btn.innerHTML = `
        <div class="trail-card__top">
          <div class="trail-card__name"><span class="level-dot ${dotCls}"></span>${tr.name}</div>
          ${pb ? `<span class="trail-card__pb">👻 PB ${formatTimeTenths(pb.bestTime)}</span>` : `<span class="trail-card__pb" style="opacity:.65">${diffTxt}</span>`}
        </div>
        <div class="trail-card__stats">${(tr.lengthM / 1000).toFixed(2)} km · 落差 ${tr.verticalDrop}m · ${tr.startLift}</div>
        <div class="trail-card__desc">${tr.tagline}</div>
      `;
      btn.addEventListener('click', () => {
        selectedTrailId = tr.id;
        phys.resetToTrail(selectedTrailId);
        riderVis.update(phys, world);
        ui.btnStart.textContent = `从 ${tr.name} 出发 ⛷️`;
        renderTrailSelector();
      });
      ui.trailGrid.appendChild(btn);
    }
    const sel = world.featuredTrails.find((t) => t.id === selectedTrailId) || world.heroTrail;
    ui.btnStart.textContent = `从 ${sel.name} 出发 ⛷️`;
  }

  // 支持 URL 深链 ?trail=h6-gangliang
  const params = new URLSearchParams(window.location.search);
  const urlTrail = params.get('trail');
  if (urlTrail && world.featuredTrails.some((t) => t.id === urlTrail)) {
    selectedTrailId = urlTrail;
  }

  phys.resetToTrail(selectedTrailId);
  camRig.snap(phys);
  riderVis.setBoardType(phys.boardType);
  riderVis.update(phys, world);
  renderTrailSelector();

  const input = { left: false, right: false, up: false, down: false, jump: false };
  let jumpQueued = false;
  const keyMap = {
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
    KeyW: 'up', ArrowUp: 'up',
    KeyS: 'down', ArrowDown: 'down',
  };

  function startRun(trailId = selectedTrailId) {
    selectedTrailId = trailId;
    audio.unlock();
    phys.resetToTrail(selectedTrailId);
    ghost.startRun(selectedTrailId);
    ribbon.clear();
    camRig.snap(phys);
    finishShown = false;
    state = 'playing';
    ui.briefing.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.hud.hidden = false;
  }

  function openBriefing() {
    state = 'briefing';
    renderTrailSelector();
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.hud.hidden = true;
    ui.briefing.hidden = false;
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

  function toggleCamera() {
    const m = camRig.toggleMode();
    ui.btnCam.textContent = m === 'chase' ? '🎥 追尾' : '🦅 斜俯视';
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
    if (e.code === 'Enter' && state === 'briefing') { e.preventDefault(); startRun(selectedTrailId); return; }
    if (e.code === 'KeyM' && (state === 'playing' || state === 'fullmap')) { e.preventDefault(); toggleFullMap(); return; }
    if (e.code === 'Escape' && state === 'fullmap') { e.preventDefault(); toggleFullMap(); return; }
    if (state !== 'playing') return;
    if (e.code === 'Tab' || e.code === 'KeyC') { e.preventDefault(); toggleCamera(); return; }
    if (e.code === 'KeyR') { e.preventDefault(); phys.rewindToLastJunction(); ribbon.clear(); camRig.snap(phys); return; }
    if (e.code === 'KeyT') { e.preventDefault(); startRun(selectedTrailId); return; }
    if (e.code === 'Space') { e.preventDefault(); jumpQueued = true; return; }
    const action = keyMap[e.code];
    if (action) { e.preventDefault(); input[action] = true; }
  });

  window.addEventListener('keyup', (e) => {
    const action = keyMap[e.code];
    if (action) input[action] = false;
  });

  document.querySelectorAll('#guide-mode-list input[name="guideMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      guideMode = radio.value;
      document.querySelectorAll('#guide-mode-list .mode-pill').forEach((el) => {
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
      document.querySelectorAll('#board-switch .board-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  ui.btnStart.addEventListener('click', () => startRun(selectedTrailId));
  ui.btnTrails.addEventListener('click', openBriefing);
  ui.btnCam.addEventListener('click', toggleCamera);
  ui.btnBoardToggle.addEventListener('click', toggleBoard);
  ui.btnRewind.addEventListener('click', () => { phys.rewindToLastJunction(); ribbon.clear(); camRig.snap(phys); });
  ui.btnMap.addEventListener('click', toggleFullMap);
  ui.btnMapExpand.addEventListener('click', toggleFullMap);
  ui.btnFullmapClose.addEventListener('click', toggleFullMap);
  ui.btnRestart.addEventListener('click', () => startRun(selectedTrailId));
  ui.btnAudio.addEventListener('click', () => {
    audio.unlock();
    ui.btnAudio.textContent = audio.toggleMute() ? '🔇' : '🔊';
  });
  ui.btnFinReplay.addEventListener('click', () => startRun(selectedTrailId));
  ui.btnFinBriefing.addEventListener('click', openBriefing);
  ui.btnFinContinue.addEventListener('click', () => { ui.finish.hidden = true; state = 'playing'; });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  setProgress(100, '准备就绪！');
  ui.loading.hidden = true;
  if (params.get('autostart') === '1') startRun(selectedTrailId);
  else ui.briefing.hidden = false;

  // 自动化验收探针（支持切换 6 条雪道、任意距离、双板、幽灵车回放验证）
  window.__BEIDAHU_SIM__ = {
    getStatus: () => ({
      version: world.manifest.version,
      state,
      activeTrailId: phys.activeTrail.id,
      activeTrailName: phys.activeTrail.name,
      featuredCount: world.featuredTrails.length,
      boardType: phys.boardType,
      heightmapSize: world.manifest.heightmapSize,
      netSegments: world.netSegmentCount,
      ghostVisible: ghost.ghostVisible,
      splitDeltaSec: ghost.splitDeltaSec,
      pos: [Math.round(phys.pos.x), Math.round(phys.pos.y), Math.round(phys.pos.z)],
      speedKmh: Math.round(phys.speed * 3.6),
      trailCount: world.trails.length,
      liftCount: world.lifts.length,
      treeCount: world.treeCount,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    inspectTrail: (trailId, distM = 60, camMode = 'chase', boardType = 'snowboard', seedGhost = false) => {
      const tr = world.trails.find((t) => t.id === trailId) || world.heroTrail;
      selectedTrailId = tr.id;
      phys.setBoardType(boardType);
      riderVis.setBoardType(boardType);
      ui.btnBoardToggle.textContent = boardType === 'snowboard' ? '🏂 单板' : '🎿 双板';
      startRun(tr.id);
      if (seedGhost) {
        ghost.seedDemoPBFromTrail(tr);
      }
      const pts = tr.points;
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
        if (acc + seg >= distM || i === pts.length - 1) {
          const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
          phys.spawnAt(a[0], a[2], yaw, 12.5);
          phys.elapsedSec = distM / 15.0 + 0.8;
          phys.runDistanceM = distM;
          phys.updateTopologyAwareness();
          // 模拟几步产生真实雪痕与幽灵车更新
          for (let s = 0; s < 14; s++) {
            phys.step(1 / 60, { left: s > 6, right: false, up: false, down: false, jump: false });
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
        }
        acc += seg;
      }
      return false;
    },
  };

  const FIXED_DT = 1 / 60;
  let acc = 0, lastTs = performance.now(), hudAcc = 0, elapsedAnim = 0;

  function updateHud() {
    ui.hudSpeed.textContent = String(Math.round(phys.speed * 3.6));
    ui.hudElev.textContent = `${Math.round(phys.pos.y)} m`;
    ui.hudDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
    ui.hudTime.textContent = formatTime(phys.elapsedSec);

    if (phys.crashTimer > 0) ui.hudStance.textContent = '摔倒起身中';
    else if (!phys.grounded) ui.hudStance.textContent = '腾空飞跃';
    else if (phys.brakeAmount > 0.4) ui.hudStance.textContent = '横板搓雪';
    else if (phys.tuckAmount > 0.4) ui.hudStance.textContent = '抱团俯冲';
    else if (phys.carveIntensity > 0.35) ui.hudStance.textContent = '立刃走刃';
    else ui.hudStance.textContent = '顺畅滑行';

    const tr = phys.currentTrail;
    if (tr) {
      ui.hudTrailName.textContent = tr.name;
      ui.hudTrailDest.textContent = `当前去向：${tr.targetBase}`;
      const dotCls = tr.difficulty === 'easy' ? 'level-dot--green' : tr.difficulty === 'advanced' ? 'level-dot--black' : 'level-dot--blue';
      ui.hudTrailDot.className = `level-dot ${dotCls}`;
    }

    ui.hudJuncCount.textContent = `已认岔口 ${phys.visitedJunctions.size}`;
    const endPt = phys.activeTrail.points[phys.activeTrail.points.length - 1];
    const distToEnd = Math.hypot(phys.pos.x - endPt[0], phys.pos.z - endPt[2]);
    ui.hudDistLeft.textContent = distToEnd >= 1000 ? `距终点 ${(distToEnd / 1000).toFixed(2)} km` : `距终点 ${Math.round(distToEnd)} m`;

    // 幽灵车实时秒差显示
    if (ghost.ghostVisible) {
      ui.hudGhostSplit.hidden = false;
      if (ghost.splitDeltaSec !== null) {
        const d = ghost.splitDeltaSec;
        const sign = d <= 0 ? '' : '+';
        ui.hudGhostSplit.textContent = `👻 幽灵 ${sign}${d.toFixed(1)}s`;
        ui.hudGhostSplit.className = `mini-chip ${d <= 0 ? 'mini-chip--ahead' : 'mini-chip--behind'}`;
      } else {
        ui.hudGhostSplit.textContent = `👻 PB ${formatTimeTenths(ghost.pbData.bestTime)}`;
        ui.hudGhostSplit.className = 'mini-chip mini-chip--ghost';
      }
    } else {
      ui.hudGhostSplit.hidden = true;
    }

    // 顶部横幅
    if (phys.netBounceTimer > 0) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      ui.hudBannerTag.textContent = '🟠 触碰雪道防护拦网 · 已弹性缓冲回道';
      ui.hudBannerText.textContent = '顺着两侧橙红防护网保持在压雪道内滑行，切道请走岔口开口！';
      ui.hudBannerBranches.innerHTML = '';
    } else if (phys.offTrailHint) {
      ui.hudBanner.hidden = false;
      ui.hudBanner.classList.add('is-warn');
      const diffTxt = phys.offTrailHint.difficulty === 'easy' ? '初级绿道' : phys.offTrailHint.difficulty === 'advanced' ? '高级黑道 ⚠' : '中级蓝道';
      ui.hudBannerTag.textContent = `📍 已切入 ${phys.offTrailHint.trailName}（${diffTxt}）`;
      ui.hudBannerText.textContent = phys.offTrailHint.isFeatured
        ? `该道已完成 V0.2 全线精修，可畅滑到底至「${phys.offTrailHint.targetBase}」；按 R 可回上一岔口！`
        : `当前支道将滑向「${phys.offTrailHint.targetBase}」；按 R 可秒回上一岔口重选！`;
      ui.hudBannerBranches.innerHTML = '';
    } else if (guideMode !== 'free' && phys.upcomingJunction) {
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
      const pbRes = ghost.finishRun(phys, phys.runDistanceM);
      ui.finish.hidden = false;
      ui.finBadge.textContent = `${phys.activeTrail.name} → ${phys.finishBase}`;
      ui.finPbBadge.hidden = !pbRes.isNewPB;
      ui.finTitle.textContent = pbRes.isNewPB ? '冲线成功 · 创造新纪录！' : '冲线完成！';
      ui.finSub.textContent = pbRes.isNewPB
        ? '本趟轨迹已自动存入本地作为「历史最佳幽灵车」，下一趟即可同屏对飙！'
        : `距本道 PB（${formatTimeTenths(pbRes.prevBest)}）仅差 +${pbRes.deltaSec.toFixed(1)}s，再来一趟刷新纪录！`;
      ui.finTime.textContent = formatTimeTenths(phys.elapsedSec);
      ui.finMaxSpd.textContent = `${Math.round(phys.maxSpeedReached * 3.6)} km/h`;
      ui.finDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
      ui.finPbDelta.textContent =
        pbRes.deltaSec === null
          ? '已存幽灵车'
          : `${pbRes.deltaSec <= 0 ? '' : '+'}${pbRes.deltaSec.toFixed(1)}s`;
      ui.finRouteChain.innerHTML = phys.routeChain
        .map((step, i) => `${i > 0 ? '<span class="route-arrow">→</span>' : ''}<span class="route-node">${step}</span>`)
        .join('');
      minimap.drawFinishReplay(ui.finReplayCanvas, phys);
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
      if (state === 'briefing') {
        const angle = elapsedAnim * 0.14;
        const p = phys.pos;
        camera.position.set(p.x + Math.sin(angle) * 30, p.y + 15, p.z + Math.cos(angle) * 30);
        camera.lookAt(p.x, p.y + 1.5, p.z - 36);
      }
    }

    sceneAnim.updateAnimated(rawDt, elapsedAnim, guideMode !== 'free');
    renderer.render(scene, camera);
  }

  requestAnimationFrame(frame);
}

init();
