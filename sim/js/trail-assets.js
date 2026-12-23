import { cutPlatforms } from './platform-cut.js';
import { inStation,addApron,apronWidth,apronDepth } from './station-layout.js';
import * as THREE from '../vendor/three.module.min.js';

// Metre-scale pistes, boundary nets and junction markers.
function resampleDense(points, stepM = 2.6) {
  if (!points || points.length < 2) return [];
  const out = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (seg < 0.05) continue;
    let d = stepM - carry;
    while (d <= seg) {
      const t = d / seg;
      out.push([
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ]);
      d += stepM;
    }
    carry = seg - (d - stepM);
  }
  const last = points[points.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev[0], last[2] - prev[2]) > 0.5) out.push(last);
  return out;
}

// A sparse grid serves the two shoulder samples per section. A windrow
// fades before intersecting another ski run, including unmeshed routes.
export function makeOpeningMask(trails) {
  const step=64;
  const key=(x,z)=>x*65536+z;
  const grid=new Map();
  for (const route of trails) {
    const margin=route.halfWidth+9;
    for(let i=1;i<route.points.length;i++){
      const [x,,z]=route.points[i-1], [x2,,z2]=route.points[i];
      const dx=x2-x, dz=z2-z, inv=1/Math.max(.0001,dx*dx+dz*dz);
      const seg={x,z,dx,dz,inv,route};
      for(let a=Math.floor((Math.min(x,x2)-margin)/step);a<=Math.floor((Math.max(x,x2)+margin)/step);a++){
        for(let b=Math.floor((Math.min(z,z2)-margin)/step);b<=Math.floor((Math.max(z,z2)+margin)/step);b++){
          const k=key(a,b);
          if(!grid.has(k))grid.set(k,[]);
          grid.get(k).push(seg);
        }
      }
    }
  }
  return (x,z,own)=>{
    const cell=grid.get(key(Math.floor(x/step),Math.floor(z/step)));
    let clear=9;
    if(cell)for(const seg of cell){
      if(seg.route===own)continue;
      const a=x-seg.x,b=z-seg.z;
      const t=Math.max(0,Math.min(1,(a*seg.dx+b*seg.dz)*seg.inv));
      clear=Math.min(clear,Math.sqrt((a-t*seg.dx)**2+(b-t*seg.dz)**2)-seg.route.halfWidth);
      if(clear<2)return 0;
    }
    return THREE.MathUtils.smoothstep(clear,2,9);
  };
}

const shoulder=[-3.7,-2.25,-1.32,-.58,.08,.72,1.55,2.42,3.2];
const smooth=THREE.MathUtils.smoothstep;
function windrow(out,mask,s,side) {
  const t=s+side*54;
  const crest=.41+.54*Math.sin(.255*t)+.24*Math.sin(.86*t+1.1);
  const amplitude=mask*(.48+.187*Math.sin(.328*t)+.106*Math.sin(.85*t+.6)+.043*Math.cos(2.3*t));
  const width=1.2+.26*Math.cos(.426*t);
  const lobe=(out-crest)/width;
  const secondary=(out+1.16+.24*Math.cos(t*1.1))/.83;
  return amplitude*(Math.exp(-lobe*lobe)+.32*Math.exp(-secondary*secondary))
      *smooth(out,-3.7,-1.55)*(1-smooth(out,1.44,3.2)) - .67*smooth(out,1.59,3.2);
}

