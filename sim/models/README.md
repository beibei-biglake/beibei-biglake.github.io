# 3D 精模资产约定（`sim/models/` · V0.9 全 Blender 东北实景路线）

本目录存放由 Blender 5.3.1 产出的纯静态 `.glb` 精模与骨骼姿态规范（无需 Draco 解码器，零外链 CDN）。模型清单见 `slots.json`。目录内 26 份 GLB 合计约 10.46 MiB，包含备选模型。

| 文件路径 | 替换目标 | 运行时尺度与挂载约定 | 当前实装体积 |
|---|---|---|---|
| `rider-snowboard.glb` | 单板滑手主角（37 骨 + 脚部锁定） | 身高 `1.72 m`，`board_root=(0,0,0)` 原标尺直载 | 2,469.7 KiB |
| `rider-ski.glb` | 双板滑手主角（37 骨 + 雪杖随手） | 身高 `1.72 m`，`board_root=(0,0,0)` 原标尺直载 | 2,557.9 KiB |
| `rig-spec.json` | 37 骨姿态规范（neutral/carve/tuck/air） | 供 `rider-rig.js` 二阶弹簧 + SLERP + 脚锁驱动 | 81.0 KB |
| `birch-1.glb` | 东北落叶白桦（单干银白横斑） | 树高 `15.5 m`，树干根部 `(0,0,0)` 原点挂载，70% 混交林主力 | 101.9 KB |
| `birch-2.glb` | 东北落叶白桦（高挑双叉） | 树高 `17.5 m`，树干根部 `(0,0,0)` 原点挂载，70% 混交林主力 | 93.4 KB |
| `deciduous-1.glb` | 东北冬季蒙古栎/枯褐乔木 | 树高 `14.5 m`，树干根部 `(0,0,0)` 原点挂载，70% 混交林主力 | 101.9 KB |
| `pine-1.glb` | 蓬松雾凇冷杉（宽冠） | 树高 `16.5 m`，30% 混交林常绿点缀，InstancedMesh 复用 | 175.4 KB |
| `pine-2.glb` | 蓬松雾凇云杉（高挑） | 树高 `18.5 m`，30% 混交林常绿点缀，InstancedMesh 复用 | 175.4 KB |
| `lift-tower.glb` | 索道钢构桁架塔架 | 旧版保留，现由 `lift-support.js` 按索线生成可变高度塔架与轮组 | 97.3 KB |
| `lift-cabin.glb` | 北大湖经典鲜红 8 人大吊厢 | 旧版保留，现用 `gondola-shell.js` 全景车厢，艺术化布置两排共 6 个座位 | 78.3 KB |
| `lift-station.glb` | 现代红银钢构索道上站大棚 | 宽 `13.6 m` × 高 `6.2 m`，下沉 `0.274 m` 齐平地面，中留 `4.8 m` 净宽出口 | 155.4 KB |
| `prop-snowgun.glb` | 工业炮筒式造雪机（含三脚架/保护垫） | 高 `3.6 m`，沿主力雪道每 ~140m 矗立 1 台（InstancedMesh） | 91.2 KB |
| `prop-groomer.glb` | 鲜红色履带压雪车（推雪铲+旋耕器） | 长 `7.8 m`，停靠 G 索顶门广场与奥体大厅广场 | 195.4 KB |
| `landmark-qingyun-stone.glb` | 青云大道「一步青云」打卡石碑 | 高 `3.2 m`，碑面局部 `(0,1.59,1.01)` 贴合 `2.06×0.98 m` 铭牌 | 85.2 KB |
| `landmark-snowfox.glb` | 顶门白狐，围巾、胸章、雪台 | 高 `3.6 m`，23,942 三角形，源码 `src/snowfox.py` | 763.3 KiB |
| `landmark-fox.glb` | 初版顶门雪狐，保留供自选 | 高 `3.6 m` | 116.7 KB |
| `landmark-summit-gate.glb` | 山顶海拔打卡门框 | 高 `4.2 m`，落位 1200M 顶门与 1404.8M 南楼顶峰 | 73.8 KB |
| `landmark-chalet.glb` | 大顶子山 1200M 顶门小木屋 | 高 `6.8 m`（宽 `14 m`），自带露台/长椅/插板架 | 130.0 KB |
| `landmark-lodge.glb` | 奥体中心雪具大厅主建筑 | 高 `9.5 m`（宽 `26 m`），落位山脚奥体中心主广场 | 184.1 KB |
| `distant-mountains.glb` | 18km 360° 真实外围群山环 | 世界原点绝对坐标挂载（勿缩放/归零），无缝对接核心区 | 618.0 KB |
| `guest-snowboard.glb` | 中景单板雪友（19,984 三角面） | 保留头饰、雪镜、背包、靴子、固定器和板刃 | 722.3 KiB |
| `guest-ski.glb` | 中景双板雪友（20,720 三角面） | 两支雪杖与两只靴板分别跟随手和脚 | 748.7 KiB |
| `npc-snowboard.glb` | 远景单板雪友（2,192 三角面） | 10 个姿态混合，15 套配色 | 89.9 KiB |
| `npc-ski.glb` | 远景双板雪友（2,536 三角面） | 10 个姿态混合，含犁式与点杖 | 103.0 KiB |
| `landmark-nanlou-monument.glb` | V0.9 南楼山 1404.8M 石碑与木栈道（1,920 面） | 宽 `9.6 m` × 高 `4.2 m`，按 `y - 0.4 m` 埋深落位南楼山顶峰 | 123.7 KB |
| `prop-floodlight.glb` | V0.9 星光夜场四头高杆照明灯塔（580 面） | 高 `11 m`，79 座 InstancedMesh + `Floodlight_Lamp` 夜场自发光 | 39.7 KB |
