import * as T from '../vendor/three.module.min.js';
import {timber,steel,frost,light,interior,stone,copper} from './resort-mesh.js';

export const iron=steel(0x253442),ash=timber(0x955531),char=timber(0x50301f);
export const fir=timber(0xc18449), brass=copper(0xc9974c);
const pale=light(0xffcf82);

// An irregular snow blanket with a rolled lip along the bargeboards.
// The horizontal ridge is the local Z axis. Eaves run parallel to it.
function roofSnow(m,w,d,eave,rise,thickness,variation){
  const geo=new T.BoxGeometry(w*2,thickness,d*2,32,3,20);
  const p=geo.attributes.position;
  const profile=(x,z)=>{
    const edge=Math.min(w-Math.abs(x),d-Math.abs(z));
    const fold=.1*Math.sin(z*1.9+x*.27)+.083*Math.sin(x*2.78-z*.48);
    const wind=.33*Math.sin(z*1.7+variation)+fold+.36*Math.cos(x*1.01+z*.3);
    const drip=(1-T.MathUtils.smoothstep(edge,0,.72))*(.36+wind*.52);
    return [wind,drip];
  };
  for(let i=0;i<p.count;i++){
    let x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const [wind,drip]=profile(x,z);
    const a=y/thickness+.5;
    const rounded=Math.sin(a*Math.PI);
    const ex=T.MathUtils.smoothstep(Math.abs(x),w*.77,w);
    const ez=T.MathUtils.smoothstep(Math.abs(z),d*.8,d);
    const yy=eave+rise*(1-Math.sqrt(x*x+.051)/w)+y+.5*thickness;
    p.setXYZ(i,x+Math.sign(x)*ex*(rounded*.124+wind*.125),
       yy+thickness*(wind*.27*a-drip*.48-.04),
       z+Math.sign(z)*ez*(rounded*.123+wind*.155));
  }
  geo.computeVertexNormals();
  m.shape(geo,frost);
}

export function gable(m,x,z,span,length,eave,rise,{snow=.34,icicles=true,paint=char}={}){
  const w=span*.5,d=length*.5;
  const high=eave+rise;
  m.at(x,0,z,0,()=>{
    const len=Math.hypot(w,rise),theta=Math.atan2(rise,w);
    for(const side of [-1,1]){
      m.box(side*w*.5,eave+rise*.5-.113,0,len+.1,.237,d*2,iron,0,0,-side*theta);
      m.box(side*w*.5,eave+rise*.5-.262,0,len+.02,.108,d*2-.14,paint,0,0,-side*theta);
      m.box(side*(w-.08),eave-.186,0,.192,.43,2*d+.36,paint);
      m.box(side*(w+.043),eave-.07,0,.08,.135,2*d+.4,iron);
      for(const end of [-1,1]){
        const f=(d+.015)*end;
        m.beam([0,high-.27,f],[side*w,eave-.27,f],.43,.21,paint);
        m.beam([0,high-.18,f+end*.11],[side*w,eave-.18,f+end*.11],.085,.053,timber(0xd29b64));
        m.beam([0,high-.025,f+end*.16],[side*w,eave-.025,f+end*.16],.145,.125,iron);
      }
      const count=Math.ceil(length/.81);
      for(let i=0;i<=count;i++){
        const f=-d+.24+(2*d-.48)*i/count;
        m.beam([side*(w-1.52),eave-.454+rise*1.52/w,f],[side*(w-.18),eave-.454+rise*.18/w,f],.182,.154,ash);
        if(icicles)for(let j=0;j<4;j++){
          const size=m.random(.075,.44);
          m.post(side*(w+.08),eave-.07-size*.5,f+m.random(-.29,.29),.002,size,0xaac7dd,14,5);
        }
      }
    }
    roofSnow(m,w+.1,d+.25,eave+.019,rise,snow,m.random(0,6));
  });
}

