import type { Effect } from './model';
import { particles, particleAt, qualities, type Particle, type PreviewQuality } from './particles';

const vertex=`#version 300 es
out vec2 uv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;
const fragment=`#version 300 es
precision highp float;
in vec2 uv;out vec4 color;uniform sampler2D image;uniform vec2 fit;uniform vec3 vignette;uniform int mode;
void main(){vec2 p=(uv-.5)*fit+.5;
if(mode==0 && (p.x<0.||p.y<0.||p.x>1.||p.y>1.)){color=vec4(0,0,0,1);return;}
vec3 rgb=texture(image,mode==0?p:uv).rgb;
if(mode==1){float u=clamp((length((uv-.5)*2.)-vignette.y)/vignette.z,0.,1.);rgb*=1.-vignette.x*u*u*(3.-2.*u);}
color=vec4(rgb,1.);}`;
const dustVertex=`#version 300 es
layout(location=0) in vec4 particle;out vec2 local;out float radius;out float alpha;
void main(){vec2 q=vec2((gl_VertexID==1||gl_VertexID==2||gl_VertexID==4)?1.:-1.,(gl_VertexID==2||gl_VertexID==4||gl_VertexID==5)?1.:-1.);
radius=particle.z;alpha=particle.w;local=q*(radius+2.);
vec2 pos=particle.xy+local;gl_Position=vec4(pos.x/540.-1.,1.-pos.y/960.,0.,1.);}`;
const dustFragment=`#version 300 es
precision highp float;in vec2 local;in float radius;in float alpha;out vec4 color;
void main(){float aa=max(fwidth(length(local)),.8);float a=(1.-smoothstep(radius-aa,radius+aa,length(local)))*alpha;color=vec4(1.,1.,1.,a);}`;

export class EffectGPU {
  readonly gl:WebGL2RenderingContext;
  private programs:WebGLProgram[]=[];
  private textures:WebGLTexture[]=[];
  private buffers:WebGLBuffer[]=[];
  private fbos:WebGLFramebuffer[]=[];
  private vaos:WebGLVertexArrayObject[]=[];
  private dust=new Map<string,Particle[]>();
  private pending=new Set<string>();
  private wanted=new Set<string>();
  private values=new Float32Array(120*4);
  private disposed=false;
  private size='';
  private sourceSize='';
  private uniforms:Record<string,WebGLUniformLocation|null>={};
  constructor(readonly canvas:HTMLCanvasElement) {
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:false,powerPreference:'low-power'});
    if(!gl)throw Error('WebGL2 kullanılamıyor. Efektsiz önizleme gösteriliyor; MP4 efektleri korunur.');
    this.gl=gl;
    try {
      this.programs.push(this.program(vertex,fragment));this.programs.push(this.program(dustVertex,dustFragment));
      for(const name of ['image','mode','fit','vignette'])this.uniforms[name]=gl.getUniformLocation(this.programs[0],name);
      for(let i=0;i<3;i++){const t=gl.createTexture();if(!t)throw Error('GPU texture ayrılamadı');this.textures.push(t);gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);}
      for(let i=0;i<2;i++){const f=gl.createFramebuffer();if(!f)throw Error('GPU framebuffer ayrılamadı');this.fbos.push(f);}
      const vao=gl.createVertexArray(),buffer=gl.createBuffer();if(!vao||!buffer)throw Error('GPU buffer ayrılamadı');
      this.vaos.push(vao);this.buffers.push(buffer);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,this.values.byteLength,gl.DYNAMIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);gl.vertexAttribDivisor(0,1);gl.bindVertexArray(null);
    } catch(error){this.dispose();throw error;}
  }
  private program(v:string,f:string) {
    const gl=this.gl,shaders:WebGLShader[]=[];const program=gl.createProgram();if(!program)throw Error('GPU program ayrılamadı');
    try {for(const [kind,text] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]] as const){const shader=gl.createShader(kind);if(!shader)throw Error('GPU shader ayrılamadı');shaders.push(shader);gl.shaderSource(shader,text);gl.compileShader(shader);if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader)||'Shader derlenemedi');gl.attachShader(program,shader);}
      gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'GPU program bağlanamadı');return program;
    } catch(error){gl.deleteProgram(program);throw error;} finally {for(const shader of shaders)gl.deleteShader(shader);}
  }
  prepare(effects:Effect[],invalidate:()=>void,onError:(error:unknown)=>void) {
    this.wanted=new Set(effects.filter(e=>e.enabled&&e.type==='floating_dust').map(e=>e.id));
    for(const id of this.dust.keys())if(!this.wanted.has(id))this.dust.delete(id);
    for(const id of this.wanted)if(!this.dust.has(id)&&!this.pending.has(id)){
      this.pending.add(id);void particles(id).then(data=>{if(!this.disposed&&this.wanted.has(id)){this.dust.set(id,data);invalidate();}}).catch(onError).finally(()=>this.pending.delete(id));
    }
  }
  draw(video:HTMLVideoElement|HTMLCanvasElement,effects:Effect[],quality:PreviewQuality,fit:'pad'|'crop',time=video instanceof HTMLVideoElement?video.currentTime:0) {
    const width=video instanceof HTMLVideoElement?video.videoWidth:video.width,height=video instanceof HTMLVideoElement?video.videoHeight:video.height;
    if(this.disposed||!width||(video instanceof HTMLVideoElement&&video.readyState<2))return false;
    const gl=this.gl,q=qualities[quality],key=`${q.width}x${q.height}`;
    if(this.size!==key){this.size=key;this.canvas.width=q.width;this.canvas.height=q.height;
      for(let i=0;i<2;i++){gl.bindTexture(gl.TEXTURE_2D,this.textures[i+1]);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,q.width,q.height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbos[i]);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,this.textures[i+1],0);if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('GPU framebuffer tamamlanamadı');}}
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.textures[0]);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
    const sourceKey=`${width}x${height}`;
    if(this.sourceSize!==sourceKey){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);this.sourceSize=sourceKey;}
    else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,video);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.viewport(0,0,q.width,q.height);gl.disable(gl.BLEND);
    const ratio=(width/height)/(9/16);
    const sx=fit==='pad'?Math.max(1,1/ratio):Math.min(1,1/ratio),sy=fit==='pad'?Math.max(1,ratio):Math.min(1,ratio);
    const pass=(texture:WebGLTexture,target:WebGLFramebuffer|null,mode:number,x=1,y=1,p=[0,1,1])=>{
      const program=this.programs[0];gl.bindVertexArray(null);gl.bindFramebuffer(gl.FRAMEBUFFER,target);gl.useProgram(program);gl.bindTexture(gl.TEXTURE_2D,texture);gl.uniform1i(this.uniforms.image,0);gl.uniform1i(this.uniforms.mode,mode);gl.uniform2f(this.uniforms.fit,x,y);gl.uniform3f(this.uniforms.vignette,p[0],p[1],p[2]);gl.drawArrays(gl.TRIANGLES,0,3);
    };
    let current=0;pass(this.textures[0],this.fbos[current],0,sx,sy);
    for(const effect of effects){if(!effect.enabled)continue;const p=effect.parameters;
      if(effect.type==='vignette'&&p.intensity){const next=1-current;pass(this.textures[current+1],this.fbos[next],1,1,1,[p.intensity,p.radius,p.softness]);current=next;}
      else if(effect.type==='floating_dust'&&p.opacity){const data=this.dust.get(effect.id);if(!data)continue;const count=Math.min(Math.round(p.density),q.particles);
        for(let i=0;i<count;i++){const a=particleAt(data[i],time,p.speed,p.size,p.opacity),offset=i*4;this.values[offset]=a.x;this.values[offset+1]=a.y;this.values[offset+2]=a.r;this.values[offset+3]=a.alpha;}
        gl.bindFramebuffer(gl.FRAMEBUFFER,this.fbos[current]);gl.useProgram(this.programs[1]);gl.bindVertexArray(this.vaos[0]);gl.bindBuffer(gl.ARRAY_BUFFER,this.buffers[0]);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.values,0,count*4);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArraysInstanced(gl.TRIANGLES,0,6,count);gl.disable(gl.BLEND);
      }
    }
    pass(this.textures[current+1],null,2);return true;
  }
  dispose() {
    if(this.disposed)return;this.disposed=true;const gl=this.gl;
    for(const b of this.buffers)gl.deleteBuffer(b);for(const v of this.vaos)gl.deleteVertexArray(v);for(const f of this.fbos)gl.deleteFramebuffer(f);for(const t of this.textures)gl.deleteTexture(t);for(const p of this.programs)gl.deleteProgram(p);
    if(!gl.isContextLost())gl.flush();
    this.buffers=[];this.vaos=[];this.fbos=[];this.textures=[];this.programs=[];this.uniforms={};this.dust.clear();this.wanted.clear();this.pending.clear();this.canvas.width=1;this.canvas.height=1;
  }
}
