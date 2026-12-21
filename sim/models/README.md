# 3D 精模资产约定（`sim/models/` · V0.8 全 Blender 路线）

本目录存放由 Blender 5.3.1 产出的纯静态 `.glb` 精模与骨骼姿态规范（无需 Draco 解码器，零外链 CDN）。通过 `slots.json` 配置即热加载生效。

| 文件路径 | 替换目标 | 运行时尺度与挂载约定 | 当前实装面数 / 体积 |
|---|---|---|---|
| `rider-snowboard.glb` | 单板滑手主角（37 骨 + 脚部锁定） | 身高 `1.72 m`，`board_root=(0,0,0)` 原标尺直载 | 34,764 面 / 1.11 MB |
| `rider-ski.glb` | 双板滑手主角（37 骨 + 雪杖随手） | 身高 `1.72 m`，`board_root=(0,0,0)` 原标尺直载 | 33,560 面 / 1.07 MB |
| `rig-spec.json` | 37 骨姿态规范（neutral/carve/tuck/air） | 供 `rider-rig.js` 二阶弹簧 + SLERP + 脚锁驱动 | 81 KB |
| `pine-1.glb` | 蓬松雾凇冷杉（宽冠） | 树高 `16.5 m`，全山三层 LOD InstancedMesh 复用 | 3,516 面 / 175 KB |
| `pine-2.glb` | 蓬松雾凇云杉（高挑） | 树高 `18.5 m`，全山三层 LOD InstancedMesh 复用 | 3,516 面 / 175 KB |
| `lift-tower.glb` | 索道钢构桁架塔架 | 塔高 `16.0 m`，InstancedMesh + 远景入雾 | 1,492 面 / 97 KB |
| `lift-cabin.glb` | 8 人封闭吊厢 | 吊厢高 `3.2 m`，InstancedMesh 沿缆运行 | 161 KB |
| `landmark-fox.glb` | 大顶子山顶门雪狐雕塑 | 高 `3.6 m`，落位 1200M 顶门广场 | 1,792 面 / 117 KB |
| `landmark-summit-gate.glb` | 山顶海拔打卡门框 | 高 `4.2 m`，落位 1200M 顶门与 1404.8M 南楼顶峰 | 1,100 面 / 74 KB |
| `landmark-chalet.glb` | 大顶子山 1200M 顶门小木屋 | 高 `6.8 m`（宽 14 m），自带露台/长椅/插板架 | 1,900 面 / 130 KB |
| `landmark-lodge.glb` | 奥体中心雪具大厅主建筑 | 高 `9.5 m`（宽 26 m），落位山脚奥体中心主广场 | 2,684 面 / 184 KB |
| `distant-mountains.glb` | 18km 360° 真实外围群山环 | 世界原点绝对坐标挂载（勿缩放/归零），无缝对接核心区 | 42,496 面 / 618 KB |
