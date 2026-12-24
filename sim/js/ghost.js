import {ghostRider} from './ghost-rider.js';
import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.3 双幽灵车系统 + 纯静态 #g=<Base64URL> 短链挑战分享编解码器
 * - 青色发光幽灵车：自己本地 localStorage 历史最佳（PB）
 * - 金橙色发光幽灵车：通过 #g=... 短链点开加载的「雪友挑战幽灵车」
 */

const STORAGE_PREFIX = 'beibei_beidahu_pb_v2_';
// A full five-feature run is a different race from the former 202 m split.
const storageKey=id=>STORAGE_PREFIX+id+(id==='zone-park'?'_full':'');

export function snapshot(p,distance){
  return [
    +p.elapsedSec.toFixed(3),+distance.toFixed(1),
    +p.pos.x.toFixed(2),+p.pos.y.toFixed(2),+p.pos.z.toFixed(2),
    +p.heading.toFixed(3),+p.leanAngle.toFixed(2),+!p.grounded+(p.isGrabbing?2:0),
    +(p.airSpinAngle||0).toFixed(3),+(p.tuckAmount||0).toFixed(2),
    +(p.brakeAmount||0).toFixed(2),+(p.airTime||0).toFixed(2),+(p.boxSlide||0).toFixed(2),
    ((p.stanceTarget||1)<0?1:0),+((p.stanceBlend||0).toFixed(3)),
  ];
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * 常规雪道分享平面线位，公园另存 96 个采样点的高度和姿态。
 */
export function encodeGhostShareToken({ trailId, boardType, elapsedSec, maxSpeedKmh, nick = '雪友', samples }) {
  if (!samples || samples.length < 2) return null;
  const park=trailId==='zone-park';
  const N = park ? 96 : 36;
  const heights=[],moves=[];
  const startX = samples[0][2], startZ = samples[0][4];
  const deltas = [];
  let prevQx = 0, prevQz = 0,index=0;
  for (let i = 0; i < N; i++) {
    const t=i*elapsedSec/(N-1);
    while(index+1<samples.length&&Math.abs(samples[index+1][0]-t)<=Math.abs(samples[index][0]-t))index++;
    const idx=i===N-1?samples.length-1:index;
    if(park){
      const frame=samples[idx];
      heights.push(Math.round(frame[3]*10));
      moves.push(Math.round((frame[8]||0)*18)*16+(frame[7]||0)+((frame[12]||0)>.3?4:0)+((frame[9]||0)>.5?8:0));
    }
    const qx = Math.round((samples[idx][2] - startX) * 2); // 0.5m 精度
    const qz = Math.round((samples[idx][4] - startZ) * 2);
    deltas.push(qx - prevQx, qz - prevQz);
    prevQx = qx; prevQz = qz;
  }
  const payload = {
    v: 1,
    t: trailId,
    b: boardType === 'ski' ? 1 : 0,
    ms: Math.round(elapsedSec * 1000),
    k: Math.round(maxSpeedKmh),
    n: String(nick || '雪友').slice(0, 6),
    s: [Math.round(startX), Math.round(startZ)],
    p: deltas,
    h: park ? heights : undefined,
    a: park ? moves : undefined,
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

/**
 * 解码 URL #g=<Base64URL> 为可直接同屏渲染的挑战者幽灵车数据
 */
export function decodeGhostShareToken(token, world) {
  try {
    const jsonStr = new TextDecoder().decode(base64UrlToBytes(token));
    const d = JSON.parse(jsonStr);
    if(!d||d.v!==1||typeof d.t!=='string'||!d.t||!Array.isArray(d.p)||d.p.length<4||
        d.p.length>512||d.p.length%2||!d.p.every(Number.isFinite)||!Array.isArray(d.s)||
        d.s.length!==2||!d.s.every(Number.isFinite)||!Number.isFinite(d.ms)||d.ms<=0)return null;
    const totalSec = (d.ms || 60000) / 1000;
    const count = Math.floor(d.p.length / 2);
    if(d.t==='zone-park'&&(!Array.isArray(d.h)||d.h.length!==count||!d.h.every(Number.isFinite)))return null;
    const sx = d.s?.[0] ?? 0, sz = d.s?.[1] ?? 0;
    const samples = [];
    const actions=d.t==='zone-park'&&Array.isArray(d.a)&&d.a.length===count&&d.a.every(Number.isInteger);
    let qx = 0, qz = 0, accDist = 0,airTime=0;
    for (let i = 0; i < count; i++) {
      qx += d.p[i * 2];
      qz += d.p[i * 2 + 1];
      const wx = sx + qx * 0.5;
      const wz = sz + qz * 0.5;
      const wy = d.t==='zone-park'?d.h[i]*.1:world.getHeight(wx, wz);
      if (i > 0) {
        const prev = samples[i - 1];
        accDist += Math.hypot(wx - prev[2], wz - prev[4]);
      }
      const t = (i / Math.max(1, count - 1)) * totalSec;
      const frame=[+t.toFixed(2),Math.round(accDist),+wx.toFixed(1),+wy.toFixed(1),+wz.toFixed(1),0,0];
      if(actions){
        const move=d.a[i];
        airTime=move&1?airTime+totalSec/(count-1):0;
        frame.push(move&3,Math.floor(move/16)/18,(move&8)?1:0,0,airTime,(move&4)?1:0);
      }
      samples.push(frame);
    }
    // 补算朝向角
    for (let i = 0; i < samples.length; i++) {
      const prev=samples[Math.max(0,i-1)],a=samples[i],b=samples[Math.min(samples.length-1,i+1)];
      a[5]=Math.atan2(b[2]-prev[2],b[4]-prev[4]);
      const yaw=Math.atan2(b[2]-a[2],b[4]-a[4])-Math.atan2(a[2]-prev[2],a[4]-prev[4]);
      a[6]=i===0||i===samples.length-1?0:THREE.MathUtils.clamp(-Math.sin(yaw)*.63,-.51,.51);
    }
    return {
      trailId: d.t,
      boardType: d.b === 1 ? 'ski' : 'snowboard',
      bestTime: totalSec,
      maxSpeedKmh: Number.isFinite(d.k)?Math.round(d.k):50,
      nick: typeof d.n==='string'&&d.n?d.n.slice(0,6):'雪友',
      isChallenger: true,
      samples,
    };
  } catch {
    return null;
  }
}

export class GhostSystem {
  constructor(scene,player=null,spec=null) {
    this.scene = scene;
    this.recordTimer = 0;
    this.recording = [];
    this.pbData = null;
    this.challengerData = null; // 来自 #g= 分享短链的雪友挑战者
    this.activeTrailId = null;

    const detailed=spec&&player?.skiRig?.winterKit&&player?.snowboardRig?.winterKit;
    this.pbRider=detailed?ghostRider(player,spec):null;
    this.challengerRider=detailed?ghostRider(player,spec,true):null;
    this.tmp=new THREE.Vector3();
    this.pbMesh = this.pbRider?.group||this._createGhostMesh(0x22d3ee, 0xa5f3fc, 0x38bdf8);
    this.pbMesh.visible = false;
    scene.add(this.pbMesh);

    this.challengerMesh = this.challengerRider?.group||this._createGhostMesh(0xf59e0b, 0xfef08a, 0xf97316);
    this.challengerMesh.visible = false;
    scene.add(this.challengerMesh);

    this.ghostPos = new THREE.Vector3();
    this.ghostVisible = false;
    this.ghostLabel = '幽灵';
    this.splitDeltaSec = null;
    this.isChallengerActive = false;
  }

  _createGhostMesh(bodyCol, wireCol, ringCol) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: bodyCol, transparent: true, opacity: 0.5, depthWrite: false });
    const wireMat = new THREE.MeshBasicMaterial({ color: wireCol, transparent: true, opacity: 0.78, wireframe: true });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.88, 0.44), mat);
    torso.position.y = 1.25;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.72, 0.38), mat);
    legs.position.y = 0.52;
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.3, 0), mat);
    head.position.y = 1.94;
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 2.0), wireMat);
    board.position.y = 0.1;

    const ringGeo = new THREE.RingGeometry(0.95, 1.4, 20);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.68, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.position.y = 0.12;
    g.add(torso, legs, head, board, ring);
    return g;
  }

  setChallenger(challengerObj) {
    this.challengerData = challengerObj;
  }

  getAllPBs() {
    const map = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          const parsed = JSON.parse(localStorage.getItem(k));
          if (parsed?.trailId && k===storageKey(parsed.trailId)) map[parsed.trailId] = parsed;
        }
      }
    } catch {}
    return map;
  }

  loadPB(trailId) {
    try {
      const raw = localStorage.getItem(storageKey(trailId));
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  }

  startRun(trailId) {
    this.activeTrailId = trailId;
    this.pbRider?.reset();
    this.challengerRider?.reset();
    this.sampleScale=1;
    this.recording = [];
    this.recordTimer = 0;
    this.pbData = trailId?this.loadPB(trailId):null;
    this.splitDeltaSec = null;

    const useChallenger = Boolean(trailId&&this.challengerData&&this.challengerData.trailId===trailId);
    this.isChallengerActive = useChallenger;
    this.ghostLabel = useChallenger ? this.challengerData.nick || '雪友' : '个人最佳';

    this.pbMesh.visible = Boolean(this.pbData && this.pbData.samples?.length >= 2);
    this.challengerMesh.visible = useChallenger;
    this.ghostVisible = this.pbMesh.visible || this.challengerMesh.visible;
  }

  _updateOneGhost(mesh, data, tNow, outPos) {
    const samples = data.samples;
    const last = samples[samples.length - 1];
    if (tNow >= last[0]) {
      outPos.set(last[2], last[3], last[4]);
      mesh.position.copy(outPos);
      mesh.rotation.set(0, last[5], last[6]);
      return;
    }
    let lo = 0, hi = samples.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (samples[mid][0] <= tNow) lo = mid; else hi = mid;
    }
    const a = samples[lo], b = samples[hi];
    const f = b[0] > a[0] ? Math.max(0, Math.min(1, (tNow - a[0]) / (b[0] - a[0]))) : 0;
    outPos.set(a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f);
    mesh.position.copy(outPos);
    mesh.rotation.set(0, a[5] + (b[5] - a[5]) * f, a[6] + (b[6] - a[6]) * f);
  }

  update(dt, phys, progressDistM) {
    this.recordTimer += dt;
    const park=this.activeTrailId==='zone-park';
    const last=this.recording.at(-1);
    const action=!phys.grounded||phys.onBox||(last?.[7]&1);
    const period=(park?.064:action?.081:.208)*(this.sampleScale||1);
    if(!phys.finished&&(!last||this.recordTimer>=period)){
      this.recordTimer=0;
      // Preserve the end of very slow runs. Never leave a hole from the
      // last capped sample all the way to the finish line.
      if(this.recording.length>=1500){
        this.recording=this.recording.filter((_,i)=>i%2===0);
        this.sampleScale=(this.sampleScale||1)*2;
      }
      this.recording.push(snapshot(phys,progressDistM));
    }

    const tmp=this.tmp;
    let primaryRef = null;

    if (this.pbData && this.pbData.samples?.length >= 2) {
      this.pbMesh.visible = true;
      if(this.pbRider)this.pbRider.update(this.pbData,phys,dt,tmp);
      else this._updateOneGhost(this.pbMesh,this.pbData,phys.elapsedSec,tmp);
      if (!this.isChallengerActive) {
        this.ghostPos.copy(tmp);
        primaryRef = this.pbData;
      }
    } else {
      this.pbMesh.visible = false;
    }

    if (this.isChallengerActive && this.challengerData?.samples?.length >= 2) {
      this.challengerMesh.visible = true;
      if(this.challengerRider)this.challengerRider.update(this.challengerData,phys,dt,this.ghostPos);
      else this._updateOneGhost(this.challengerMesh,this.challengerData,phys.elapsedSec,this.ghostPos);
      primaryRef = this.challengerData;
    } else {
      this.challengerMesh.visible = false;
    }

    this.ghostVisible = Boolean(primaryRef);
    if (primaryRef && progressDistM > 30) {
      const samples = primaryRef.samples;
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
      if (refTime !== null) this.splitDeltaSec = phys.elapsedSec - refTime;
    }
  }

  finishRun(phys, progressDistM) {
    if (phys.practiceGate||!this.activeTrailId||phys.elapsedSec<4) {
      return { isNewPB: false, prevBest: this.pbData?.bestTime ?? null, deltaSec: null, shareToken: null };
    }
    this.recording.push(snapshot(phys,progressDistM));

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
        localStorage.setItem(storageKey(this.activeTrailId), JSON.stringify(payload));
        this.pbData = payload;
      } catch {}
    }

    const shareToken = encodeGhostShareToken({
      trailId: this.activeTrailId,
      boardType: phys.boardType,
      elapsedSec: phys.elapsedSec,
      maxSpeedKmh: phys.maxSpeedReached * 3.6,
      nick: '雪友',
      samples: this.recording,
    });

    return { isNewPB, prevBest, deltaSec, shareToken };
  }

  seedDemoPBFromTrail(trail) {
    if (!trail || !trail.points || trail.points.length < 4) return false;
    const samples = [];
    let accDist = 0;
    const avgSpd = 15.0;
    for (let i = 0; i < trail.points.length; i++) {
      const p = trail.points[i];
      if (i > 0) accDist += Math.hypot(p[0] - trail.points[i - 1][0], p[2] - trail.points[i - 1][2]);
      const nxt = trail.points[Math.min(trail.points.length - 1, i + 1)];
      const yaw = Math.atan2(nxt[0] - p[0], nxt[2] - p[2]);
      samples.push([+(accDist / avgSpd).toFixed(2), Math.round(accDist), p[0], p[1], p[2], +yaw.toFixed(2), 0]);
    }
    const payload = { trailId: trail.id, bestTime: samples[samples.length - 1][0], maxSpeedKmh: 62, boardType: 'snowboard', samples };
    try { localStorage.setItem(storageKey(trail.id), JSON.stringify(payload)); } catch {}
    this.pbData = payload;
    this.pbMesh.visible = true;
    this.ghostVisible = true;
    return true;
  }
}
