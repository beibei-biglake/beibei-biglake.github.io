/**
 * V0.2 北大湖全山与局部实时拓扑小地图 + 冲线路线复盘图（Canvas 2D）
 * 严格对标官方雪道图视角（山顶在上 +Z、南楼山在左 +X、大顶子山与 M 索在右 -X）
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

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const tr of world.trails) {
      for (const p of tr.points) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[2] < minZ) minZ = p[2];
        if (p[2] > maxZ) maxZ = p[2];
      }
    }
    this.bounds = { minX: minX - 240, maxX: maxX + 240, minZ: minZ - 260, maxZ: maxZ + 260 };
  }

  drawMini(phys, ghost = null) {
    const ctx = this.miniCtx;
    const w = this.miniCanvas.width, h = this.miniCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#071426';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 32; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    const scale = w / 1600;
    const cx = phys.pos.x;
    const cz = phys.pos.z - 150;
    const toScreen = (wx, wz) => [w * 0.5 - (wx - cx) * scale, h * 0.42 - (wz - cz) * scale];

    this._drawNetwork(ctx, toScreen, false, phys, ghost);

    ctx.fillStyle = 'rgba(203, 213, 225, 0.65)';
    ctx.font = '10px "Microsoft YaHei", sans-serif';
    ctx.fillText('▲ 山顶 (南)', 8, 14);
    ctx.fillText('▼ 山脚广场', 8, h - 7);
  }

  drawFull(phys, ghost = null) {
    const ctx = this.fullCtx;
    const w = this.fullCanvas.width, h = this.fullCanvas.height;
    this._drawFullTo(ctx, w, h, phys, ghost, true);
  }

  drawFinishReplay(canvas, phys) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    this._drawFullTo(ctx, w, h, phys, null, false);
  }

  _drawFullTo(ctx, w, h, phys, ghost, showLabels) {
    ctx.clearRect(0, 0, w, h);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0d223f');
    grad.addColorStop(1, '#061120');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const b = this.bounds;
    const pad = showLabels ? 48 : 22;
    const scale = Math.min((w - pad * 2) / (b.maxX - b.minX), (h - pad * 2) / (b.maxZ - b.minZ));
    const midX = (b.minX + b.maxX) * 0.5;
    const midZ = (b.minZ + b.maxZ) * 0.5;
    const toScreen = (wx, wz) => [w * 0.5 - (wx - midX) * scale, h * 0.5 - (wz - midZ) * scale];

    this._drawNetwork(ctx, toScreen, showLabels, phys, ghost);

    if (showLabels) {
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      for (const pk of this.world.manifest.peaks) {
        const [sx, sy] = toScreen(pk.x, pk.z);
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 8); ctx.lineTo(sx - 6, sy + 4); ctx.lineTo(sx + 6, sy + 4);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.fillText(pk.name, sx + 9, sy + 4);
      }
      for (const base of this.world.manifest.baseAreas) {
        const [sx, sy] = toScreen(base.x, base.z);
        ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
        ctx.fillText(base.name, sx - 36, sy + 22);
      }
    }
  }

  _drawNetwork(ctx, toScreen, isFull, phys, ghost) {
    const activeId = phys.activeTrail?.id || this.world.heroTrail.id;

    // 1. 索道虚线
    ctx.save();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.62)';
    ctx.lineWidth = isFull ? 1.8 : 1.2;
    ctx.setLineDash([4, 4]);
    for (const lift of this.world.lifts) {
      if (lift.points.length < 2) continue;
      ctx.beginPath();
      lift.points.forEach((p, idx) => {
        const [sx, sy] = toScreen(p[0], p[2]);
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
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

    // 2. 全山普通雪道与其余 5 条核心招牌道
    for (const tr of this.world.trails) {
      if (tr.id === activeId || tr.points.length < 2) continue;
      ctx.strokeStyle = DIFF_COLORS[tr.difficulty] || '#38bdf8';
      ctx.globalAlpha = tr.isFeatured ? 0.92 : isFull ? 0.55 : 0.52;
      ctx.lineWidth = tr.isFeatured ? (isFull ? 3.0 : 2.5) : (isFull ? 1.6 : 1.4);
      ctx.beginPath();
      tr.points.forEach((p, idx) => {
        const [sx, sy] = toScreen(p[0], p[2]);
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();

      if (tr.code && (tr.isFeatured || /^(D12|D13|D17|D25|D26|D28|H18|H10)$/.test(tr.code))) {
        const mid = tr.points[Math.floor(tr.points.length * 0.45)];
        const [mx, my] = toScreen(mid[0], mid[2]);
        ctx.globalAlpha = 0.94;
        ctx.fillStyle = tr.isFeatured ? '#f8fafc' : '#94a3b8';
        ctx.font = tr.isFeatured ? 'bold 11px "Microsoft YaHei", sans-serif' : '10px sans-serif';
        ctx.fillText(tr.code, mx + 4, my - 2);
      }
    }
    ctx.globalAlpha = 1;

    // 3. 当前主滑雪道高亮金线
    const active = phys.activeTrail || this.world.heroTrail;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = isFull ? 4.2 : 3.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    active.points.forEach((p, idx) => {
      const [sx, sy] = toScreen(p[0], p[2]);
      if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
    });
    ctx.stroke();

    // 4. 关键岔口节点
    for (const j of this.world.junctions) {
      const [sx, sy] = toScreen(j.x, j.z);
      const visited = phys.visitedJunctions.has(j.id);
      ctx.fillStyle = visited ? '#22c55e' : '#0f172a';
      ctx.strokeStyle = visited ? '#bbf7d0' : '#fbbf24';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(sx, sy, isFull ? 5.8 : 4.5, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(j.code, sx + 6, sy + 3);
    }

    // 5. 玩家实际滑行轨迹
    if (phys.breadcrumb.length > 1) {
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = isFull ? 2.8 : 2.2;
      ctx.beginPath();
      phys.breadcrumb.forEach((b, idx) => {
        const [sx, sy] = toScreen(b[0], b[1]);
        if (idx === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      });
      ctx.stroke();
    }

    // 6. 幽灵车青色光点
    if (ghost && ghost.ghostVisible) {
      const [gx, gy] = toScreen(ghost.ghostPos.x, ghost.ghostPos.z);
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#ecfeff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(gx, gy, 4.8, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }

    // 7. 玩家实时朝向箭头
    const [px, py] = toScreen(phys.pos.x, phys.pos.z);
    const angle = Math.atan2(-Math.cos(phys.heading), -Math.sin(phys.heading));
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.fillStyle = '#f43f5e';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(9, 0); ctx.lineTo(-6, -5.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5.5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}
