// Tower positions are local to their terrace: x, z, width, depth, storeys.
// The entrance hall and its bridge share the origin of the old walking tour.
export const cities = [
  { name: '玉京城', center: [0, 0, 0], size: 4.1, roof: 0,
    towers: [[0, .2, 1.17, .84, 3], [-2.39, -.05, .71, .59, 1],
      [2.39, .05, .70, .56, 1], [1.00, -2.05, .85, .62, 2, .35]] },
  { name: '绛阙城', center: [8.5, 1.32, -4.9], size: 3.1, roof: 1,
    towers: [[-.15, -.62, 1.02, .72, 2], [-1.53, .62, .58, .48, 1], [1.53, .32, .62, .5, 1]] },
  { name: '青霄城', center: [-7.7, .92, -4.1], size: 2.62, roof: 2,
    towers: [[-.66, -.36, .80, .70, 3], [1.07, .38, .62, .52, 1]] },
  { name: '玄圃城', center: [-3.9, 2.75, -12.7], size: 2.77, roof: 2,
    towers: [[-.87, .14, .81, .63, 2], [.98, -.37, .74, .61, 2]] },
  { name: '望舒城', center: [5.1, 3.45, -14.6], size: 2.26, roof: 0,
    towers: [[0, 0, .79, .67, 4]] },
];

export function bridgePoint(t, side = 0, height = 0) {
  return [-4.6 * (1 - t) + .67 * side, .05 + .32 * Math.sin(Math.PI * t) + height,
    4.95 - 3.52 * t + .86 * side];
}

const tau = Math.PI * 2;
const roofColors = [
  ['#6e897b', '#476b67', '#375852', '#86a398'],
  ['#d5ad68', '#b38546', '#98723f', '#e3c282'],
  ['#6b858d', '#536d79', '#465e68', '#93a5a5'],
];
const stone = ['#d9d7c3', '#bfc9bd', '#9aafa9', '#e7e3d0'];
const plaster = ['#eedfbb', '#e4dabd', '#c7c4ac', '#e7dfca'];
const rockTints = ['#4a6d68', '#668579', '#a1ac95', '#345855', '#728571'];
const rgb = hex => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
const colors = new Map();
function pigment(hex) {
  if (!colors.has(hex)) colors.set(hex, rgb(hex));
  return colors.get(hex);
}

