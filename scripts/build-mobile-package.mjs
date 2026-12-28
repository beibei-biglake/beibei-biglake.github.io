#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const OUT = path.resolve(ROOT, '..', 'beidahu-mobile-html-final');

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// Keep one direct root page so opening the package never needs a redirect.
const page = readFileSync(path.join(PUBLIC, 'mobile', 'index.html'), 'utf8')
  .replaceAll('../sim/', './sim/')
  .replace('href="../">返回小站', 'href="./">返回小站')
  .replace("dataRoot:'../data/sim/beidahu-mobile'", "dataRoot:'./data/sim/beidahu-mobile'")
  .replace("assetRoot:'./models'", "assetRoot:'./mobile/models'");
writeFileSync(path.join(OUT, 'index.html'), page);

// The mobile page only needs the shared runtime and two sky images from sim/models.
cpSync(path.join(PUBLIC, 'sim'), path.join(OUT, 'sim'), { recursive: true });
const packageSimModels = path.join(OUT, 'sim', 'models');
rmSync(packageSimModels, { recursive: true, force: true });
mkdirSync(packageSimModels, { recursive: true });
for (const entry of ['winter-sky.webp', 'opening.webp']) {
  const source = path.join(PUBLIC, 'sim', 'models', entry);
  if (existsSync(source)) cpSync(source, path.join(packageSimModels, entry));
}

mkdirSync(path.join(OUT, 'mobile'), { recursive: true });
cpSync(path.join(PUBLIC, 'mobile', 'models'), path.join(OUT, 'mobile', 'models'), { recursive: true });
mkdirSync(path.join(OUT, 'data', 'sim'), { recursive: true });
cpSync(path.join(PUBLIC, 'data', 'sim', 'beidahu-mobile'), path.join(OUT, 'data', 'sim', 'beidahu-mobile'), { recursive: true });

writeFileSync(path.join(OUT, 'README.txt'), `北大湖手机轻量包

这是根目录直达的低画质手机试玩包，触控默认开启，保留单板滑行、平花、雪道切换、缆车和关键地标。

使用方式
1. 不建议直接双击 index.html。用静态服务器打开可避免浏览器拦截模块资源。
2. 电脑可在此目录运行 python -m http.server 8000。
3. 手机与电脑在同一 Wi-Fi 时，访问 http://电脑IP:8000/。
4. 也可以把整个目录上传到任意静态托管服务，打开根目录即可进入游戏。

在线轻量试玩
https://beibei-biglake.github.io/mobile/
`);
writeFileSync(path.join(OUT, 'mobile-url.txt'), 'https://beibei-biglake.github.io/mobile/\n');

const { readdirSync, statSync } = await import('node:fs');
function bytes(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
    const file = path.join(dir, entry.name);
    return sum + (entry.isDirectory() ? bytes(file) : statSync(file).size);
  }, 0);
}
function count(dir) {
  return readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => sum + (entry.isDirectory() ? count(path.join(dir, entry.name)) : 1), 0);
}

console.log(JSON.stringify({ output: OUT, bytes: bytes(OUT), files: count(OUT) }, null, 2));
