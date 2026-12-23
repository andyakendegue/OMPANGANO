/**
 * Banc d'essai de la capture 360° sans téléphone : une pièce simulée remplace la caméra et un robot remplace la personne
 * (capteurs bruités, focale différente de la valeur supposée, téléphone qui bouge un peu). La vraie page de capture tourne telle quelle.
 *   npx tsx scripts/essai_capture360.ts   puis http://localhost:5320/  (?bouge=0.01 en mètres, ?bruit=1 en degrés, ?robot=0 pour s'arrêter, ?limite=12 photos,
 *   ?natif=1 : position du téléphone comme sur iPhone, ?natif=1&lidar=1 : avec la profondeur)
 */
import { createServer } from 'node:http';
import { htmlCapture360 } from '../src/logement/pageCapture360';
import { htmlPanorama } from '../src/logement/pannellumHtml';

const PRELUDE = String.raw`<script>(function(){
var P=new URLSearchParams(location.search),bouge=+(P.get('bouge')||0.01),bruit=+(P.get('bruit')||1),robot=P.get('robot')!=='0',limite=+(P.get('limite')||999),natif=P.get('natif')==='1',lidar=P.get('lidar')==='1',W=1080,H=1440,FV=0.5/Math.tan(31*Math.PI/180);
var c=document.createElement('canvas');c.width=W;c.height=H;var g=c.getContext('webgl',{preserveDrawingBuffer:true});
var fs='precision highp float;varying vec2 v;uniform vec3 R,U,A,O;uniform float k,eq,lum,prof;float dist;const float PI=3.14159265;'+
'float h(vec2 p){return fract(sin(dot(floor(p),vec2(12.9898,78.233)))*43758.5453);}'+
'vec3 piece(vec3 o,vec3 d){vec3 m=vec3(2.6,2.1,1.35);vec3 t=(sign(d)*m-o)/d;float s=min(t.x,min(t.y,t.z));dist=s;vec3 p=o+d*s;vec3 c;'+
'if(s==t.z){if(d.z>0.){c=vec3(.88,.87,.83);if(abs(p.x)<.05||abs(p.y)<.04)c=vec3(.5,.36,.24);if(length(p.xy-vec2(.9,.7))<.22)c=vec3(1.,.95,.7);if(abs(p.x+1.5)<.3&&abs(p.y+1.)<.2)c=vec3(.3,.45,.6);c-=.05*h(p.xy*9.);}'+
'else{vec2 q=p.xy/.45;c=mix(vec3(.62,.42,.30),vec3(.80,.66,.52),h(q));vec2 f=abs(fract(q)-.5);if(max(f.x,f.y)>.48)c=vec3(.3,.22,.18);if(abs(p.x)<1.&&abs(p.y)<.7)c=mix(vec3(.55,.12,.10),vec3(.85,.65,.25),step(.5,h(p.xy*7.)));}}'+
'else{vec2 q=s==t.x?vec2(p.y*sign(d.x),p.z):vec2(p.x*sign(d.y)+9.,p.z);c=s==t.x?(d.x>0.?vec3(.86,.78,.62):vec3(.70,.80,.78)):(d.y>0.?vec3(.90,.84,.76):vec3(.80,.70,.66));'+
'if(p.z<-1.25)c=vec3(.4,.28,.2);vec2 e=vec2(mod(q.x+.6,1.3)-.65,q.y-.15);if(abs(e.x)<.36&&abs(e.y)<.45){c=vec3(.2,.14,.1);if(abs(e.x)<.31&&abs(e.y)<.40)c=.25+.7*vec3(h(q*13.),h(q*13.+7.),h(q*13.+3.));}c-=.05*h(q*17.);}return c;}'+
'void main(){vec3 d;if(eq>.5){float lo=(v.x-.5)*2.*PI,la=(v.y-.5)*PI;d=vec3(cos(la)*sin(lo),cos(la)*cos(lo),sin(la));}else{vec2 q=(v-.5)*vec2('+(W/H).toFixed(6)+',1.)/k;d=A+R*q.x+U*q.y;}vec3 n=normalize(d)+1e-6,co=piece(O,n)*lum;if(prof>.5){float mm=floor(dist*dot(n,A)*1000.);co=vec3(floor(mm/256.),mod(mm,256.),0.)/255.;}gl_FragColor=vec4(co,1.);}';
var p=g.createProgram();[[g.VERTEX_SHADER,'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}'],[g.FRAGMENT_SHADER,fs]].forEach(function(s){var o=g.createShader(s[0]);g.shaderSource(o,s[1]);g.compileShader(o);if(!g.getShaderParameter(o,g.COMPILE_STATUS))console.error(g.getShaderInfoLog(o));g.attachShader(p,o);});
g.linkProgram(p);g.useProgram(p);g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);var a=g.getAttribLocation(p,'p');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,2,g.FLOAT,false,0,0);
function u(n){return g.getUniformLocation(p,n);}
function rendre(pose,o,eq,pr){g.uniform1f(u('prof'),pr?1:0);g.viewport(0,0,g.drawingBufferWidth,g.drawingBufferHeight);g.uniform3f(u('R'),pose[0],pose[1],pose[2]);g.uniform3f(u('U'),pose[3],pose[4],pose[5]);g.uniform3f(u('A'),pose[6],pose[7],pose[8]);g.uniform3f(u('O'),o[0],o[1],o[2]);g.uniform1f(u('k'),FV);g.uniform1f(u('eq'),eq?1:0);g.uniform1f(u('lum'),eq?1:.86+.14*Math.max(0,1-Math.abs(pose[8])));g.drawArrays(g.TRIANGLES,0,3);}
window.verite=function(w){c.width=w;c.height=w/2;rendre([1,0,0,0,0,1,0,1,0],[0,0,0],true);var r=c.toDataURL('image/jpeg',.9);c.width=W;c.height=H;return r;};
var lac=20,haut=0,err=[0,0,0],n=0,flux=c.captureStream(30);
Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:function(){return Promise.resolve(flux);}}});
function pas(){
  var o=[bouge*Math.sin(n*1.7),bouge*Math.cos(n*2.3),bouge*Math.sin(n*.9)];
  if(robot&&window.active&&window.etat==='prise'&&photos.length<limite){
    if(photos.length!==n){n=photos.length;err=[0,1,2].map(function(){return (Math.random()-.5)*2*bruit*Math.PI/180;});}
    var cible=active.dir;if(recale){var q=recale,i=[q[0],q[3],q[6],q[1],q[4],q[7],q[2],q[5],q[8]];cible=tournerVec(i,cible[0],cible[1],cible[2]);}
    else cible=direction(20,0);
    var hc=Math.asin(Math.max(-1,Math.min(1,cible[2])))/RAD,lc=Math.abs(hc)>88?lac:Math.atan2(cible[0],cible[1])/RAD,dl=((lc-lac)%360+540)%360-180,v=6;
    lac+=Math.max(-v,Math.min(v,dl));haut+=Math.max(-v,Math.min(v,hc-haut));}
  var l=lac*Math.PI/180,t=haut*Math.PI/180,R=[Math.cos(l),-Math.sin(l),0],f=[Math.cos(t)*Math.sin(l),Math.cos(t)*Math.cos(l),Math.sin(t)],U=[R[1]*f[2]-R[2]*f[1],R[2]*f[0]-R[0]*f[2],R[0]*f[1]-R[1]*f[0]];
  var pose=R.concat(U,f);window.poseVraie=pose;
  // Ce que voit la caméra : la vraie pose est celle des capteurs, plus une erreur propre à chaque photo
  rendre(window.rotation?tournerPose(rotation(err[0],err[1],err[2]),pose):pose,o,false);
  if(natif){if(ouvert){natifPose({p:pose,o:o,q:1});
      if(libre){libre=false;natifImage({j:c.toDataURL('image/jpeg',.6).split(',')[1],f:FV});}
      if(photo){photo=false;var e={j:c.toDataURL('image/jpeg',.9).split(',')[1],f:FV,c:[0,0],p:pose,o:o,q:1};
        if(lidar){rendre(tournerPose(rotation(err[0],err[1],err[2]),pose),o,false,true);var px=new Uint8Array(W*H*4);g.readPixels(0,0,W,H,g.RGBA,g.UNSIGNED_BYTE,px);e.dw=48;e.dh=64;e.z=[];
          for(var j=0;j<64;j++)for(var i=0;i<48;i++){var q=((H-1-Math.floor((j+.5)*H/64))*W+Math.floor((i+.5)*W/48))*4;e.z.push(Math.round((px[q]*256+px[q+1])*(.99+.02*Math.random())));}}
        natifPhoto(e);}}
    return;}
  var b=Math.asin(Math.max(-1,Math.min(1,U[2]))),ga=Math.atan2(-R[2],-f[2]),al=Math.atan2(-U[0],U[1]);if(Math.cos(b)<1e-4){ga=0;al=Math.atan2(R[1],R[0]);}
  window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha:al*180/Math.PI,beta:b*180/Math.PI,gamma:ga*180/Math.PI}));}
var ouvert=false,libre=true,photo=false;
setInterval(pas,33);pas();
window.recus=[];window.addEventListener('message',function(e){try{var m=JSON.parse(e.data);if(m.source==='nkala-capture360'){recus.push(m.t);if(m.t==='natif'){if(m.action==='demarrer')ouvert=true;if(m.action==='image')libre=true;if(m.action==='photo')photo=true;}if(m.t==='fini'){window.resultat=m;fetch('/resultat',{method:'POST',body:JSON.stringify({data:m.data,verite:verite(2048),couverture:m.couverture,photos:m.photos,focale:F/FV})});}}}catch(x){}});
})();</script>`;

let dernier: { data: string; verite: string } | null = null;
createServer((q, r) => {
  const chemin = (q.url ?? '/').split('?')[0];
  if (q.method === 'POST') { let s = ''; q.on('data', d => { s += d; }); q.on('end', () => { dernier = JSON.parse(s); r.end('ok'); }); return; }
  if (chemin === '/image' || chemin === '/verite') { const d = chemin === '/image' ? dernier?.data : dernier?.verite; r.writeHead(d ? 200 : 404, { 'content-type': 'image/jpeg' }); r.end(d ? Buffer.from(d.split(',')[1], 'base64') : ''); return; }
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  r.end(chemin === '/visite' ? htmlPanorama({ url: '/image' }) : htmlCapture360({ accent: '#F59E0B', surAccent: '#170D08', prelude: PRELUDE, natif: q.url?.includes('natif=1') ? { lidar: q.url.includes('lidar=1') } : undefined }));
}).listen(5320, '127.0.0.1', () => console.log('http://localhost:5320/'));