export function brickwork(m,x,z,width,bottom,top,depth=.16,block=.89){
  const palette=[0x716962,0x83796b,0x928372,0x615d58,0x948271,0x645b55,0xa3917a];
  m.box(x,(top+bottom)*.5,z-depth*.44,width,top-bottom,.087,stone(0x403e3c));
  const n=Math.ceil((top-bottom)/.32),h=(top-bottom)/n;
  for(let j=0;j<n;j++){
    let a=-width*.5;
    while(a<width*.5-.01){
      const b=Math.min(width*.5,a+block*m.random(.57,1.32));
      const right=width*.5-b<.24?width*.5:b;
      const c=palette[Math.floor(m.random(0,palette.length))];
      m.box(x+(a+right)*.5,bottom+h*(j+.5),z+m.random(-.012,.016),
        right-a-.018,h-.018,depth,stone(c));
      a=right;
    }
  }
}

// Recess the panes behind a real perimeter frame and intermediate mullions.
export function windowBay(m,x,y,z,w,h,panes=3,transom=.7,frame=iron,bar=.068){
  m.pane(x,y,z,w-.02,h-.02);
  for(let j=0;j<=panes;j++){
    const outer=j===0||j===panes;
    m.box(x+w*(j/panes-.5),y,z+.024,bar*(outer?1.34:1),h+.074,outer ? .207:.124,frame);
  }
  for(const edge of [-1,1]){
    m.box(x,y+edge*h*.5,z+.056,w+.08,bar*1.41,.214,frame);
  }
  if(transom>0)m.box(x,y+h*(transom-.5),z+.047,w+.02,bar,.128,frame);
  m.box(x,y-h*.5-.09,z+.088,w+.21,.102,.317,ash);
}

export function pendant(m,x,y,z,top,r=.26){
  m.post(x,(top+y)*.5,z,.018,top-y,iron,1,6);
  m.post(x,y+.169,z,r*.92,.28,brass,.25,12);
  m.post(x,y+.058,z,r,.115,iron,.9,12);
  m.post(x,y-.019,z,r*.887,.062,pale,.93,12);
  m.ball(x,y-.068,z,.077,.101,.077,light(0xffe39e));
  m.glow(x,y-.13,z+.035,1.69,1.05);
}

export function lantern(m,x,y,z,r=.104){
  const size=r*5.2;
  m.box(x,y+.19,z-.136,.084,.074,.36,iron);
  m.post(x,y,z,r,size,pale,1,8);
  m.post(x,y+size*.58,z,r*1.66,.124,iron,.32,8);
  m.post(x,y-size*.55,z,r*1.26,.081,iron,1,8);
  for(const dx of [-1,1])m.box(x+dx*r*.77,y,z+r*.64,.021,size,.021,iron);
  m.glow(x,y,z+r*1.15,size*4.75,1.04);
}

export function railing(m,x,y,z,width,{height=1.01,panel=1.4,fill=true,dusted=true}={}){
  const count=Math.ceil(width/panel);
  for(let i=0;i<=count;i++){
    const a=x-width*.5+i*width/count;
    m.box(a,y+height*.5,z,.122,height+.121,.128,char);
    m.box(a,y+height+.049,z,.17,.09,.174,iron);
    if(dusted)m.ball(a,y+height+.11,z,.112,.064,.117);
    if(i===count||!fill)continue;
    const f=a+width*.5/count;
    for(const side of [-1,1]){
      m.beam([f-side*(width*.5/count-.046),y+.135,z+side*.023],
        [f+side*(width*.5/count-.046),y+height-.067,z+side*.023],.062,.056,ash);
    }
  }
  m.box(x,y+height-.033,z,width+.14,.089,.15,ash);
  m.box(x,y+.125,z,width+.14,.072,.092,iron);
  if(dusted)m.box(x,y+height+.043,z,width+.127,.064,.153,frost);
}

export function counter(m,x,y,z,w){
  m.box(x,y+.541,z,w,1.082,.693,interior(0x9b5739));
  m.box(x,y+1.104,z,w+.18,.109,.92,interior(0xf4c28b));
  m.box(x,y+.949,z+.365,w,.056,.043,light(0xffad54));
  for(let i=0;i<Math.floor(w/.185);i++)m.box(x-w*.5+i*.185,y+.456,z+.366,.047,.887,.068,char);
  for(let j=0;j<5;j++){
    const a=x+w*(.5-m.random(.146,.819));
    m.post(a,y+1.232,z+.187,.062,.15,interior(0xfff8dd),1.16,8);
  }
}
