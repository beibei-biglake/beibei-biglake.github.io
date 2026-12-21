/* ===========================================================
   北北的大湖 · 页面逻辑
   纯原生 ES Module，无构建、无依赖
   数据全部来自 data/*.json
   =========================================================== */

const LEVEL_CLASS = {
  初级: 'beginner',
  中级: 'intermediate',
  高级: 'advanced',
  专家: 'expert',
};

const GEAR_STORE_KEY = 'beibei-big-lake:gear:v1';

const state = {
  resortId: 'all',
  trailLevel: 'all',
  trailArea: 'all',
  trailQuery: '',
  gearCatId: '',
  gearDone: loadGear(),
  tripResort: 'all',
  tripStyle: 'all',
  tripStatus: 'all',
  tripQuery: '',
};

const data = {
  resorts: [],
  levels: Object.keys(LEVEL_CLASS),
  gearCats: [],
  trips: [],
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

/* ---------- 本地存储：装备勾选 ---------- */

function loadGear() {
  try {
    const raw = localStorage.getItem(GEAR_STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveGear() {
  try {
    localStorage.setItem(GEAR_STORE_KEY, JSON.stringify([...state.gearDone]));
  } catch {
    /* 隐身模式或存储被禁用时忽略，不影响使用 */
  }
}

/* ---------- 数据加载 ---------- */

async function loadJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${url} 返回 HTTP ${res.status}`);
  return res.json();
}

async function loadData() {
  const [resortsData, gearData, tripsData] = await Promise.all([
    loadJson('data/resorts.json'),
    loadJson('data/gear-checklist.json'),
    loadJson('data/trips.json'),
  ]);

  data.resorts = Array.isArray(resortsData.resorts) ? resortsData.resorts : [];
  data.levels = Array.isArray(resortsData.levels) && resortsData.levels.length
    ? resortsData.levels
    : Object.keys(LEVEL_CLASS);
  data.gearCats = Array.isArray(gearData.categories) ? gearData.categories : [];
  data.trips = Array.isArray(tripsData.trips) ? tripsData.trips : [];

  // 数据更新后，清掉已经不存在的勾选项
  const validIds = new Set(
    data.gearCats.flatMap((cat) => (Array.isArray(cat.items) ? cat.items : []).map((item) => item.id))
  );
  state.gearDone = new Set([...state.gearDone].filter((id) => validIds.has(id)));
  state.gearCatId = data.gearCats[0]?.id || '';

  return [resortsData, gearData, tripsData];
}

function showDataError(error) {
  const makeBox = (tag) => `
    <${tag} class="data-error">
      <strong>数据加载失败了</strong>
      请确认 data/*.json 存在且格式正确；如果是直接双击打开 index.html，请改用本地服务：
      <code>node scripts/serve.mjs</code> 然后访问 http://localhost:5173 。
      <br />错误信息：${esc(error?.message || error)}
    </${tag}>`;
  [
    ['#resort-overview', 'div'],
    ['#trail-grid', 'div'],
    ['#gear-list', 'li'],
    ['#trip-grid', 'div'],
  ].forEach(([sel, tag]) => {
    const el = $(sel);
    if (el) el.innerHTML = makeBox(tag);
  });
}

/* ---------- 小工具 ---------- */

function allTrails() {
  return data.resorts.flatMap((resort) =>
    (resort.trails || []).map((trail) => ({ ...trail, resortId: resort.id, resortName: resort.name }))
  );
}

function resortById(id) {
  return data.resorts.find((r) => r.id === id);
}

function resortName(id) {
  return resortById(id)?.name || '雪场待定';
}

function fmtDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return esc(iso);
  return `${y}/${m}/${d}`;
}

function fmtRange(start, end) {
  if (!start && !end) return '待定';
  if (!end || start === end) return fmtDate(start);
  const [sy] = String(start).split('-');
  const [ey] = String(end).split('-');
  if (sy === ey) {
    const [, sm, sd] = String(start).split('-').map(Number);
    const [, em, ed] = String(end).split('-').map(Number);
    const endPart = em === sm ? `${ed}日` : `${em}/${ed}`;
    return `${sy}/${sm}/${sd} – ${endPart}`;
  }
  return `${fmtDate(start)} – ${fmtDate(end)}`;
}

function levelClass(level) {
  return LEVEL_CLASS[level] || 'advanced';
}

function statusClass(status) {
  if (status === '招募中') return 'open';
  if (status === '招满') return 'full';
  return 'closed';
}

function toast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => el.classList.remove('is-visible'), 1900);
}

async function copyText(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      toast('已复制到剪贴板');
      return true;
    }
  } catch {
    /* 降级到 execCommand */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) {
      toast('已复制到剪贴板');
      return true;
    }
  } catch {
    /* ignore */
  }
  toast('复制失败，请手动选中后复制');
  return false;
}

