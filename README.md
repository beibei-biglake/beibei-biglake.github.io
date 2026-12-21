# 北北的大湖

「北北的大湖」滑雪互动 Web App —— 北大湖雪季的雪道查询、装备打包与约滑组局小站。

纯静态、零依赖、零构建：所有内容都在 `data/*.json` 里，改数据即改页面；代码只负责渲染和交互。托管在 GitHub，通过 GitHub Pages 自动部署，也方便不懂前端的伙伴直接在 GitHub 网页上提 PR 贡献内容。

> 在线地址：部署 Pages 后填在这里（形如 `https://<你的GitHub用户名>.github.io/beibei-big-lake/`）

## 功能一览

- **雪场与雪道**：选雪场、按难度/区域/关键词筛选雪道，查看长度、落差、最大坡度、雪况与开放状态。
- **装备打包清单**：单板 / 双板 / 通用分类，必带标记，勾选进度自动保存在浏览器本地。
- **约滑组局**：按雪场/风格/状态/关键词筛选约滑卡片，一键复制联系方式或约滑文案；「发起约滑」表单可直接生成约滑文案与 JSON 片段，复制后提 PR 写进 `data/trips.json`。

> 当前 `data/` 内为**示例数据**（雪道名称、长度、约滑局均为演示用），请以雪场官方公告为准，可随时在网页上修改。仓库公开可见，`data/` 里的内容所有人都能看到，请不要写入真实手机号、微信号等隐私信息。

## 技术选型

| 项 | 选择 | 原因 |
| --- | --- | --- |
| 架构 | 纯静态 HTML + CSS + 原生 ES Module | 无框架、无构建、无 npm 依赖，拉下来就能跑，Pages 直接托管 |
| 数据 | `data/*.json`，页面运行时 `fetch` 读取 | 内容与界面彻底解耦，非程序伙伴用 GitHub 网页编辑即可贡献 |
| 校验 | `scripts/validate-data.mjs`（纯 Node） | 本地 / Actions 同款校验，改错 JSON 当场提示 |
| 部署 | GitHub Actions + GitHub Pages（`.github/workflows/pages.yml`） | 提 PR 自动校验，合并到 `main` 自动打包部署，零服务器运维 |
| 本地运行 | `scripts/serve.mjs`（Node 内置 http） | 不用装任何依赖，`node scripts/serve.mjs` 即可 |

**环境要求**：本地预览/校验需要 Node.js ≥ 18（`node -v` 可查看）；只看页面内容不需要环境。

## 目录结构

```text
beibei-big-lake/
├─ index.html                          # 页面骨架（雪场雪道 / 装备清单 / 约滑组局）
├─ assets/
│  ├─ styles.css                       # 全部样式
│  └─ app.js                           # 页面逻辑：读数据、渲染、交互、本地保存
├─ data/
│  ├─ resorts.json                     # 雪场、亮点、雪道
│  ├─ gear-checklist.json              # 单板 / 双板 / 通用装备清单
│  └─ trips.json                       # 约滑组局
├─ scripts/
│  ├─ validate-data.mjs                # 数据格式校验（本地 & Actions 共用）
│  ├─ serve.mjs                        # 本地静态服务
│  └─ build-pages.mjs                  # 生成 public/ 给 GitHub Pages
├─ .github/
│  ├─ workflows/pages.yml              # Actions：PR 校验数据；推送 main 自动部署 Pages
│  └─ pull_request_template.md         # PR 模板（提 PR 时自动带出）
├─ CONTRIBUTING.md                     # 伙伴共建指南（必读）
├─ README.md
└─ package.json                        # 仅放脚本入口，无任何依赖
```

## 本地预览与校验

在项目目录（`beibei-big-lake/`）下执行：

