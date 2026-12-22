// Keep the athlete in the unobscured part of the lens. A principal-point
// shift avoids rotating away from the rider on portrait screens.
export function resultPanel(camera,film,photo){
  const get=id=>document.getElementById(id);
  const root=get('finish-overlay'),score=get('result-score'),path=get('result-path');
  const pause=get('result-pause'),expand=get('result-expand'),details=get('result-details');
  const status=get('result-film-label'),speed=get('result-film-speed');
  const seek=get('result-seek'),rewatch=get('result-rewatch');
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let held=false,particles=1,quiet=0,lastLabel='';
  function wake(){
    quiet=0;
    root.classList.remove('is-clean');
  }
  root.addEventListener('pointermove',wake);
  root.addEventListener('pointerdown',wake);
  root.addEventListener('focusin',wake);

  function fit(){
    if(!film.active)return;
    if(score.hidden){
      camera.zoom=1;
      camera.clearViewOffset();
      return;
    }
    const w=window.innerWidth,h=window.innerHeight;
    const box=score.getBoundingClientRect();
    const dock=box.left<w*.29;
    const dx=dock?0:(w-box.left)*.484;
    const narrow=w-box.width<536&&h<530;
    const dy=dock?Math.min(h*.347,(h-box.top)*.5):narrow?Math.min(29,h*.063):0;
    camera.zoom=dock?Math.max(.57,Math.min(1,box.top/(.709*h))):narrow?.879:1;
    camera.setViewOffset(w,h,dx,dy,w,h);
  }
  const observer=new ResizeObserver(fit);
  observer.observe(score);
  function showScore(show){
    wake();
    score.hidden=!show;
    expand.textContent=show?'收起成绩':'显示成绩';
    expand.setAttribute('aria-expanded',String(show));
    fit();
  }
  function showRoute(show){
    path.hidden=!show;
    details.textContent=show?'收起路线':'查看路线';
    details.setAttribute('aria-expanded',String(show));
    fit();
  }
  function sync(){
    pause.textContent=!film.playing?'重播':held?'播放':'暂停';
    status.textContent=!film.playing?'冲线定格':held?'回放暂停':'冲线回放';
  }
  function play(skip=false){
    held=false;
    film.play(skip);
    fit();
    sync();
  }
  function toggle(){
    if(!film.playing)play();
    else {held=!held;sync()}
  }
  function scrub(fraction){
    if(!film.active)return;
    wake();
    held=true;
    film.seek(fraction,particles);
    sync();
  }
  seek.addEventListener('input',()=>scrub(seek.valueAsNumber/1000));
  pause.addEventListener('click',toggle);
  expand.addEventListener('click',()=>showScore(score.hidden));
  details.addEventListener('click',()=>showRoute(path.hidden));
  rewatch.addEventListener('click',()=>play());
  get('result-photo').addEventListener('click',()=>{
    camera.zoom=1;
    camera.clearViewOffset();
    try {photo(film.tape.view)} finally {fit()}
  });
  return {
    open(phys){
      root.hidden=false;
      const active=film.begin(phys);
      get('result-film').hidden=rewatch.hidden=!active;
      showScore(true);
      showRoute(innerWidth>940&&innerHeight>755);
      score.scrollTop=0;
      if(active)play(!!reduced?.matches);
    },
    close(){
      film.close();
      root.hidden=true;
    },
    resize(){
      if(!film.active)return;
      film.fit();
      fit();
    },
    key(e){
      wake();
      if(e.code==='Escape'){
        e.preventDefault();
        if(score.hidden)showScore(true);
        else get('btn-fin-continue').click();
      }else if(film.active&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&
        (e.code==='ArrowLeft'||e.code==='ArrowRight')){
        e.preventDefault();
        const jump=e.shiftKey?.25:1/30;
        scrub(film.progress+(e.code==='ArrowLeft'?-jump:jump)/film.length);
      }else if(film.active&&e.code==='Space'&&!e.repeat&&!e.target.closest?.('button')){
        e.preventDefault();
        toggle();
      }
    },
    frame(dt,density){
      if(!film.active)return null;
      particles=density;
      const playing=film.playing;
      const p=film.frame(held?0:dt,density);
      if(playing!==film.playing)sync();
      const percent=Math.round(1000*film.progress);
      if(seek.valueAsNumber!==percent)seek.valueAsNumber=percent;
      seek.style.setProperty('--at',(percent/10)+'%');
      const label=film.runningTime.toFixed(1)+' 秒，共 '+film.length.toFixed(1)+' 秒';
      if(label!==lastLabel){
        seek.setAttribute('aria-valuetext',label);
        lastLabel=label;
      }
      if(score.hidden&&(quiet+=dt)>2.54&&!root.querySelector(':focus-visible')){
        root.classList.add('is-clean');
      }
      const kmh=Math.round(p.speed*3.6)+' km/h';
      if(speed.textContent!==kmh)speed.textContent=kmh;
      return p;
    },
  };
}
