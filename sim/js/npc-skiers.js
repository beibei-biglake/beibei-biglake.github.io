import { buildGuide, nearestDistance, startLine, joinLine, advanceSkier, animateSkier } from './npc-line.js';
import { nearSkiers } from './npc-detail.js';
import { jacketColors as JACKET_COLORS, wardrobeFor, dressCrowd } from './npc-wardrobe.js';
import { SnowContact } from './snow-contact.js';
import {skierAction,readSkier} from './npc-motion.js';
import { makeNpcPoses } from './npc-poses.js';
import { NpcWake } from './npc-wake.js';
import * as THREE from '../vendor/three.module.min.js';

/**
 * 自由滑行雪友。四种滑法共用连续路线引导，实际速度和转向驱动压刃与雪雾。
 * - 通过 world.trailGraph 选择支道，只更新目标，不重置雪友的位置和速度。
 * - 以玩家所在雪道为中心补充远处雪友。靠近时预估相交点，提前让线。
 * - 使用独立近景骨架与共用远景模型，缺少外部资产时使用占位模型。
 */

const NPC_COUNT = 40;

// 4 种性格滑行档案（速度单位 m/s）
const STYLE_PROFILES = [
  {
    id: 'beginner',
    minSpd: 6.8,   // ~24.5 km/h
    maxSpd: 9.4,   // ~34 km/h
    swayFreq: 0.032,
    ampRatio: 0.56,
    leanGain: 0.72,
    sprayScale: 0.65,
    boardPref: 'any',
    branchChance: 0.30,
  },
  {
    id: 'intermediate',
    minSpd: 10.2,  // ~37 km/h
    maxSpd: 13.8,  // ~50 km/h
    swayFreq: 0.046,
    ampRatio: 0.48,
    leanGain: 1.05,
    sprayScale: 1.0,
    boardPref: 'any',
    branchChance: 0.42,
  },
  {
    id: 'expert',
    minSpd: 14.6,  // ~52.5 km/h
    maxSpd: 18.8,  // ~68 km/h
    swayFreq: 0.060,
    ampRatio: 0.42,
    leanGain: 1.48,
    sprayScale: 1.55,
    boardPref: 'any',
    branchChance: 0.50,
  },
  {
    id: 'freestyle',
    minSpd: 11.2,  // ~40 km/h
    maxSpd: 15.6,  // ~56 km/h
    swayFreq: 0.052,
    ampRatio: 0.50,
    leanGain: 1.25,
    sprayScale: 1.25,
    boardPref: 'snowboard',
    branchChance: 0.45,
  },
];

function createFallbackNpcMesh(isSki, jacketMat, shared) {
  const body = new THREE.Group();
  const {
    thighGeo, shinGeo, torsoGeo, armGeo, headGeo, goggleGeo, packGeo,
    boardGeo, skiGeo, poleGeo, pantsMat, bootMat, helmetMat, goggleMat, packMat, boardMat, poleMat,
  } = shared;

  // 运动屈膝姿态双腿 + 雪靴（严格贴地 Y=0）
  const legSpread = isSki ? 0.19 : 0.16;
  for (const side of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(side * legSpread, 0.06, isSki ? 0 : side * 0.18);
    const shin = new THREE.Mesh(shinGeo, bootMat);
    shin.position.set(0, 0.24, 0.06);
    shin.rotation.x = 0.24;
    const thigh = new THREE.Mesh(thighGeo, pantsMat);
    thigh.position.set(0, 0.62, -0.02);
    thigh.rotation.x = -0.34;
    leg.add(shin, thigh);
    body.add(leg);
  }

  // 前倾流线躯干 + 双臂 + 雪包 + 头盔雪镜
  const upper = new THREE.Group();
  upper.position.set(0, 0.86, 0.02);
  upper.rotation.x = 0.26;
  if (!isSki) upper.rotation.y = -0.58;

  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.position.set(0, 0.26, 0);
  const pack = new THREE.Mesh(packGeo, packMat);
  pack.position.set(0, 0.28, -0.22);
  const head = new THREE.Mesh(headGeo, helmetMat);
  head.position.set(0, 0.68, 0.04);
  const goggle = new THREE.Mesh(goggleGeo, goggleMat);
  goggle.position.set(0, 0.69, 0.19);

  const armL = new THREE.Mesh(armGeo, jacketMat);
  armL.position.set(-0.30, 0.24, 0.08);
  armL.rotation.set(0.55, 0, 0.34);
  const armR = new THREE.Mesh(armGeo, jacketMat);
  armR.position.set(0.30, 0.24, 0.08);
  armR.rotation.set(0.55, 0, -0.34);

  upper.add(torso, pack, head, goggle, armL, armR);
  body.add(upper);

  if (isSki) {
    const sL = new THREE.Mesh(skiGeo, boardMat);
    sL.position.set(-0.19, 0.025, 0.06);
    const sR = new THREE.Mesh(skiGeo, boardMat);
    sR.position.set(0.19, 0.025, 0.06);
    const pL = new THREE.Mesh(poleGeo, poleMat);
    pL.position.set(-0.44, 0.64, -0.18);
    pL.rotation.x = -0.52;
    const pR = new THREE.Mesh(poleGeo, poleMat);
    pR.position.set(0.44, 0.64, -0.18);
    pR.rotation.x = -0.52;
    body.add(sL, sR, pL, pR);
  } else {
    const sb = new THREE.Mesh(boardGeo, boardMat);
    sb.position.set(0, 0.025, 0);
    body.add(sb);
  }

  return body;
}

