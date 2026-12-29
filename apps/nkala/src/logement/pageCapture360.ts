/**
 * Page de capture 360° (WebView sur téléphone, iframe sur le web), sur le principe de l'ancienne application Google Street View :
 * l'écran montre la sphère autour de la personne, la caméra en direct au centre et les photos déjà prises à leur place. On vise les
 * points, la photo se prend seule quand le téléphone est aligné et immobile ; murs, plafond et sol sont couverts.
 * Deux sources : la caméra et le gyroscope de la page (tous les téléphones) ou le module natif NkalaCapture (NATIF) : ARKit sur iPhone, ARCore sur Android
 * donne la position du téléphone, et le LiDAR, s'il existe, la distance des objets, pour corriger le déplacement entre deux photos.
 * L'app appelle alors natifPose, natifImage et natifPhoto ; la page demande { t: 'natif', action: 'demarrer' | 'image' | 'photo' | 'arreter' }.
 *
 * Messages vers l'app : { t: 'pret' } · { t: 'vibrer', type } · { t: 'assemblage' } · { t: 'fini', data, largeur, hauteur, couverture, photos } · { t: 'erreur', message }
 */
import { SCRIPT_SPHERE } from './sphere360';
import { i18n, t as tr } from '../langues';

export interface ResultatCapture { data: string; largeur: number; hauteur: number; /** Part de la sphère réellement photographiée (0 à 1). */ couverture: number; photos: number }
export interface OptionsCapture { accent: string; surAccent: string; /** Largeur du résultat (la hauteur est la moitié). */ largeur?: number; /** Position et profondeur fournies par le module natif. */ natif?: { lidar: boolean }; /** Texte ajouté en tête de page (tests). */ prelude?: string }

const STYLE = String.raw`
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:#170D08;color:#FDFAF7;font-family:system-ui,-apple-system,Roboto,sans-serif}
canvas{position:absolute;inset:0;width:100%;height:100%;display:block}
#v{position:absolute;width:2px;height:2px;opacity:0;pointer-events:none}
.boite{position:absolute;left:12px;right:12px;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none}
#haut{top:12px}#bas{bottom:14px}
.zones{display:flex;gap:4px}
.zone{background:rgba(23,13,8,.78);border-radius:14px;padding:6px 9px;font-size:12px;white-space:nowrap}.zone b{font-weight:700}.zone.ok{background:#15803D}.zone.gene{background:#B45309}.zone.loin{background:#B91C1C}
#aide{background:rgba(23,13,8,.84);border-radius:16px;padding:10px 16px;font-size:16px;line-height:1.35;text-align:center;max-width:430px}
#aide.alerte{background:#B91C1C}
.boutons{display:flex;gap:8px;pointer-events:auto}
button{font:inherit;font-size:15px;font-weight:600;min-height:46px;border:0;border-radius:23px;padding:0 18px;background:rgba(23,13,8,.84);color:#FDFAF7}
button:disabled{opacity:.4}button.plein{background:var(--accent);color:var(--sur)}
.voile{position:absolute;inset:0;background:#170D08;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:26px;text-align:center;font-size:17px;line-height:1.45}
.voile p{margin:0;max-width:420px}.cache{display:none!important}
#eclair{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
#barre{width:220px;height:6px;border-radius:3px;background:#2E1A11;overflow:hidden}#barre i{display:block;height:100%;width:0;background:var(--accent)}
`;

