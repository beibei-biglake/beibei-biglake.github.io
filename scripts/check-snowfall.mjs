import assert from 'node:assert/strict';
import * as T from '../sim/vendor/three.module.min.js';
import {AtmosphereController,ATMOSPHERE_PRESETS} from '../sim/js/atmosphere.js';
import {createMountainLight} from '../sim/js/mountain-light.js';
import {weatherModes,createSnowfall} from '../sim/js/falling-snow.js';

// Use actual lighting and weather methods, omitting the DOM atlas loader.
const sky={uniforms:{
  uSnowfall:{value:0},uStormColor:{value:new T.Color()},uStormHaze:{value:new T.Vector4()},
},apply(){}};
const scene=new T.Scene(),camera=new T.PerspectiveCamera();
scene.fog=new T.FogExp2();
scene.background=new T.Color();
const env=Object.assign(Object.create(AtmosphereController.prototype),{
  scene,sky,currentIdx:0,renderer:{},sunLight:new T.DirectionalLight(),hemiLight:new T.HemisphereLight(),
  fillLight:new T.DirectionalLight(),sunDirRef:new T.Vector3(),weather:weatherModes[0],
  starfield:{material:{}},getBaseFogDensity:()=>.000095,precipitation:0,
});
const {uniforms}=createMountainLight(null,sky.uniforms);
const snow=createSnowfall(scene,uniforms,sky.uniforms);
const weather=snow.field.material.uniforms;
assert.equal(snow.field.visible,false);
assert.equal(weather.uSnowfall,uniforms.uSnowfall);
assert.equal(weather.uNight,uniforms.uNight);
assert.equal(weather.uPisteLighting,uniforms.uPisteLighting);
const move=(dt,segments=128)=>{
  const amount=env.updateWeather(dt,camera);
  assert.ok(Number.isFinite(amount)&&amount>=0&&amount<=1);
  snow.update(dt,camera,segments,amount);
  assert.equal(snow.field.visible,amount>.003);
  return amount;
};
let steps=0;
for(const preset of ATMOSPHERE_PRESETS){
  env.setMode(preset.id);
  camera.position.set(-1094,1208,1487);
  assert.equal(move(0),0);
  const base=scene.fog.density;
  assert.equal(scene.fog.color.getHex(),preset.fogColor);
  assert.equal(env.starfield.visible,preset.id==='night');
  for(const hz of [24,30,60,144]){
    let now=0;
    for(const mode of [weatherModes[1],weatherModes[2],weatherModes[0]]){
      assert.equal(env.cycleWeather().id,mode.id);
      for(let i=0;i<2*hz;i++){
        const next=move(1/hz);
        assert.ok(Math.abs(next-mode.amount)<=Math.abs(now-mode.amount)+1e-7);
        assert.ok(Math.abs(next-now)<=1.6/hz);
        now=next;
        steps++;
      }
      assert.equal(now,mode.amount);
      assert.equal(env.getCurrent().id,preset.id);
      if(now===1){
        assert.ok(scene.fog.density>base*9);
        assert.equal(env.starfield.visible,false);
        camera.position.y=2580;
        assert.equal(move(0),0);
        assert.equal(scene.fog.density,base);
        assert.equal(env.weather.id,'snow');
        camera.position.y=1150;
        assert.equal(move(0),1);
      }
    }
    assert.equal(scene.fog.density,base);
    assert.equal(env.sunLight.intensity,preset.sunIntensity);
    assert.equal(env.hemiLight.intensity,preset.hemiIntensity);
  }
}
env.setWeather('snow');
let amount=move(.32);
env.setWeather('flurry');
assert.equal(move(0),amount);
env.setWeather('clear');
assert.equal(move(0),amount);
assert.equal(move(2),0);
env.setWeather('snow',true);
const counts=[];
for(const seg of [32,48,64,128]){
  move(.1,seg);
  const geo=snow.field.geometry;
  counts.push(geo.instanceCount);
  assert.ok(geo.instanceCount<=geo.attributes.initial.count);
}
assert.equal(counts.length,new Set(counts).size);
assert.deepEqual(counts,counts.slice().sort((a,b)=>a-b));
const start=weather.uTravel.value.clone();
for(let i=0;i<60;i++){camera.position.z-=.4;move(1/60)}
assert.ok(start.distanceTo(weather.uTravel.value)>1);
assert.ok(Math.abs(weather.uCameraSpeed.value.z+24)<.01);
camera.position.z+=300;
move(1/60);
assert.equal(weather.uCameraSpeed.value.length(),0);
const fixed=weather.uTravel.value.clone();
move(0);
assert.ok(fixed.equals(weather.uTravel.value));
console.log('Snowfall passed',steps,'transition frames, independent light presets, overview and camera cuts, tier counts',counts);
