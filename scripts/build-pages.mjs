#!/usr/bin/env node
/**
 * 构建静态站点到 public/（GitHub Pages 使用）
 * 纯复制文件，无编译：把 index.html、assets/、data/ 复制进 public/
 * 用法：node scripts/build-pages.mjs
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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

// 避免 Pages 把 .git 等无关内容扫进去；同时生成一个占位 404 页
writeFileSync(
  path.join(OUT, '404.html'),
  `<!doctype html><meta charset="utf-8"><title>页面不存在 · 北北的大湖</title>
<body style="font-family:system-ui,sans-serif;padding:60px;text-align:center;color:#0f2033">
<h1>404</h1><p>这个页面不在雪道上，<a href="./">回首页</a> 继续滑吧。</p></body>`,
  'utf8'
);

console.log('✓ 已生成 public/（index.html、assets/、data/、sim/、404.html）');