// Reserve vertices for the pushed-up powder and reuse the exact triangles
// in snowHeightSampler. The board still rides the centre's 28cm snow layer.
export function buildPisteGeometry(world) {
  const opening=makeOpeningMask(world.trails);
  const pistes=world.trails.filter(t=>t.isFeatured||t.isBranch);
  const runs=pistes.concat(world.transferLanes||[]).map(tr=>{
    const dense=resampleDense(tr.points,tr.isFeatured?2.6:4.25);
    const side=shoulder.map(v=>tr.halfWidth+v);
    const inner=side[0];
    const core=Math.ceil(inner/4.25);
    const offsets=[...side.map(x=>-x).reverse()];
    for(let j=1-core;j<core;j++)offsets.push(j*inner/core);
    offsets.push(...side);
    return {tr,dense,offsets};
  }).filter(t=>t.dense.length>=2);
  const exits=world.stations||world.liftExits||[];
  const total=runs.reduce((n,t)=>n+t.dense.length*t.offsets.length,exits.length*apronWidth*apronDepth);
  const quads=runs.reduce((n,t)=>n+(t.dense.length-1)*(t.offsets.length-1),exits.length*(apronWidth-1)*(apronDepth-1));
  const pos=new Float32Array(total*3), normal=new Float32Array(total*3);
  const uv=new Float32Array(total*2), course=new Float32Array(total*3);
  const color=new Uint8Array(total*3), index=new Uint32Array(quads*6);
  const tmpN=new THREE.Vector3();
  let k=0, write=0,transferStart;
  for(const {tr,dense,offsets} of runs) {
    if(tr.dock)transferStart??=k;
    let dist=0;
    const hw=tr.halfWidth, cols=offsets.length;
    const tint=tr.difficulty==='advanced' ? [.939,.967,1] : tr.difficulty==='easy' ? [.995,1,.988] : [1,.995,.983];
    const d0=tr.points[0][0]*.125+tr.points[0][2]*.27;
    for(let i=0;i<dense.length;i++){
      const p=dense[i],prev=dense[Math.max(0,i-1)],next=dense[Math.min(dense.length-1,i+1)];
      if(i)dist+=Math.hypot(p[0]-prev[0],p[2]-prev[2]);
      let dx=next[0]-prev[0],dz=next[2]-prev[2];
      const l=Math.hypot(dx,dz)||1;
      dx/=l; dz/=l;
      const rx=-dz, rz=dx;
      const endFade=smooth(dist,4,17)*smooth((dense.length-i-1)*(tr.isFeatured?2.6:4.25),4,17);
      const left=tr.dock?0:opening(p[0]-rx*hw,p[2]-rz*hw,tr)*endFade;
      const right=tr.dock?0:opening(p[0]+rx*hw,p[2]+rz*hw,tr)*endFade;
      for(let j=0;j<cols;j++,k++){
        const cross=offsets[j], out=Math.abs(cross)-hw, sign=cross<0?-1:1;
        const wx=p[0]+rx*cross, wz=p[2]+rz*cross;
        const mask=sign<0?left:right;
        const uncut=smooth(out,-3.7,-.55)*mask;
        const s=dist+d0;
        let y=world.getHeight(wx,wz)+.28;
        world.getNormal(wx,wz,tmpN);
        if(out>-3.7){
          y+=windrow(out,mask,s,sign);
          const across=sign*(windrow(out+.33,mask,s,sign)-windrow(out-.33,mask,s,sign))/.66;
          const along=(windrow(out,mask,s+1,sign)-windrow(out,mask,s-1,sign))*.5;
          tmpN.x-=tmpN.y*(rx*across+dx*along);
          tmpN.z-=tmpN.y*(rz*across+dz*along);
          tmpN.normalize();
        }
        pos[k*3]=wx; pos[k*3+1]=y; pos[k*3+2]=wz;
        tmpN.toArray(normal,k*3);
        uv[k*2]=cross; uv[k*2+1]=s;
        course[k*3]=rx; course[k*3+1]=rz; course[k*3+2]=uncut;
        const ice=mask*smooth(out,-4.9,.34);
        color[k*3]=Math.round(255*tint[0]*(1-.104*ice));
        color[k*3+1]=Math.round(255*tint[1]*(1-.047*ice));
        color[k*3+2]=Math.round(255*tint[2]);
        if(i+1<dense.length&&j+1<cols){
          index[write++]=k; index[write++]=k+1; index[write++]=k+cols;
          index[write++]=k+1; index[write++]=k+cols+1; index[write++]=k+cols;
        }
      }
    }
  }
  const pisteCount=k;
  for(const station of exits){
    write=addApron(world,station,{pos,normal,color,course,uv,index},k,write);
    k+=apronWidth*apronDepth;
  }
  const geo=new THREE.BufferGeometry();
  geo.userData.pisteCount=pisteCount;
  geo.userData.transferStart=transferStart??pisteCount;
  geo.setAttribute('position',new THREE.BufferAttribute(pos,3));
  geo.setAttribute('normal',new THREE.BufferAttribute(normal,3));
  geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  geo.setAttribute('course',new THREE.BufferAttribute(course,3));
  geo.setAttribute('color',new THREE.BufferAttribute(color,3,true));
  geo.setIndex(new THREE.BufferAttribute(index,1));
  cutPlatforms(geo,exits,pisteCount);
  geo.computeBoundingSphere();
  return geo;
}

