const vertexShader = `
attribute vec3 position;
attribute vec3 pigment;
attribute float windowLight;
uniform vec3 eye, right, up, forward;
uniform vec2 lens;
uniform float night, horizon;
varying vec3 tone;
varying float opacity;
varying vec3 mineralPoint;
varying float rock;
varying float glaze;
void main() {
  vec3 delta = position - eye;
  float depth = dot(delta, forward);
  gl_Position = vec4(dot(delta, right) * lens.x, dot(delta, up) * lens.y + horizon * depth,
                     1.002 * depth - .2002, depth);
  rock = step(windowLight,-.5);
  glaze = step(1.5,windowLight);
  mineralPoint = position;
  float depthInRock = max(0., -windowLight-1.);
  float mist = clamp((depth - 17.) * .009, 0., .32) + smoothstep(.12, 1.55, depthInRock) * .48;
  float litWindow = step(.5,windowLight) * (1.-glaze);
  vec3 moon = mix(pigment * vec3(.38, .52, .62), vec3(.98,.73,.39), litWindow);
  tone = mix(mix(pigment, moon, night), mix(vec3(.80,.85,.79),vec3(.22,.32,.37),night), mist);
  opacity = 1. - smoothstep(.38, 1.70, depthInRock);
}`;
const fragmentShader = `
precision highp float;
varying vec3 tone;
varying float opacity;
varying vec3 mineralPoint;
varying float rock;
varying float glaze;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float grain(vec2 p) {
  vec2 cell=floor(p), f=fract(p);
  f=f*f*(3.0-2.0*f);
  return mix(mix(hash(cell),hash(cell+vec2(1,0)),f.x),
             mix(hash(cell+vec2(0,1)),hash(cell+vec2(1,1)),f.x),f.y);
}
void main() {
  vec3 color=tone;
  if(rock>.5) {
    vec2 p=vec2(mineralPoint.x*.86+mineralPoint.z*.71,mineralPoint.y);
    float fold=grain(p*vec2(2.0,.75));
    vec2 vein=vec2(p.x*13.0+fold*4.5+p.y*.95,p.y*2.1);
    float crevice=grain(vein), stone=grain(p*3.3), grit=grain(p*27.);
    float shade=.67+.42*stone+.30*crevice+.13*grit;
    color=color*shade+vec3(.095,.08,.045)*smoothstep(.63,.89,crevice);
    color-=vec3(.075,.073,.06)*(1.-smoothstep(.15,.34,crevice));
  }
  if(glaze>.5) {
    float fleck=grain(mineralPoint.xz*12.);
    float course=fract(mineralPoint.y*24.+fleck*.08);
    color=color*(.94+.10*fleck-.095*(1.-smoothstep(.0,.18,course)));
  }
  gl_FragColor=vec4(color,opacity);
}`;

function basis(eye,target) {
  const direction = target.map((v,i)=>v-eye[i]);
  const length = Math.hypot(...direction);
  const [x,y,z] = direction.map(v=>v/length);
  const flat = Math.hypot(x,z);
  return { forward: [x,y,z], right: [-z/flat,0,x/flat], up: [-x*y/flat,flat,-z*y/flat] };
}

function makeProgram(gl) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER,vertexShader],[gl.FRAGMENT_SHADER,fragmentShader]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return program;
}

function gpuRenderer(gl, mesh) {
  const program = makeProgram(gl);
  gl.useProgram(program);
  const vertexCount = mesh.triangles.length/7;
  const data = new Float32Array(mesh.triangles.length+mesh.lines.length);
  data.set(mesh.triangles);
  data.set(mesh.lines,mesh.triangles.length);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
  for(const [name,size,offset] of [['position',3,0],['pigment',3,12],['windowLight',1,24]]){
    const index=gl.getAttribLocation(program,name);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index,size,gl.FLOAT,false,28,offset);
  }
  const u = Object.fromEntries(['eye','right','up','forward','lens','night','horizon']
    .map(name=>[name,gl.getUniformLocation(program,name)]));
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0,0,0,0);
  return {
    animated: true,
    draw({eye,target,focal,offset,night}, width, height) {
      if (gl.isContextLost()) return;
      gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const axes=basis(eye,target);
      for(const axis of ['right','up','forward'])gl.uniform3fv(u[axis],axes[axis]);
      gl.uniform3fv(u.eye,eye);
      gl.uniform2f(u.lens,2*focal/width,2*focal/height);
      gl.uniform1f(u.horizon,1-2*offset);
      gl.uniform1f(u.night,night?1:0);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1,1);
      gl.drawArrays(gl.TRIANGLES,0,vertexCount);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.drawArrays(gl.LINES,vertexCount,mesh.lines.length/7);
    },
  };
}