export class NpcSkiersSystem {
  constructor(scene, world, modelSlots = null, imprints = null, light, air, player=null) {
    this.imprints=imprints;
    this.world = world;
    this.modelSlots = modelSlots;
    this.group = new THREE.Group();
    this.enabled = true;
    this.agents = [];
    this.directorAcc = 0;
    this.elapsed = 0;

    // 占位模型也沿用同一套衣服主色。
    const jacketMats = JACKET_COLORS.map((hex) => new THREE.MeshStandardMaterial({
      name: 'NPC_Jacket',
      color: hex,
      roughness: 0.64,
      metalness: 0.04,
    }));

    const sharedFallback = {
      thighGeo: new THREE.CapsuleGeometry(0.095, 0.28, 3, 6),
      shinGeo: new THREE.CapsuleGeometry(0.085, 0.26, 3, 6),
      torsoGeo: new THREE.CapsuleGeometry(0.19, 0.34, 4, 8),
      armGeo: new THREE.CapsuleGeometry(0.068, 0.34, 3, 6),
      headGeo: new THREE.SphereGeometry(0.165, 8, 6),
      goggleGeo: new THREE.BoxGeometry(0.22, 0.085, 0.08),
      packGeo: new THREE.BoxGeometry(0.26, 0.34, 0.14),
      boardGeo: new THREE.BoxGeometry(0.32, 0.045, 1.62),
      skiGeo: new THREE.BoxGeometry(0.11, 0.04, 1.76),
      poleGeo: new THREE.CylinderGeometry(0.012, 0.014, 1.15, 5),
      pantsMat: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.82 }),
      bootMat: new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65 }),
      helmetMat: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 }),
      goggleMat: new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.18, metalness: 0.55 }),
      packMat: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 }),
      boardMat: new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.32 }),
      poleMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.5 }),
    };

    // 预建全山核心精修道 + 主要命名雪道的累计里程表
    this.trailTables = new Map();
    this.featuredTables = [];
    for (const tr of world.trails) {
      if (!tr.points || tr.points.length < 4) continue;
      const cum = world.trailCumMap?.get(tr.id) || (() => {
        const arr = new Float32Array(tr.points.length);
        for (let i = 1; i < tr.points.length; i++) {
          arr[i] = arr[i - 1] + Math.hypot(tr.points[i][0] - tr.points[i - 1][0], tr.points[i][2] - tr.points[i - 1][2]);
        }
        return arr;
      })();
      const total = cum[cum.length - 1];
      if (total < 160) continue;
      const entry = { tr, cum, total };
      buildGuide(entry);
      this.trailTables.set(tr.id, entry);
      if (tr.isFeatured && !tr.isPark) this.featuredTables.push(entry);
    }

    this.wake = new NpcWake(this.group,NPC_COUNT,light,air);
    this.night = {value:0};
    this.surfaceInput = {
      pos:new THREE.Vector3(),vel:new THREE.Vector3(),grounded:true,
      airSpinAngle:0,brakeAmount:0,crashTimer:0,
    };

    // 确定性伪随机，保证每次刷新都有均衡的雪友分布
    let seed = 9091;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

    const hasGlbNpc = Boolean(modelSlots?.npcSnowboardParts?.length && modelSlots?.npcSkiParts?.length);
    this.useInstancedGlb = hasGlbNpc;
    this.instancedBatches = [];
    const baseTables = this.featuredTables.length ? this.featuredTables : [...this.trailTables.values()];
    for (let i = 0; i < NPC_COUNT; i++) {
      const style = STYLE_PROFILES[i % STYLE_PROFILES.length];
      const isSki = style.boardPref !== 'snowboard' && (i + Math.floor(i/4)) % 2 === 1;
      const jacketHex = JACKET_COLORS[i % JACKET_COLORS.length];
      const jacketMat = jacketMats[i % jacketMats.length];

      // D14 前 12 名优先分布，其余 28 名均匀散布全山全部 10 条核心主力道
      const table = i < 12
        ? (this.trailTables.get('d14-qingyun') || baseTables[0])
        : baseTables[(i - 12) % baseTables.length];
      if (!table) continue;

      let root = null;
      let body = null;
      if (!hasGlbNpc) {
        root = new THREE.Group();
        body = createFallbackNpcMesh(isSki, jacketMat, sharedFallback);
        root.add(body);
        this.group.add(root);
      }

      const hw = table.tr.halfWidth || 20;
      const frac = 0.04 + ((i * 0.173 + rnd() * 0.09) % 0.86);
      const speed = style.minSpd + rnd() * (style.maxSpd - style.minSpd);

      this.agents.push({
        id: i, look: wardrobeFor(i), close: false, level:0,
        style,action:skierAction(style.id),
        isSki,
        jacketHex,
        table,
        root,
        body,
        dist: table.total * frac,
        speed, cruise:speed, relocate:true,
        swayFreq: style.swayFreq * (0.85 + rnd() * 0.3),
        swayPhase: rnd() * Math.PI * 2,
        swayAmp: Math.min(Math.max(3.2, hw * style.ampRatio), 10.5),
        laneBias: (rnd() - 0.5) * Math.min(hw * 0.52, 7.5),
        avoidOffset: 0,
        transitionLat: 0,
        lastJuncId: '',
        wx: 0,
        wy: 0,
        wz: 0,
        yaw: 0,
        lean: 0,
        hopPhase: rnd() * Math.PI * 2,
        contact: new SnowContact(),
        pitch: 0, hop: 0, tuck: 0, emit: 0, landing: 0,
        detail: false,
        normalAcc: 0,
      });
    }

    // 两种滑行姿态各自合批，换色和背包由实例属性控制。
    if (hasGlbNpc) {
      this.group.name='On-piste skiers';
      const buildBatch=(isSki,parts,level)=>{
        if(!parts?.length)return;
        const list=this.agents.filter(a=>a.isSki===isSki);
        if(!list.length)return;
        const posed=makeNpcPoses(parts,isSki,modelSlots);
        if(level===2&&!posed)return;
        const meshes=[],dress=[];
        const colorState={dirty:false,last:new Int32Array(list.length)};
        colorState.last.fill(-1);
        for(const part of posed||parts){
          const mat=part.material?part.material.clone():new THREE.MeshStandardMaterial({roughness:.68});
          if(part.geometry.attributes.color){
            mat.vertexColors=true;
            mat.color?.setHex(0xffffff);
          }
          const inst=new THREE.InstancedMesh(part.geometry,mat,list.length);
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          inst.castShadow=inst.receiveShadow=true;
          inst.frustumCulled=false;
          inst.name=(level===2?'Approach ':'Distant ')+(isSki?'ski':'board');
          if(posed){
            dress.push(dressCrowd(inst,list,this.night));
            // Allocate the full morph texture before the visible count is
            // reduced. It must also fit a later frame with more skiers.
            inst.setMorphAt(0,{morphTargetInfluences:new Float32Array(part.geometry.morphAttributes.position.length)});
          }else if(mat.name==='NPC_Jacket'){
            const tint=new THREE.Color();
            dress.push((i,look)=>{
              const hex=look.palette[0]>>>0;
              if(colorState.last[i]===hex)return;
              colorState.last[i]=hex;
              inst.setColorAt(i,tint.setHex(hex));
              colorState.dirty=true;
            });
          }else dress.push(null);
          inst.visible=false;
          this.group.add(inst);
          meshes.push(inst);
        }
        this.instancedBatches.push({list,meshes,dress,level,isSki,animated:!!posed,colorState});
      };
      buildBatch(false,modelSlots.npcSnowboardParts,1);
      buildBatch(true,modelSlots.npcSkiParts,1);
      buildBatch(false,modelSlots.guestSnowboardParts,2);
      buildBatch(true,modelSlots.guestSkiParts,2);
    }

    this.proximity = hasGlbNpc ? nearSkiers(this,player,modelSlots.rigSpec) : null;
    scene.add(this.group);
    this.update(0.016, null);
  }

  setLight(mode) {
    this.night.value = mode==='night' ? 1 : 0;
    this.wake.snow.setLight(mode);
  }

  resetEffects() {
    this.proximity?.reset();
    this.wake.reset();
    for (const ag of this.agents) {
      this.imprints?.detach(ag.id);
      ag.relocate=true;
      ag.contact.reset();
      ag.emit=ag.hop=ag.landing=0;
    }
  }

  setEnabled(flag) {
    this.resetEffects();
    this.enabled = Boolean(flag);
    this.group.visible = this.enabled;
  }

  _sampleTrailAt(table, dist) {
    const { tr, cum } = table;
    const clamped = Math.max(0, Math.min(table.total, dist));
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= clamped) lo = mid;
      else hi = mid;
    }
    const segLen = Math.max(0.001, cum[hi] - cum[lo]);
    const f = Math.max(0, Math.min(1, (clamped - cum[lo]) / segLen));
    const a = tr.points[lo], b = tr.points[hi];
    const x = a[0] + (b[0] - a[0]) * f;
    const z = a[2] + (b[2] - a[2]) * f;
    let dx = b[0] - a[0], dz = b[2] - a[2];
    const dLen = Math.hypot(dx, dz) || 1;
    dx /= dLen; dz /= dLen;
    return { x, z, dx, dz };
  }

  _findDistOnTrail(table, x, z) {
    return nearestDistance(table,x,z);
  }

  /**
   * 立即在玩家所在雪道的前后自然分布一批雪友（用于切道/从索道出站/实机验收瞬间布场，绝不贴脸刷出）
   */
  seedAroundPlayer(phys) {
    this.resetEffects();
    if (!phys || !this.enabled) return;
    const tr = phys.currentTrail || phys.activeTrail;
    const hostTable = tr ? this.trailTables.get(tr.id) : null;
    if (!hostTable || hostTable.tr.isPark) return;
    const pDist = this._findDistOnTrail(hostTable, phys.pos.x, phys.pos.z);

    // 留出起步和切换机位的空间，错开前后两组。
    const offsets = [18, 34, 54, 78, 108, 146, 192, -44, -84, -122];
    let assigned = 0;
    for (let i = 0; i < this.agents.length && assigned < offsets.length; i++) {
      const ag = this.agents[i];
      const targetDist = pDist + offsets[assigned];
      if (targetDist < 28 || targetDist > hostTable.total - 55) {
        assigned++;
        continue;
      }
      ag.table = hostTable;
      ag.dist = targetDist;
      ag.relocate=true;
      const hw = hostTable.tr.halfWidth || 20;
      ag.swayAmp = Math.min(Math.max(3.0, hw * ag.style.ampRatio), 9.5);
      // 错开左右车道，避免排队堵路
      ag.laneBias = ((assigned % 3) - 1) * Math.min(hw * 0.28, 4.6);
      assigned++;
    }
    this.update(0.016, phys);
  }

  /**
   * 动态就近生态调度：每 ~0.85s 检查一次玩家周边的雪友密度，将 440m 外的远端雪友自然回收到玩家所在雪道上下游 70m–310m 处
   */
  _runEcosystemDirector(phys) {
    if (!phys) return;
    const curTrail = phys.currentTrail || phys.activeTrail;
    const hostTable = curTrail ? this.trailTables.get(curTrail.id) : null;
    if (!hostTable || hostTable.tr.isPark) return;

    const px = phys.pos.x;
    const pz = phys.pos.z;
    const pDist = this._findDistOnTrail(hostTable, px, pz);

    let localCount = 0;
    const farAgents = [];
    for (const ag of this.agents) {
      const d = Math.hypot(ag.wx - px, ag.wz - pz);
      if (d <= 320) localCount++;
      else if (d > 430) farAgents.push({ ag, d });
    }

    const TARGET_LOCAL = 12;
    if (localCount >= TARGET_LOCAL || farAgents.length === 0) return;
    farAgents.sort((a, b) => b.d - a.d);

    const need = Math.min(TARGET_LOCAL - localCount, farAgents.length, 4);
    for (let k = 0; k < need; k++) {
      const ag = farAgents[k].ag;
      // 75% 刷在前方 85m–295m 之外供超车与陪滑，25% 刷在后方 75m–160m 之外自然追上
      const putAhead = k % 4 !== 3;
      let targetDist = putAhead
        ? pDist + 85 + ((ag.id * 43 + Math.floor(this.elapsed * 17)) % 210)
        : pDist - (75 + ((ag.id * 29) % 85));
      if (targetDist < 26 || targetDist > hostTable.total - 60) {
        targetDist = Math.max(26, Math.min(hostTable.total - 65, pDist + 110 + k * 42));
      }
      // 发卡弯另一侧可能很近，要用空间距离和前后间隔再检查一次。
      const sp = this._sampleTrailAt(hostTable, targetDist);
      if (Math.hypot(sp.x - px, sp.z - pz) < 76) continue;
      if (this.agents.some(b=>b!==ag&&b.table===hostTable&&Math.abs(b.dist-targetDist)<14))continue;

      ag.table = hostTable;
      ag.dist = targetDist;
      ag.relocate=true;
      const hw = hostTable.tr.halfWidth || 20;
      ag.swayAmp = Math.min(Math.max(3.0, hw * ag.style.ampRatio), 9.5);
      ag.laneBias = (((ag.id + k) % 3) - 1) * Math.min(hw * 0.28, 4.8);
    }
  }

  /**
   * 抵达真实拓扑岔口时自主决定直行或切入支道（平滑横向衔接）
   */
  _maybeTakeJunction(ag) {
    if (ag.airDuration>0 || ag.dist<ag.lockDistance || ag.rest>0) return;
    const jList = this.world.trailGraph?.get(ag.table.tr.id);
    if (!jList || jList.length === 0) return;

    for (const node of jList) {
      if (node.id === ag.lastJuncId) continue;
      const delta = node.distM - ag.dist;
      if (delta < -6 || delta > 2.2) continue;

      ag.lastJuncId = node.id;
      // 确定性抖动概率决定是否拐进支道
      const roll = Math.abs(Math.sin(ag.id * 12.9898 + this.elapsed * 3.17 + node.distM * 0.013));
      if (roll > ag.style.branchChance) return;

      const validBranches = node.branches.filter((b) => {
        const tbl = this.trailTables.get(b.targetTrailId);
        if (!tbl || tbl.total - b.targetEntryDistM < 120) return false;
        // 新手尽量少进高级黑道
        if (ag.style.id === 'beginner' && b.levelKey === 'advanced') return false;
        return true;
      });
      if (validBranches.length === 0) return;

      const chosen = validBranches[Math.floor(roll * 997) % validBranches.length];
      const nextTable = this.trailTables.get(chosen.targetTrailId);
      if (!nextTable) return;

      joinLine(ag,nextTable,chosen.targetEntryDistM);
      return;
    }
  }

  update(dt, phys = null, subject = null, density = 1) {
    if (!this.enabled) return;
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.elapsed += safeDt;
    this.wake.update(safeDt);

    this.directorAcc += safeDt;
    if (phys && this.directorAcc >= 0.85) {
      this.directorAcc = 0;
      this._runEcosystemDirector(phys);
    }

    // The tour camera needs full snow contact without an invisible player
    // blocking the featured skier. Keep the chosen run for this shot.
    const origin=phys?.pos||subject?.contact.center;
    const px=origin?.x??999999,pz=origin?.z??999999;

    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      if(ag.rest>.35 && (!phys || Math.hypot(px-ag.wx,pz-ag.wz)>142)){
        const dest=32+(i%5)*14;
        const start=this._sampleTrailAt(ag.table,dest);
        const clear=!phys||Math.hypot(start.x-px,start.z-pz)>95;
        if(clear){
          ag.dist=dest;
          ag.relocate=true;
        }
      }
      const fresh=ag.relocate;
      if(fresh)startLine(ag);
      if(safeDt>0&&ag!==subject)this._maybeTakeJunction(ag);
      advanceSkier(ag,this.agents,phys,safeDt);
      const height=this.world.snowHeight || this.world.getHeight;
      const landed=animateSkier(ag,height,safeDt);
      readSkier(ag,phys,safeDt,this.elapsed,fresh);
      const {wx,wz,contact:c,hop:hopY}=ag;
      const wasNear=ag.detail;
      ag.detail=ag.close || (wx-px)**2+(wz-pz)**2<125*125;

      if (ag.detail) {
        if (fresh || !wasNear) c.reset();
        const rider=this.surfaceInput;
        rider.pos.set(wx,0,wz);
        rider.heading=ag.yaw;
        rider.leanAngle=ag.lean*Math.max(0,1-hopY);
        rider.brakeAmount=ag.brake;
        rider.boardType=ag.isSki ? 'ski' : 'snowboard';
        rider.speed=ag.speed;
        c.update(rider,this.world,safeDt,this.useInstancedGlb);
        ag.normalAcc=0;
        this.imprints?.skier(ag,fresh||!wasNear,px,pz);
        this.wake.follow(ag,safeDt,Math.hypot(wx-px,wz-pz),landed,density);
      } else {
        // Only one height sample for distant silhouettes.
        c.center.set(wx,height(wx,wz),wz);
        // Distant riders retain a smooth cached support normal. Updating it
        // at 20Hz is enough for a silhouette while avoiding forty terrain
        // normal probes on every render frame. Close riders use full contact
        // precision above.
        ag.normalAcc+=safeDt;
        if (fresh || ag.normalAcc>=.05) {
          this.world.getNormal(wx,wz,c.normal);
          ag.normalAcc=0;
        }
        const sin=Math.sin(ag.yaw), cos=Math.cos(ag.yaw);
        c.forward.set(sin,-(c.normal.x*sin+c.normal.z*cos)/c.normal.y,cos).normalize();
        c.left.crossVectors(c.normal,c.forward).normalize();
        c.ground.setFromRotationMatrix(c.basis.makeBasis(c.left,c.normal,c.forward));
        c.roll=ag.lean*(ag.isSki ? .66 : .73)*Math.max(0,1-hopY);
        c.lift=.02+Math.abs(c.roll)*(ag.isSki ? .058 : .145);
        c.fresh=false;
      }
      ag.wy=c.center.y+c.lift*c.normal.y+hopY;
      ag.action.bank=c.roll;

      if (!this.useInstancedGlb && ag.root) {
        ag.root.position.copy(c.center).addScaledVector(c.normal,c.lift);
        ag.root.position.y+=hopY;
        ag.root.quaternion.copy(c.ground);
        ag.body.rotation.set(ag.pitch,ag.spin,c.roll);
      }
    }

    // The active camera (including a paused photograph) chooses and
    // submits each skier exactly once, immediately before rendering.
  }
}
