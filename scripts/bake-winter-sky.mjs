// Offline, deterministic panorama for the sky shader. Requires FFmpeg (libwebp) only when regenerating this asset.
// R = integrated cloud opacity, G = scattered light, B = high ice cloud.
// March a layer 1.0 to 1.42 units above the observer. Use spherical rays
// so both the cloud volume and high streaks wrap through the meridian.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const W = 3072, H = 384;
const data = Buffer.alloc(H * W * 3);
const clamp = x => Math.min(1, Math.max(0,x));
const smooth = x => x*x*(3-2*x);
const field = new Float32Array(128 ** 3);
let seed = 78653;
for (let i=0; i<field.length; i++) {
  seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
  field[i] = seed / 4294967296;
}
function noise(x,y,z) {
  const a = Math.floor(x), b = Math.floor(y), c = Math.floor(z);
  const u = smooth(x-a), v = smooth(y-b), w = smooth(z-c);
  const x1 = a&127, x2 = (a+1)&127, y1 = (b&127)<<7, y2 = ((b+1)&127)<<7;
  const z1 = (c&127)<<14, z2 = ((c+1)&127)<<14;
  const p = (field[z1+y1+x1]*(1-u)+field[z1+y1+x2]*u)*(1-v)
          + (field[z1+y2+x1]*(1-u)+field[z1+y2+x2]*u)*v;
  const q = (field[z2+y1+x1]*(1-u)+field[z2+y1+x2]*u)*(1-v)
          + (field[z2+y2+x1]*(1-u)+field[z2+y2+x2]*u)*v;
  return p*(1-w)+q*w;
}

function density(x,y,z,details) {
  if (y >= 1 || y <= 0) return 0;
  const h = y*.95+11;
  const shape = .57*noise(x*.69+6, h*.52, z*.69)
              + .27*noise(x*1.84, h*1.23, z*1.84)
              + .16*noise(x*4.3, h*2.45, z*4.3);
  const d = shape - .546 - .27*(y-.33)**2 - .038/(.12+8*y);
  if (d<-.055) return 0;
  const fine = details
    ? .077*noise(x*11.2,h*6.5,z*11.2)+.038*noise(x*28,h*13,z*28)+.02*noise(x*61,h*33,z*61)-.0675
    : 0;
  return clamp((d+fine)*6.8)*smooth(clamp(y*10));
}

function sample(x,z,tan,jitter) {
  // Integrate front-to-back, shortening the march in opaque interiors.
  const steps = Math.min(112,Math.max(32,Math.ceil(9/tan)));
  let transmission=1, luminance=0;
  const length = Math.hypot(1,1/tan)*.42/steps;
  for (let i=0; i<steps && transmission>.009; i++) {
    const y = (i+jitter)/steps, s = (1+y*.42)/tan;
    const X = s*x, Z = s*z;
    const d = density(X,y,Z,true);
    if (d===0) continue;
    const shade = density(X+.12,y+.114,Z-.051,false)
                + density(X+.39,y+.36,Z-.16,false)*.72;
    const energy = .10+.35*y+.64*Math.exp(-shade*3.15);
    const a = 1 - Math.exp(-length*d*10);
    luminance += transmission*a*energy;
    transmission *= (1-a);
  }
  return [1-transmission, luminance];
}

for (let col=0; col<W; col++) {
  // THREE.SphereGeometry uses -cos(phi), sin(phi) in the XZ plane.
  const angle = (col+.5)/W*Math.PI*2;
  const x = -Math.cos(angle), z = Math.sin(angle);
  for (let row=0; row<H; row++) {
    const el = (H-row-.5)/H*Math.PI/4;
    const t = Math.tan(Math.max(.026,el));
    const [a,lit] = sample(x,z,t,.5);
    // Stretch and curl the high ice layer along a prevailing wind.
    const b = el*15 + noise(x*4,z*4,el*7)*.88 + .34*Math.sin(angle*11);
    const veil = .46*noise(x*4.1,z*4.1,b)
               + .30*noise(x*7.2,z*7.2,b*3.15)
               + .16*noise(x*17,z*17,b*7.4)
               + .08*noise(x*32,z*32,b*14);
    const k = (row*W+col)*3;
    data[k] = Math.round(255*clamp(a));
    data[k+1] = Math.round(255*clamp(lit));
    data[k+2] = Math.round(255*smooth(clamp((veil-.39)*2.35)));
  }
}

const target = fileURLToPath(new URL('../sim/models/winter-sky.webp', import.meta.url));
execFileSync('ffmpeg', [
  '-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',W+'x'+H,
  '-i','pipe:0','-frames:v','1','-c:v','libwebp','-quality','91','-compression_level','6',target,
], {input:data});
console.log('Winter sky baked',W,H,target);
