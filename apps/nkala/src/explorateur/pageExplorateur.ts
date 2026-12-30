/**
 * Page de l'explorateur en réalité augmentée (WebView sur téléphone, iframe sur le web) : la caméra en direct, et par-dessus les
 * repères des commerces et des annonces, chacun dans sa direction.
 * Deux sources : le module natif NkalaCapture (NATIF : ARKit ou ARCore pour le mouvement, boussole du téléphone pour le nord), ou la
 * caméra et les capteurs de la page. Sans capteur (ordinateur), on tourne la vue en glissant. L'image n'est ni gardée ni envoyée.
 *
 * L'app appelle natifPose, natifImage, natifNord et nkalaRA.maj(config). Messages vers l'app : { t: 'natif', action } ·
 * { t: 'pret' } · { t: 'choix', id } · { t: 'vide' } · { t: 'erreur', message } ·
 * { t: 'depl', e, n, cap } (espace marchand : mètres parcourus depuis l'ouverture, et direction du regard)
 */
import { SCRIPT_SPHERE } from '../logement/sphere360';

export interface RepereRA {
  id: string; titre: string; sous: string; metres: string; azimut: number; etage: number; couleur: string;
  icone: { d: string; p: string; encre: string };
  /** Part du rayon choisi (0 : ici, 1 : au bord), pour le radar. */ part: number;
  /** Espace marchand : mètres vers l'est et le nord depuis la personne ; la direction suit alors chaque pas. */ e?: number; n?: number;
}
export interface ConfigRA { reperes: RepereRA[]; choisi?: string | null; /** Hauteur couverte en bas par une fiche (px). */ couvertBas?: number;
  /** Espace marchand : la personne est guidée par l'app, la page ne donne pas de direction elle-même. */ guide?: boolean;
  /** Chemin à dessiner au sol : mètres vers l'est et le nord depuis la personne. */ chemin?: [number, number][];
  /** Total des déplacements annoncés par la page quand l'app a calculé ces mètres : la page ajoute les pas faits depuis. */ base?: { e: number; n: number } }

/** Calculs sans écran, essayés par les tests : nord et projection. */
export const SCRIPT_RA = String.raw`
/** Direction de la caméra dans le repère des capteurs (degrés) ; null si elle vise trop haut ou trop bas pour en donner une. */
function lacetCamera(p){return Math.abs(p[8])>.85?null:Math.atan2(p[6],p[7])/RAD;}
function tour(a){return ((a%360)+540)%360-180;}
/** Nord : écart entre la boussole et le repère des capteurs. Moyenne rapide au départ, puis lente : la boussole tremble, le suivi non. */
function Nord(){this.n=0;this.ecart=null;}
Nord.prototype.mesurer=function(azimut,p,sur){var l=lacetCamera(p);if(l===null||!isFinite(azimut))return;var e=tour(azimut-l);
  if(this.ecart===null){this.ecart=e;this.n=1;return;}var d=tour(e-this.ecart);
  // Boussole recalée, ou capteurs repartis de zéro : on suit après une seconde d'accord, pas sur une mesure isolée
  if(Math.abs(d)>35){this.loin=(this.loin||0)+1;if(this.loin>10){this.ecart=e;this.n=1;this.loin=0;}return;}this.loin=0;
  this.n++;this.ecart=tour(this.ecart+d*Math.max(sur?.03:.012,1/this.n));};
/** Place d'une direction (azimut, hauteur) à l'écran : W x H, f = focale en pixels d'écran. */
function placerRA(p,ecart,azimut,hauteur,W,H,f){var d=direction(azimut-ecart,hauteur),z=d[0]*p[6]+d[1]*p[7]+d[2]*p[8],x=d[0]*p[0]+d[1]*p[1]+d[2]*p[2],y=d[0]*p[3]+d[1]*p[4]+d[2]*p[5];
  return z<.12?null:{x:W/2+x/z*f,y:H/2-y/z*f};}
/** Point du sol à e mètres vers l'est et n vers le nord, téléphone tenu à 1,45 m. */
function placerSol(p,ecart,e,n,W,H,f){return placerRA(p,ecart,Math.atan2(e,n)/RAD,-Math.atan2(1.45,Math.max(.05,Math.sqrt(e*e+n*n)))/RAD,W,H,f);}
/** Déplacement du repère des capteurs vers l'est et le nord. */
function versNord(x,y,ecart){var k=ecart*RAD;return {e:x*Math.cos(k)+y*Math.sin(k),n:y*Math.cos(k)-x*Math.sin(k)};}
/** Flèches posées tous les 1,2 m sur le chemin, de 1 à 22 m : pointe et deux ailes, en mètres. */
function flechesSol(ch,dx,dy){var out=[],reste=1,fait=0;for(var i=1;i<ch.length&&fait<22;i++){var ax=ch[i-1][0]-dx,ay=ch[i-1][1]-dy,bx=ch[i][0]-dx,by=ch[i][1]-dy,l=Math.sqrt((bx-ax)*(bx-ax)+(by-ay)*(by-ay));if(l<.01)continue;var ux=(bx-ax)/l,uy=(by-ay)/l;
  while(reste<=l&&fait<22){var x=ax+ux*reste,y=ay+uy*reste;out.push([[x+ux*.3,y+uy*.3],[x-ux*.15-uy*.38,y-uy*.15+ux*.38],[x-ux*.02,y-uy*.02],[x-ux*.15+uy*.38,y-uy*.15-ux*.38]]);reste+=1.2;fait+=1.2;}reste-=l;}return out;}
`;

