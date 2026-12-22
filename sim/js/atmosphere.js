import {weatherModes} from './falling-snow.js';
import {layer} from './weather-volume.js';
import { addResortNight } from './resort-night.js';
import { bakeFloodlights } from './mountain-light.js';
import { createWinterSky } from './winter-sky.js';
import * as THREE from '../vendor/three.module.min.js';

/**
 * V0.9 北大湖 3 套天气/时段氛围一键切换系统 + 星光夜场高杆雪道照明阵列
 * - day:     ☀️ 晴天日场（清冽深蓝东北晴空 + 暖阳长影）
 * - morning: 🌅 雾凇晨光（低角度金粉朝霞暖阳 + 冰蓝紫长影 + 柔和晨雾）
 * - night:   🌙 星光夜场（深靛蓝星空穹顶 + 冷调月光 + 星光大道/D14下段/奥体山脚高杆灯阵与暖白雪面光池）
 */

export const ATMOSPHERE_PRESETS = [
  {
    id: 'day',
    label: '☀️ 晴天日场',
    shortLabel: '☀️ 日场',
    sunDir: new THREE.Vector3(0.86, 0.30, -0.38).normalize(),
    sunColor: 0xfff1d6,
    sunIntensity: 2.22,
    hemiSky: 0xcbe6ff,
    hemiGround: 0x4b77ad,
    hemiIntensity: 0.80,
    fillColor: 0x88c0fa,
    fillIntensity: 0.40,
    bgColor: 0x9bcdf5,
    fogColor: 0xd0e6fa,
    fogScale: 1.0,
    exposure: 1.16,
    nightFactor: 0.0,
  },
  {
    id: 'morning',
    label: '🌅 雾凇晨光',
    shortLabel: '🌅 晨光',
    // 超低角度东方朝霞暖阳，拉出超长冰紫蓝雾凇树影与金粉雪脊
    sunDir: new THREE.Vector3(0.95, 0.16, -0.27).normalize(),
    sunColor: 0xffc996,
    sunIntensity: 2.35,
    hemiSky: 0xfbd5df,
    hemiGround: 0x6273a8,
    hemiIntensity: 0.78,
    fillColor: 0x9fb5f0,
    fillIntensity: 0.48,
    bgColor: 0xdab7c6,
    fogColor: 0xf1d4cc,
    fogScale: 1.28,
    exposure: 1.12,
    nightFactor: 0.0,
  },
  {
    id: 'night',
    label: '🌙 星光夜场',
    shortLabel: '🌙 夜场',
    // 高位冷调银蓝月光 + 高杆球场级雪道照明暖白光池
    sunDir: new THREE.Vector3(-0.42, 0.56, 0.71).normalize(),
    sunColor: 0x8ab8f2,
    sunIntensity: 0.54,
    hemiSky: 0x1d3560,
    hemiGround: 0x0c172b,
    hemiIntensity: 0.52,
    fillColor: 0x2b4b80,
    fillIntensity: 0.24,
    bgColor: 0x071226,
    fogColor: 0x263b5d,
    fogScale: 1.38,
    exposure: 1.06,
    nightFactor: 1.0,
  },
];