/* ---------- Hero 数据概览 ---------- */

function renderHeroStats() {
  const trails = allTrails();
  const openCount = trails.filter((t) => t.open).length;
  const items = [
    { label: '收录雪场', value: data.resorts.length, unit: '家' },
    { label: '雪道', value: trails.length, unit: '条' },
    { label: '正在开放', value: openCount, unit: '条' },
    { label: '约滑局', value: data.trips.length, unit: '局' },
  ];
  $('#hero-stats').innerHTML = items
    .map(
      (item) => `
      <div class="hero__stat">
        <dt>${esc(item.label)}</dt>
        <dd>${esc(item.value)}<small>${esc(item.unit)}</small></dd>
      </div>`
    )
    .join('');
}

/* ---------- 01 雪场雪道 ---------- */

function renderResortPicker() {
  const chips = [
    `<button class="chip" type="button" role="tab" data-resort="all" aria-pressed="${state.resortId === 'all'}">全部雪场</button>`,
    ...data.resorts.map(
      (r) => `<button class="chip" type="button" role="tab" data-resort="${esc(r.id)}" aria-pressed="${state.resortId === r.id}">${esc(r.name)}</button>`
    ),
  ];
  $('#resort-picker').innerHTML = chips.join('');
}

function renderOverview() {
  const list = state.resortId === 'all'
    ? data.resorts
    : data.resorts.filter((r) => r.id === state.resortId);

  $('#resort-overview').innerHTML = list.map(renderResortCard).join('');
}

function renderResortCard(resort) {
  const stats = resort.stats || {};
  const statItems = [
    { label: '最大落差', value: stats.verticalDrop, unit: 'm' },
    { label: '雪道', value: stats.trailCount, unit: '条' },
    { label: '缆车', value: stats.liftCount, unit: '条' },
    { label: '最长雪道', value: stats.longestTrail, unit: 'm' },
  ].filter((s) => s.value !== undefined && s.value !== null);

  const highlights = (resort.highlights || [])
    .map(
      (h) => `
      <div class="highlight">
        <h3>${esc(h.title)}</h3>
        <p>${esc(h.desc)}</p>
      </div>`
    )
    .join('');

  return `
    <article class="resort-card">
      <div class="resort-card__top">
        <span class="resort-card__name">${esc(resort.name)}</span>
        <span class="resort-card__region">${esc(resort.region)}</span>
      </div>
      <p class="resort-card__tagline">${esc(resort.tagline)}</p>
      <dl class="resort-card__stats">
        ${statItems
          .map(
            (s) => `
          <div class="resort-card__stat">
            <dt>${esc(s.label)}</dt>
            <dd>${esc(s.value)}<small>${esc(s.unit)}</small></dd>
          </div>`
          )
          .join('')}
      </dl>
      <div class="highlights">${highlights}</div>
      ${resort.season ? `<p class="resort-card__season">雪季：${esc(resort.season)}</p>` : ''}
    </article>`;
}

function renderLevelFilter() {
  const levels = ['all', ...data.levels];
  $('#level-filter').innerHTML = levels
    .map((level) => {
      const label = level === 'all' ? '全部' : level;
      return `<button class="chip" type="button" data-level="${esc(level)}" aria-pressed="${state.trailLevel === level}">${esc(label)}</button>`;
    })
    .join('');
}

function availableAreas() {
  const trails = state.resortId === 'all'
    ? allTrails()
    : allTrails().filter((t) => t.resortId === state.resortId);
  const seen = [];
  trails.forEach((t) => {
    if (t.area && !seen.includes(t.area)) seen.push(t.area);
  });
  return seen;
}

