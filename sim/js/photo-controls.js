import {formats} from './photo-lens.js';

const $=key=>document.getElementById('photo-'+key);
const n=(v,d=1)=>Number(v.toFixed(d));
const attr=(node,key,value)=>node.setAttribute('aria-'+key,String(value));
function choices(id,labels,fn){
  const group=$(id);
  group.replaceChildren();
  const select=i=>buttons.forEach((b,j)=>attr(b,'pressed',i===j));
  const buttons=labels.map((label,i)=>{
    const button=document.createElement('button');
    button.type='button';
    button.textContent=label;
    button.addEventListener('click',()=>{select(i);fn(i)});
    group.append(button);
    return button;
  });
  return select;
}

export function photoControls(studio,actions){
  const {root,lens}=studio,area=$('area'),plate=$('plate');
  const save=document.getElementById('btn-photo-save');
  const tabs=[...root.querySelectorAll('[data-studio-tab]')];
  const pointers=new Map();
  let moving=false;
  const changed=()=>studio.invalidate();
  const adjust=()=>{lens.index=-1;changed()};
  function chooseTab(tab){
    root.querySelector('.studio-dials').scrollTop=0;
    for(const b of tabs){
      const active=b===tab;
      attr(b,'pressed',active);
      $(b.dataset.studioTab).hidden=!active;
    }
  }
  for(const b of tabs)b.addEventListener('click',()=>chooseTab(b));
  const options={};
  for(const [id,list] of [
    ['format',formats.map(f=>f[0])],['iris',['全清晰','F2.8','F1.4']],
    ['style',['原色','暖调','冰蓝','黑白']],['stamp',['纯图','明信片']],
    ['size',studio.sizes.map(String)],
  ])options[id]=choices(id,list,i=>{studio[id]=i;changed()});
  const focusChoice=choices('subject',['雪镜','雪板','手动'],i=>{
    if(i===2){
      const range=lens.focus;
      lens.focusMode=i;
      lens.focusScale=1;
      lens.prepare(lens.camera.aspect);
      lens.focusScale=Math.max(.25,Math.min(8,range/lens.focus));
    }else{
      lens.focusMode=i;
      lens.focusScale=1;
    }
    changed();
  });
  function pick(i){lens.preset(i);changed()}
  function clean(flag){
    root.classList.toggle('is-clean',flag);
    $('restore').hidden=!flag;
    if(flag)document.activeElement?.blur();
    else $('compare').focus({preventScroll:true});
    studio.resize();
  }
  const hidden=()=>root.classList.contains('is-clean');
  function grid(){
    const lines=$('guides');
    lines.hidden=!lines.hidden;
    attr($('grid'),'pressed',!lines.hidden);
  }
  $('grid').addEventListener('click',grid);
  $('compare').addEventListener('click',()=>clean(true));
  $('reset').addEventListener('click',()=>pick(studio.original));
  save.addEventListener('click',()=>studio.save());
  root.addEventListener('cancel',e=>{
    e.preventDefault();
    if(hidden())clean(false);else actions.exit();
  });
  for(const [key,fn] of [
    ['mm',n=>lens.mm=n],['tilt',n=>lens.tilt=n],
    ['focus',n=>lens.focusScale=2**n],['ev',n=>studio.ev=n],
  ]){
    $(key).addEventListener('input',e=>{fn(e.target.valueAsNumber);changed()});
  }
  plate.addEventListener('wheel',e=>{
    e.preventDefault();
    if(studio.saving||e.metaKey)return;
    lens.magnify(-Math.sign(e.deltaY)*.085);
    changed();
  },{passive:false});
  plate.addEventListener('contextmenu',e=>e.preventDefault());
  plate.addEventListener('pointerdown',e=>{
    if(studio.saving||pointers.size>=2)return;
    plate.setPointerCapture(e.pointerId);
    if(!pointers.size)moving=false;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button===2});
  });
  plate.addEventListener('pointermove',e=>{
    const p=pointers.get(e.pointerId);
    if(!p||studio.saving)return;
    const x=e.clientX,y=e.clientY;
    const dx=(x-p.x)/Math.max(plate.clientWidth,1);
    const dy=(y-p.y)/Math.max(plate.clientHeight,1);
    if(dx===0&&dy===0)return;
    moving=true;
    if(pointers.size===2){
      const q=[...pointers.values()].find(q=>q!==p);
      const before=Math.max(4,Math.hypot(q.x-p.x,q.y-p.y));
      const after=Math.max(4,Math.hypot(q.x-x,q.y-y));
      lens.magnify(Math.log(after/before));
      lens.pan(dx*.5,dy*.5);
    }else if(p.pan||e.shiftKey)lens.pan(dx,dy);
    else lens.rotate(-3.6*dx,1.93*dy);
    p.x=x;p.y=y;
    adjust();
  });
  const release=e=>pointers.delete(e.pointerId);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])plate.addEventListener(name,release);
  area.addEventListener('click',e=>{
    if(hidden()&&(!moving||e.target===$('restore')))clean(false);
    moving=false;
  });
  function key(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return;
    if(e.code==='Escape')return; // native dialog cancel handles Escape
    if(e.code==='KeyP'){if(!e.repeat)actions.exit();e.preventDefault();return;}
    if(studio.saving)return;
    if(e.target.tagName==='INPUT'&&e.code.startsWith('Arrow'))return;
    let refresh=false;
    switch(e.code){
      case 'KeyT':if(!e.repeat)actions.sun();break;
      case 'KeyF':if(!e.repeat)actions.snow();break;
      case 'KeyH':if(!e.repeat)clean(!hidden());break;
      case 'KeyG':if(!e.repeat)grid();break;
      case 'KeyR':pick(studio.original);break;
      case 'ArrowLeft':lens.rotate(-.079,0);adjust();break;
      case 'ArrowRight':lens.rotate(.079,0);adjust();break;
      case 'ArrowUp':lens.rotate(0,.061);adjust();break;
      case 'ArrowDown':lens.rotate(0,-.061);adjust();break;
      case 'Equal':case 'NumpadAdd':lens.magnify(.075);refresh=true;break;
      case 'Minus':case 'NumpadSubtract':lens.magnify(-.075);refresh=true;break;
      case 'Digit1':case 'Digit2':case 'Digit3':case 'Digit4':pick(Number(e.code.slice(-1))-1);break;
      default:return;
    }
    if(refresh)changed();
    e.preventDefault();
  }
  function sync(){
    const {focus,mm,tilt}=lens;
    $('mm').value=mm;
    $('focal').textContent=Math.round(mm)+' mm';
    $('tilt').value=tilt;
    $('degrees').textContent=n(tilt)+'°';
    $('ev').value=studio.ev;
    $('stops').textContent=n(studio.ev)+' EV';
    $('focus').value=Math.log2(lens.focusScale);
    $('focus').disabled=studio.iris===0;
    $('range').textContent=studio.iris===0?'—':n(focus,2)+' m';
    $('focus').closest('label').hidden=!studio.iris||lens.focusMode!==2;
    focusChoice(lens.focusMode);
    $('subject').parentElement.hidden=!studio.iris||!lens.targets;
    options.preset(lens.index);
    for(const key of ['size','style','format','iris','stamp'])options[key](studio[key]);
    for(const [i,b] of [...$('size').children].entries()){
      b.textContent=String(Math.max(...studio.dimensions(true,i)));
    }
    const [w,h]=studio.dimensions(true);
    const size=w+' × '+h;
    $('dimensions').textContent=size;
    save.title='保存 '+size+' PNG';
    $('mode-meta').textContent=[studio.meta.code,studio.meta.title,studio.meta.height+' m'].filter(Boolean).join(' · ');
    $('status').textContent=size;
  }
  return {
    sync,key,
    open(labels){
      options.preset=choices('preset',labels,pick);
      pointers.clear();moving=false;
      root.classList.remove('is-clean');
      $('restore').hidden=true;
      chooseTab(tabs[0]);
      root.showModal();
      if(matchMedia('(pointer:coarse)').matches)$('tip').textContent='单指环绕　双指变焦与平移';
    },
    busy(flag){
      // Re-entrant exports can resize the WebGL drawing buffer mid-sample.
      root.querySelector('aside').inert=flag;
      $('save-label').textContent=flag?'导出中':'保存 PNG';
      save.disabled=flag;
    },
    message(text){$('status').textContent=text},
  };
}
