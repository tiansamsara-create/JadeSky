// Y is height. Every surface, roof rib and branch shares the same camera.
const TAU = Math.PI * 2;
const surfaces = [];
function face(vertices, color, stroke = '', width = 1) {
  surfaces.push({ vertices, color, stroke, width });
}
const stroke = (vertices, color, width) => face(vertices, '', color, width);
function band(bottom, top, colors) {
  bottom.forEach((point, i) => {
    const next = (i + 1) % bottom.length;
    face([point, bottom[next], top[next], top[i]], colors[i % colors.length]);
  });
}
function square(radius, y) {
  return [[-radius,y,-radius],[radius,y,-radius],[radius,y,radius],[-radius,y,radius]];
}
function plinth(radius, y, height, colors) {
  const top = square(radius, y + height);
  band(square(radius, y), top, colors);
  face(top, colors[0]);
}
const jade = ['#456d65','#719586','#324f50','#628176'];
let seed = 1759;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
function island(x, y, z, size) {
  const count = 18;
  const outline = Array.from({length:count}, (_, i) => {
    const a = i / count * TAU, r = (.84 + random() * .23) * size;
    return [Math.cos(a) * r, Math.sin(a) * r * .84];
  });
  let previous;
  for (const [depth, scale] of [[0, .85],[-.12,1],[-.43,.77],[-.7,.43],[-1,.075]]) {
    const ring = outline.map(([px,pz]) => [x + px*scale + size*depth*.1, y + size*(depth + random()*.09), z + pz*scale]);
    if (previous) {
      ring.forEach((p,i) => {
        const j=(i+1)%count;
        const tint = jade[Math.floor(random()*jade.length)];
        face([p, ring[j], previous[i]], tint);
        face([ring[j],previous[j],previous[i]],jade[(i+1)%4]);
      });
    } else face(ring,'#acb69b');
    previous = ring;
  }
}
function pavilion(base, radius, floors) {
  plinth(radius*.86,base,.14,['#d9d4b7','#bbb99e','#a4aa99','#efdfad']);
  for (let floor=0;floor<floors;floor++) {
    const r=radius*(1-floor*.19), y=base+.16+floor*radius*.73, h=r*.61;
    const core=square(r*.44,y);
    band(core,square(r*.44,y+h),['#a46f49','#ba8556','#855f47','#bc9268']);
    const corners = square(1,0);
    for (let side=0;side<4;side++) {
      const a=corners[side], b=corners[(side+1)%4];
      const wall=(t,level,radius)=>[(a[0]+(b[0]-a[0])*t)*radius,y+h*level,(a[2]+(b[2]-a[2])*t)*radius];
      const panel=(t,v)=>wall(t,v,r*.46);
      face([panel(.12,.21),panel(.88,.21),panel(.88,.86),panel(.12,.86)],'#374e48');
      for(let i=1;i<=7;i++)stroke([panel(i/8,.21),panel(i/8,.86)],'#d6b57d',1.1);
      stroke([panel(.12,.58),panel(.88,.58)],'#d6b57d',1);
      const rail=(t,v)=>wall(t,v,r*.71);
      stroke([rail(0,.18),rail(1,.18)],'#a87842',1.8);
      for(let i=0;i<=6;i++)stroke([rail(i/6,0),rail(i/6,.2)],'#b58a54',1.4);
    }
    for(const [x,,z] of square(r*.67,y)) {
      stroke([[x,y,z],[x,y+h,z]],'#614830',Math.max(1.9,r*1.55));
    }
    // The eave curves both towards its corners and up towards its ridge.
    for(let side=0;side<4;side++){
      const a=corners[side], b=corners[(side+1)%4];
      function tile(t,k){
        const radiusAt=r*(1.07-.83*k);
        return [(a[0]+(b[0]-a[0])*t)*radiusAt,
          y+h+r*(.10*Math.pow(Math.abs(2*t-1),3)*(1-k)+.43*k*k),
          (a[2]+(b[2]-a[2])*t)*radiusAt];
      }
      for(let i=0;i<12;i++){
        const t=i/12, next=(i+1)/12;
        for(let j=0;j<3;j++)face([tile(t,j/3),tile(next,j/3),tile(next,(j+1)/3),tile(t,(j+1)/3)],['#315552','#58786a','#395f58','#749080'][side]);
        stroke([tile(t,0),tile(t,1/3),tile(t,2/3),tile(t,1)],'#a3b6a1',.55);
        stroke([tile(t,0),tile(next,0)],'#e5c276',1.8);
      }
    }
    if(floor===floors-1){
      const tip=y+h+r*.46;
      face(square(r*.26,tip),'#b89158');
      stroke([[0,tip,0],[0,tip+r*.53,0]],'#b19254',2.6);
    }
  }
}
function pine(x,y,z,size) {
  const crown=[x-.15*size,y+.85*size,z];
  stroke([[x,y,z],[x+.12*size,y+.32*size,z],crown],'#534e3b',2.8);
  for(let j=0;j<4;j++){
    const a=j*2.16, cx=crown[0]+Math.cos(a)*size*.24, cz=z+Math.sin(a)*size*.24, cy=crown[1]-size*j*.11;
    stroke([[x,y+.34*size,z],[cx,cy,cz]],'#64523d',1.8);
    const ring=Array.from({length:9},(_,i)=>[cx+Math.cos(i*TAU/9)*size*.39,cy,cz+Math.sin(i*TAU/9)*size*.29]);
    ring.forEach((p,i)=>face([p,ring[(i+1)%9],[cx,cy+size*.17,cz]],['#456654','#304f46','#63826a'][i%3]));
  }
}
island(0,-.14,0,1.96);
pavilion(0,1.09,3);
pine(-1.28,0,.4,.91);
pine(.95,0,-.88,.8);
island(-3.2,-.63,-1.9,.75);
pine(-3.2,-.59,-1.9,.68);
island(3.15,-.98,-1.2,.57);
pine(3.15,-.94,-1.2,.57);

