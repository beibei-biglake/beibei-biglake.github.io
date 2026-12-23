import {rates,views} from './lift-ride.js';

const clock=sec=>Math.floor(sec/60)+'∶'+String(sec%60).padStart(2,'0');
const $=id=>document.getElementById('ride-'+id);
function put(el,text){if(el.textContent!==text)el.textContent=text;}

export function ridePanel(ride,canvas,atmosphere,actions){
  const progress=$('progress'),bar=$('towers');
  const play=$('play'),rate=$('rate');
  const controls=document.querySelectorAll('[data-ride]');
  const marks=new Map();
  let help=0,lastPlay,clean=false;
  let previous=null,pinch=0;

  function hint(text){
    put($('help'),text);
    $('help').classList.add('is-in');
    help=4.6;
  }
  function clear(value){
    clean=value;
    ride.margin=clean?0:Math.min(1.42,Math.max(.74,679/window.innerHeight));
    document.body.classList.toggle('ride-clean',value);
    if(value){
      document.activeElement?.blur();
      help=0;
      $('help').classList.remove('is-in');
    }
  }
  window.addEventListener('resize',()=>{if(ride.car)clear(clean);});
  function angle(index){
    if(index===ride.mode)ride.resetAngle();else ride.setView(index);
    controls.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.ride===ride.mode)));
  }
  function refresh(dt=0){
    if(!ride.car||clean)return;
    const pos=ride.fraction;
    const remaining=Math.ceil((ride.duration-ride.time)/ride.rate);
    const meter=Math.round(pos*ride.total);
    const status=ride.arrived?'已到上站':(ride.paused?'暂停 ':'剩余 ')+clock(remaining);
    const label=ride.arrived?'重新乘车':ride.paused?'继续乘车':'暂停乘车';
    const sky=atmosphere.getCurrent().shortLabel.split(' ').pop();
    const weather=atmosphere.weather.label;
    if($('weather').textContent!==weather||$('light').textContent!==sky){
      put($('light'),sky);
      put($('weather'),weather);
      $('sun').setAttribute('aria-label','切换时间，当前'+sky);
      $('snow').setAttribute('aria-label','切换降雪，当前'+weather);
    }
    if(help>0){
      help-=dt;
      if(help<=0)$('help').classList.remove('is-in');
    }
    if(lastPlay!==label){
      $('symbol').setAttribute('d',ride.arrived||ride.paused?'M6 3 21 12 6 21z':'M7 4h3v16H7zM14 4h3v16h-3z');
      play.setAttribute('aria-label',label);
      if(ride.arrived){
        const d=ride.route.towers[0].dock;
        hint(d?'已到'+d.title+'　·　'+d.primary+' / '+d.altName:'已到上站，点「上站开滑」出发');
      }
      lastPlay=label;
    }
    put($('time'),status);
    put($('distance'),meter+' m');
    put($('altitude'),'海拔 '+Math.round(ride.car.matrix.elements[13]+1.51)+' m');
    put(rate,ride.rate+'×');
    const value=Math.round(pos*10000);
    if(!ride.scrub&&progress.valueAsNumber!==value)progress.value=value;
    if(meter!==previous){
      progress.setAttribute('aria-valuetext',meter+' 米，共 '+Math.round(ride.total)+' 米');
      bar.style.setProperty('--travel',(pos*100).toFixed(2)+'%');
      previous=meter;
    }
  }
  function open(){
    previous=lastPlay=null;
    document.body.classList.add('is-riding');
    $('screen').hidden=false;
    clear(false);
    put($('line'),ride.route.name);
    put($('place'),ride.station.title.split('·').pop().trim());
    const dock=ride.route.towers[0].dock;
    put($('serial'),String(ride.car.id+1).padStart(2,'0')+(ride.route.chair?' 号椅':' 号厢'));
    const names=ride.route.chair?['外景','座位','前视']:views;
    controls.forEach((b,i)=>{
      put(b,names[i]);
      b.title=names[i]+'  '+(i+1);
    });
    $('alt').hidden=!dock;
    if(dock)put($('alt'),dock.altName);
    put($('ski').querySelector('span'),dock?.primary||'上站开滑');
    bar.replaceChildren();
    for(const distance of ride.saddles){
      const tick=document.createElement('i');
      tick.style.left=100*distance/ride.total+'%';
      bar.appendChild(tick);
    }
    angle(ride.mode);
    hint(matchMedia('(pointer:coarse)').matches?'拖动看风景 · 双指缩放 · 轻触画面收起控制':'拖动环顾 · 滚轮缩放 · C 换机位 · H 隐藏界面');
    refresh();
  }
  function close(){
    clear(false);
    $('screen').hidden=true;
    document.body.classList.remove('is-riding');
    marks.clear();
    pinch=help=0;
  }
  function speed(step=1){
    ride.rate=rates[(rates.indexOf(ride.rate)+step+rates.length)%rates.length];
    refresh();
  }
  function light(){
    actions.sun();
    hint(atmosphere.getCurrent().shortLabel+' · '+atmosphere.weather.label);
  }
  function snow(){
    actions.snow();
    hint(atmosphere.getCurrent().shortLabel+' · '+atmosphere.weather.label);
  }
  function key(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.code==='Tab')return;
    if(e.target?.tagName==='BUTTON'&&e.code==='Enter')return;
    if(e.target===progress&&['Home','End'].includes(e.code))return;
    const arrows=e.code==='ArrowLeft'||e.code==='ArrowRight';
    if(e.repeat&&!arrows)return;
    if(arrows)ride.seek(ride.fraction+(e.code==='ArrowLeft'?-.025:.025));
    else switch(e.code){
      case 'Escape':case 'KeyL':if(clean)clear(false);else actions.exit();break;
      case 'KeyH':case 'KeyP':clear(!clean);break;
      case 'KeyF':snow();break;
      case 'KeyT':light();break;
      case 'Digit1':case 'Digit2':case 'Digit3':angle(+e.code.at(-1)-1);break;
      case 'KeyC':angle(ride.mode+1);break;
      case 'Space':ride.playPause();break;
      case 'KeyR':ride.resetAngle();break;
      case 'ArrowUp':speed();break;
      case 'ArrowDown':speed(-1);break;
      case 'Enter':actions.ski();break;
      default:return;
    }
    e.preventDefault();
    refresh();
  }
  progress.addEventListener('pointerdown',()=>{ride.scrub=true;});
  progress.addEventListener('input',()=>{ride.seek(progress.valueAsNumber/10000);refresh();});
  for(const event of ['pointerup','pointercancel','lostpointercapture','blur']){
    window.addEventListener(event,()=>{ride.scrub=false;});
  }
  controls.forEach(b=>b.addEventListener('click',()=>angle(+b.dataset.ride)));
  play.addEventListener('click',()=>{ride.playPause();refresh();});
  rate.addEventListener('click',()=>speed());
  $('sun').addEventListener('click',light);
  $('snow').addEventListener('click',snow);
  $('close').addEventListener('click',actions.exit);
  $('ski').addEventListener('click',actions.ski);
  $('alt').addEventListener('click',actions.alternate);
  $('clean').addEventListener('click',()=>clear(true));

  function gap(){
    const [a,b]=marks.values();
    return Math.hypot(a.x-b.x,a.y-b.y);
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!ride.car||e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    marks.set(e.pointerId,{x:e.clientX,y:e.clientY,travel:0});
    if(marks.size===2){
      pinch=gap();
      for(const m of marks.values())m.travel=12;
    }
  });
  canvas.addEventListener('pointermove',e=>{
    const m=marks.get(e.pointerId);
    if(!m||!ride.car)return;
    const dx=e.clientX-m.x,dy=e.clientY-m.y;
    m.x=e.clientX;m.y=e.clientY;m.travel+=Math.hypot(dx,dy);
    if(marks.size>1){
      const span=gap();
      if(pinch>4&&span>4)ride.magnify(Math.log(span/pinch));
      pinch=span;
      return;
    }
    const n=Math.max(350,Math.min(canvas.clientWidth,canvas.clientHeight));
    const sign=ride.mode===0?-1:1;
    ride.turn(sign*dx/n,dy/n);
  });
  for(const event of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(event,e=>{
      const m=marks.get(e.pointerId);
      marks.delete(e.pointerId);
      if(event==='pointerup'&&m&&m.travel<5&&ride.car)clear(!clean);
    });
  }
  canvas.addEventListener('wheel',e=>{
    if(!ride.car||e.metaKey||e.ctrlKey)return;
    e.preventDefault();
    ride.magnify(-e.deltaY*(e.deltaMode ? .033 : .00131));
  },{passive:false});
  return {open,refresh,close,key,clear};
}