const STYLE = String.raw`
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
html,body{margin:0;height:100%;overflow:hidden;background:#170D08;color:#FDFAF7;font-family:system-ui,-apple-system,Roboto,sans-serif;touch-action:none}
#v,#img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
#sol{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#r{position:absolute;inset:0;overflow:hidden}
.rep{position:absolute;left:0;top:0;width:178px;min-height:50px;margin:0;padding:6px 10px 6px 6px;display:flex;gap:8px;align-items:center;text-align:left;border:2px solid rgba(253,250,247,.9);border-radius:16px;background:rgba(23,13,8,.86);color:#FDFAF7;font:inherit;will-change:transform;box-shadow:0 3px 10px rgba(23,13,8,.4)}
.rep.choisi{border-color:var(--accent);border-width:3px;z-index:9}
.rep i{flex:none;width:36px;height:36px;border-radius:12px;display:flex;align-items:center;justify-content:center}
.rep span{min-width:0;flex:1}.rep b,.rep small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rep b{font-size:14px;line-height:1.25}.rep small{font-size:12px;line-height:1.3;color:#F3DFCF}
#radar{position:absolute;left:14px;bottom:18px;width:92px;height:92px;pointer-events:none}
#aide{position:absolute;left:0;right:0;bottom:122px;display:flex;justify-content:center;pointer-events:none;padding:0 16px}
#aide span{background:rgba(23,13,8,.86);border-radius:16px;padding:10px 16px;font-size:15px;line-height:1.35;text-align:center;max-width:400px}#aide span:empty{display:none}
.voile{position:absolute;inset:0;background:#170D08;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:26px;text-align:center;font-size:17px;line-height:1.45}
.voile p{margin:0;max-width:420px}.cache{display:none!important}
.voile button{font:inherit;font-weight:600;min-height:48px;border:0;border-radius:24px;padding:0 22px;background:var(--accent);color:var(--sur)}
`;

