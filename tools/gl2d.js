/* ===== GL2D: kontekst zgodny z CanvasRenderingContext2D, rysujący przez WebGL2 ===== */
class GLGrad{constructor(t,a){this.t=t;this.a=a;this.stops=[];this.ramp=null}addColorStop(o,c){this.stops.push([o,c]);this.ramp=null}}
class GLPat{constructor(s,r){this.src=s;this.rep=r}}
class GL2D{
  static _gid=0;
  constructor(cv){
    const gl=cv.getContext('webgl2',{alpha:false,antialias:true,stencil:true,depth:false,premultipliedAlpha:true,preserveDrawingBuffer:false,powerPreference:'high-performance'});
    if(!gl)throw new Error('no webgl2');
    this.gl=gl;this.canvas=cv;
    this.m=[1,0,0,1,0,0];this.stack=[];
    this.fillStyle='#000';this.strokeStyle='#000';this.lineWidth=1;this.lineCap='butt';this.lineJoin='miter';this.miterLimit=10;
    this.globalAlpha=1;this.globalCompositeOperation='source-over';this.font='10px sans-serif';this.textAlign='start';this.textBaseline='alphabetic';
    this.shadowBlur=0;this.shadowColor='rgba(0,0,0,0)';this.shadowOffsetX=0;this.shadowOffsetY=0;this.imageSmoothingEnabled=true;
    this.dash=[];this.clipDepth=0;this.clipBoxes=[];
    this.path=[];this.cur=null;
    this.stat={clipSkip:0,texFail:0,maxDepth:0};this.texCache=new WeakMap();this.colCache=new Map();this.rampCache=new Map();this.textCache=new Map();
    this.t2=document.createElement('canvas');this.t2.width=this.t2.height=8;this.c2=this.t2.getContext('2d',{willReadFrequently:true});
    this.tx=document.createElement('canvas');this.txc=this.tx.getContext('2d');
    this.MAXV=24000;this.vb=new Float32Array(this.MAXV*12);this.nv=0;this.bs=null;
    this._init();
  }
  _sh(type,src){const gl=this.gl,s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s}
  _init(){
    const gl=this.gl;
    const vs=`#version 300 es
in vec2 a_pos;in vec2 a_uv;in vec4 a_col;in vec4 a_cl;
uniform vec2 u_res;out vec2 v_dev;out vec2 v_uv;out vec4 v_col;out vec4 v_cl;
void main(){v_dev=a_pos;v_uv=a_uv;v_col=a_col;v_cl=a_cl;gl_Position=vec4(a_pos.x/u_res.x*2.-1.,1.-a_pos.y/u_res.y*2.,0.,1.);}`;
    const fs=`#version 300 es
precision highp float;
in vec2 v_dev;in vec2 v_uv;in vec4 v_col;in vec4 v_cl;
uniform int u_mode;uniform int u_ovl;uniform sampler2D u_tex;uniform sampler2D u_ramp;uniform sampler2D u_dst;
uniform mat3 u_inv;uniform vec4 u_g0;uniform vec4 u_g1;uniform vec2 u_res;uniform vec2 u_ptex;
out vec4 o;
vec4 ramp(float t){return texture(u_ramp,vec2(clamp(t,0.,1.)*(255./256.)+.5/256.,.5));}
void main(){
  vec4 c;
  if(u_mode==0)c=v_col;
  else if(u_mode==1){vec2 uv=clamp(v_uv,v_cl.xy,v_cl.zw);c=texture(u_tex,uv)*v_col.a;}
  else if(u_mode==2){vec2 p=(u_inv*vec3(v_dev,1.)).xy;vec2 d=u_g0.zw-u_g0.xy;float t=dot(p-u_g0.xy,d)/max(dot(d,d),1e-9);c=ramp(t)*v_col.a;}
  else if(u_mode==3){
    vec2 p=(u_inv*vec3(v_dev,1.)).xy;vec2 cd=u_g1.xy-u_g0.xy;float r0=u_g0.z,dr=u_g1.z-u_g0.z;
    vec2 pd=p-u_g0.xy;float a=dot(cd,cd)-dr*dr;float b=dot(pd,cd)+r0*dr;float cc=dot(pd,pd)-r0*r0;
    float t=0.;bool ok=false;
    if(abs(a)<1e-6){if(abs(b)>1e-9){t=cc/(2.*b);ok=(r0+t*dr)>=0.;}}
    else{float disc=b*b-a*cc;if(disc>=0.){float s=sqrt(disc);float t1=(b+s)/a,t2=(b-s)/a;float hi=max(t1,t2),lo=min(t1,t2);
      if(r0+hi*dr>=0.){t=hi;ok=true;}else if(r0+lo*dr>=0.){t=lo;ok=true;}}}
    c=ok?ramp(t)*v_col.a:vec4(0.);
  }
  else if(u_mode==5){c=v_col*texture(u_tex,v_uv).a;}
  else{vec2 p=(u_inv*vec3(v_dev,1.)).xy;c=texture(u_tex,p/u_ptex)*v_col.a;}
  if(u_ovl==1){
    vec3 d=texture(u_dst,gl_FragCoord.xy/u_res*vec2(1.,1.)).rgb;float sa=c.a;vec3 cs=sa>0.?c.rgb/sa:vec3(0.);
    vec3 lo=2.*d*cs;vec3 hi=1.-2.*(1.-d)*(1.-cs);vec3 B=mix(hi,lo,step(d,vec3(.5)));
    o=vec4(sa*B+(1.-sa)*d,1.);
  } else o=c;
}`;
    const p=gl.createProgram();gl.attachShader(p,this._sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,this._sh(gl.FRAGMENT_SHADER,fs));
    gl.bindAttribLocation(p,0,'a_pos');gl.bindAttribLocation(p,1,'a_uv');gl.bindAttribLocation(p,2,'a_col');gl.bindAttribLocation(p,3,'a_cl');
    gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
    this.prog=p;this.U={};for(const n of['u_res','u_mode','u_ovl','u_tex','u_ramp','u_dst','u_inv','u_g0','u_g1','u_ptex'])this.U[n]=gl.getUniformLocation(p,n);
    // blur program
    const bfs=`#version 300 es
precision highp float;in vec2 v_dev;uniform sampler2D u_tex;uniform vec2 u_res;uniform vec2 u_dir;uniform float u_sig;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/u_res;vec4 s=vec4(0.);float w=0.;int n=int(ceil(u_sig*2.5));
 for(int i=-24;i<=24;i++){if(i<-n||i>n)continue;float k=exp(-float(i*i)/(2.*u_sig*u_sig));s+=texture(u_tex,uv+u_dir*float(i)/u_res)*k;w+=k;}
 o=s/w;}`;
    const bp=gl.createProgram();gl.attachShader(bp,this._sh(gl.VERTEX_SHADER,vs));gl.attachShader(bp,this._sh(gl.FRAGMENT_SHADER,bfs));
    gl.bindAttribLocation(bp,0,'a_pos');gl.bindAttribLocation(bp,1,'a_uv');gl.bindAttribLocation(bp,2,'a_col');gl.bindAttribLocation(bp,3,'a_cl');
    gl.linkProgram(bp);if(!gl.getProgramParameter(bp,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(bp));
    this.bprog=bp;this.BU={};for(const n of['u_res','u_tex','u_dir','u_sig'])this.BU[n]=gl.getUniformLocation(bp,n);
    this.vao=gl.createVertexArray();gl.bindVertexArray(this.vao);
    this.buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferData(gl.ARRAY_BUFFER,this.vb.byteLength,gl.DYNAMIC_DRAW);
    const S=12*4;gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,S,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,S,8);
    gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,4,gl.FLOAT,false,S,16);gl.enableVertexAttribArray(3);gl.vertexAttribPointer(3,4,gl.FLOAT,false,S,32);
    // tekstura zastępcza i dst
    this.dstTex=null;this.dstW=0;this.dstH=0;this.fbo=null;
    this.white=this._mkTex();gl.bindTexture(gl.TEXTURE_2D,this.white);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    gl.enable(gl.BLEND);gl.disable(gl.DEPTH_TEST);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    this.W=cv_w(this.canvas);this.H=cv_h(this.canvas);
  }
  _mkTex(){const gl=this.gl,t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return t}
  /* ---- cykl klatki ---- */
  beginFrame(){const gl=this.gl;this.W=this.canvas.width;this.H=this.canvas.height;
    if(this.postOn!==false)this._setupRT();else this.rt=null;
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.rt);gl.viewport(0,0,this.W,this.H);
    gl.useProgram(this.prog);gl.bindVertexArray(this.vao);gl.stencilMask(0xff);gl.colorMask(true,true,true,true);gl.disable(gl.STENCIL_TEST);gl.disable(gl.SCISSOR_TEST);gl.clearColor(0,0,0,1);gl.clearStencil(0);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
    this.m=[1,0,0,1,0,0];this.stack=[];this.clipDepth=0;this.clipBoxes=[];this.nv=0;this.bs=null;this.resetState()}
  /* ---- cel renderowania (MSAA) i postprocess ---- */
  _setupRT(){const gl=this.gl,W=this.W,H=this.H;
    if(this.rtW===W&&this.rtH===H&&this.rt)return;
    try{
      this._freeRT();
      const ns=Math.min(4,gl.getParameter(gl.MAX_SAMPLES)||0);
      const rc=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rc);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,ns,gl.RGBA8,W,H);
      const rd=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rd);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,ns,gl.DEPTH24_STENCIL8,W,H);
      const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rc);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,rd);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw new Error('msaa fbo');
      const mk=(w,h)=>{const t=this._mkTex();gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);const fb=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f:fb,w,h}};
      this.sceneRT=mk(W,H);this.dstRT=mk(W,H);
      this.bl=[];for(let i=1;i<=3;i++){const w=Math.max(2,W>>i),h=Math.max(2,H>>i);this.bl.push([mk(w,h),mk(w,h)])}
      this.rtObj={rc,rd,f};this.rt=f;this.rtW=W;this.rtH=H;
      if(!this.pprog)this._initPost();
    }catch(err){console.warn('Postprocess wyłączony:',err);this._freeRT();this.postOn=false;this.rt=null}
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.rt)}
  _freeRT(){const gl=this.gl;if(this.rtObj){gl.deleteRenderbuffer(this.rtObj.rc);gl.deleteRenderbuffer(this.rtObj.rd);gl.deleteFramebuffer(this.rtObj.f)}
    for(const o of[this.sceneRT,this.dstRT].concat(this.bl?this.bl.flat():[])){if(o){gl.deleteTexture(o.t);gl.deleteFramebuffer(o.f)}}
    this.rtObj=null;this.sceneRT=this.dstRT=null;this.bl=null;this.rt=null;this.rtW=0}
  _initPost(){const gl=this.gl;
    const vs=`#version 300 es
in vec2 a_pos;uniform vec2 u_res;void main(){gl_Position=vec4(a_pos.x/u_res.x*2.-1.,1.-a_pos.y/u_res.y*2.,0.,1.);}`;
    const mkp=(fs,names)=>{const p=gl.createProgram();gl.attachShader(p,this._sh(gl.VERTEX_SHADER,vs));gl.attachShader(p,this._sh(gl.FRAGMENT_SHADER,fs));gl.bindAttribLocation(p,0,'a_pos');gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));const u={};for(const n of names.concat(['u_res']))u[n]=gl.getUniformLocation(p,n);return{p,u}};
    this.pbright=mkp(`#version 300 es
precision highp float;uniform sampler2D u_tex;uniform vec2 u_res;uniform vec2 u_src;uniform float u_thr;uniform float u_knee;out vec4 o;
void main(){vec2 uv=gl_FragCoord.xy/u_res;vec2 d=.5/u_src;vec3 c=(texture(u_tex,uv+d*vec2(-1,-1)).rgb+texture(u_tex,uv+d*vec2(1,-1)).rgb+texture(u_tex,uv+d*vec2(-1,1)).rgb+texture(u_tex,uv+d*vec2(1,1)).rgb)*.25;
 float l=max(c.r,max(c.g,c.b));float w=clamp((l-u_thr)/u_knee,0.,1.);w=w*w*(3.-2.*w);o=vec4(c*w,1.);}`,['u_tex','u_src','u_thr','u_knee']);
    this.ppost=mkp(`#version 300 es
precision highp float;uniform sampler2D u_scene;uniform sampler2D u_b1;uniform sampler2D u_b2;uniform sampler2D u_b3;uniform vec2 u_res;
uniform float u_bloom;uniform vec3 u_gain;uniform vec3 u_lift;uniform float u_sat;uniform float u_con;
uniform float u_time;uniform float u_fog;uniform float u_rain;uniform float u_scroll;uniform float u_hz;uniform float u_day;out vec4 o;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.;a*=.5;}return s;}
void main(){vec2 uv=gl_FragCoord.xy/u_res;vec3 c=texture(u_scene,uv).rgb;
 if(u_fog>.001){float asp=u_res.x/u_res.y;vec2 q=vec2((uv.x*asp*2.2)+u_scroll*.0006,uv.y*2.6);
  float n=fbm(q+vec2(u_time*.05,0.))*.65+fbm(q*1.9-vec2(u_time*.08,u_time*.01))*.35;
  float band=smoothstep(.0,.35,1.-abs(uv.y-u_hz)*1.6);
  vec3 fc=mix(vec3(.55,.58,.6),vec3(.12,.14,.17),1.-u_day);
  float a=clamp(u_fog*(.25+.75*band)*(n*1.5-.1),0.,.75);c=mix(c,fc,a);}
 if(u_rain>.001){vec2 p=gl_FragCoord.xy;float acc=0.;
  for(int L=0;L<2;L++){float sc=L==0?22.:37.,sp=L==0?900.:1250.;vec2 r=vec2(p.x+p.y*.18,p.y);r.x=r.x/sc+float(L)*7.3;float col=floor(r.x);float f=fract(r.x);
   float off=h21(vec2(col,float(L)));float y=fract((r.y+u_time*sp+off*2000.)/(260.+off*220.));
   float streak=smoothstep(.0,.015,y)*(1.-smoothstep(.015,.09,y));float w=smoothstep(.5,.0,abs(f-.5)*2.4);
   acc+=streak*w*step(.35,h21(vec2(col*1.7,float(L)+3.)))*(L==0?.5:.8);}
  c+=vec3(.55,.62,.7)*acc*u_rain*.14;c=mix(c,vec3(dot(c,vec3(.33))),u_rain*.12);}
 vec3 b=texture(u_b1,uv).rgb*.5+texture(u_b2,uv).rgb*.35+texture(u_b3,uv).rgb*.35;
 c=c+b*u_bloom-c*b*u_bloom*.35;
 float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,u_sat);
 c=c*u_gain+u_lift*(1.-c);
 c=(c-.5)*u_con+.5;
 o=vec4(clamp(c,0.,1.),1.);}`,['u_scene','u_b1','u_b2','u_b3','u_bloom','u_gain','u_lift','u_sat','u_con','u_time','u_fog','u_rain','u_scroll','u_hz','u_day']);
    this.fx={bloom:.45,thr:.62,knee:.35,gain:[1,1,1],lift:[0,0,0],sat:1,con:1}}
  _fsq(w,h){const gl=this.gl,B=this.vb,q=[0,0,w,0,w,h,0,0,w,h,0,h];
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);
    this.nv=0;for(let i=0;i<6;i++){const o=this.nv*12;B[o]=q[i*2];B[o+1]=q[i*2+1];for(let j=2;j<12;j++)B[o+j]=0;this.nv++}
    gl.bufferSubData(gl.ARRAY_BUFFER,0,B,0,72);gl.drawArrays(gl.TRIANGLES,0,6);this.nv=0}
  endFrame(fx){
    this._fl();const gl=this.gl;
    if(!this.rt){return}
    const f=Object.assign({},this.fx,fx||{});
    gl.disable(gl.STENCIL_TEST);gl.disable(gl.BLEND);gl.disable(gl.SCISSOR_TEST);gl.colorMask(true,true,true,true);
    // rozwiąż MSAA -> tekstura sceny
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.rt);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.sceneRT.f);gl.blitFramebuffer(0,0,this.W,this.H,0,0,this.W,this.H,gl.COLOR_BUFFER_BIT,gl.NEAREST);
    gl.bindVertexArray(this.vao);
    const W=this.W,H=this.H;
    if(f.bloom>0){
      // jasne piksele -> poziom 1 (1/2)
      const L=this.bl,B0=this.pbright;gl.useProgram(B0.p);gl.uniform1i(B0.u.u_tex,0);gl.uniform1f(B0.u.u_thr,f.thr);gl.uniform1f(B0.u.u_knee,f.knee);gl.uniform2f(B0.u.u_src,W,H);
      gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.sceneRT.t);gl.bindFramebuffer(gl.FRAMEBUFFER,L[0][0].f);gl.viewport(0,0,L[0][0].w,L[0][0].h);gl.uniform2f(B0.u.u_res,L[0][0].w,L[0][0].h);this._fsq(L[0][0].w,L[0][0].h);
      gl.useProgram(this.bprog);gl.uniform1i(this.BU.u_tex,0);
      const blur=(src,dst,dx,dy,sig)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,dst.f);gl.viewport(0,0,dst.w,dst.h);gl.bindTexture(gl.TEXTURE_2D,src.t);gl.uniform2f(this.BU.u_res,dst.w,dst.h);gl.uniform2f(this.BU.u_dir,dx,dy);gl.uniform1f(this.BU.u_sig,sig);this._fsq(dst.w,dst.h)};
      blur(L[0][0],L[0][1],1,0,3);blur(L[0][1],L[0][0],0,1,3);
      blur(L[0][0],L[1][0],0,0,.01);blur(L[1][0],L[1][1],1,0,3);blur(L[1][1],L[1][0],0,1,3);
      blur(L[1][0],L[2][0],0,0,.01);blur(L[2][0],L[2][1],1,0,3);blur(L[2][1],L[2][0],0,1,3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);
    const P=this.ppost;gl.useProgram(P.p);gl.uniform2f(P.u.u_res,W,H);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.sceneRT.t);gl.uniform1i(P.u.u_scene,0);
    for(let i=0;i<3;i++){gl.activeTexture(gl.TEXTURE1+i);gl.bindTexture(gl.TEXTURE_2D,this.bl[i][0].t);gl.uniform1i(P.u['u_b'+(i+1)],1+i)}
    gl.uniform1f(P.u.u_bloom,f.bloom>0?f.bloom:0);gl.uniform3fv(P.u.u_gain,f.gain);gl.uniform3fv(P.u.u_lift,f.lift);gl.uniform1f(P.u.u_sat,f.sat);gl.uniform1f(P.u.u_con,f.con);gl.uniform1f(P.u.u_time,f.time||0);gl.uniform1f(P.u.u_fog,f.fog||0);gl.uniform1f(P.u.u_rain,f.rain||0);gl.uniform1f(P.u.u_scroll,f.scroll||0);gl.uniform1f(P.u.u_hz,f.hz||.7);gl.uniform1f(P.u.u_day,f.day==null?1:f.day);
    this._fsq(W,H);
    gl.activeTexture(gl.TEXTURE0);gl.enable(gl.BLEND);
    // przywróć cel do następnej klatki
    gl.useProgram(this.prog)}
  resetState(){this.globalAlpha=1;this.globalCompositeOperation='source-over';this.shadowBlur=0;this.dash=[];this.fillStyle='#000';this.strokeStyle='#000'}
  flush(){this._fl()}
  resize(){this.W=this.canvas.width;this.H=this.canvas.height}
  /* ---- stan ---- */
  save(){this.stack.push({m:this.m.slice(),fs:this.fillStyle,ss:this.strokeStyle,lw:this.lineWidth,lc:this.lineCap,lj:this.lineJoin,ga:this.globalAlpha,gc:this.globalCompositeOperation,f:this.font,ta:this.textAlign,tb:this.textBaseline,sb:this.shadowBlur,sc:this.shadowColor,sx:this.shadowOffsetX,sy:this.shadowOffsetY,d:this.dash,cd:this.clipDepth,cb:this.clipBoxes})}
  restore(){const s=this.stack.pop();if(!s)return;
    if(this.clipDepth>s.cd){this._fl();for(let d=this.clipDepth;d>s.cd;d--)this._unclip(d,this.clipBoxes[d-1])}
    this.m=s.m;this.fillStyle=s.fs;this.strokeStyle=s.ss;this.lineWidth=s.lw;this.lineCap=s.lc;this.lineJoin=s.lj;this.globalAlpha=s.ga;this.globalCompositeOperation=s.gc;this.font=s.f;this.textAlign=s.ta;this.textBaseline=s.tb;this.shadowBlur=s.sb;this.shadowColor=s.sc;this.shadowOffsetX=s.sx;this.shadowOffsetY=s.sy;this.dash=s.d;this.clipDepth=s.cd;this.clipBoxes=s.cb}
  setTransform(a,b,c,d,e,f){if(a&&a.a!==undefined){this.m=[a.a,a.b,a.c,a.d,a.e,a.f]}else this.m=[a,b,c,d,e,f]}
  resetTransform(){this.m=[1,0,0,1,0,0]}
  getTransform(){const m=this.m;return new DOMMatrix([m[0],m[1],m[2],m[3],m[4],m[5]])}
  transform(a,b,c,d,e,f){const m=this.m;this.m=[m[0]*a+m[2]*b,m[1]*a+m[3]*b,m[0]*c+m[2]*d,m[1]*c+m[3]*d,m[0]*e+m[2]*f+m[4],m[1]*e+m[3]*f+m[5]]}
  translate(x,y){const m=this.m;m[4]+=m[0]*x+m[2]*y;m[5]+=m[1]*x+m[3]*y}
  scale(x,y){const m=this.m;m[0]*=x;m[1]*=x;m[2]*=y;m[3]*=y}
  rotate(a){const c=Math.cos(a),s=Math.sin(a);this.transform(c,s,-s,c,0,0)}
  setLineDash(a){this.dash=a&&a.length?a.slice():[]}
  getLineDash(){return this.dash.slice()}
  /* ---- kolory / farby ---- */
  _col(s){let r=this.colCache.get(s);if(r)return r;
    const c=this.c2;c.fillStyle='#000';c.fillStyle=s;let v=c.fillStyle;
    if(v[0]==='#'){r=[parseInt(v.slice(1,3),16)/255,parseInt(v.slice(3,5),16)/255,parseInt(v.slice(5,7),16)/255,1]}
    else{const q=v.match(/[\d.]+/g);r=[q[0]/255,q[1]/255,q[2]/255,q.length>3?+q[3]:1]}
    if(this.colCache.size>2000)this.colCache.clear();this.colCache.set(s,r);return r}
  createLinearGradient(x0,y0,x1,y1){return new GLGrad(2,[x0,y0,x1,y1])}
  createRadialGradient(x0,y0,r0,x1,y1,r1){return new GLGrad(3,[x0,y0,r0,x1,y1,r1])}
  createPattern(s,r){return new GLPat(s,r||'repeat')}
  _ramp(g){if(g.ramp)return g.ramp;const key=JSON.stringify(g.stops);let t=this.rampCache.get(key);
    if(!t){const gl=this.gl,cv=this.tx;cv.width=256;cv.height=1;const c=this.txc;c.clearRect(0,0,256,1);const gr=c.createLinearGradient(0,0,256,0);
      const st=g.stops.slice().sort((a,b)=>a[0]-b[0]);for(const[o,col]of st)gr.addColorStop(Math.max(0,Math.min(1,o)),col);c.fillStyle=gr;c.fillRect(0,0,256,1);
      t=this._mkTex();gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv);
      if(this.rampCache.size>400){for(const[,v]of this.rampCache)gl.deleteTexture(v);this.rampCache.clear()}this.rampCache.set(key,t)}
    return g.ramp=t}
  _srcTex(s){const gl=this.gl;let e=this.texCache.get(s);
    const isC=s instanceof HTMLCanvasElement;
    if(!e){e={tex:this._mkTex(),w:0,h:0,ok:false};this.texCache.set(s,e);gl.bindTexture(gl.TEXTURE_2D,e.tex);}
    if(isC||!e.ok){const w=s.naturalWidth||s.videoWidth||s.width,h=s.naturalHeight||s.videoHeight||s.height;if(!w||!h)return null;
      if(!isC&&s.complete===false)return null;
      this._fl();gl.bindTexture(gl.TEXTURE_2D,e.tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      let src=s,tw=w,th=h;const MX=this.maxTex||(this.maxTex=gl.getParameter(gl.MAX_TEXTURE_SIZE));
      if(w>MX||h>MX){const k=MX/Math.max(w,h);tw=Math.floor(w*k);th=Math.floor(h*k);const t=document.createElement('canvas');t.width=tw;t.height=th;t.getContext('2d').drawImage(s,0,0,tw,th);src=t}
      try{gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src)}catch(err){this.stat.texFail++;return null}
      e.w=w;e.h=h;e.ok=true}
    return e}
  /* ---- partia wierzchołków ---- */
  _mode(){const gl=this.gl;const f=this.fillStyle;return f}
  _setBlend(op){const gl=this.gl;
    switch(op){case'lighter':gl.blendFunc(gl.ONE,gl.ONE);break;case'screen':gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_COLOR);break;
      case'destination-out':gl.blendFuncSeparate(gl.ZERO,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE_MINUS_SRC_ALPHA);break;
      case'copy':gl.blendFunc(gl.ONE,gl.ZERO);break;case'overlay':gl.blendFunc(gl.ONE,gl.ZERO);break;
      case'multiply':gl.blendFunc(gl.DST_COLOR,gl.ONE_MINUS_SRC_ALPHA);break;
      default:gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)}}
  /* paint: {mode,tex,ramp,g0,g1,inv,ptex} ; batch key */
  _begin(paint,op,stencilRef){
    const b=this.bs;
    if(b&&b.mode===paint.mode&&b.tex===paint.tex&&b.ramp===paint.ramp&&b.op===op&&b.sref===stencilRef&&b.gk===paint.gk&&b.shadow===this._inShadow)return;
    this._fl();this.bs={mode:paint.mode,tex:paint.tex,ramp:paint.ramp,op,sref:stencilRef,gk:paint.gk,paint,shadow:this._inShadow}}
  _fl(){
    const b=this.bs;if(!b||!this.nv){this.bs=null;this.nv=0;return}
    const gl=this.gl,P=b.paint,U=this.U;
    gl.useProgram(this.prog);gl.bindVertexArray(this.vao);
    gl.uniform2f(U.u_res,this._tw(),this._th());
    gl.uniform1i(U.u_mode,P.mode);gl.uniform1i(U.u_ovl,b.op==='overlay'?1:0);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,P.tex||this.white);gl.uniform1i(U.u_tex,0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,P.ramp||this.white);gl.uniform1i(U.u_ramp,1);
    if(b.op==='overlay'){this._copyDst();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.dstTex);gl.uniform1i(U.u_dst,2);gl.activeTexture(gl.TEXTURE0)}
    if(P.inv)gl.uniformMatrix3fv(U.u_inv,false,P.inv);
    if(P.g0)gl.uniform4fv(U.u_g0,P.g0);if(P.g1)gl.uniform4fv(U.u_g1,P.g1);if(P.ptex)gl.uniform2fv(U.u_ptex,P.ptex);
    this._setBlend(b.op);
    if(this._inShadow){gl.disable(gl.STENCIL_TEST)}
    else if(b.sref>0){const l=1<<(3+b.sref);gl.enable(gl.STENCIL_TEST);gl.stencilMask(0);gl.stencilFunc(gl.EQUAL,l,l);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP)}
    else gl.disable(gl.STENCIL_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,this.vb,0,this.nv*12);
    gl.drawArrays(gl.TRIANGLES,0,this.nv);
    this.nv=0;this.bs=null}
  _tw(){return this._inShadow?this.shW:this.W}
  _th(){return this._inShadow?this.shH:this.H}
  _copyDst(){const gl=this.gl;
    if(this.rt&&this.dstRT){gl.bindFramebuffer(gl.READ_FRAMEBUFFER,this.rt);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,this.dstRT.f);gl.blitFramebuffer(0,0,this.W,this.H,0,0,this.W,this.H,gl.COLOR_BUFFER_BIT,gl.NEAREST);gl.bindFramebuffer(gl.FRAMEBUFFER,this.rt);this.dstTex=this.dstRT.t;this.dstW=this.W;this.dstH=this.H;return}
    if(!this.dstTex||this.dstW!==this.W||this.dstH!==this.H){if(this.dstTex)gl.deleteTexture(this.dstTex);this.dstTex=this._mkTex();gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,this.W,this.H,0,gl.RGB,gl.UNSIGNED_BYTE,null);this.dstW=this.W;this.dstH=this.H}
    gl.bindTexture(gl.TEXTURE_2D,this.dstTex);gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,this.W,this.H)}
  _v(x,y,u,v,r,g,b,a,c0,c1,c2,c3){if(this.nv>=this.MAXV){const bs=this.bs;this._fl();this.bs=bs}
    const o=this.nv*12,B=this.vb;B[o]=x;B[o+1]=y;B[o+2]=u;B[o+3]=v;B[o+4]=r;B[o+5]=g;B[o+6]=b;B[o+7]=a;B[o+8]=c0;B[o+9]=c1;B[o+10]=c2;B[o+11]=c3;this.nv++}
  _paintOf(style,alphaMul){
    const a=this.globalAlpha*(alphaMul===undefined?1:alphaMul),m=this.m;
    if(typeof style==='string'||style==null){const c=this._col(style||'#000');return{mode:0,col:[c[0]*c[3]*a,c[1]*c[3]*a,c[2]*c[3]*a,c[3]*a]}}
    const det=m[0]*m[3]-m[1]*m[2]||1e-9,inv=[m[3]/det,-m[1]/det,0,-m[2]/det,m[0]/det,0,(m[2]*m[5]-m[3]*m[4])/det,(m[1]*m[4]-m[0]*m[5])/det,1];
    if(style instanceof GLGrad){const g=style,ar=g.a;
      return{mode:g.t,ramp:this._ramp(g),inv,gk:(g._id||(g._id=++GL2D._gid))+':'+inv.join(','),g0:g.t===2?[ar[0],ar[1],ar[2],ar[3]]:[ar[0],ar[1],ar[2],0],g1:g.t===3?[ar[3],ar[4],ar[5],0]:null,col:[a,a,a,a],_inv:inv}}
    if(style instanceof GLPat){const e=this._patTex(style);return{mode:4,tex:e.tex,inv,gk:inv.join(','),ptex:[e.w,e.h],col:[a,a,a,a]}}
    return{mode:0,col:[0,0,0,a]}}
  _patTex(p){const gl=this.gl;let e=this.texCache.get(p.src);const isC=p.src instanceof HTMLCanvasElement;
    if(!e||!e.rep){e={tex:null,w:0,h:0,rep:true};e.tex=this._mkTex();this.texCache.set(p.src,e);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);e.ok=false}
    if(isC||!e.ok){this._fl();gl.bindTexture(gl.TEXTURE_2D,e.tex);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,p.src);e.w=p.src.width;e.h=p.src.height;e.ok=true}
    return e}
  /* trójkąty w przestrzeni urządzenia z danym paintem */
  _tri(paint,tris){const c=paint.col;this._begin(paint,this._op(),this.clipDepth);
    for(let i=0;i<tris.length;i+=2)this._v(tris[i],tris[i+1],0,0,c[0],c[1],c[2],c[3],0,0,1,1)}
  _op(){const o=this.globalCompositeOperation;return o==='source-over'||o==='lighter'||o==='screen'||o==='destination-out'||o==='overlay'||o==='copy'||o==='multiply'?o:'source-over'}
  _quadDev(paint,p,uv,clampUV){const c=paint.col,cl=clampUV||[0,0,1,1];this._begin(paint,this._op(),this.clipDepth);
    const v=(i)=>this._v(p[i*2],p[i*2+1],uv?uv[i*2]:0,uv?uv[i*2+1]:0,c[0],c[1],c[2],c[3],cl[0],cl[1],cl[2],cl[3]);
    v(0);v(1);v(2);v(0);v(2);v(3)}
  _rectPts(x,y,w,h){const m=this.m;return[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5],m[0]*(x+w)+m[2]*y+m[4],m[1]*(x+w)+m[3]*y+m[5],m[0]*(x+w)+m[2]*(y+h)+m[4],m[1]*(x+w)+m[3]*(y+h)+m[5],m[0]*x+m[2]*(y+h)+m[4],m[1]*x+m[3]*(y+h)+m[5]]}
  /* ---- cień ---- */
  _shadowOn(){if(this._inShadow||!(this.shadowBlur>0))return false;const c=this._col(this.shadowColor);return c[3]>0}
  _shadow(bbox,drawFn){
    // bbox: [x0,y0,x1,y1] w px urządzenia. Rysujemy kształt do FBO, rozmywamy, kolorujemy i składamy.
    const gl=this.gl,blur=this.shadowBlur,sig=Math.max(.5,blur/2),pad=Math.ceil(sig*3)+2;
    let x0=Math.floor(bbox[0]-pad),y0=Math.floor(bbox[1]-pad),x1=Math.ceil(bbox[2]+pad),y1=Math.ceil(bbox[3]+pad);
    x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(this.W,x1);y1=Math.min(this.H,y1);const w=x1-x0,h=y1-y0;if(w<=0||h<=0)return;
    this._fl();
    this._ensureSh(w,h);
    const sc=this._col(this.shadowColor),ga=this.globalAlpha,ox=this.shadowOffsetX,oy=this.shadowOffsetY;
    // 1) kształt -> A (przesunięty tak, by bbox zaczynał się w (0,0))
    this._inShadow=true;this.shW=this.shT;this.shH=this.shT2;gl.bindFramebuffer(gl.FRAMEBUFFER,this.shF[0]);gl.viewport(0,0,this.shT,this.shT2);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,this.shT2-h,w,h);gl.stencilMask(0xff);gl.colorMask(true,true,true,true);gl.clearColor(0,0,0,0);gl.clearStencil(0);gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);gl.disable(gl.SCISSOR_TEST);
    const sm=this.m,sga=this.globalAlpha,sop=this.globalCompositeOperation;
    this._shiftX=-x0;this._shiftY=-y0;this._shifting=true;this.globalAlpha=1;this.globalCompositeOperation='source-over';
    drawFn();this._fl();this._shifting=false;this.m=sm;this.globalAlpha=sga;this.globalCompositeOperation=sop;
    // 2) blur H: A->B, V: B->A
    gl.useProgram(this.bprog);gl.bindVertexArray(this.vao);gl.disable(gl.STENCIL_TEST);gl.disable(gl.BLEND);
    gl.uniform2f(this.BU.u_res,this.shT,this.shT2);gl.uniform1f(this.BU.u_sig,sig);gl.uniform1i(this.BU.u_tex,0);
    const pass=(src,dst,dx,dy)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,this.shF[dst]);gl.viewport(0,0,this.shT,this.shT2);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,this.shTex[src]);gl.uniform2f(this.BU.u_dir,dx,dy);
      const W=this.shT,H=this.shT2,B=this.vb;this.nv=0;const q=[0,0,W,0,W,H,0,H];const idx=[0,1,2,0,2,3];for(const i of idx){B.fill(0,this.nv*12,this.nv*12+12);B[this.nv*12]=q[i*2];B[this.nv*12+1]=q[i*2+1];this.nv++}
      gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,B,0,this.nv*12);gl.drawArrays(gl.TRIANGLES,0,this.nv);this.nv=0};
    gl.enable(gl.SCISSOR_TEST);gl.scissor(0,this.shT2-h,w,h);
    pass(0,1,1,0);pass(1,0,0,1);gl.disable(gl.SCISSOR_TEST);gl.enable(gl.BLEND);
    // 3) złożenie tintowane: tekstura A (premult alpha) -> kolor cienia
    this._inShadow=false;gl.bindFramebuffer(gl.FRAMEBUFFER,this.rt);gl.viewport(0,0,this.W,this.H);gl.useProgram(this.prog);
    const a=sc[3]*ga;
    const paint={mode:5,tex:this.shTex[0],col:[sc[0]*a,sc[1]*a,sc[2]*a,a]};
    this._shadowComposite(paint,x0+ox,y0+oy,w,h);
  }
  _shadowComposite(paint,x,y,w,h){
    // rysujemy z trybem 5: kolor cienia * alfa z tekstury
    const st=this.shT,st2=this.shT2,c=paint.col;
    this._begin(paint,this._op(),this.clipDepth);
    const u0=0,v0=1-h/st2,u1=w/st,v1=1; // tekstura FBO jest odwrócona w Y
    const p=[x,y,x+w,y,x+w,y+h,x,y+h],uv=[u0,v1,u1,v1,u1,v0,u0,v0],cl=[0,0,1,1];
    const idx=[0,1,2,0,2,3];for(const i of idx)this._v(p[i*2],p[i*2+1],uv[i*2],uv[i*2+1],c[0],c[1],c[2],c[3],cl[0],cl[1],cl[2],cl[3]);
  }
  _ensureSh(w,h){const gl=this.gl;const need=Math.max(w,64),need2=Math.max(h,64);
    if(this.shTex&&this.shT>=need&&this.shT2>=need2)return;
    const T=Math.max(need,this.shT||0),T2=Math.max(need2,this.shT2||0);
    if(this.shTex)for(let i=0;i<2;i++){gl.deleteTexture(this.shTex[i]);gl.deleteFramebuffer(this.shF[i]);gl.deleteRenderbuffer(this.shRB[i])}this.shRB=[];
    this.shTex=[];this.shF=[];
    for(let i=0;i<2;i++){const t=this._mkTex();gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,T,T2,0,gl.RGBA,gl.UNSIGNED_BYTE,null);const f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH24_STENCIL8,T,T2);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_STENCIL_ATTACHMENT,gl.RENDERBUFFER,rb);this.shTex.push(t);this.shF.push(f);(this.shRB||(this.shRB=[])).push(rb)}
    this.shT=T;this.shT2=T2;gl.bindFramebuffer(gl.FRAMEBUFFER,this.rt)}
  /* ---- prymitywy ---- */
  fillRect(x,y,w,h){
    if(!w||!h)return;
    const pts=this._rectPts(x,y,w,h);
    const doit=()=>{const pt=this._paintOf(this.fillStyle);this._quadDev(pt,this._sh2(pts))};
    if(this._shadowOn())this._shadow(this._bb(pts),doit);
    doit()}
  _sh2(p){if(!this._shifting)return p;const o=p.slice();for(let i=0;i<o.length;i+=2){o[i]+=this._shiftX;o[i+1]+=this._shiftY}return o}
  _bb(p){let a=1e9,b=1e9,c=-1e9,d=-1e9;for(let i=0;i<p.length;i+=2){a=Math.min(a,p[i]);c=Math.max(c,p[i]);b=Math.min(b,p[i+1]);d=Math.max(d,p[i+1])}return[a,b,c,d]}
  clearRect(x,y,w,h){const pts=this._rectPts(x,y,w,h);const op=this.globalCompositeOperation;this.globalCompositeOperation='copy';const ga=this.globalAlpha;this.globalAlpha=1;
    const pt={mode:0,col:[0,0,0,0]};this._quadDev(pt,pts);this.globalCompositeOperation=op;this.globalAlpha=ga}
  strokeRect(x,y,w,h){this.beginPath();this.rect(x,y,w,h);this.stroke()}
  drawImage(s,a,b,c,d,e,f,g,h){
    let sx,sy,sw,sh,dx,dy,dw,dh;const n=arguments.length;
    const en=this._srcTex(s);if(!en)return;
    if(n<=3){sx=0;sy=0;sw=en.w;sh=en.h;dx=a;dy=b;dw=sw;dh=sh}
    else if(n<=5){sx=0;sy=0;sw=en.w;sh=en.h;dx=a;dy=b;dw=c;dh=d}
    else{sx=a;sy=b;sw=c;sh=d;dx=e;dy=f;dw=g;dh=h}
    if(!sw||!sh||!dw&&dw!==0)return;
    const pts=this._rectPts(dx,dy,dw,dh),W=en.w,H=en.h;
    const u0=sx/W,v0=sy/H,u1=(sx+sw)/W,v1=(sy+sh)/H,hx=.5/W,hy=.5/H;
    const cl=[Math.min(u0,u1)+hx,Math.min(v0,v1)+hy,Math.max(u0,u1)-hx,Math.max(v0,v1)-hy];
    const uv=[u0,v0,u1,v0,u1,v1,u0,v1];
    const doit=()=>{const pt={mode:1,tex:en.tex,col:null};const a2=this._paintOf('#000').col[3];pt.col=[a2,a2,a2,a2];this._quadDev(pt,this._sh2(pts),uv,cl)};
    if(this._shadowOn()){this._shadow(this._bb(pts),doit)}
    doit()}
  /* ścieżki */
  beginPath(){this.path=[];this.cur=null}
  _tp(x,y){const m=this.m;return[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]}
  moveTo(x,y){const p=this._tp(x,y);this.cur={pts:[p[0],p[1]],closed:false};this.path.push(this.cur);this._sx=x;this._sy=y;this._ux=x;this._uy=y}
  lineTo(x,y){if(!this.cur){this.moveTo(x,y);return}const p=this._tp(x,y);this.cur.pts.push(p[0],p[1]);this._ux=x;this._uy=y}
  closePath(){if(this.cur&&!this.cur.closed){this.cur.closed=true;const s=this.cur;this.cur={pts:[s.pts[0],s.pts[1]],closed:false};this.path.push(this.cur);this._ux=this._sx;this._uy=this._sy}}
  rect(x,y,w,h){this.moveTo(x,y);this.lineTo(x+w,y);this.lineTo(x+w,y+h);this.lineTo(x,y+h);this.closePath()}
  _segs(r){const m=this.m,k=Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))||1;return Math.max(8,Math.min(96,Math.ceil(Math.sqrt(r*k)*3.2)))}
  arc(x,y,r,a0,a1,ccw){this.ellipse(x,y,r,r,0,a0,a1,ccw)}
  ellipse(x,y,rx,ry,rot,a0,a1,ccw){
    const TAU=Math.PI*2;let sw;
    if(!ccw){sw=a1-a0;if(sw>=TAU)sw=TAU;else{sw%=TAU;if(sw<0)sw+=TAU}}
    else{sw=a0-a1;if(sw>=TAU)sw=TAU;else{sw%=TAU;if(sw<0)sw+=TAU}sw=-sw}
    const n=Math.max(2,Math.ceil(this._segs(Math.max(rx,ry))*Math.abs(sw)/TAU)),cr=Math.cos(rot||0),sr=Math.sin(rot||0);
    let first=true;
    for(let i=0;i<=n;i++){const a=a0+sw*i/n,px=Math.cos(a)*rx,py=Math.sin(a)*ry,ux=x+px*cr-py*sr,uy=y+px*sr+py*cr;
      if(first){if(this.cur&&!this.cur.closed&&this.cur.pts.length)this.lineTo(ux,uy);else this.moveTo(ux,uy);first=false}else this.lineTo(ux,uy)}
  }
  arcTo(x1,y1,x2,y2,r){
    if(!this.cur){this.moveTo(x1,y1);return}
    const x0=this._ux,y0=this._uy;
    const v1x=x0-x1,v1y=y0-y1,v2x=x2-x1,v2y=y2-y1;const l1=Math.hypot(v1x,v1y),l2=Math.hypot(v2x,v2y);
    if(l1<1e-9||l2<1e-9||r===0){this.lineTo(x1,y1);return}
    const n1x=v1x/l1,n1y=v1y/l1,n2x=v2x/l2,n2y=v2y/l2;const cross=n1x*n2y-n1y*n2x;
    if(Math.abs(cross)<1e-9){this.lineTo(x1,y1);return}
    const ang=Math.acos(Math.max(-1,Math.min(1,n1x*n2x+n1y*n2y)));const t=r/Math.tan(ang/2);
    const p1x=x1+n1x*t,p1y=y1+n1y*t,p2x=x1+n2x*t,p2y=y1+n2y*t;
    const bx=n1x+n2x,by=n1y+n2y,bl=Math.hypot(bx,by),d=r/Math.sin(ang/2);const cx=x1+bx/bl*d,cy=y1+by/bl*d;
    const a0=Math.atan2(p1y-cy,p1x-cx),a1=Math.atan2(p2y-cy,p2x-cx);
    this.lineTo(p1x,p1y);this.arc(cx,cy,r,a0,a1,cross>0);this.lineTo(p2x,p2y)}
  quadraticCurveTo(cx,cy,x,y){const x0=this._ux,y0=this._uy;const n=12;for(let i=1;i<=n;i++){const t=i/n,u=1-t;this.lineTo(u*u*x0+2*u*t*cx+t*t*x,u*u*y0+2*u*t*cy+t*t*y)}}
  bezierCurveTo(c1x,c1y,c2x,c2y,x,y){const x0=this._ux,y0=this._uy;const n=16;for(let i=1;i<=n;i++){const t=i/n,u=1-t;this.lineTo(u*u*u*x0+3*u*u*t*c1x+3*u*t*t*c2x+t*t*t*x,u*u*u*y0+3*u*u*t*c1y+3*u*t*t*c2y+t*t*t*y)}}
  /* stencil: bity 0-2 = liczba nawinięć (nonzero), bit 3 (F) = pokrycie, bity 4-7 = poziomy klipu (termometr, max 4) */
  _lv(d){return 1<<(3+d)}
  _stBegin(){const gl=this.gl;this._fl();gl.useProgram(this.prog);gl.bindVertexArray(this.vao);gl.uniform2f(this.U.u_res,this._tw(),this._th());gl.uniform1i(this.U.u_mode,0);gl.uniform1i(this.U.u_ovl,0);
    gl.enable(gl.STENCIL_TEST);gl.colorMask(false,false,false,false);gl.disable(gl.BLEND)}
  _stEnd(){const gl=this.gl;gl.colorMask(true,true,true,true);gl.enable(gl.BLEND);gl.stencilMask(0xff);gl.stencilFunc(gl.ALWAYS,0,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP)}
  /* po tym wywołaniu bit F jest ustawiony tam, gdzie wypełnienie ścieżki (nonzero) */
  _stencilFill(subs,bb){
    const gl=this.gl;this._stBegin();
    gl.stencilMask(0x07);gl.stencilFunc(gl.ALWAYS,0,0xff);
    gl.stencilOpSeparate(gl.FRONT,gl.KEEP,gl.KEEP,gl.INCR_WRAP);gl.stencilOpSeparate(gl.BACK,gl.KEEP,gl.KEEP,gl.DECR_WRAP);
    const T=[];for(const s of subs){if(s.pts.length>=6)for(const v of this._fan(s.pts))T.push(v)}
    this._rawTris(T,0);
    const box=this._boxTris(this._padBox(bb));
    gl.stencilMask(0x08);gl.stencilFunc(gl.NOTEQUAL,0,0x07);gl.stencilOpSeparate(gl.FRONT_AND_BACK,gl.KEEP,gl.KEEP,gl.INVERT);this._rawTris(box,0);
    gl.stencilMask(0x07);gl.stencilFunc(gl.ALWAYS,0,0);gl.stencilOp(gl.ZERO,gl.ZERO,gl.ZERO);this._rawTris(box,0);
    this._stEnd()}
  _padBox(b){return[Math.floor(b[0])-1,Math.floor(b[1])-1,Math.ceil(b[2])+1,Math.ceil(b[3])+1]}
  _fan(p){const o=[];const n=p.length/2;for(let i=1;i<n-1;i++){o.push(p[0],p[1],p[i*2],p[i*2+1],p[i*2+2],p[i*2+3])}return o}
  _rawTris(t,ref){const gl=this.gl,B=this.vb;this.nv=0;
    for(let i=0;i<t.length;i+=2){if(this.nv>=this.MAXV){gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,B,0,this.nv*12);gl.drawArrays(gl.TRIANGLES,0,this.nv);this.nv=0}
      const o=this.nv*12;B[o]=t[i];B[o+1]=t[i+1];B[o+2]=0;B[o+3]=0;B[o+4]=0;B[o+5]=0;B[o+6]=0;B[o+7]=0;B[o+8]=0;B[o+9]=0;B[o+10]=1;B[o+11]=1;this.nv++}
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,B,0,this.nv*12);gl.drawArrays(gl.TRIANGLES,0,this.nv);this.nv=0}
  _boxTris(b){return[b[0],b[1],b[2],b[1],b[2],b[3],b[0],b[1],b[2],b[3],b[0],b[3]]}
  /* rysuje paint tam, gdzie F (i w obrębie klipu), potem czyści stan stencila w bbox */
  _coverStencil(bb,paint){
    const gl=this.gl,d=this._inShadow?0:this.clipDepth,c=paint.col,box=this._boxTris(this._padBox(bb));
    this._fl();
    gl.useProgram(this.prog);gl.bindVertexArray(this.vao);const U=this.U,op=this._op();
    gl.uniform2f(U.u_res,this._tw(),this._th());gl.uniform1i(U.u_mode,paint.mode);gl.uniform1i(U.u_ovl,op==='overlay'?1:0);
    gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,paint.tex||this.white);gl.uniform1i(U.u_tex,0);
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,paint.ramp||this.white);gl.uniform1i(U.u_ramp,1);
    if(op==='overlay'){this._copyDst();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,this.dstTex);gl.uniform1i(U.u_dst,2);gl.activeTexture(gl.TEXTURE0)}
    if(paint.inv)gl.uniformMatrix3fv(U.u_inv,false,paint.inv);if(paint.g0)gl.uniform4fv(U.u_g0,paint.g0);if(paint.g1)gl.uniform4fv(U.u_g1,paint.g1);if(paint.ptex)gl.uniform2fv(U.u_ptex,paint.ptex);
    this._setBlend(op);
    const need=0x08|(d?this._lv(d):0);
    gl.enable(gl.STENCIL_TEST);gl.stencilMask(0x0f);gl.stencilFunc(gl.EQUAL,need,need);gl.stencilOp(gl.KEEP,gl.KEEP,gl.ZERO);
    this._rawColTris(box,c);
    gl.colorMask(false,false,false,false);gl.stencilFunc(gl.ALWAYS,0,0);gl.stencilOp(gl.ZERO,gl.ZERO,gl.ZERO);this._rawTris(box,0);
    gl.colorMask(true,true,true,true);gl.stencilMask(0xff);gl.stencilFunc(gl.ALWAYS,0,0xff);gl.stencilOp(gl.KEEP,gl.KEEP,gl.KEEP);this.bs=null;this.nv=0}
  _rawColTris(t,c){const gl=this.gl,B=this.vb;this.nv=0;
    for(let i=0;i<t.length;i+=2){const o=this.nv*12;B[o]=t[i];B[o+1]=t[i+1];B[o+2]=0;B[o+3]=0;B[o+4]=c[0];B[o+5]=c[1];B[o+6]=c[2];B[o+7]=c[3];B[o+8]=0;B[o+9]=0;B[o+10]=1;B[o+11]=1;this.nv++}
    gl.bindBuffer(gl.ARRAY_BUFFER,this.buf);gl.bufferSubData(gl.ARRAY_BUFFER,0,B,0,this.nv*12);gl.drawArrays(gl.TRIANGLES,0,this.nv);this.nv=0}
  _subs(){return this.path.filter(s=>s.pts.length>=6)}
  fill(rule){
    const subs=this._subs();if(!subs.length)return;
    let bb=[1e9,1e9,-1e9,-1e9];for(const s of subs){const b=this._bb(s.pts);bb=[Math.min(bb[0],b[0]),Math.min(bb[1],b[1]),Math.max(bb[2],b[2]),Math.max(bb[3],b[3])]}
    const go=()=>{const sh=this._shifting;const ss=sh?subs.map(s=>({pts:this._sh2(s.pts)})):subs;const bbb=sh?[bb[0]+this._shiftX,bb[1]+this._shiftY,bb[2]+this._shiftX,bb[3]+this._shiftY]:bb;
      const pt=this._paintOf(this.fillStyle);this._stencilFill(ss,bbb);this._coverStencil(bbb,pt)};
    if(this._shadowOn())this._shadow(bb,go);
    go()}
  _strokeTris(){
    const subs=this.path.filter(s=>s.pts.length>=4);const m=this.m;const k=Math.sqrt(Math.abs(m[0]*m[3]-m[1]*m[2]))||1;
    const hw=Math.max(this.lineWidth*k,0.0001)/2;const T=[];const cap=this.lineCap,join=this.lineJoin;
    const disc=(x,y,r)=>{const n=Math.max(8,Math.min(32,Math.ceil(r*2)));for(let i=0;i<n;i++){const a0=i/n*Math.PI*2,a1=(i+1)/n*Math.PI*2;T.push(x,y,x+Math.cos(a0)*r,y+Math.sin(a0)*r,x+Math.cos(a1)*r,y+Math.sin(a1)*r)}};
    const seg=(x0,y0,x1,y1)=>{const dx=x1-x0,dy=y1-y0,l=Math.hypot(dx,dy);if(l<1e-6)return;const nx=-dy/l*hw,ny=dx/l*hw;T.push(x0+nx,y0+ny,x1+nx,y1+ny,x1-nx,y1-ny,x0+nx,y0+ny,x1-nx,y1-ny,x0-nx,y0-ny)};
    const dash=this.dash.length?this.dash.map(v=>v*k):null;
    for(const s of subs){let p=s.pts;
      const q=[p[0],p[1]];for(let i=2;i<p.length;i+=2)if(Math.abs(p[i]-q[q.length-2])>1e-6||Math.abs(p[i+1]-q[q.length-1])>1e-6)q.push(p[i],p[i+1]);p=q;if(p.length<4)continue;
      const closed=s.closed;if(closed&&(Math.abs(p[0]-p[p.length-2])>1e-6||Math.abs(p[1]-p[p.length-1])>1e-6))p.push(p[0],p[1]);
      const runs=dash?this._dashRuns(p,dash):[p];
      for(const r of runs){const n=r.length/2;
        for(let i=0;i<n-1;i++)seg(r[i*2],r[i*2+1],r[i*2+2],r[i*2+3]);
        for(let i=1;i<n-1;i++){if(join==='round'||hw>1)disc(r[i*2],r[i*2+1],hw)}
        if(closed&&!dash&&n>2)disc(r[0],r[1],hw);
        const isEnd=!(closed&&!dash);
        if(isEnd&&n>=2){if(cap==='round'){disc(r[0],r[1],hw);disc(r[n*2-2],r[n*2-1],hw)}
          else if(cap==='square'){const ext=(x0,y0,x1,y1)=>{const dx=x1-x0,dy=y1-y0,l=Math.hypot(dx,dy)||1;seg(x0,y0,x0-dx/l*hw,y0-dy/l*hw)};ext(r[0],r[1],r[2],r[3]);ext(r[n*2-2],r[n*2-1],r[n*2-4],r[n*2-3])}}}}
    return T}
  _dashRuns(p,dash){const out=[];const arr=dash.length%2?dash.concat(dash):dash;if(!arr.some(v=>v>0))return[p];
    let ai=0,rem=arr[0],on=true,cur=[p[0],p[1]];
    for(let i=0;i<p.length/2-1;i++){let x0=p[i*2],y0=p[i*2+1];const x1=p[i*2+2],y1=p[i*2+3];let l=Math.hypot(x1-x0,y1-y0);const dx=(x1-x0)/(l||1),dy=(y1-y0)/(l||1);
      while(l>1e-6){const step=Math.min(rem,l);x0+=dx*step;y0+=dy*step;l-=step;rem-=step;if(on)cur.push(x0,y0);
        if(rem<=1e-6){if(on){if(cur.length>=4)out.push(cur);cur=null}else cur=[x0,y0];on=!on;ai=(ai+1)%arr.length;rem=arr[ai]||1e-3;if(on&&!cur)cur=[x0,y0]}}}
    if(on&&cur&&cur.length>=4)out.push(cur);return out}
  stroke(){
    const T=this._strokeTris();if(!T.length)return;
    const bb=this._bb(T);
    const go=()=>{const sh=this._shifting;const t=sh?this._sh2(T):T,b=sh?[bb[0]+this._shiftX,bb[1]+this._shiftY,bb[2]+this._shiftX,bb[3]+this._shiftY]:bb;const pt=this._paintOf(this.strokeStyle);
      const gl=this.gl;this._stBegin();gl.stencilMask(0x08);gl.stencilFunc(gl.ALWAYS,0x08,0xff);gl.stencilOp(gl.REPLACE,gl.REPLACE,gl.REPLACE);this._rawTris(t,0);this._stEnd();
      this._coverStencil(b,pt)};
    if(this._shadowOn())this._shadow(bb,go);
    go()}
  clip(){
    if(this.clipDepth>=4){this.stat.clipSkip++;return}
    const subs=this._subs();let bb=[1e9,1e9,-1e9,-1e9];for(const s of subs){const b=this._bb(s.pts);bb=[Math.min(bb[0],b[0]),Math.min(bb[1],b[1]),Math.max(bb[2],b[2]),Math.max(bb[3],b[3])]}
    if(!subs.length)bb=[0,0,0,0];
    const gl=this.gl,d=this.clipDepth;
    if(subs.length)this._stencilFill(subs,bb);else this._fl();
    const box=this._boxTris(this._padBox(bb));
    this._stBegin();
    const need=0x08|(d?this._lv(d):0),nl=this._lv(d+1);
    gl.stencilMask(nl);gl.stencilFunc(gl.EQUAL,need,need);gl.stencilOpSeparate(gl.FRONT_AND_BACK,gl.KEEP,gl.KEEP,gl.INVERT);this._rawTris(box,0);
    gl.stencilMask(0x0f);gl.stencilFunc(gl.ALWAYS,0,0);gl.stencilOp(gl.ZERO,gl.ZERO,gl.ZERO);this._rawTris(box,0);
    this._stEnd();
    this.stat.maxDepth=Math.max(this.stat.maxDepth,d+1);this.clipDepth=d+1;this.clipBoxes=this.clipBoxes.slice(0,d);this.clipBoxes.push(this._padBox(bb))}
  _unclip(d,box){const gl=this.gl;if(!box)return;const l=this._lv(d);
    this._stBegin();gl.stencilMask(l);gl.stencilFunc(gl.EQUAL,l,l);gl.stencilOp(gl.KEEP,gl.KEEP,gl.ZERO);this._rawTris(this._boxTris(box),0);this._stEnd()}
  /* ---- tekst ---- */
  measureText(t){const c=this.c2;c.font=this.font;c.textAlign=this.textAlign;c.textBaseline=this.textBaseline;return c.measureText(t)}
  fillText(t,x,y){this._text(t,x,y,false)}
  strokeText(t,x,y){this._text(t,x,y,true)}
  _text(t,x,y,stroke){
    if(t===''||t==null)return;t=String(t);
    const m=this.m,k=Math.hypot(m[0],m[1])||1,kq=Math.round(k*64)/64;
    const style=stroke?this.strokeStyle:this.fillStyle;let colS=style;if(style instanceof GLGrad)colS=style.stops.length?style.stops[0][1]:'#000';else if(style instanceof GLPat)colS='#000';
    const key=t+'|'+this.font+'|'+colS+'|'+(stroke?this.lineWidth:0)+'|'+this.textAlign+'|'+this.textBaseline+'|'+kq;
    let e=this.textCache.get(key);
    if(!e){
      const c=this.txc,cv=this.tx;const fs=this.font.replace(/(\d+(?:\.\d+)?)px/,(a,n)=>(n*kq)+'px');
      c.font=fs;c.textAlign=this.textAlign;c.textBaseline=this.textBaseline;const mt=c.measureText(t);
      const lw=stroke?this.lineWidth*kq:0,pad=Math.ceil(lw/2)+3;
      const l=mt.actualBoundingBoxLeft,r=mt.actualBoundingBoxRight,as=mt.actualBoundingBoxAscent,ds=mt.actualBoundingBoxDescent;
      const w=Math.max(1,Math.ceil(l+r)+pad*2),h=Math.max(1,Math.ceil(as+ds)+pad*2);
      cv.width=Math.min(w,2048);cv.height=Math.min(h,512);c.clearRect(0,0,cv.width,cv.height);c.font=fs;c.textAlign=this.textAlign;c.textBaseline=this.textBaseline;
      const gx=pad+Math.ceil(l),gy=pad+Math.ceil(as);
      if(stroke){c.lineWidth=lw;c.lineJoin=this.lineJoin;c.strokeStyle=colS;c.strokeText(t,gx,gy)}else{c.fillStyle=colS;c.fillText(t,gx,gy)}
      const gl=this.gl;this._fl();const tex=this._mkTex();gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,cv);
      e={tex,w:cv.width,h:cv.height,ox:gx,oy:gy,k:kq};
      if(this.textCache.size>500){for(const[,v]of this.textCache)gl.deleteTexture(v.tex);this.textCache.clear()}
      this.textCache.set(key,e)}
    const u0=-e.ox/e.k,v0=-e.oy/e.k,uw=e.w/e.k,uh=e.h/e.k;
    const pts=this._rectPts(x+u0,y+v0,uw,uh);
    const doit=()=>{const a2=this._paintOf('#000').col[3];const pt={mode:1,tex:e.tex,col:[a2,a2,a2,a2]};this._quadDev(pt,this._sh2(pts),[0,0,1,0,1,1,0,1],[0,0,1,1])};
    if(this._shadowOn())this._shadow(this._bb(pts),doit);
    doit()}
  /* ---- różne ---- */
  createImageData(w,h){return this.c2.createImageData(w,h)}
  isPointInPath(){return false}
}
function cv_w(c){return c.width}function cv_h(c){return c.height}