const SCRIPT_PAGE = String.raw`
var LARGEUR_VUE=2048,LONG_PETIT=320,LONG_VUE=640,LONG_FINAL=1200;
function $(i){return document.getElementById(i);}
function envoyer(m){var s;if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(m));}else{m.source='nkala-capture360';window.parent.postMessage(JSON.stringify(m),'*');}}
function erreur(m){arreterCamera();envoyer({t:'erreur',message:m});}

/* ---------- WebGL ---------- */
var VS='attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
// Ajoute une photo à la sphère : dans les zones communes, on garde la photo dont le centre est le plus proche, avec un fondu, presque nul là où les deux photos diffèrent (pas d'image double).
var FS_POSER='precision highp float;varying vec2 uv;uniform sampler2D photo,fond;uniform vec3 R,U,A,gain;uniform vec2 k;const float PI=3.14159265;'+
'void main(){vec4 d=texture2D(fond,uv);float lon=(uv.x-.5)*2.*PI,lat=(.5-uv.y)*PI;vec3 w=vec3(cos(lat)*sin(lon),cos(lat)*cos(lon),sin(lat));float z=dot(w,A);'+
'if(z<.05){gl_FragColor=d;return;}vec2 q=vec2(dot(w,R)*k.x,-dot(w,U)*k.y)/z;vec2 b=1.-abs(q)*2.;vec4 f=texture2D(photo,q+.5);float s=min(min(b.x,b.y),f.a);if(s<=0.){gl_FragColor=d;return;}'+
's=clamp(s,.012,1.);vec3 c=f.rgb*gain;float l=mix(.09,.012,smoothstep(.05,.22,distance(c,d.rgb)));float t=d.a<.004?1.:smoothstep(-l,l,s-d.a);gl_FragColor=vec4(mix(d.rgb,c,t),max(s,d.a));}';
// Photo étirée par sa grille (déplacement du téléphone) ; l'alpha garde la distance au bord de la vraie photo.
var VS_GRILLE='attribute vec2 p,e;varying vec2 uv;void main(){uv=e;gl_Position=vec4(p,0.,1.);}';
var FS_GRILLE='precision highp float;varying vec2 uv;uniform sampler2D photo;void main(){vec2 b=min(uv,1.-uv)*2.;gl_FragColor=vec4(texture2D(photo,clamp(uv,0.,1.)).rgb,clamp(min(b.x,b.y),0.,1.));}';
// Vue de la personne : photos déjà prises, quadrillage là où il en manque, caméra en direct au centre.
var FS_VUE='precision highp float;varying vec2 uv;uniform sampler2D sphere,video;uniform vec3 R,U,A;uniform vec2 t,k;uniform float direct;const float PI=3.14159265;'+
'float trait(float a,float pas,float e){float m=abs(fract(a/pas+.5)-.5)*pas;return 1.-smoothstep(0.,e,m);}'+
'void main(){vec2 n=uv*2.-1.;vec3 w=normalize(A+R*n.x*t.x+U*n.y*t.y);float lat=asin(clamp(w.z,-1.,1.)),lon=atan(w.x,w.y);'+
'vec4 s=texture2D(sphere,vec2(lon/(2.*PI)+.5,.5-lat/PI));float dg=180./PI;vec3 f=mix(vec3(.16,.09,.055),vec3(.24,.15,.10),smoothstep(-1.,1.,w.z));'+
'float g=max(trait(lat*dg,15.,.35),abs(lat)<1.45?trait(lon*dg,15.,.35/max(.12,cos(lat))):0.);f=mix(f,vec3(.62,.44,.33),g*.45);f=mix(f,vec3(.96,.62,.04),trait(lat*dg,400.,.5)*.8);'+
'vec3 c=mix(f,s.rgb,step(.004,s.a));vec2 q=n*t*k;vec2 b=.5-abs(q);float m=min(b.x,b.y);'+
'if(direct>.5&&m>0.){vec3 l=texture2D(video,vec2(q.x+.5,.5-q.y)).rgb;c=m<.006?vec3(1.):l;}gl_FragColor=vec4(c,1.);}';
var gl,cGL,poser,vue,etirer,texVideo,bufPlein,bufGrille;
function programme(fs,noms,vs){var p=gl.createProgram();[[gl.VERTEX_SHADER,vs||VS],[gl.FRAGMENT_SHADER,fs]].forEach(function(s){var o=gl.createShader(s[0]);gl.shaderSource(o,s[1]);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS)&&!gl.isContextLost())throw new Error(gl.getShaderInfoLog(o));gl.attachShader(p,o);});
  gl.bindAttribLocation(p,0,'p');gl.bindAttribLocation(p,1,'e');gl.linkProgram(p);var u={p:p};noms.forEach(function(n){u[n]=gl.getUniformLocation(p,n);});return u;}
function texture(w,h,boucle){var t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,boucle?gl.REPEAT:gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(w)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);return t;}
/** Sphère à deux textures : on lit l'une pendant qu'on écrit l'autre. */
function Sphere(w){this.w=w;this.h=w/2;this.t=[texture(w,w/2,true),texture(w,w/2,true)];this.f=this.t.map(function(t){var f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return f;});this.i=0;
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE&&!gl.isContextLost())throw new Error(T.m1);this.vider();}
Sphere.prototype.vider=function(){var s=this;s.f.forEach(function(f){gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);});gl.bindFramebuffer(gl.FRAMEBUFFER,null);};
function textureImage(img){var t=texture();gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);return t;}
/** Étire une photo selon sa grille : renvoie une texture w x h (ou ses pixels). */
function etirerPhoto(img,w,h,g,lire){
  var src=textureImage(img),t=texture(w,h),f=gl.createFramebuffer(),v=new Float32Array(GX*GY*24),n=0,px=null;
  for(var j=0;j<GY;j++)for(var i=0;i<GX;i++)[[0,0],[1,0],[0,1],[0,1],[1,0],[1,1]].forEach(function(c){var a=(i+c[0])/GX,b=(j+c[1])/GY,o=((j+c[1])*(GX+1)+i+c[0])*2;v[n++]=a*2-1;v[n++]=b*2-1;v[n++]=a+g[o];v[n++]=b+g[o+1];});
  gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.viewport(0,0,w,h);gl.useProgram(etirer.p);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,src);gl.uniform1i(etirer.photo,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,bufGrille);gl.bufferData(gl.ARRAY_BUFFER,v,gl.STREAM_DRAW);gl.vertexAttribPointer(0,2,gl.FLOAT,false,16,0);gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,16,8);
  gl.drawArrays(gl.TRIANGLES,0,GX*GY*6);if(lire){px=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);}
  gl.disableVertexAttribArray(1);gl.bindBuffer(gl.ARRAY_BUFFER,bufPlein);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(f);gl.deleteTexture(src);if(lire){gl.deleteTexture(t);return px;}return t;}
Sphere.prototype.poser=function(img,w,h,pose,F,gain,g){var t=g?etirerPhoto(img,w,h,g):textureImage(img);
  gl.useProgram(poser.p);gl.bindFramebuffer(gl.FRAMEBUFFER,this.f[1-this.i]);gl.viewport(0,0,this.w,this.h);
  gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,this.t[this.i]);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,t);gl.uniform1i(poser.photo,0);gl.uniform1i(poser.fond,1);
  axes(poser,pose);var L=F*Math.max(w,h);gl.uniform2f(poser.k,L/w,L/h);gl.uniform3f(poser.gain,gain[0],gain[1],gain[2]);gl.drawArrays(gl.TRIANGLES,0,3);this.i=1-this.i;gl.deleteTexture(t);gl.bindFramebuffer(gl.FRAMEBUFFER,null);};
Sphere.prototype.detruire=function(){this.t.forEach(function(t){gl.deleteTexture(t);});this.f.forEach(function(f){gl.deleteFramebuffer(f);});};
function axes(u,p){gl.uniform3f(u.R,p[0],p[1],p[2]);gl.uniform3f(u.U,p[3],p[4],p[5]);gl.uniform3f(u.A,p[6],p[7],p[8]);}
var sphere;
function preparerGL(){poser=programme(FS_POSER,['photo','fond','R','U','A','gain','k']);vue=programme(FS_VUE,['sphere','video','R','U','A','t','k','direct']);etirer=programme(FS_GRILLE,['photo'],VS_GRILLE);
  bufGrille=gl.createBuffer();bufPlein=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,bufPlein);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  gl.disable(gl.BLEND);texVideo=texture();sphere=new Sphere(LARGEUR_VUE);}

/* ---------- Caméra et capteurs ---------- */
var video,direct=null,flux=null,brut=null,capteurVu=false,recale=null,histo=[];
function arreterCamera(){if(NATIF)envoyer({t:'natif',action:'arreter'});if(flux)flux.getTracks().forEach(function(t){t.stop();});flux=null;}
function source(){return NATIF?direct:video;}
function largS(){return NATIF?(direct?direct.width:0):video.videoWidth;}
function hautS(){return NATIF?(direct?direct.height:0):video.videoHeight;}
function ouvrirCamera(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return Promise.reject(new Error(T.m2));
  return navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1440}}}).then(function(f){flux=f;video.srcObject=f;return video.play();}).then(function(){
    return new Promise(function(ok,ko){var n=0;(function voir(){if(video.videoWidth)ok();else if(n++>100)ko(new Error(T.m3));else setTimeout(voir,50);})();});});}
/* Module natif : position (mètres) et pose dans le même repère que la page */
var ici=null,centre=null,suiviSur=false,demande=null,F_NATIVE=0;
window.natifPose=function(e){capteurVu=true;brut=e.p;ici=e.o;suiviSur=!!e.q;noter();};
window.natifImage=function(e){var i=new Image();i.onload=function(){direct=i;if(!F_NATIVE){F_NATIVE=F=F0=e.f;}envoyer({t:'natif',action:'image'});};i.onerror=function(){envoyer({t:'natif',action:'image'});};i.src='data:image/jpeg;base64,'+e.j;};
window.natifPhoto=function(e){var d=demande;demande=null;if(!d)return;if(!e||!e.j){d(null);return;}var i=new Image();i.onload=function(){d(e,i);};i.onerror=function(){d(null);};i.src='data:image/jpeg;base64,'+e.j;};
/** Écart au point de départ dans les axes du téléphone : droite, haut, avant (mètres). */
function deplacement(o,p){if(!centre||!o)return [0,0,0];var x=o[0]-centre[0],y=o[1]-centre[1],z=o[2]-centre[2];return [0,3,6].map(function(k){return x*p[k]+y*p[k+1]+z*p[k+2];});}
/** Le même écart dans les axes de la pièce (droite, haut, devant la personne), pour lui dire où revenir. */
function ecartHumain(){if(!centre||!ici)return [0,0,0];var n=Math.sqrt(brut[0]*brut[0]+brut[1]*brut[1])||1,a=brut[0]/n,b=brut[1]/n,x=ici[0]-centre[0],y=ici[1]-centre[1];return [x*a+y*b,ici[2]-centre[2],-x*b+y*a];}
function norme(t){return Math.sqrt(t[0]*t[0]+t[1]*t[1]+t[2]*t[2]);}
/** Écart gênant, puis trop grand pour prendre la photo (mètres) : le LiDAR en corrige davantage. */
var GENE=LIDAR?.2:.1,LOIN=LIDAR?.4:.2;
function angleEcran(){var a=window.screen&&screen.orientation&&typeof screen.orientation.angle==='number'?screen.orientation.angle:window.orientation;return a||0;}
function surOrientation(e){if(e.alpha===null||e.beta===null||e.gamma===null)return;capteurVu=true;brut=poseCapteur(e.alpha,e.beta,e.gamma,angleEcran());noter();}
function noter(){var t=Date.now();histo.push({t:t,p:brut});while(histo.length&&t-histo[0].t>450)histo.shift();}
function poseActuelle(){if(!brut)return null;if(recale)return tournerPose(recale,brut);
  // Avant la première photo, « devant » est la direction du téléphone
  return tournerPose(rotation(0,0,Math.atan2(brut[6],brut[7])),brut);}
/** Immobile : moins de 0,9° de mouvement sur les 400 dernières millisecondes. */
function immobile(){if(histo.length<4||histo[histo.length-1].t-histo[0].t<300)return false;var a=histo[histo.length-1].p;
  return histo.every(function(h){return angleEntre(h.p.slice(6),a.slice(6))<0.9&&angleEntre(h.p.slice(0,3),a.slice(0,3))<0.9;});}

/* ---------- État ---------- */
var F0=0.5/Math.tan(33*RAD),F=F0,cibles=[],photos=[],liens=[],active=null,etat='attente',tenue=0,messageTemp=null,occupe=false;
function champs(){var w=largS(),h=hautS(),m=F*Math.max(w,h);return {h:2*Math.atan(w/2/m)/RAD,v:2*Math.atan(h/2/m)/RAD,kx:m/w,ky:m/h};}
function reste(zone){return cibles.filter(function(c){return !c.faite&&(!zone||c.zone===zone);}).length;}
function dire(m,alerte){messageTemp={m:m,alerte:alerte,fin:Date.now()+(alerte?5000:1800)};}
function choisirCible(p){
  if(!photos.length)return cibles[0];
  var f=[p[6],p[7],p[8]],mieux=null,note=1e9;
  // Les murs d'abord (ils servent de repères au plafond et au sol), puis le point le plus proche
  cibles.forEach(function(c){if(c.faite)return;var n=angleEntre(f,c.dir)+(c.zone==='murs'?0:c.zone==='plafond'?200:400)+(c===active?-12:0);if(n<note){note=n;mieux=c;}});
  return mieux;}
function toile(w,h,src){var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d',{willReadFrequently:w<=LONG_PETIT&&h<=LONG_PETIT});x.imageSmoothingQuality='high';x.drawImage(src,0,0,w,h);return c;}
function taille(long){var w=largS(),h=hautS(),e=Math.min(1,long/Math.max(w,h));return [Math.round(w*e),Math.round(h*e)];}

function prendre(pose){
  occupe=true;var cible=active;
  $('eclair').style.transition='none';$('eclair').style.opacity=.7;setTimeout(function(){$('eclair').style.transition='opacity .3s';$('eclair').style.opacity=0;},30);
  envoyer({t:'vibrer',type:'leger'});
  if(!recale)recale=rotation(0,0,Math.atan2(brut[6],brut[7]));
  if(!NATIF){var tf=taille(LONG_FINAL);ranger(toile(tf[0],tf[1],video),pose.slice(),cible,null);return;}
  var fait=false;demande=function(e,im){if(fait)return;fait=true;if(!e){occupe=false;tenue=0;dire(T.m4,true);return;}
    var g=Math.min(1,LONG_FINAL/Math.max(im.width,im.height)),w=Math.round(im.width*g),h=Math.round(im.height*g);
    if(!centre)centre=e.o.slice();
    var t=e.q?deplacement(e.o,e.p):[0,0,0],d=null;if(e.z){var z=new Float32Array(e.z.length);for(var i=0;i<z.length;i++)z[i]=e.z[i]/1000;d=grilleProfondeur(z,e.dw,e.dh,t,w,h,e.f,e.c);}
    if(!d){d=new Float32Array((GX+1)*(GY+1)*2);for(i=0;i<d.length;i+=2){d[i]=e.c[0];d[i+1]=e.c[1];}}
    ranger(toile(w,h,im),tournerPose(recale,e.p),cible,d);};
  var moi=demande;setTimeout(function(){if(!fait){if(demande===moi)demande=null;moi(null);}},4000);
  envoyer({t:'natif',action:'photo'});}
/** Ajoute la photo : repères communs avec ses voisines, alignement, puis affichage à sa place. d = grille de correction (module natif). */
function ranger(grande,capture,cible,d){
  var W=grande.width,H=grande.height;
  grande.toBlob(function(blob){
    if(!blob){occupe=false;dire('Photo illisible : recommencez.',true);return;}
    function dim(l){var e=Math.min(1,l/Math.max(W,H));return [Math.round(W*e),Math.round(H*e)];}
    var tp=dim(LONG_PETIT),tv=dim(LONG_VUE),petite=toile(tp[0],tp[1],grande);
    var px=d?etirerPhoto(petite,tp[0],tp[1],d,true):petite.getContext('2d').getImageData(0,0,tp[0],tp[1]).data;
    var ph={blob:blob,w:W,h:H,vue:toile(tv[0],tv[1],grande),im:analyser(px,tp[0],tp[1]),pose:capture,capteur:capture.slice(),gain:[1,1,1],cible:cible,d:d,g:d};
    photos.push(ph);cible.faite=true;
    var i=photos.length-1,trouves=0;
    voisines(photos,i,F).forEach(function(j){var p=apparier(ph,photos[j],F,NATIF?14:liens.length<6?28:18,{tol:10});
      // Aucun repère : le téléphone a bougé davantage, on cherche plus loin (sans ce lien, le tour de la pièce ne se referme pas)
      if(p.length<5)p=apparier(ph,photos[j],F,NATIF?28:44,{tol:14,coins:60});if(p.length>=5){liens.push({a:i,b:j,pts:p});trouves+=p.length;}});
    if(trouves){F=ajuster(photos,liens,F,F0,8,SERRE);
      var e=ecartsVue(photos,liens,i,F);
      if(!NATIF&&e.length>=12&&e[e.length>>1]>0.8)dire(T.m5,true);
      // Les capteurs dérivent lentement : la suite est recalée sur les photos déjà placées
      else if(e.length>=12){var r=entrePoses(ph.pose,ph.capteur);if(angleEntre(ph.pose.slice(6),ph.capteur.slice(6))<6)recale=mulMat(r,recale);}}
    recomposer();occupe=false;tenue=0;majZones();
    if(!reste())terminer();
  },'image/jpeg',0.92);}
// Le module natif donne des poses et une focale bien plus sûres que le gyroscope seul
var SERRE=NATIF?{pose:.4,focale:.004}:null;
function recomposer(){egaliser(photos,F);sphere.vider();photos.forEach(function(p){sphere.poser(p.vue,p.vue.width,p.vue.height,p.pose,F,p.gain,p.d);});}
function annuler(){if(!photos.length||occupe)return;var p=photos.pop(),i=photos.length;p.cible.faite=false;liens=liens.filter(function(l){return l.a!==i&&l.b!==i;});active=p.cible;messageTemp=null;if(!photos.length){recale=null;centre=null;}recomposer();majZones();}

/* ---------- Affichage ---------- */
var c2,x2,dpr=1,montree=null;
function majPosition(m){var e=$('z-position');if(!centre){e.className='zone cache';return;}var t=suiviSur?Math.round(m*100)+' cm':'…';e.className='zone '+(!suiviSur?'gene':m>LOIN?'loin':m>GENE?'gene':'ok');if(e.lastChild.textContent!==' '+t)e.lastChild.textContent=' '+t;}
function dimensionner(){dpr=Math.min(2,window.devicePixelRatio||1);var w=Math.round(innerWidth*dpr),h=Math.round(innerHeight*dpr);if(cGL.width!==w||cGL.height!==h){cGL.width=c2.width=w;cGL.height=c2.height=h;}}
function majZones(){['murs','plafond','sol'].forEach(function(z){var t=cibles.filter(function(c){return c.zone===z;}).length,r=reste(z),e=$('z-'+z);e.className='zone'+(r?'':' ok');e.lastChild.textContent=' '+(t-r)+'/'+t;});
  $('annuler').disabled=!photos.length;$('terminer').disabled=reste('murs')>0;}
function rond(x,y,r,remplir,trait,ep){x2.beginPath();x2.arc(x,y,r,0,2*Math.PI);if(remplir){x2.fillStyle=remplir;x2.fill();}if(trait){x2.lineWidth=ep*dpr;x2.strokeStyle=trait;x2.stroke();}}
function dessiner(){
  if(etat!=='prise')return;requestAnimationFrame(dessiner);
  var p=poseActuelle();if(!p||gl.isContextLost())return;dimensionner();
  var W=cGL.width,H=cGL.height,ch=champs(),ty=Math.max(0.5/ch.ky/0.64,0.5/ch.kx/0.8*H/W),tx=ty*W/H;
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.useProgram(vue.p);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,sphere.t[sphere.i]);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texVideo);
  var visible0=NATIF?!!direct:video.readyState>=2;if(visible0&&(!NATIF||direct!==montree)){montree=direct;gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source());}
  gl.uniform1i(vue.video,0);gl.uniform1i(vue.sphere,1);gl.uniform1f(vue.direct,visible0?1:0);axes(vue,p);gl.uniform2f(vue.t,tx,ty);gl.uniform2f(vue.k,ch.kx,ch.ky);gl.drawArrays(gl.TRIANGLES,0,3);

  x2.clearRect(0,0,W,H);active=choisirCible(p);
  var pos=function(d){var z=d[0]*p[6]+d[1]*p[7]+d[2]*p[8],x=d[0]*p[0]+d[1]*p[1]+d[2]*p[2],y=d[0]*p[3]+d[1]*p[4]+d[2]*p[5];return {z:z,x:W/2+x/z/tx*W/2,y:H/2-y/z/ty*H/2,a:Math.atan2(-y,x)};};
  if(photos.length)cibles.forEach(function(c){if(c.faite||c===active)return;var q=pos(c.dir);if(q.z>.15)rond(q.x,q.y,9*dpr,'rgba(253,250,247,.8)');});
  var R=34*dpr,q=pos(active.dir),ecart=angleEntre([p[6],p[7],p[8]],active.dir),penche=Math.abs(active.hauteur)<80&&Math.abs(p[2])>0.27,aligne=ecart<4.5&&!penche;
  var bord=Math.min(W,H)*0.42,visible=q.z>.15&&Math.abs(q.x-W/2)<W/2-20*dpr&&Math.abs(q.y-H/2)<H/2-20*dpr;
  if(visible)rond(q.x,q.y,24*dpr,aligne?'#22C55E':ACCENT,'#fff',3);
  else{x2.save();x2.translate(W/2,H/2);x2.rotate(q.a);x2.translate(bord,0);x2.beginPath();x2.moveTo(22*dpr,0);x2.lineTo(-14*dpr,-20*dpr);x2.lineTo(-14*dpr,20*dpr);x2.closePath();x2.fillStyle=ACCENT;x2.fill();x2.lineWidth=3*dpr;x2.strokeStyle='#fff';x2.stroke();x2.restore();}
  rond(W/2,H/2,R,null,'#fff',4);
  var ecartP=NATIF&&suiviSur?ecartHumain():[0,0,0],m0=norme(ecartP);if(NATIF)majPosition(m0);
  // Trop loin du point de départ : pas de photo, on explique comment revenir. Avant la 1re photo, on attend que le suivi soit prêt.
  var bloque=m0>LOIN||(NATIF&&!photos.length&&!suiviSur);
  var calme=immobile();if(aligne&&calme&&!occupe&&!bloque){if(!tenue)tenue=Date.now();}else tenue=0;
  if(tenue){x2.beginPath();x2.arc(W/2,H/2,R,-Math.PI/2,-Math.PI/2+2*Math.PI*Math.min(1,(Date.now()-tenue)/450));x2.lineWidth=7*dpr;x2.strokeStyle='#22C55E';x2.stroke();}
  var m,al=false;
  if(messageTemp&&Date.now()<messageTemp.fin){m=messageTemp.m;al=messageTemp.alerte;}
  else if(NATIF&&!photos.length&&!suiviSur)m=T.m6;
  else if(m0>LOIN){m=consigneRetour(ecartP);al=true;}
  else if(aligne)m='Ne bougez plus…';
  else if(m0>GENE)m=consigneRetour(ecartP);
  else if(ecart<4.5&&penche)m=T.m7;
  else if(!photos.length)m=T.m8;
  else if(active.hauteur===90)m=T.m9;
  else if(active.hauteur===-90)m=T.m10;
  else if(active.zone==='plafond')m=T.m11;
  else if(active.zone==='sol')m=T.m12;
  else m=T.m13;
  if($('aide').textContent!==m)$('aide').textContent=m;$('aide').className=al?'alerte':'';
  if(tenue&&Date.now()-tenue>450&&visible0)prendre(p);}

/* ---------- Assemblage final ---------- */
function progres(x){$('barre').firstChild.style.width=Math.round(x*100)+'%';}
function pause(){return new Promise(function(ok){setTimeout(ok,20);});}
function chargerBlob(b){return new Promise(function(ok,ko){var u=URL.createObjectURL(b),i=new Image();i.onload=function(){URL.revokeObjectURL(u);ok(i);};i.onerror=function(){ko(new Error('Photo illisible.'));};i.src=u;});}
/** Zones jamais photographiées : remplies par un flou des bords voisins, pour ne pas laisser de trou noir. */
function boucher(px,W,H){var w=256,h=128,n=w*h,c=new Float32Array(n*3),p=new Float32Array(n),vides=0,i,k,x,y;
  for(y=0;y<H;y+=2)for(x=0;x<W;x+=2){var o=(y*W+x)*4;if(px[o+3]>1){i=(y*h/H|0)*w+(x*w/W|0);p[i]++;for(k=0;k<3;k++)c[i*3+k]+=px[o+k];}else vides++;}
  var couv=1-surfaceVide(px,W,H);if(!vides)return couv;
  var fixe=new Uint8Array(n);for(i=0;i<n;i++)if(p[i]){fixe[i]=1;for(k=0;k<3;k++)c[i*3+k]/=p[i];}
  var plein=fixe.slice(),tour;for(tour=0;tour<220;tour++){var nc=c.slice(),np=plein.slice();for(y=0;y<h;y++)for(x=0;x<w;x++){i=y*w+x;if(fixe[i])continue;var s=[0,0,0],m=0;
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(function(d){var yy=y+d[1];if(yy<0||yy>=h)return;var j=yy*w+(x+d[0]+w)%w;if(!plein[j])return;m++;for(var k=0;k<3;k++)s[k]+=c[j*3+k];});
      if(m){np[i]=1;for(k=0;k<3;k++)nc[i*3+k]=s[k]/m;}}c=nc;plein=np;}
  for(y=0;y<H;y++)for(x=0;x<W;x++){o=(y*W+x)*4;if(px[o+3]>1)continue;var fx=x*w/W-.5,fy=Math.max(0,Math.min(h-1.001,y*h/H-.5)),ix=Math.floor(fx),iy=fy|0;fx-=ix;fy-=iy;var a=iy*w+(ix+w)%w,b=iy*w+(ix+1+w)%w;
    for(k=0;k<3;k++)px[o+k]=(c[a*3+k]*(1-fx)+c[b*3+k]*fx)*(1-fy)+(c[(a+w)*3+k]*(1-fx)+c[(b+w)*3+k]*fx)*fy;}
  return couv;}
function surfaceVide(px,W,H){var v=0,t=0;for(var y=0;y<H;y+=8){var c=Math.cos((0.5-(y+.5)/H)*Math.PI);for(var x=0;x<W;x+=8){t+=c;if(px[(y*W+x)*4+3]<=1)v+=c;}}return v/t;}
/** Même calcul que lier, sans figer la page. */
function lierDoux(R,o,base){var l=[];return photos.reduce(function(s,p,i){return s.then(function(){l=l.concat(lierVue(photos,i,F,R,o));progres(base+(base>.1?.12:.07)*(i+1)/photos.length);return pause();});},Promise.resolve()).then(function(){return l;});}
function terminer(){
  if(etat!=='prise')return;etat='assemblage';arreterCamera();$('fin').className='voile';envoyer({t:'assemblage'});var sp;
  pause().then(function(){return (NATIF?[12,6]:[30,14]).reduce(function(s,R,n){return s.then(function(){return lierDoux(R,NATIF?null:{tol:14,coins:60},n*.08);}).then(function(l){
      // Un couple perdu de vue garde ses anciens repères
      liens.forEach(function(v){if(!l.some(function(x){return x.a===v.a&&x.b===v.b;}))l.push(v);});if(l.length){liens=l;F=ajuster(photos,liens,F,F0,12,SERRE);}});},Promise.resolve());})
  // Le téléphone bouge toujours un peu : on étire chaque photo pour que les objets communs tombent au même endroit
  .then(function(){return lierDoux(NATIF?8:16,{coins:110,tol:14},.16);}).then(function(l){var m=grillesReperes(photos,l,F);photos.forEach(function(p,i){p.g=composer(p.d,m[i]);});egaliser(photos,F);progres(.3);return pause();}).then(function(){
    sphere.detruire();photos.forEach(function(p){p.vue=null;});
    var W=Math.min(LARGEUR,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));sp=new Sphere(W);
    return photos.reduce(function(s,p,i){return s.then(function(){return chargerBlob(p.blob);}).then(function(im){sp.poser(im,p.w,p.h,p.pose,F,p.gain,p.g);progres(.3+.5*(i+1)/photos.length);return pause();});},Promise.resolve());
  }).then(function(){
    var W=sp.w,H=sp.h,px=new Uint8Array(W*H*4);gl.bindFramebuffer(gl.FRAMEBUFFER,sp.f[sp.i]);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,px);
    if(gl.isContextLost())throw new Error(T.m14);sp.detruire();
    var couv=boucher(px,W,H);for(var i=3;i<px.length;i+=4)px[i]=255;
    var c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(px.buffer),W,H),0,0);progres(1);
    var d=c.toDataURL('image/jpeg',0.9);if(d.length<1000)throw new Error(T.m14);
    etat='fini';envoyer({t:'fini',data:d,largeur:W,hauteur:H,couverture:couv,photos:photos.length});
  }).catch(function(e){erreur(T.assemblage_impossible+(e&&e.message||e));});}

/* ---------- Démarrage ---------- */
function commencerPrise(){var c=champs();cibles=ciblesSphere(c.h,c.v);active=cibles[0];majZones();$('attente').className='voile cache';etat='prise';envoyer({t:'pret'});dessiner();}
function demarrerNatif(){$('debut').className='voile cache';$('attente').className='voile';envoyer({t:'natif',action:'demarrer'});
  // ARCore a besoin d'un petit mouvement pour se repérer
  var n=0;(function voir(){if(n===50)$('attente').querySelector('p').textContent=T.m15;if(direct&&capteurVu)commencerPrise();else if(n++>1200)erreur(T.m3);else setTimeout(voir,50);})();}
function demarrer(){
  var auto=window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function'?DeviceOrientationEvent.requestPermission().catch(function(){return 'denied';}):Promise.resolve('granted'),refus=false;
  $('debut').className='voile cache';$('attente').className='voile';
  // Certaines WebView répondent « refusé » alors que les mesures arrivent : seules les mesures reçues comptent
  auto.then(function(r){refus=r!=='granted';
    window.addEventListener('deviceorientation',surOrientation);return ouvrirCamera();}).then(function(){
    return new Promise(function(ok,ko){var n=0;(function voir(){if(capteurVu)ok();else if(n++>40)ko(new Error(refus?T.m16:T.m17));else setTimeout(voir,50);})();});
  }).then(commencerPrise).catch(function(e){var m=e&&e.name==='NotAllowedError'?T.m18:e&&e.name==='NotFoundError'?'Aucun appareil photo disponible sur cet appareil.':String(e&&e.message||e);erreur(m);});}
window.addEventListener('load',function(){
  video=$('v');cGL=$('gl');c2=$('dessin');x2=c2.getContext('2d');
  try{gl=cGL.getContext('webgl',{alpha:false,antialias:false});if(!gl)throw new Error('WebGL indisponible.');preparerGL();}catch(e){erreur(T.m19+(e&&e.message||''));return;}
  cGL.addEventListener('webglcontextlost',function(e){e.preventDefault();});
  cGL.addEventListener('webglcontextrestored',function(){if(etat==='prise'){preparerGL();recomposer();}});
  document.addEventListener('visibilitychange',function(){if(!NATIF&&document.visibilityState==='visible'&&etat==='prise'&&(!flux||flux.getVideoTracks()[0].readyState==='ended'||video.paused)){arreterCamera();ouvrirCamera().catch(function(){erreur(T.m20);});}});
  $('annuler').onclick=annuler;$('terminer').onclick=function(){if(occupe)return;if(reste()&&!this.sur){this.sur=true;var b=this;setTimeout(function(){b.sur=false;},5000);
    dire(reste('plafond')?T.m21:T.m22,true);return;}terminer();};
  $('ouvrir').onclick=demarrer;
  if(NATIF){demarrerNatif();return;}
  // iPhone : l'accès aux capteurs demande un toucher dans la page
  if(!(window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function'))demarrer();
});
`;