const SCRIPT_PAGE = String.raw`
function $(i){return document.getElementById(i);}
function envoyer(m){if(window.ReactNativeWebView){window.ReactNativeWebView.postMessage(JSON.stringify(m));}else{m.source='nkala-ra';window.parent.postMessage(JSON.stringify(m),'*');}}
function esc(t){return String(t==null?'':t).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
var cfg={reperes:[]},pose=null,nord=new Nord(),F=0.5/Math.tan(33*RAD),img=null,video=null,flux=null,pret=false,elements={},main=null,debut=Date.now(),nordVu=0;

/* ---------- module natif ---------- */
var tot={e:0,n:0},avantO=null,dit={e:0,n:0,cap:null,le:0};
window.natifPose=function(e){pose=e.p;
  if(e.o&&e.q&&nord.ecart!==null){if(avantO){var x=e.o[0]-avantO[0],y=e.o[1]-avantO[1];if(x*x+y*y<1){var v=versNord(x,y,nord.ecart);tot.e+=v.e;tot.n+=v.n;}}avantO=e.o;}else avantO=null;};
/** Espace marchand : l'app apprend le déplacement et la direction du regard. */
function direDeplacement(regard){var t=Date.now();if(!cfg.guide||t-dit.le<200)return;var dx=tot.e-dit.e,dy=tot.n-dit.n;
  if(dx*dx+dy*dy<.09&&dit.cap!==null&&Math.abs(tour(regard-dit.cap))<6)return;dit={e:tot.e,n:tot.n,cap:regard,le:t};envoyer({t:'depl',e:tot.e,n:tot.n,cap:(regard+360)%360});}
window.natifNord=function(e){if(!pose)return;nordVu=Date.now();nord.mesurer(e.a,pose,e.q>1);};
window.natifImage=function(e){var i=new Image();i.onload=function(){var c=$('img');if(c.width!==i.width||c.height!==i.height){c.width=i.width;c.height=i.height;}c.getContext('2d').drawImage(i,0,0);img=c;if(e.f)F=e.f;envoyer({t:'natif',action:'image'});ouvrirVue();};
  i.onerror=function(){envoyer({t:'natif',action:'image'});};i.src='data:image/jpeg;base64,'+e.j;};

/* ---------- caméra et capteurs de la page ---------- */
function angleEcran(){var a=window.screen&&screen.orientation&&typeof screen.orientation.angle==='number'?screen.orientation.angle:window.orientation;return a||0;}
var absolu=false;
function surOrientation(e){if(e.alpha===null||e.beta===null||e.gamma===null||main)return;
  var vrai=e.type==='deviceorientationabsolute'||e.absolute===true;if(absolu&&!vrai)return;
  var p=poseCapteur(e.alpha,e.beta,e.gamma,angleEcran());
  if(vrai){absolu=true;pose=p;nord.ecart=0;nordVu=Date.now();return;}
  pose=p;if(typeof e.webkitCompassHeading==='number'&&e.webkitCompassHeading>=0){nordVu=Date.now();nord.mesurer(e.webkitCompassHeading,p,e.webkitCompassAccuracy>=0&&e.webkitCompassAccuracy<20);}}
function ouvrirCamera(){if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia)return Promise.reject(new Error('absente'));
  return navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}}).then(function(f){flux=f;video.srcObject=f;return video.play();});}
function demarrer(){$('debut').className='voile cache';$('attente').className='voile';
  var ok=window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function'?DeviceOrientationEvent.requestPermission().catch(function(){}):Promise.resolve();
  ok.then(function(){window.addEventListener('deviceorientationabsolute',surOrientation);window.addEventListener('deviceorientation',surOrientation);return ouvrirCamera();})
    .catch(function(e){if(e&&e.name==='NotAllowedError'){envoyer({t:'erreur',message:T.refus});}})
    .then(function(){setTimeout(function(){if(!pose)aLaMain(0,0);ouvrirVue();},900);});}
/** Aucun capteur : la personne tourne la vue au doigt ou à la souris. */
function aLaMain(l,h){main={l:l,h:h};nord.ecart=0;var f=direction(l,h),r=[Math.cos(l*RAD),-Math.sin(l*RAD),0];pose=[r[0],r[1],0,r[1]*f[2],-r[0]*f[2],r[0]*f[1]-r[1]*f[0],f[0],f[1],f[2]];}
var glisse=null;
document.addEventListener('pointerdown',function(e){glisse={x:e.clientX,y:e.clientY,l:main&&main.l,h:main&&main.h,bouge:false};});
document.addEventListener('pointermove',function(e){if(!glisse)return;var x=e.clientX-glisse.x,y=e.clientY-glisse.y;if(Math.abs(x)+Math.abs(y)>8)glisse.bouge=true;if(main&&glisse.bouge)aLaMain(glisse.l-x*.15,Math.max(-60,Math.min(60,glisse.h+y*.15)));});
document.addEventListener('pointerup',function(e){var g=glisse;glisse=null;if(!g||g.bouge)return;var b=e.target.closest&&e.target.closest('.rep');envoyer(b?{t:'choix',id:b.getAttribute('data-id')}:{t:'vide'});});
// Lecteur d'écran et clavier : pas de geste du doigt
document.addEventListener('click',function(e){if(e.detail!==0)return;var b=e.target.closest&&e.target.closest('.rep');if(b)envoyer({t:'choix',id:b.getAttribute('data-id')});});

/* ---------- affichage ---------- */
function ouvrirVue(){if(pret)return;pret=true;$('attente').className='voile cache';envoyer({t:'pret'});requestAnimationFrame(dessiner);}
function maj(c){cfg=c;var vus={},r=$('r');(c.reperes||[]).forEach(function(x){vus[x.id]=1;var e=elements[x.id];if(!e){e=elements[x.id]=document.createElement('button');e.className='rep';e.setAttribute('data-id',x.id);r.appendChild(e);}
    var h='<i style="background:'+esc(x.couleur)+'"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="'+esc(x.icone.encre)+'" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+esc(x.icone.d)+'"/><path d="'+esc(x.icone.p)+'" fill="'+esc(x.icone.encre)+'" stroke="none"/></svg></i><span><b>'+esc(x.titre)+'</b><small><strong>'+esc(x.metres)+'</strong>'+(x.sous?' · '+esc(x.sous):'')+'</small></span>';
    if(e.h!==h){e.innerHTML=h;e.h=h;e.setAttribute('aria-label',x.titre+', '+x.metres+', '+x.sous);}e.className='rep'+(c.choisi===x.id?' choisi':'');});
  Object.keys(elements).forEach(function(k){if(!vus[k]){elements[k].remove();delete elements[k];}});
  $('radar').style.display=c.couvertBas?'none':'';$('aide').style.bottom=(c.couvertBas?c.couvertBas+14:122)+'px';}
window.nkalaRA={maj:maj};
window.addEventListener('message',function(ev){try{var m=typeof ev.data==='string'?JSON.parse(ev.data):ev.data;if(m&&m.source==='nkala-app'&&m.t==='maj')maj(m.cfg);}catch(e){}});
function decalage(){var b=cfg.base;return b?{e:tot.e-b.e,n:tot.n-b.n}:{e:0,n:0};}
function dessinerSol(W,H,f){var c=$('sol'),d=Math.min(2,devicePixelRatio||1),ch=cfg.chemin;if(!ch||ch.length<2){if(c.width!==1){c.width=c.height=1;}return;}
  if(c.width!==Math.round(W*d)||c.height!==Math.round(H*d)){c.width=Math.round(W*d);c.height=Math.round(H*d);}var x=c.getContext('2d'),v=decalage();x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
  var l=flechesSol(ch,v.e,v.n);for(var i=l.length-1;i>=0;i--){var q=l[i].map(function(p){return placerSol(pose,nord.ecart,p[0],p[1],W,H,f);});if(q.some(function(p){return !p;}))continue;
    x.beginPath();q.forEach(function(p,k){if(k)x.lineTo(p.x,p.y);else x.moveTo(p.x,p.y);});x.closePath();x.globalAlpha=Math.max(.35,1-i*.035);x.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--accent');x.fill();x.lineWidth=2;x.strokeStyle='#170D08';x.lineJoin='round';x.stroke();}x.globalAlpha=1;}
function dire(m){var s=$('aide').firstChild;if(s.textContent!==m)s.textContent=m;}
function radar(regard,champ){var c=$('radar'),d=Math.min(2,devicePixelRatio||1),n=92*d;if(c.width!==n){c.width=c.height=n;}var x=c.getContext('2d');x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,92,92);
  x.beginPath();x.arc(46,46,44,0,7);x.fillStyle='rgba(23,13,8,.8)';x.fill();x.lineWidth=2;x.strokeStyle='rgba(253,250,247,.75)';x.stroke();
  x.beginPath();x.moveTo(46,46);x.arc(46,46,43,(-90-champ/2)*RAD,(-90+champ/2)*RAD);x.closePath();x.fillStyle='rgba(245,158,11,.35)';x.fill();
  (cfg.reperes||[]).forEach(function(r){var a=(r.azimut-regard-90)*RAD,k=5+36*Math.min(1,r.part);x.beginPath();x.arc(46+Math.cos(a)*k,46+Math.sin(a)*k,cfg.choisi===r.id?5:3.5,0,7);x.fillStyle=r.couleur;x.fill();x.lineWidth=1;x.strokeStyle='#FDFAF7';x.stroke();});
  var a=(-regard-90)*RAD;x.fillStyle='#FDFAF7';x.font='700 11px system-ui';x.textAlign='center';x.textBaseline='middle';x.fillText('N',46+Math.cos(a)*36,46+Math.sin(a)*36);}
function dessiner(){requestAnimationFrame(dessiner);if(!pose)return;
  var W=innerWidth,H=innerHeight,s=NATIF?img:video,w=s&&(s.videoWidth||s.width)||W,h=s&&(s.videoHeight||s.height)||H,f=F*Math.max(w,h)*Math.max(W/w,H/h),liste=cfg.reperes||[],l=lacetCamera(pose);
  var dv=decalage();liste.forEach(function(x){if(typeof x.e==='number')x.azimut=(Math.atan2(x.e-dv.e,x.n-dv.n)/RAD+360)%360;});
  if(nord.ecart===null){liste.forEach(function(x){elements[x.id].style.visibility='hidden';});
    dire(Date.now()-debut>9000?T.m1:T.m2);return;}
  dessinerSol(W,H,f);
  var vus=0,cible=null;
  liste.forEach(function(x){var e=elements[x.id],q=placerRA(pose,nord.ecart,x.azimut,-3+x.etage*6.5,W,H,f);if(cfg.choisi===x.id)cible={x:x,q:q};
    if(!q||q.x<-90||q.x>W+90||q.y<-40||q.y>H+40){e.style.visibility='hidden';return;}vus++;e.style.visibility='visible';e.style.transform='translate('+(q.x-89).toFixed(1)+'px,'+(q.y-25).toFixed(1)+'px)';});
  var regard=l===null?null:tour(l+nord.ecart);if(regard!==null)direDeplacement(regard);if(regard!==null&&!cfg.couvertBas)radar(regard,2*Math.atan(W/2/f)/RAD);
  var but=cible&&(!cible.q||cible.q.x<0||cible.q.x>W)?cible.x:null;
  if(!but&&!vus&&!cible&&liste.length&&regard!==null)but=liste.slice().sort(function(a,b){return Math.abs(tour(a.azimut-regard))-Math.abs(tour(b.azimut-regard));})[0];
  if(cfg.guide&&l!==null)dire(main&&Date.now()-debut<9000?T.m3:'');
  else if(but&&regard!==null)dire((tour(but.azimut-regard)>0?T.m4:T.m5)+' : '+but.titre+', '+but.metres);
  else if(l===null)dire(T.m6);
  else if(main&&!vus&&!liste.length)dire('');
  else if(main&&Date.now()-debut<9000)dire(T.m3);
  else dire('');}
window.addEventListener('load',function(){video=$('v');
  if(NATIF){$('debut').className='voile cache';$('attente').className='voile';envoyer({t:'natif',action:'demarrer'});
    var n=0;(function voir(){if(pret)return;if(n===10)$('attente').querySelector('p').textContent=T.bougez;if(n++>60)envoyer({t:'erreur',message:T.camera});else setTimeout(voir,400);})();return;}
  $('ouvrir').onclick=demarrer;
  document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&flux&&(video.paused||flux.getVideoTracks()[0].readyState==='ended'))ouvrirCamera().catch(function(){});});
  // iPhone : l'accès aux capteurs demande un toucher dans la page
  if(!(window.DeviceOrientationEvent&&typeof DeviceOrientationEvent.requestPermission==='function'))demarrer();});
`;

