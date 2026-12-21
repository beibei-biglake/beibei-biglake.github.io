# 共建指南（CONTRIBUTING）

北北的大湖欢迎所有人一起添砖加瓦：不懂代码也能改雪道、加约滑局。核心原则只有一条——**内容都在 `data/*.json`，代码只负责显示**。

仓库是公开的：`data/` 里的内容所有人都能看到，写联系方式时请只写愿意公开的（例如雪场群昵称、约定的约滑暗号），不要写真实手机号、住址等隐私信息。

## 一、选一条适合你的路

### A. 非程序伙伴：直接在 GitHub 网页改 JSON（推荐）

不需要装任何软件，只需要浏览器和你的 GitHub 账号。

1. 打开仓库，进入 `data/` 目录，点开要改的文件（例如 `data/trips.json`）。
2. 点右上角 **编辑按钮（铅笔图标 / Edit this file）**。
3. 按下面的格式说明修改内容（常见改动：改文字、复制一段加新条目、删除条目）。
4. 页面底部填写提交说明（如「新增 1/10 北大湖教学局」），在 **Commit changes** 弹窗里选择 **Create a new branch for this commit and start a pull request**（不要直接提交到 `main`），点 **Propose changes**。
5. 按页面提示创建 PR（Pull Request），模板会自动带出，填两句话即可提交。
6. 等 GitHub Actions 的「校验数据」检查变绿、负责 review 的伙伴合并后，页面会自动更新。

> 改错了别慌：在 PR 页面继续编辑该分支的文件，或关闭 PR 重新来一次，不会影响线上 `main`。

### B. 程序伙伴：本地分支 + PR

```bash
git checkout main
git pull
git checkout -b feat/你的改动名

# 改完 data/*.json 或页面代码后，本地先自测：
node scripts/validate-data.mjs
node scripts/serve.mjs              # 打开 http://localhost:5173 看效果

git add .
git commit -m "feat: 一句话说明改动"
git push -u origin feat/你的改动名
```

然后在 GitHub 上创建 PR（模板会自动带出），检查通过、review 通过后合并。

## 二、数据文件格式速查

通用规则：严格 JSON——**双引号**、**字段之间用英文逗号**、**最后一项后面不能有逗号**、**不能写注释**。不确定时复制同文件里已有的条目改一改最稳妥。改完务必跑一次校验（或等 Actions 告诉你哪里错）。

> 下面各段示例里的 `//` 注释仅用于解释字段，**实际 JSON 文件里不能写注释**。

### `data/resorts.json` —— 雪场与雪道

```json
{
  "id": "beidahu",                 // 雪场唯一标识，小写字母+短横线
  "name": "北大湖滑雪度假区",       // 显示名称
  "region": "吉林 · 吉林市",
  "tagline": "一句话介绍",
  "season": "11 月中旬 – 次年 4 月上旬",
  "stats": { "verticalDrop": 704, "trailCount": 64 },
  "highlights": [ { "title": "亮点标题", "desc": "亮点说明" } ],
  "trails": [
    {
      "id": "bdh-sunshine",        // 所有雪道 id 全局唯一
      "name": "阳光大道",
      "area": "N1 区",
      "level": "初级",             // 只能是 初级 / 中级 / 高级 / 专家
      "lengthM": 1200,             // 长度（米），大于 0 的数字
      "verticalM": 180,            // 落差（米），大于 0 的数字
      "maxSlopeDeg": 12,           // 最大坡度（度），大于 0 的数字
      "snowType": "机压雪",
      "open": true,                // true 开放中 / false 暂未开放
      "tip": "一句滑行提示"
    }
  ]
}
```

- `levels` 字段决定页面筛选项和允许的难度值，不要随便改。
- 新增雪道时复制一条现有雪道，改掉 `id`（保证唯一）、`name` 等内容即可。
- 新增雪场：`resorts` 数组里复制整块雪场对象，改 `id`，并确保至少有一条雪道。