export function buildHighResTrailMeshes(scene,world,mountainLight,snow) {
  const mat=new THREE.MeshStandardMaterial({
    vertexColors:true, roughness:.71,
    polygonOffset:true, polygonOffsetFactor:-.6, polygonOffsetUnits:-3,
  });
  mat.onBeforeCompile=shader=>{
    snow.patch(shader,true);
    mountainLight.patch(shader,'vSnowWorldPos','piste');
  };
  mat.customProgramCacheKey=()=>'beidahu-groomed-v3';
  const group=new THREE.Group();
  const mesh=new THREE.Mesh(buildPisteGeometry(world),mat);
  mesh.receiveShadow=true;
  group.add(mesh);
  scene.add(group);
  return group;
}

function createBNetTexture() {
  if(typeof document==='undefined')return null;
  const w = 512, h = 512;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // V0.85 北大湖实拍同款鲜亮正红高密菱形编织防护网（高辨识度又清透不闷）
  const topBand = 38;
  const botSkirt = h - 54;
  const step = 24;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, topBand, w, botSkirt - topBand + 24);
  ctx.clip();

  // 高密鲜亮正红尼龙编织丝
  ctx.strokeStyle = 'rgba(224, 24, 34, 0.95)';
  ctx.lineWidth = 4.6;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, topBand);
    ctx.lineTo(x + (botSkirt - topBand), botSkirt + 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, botSkirt + 20);
    ctx.lineTo(x + (botSkirt - topBand), topBand);
    ctx.stroke();
  }

  // 网绳交叉编织节点微深提立体感
  ctx.fillStyle = 'rgba(162, 14, 22, 0.88)';
  for (let y = topBand + 12; y < botSkirt; y += step) {
    const rowShift = ((Math.round((y - topBand) / step)) % 2) * (step * 0.5);
    for (let x = rowShift; x < w; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // 顶部鲜红 + 炭黑双色高强收边织带与白色反光段
  ctx.fillStyle = '#e11d2a';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 26, w, 10);
  ctx.fillStyle = 'rgba(255, 250, 245, 0.94)';
  for (let x = 12; x < w; x += 64) {
    ctx.fillRect(x, 8, 28, 8);
  }

  // 中部鲜红细张紧绳
  ctx.fillStyle = 'rgba(239, 35, 48, 0.88)';
  ctx.fillRect(0, Math.round(h * 0.50), w, 6);

  // 底部柔化透明渐隐（自然融入明亮雪面，背光侧绝不发黑发褐）
  const fadeGrad = ctx.createLinearGradient(0, botSkirt - 10, 0, h);
  fadeGrad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  fadeGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.35)');
  fadeGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = fadeGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/**
 * V0.4.5 分级雪道防护系统：
 * - 高危急弯外侧 / 黑道（D9）/ 陡坡外缘 / 岔口分流区：高透光菱形 B-Net（带杆间自然垂弧 + 底部雪裙 + 柔性彩帽杆 + 防撞垫 + 三角警示旗）
 * - 宽阔平缓直道内侧与新手宽道：通透难度色雪道标杆 + 编号顶牌（视野开阔不遮雪景，仅 B-Net 段启用弹性碰撞）
 */