const couleur = (c: string, defaut: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : defaut);

// Textes de la page : langue de l'application au moment de l'ouverture (NKALA_LANGUES).
const html = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (x: string) => html(x).replace(/"/g, '&quot;');

export function htmlCapture360(o: OptionsCapture): string {
  const accent = couleur(o.accent, '#F59E0B'), sur = couleur(o.surAccent, '#170D08');
  return `<!doctype html><html lang="${attr(i18n.language || 'fr')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>:root{--accent:${accent};--sur:${sur}}${STYLE}</style>${o.prelude ?? ''}</head><body>
<video id="v" playsinline muted autoplay></video><canvas id="gl"></canvas><canvas id="dessin"></canvas><div id="eclair"></div>
<div class="boite" id="haut"><div class="zones"><div class="zone" id="z-murs"><b>${html(tr('logement.page_murs'))}</b><span></span></div><div class="zone" id="z-plafond"><b>${html(tr('logement.page_plafond'))}</b><span></span></div><div class="zone" id="z-sol"><b>${html(tr('logement.page_sol'))}</b><span></span></div><div class="zone cache" id="z-position"><b>${html(tr('logement.page_position'))}</b><span></span></div></div></div>
<div class="boite" id="bas"><div id="aide" role="status"></div><div class="boutons"><button id="annuler" disabled>${html(tr('logement.page_annuler'))}</button><button id="terminer" class="plein" disabled>${html(tr('logement.page_terminer'))}</button></div></div>
<div class="voile cache" id="attente"><p>${html(tr('logement.page_ouverture'))}</p></div>
<div class="voile cache" id="fin"><p>${html(tr('logement.page_assemblage'))}<br>${html(tr('logement.page_ne_quittez_pas'))}</p><div id="barre"><i></i></div></div>
<div class="voile" id="debut"><p>${html(tr('logement.page_besoin'))}</p><button class="plein" id="ouvrir">${html(tr('logement.page_ouvrir'))}</button></div>
<script>var T=${JSON.stringify({ m1: tr('logement.page_m1'), m2: tr('logement.page_m2'), m3: tr('logement.page_m3'), m4: tr('logement.page_m4'), m5: tr('logement.page_m5'), m6: tr('logement.page_m6'), m7: tr('logement.page_m7'), m8: tr('logement.page_m8'), m9: tr('logement.page_m9'), m10: tr('logement.page_m10'), m11: tr('logement.page_m11'), m12: tr('logement.page_m12'), m13: tr('logement.page_m13'), m14: tr('logement.page_m14'), m15: tr('logement.page_m15'), m16: tr('logement.page_m16'), m17: tr('logement.page_m17'), m18: tr('logement.page_m18'), m19: tr('logement.page_m19'), m20: tr('logement.page_m20'), m21: tr('logement.page_m21'), m22: tr('logement.page_m22'), assemblage_impossible: tr('logement.page_assemblage_impossible'), retour: tr('logement.page_retour'), dir_droite: tr('logement.page_dir_droite'), dir_gauche: tr('logement.page_dir_gauche'), dir_haut: tr('logement.page_dir_haut'), dir_bas: tr('logement.page_dir_bas'), dir_avant: tr('logement.page_dir_avant'), dir_arriere: tr('logement.page_dir_arriere') }).replace(/</g, '\\u003c')};var LARGEUR=${Math.round(o.largeur ?? 4096)},ACCENT='${accent}',NATIF=${!!o.natif},LIDAR=${!!o.natif?.lidar};${SCRIPT_SPHERE}${SCRIPT_PAGE}</script></body></html>`;
}
