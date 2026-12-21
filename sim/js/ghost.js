import * as THREE from '../vendor/three.module.min.js';

/**
 * 历史最佳「幽灵车（Ghost）」录制、localStorage 持久化、同屏半透明发光回放与实时秒差计算
 */

const STORAGE_PREFIX = 'beibei_beidahu_pb_v2_';

export class GhostSystem {
  constructor(scene) {
    this.scene = scene;
    this.recordTimer = 0;
    this.recording = []; // [[t, distM, x, y, z, heading, lean], ...]
    this.pbData = null;  // { trailId, bestTime, maxSpeedKmh, boardType, samples: [...] }
    this.activeTrailId = null;

    // 半透明发光青色幽灵车 3D 模型
    this.mesh = this._createGhostMesh();
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.ghostPos = new THREE.Vector3();
    this.ghostVisible = false;
    this.splitDeltaSec = null; // 负数=领先 PB，正数=落后 PB
  }

  _createGhostMesh() {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xa5f3fc,
      transparent: true,
      opacity: 0.72,
      wireframe: true,
    });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.88, 0.44), mat);
    torso.position.y = 1.25;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.38), mat);
    legs.position.y = 0.52;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), mat);
    head.position.y = 1.94;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 2.0), wireMat);
    board.position.y = 0.1;

    // 底部青色光环方便远距离辨识幽灵车位置
    const ringGeo = new THREE.RingGeometry(0.95, 1.35, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.position.y = 0.12;

    g.add(torso, legs, head, board, ring);
    return g;
  }

  getAllPBs() {
    const map = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          const parsed = JSON.parse(localStorage.getItem(k));
          if (parsed && parsed.trailId) map[parsed.trailId] = parsed;
        }
      }
    } catch {}
    return map;
  }

  loadPB(trailId) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + trailId);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  startRun(trailId) {
    this.activeTrailId = trailId;
    this.recording = [];
    this.recordTimer = 0;
    this.pbData = this.loadPB(trailId);
    this.splitDeltaSec = null;
    this.ghostVisible = Boolean(this.pbData && this.pbData.samples && this.pbData.samples.length >= 2);
    this.mesh.visible = this.ghostVisible;
  }

  /**
   * 录制当前帧样本，并按当前时间插值驱动同屏幽灵车与计算领先/落后秒差
   */
  update(dt, phys, progressDistM) {
    // 1. 每 0.25s 录制一条精简压缩样本
    this.recordTimer += dt;
    if (this.recordTimer >= 0.25 && !phys.finished) {
      this.recordTimer = 0;
      if (this.recording.length < 1200) {
        this.recording.push([
          +phys.elapsedSec.toFixed(2),
          Math.round(progressDistM),
          +phys.pos.x.toFixed(1),
          +phys.pos.y.toFixed(1),
          +phys.pos.z.toFixed(1),
          +phys.heading.toFixed(2),
          +phys.leanAngle.toFixed(2),
        ]);
      }
    }

    // 2. 驱动历史最佳幽灵车同屏回放
    if (!this.pbData || !this.pbData.samples || this.pbData.samples.length < 2) {
      this.mesh.visible = false;
      this.ghostVisible = false;
      this.splitDeltaSec = null;
      return;
    }

    const samples = this.pbData.samples;
    const tNow = phys.elapsedSec;
    const last = samples[samples.length - 1];
    if (tNow >= last[0]) {
      this.ghostPos.set(last[2], last[3], last[4]);
      this.mesh.position.copy(this.ghostPos);
      this.mesh.rotation.set(0, last[5], last[6]);
      this.mesh.visible = true;
      this.ghostVisible = true;
    } else {
      // 二分查找当前时间区间并线性插值
      let lo = 0, hi = samples.length - 1;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (samples[mid][0] <= tNow) lo = mid;
        else hi = mid;
      }
      const a = samples[lo], b = samples[hi];
      const f = b[0] > a[0] ? Math.max(0, Math.min(1, (tNow - a[0]) / (b[0] - a[0]))) : 0;
      this.ghostPos.set(
        a[2] + (b[2] - a[2]) * f,
        a[3] + (b[3] - a[3]) * f,
        a[4] + (b[4] - a[4]) * f
      );
      this.mesh.position.copy(this.ghostPos);
      this.mesh.rotation.set(0, a[5] + (b[5] - a[5]) * f, a[6] + (b[6] - a[6]) * f);
      this.mesh.visible = true;
      this.ghostVisible = true;
    }

    // 3. 按相同滑行距离反查幽灵车用时，得出实时领先/落后秒差
    if (progressDistM > 30) {
      let refTime = null;
      for (let i = 1; i < samples.length; i++) {
        if (samples[i][1] >= progressDistM) {
          const a = samples[i - 1], b = samples[i];
          const span = b[1] - a[1];
          const f = span > 0 ? Math.max(0, Math.min(1, (progressDistM - a[1]) / span)) : 0;
          refTime = a[0] + (b[0] - a[0]) * f;
          break;
        }
      }
      if (refTime !== null) {
        this.splitDeltaSec = tNow - refTime; // <0 领先，>0 落后
      }
    }
  }

  /**
   * 冲线后比对并持久化个人最佳（PB）轨迹
   */
  finishRun(phys, progressDistM) {
    if (!this.activeTrailId || phys.elapsedSec < 5) {
      return { isNewPB: false, prevBest: this.pbData?.bestTime ?? null, deltaSec: null };
    }
    // 补录终点最后一帧
    this.recording.push([
      +phys.elapsedSec.toFixed(2),
      Math.round(progressDistM),
      +phys.pos.x.toFixed(1),
      +phys.pos.y.toFixed(1),
      +phys.pos.z.toFixed(1),
      +phys.heading.toFixed(2),
      0,
    ]);

    const prevBest = this.pbData ? this.pbData.bestTime : null;
    const isNewPB = prevBest === null || phys.elapsedSec < prevBest;
    const deltaSec = prevBest !== null ? phys.elapsedSec - prevBest : null;

    if (isNewPB) {
      const payload = {
        trailId: this.activeTrailId,
        bestTime: +phys.elapsedSec.toFixed(2),
        maxSpeedKmh: Math.round(phys.maxSpeedReached * 3.6),
        boardType: phys.boardType,
        savedAt: new Date().toISOString().slice(0, 10),
        samples: this.recording,
      };
      try {
        localStorage.setItem(STORAGE_PREFIX + this.activeTrailId, JSON.stringify(payload));
        this.pbData = payload;
      } catch {}
    }

    return { isNewPB, prevBest, deltaSec };
  }

  /**
   * 注入演示或测试用 PB 轨迹（供实机自动化验收验证幽灵车渲染与秒差）
   */
  seedDemoPBFromTrail(trail) {
    if (!trail || !trail.points || trail.points.length < 4) return false;
    const samples = [];
    let accDist = 0;
    const avgSpd = 15.0; // 54 km/h 基准领滑速度
    for (let i = 0; i < trail.points.length; i++) {
      const p = trail.points[i];
      if (i > 0) {
        accDist += Math.hypot(p[0] - trail.points[i - 1][0], p[2] - trail.points[i - 1][2]);
      }
      const nxt = trail.points[Math.min(trail.points.length - 1, i + 1)];
      const yaw = Math.atan2(nxt[0] - p[0], nxt[2] - p[2]);
      samples.push([+(accDist / avgSpd).toFixed(2), Math.round(accDist), p[0], p[1], p[2], +yaw.toFixed(2), 0]);
    }
    const payload = {
      trailId: trail.id,
      bestTime: samples[samples.length - 1][0],
      maxSpeedKmh: 62,
      boardType: 'snowboard',
      savedAt: 'demo',
      samples,
    };
    try {
      localStorage.setItem(STORAGE_PREFIX + trail.id, JSON.stringify(payload));
    } catch {}
    this.pbData = payload;
    this.ghostVisible = true;
    this.mesh.visible = true;
    return true;
  }
}