// Keep the same twelve buildings, camera and controls on devices without WebGL.
// Software rendering settles immediately on a viewpoint to keep navigation responsive.
function softwareRenderer(context, mesh) {
  const palette=new Map();
  return {
    animated: false,
    draw({eye,target,focal,offset,night},width,height) {
      const {right,up,forward}=basis(eye,target);
      context.setTransform(context.canvas.width/width,0,0,context.canvas.height/height,0,0);
      context.clearRect(0,0,width,height);
      const projected=[];
      function addPrimitives(data,points) {
        for(let i=0;i<data.length;i+=points*7){
          const polygon=[];
          let depth=0;
          for(let j=i;j<i+points*7;j+=7){
            const x=data[j]-eye[0],y=data[j+1]-eye[1],z=data[j+2]-eye[2];
            const distance=x*forward[0]+y*forward[1]+z*forward[2];
            if(distance<=.12)break;
            const scale=focal/distance;
            polygon.push([width/2+(x*right[0]+z*right[2])*scale,height*offset-(x*up[0]+y*up[1]+z*up[2])*scale]);
            depth+=distance/points;
          }
          if(polygon.length!==points)continue;
          const [a,b,c]=polygon;
          if(c && Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))<.45)continue;
          if(!c && Math.hypot(b[0]-a[0],b[1]-a[1])<2)continue;
          if([0,1].some(axis=>polygon.every(p=>p[axis]<0)||polygon.every(p=>p[axis]>(axis?height:width))))continue;
          const color=data.subarray(i+3,i+6),light=Number(data[i+6]===1);
          const depthInRock=Math.max(0,-data[i+6]-1);
          const mist=Math.min(.32,Math.max(0,depth-17)*.009)+Math.min(.48,depthInRock*.31);
          const alpha=Math.round(12*Math.min(1,Math.max(0,(1.7-depthInRock)/1.32)))/12;
          const tint=Math.round(mist*12)/12;
          const key=[...color,light,night,tint,alpha].join('/');
          if(!palette.has(key)){
            const channel=Array.from(color,(v,k)=>{
              if(night)v=light?[.98,.73,.39][k]:v*[.38,.52,.62][k];
              return Math.round(255*(v*(1-tint)+(night?[.22,.32,.37]:[.80,.85,.79])[k]*tint));
            });
            palette.set(key,'rgba('+channel.join(',')+','+alpha+')');
          }
          projected.push({ polygon, color:palette.get(key), depth:depth-(c?0:.015) });
        }
      }
      addPrimitives(mesh.triangles,3);
      addPrimitives(mesh.lines,2);
      projected.sort((a,b)=>b.depth-a.depth);
      context.lineWidth=.72;
      for(const {polygon,color} of projected){
        context.beginPath();
        context.moveTo(...polygon[0]);
        context.lineTo(...polygon[1]);
        if(polygon.length===3){
          context.lineTo(...polygon[2]);
          context.fillStyle=color;
          context.fill();
        }else{
          context.strokeStyle=color;
          context.stroke();
        }
      }
    },
  };
}

export function createRenderer(canvas, mesh) {
  const gl=canvas.getContext('webgl',{alpha:true,antialias:true,powerPreference:'low-power'});
  if(gl)return gpuRenderer(gl,mesh);
  const context=canvas.getContext('2d');
  return context ? softwareRenderer(context,mesh) : null;
}
