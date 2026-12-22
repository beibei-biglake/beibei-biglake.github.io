/**
 * 全山打卡护照（localStorage 持久化）
 */

const STORAGE_KEY = 'beidahu_passport_v09';

export const PASSPORT_STAMPS = [
  { id: 'summit-1200', icon: '🦊', title: '大顶子山 1200M 顶门', desc: '抵达 G 索 1208M 出站广场与网红白狐打卡点', kind: 'landmark' },
  { id: 'qingyun-stone', icon: '🪨', title: '「一步青云」石碑', desc: '在青云大道起点石碑前完成登顶留念', kind: 'landmark' },
  { id: 'nanlou-1404', icon: '🏔', title: '南楼山 1404.8M 第一峰', desc: '登顶吉林第一雪峰，打卡木栈道与主峰石碑', kind: 'landmark' },
  { id: 'olympic-lodge', icon: '🏛', title: '奥体雪具大厅', desc: '顺利滑回山脚 Base-1 奥体中心综合广场', kind: 'landmark' },
  { id: 'night-xingguang', icon: '🌙', title: '星光夜场滑行', desc: '切换「星光夜场」在高杆灯光与星空下滑行', kind: 'atmosphere' },
  { id: 'run-d14', icon: '🔵', title: 'D14-青云大道', desc: '畅滑北大湖头号主干道超过 350m', kind: 'trail', trailId: 'd14-qingyun' },
  { id: 'run-d9', icon: '⚫', title: 'D9-九号道', desc: '挑战高级黑道陡坡超过 250m', kind: 'trail', trailId: 'd9-jiuhao' },
  { id: 'run-h6', icon: '🌲', title: 'H6-岗梁雾凇脊', desc: '滑行南楼雾凇云海山脊线超过 300m', kind: 'trail', trailId: 'h6-gangliang' },
  { id: 'run-h18', icon: '🟢', title: 'H18-南楼大道', desc: '从最高峰盘山畅滑超长观光绿道超过 300m', kind: 'trail', trailId: 'h18-nanlou' },
  { id: 'powder-zone', icon: '❄️', title: '大顶子山树林粉雪', desc: '钻入 G 索顶门旁的深粉雪林带探秘', kind: 'powder' },
];

export class PassportSystem {
  constructor(world, onUnlock = () => {}) {
    this.world = world;
    this.onUnlock = onUnlock;
    this.unlocked = this._load();
    this.trailProgress = new Map();
    this.checkAcc = 0;

    // 预解析 4 大地标坐标
    const lmMap = Object.fromEntries((world.manifest?.landmarks || []).map((l) => [l.id, l]));
    const sp = world.summitPlaza;
    this.landmarkSpots = [];
    if (sp) {
      this.landmarkSpots.push({ id: 'summit-1200', x: sp.x, z: sp.z, r: 42 });
      this.landmarkSpots.push({ id: 'qingyun-stone', x: sp.x + (sp.rx || 0) * 8, z: sp.z + (sp.rz || 0) * 8, r: 34 });
    }
    if (lmMap['nanlou-deck']) {
      this.landmarkSpots.push({ id: 'nanlou-1404', x: lmMap['nanlou-deck'].x, z: lmMap['nanlou-deck'].z, r: 52 });
    }
    if (lmMap['olympic-lodge']) {
      this.landmarkSpots.push({ id: 'olympic-lodge', x: lmMap['olympic-lodge'].x, z: lmMap['olympic-lodge'].z, r: 70 });
    }
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.unlocked));
    } catch {}
  }

  unlock(id) {
    if (this.unlocked[id]) return false;
    const def = PASSPORT_STAMPS.find((s) => s.id === id);
    if (!def) return false;
    this.unlocked[id] = Date.now();
    this._save();
    this.onUnlock(def);
    return true;
  }

  getSummary() {
    const count = PASSPORT_STAMPS.filter((s) => Boolean(this.unlocked[s.id])).length;
    return {
      count,
      total: PASSPORT_STAMPS.length,
      stamps: PASSPORT_STAMPS.map((s) => ({
        ...s,
        unlocked: Boolean(this.unlocked[s.id]),
        unlockedAt: this.unlocked[s.id] || null,
      })),
    };
  }

  update(dt, phys, atmosphereId) {
    this.checkAcc += dt;
    if (this.checkAcc < 0.35) return;
    const stepDt = this.checkAcc;
    this.checkAcc = 0;

    // 1. 地标近距自动打卡
    for (const spot of this.landmarkSpots) {
      if (this.unlocked[spot.id]) continue;
      if (Math.hypot(phys.pos.x - spot.x, phys.pos.z - spot.z) <= spot.r) {
        this.unlock(spot.id);
      }
    }

    // 2. 夜场滑行打卡
    if (atmosphereId === 'night' && phys.speed > 4.5) {
      this.unlock('night-xingguang');
    }

    // 3. 树林粉雪区打卡
    if (phys.inPowderZone) {
      this.unlock('powder-zone');
    }

    // 4. 核心主力雪道累计滑行打卡
    const tid = phys.currentTrail?.id;
    if (tid && phys.speed > 2.5) {
      const prev = this.trailProgress.get(tid) || 0;
      const next = prev + phys.speed * stepDt;
      this.trailProgress.set(tid, next);
      if (tid === 'd14-qingyun' && next >= 320) this.unlock('run-d14');
      if (tid === 'd9-jiuhao' && next >= 220) this.unlock('run-d9');
      if (tid === 'h6-gangliang' && next >= 260) this.unlock('run-h6');
      if (tid === 'h18-nanlou' && next >= 260) this.unlock('run-h18');
    }
  }
}
