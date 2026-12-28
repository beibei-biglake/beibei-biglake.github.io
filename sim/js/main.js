import {ArGuides} from './ar-guides.js';
import {FramePacing,pixelRatio} from './frame-pacing.js';
import {Tour} from './tour.js';
import {parkChallenger} from './park-race.js';
import {tourPanel} from './tour-panel.js';
import {LiftRide,rideFor} from './lift-ride.js';
import {ridePanel} from './ride-panel.js';
import {createRiderShadow} from './rider-shadow.js';
import { createSnowfall } from './falling-snow.js';
import { snapShadowTarget } from './mountain-light.js';
import { SnowImprints } from './snow-imprints.js';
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
import {metresLabel,pisteLocation} from './piste-distance.js';
import { TopoMinimap } from './minimap.js';
import { GhostSystem, encodeGhostShareToken, decodeGhostShareToken } from './ghost.js';
import {FinishTape,FinishReplay} from './finish-replay.js';
import {resultPanel} from './result-panel.js';
import {timeTenths as formatTimeTenths,raceResult} from './race-clock.js';
import { MountainSandbox } from './sandbox.js';
import { SpecialZonesSystem } from './zones.js';
import { loadOptionalModelSlots } from './model-slots.js';
import { NpcSkiersSystem } from './npc-skiers.js';
import { formatTrailInfo } from './trail-format.js';
import {leftLiftExit,liftApproach} from './lift-transfer.js';
import {TrailArrival} from './trail-arrival.js';
import { AtmosphereController, buildNightFloodlightSystem } from './atmosphere.js';
import { PassportSystem } from './passport.js';
import {visorCenter} from './photo-lens.js';
import {PhotoStudio} from './photo-studio.js';

const $ = (id) => document.getElementById(id);

const ui = {
  wrap: $('canvas-wrap'),
  loading: $('loading-overlay'),
  loadingStatus: $('loading-status'),
  loadingFill: $('loading-fill'),
  loadingMeta: $('loading-meta'),

  sandboxPins: $('sandbox-pins'),
  sandboxUi: $('sandbox-ui'),
  sbLiftsView: $('sb-lifts-view'),
  sbLiftList: $('sb-lift-list'),
  btnSbLiftDrop: $('btn-sb-lift-drop'),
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
  sbAtmoBtn: $('sb-atmo-btn'),
  sbPassportBtn: $('sb-passport-btn'),

  chalOverlay: $('challenger-overlay'),
  chalTitle: $('chal-title'),
  chalDesc: $('chal-desc'),
  btnChalAccept: $('btn-chal-accept'),
  btnChalSandbox: $('btn-chal-sandbox'),

  hud: $('hud'),
  fullmap: $('fullmap-overlay'),
  finish: $('finish-overlay'),
  switcherOverlay: $('switcher-overlay'),
  switcherLiftsBody: $('switcher-lifts-body'),
  switcherLiftGrid: $('switcher-lift-grid'),
  switcherTrailsBody: $('switcher-trails-body'),
  switcherGrid: $('switcher-grid'),
  btnSwitcher: $('btn-switcher'),
  btnSwitcherFull: $('btn-switcher-full'),
  btnSandboxQuick: $('btn-sandbox-quick'),
  btnHudMore: $('btn-hud-more'),
  btnWingPin: $('btn-wing-pin'),
  btnNpcToggle: $('btn-npc-toggle'),
  btnCamDist: $('btn-cam-dist'),
  btnAtmoQuick: $('btn-atmo-quick'),
  btnAtmoFull: $('btn-atmo-full'),
  btnPhotoQuick: $('btn-photo-quick'),
  btnPhotoFull: $('btn-photo-full'),
  btnPassportFull: $('btn-passport-full'),
  passportOverlay: $('passport-overlay'),
  passportGrid: $('passport-grid'),
  passportProgressChip: $('passport-progress-chip'),
  btnPassportClose: $('btn-passport-close'),
  passportToast: $('passport-toast'),
  btnPhotoAtmo: $('btn-photo-atmo'),
  btnPhotoExit: $('btn-photo-exit'),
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
  cinematicGrade: $('cinematic-grade'),
  cinematicSun: $('cinematic-sun'),

  hudTrailDot: $('hud-trail-dot'),
  hudTrailName: $('hud-trail-name'),
  hudTrailDest: $('hud-trail-dest'),
  hudDistLeft: $('hud-dist-left'),
  hudTrickScore: $('hud-trick-score'),
  hudCombo: $('hud-combo'),
  hudPowderBadge: $('hud-powder-badge'),
  hudGhostSplit: $('hud-ghost-split'),
  hudMissionCue: $('hud-mission-cue'),
  hudBanner: $('hud-banner'),
  hudBannerTag: $('hud-banner-tag'),
  hudBannerText: $('hud-banner-text'),
  hudBannerBranches: $('hud-banner-branches'),
  trickToast: $('trick-toast'),
  hudActionReadout: $('hud-action-readout'),
  hudActionName: $('hud-action-name'),
  hudActionStance: $('hud-action-stance'),
  hudActionMeter: $('hud-action-meter'),
  hudActionPhase: $('hud-action-phase'),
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
  finCombo: $('fin-combo'),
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
  pct=Math.round(pct);
  ui.loadingFill.style.width=pct+'%';
  $('loading-number').textContent=pct+'%';
  $('loading-bar').setAttribute('aria-valuenow',String(pct));
  if (text) ui.loadingStatus.textContent = text;
}