const canvas=document.querySelector('#pavilion'), stage=canvas.parentElement;
const ctx=canvas.getContext('2d'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const dialog=document.querySelector('#landscape-dialog'), home=stage.parentElement;
const expand=stage.querySelector('button');
let yaw=.64, pitch=.13, elapsed=0, last=0, frame=0, drag=null, width=1, height=1;
const interactive=()=>!document.hidden && !reduced.matches && document.body.dataset.motion!=='off';
function render(){
  if(!ctx)return;
  ctx.clearRect(0,0,width,height);
  const night=document.body.dataset.theme==='night', wide=dialog.open;
  const scale=Math.min(height*(wide ? .174 : .177),width*(wide ? .133 : .112));
  const centerX=width*(wide ? .5 : .32), centerY=height*(wide ? .58 : .60);
  // Stationary distant ranges, gold-edged solar disc and moving nearby geometry.
  const sunX=width*(wide ? .68 : .79),sunY=height*.28;
  ctx.fillStyle=night?'#d6dfcd':'#edc78d';
  ctx.beginPath();ctx.arc(sunX,sunY,height*.115,0,TAU);ctx.fill();
  ctx.strokeStyle=night?'#bdcdb477':'#cfb27a88';ctx.lineWidth=1;
  ctx.beginPath();ctx.arc(sunX,sunY,height*.14,0,TAU);ctx.stroke();
  for(let n=0;n<3;n++){
    ctx.fillStyle=(night?['#274d59','#234653','#1c3c48']:['#b0c4b8','#95b4a9','#759e95'])[n];
    ctx.beginPath();ctx.moveTo(0,height);
    for(let x=0;x<=width+3;x+=3){
      const a=x/height*3+n*1.45+yaw*.08*(n+1);
      const ridge=Math.abs(Math.sin(a)+.48*Math.sin(3.16*a)+.17*Math.sin(6.8*a));
      ctx.lineTo(x,height*(.78+n*.095-ridge*(.13-n*.016)));
    }
    ctx.lineTo(width,height);ctx.fill();
  }
  const angle=yaw+Math.sin(elapsed*.00014)*.19;
  const s=Math.sin(angle),c=Math.cos(angle),tilt=pitch+.11;
  function project([x,y,z]){
    const across=x*c-z*s, depth=x*s+z*c, v=y-.23;
    const d=depth*Math.cos(tilt)+v*Math.sin(tilt);
    const factor=scale*11/(11-d);
    return [centerX+across*factor,centerY-(v*Math.cos(tilt)-depth*Math.sin(tilt))*factor+Math.sin(elapsed*.00083)*height*.009,d];
  }
  const projected=surfaces.map(surface=>{
    const points=surface.vertices.map(project);
    const averageDepth=points.reduce((sum,p)=>sum+p[2],0)/points.length;
    return {surface,points,depth:averageDepth+(surface.stroke ? .017 : 0)};
  }).sort((a,b)=>a.depth-b.depth);
  for(const {surface,points} of projected){
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    if(surface.color){ctx.closePath();ctx.fillStyle=surface.color;ctx.fill();}
    if(surface.stroke){ctx.strokeStyle=surface.stroke;ctx.lineWidth=surface.width*Math.max(.65,scale/52);ctx.lineJoin='round';ctx.stroke();}
  }
}
function resize(){
  const bounds=canvas.getBoundingClientRect();
  width=bounds.width;height=bounds.height;
  if(!width||!height)return;
  const dpr=Math.min(devicePixelRatio||1,1.6);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx?.setTransform(dpr,0,0,dpr,0,0);render();
}
function tick(time){
  if(time-last>=42){elapsed+=Math.min(75,time-last);last=time;render();}
  frame=requestAnimationFrame(tick);
}
function refresh(){cancelAnimationFrame(frame);last=performance.now();render();if(interactive()&&ctx)frame=requestAnimationFrame(tick);}
canvas.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  drag={x:event.clientX,y:event.clientY,id:event.pointerId};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  yaw+=(event.clientX-drag.x)*.013;
  pitch=Math.max(-.10,Math.min(.68,pitch+(event.clientY-drag.y)*.006));
  drag.x=event.clientX;drag.y=event.clientY;render();
});
canvas.addEventListener('lostpointercapture',()=>{drag=null;});
canvas.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home'].includes(event.key))return;
  event.preventDefault();
  if(event.key==='Home'){yaw=.64;pitch=.13;}else yaw+=event.key==='ArrowLeft'?-.18:.18;
  render();
});
expand.onclick=()=>{
  if(dialog.open){dialog.close();return;}
  dialog.append(stage);dialog.showModal();expand.textContent='收起';canvas.focus();resize();
};
dialog.addEventListener('close',()=>{home.prepend(stage);expand.textContent='观景';expand.focus();resize();});
new ResizeObserver(resize).observe(canvas);
new MutationObserver(refresh).observe(document.body,{attributes:true,attributeFilter:['data-theme','data-motion']});
document.addEventListener('visibilitychange',refresh);reduced.addEventListener('change',refresh);
resize();refresh();
