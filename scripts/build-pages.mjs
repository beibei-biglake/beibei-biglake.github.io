#!/usr/bin/env node
/**
 * 构建静态站点到 public/（GitHub Pages 使用）
 * 复制网站文件并为模拟器的模块生成缓存版本。
 * 用法：node scripts/build-pages.mjs
 */
import {createHash} from 'node:crypto';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public');
const ITEMS = ['index.html', 'assets', 'data', 'sim'];

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

for (const item of ITEMS) {
  const src = path.join(ROOT, item);
  if (!existsSync(src)) {
    console.error(`构建失败：缺少 ${item}`);
    process.exit(1);
  }
  cpSync(src, path.join(OUT, item), {
    recursive: true,
    filter: (p) => !/[\\/]sim[\\/]models[\\/]src([\\/]|$)/.test(p),
  });
}

// A cached terrain module must not be reused by a newer boarding UI.
// Resolve every relative module URL to its own content version. Keep the
// source tree and all data, model and texture URLs unchanged.
const sim=path.join(OUT,'sim');
const imports={};
for(const file of readdirSync(path.join(sim,'js')).sort()){
  if(!file.endsWith('.js'))continue;
  const url='./js/'+file;
  const content=readFileSync(path.join(sim,url),'utf8').replaceAll('\r\n','\n');
  imports[url]=url+'?v='+createHash('sha256').update(content).digest('hex').slice(0,12);
}
const entry=path.join(sim,'index.html');
const page=readFileSync(entry,'utf8')
  .replace('</head>','  <script type="importmap">'+JSON.stringify({imports})+'</script>\n</head>')
  .replace(/src="\.\/js\/main\.js[^"]*"/,'src="'+imports['./js/main.js']+'"');
writeFileSync(entry,page);

// A direct mobile entry keeps the complete game markup on /mobile/ while
// reusing the already published low-level modules, models and data. It opens
// in low quality with touch controls and does not redirect through another
// page. The assetRoot parameter points model loading back to /sim/models.
const mobileDir=path.join(OUT,'mobile');
mkdirSync(mobileDir,{recursive:true});
const mobileModelDir=path.join(mobileDir,'models');
mkdirSync(mobileModelDir,{recursive:true});
const mobileModelFiles=['rider-snowboard.glb','rig-spec.json'];
for(const file of mobileModelFiles)cpSync(path.join(sim,'models',file),path.join(mobileModelDir,file));
const mobileSlots={riderSnowboard:'rider-snowboard.glb',riderSki:null,pine1:null,pine2:null,birch1:null,birch2:null,deciduous1:null,ledges:null,liftStation:null,propSnowgun:null,propGroomer:null,landmarkFox:null,landmarkSummitGate:null,landmarkChalet:null,landmarkLodge:null,landmarkQingyunStone:null,distantMountains:null,guestSnowboard:null,guestSki:null,npcSnowboard:null,npcSki:null,landmarkNanlouMonument:null,propFloodlight:null,rigSpec:'rig-spec.json'};
writeFileSync(path.join(mobileModelDir,'slots.json'),JSON.stringify(mobileSlots,null,2)+'\n');
const mobileBoot=`<script>(function(){const p=new URLSearchParams(location.search);const d={quality:'low',touch:'1',autostart:'1',trail:'d14-qingyun',atmo:'morning',assetRoot:'./models',dataRoot:'../data/sim/beidahu-mobile',lite:'1'};let c=false;for(const [k,v] of Object.entries(d)){if(!p.has(k)){p.set(k,v);c=true}}if(c)history.replaceState(null,'',location.pathname+'?'+p+location.hash)})();</script>`;
const mobilePage=readFileSync(path.join(ROOT,'sim','index.html'),'utf8')
  .replace('<head>','<head>'+mobileBoot)
  .replaceAll('href="./','href="../sim/')
  .replaceAll('src="./models/','src="../sim/models/')
  .replace('src="./js/main.js','src="../sim/js/main.js');
writeFileSync(path.join(mobileDir,'index.html'),mobilePage);

// 避免 Pages 把 .git 等无关内容扫进去；同时生成一个占位 404 页
writeFileSync(
  path.join(OUT, '404.html'),
  `<!doctype html><meta charset="utf-8"><title>页面不存在 · 北北的大湖</title>
<body style="font-family:system-ui,sans-serif;padding:60px;text-align:center;color:#0f2033">
<h1>404</h1><p>这个页面不在雪道上，<a href="./">回首页</a> 继续滑吧。</p></body>`,
  'utf8'
);

console.log('✓ 已生成 public/（index.html、assets/、data/、sim/、404.html）');
