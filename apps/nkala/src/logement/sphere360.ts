/**
 * Calculs de la capture 360° sur toute la sphère (murs, plafond, sol) : pose de l'appareil d'après les capteurs, cibles à viser,
 * alignement fin des photos entre elles (repères communs + correction de la focale) et égalisation de la lumière.
 * Chaîne JavaScript : exécutée dans la page de capture (WebView ou iframe) et dans les tests (Hermes ne garde pas le source des fonctions).
 *
 * Repère du monde : z vers le haut. Une pose = 9 nombres : axes droite (0-2), haut (3-5) et avant (6-8) de l'image, dans le monde.
 * F = focale divisée par le grand côté de l'image : la même pour toutes les photos.
 */
export const SCRIPT_SPHERE = String.raw`
var RAD=Math.PI/180;
function tournerVec(q,x,y,z){return [q[0]*x+q[1]*y+q[2]*z,q[3]*x+q[4]*y+q[5]*z,q[6]*x+q[7]*y+q[8]*z];}
function tournerPose(q,p){var a=tournerVec(q,p[0],p[1],p[2]),b=tournerVec(q,p[3],p[4],p[5]),c=tournerVec(q,p[6],p[7],p[8]);return [a[0],a[1],a[2],b[0],b[1],b[2],c[0],c[1],c[2]];}
function mulMat(a,b){var o=[];for(var i=0;i<3;i++)for(var j=0;j<3;j++)o.push(a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]);return o;}
/** Matrice de rotation d'un vecteur (axe x angle, radians). */
function rotation(x,y,z){var t=Math.sqrt(x*x+y*y+z*z);if(t<1e-12)return [1,0,0,0,1,0,0,0,1];x/=t;y/=t;z/=t;var c=Math.cos(t),s=Math.sin(t),k=1-c;
  return [c+x*x*k,x*y*k-z*s,x*z*k+y*s,y*x*k+z*s,c+y*y*k,y*z*k-x*s,z*x*k-y*s,z*y*k+x*s,c+z*z*k];}
/** Rotation qui mène de la pose b à la pose a. */
function entrePoses(a,b){var o=[];for(var i=0;i<3;i++)for(var j=0;j<3;j++)o.push(a[i]*b[j]+a[3+i]*b[3+j]+a[6+i]*b[6+j]);return o;}
/** Angles du navigateur (deviceorientation, degrés) et rotation de l'écran vers une pose. */
function poseCapteur(alpha,beta,gamma,ecran){
  var a=alpha*RAD,b=beta*RAD,g=gamma*RAD,cA=Math.cos(a),sA=Math.sin(a),cB=Math.cos(b),sB=Math.sin(b),cG=Math.cos(g),sG=Math.sin(g),e=(ecran||0)*RAD,cE=Math.cos(e),sE=Math.sin(e);
  var X=[cA*cG-sA*sB*sG,cG*sA+cA*sB*sG,-cB*sG],Y=[-cB*sA,cA*cB,sB],Z=[cA*sG+cG*sA*sB,sA*sG-cA*cG*sB,cB*cG];
  return [X[0]*cE-Y[0]*sE,X[1]*cE-Y[1]*sE,X[2]*cE-Y[2]*sE,X[0]*sE+Y[0]*cE,X[1]*sE+Y[1]*cE,X[2]*sE+Y[2]*cE,-Z[0],-Z[1],-Z[2]];}
/** Direction : lacet (degrés, vers la droite) et hauteur (degrés, vers le haut). */
function direction(lacet,hauteur){var l=lacet*RAD,t=hauteur*RAD;return [Math.cos(t)*Math.sin(l),Math.cos(t)*Math.cos(l),Math.sin(t)];}
function angleEntre(a,b){return Math.acos(Math.max(-1,Math.min(1,a[0]*b[0]+a[1]*b[1]+a[2]*b[2])))/RAD;}

/** Photos à prendre pour couvrir toute la sphère : une rangée à hauteur des yeux, des rangées vers le plafond et vers le sol, puis le zénith et le sol sous les pieds. */
function ciblesSphere(h,v){
  var demi=Math.min(h,v)/2,haut=Math.max(30,90-demi+4-v*0.45),n=Math.max(1,Math.ceil(haut/(v*0.8))),out=[];
  function rangee(p,zone){var bord=Math.max(0,Math.abs(p)-v*0.25),k=Math.max(3,Math.ceil(360*Math.cos(bord*RAD)/(h*0.72)));
    for(var i=0;i<k;i++)out.push({lacet:i*360/k,hauteur:p,zone:zone,dir:direction(i*360/k,p)});}
  rangee(0,'murs');
  for(var i=1;i<=n;i++)rangee(haut*i/n,'plafond');
  out.push({lacet:0,hauteur:90,zone:'plafond',dir:[0,0,1]});
  for(var j=1;j<=n;j++)rangee(-haut*j/n,'sol');
  out.push({lacet:0,hauteur:-90,zone:'sol',dir:[0,0,-1]});
  return out;}

/** Direction (non normée) vue au pixel (x, y) d'une image w x h. */
function rayon(p,x,y,w,h,F){var f=F*Math.max(w,h),cx=(x-w/2)/f,cy=(h/2-y)/f;return [cx*p[0]+cy*p[3]+p[6],cx*p[1]+cy*p[4]+p[7],cx*p[2]+cy*p[5]+p[8]];}
function rayonNorme(p,x,y,w,h,F){var d=rayon(p,x,y,w,h,F),n=Math.sqrt(d[0]*d[0]+d[1]*d[1]+d[2]*d[2]);return [d[0]/n,d[1]/n,d[2]/n];}
function projeter(p,d,w,h,F){var z=d[0]*p[6]+d[1]*p[7]+d[2]*p[8];if(z<=0.05)return null;var f=F*Math.max(w,h);
  return [w/2+f*(d[0]*p[0]+d[1]*p[1]+d[2]*p[2])/z,h/2-f*(d[0]*p[3]+d[1]*p[4]+d[2]*p[5])/z];}

/** Alpha presque nul = bord étiré, hors de la vraie photo : ignoré. Image réduite (RGBA) : niveaux de gris et points à fort contraste dans deux directions (coins), un au plus par case. */
function analyser(rgba,w,h){
  var g=new Float32Array(w*h),i,x,y;for(i=0;i<g.length;i++)g[i]=rgba[i*4]*0.299+rgba[i*4+1]*0.587+rgba[i*4+2]*0.114;
  var pts=[],C=18,B=11;
  for(var cy=B;cy+C<=h-B;cy+=C)for(var cx=B;cx+C<=w-B;cx+=C){var best=0,bx=0,by=0;
    for(y=cy;y<cy+C;y+=2)for(x=cx;x<cx+C;x+=2){var a=0,b=0,c=0;
      for(var v=-3;v<=3;v+=1)for(var u=-3;u<=3;u+=1){var q=(y+v)*w+x+u,gx=g[q+1]-g[q-1],gy=g[q+w]-g[q-w];a+=gx*gx;b+=gy*gy;c+=gx*gy;}
      var l=(a+b)/2-Math.sqrt((a-b)*(a-b)/4+c*c);if(l>best){best=l;bx=x;by=y;}}
    if(best>49*8&&rgba[(by*w+bx)*4+3]>7)pts.push([bx,by,best]);}
  return {w:w,h:h,g:g,rgba:rgba,pts:pts};}

/** Repères communs à deux photos : chaque coin de a est cherché dans b autour de la place prévue par les poses. */
function apparier(a,b,F,R,o){
  var MAXI=o&&o.coins||40,TOL=o&&o.tol||5;
  var T=8,N=2*T+1,L=R+T,M=2*L+1,buf=new Float32Array(M*M),out=[],A=a.im,B=b.im,mod=new Float32Array(N*N);
  // 40 coins au plus par couple, répartis sur toute la zone commune (téléphones modestes)
  var cand=[];A.pts.forEach(function(p){var c=projeter(b.pose,rayon(a.pose,p[0],p[1],A.w,A.h,F),B.w,B.h,F);if(c&&c[0]>=4&&c[1]>=4&&c[0]<=B.w-5&&c[1]<=B.h-5)cand.push([p[0],p[1],c]);});
  var saut=Math.max(1,cand.length/MAXI);
  for(var k=0;(k*saut|0)<cand.length;k++){
    var x=cand[k*saut|0][0],y=cand[k*saut|0][1],c=cand[k*saut|0][2];
    var cx=projeter(b.pose,rayon(a.pose,x+4,y,A.w,A.h,F),B.w,B.h,F),cy=projeter(b.pose,rayon(a.pose,x,y+4,A.w,A.h,F),B.w,B.h,F);if(!cx||!cy)continue;
    var ux=(cx[0]-c[0])/4,uy=(cx[1]-c[1])/4,vx=(cy[0]-c[0])/4,vy=(cy[1]-c[1])/4,i,j;
    for(j=-L;j<=L;j++)for(i=-L;i<=L;i++){var px=c[0]+i*ux+j*vx,py=c[1]+i*uy+j*vy,o=(j+L)*M+i+L;
      if(px<0||py<0||px>=B.w-1||py>=B.h-1){buf[o]=NaN;continue;}
      var ix=px|0,iy=py|0,fx=px-ix,fy=py-iy,q=iy*B.w+ix;buf[o]=(B.g[q]*(1-fx)+B.g[q+1]*fx)*(1-fy)+(B.g[q+B.w]*(1-fx)+B.g[q+B.w+1]*fx)*fy;}
    var m=0;for(j=-T;j<=T;j++)for(i=-T;i<=T;i++){var t=A.g[(y+j)*A.w+x+i];mod[(j+T)*N+i+T]=t;m+=t;}
    m/=N*N;var mm=0;for(i=0;i<mod.length;i++){mod[i]-=m;mm+=mod[i]*mod[i];}
    var note=function(dx,dy,pas){var s=0,ss=0,st=0,n=0,tt=0,sm=0;
      for(var j=0;j<N;j+=pas)for(var i=0;i<N;i+=pas){var z=buf[(dy+R+j)*M+dx+R+i];if(z!==z)return -1;var t=mod[j*N+i];s+=z;ss+=z*z;st+=z*t;tt+=t*t;sm+=t;n++;}
      var va=ss-s*s/n,vt=tt-sm*sm/n;return va<n*4||vt<=0?-1:(st-s*sm/n)/Math.sqrt(va*vt);};
    var best=-1,bx=0,by=0,dx,dy,s;
    var notes=[];for(dy=-R;dy<=R;dy+=2)for(dx=-R;dx<=R;dx+=2){s=note(dx,dy,2);if(s>0.6)notes.push([s,dx,dy]);if(s>best){best=s;bx=dx;by=dy;}}
    if(best<0.6)continue;
    // Motif répété (carrelage, claustras) : deux places se valent, le repère n'est pas sûr
    if(notes.some(function(q){return q[0]>best-0.07&&(Math.abs(q[1]-bx)>4||Math.abs(q[2]-by)>4);}))continue;
    var x0=bx,y0=by;best=-1;for(dy=Math.max(-R,y0-2);dy<=Math.min(R,y0+2);dy++)for(dx=Math.max(-R,x0-2);dx<=Math.min(R,x0+2);dx++){s=note(dx,dy,1);if(s>best){best=s;bx=dx;by=dy;}}
    if(best<0.85||Math.abs(bx)>=R||Math.abs(by)>=R)continue;
    var g1=note(bx-1,by,1),d1=note(bx+1,by,1),h1=note(bx,by-1,1),b1=note(bx,by+1,1);if(g1<0||d1<0||h1<0||b1<0)continue;
    var sx=bx+0.5*(g1-d1)/Math.min(-1e-6,g1+d1-2*best),sy=by+0.5*(h1-b1)/Math.min(-1e-6,h1+b1-2*best);
    out.push([x,y,c[0]+sx*ux+sy*vx,c[1]+sx*uy+sy*vy,sx,sy]);}
  // Les vrais repères d'un même couple se décalent presque tous pareil : on garde le groupe le plus nombreux
  var groupe=[];out.forEach(function(p){var g=out.filter(function(q){return Math.abs(q[4]-p[4])<TOL&&Math.abs(q[5]-p[5])<TOL;});if(g.length>groupe.length)groupe=g;});
  if(groupe.length<5||groupe.length<out.length*0.5)return [];
  // Décalages variables (relief de la pièce) : chaque repère doit s'accorder avec ses voisins
  if(TOL>5)groupe=groupe.filter(function(p){var v=0,d=0;groupe.forEach(function(q){if(q===p||Math.abs(q[0]-p[0])>55||Math.abs(q[1]-p[1])>55)return;v++;if(Math.abs(q[4]-p[4])<3&&Math.abs(q[5]-p[5])<3)d++;});return v>0&&d>=v*0.5;});
  return groupe;}

/** Système linéaire symétrique (Cholesky) ; A est modifiée. */
function resoudre(A,b,n){
  for(var j=0;j<n;j++){var d=A[j*n+j];for(var k=0;k<j;k++)d-=A[j*n+k]*A[j*n+k];d=Math.sqrt(Math.max(d,1e-12));A[j*n+j]=d;
    for(var i=j+1;i<n;i++){var s=A[i*n+j];for(k=0;k<j;k++)s-=A[i*n+k]*A[j*n+k];A[i*n+j]=s/d;}}
  var x=new Float64Array(n);for(i=0;i<n;i++){s=b[i];for(k=0;k<i;k++)s-=A[i*n+k]*x[k];x[i]=s/A[i*n+i];}
  for(i=n-1;i>=0;i--){s=x[i];for(k=i+1;k<n;k++)s-=A[k*n+i]*x[k];x[i]=s/A[i*n+i];}
  return x;}

/**
 * Ajuste toutes les poses et la focale : les repères communs doivent tomber dans la même direction ; chaque pose reste proche de
 * celle des capteurs (utile pour un mur ou un plafond uni, sans repère). vues : {pose, capteur, im} ; liens : {a, b, pts}.
 */
function ajuster(vues,liens,F,F0,tours,o){
  var sP=o&&o.pose||1.5,sF=o&&o.focale||0.06;
  var N=vues.length,n=3*N+1,wm=1/Math.pow(0.12*RAD,2),wg=1/Math.pow(sP*RAD,2),c2=Math.pow(0.4*RAD,2);
  for(var t=0;t<tours;t++){
    var A=new Float64Array(n*n),b=new Float64Array(n),add=function(i,j,v){if(i>=j)A[i*n+j]+=v;else A[j*n+i]+=v;};
    for(var l=0;l<liens.length;l++){var a=vues[liens[l].a],d=vues[liens[l].b],pts=liens[l].pts,ia=liens[l].a*3,ib=liens[l].b*3;
      for(var k=0;k<pts.length;k++){var p=pts[k],E=1e-3;
        var u=rayonNorme(a.pose,p[0],p[1],a.im.w,a.im.h,F),v=rayonNorme(d.pose,p[2],p[3],d.im.w,d.im.h,F);
        var u2=rayonNorme(a.pose,p[0],p[1],a.im.w,a.im.h,F*(1+E)),v2=rayonNorme(d.pose,p[2],p[3],d.im.w,d.im.h,F*(1+E));
        var e=[u[0]-v[0],u[1]-v[1],u[2]-v[2]],w=wm/(1+(e[0]*e[0]+e[1]*e[1]+e[2]*e[2])/c2);
        // Dérivées : rotation de a (w x u), rotation de b (-(w x v)), logarithme de la focale
        var J=[[0,u[2],-u[1],0,-v[2],v[1]],[-u[2],0,u[0],v[2],0,-v[0]],[u[1],-u[0],0,-v[1],v[0],0]],idx=[ia,ia+1,ia+2,ib,ib+1,ib+2,n-1];
        for(var r=0;r<3;r++){var j=J[r];j.push(((u2[r]-v2[r])-e[r])/E);
          for(var x=0;x<7;x++){if(!j[x])continue;b[idx[x]]-=w*j[x]*e[r];for(var y=0;y<=x;y++)if(j[y])add(idx[x],idx[y],w*j[x]*j[y]);}}}}
    for(var i=0;i<N;i++){var P=vues[i].pose,G=vues[i].capteur,poids=i===0?wg*1e4:wg,o=[0,0,0];
      for(k=0;k<9;k+=3){o[0]+=(G[k+1]*P[k+2]-G[k+2]*P[k+1])/2;o[1]+=(G[k+2]*P[k]-G[k]*P[k+2])/2;o[2]+=(G[k]*P[k+1]-G[k+1]*P[k])/2;}
      for(k=0;k<3;k++){A[(i*3+k)*n+i*3+k]+=poids;b[i*3+k]-=poids*o[k];}}
    A[n*n-1]+=1/(sF*sF);b[n-1]-=Math.log(F/F0)/(sF*sF);
    var s=resoudre(A,b,n),max=0;
    for(i=0;i<N;i++){vues[i].pose=tournerPose(rotation(s[i*3],s[i*3+1],s[i*3+2]),vues[i].pose);max=Math.max(max,Math.abs(s[i*3]),Math.abs(s[i*3+1]),Math.abs(s[i*3+2]));}
    F*=Math.exp(Math.max(-0.1,Math.min(0.1,s[n-1])));
    if(max<1e-6)break;}
  return F;}

/** Couples de photos qui se recouvrent. */
function voisines(vues,i,F){var out=[],im=vues[i].im,lim=2*Math.atan(0.5/F)/RAD*0.85;
  for(var j=0;j<vues.length;j++)if(j!==i&&angleEntre(vues[i].pose.slice(6),vues[j].pose.slice(6))<lim)out.push(j);return out;}
function lierVue(vues,i,F,R,o){var l=[],v=voisines(vues,i,F);for(var k=0;k<v.length;k++)if(v[k]<i){var p=apparier(vues[i],vues[v[k]],F,R,o);if(p.length>=4)l.push({a:i,b:v[k],pts:p});}return l;}
function lier(vues,F,R,o){var l=[];for(var i=0;i<vues.length;i++)l=l.concat(lierVue(vues,i,F,R,o));return l;}
/** Écart restant (degrés) des repères de la photo i : grand quand l'appareil s'est déplacé entre deux photos. */
function ecartsVue(vues,liens,i,F){var e=[];liens.forEach(function(l){if(l.a!==i&&l.b!==i)return;var a=vues[l.a],b=vues[l.b];
  l.pts.forEach(function(p){e.push(angleEntre(rayonNorme(a.pose,p[0],p[1],a.im.w,a.im.h,F),rayonNorme(b.pose,p[2],p[3],b.im.w,b.im.h,F)));});});return e.sort(function(x,y){return x-y;});}

/** Lumière : un gain par photo et par couleur pour que les zones communes aient la même teinte. */
function egaliser(vues,F){
  var N=vues.length,A=[0,1,2].map(function(){return new Float64Array(N*N);}),b=[0,1,2].map(function(){return new Float64Array(N);});
  for(var i=0;i<N;i++)for(var j=0;j<i;j++){if(angleEntre(vues[i].pose.slice(6),vues[j].pose.slice(6))>75)continue;
    var P=vues[i].im,Q=vues[j].im,n=0,s=[0,0,0],t=[0,0,0];
    for(var y=6;y<P.h;y+=12)for(var x=6;x<P.w;x+=12){var c=projeter(vues[j].pose,rayon(vues[i].pose,x,y,P.w,P.h,F),Q.w,Q.h,F);if(!c||c[0]<0||c[1]<0||c[0]>=Q.w||c[1]>=Q.h)continue;
      var p=(y*P.w+x)*4,q=((c[1]|0)*Q.w+(c[0]|0))*4,ok=P.rgba[p+3]>7&&Q.rgba[q+3]>7;for(var k=0;k<3;k++)if(P.rgba[p+k]>248||Q.rgba[q+k]>248)ok=false;if(!ok)continue;
      n++;for(k=0;k<3;k++){s[k]+=P.rgba[p+k];t[k]+=Q.rgba[q+k];}}
    if(n<12)continue;
    for(k=0;k<3;k++){var d=Math.max(-0.7,Math.min(0.7,Math.log((s[k]+n)/(t[k]+n))));A[k][i*N+i]+=n;A[k][j*N+j]+=n;A[k][i*N+j]-=n;b[k][i]-=n*d;b[k][j]+=n*d;}}
  var g=[0,1,2].map(function(k){for(var i=0;i<N;i++)A[k][i*N+i]+=8;return resoudre(A[k],b[k],N);});
  for(i=0;i<N;i++)vues[i].gain=[0,1,2].map(function(k){return Math.max(0.55,Math.min(1.8,Math.exp(g[k][i])));});}

/* ---------- Déplacement du téléphone (parallaxe) ----------
 * Une grille par photo dit où lire la photo pour chaque point de la photo « idéale », prise du centre commun sans déplacement.
 * Coordonnées de -0,5 à 0,5 (x vers la droite, y vers le bas) ; la grille contient les écarts (lu - idéal). */
var GX=24,GY=32;
function lireGrille(g,x,y){if(!g)return [0,0];var a=Math.max(0,Math.min(GX-1e-6,(x+.5)*GX)),b=Math.max(0,Math.min(GY-1e-6,(y+.5)*GY)),i=a|0,j=b|0,u=a-i,v=b-j,o=(j*(GX+1)+i)*2,q=o+(GX+1)*2;
  return [(g[o]*(1-u)+g[o+2]*u)*(1-v)+(g[q]*(1-u)+g[q+2]*u)*v,(g[o+1]*(1-u)+g[o+3]*u)*(1-v)+(g[q+1]*(1-u)+g[q+3]*u)*v];}
/** Applique d'abord m (repères), puis d (profondeur) : écart total de la photo d'origine. */
function composer(d,m){if(!m)return d;if(!d)return m;var g=new Float32Array(d.length);for(var j=0;j<=GY;j++)for(var i=0;i<=GX;i++){var o=(j*(GX+1)+i)*2,e=lireGrille(d,i/GX-.5+m[o],j/GY-.5+m[o+1]);g[o]=m[o]+e[0];g[o+1]=m[o+1]+e[1];}return g;}
/**
 * Grille tirée de la profondeur mesurée (LiDAR) : z = distance en mètres le long de l'axe de visée (0 = inconnue), dw x dh ;
 * t = position du téléphone par rapport au centre commun, dans ses propres axes (droite, haut, avant) ; c = centre optique (écart).
 */
function grilleProfondeur(z,dw,dh,t,w,h,F,c){
  var L=F*Math.max(w,h),kx=L/w,ky=L/h,n=(GX+1)*(GY+1),s=new Float32Array(n*2),p=new Float32Array(n),i,j,k;c=c||[0,0];
  for(j=0;j<dh;j++)for(i=0;i<dw;i++){var d=z[j*dw+i];if(!(d>0.15))continue;
    var x=(i+.5)/dw-.5,y=(j+.5)/dh-.5,Z=d+t[2];if(Z<0.1)continue;
    var u=((x-c[0])/kx*d+t[0])/Z*kx,v=-(-(y-c[1])/ky*d+t[1])/Z*ky,a=(u+.5)*GX,b=(v+.5)*GY,ia=Math.floor(a),ib=Math.floor(b);
    for(k=0;k<4;k++){var gx=ia+(k&1),gy=ib+(k>>1);if(gx<0||gy<0||gx>GX||gy>GY)continue;
      // Un objet proche cache ce qui est derrière lui : il compte davantage
      var m=Math.max(0,1-Math.abs(a-gx))*Math.max(0,1-Math.abs(b-gy))/(d*d),o=gy*(GX+1)+gx;p[o]+=m;s[o*2]+=m*(x-u);s[o*2+1]+=m*(y-v);}}
  var plein=new Uint8Array(n),nb=0;for(i=0;i<n;i++)if(p[i]>1e-4){s[i*2]/=p[i];s[i*2+1]/=p[i];plein[i]=1;nb++;}
  if(nb<n*0.1)return null;
  for(var tour=0;nb<n&&tour<GX+GY;tour++){var np=plein.slice();for(j=0;j<=GY;j++)for(i=0;i<=GX;i++){o=j*(GX+1)+i;if(plein[o])continue;var q=0,sx=0,sy=0;
      for(var dy=-1;dy<=1;dy++)for(var dx=-1;dx<=1;dx++){if(i+dx<0||j+dy<0||i+dx>GX||j+dy>GY)continue;k=o+dy*(GX+1)+dx;if(plein[k]){q++;sx+=s[k*2];sy+=s[k*2+1];}}
      if(q){s[o*2]=sx/q;s[o*2+1]=sy/q;np[o]=1;nb++;}}plein=np;}
  return s;}
/**
 * Sans profondeur, ou pour finir le travail : chaque photo est étirée localement pour que les repères communs tombent au même endroit.
 * Renvoie une grille par photo (null = rien à corriger).
 */
function grillesReperes(vues,liens,F){
  var N=vues.length,g=vues.map(function(){return null;}),pts=vues.map(function(){return [];}),S=2*0.09*0.09;
  liens.forEach(function(l){l.pts.forEach(function(p){pts[l.a].push([p[0],p[1],l.b,p[2],p[3]]);pts[l.b].push([p[2],p[3],l.a,p[0],p[1]]);});});
  function dir(i,x,y){var im=vues[i].im,e=lireGrille(g[i],x/im.w-.5,y/im.h-.5);return rayonNorme(vues[i].pose,x-e[0]*im.w,y-e[1]*im.h,im.w,im.h,F);}
  for(var tour=0;tour<6;tour++){
    var ng=vues.map(function(v,i){
      var w=v.im.w,h=v.im.h,maxi=0.1,ech=[];
      pts[i].forEach(function(p){var a=dir(i,p[0],p[1]),b=dir(p[2],p[3],p[4]),q=projeter(v.pose,[a[0]+b[0],a[1]+b[1],a[2]+b[2]],w,h,F);if(!q)return;
        var ex=(p[0]-q[0])/w,ey=(p[1]-q[1])/h;if(Math.abs(ex)<maxi&&Math.abs(ey)<maxi)ech.push([q[0]/w-.5,q[1]/h-.5,ex,ey]);});
      if(ech.length<5)return null;
      var s=new Float32Array((GX+1)*(GY+1)*2),r=h/w;
      for(var j=0;j<=GY;j++)for(var k=0;k<=GX;k++){var x=k/GX-.5,y=j/GY-.5,m=0.35,sx=0,sy=0;
        for(var e=0;e<ech.length;e++){var dx=x-ech[e][0],dy=(y-ech[e][1])*r,d=dx*dx+dy*dy;if(d>0.09)continue;d=Math.exp(-d/S);m+=d;sx+=d*ech[e][2];sy+=d*ech[e][3];}
        var o=(j*(GX+1)+k)*2;s[o]=sx/m;s[o+1]=sy/m;}
      return s;});
    g=ng;}
  return g;}
/** Où revenir : écart du téléphone (droite, haut, avant, en mètres) en une phrase. */
function consigneRetour(t){var a=[Math.abs(t[0]),Math.abs(t[1]),Math.abs(t[2])],i=a[0]>=a[1]&&a[0]>=a[2]?0:a[1]>=a[2]?1:2;
  // Textes fournis par la page (objet T, langue de l'application).
  var d=[['dir_droite','dir_gauche'],['dir_haut','dir_bas'],['dir_avant','dir_arriere']][i][t[i]>0?1:0];
  return String(T.retour||'').replace('{n}',Math.round(a[i]*100)).replace('{dir}',T[d]||'');}
`;