export function buildSafetyNetting(scene, world) {
  const featured = world.trails.filter((t) => t.isFeatured);
  const branches = world.trails.filter((t) => t.isBranch);
  // Leave a passage at the verified joins of smaller runs as well as
  // at the original signposted routes. Keep the rest of each net intact.
  const near=world.pisteIndex.observer();
  const gates=new Map();
  const allow=(host,other,d)=>{
    let group=gates.get(host);
    if(!group)gates.set(host,group=[]);
    group.push({other,d});
  };
  for(const list of world.arJunctionsByTrail.values())for(const node of list)for(const b of node.branches){
    allow(b.hostTrail,b.targetTrail,b.targetEntryDistM);
    allow(b.targetTrail,b.hostTrail,b.hostDistM);
  }
  function openLane(x,z,host,pad){
    for(const hit of near(x,z)){
      const t=hit.trail;
      if(t===host){
        // Inside hairpins the uphill fence can intersect its own downhill
        // leg. Only keep it if it actually runs along the piste boundary.
        if(hit.d2<(host.halfWidth*.78)**2)return true;
        continue;
      }
      if(t.isFeatured||t.isBranch){
        if(hit.d2<(t.halfWidth+pad)**2)return true;
      }else if(hit.d2<13**2&&gates.get(host)?.some(g=>g.other===t&&Math.abs(g.d-hit.along)<110)){
        return true;
      }
    }
    return false;
  }
  const junctions = world.junctions;

  const netPositions = [], netNormals = [], netUvs = [], netIndices = [];
  let netVertBase = 0;
  const flagPositions = [], flagColors = [];
  const netPoles = [];
  const markerPoles = [];
  const impactPads = [];
  const colliders = [];
  const NET_H = 1.95;

  // 带杆间轻微自然悬链线垂弧（Catenary Sag）+ 逐细分贴地的透光 B-Net 网片
  function pushNetSpan(x1, z1, x2, z2, inNx, inNz, addCollider = true, withPennant = false) {
    const segLen = Math.hypot(x2 - x1, z2 - z1);
    if (segLen < 0.8) return;
    const SUB = 4;
    const uTotal = segLen / 2.35;

    for (let s = 0; s < SUB; s++) {
      const t0 = s / SUB;
      const t1 = (s + 1) / SUB;
      const ax = x1 + (x2 - x1) * t0, az = z1 + (z2 - z1) * t0;
      const bx = x1 + (x2 - x1) * t1, bz = z1 + (z2 - z1) * t1;
      const ya = world.getHeight(ax, az) + 0.08;
      const yb = world.getHeight(bx, bz) + 0.08;
      // 杆间顶部柔和下垂弧度（中点自然垂落 0.14m）
      const sagA = Math.sin(t0 * Math.PI) * 0.14;
      const sagB = Math.sin(t1 * Math.PI) * 0.14;

      const v0 = netVertBase;
      netPositions.push(
        ax, ya, az,
        bx, yb, bz,
        ax, ya + NET_H - sagA, az,
        bx, yb + NET_H - sagB, bz
      );
      netNormals.push(inNx, 0.08, inNz, inNx, 0.08, inNz, inNx, 0.08, inNz, inNx, 0.08, inNz);
      netUvs.push(t0 * uTotal, 0, t1 * uTotal, 0, t0 * uTotal, 1, t1 * uTotal, 1);
      netIndices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      netVertBase += 4;
    }

    // 急弯外侧 / 黑道网顶挂醒目红黄三角警示旗
    if (withPennant && segLen > 3.5) {
      const mx = (x1 + x2) * 0.5, mz = (z1 + z2) * 0.5;
      const my = world.getHeight(mx, mz) + NET_H - 0.02;
      const tx = (x2 - x1) / segLen, tz = (z2 - z1) / segLen;
      const halfW = 0.28;
      const col = (Math.round(mx + mz) & 1) ? [0.99, 0.80, 0.12] : [0.96, 0.24, 0.16];
      flagPositions.push(
        mx - tx * halfW, my, mz - tz * halfW,
        mx + tx * halfW, my, mz + tz * halfW,
        mx + inNx * 0.06, my - 0.46, mz + inNz * 0.06
      );
      for (let k = 0; k < 3; k++) flagColors.push(col[0], col[1], col[2]);
    }

    if (addCollider) colliders.push({ x1, z1, x2, z2, nx: inNx, nz: inNz });
  }

  // 1. 全 11 条核心精修道分级护栏：高危弯道外侧/黑道/陡坡外缘/岔口段布高透光 B-Net，平缓宽直道改布通透难度色标杆
  for (const tr of featured) {
    const dense = resampleDense(tr.points, 7.2);
    const netOff = tr.halfWidth - 0.6;
    const isBlack = tr.difficulty === 'advanced';
    const isEasyWide = tr.difficulty === 'easy' || tr.id === 'yangguang' || tr.id === 'd15-xiaoyao';

    for (const side of [-1, 1]) {
      const sideName = side === -1 ? 'left' : 'right';
      let prevNetEdge = null;
      let cumD = 0;

      for (let i = 0; i < dense.length; i++) {
        const p = dense[i];
        if (i > 0) cumD += Math.hypot(p[0] - dense[i - 1][0], p[2] - dense[i - 1][2]);
        const pPrev = dense[Math.max(0, i - 1)];
        const pNext = dense[Math.min(dense.length - 1, i + 1)];
        let dx = pNext[0] - pPrev[0], dz = pNext[2] - pPrev[2];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const rx = -dz, rz = dx;

        const ex = p[0] + rx * side * netOff;
        const ez = p[2] + rz * side * netOff;

        let isOpen = cumD < 34 || cumD > tr.lengthM - 55 || inStation(ex,ez,world.stations||world.liftExits);

        if (!isOpen) {
          for (const j of junctions) {
            if (j.trailId === tr.id && j.openSides && j.openSides.includes(sideName)) {
              if (Math.hypot(ex - j.x, ez - j.z) < 56) {
                isOpen = true;
                break;
              }
            }
          }
        }
        if(!isOpen)isOpen=openLane(ex,ez,tr,4.5);

        if (isOpen) {
          prevNetEdge = null;
          continue;
        }

        // 计算局部弯道曲率、外侧悬坡落差与是否临近岔口
        const pBack = dense[Math.max(0, i - 3)];
        const pFwd = dense[Math.min(dense.length - 1, i + 3)];
        let d1x = p[0] - pBack[0], d1z = p[2] - pBack[2];
        let d2x = pFwd[0] - p[0], d2z = pFwd[2] - p[2];
        const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1;
        d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2;
        const turnCross = d1x * d2z - d1z * d2x; // 弯道转向符号
        const isOutsideBend = Math.abs(turnCross) > 0.032 && (turnCross * side < 0);
        const isSharpBend = Math.abs(turnCross) > 0.068;

        const edgeH = world.getHeight(ex, ez);
        const outH = world.getHeight(ex + rx * side * 12, ez + rz * side * 12);
        const isDropOff = (edgeH - outH) > 1.85;
        const slopeDrop = (pPrev[1] - pNext[1]) / Math.max(1, Math.hypot(pNext[0] - pPrev[0], pNext[2] - pPrev[2]));
        const isSteep = slopeDrop > 0.23;

        let nearJunction = false;
        for (const j of junctions) {
          if (j.trailId === tr.id && Math.hypot(ex - j.x, ez - j.z) < 105) {
            nearJunction = true;
            break;
          }
        }

        // 分级策略：黑道/急弯外侧/外侧悬坡/陡坡/临近岔口架完整高透光 B-Net；其余宽缓段改用通透难度色雪道标杆
        const useBNet = isBlack || isOutsideBend || isSharpBend || isDropOff || isSteep || nearJunction || (!isEasyWide && side === 1 && (i % 18 < 9));
        const inNx = -rx * side;
        const inNz = -rz * side;

        if (useBNet) {
          const isHighRisk = isBlack || isSharpBend || isDropOff;
          netPoles.push({ x: ex, y: edgeH, z: ez, isHighRisk });
          if (prevNetEdge) {
            pushNetSpan(prevNetEdge.x, prevNetEdge.z, ex, ez, inNx, inNz, true, isHighRisk && (i % 2 === 0));
          }
          // 急弯外侧顶点配亮橙防撞软垫筒
          if (isHighRisk && i % 6 === 0) {
            impactPads.push({ x: ex + inNx * 0.45, y: edgeH, z: ez + inNz * 0.45 });
          }
          prevNetEdge = { x: ex, z: ez };
        } else {
          prevNetEdge = null;
          // 宽缓直道内侧与新手道：每隔 ~21.6m 立一根难度色柔性雪道标杆（视野开阔不遮挡雪山与林海）
          if (i % 3 === 0) {
            markerPoles.push({
              x: ex,
              y: edgeH,
              z: ez,
              difficulty: tr.isPark ? 'park' : tr.difficulty,
              yaw: Math.atan2(inNx, inNz),
            });
          }
        }
      }
    }
  }

  // 2. 交汇支道入口前 160m 双侧导流网
  for (const br of branches) {
    const brDense = resampleDense(br.points, 8.5);
    const maxPts = Math.min(brDense.length, 20);
    const brOff = br.halfWidth - 0.6;

    for (const side of [-1, 1]) {
      let prevEdge = null;
      for (let i = 1; i < maxPts; i++) {
        const p = brDense[i];
        const pPrev = brDense[i - 1];
        const pNext = brDense[Math.min(maxPts - 1, i + 1)];
        let dx = pNext[0] - pPrev[0], dz = pNext[2] - pPrev[2];
        const len = Math.hypot(dx, dz) || 1;
        dx /= len; dz /= len;
        const rx = -dz, rz = dx;
        const ex = p[0] + rx * side * brOff;
        const ez = p[2] + rz * side * brOff;

        const blocked=inStation(ex,ez,world.stations||world.liftExits)||openLane(ex,ez,br,2.5);
        if (blocked) {
          prevEdge = null;
          continue;
        }
        const inNx = -rx * side, inNz = -rz * side;
        netPoles.push({ x: ex, y: world.getHeight(ex, ez), z: ez, isHighRisk: false });
        if (prevEdge) pushNetSpan(prevEdge.x, prevEdge.z, ex, ez, inNx, inNz, true, false);
        prevEdge = { x: ex, z: ez };
      }
    }
  }

  // 3. V 型分流防护网 + 亮橙防撞软垫筒（J1–J4 & S-D16），以及 D9 黑道入口警示门架
  const padGroup = new THREE.Group();
  const padBodyMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.62 });
  const padStripeMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const padGeo = new THREE.CylinderGeometry(0.85, 0.95, 2.4, 10);
  const stripeGeo = new THREE.CylinderGeometry(0.92, 0.92, 0.36, 10);

  for (const j of junctions) {
    if (j.isWarningGate) {
      const gate = createBlackRunWarningGate('⚠ D9 九号道 · 高级陡坡 · 注意控速');
      gate.position.set(j.x, world.getHeight(j.x, j.z), j.z);
      gate.rotation.y = Math.atan2(j.dx, j.dz);
      padGroup.add(gate);
      continue;
    }

    if(!j.divider)continue;
    const {x:apexX,z:apexZ}=j.divider;
    const apexY = world.getHeight(apexX, apexZ);

    const pad = new THREE.Mesh(padGeo, padBodyMat);
    pad.position.set(apexX, apexY + 1.2, apexZ);
    pad.castShadow = true;
    const st1 = new THREE.Mesh(stripeGeo, padStripeMat);
    st1.position.set(apexX, apexY + 1.82, apexZ);
    const st2 = new THREE.Mesh(stripeGeo, padStripeMat);
    st2.position.set(apexX, apexY + 0.72, apexZ);
    padGroup.add(pad, st1, st2);

    const baseAngle = Math.atan2(j.divider.dx,j.divider.dz);
    for (const wingDir of [-1, 1]) {
      const ang = baseAngle + wingDir * 0.36;
      const wx1 = apexX + Math.sin(ang) * 1.1;
      const wz1 = apexZ + Math.cos(ang) * 1.1;
      const wx2 = apexX + Math.sin(ang) * 13.5;
      const wz2 = apexZ + Math.cos(ang) * 13.5;
      const midX = (wx1 + wx2) * 0.5, midZ = (wz1 + wz2) * 0.5;
      const outNx = Math.cos(ang) * wingDir;
      const outNz = -Math.sin(ang) * wingDir;

      pushNetSpan(wx1, wz1, midX, midZ, outNx, outNz, true, true);
      pushNetSpan(midX, midZ, wx2, wz2, outNx, outNz, true, true);
      netPoles.push({ x: midX, y: world.getHeight(midX, midZ), z: midZ, isHighRisk: true });
      netPoles.push({ x: wx2, y: world.getHeight(wx2, wz2), z: wz2, isHighRisk: true });
    }
  }
  scene.add(padGroup);

  // 急弯外侧实例化亮橙防撞软垫筒（1 Draw Call）
  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();
  if (impactPads.length > 0) {
    const bendPadGeo = new THREE.CylinderGeometry(0.46, 0.52, 2.05, 8);
    bendPadGeo.translate(0, 1.02, 0);
    const bendPadInst = new THREE.InstancedMesh(bendPadGeo, padBodyMat, impactPads.length);
    bendPadInst.castShadow = true;
    bendPadInst.receiveShadow = true;
    impactPads.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bendPadInst.setMatrixAt(idx, dummy.matrix);
    });
    bendPadInst.instanceMatrix.needsUpdate = true;
    bendPadInst.frustumCulled = false;
    scene.add(bendPadInst);
  }

  // 透光受光 B-Net 网格（1 Draw Call）
  const netGeo = new THREE.BufferGeometry();
  netGeo.setAttribute('position', new THREE.Float32BufferAttribute(netPositions, 3));
  netGeo.setAttribute('normal', new THREE.Float32BufferAttribute(netNormals, 3));
  netGeo.setAttribute('uv', new THREE.Float32BufferAttribute(netUvs, 2));
  netGeo.setIndex(netIndices);
  netGeo.computeBoundingSphere();

  const netMesh = new THREE.Mesh(
    netGeo,
    new THREE.MeshStandardMaterial({
      map: createBNetTexture(),
      transparent: true,
      alphaTest: 0.12,
      roughness: 0.72,
      metalness: 0.02,
      emissive: new THREE.Color(0x6b0f18),
      emissiveIntensity: 0.30,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  netMesh.receiveShadow = true;
  scene.add(netMesh);

  // 急弯 / 黑道警示三角旗（1 Draw Call）
  if (flagPositions.length > 0) {
    const fGeo = new THREE.BufferGeometry();
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(flagPositions, 3));
    fGeo.setAttribute('color', new THREE.Float32BufferAttribute(flagColors, 3));
    fGeo.computeVertexNormals();
    const fMesh = new THREE.Mesh(
      fGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    );
    scene.add(fMesh);
  }

  // Keep collision data for the whole resort. Only upload nearby pole
  // instances, including off-screen ones which can still cast shadows.
  const poles=[];
  function addPoles(positions,stem,cap,range){
    const matrix=stem.instanceMatrix.array.slice();
    const colors=[stem,cap].map(mesh=>mesh.instanceColor.array.slice());
    const meshes=[stem,cap];
    for(const mesh of meshes){
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    poles.push(eye=>{
      let count=0;
      for(let i=0;i<positions.length;i++){
        const p=positions[i];
        if((p.x-eye.x)**2+(p.z-eye.z)**2+(p.y-eye.y)**2>range*range)continue;
        for(let k=0;k<2;k++){
          const mesh=meshes[k];
          mesh.instanceMatrix.array.set(matrix.subarray(i*16,i*16+16),count*16);
          mesh.instanceColor.array.set(colors[k].subarray(i*3,i*3+3),count*3);
        }
        count++;
      }
      for(const mesh of meshes){
        mesh.count=count;
        mesh.visible=count>0;
        for(const attr of [mesh.instanceMatrix,mesh.instanceColor]){
          attr.clearUpdateRanges();
          if(count)attr.addUpdateRange(0,count*attr.itemSize);
          attr.needsUpdate=true;
        }
      }
    });
    scene.add(stem,cap);
  }
  const lastEye=new THREE.Vector3(Infinity,Infinity,Infinity);
  function selectPoles(eye){
    if(eye.distanceToSquared(lastEye)<24*24)return;
    for(const update of poles)update(eye);
    lastEye.copy(eye);
  }

  // 真实雪场深灰/红黑相间柔性玻纤立杆 + 亮色安全顶帽（2 Draw Calls，开启实时投影）
  if (netPoles.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.055, 0.068, 2.38, 6);
    poleGeo.translate(0, 1.15, 0);
    const capGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.24, 6);
    capGeo.translate(0, 2.28, 0);

    const poleInst = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58 }), netPoles.length);
    const capInst = new THREE.InstancedMesh(capGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42 }), netPoles.length);

    netPoles.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.05, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, p.isHighRisk ? 1.08 : 1.0, 1);
      dummy.updateMatrix();
      poleInst.setMatrixAt(idx, dummy.matrix);
      capInst.setMatrixAt(idx, dummy.matrix);

      // 鲜红 / 警白密排柔性细杆 + 醒目亮红/明黄防撞顶帽
      cTmp.setHex(p.isHighRisk && (idx % 2 === 0) ? 0xdc2626 : 0xe11d48);
      poleInst.setColorAt(idx, cTmp);
      cTmp.setHex(p.isHighRisk ? 0xfacc15 : 0xffffff);
      capInst.setColorAt(idx, cTmp);
    });
    poleInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    if (poleInst.instanceColor) poleInst.instanceColor.needsUpdate = true;
    if (capInst.instanceColor) capInst.instanceColor.needsUpdate = true;
    poleInst.castShadow = true;
    capInst.castShadow = true;
    poleInst.frustumCulled = false;
    capInst.frustumCulled = false;
    addPoles(netPoles,poleInst,capInst,460);
  }

  // 缓道/宽直道通透难度色雪道标杆 + 顶圆牌（2 Draw Calls，开启实时投影）
  if (markerPoles.length > 0) {
    const mStemGeo = new THREE.CylinderGeometry(0.048, 0.056, 2.45, 6);
    mStemGeo.translate(0, 1.22, 0);
    const mDiscGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.07, 12);
    mDiscGeo.rotateX(Math.PI / 2);
    mDiscGeo.translate(0, 2.28, 0);

    const mStemInst = new THREE.InstancedMesh(mStemGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), markerPoles.length);
    const mDiscInst = new THREE.InstancedMesh(mDiscGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 }), markerPoles.length);
    const diffHex = { easy: 0x16a34a, intermediate: 0x2563eb, advanced: 0x1e293b, park: 0x9333ea };

    markerPoles.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.04, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mStemInst.setMatrixAt(idx, dummy.matrix);
      mDiscInst.setMatrixAt(idx, dummy.matrix);

      cTmp.setHex(0xe2e8f0);
      mStemInst.setColorAt(idx, cTmp);
      cTmp.setHex(diffHex[p.difficulty] || 0x2563eb);
      mDiscInst.setColorAt(idx, cTmp);
    });
    mStemInst.instanceMatrix.needsUpdate = true;
    mDiscInst.instanceMatrix.needsUpdate = true;
    if (mStemInst.instanceColor) mStemInst.instanceColor.needsUpdate = true;
    if (mDiscInst.instanceColor) mDiscInst.instanceColor.needsUpdate = true;
    mStemInst.castShadow = true;
    mDiscInst.castShadow = true;
    mStemInst.frustumCulled = false;
    mDiscInst.frustumCulled = false;
    addPoles(markerPoles,mStemInst,mDiscInst,680);
  }

  // 32m 空间网格哈希碰撞（仅对真实 B-Net 网段生效，标杆段保留柔和道外粉雪阻力）
  const CELL = 32;
  const grid = new Map();
  for (let i = 0; i < colliders.length; i++) {
    const seg = colliders[i];
    const x0 = Math.floor(Math.min(seg.x1, seg.x2) / CELL);
    const x1 = Math.floor(Math.max(seg.x1, seg.x2) / CELL);
    const z0 = Math.floor(Math.min(seg.z1, seg.z2) / CELL);
    const z1 = Math.floor(Math.max(seg.z1, seg.z2) / CELL);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        const key = `${cx},${cz}`;
        let list = grid.get(key);
        if (!list) { list = []; grid.set(key, list); }
        list.push(i);
      }
    }
  }

  function queryNearbyNets(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const seen = new Set();
    const res = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const list = grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const idx of list) {
          if (seen.has(idx)) continue;
          seen.add(idx);
          res.push(colliders[idx]);
        }
      }
    }
    return res;
  }

  return {
    selectPoles,
    netSegmentCount: colliders.length,
    netSegments: colliders,
    poleCount: netPoles.length,
    markerPoleCount: markerPoles.length,
    queryNearbyNets,
  };
}

function createBlackRunWarningGate(label) {
  const g = new THREE.Group();
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const padMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.52, 7.6, 8), pillarMat);
  pL.position.set(-14.5, 3.8, 0);
  const pR = pL.clone(); pR.position.x = 14.5;
  const padL = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 2.4, 8), padMat);
  padL.position.set(-14.5, 1.2, 0);
  const padR = padL.clone(); padR.position.x = 14.5;
  g.add(pL, pR, padL, padR);
  if(typeof document==='undefined')return g;

  const c = document.createElement('canvas');
  c.width = 640; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 640, 96);
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 632, 88);
  ctx.fillStyle = '#fde047';
  ctx.font = 'bold 32px "Microsoft YaHei", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 320, 48);

  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(30, 2.8, 0.5),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c) })
  );
  banner.position.set(0, 7.0, 0);
  g.add(banner);
  return g;
}
