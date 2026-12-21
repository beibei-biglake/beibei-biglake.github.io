/**
 * 北大湖全山与局部实时拓扑小地图（Canvas 2D）
 * 严格对标官方雪道图视角：
 * - 山顶在上（+Z 南方向）、山脚在下（-Z 北方向）
 * - 南楼山在左（+X 东方向）、大顶子山与 M索山谷在右（-X 西方向）
 */

const DIFF_COLORS = {
  easy: '#22c55e',
  intermediate: '#38bdf8',
  advanced: '#e2e8f0',
};

export class TopoMinimap {
  constructor(miniCanvas, fullCanvas, world) {
    this.miniCanvas = miniCanvas;
    this.fullCanvas = fullCanvas;
    this.miniCtx = miniCanvas.getContext('2d');
    this.fullCtx = fullCanvas.getContext('2d');
    this.world = world;

    // 计算全山雪道实际范围，用于全山大图精准铺满
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const tr of world.trails) {
      for (const p of tr.points) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[2] < minZ) minZ = p[2];
        if (p[2] > maxZ) maxZ = p[2];
      }
    }
    this.bounds = {
      minX: minX - 240,
      maxX: maxX + 240,
      minZ: minZ - 260,
      maxZ: maxZ + 260,
    };
  }

  /**
   * 渲染左下角局部实时追踪拓扑小地图（聚焦玩家周边 ~1.6km 范围，对标官图方向）
   */
  drawMini(phys) {
    const ctx = this.miniCtx;
    const w = this.miniCanvas.width;
    const h = this.miniCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // 深蓝底图 + 轻微网格
    ctx.fillStyle = '#071426';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let y = 32; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // 局部窗口：约 1450m 宽，按官图朝向（+X 东在左，+Z 南山顶在上）
    const scale = w / 1550;
    const cx = phys.pos.x;
    const cz = phys.pos.z - 160; // 略微偏向山脚前方视野，让前方岔口更早进入视野
    const toScreen = (wx, wz) => [
      w * 0.5 - (wx - cx) * scale,
      h * 0.42 - (wz - cz) * scale,
    ];

    this._drawNetwork(ctx, toScreen, false, phys);

    // 顶部方向提示角标
    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillText('▲ 山顶 (南)', 8, 14);
    ctx.fillText('▼ 山脚广场', 8, h - 7);
  }

  /**
   * 渲染全山拓扑大图（M 键展开，完整呈现南楼山 + 中区 + 大顶子山 + 四大山脚）
   */
  drawFull(phys) {
    const ctx = this.fullCtx;
    const w = this.fullCanvas.width;
    const h = this.fullCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0d223f');
    grad.addColorStop(1, '#061120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const b = this.bounds;
    const pad = 48;
    const spanX = b.maxX - b.minX;
    const spanZ = b.maxZ - b.minZ;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const midX = (b.minX + b.maxX) * 0.5;
    const midZ = (b.minZ + b.maxZ) * 0.5;

    // 官图朝向：+X 东（南楼山）在左，-X 西（M索）在右；+Z 南（山顶）在上，-Z 北（山脚）在下
    const toScreen = (wx, wz) => [
      w * 0.5 - (wx - midX) * scale,
      h * 0.5 - (wz - midZ) * scale,
    ];

    this._drawNetwork(ctx, toScreen, true, phys);

    // 绘制山峰地标
    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    for (const pk of this.world.manifest.peaks) {
      const [sx, sy] = toScreen(pk.x, pk.z);
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.moveTo(sx, sy - 8);
      ctx.lineTo(sx - 6, sy + 4);
      ctx.lineTo(sx + 6, sy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(pk.name, sx + 9, sy + 4);
    }

    // 绘制四大山脚落点区
    for (const base of this.world.manifest.baseAreas) {
      const [sx, sy] = toScreen(base.x, base.z);
      ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      ctx.fillText(base.name, sx - 36, sy + 22);
    }
  }

  _drawNetwork(ctx, toScreen, isFull, phys) {
    // 1. 索道虚线
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
    ctx.lineWidth = isFull ? 1.8 : 1.3;
    ctx.setLineDash([4, 4]);
    for (const lift of this.world.lifts) {
      if (lift.points.length < 2) continue;
      ctx.beginPath();
      lift.points.forEach((p, idx) => {
        const [sx, sy] = toScreen(p[0], p[2]);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      if (isFull && lift.name && lift.name.length <= 3) {
        const mid = lift.points[Math.floor(lift.points.length / 2)];
        const [mx, my] = toScreen(mid[0], mid[2]);
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(lift.name, mx + 3, my - 3);
      }
    }
    ctx.restore();

    // 2. 全山普通雪道
    for (const tr of this.world.trails) {
      if (tr.isHero || tr.points.length < 2) continue;
      ctx.strokeStyle = DIFF_COLORS[tr.difficulty] || '#38bdf8';
      ctx.globalAlpha = isFull ? 0.72 : 0.62;
      ctx.lineWidth = isFull ? 2.1 : 1.8;
      ctx.beginPath();
      tr.points.forEach((p, idx) => {
        const [sx, sy] = toScreen(p[0], p[2]);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      // 关键分支道名称标注
      if (tr.code && /^(D9|D12|D13|D15|D16|D17|D25|D26|D28|H6|H18|H10)$/.test(tr.code)) {
        const mid = tr.points[Math.floor(tr.points.length * 0.45)];
        const [mx, my] = toScreen(mid[0], mid[2]);
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = '#cbd5e1';
        ctx.font = isFull ? 'bold 11px sans-serif' : '10px sans-serif';
        ctx.fillText(tr.code, mx + 4, my - 2);
      }
    }
    ctx.globalAlpha = 1;

    // 3. 高亮 D14 青云大道主干线
    const hero = this.world.heroTrail;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = isFull ? 4.2 : 3.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    hero.points.forEach((p, idx) => {
      const [sx, sy] = toScreen(p[0], p[2]);
      if (idx === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    // 4. J0–J5 核心岔口圆点标注
    for (const j of this.world.junctions) {
      const [sx, sy] = toScreen(j.x, j.z);
      const visited = phys.visitedJunctions.has(j.id);
      ctx.fillStyle = visited ? '#22c55e' : '#0f172a';
      ctx.strokeStyle = visited ? '#bbf7d0' : '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, isFull ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = isFull ? 'bold 11px sans-serif' : 'bold 10px sans-serif';
      ctx.fillText(j.code, sx + 7, sy + 3);
    }

    // 5. 玩家实时滑行轨迹面包屑
    if (phys.breadcrumb.length > 1) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = isFull ? 2.4 : 2.0;
      ctx.beginPath();
      phys.breadcrumb.forEach((b, idx) => {
        const [sx, sy] = toScreen(b[0], b[1]);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // 6. 玩家当前位置与朝向箭头
    const [px, py] = toScreen(phys.pos.x, phys.pos.z);
    // 在官图投影下 (sx = -wx, sy = -wz)，前向向量 (sin h, cos h) 对应画布 (-sin h, -cos h)
    const angle = Math.atan2(-Math.cos(phys.heading), -Math.sin(phys.heading));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}