function renderAreaFilter() {
  const areas = availableAreas();
  if (state.trailArea !== 'all' && !areas.includes(state.trailArea)) {
    state.trailArea = 'all';
  }
  const items = ['all', ...areas];
  $('#area-filter').innerHTML = items
    .map((area) => {
      const label = area === 'all' ? '全部' : area;
      return `<button class="chip" type="button" data-area="${esc(area)}" aria-pressed="${state.trailArea === area}">${esc(label)}</button>`;
    })
    .join('');
}

function renderTrails() {
  const query = state.trailQuery.trim().toLowerCase();
  const validLevels = new Set(data.levels);
  const levelOrder = new Map(data.levels.map((lv, i) => [lv, i]));

  const filtered = allTrails()
    .filter((t) => state.resortId === 'all' || t.resortId === state.resortId)
    .filter((t) => state.trailLevel === 'all' || t.level === state.trailLevel)
    .filter((t) => state.trailArea === 'all' || t.area === state.trailArea)
    .filter((t) => {
      if (!query) return true;
      return [t.name, t.area, t.level, t.tip, t.snowType, t.resortName]
        .some((v) => String(v || '').toLowerCase().includes(query));
    })
    .sort((a, b) => {
      const ra = data.resorts.findIndex((r) => r.id === a.resortId);
      const rb = data.resorts.findIndex((r) => r.id === b.resortId);
      if (ra !== rb) return ra - rb;
      const la = levelOrder.has(a.level) ? levelOrder.get(a.level) : validLevels.size;
      const lb = levelOrder.has(b.level) ? levelOrder.get(b.level) : validLevels.size;
      if (la !== lb) return la - lb;
      return (b.lengthM || 0) - (a.lengthM || 0);
    });

  const openCount = filtered.filter((t) => t.open).length;
  const total = allTrails().filter((t) => state.resortId === 'all' || t.resortId === state.resortId).length;
  $('#trail-summary').textContent =
    filtered.length === total
      ? `共 ${total} 条雪道，其中 ${openCount} 条开放中`
      : `筛选后 ${filtered.length} / ${total} 条雪道，其中 ${openCount} 条开放中`;

  if (!filtered.length) {
    $('#trail-grid').innerHTML = `<div class="empty">没有符合条件的雪道，换个筛选试试～</div>`;
    return;
  }

  const multiResort = state.resortId === 'all';
  $('#trail-grid').innerHTML = filtered
    .map(
      (t) => `
      <article class="trail-card">
        <div class="trail-card__top">
          <div>
            ${multiResort ? `<p class="trail-card__resort">${esc(t.resortName)}</p>` : ''}
            <h3 class="trail-card__name">${esc(t.name)}</h3>
            <p class="trail-card__area">${esc(t.area)}</p>
          </div>
          <span class="badge badge--${levelClass(t.level)}">${esc(t.level)}</span>
        </div>
        <dl class="trail-card__meta">
          <div><dt>长度</dt><dd>${esc(t.lengthM ?? '—')}<small>m</small></dd></div>
          <div><dt>落差</dt><dd>${esc(t.verticalM ?? '—')}<small>m</small></dd></div>
          <div><dt>最大坡度</dt><dd>${esc(t.maxSlopeDeg ?? '—')}<small>°</small></dd></div>
        </dl>
        ${t.tip ? `<p class="trail-card__tip">${esc(t.tip)}</p>` : ''}
        <p class="trail-card__snow">
          雪况：${esc(t.snowType || '未标注')} ·
          <span class="status-dot status-dot--${t.open ? 'open' : 'closed'}">${t.open ? '开放中' : '暂未开放'}</span>
        </p>
      </article>`
    )
    .join('');
}

/* ---------- 02 装备清单 ---------- */

function currentGearCat() {
  return data.gearCats.find((c) => c.id === state.gearCatId) || data.gearCats[0] || null;
}

function renderGearTabs() {
  $('#gear-tabs').innerHTML = data.gearCats
    .map(
      (cat) => `<button class="chip" type="button" role="tab" data-cat="${esc(cat.id)}" aria-pressed="${cat.id === state.gearCatId}">${esc(cat.name)}</button>`
    )
    .join('');
}

