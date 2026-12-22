// Generate a pair of needle sprays from the branch skeleton down to each
// individual needle. Baked coverage is used only for the ends of 3D boughs.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { forestRandom } from '../sim/js/rime-trees.js';
const width=384, height=512;
const out=Buffer.alloc(width*2*height*4);
const mix=(a,b,t)=>a+(b-a)*t;
const blend=(a,b,t)=>a.map((v,i)=>mix(v,b[i],t));
const frost=[227,244,255], evergreen=[34,68,60];
for(let species=0;species<2;species++){
  const rnd=forestRandom(1384+species*2451);
  const depths=new Float32Array(width*height).fill(-256);
  // Tapered strokes with one pixel of analytic coverage at their edges.
  function stroke(a,b,r0,r1,colour,tip=colour){
    const [x,y,z]=a;
    const dx=b[0]-x,dy=b[1]-y,dz=b[2]-z;
    const norm=1/Math.max(1,dx*dx+dy*dy);
    const pad=Math.max(r0,r1)+1;
    const y0=Math.max(2,Math.floor(Math.min(y,b[1])-pad)),y1=Math.min(height-3,Math.ceil(Math.max(y,b[1])+pad));
    const x0=Math.max(2,Math.floor(Math.min(x,b[0])-pad)),x1=Math.min(width-3,Math.ceil(Math.max(x,b[0])+pad));
    for(let v=y0;v<=y1;v++)for(let u=x0;u<=x1;u++){
      const t=Math.min(1,Math.max(0,((u-x)*dx+(v-y)*dy)*norm));
      const d2=(x+t*dx-u)**2+(y+t*dy-v)**2;
      const radius=mix(r0,r1,t);
      if(d2>(radius+.5)**2)continue;
      const index=v*width+u,k=((height-1-v)*(width*2)+species*width+u)*4;
      const alpha=Math.min(1,radius+.5-Math.sqrt(d2));
      const depth=z+t*dz+Math.sqrt(Math.max(0,radius**2-d2));
      if(depth<depths[index])continue;
      depths[index]=depth;
      const behind=(1-alpha)*out[k+3]/255;
      const reflection=1-.17*Math.min(1,d2/Math.max(radius**2,.01));
      for(let ch=0;ch<3;ch++){
        out[k+ch]=Math.min(255,(alpha*reflection*mix(colour[ch],tip[ch],t)+behind*out[k+ch])/(alpha+behind));
      }
      out[k+3]=Math.round(255*(alpha+behind));
    }
  }
  function shoot(a,b,strength,depth=0){
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const len=Math.hypot(a[0]-b[0],a[1]-b[1]);
    const count=Math.floor(len*(depth===0 ? .70 : 1.28));
    const base=blend(evergreen,[80,123,102],rnd(0,.48));
    const r=depth===0?5:2;
    stroke(a,b,r,.8,[82,61,40],base);
    for(let i=0;i<count;i++){
      const u=(i+rnd())/count;
      const p=a.map((x,j)=>mix(x,b[j],u));
      const dir=angle+(i%2?-1:1)*rnd(.42,1.4)*(1.12-u*.47);
      const reach=rnd(9,31)*(1-.44*u);
      const q=[p[0]+Math.cos(dir)*reach,p[1]+Math.sin(dir)*reach,p[2]+rnd(-8,9)];
      const bright=rnd(.1,1);
      const c=blend([17,50,45],base,bright);
      const ice=blend([112,153,129],frost,strength);
      stroke(p,q,rnd(.85,1.56),.24,c,blend(base,ice,rnd(.13,.91)));
    }
    if(strength>.28){
      const tint=blend([107,143,162],frost,strength);
      for(let k=0;k<len*.36;k++){
        const t=rnd(.04,.91);
        const p=a.map((v,j)=>mix(v,b[j],t)+rnd(-4,4));
        p[2]+=6.5;
        stroke(p,[p[0]+rnd(-4,4),p[1]+rnd(3,10),p[2]+1],rnd(.7,6)*strength,1,tint,frost);
      }
    }
  }
  const tip=466;
  const spine=u=>[width*.5+7*Math.sin(.44+u*5),11+tip*u,3*Math.sin(u*5)];
  const n=species?25:19;
  for(let i=0;i<n;i++){
    const side=i%2===0?1:-1;
    const u=(i+rnd(.25,.69))/n*.86+.036;
    const start=spine(u);
    const arc=(1-u)**.7;
    const end=[start[0]+side*rnd(110,164)*arc,start[1]+rnd(80,179)*arc,start[2]+rnd(-22,9)];
    const c=rnd(.07,.81)*(species ? .6 : 1.28);
    shoot(start,end,c,1);
    for(const sign of [-1,1]){
      const join=start.map((v,j)=>mix(v,end[j],rnd(.36,.55)));
      shoot(join,[join[0]+side*rnd(35,74)*arc,join[1]+(sign===1?rnd(68,118):rnd(-5,12))*arc,join[2]+rnd(-21,21)],c,2);
    }
  }
  for(let j=0;j<6;j++)shoot(spine(j/6),spine((j+1)/6),species ? .18 : .55);
}
const target=fileURLToPath(new URL('../sim/models/needles.webp',import.meta.url));
execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',width*2+'x'+height,
  '-i','pipe:0','-frames:v','1','-c:v','libwebp','-quality','90','-compression_level','6',target],{input:out});
console.log('Wrote',target);
