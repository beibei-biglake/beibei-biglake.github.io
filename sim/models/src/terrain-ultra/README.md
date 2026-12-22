# 北大湖全山 · 接入说明

核心区域沿用项目 manifest 的中心点和 8192 米边长。东为 +X，南为 +Z，海拔为 +Y。所有 PNG 和 WebP 顶行在北。使用 Three.js TextureLoader 默认 flipY 时，UV = (0.5 + x/8192, 0.5 - z/8192)。

- mountain-height-1025.png 为单通道 16 位高度样本。海拔米数 = 400 + 1040 × 原始整数 / 65535。保留 16 位读取，浏览器 Canvas 8 位回读会丢精度。优先沿用现有 2049 高程驱动物理。渲染网格可按 8 米间隔采样现有高程，或读取这份保护压雪道的轻微置换版。
- mountain-normal 为 OpenGL 切线空间细节法线，+U 东、+V 北，NoColorSpace。以平滑几何法线为基准叠加。4K 表示纹理采样尺寸，程序化雪沟、风蚀和裸岩不代表新增实测数据。
- mountain-albedo-detail 为 sRGB 林雪底色。雪道来自项目 71 条路径及 splat 红通道。林色和坡度超过 32 度的岩色是视觉推断。近景应淡出底色，保留游戏中的雪面、护网和树木。
- mountain-lightmap-cycles 为顶视正交投影的灰色漫反射地表光照，含方向光、Nishita 天空、三次漫反射上限及 380 米范围 AO。Cycles CPU 4 spp + OIDN，Standard sRGB，曝光 -0.8 EV。作为调制项时先解码 sRGB，以线性亮度约 0.44 归一，初始混合比例建议 0.35，避免重复计算主光和阴影。非日间场景应降低混合。
- distant-mountains.glb 为绝对坐标，直接放在世界原点，勿走自动缩放或底部归零。内圈对应每边 1024 段，低档减少网格段数时需保留边缘采样或加裙边。使用顶点色，加载后 computeVertexNormals 并关闭 flatShading。远裁剪建议至少 24000 米，18 公里外缘需用雾淡出。环山顶点色含解析坡向和海拔渐变，未单独烘焙 GI。
- 4K 和 2K WebP 是运行时候选，PNG 是原图。Cycles 预览为地形材质单独渲染，未包含游戏树木实例、雪面细纹与 HUD。

## 重建顺序

1. Python + Pillow + NumPy 运行 ring.py，随后 surface.py。
2. Blender 5.3 后台运行 cycles.py 生成光照，再分别加 -- preview 和 -- preview ring 渲染两张预览。
3. Python 运行 pack.py 生成 WebP 并校验环山索引、四边高度及图片尺寸。

数据来源沿用项目 manifest。核心区 AWS Terrain Tiles Terrarium z14，当前外围 `range.png` 使用 `foothills.py` 烘焙的 z12（36 张瓦片）。备用的 `distant-mountains.glb` 采用旧版 z11（9 张瓦片），雪道 © OpenStreetMap contributors / OpenSkiMap (ODbL)。环山与核心同一局部投影。保留站点数据署名。