```bash
# 1. 数据校验（改完 data/*.json 先跑这个）
node scripts/validate-data.mjs

# 2. 启动本地预览（默认 http://localhost:5173）
node scripts/serve.mjs
#    端口冲突可指定：node scripts/serve.mjs 5174

# 3. 模拟 Pages 构建产物（生成 public/，已被 .gitignore 忽略）
node scripts/build-pages.mjs
```

> 装了 npm 也可以写成 `npm run validate` / `npm run dev` / `npm run build`，效果一样，不需要 `npm install`。
> **不要直接双击 `index.html`**：浏览器在 `file://` 下会拦截 `fetch`，页面读不到 `data/*.json`，请用上面的本地服务访问。

## 三步改数据

1. 打开对应文件：雪道改 `data/resorts.json`、装备改 `data/gear-checklist.json`、约滑改 `data/trips.json`。
2. 保存后刷新页面或跑一次 `node scripts/validate-data.mjs`，确认不报错。
3. 在 GitHub 上提 PR（流程见 [CONTRIBUTING.md](CONTRIBUTING.md)），校验通过后合并即生效。

字段说明与示例见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 推送到 GitHub 并开启 Pages

项目已执行过 `git init -b main`，但**尚未 commit**（等产品文档齐备后统一提交）。准备好后按下面操作：

### 第 1 步：建仓库并推送

1. 在 GitHub 上新建一个空仓库（建议仓库名 `beibei-big-lake`，不要勾选 Add a README / .gitignore，默认分支 `main`）。
2. 进入项目目录，关联远程仓库并推送：

```bash
cd beibei-big-lake
git remote add origin https://github.com/<你的GitHub用户名>/beibei-big-lake.git
git add .
git commit -m "chore: 初始化北北的大湖首版框架与数据"
git push -u origin main
```

### 第 2 步：开启 GitHub Pages（一次性设置）

1. 打开仓库的 **Settings → Pages**。
2. **Build and deployment → Source** 选择 **GitHub Actions**。
3. 打开仓库的 **Actions** 页面，确认「校验数据并部署 Pages」工作流运行成功（`validate-data` 通过后 `deploy-pages` 才会执行）。
4. 回到 **Settings → Pages**（或刚才那次部署的页面），拿到访问地址，形如 `https://<你的GitHub用户名>.github.io/beibei-big-lake/`。

> 说明：免费 GitHub 账号的 Pages 只对 **Public（公开）仓库**开放；如果仓库设为 Private，需要相应套餐才能开 Pages。

### 第 3 步：把地址填回来

把 Pages 地址填到本 README 顶部「在线地址」一行，提一个 PR 即可。

**说明与排查**

- `.github/workflows/pages.yml` 用 `ubuntu-latest` + `setup-node`（Node 20）跑校验和构建，没有任何第三方依赖。如果所在网络访问 GitHub Actions 较慢，属于网络环境问题，不是脚本问题。
- 工作流触发时机：**提 PR 或推送分支** → 跑 `validate-data` 数据校验；**推送到 `main`** → 校验通过后打包并部署 Pages。PR 上的校验没通过前建议不要合并。
- GitHub Pages 默认部署在项目子路径下，页面内全部使用相对路径（`assets/...`、`data/...`），无需额外配置子路径。
- 提交前自查：仓库公开后任何人都能看到内容，不要提交账号密码、Token、真实手机号等敏感信息；`public/`、`node_modules/`、`.env` 已在 `.gitignore` 中忽略。

## 协作约定

- 每位伙伴用**自己的分支**提 PR，不直接改 `main`；合并由管理员或负责 review 的伙伴操作（有权限的话建议给 `main` 加分支保护，要求 PR + 校验通过才能合并）。
- 只改数据：走 [CONTRIBUTING.md](CONTRIBUTING.md) 的「非程序伙伴」流程；改页面/脚本：走「程序伙伴」流程，并在 PR 里附截图。
- 策划文档 `docs/PRD_v0.1.md` 由「雪场产品」维护，本仓库代码改动请勿顺手修改它。
