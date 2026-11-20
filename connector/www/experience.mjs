import {providers} from './provider-catalog.mjs';
const body=document.body,byId=id=>document.getElementById(id),reduced=matchMedia('(prefers-reduced-motion: reduce)');
const read=(key,fallback)=>{try{return localStorage.getItem('baiyujing.experience.'+key)||fallback;}catch{return fallback;}};
const write=(key,value)=>{try{localStorage.setItem('baiyujing.experience.'+key,value);}catch{}};
body.dataset.theme=read('theme','day');body.dataset.motion=read('motion','on');body.dataset.zen='false';
const motionOn=()=>body.dataset.motion==='on'&&!reduced.matches;
function updateButtons(){byId('theme-toggle').setAttribute('aria-label',body.dataset.theme==='night'?'切换至日游主题':'切换至夜游主题');byId('theme-toggle').title=body.dataset.theme==='night'?'日游 · 晨光云海':'夜游 · 星河仙境';byId('motion-toggle').setAttribute('aria-pressed',String(motionOn()));byId('motion-toggle').querySelector('span').textContent=motionOn()?'云流':'静止';byId('zen-toggle').setAttribute('aria-pressed',String(body.dataset.zen==='true'));byId('zen-toggle').setAttribute('aria-label',body.dataset.zen==='true'?'退出专注模式':'进入专注模式');}
byId('theme-toggle').onclick=()=>{body.dataset.theme=body.dataset.theme==='night'?'day':'night';write('theme',body.dataset.theme);updateButtons();};
byId('motion-toggle').onclick=()=>{body.dataset.motion=body.dataset.motion==='on'?'off':'on';write('motion',body.dataset.motion);updateButtons();restart();};
byId('zen-toggle').onclick=()=>{body.dataset.zen=body.dataset.zen==='true'?'false':'true';updateButtons();};
byId('command-open').onclick=()=>{byId('search').querySelector('input').focus();byId('search').scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});};
document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();if(document.querySelector('dialog[open]'))return;byId('command-open').click();}if(event.key==='Escape'&&!document.querySelector('dialog[open]')&&body.dataset.zen==='true'){body.dataset.zen='false';updateButtons();}});
byId('sky-date').textContent=new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date());
for(const provider of providers){const button=document.createElement('button');button.type='button';button.textContent=provider.name;button.style.setProperty('--provider-color',provider.color);button.title='打开 '+provider.name+' 官网';button.onclick=()=>{const link=document.createElement('a');link.href=provider.web;link.target='_blank';link.rel='noopener noreferrer';link.click();};byId('provider-dock').append(button);}
const canvas=byId('sky-particles'),context=canvas.getContext('2d',{alpha:true});let width=0,height=0,frame=0,lastTime=0,targetX=0,targetY=0,currentX=0,currentY=0;
const particles=Array.from({length:34},()=>({x:Math.random(),y:Math.random(),radius:.6+Math.random()*1.4,speed:.000007+Math.random()*.000012,phase:Math.random()*Math.PI*2}));
function resize(){width=innerWidth;height=innerHeight;const ratio=Math.min(devicePixelRatio||1,1.5);canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);context?.setTransform(ratio,0,0,ratio,0,0);}
function draw(time){frame=0;if(!context||!motionOn()||document.hidden)return;frame=requestAnimationFrame(draw);if(time-lastTime<33)return;const dt=Math.min(66,time-lastTime||33);lastTime=time;context.clearRect(0,0,width,height);const night=body.dataset.theme==='night';
  for(const point of particles){point.y-=point.speed*dt;if(point.y<-.02){point.y=1.02;point.x=Math.random();}const alpha=(.22+Math.sin(time*.0007+point.phase)*.12)*(night?1.3:.8);context.beginPath();context.fillStyle=night?'rgba(237,223,164,'+alpha+')':'rgba(165,126,47,'+alpha+')';context.arc(point.x*width,point.y*height,point.radius,0,Math.PI*2);context.fill();}
  // A flight of cranes crosses the sky at different distances from the camera.
  for (let i = 0; i < 6; i++) {
    const depth = 1 + i * .14;
    const progress = (time * .000023 + i * .027) % 1;
    const x = width * (progress * 1.45 - .18) + currentX * 4 / depth;
    const y = height * (.28 + .09 * Math.sin(progress * 4 + i * .2)) + currentY * 3 / depth;
    const span = Math.min(20, width * .022) / depth;
    const wing = Math.sin(time * .0025 + i) * span * .52;
    context.beginPath();
    context.moveTo(x - span, y - wing);
    context.quadraticCurveTo(x - span * .36, y - wing * .7, x, y + 2);
    context.quadraticCurveTo(x + span * .46, y - wing * .4, x + span, y - wing);
    context.strokeStyle = night ? '#c5cfbc99' : '#3c605e99';
    context.lineWidth = 1.55 / depth;
    context.stroke();
  }
  currentX+=(targetX-currentX)*.045;currentY+=(targetY-currentY)*.045;body.style.setProperty('--ambient-x',currentX.toFixed(2)+'px');body.style.setProperty('--ambient-y',currentY.toFixed(2)+'px');
}
function restart(){cancelAnimationFrame(frame);frame=0;lastTime=0;if(motionOn()&&!document.hidden)frame=requestAnimationFrame(draw);else{context?.clearRect(0,0,width,height);body.style.setProperty('--ambient-x','0px');body.style.setProperty('--ambient-y','0px');}}
window.addEventListener('pointermove',event=>{if(event.pointerType==='touch'||!motionOn())return;targetX=(event.clientX/Math.max(width,1)-.5)*-12;targetY=(event.clientY/Math.max(height,1)-.5)*-8;},{passive:true});
window.addEventListener('resize',resize,{passive:true});document.addEventListener('visibilitychange',restart);reduced.addEventListener('change',()=>{updateButtons();restart();});
updateButtons();resize();restart();

const landscape=document.querySelector('#landscape-dialog');
document.querySelector('.tour-enter').addEventListener('click',async()=>{
  landscape.showModal();
  try {
    const tour=await import('./pavilion.mjs?v=2.3.0');
    tour.openTour();
  } catch {
    landscape.dataset.poster='true';
    document.querySelector('#tour-caption').textContent='已打开云城画卷';
    document.querySelector('#tour-help').textContent='三维场景暂时未能加载，可返回主页后重试';
  }
});