export function buildNightFloodlightSystem(scene, world, modelSlots, mountainLight) {
  const group = new THREE.Group();
  const nightFxGroup = new THREE.Group();
  nightFxGroup.visible = false;
  group.add(nightFxGroup);

  const poles = [];
  const lampOffset = modelSlots?.propFloodlightParts?.length ? .38 : 1.0;
  const addTrailLights = (trailId, spacingM, startFrac = 0.02, endFrac = 0.98) => {
    const tr = world.trails.find((t) => t.id === trailId);
    if (!tr || !tr.points || tr.points.length < 4) return;
    const pts = tr.points;
    let total = 0;
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]);
      cum.push(total);
    }
    const minD = total * startFrac;
    const maxD = total * endFrac;
    let nextD = minD + 18;
    let sideToggle = 1;

    for (let i = 1; i < pts.length; i++) {
      if (cum[i] < nextD) continue;
      if (cum[i] > maxD) break;
      const a = pts[i - 1], b = pts[i];
      let dx = b[0] - a[0], dz = b[2] - a[2];
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const rx = -dz, rz = dx;
      const hw = Math.min(28, (tr.halfWidth || 20) + 2.4);
      const px = b[0] + rx * sideToggle * hw;
      const pz = b[2] + rz * sideToggle * hw;
      const py = world.getHeight(px, pz);
      // 灯臂朝向雪道中心（+Z 为灯头指向）
      const aimX = -rx * sideToggle;
      const aimZ = -rz * sideToggle;
      const yaw = Math.atan2(aimX, aimZ);
      const poolX = b[0] + rx * sideToggle * (hw * 0.25);
      const poolZ = b[2] + rz * sideToggle * (hw * 0.25);
      poles.push({
        x: px, y: py, z: pz, yaw,
        lampX: px + aimX * lampOffset, lampY: py + 10.43, lampZ: pz + aimZ * lampOffset,
        poolX, poolY: world.getHeight(poolX, poolZ) + 0.35, poolZ,
        poolRadius: Math.min(34, hw * 1.35),
      });
      sideToggle = -sideToggle;
      nextD = cum[i] + spacingM;
    }
  };

  // 星光大道全线 + D14 全线（下段更密、上段关键区点亮）+ 奥体地形公园
  addTrailLights('xingguang', 64, 0.01, 0.99);
  addTrailLights('d14-qingyun', 78, 0.02, 0.99);
  addTrailLights('yangguang', 88, 0.15, 0.95);
  addTrailLights('zone-park', 62, 0.05, 0.95);

  const lightMap = bakeFloodlights(poles);
  mountainLight.setLights(lightMap);
  const lampMaterials = [];
  const dummy = new THREE.Object3D();

  if (poles.length > 0) {
    if (modelSlots?.propFloodlightParts?.length) {
      for (const part of modelSlots.propFloodlightParts) {
        const mat = part.material ? part.material.clone() : new THREE.MeshStandardMaterial({ color: 0x94a3b8 });
        if (mat.name === 'Floodlight_Lamp' || /lamp|bulb|emissive/i.test(mat.name || '')) {
          lampMaterials.push(mat);
        }
        if (part.geometry?.attributes?.color) {
          mat.vertexColors = true;
          mat.color?.setHex(0xffffff);
        }
        const inst = new THREE.InstancedMesh(part.geometry, mat, poles.length);
        inst.castShadow = false;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        poles.forEach((p, idx) => {
          dummy.position.set(p.x, p.y - 0.12, p.z);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(idx, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        group.add(inst);
      }
    } else {
      // 轻量化高杆雪场照明灯塔兜底（镀锌灰钢杆 + 混凝土防撞基座 + 斜向 4 联 LED 灯头，仅 3 Draw Calls）
      const baseGeo = new THREE.CylinderGeometry(0.42, 0.56, 1.3, 6);
      baseGeo.translate(0, 0.65, 0);
      const poleGeo = new THREE.CylinderGeometry(0.11, 0.21, 10.6, 6);
      poleGeo.translate(0, 5.4, 0);
      const armGeo = new THREE.BoxGeometry(2.4, 0.22, 0.36);
      armGeo.translate(0, 10.75, 0.55);
      const lampGeo = new THREE.BoxGeometry(2.2, 0.42, 0.24);
      lampGeo.rotateX(0.42);
      lampGeo.translate(0, 10.65, 0.85);

      const baseMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.52, metalness: 0.55 });
      const lampMat = new THREE.MeshStandardMaterial({
        name: 'Floodlight_Lamp',
        color: 0xe2e8f0,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
        roughness: 0.25,
      });
      lampMaterials.push(lampMat);

      const baseInst = new THREE.InstancedMesh(baseGeo, baseMat, poles.length);
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
      const armInst = new THREE.InstancedMesh(armGeo, poleMat, poles.length);
      const lampInst = new THREE.InstancedMesh(lampGeo, lampMat, poles.length);
      [baseInst, poleInst, armInst, lampInst].forEach((m) => { m.frustumCulled = false; });

      poles.forEach((p, idx) => {
        dummy.position.set(p.x, p.y - 0.12, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        baseInst.setMatrixAt(idx, dummy.matrix);
        poleInst.setMatrixAt(idx, dummy.matrix);
        armInst.setMatrixAt(idx, dummy.matrix);
        lampInst.setMatrixAt(idx, dummy.matrix);
      });
      [baseInst, poleInst, armInst, lampInst].forEach((m) => {
        m.instanceMatrix.needsUpdate = true;
        group.add(m);
      });
    }
  }

  // 2 盏动态真实暖白 PointLight（始终保持 visible=true，仅在日/夜切 intensity 0↔28，彻底消除切夜场时的着色器重编译卡顿！）
  const activePointLights = [];
  for (let i = 0; i < 2; i++) {
    const pl = new THREE.PointLight(0xffebd0, 0, 96, 1.35);
    pl.visible = true;
    group.add(pl);
    activePointLights.push(pl);
  }

  scene.add(group);

  return {
    air: addResortNight(nightFxGroup,world,poles,lightMap,mountainLight.uniforms.uSnowfall),
    lamps: activePointLights,
    poleCount: poles.length,
    nearLight: 0,
    setNightEnabled(isNight) {
      nightFxGroup.visible = isNight;
      this.nearLight = 0;
      for (const m of lampMaterials) {
        if (m.emissive) {
          m.emissive.setHex(isNight ? 0xfff0cc : 0x000000);
          m.emissiveIntensity = isNight ? 2.8 : 0.0;
        }
      }
      for (const pl of activePointLights) {
        pl.intensity = isNight ? 28.0 : 0.0;
      }
    },
    updateNearestLights(px, pz) {
      if (!nightFxGroup.visible || poles.length === 0) return;
      // 选距离玩家最近的 2 根灯塔挂载实时暖白点光源
      let b0 = -1, b1 = -1;
      let d0 = Infinity, d1 = Infinity;
      for (let i = 0; i < poles.length; i++) {
        const dx = poles[i].lampX - px;
        const dz = poles[i].lampZ - pz;
        const d2v = dx * dx + dz * dz;
        if (d2v < d0) { d1 = d0; b1 = b0; d0 = d2v; b0 = i; }
        else if (d2v < d1) { d1 = d2v; b1 = i; }
      }
      this.nearLight = lightMap.sample(px, pz);
      const chosen = [b0, b1];
      for (let k = 0; k < activePointLights.length; k++) {
        const idx = chosen[k];
        if (idx >= 0) {
          const p = poles[idx];
          activePointLights[k].position.set(p.lampX, p.lampY - 0.6, p.lampZ);
          // Fade out the second light before the pair changes order.
          const distance = Math.sqrt(k === 0 ? d0 : d1);
          activePointLights[k].intensity = 23 * (1-THREE.MathUtils.smoothstep(distance,21,54));
        }
      }
    },
  };
}

function createCrispStarfield(sky) {
  // 清澈精致夜空星点层（sizeAttenuation=false 像素级细星，带冷蓝/暖金微色差与自然明暗错落，仅 1 Draw Call）
  const STAR_COUNT = 1790;
  const pos = new Float32Array(STAR_COUNT * 3);
  const col = new Float32Array(STAR_COUNT * 3);
  let seed = 4099;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

  for (let i = 0; i < STAR_COUNT; i++) {
    const theta = rnd() * Math.PI * 2;
    // 仰角 4° ~ 82° 均匀散布上半天穹
    const elev = 0.07 + Math.pow(rnd(), 0.78) * 1.32;
    const R = 21000;
    pos[i * 3] = Math.cos(elev) * Math.cos(theta) * R;
    pos[i * 3 + 1] = Math.sin(elev) * R;
    pos[i * 3 + 2] = Math.cos(elev) * Math.sin(theta) * R;

    const mag = 0.26 + Math.pow(rnd(), 2.31) * 0.74;
    const tint = rnd();
    const r = (tint < 0.22 ? 1.0 : tint > 0.75 ? 0.80 : 0.94) * mag;
    const g = (tint < 0.22 ? 0.91 : tint > 0.75 ? 0.90 : 0.97) * mag;
    const b = (tint < 0.22 ? 0.78 : 1.0) * mag;
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));

  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(8, 8, 0.5, 8, 8, 7.5);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.38, 'rgba(240,248,255,0.75)');
  g.addColorStop(1.0, 'rgba(200,225,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 16);

  const pts = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c),
      vertexColors: true,
      size: 2.75,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
    })
  );
  pts.material.onBeforeCompile = shader => {
    const {uSlab,uWeatherOffset,uCloudSteps,sun}=sky;
    Object.assign(shader.uniforms,{uSlab,uWeatherOffset,uCloudSteps,sun});
    shader.vertexShader=`
      uniform highp sampler3D uSlab;
      uniform vec2 uWeatherOffset;
      uniform int uCloudSteps;
      uniform vec3 sun;
      varying float vTransmitted;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      vec4 mvPosition=vec4(mat3(viewMatrix)*transformed,1.);
      gl_Position=projectionMatrix*mvPosition;
      gl_Position.z=gl_Position.w*.999999;
      vec3 dir=normalize(transformed);
      float glare=smoothstep(.00057,.19,1.-dot(dir,sun));
      vTransmitted=smoothstep(.053,.28,dir.y)*sqrt(glare);
      if(uCloudSteps>0&&gl_Position.w>0.){
        vec2 incline=dir.xz/max(dir.y,.03);
        vec2 uv=(cameraPosition.xz+incline*(${layer.bottom}.-min(cameraPosition.y,1840.)))/${layer.period}.;
        uv+=.5+uWeatherOffset;
        float thickness=0.;
        for(int i=0;i<13;i++){
          float z=(float(i)+.5)/13.;
          vec2 q=uv+incline*(z*${layer.depth}./${layer.period}.);
          thickness+=textureLod(uSlab,vec3(q,z),0.).r;
        }
        vTransmitted*=exp(-thickness*.424/dir.y);
      }
    `).replace('gl_PointSize = size;',`
      gl_PointSize=size*(.61+.76*color.g*color.g);
    `);
    shader.fragmentShader='varying float vTransmitted;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        diffuseColor.a*=vTransmitted;
        #include <opaque_fragment>
      `);
  };
  pts.frustumCulled = false;
  pts.visible = false;
  return pts;
}

export class AtmosphereController {
  constructor({ scene, renderer, sunLight, hemiLight, fillLight, sunDirRef, getBaseFogDensity }) {
    this.scene = scene;
    this.renderer = renderer;
    this.sunLight = sunLight;
    this.hemiLight = hemiLight;
    this.fillLight = fillLight;
    this.sunDirRef = sunDirRef;
    this.getBaseFogDensity = getBaseFogDensity;
    this.floodlights = null;
    this.currentIdx = 0;
    this.weather = weatherModes[0];
    this.precipitation = 0;
    this.transition = null;
    this.sky = createWinterSky();
    this.sky.apply(ATMOSPHERE_PRESETS[0]);
    this.skyMesh = this.sky.mesh;
    this.starfield = createCrispStarfield(this.sky.uniforms);
    scene.add(this.skyMesh, this.starfield);
  }

  attachFloodlights(floodlightSys) {
    this.floodlights = floodlightSys;
    this.floodlights?.setNightEnabled(this.getCurrent().id === 'night');
  }

  getCurrent() {
    return ATMOSPHERE_PRESETS[this.currentIdx];
  }

  setMode(modeId) {
    const idx = ATMOSPHERE_PRESETS.findIndex((p) => p.id === modeId);
    if (idx < 0) return this.getCurrent();
    return this.applyIndex(idx);
  }

  cycle() {
    return this.applyIndex((this.currentIdx + 1) % ATMOSPHERE_PRESETS.length);
  }

  applyIndex(idx) {
    this.currentIdx = (idx + ATMOSPHERE_PRESETS.length) % ATMOSPHERE_PRESETS.length;
    const p = ATMOSPHERE_PRESETS[this.currentIdx];

    this.sky.apply(p);
    this.sunDirRef.copy(p.sunDir);
    this.sunLight.color.setHex(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.fillLight.color.setHex(p.fillColor);
    this.fillLight.intensity = p.fillIntensity;

    this.scene.background.setHex(p.bgColor);
    this.scene.fog.color.setHex(p.fogColor);
    this.scene.fog.density = this.getBaseFogDensity() * p.fogScale;
    this.renderer.toneMappingExposure = p.exposure;
    if (this.starfield) this.starfield.visible = p.id === 'night';

    this.floodlights?.setNightEnabled(p.id === 'night');
    return p;
  }

  setWeather(id, instant=false) {
    const mode = weatherModes.find(item=>item.id===id);
    if (!mode) return this.weather;
    this.weather = mode;
    const delta = mode.amount-this.precipitation;
    if (instant || Math.abs(delta)<.001) {
      this.precipitation = mode.amount;
      this.transition = null;
    } else {
      this.transition = {start:this.precipitation, delta, elapsed:0, duration:.52+.66*Math.abs(delta)};
    }
    return mode;
  }

  cycleWeather() {
    const i=weatherModes.indexOf(this.weather);
    return this.setWeather(weatherModes[(i+1)%weatherModes.length].id);
  }

  updateWeather(dt,camera) {
    const p=this.getCurrent(), u=this.sky.uniforms;
    const shift=this.transition;
    if (shift) {
      shift.elapsed+=dt;
      const t=THREE.MathUtils.smoothstep(shift.elapsed,0,shift.duration);
      this.precipitation=shift.start+shift.delta*t;
      if(t>=1)this.transition=null;
    }
    // The full-mountain overview needs every line to remain readable.
    const amount=this.precipitation*(1-THREE.MathUtils.smoothstep(camera.position.y,1560,2380));
    u.uSnowfall.value=amount;
    const storm=u.uStormColor.value;
    storm.setHex(p.id==='day'?0xc4d6e4:p.id==='morning'?0xe3c5c1:0x293d57);
    const fog=this.scene.fog;
    fog.color.setHex(p.fogColor).lerp(storm,amount);
    this.syncFogDensity();
    const haze=u.uStormHaze.value;
    haze.set(fog.color.r,fog.color.g,fog.color.b,fog.density);
    this.sunLight.intensity=p.sunIntensity*(1-.63*amount);
    this.hemiLight.intensity=p.hemiIntensity*(1+.61*amount);
    this.starfield.visible=p.id==='night'&&amount<.98;
    this.starfield.material.opacity=.92*(1-amount);
    return amount;
  }

  syncFogDensity() {
    const p = this.getCurrent();
    const amount = this.sky.uniforms.uSnowfall.value;
    this.scene.fog.density = this.getBaseFogDensity()*p.fogScale+.001415*amount*amount;
  }
}
