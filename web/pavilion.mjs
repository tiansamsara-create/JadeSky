import { cities, bridgePoint, buildCapital } from './capital.mjs';
import { createRenderer } from './capital-renderer.mjs';

const dialog = document.querySelector('#landscape-dialog');
const enter = document.querySelector('.tour-enter');
const canvas = document.querySelector('#pavilion');
const stops = document.querySelector('#tour-stops');
const caption = document.querySelector('#tour-caption');
const replay = document.querySelector('#tour-replay');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const numerals = ['零', '一', '二', '三', '四'];
const posterPositions = ['33% 28%', '83% 24%', '34% 74%', '47% 9%', '91% 53%'];
const overview = { eye:[6.3,8.35,25], target:[.22,1.35,-4.8], lens:1.63, offset:.52 };
let renderer, mesh, view = 'all', camera = overview, transition;
let yaw = 0, elevation = 0, pointer, frame = 0, lastTime = 0;
const animated = () => renderer?.animated && !reduced.matches && document.body.dataset.motion !== 'off';
const mix = (a,b,t) => a+(b-a)*t;
const ease = t => t*t*(3-2*t);
const blend = (a,b,t) => a.map((v,i)=>mix(v,b[i],t));

function viewpoint(id) {
  if(id==='all')return overview;
  const {center,size,towers}=cities[Number(id)];
  const skyline=Math.max(...towers.map(([, , ,depth,floors,rise=0])=>rise+.24+depth*floors*1.08));
  const target=[center[0],center[1]+skyline*.43,center[2]-.10];
  return {eye:[target[0]+size*.97,target[1]+size*.82,target[2]+Math.max(size*2.36,skyline*2.55)],
    target,lens:1.13,offset:.49};
}

function crossing(t) {
  const progress=ease(t);
  const [x,y,z]=bridgePoint(mix(-.31,.96,progress));
  return {eye:[x+mix(.88,1.35,progress),y+mix(2.42,1.42,progress),z+mix(2.9,3.13,progress)],
    target:[-.05,mix(.7,1.42,progress),.14],lens:.92,offset:.54};
}

function orbited(base) {
  const [x,y,z]=base.eye.map((v,i)=>v-base.target[i]);
  const length=Math.hypot(x,y,z), angle=Math.atan2(x,z)+yaw;
  const incline=Math.max(-.08,Math.min(1.13,Math.asin(y/length)+elevation));
  const radius=length*Math.cos(incline);
  return {...base,eye:[base.target[0]+radius*Math.sin(angle),base.target[1]+length*Math.sin(incline),
    base.target[2]+radius*Math.cos(angle)]};
}

function paint() {
  const width=canvas.clientWidth,height=canvas.clientHeight;
  if(!width||!height||!dialog.open)return;
  const sample=Math.min(devicePixelRatio||1,renderer?.animated?1.65:1.25);
  const w=Math.round(width*sample),h=Math.round(height*sample);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  const current=orbited(camera);
  const focal=Math.min(height*current.lens,width*(view==='all'?1.05:1.22));
  renderer?.draw({...current,focal,night:document.body.dataset.theme==='night'},width,height);
  dialog.style.setProperty('--journey-x',(Math.sin(yaw)*2.2).toFixed(2)+'%');
}

function step(time) {
  frame=0;
  if(!dialog.open||document.hidden)return;
  if(transition){
    const {from,to,duration}=transition;
    transition.elapsed=animated()?Math.min(duration,transition.elapsed+(lastTime?time-lastTime:0)):duration;
    const t=transition.elapsed/duration;
    if(view==='bridge'){
      camera=crossing(t);
    }else{
      const k=ease(t),eye=blend(from.eye,to.eye,k);
      eye[1]+=(Math.hypot(from.eye[0]-to.eye[0],from.eye[2]-to.eye[2])*.12)*Math.sin(Math.PI*k);
      camera={eye,target:blend(from.target,to.target,k),lens:mix(from.lens,to.lens,k),offset:mix(from.offset,to.offset,k)};
    }
    if(t===1)transition=null;
  }
  lastTime=time;
  paint();
  if(transition)queueFrame();
}
function queueFrame() {
  if(!frame&&dialog.open&&!document.hidden)frame=requestAnimationFrame(step);
}

