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

let seed = 1759;
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return seed / 4294967296;
}
function island(x, y, z, size) {
  // Slender striations follow the cliff vertically, like folded mineral pigment.
  const count = 48;
  const outline = Array.from({length:count}, (_,i) => {
    const a=i/count*TAU, r=size*(.87+.13*Math.cos(3*a)+.07*Math.cos(7*a)+random()*.075);
    return [Math.cos(a)*r,Math.sin(a)*r*.80];
  });
  let upper;
  for (const [depth,scale] of [[0,.87],[-.11,1],[-.45,.91],[-1.2,.64],[-2.5,.37]]) {
    const ring=outline.map(([px,pz])=>[x+px*scale+size*depth*.08,y+size*(depth+random()*.04),z+pz*scale]);
    if (!upper) face(ring,'#a3a885');
    else ring.forEach((v,i)=>{
      const n=(i+1)%count, light=.5+.5*Math.cos(i/count*TAU-.78);
      const grain=random()*10;
      const rgb=[46+light*70+grain,72+light*60+grain,66+light*46+grain].map(Math.round);
      face([upper[i],upper[n],ring[n],v],'rgb('+rgb.join(',')+')');
      for(let j=0;j<3;j++){
        const edge=(t,d)=>upper[i].map((value,k)=>{
          const top=value+(upper[n][k]-value)*t;
          return top+((v[k]+(ring[n][k]-v[k])*t)-top)*d;
        });
        const offset=random()*.68+.1, start=random()*.42;
        stroke([edge(offset,start),edge(offset+.06,.56),edge(offset-.03,.75+random()*.24)],j===0?'#dbc69270':'#344e484c',.6);
      }
    });
    upper=ring;
  }
}
function pavilion(base, radius, floors) {
  plinth(radius*.86,base,.14,['#d9d4b7','#bbb99e','#a4aa99','#efdfad']);
  for (let floor=0;floor<floors;floor++) {
    const r=radius*(1-floor*.19), y=base+.16+floor*radius*.73, h=r*.61;
    const core=square(r*.44,y);
    band(core,square(r*.44,y+h),['#985d43','#aa7954','#724a3d','#ba9068']);
    const corners = square(1,0);
    for (let side=0;side<4;side++) {
      const a=corners[side], b=corners[(side+1)%4];
      const wall=(t,level,radius)=>[(a[0]+(b[0]-a[0])*t)*radius,y+h*level,(a[2]+(b[2]-a[2])*t)*radius];
      const panel=(t,v)=>wall(t,v,r*.46);
      face([panel(.12,.21),panel(.88,.21),panel(.88,.86),panel(.12,.86)],'#374e48');
      for(let i=1;i<=7;i++)stroke([panel(i/8,.21),panel(i/8,.86)],'#d6b57d',1.1);
      stroke([panel(.12,.58),panel(.88,.58)],'#d6b57d',1);
      const rail=(t,v)=>wall(t,v,r*.71);
      stroke([rail(0,-.01),rail(1,-.01)],'#71533b',3);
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
        for(const k of [.22,.45,.68,.88])stroke([tile(t,k),tile(next,k)],'#234d4738',.45);
        stroke([tile(t,0),tile(next,0)],'#e5c276',1.8);
      }
    }
    // Red lacquer lanterns suspended from the corner beams, lit from within at night.
    for(const [x,,z] of square(r*.86,y)){
      const cap=y+h-.07*r, bottom=cap-.16*r;
      stroke([[x,y+h,z],[x,cap,z]],'#927349',.9);
      const hoop=(v,w)=>Array.from({length:8},(_,i)=>[x+Math.cos(i*TAU/8)*w,v,z+Math.sin(i*TAU/8)*w]);
      const middle=hoop((cap+bottom)/2,.063*r), colors=['#9d4936','#b46440','#c57e46','#864635'];
      band(hoop(bottom,.041*r),middle,colors);band(middle,hoop(cap,.041*r),colors);
      stroke([[x,bottom,z],[x,bottom-.07*r,z]],'#b28141',1.05);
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
    for(let cluster=0;cluster<6;cluster++){
      const a=cluster*TAU/6, tx=cx+Math.cos(a)*size*.26,tz=cz+Math.sin(a)*size*.19;
      const top=cy+size*(.05+random()*.11);
      const ring=Array.from({length:13},(_,i)=>[tx+Math.cos(i*TAU/13)*size*(.13+random()*.07),top-size*random()*.04,tz+Math.sin(i*TAU/13)*size*.17]);
      ring.forEach((p,i)=>face([p,ring[(i+1)%13],[tx,top+size*.07,tz]],['#435848','#50654f','#67765d','#3c5145'][(i+cluster)%4]));
    }
  }
}
island(0,-.15,0,2.2);
pavilion(0,1.20,3);
pine(-1.32,0,.32,1.07);
pine(1.23,0,-.65,.93);
island(-4.6,-.22,4.9,1.63);
pine(-5.28,-.14,4.85,1.17);

