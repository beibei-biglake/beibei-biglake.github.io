import * as THREE from '../vendor/three.module.min.js';

// Paint both sides into one sheet. Leave a white gutter between the two
// prints for the untextured edges and end caps. Dimensions in design units.
const prints=new Map();
export function deckArt(ski) {
  if(prints.has(ski))return prints.get(ski);
  if(typeof document==='undefined')return null;
  const canvas = document.createElement('canvas');
  canvas.width = ski ? 512 : 1024;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d');
  const white = '#f1fbff', ink = '#081c35', navy = '#163954';
  const [sun, glow, mid, light, shadow] = ski
    ? ['#35efdc','#a7fff1','#047caa','#80d6eb','#125387']
    : ['#fa4b2a','#ffd054','#c7223a','#ffe6b0','#812246'];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  function shape(color, ...points) {
    ctx.beginPath();
    for (const [x,y] of points) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.fill();
  }

  function print(x,y,w,h,text,color) {
    ctx.save();
    ctx.font='italic 900 120px Arial, sans-serif';
    ctx.textBaseline='alphabetic';
    ctx.fillStyle=color;
    ctx.translate(x,y);
    ctx.scale(w / ctx.measureText(text).width, h / 86);
    ctx.fillText(text,0,0);
    ctx.restore();
  }

  function plate(start, top, bottom) {
    const gradient = ctx.createLinearGradient(0,0,0,1024);
    gradient.addColorStop(0,top);
    gradient.addColorStop(1,bottom);
    ctx.save();
    ctx.translate(canvas.width*start,0);
    ctx.scale(canvas.width*.48/256, 2);
    ctx.beginPath();
    ctx.rect(0,0,256,1024);
    ctx.clip();
    ctx.fillStyle=gradient;
    ctx.fillRect(0,0,256,1024);
  }

  function traces(x,y,w,h,c) {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(w,h);
    ctx.strokeStyle=c;
    ctx.lineWidth=1.35;
    ctx.globalAlpha=.27;
    for(let i=0;i<33;i++) {
      ctx.beginPath();
      for(let j=0;j<=100;j++) {
        const a=2*Math.PI*j/100;
        const r=13+i*9+4*Math.sin(4*a+.29*i)+7*Math.cos(3*a)+10*Math.sin(2*a-.54*i);
        ctx.lineTo(r*Math.cos(a), r*Math.sin(a));
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function mark(y) {
    shape(white, [63,y+22],[110,y-16],[131,y+1],[151,y-10],[194,y+22],
      [177,y+22],[150,y+2],[130,y+16],[110,y-4],[81,y+22]);
    shape(sun, [93,y+22],[110,y+6],[129,y+22]);
    ctx.fillStyle=glow;
    ctx.beginPath();
    ctx.ellipse(174,y-9,8,ski?3.2:6,0,0,2*Math.PI);
    ctx.fill();
  }

  plate(0,ink,navy);
  traces(48,536,1,1.23,light);
  // Dawn behind the peak of Nanlou. The shaded faces tie the two suits'
  // very different palettes together from the usual low chase angle.
  const sky=ctx.createLinearGradient(0,0,0,173);
  sky.addColorStop(0,shadow);
  sky.addColorStop(.57,sun);
  sky.addColorStop(1,glow);
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,256,172);
  ctx.fillStyle=glow;
  ctx.beginPath();
  ctx.ellipse(102,75,54,ski?22:42,0,0,2*Math.PI);
  ctx.fill();
  shape(mid,[0,115],[39,93],[72,108],[98,96],[171,112],[220,79],[256,94],[256,172],[0,172]);
  shape(white,[0,137],[51,101],[70,107],[82,116],[126,72],[147,66],[164,49],
    [180,68],[190,73],[202,89],[256,124],[256,178],[0,178]);
  shape(light,[22,145],[51,101],[82,129],[146,168],[0,178]);
  shape(shadow,[0,138],[42,121],[55,118],[82,134],[106,112],[122,90],[138,89],[160,59],
    [135,110],[168,93],[178,112],[202,106],[221,114],[256,137],[256,179],[0,179]);
  shape(navy,[164,49],[180,68],[190,73],[202,89],[256,124],[256,148],[220,123],[171,93],[184,112],[167,96],[152,98]);
  shape(ink,[0,151],[35,137],[69,139],[86,148],[134,116],[173,132],[209,117],
    [256,156],[256,191],[0,278]);
  print(26,196,197,28,'BEIDAHU',white);
  print(76,216,97,10,'1404.8 M',light);
  shape(sun,[0,240],[256,201],[256,208],[0,256]);
  shape(white,[0,264],[256,213],[256,217],[0,269]);
  shape(shadow,[0,469],[256,366],[256,492],[0,610]);
  shape(sun,[0,517],[256,406],[256,447],[0,555]);
  shape(ink,[0,571],[256,462],[256,532],[0,641]);
  shape(glow,[0,623],[256,517],[256,529],[0,636]);
  mark(513);
  // Alpine tree line facing back up the run.
  ctx.save();
  ctx.translate(256,1024);
  ctx.rotate(Math.PI);
  ctx.fillStyle=sun;
  ctx.fillRect(0,0,256,127);
  shape(mid,[0,58],[184,111],[256,56],[256,126],[0,126]);
  shape(ink,[0,104],[256,123],[256,199],[0,199]);
  for(let i=0;i<29;i++) {
    const x=i*9, y=89+.072*x+10*Math.sin(i*4.43)+13*Math.sin(i*.308);
    shape(ink,[x-10,131],[x,y],[x+10,131]);
  }
  for(const y of [149,169]) shape(white,[0,y],[132,y+21],[256,y],[256,y+6],[132,y+30],[0,y+6]);
  ctx.restore();
  print(28,984,183,35,'1404.8',ink);
  ctx.restore();

  // High contrast sintered base, legible during a grab or a tail press.
  plate(.52,shadow,sun);
  traces(196,680,1.14,1.6,white);
  shape(ink,[0,0],[256,0],[256,128],[0,264]);
  shape(glow,[0,251],[256,121],[256,133],[0,263]);
  shape(ink,[0,933],[256,826],[256,1024],[0,1024]);
  shape(glow,[0,909],[256,801],[256,813],[0,924]);
  ctx.save();
  ctx.translate(178,850);
  ctx.rotate(-Math.PI*.5);
  print(0,0,661,115,'BEIDAHU',white);
  ctx.restore();
  mark(93);
  mark(957);
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  prints.set(ski,texture);
  return texture;
}
