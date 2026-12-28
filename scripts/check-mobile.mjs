#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const mobilePage = path.join(PUBLIC, 'mobile', 'index.html');
const mobileData = path.join(PUBLIC, 'data', 'sim', 'beidahu-mobile');
const mobileModels = path.join(PUBLIC, 'mobile', 'models');
const fail = (message) => { throw new Error(`Mobile check failed: ${message}`); };
const requireFile = (file) => { if (!existsSync(file)) fail(`missing ${path.relative(ROOT, file)}`); };

requireFile(mobilePage);
const html = readFileSync(mobilePage, 'utf8');
for (const marker of [
  "assetRoot:'./models'",
  "dataRoot:'../data/sim/beidahu-mobile'",
  "lite:'1'",
  '../sim/js/main.js',
  'history.replaceState',
]) if (!html.includes(marker)) fail(`mobile page lacks ${marker}`);
if (html.includes('location.replace')) fail('mobile page still redirects');

const slotsFile = path.join(mobileModels, 'slots.json');
const slots = JSON.parse(readFileSync(slotsFile, 'utf8'));
if (slots.riderSnowboard !== 'rider-snowboard.glb') fail('mobile snowboard model slot missing');
for (const [key, value] of Object.entries(slots)) {
  if (key !== 'riderSnowboard' && key !== 'rigSpec' && value !== null) fail(`unexpected mobile model ${key}`);
  if (value && key !== 'rigSpec') requireFile(path.join(mobileModels, value));
}

const manifest = JSON.parse(readFileSync(path.join(mobileData, 'manifest.json'), 'utf8'));
const pngSize = (file) => {
  const bytes = readFileSync(file);
  if (bytes.readUInt32BE(0) !== 0x89504e47 || bytes.readUInt32BE(4) !== 0x0d0a1a0a) fail(`invalid PNG ${file}`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};
const height = pngSize(path.join(mobileData, 'heightmap.png'));
const normal = pngSize(path.join(mobileData, 'normalmap.png'));
const splat = pngSize(path.join(mobileData, 'splatmap.png'));
if (height.width !== manifest.heightmapSize || height.height !== manifest.heightmapSize) fail('heightmap dimensions do not match manifest');
if (normal.width !== manifest.normalmapSize || normal.height !== manifest.normalmapSize) fail('normalmap dimensions do not match manifest');
if (splat.width !== manifest.splatmapSize || splat.height !== manifest.splatmapSize) fail('splatmap dimensions do not match manifest');
for (const file of ['manifest.json','trails.json','lifts.json','trees.bin','heightmap.png','normalmap.png','splatmap.png']) requireFile(path.join(mobileData, file));
const forbidden = [...readdirSync(mobileData), ...readdirSync(mobileModels)].filter((name) => /4k|winter-air|guest-|npc-|rider-ski|\.blend/i.test(name));
if (forbidden.length) fail(`heavy mobile assets present ${forbidden.join(', ')}`);

const bytes = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((sum, entry) => {
  const file = path.join(dir, entry.name);
  return sum + (entry.isDirectory() ? bytes(file) : statSync(file).size);
}, 0);
console.log(`Mobile OK: ${height.width}² terrain, ${normal.width}² normal, ${splat.width}² splat, ${(bytes(mobileData) / 1048576).toFixed(2)} MiB data, direct page verified`);