function renderGear() {
  const cat = currentGearCat();
  if (!cat) {
    $('#gear-list').innerHTML = `<li class="empty">装备清单暂时为空</li>`;
    return;
  }

  const items = Array.isArray(cat.items) ? cat.items : [];
  if (!items.length) {
    $('#gear-list').innerHTML = `<li class="empty">这个分类还没有装备条目</li>`;
    updateGearProgress();
    return;
  }

  $('#gear-list').innerHTML = items
    .map((item) => {
      const checked = state.gearDone.has(item.id);
      return `
        <li>
          <label class="gear-item">
            <input type="checkbox" data-gear-id="${esc(item.id)}" ${checked ? 'checked' : ''} />
            <span class="gear-item__box" aria-hidden="true">✓</span>
            <span class="gear-item__body">
              <span class="gear-item__name">
                <span class="gear-item__label">${esc(item.name)}</span>
                ${item.essential ? '<span class="gear-item__essential">必带</span>' : ''}
              </span>
              ${item.note ? `<span class="gear-item__note">${esc(item.note)}</span>` : ''}
            </span>
          </label>
        </li>`;
    })
    .join('');

  updateGearProgress();
}

function updateGearProgress() {
  const cat = currentGearCat();
  const items = cat && Array.isArray(cat.items) ? cat.items : [];
  const doneCount = items.filter((item) => state.gearDone.has(item.id)).length;
  const total = items.length;
  const percent = total ? Math.round((doneCount / total) * 100) : 0;

  $('#gear-progress-label').textContent = `已打包 ${doneCount} / ${total}`;
  $('#gear-progress-percent').textContent = `${percent}%`;
  $('#gear-progress-fill').style.width = `${percent}%`;
  $('#gear-progress-bar').setAttribute('aria-valuenow', String(percent));
}

/* ---------- 03 约滑组局 ---------- */

function renderSelectOptions(selectEl, options, value) {
  selectEl.innerHTML = options
    .map((o) => `<option value="${esc(o.value)}"${o.value === value ? ' selected' : ''}>${esc(o.label)}</option>`)
    .join('');
}

function renderTripFilters() {
  const resorts = [{ value: 'all', label: '全部雪场' }, ...data.resorts.map((r) => ({ value: r.id, label: r.name }))];
  renderSelectOptions($('#trip-resort'), resorts, state.tripResort);

  const styles = [...new Set(data.trips.map((t) => t.style).filter(Boolean))];
  renderSelectOptions(
    $('#trip-style'),
    [{ value: 'all', label: '全部风格' }, ...styles.map((s) => ({ value: s, label: s }))],
    state.tripStyle
  );

  const statuses = [...new Set(data.trips.map((t) => t.status).filter(Boolean))];
  renderSelectOptions(
    $('#trip-status'),
    [{ value: 'all', label: '全部状态' }, ...statuses.map((s) => ({ value: s, label: s }))],
    state.tripStatus
  );
}

function renderTrips() {
  const query = state.tripQuery.trim().toLowerCase();
  const filtered = data.trips
    .filter((t) => state.tripResort === 'all' || t.resortId === state.tripResort)
    .filter((t) => state.tripStyle === 'all' || t.style === state.tripStyle)
    .filter((t) => state.tripStatus === 'all' || t.status === state.tripStatus)
    .filter((t) => {
      if (!query) return true;
      return [t.title, t.owner, t.note, t.transport, resortName(t.resortId)]
        .some((v) => String(v || '').toLowerCase().includes(query));
    })
    .sort((a, b) => {
      const order = { 招募中: 0, 招满: 1 };
      const oa = order[a.status] ?? 2;
      const ob = order[b.status] ?? 2;
      if (oa !== ob) return oa - ob;
      return String(a.startDate || '').localeCompare(String(b.startDate || ''));
    });

  $('#trip-summary').textContent = filtered.length === data.trips.length
    ? `共 ${data.trips.length} 局约滑`
    : `筛选后 ${filtered.length} / ${data.trips.length} 局约滑`;

  if (!filtered.length) {
    $('#trip-grid').innerHTML = `<div class="empty">暂时没有符合条件的约滑，不如自己在下面发起一局～</div>`;
    return;
  }

  $('#trip-grid').innerHTML = filtered.map(renderTripCard).join('');
}

