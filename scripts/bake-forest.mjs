// Orthographic views from the same 3D trees used in the near pass. Bake with
// node scripts/bake-forest.mjs and FFmpeg (libwebp). No runtime dependency.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { growTree, TREE_SPECIES, forestRandom } from '../sim/js/rime-trees.js';

const ss=4, tileW=192, tileH=304;
const width=tileW*(TREE_SPECIES.length+3), height=tileH*2;
const pixels=Buffer.alloc(width*height*4);
const w=tileW*ss, h=tileH*ss;
const zbuffer=new Float32Array(w*h);
const rgb=new Float32Array(w*h*3);
const clamp=x=>Math.min(1,Math.max(0,x));
function raster(geometry,view,group=false,x0=0,z0=0,angle=0,scale=1) {
  const {position:p,color:c,normal:n}=geometry.attributes;
  const ca=Math.cos(angle),sa=Math.sin(angle);
  const v=new Float32Array(p.count*6);
  for(let i=0;i<p.count;i++){
    const k=6*i;
    const wx=x0+scale*(ca*p.getX(i)+sa*p.getZ(i));
    const wz=z0+scale*(ca*p.getZ(i)-sa*p.getX(i));
    const x=view?wz:wx,z=view?-wx:wz;
    v[k]=(x/(group?28:14)+.5)*w;
    v[k+1]=(20-scale*p.getY(i)+.075*z)*h/22;
    v[k+2]=z;
    const sky=clamp(.5+.5*n.getY(i));
    const light=(group ? .75+.022*z : 1)*(.40+.71*sky+.15*clamp(z*.5))*(.66+.36*clamp(p.getY(i)/13));
    v[k+3]=light*c.getX(i);
    v[k+4]=light*c.getY(i);
    v[k+5]=light*c.getZ(i);
  }
  const idx=geometry.index.array;
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]*6,b=idx[i+1]*6,d=idx[i+2]*6;
    const xA=v[a], xB=v[b], xD=v[d], yA=v[a+1], yB=v[b+1],yD=v[d+1];
    const det=(xB-xA)*(yD-yA)-(xD-xA)*(yB-yA);
    if(det>=-1e-6)continue;
    const x0=Math.max(0,Math.floor(Math.min(xA,xB,xD)));
    const x1=Math.min(w-1,Math.ceil(Math.max(xA,xB,xD)));
    const y0=Math.max(0,Math.floor(Math.min(yA,yB,yD)));
    const y1=Math.min(h-1,Math.ceil(Math.max(yA,yB,yD)));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const s=((x+.5-xA)*(yD-yA)-(y+.5-yA)*(xD-xA))/det;
      const t=((y+.5-yA)*(xB-xA)-(x+.5-xA)*(yB-yA))/det;
      if(s<0||t<0||t+s>1)continue;
      const at=y*w+x;
      const z=v[a+2]*(1-s-t)+v[b+2]*s+v[d+2]*t;
      if(z<zbuffer[at])continue;
      zbuffer[at]=z;
      for(let ch=0;ch<3;ch++) rgb[at*3+ch]=v[a+3+ch]*(1-s-t)+v[b+3+ch]*s+v[d+3+ch]*t;
    }
  }
}
function write(index,view){
  let area=0;
  for(let y=0;y<tileH;y++)for(let x=0;x<tileW;x++){
    const out=((view*tileH+y)*width+index*tileW+x)*4;
    let n=0,r=0,g=0,b=0;
    for(let j=0;j<ss;j++)for(let i=0;i<ss;i++){
      const at=(y*ss+j)*w+x*ss+i;
      if(zbuffer[at]===-100)continue;
      r+=rgb[at*3];g+=rgb[at*3+1];b+=rgb[at*3+2];n++;
    }
    if(!n)continue;
    const encode=sum=>Math.round(255*clamp((sum/n)**.46));
    pixels[out]=encode(r);pixels[out+1]=encode(g);pixels[out+2]=encode(b);
    pixels[out+3]=Math.round(255*n/(ss*ss));
    area+=n;
  }
  if(area<.012*w*h || area>.76*w*h)throw Error('Invalid projected cover for '+index);
}
const models=TREE_SPECIES.map((_,i)=>growTree(i,true));
const stands=[[0,2,1,3,1,0,0],[4,3,4,3,2,4,0],[1,3,0,2,0,1,4,3,0,2]];
for (const [i,g] of models.entries()){
  for (let view=0;view<2;view++){
    zbuffer.fill(-100);
    raster(g,view);
    write(i,view);
  }
  console.log(g.name,g.index.count/3,'triangles');
}
// The next three columns represent scattered stands. Depth-test all limbs,
// retaining the spaces between neighbours when projected from either side.
for(const [i,species] of stands.entries()){
  for(let view=0;view<2;view++){
    zbuffer.fill(-100);
    const random=forestRandom(8936+i*7919);
    for(const [k,model] of species.entries()){
      const a=k*2.39996+i;
      const d=9.7*Math.sqrt(k/species.length);
      raster(models[model],view,true,d*Math.cos(a),d*Math.sin(a),random(0,6.28),random(.61,1.02));
    }
    write(5+i,view);
  }
}
for(const model of models)model.dispose();
const dest=fileURLToPath(new URL('../sim/models/forest-crowns.webp',import.meta.url));
execFileSync('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,
  '-i','pipe:0','-frames:v','1','-c:v','libwebp','-quality','91','-compression_level','6',dest],{input:pixels});
console.log('Baked',width,height,dest);