const couleur = (c: string, defaut: string) => (/^#[0-9a-f]{3,8}$/i.test(c) ? c : defaut);
// Textes de la page : langue de l'application au moment de l'ouverture (NKALA_LANGUES).
const html = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (x: string) => html(x).replace(/"/g, '&quot;');

/** `tr` et `langue` viennent de l'app (module langues) ; la page ne l'importe pas, pour rester compilable par les tests du serveur. */
export function htmlExplorateur(o: { accent: string; surAccent: string; natif: boolean; tr?: (cle: string) => string; langue?: string }): string {
  const tr = o.tr ?? ((cle: string) => cle);
  return `<!doctype html><html lang="${attr(o.langue || 'fr')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>:root{--accent:${couleur(o.accent, '#F59E0B')};--sur:${couleur(o.surAccent, '#170D08')}}${STYLE}</style></head><body>
${o.natif ? '<canvas id="img"></canvas>' : '<video id="v" playsinline muted autoplay></video>'}<canvas id="sol" aria-hidden="true"></canvas><div id="r"></div><canvas id="radar" role="img" aria-label="${attr(tr('explorateur.page_radar'))}"></canvas><div id="aide" role="status"><span></span></div>
<div class="voile cache" id="attente"><p>${html(tr('explorateur.page_ouverture'))}</p></div>
<div class="voile" id="debut"><p>${html(tr('explorateur.page_besoin'))}</p><button id="ouvrir">${html(tr('explorateur.page_ouvrir'))}</button></div>
<script>var NATIF=${o.natif};var T=${JSON.stringify({ refus: tr('explorateur.page_refus'), bougez: tr('explorateur.page_bougez'), camera: tr('explorateur.page_camera'), m1: tr('explorateur.page_m1'), m2: tr('explorateur.page_m2'), m3: tr('explorateur.page_m3'), m4: tr('explorateur.page_m4'), m5: tr('explorateur.page_m5'), m6: tr('explorateur.page_m6') }).replace(/</g, '\\u003c')};${SCRIPT_SPHERE}${SCRIPT_RA}${SCRIPT_PAGE}</script></body></html>`;
}