function renderTripCard(trip) {
  const slots = Math.max(0, Number(trip.slots) || 0);
  const joined = Math.min(slots, Math.max(0, Number(trip.joined) || 0));
  const remain = Math.max(0, slots - joined);
  const dots = slots <= 12
    ? `<span class="slots-dots" aria-hidden="true">${Array.from({ length: slots }, (_, i) => `<i class="${i < joined ? 'is-filled' : ''}"></i>`).join('')}</span>`
    : '';

  const meta = [
    ['时间', fmtRange(trip.startDate, trip.endDate)],
    ['雪场', resortName(trip.resortId)],
    ['风格', [trip.style, trip.level].filter(Boolean).join(' · ') || '不限'],
    ['交通', trip.transport || '待定'],
    ['费用', trip.price || '待定'],
  ];

  return `
    <article class="trip-card">
      <div class="trip-card__head">
        <h3 class="trip-card__title">${esc(trip.title)}</h3>
        <span class="trip-status trip-status--${statusClass(trip.status)}">${esc(trip.status || '待定')}</span>
      </div>
      <dl class="trip-card__meta">
        ${meta.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl>
      <div class="trip-card__slots">
        ${dots}
        <span>已报名 ${joined} / ${slots}${remain > 0 ? ` · 还剩 ${remain} 个位置` : ' · 已满员'}</span>
      </div>
      ${trip.note ? `<p class="trip-card__note">${esc(trip.note)}</p>` : ''}
      <div class="trip-card__foot">
        <span class="trip-card__owner">发起人 <strong>${esc(trip.owner)}</strong></span>
        <div class="trip-card__actions">
          <button class="btn btn--ghost btn--sm" type="button" data-copy-contact="${esc(trip.contact)}">复制联系方式</button>
          <button class="btn btn--ghost btn--sm" type="button" data-copy-trip="${esc(trip.id)}">复制文案</button>
        </div>
      </div>
    </article>`;
}

function buildTripText(trip) {
  const lines = [
    `【约滑】${trip.title}`,
    `时间：${trip.startDate}${trip.endDate && trip.endDate !== trip.startDate ? ` ~ ${trip.endDate}` : ''}`,
    `雪场：${resortName(trip.resortId)}`,
    `风格：${[trip.style, trip.level].filter(Boolean).join(' · ') || '不限'}`,
    `名额：${trip.joined}/${trip.slots}${Number(trip.joined) >= Number(trip.slots) ? '（已满）' : ''}`,
    trip.transport ? `交通：${trip.transport}` : null,
    trip.price ? `费用：${trip.price}` : null,
    `联系：${trip.owner}（${trip.contact}）`,
    trip.note ? `说明：${trip.note}` : null,
  ];
  return lines.filter(Boolean).join('\n');
}

