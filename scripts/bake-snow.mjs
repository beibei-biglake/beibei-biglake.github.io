// Bake a seamless field of old turns in metre space. Store signed height and
// its filtered slopes,
// so grazing light can pick either lip of a cut. Requires ffmpeg with WebP.
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const width=1024, height=2048, pitch=1/28;
const field=new Float32Array(width*height);
const tau=Math.PI*2;
let state=71302711;
const r=(a=0,b=1)=>a+((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)*(b-a);
const exp=x=>Math.exp(-x*x);
const clamp=x=>Math.min(1,Math.max(0,x));

for(let rider=0;rider<29;rider++){
  const pair=r()<.51;
  const wide=r()<.4;
  const drift=r()<.25 ? (r()<.5?1:-1) : 0;
  const runs=wide?1:Math.floor(r(2,5));
  const phase1=r(0,tau),phase2=r(0,tau),phase3=r(0,tau);
  const arc=wide ? r(4.5,9) : r(1.45,4.25);
  const spread=r(.12,.22), offset=r(0,width*pitch), level=r(.23,.92);
  const size=pair?r(.038,.063):r(.066,.126);
  // All oscillators close exactly on the last row, including the paths
  // that traverse a full width of the groomed slope.
  function center(u) {
    return offset+u*drift*width*pitch+arc*Math.sin(phase1+tau*runs*u+.53*Math.sin(phase2+tau*u*2))
        +.63*Math.sin(phase3+tau*u*5)+.043*Math.sin(phase2+tau*u*13);
  }
  for(let y=0;y<height;y++) {
    const u=(y+.5)/height, a=center(u-1/height), b=center(u), c=center(u+1/height);
    const slope=(c-a)/pitch*.5, scale=Math.sqrt(1+slope*slope);
    const bend=Math.min(1,Math.max(-1,(a+c-2*b)/(pitch*pitch)*4/(scale**3)));
    const smear=.5+.5*Math.sin(tau*u*6+phase3);
    const half=size*(1.02-.4*Math.abs(bend)+.53*smear*smear);
    const pressure=level*(.46+.51*Math.abs(bend))*(.84+.16*Math.cos(phase3+tau*8*u))
      *clamp(.86+.6*Math.sin(phase1+tau*u)+.35*Math.cos(phase2+tau*5*u));
    const multi=pair ? 2:1;
    for(let ski=0;ski<multi;ski++){
      const x0=(b+(pair?spread*(ski===0?1:-1)*scale:0))/pitch;
      const support=3.6*half*scale/pitch;
      for(let i=Math.floor(x0-support);i<=Math.ceil(x0+support);i++){
        const v=(i+.5-x0)*pitch/(half*scale);
        const bank=.70*(exp((v-1.25)*1.84)*(.57-.43*bend)+exp((v+1.25)*1.84)*(.57+.43*bend));
        const k=y*width+((i+width*2)%width);
        const profile=(-exp(v*1.19)+bank)*pressure*r(.84,1.14);
        field[k]=Math.min(.7, Math.max(-1.1,field[k]*.73+profile));
      }
    }
  }
}
// Luma stores the cut. Chroma carries the gentler, band-limited slopes.
// Encoding the gradient avoids unstable 2x2 screen derivatives at grazing angles.
const img=new Uint8Array(field.length*3);
const at=(x,y)=>field[(y&(height-1))*width+(x&(width-1))];
for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const k=y*width+x;
  const h=.502+.61*at(x,y);
  const u=.54*(at(x-1,y)-at(x+1,y)),v=.54*(at(x,y-1)-at(x,y+1));
  img[k*3]=Math.round(255*clamp(h+u));
  img[k*3+1]=Math.round(255*clamp(h-u*(.299/.587)-v*(.114/.587)));
  img[k*3+2]=Math.round(255*clamp(h+v));
}
const file=fileURLToPath(new URL('../sim/models/old-turns.webp',import.meta.url));
execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',width+'x'+height,
  '-i','pipe:0','-frames:v','1','-c:v','libwebp','-quality','94','-compression_level','6',file],{input:img});
console.log('Wrote',file);
