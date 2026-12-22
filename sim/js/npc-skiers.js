import { SnowContact } from './snow-contact.js';
import { blendNpcPose, makeNpcPoses } from './npc-poses.js';
import { NpcWake } from './npc-wake.js';
import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.9 自由滑行 AI 雪友生态（40 名动态自由滑行单/双板 AI 雪友）
 * - 动态就近生态调度：始终围绕玩家所在雪道与相连支道保持 10–12 名活跃雪友，确保任何索道出站或任意主力道视野内都有 4–8 名雪友陪滑/超车/汇入（绝不突兀刷在玩家脸上）
 * - 4 种真实滑行风格：新手慢速宽弧 / 中级稳健 S 弯 / 高手高速深压刃（更大倾角与压刃雪浪）/ 单板自由式（小起伏轻跳）
 * - 真实拓扑岔口自主择道（复用 world.trailGraph），抵达岔口自主决定直行或切入支道平滑过渡
 * - 柔性避让玩家与同行 AI + 护网边界约束绝不穿树林
 * - 原生支持 Blender `npc-snowboard.glb` / `npc-ski.glb`（自动克隆 `NPC_Jacket` 材质按 9 色换肤），缺省时使用流线运动姿态占位模型
 */

const NPC_COUNT = 40;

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

// Use the rest position before morphing, so the stripes turn with the sleeve.
// The existing two material groups and nine instance colours stay batched.
function dressSkier(material, isSki, night) {
  const jacket = material.name==='NPC_Jacket';
  material.customProgramCacheKey = () => jacket ? 'npc-shell' : 'npc-gear';
  material.onBeforeCompile = shader => {
    shader.uniforms.uNpcNight=night;
    shader.uniforms.uSki={value:isSki ? 1 : 0};
    shader.vertexShader='varying vec3 npcRest;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nnpcRest=position;'
    );
    const panels = jacket ? `
      float arm=abs(mix(npcRest.z-.08,npcRest.x-.165,uSki));
      float y=npcRest.y+.14*arm;
      float aa=max(.002,fwidth(y));
      float contrast=smoothstep(1.284-aa,1.284+aa,y);
      float stripe=1.-smoothstep(.014-aa,.014+aa,abs(y-1.25));
      float hem=1.-smoothstep(.82-aa,.82+aa,npcRest.y);
      vec3 navy=vec3(.015,.044,.096);
      diffuseColor.rgb=mix(diffuseColor.rgb,navy,.81*max(contrast,hem));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.94,1.),stripe*.91);
    ` : `
      float h=npcRest.y;
      float x=abs(mix(npcRest.x-.116,npcRest.x-.19,uSki));
      float aa=max(.002,fwidth(x));
      if(h>1.45 && diffuseColor.g>.76){
        float band=1.-smoothstep(.013-aa,.013+aa,abs(x-.062));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.025,.074,.18),band);
      } else if(h>1.45 && diffuseColor.b>.39){
        diffuseColor.rgb=mix(vec3(.016,.06,.17),vec3(.13,.8,1.),smoothstep(1.50,1.56,h));
      } else if(h>.9 && h<1.24 && diffuseColor.g>.086){
        float side=abs(mix(npcRest.z-.024,npcRest.x-.139,uSki));
        float v=h-side*.55;
        float width=max(.003,fwidth(v));
        float tape=1.-smoothstep(.016-width,.016+width,abs(v-1.040));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.32,.87,.91),tape);
      }
    `;
    shader.fragmentShader='uniform float uNpcNight; uniform float uSki; varying vec3 npcRest;\n'+
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n'+panels)
        .replace('#include <opaque_fragment>',
          'outgoingLight += diffuseColor.rgb*(.038+.116*uNpcNight);\n#include <opaque_fragment>');
  };
}

export class NpcSkiersSystem {
  constructor(scene, world, modelSlots = null, imprints = null) {
    this.imprints=imprints;
    this.world = world;
    this.modelSlots = modelSlots;
    this.group = new THREE.Group();
    this.enabled = true;
    this.agents = [];
    this.directorAcc = 0;
    this.elapsed = 0;

    // 共享 9 色雪服材质（无论占位或 GLB `NPC_Jacket` 均复用此 9 份材质，保持极低 Draw Calls）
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
      this.trailTables.set(tr.id, entry);
      if (tr.isFeatured && !tr.isPark) this.featuredTables.push(entry);
    }

    this.wake = new NpcWake(this.group,NPC_COUNT);
    this.pose = {morphTargetInfluences:new Float32Array(5)};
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
    this._dummy = new THREE.Object3D();
    this._bank = new THREE.Quaternion();
    this._bankAngles = new THREE.Euler();

