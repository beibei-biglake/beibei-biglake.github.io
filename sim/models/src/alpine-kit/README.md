# 高山滑手模型

在仓库根目录执行以下命令可以重建单板和双板角色。已用 Blender 5.3 验证。

```sh
blender -b --factory-startup --python-exit-code 1 -P sim/models/src/alpine-kit/build.py -- --ao 48
blender -b --factory-startup --python-exit-code 1 -P sim/models/src/alpine-kit/build.py -- --crowd --ao 24
blender -b --factory-startup --python-exit-code 1 -P sim/models/src/alpine-kit/build.py -- --guest --ao 32
node scripts/check-mountain.mjs
node scripts/check-guest-motion.mjs
node scripts/check-alpine.mjs
node scripts/check-rider.mjs
```

使用 `--out dist/kit` 将临时成品放到其他目录。调试轮廓时可用 `--ao 0` 跳过遮蔽烘焙。指定 `--only board` 或 `--only ski` 可以只做一套。

## 结构

- 近景雪友复用主角的 37 骨模型，每人有独立骨架、配色和雪具。可选针织头盔套和运动相机通过 `guest-helmet.js` 挂到头骨。双板的每只雪靴和对应板体共用位置与转角。
- `--guest` 用 `guests.py` 将同一套裁片简化到每人约两万三角面。中景模型上的部件 10、11 是双杖，12、13 是针织头套和运动相机。相机看远时切到 `--crowd` 生成的两套低面数模型。三档共用 `_KIT` 染色编号。
- 中远景共用十个姿态，分别是直滑、左右压刃、收身、腾空、左右换刃、着地吸震、抓板和初学者站姿。先用独立骨架求解关节约束，随后每种板型、每档各用一次实例化绘制。镜头外的角色继续模拟线路，无需提交体网格。
- `check-guest-motion.mjs` 检查换刃、避让、抓板、旋转、落地和雪靴对位。`check-mountain.mjs` 检查不同机位下的实例数量、着色属性、骨架和视野切换。

- `tailor.py` 在 Blender 进程中用截面放样生成衣片、曲面和绳带，用网格法线与 BVH 烘焙局部环境遮蔽。沿用 `rig-spec.json` 的 37 根骨骼名称和层级，调整了双板的直滑中线、手臂长度与关节位置。导出使用米制坐标，Y 向上，Z 朝板头。
- `outerwear.py` 生成风帽、外套、雪裤和手套。接缝与衣片共享局部起伏和骨骼权重。
- `bindings.py` 和 `equipment.py` 生成固定器、靴子、头盔、雪镜和背包。靴底与固定器都绑定在脚骨，双板的靴筒随小腿转动。
- 单个蒙皮网格带有 `beidahuKit` 标记和归一化的四字节 `_KIT` 属性，各分量依次存放材质编号、遮蔽可见度、可染色区域和衣片组号。运行时由 `alpine-material.js` 在顶点阶段解码材质。
- 游戏用 `rider-boards.js` 生成带侧切、钢刃和双面涂装的板体，并以同一骨架驱动单板抓刃和双板独立立刃。雪杖在运行时由 `ski-poles.js` 生成，前端按当前位置求解雪面接触。离线 GLB 仅包含用于检查姿态的简易板体。
