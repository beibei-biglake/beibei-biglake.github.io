import * as THREE from '../vendor/three.module.min.js';
import { formatTrailInfo } from './trail-format.js';

/**
 * V0.3 全山 3D 可旋转缩微沙盘选点模式：
 * - 默认朝向严格对齐北大湖官方全山雪道图（左南楼山 1404.8m、中峰 1211m、右大顶子山 1200m & M索、前景四大山脚）
 * - 支持鼠标 360° 旋转/滚轮缩放、手机单指旋转/双指捏合，限制俯角 [16°, 72°] 防穿地
 * - 3D 发光雪道光带 + 12 个可点击脉冲空降点 + 平滑俯冲切入起滑视角
 */

const DIFF_HEX = {
  easy: 0x22c55e,
  intermediate: 0x38bdf8,
  advanced: 0xf43f5e,
  powder: 0xfacc15,
  park: 0xc084fc,
};

export class MountainSandbox {
  constructor(scene, camera, domEl, pinsLayer, world, onSelectPin) {
    this.scene = scene;
    this.camera = camera;
    this.domEl = domEl;
    this.pinsLayer = pinsLayer;
    this.world = world;
    this.onSelectPin = onSelectPin;

    this.active = false;
    this.swooping = false;
    this.swoopT = 0;
    this.swoopFromPos = new THREE.Vector3();
    this.swoopFromLook = new THREE.Vector3();
    this.swoopToPos = new THREE.Vector3();
    this.swoopToLook = new THREE.Vector3();
    this.swoopDoneCb = null;

    // 官图朝向轨道参数：站在山脚北侧 (-Z) 朝南 (+Z) 仰望全山，左=+X(南楼山)，右=-X(大顶子山/M索)
    this.target = new THREE.Vector3(380, 760, 260);
    this.azimuth = 0.04;   // 0 弧度：相机在 -Z 朝向 +Z
    this.pitch = 0.56;     // ~32° 俯角
    this.distance = 4050;  // 完整收入南楼山至 M 索全景

    this.selectedPinId = 'd14-qingyun';
    this.highlightedTrailIds = new Set(['d14-qingyun']);

    this.ribbonGroup = new THREE.Group();
    this.ribbonMap = new Map();
    this._build3DTrailRibbons();
    scene.add(this.ribbonGroup);

    this.pinItems = [];
    this._buildDomPins();
    this._bindPointerControls();
  }

  _makeRibbonGeo(points, halfW, yLift) {
    const pos = [];
    const idx = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      let dx = next[0] - prev[0], dz = next[2] - prev[2];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      const rx = -dz * halfW, rz = dx * halfW;
      pos.push(p[0] - rx, p[1] + yLift, p[2] - rz, p[0] + rx, p[1] + yLift, p[2] + rz);
      if (i < points.length - 1) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    return geo;
  }

  _build3DTrailRibbons() {
    for (const tr of this.world.trails) {
      if (!tr.isFeatured && !tr.isBranch) continue;
      if (tr.points.length < 2) continue;
      const col = tr.isPark ? DIFF_HEX.park : DIFF_HEX[tr.difficulty] || 0x38bdf8;
      if (tr.isFeatured) {
        const mat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        this.ribbonGroup.add(new THREE.Mesh(this._makeRibbonGeo(tr.points, 12, 8.5), mat));
        const matHi = new THREE.MeshBasicMaterial({
          color: 0xfde047,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        this.ribbonGroup.add(new THREE.Mesh(this._makeRibbonGeo(tr.points, 18, 12.5), matHi));
        this.ribbonMap.set(tr.id, { base: mat, hi: matHi, baseCol: col });
      } else {
        const pts = tr.points.map((p) => new THREE.Vector3(p[0], p[1] + 6, p[2]));
        const mat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.42 });
        this.ribbonGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
      }
    }
  }