function populatePlannerResorts() {
  const select = $('#trip-form select[name="resortId"]');
  if (!select) return;
  select.innerHTML = data.resorts
    .map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`)
    .join('');
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
  // 雪场切换
  $('#resort-picker').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-resort]');
    if (!btn) return;
    state.resortId = btn.dataset.resort;
    state.trailArea = 'all';
    renderResortPicker();
    renderOverview();
    renderAreaFilter();
    renderTrails();
  });

  // 难度筛选
  $('#level-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-level]');
    if (!btn) return;
    state.trailLevel = btn.dataset.level;
    renderLevelFilter();
    renderTrails();
  });

  // 区域筛选
  $('#area-filter').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-area]');
    if (!btn) return;
    state.trailArea = btn.dataset.area;
    renderAreaFilter();
    renderTrails();
  });

  // 雪道搜索
  $('#trail-search').addEventListener('input', (e) => {
    state.trailQuery = e.target.value;
    renderTrails();
  });

  // 装备分类
  $('#gear-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    state.gearCatId = btn.dataset.cat;
    renderGearTabs();
    renderGear();
  });

  // 装备勾选
  $('#gear-list').addEventListener('change', (e) => {
    const box = e.target.closest('input[data-gear-id]');
    if (!box) return;
    const id = box.dataset.gearId;
    if (box.checked) state.gearDone.add(id);
    else state.gearDone.delete(id);
    saveGear();
    updateGearProgress();
  });

  // 清空本类
  $('#gear-reset').addEventListener('click', () => {
    const cat = currentGearCat();
    if (!cat) return;
    (cat.items || []).forEach((item) => state.gearDone.delete(item.id));
    saveGear();
    renderGear();
    toast('已清空本类勾选');
  });

  // 约滑筛选
  $('#trip-search').addEventListener('input', (e) => {
    state.tripQuery = e.target.value;
    renderTrips();
  });
  $('#trip-resort').addEventListener('change', (e) => {
    state.tripResort = e.target.value;
    renderTrips();
  });
  $('#trip-style').addEventListener('change', (e) => {
    state.tripStyle = e.target.value;
    renderTrips();
  });
  $('#trip-status').addEventListener('change', (e) => {
    state.tripStatus = e.target.value;
    renderTrips();
  });

  // 约滑卡片按钮
  $('#trip-grid').addEventListener('click', (e) => {
    const contactBtn = e.target.closest('[data-copy-contact]');
    if (contactBtn) {
      copyText(contactBtn.dataset.copyContact);
      return;
    }
    const tripBtn = e.target.closest('[data-copy-trip]');
    if (tripBtn) {
      const trip = data.trips.find((t) => t.id === tripBtn.dataset.copyTrip);
      if (trip) copyText(buildTripText(trip));
    }
  });

  // 发起约滑表单
  const form = $('#trip-form');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    generateTrip(form);
  });
  form.addEventListener('reset', () => {
    $('#trip-output').hidden = true;
  });

  // 输出区复制按钮
  $('#trip-output').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-copy]');
    if (!btn) return;
    const target = $(btn.dataset.copy);
    if (target) copyText(target.textContent);
  });

  // 导航高亮
  const navLinks = $$('.topbar__links a');
  const sections = ['resorts', 'gear', 'trips'].map((id) => document.getElementById(id)).filter(Boolean);
  if ('IntersectionObserver' in window && sections.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((link) => {
            link.classList.toggle('is-active', link.dataset.nav === entry.target.id);
          });
        });
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 }
    );
    sections.forEach((sec) => observer.observe(sec));
  }
}

/* ---------- 生成约滑文案与 JSON ---------- */

function generateTrip(form) {
  const fd = new FormData(form);
  const get = (key) => String(fd.get(key) ?? '').trim();

  const title = get('title');
  const owner = get('owner');
  const contact = get('contact');
  const startDate = get('startDate');
  const endDate = get('endDate') || startDate;
  const resortId = get('resortId');
  const style = get('style') || '不限';
  const level = get('level') || '不限';
  const slots = Number(get('slots'));
  const joined = Number(get('joined') || 0);
  const transport = get('transport');
  const price = get('price');
  const note = get('note');

  if (!title || !owner || !contact || !startDate) {
    toast('请先把标题、发起人、联系方式和开始日期填好');
    return;
  }
  if (!Number.isInteger(slots) || slots < 1) {
    toast('总名额至少为 1 人');
    return;
  }
  if (!Number.isInteger(joined) || joined < 0) {
    toast('已报名人数不能为负数');
    return;
  }
  if (joined > slots) {
    toast('已报名人数不能超过总名额');
    return;
  }
  if (endDate < startDate) {
    toast('结束日期不能早于开始日期');
    return;
  }

  const rand = Math.random().toString(36).slice(2, 6);
  const trip = {
    id: `trip-${startDate.replace(/-/g, '')}-${resortId}-${rand}`,
    title,
    owner,
    contact,
    startDate,
    endDate,
    resortId,
    style,
    level,
    slots,
    joined,
    status: joined >= slots ? '招满' : '招募中',
    transport,
    price,
    note,
  };

  $('#out-text').textContent = buildTripText(trip);
  $('#out-json').textContent = JSON.stringify(trip, null, 2);
  const output = $('#trip-output');
  output.hidden = false;
  output.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  toast('已生成，复制后提 PR 写进 data/trips.json');
}

/* ---------- 初始化 ---------- */

function setUpdatedAt(dates) {
  const latest = dates.filter(Boolean).sort().pop();
  const el = $('#data-updated');
  if (el && latest) el.textContent = `数据更新于 ${latest}`;
}

function renderAll() {
  renderHeroStats();
  renderResortPicker();
  renderOverview();
  renderLevelFilter();
  renderAreaFilter();
  renderTrails();
  renderGearTabs();
  renderGear();
  renderTripFilters();
  renderTrips();
  populatePlannerResorts();
}

(async function init() {
  try {
    const dates = await loadData();
    bindEvents();
    renderAll();
    setUpdatedAt(dates.map((d) => d.updatedAt));
  } catch (error) {
    console.error('[beibei-big-lake] 数据加载失败', error);
    showDataError(error);
  }
})();