// The bridge and the tour use the same centreline. Its deck climbs toward the hall.
function bridgePoint(t, side=0, rise=0) {
  return [-4.6*(1-t)+.74*side, -.12+.19*Math.sin(Math.PI*t)+rise, 4.9-3.70*t+.93*side];
}
for (let i=0;i<32;i++) {
  const t=i/32, next=(i+1)/32;
  face([bridgePoint(t,-.32),bridgePoint(t,.32),bridgePoint(next,.32),bridgePoint(next,-.32)],
    ['#b8ae90','#b1a487','#bcaf91','#ac9f84'][i%4], '#92866c',.5);
  for (const side of [-.32,.32]) {
    face([bridgePoint(t,side),bridgePoint(next,side),bridgePoint(next,side,-.10),bridgePoint(t,side,-.10)],'#776e59');
    if(i%4===0) {
      stroke([bridgePoint(t,side),bridgePoint(t,side,.28)],'#6b5b44',3);
      stroke([bridgePoint(t,side,.24),bridgePoint((i+4)/32,side,.24)],'#a89062',2);
    }
  }
}
const homeCanvas=document.querySelector('#scroll-world');
// The terrace marker faces the traveller at the entrance to the bridge.
const steleStart=surfaces.length;
const marker=[-4.92,-.12,4.65];
function stoneCourse(radius,base,height) {
  const layer=(w,h)=>square(w,h).map(([x,y,z])=>[marker[0]+x,marker[1]+y,marker[2]+z*.48]);
  const upper=layer(radius,base+height);
  band(layer(radius,base),upper,['#999780','#d4cdb0','#e0d9bd','#b8b9a4']);
  face(upper,'#ddd4b6');
}
stoneCourse(.34,0,.12);stoneCourse(.25,.12,1.46);stoneCourse(.27,1.58,.07);
for(const [index,letter] of Array.from('白玉京').entries()){
  surfaces.push({vertices:[[marker[0],marker[1]+1.32-index*.38,marker[2]+.127]],letter,color:'',stroke:'',width:0});
}
const tourCanvas=document.querySelector('#pavilion');
const dialog=document.querySelector('#landscape-dialog');
const enter=document.querySelector('.tour-enter');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const contexts=new Map([homeCanvas,tourCanvas].map(canvas=>[canvas,canvas.getContext('2d')]));
const motion=()=>!reduced.matches && document.body.dataset.motion!=='off';
const travelTime=6100;
const mix=(a,b,t)=>a+(b-a)*t;
let elapsed=0, last=0, frame=0, yaw=0, pitch=0, drag=null;
function position(t) {
  // Travel to the crossing, follow its centreline, then settle beneath the upper eave.
  const bend=t*t*(3-2*t);
  const [x,y,z]=bridgePoint(mix(-.38,.99,bend));
  return [x+mix(1.28,.19,bend),y+mix(2.5,.85,bend)+.33*Math.sin(Math.PI*t),z+mix(2.8,2.25,bend)];
}
function applyPalette(color,night) {
  if(night && color==='#374e48')return '#ffc777';
  if(night && color==='#d6b57d')return '#765e40';
  return color;
}
function cameraProject(eye,target,focal,cx,cy) {
  const dx=target[0]-eye[0], dy=target[1]-eye[1], dz=target[2]-eye[2];
  const flat=Math.hypot(dx,dz),len=Math.hypot(flat,dy);
  const rx=-dz/flat,rz=dx/flat, fx=dx/len,fy=dy/len,fz=dz/len;
  return ([px,py,pz])=>{
    const x=px-eye[0],y=py-eye[1],z=pz-eye[2];
    const depth=x*fx+y*fy+z*fz;
    return [cx+(x*rx+z*rz)*focal/depth,cy-(y*flat/len-(x*dx+z*dz)*fy/flat)*focal/depth,depth];
  };
}
// The sky is painted by CSS. The camera redraws only geometry, on demand at home.
function render(canvas) {
  const ctx=contexts.get(canvas);
  if(!ctx||!canvas.clientWidth||!canvas.clientHeight)return;
  const width=canvas.clientWidth,height=canvas.clientHeight, touring=canvas===tourCanvas;
  const narrow=width<670, night=document.body.dataset.theme==='night';
  const t=Math.min(1,elapsed/travelTime);
  const eye=touring?position(t):[4.7,3.4,11.7];
  const target=touring?[0,mix(.63,1.48,t),.09]:[0,.86,0];
  if(touring){
    const x=eye[0],z=eye[2];
    eye[0]=x*Math.cos(yaw)-z*Math.sin(yaw);
    eye[2]=z*Math.cos(yaw)+x*Math.sin(yaw);
    eye[1]+=pitch;
    dialog.style.setProperty('--journey-scale',(1+.13*t).toFixed(4));
    dialog.style.setProperty('--journey-x',(-2.7*t+Math.sin(yaw)*2).toFixed(3)+'%');
  }
  const focal=touring?Math.min(height*.98,width*1.04):Math.min(width*(narrow?.58:.49),height*1.10);
  const project=cameraProject(eye,target,focal,width*(touring?.5:narrow?.21:.29),height*(touring?mix(.49,.54,t):narrow?.22:.36));
  ctx.clearRect(0,0,width,height);
  const projected=[];
  const count=touring?surfaces.length:steleStart;
  for (let index=0;index<count;index++) {
    const surface=surfaces[index];
    if(surface.letter && eye[2]<marker[2])continue;
    const points=surface.vertices.map(project);
    if(points.some(p=>p[2]<.18))continue;
    projected.push({surface,points,depth:points.reduce((sum,p)=>sum+p[2],0)/points.length-(surface.stroke?.length ? .015 : 0)});
  }
  projected.sort((a,b)=>b.depth-a.depth);
  ctx.lineJoin='round';ctx.lineCap='round';
  for(const {surface,points,depth} of projected) {
    if(surface.letter){
      ctx.fillStyle='#855e27';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font=Math.max(1,focal*.32/depth)+'px KaiTi,STKaiti,serif';
      ctx.fillText(surface.letter,points[0][0],points[0][1]);continue;
    }
    ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));
    if(surface.color){ctx.closePath();ctx.fillStyle=applyPalette(surface.color,night);ctx.fill();}
    if(surface.stroke){ctx.strokeStyle=applyPalette(surface.stroke,night);ctx.lineWidth=Math.max(.38,surface.width*focal/(depth*72));ctx.stroke();}
  }
}
function resize(canvas){
  const ratio=Math.min(devicePixelRatio||1,1.5);
  canvas.width=Math.round(canvas.clientWidth*ratio);canvas.height=Math.round(canvas.clientHeight*ratio);
  contexts.get(canvas)?.setTransform(ratio,0,0,ratio,0,0);render(canvas);
}
function update(time) {
  if(!dialog.open||document.hidden)return;
  elapsed=motion()?Math.min(travelTime,elapsed+time-last):travelTime;
  last=time;render(tourCanvas);
  if(elapsed<travelTime)frame=requestAnimationFrame(update);
}
function play(){
  cancelAnimationFrame(frame);
  if(!dialog.open||document.hidden)return;
  last=performance.now();update(last);
}
function replay(){elapsed=0;yaw=0;pitch=0;play();}
enter.onclick=()=>{dialog.showModal();resize(tourCanvas);replay();tourCanvas.focus();};
document.querySelector('#tour-exit').onclick=()=>dialog.close();
document.querySelector('#tour-replay').onclick=replay;
dialog.addEventListener('close',()=>{cancelAnimationFrame(frame);drag=null;enter.focus({preventScroll:true});});
tourCanvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,id:e.pointerId};tourCanvas.setPointerCapture(e.pointerId);});
tourCanvas.addEventListener('pointermove',e=>{
  if(!drag||drag.id!==e.pointerId)return;
  yaw+=(e.clientX-drag.x)*.009; pitch=Math.max(-.65,Math.min(1.8,pitch+(e.clientY-drag.y)*.006));
  drag.x=e.clientX;drag.y=e.clientY;render(tourCanvas);
});
tourCanvas.addEventListener('lostpointercapture',()=>{drag=null;});
tourCanvas.addEventListener('keydown',e=>{
  if(!['Home','ArrowLeft','ArrowRight'].includes(e.key))return;
  e.preventDefault();yaw=e.key==='Home'?0:yaw+(e.key==='ArrowLeft'?-.15:.15);render(tourCanvas);
});
for(const canvas of contexts.keys())new ResizeObserver(()=>resize(canvas)).observe(canvas);
function settingsChanged(){render(homeCanvas);play();}
new MutationObserver(settingsChanged).observe(document.body,{attributes:true,attributeFilter:['data-theme','data-motion']});
reduced.addEventListener('change',settingsChanged);
document.addEventListener('visibilitychange',play);
resize(homeCanvas);