    const baseTables = this.featuredTables.length ? this.featuredTables : [...this.trailTables.values()];
    for (let i = 0; i < NPC_COUNT; i++) {
      const style = STYLE_PROFILES[i % STYLE_PROFILES.length];
      const isSki = style.boardPref === 'snowboard' ? false : i % 2 === 1;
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
        id: i,
        style,
        isSki,
        jacketHex,
        table,
        root,
        body,
        dist: table.total * frac,
        speed,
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
        batchSlot: -1,
        contact: new SnowContact(),
        pitch: 0, hop: 0, tuck: 0, emit: 0, landing: 0,
        detail: false,
      });
    }

    // 按板型（单板/双板）× 材质图元（本体 + NPC_Jacket）拆分为 4 个 InstancedMesh，调用 setColorAt 实现 9 色雪服合批（40 名雪友仅 4 Draw Calls！）
    if (hasGlbNpc) {
      const colorTmp = new THREE.Color();
      const buildTypeBatch = (isSkiType, parts) => {
        const list = this.agents.filter((a) => a.isSki === isSkiType);
        if (list.length === 0) return;
        list.forEach((ag, slotIdx) => { ag.batchSlot = slotIdx; });

        const meshes = [];
        const posedParts = makeNpcPoses(parts,isSkiType,modelSlots);
        for (const part of posedParts || parts) {
          const mat = part.material ? part.material.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.68 });
          if (part.geometry?.attributes?.color) {
            mat.vertexColors = true;
            mat.color?.setHex(0xffffff);
          }
          const isJacket = mat.name === 'NPC_Jacket';
          dressSkier(mat,isSkiType,this.night);
          const inst = new THREE.InstancedMesh(part.geometry, mat, list.length);
          inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          inst.castShadow = true;
          inst.receiveShadow = true;
          inst.frustumCulled = false;
          if (isJacket) {
            list.forEach((ag, slotIdx) => {
              colorTmp.setHex(ag.jacketHex);
              inst.setColorAt(slotIdx, colorTmp);
            });
            if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
          }
          this.group.add(inst);
          meshes.push(inst);
        }
        this.instancedBatches.push({ list, meshes, animated:Boolean(posedParts) });
      };
      buildTypeBatch(false, modelSlots.npcSnowboardParts);
      buildTypeBatch(true, modelSlots.npcSkiParts);
    }

    scene.add(this.group);
    this.update(0.016, null);
  }

  setLight(mode) {
    this.night.value = mode==='night' ? 1 : 0;
    this.wake.color.value.setHex(mode==='night' ? 0x90aacf : mode==='morning' ? 0xffebd6 : 0xe5f4ff);
  }

  resetEffects() {
    this.wake.reset();
    for (const ag of this.agents) {
      this.imprints?.detach(ag.id);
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
    const pts = table.tr.points;
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < pts.length; i += 2) {
      const d = Math.hypot(pts[i][0] - x, pts[i][2] - z);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    return table.cum[bestI] || 0;
  }

  /**
   * 立即在玩家所在雪道的前后自然分布一批雪友（用于切道/从索道出站/实机验收瞬间布场，绝不贴脸刷出）
   */
  seedAroundPlayer(phys) {
    this.resetEffects();
    if (!phys || !this.enabled) return;
    const tr = phys.currentTrail || phys.activeTrail;
    const hostTable = tr ? this.trailTables.get(tr.id) : null;
    if (!hostTable) return;
    const pDist = this._findDistOnTrail(hostTable, phys.pos.x, phys.pos.z);

    // 在玩家前方 18m ~ 225m（7 名）与后方 42m ~ 125m（3 名）自然布置 10 名多风格雪友，视野内立刻可见 3–6 名活跃雪友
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
      ag.avoidOffset = 0;
      ag.transitionLat = 0;
      ag.lastJuncId = '';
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
    if (!hostTable) return;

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
      // 二次距离确认：绝不刷在玩家 62m 脸前
      const sp = this._sampleTrailAt(hostTable, targetDist);
      if (Math.hypot(sp.x - px, sp.z - pz) < 62) continue;

      ag.table = hostTable;
      ag.dist = targetDist;
      ag.avoidOffset = 0;
      ag.transitionLat = 0;
      ag.lastJuncId = '';
      const hw = hostTable.tr.halfWidth || 20;
      ag.swayAmp = Math.min(Math.max(3.0, hw * ag.style.ampRatio), 9.5);
      ag.laneBias = (((ag.id + k) % 3) - 1) * Math.min(hw * 0.28, 4.8);
    }
  }

  /**
   * 抵达真实拓扑岔口时自主决定直行或切入支道（平滑横向衔接）
   */
  _maybeTakeJunction(ag) {
    const jList = this.world.trailGraph?.get(ag.table.tr.id);
    if (!jList || jList.length === 0) return;

    for (const node of jList) {
      if (node.id === ag.lastJuncId) continue;
      const delta = node.distM - ag.dist;
      if (delta < -6 || delta > 10) continue;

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

      // 计算当前位置相对新雪道中心线的横向偏差，平滑过渡到新雪道（零瞬移！）
      const nextDist = Math.max(0, Math.min(nextTable.total - 90, chosen.targetEntryDistM));
      const ns = this._sampleTrailAt(nextTable, nextDist);
      const nrx = -ns.dz, nrz = ns.dx;
      const curLatOnNext = (ag.wx - ns.x) * nrx + (ag.wz - ns.z) * nrz;

      ag.table = nextTable;
      ag.dist = nextDist;
      ag.transitionLat = Math.max(-18, Math.min(18, curLatOnNext));
      const nhw = nextTable.tr.halfWidth || 18;
      ag.swayAmp = Math.min(Math.max(2.8, nhw * ag.style.ampRatio), 9.0);
      ag.laneBias = Math.max(-nhw * 0.25, Math.min(nhw * 0.25, ag.laneBias));
      return;
    }
  }

  update(dt, phys = null) {
    if (!this.enabled) return;
    const safeDt = Math.max(0, Math.min(0.05, dt));
    this.elapsed += safeDt;
    this.wake.update(safeDt);

    this.directorAcc += safeDt;
    if (phys && this.directorAcc >= 0.85) {
      this.directorAcc = 0;
      this._runEcosystemDirector(phys);
    }

    const px = phys ? phys.pos.x : 999999;
    const pz = phys ? phys.pos.z : 999999;

    for (let i = 0; i < this.agents.length; i++) {
      const ag = this.agents[i];
      ag.dist += ag.speed * safeDt;
      if (ag.dist > ag.table.total - 55) {
        // 滑到底站后自然回到本道或一条主力道顶部续滑
        ag.dist = 32 + (i % 5) * 14;
        ag.lastJuncId = '';
        ag.transitionLat = 0;
      }

      // 检查是否抵达真实拓扑岔口并自主择道
      if (safeDt > 0) this._maybeTakeJunction(ag);

      const s = this._sampleTrailAt(ag.table, ag.dist);
      const rx = -s.dz, rz = s.dx;
      const hw = Math.max(8, (ag.table.tr.halfWidth || 18) - 2.6);

      // 切道横向过渡平滑归零
      ag.transitionLat *= Math.exp(-safeDt * 2.2);

      // 柔性避让玩家（<18m 提前平稳让线）+ 避让邻近 AI（<8.5m 错开车道）
      let targetAvoid = 0;
      if (phys) {
        const toPx = px - ag.wx;
        const toPz = pz - ag.wz;
        const pDist = Math.hypot(toPx, toPz);
        if (pDist > 0.1 && pDist < 18) {
          const sideOfPlayer = toPx * rx + toPz * rz; // >0 玩家在右侧 -> 向左让
          const push = (1 - pDist / 18) * 5.2;
          targetAvoid += sideOfPlayer >= 0 ? -push : push;
        }
      }
      // 抽查紧邻编号的同道 AI 避让，O(1) 开销极低
      for (let off = -2; off <= 2; off++) {
        if (off === 0) continue;
        const other = this.agents[(i + off + this.agents.length) % this.agents.length];
        if (!other || other.table !== ag.table) continue;
        const dx = other.wx - ag.wx;
        const dz = other.wz - ag.wz;
        const d = Math.hypot(dx, dz);
        if (d > 0.1 && d < 8.5) {
          const side = dx * rx + dz * rz;
          targetAvoid += (side >= 0 ? -1 : 1) * (1 - d / 8.5) * 3.0;
        }
      }
      ag.avoidOffset += (targetAvoid - ag.avoidOffset) * Math.min(1, safeDt * 4.5);

      const ph = ag.dist * ag.swayFreq + ag.swayPhase;
      const rawLat = ag.laneBias + Math.sin(ph) * ag.swayAmp + ag.avoidOffset + ag.transitionLat;
      // 严格约束在雪道护网安全界内，绝不穿网进树林
      const clampedLat = Math.max(-hw, Math.min(hw, rawLat));
      const dLatDs = clampedLat===rawLat ? Math.cos(ph) * ag.swayAmp * ag.swayFreq : 0;

      const wx = s.x + rx * clampedLat;
      const wz = s.z + rz * clampedLat;
      let hopY = 0;
      if (ag.style.id === 'freestyle') {
        const hWave = Math.sin(this.elapsed * 1.45 + ag.hopPhase);
        if (hWave > 0.88) hopY = ((hWave - 0.88) / 0.12) * 0.55;
      }
      const height = this.world.snowHeight || this.world.getHeight;
      const c = ag.contact;
      const moved = Math.hypot(wx-ag.wx,wz-ag.wz);
      const fresh = c.fresh || moved>6;
      if (fresh) ag.emit=ag.hop=ag.landing=0;
      const vx = fresh || moved < .001 ? s.dx + rx*dLatDs : wx-ag.wx;
      const vz = fresh || moved < .001 ? s.dz + rz*dLatDs : wz-ag.wz;
      const yaw = Math.atan2(vx,vz);
      const diff = yaw-ag.yaw;
      ag.yaw += Math.atan2(Math.sin(diff),Math.cos(diff))*(fresh ? 1 : 1-Math.exp(-14*safeDt));

      // Bank into curvature at the apex, not across the fall line at
      // edge change. v²/R gives a different stance for each skill level.
      const curvature = -Math.sin(ph)*ag.swayAmp*ag.swayFreq**2/(1+dLatDs*dLatDs)**1.5;
      const leanTarget = THREE.MathUtils.clamp(Math.atan2(curvature*ag.speed**2*ag.style.leanGain,9.81),-.54,.54);
      ag.lean += (leanTarget-ag.lean)*(fresh ? 1 : 1-Math.exp(-10*safeDt));
      const wasNear = ag.detail;
      ag.detail = (wx-px)**2 + (wz-pz)**2 < 125*125;
      const landed = !fresh && ag.hop>0 && hopY===0;
      ag.landing = landed ? 1 : ag.landing*Math.exp(-8*safeDt);
      const tuck = Math.min(.59,(ag.speed/25)**2)*(1-Math.abs(ag.lean)*1.6);
      ag.tuck = Math.max(tuck,ag.landing*.82);
      ag.hop = hopY;
      ag.pitch = -.16*hopY/.55;
      ag.wx=wx; ag.wz=wz;

      if (ag.detail) {
        if (fresh || !wasNear) c.reset();
        const rider=this.surfaceInput;
        rider.pos.set(wx,0,wz);
        rider.heading=ag.yaw;
        rider.leanAngle=ag.lean*(1-hopY);
        rider.boardType=ag.isSki ? 'ski' : 'snowboard';
        rider.speed=ag.speed;
        c.update(rider,this.world,safeDt,this.useInstancedGlb);
        this.imprints?.skier(ag,fresh||!wasNear,px,pz);
        this.wake.follow(ag,safeDt);
      } else {
        // Only one height sample for distant silhouettes.
        c.center.set(wx,height(wx,wz),wz);
        this.world.getNormal(wx,wz,c.normal);
        const sin=Math.sin(ag.yaw), cos=Math.cos(ag.yaw);
        c.forward.set(sin,-(c.normal.x*sin+c.normal.z*cos)/c.normal.y,cos).normalize();
        c.left.crossVectors(c.normal,c.forward).normalize();
        c.ground.setFromRotationMatrix(c.basis.makeBasis(c.left,c.normal,c.forward));
        c.roll=ag.lean*.73;
        c.lift=.02+Math.abs(c.roll)*(ag.isSki ? .058 : .145);
        c.fresh=false;
      }
      ag.wy=c.center.y+c.lift*c.normal.y+hopY;

      if (!this.useInstancedGlb && ag.root) {
        ag.root.position.copy(c.center).addScaledVector(c.normal,c.lift);
        ag.root.position.y+=hopY;
        ag.root.quaternion.copy(c.ground);
        ag.body.rotation.set(ag.pitch,0,c.roll);
      }
    }

    // 批量回写 4 个 InstancedMesh 矩阵（40 名 Blender 精模单/双板雪友全程仅 4 Draw Calls！）
    if (this.useInstancedGlb) {
      const dummy = this._dummy;
      for (const batch of this.instancedBatches) {
        for (let k=0; k<batch.list.length; k++) {
          const ag=batch.list[k], c=ag.contact;
          dummy.position.copy(c.center).addScaledVector(c.normal,c.lift);
          dummy.position.y+=ag.hop;
          const roll = ag.isSki && batch.animated ? 0 : c.roll;
          this._bank.setFromEuler(this._bankAngles.set(ag.pitch,0,roll));
          dummy.quaternion.copy(c.ground).multiply(this._bank);
          dummy.updateMatrix();
          if (batch.animated) blendNpcPose(this.pose.morphTargetInfluences,ag.lean,ag.tuck,ag.hop/.42);
          for (const inst of batch.meshes) {
            inst.setMatrixAt(k,dummy.matrix);
            if (batch.animated) inst.setMorphAt(k,this.pose);
          }
        }
        for (const inst of batch.meshes) {
          inst.instanceMatrix.needsUpdate=true;
          if (batch.animated) inst.morphTexture.needsUpdate=true;
        }
      }
    }
  }
}