function selectView(id, immediate=false) {
  const previous=orbited(camera);
  view=id;
  yaw=0;
  elevation=0;
  lastTime=0;
  const walking=id==='bridge';
  const city=!walking&&id!=='all'?cities[Number(id)]:null;
  const to=walking?crossing(1):viewpoint(id);
  if(immediate||!animated()){
    transition=null;
    camera=to;
  }else{
    if(walking)camera=crossing(0);
    transition={from:previous,to,duration:walking?6100:900,elapsed:0};
  }
  for(const button of stops.children)button.setAttribute('aria-pressed',String(button.dataset.view===id));
  replay.setAttribute('aria-pressed',String(walking));
  caption.textContent=walking?'云桥入玉京':city?city.name+' · '+numerals[city.towers.length]+'楼':'天上白玉京，十二楼五城';
  canvas.setAttribute('aria-label',caption.textContent+(renderer?'。拖动或按方向键环顾，Home 键归正':'。画卷视图'));
  dialog.style.setProperty('--poster-position',city?posterPositions[Number(id)]:walking?posterPositions[0]:'center');
  dialog.dataset.closeup=String(id!=='all');
  queueFrame();
}

for(const [id,name] of [['all','五城全景'],...cities.map((city,i)=>[String(i),city.name])]){
  const button=document.createElement('button');
  button.type='button';
  button.dataset.view=id;
  button.textContent=name;
  button.onclick=()=>selectView(id);
  stops.append(button);
}

function initialize() {
  try {
    mesh??=buildCapital();
    renderer=createRenderer(canvas,mesh);
  } catch (error) {
    console.warn('三维观景切换至画卷视图',error);
    renderer=null;
  }
  dialog.dataset.poster=String(!renderer);
  document.querySelector('#tour-help').textContent=renderer?'拖动或按方向键环顾':'画卷视图 · 选择云城近览';
}

export function openTour() {
  if(!dialog.open)return;
  if(renderer===undefined)initialize();
  selectView('all',true);
  canvas.focus({preventScroll:true});
}
replay.onclick=()=>selectView('bridge');
dialog.addEventListener('close',()=>{
  cancelAnimationFrame(frame);
  frame=0;
  pointer=null;
  transition=null;
  enter.focus({preventScroll:true});
});
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  renderer=null;
  dialog.dataset.poster='true';
  document.querySelector('#tour-help').textContent='画卷视图 · 选择云城近览';
});
canvas.addEventListener('webglcontextrestored',()=>{initialize();queueFrame();});
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0||!renderer)return;
  pointer={id:event.pointerId,x:event.clientX,y:event.clientY};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(pointer?.id!==event.pointerId)return;
  yaw-=(event.clientX-pointer.x)*.007;
  elevation=Math.max(-.5,Math.min(.75,elevation+(event.clientY-pointer.y)*.004));
  pointer.x=event.clientX;
  pointer.y=event.clientY;
  queueFrame();
});
canvas.addEventListener('lostpointercapture',()=>{pointer=null;});
canvas.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)||!renderer)return;
  event.preventDefault();
  if(event.key==='Home'){yaw=0;elevation=0;}
  if(event.key==='ArrowLeft')yaw-=.13;
  if(event.key==='ArrowRight')yaw+=.13;
  if(event.key==='ArrowUp')elevation=Math.min(.75,elevation+.08);
  if(event.key==='ArrowDown')elevation=Math.max(-.5,elevation-.08);
  queueFrame();
});
new ResizeObserver(queueFrame).observe(canvas);
new MutationObserver(queueFrame).observe(document.body,{attributes:true,attributeFilter:['data-theme','data-motion']});
reduced.addEventListener('change',queueFrame);
document.addEventListener('visibilitychange',()=>{
  cancelAnimationFrame(frame);
  frame=0;
  lastTime=0;
  queueFrame();
});
