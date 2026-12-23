/**
 * V0.85 全局雪道统一命名规范（「编号-道名」，如 D14-青云大道）与 7 大主力索道上站出口配置
 */

const CANONICAL_TRAIL_MAP = {
  'd14-qingyun': { code: 'D14', name: '青云大道', display: 'D14-青云大道' },
  'd15-xiaoyao': { code: 'D15', name: '逍遥大道', display: 'D15-逍遥大道' },
  'd16-beimei': { code: 'D16', name: '北美大道', display: 'D16-北美大道' },
  'd9-jiuhao': { code: 'D9', name: '九号道', display: 'D9-九号道' },
  'h6-gangliang': { code: 'H6', name: '岗梁道', display: 'H6-岗梁道' },
  'h18-nanlou': { code: 'H18', name: '南楼大道', display: 'H18-南楼大道' },
  xingguang: { code: 'E14', name: '星光大道', display: 'E14-星光大道' },
  yangguang: { code: 'C1', name: '阳光大道', display: 'C1-阳光大道' },
  'd13-shandian': { code: 'D13', name: '闪电道', display: 'D13-闪电道' },
  'd26-mvalley': { code: 'D26', name: '远端山谷道', display: 'D26-远端山谷道' },
  'zone-park': { code: 'PARK', name: '奥体地形公园', display: '⚡ 奥体地形公园' },
  'zone-powder': { code: 'POWDER', name: '大顶子山粉雪区', display: '🌲 大顶子山粉雪区' },
};

export function formatTrailInfo(tr, inPowder = false) {
  if (inPowder) {
    return { code: 'POWDER', name: '大顶子山粉雪区', display: '🌲 大顶子山粉雪区', diffKey: 'powder', diffText: '野雪粉雪区' };
  }
  if (!tr) {
    return { code: '', name: '北大湖雪道', display: '北大湖雪道', diffKey: 'intermediate', diffText: '中级蓝道' };
  }
  const canon = CANONICAL_TRAIL_MAP[tr.id];
  const diffKey = tr.isPark ? 'park' : tr.difficulty === 'easy' ? 'easy' : tr.difficulty === 'advanced' ? 'advanced' : 'intermediate';
  const diffText = tr.isPark ? '单双板公园' : diffKey === 'easy' ? '初级绿道' : diffKey === 'advanced' ? '高级黑道' : '中级蓝道';
  if (canon) {
    return { ...canon, diffKey, diffText };
  }
  const raw = (tr.name || '').trim().replace(/^([A-Z]\d+[A-Z]?)\s+/, '$1-');
  const m = raw.match(/^([A-Z]\d+[A-Z]?)[-·\s]+(.+)$/);
  if (m) {
    return { code: m[1], name: m[2], display: `${m[1]}-${m[2]}`, diffKey, diffText };
  }
  const code = (tr.code || '').trim();
  if(/^[A-Z]\d+[A-Z]?$/.test(code)&&raw.startsWith(code)){
    const name=raw.slice(code.length).replace(/^[-·\s]+/,'');
    return {code,name:name||code,display:name?code+'-'+name:code,diffKey,diffText};
  }
  if (code && code !== raw && /^[A-Z]\d+[A-Z]?$/.test(code)) {
    return { code, name: raw || '雪道', display: `${code}-${raw || '雪道'}`, diffKey, diffText };
  }
  return { code: '', name: raw || '雪道', display: raw || '雪道', diffKey, diffText };
}

export function formatTrailDisplay(tr, inPowder = false) {
  return formatTrailInfo(tr, inPowder).display;
}

export function formatBranchDisplay(rawLabel, resolvedTrail) {
  if (resolvedTrail) return formatTrailInfo(resolvedTrail, false);
  const clean = (rawLabel || '').replace(/^[⚠★⚡]\s*/, '').replace(/\s*\([^)]*\)/g, '').trim();
  const m = clean.match(/^([A-Z]\d+[A-Z]?)\s+(.+)$/);
  if (m) return { code: m[1], name: m[2], display: `${m[1]}-${m[2]}` };
  return { code: '', name: clean || '支道', display: clean || '支道' };
}

