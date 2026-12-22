// node scripts/check-weather.mjs — compare the CPU footprint from the bake
// against an independent ray integration with the game's actual sun vectors.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as T from '../sim/vendor/three.module.min.js';
import {ATMOSPHERE_PRESETS} from '../sim/js/atmosphere.js';
import {unpackWeather,layer} from '../sim/js/weather-volume.js';
import {createMountainLight} from '../sim/js/mountain-light.js';

const model=name=>readFileSync(new URL('../sim/models/'+name,import.meta.url));
const bytes=gunzipSync(model('winter-air.bin'));
assert.throws(()=>unpackWeather(bytes.subarray(0,bytes.length-4)));
const {slab,detail,projection}=unpackWeather(bytes);
const {width:n,depth:h,data}=slab.image;
assert.equal(n,256);
assert.equal(h,40);
assert.equal(projection.image.data.length,4*n*n);
for(const texture of [slab,detail,projection]){
  assert.equal(texture.wrapS,T.RepeatWrapping);
  assert.equal(texture.wrapT,T.RepeatWrapping);
  assert.equal(texture.flipY,false);
  assert.equal(texture.magFilter,T.LinearFilter);
}
assert.equal(slab.wrapR,T.ClampToEdgeWrapping);
assert.equal(detail.wrapR,T.RepeatWrapping);
assert.equal(detail.image.data.length,72**3);
assert.equal(detail.format,T.RedFormat);
const row=4*n*n;
let total=0,occupied=0;
for(let i=0;i<data.length;i+=4){
  const rho=data[i];
  if(rho){
    assert.ok(i>=row&&i<data.length-row);
    total+=rho;occupied++;
  }
  if(data[i+1]>rho||data[i+2]>rho||data[i+3]>rho)assert.fail('Light is not premultiplied');
}
assert.ok(occupied>n*n*h*.12&&occupied<n*n*h*.33);
const mean=total/(n*n*h*255);
assert.ok(mean>.04&&mean<.14);
function density(x,z,k){
  const i=Math.floor(x),j=Math.floor(z);
  const u=x-i,v=z-j;
  function read(a,b){return data[4*(k*n*n+((b+n)%n)*n+(a+n)%n)]/255}
  return (read(i,j)*(1-u)+read(i+1,j)*u)*(1-v)+(read(i,j+1)*(1-u)+read(i+1,j+1)*u)*v;
}
const weather={uAirField:{value:projection},uCloudSteps:{value:40}};
const light=createMountainLight(null,weather);
assert.equal(light.uniforms.uAirField,weather.uAirField);
assert.equal(createMountainLight().uniforms.uCloudSteps.value,0);
const mist=projection.image.data;
for(const [ch,preset] of ATMOSPHERE_PRESETS.entries()){
  light.setMode(preset);
  assert.equal(light.uniforms.uNight.value,preset.nightFactor);
  if(preset.nightFactor)continue;
  const sun=light.uniforms.uSunVector.value;
  const chord=layer.depth/(h*sun.y);
  const stride=chord*n/layer.period;
  let err=0,count=0,transmission=0,lit=0,shaded=0;
  for(let j=1;j<n;j+=6)for(let i=3;i<n;i+=6){
    let rho=0;
    for(let k=0;k<h;k++){
      const x=i+(k+.5)*stride*sun.x,z=j+(k+.5)*stride*sun.z;
      rho+=density(x,z,k);
    }
    const expected=Math.exp(-rho*chord*.0036*.72);
    const actual=mist[4*(j*n+i)+ch]/255;
    err+=Math.abs(actual-expected);
    transmission+=actual;
    if(actual>.94)lit++;
    if(actual<.13)shaded++;
    count++;
  }
  assert.ok(lit>count*.16&&shaded>count*.053);
  assert.ok(err/count<.04,'Projection and sky are out of alignment');
  console.log(preset.id,count,'rays, transmission', (transmission/count).toFixed(3),
    'mean absolute error incl. penumbra',(err/count).toFixed(4));
}
const air=model('airlight.png');
assert.equal(air.readUInt32BE(16),257);
assert.equal(air.readUInt32BE(20),258);
assert.equal(model('cirrus.webp').toString('ascii',8,12),'WEBP');
console.log('Weather OK',occupied,'cloud voxels, mean optical density',mean.toFixed(4));