export function buildCapital() {
  const triangles = [], lines = [];
  let origin = [0, 0, 0], seed = 1945, cliffScale = 1;
  const noise = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  function vertex(list, p, color, lamp) {
    // Negative material values encode depth beneath this island's own tree line.
    const material=lamp<0 ? -1 + Math.min(0,p[1])/cliffScale : lamp;
    list.push(p[0] + origin[0], p[1] + origin[1], p[2] + origin[2], ...color, material);
  }
  function face(points, tint, lamp = 0) {
    const color = pigment(tint);
    for (let i = 1; i < points.length - 1; i++) {
      for (const p of [points[0], points[i], points[i + 1]]) vertex(triangles, p, color, lamp);
    }
  }
  function line(path, tint) {
    const color = pigment(tint);
    for (let i = 1; i < path.length; i++) {
      vertex(lines, path[i - 1], color, 0);
      vertex(lines, path[i], color, 0);
    }
  }
  function band(low, high, tints) {
    low.forEach((a, i) => {
      const next = (i + 1) % low.length;
      face([a, low[next], high[next], high[i]], tints[i % tints.length]);
    });
  }
  function rectangle(x, y, z, w, d) {
    return [[x-w,y,z-d], [x+w,y,z-d], [x+w,y,z+d], [x-w,y,z+d]];
  }
  function box(x, y, z, w, d, h, sides, top = sides[0]) {
    const upper = rectangle(x, y+h, z, w, d);
    band(rectangle(x, y, z, w, d), upper, sides);
    face(upper, top);
  }
  function ring(x, y, z, radius, depth, sides) {
    return Array.from({ length: sides }, (_, i) => {
      const angle = tau * i / sides;
      return [x + radius * Math.cos(angle), y, z + depth * Math.sin(angle)];
    });
  }
  function post(x, y, z, radius, height, palette) {
    const upper = ring(x,y+height,z,radius,radius,6);
    band(ring(x,y,z,radius,radius,6), upper, palette);
    face(upper, palette[0]);
  }
  function cliff(size, depth) {
    cliffScale=size;
    const n = 80, phase=noise()*tau;
    const rim = Array.from({ length: n }, (_, i) => {
      const a = i * tau / n;
      const r = size * (1.01 + .12*Math.sin(a*3+phase) + .085*Math.cos(a*5-phase)
        + .045*Math.sin(a*12+phase) + .036*noise());
      return [Math.cos(a)*r, Math.sin(a)*r*.80];
    });
    let previous;
    for (const [level, scale, drift] of [[0,1,0],[-.06,1.04,0],[-.14,.99,0],[-.39,.97,.025],
      [-.51,.91,.04],[-.77,.94,.055],[-1.05,.79,.09],[-1.63,.69,.17],[-2.16,.46,.21],[-2.8,.23,.28]]) {
      const boundary = rim.map(([x,z], i) => [
        x * scale + drift * size + .045 * size * Math.cos(i*.9+level),
        level * depth + (level ? noise()*.07*size : 0), z*(scale+.035*Math.sin(i*.3+level+phase)),
      ]);
      if (!previous) {
        boundary.forEach((p,i) => face([[0,0,0],p,boundary[(i+1)%n]], '#a7ad93'));
      } else {
        boundary.forEach((p,i) => {
          const j=(i+1)%n, sun = Math.cos(i*tau/n-.6);
          const tone = Math.max(0, Math.min(4, Math.floor((sun+1)*1.35 + noise()*1.8)));
          face([previous[i],previous[j],boundary[j],p],rockTints[[3,0,4,1,2][tone]],-1);
        });
      }
      previous = boundary;
    }
  }
  function pine(x, y, z, size) {
    const trunk = ['#625748', '#766954'];
    post(x,y,z,.05*size,size*.62,trunk);
    for(let j=0;j<4;j++){
      const a=j*2.4, cx=x+Math.cos(a)*size*(.25-j*.035), cz=z+Math.sin(a)*size*.19;
      const cy=y+size*(.43+j*.115), r=size*(.38-j*.048);
      line([[x,cy-size*.24,z],[cx,cy,cz]],trunk[0]);
      const edge=ring(cx,cy,cz,r,r*.69,13);
      edge.forEach((p,i)=>{
        p[1]+=noise()*.045*size;
        face([p,edge[(i+1)%edge.length],[cx,cy+size*.13,cz]],['#3c5e54','#567566','#668272'][i%3]);
      });
    }
  }
  function roof(x,y,z,w,d,theme,topFloor) {
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
    const ridge = topFloor ? w*.36 : w*.27;
    const h = d*(topFloor ? .63 : .50);
    for(let side=0;side<4;side++){
      const a=corners[side], b=corners[(side+1)%4];
      const point=(t,k)=>{
        const nx=a[0]+(b[0]-a[0])*t, nz=a[1]+(b[1]-a[1])*t;
        return [x+nx*(w*(1-k)+ridge*k),
          y+h*k*k+d*(.18*Math.pow(Math.abs(t*2-1),3)*(1-k)+.095*k),
          z+nz*d*(1-k)];
      };
      const tint=roofColors[theme][side], tiles=side%2===0?18:12;
      const edge=[];
      for(let i=0;i<tiles;i++){
        const t=i/tiles, next=(i+1)/tiles;
        const rib=[];
        for(let j=0;j<4;j++){
          const v=j/4, end=(j+1)/4;
          face([point(t,v),point(next,v),point(next,end),point(t,end)],tint,2);
          rib.push(point(t,v));
        }
        rib.push(point(t,1));
        line(rib,theme===1?'#c6a670':'#788d80');
        edge.push(point(t,0));
      }
      edge.push(point(1,0));
      for(let i=1;i<edge.length;i++){
        const a=edge[i-1],b=edge[i],under=p=>[p[0],p[1]-d*.045,p[2]];
        face([under(a),under(b),b,a],'#cfad69');
      }
      line(edge,'#e8c989');
      const tip=point(0,0);
      line([point(0,1),point(0,.66),point(0,.33),tip,
        [tip[0]+(tip[0]-x)*.04,tip[1]+d*.12,tip[2]+(tip[2]-z)*.04]],'#d4b370');
    }
    const high=y+h+d*.095;
    box(x,high-.026*d,z,ridge,.028*d,.06*d,['#9c793f','#c4a260']);
    for(const sign of [-1,1]){
      const r=x+sign*ridge;
      face([[r-sign*.095*w,high,z],[r+sign*.07*w,high+d*.14,z],
        [r+sign*.07*w,high+d*.22,z],[r-sign*.035*w,high+d*.11,z]],'#c5a05b');
    }
    return high;
  }
  function lantern(x,y,z,size) {
    const at=(level,radius)=>ring(x,y+size*level,z,size*radius,size*radius,12);
    const silk=['#a95937','#bb7144','#c8844d','#aa603c'];
    const trim=['#ac884c','#c09b5b'];
    line([[x,y+size*.16,z],[x,y,z]],'#907546');
    band(at(0,.23),at(-.13,.40),silk);
    band(at(-.13,.40),at(-.52,.40),silk);
    band(at(-.52,.40),at(-.66,.23),silk);
    band(at(-.66,.24),at(-.71,.24),trim);
    for(const offset of [-.065,0,.065]){
      line([[x,y-.71*size,z],[x+offset*size,y-1.04*size,z]],'#ae773d');
    }
  }
  function pavilion([x,z,w,d,floors,terraceRise=0],theme) {
    const start=.075, baseH=d*.24+terraceRise;
    box(x,start,z,w*.91,d*.92,baseH,stone);
    box(x,start+baseH,z,w*.96,d*.97,d*.052,stone);
    for(let i=0;i<4;i++)box(x,start,z+d*(.95+.09*i),w*.27,d*.058,baseH*(1-i/4),stone);
    let y=start+baseH+d*.052;
    for(let f=0;f<floors;f++){
      const sx=w*(1-f*.15), sz=d*(1-f*.15), h=sz*(f===0?.83:.65);
      box(x,y,z,sx*.59,sz*.56,h,plaster);
      const corners=rectangle(x,y,z,sx*.60,sz*.57);
      for(let side=0;side<4;side++){
        const a=corners[side], b=corners[(side+1)%4];
        const wall=(t,k)=>[a[0]+(b[0]-a[0])*t,y+h*k,a[2]+(b[2]-a[2])*t];
        const bays=side%2===0?3:2;
        for(let j=0;j<bays;j++){
          const l=(j+.10)/bays,r=(j+.90)/bays;
          const door=f===0&&side===2&&j===1, sill=door?.02:.16;
          face([wall(l,sill),wall(r,sill),wall(r,.90),wall(l,.90)],'#71513e');
          const strokeAt=(v,tint)=>line([wall(l,v),wall(r,v)],tint);
          const margin=(r-l)*.065,wl=l+margin,wr=r-margin;
          const pane=(t,v)=>{const p=wall(t,v);return [x+(p[0]-x)*1.001,p[1],z+(p[2]-z)*1.001];};
          face([pane(wl,.36),pane(wr,.36),pane(wr,.82),pane(wl,.82)],'#3d5951',1);
          for(let k=0;k<=6;k++){
            const t=wl+(wr-wl)*k/6;
            line([pane(t,.36),pane(t,.82)],'#aa8c61');
            if(k<6){
              const next=wl+(wr-wl)*(k+1)/6;
              line([pane(t,.68),pane((t+next)/2,.76),pane(next,.68)],'#c4aa75');
            }
          }
          for(const v of [.36,.52,.65,.82])line([pane(wl,v),pane(wr,v)],'#b59769');
          strokeAt(.28,'#aa8558');
          strokeAt(.88,'#c2a36c');
          if(door)line([pane((l+r)/2,.03),pane((l+r)/2,.90)],'#d5ab68');
        }
      }
      const pillars=['#9d6545','#946145','#754e3e','#b68259'];
      for(const X of [-1,0,1]){
        for(const Z of [-1,1]){
          const px=x+X*sx*.79,pz=z+Z*sz*.74;
          post(px,y,pz,.03*sz,h,pillars);
          box(px,y+h*.86,pz,sz*.075,sz*.063,h*.10,pillars);
          box(px,y+h*.95,pz,sz*.123,sz*.09,h*.07,pillars);
        }
      }
      face(rectangle(x,y+h,z,sx*.87,sz*.82),'#695942');
      box(x,y+h,z,sx*.86,sz*.81,sz*.065,['#3f635b','#466d61','#385d54','#4e7567']);
      box(x,y+h+.027*sz,z,sx*.87,sz*.82,.023*sz,['#927844','#c9a36a','#ab8a53','#d4b479']);
      if(f===0)for(const X of [-1,1])for(const Z of [-1,1]){
        lantern(x+X*sx*.91,y+h-.06*sz,z+Z*sz*.79,sz*.27);
      }
      const glaze=(w>1.1&&f===floors-1)?1:theme;
      const high=roof(x,y+h+sz*.065,z,sx*1.08,sz*1.12,glaze,f===floors-1);
      y=high-sz*.13;
      if(f<floors-1)box(x,y,z,sx*.66,sz*.66,sz*.06,stone);
    }
  }
  function terrace(city) {
    const r=city.size;
    // A pale perimeter walkway and small, spaced posts give each skyline a scale.
    const outline=ring(0,.015,0,r*.86,r*.65,32);
    const cap=outline.map(([x,y,z])=>[x,y+.12,z]);
    band(outline,cap,stone);
    face(cap,'#d9dac2');
    for(let i=0;i<outline.length;i++){
      if(i>=7&&i<=9)continue;
      const [x,y,z]=cap[i],next=cap[(i+1)%cap.length];
      box(x,y,z,.04,.04,.15,stone);
      line([[x,y+.10,z],[next[0],next[1]+.10,next[2]]],'#eee7cd');
    }
    for(const tower of city.towers)pavilion(tower,city.roof);
    for(const [u,v,s] of [[-.72,.31,.82],[.70,.33,.71],[-.32,-.72,.59]])pine(u*r,.06,v*r,s);
  }
  for(const city of cities){
    origin=city.center;
    cliff(city.size,city.size*.84);
    terrace(city);
  }
  origin=[-4.6,-.05,4.95];
  cliff(1.32,1.24);
  pine(-.69,0,-.12,1);
  // Carved stone at the trailhead.
  box(-.43,.02,-.05,.24,.15,.13,stone);
  box(-.43,.15,-.05,.16,.095,.87,stone);
  box(-.43,1.02,-.05,.18,.11,.07,stone);
  origin=[0,0,0];
  const path=t=>bridgePoint(t);
  function bridge(point,segments,width) {
    for(let i=0;i<segments;i++){
      const left=point(i/segments),right=point((i+1)/segments);
      const dx=right[0]-left[0],dz=right[2]-left[2],len=Math.hypot(dx,dz);
      const edge=(p,side,h=0)=>[p[0]-dz*side*width/len,p[1]+h,p[2]+dx*side*width/len];
      face([edge(left,-1),edge(right,-1),edge(right,1),edge(left,1)],i%2?'#d1c9ac':'#dcd3bb');
      for(const side of [-1,1]){
        face([edge(left,side,-.16),edge(right,side,-.16),edge(right,side),edge(left,side)],'#a3ada0');
        line([edge(left,side,.21),edge(right,side,.21)],'#d4c7a0');
        if(i%3===0){const [x,y,z]=edge(left,side);box(x,y,z,.032,.032,.25,stone);}
      }
    }
  }
  bridge(path,30,.31);
  // Higher crossings bind the five city platforms visually without adding extra towers.
  for(const [start,end] of [[[2.4,.12,-1.3],[6.65,1.44,-4.2]],[[-2.7,.12,-1.3],[-6.0,1.05,-3.7]],
    [[-6.9,1.00,-5.5],[-4.1,2.87,-11]],[[7.75,1.44,-6.55],[5.48,3.58,-13.22]]]){
    bridge(t=>start.map((v,i)=>v+(end[i]-v)*t+(i===1?.43*Math.sin(Math.PI*t):0)),21,.20);
  }
  return { triangles: new Float32Array(triangles), lines: new Float32Array(lines) };
}