/**
 * 7 大主力索道上站出口清单（用于放置 lift-station.glb 与「🚡 索道出口出发」模式）
 * 每个站房均精确对齐对应出站发车方向，玩家直接落在 4.8m 净宽出口前推板开滑！
 */
export const MAJOR_LIFT_EXITS = [
  {
    id: 'lift-exit-G',
    liftCode: 'G索',
    title: 'G索 · 大顶子山顶门',
    elevM: 1208,
    area: '大顶子山顶门广场',
    primaryTrailId: 'd14-qingyun',
    directTrails: ['D14-青云大道', 'D9-九号道', 'D13-闪电道', '🌲 粉雪区'],
    desc: '经典大红吊厢直达顶门！出站迎面就是「一步青云」打卡碑、顶门小木屋与青云大道起点。',
    // 站房设于 D14 起点后上方 14m，出站 +Z 正对 D14 起点
    stationOffsetBackM: 12.5,
    stationOffsetSideM: -1.5,
  },
  {
    id: 'lift-exit-B',
    liftCode: 'B索',
    title: 'B索 · 南楼山顶峰',
    elevM: 1405,
    area: '吉林第一雪峰 1404.8m',
    primaryTrailId: 'h18-nanlou',
    directTrails: ['H18-南楼大道', 'H6-岗梁道'],
    desc: '全山最高峰出站口，俯瞰连绵长白余脉，出站即滑超长观光绿道或切入岗梁雾凇脊。',
    stationOffsetBackM: 12.0,
    stationOffsetSideM: 0,
  },
  {
    id: 'lift-exit-D',
    liftCode: 'D索',
    title: 'D索 · 半山观景枢纽',
    elevM: 1211,
    area: '南楼山脊中转站',
    primaryTrailId: 'h6-gangliang',
    directTrails: ['H6-岗梁道', 'C1-阳光大道'],
    desc: '出站直入视野最开阔的山脊岗梁道，一路畅滑林海雪脊直通奥体中心大厅。',
    stationOffsetBackM: 11.5,
    stationOffsetSideM: 0,
  },
  {
    id: 'lift-exit-H',
    liftCode: 'H索',
    title: 'H索 · 北美时光山顶',
    elevM: 899,
    area: 'J3 超级十字枢纽',
    primaryTrailId: 'd16-beimei',
    directTrails: ['D16-北美大道', 'D15-逍遥大道', 'D26-远端山谷道'],
    desc: '全山最关键的换乘枢纽：右回奥体大厅、直下北美时光、左探 M 索山谷。',
    stationOffsetBackM: 18,
    stationOffsetSideM: 18,
    exitAngle: .245,
    approachLengthM: 50,
  },
  {
    id: 'lift-exit-E',
    liftCode: 'E索',
    title: 'E索 · 中部新手区',
    elevM: 827,
    area: '中部宽缓雪坡',
    primaryTrailId: 'xingguang',
    directTrails: ['E14-星光大道', '⚡ 奥体地形公园'],
    desc: '坡缓道宽最适合新手练换刃与轻松巡航，下段可无缝切入奥体地形公园。',
    stationOffsetBackM: 11.5,
    stationOffsetSideM: 0,
  },
  {
    id: 'lift-exit-C',
    liftCode: 'C索',
    title: 'C索 · 1号经典线',
    elevM: 712,
    area: '阳光宽道半山站',
    primaryTrailId: 'yangguang',
    directTrails: ['C1-阳光大道', '⚡ 奥体地形公园'],
    desc: '120m 超宽阔刻滑练习场，出站就能大弯拉满、高速练走刃。',
    stationOffsetBackM: 11.5,
    stationOffsetSideM: 0,
    exitAngle: .223,
  },
  {
    id: 'lift-exit-K',
    liftCode: 'K索',
    title: 'K索 · 东侧高位站',
    elevM: 1108,
    area: 'D9 / D14 高位交汇',
    primaryTrailId: 'd9-jiuhao',
    directTrails: ['D9-九号道', 'D14-青云大道'],
    desc: '硬核玩家快速刷黑道专线：出站直面 D9-九号道 30° 陡坡或汇入青云中段。',
    stationOffsetBackM: 18,
    stationOffsetSideM: -17,
    exitAngle: -.216,
    approachLengthM: 50,
  },
];
