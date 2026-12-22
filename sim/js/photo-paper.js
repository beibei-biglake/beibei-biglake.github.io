const family='"Microsoft YaHei", "PingFang SC", system-ui, sans-serif';

// Compose at the output size. The sheet, grid and interaction hints are
// DOM siblings of this canvas and can never appear in an exported PNG.
export function drawPhoto(ctx,image,stamp,meta){
  const {width:w,height:h}=image;
  if(ctx.canvas.width!==w||ctx.canvas.height!==h){
    ctx.canvas.width=w;
    ctx.canvas.height=h;
  }
  ctx.drawImage(image,0,0);
  if(!stamp)return;
  const portrait=w/h<.88;
  const s=Math.min(w/780,h/625);
  const scale=portrait?w/710:Math.min(w/900,h/528);
  const pad=(portrait?35:31)*scale;
  const fade=ctx.createLinearGradient(0,h-(portrait?240:146)*scale,0,h);
  fade.addColorStop(0,'rgba(3,15,31,0)');
  fade.addColorStop(1,'rgba(3,15,31,.66)');
  ctx.fillStyle=fade;
  ctx.fillRect(0,0,w,h);
  ctx.save();
  ctx.translate(pad,h-pad);
  ctx.scale(scale,scale);
  ctx.textAlign='left';
  ctx.fillStyle='#fff';
  ctx.font='bold '+(portrait?37:29)+'px '+family;
  const caption=(meta.code?meta.code+'  ':'')+meta.title;
  ctx.fillText(caption,0,portrait?-35:-23,w/scale*(portrait ? .86:.57));
  ctx.font='600 '+(portrait?17:12.5)+'px '+family;
  ctx.fillStyle='#dfedf5';
  const facts=[meta.height+' m',meta.light,meta.weather,meta.detail].filter(Boolean);
  ctx.fillText(facts.join('   /   '),0,0,w/scale*(portrait ? .64:.58));
  ctx.restore();
  ctx.save();
  ctx.translate(w-pad,h-pad);
  ctx.scale(s,s);
  ctx.translate(-116,-47);
  ctx.fillStyle='#ff804b';
  ctx.beginPath();
  for(const x of [3,19]){
    ctx.moveTo(x+11,0);ctx.lineTo(x+21,0);ctx.lineTo(x+10,26);ctx.lineTo(x,26);
  }
  ctx.fill();
  ctx.textAlign='right';
  ctx.fillStyle='#fff';
  ctx.font='850 23px '+family;
  ctx.fillText('北大湖',115,23);
  ctx.font='700 14px Arial, sans-serif';
  ctx.fillText('B E I D A H U',115,46);
  ctx.restore();
}

export function pngBlob(canvas){
  return new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG 编码失败')),'image/png');
  });
}

export function downloadPhoto(blob,name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download=name;
  document.body.append(link);
  try{link.click()}finally{
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),45000);
  }
}
