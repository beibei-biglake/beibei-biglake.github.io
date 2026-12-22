import * as T from '../vendor/three.module.min.js';
import {PhotoLens,formats,photoSize} from './photo-lens.js';
import {PhotoStack} from './photo-stack.js';
import {drawPhoto,downloadPhoto,pngBlob} from './photo-paper.js';
import {photoControls} from './photo-controls.js';

const fStops=[0,2.8,1.4];
const $=key=>document.getElementById('photo-'+key);

export class PhotoStudio{
  constructor(renderer,camera,world,touch,actions){
    this.renderer=renderer;
    this.camera=camera;
    this.touch=touch;
    this.actions=actions;
    this.lens=new PhotoLens(world);
    this.root=$('mode-bar');
    this.canvas=$('paper');
    this.ctx=this.canvas.getContext('2d',{alpha:false});
    this.area=$('area');
    this.plate=$('plate');
    this.style=this.iris=this.format=this.stamp=this.ev=0;
    this.sizes=touch?[1280,1920,2560]:[1920,2560,3840];
    this.size=1;
    this.session=0;
    this.saving=this.active=false;
    this.ui=photoControls(this,actions);
    this.restore=new T.Vector2();
  }
  open(options){
    this.active=true;
    this.session++;
    this.stack=new PhotoStack(this.renderer);
    this.renderer.getSize(this.restore);
    this.dpr=this.renderer.getPixelRatio();
    this.sourceAspect=this.camera.aspect;
    this.lens.open(this.camera,options.point,options);
    this.original=options.live?1:0;
    this.lens.preset(this.original);
    this.meta=options.meta;
    this.ui.open(options.labels);
    this.invalidate();
    this.frame();
  }
  close(){
    if(!this.active)return;
    this.session++;
    this.active=this.saving=this.rendering=false;
    this.ui.busy(false);
    this.camera.copy(this.lens.source);
    this.stack.dispose();
    this.stack=null;
    this.canvas.width=this.canvas.height=1;
    this.renderer.setDrawingBufferSize(this.restore.x,this.restore.y,this.dpr);
    this.root.close();
  }
  dimensions(full,selection=this.size){
    const aspect=formats[this.format][1]||this.sourceAspect;
    const preview=Math.min(1920,Math.max(840,Math.max(this.area.clientWidth,this.area.clientHeight)*Math.min(devicePixelRatio,1.6)));
    const max=full?this.sizes[selection]:preview;
    return photoSize(aspect,Math.min(max,this.renderer.capabilities.maxTextureSize),
      this.touch?4200000:8400000);
  }
  fit(){
    const [w,h]=this.dimensions(true);
    const scale=Math.min(this.area.clientWidth/w,this.area.clientHeight/h);
    this.plate.style.width=Math.floor(w*scale)+'px';
    this.plate.style.height=Math.floor(h*scale)+'px';
  }
  resize(){
    if(!this.active)return;
    this.fit();
    if(!this.saving)this.invalidate();
  }
  invalidate(){
    if(!this.active||this.saving)return;
    this.pending=true;
  }
  begin(){
    this.fit();
    this.pending=false;
    this.rendering=true;
    const quality=this.saving?(this.touch?31:57):(this.touch?13:23);
    const [w,h]=this.dimensions(this.saving);
    this.stack.start(w,h,this.lens,fStops[this.iris],quality,this.style,this.ev);
    Object.assign(this.meta,this.actions.info());
    this.ui.sync();
  }
  frame(){
    if(!this.active)return;
    if(!this.pending&&!this.rendering)return;
    try{
      if(this.pending)this.begin();
      const stack=this.stack;
      const i=stack.index;
      const done=i+1===stack.count;
      const preview=done||i===0||i%6===0&&!this.saving;
      stack.draw(this.camera,this.actions.render,preview);
      if(preview)drawPhoto(this.ctx,this.renderer.domElement,this.stamp,this.meta);
      if(done){
        this.rendering=false;
        if(this.saving)this.finish();
        else this.ui.sync();
      }else{
        const percent=Math.round(100*(i+1)/stack.count);
        this.ui.message((this.saving?'导出中  ':'对焦中  ')+percent+'%');
      }
    }catch(e){
      this.pending=this.rendering=this.saving=false;
      this.ui.busy(false);
      this.ui.message('渲染失败，请调低尺寸');
      console.error(e);
    }
  }
  save(){
    if(!this.active||this.saving)return;
    this.pending=this.saving=true;
    this.ui.busy(true);
    this.ui.message('正在导出');
  }
  async finish(){
    const session=this.session;
    try{
      const {code,height}=this.meta;
      this.ui.message('正在编码 PNG');
      const blob=await pngBlob(this.canvas);
      if(!this.active||session!==this.session)return;
      const name=['beidahu',code||'snow',height+'m',this.canvas.width+'x'+this.canvas.height].join('-')+'.png';
      downloadPhoto(blob,name);
      this.ui.message('已生成 '+this.canvas.width+' × '+this.canvas.height+' PNG');
    }catch(e){
      if(this.active&&session===this.session)this.ui.message('未保存，请重试');
      console.error(e);
    }finally{
      if(this.active&&session===this.session){
        this.ui.busy(false);
        this.saving=false;
        this.stack.release();
      }
    }
  }
}
