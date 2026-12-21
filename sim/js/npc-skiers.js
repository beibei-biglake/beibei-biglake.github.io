import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.85 轻量 NPC 雪友群（18 名多色雪服单/双板滑手）
 * 沿核心精修雪道自然 S 弯缓滑，带轻雪花扬尘，极大提升真实雪场人气；
 * 全部共享极简低模几何与少量材质，Draw Calls 开销极低，支持一键开关。
 */

const JACKET_COLORS = [
  0xfacc15, // 明黄
  0x14b8a6, // 青绿
  0xec4899, // 玫红
  0xf97316, // 亮橙
  0x38bdf8, // 天蓝
  0xa855f7, // 亮紫
  0x22c55e, // 荧光绿
  0xf8fafc, // 雪白
  0xe11d48, // 绯红
];

export class NpcSkiersSystem {
  constructor(scene, world) {
    this.world = world;
    this.group = new THREE.Group();
    this.enabled = true;
    this.agents = [];

    // 共享极简低模部件（人物 ~1.72m，零阴影开销，超轻渲染）
    const legGeo = new THREE.CapsuleGeometry(0.11, 0.56, 3, 6);
    const torsoGeo = new THREE.CapsuleGeometry(0.22, 0.44, 4, 8);
    const headGeo = new THREE.SphereGeometry(0.19, 8, 6);
    const boardGeo = new THREE.BoxGeometry(0.36, 0.05, 1.72);
    const skiGeo = new THREE.BoxGeometry(0.12, 0.05, 1.82);

    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
    const boardMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.35 });
    const jacketMats = JACKET_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.65 }));

    // 挑选分布良好的核心雪道投放 18 名雪友（D14 上 6 名，其余主流道各 1–2 名）
    const spawnPlan = [
      ['d14-qingyun', 0.08], ['d14-qingyun', 0.19], ['d14-qingyun', 0.33],
      ['d14-qingyun', 0.44], ['d14-qingyun', 0.58], ['d14-qingyun', 0.74],
      ['d15-xiaoyao', 0.22], ['d15-xiaoyao', 0.56],
      ['d16-beimei', 0.25], ['d16-beimei', 0.62],
      ['d9-jiuhao', 0.28], ['d9-jiuhao', 0.64],
      ['h6-gangliang', 0.24], ['h6-gangliang', 0.60],
      ['h18-nanlou', 0.20], ['h18-nanlou', 0.55],
      ['xingguang', 0.32],
      ['yangguang', 0.36],
    ];

    // 预计算每条雪道累计里程表，O(log N) 快速插值位置
    const trailCache = new Map();
    const getTrailTable = (id) => {
      if (trailCache.has(id)) return trailCache.get(id);
      const tr = world.trails.find((t) => t.id === id);
      if (!tr || !tr.points || tr.points.length < 3) return null;
      const cum = [0];
      for (let i = 1; i < tr.points.length; i++) {
        cum.push(cum[i - 1] + Math.hypot(tr.points[i][0] - tr.points[i - 1][0], tr.points[i][2] - tr.points[i - 1][2]));
      }
      const entry = { tr, cum, total: cum[cum.length - 1] };
      trailCache.set(id, entry);
      return entry;
    };

    // 轻雪花扬尘粒子（单 Draw Call）
    this.puffCount = 18 * 3;
    this.puffPos = new Float32Array(this.puffCount * 3);
    for (let i = 0; i < this.puffCount; i++) this.puffPos[i * 3 + 1] = -9999;
    const puffGeo = new THREE.BufferGeometry();
    puffGeo.setAttribute('position', new THREE.BufferAttribute(this.puffPos, 3));
    const puffCanvas = document.createElement('canvas');
    puffCanvas.width = 32; puffCanvas.height = 32;
    const pctx = puffCanvas.getContext('2d');
    const pg = pctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    pg.addColorStop(0, 'rgba(255,255,255,0.85)');
    pg.addColorStop(1, 'rgba(230,244,255,0)');
    pctx.fillStyle = pg; pctx.fillRect(0, 0, 32, 32);
    this.puffs = new THREE.Points(
      puffGeo,
      new THREE.PointsMaterial({ map: new THREE.CanvasTexture(puffCanvas), size: 0.95, transparent: true, opacity: 0.45, depthWrite: false })
    );
    this.puffs.frustumCulled = false;
    this.group.add(this.puffs);

    spawnPlan.forEach(([trailId, frac], idx) => {
      const table = getTrailTable(trailId);
      if (!table || table.total < 200) return;
      const root = new THREE.Group();
      const body = new THREE.Group();
      const isSki = idx % 2 === 1;

      const legs = new THREE.Mesh(legGeo, pantsMat);
      legs.position.set(0, 0.56, 0);
      const torso = new THREE.Mesh(torsoGeo, jacketMats[idx % jacketMats.length]);
      torso.position.set(0, 1.12, 0.04);
      torso.rotation.x = 0.22;
      const head = new THREE.Mesh(headGeo, helmetMat);
      head.position.set(0, 1.56, 0.08);
      body.add(legs, torso, head);

      if (isSki) {
        const sL = new THREE.Mesh(skiGeo, boardMat); sL.position.set(-0.20, 0.08, 0);
        const sR = new THREE.Mesh(skiGeo, boardMat); sR.position.set(0.20, 0.08, 0);
        body.add(sL, sR);
      } else {
        const sb = new THREE.Mesh(boardGeo, boardMat); sb.position.set(0, 0.08, 0);
        torso.rotation.y = -0.65;
        body.add(sb);
      }

      root.add(body);
      this.group.add(root);

      this.agents.push({
        table,
        root,
        body,
        dist: table.total * frac,
        speed: 9.0 + (idx % 5) * 1.45, // 32–52 km/h 轻松巡航速度，方便玩家爽快超车
        swayFreq: 0.042 + (idx % 4) * 0.009,
        swayPhase: idx * 1.37,
        swayAmp: Math.min(table.tr.halfWidth * 0.46, 5.5 + (idx % 3) * 2.2),
        laneBias: ((idx % 3) - 1) * Math.min(table.tr.halfWidth * 0.22, 3.2),
      });
    });

    scene.add(this.group);
    this.update(0.016);
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
  }

  _sampleTrailAt(table, dist) {
    const { tr, cum } = table;
    let lo = 0, hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= dist) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(0.001, cum[hi] - cum[lo]);
    const f = Math.max(0, Math.min(1, (dist - cum[lo]) / segLen));
    const a = tr.points[lo], b = tr.points[hi];
    const x = a[0] + (b[0] - a[0]) * f;
    const z = a[2] + (b[2] - a[2]) * f;
    let dx = b[0] - a[0], dz = b[2] - a[2];
    const dLen = Math.hypot(dx, dz) || 1;
    dx /= dLen; dz /= dLen;
    return { x, z, dx, dz };
  }

  update(dt) {
    if (!this.enabled) return;
    const safeDt = Math.max(0, Math.min(0.05, dt));
    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      ag.dist += ag.speed * safeDt;
      if (ag.dist > ag.table.total - 70) ag.dist = 45;

      const s = this._sampleTrailAt(ag.table, ag.dist);
      const rx = -s.dz, rz = s.dx;
      const ph = ag.dist * ag.swayFreq + ag.swayPhase;
      const lat = ag.laneBias + Math.sin(ph) * ag.swayAmp;
      const dLatDs = Math.cos(ph) * ag.swayAmp * ag.swayFreq;

      const wx = s.x + rx * lat;
      const wz = s.z + rz * lat;
      const wy = this.world.getHeight(wx, wz) + 0.26;
      const vx = s.dx + rx * dLatDs;
      const vz = s.dz + rz * dLatDs;
      const yaw = Math.atan2(vx, vz);

      ag.root.position.set(wx, wy, wz);
      ag.root.rotation.y = yaw;
      ag.body.rotation.z = Math.max(-0.42, Math.min(0.42, -dLatDs * 0.95));

      // 更新该雪友身后的 3 点轻雪尘
      for (let k = 0; k < 3; k++) {
        const pi = (i * 3 + k) * 3;
        const back = 0.8 + k * 0.95;
        this.puffPos[pi] = wx - Math.sin(yaw) * back + Math.cos(yaw) * (k - 1) * 0.22;
        this.puffPos[pi + 1] = wy + 0.22 + k * 0.14;
        this.puffPos[pi + 2] = wz - Math.cos(yaw) * back - Math.sin(yaw) * (k - 1) * 0.22;
      }
    }
    this.puffs.geometry.attributes.position.needsUpdate = true;
  }
}