  _buildDomPins() {
    this.pinsLayer.innerHTML = '';
    const { manifest, featuredTrails } = this.world;

    // 1. 山峰标注（深蓝底白字）
    for (const pk of manifest.peaks || []) {
      const el = document.createElement('div');
      el.className = 'sb-label sb-label--peak';
      el.textContent = `▲ ${pk.name}`;
      this.pinsLayer.appendChild(el);
      this.pinItems.push({ el, pos: new THREE.Vector3(pk.x, pk.y + 85, pk.z), kind: 'peak' });
    }

    // 2. 四大山脚落点（灰蓝锚点）
    for (const b of manifest.baseAreas || []) {
      const el = document.createElement('div');
      el.className = 'sb-label sb-label--base';
      el.textContent = `📍 ${b.name}`;
      this.pinsLayer.appendChild(el);
      this.pinItems.push({ el, pos: new THREE.Vector3(b.x, b.y + 42, b.z), kind: 'base' });
    }

    // 3. 可点击空降点（全部统一采用「编号-道名」格式，如 D14-青云大道 / E14-星光大道 / C1-阳光大道）
    for (const tr of featuredTrails) {
      const p0 = tr.points[0];
      const info = formatTrailInfo(tr, false);
      const el = document.createElement('button');
      el.type = 'button';
      const tone = tr.isPark ? 'park' : tr.difficulty;
      el.className = `sb-pin sb-pin--${tone}`;
      el.dataset.id = tr.id;
      el.innerHTML = `<span class="sb-pin__dot"></span><span>${info.display}</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectDropPoint(tr.id);
      });
      this.pinsLayer.appendChild(el);
      this.pinItems.push({
        id: tr.id,
        el,
        pos: new THREE.Vector3(p0[0], p0[1] + 32, p0[2]),
        kind: 'drop',
        meta: {
          id: tr.id,
          kind: tr.isPark ? 'park' : 'trail',
          title: info.display,
          difficulty: tr.isPark ? 'park' : tr.difficulty,
          lengthM: tr.lengthM,
          verticalDrop: tr.verticalDrop,
          startLift: tr.startLift,
          targetBase: tr.targetBase,
          tagline: tr.tagline,
        },
      });
    }

    // 树林粉雪区空降点
    if (manifest.powderZone) {
      const pz = manifest.powderZone;
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'sb-pin sb-pin--powder';
      el.dataset.id = pz.id;
      el.innerHTML = `<span class="sb-pin__dot"></span><span>🌲 树林粉雪</span>`;
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectDropPoint(pz.id);
      });
      this.pinsLayer.appendChild(el);
      this.pinItems.push({
        id: pz.id,
        el,
        pos: new THREE.Vector3(pz.start[0], pz.start[1] + 38, pz.start[2]),
        kind: 'drop',
        meta: {
          id: pz.id,
          kind: 'powder',
          title: pz.name,
          difficulty: 'powder',
          lengthM: 420,
          verticalDrop: 185,
          startLift: 'G索顶门小木屋后侧',
          targetBase: '自然汇回 D14 / D9 中段',
          tagline: '干粉雪雾凇林间穿行：深雪强阻尼、2.5×厚白雪浪，贴树疾掠触发穿林加分！',
        },
      });
    }
  }

  getDropMeta(id) {
    return this.pinItems.find((p) => p.id === id)?.meta || null;
  }

  selectDropPoint(id, highlightIds = null) {
    this.selectedPinId = id;
    this.highlightedTrailIds = new Set(highlightIds || [id]);
    for (const item of this.pinItems) {
      if (item.kind === 'drop') {
        item.el.classList.toggle('is-selected', item.id === id);
      }
    }
    this._updateRibbonHighlights();
    const meta = this.getDropMeta(id);
    if (meta && this.onSelectPin) this.onSelectPin(meta);
  }

  highlightMission(mission) {
    this.selectedPinId = mission.startTrailId;
    this.highlightedTrailIds = new Set(mission.highlightTrailIds || [mission.startTrailId]);
    for (const item of this.pinItems) {
      if (item.kind === 'drop') {
        item.el.classList.toggle('is-selected', item.id === mission.startTrailId);
      }
    }
    this._updateRibbonHighlights();
  }

  _updateRibbonHighlights() {
    for (const [id, mats] of this.ribbonMap.entries()) {
      const isHi = this.highlightedTrailIds.has(id);
      mats.base.opacity = isHi ? 1.0 : 0.42;
      mats.hi.opacity = isHi ? 0.95 : 0;
    }
  }

  enter(defaultSelectId = null) {
    this.active = true;
    this.swooping = false;
    this.ribbonGroup.visible = true;
    this.pinsLayer.hidden = false;
    // 回到官图默认俯瞰朝向
    this.azimuth = 0.04;
    this.pitch = 0.56;
    this.distance = 4050;
    this.selectDropPoint(defaultSelectId || this.selectedPinId);
    this.updateCamera(0.016);
  }

  /**
   * 相机从全山沙盘平滑俯冲切入空降点（0.85s 三次缓动）
   */
  swoopTo(destPos, destLook, onComplete) {
    this.active = false;
    this.swooping = true;
    this.swoopT = 0;
    this.swoopFromPos.copy(this.camera.position);
    this.swoopFromLook.copy(this.target);
    this.swoopToPos.copy(destPos);
    this.swoopToLook.copy(destLook);
    this.swoopDoneCb = onComplete;
    this.pinsLayer.hidden = true;
  }

  exitImmediate() {
    this.active = false;
    this.swooping = false;
    this.ribbonGroup.visible = false;
    this.pinsLayer.hidden = true;
  }

  _bindPointerControls() {
    let dragging = false;
    let lastX = 0, lastY = 0;
    let pinchDist = 0;

    this.domEl.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.active || !dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      this.azimuth -= dx * 0.0055;
      this.pitch = Math.max(0.28, Math.min(1.24, this.pitch + dy * 0.0045));
    });
    window.addEventListener('pointerup', () => { dragging = false; });

    this.domEl.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        this.distance = Math.max(1150, Math.min(5400, this.distance + e.deltaY * 2.2));
      },
      { passive: false }
    );

    // 手机双指捏合缩放
    this.domEl.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active || e.touches.length !== 2) return;
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        if (pinchDist > 0) {
          this.distance = Math.max(1150, Math.min(5400, this.distance - (d - pinchDist) * 7));
        }
        pinchDist = d;
      },
      { passive: true }
    );
    this.domEl.addEventListener('touchend', () => { pinchDist = 0; }, { passive: true });
  }

  updateCamera(dt) {
    if (this.swooping) {
      this.swoopT = Math.min(1, this.swoopT + dt / 0.82);
      const t = 1 - Math.pow(1 - this.swoopT, 3);
      this.camera.position.lerpVectors(this.swoopFromPos, this.swoopToPos, t);
      const look = new THREE.Vector3().lerpVectors(this.swoopFromLook, this.swoopToLook, t);
      this.camera.lookAt(look);
      if (this.swoopT >= 1) {
        this.swooping = false;
        this.ribbonGroup.visible = false;
        if (this.swoopDoneCb) this.swoopDoneCb();
      }
      return;
    }

    if (!this.active) return;
    // 官图朝向：azimuth=0 时相机在 target.z - distance (北侧) 望向南侧山体
    const horiz = Math.cos(this.pitch) * this.distance;
    const cx = this.target.x - Math.sin(this.azimuth) * horiz;
    const cz = this.target.z - Math.cos(this.azimuth) * horiz;
    const cy = Math.max(this.world.getHeight(cx, cz) + 90, this.target.y + Math.sin(this.pitch) * this.distance);

    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(this.target);
    if (Math.abs(this.camera.fov - 50) > 0.2) {
      this.camera.fov = 50;
      this.camera.updateProjectionMatrix();
    }

    // 投影 3D 标签到屏幕像素坐标
    const w = window.innerWidth, h = window.innerHeight;
    const tmp = new THREE.Vector3();
    for (const item of this.pinItems) {
      tmp.copy(item.pos).project(this.camera);
      const visible = tmp.z < 1 && tmp.x > -1.05 && tmp.x < 1.05 && tmp.y > -1.05 && tmp.y < 1.05;
      item.el.style.display = visible ? '' : 'none';
      if (visible) {
        const sx = (tmp.x * 0.5 + 0.5) * w;
        const sy = (-tmp.y * 0.5 + 0.5) * h;
        item.el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(0)}px, ${sy.toFixed(0)}px)`;
      }
    }
  }
}
