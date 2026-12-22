# 高山滑手模型

在仓库根目录执行以下命令可以重建单板和双板角色。已用 Blender 5.3 验证。

```sh
blender -b --factory-startup --python-exit-code 1 -P sim/models/src/alpine-kit/build.py -- --ao 48
blender -b --factory-startup --python-exit-code 1 -P sim/models/src/alpine-kit/build.py -- --crowd --ao 24
node scripts/check-mountain.mjs
node scripts/check-alpine.mjs
node scripts/check-rider.mjs
```

使用 `--out dist/kit` 将临时成品放到其他目录。调试轮廓时可用 `--ao 0` 跳过遮蔽烘焙。指定 `--only board` 或 `--only ski` 可以只做一套。

## 结构

- 加上 `--crowd` 后，`crowd.py` 用相同的剪裁和关节权重生成两套远景雪友。初始化时从独立骨架采样中立、左右转、收身和腾空五个姿态，每种板型一次实例化绘制。近景雪友复用主角模型的顶点和雪具，骨架和配色彼此独立。高低模的 `_KIT` 染色编号一致。

- `tailor.py` 在 Blender 进程中用截面放样生成衣片、曲面和绳带，用网格法线与 BVH 烘焙局部环境遮蔽。沿用 `rig-spec.json` 的 37 根骨骼名称和层级，调整了双板的直滑中线、手臂长度与关节位置。导出使用米制坐标，Y 向上，Z 朝板头。
- `outerwear.py` 生成风帽、外套、雪裤和手套。接缝与衣片共享局部起伏和骨骼权重。
- `bindings.py` 和 `equipment.py` 生成固定器、靴子、头盔、雪镜和背包。靴底与固定器都绑定在脚骨，双板的靴筒随小腿转动。
- 单个蒙皮网格带有 `beidahuKit` 标记和归一化的四字节 `_KIT` 属性，各分量依次存放材质编号、遮蔽可见度、可染色区域和衣片组号。运行时由 `alpine-material.js` 在顶点阶段解码材质。
- 游戏用 `rider-boards.js` 生成带侧切、钢刃和双面涂装的板体，并以同一骨架驱动单板抓刃和双板独立立刃。雪杖在运行时由 `ski-poles.js` 生成，前端按当前位置求解雪面接触。离线 GLB 仅包含用于检查姿态的简易板体。