function cannotStart(reason,err){
  ui.loading.hidden=false;
  ui.loadingStatus.textContent=reason;
  ui.loadingMeta.textContent=err?.message||'请检查网络连接后再试。';
  $('loading-bar').hidden=$('loading-number').hidden=true;
  $('loading-retry').hidden=false;
  $('loading-retry').onclick=()=>window.location.reload();
}

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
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
  const params = new URLSearchParams(window.location.search);
  const modelAssetRoot = params.get('assetRoot')
    ? new URL(params.get('assetRoot'), window.location.href).href.replace(/\/$/, '')
    : './models';
  const dataRoot = params.get('dataRoot')
    ? new URL(params.get('dataRoot'), window.location.href).href.replace(/\/$/, '')
    : '../data/sim/beidahu';
  const liteMode = params.get('lite') === '1';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: params.get('quality')!=='low', powerPreference: 'high-performance' });
  } catch (err) {
    cannotStart('当前浏览器无法开启 3D 画面，请使用支持 WebGL 的浏览器。',err);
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
  const SHADOW_MAP_SIZE = params.get('quality')==='ultra'?2048:1024;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9bcdf5);
  scene.fog = new THREE.FogExp2(0xd0e6fa, 0.000095);
  ui.wrap.appendChild(renderer.domElement);

  // V0.9 强冬日侧斜暖阳 + 冰蓝冷天光（支持日场 / 雾凇晨光 / 星光夜场一键切换）
  const hemiLight = new THREE.HemisphereLight(0xcbe6ff, 0x4b77ad, 0.80);
  scene.add(hemiLight);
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

  let qualityIdx = 0;
  const atmosphere = new AtmosphereController({
    scene,
    renderer,
    sunLight,
    hemiLight,
    fillLight,
    sunDirRef: SUN_DIR,
    getBaseFogDensity: () => QUALITY_TIERS[qualityIdx].fogDensity,
  });

  function updateSunFollow(px, py, pz) {
    const texel = (SHADOW_EXTENT * 2) / SHADOW_MAP_SIZE;
    const target=snapShadowTarget(sunLight.target.position,px,py,pz,SUN_DIR,texel);
    sunLight.position.copy(target).addScaledVector(SUN_DIR,165);
    sunLight.target.updateMatrixWorld();
  }

  // 严格区分真实移动触屏与带触屏的 Windows 笔记本，杜绝桌面端误弹触控按钮压住左下速度数字！
  const isCoarsePointer = Boolean(
    window.matchMedia?.('(pointer: coarse)')?.matches &&
    !window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches
  );
  const isTouchDevice = Boolean(isCoarsePointer && window.innerWidth <= 960);
  const reqQuality = params.get('quality');
  const reqIdx = reqQuality ? QUALITY_TIERS.findIndex((q) => q.id === reqQuality) : -1;
  const defaultQuality=isTouchDevice?2:1;
  // Keep mobile low settings while using a denser mesh to avoid large color triangles.
  const terrainSegmentsFor = (tier) => liteMode && tier.id === 'low' ? 48 : tier.terrainSegs;
  const pacing=new FramePacing();
  let adaptive=reqIdx<0;
  qualityIdx=adaptive?defaultQuality:reqIdx;
  const meter=$('frame-meter');
  meter.hidden=params.get('stats')!=='1';
  function resizeScene(){
    const w=window.innerWidth,h=window.innerHeight,q=QUALITY_TIERS[qualityIdx];
    const ratio=pixelRatio(w,h,window.devicePixelRatio,q.dprCap,qualityIdx,adaptive,pacing.step);
    renderer.setDrawingBufferSize(w,h,ratio);
    renderer.domElement.style.width=w+'px';
    renderer.domElement.style.height=h+'px';
  }
  function effectiveRenderSegments(){
    const base=terrainSegmentsFor(QUALITY_TIERS[qualityIdx]);
    if(!adaptive||pacing.step===0)return base;
    // The governor already lowers physical pixels. Trim secondary LODs at
    // the same time so snow, rider shadows and crowd detail do not keep the
    // GPU busy after the canvas has been downscaled.
    const cap=pacing.step===1?64:pacing.step===2?48:32;
    return Math.min(base,cap);
  }
  function effectiveParticleScale(){
    const base=QUALITY_TIERS[qualityIdx].particleScale;
    if(!adaptive||pacing.step===0)return base;
    return base*[1,.86,.70,.54][pacing.step];
  }
  let measuredTime=0,measuredFrames=0;
  function trackFrame(delta){
    const step=pacing.step;
    pacing.sample(delta,adaptive);
    if(step!==pacing.step)resizeScene();
    // Include slow callbacks in the readout even when the governor ignores them.
    if(meter.hidden||delta<=0||delta>3000){
      measuredTime=measuredFrames=0;
      return;
    }
    measuredTime+=delta;
    measuredFrames++;
    if(measuredTime>=850){
      const canvas=renderer.domElement;
      const ms=measuredTime/measuredFrames;
      meter.textContent=Math.round(1000/ms)+' FPS  ·  '+ms.toFixed(1)+' ms  ·  '+canvas.width+' × '+canvas.height;
      measuredTime=measuredFrames=0;
    }
  }
  function cycleQuality(){
    // Auto → medium → low → ultra → high → auto
    const next=adaptive?2:[1,-1,3,0][qualityIdx];
    adaptive=next===-1;
    pacing.reset();
    return applyQuality(adaptive?defaultQuality:next);
  }
  let state = 'sandbox'; // tour | sandbox | ride | swoop | playing | switcher | fullmap | passport | photo | finished
  let sceneAnim = null, imprints = null;

  function syncShadowActive() {
    const allow = QUALITY_TIERS[qualityIdx].shadows && state !== 'sandbox';
    sunLight.castShadow = allow;
  }

  function applyQuality(idx) {
    qualityIdx = (idx + QUALITY_TIERS.length) % QUALITY_TIERS.length;
    const q = QUALITY_TIERS[qualityIdx];
    resizeScene();
    atmosphere.syncFogDensity();
    atmosphere.sky.quality(terrainSegmentsFor(q));
    atmosphere.floodlights?.air.setDetail(q.shadows);
    syncShadowActive();
    imprints?.setQuality(terrainSegmentsFor(q));
    const label='画质 · '+(adaptive?'自动':q.label);
    ui.sbQualityBtn.textContent=ui.btnQuality.textContent=label;
    if (sceneAnim?.setTerrainQuality) {
      const result=sceneAnim.setTerrainQuality(terrainSegmentsFor(q),q.texRes);
      if(state==='tour'&&tour.run)tour.last=-1;
      return result;
    }
  }
  applyQuality(qualityIdx);

  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.65, 26000);

  const initQ=QUALITY_TIERS[qualityIdx];
  const maxAniso=Math.min(8,renderer.capabilities.getMaxAnisotropy?.()||4);
  const stages=[0,0,0,0];
  let stopped=false;
  const mark=(k,ratio)=>{
    if(stopped)return;
    stages[k]=ratio;
    const [land,kits,surface,air]=stages;
    const pct=3+land*23+kits*25+surface*11+air*6;
    setProgress(pct,land<1?'读取山脊与雪道…':kits<1?'装配滑手、雪具和缆车…':
      surface<1?'铺设压雪纹理…':air<1?'准备天空和云影…':'布置雪场…');
  };
  const complete=k=>v=>{mark(k,1);return v};
  let world,modelSlots,initialCyclesTex;
  try{
    const land=loadBeidahuWorld(dataRoot,ratio=>mark(0,ratio),{lite:liteMode});
    const hasRing=land.then(w=>!!(w.range&&w.rangeNormal));
    [world,modelSlots,initialCyclesTex]=await Promise.all([
      land,loadOptionalModelSlots(modelAssetRoot,hasRing,ratio=>mark(1,ratio),{lite:liteMode}),
      (liteMode
        ? Promise.resolve({resTag:'mobile',normalTex:null,lightmapTex:null,albedoTex:null})
        : loadCyclesTerrainTextures(dataRoot,initQ.texRes,maxAniso)
      ).then(complete(2)),
      Promise.resolve(atmosphere.sky.ready).then(complete(3)),
    ]);
  }catch(err){
    stopped=true;
    cannotStart('雪场资源加载失败',err);
    return;
  }
  ui.hudAttr.textContent=world.manifest.attribution;
  await new Promise(requestAnimationFrame);
  sceneAnim = buildBeidahuSceneObjects(scene, world, setProgress, modelSlots, {
    terrainSegs: terrainSegmentsFor(initQ),
    weather: atmosphere.sky.uniforms,
    cyclesTextures: initialCyclesTex,
    maxAniso,
  });

  setProgress(97,'准备滑行和雪场漫游…');
  await new Promise(requestAnimationFrame);
  const zones = new SpecialZonesSystem(scene, world);
  const phys = new SkiPhysics(world);
  phys.specialZones = zones;
  const guides=new ArGuides(world,phys,ui.arTrailLayer,scene,renderer.domElement,ui.touchLayer);
  const arrivalLayer=$('trail-arrival');
  const arrival=arrivalLayer&&new TrailArrival(arrivalLayer);

  const riderVis = new RiderVisuals(scene, modelSlots, sceneAnim.mountainLight.uniforms, atmosphere.sky.uniforms);
  const floodlights = buildNightFloodlightSystem(scene, world, modelSlots, sceneAnim.mountainLight);
  const riderShadow=createRiderShadow(riderVis,sceneAnim.snow.uniforms,sceneAnim.mountainLight.uniforms,floodlights.lamps);
  imprints=new SnowImprints(sceneAnim.snow,terrainSegmentsFor(initQ));
  const ride=new LiftRide(camera,world);
  const skierFX=new THREE.Group();
  scene.add(skierFX);
  const ribbon = new TrailRibbon(skierFX, riderVis.contact, world,720,imprints);
  const snowfall=createSnowfall(scene,sceneAnim.mountainLight.uniforms,atmosphere.sky.uniforms);
  function renderScene(dt=0){
    if(state!=='playing'&&state!=='inspect'&&guides.group.visible)guides.hide(false);
    const snow=atmosphere.updateWeather(dt,camera);
    const renderSegments=effectiveRenderSegments();
    snowfall.update(dt,camera,renderSegments,snow,!!ride.car&&ride.mode===1);
    sceneAnim.snow.pools.follow(camera.position);
    sceneAnim.snow.setRider(riderVis.contact,riderVis.currentBoard,riderVis.root.visible);
    const snowFocus=state==='tour'||state==='photo' ? tour.guest?.skier.contact.center??riderVis.contact.center : phys.pos;
    imprints.draw(renderer,snowFocus);
    npcSkiers.proximity?.sync(camera,renderSegments);
    riderShadow.draw(renderer,camera,renderSegments);
    renderer.render(scene,camera);
    if(!ui.loading.hidden){
      setProgress(100,'准备就绪');
      ui.loading.hidden=true;
    }
  }
  const spray = new SnowSprayParticles(skierFX,riderVis.contact,sceneAnim.mountainLight.uniforms,atmosphere.sky.uniforms);
  const camRig = new DualCameraRig(camera);
  const startingLens=camRig.setPreset(params.get('camera'));
  function showLens(p){
    ui.btnCamDist.textContent='机位 · '+p.label;
    $('lens-name').textContent=p.label;
  }
  showLens(startingLens);
  const audio = new ProceduralSkiAudio();
  const minimap = new TopoMinimap($('minimap-canvas'), $('fullmap-canvas'), world);
  const ghost = new GhostSystem(scene,riderVis,modelSlots?.rigSpec);

  atmosphere.attachFloodlights(floodlights);
  floodlights.air.setDetail(initQ.shadows);
  const npcSkiers = new NpcSkiersSystem(scene,world,modelSlots,imprints,sceneAnim.mountainLight.uniforms,atmosphere.sky.uniforms,riderVis);

  let passportToastTimer = null;
  function syncPassportButtons() {
    const s = passport.getSummary();
    const txt = `护照 ${s.count}/${s.total}`;
    if (ui.sbPassportBtn) ui.sbPassportBtn.textContent = `护照 ${s.count}/${s.total}`;
    if (ui.btnPassportFull) ui.btnPassportFull.textContent = txt;
    if (ui.passportProgressChip) ui.passportProgressChip.textContent = `🏅 已点亮 ${s.count} / ${s.total} 枚徽章`;
  }
  const passport = new PassportSystem(world, (stamp) => {
    syncPassportButtons();
    if (ui.passportToast) {
      ui.passportToast.textContent = `🏅 打卡解锁：${stamp.icon} ${stamp.title}`;
      ui.passportToast.hidden = false;
      if (passportToastTimer) clearTimeout(passportToastTimer);
      passportToastTimer = setTimeout(() => { ui.passportToast.hidden = true; }, 3400);
    }
  });
  syncPassportButtons();

  function syncAtmosphereButtons() {
    const cur = atmosphere.getCurrent();
    sceneAnim.mountainLight.setMode(cur);
    riderVis.night.value = cur.nightFactor;
    npcSkiers.setLight(cur.id);
    ribbon.setLight(cur.id);
    spray.setLight(cur.id);
    if (ui.sbAtmoBtn) ui.sbAtmoBtn.textContent=cur.shortLabel.split(' ').at(-1);
    const label=cur.shortLabel.split(' ').at(-1);
    $('hud-light-label').textContent=label;
    if(ui.btnAtmoFull)ui.btnAtmoFull.textContent='时段 · '+label;
    if (ui.btnPhotoAtmo) ui.btnPhotoAtmo.textContent='时段 · '+cur.shortLabel.split(' ').at(-1);
  }
  function setAtmosphereMode(modeId) {
    const p = atmosphere.setMode(modeId);
    syncAtmosphereButtons();
    updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
    floodlights.updateNearestLights(phys.pos.x, phys.pos.z);
    if(state==='photo')studio.invalidate();
    else renderScene();
    return p.id;
  }
  function cycleAtmosphere() {
    const p = atmosphere.cycle();
    syncAtmosphereButtons();
    updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
    floodlights.updateNearestLights(phys.pos.x, phys.pos.z);
    if(state==='photo')studio.invalidate();
    else renderScene();
    return p.id;
  }
  syncAtmosphereButtons();
  const weatherButtons=document.querySelectorAll('[data-snowfall]');
  function showWeather(){
    const weather=atmosphere.weather;
    for(const button of weatherButtons){
      button.textContent=button.closest('.sb-settings')?weather.label:'降雪 · '+weather.label;
      button.setAttribute('aria-label','当前'+weather.label+'，切换降雪强度');
    }
    if(state==='photo')studio.invalidate();
    return weather.id;
  }
  function cycleWeather(){
    atmosphere.cycleWeather();
    if((state==='tour'&&tour.paused)||state==='photo'){
      atmosphere.setWeather(atmosphere.weather.id,true);
    }
    return showWeather();
  }
  for(const button of weatherButtons)button.addEventListener('click',cycleWeather);
  atmosphere.setWeather(params.get('weather'),true);
  showWeather();
  const reqAtmo = params.get('atmo');
  if (reqAtmo) setAtmosphereMode(reqAtmo);

  let stateBeforePassport = 'sandbox';
  function openPassport() {
    if (state === 'passport') return;
    stateBeforePassport = state;
    state = 'passport';
    syncPassportButtons();
    if (ui.passportGrid) {
      const s = passport.getSummary();
      ui.passportGrid.innerHTML = s.stamps
        .map(
          (st) => `
          <div class="passport-stamp${st.unlocked ? ' is-unlocked' : ''}">
            <div class="passport-stamp__icon">${st.icon}</div>
            <div class="passport-stamp__body">
              <strong>${st.title}</strong>
              <span>${st.desc}</span>
            </div>
            <span class="passport-stamp__state">${st.unlocked ? '✓ 已打卡' : '待探索'}</span>
          </div>`
        )
        .join('');
    }
    if (ui.passportOverlay) ui.passportOverlay.hidden = false;
    ui.touchLayer.hidden = true;
  }
  function closePassport() {
    if (state !== 'passport') return;
    if (ui.passportOverlay) ui.passportOverlay.hidden = true;
    state = stateBeforePassport;
    syncTouchUi();
  }

  let stateBeforePhoto='playing',photoRunner=null;
  const studio=new PhotoStudio(renderer,camera,world,isTouchDevice,{
    sun:cycleAtmosphere,snow:cycleWeather,exit:exitPhotoMode,
    info:()=>({light:atmosphere.getCurrent().shortLabel.split(' ').at(-1),weather:atmosphere.weather.label}),
    render(index){
      if(index!==0){
        renderer.render(scene,camera);
        return;
      }
      const p=studio.lens.subject;
      updateSunFollow(p.x,p.y,p.z);
      floodlights.updateNearestLights(p.x,p.z);
      const car=stateBeforePhoto==='ride'?ride:tour.trip;
      sceneAnim.updateAnimated(0,elapsedAnim,false,camera,car,tour.active?null:photoRunner);
      renderScene(0);
    },
  });
  function enterPhotoMode(){
    if(!['playing','inspect','finished','tour','ride'].includes(state))return;
    if(state==='tour'&&tour.run&&!tour.runner)return;
    stateBeforePhoto=state;
    const live=state==='playing';
    const runner=state==='finished'&&finishReplay.active?finishTape.view:
      state==='tour'?tour.runner:state==='ride'?null:phys;
    photoRunner=runner;
    const rider=!!runner,seat=state==='ride'&&ride.mode!==0;
    const point=new THREE.Vector3();
    let code,title,detail,heading,targets;
    if(rider){
      const tr=runner.currentTrail||runner.activeTrail||phys.activeTrail;
      const info=formatTrailInfo(tr,runner.inPowderZone);
      code=info.code;
      title=info.name;
      riderVis.root.updateMatrixWorld(true);
      const rig=riderVis.currentBoard==='ski'?riderVis.skiRig:riderVis.snowboardRig;
      const glasses=visorCenter(rig);
      if(glasses)targets=[glasses,riderVis.root.position.clone()];
      point.copy(riderVis.root.position);
      point.y+=runner.isGrabbing ? .562 : .825;
      heading=runner.heading;
      detail=riderVis.currentBoard==='ski'?'双板':'单板';
    }else{
      if(state==='ride'){
        point.set(0,1.18,0).applyMatrix4(ride.car.matrix);
        code=ride.route.name;
        title=code+' 索上行';
        detail=(ride.car.id+1)+(ride.route.chair?' 号椅':' 号厢');
        code='';
      }else{
        point.copy(tour.subject);
        title=tour.stop.title;
        code=tour.trip?tour.stop.lift:'';
        detail=tour.trip?(tour.trip.car.id+1)+(tour.trip.route.chair?' 号椅':' 号厢'):'';
      }
      heading=Math.atan2(camera.position.x-point.x,camera.position.z-point.z);
    }
    const labels=seat?['原机位','左看','右看','回望']:rider?['原机位','迎面','侧拍','俯瞰']:['原机位','近景','侧面','高位'];
    const scale=rider?1:Math.max(4.85,point.distanceTo(camera.position));
    const meta={code,title,detail,height:Math.round(rider?runner.pos.y:point.y)};
    state='photo';
    guides.hide(false);
    jumpQueued=false;
    for(const key in input)input[key]=false;
    touchState.leftCount=touchState.rightCount=0;
    touchState.tuck=touchState.jump=false;
    ui.touchBrakePill.hidden=true;
    audio.update(phys,false);
    if(atmosphere.transition)atmosphere.setWeather(atmosphere.weather.id,true);
    studio.open({point,scale,heading,rider,live,seat,meta,labels,targets});
  }
  function exitPhotoMode(){
    if(state!=='photo')return;
    studio.close();
    photoRunner=null;
    state=stateBeforePhoto;
    camera.aspect=innerWidth/innerHeight;
    camera.updateProjectionMatrix();
    if(innerWidth!==studio.restore.x||innerHeight!==studio.restore.y){
      applyQuality(qualityIdx);
      resultScreen.resize();
    }
    syncTouchUi();
    if(state==='playing')updateArTrailMarkers(.016,true);
    if(state==='tour')tour.aim();
    lastTs=performance.now();
  }

  let selectedDropId = 'd14-qingyun';
  let selectedLiftExitId = world.liftExits?.[0]?.id || 'lift-exit-G';
  let switcherTab = 'lifts';
  let minimalHud = true;
  let arMarkersEnabled = true;
  let npcEnabled = true;
  function setMinimalHud(flag) {
    minimalHud = Boolean(flag);
    document.body.classList.toggle('hud-minimal', minimalHud);
    $('hud-more-label').textContent=minimalHud?'更多':'收起';
    ui.btnHudMore.setAttribute('aria-expanded',String(!minimalHud));
  }
  setMinimalHud(true);

  function setArMarkersEnabled(flag) {
    arMarkersEnabled = Boolean(flag);
    if (ui.btnWingPin) ui.btnWingPin.textContent = arMarkersEnabled ? '引导 · 开' : '引导 · 关';
    if(!arMarkersEnabled)guides.hide();
  }
  setArMarkersEnabled(true);

  function setNpcEnabled(flag) {
    npcEnabled = Boolean(flag);
    npcSkiers.setEnabled(npcEnabled);
    if (ui.btnNpcToggle) ui.btnNpcToggle.textContent = npcEnabled ? '雪友 · 开' : '雪友 · 关';
  }
  setNpcEnabled(true);
  let selectedMission = world.manifest.missions?.[0] || null;
  let activeMission = null;
  const finishTape=new FinishTape(riderVis);
  const finishReplay=new FinishReplay({world,rider:riderVis,camera,spray,npc:npcSkiers,ghost,tape:finishTape});
  const resultScreen=resultPanel(camera,finishReplay,enterPhotoMode);
  function clearFinish(){
    tourUI.close();
    resultScreen.close();
    finishTape.reset();
  }
  let finishShown = false;
  let landingShakeLatch = false;
  let latestShareToken = null;
  let pageHidden = false;

  // 触控模式：触屏设备或 URL ?touch=1 自动启用，也支持 PC 手动预览
  let touchMode = params.get('touch') === '1' ? 'on' : isTouchDevice ? 'auto' : 'off';

  function syncTouchUi() {
    const show = state === 'playing' && (touchMode === 'on' || (touchMode === 'auto' && isTouchDevice));
    ui.touchLayer.hidden = !show;
    ui.hud.classList.toggle('has-touch',show);
    ui.sbTouchBtn.textContent = `触控 · ${touchMode === 'on' ? '开启' : touchMode === 'off' ? '关' : '自动'}`;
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
      ui.sbCardPb.textContent = `最佳 ${formatTimeTenths(pb.bestTime)}`;
    } else {
      ui.sbCardPb.hidden = true;
    }

    ui.sbQuickList.querySelectorAll('.sb-quick-chip').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.id === meta.id);
      el.setAttribute('aria-pressed',String(el.dataset.id===meta.id));
    });
  }

  function missionHint(m){
    if(m.id==='mission-beimei')return 'D14 青云大道 → 避开左侧 D25 往 M 索的岔路 → J4 左切 D16 往北美时光';
    return m.id==='mission-rime'?'D 索上站 → H6 岗梁道 → 接入 E14 星光大道回奥体':m.routeCue;
  }
  let mapMode='lifts';
  function pickLift(id,scroll=false){
    const exit=world.liftExits.find(e=>e.id===id);
    if(!exit)return;
    selectedLiftExitId=id;
    for(const el of ui.sbLiftList.children){
      const chosen=el.dataset.exitId===id;
      el.classList.toggle('is-active',chosen);
      el.setAttribute('aria-pressed',String(chosen));
      if(chosen&&scroll)el.scrollIntoView({block:'nearest'});
    }
    sandbox.setMode('lifts',id);
    sandbox.selectDropPoint(exit.primaryTrailId);
  }
  sandbox.selectLift=id=>pickLift(id,true);
  sandbox.pickTrail=id=>{
    if(state!=='sandbox')return;
    selectedDropId=id;
    setMapMode('free',false);
    const selected=ui.sbQuickList.querySelector('.is-active');
    selected?.scrollIntoView({block:'nearest'});
  };

  function setMapMode(mode,scroll=true){
    mapMode=mode;
    for(const tab of document.querySelectorAll('#sandbox-tabs .sb-tab')){
      const selected=tab.dataset.tab===mode;
      tab.classList.toggle('is-active',selected);
      tab.setAttribute('aria-pressed',String(selected));
    }
    ui.sbLiftsView.hidden=mode!=='lifts';
    ui.sbFreeView.hidden=mode!=='free';
    ui.sbMissionsView.hidden=mode!=='missions';
    sandbox.setMode(mode);
    if(mode==='missions'&&selectedMission)sandbox.highlightMission(selectedMission);
    else if(mode==='lifts')pickLift(selectedLiftExitId,scroll);
    else sandbox.selectDropPoint(selectedDropId);
  }
  for(const [id,factor] of [['map-plus',.785],['map-minus',1/.785]]){
    $(id).addEventListener('click',()=>sandbox.zoom(factor));
  }
  $('map-home').addEventListener('click',()=>sandbox.reset());
  const more=$('sb-more');
  document.addEventListener('pointerdown',e=>{
    if(more.open&&!more.contains(e.target))more.open=false;
  });
  window.addEventListener('keydown',e=>{
    if(e.code==='Escape'&&more.open){more.open=false;e.preventDefault()}
  },true);

  // 渲染沙盘三 Tab 列表（7 大索道出口 / 12 条统一编号-道名雪道 / 4 条认路任务）
  function buildSandboxLists() {
    if (ui.sbLiftList) {
      ui.sbLiftList.innerHTML = '';
      for (const ex of world.liftExits || []) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `lift-exit-card${selectedLiftExitId === ex.id ? ' is-active' : ''}`;
        card.dataset.exitId = ex.id;
        const name=ex.title.split('·').at(-1).trim();
        const routes=ex.directTrails.map(t=>t.startsWith('⚡')?'公园':t.startsWith('🌲')?'粉雪':t.split('-')[0]);
        card.innerHTML=`<b>${ex.liftCode[0]}</b><strong>${name}</strong>
          <small>${ex.elevM} m</small><span>${routes.join('　/　')}</span>`;
        card.setAttribute('aria-label',ex.title+' '+ex.elevM+'米');
        card.title=ex.directTrails.join(' · ');
        card.addEventListener('click',()=>pickLift(ex.id));
        ui.sbLiftList.appendChild(card);
      }
    }

    ui.sbQuickList.innerHTML = '';
    const allDrops = [
      ...world.featuredTrails.map((t) => {
        const info = formatTrailInfo(t, false);
        return { id: t.id, label: t.isPark ? '地形公园' : info.display };
      }),
      { id: 'zone-powder', label: '树林粉雪' },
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
        <p>${missionHint(m)}</p>
      `;
      card.setAttribute('aria-pressed',String(selectedMission?.id===m.id));
      card.addEventListener('click', () => {
        selectedMission = m;
        for(const el of ui.sbMissionList.children)el.setAttribute('aria-pressed',String(el===card));
        ui.sbMissionList.querySelectorAll('.mission-card').forEach((c) => c.classList.remove('is-active'));
        card.classList.add('is-active');
        sandbox.highlightMission(m);
      });
      ui.sbMissionList.appendChild(card);
    }
  }
  buildSandboxLists();

  // V0.85 从 7 大主力索道上站出口（4.8m 净宽平台前）出发
  function launchLiftExit(exitId, immediate = false) {
    clearFinish();
    const ex = (world.liftExits || []).find((e) => e.id === exitId) || world.liftExits?.[0];
    if (!ex) {
      launchDrop('d14-qingyun', null, immediate);
      return;
    }
    selectedLiftExitId = ex.id;
    selectedDropId = ex.primaryTrailId;
    audio.unlock();
    activeMission = null;
    phys.activeMission = null;
    zones.resetRun();
    ribbon.clear();
    spray.clear();
    finishShown = false;
    landingShakeLatch = false;
    latestShareToken = null;

    phys.resetToLiftExit(ex);
    ghost.startRun(ex.primaryTrailId);
    npcSkiers.seedAroundPlayer(phys);
    riderVis.snapRig(phys);
    riderVis.update(phys, world, 1 / 60);
    updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
    floodlights.updateNearestLights(phys.pos.x, phys.pos.z);

    ui.sandboxUi.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.switcherOverlay.hidden = true;
    ui.chalOverlay.hidden = true;
    ui.hudMissionCue.hidden = true;

    startChase(immediate);
  }

  function startChase(immediate){
    const play=()=>{
      camRig.snap(phys);
      state='playing';
      arrival?.start(phys);
      updateBoarding();
      syncShadowActive();
      ui.hud.hidden=false;
      syncTouchUi();
    };
    if(immediate){
      sandbox.exitImmediate();
      play();
    }else{
      state='swoop';
      syncShadowActive();
      const {eye,look,fov}=camRig.destination(phys);
      sandbox.swoopTo(eye,look,play,fov);
    }
  }

  // 空降开滑
  function launchApproach(dock){
    selectedLiftExitId=dock.exitId;
    selectedDropId=dock.link;
    launchDrop(dock.link,null,true,null,true);
  }

  function launchDrop(dropId, mission = null, immediate = false, practiceGate = null,shortTransfer=false) {
    clearFinish();
    audio.unlock();
    activeMission = mission;
    phys.activeMission = mission;
    zones.resetRun();
    ribbon.clear();
    spray.clear();
    finishShown = false;
    landingShakeLatch = false;
    latestShareToken = null;

    if (dropId === 'zone-powder') {
      phys.resetToPowderZone();
      ghost.startRun('zone-powder');
    } else {
      phys.resetToTrail(dropId,mission?null:practiceGate,shortTransfer);
      ghost.startRun(phys.practiceGate||phys.transfer?null:dropId);
      if(phys.practiceGate)setArMarkersEnabled(true);
    }

    npcSkiers.seedAroundPlayer(phys);
    riderVis.snapRig(phys);
    riderVis.update(phys, world);
    updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
    floodlights.updateNearestLights(phys.pos.x, phys.pos.z);
    ui.sandboxUi.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.switcherOverlay.hidden = true;
    ui.chalOverlay.hidden = true;

    if (mission) {
      ui.hudMissionCue.hidden = false;
      ui.hudMissionCue.textContent = `🧭 任务「${mission.name}」 · ${missionHint(mission)}`;
    } else {
      ui.hudMissionCue.hidden = true;
    }

    startChase(immediate);
  }

  const tour=new Tour({
    camera,world,rider:riderVis,lifts:sceneAnim.lifts,effects:skierFX,
    ghost,npc:npcSkiers,spray,ribbon,
  });
  const tourUI=tourPanel(tour,{
    go:id=>{
      selectedDropId=id;
      mapMode='free';
      launchDrop(id,null,true);
    },
    map:stop=>{
      selectedDropId=stop.route;
      selectedLiftExitId='lift-exit-'+stop.lift;
      mapMode='free';
      enterSandbox();
    },
    race:()=>showChallenger(parkChallenger(world)),
    ride:code=>{
      selectedLiftExitId='lift-exit-'+code;
      mapMode='lifts';
      enterSandbox();
      enterRide(selectedLiftExitId);
    },
  });
  function enterTour(key,options={}){
    clearFinish();
    sandbox.exitImmediate();
    ui.sandboxUi.hidden=false;
    ui.hud.hidden=ui.arTrailLayer.hidden=ui.touchLayer.hidden=true;
    more.open=false;
    state='tour';
    syncShadowActive();
    tourUI.open(key,options);
    document.activeElement?.blur();
  }
  $('sb-tour').addEventListener('click',()=>enterTour());
  $('sb-guests').addEventListener('click',()=>{
    more.open=false;
    enterTour('freestyle');
  });

  function enterSandbox() {
    clearFinish();
    ghost.setChallenger(null);
    state = 'sandbox';
    syncShadowActive();
    ui.hud.hidden = true;
    ui.finish.hidden = true;
    ui.fullmap.hidden = true;
    ui.switcherOverlay.hidden = true;
    ui.touchLayer.hidden = true;
    ui.sandboxUi.hidden = false;
    ui.arTrailLayer.hidden=true;
    more.open=false;
    sandbox.enter(selectedDropId);
    setMapMode(mapMode);
    sandbox.updateCamera(0);
  }

  // V0.85 极简清晰双模式选点看板（Tab 1: 索道出口出发 | Tab 2: 按难度分组的 编号-道名 雪道）
  function setSwitcherTab(tabName) {
    switcherTab = tabName === 'trails' ? 'trails' : 'lifts';
    document.querySelectorAll('#sw-mode-tabs .sw-tab').forEach((t) => {
      t.classList.toggle('is-active', t.dataset.swtab === switcherTab);
    });
    if (ui.switcherLiftsBody) ui.switcherLiftsBody.hidden = switcherTab !== 'lifts';
    if (ui.switcherTrailsBody) ui.switcherTrailsBody.hidden = switcherTab !== 'trails';
  }

  function renderSwitcherList() {
    // 1. 索道出口出发（7 大主力上站出口）
    if (ui.switcherLiftGrid) {
      ui.switcherLiftGrid.innerHTML = '';
      for (const ex of world.liftExits || []) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sw-lift-card${selectedLiftExitId === ex.id ? ' is-current' : ''}`;
        btn.innerHTML = `
          <div class="lift-exit-card__head">
            <strong>🚡 ${ex.title}</strong>
            <span class="lift-elev-badge">${ex.elevM}m</span>
          </div>
          <div class="lift-trail-chips">${ex.directTrails.map((t) => `<span class="lift-trail-chip">${t}</span>`).join('')}</div>
          <div class="sw-lift-card__desc">${ex.desc}</div>
        `;
        btn.addEventListener('click', () => launchLiftExit(ex.id, true));
        const item=document.createElement('div');
        item.className='sw-departure';
        const board=document.createElement('button');
        board.type='button';
        board.className='sw-board';
        board.textContent='乘'+ex.liftCode+'观景';
        board.addEventListener('click',()=>enterRide(ex.id));
        const lower=world.liftDocks.find(d=>d.exitId===ex.id&&!d.upper);
        item.append(btn,board);
        if(lower){
          const approach=document.createElement('button');
          approach.className='sw-board sw-approach';
          approach.type='button';
          approach.textContent='滑向 '+lower.code+' 索下站';
          approach.addEventListener('click',()=>launchApproach(lower));
          item.append(approach);
        }
        ui.switcherLiftGrid.appendChild(item);
      }
    }

    // 2. 按雪道出发（按初级绿 / 中级蓝 / 高级黑 / 粉雪与公园清晰分组，统一「编号-道名」）
    const activeId = phys.inPowderZone ? 'zone-powder' : phys.currentTrail?.id || selectedDropId;
    const allItems = [
      ...world.featuredTrails.map((t) => {
        const info = formatTrailInfo(t, false);
        const shortLift = (t.startLift || '').split('(')[0].trim();
        const shortBase = (t.targetBase || '').replace(/^Base-\d\s*·\s*/, '').split('(')[0].trim();
        return {
          id: t.id,
          title: info.display,
          group: t.isPark ? 'special' : t.difficulty,
          difficulty: t.isPark ? 'park' : t.difficulty,
          meta: `${(t.lengthM / 1000).toFixed(1)} km · 落差 ${t.verticalDrop}m · ${shortLift} → ${shortBase}`,
        };
      }),
      {
        id: 'zone-powder',
        title: '🌲 大顶子山粉雪区',
        group: 'special',
        difficulty: 'powder',
        meta: '深粉雪穿林 · G索顶门 → 汇回 D14-青云 / D9-九号',
      },
    ];

    const groups = [
      { key: 'easy', label: '初级绿道', dot: 'level-dot--green' },
      { key: 'intermediate', label: '中级蓝道', dot: 'level-dot--blue' },
      { key: 'advanced', label: '高级黑道', dot: 'level-dot--black' },
      { key: 'special', label: '树林粉雪与地形公园', dot: 'level-dot--powder' },
    ];

    ui.switcherGrid.innerHTML = '';
    for (const grp of groups) {
      const members = allItems.filter((it) => it.group === grp.key);
      if (!members.length) continue;
      const sec = document.createElement('div');
      sec.className = 'sw-group';
      sec.innerHTML = `<div class="sw-group__head"><span class="level-dot ${grp.dot}"></span>${grp.label}</div>`;
      const grid = document.createElement('div');
      grid.className = 'sw-group__grid';
      for (const item of members) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isCur = item.id === activeId;
        btn.className = `sw-item sw-item--clean${isCur ? ' is-current' : ''}`;
        const pb = ghost.loadPB(item.id);
        const badgeText = isCur ? '当前所在' : pb ? `👻 ${formatTimeTenths(pb.bestTime)}` : '';
        btn.innerHTML = `
          <div class="sw-item__top">
            <span class="sw-item__title"><span class="level-dot ${grp.dot}"></span>${item.title}</span>
            ${badgeText ? `<span class="sw-item__badge">${badgeText}</span>` : ''}
          </div>
          <div class="sw-item__meta">${item.meta}</div>
        `;
        btn.addEventListener('click', () => {
          selectedDropId = item.id;
          launchDrop(item.id, null, true);
        });
        grid.appendChild(btn);
      }
      sec.appendChild(grid);
      ui.switcherGrid.appendChild(sec);
    }
    setSwitcherTab(switcherTab);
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
    const opponent=decodeGhostShareToken(m[1],world);
    if(!opponent||!(opponent.trailId==='zone-powder'||world.trails.some(t=>t.id===opponent.trailId)))return null;
    return opponent;
  }

  // 键盘与手机双区多点触控输入
  const input = { left: false, right: false, up: false, down: false, jump: false, grab: false };
  const touchState = { leftCount: 0, rightCount: 0, tuck: false, jump: false };
  let jumpQueued = false;

  let restoreTrip=null;
  const rideUI=ridePanel(ride,renderer.domElement,atmosphere,{
    sun:cycleAtmosphere,snow:cycleWeather,
    exit:()=>leaveRide(false),ski:()=>leaveRide(true),alternate:()=>leaveRide(true,true),
  });
  const liftButton=$('lift-board');
  function updateBoarding(){
    const next=liftApproach(phys);
    liftButton.hidden=!next?.ready;
    if(next?.ready&&liftButton.dataset.lift!==next.dock.code){
      const dock=next.dock;
      liftButton.dataset.lift=dock.code;
      $('lift-board-name').textContent='乘 '+dock.code+' 索';
      $('lift-board-place').textContent=dock.title;
      liftButton.setAttribute('aria-label','乘 '+dock.code+' 索前往'+dock.title);
    }
    return next;
  }
  function boardHere(){
    if(state!=='playing'||ui.hud.hidden)return false;
    const here=liftApproach(phys);
    if(!here?.ready)return false;
    return enterRide(here.dock.exitId,{view:'outside'});
  }
  liftButton.addEventListener('click',boardHere);

  function enterRide(exitId,options={}){
    const st=world.liftExits.find(ex=>ex.id===exitId);
    const car=rideFor(sceneAnim.lifts,st);
    if(!car||ride.car)return false;
    const objects=[riderVis.root,skierFX,ghost.pbMesh,ghost.challengerMesh];
    const panels=[ui.sandboxUi,ui.hud,ui.switcherOverlay,ui.touchLayer,ui.arTrailLayer,ui.passportToast].filter(Boolean);
    restoreTrip={state,objects:objects.map(o=>[o,o.visible]),panels:panels.map(o=>[o,o.hidden]),
      focus:document.activeElement,azimuth:sandbox.azimuth,pitch:sandbox.pitch,distance:sandbox.distance};
    for(const o of objects)o.visible=false;
    for(const o of panels)o.hidden=true;
    document.activeElement?.blur();
    sandbox.exitImmediate();
    state='ride';
    syncShadowActive();
    jumpQueued=false;
    for(const key in input)input[key]=false;
    touchState.leftCount=touchState.rightCount=0;
    touchState.tuck=touchState.jump=false;
    ui.touchBrakePill.hidden=true;
    guides.nav.tap=null;
    ride.start(st,car,{...options,board:phys.boardType});
    sceneAnim.lifts.update(0,0,ride);
    ride.aim(0);
    rideUI.open();
    if(options.clean)rideUI.clear(true);
    return true;
  }

  function leaveRide(ski,alternate=false){
    if(!ride.car)return;
    const id=ride.station.id;
    const dock=ride.route.towers[0].dock;
    const prev=restoreTrip;
    ride.stop();
    rideUI.close();
    for(const [o,value] of prev.objects)o.visible=value;
    for(const [o,value] of prev.panels)if(o!==ui.passportToast)o.hidden=value;
    state=prev.state;
    restoreTrip=null;
    sceneAnim.lifts.update(0,0);
    if(ski){
      hudTrail=null;
      if(alternate&&dock){
        selectedDropId=dock.alternate;
        selectedLiftExitId=world.liftDocks.find(d=>d.link===selectedDropId)?.exitId||id;
        launchDrop(selectedDropId,null,true);
        return;
      }
      launchLiftExit(id,true);
      return;
    }
    if(state==='sandbox'){
      enterSandbox();
      Object.assign(sandbox,{azimuth:prev.azimuth,pitch:prev.pitch,distance:prev.distance});
      sandbox.updateCamera(0);
    }
    syncShadowActive();
    updateSunFollow(phys.pos.x,phys.pos.y,phys.pos.z);
    floodlights.updateNearestLights(phys.pos.x,phys.pos.z);
    prev.focus?.focus({preventScroll:true});
  }
  $('btn-ride').addEventListener('click',()=>enterRide(selectedLiftExitId));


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
      airSteer: true,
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
      if (el.setPointerCapture) el.setPointerCapture(e.pointerId);
      sync();
      if(touchState.leftCount&&touchState.rightCount)guides.nav.tap=null;
      else if(state==='playing')guides.tapEdge(sideKey==='leftCount'?'left':'right');
    });
    const end = (e) => { pointers.delete(e.pointerId); sync(); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', e=>{
      if(pointers.has(e.pointerId))guides.nav.tap=null;
      end(e);
    });
    el.addEventListener('lostpointercapture', end);
  }
  bindTouchZone(ui.touchLeft, 'leftCount');
  bindTouchZone(ui.touchRight, 'rightCount');

  const tuckPointers = new Set();
  ui.touchBtnTuck.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (ui.touchBtnTuck.setPointerCapture) ui.touchBtnTuck.setPointerCapture(e.pointerId);
    tuckPointers.add(e.pointerId);
    touchState.tuck = tuckPointers.size > 0; ui.touchBtnTuck.classList.add('is-pressed');
  });
  const endTuck = (e) => {
    if (e?.pointerId != null) tuckPointers.delete(e.pointerId);
    else tuckPointers.clear();
    touchState.tuck = tuckPointers.size > 0;
    ui.touchBtnTuck.classList.toggle('is-pressed', touchState.tuck);
  };
  ui.touchBtnTuck.addEventListener('pointerup', endTuck);
  ui.touchBtnTuck.addEventListener('pointercancel', endTuck);
  ui.touchBtnTuck.addEventListener('lostpointercapture', endTuck);

  const jumpPointers = new Set();
  ui.touchBtnJump.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (ui.touchBtnJump.setPointerCapture) ui.touchBtnJump.setPointerCapture(e.pointerId);
    jumpPointers.add(e.pointerId);
    touchState.jump = jumpPointers.size > 0;
    if (phys.grounded) jumpQueued = true;
    ui.touchBtnJump.classList.add('is-pressed');
  });
  const endJump = (e) => {
    if (e?.pointerId != null) jumpPointers.delete(e.pointerId);
    else jumpPointers.clear();
    touchState.jump = jumpPointers.size > 0;
    ui.touchBtnJump.classList.toggle('is-pressed', touchState.jump);
  };
  ui.touchBtnJump.addEventListener('pointerup', endJump);
  ui.touchBtnJump.addEventListener('pointercancel', endJump);
  ui.touchBtnJump.addEventListener('lostpointercapture', endJump);

  function resetContact() {
    finishTape.reset();
    npcSkiers.resetEffects();
    ribbon.clear();
    spray.clear();
    riderVis.snapRig(phys);
  }

  function retryGate(){
    phys.rewindToLastJunction();
    resetContact();
    if(phys.practiceGate){
      zones.resetRun();
      npcSkiers.seedAroundPlayer(phys);
    }
    camRig.snap(phys);
  }

  function toggleBoard() {
    const next = phys.boardType === 'snowboard' ? 'ski' : 'snowboard';
    phys.setBoardType(next);
    riderVis.setBoardType(next);
    resetContact();
    const lbl = next === 'snowboard' ? '雪板 · 单板' : '雪板 · 双板';
    ui.btnBoardToggle.textContent = lbl;
    ui.sbBoardBtn.textContent = next==='snowboard'?'单板':'双板';
  }

  function toggleCamera() {
    const m = camRig.toggleMode();
    ui.btnCam.textContent = m === 'chase' ? '视角 · 追尾' : '视角 · 俯视';
  }

  function cycleCamPreset() {
    const p = camRig.cyclePreset();
    showLens(p);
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
    if(!ui.chalOverlay.hidden){
      if(e.code==='Escape'){e.preventDefault();ui.btnChalSandbox.click()}
      if(e.code==='Tab'){
        e.preventDefault();
        (document.activeElement===ui.btnChalAccept?ui.btnChalSandbox:ui.btnChalAccept).focus();
      }
      return;
    }
    if(state==='photo'){studio.ui.key(e);return}
    if(e.code==='KeyP'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&
        ['playing','finished','tour','ride','inspect'].includes(state)){
      e.preventDefault();enterPhotoMode();return;
    }
    if(state==='tour'&&tourUI.key(e))return;
    if(state==='ride'){rideUI.key(e);return;}
    if(state==='finished'){resultScreen.key(e);return;}
    if (e.code==='KeyB' && !e.altKey && !e.metaKey && !e.ctrlKey && !e.repeat &&
        (state==='playing' || state==='sandbox'||state==='tour')) {
      e.preventDefault();
      toggleBoard();
      return;
    }
    if (e.code==='KeyF' && !e.altKey && !e.metaKey && !e.ctrlKey && !e.repeat &&
        (state==='playing' || state==='sandbox'||state==='tour')) {
      e.preventDefault();
      cycleWeather();
      return;
    }
    if (e.code === 'KeyT' && state !== 'switcher' && state !== 'fullmap' && state !== 'passport') {
      e.preventDefault();
      cycleAtmosphere();
      return;
    }
    if (e.code === 'KeyM' && (state === 'playing' || state === 'fullmap')) { e.preventDefault(); toggleFullMap(); return; }
    if (e.code === 'KeyL' && (state === 'playing' || state === 'switcher')) {
      e.preventDefault();
      if (state === 'playing') openSwitcher(); else closeSwitcher();
      return;
    }
    if (e.code === 'Escape') {
      if (state === 'passport') { e.preventDefault(); closePassport(); return; }
      if (state === 'fullmap') { e.preventDefault(); toggleFullMap(); return; }
      if (state === 'switcher') { e.preventDefault(); closeSwitcher(); return; }
      if (state === 'playing') { e.preventDefault(); openSwitcher(); return; }
    }
    if (state !== 'playing') return;
    if((e.code==='Enter'||e.code==='NumpadEnter')&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
        (!e.target?.closest?.('button,input,a')||e.target===liftButton)&&boardHere()){
      e.preventDefault();
      return;
    }
    if(e.code==='F3'){
      e.preventDefault();
      if(!e.repeat)meter.hidden=!meter.hidden;
      return;
    }
    if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&/^(Digit|Numpad)[12]$/.test(e.code)){
      if(!e.repeat&&guides.select(Number(e.code.at(-1))-1))e.preventDefault();
      return;
    }
    if (e.code === 'KeyH') { e.preventDefault(); setMinimalHud(!minimalHud); return; }
    if (e.code === 'KeyV') { e.preventDefault(); cycleCamPreset(); return; }
    if (e.code === 'Tab' || e.code === 'KeyC') { e.preventDefault(); toggleCamera(); return; }
    if (e.code === 'KeyR') { e.preventDefault(); if(!e.repeat)retryGate(); return; }
    if (e.code === 'KeyY') { e.preventDefault(); launchDrop(selectedDropId, activeMission, true); return; }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) jumpQueued = true;
      // Space doubles as the one-key grab while it is held in the air.
      input.grab = true;
      return;
    }
    const action = keyMap[e.code];
    if (action) {
      e.preventDefault();
      if(!e.repeat&&(action==='left'||action==='right'))guides.tapEdge(action);
      if(action==='down')guides.nav.tap=null;
      input[action]=true;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') input.grab = false;
    const action = keyMap[e.code];
    if (action) input[action] = false;
  });

  // UI 按钮事件（沙盘三 Tab + 中途双 Tab）
  document.querySelectorAll('#sandbox-tabs .sb-tab').forEach(tab=>{
    tab.addEventListener('click',()=>setMapMode(tab.dataset.tab));
  });

  document.querySelectorAll('#sw-mode-tabs .sw-tab').forEach((tab) => {
    tab.addEventListener('click', () => setSwitcherTab(tab.dataset.swtab));
  });

  if (ui.btnSbLiftDrop) ui.btnSbLiftDrop.addEventListener('click', () => launchLiftExit(selectedLiftExitId, false));
  $('btn-practice').addEventListener('click',()=>{
    const gate=sandbox.profile.gate;
    if(gate&&gate.trailId===selectedDropId)launchDrop(selectedDropId,null,true,gate);
  });
  ui.btnSbDrop.addEventListener('click', () => launchDrop(selectedDropId, null, false));
  ui.btnSbStartMission.addEventListener('click', () => {
    if (selectedMission) launchDrop(selectedMission.startTrailId, selectedMission, false);
  });
  ui.sbBoardBtn.addEventListener('click', toggleBoard);
  ui.sbQualityBtn.addEventListener('click',cycleQuality);
  ui.btnQuality.addEventListener('click',cycleQuality);
  $('btn-lens').addEventListener('click',cycleCamPreset);
  ui.sbTouchBtn.addEventListener('click', () => {
    touchMode = touchMode === 'on' ? 'off' : 'on';
    syncTouchUi();
  });

  ui.btnSandbox.addEventListener('click', enterSandbox);
  ui.btnSandboxQuick.addEventListener('click', enterSandbox);
  ui.btnSwitcher.addEventListener('click', openSwitcher);
  ui.btnSwitcherFull.addEventListener('click', openSwitcher);
  ui.btnHudMore.addEventListener('click', () => setMinimalHud(!minimalHud));
  if (ui.btnWingPin) ui.btnWingPin.addEventListener('click', () => { setArMarkersEnabled(!arMarkersEnabled); updateArTrailMarkers(0.016, true); });
  if (ui.btnNpcToggle) ui.btnNpcToggle.addEventListener('click', () => setNpcEnabled(!npcEnabled));
  if (ui.btnCamDist) ui.btnCamDist.addEventListener('click', cycleCamPreset);
  if (ui.sbAtmoBtn) ui.sbAtmoBtn.addEventListener('click', cycleAtmosphere);
  if (ui.btnAtmoQuick) ui.btnAtmoQuick.addEventListener('click', cycleAtmosphere);
  if (ui.btnAtmoFull) ui.btnAtmoFull.addEventListener('click', cycleAtmosphere);
  if (ui.sbPassportBtn) ui.sbPassportBtn.addEventListener('click', openPassport);
  if (ui.btnPassportFull) ui.btnPassportFull.addEventListener('click', openPassport);
  if (ui.btnPassportClose) ui.btnPassportClose.addEventListener('click', closePassport);
  if (ui.btnPhotoQuick) ui.btnPhotoQuick.addEventListener('click', enterPhotoMode);
  if (ui.btnPhotoFull) ui.btnPhotoFull.addEventListener('click', enterPhotoMode);
  if (ui.btnPhotoAtmo) ui.btnPhotoAtmo.addEventListener('click', cycleAtmosphere);
  if (ui.btnPhotoExit) ui.btnPhotoExit.addEventListener('click', exitPhotoMode);
  $('tour-photo').addEventListener('click',enterPhotoMode);
  $('ride-photo').addEventListener('click',enterPhotoMode);
  ui.btnSwClose.addEventListener('click', closeSwitcher);
  ui.btnSwResume.addEventListener('click', closeSwitcher);
  ui.btnSwRestart.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnSwSandbox.addEventListener('click', enterSandbox);
  ui.minimapCanvas.addEventListener('click', () => {
    if (minimalHud && state === 'playing') toggleFullMap();
  });
  ui.btnCam.addEventListener('click', toggleCamera);
  ui.btnBoardToggle.addEventListener('click', toggleBoard);
  ui.btnRewind.addEventListener('click',retryGate);
  ui.btnMap.addEventListener('click', toggleFullMap);
  ui.btnMapExpand.addEventListener('click', toggleFullMap);
  ui.btnFullmapClose.addEventListener('click', toggleFullMap);
  ui.btnRestart.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnAudio.addEventListener('click', () => {
    audio.unlock();
    ui.btnAudio.textContent = audio.toggleMute() ? '声音 · 关' : '声音 · 开';
  });

  ui.btnFinReplay.addEventListener('click', () => launchDrop(selectedDropId, activeMission, true));
  ui.btnFinSandbox.addEventListener('click', enterSandbox);
  ui.btnFinContinue.addEventListener('click', () => {
    clearFinish();
    state='playing';
    camRig.snap(phys);
    ui.hud.hidden=false;
    syncTouchUi();
    updateArTrailMarkers(0,true);
  });

  ui.btnCopyShare.addEventListener('click', async () => {
    if (!latestShareToken) return;
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const url = `${baseUrl}#g=${latestShareToken}`;
    const text = `我在「北北的大湖」3D 北大湖滑完了【${formatTrailInfo(phys.activeTrail, false).display}】（${formatTimeTenths(phys.elapsedSec)} · 极速 ${Math.round(phys.maxSpeedReached * 3.6)} km/h${zones.trickScore > 0 ? ` · 特技 ${zones.trickScore} 分` : ''}${zones.comboBest > 1 ? ` · 最高连招 ${zones.comboBest} 段` : ''}），点链接，和我的金色身影同屏竞速：${url}`;
    try {
      await navigator.clipboard.writeText(text);
      ui.shareStatus.textContent = '✓ 挑战短链与战绩文案已复制，快去群里发给雪友！';
    } catch {
      ui.shareStatus.textContent = `短链已就绪：${url.slice(0, 68)}...`;
    }
  });

  function showChallenger(opponent){
    if(!opponent)return;
    pendingChallenger=opponent;
    selectedDropId=opponent.trailId;
    mapMode='free';
    const park=selectedDropId==='zone-park';
    const tr=world.trails.find(t=>t.id===selectedDropId);
    const info=formatTrailInfo(tr,selectedDropId==='zone-powder');
    if(park)enterTour('park',{pause:true,progress:.737,clean:false});
    else enterSandbox();
    ui.sandboxUi.inert=true;
    ui.sandboxUi.style.visibility='hidden';
    ui.chalOverlay.classList.toggle('on-piste',park);
    ui.chalTitle.textContent=info.name;
    $('chal-code').textContent=info.code;
    $('chal-nick').textContent=opponent.nick||'雪友';
    $('chal-board').textContent=opponent.boardType==='ski'?'双板':'单板';
    $('chal-time').textContent=formatTimeTenths(opponent.bestTime);
    $('chal-speed').textContent=opponent.maxSpeedKmh;
    $('chal-tricks').hidden=opponent.trickScore==null;
    $('chal-points').textContent=opponent.trickScore??'';
    const touch=touchMode==='on'||(touchMode==='auto'&&isTouchDevice);
    ui.chalDesc.textContent=park
      ?'金色身影是对手。'+(touch?'按住加速，Space 会按当前姿态自动做平花，左右滑屏微调落点，落地自动识别正反脚。':'按 W 压低加速，Space 会按当前姿态自动做平花，A / D 微调方向，落地按板面朝向自动识别。')
      :'跟住金色身影，抢先冲线。'+(touch?'按住加速，轻点左右转弯。':'按 W 加速，A / D 转弯。');
    ui.chalOverlay.hidden=false;
    ui.btnChalAccept.focus({preventScroll:true});
  }
  function closeChallenge(){
    ui.chalOverlay.hidden=true;
    ui.sandboxUi.inert=false;
    ui.sandboxUi.style.visibility='';
    pendingChallenger=null;
  }
  ui.btnChalAccept.addEventListener('click',()=>{
    if(!pendingChallenger)return;
    ghost.setChallenger(pendingChallenger);
    closeChallenge();
    launchDrop(selectedDropId,null,state==='tour');
  });
  ui.btnChalSandbox.addEventListener('click',()=>{
    closeChallenge();
    enterSandbox();
  });

  // 切后台自动暂停渲染与音效防手机发热
  document.addEventListener('visibilitychange', () => {
    pageHidden = document.hidden;
    if (pageHidden) audio.update(phys, false);
  });

  window.addEventListener('resize', () => {
    if(state==='photo'){studio.resize();return}
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    resultScreen.resize();
    resizeScene();
  });

  // 直达挑战、乘车、指定雪道和地图优先于默认的雪场漫游
  setProgress(99,'准备第一帧画面…');
  pendingChallenger=parseChallengerFromHash()||(params.get('challenge')==='park'?parkChallenger(world):null);
  if(params.get('board')==='ski'&&phys.boardType!=='ski')toggleBoard();

  const approachCode=params.get('approach')?.toUpperCase();
  const lower=world.liftDocks.find(d=>!d.upper&&d.code===approachCode);
  if(pendingChallenger){
    if(!reqAtmo&&pendingChallenger.trailId==='zone-park')setAtmosphereMode('morning');
    showChallenger(pendingChallenger);
  } else if (params.has('ride')) {
    const id='lift-exit-'+params.get('ride').toUpperCase();
    const st=world.liftExits.find(e=>e.id===id);
    if(st){
      selectedLiftExitId=id;
      selectedDropId=st.primaryTrailId;
      ui.sbLiftList.querySelectorAll('.lift-exit-card').forEach(el=>el.classList.toggle('is-active',el.dataset.exitId===id));
    }
    enterSandbox();
    enterRide(id,{
      progress:params.get('position'),rate:params.get('pace'),view:params.get('cam'),
      paused:params.get('hold')==='1',clean:params.get('clean')==='1',
    });
  } else if(lower){
    launchApproach(lower);
  } else if (params.get('autostart') === '1') {
    const startId = params.get('trail') || 'd14-qingyun';
    selectedDropId=startId;
    mapMode='free';
    const gateNumber=Number(params.get('practice'));
    const gate=Number.isSafeInteger(gateNumber)&&gateNumber>0
      ?world.arJunctionsByTrail.get(startId)?.[gateNumber-1]:null;
    launchDrop(startId, null, true, gate);
  } else if(params.get('map')==='1'){
    enterSandbox();
  } else {
    if(!reqAtmo)setAtmosphereMode('morning');
    enterTour(params.get('tour'),{
      pause:params.has('hold')?params.get('hold')==='1':undefined,
      clean:params.get('clean')==='1',progress:params.get('position'),
    });
  }

  // 自动化全量验收探针
  window.__BEIDAHU_SIM__ = {
    getStatus: () => ({
      version: '0.9.0',
      dataVersion: world.manifest.version,
      state,
      weather: atmosphere.weather.id,
      atmosphere: atmosphere.getCurrent().id,
      atmosphereLabel: atmosphere.getCurrent().label,
      floodlights: floodlights.poleCount,
      topology: world.topologyStats,
      passport: passport.getSummary(),
      quality: QUALITY_TIERS[qualityIdx].id,
      qualityLabel: QUALITY_TIERS[qualityIdx].label,
      terrain: sceneAnim?.getTerrainStats ? sceneAnim.getTerrainStats() : null,
      camPreset: camRig.getPreset().id,
      minimalHud,
      npcEnabled,
      npcCount: npcSkiers.agents.length,
      liftExitCount: (world.liftExits || []).length,
      arMarkersEnabled,
      practiceGate:phys.practiceGate?.id||null,
      arMarkersCount: guides.markers.length,
      arMarkers: guides.markers.map(item=>({...item})),
      arDebug: {...guides.debug},
      blindCrestHint: guides.markers.find(m=>m.crest)||null,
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
    setAtmosphere: (modeId) => setAtmosphereMode(modeId),
    setWeather: (weatherId) => {
      atmosphere.setWeather(weatherId,true);
      showWeather();
      renderScene();
      return atmosphere.weather.id;
    },
    setPhotoMode: (flag) => {
      if (flag) enterPhotoMode(); else exitPhotoMode();
      return state === 'photo';
    },
    getPassport: () => passport.getSummary(),
    openPassport: () => { openPassport(); return state === 'passport'; },
    inspectNanlou: () => {
      touchMode = 'off';
      setAtmosphereMode('day');
      launchDrop('h18-nanlou', null, true);
      state = 'inspect';
      ui.touchLayer.hidden = true;
      const np = world.nanlouPlaza;
      if (np) {
        const fwdX = Math.sin(np.yaw), fwdZ = Math.cos(np.yaw);
        const rightX = -fwdZ, rightZ = fwdX;
        // 站在南楼山 1404.8M 石碑与木栈道正前方偏斜 14m，清晰展示 1404.8M 铭牌、双侧积雪原木栈道与贴地支脚
        const camX = np.x + fwdX * 13.5 + rightX * 3.2;
        const camZ = np.z + fwdZ * 13.5 + rightZ * 3.2;
        const camY = world.getHeight(camX, camZ) + 2.85;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(np.x, np.y + 1.65, np.z);
        camera.fov = 54;
        camera.updateProjectionMatrix();
        updateSunFollow(np.x, np.y, np.z);
        sceneAnim.updateAnimated(0.016, 1.2, false);
        updateArTrailMarkers(0.016, true);
        updateHud();
        minimap.drawMini(phys, ghost);
        renderScene();
      }
      return true;
    },
    inspectSummit: () => {
      touchMode = 'off';
      launchDrop('d14-qingyun', null, true);
      state = 'inspect';
      ui.touchLayer.hidden = true;
      const sp = world.summitPlaza;
      if (sp) {
        updateSunFollow(sp.x + sp.dx * 14, sp.y, sp.z + sp.dz * 14);
        // Frame the forecourt from outside the terminal's canopy.
        const camX=sp.x-sp.dx*4.33-sp.rx*5.12;
        const camZ=sp.z-sp.dz*4.33-sp.rz*5.12;
        camera.position.set(camX,world.getHeight(camX,camZ)+3.79,camZ);
        camera.lookAt(sp.x+sp.dx*17+sp.rx*12.7,sp.y+2.53,sp.z+sp.dz*17+sp.rz*12.7);
        camera.fov=61;
        camera.updateProjectionMatrix();
        sceneAnim.updateAnimated(0.016, 1.2, false);
        updateHud();
        minimap.drawMini(phys, ghost);
        renderScene();
      }
      return true;
    },
    openSwitcher: (tab = 'lifts') => {
      switcherTab = tab === 'trails' ? 'trails' : 'lifts';
      if (state === 'inspect') state = 'playing';
      openSwitcher();
      renderScene();
      return state === 'switcher';
    },
    inspectLiftExit: (exitId = 'lift-exit-G') => {
      touchMode = 'off';
      launchLiftExit(exitId, true);
      state = 'inspect';
      ui.touchLayer.hidden = true;
      const ex = (world.liftExits || []).find((e) => e.id === exitId) || world.liftExits?.[0];
      if (ex) {
        const fwdX = Math.sin(ex.exitYaw), fwdZ = Math.cos(ex.exitYaw);
        const rightX = -fwdZ, rightZ = fwdX;
        // 站在 G 索出口前方 22.5m 广角机位，一镜收尽红银索道站房、4.8m 出口主角、鲜红大吊厢、红色压雪车、一步青云石碑与红底 D14 雪道牌！
        const camX = ex.stationX + fwdX * 22.8 + rightX * 1.4;
        const camZ = ex.stationZ + fwdZ * 22.8 + rightZ * 1.4;
        const camY = world.getHeight(camX, camZ) + 4.3;
        camera.position.set(camX, camY, camZ);
        camera.lookAt(ex.stationX + fwdX * 3.8 - rightX * 0.4, ex.stationY + 2.35, ex.stationZ + fwdZ * 3.8 - rightZ * 0.4);
        camera.fov = 60;
        camera.updateProjectionMatrix();
        updateSunFollow(ex.spawnX, ex.stationY, ex.spawnZ);
        sceneAnim.updateAnimated(0.016, 1.4, false);
        updateHud();
        updateArTrailMarkers();
        minimap.drawMini(phys, ghost);
        renderScene();
      }
      return true;
    },
    testCollisions: () => {
      // 实测小角度擦网切向滑出 + 大角度正面兜网回弹（直接对准真实 B-Net 网段验证不穿网、不卡死、速度留存与事件触发）
      launchDrop('d14-qingyun', null, true);
      const seg = (world.netSegments && world.netSegments.length > 0)
        ? world.netSegments[Math.min(world.netSegments.length - 1, Math.floor(world.netSegments.length * 0.12))]
        : null;
      if (!seg) return { error: 'no netSegments' };
      const mx = (seg.x1 + seg.x2) * 0.5;
      const mz = (seg.z1 + seg.z2) * 0.5;
      // 切向量沿下坡方向对齐，法向量指向道内 (seg.nx, seg.nz)
      const tx = -seg.nz, tz = seg.nx;
      const inNx = seg.nx, inNz = seg.nz;

      // 1) 小角度 22° 擦网（速度方向 = cos(22°)·T - sin(22°)·inN）
      const ang1 = 22 * Math.PI / 180;
      const vx1 = tx * Math.cos(ang1) - inNx * Math.sin(ang1);
      const vz1 = tz * Math.cos(ang1) - inNz * Math.sin(ang1);
      const yaw1 = Math.atan2(vx1, vz1);
      phys.spawnAt(mx + inNx * 2.6 - tx * 3.0, mz + inNz * 2.6 - tz * 3.0, yaw1, 15.0);
      let grazeEvents = 0, grazeEndSpd = 0;
      for (let i = 0; i < 45; i++) {
        phys.step(1 / 60, { left: false, right: false, up: false, down: false, jump: false, grab: false });
        if (phys.collisionEvent?.type === 'net-graze') grazeEvents++;
      }
      grazeEndSpd = phys.speed;

      // 2) 大角度 78° 正面冲向护网（速度方向 = cos(78°)·T - sin(78°)·inN）
      const ang2 = 78 * Math.PI / 180;
      const vx2 = tx * Math.cos(ang2) - inNx * Math.sin(ang2);
      const vz2 = tz * Math.cos(ang2) - inNz * Math.sin(ang2);
      const yaw2 = Math.atan2(vx2, vz2);
      phys.spawnAt(mx + inNx * 3.0 - tx * 0.5, mz + inNz * 3.0 - tz * 0.5, yaw2, 16.0);
      let catchEvents = 0;
      for (let i = 0; i < 45; i++) {
        phys.step(1 / 60, { left: false, right: false, up: false, down: false, jump: false, grab: false });
        if (phys.collisionEvent?.type === 'net-catch') catchEvents++;
      }
      const catchRecovered = phys.netCatchTimer === 0 && phys.speed > 1.0;

      return {
        grazeEvents,
        grazeEndSpd: +grazeEndSpd.toFixed(2),
        grazeRetainedRatio: +(grazeEndSpd / 15.0).toFixed(2),
        catchEvents,
        catchRecovered,
        catchEndSpd: +phys.speed.toFixed(2),
      };
    },
    closeSwitcher: () => {
      closeSwitcher();
      renderScene();
      return state === 'playing';
    },
    setQuality: async (id) => {
      const idx = QUALITY_TIERS.findIndex((q) => q.id === id);
      if (idx < 0) return false;
      adaptive=false;
      pacing.reset();
      await applyQuality(idx);
      await atmosphere.sky.ready;
      renderScene();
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
      showLens(p);
      camRig.snap(phys);
      renderScene();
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
      renderScene();
      return true;
    },
    openSandbox: (selectId = 'd14-qingyun') => {
      selectedDropId = selectId;
      mapMode='free';
      enterSandbox();
      sandbox.updateCamera(0.016);
      renderScene();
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
        imprints.advance(1/60);
        ribbon.update(phys);
        spray.update(1 / 60, phys, 1.0);
      }
      updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
      floodlights.updateNearestLights(phys.pos.x, phys.pos.z);
      ghost.update(0.05, phys, phys.runDistanceM);
      npcSkiers.seedAroundPlayer(phys);
      npcSkiers.update(0.08, phys);
      camRig.mode = camMode;
      camRig.snap(phys);
      riderVis.update(phys, world, 1 / 60);
      updateArTrailMarkers(0.016, true);
      updateHud();
      minimap.drawMini(phys, ghost);
      if (freezeFrame) state = 'inspect';
      renderScene();
      return true;
    },
  };

  // 顶部高级感雪道 HUD 状态跟踪与平滑坡度采样
  const slopeNormalTmp = new THREE.Vector3();
  let smoothedSlopeDeg = 12;
  let lastHeroTrailKey = '';
  let hudTrail=null,hudPin=null;

  function updateArTrailMarkers(dt=.016,snap=false){
    if(!arMarkersEnabled||ui.hud.hidden||state!=='playing'&&state!=='inspect'){
      guides.hide(!arMarkersEnabled);
      return;
    }
    guides.update(camera,dt,snap,getMergedInput(),qualityIdx);
  }

  function updateTriwingHud(slopeDisplay, tr, destText, approach) {
    const info=approach?.guiding
      ?{diffKey:'intermediate',code:approach.dock.code+' 索',name:approach.ready?'下站乘车区':'换乘连接道'}
      :formatTrailInfo(tr,phys.inPowderZone);
    const hasOffTrail=Boolean(phys.offTrailHint);
    const isMissionWrong=hasOffTrail&&activeMission&&!activeMission.highlightTrailIds.includes(tr?.id);
    const heroKey=[info.diffKey,info.code,info.name,isMissionWrong?'wrong':'route'].join('|');
    if (heroKey !== lastHeroTrailKey) {
      lastHeroTrailKey = heroKey;
      ui.hudTrailHero.className = `tw-center tw-center--${info.diffKey}${isMissionWrong ? ' is-alert' : ''}`;
      ui.hudHeroShape.className = `tw-dot tw-dot--${info.diffKey}`;
      const onlyCode=info.name===info.code;
      ui.hudHeroCode.hidden = !info.code;
      ui.hudHeroSep.hidden = !info.code||onlyCode;
      ui.hudHeroCode.textContent = info.code;
      ui.hudHeroName.textContent = onlyCode?'':info.name;
    }

    if (tr.isPark) {
      ui.hudTrailHero.classList.remove('is-blind-cue');
      ui.hudHeroMeta.textContent=zones.cue(phys,riderVis.contact.air, !ui.touchLayer.hidden);
      ui.twProg.hidden=false;
      ui.twProgFill.style.width=(pisteLocation(world,phys).progress*100).toFixed(1)+'%';
      return;
    }
    const j=phys.upcomingJunction?.junction;
    const lock=phys.tracker.pin;
    const shortBase=(destText||'').replace(/^Base-\d+\s*·\s*/,'').split(/[（(]/)[0];
    if(approach){
      const {dock,ready,guiding}=approach;
      const steer=ui.touchLayer.hidden?'A / D 接管':'左右转向接管';
      const meta=ready?dock.vehicle+' → '+dock.title:guiding?'引导中 · '+steer:'往 '+dock.title;
      ui.hudHeroMeta.textContent=(guiding?ready?'':'往下站　·　':dock.code+' 索下站　·　')+meta;
      ui.twProg.hidden=true;
      return;
    }
    const turn=leftLiftExit(phys);
    if(turn){
      ui.hudHeroMeta.textContent='↖ 左前方  '+turn.code+' 索下站　·　上'+turn.title;
    }else if(isMissionWrong){
      ui.hudHeroMeta.textContent='偏离任务路线　·　按 R 返回岔口';
    }else if(lock){
      const target=lock.info.code||lock.display;
      ui.hudHeroMeta.textContent=target+' 已锁定　·　'+(ui.touchLayer.hidden?'A / D 转向':'手动转向');
    }else if(phys.practiceGate){
      const again=ui.touchLayer.hidden?'按 R 重试':'更多里可重试';
      const atGate=guides.nav.node===phys.practiceGate&&arMarkersEnabled;
      const entered=phys.practiceGate.branches.some(b=>b.targetTrail===tr);
      const keys=guides.nav.exits.length===2?'1 / 2':'1';
      ui.hudHeroMeta.textContent=atGate
        ?(ui.touchLayer.hidden?keys+' 选线　·　A / D 转向':'点路牌选线　·　手动转向')
        :(entered?'已进入支线':'岔口练习')+'　·　'+again;
    }else if(hasOffTrail){
      ui.hudHeroMeta.textContent='往 '+shortBase+'　·　按 R 返回岔口';
    }else if(j?.code&&!arMarkersEnabled){
      ui.hudHeroMeta.textContent=j.code+' '+j.name.split('（')[0]+'　'+phys.upcomingJunction.distM+' m';
    }else{
      ui.hudHeroMeta.textContent=info.diffText+'　·　坡度 '+slopeDisplay+'°　·　往 '+shortBase;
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

  // 物理固定步长独立于渲染分辨率和帧率。
  const FIXED_DT = 1 / 60;
  let acc = 0, lastTs = performance.now(), hudAcc = 0, elapsedAnim = 0;

  function updateHud() {
    hudTrail=phys.currentTrail;
    hudPin=phys.tracker.pin;
    const spdKmh = Math.round(phys.speed * 3.6);
    const dropM = Math.round(phys.verticalDrop);
    ui.hudSpeed.textContent = String(spdKmh);
    ui.hudMiniSpeed.textContent = String(spdKmh);
    ui.hudElev.textContent = `${Math.round(phys.pos.y)} m`;
    ui.hudDrop.textContent = `${dropM} m`;
    ui.hudMiniDrop.textContent = '落差 '+dropM+' m';
    $('radar-alt').textContent='海拔 '+Math.round(phys.pos.y)+' m';
    $('speed-ruler-fill').style.transform='scaleX('+Math.min(1,spdKmh/120).toFixed(3)+')';
    ui.hudTime.textContent = formatTime(phys.elapsedSec);

    if (ui.cinematicGrade) {
      const live = (state === 'playing' || state === 'inspect') && !ui.hud.hidden;
      const speedGrade = THREE.MathUtils.clamp((phys.speed - 8) / 18, 0, 1);
      const impactGrade = THREE.MathUtils.clamp(phys.action?.impact || 0, 0, 1);
      const atmosphereId = atmosphere.getCurrent().id;
      ui.cinematicGrade.classList.toggle('is-live', live);
      ui.cinematicGrade.dataset.atmo = atmosphereId;
      ui.cinematicGrade.style.setProperty('--grade-speed', speedGrade.toFixed(3));
      ui.cinematicGrade.style.setProperty('--grade-impact', impactGrade.toFixed(3));
      ui.cinematicGrade.style.setProperty('--grade-snow', THREE.MathUtils.clamp(atmosphere.precipitation || 0, 0, 1).toFixed(3));
      if (ui.cinematicSun) {
        // Keep the screen-space disc aligned with each authored sun direction
        // while allowing snow and speed to soften it naturally.
        const sun = atmosphere.getCurrent().sunDir;
        const sunX = THREE.MathUtils.clamp(.5 + sun.x * .27, .18, .86);
        const sunY = THREE.MathUtils.clamp(.34 - sun.y * .34, .08, .38);
        const alpha = atmosphereId === 'night' ? .075 : atmosphereId === 'morning' ? .46 : .31;
        const veil = THREE.MathUtils.clamp(1 - (atmosphere.precipitation || 0) * .72, .16, 1);
        ui.cinematicSun.classList.toggle('is-live', live);
        ui.cinematicSun.dataset.atmo = atmosphereId;
        ui.cinematicSun.style.setProperty('--sun-x', `${(sunX * 100).toFixed(2)}%`);
        ui.cinematicSun.style.setProperty('--sun-y', `${(sunY * 100).toFixed(2)}%`);
        ui.cinematicSun.style.setProperty('--sun-alpha', (alpha * veil).toFixed(3));
        ui.cinematicSun.style.setProperty('--sun-speed', speedGrade.toFixed(3));
      }
    }

    const approach=updateBoarding();
    let stanceText = phys.practiceGate?'岔口练习':'自由滑行';
    if (phys.crashTimer > 0) stanceText = '摔倒起身';
    else if(approach?.guiding)stanceText=phys.speed<.2?'候车区':'换乘滑行';
    else if (zones.isJibbing) stanceText = phys.boardType==='ski'?'双板直滑':'横板滑箱';
    else if (phys.boardType==='snowboard' && phys.action?.stanceAuto) stanceText = '落地自动换脚';
    else if (!phys.grounded && (phys.action?.freestyle||0) > .2) stanceText = phys.action.trickLabel;
    else if (phys.isGrabbing&&!phys.grounded) stanceText = phys.boardType==='ski'?'空中收腿':'空中抓板';
    else if (!phys.grounded) stanceText = '腾空飞跃';
    else if (phys.boardType==='snowboard' && phys.stanceTarget < 0) stanceText = 'Switch 滑行';
    else if (phys.inPowderZone) stanceText = '深粉冲浪';
    else if (phys.brakeAmount > 0.4) stanceText = '搓雪制动';
    else if (phys.tuckAmount > 0.4) stanceText = '压低加速';
    else if (phys.carveIntensity > 0.35) stanceText = '立刃转弯';
    ui.hudStance.textContent = stanceText;
    ui.hudMiniStance.textContent = stanceText;
    const action=phys.action||{};
    const actionLive=phys.boardType==='snowboard' && (action.freestyle>.08 || action.impact>.08 || action.preload>.08);
    ui.hudActionReadout.hidden=!actionLive;
    if(actionLive){
      const phaseLabels={
        preload:'压板 · 准备',
        air:(touchMode==='on'||(touchMode==='auto'&&isTouchDevice))?'空中 · 左右微调':'空中 · A / D 微调',
        land:'落地 · 吸震',
        ride:'滑行 · 收势',
      };
      const meter=action.phase==='preload' ? Math.max(.18,Math.min(1,action.preload||0))
        : action.phase==='air' ? Math.max(.34,Math.min(1,.55+(action.flight||0)*.45))
        : action.phase==='land' ? Math.max(.12,Math.min(1,action.impact||0)) : .12;
      ui.hudActionName.textContent=action.trickLabel||'Ollie';
      ui.hudActionStance.textContent=action.switch?'换脚':'正脚';
      ui.hudActionPhase.textContent=phaseLabels[action.phase]||'滑行 · 收势';
      ui.hudActionMeter.style.transform=`scaleX(${meter.toFixed(3)})`;
      ui.hudActionReadout.dataset.phase=action.phase||'ride';
      ui.hudActionReadout.dataset.style=action.style||'ollie';
      ui.hudActionReadout.classList.toggle('is-switch',Boolean(action.switch));
    }

    const actionName=action.trickLabel || (phys.boardType==='ski'?'收腿':'抓板');
    ui.touchBtnJump.textContent=phys.grounded?'跳 / 平花':actionName;

    // 实时地形坡度角平滑计算
    world.getNormal(phys.pos.x, phys.pos.z, slopeNormalTmp);
    const rawSlopeDeg = Math.acos(Math.max(0, Math.min(1, slopeNormalTmp.y))) * (180 / Math.PI);
    smoothedSlopeDeg = smoothedSlopeDeg * 0.72 + rawSlopeDeg * 0.28;
    const slopeDisplay = Math.round(smoothedSlopeDeg);

    const tr = phys.currentTrail;
    if (tr) {
      const tInfo = formatTrailInfo(tr, phys.inPowderZone);
      ui.hudTrailName.textContent = tInfo.display;
      const destText=approach?approach.dock.code+' 索下站 → '+approach.dock.title:phys.inPowderZone ? '自然汇回 D14-青云 / D9-九号' : tr.targetBase;
      ui.hudTrailDest.textContent = `去向：${destText}`;
      const dotCls = phys.inPowderZone
        ? 'level-dot--powder'
        : tr.difficulty === 'easy'
        ? 'level-dot--green'
        : tr.difficulty === 'advanced'
        ? 'level-dot--black'
        : 'level-dot--blue';
      ui.hudTrailDot.className = `level-dot ${dotCls}`;

      updateTriwingHud(slopeDisplay,tr,destText,approach);
    }

    const where=pisteLocation(world,phys);
    const label=approach?'距闸机 '+Math.round(approach.distance)+' m':where.onPiste?'距道尾 '+metresLabel(where.remaining):
      phys.inPowderZone?'粉雪区':'道外';
    ui.hudDistLeft.textContent=label;
    ui.hudMiniDist.textContent=label;

    ui.hudPowderBadge.hidden = !phys.inPowderZone;
    ui.hudTrickScore.hidden = zones.trickScore <= 0 && !phys.activeTrail.isPark;
    ui.hudTrickScore.textContent = '特技分　'+zones.trickScore;
    const combo=zones.combo||0;
    ui.hudCombo.hidden=combo<2;
    ui.hudCombo.style.setProperty('--combo-progress', combo>=2
      ? Math.max(0,Math.min(1,(zones.comboTimer||0)/2.6)).toFixed(3) : '0');
    if(combo>=2){
      const multiplier=(1+Math.min(2,(combo-1)*.25)).toFixed(2).replace(/0+$/,'').replace(/\.$/,'');
      ui.hudCombo.textContent=`连招　×${multiplier}　${combo}段`;
    }

    if (zones.lastEventTimer > 0) {
      ui.trickToast.hidden = false;
      if(ui.trickToast.dataset.last!==zones.lastEventText){
        ui.trickToast.dataset.last=zones.lastEventText;
        const parts=zones.lastEventText.split('+');
        ui.trickToast.firstElementChild.textContent=parts[0].trim();
        ui.trickToast.lastElementChild.textContent=parts[1]?'+'+parts[1]:'';
        if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
          ui.trickToast.animate([{opacity:0,translate:'0 9px'},{opacity:1,translate:'0 0'}],{duration:146,easing:'ease-out'});
        }
      }
      ui.trickToast.style.opacity=String(Math.min(1,zones.lastEventTimer*4.4));
    } else {
      ui.trickToast.hidden = true;
      ui.trickToast.dataset.last='';
    }

    if (ghost.ghostVisible) {
      ui.hudGhostSplit.hidden = false;
      ui.hudGhostSplit.dataset.source=ghost.isChallengerActive?'friend':'record';
      if (ghost.splitDeltaSec !== null) {
        const d = ghost.splitDeltaSec;
        const gap=Math.abs(d)<.05?'持平':(d<0?'快 ':'慢 ')+Math.abs(d).toFixed(1)+' s';
        ui.hudGhostSplit.textContent=ghost.ghostLabel+'　'+gap;
        ui.hudGhostSplit.className = `mini-chip ${d <= 0 ? 'mini-chip--ahead' : 'mini-chip--behind'}`;
      } else {
        ui.hudGhostSplit.textContent = `${ghost.ghostLabel}　同屏竞速`;
        ui.hudGhostSplit.className = 'mini-chip mini-chip--ghost';
      }
    } else {
      ui.hudGhostSplit.hidden = true;
    }

    // 触网警告优先于雪道名。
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
      ui.hud.hidden=ui.arTrailLayer.hidden=ui.touchLayer.hidden=true;
      if(ui.passportToast)ui.passportToast.hidden=true;
      ui.finBadge.textContent=formatTrailInfo(phys.activeTrail,false).display;
      ui.finPbBadge.hidden=!pbRes.isNewPB;
      ui.finTitle.textContent=phys.finishBase.replace(/^Base-\d+\s*·?\s*/,'').split(/[(（]/)[0].trim();
      ui.finSub.classList.toggle('race-line',ghost.isChallengerActive);
      ui.finSub.textContent=phys.practiceGate?'岔口练习结束':ghost.isChallengerActive?raceResult(phys.elapsedSec,ghost.challengerData):activeMission?'任务「'+activeMission.name+'」结束':'';
      ui.finTime.textContent = formatTimeTenths(phys.elapsedSec);
      ui.finMaxSpd.textContent = `${Math.round(phys.maxSpeedReached * 3.6)} km/h`;
      ui.finDrop.textContent = `${Math.round(phys.verticalDrop)} m`;
      ui.finTrick.textContent = String(zones.trickScore);
      ui.finCombo.textContent = zones.comboBest > 0 ? `${zones.comboBest} 段` : '—';
      ui.finPbDelta.textContent=phys.practiceGate?'练习不计纪录':pbRes.deltaSec===null?'首次完赛':
        Math.abs(pbRes.deltaSec)<.05?'追平纪录':
        '比纪录'+(pbRes.deltaSec<0?'快':'慢')+Math.abs(pbRes.deltaSec).toFixed(1)+' 秒';
      ui.finRouteChain.innerHTML = phys.routeChain
        .map((step, i) => `${i > 0 ? '<span class="route-arrow">→</span>' : ''}<span class="route-node">${step}</span>`)
        .join('');
      ui.shareBox.hidden = !latestShareToken;
      ui.shareStatus.textContent='';
      resultScreen.open(phys);
      minimap.drawFinishReplay(ui.finReplayCanvas, phys);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (pageHidden) { lastTs = now; return; }
    if(state!=='playing')arrival?.dismiss();
    if(state==='photo'){lastTs=now;studio.frame();return;}
    if(state==='playing'||state==='ride'||state==='tour')trackFrame(now-lastTs);
    const rawDt = Math.max(0, Math.min(0.05, (now - lastTs) / 1000));
    lastTs = now;

    if (state === 'playing') {
      acc += rawDt;
      while (acc >= FIXED_DT) {
        const merged = getMergedInput();
        guides.nav.consumeTap(merged);
        phys.step(FIXED_DT, merged);
        if (phys.collisionEvent) {
          const ev = phys.collisionEvent;
          camRig.triggerShake(ev.intensity, ev.shakeSec || 0.16);
          audio.triggerCollision(ev.type, ev.intensity);
          // 碰撞瞬间追加一波剧烈侧向雪浪喷溅反馈
          spray.collision = Math.max(spray.collision, ev.intensity || 0.7);
        }
        // A very small touchdown impulse makes a committed snowboard landing
        // read through the chase camera. The latch prevents repeated shake
        // while the impact signal eases out over several fixed steps.
        const landingImpact = phys.boardType === 'snowboard' ? (phys.action?.impact || 0) : 0;
        if (landingImpact > .68 && !landingShakeLatch && phys.action?.phase === 'land') {
          camRig.triggerShake(Math.min(.13, landingImpact * .12), .11);
        }
        landingShakeLatch = landingImpact > .16;
        jumpQueued = false;
        acc -= FIXED_DT;
      }
      riderVis.update(phys, world, rawDt);
      if(!finishShown)finishTape.add(phys,rawDt);
      updateSunFollow(phys.pos.x, phys.pos.y, phys.pos.z);
      floodlights.updateNearestLights(phys.pos.x, phys.pos.z);
      imprints.advance(rawDt,atmosphere.precipitation);
      ribbon.update(phys);
      spray.update(rawDt, phys, effectiveParticleScale());
      if(!phys.practiceGate)ghost.update(rawDt, phys, phys.runDistanceM);
      npcSkiers.update(rawDt, phys, null, effectiveParticleScale());
      if(!phys.practiceGate)passport.update(rawDt,phys,atmosphere.getCurrent().id);
      camRig.update(rawDt, phys, world);
      updateArTrailMarkers(rawDt, false);
      audio.update(phys, true);

      hudAcc += rawDt;
      if (hudAcc >= 0.08||hudTrail!==phys.currentTrail||hudPin!==phys.tracker.pin) {
        hudAcc = 0;
        updateHud();
        minimap.drawMini(phys, ghost);
      }
      if(state==='playing'&&ui.hudBanner.hidden&&ui.trickToast.hidden)arrival?.update(phys,rawDt,guides);
      else arrival?.dismiss();
    } else {
      audio.update(phys, false);
      if (state === 'sandbox' || state === 'swoop') {
        sandbox.updateCamera(rawDt);
      }
    }

    const riding=state==='ride';
    if(riding)ride.step(rawDt);
    let timedRun=state==='playing'||state==='inspect'?phys:null;
    if(state==='finished'){
      timedRun=resultScreen.frame(rawDt,effectiveParticleScale())||phys;
      const focus=timedRun.pos;
      updateSunFollow(focus.x,focus.y,focus.z);
      floodlights.updateNearestLights(focus.x,focus.z);
    }
    const touring=state==='tour';
    if(touring&&tour.paused&&atmosphere.transition)atmosphere.setWeather(atmosphere.weather.id,true);
    const environmentDt=touring?tourUI.step(rawDt,effectiveParticleScale())
      :timedRun?.replay?timedRun.deltaTime
      :state==='passport'?0:rawDt;
    elapsedAnim+=environmentDt;
    atmosphere.sky.update(environmentDt);
    floodlights.air.update(environmentDt);
    const guiding=!riding&&!tour.active&&state!=='finished';
    sceneAnim.updateAnimated(environmentDt,elapsedAnim,guiding,camera,riding?ride:tour.trip,timedRun);
    if(touring){
      tour.aim();
      const p=tour.subject;
      updateSunFollow(p.x,p.y,p.z);
      floodlights.updateNearestLights(p.x,p.z);
      if(environmentDt>0){
        imprints.advance(environmentDt,atmosphere.precipitation);
        if(!tour.run&&!tour.guest)npcSkiers.update(environmentDt, null, null, effectiveParticleScale());
      }
    }
    if(riding){
      ride.aim(rawDt);
      const p=ride.car.grip;
      updateSunFollow(p.x,p.y,p.z);
      floodlights.updateNearestLights(p.x,p.z);
      npcSkiers.update(rawDt, null, null, effectiveParticleScale());
      rideUI.refresh(rawDt);
    }
    renderScene(environmentDt);
  }

  requestAnimationFrame(frame);
}

init().catch(err=>{cannotStart('雪场初始化失败',err);console.error(err)});