### `data/gear-checklist.json` —— 装备清单

```json
{
  "updatedAt": "2026-12-20",
  "note": "文件说明",
  "categories": [
    {
      "id": "snowboard",           // 分类唯一标识
      "name": "单板",
      "items": [
        {
          "id": "sb-board",         // 装备 id，所有分类内全局唯一
          "name": "单板 + 固定器",
          "essential": true,        // true 会显示「必带」标记
          "note": "一句提示，可省略"
        }
      ]
    }
  ]
}
```

### `data/trips.json` —— 约滑组局

```json
{
  "updatedAt": "2026-12-20",
  "note": "文件说明",
  "trips": [
    {
      "id": "trip-20261227-bdh",   // 唯一标识，建议 trip-日期-雪场
      "title": "12/27 周末北大湖两天一夜，新手友好",
      "owner": "北北",              // 发起人称呼
      "contact": "雪场群昵称 北北",  // 联系方式（会公开展示，请确认可公开）
      "startDate": "2026-12-27",   // YYYY-MM-DD，合法日期
      "endDate": "2026-12-28",     // 不早于 startDate；当天往返就写同一天
      "resortId": "beidahu",       // 必须是 resorts.json 里已有的雪场 id
      "style": "单板",              // 单板 / 双板 / 不限
      "level": "初级",              // 初级 / 中级 / 高级 / 专家 / 不限
      "slots": 4,                  // 总名额，≥1 的整数
      "joined": 2,                 // 已报名人数，0 ~ slots 的整数
      "status": "招募中",           // 招募中 / 招满 / 已结束
      "transport": "自驾拼车",
      "price": "车费 AA，约 120 元/人",
      "note": "集合时间、水平要求等补充说明"
    }
  ]
}
```

**最省事的发起方式**：打开页面拉到「约滑组局 → 发起约滑」，填完表单点「生成约滑文案与 JSON」，复制生成的 JSON 对象，粘贴到 `data/trips.json` 的 `trips` 数组里（注意数组里各项之间用逗号分隔），再按「非程序伙伴」流程提 PR。

## 三、PR 规范

- 分支命名建议：`data/简短说明`（只改数据）、`feat/简短说明`（新功能）、`fix/简短说明`（修问题）、`docs/简短说明`（文档）。
- 提交说明/标题建议：`data: 新增 1/10 北大湖教学局`、`feat: 约滑卡片增加技能要求标签`。
- 创建 PR 时模板会自动加载，请填清「改了什么 / 改了哪些数据 / 自检清单」；改页面的附本地预览截图。
- Actions 的「校验数据」检查（`validate-data`）必须通过才能合并；合并前至少 1 人 review。
- 一次 PR 只做一件事，别把数据改动和页面重构混在一起。

## 四、提交前自查

- [ ] 只在 `data/*.json` 里改了内容（或：页面/脚本改动已本地预览确认）
- [ ] 跑过 `node scripts/validate-data.mjs` 且全部通过
- [ ] 新增的 `id` 没有和已有条目重复
- [ ] 日期格式为 `YYYY-MM-DD`，`endDate` 不早于 `startDate`，`joined ≤ slots`
- [ ] `resortId` 在 `data/resorts.json` 里找得到
- [ ] 没有写入真实手机号、微信号、住址等隐私信息，也没有密码或 Token
- [ ] 没有顺手修改 `docs/PRD_v0.1.md` 等无关文件

## 五、环境小贴士

- 本仓库**没有 npm 依赖**，不需要 `npm install`；不要提交 `node_modules/`、`public/`、`.env`。
- 需要本地预览但没有 Node？找程序伙伴帮忙，或直接在 PR 里请 review 的伙伴帮忙看一眼。
- 改了页面/脚本/样式的伙伴，请确保本地 `node scripts/build-pages.mjs` 能正常生成 `public/`，并确认 Actions 的「校验数据」与部署检查通过。
