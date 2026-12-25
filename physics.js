/* CORPUS physics: a small biomechanics engine. SI units (metres, kilograms, seconds, newtons).
 *
 *  composition()  segment masses, centres of mass and inertia tensors, integrated from the body's own volume
 *  Rig            18 rigid segments, anatomical joints with range-of-motion limits, torque-limited muscles,
 *                 floor contact with friction, limb against limb (extended position-based dynamics)
 *  Balance        standing balance as a linear inverted pendulum with a capture point and recovery steps
 *  Tissue         a wobbling mass on a stiffening visco-elastic anchor, driven by gravity and acceleration
 *  Strands        inextensible hair guides with gravity, air drag and collision
 *  Cloth          XPBD fabric with real areal density, bending stiffness, air drag and body collision
 *
 * Every segment's frame is aligned with the model axes in the bind pose: x = the figure's left, y = up,
 * z = forward. A segment orientation q therefore reads as "how far this part has turned from the bind pose".
 */
import * as THREE from 'three';
const V=THREE.Vector3,Q=THREE.Quaternion,RAD=Math.PI/180;
export const G=9.81;
const clamp=(x,a,b)=>x<a?a:x>b?b:x,angleNear=(t,m)=>t-2*Math.PI*Math.round((t-m)/(2*Math.PI));

/* ------------------------------------------------ anatomy ------------------------------------------------ */
export const SEG=['Hips','Spine','Spine1','Spine2','Neck','Head','LeftArm','LeftForeArm','LeftHand','RightArm','RightForeArm','RightHand',
 'LeftUpLeg','LeftLeg','LeftFoot','RightUpLeg','RightLeg','RightFoot'];
export const PARENT=[-1,0,1,2,3,4,3,6,7,3,9,10,0,12,13,0,15,16];
export const SI=Object.fromEntries(SEG.map((n,i)=>[n,i]));
const part=i=>SEG[i].replace(/^(Left|Right)/,'');
// lean-tissue density by segment, g/cm3 (after Dempster); the thorax is lighter because of the air in the lungs
const RHO={Hips:1.06,Spine:1.04,Spine1:.98,Spine2:.90,Neck:1.11,Head:1.11,Arm:1.08,ForeArm:1.13,Hand:1.16,UpLeg:1.06,Leg:1.10,Foot:1.10};
// peak voluntary joint torque for a 75 kg adult, N·m (mean of the two directions, order of published dynamometry)
const TORQUE={Spine:220,Spine1:200,Spine2:180,Neck:45,Head:35,Arm:75,ForeArm:65,Hand:14,UpLeg:190,Leg:190,Foot:120};
// passive joint damping, N·m·s/rad (muscle, capsule and skin resist movement even with no muscle tone)
const DAMP={Spine:6,Spine1:6,Spine2:6,Neck:.9,Head:.7,Arm:.9,ForeArm:.35,Hand:.08,UpLeg:3,Leg:1.2,Foot:.4};

/* Joint ranges in degrees, relative to the bind pose (an A-pose).
   hinge: rotation about one axis, with a little side play.  ball: the limb's long axis stays in an elliptical
   cone around `c`, and twists about itself within `tw`. */
function jointSpec(i,dir,pdir){const p=part(i),s=SEG[i].startsWith('Right')?-1:1;
 // the bind pose already has some bend in elbow and knee: measure it, so limits are true flexion angles
 const hinge=(ax,lo,hi,side,tw)=>{const a=ax.clone().addScaledVector(dir,-ax.dot(dir)).normalize(),b=new V().crossVectors(a,dir),bent=-Math.atan2(pdir.dot(b),pdir.dot(dir))/RAD;return{hinge:1,a,b,u:dir,bent,lim:[lo-bent,hi-bent],side,tw}};
 switch(p){
  case'Spine':case'Spine1':return{ball:1,u:new V(0,1,0),c:new V(0,1,.16),h1:32,h2:20,tw:[-20,20]};
  case'Spine2':return{ball:1,u:new V(0,1,0),c:new V(0,1,.1),h1:28,h2:20,tw:[-22,22]};
  case'Neck':return{ball:1,u:new V(0,1,0),c:new V(0,1,0),h1:42,h2:28,tw:[-42,42]};
  case'Head':return{ball:1,u:new V(0,1,0),c:new V(0,1,-.12),h1:56,h2:28,tw:[-60,60]};
  case'Arm':return{ball:1,u:dir,c:new V(s*.75,-.1,.65),h1:115,h2:115,tw:[-110,110]};
  case'ForeArm':return hinge(new V().crossVectors(pdir,dir),-6,148,16,[-110,110]);
  case'Hand':return{ball:1,u:dir,c:dir.clone(),h1:80,h2:80,tw:[-95,95]};
  case'UpLeg':return{ball:1,u:dir,c:new V(s*.16,-.64,.77),h1:74,h2:46,tw:[-50,50]};
  case'Leg':return hinge(new V(1,0,0),-6,145,14,[-30,30]);
  case'Foot':return{ball:1,u:new V(0,0,1),c:new V(0,-.26,.965),h1:42,h2:30,tw:[-32,32]}}}

/** Body fat fraction from BMI, age and sex (Deurenberg 1991), shifted by how muscular the figure is. */
export const fatFraction=(bmi,age,male,muscle)=>clamp((1.2*bmi+.23*age-10.8*male-5.4)/100-(muscle-.5)*.16,.05,.55);

/* Volume integral of the skin mesh. Vertical columns are cut out of the body; each inside sample belongs to the
   segment of the nearer skin surface. P: bind-pose vertices in cm, seg: segment index per vertex, J: joints in cm. */
export function composition(P,tri,seg,J,person,cell=1.6){
 let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;for(let i=0;i<P.length;i+=3){if(P[i]<x0)x0=P[i];if(P[i]>x1)x1=P[i];if(P[i+1]<y0)y0=P[i+1];if(P[i+1]>y1)y1=P[i+1]}
 const nx=Math.ceil((x1-x0)/cell)+1,ny=Math.ceil((y1-y0)/cell)+1,hits=Array.from({length:nx*ny},()=>[]);
 const ox=x0-cell*.413,oy=y0-cell*.387; // off-grid, so columns do not run along mesh edges
 for(let t=0;t<tri.length;t+=3){const a=tri[t]*3,b=tri[t+1]*3,c=tri[t+2]*3,ax=P[a],ay=P[a+1],bx=P[b],by=P[b+1],cx=P[c],cy=P[c+1];
  const D=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);if(Math.abs(D)<1e-9)continue;
  const i0=Math.ceil((Math.min(ax,bx,cx)-ox)/cell),i1=Math.floor((Math.max(ax,bx,cx)-ox)/cell),j0=Math.ceil((Math.min(ay,by,cy)-oy)/cell),j1=Math.floor((Math.max(ay,by,cy)-oy)/cell);
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){if(i<0||j<0||i>=nx||j>=ny)continue;const px=ox+i*cell,py=oy+j*cell;
   const u=((px-ax)*(cy-ay)-(cx-ax)*(py-ay))/D,v=((bx-ax)*(py-ay)-(px-ax)*(by-ay))/D;if(u<0||v<0||u+v>1)continue;
   const w=1-u-v;hits[j*nx+i].push([P[a+2]*w+P[b+2]*u+P[c+2]*v,D>0?1:-1,seg[w>=u&&w>=v?tri[t]:u>=v?tri[t+1]:tri[t+2]]])}}
 const N=SEG.length,acc=Array.from({length:N},()=>({V:0,m:[0,0,0],s:[0,0,0,0,0,0]}));
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const h=hits[j*nx+i];if(h.length<2)continue;h.sort((a,b)=>a[0]-b[0]);const x=ox+i*cell,y=oy+j*cell;let wind=0;
  for(let k=0;k+1<h.length;k++){wind+=h[k][1];if(!wind)continue; // inside the closed surface
   const za=h[k][0],zb=h[k+1][0],mid=(za+zb)/2;
   for(const[a,b,sg]of h[k][2]===h[k+1][2]?[[za,zb,h[k][2]]]:[[za,mid,h[k][2]],[mid,zb,h[k+1][2]]]){const L=b-a,z=(a+b)/2,A=acc[sg],v=L*cell*cell;
    A.V+=v;A.m[0]+=v*x;A.m[1]+=v*y;A.m[2]+=v*z;A.s[0]+=v*(x*x+cell*cell/12);A.s[1]+=v*(y*y+cell*cell/12);A.s[2]+=v*(z*z+L*L/12);A.s[3]+=v*x*y;A.s[4]+=v*x*z;A.s[5]+=v*y*z}}}
 const volume=acc.reduce((s,a)=>s+a.V,0),H=(y1-y0)/100;let mass=volume*1.0e-3,fat=.2;
 // density depends on fat, fat depends on body mass: iterate to a fixed point
 for(let k=0;k<6;k++){fat=fatFraction(mass/(H*H),person.age,person.male,person.muscle);mass=0;acc.forEach((a,i)=>{const lean=RHO[part(i)];mass+=a.V*1e-3/(fat/.90+(1-fat)/lean)})}
 const out=acc.map((a,i)=>{const lean=RHO[part(i)],rho=1/(fat/.90+(1-fat)/lean);
  if(a.V<1){const j=J[SEG[i]];return{mass:.05,com:new V(j.x,j.y,j.z),I:[1e-4,1e-4,1e-4,0,0,0]}}
  const c=a.m.map(v=>v/a.V),k=rho*1e-3*1e-4,m=rho*1e-3*a.V; // kg/cm3, then cm2 -> m2
  const xx=(a.s[0]-a.V*c[0]*c[0])*k,yy=(a.s[1]-a.V*c[1]*c[1])*k,zz=(a.s[2]-a.V*c[2]*c[2])*k;
  return{mass:m,com:new V(...c),I:[yy+zz,xx+zz,xx+yy,-(a.s[3]-a.V*c[0]*c[1])*k,-(a.s[4]-a.V*c[0]*c[2])*k,-(a.s[5]-a.V*c[1]*c[2])*k]}});
 return{segments:out,mass,volume:volume/1000,fat,height:H,bmi:mass/(H*H),density:mass/(volume/1000)}}

/** Strength scale against the 75 kg reference: lean mass, training, sex and age (about -1% a year after 35). */
export const strength=(comp,p)=>clamp(comp.mass*(1-comp.fat)/60*(.6+.8*p.muscle)*(.78+.22*p.male)*(1-Math.max(0,p.age-35)*.009),.25,2.2);

const invSym=([a,b,c,d,e,f])=>{ // inverse of [[a,d,e],[d,b,f],[e,f,c]]
 const A=b*c-f*f,B=e*f-d*c,C=d*f-e*b,det=a*A+d*B+e*C;return[A/det,(a*c-e*e)/det,(a*b-d*d)/det,B/det,C/det,(d*e-a*f)/det]};

/** Segment-segment closest points. Returns [s,t,distance]. */
const _u=new V(),_v=new V(),_r=new V();
function segSeg(p1,q1,p2,q2){_u.subVectors(q1,p1);_v.subVectors(q2,p2);_r.subVectors(p1,p2);const a=_u.dot(_u),e=_v.dot(_v),f=_v.dot(_r),c=_u.dot(_r),b=_u.dot(_v),d=a*e-b*b;
 let s=d>1e-9?clamp((b*f-c*e)/d,0,1):0,t=(b*s+f)/(e||1e-9);if(t<0){t=0;s=clamp(-c/(a||1e-9),0,1)}else if(t>1){t=1;s=clamp((b-c)/(a||1e-9),0,1)}
 return[s,t]}

/* ------------------------------------------------ articulated body ------------------------------------------------ */
const _a=new V(),_b=new V(),_c=new V(),_d=new V(),_e=new V(),_n=new V(),_p=new V(),_w=new V();
const _q=new Q(),_q2=new Q(),_q3=new Q(),_m=new THREE.Matrix4();
const rotVec=(q,out)=>{const s=q.w<0?-1:1,l=Math.hypot(q.x,q.y,q.z);if(l<1e-9)return out.set(0,0,0);const a=2*Math.atan2(l,q.w*s)*s/l;return out.set(q.x*a,q.y*a,q.z*a)};
const integrate=(q,dx,dy,dz)=>{const x=q.x,y=q.y,z=q.z,w=q.w;q.x+=.5*(dx*w+dy*z-dz*y);q.y+=.5*(dy*w+dz*x-dx*z);q.z+=.5*(dz*w+dx*y-dy*x);q.w-=.5*(dx*x+dy*y+dz*z);q.normalize()};
const mulI=(b,v,o)=>{const I=b.Iw,x=v.x,y=v.y,z=v.z;return o.set(I[0]*x+I[3]*y+I[4]*z,I[3]*x+I[1]*y+I[5]*z,I[4]*x+I[5]*y+I[2]*z)};

export class Rig{
 /** P,tri,seg,J as for composition(); scale: metres per model unit. */
 constructor(P,tri,seg,J,person,scale=.01,comp=composition(P,tri,seg,J,person)){this.comp=comp;this.str=strength(comp,person);this.friction=.75;this.h=1/600;this.grabs=[];this.contacts=0;
  const by=SEG.map(()=>[]);for(let i=0;i<seg.length;i++)by[seg[i]].push(i);
  const end={Hips:'Spine',Spine:'Spine1',Spine1:'Spine2',Spine2:'Neck',Neck:'Head',Arm:'ForeArm',ForeArm:'Hand',UpLeg:'Leg',Leg:'Foot'};
  this.B=SEG.map((name,i)=>{const s=comp.segments[i],j=J[name],p=part(i),side=name.slice(0,name.length-p.length),com=s.com.clone().sub(j).multiplyScalar(scale);
   // a floor on rotational inertia keeps the short, light neck stable between two heavy neighbours
   const lo={Neck:.012,Hand:4e-4,ForeArm:1.2e-3,Foot:1e-3}[p]||2e-3,I=s.I.map((v,k)=>k<3?Math.max(v,lo):v),b={i,name,part:p,side,m:s.mass,com,I,invI:invSym(I),im:1/s.mass,Iw:new Float64Array(6),kin:false,
    x:new V(),xp:new V(),v:new V(),w:new V(),q:new Q(),qp:new Q(),k0:new V(),k1:new V(),kq0:new Q(),kq1:new Q(),pts:[],pred:new V()};
   // contact points: the outermost skin vertices in 26 directions
   const used=new Set();for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){if(!dx&&!dy&&!dz)continue;let best=-1,bd=-1e9;for(const v of by[i]){const d=(P[v*3]*dx+P[v*3+1]*dy+P[v*3+2]*dz);if(d>bd){bd=d;best=v}}
    if(best<0||used.has(best))continue;used.add(best);b.pts.push({r:new V(P[best*3],P[best*3+1],P[best*3+2]).sub(j).multiplyScalar(scale).sub(com),l:0,vy:0,on:false})}
   // tapered capsule fitted to the skin
   let e=J[side+end[p]]||J[end[p]];const A=new V().copy(j),E=new V();if(e)E.copy(e);else if(p=='Hand')E.copy(s.com).lerp(A,-.6);else if(p=='Foot'){A.copy(s.com);A.z-=5;E.copy(s.com);E.z+=6}else{E.copy(s.com);A.copy(s.com).lerp(j,.3)}
   const ax=E.clone().sub(A),L2=ax.lengthSq()||1,near=[],far=[];for(const v of by[i]){_a.set(P[v*3],P[v*3+1],P[v*3+2]).sub(A);const t=_a.dot(ax)/L2,d=_a.addScaledVector(ax,-clamp(t,0,1)).length();(t<.5?near:far).push(d)}
   const pc=(l,o)=>{l=l.length>4?l:o;l.sort((a,b)=>a-b);return(l[Math.floor(l.length*.6)]||3)*scale};b.r0=pc(near,far);b.r1=pc(far,near);
   b.ca=A.sub(j).multiplyScalar(scale).sub(com);b.cb=E.sub(j).multiplyScalar(scale).sub(com);b.wa=new V();b.wb=new V();return b});
  this.mass=comp.mass;
  this.J=[];for(let i=1;i<SEG.length;i++){const p=PARENT[i],n=SEG[i],pt=part(i),side=n.slice(0,n.length-pt.length),B=this.B,e=J[side+end[pt]]||J[end[pt]];
   const dir=e?new V().subVectors(e,J[n]).normalize():pt=='Hand'?B[i].com.clone().normalize():new V(0,1,0),pd=new V().subVectors(J[n],J[SEG[p]]).normalize(),sp=jointSpec(i,dir,pd);sp.u&&sp.u.normalize();
   if(sp.c){sp.c.normalize();sp.e1=new V(0,0,1);if(Math.abs(sp.c.z)>.9)sp.e1.set(0,1,0);sp.e1.addScaledVector(sp.c,-sp.e1.dot(sp.c)).normalize();sp.e2=new V().crossVectors(sp.c,sp.e1)}
   const T=TORQUE[pt]*this.str,k=T/.35;
   this.J.push({p:B[p],c:B[i],part:pt,sp,ra:new V().subVectors(J[n],J[SEG[p]]).multiplyScalar(scale).sub(B[p].com),rb:B[i].com.clone().negate(),T,k,kd:k*.07,cd:DAMP[pt]*Math.max(.5,this.mass/75),
    tone:0,t0:new Q(),t1:new Q(),tq:new Q(),tw:new V(),ff:new V(),reaction:0,effort:0})}
  // limb pairs that can touch (neighbours excluded)
  const touch=[['Hand','Hips'],['Hand','Spine'],['Hand','Spine1'],['Hand','Spine2'],['Hand','UpLeg'],['Hand','Leg'],['Hand','Head'],['Hand','Neck'],['ForeArm','Hips'],['ForeArm','Spine'],['ForeArm','Spine1'],['ForeArm','Spine2'],['ForeArm','UpLeg'],['ForeArm','Leg'],['ForeArm','Head'],['Arm','Spine1'],['Arm','Spine'],['Arm','Head'],['Arm','UpLeg'],['Leg','Spine1'],['Leg','Spine2'],['Foot','Hips']];
  this.pairs=[];for(let a=0;a<SEG.length;a++)for(let b=a+1;b<SEG.length;b++){if(PARENT[a]==b||PARENT[b]==a)continue;const A=part(a),B=part(b),sA=this.B[a].side,sB=this.B[b].side;
   const lr=sA&&sB&&sA!=sB&&((/Leg|Foot/.test(A)&&/Leg|Foot/.test(B))||(/Hand|ForeArm/.test(A)&&/Hand|ForeArm/.test(B)));if(lr||touch.some(([x,y])=>(x==A&&y==B)||(x==B&&y==A)))this.pairs.push({a:this.B[a],b:this.B[b],slack:0})}}
 get(name){return this.B[SI[name]]}
 /** Joint origin of a segment in the world. */
 origin(b,out=new V()){return out.copy(b.com).applyQuaternion(b.q).negate().add(b.x)}
 /** Animated pose for this frame: pose[i]={o:joint origin, q:turn from bind}. Sets kinematic paths and muscle targets. */
 target(pose,first){for(const b of this.B){const t=pose[b.i];b.k0.copy(first?t.o:b.k1);b.kq0.copy(first?t.q:b.kq1);b.kq1.copy(t.q);b.k1.copy(b.com).applyQuaternion(t.q).add(t.o);if(first)b.k0.copy(b.k1)}
  for(const j of this.J){const P=pose[j.p.i],C=pose[j.c.i];j.t0.copy(j.t1);j.t1.copy(P.q).invert().multiply(C.q);if(first)j.t0.copy(j.t1);if(j.part=='Arm')j.ra.copy(C.o).sub(P.o).applyQuaternion(_q.copy(P.q).invert()).sub(j.p.com)}}
 /** Put the simulated body into the current target pose, with the velocities the movement already had. */
 begin(dt,push){for(const b of this.B){b.x.copy(b.k1);b.q.copy(b.kq1);b.xp.copy(b.x);b.qp.copy(b.q);b.v.set(0,0,0);b.w.set(0,0,0);
   if(dt>0){b.v.subVectors(b.k1,b.k0).divideScalar(dt).clampLength(0,8);rotVec(_q.copy(b.kq1).multiply(_q2.copy(b.kq0).invert()),b.w).divideScalar(dt).clampLength(0,20)}if(push)b.v.add(push)}
  this.slackPairs()}
 slackPairs(){for(const p of this.pairs){p.slack=0;const d=this.pairDepth(p);p.slack=Math.max(0,d)}}
 pairDepth(p){const{a,b}=p;for(const o of[a,b]){o.wa.copy(o.ca).applyQuaternion(o.q).add(o.x);o.wb.copy(o.cb).applyQuaternion(o.q).add(o.x)}const[s,t]=segSeg(a.wa,a.wb,b.wa,b.wb);
  _c.copy(a.wa).lerp(a.wb,s);_d.copy(b.wa).lerp(b.wb,t);_n.subVectors(_d,_c);const L=_n.length();if(L<1e-6)return 0;_n.divideScalar(L);p.s=s;p.t=t;const ra=a.r0+(a.r1-a.r0)*s,rb=b.r0+(b.r1-b.r0)*t;_c.addScaledVector(_n,ra);_d.addScaledVector(_n,-rb);return ra+rb-L-p.slack}
 setKinematic(names){for(const b of this.B)b.kin=names.includes(b.part)}
 setTone(f){for(const j of this.J)j.tone=typeof f=='function'?f(j):f}
 com(out=new V()){out.set(0,0,0);let m=0;for(const b of this.B){out.addScaledVector(b.x,b.m);m+=b.m}return out.divideScalar(m)}
 kinetic(){let e=0;for(const b of this.B){if(b.kin)continue;e+=.5*b.m*b.v.lengthSq();_a.copy(b.w).applyQuaternion(_q.copy(b.q).invert());const I=b.I;e+=.5*(I[0]*_a.x*_a.x+I[1]*_a.y*_a.y+I[2]*_a.z*_a.z)+I[3]*_a.x*_a.y+I[4]*_a.x*_a.z+I[5]*_a.y*_a.z}return e}
 potential(){let e=0;for(const b of this.B)e+=b.m*G*b.x.y;return e}
 momentum(){const p=new V(),L=new V(),c=this.com();for(const b of this.B){p.addScaledVector(b.v,b.m);_a.subVectors(b.x,c);L.addScaledVector(_a.cross(b.v),b.m);_a.copy(b.w).applyQuaternion(_q.copy(b.q).invert());const I=b.I,x=_a.x,y=_a.y,z=_a.z;
   L.add(_a.set(I[0]*x+I[3]*y+I[4]*z,I[3]*x+I[1]*y+I[5]*z,I[4]*x+I[5]*y+I[2]*z).applyQuaternion(b.q))}return{p,L}}
 /** Instantaneous blow: impulse (N·s) at a world point. */
 impulse(b,point,J){if(b.kin)return;b.v.addScaledVector(J,b.im);this.inertia(b);_a.subVectors(point,b.x).cross(J);b.w.add(mulI(b,_a,_b))}
 grab(b,point,max){const g={b,r:point.clone().sub(b.x).applyQuaternion(b.q.clone().invert()),to:point.clone(),from:point.clone(),max,force:0};this.grabs.push(g);return g}
 release(g){this.grabs=this.grabs.filter(x=>x!==g)}
 inertia(b){if(b.kin){b.Iw.fill(0);return}const e=_m.makeRotationFromQuaternion(b.q).elements,I=b.invI,o=b.Iw,R=[[e[0],e[4],e[8]],[e[1],e[5],e[9]],[e[2],e[6],e[10]]];
  const T=R.map(r=>[r[0]*I[0]+r[1]*I[3]+r[2]*I[4],r[0]*I[3]+r[1]*I[1]+r[2]*I[5],r[0]*I[4]+r[1]*I[5]+r[2]*I[2]]),d=(i,j)=>T[i][0]*R[j][0]+T[i][1]*R[j][1]+T[i][2]*R[j][2];o[0]=d(0,0);o[1]=d(1,1);o[2]=d(2,2);o[3]=d(0,1);o[4]=d(0,2);o[5]=d(1,2)}
 /** Positional correction `c` between two world points (b may be null = world). Returns the multiplier (N·s²). */
 pos(a,ra,b,rb,c,alpha,max=Infinity){const L=c.length();if(L<1e-9)return 0;_n.copy(c).divideScalar(L);let w=0;
  if(a&&!a.kin){_a.crossVectors(ra,_n);w+=a.im+_a.dot(mulI(a,_a,_b))}if(b&&!b.kin){_a.crossVectors(rb,_n);w+=b.im+_a.dot(mulI(b,_a,_b))}if(!w)return 0;
  const l=Math.min(L/(w+alpha),max);_p.copy(_n).multiplyScalar(l);
  if(a&&!a.kin){a.x.addScaledVector(_p,a.im);mulI(a,_a.crossVectors(ra,_p),_b);integrate(a.q,_b.x,_b.y,_b.z)}
  if(b&&!b.kin){b.x.addScaledVector(_p,-b.im);mulI(b,_a.crossVectors(rb,_p),_b);integrate(b.q,-_b.x,-_b.y,-_b.z)}return l}
 /** Angular correction: turn child by rotation vector `c` relative to the parent. */
 ang(p,ch,c,alpha,max=Infinity){const L=c.length();if(L<1e-9)return 0;_n.copy(c).divideScalar(L);let w=0;if(!ch.kin)w+=_n.dot(mulI(ch,_n,_a));if(!p.kin)w+=_n.dot(mulI(p,_n,_b));if(!w)return 0;
  const l=Math.min(L/(w+alpha),max);if(!ch.kin){mulI(ch,_n,_a).multiplyScalar(l);integrate(ch.q,_a.x,_a.y,_a.z)}if(!p.kin){mulI(p,_n,_b).multiplyScalar(-l);integrate(p.q,_b.x,_b.y,_b.z)}return l}
 limits(j){const{p,c,sp}=j,soft=0,cap=this.hs?rotVec(_q.copy(p.q).invert().multiply(c.q).multiply(_q3.copy(p.qp).invert().multiply(c.qp).invert()),_a).length()+10*this.hs:9,cl=e=>clamp(e,-cap,cap); // never pushes back faster than the joint was moving

  // twist of the child about axis a, measured in the parent frame
  const twist=(a,lo,hi)=>{_q.copy(p.q).invert().multiply(c.q);let t=2*Math.atan2(_q.x*a.x+_q.y*a.y+_q.z*a.z,_q.w);if(t>Math.PI)t-=2*Math.PI;if(t<-Math.PI)t+=2*Math.PI;const e=t<lo*RAD?lo*RAD-t:t>hi*RAD?hi*RAD-t:0;if(e)this.ang(p,c,_c.copy(a).applyQuaternion(c.q).multiplyScalar(cl(e)),soft)};
  if(sp.hinge){ // flexion about a, side play out of the hinge plane, then pronation / tibial rotation about the limb
   const dir=()=>_d.copy(sp.u).applyQuaternion(c.q).applyQuaternion(_q2.copy(p.q).invert());
   let d=dir();const side=Math.asin(clamp(d.dot(sp.a),-1,1)),se=Math.abs(side)-sp.side*RAD;if(se>0){_c.crossVectors(sp.a,d).normalize().multiplyScalar(cl(se)*Math.sign(side)).applyQuaternion(p.q);this.ang(p,c,_c,soft)}
   d=dir();const mid=(sp.lim[0]+sp.lim[1])/2*RAD,th=angleNear(Math.atan2(d.dot(sp.b),d.dot(sp.u)),mid),lo=sp.lim[0]*RAD,hi=sp.lim[1]*RAD,fe=th<lo?lo-th:th>hi?hi-th:0;if(fe)this.ang(p,c,_c.copy(sp.a).multiplyScalar(cl(fe)).applyQuaternion(p.q),soft);
   _q.setFromAxisAngle(sp.a,-th).multiply(_q2.copy(p.q).invert()).multiply(c.q);const t=angleNear(2*Math.atan2(_q.x*sp.u.x+_q.y*sp.u.y+_q.z*sp.u.z,_q.w),0),l2=sp.tw[0]*RAD,h2=sp.tw[1]*RAD,te=t<l2?l2-t:t>h2?h2-t:0;
   if(te)this.ang(p,c,_c.copy(sp.u).multiplyScalar(cl(te)).applyQuaternion(c.q),soft);return}
  _d.copy(sp.u).applyQuaternion(c.q).applyQuaternion(_q2.copy(p.q).invert());const ca=clamp(_d.dot(sp.c),-1,1),phi=Math.acos(ca),x=_d.dot(sp.e1),y=_d.dot(sp.e2),r=Math.hypot(x,y);
  if(r>1e-5){const L=RAD/Math.hypot(x/r/sp.h1,y/r/sp.h2);if(phi>L){_c.crossVectors(_d,sp.c).normalize().multiplyScalar(cl(phi-L)).applyQuaternion(p.q);this.ang(p,c,_c,soft)}}
  twist(sp.u,sp.tw[0],sp.tw[1])}
 /** Largest range-of-motion violation, degrees (diagnostics). */
 violation(j){const hs=this.hs;this.hs=0;const q0=j.c.q.clone(),p0=j.p.q.clone(),k0=j.c.kin,k1=j.p.kin,I=j.c.Iw.slice();j.p.kin=true;j.c.kin=false;j.c.Iw.set([1,1,1,0,0,0]);this.limits(j);const a=j.c.q.angleTo(q0)/RAD;j.c.q.copy(q0);j.p.q.copy(p0);j.c.kin=k0;j.p.kin=k1;j.c.Iw.set(I);this.hs=hs;return a}
 /** Torque each joint must hold against gravity in the target pose (muscles anticipate load). */
 feedforward(){for(const j of this.J)j.ff.set(0,0,0);for(const j of this.J){const o=this.origin(j.c,_c);for(const b of this.B){let k=b.i;while(k>j.c.i)k=PARENT[k];if(k!==j.c.i)continue;j.ff.add(_a.subVectors(b.x,o).cross(_b.set(0,b.m*G,0)))}
   j.ff.clampLength(0,j.T)}}
 step(dt){const n=Math.max(1,Math.ceil(dt/this.h-1e-6)),h=dt/n,h2=h*h;for(const g of this.grabs){g.p0=g.from.clone();g.force=0;g.vec=new V()}this.contacts=0;this.feedforward();
  for(const j of this.J){rotVec(_q.copy(j.t1).multiply(_q2.copy(j.t0).invert()),j.tw).divideScalar(dt);j.effort=0}
  // a body with slack muscles is passive: contacts and limits may take energy out but never add any
  const passive=!this.grabs.length&&this.B.every(b=>!b.kin)&&this.J.every(j=>j.tone<.02);let E=passive?this.kinetic()+this.potential():0;
  for(let k=1;k<=n;k++){this.sub(h,h2,k/n,1/n);if(passive){const K=this.kinetic(),e=K+this.potential();if(e>E&&K>1e-6){const s=Math.sqrt(Math.max(0,1-(e-E)/K));for(const b of this.B){b.v.multiplyScalar(s);b.w.multiplyScalar(s)}}else E=e}}for(const g of this.grabs)g.from.copy(g.to)}
 sub(h,h2,f,share){const B=this.B,mu=this.friction;this.hs=h;
  for(const b of B){b.xp.copy(b.x);b.qp.copy(b.q);if(b.kin){b.x.lerpVectors(b.k0,b.k1,f);b.q.copy(b.kq0).slerp(b.kq1,f);b.Iw.fill(0);continue}
   b.v.y-=G*h;b.w.multiplyScalar(1-.02*h);b.x.addScaledVector(b.v,h);
   // gyroscopic torque: w' = I^-1 (-w x I w)
   _a.copy(b.w).applyQuaternion(_q.copy(b.q).invert());const I=b.I,x=_a.x,y=_a.y,z=_a.z;_b.set(I[0]*x+I[3]*y+I[4]*z,I[3]*x+I[1]*y+I[5]*z,I[4]*x+I[5]*y+I[2]*z);_c.crossVectors(_b,_a);const i=b.invI;b.w.add(_a.set(i[0]*_c.x+i[3]*_c.y+i[4]*_c.z,i[3]*_c.x+i[1]*_c.y+i[5]*_c.z,i[4]*_c.x+i[5]*_c.y+i[2]*_c.z).applyQuaternion(b.q).multiplyScalar(h));
   integrate(b.q,b.w.x*h,b.w.y*h,b.w.z*h);this.inertia(b)}
  // muscles: turn each joint toward its target with limited torque
  for(const j of this.J){if(j.tone<=0||(j.p.kin&&j.c.kin))continue;j.tq.copy(j.t0).slerp(j.t1,f);_q.copy(j.p.q).multiply(j.tq).multiply(_q2.copy(j.c.q).invert());rotVec(_q,_c);
   if(j.tone>.5)_c.addScaledVector(j.ff,j.tone/(j.k*j.tone));const T=j.T*j.tone,l=this.ang(j.p,j.c,_c,1/(j.k*j.tone*h2),T*h2);j.effort+=l/h2/T*share}
  for(const g of this.grabs){const b=g.b;_e.copy(g.r).applyQuaternion(b.q);_d.lerpVectors(g.p0,g.to,f).sub(b.x).sub(_e);if(b.kin)continue;_w.copy(_d);const l=this.pos(b,_e,null,null,_d,1/(2500*h2),g.max*h2);g.force+=l/h2*share;if(_w.lengthSq()>1e-12)g.vec.addScaledVector(_w.normalize(),l/h2*share)}
  const joints=()=>{for(const j of this.J){if(j.p.kin&&j.c.kin)continue;_d.copy(j.ra).applyQuaternion(j.p.q);_e.copy(j.rb).applyQuaternion(j.c.q);_c.copy(j.p.x).add(_d).sub(j.c.x).sub(_e);const ra=_w.copy(_e).clone(),rb=_d.clone();this.pos(j.c,ra,j.p,rb,_c,0);this.limits(j)}};joints();
  // limb against limb: soft tissue compresses a little
  for(const p of this.pairs){if(p.a.kin&&p.b.kin)continue;const far=p.a.x.distanceToSquared(p.b.x);if(far>.8)continue;const d=this.pairDepth(p);if(d<=0)continue;const ra=_c.clone().sub(p.a.x),rb=_d.clone().sub(p.b.x);this.pos(p.a,ra,p.b,rb,_n.clone().multiplyScalar(-Math.min(d,(.3+p.a.v.distanceTo(p.b.v))*h)),1/(4e4*h2))}
  // floor, with Coulomb friction
  for(const b of B){if(b.kin||b.x.y>.6)continue;for(const c of b.pts){c.on=false;const r=_d.copy(c.r).applyQuaternion(b.q),y=b.x.y+r.y;if(y>=0)continue;const rr=r.clone();const l=this.pos(b,rr,null,null,_c.set(0,-y,0),1/(6e4*h2));if(l<=0)continue;c.on=true;c.up=l*b.im/h;this.contacts++;
     r.copy(c.r).applyQuaternion(b.q);_e.copy(c.r).applyQuaternion(b.qp).add(b.xp);_c.set(_e.x-b.x.x-r.x,0,_e.z-b.x.z-r.z);this.pos(b,r.clone(),null,null,_c,0,mu*l)}}
  joints();
  for(const b of B){if(b.kin){b.v.subVectors(b.x,b.xp).divideScalar(h);rotVec(_q.copy(b.q).multiply(_q2.copy(b.qp).invert()),b.w).divideScalar(h);continue}
   b.v.subVectors(b.x,b.xp).divideScalar(h).clampLength(0,25);rotVec(_q.copy(b.q).multiply(_q2.copy(b.qp).invert()),b.w).divideScalar(h).clampLength(0,45);
   // flesh does not bounce: a contact may stop the fall but not throw the body back
   for(const c of b.pts)if(c.on){_d.copy(c.r).applyQuaternion(b.q);_e.crossVectors(b.w,_d).add(b.v);if(_e.y>0){_a.set(-_d.z,0,_d.x);const w=b.im+_a.dot(mulI(b,_a,_b)),l=Math.min(_e.y,c.up)/w;b.v.y-=l*b.im;b.w.addScaledVector(mulI(b,_a.set(-_d.z,0,_d.x),_b),-l)}}}
  // joint damping: passive tissue, plus muscle damping about the target movement
  for(const j of this.J){if(j.p.kin&&j.c.kin)continue;_c.subVectors(j.c.w,j.p.w);const act=j.tone>0;if(act){_c.addScaledVector(_d.copy(j.tw).applyQuaternion(j.p.q),-Math.min(1,j.tone))}
   const L=_c.length();if(L<1e-7)continue;_n.copy(_c).divideScalar(L);const w=(j.c.kin?0:_n.dot(mulI(j.c,_n,_a)))+(j.p.kin?0:_n.dot(mulI(j.p,_n,_b)));if(!w)continue;const kd=(j.cd+j.kd*j.tone)*h,l=L*kd/(1+kd*w);
   if(!j.c.kin)j.c.w.addScaledVector(mulI(j.c,_n,_a),-l);if(!j.p.kin)j.p.w.addScaledVector(mulI(j.p,_n,_b),l)}}
 /** Largest joint separation in metres (diagnostics). */
 gap(){let g=0;for(const j of this.J){_d.copy(j.ra).applyQuaternion(j.p.q).add(j.p.x);_e.copy(j.rb).applyQuaternion(j.c.q).add(j.c.x);g=Math.max(g,_d.distanceTo(_e))}return g}
}

/* ------------------------------------------------ balance ------------------------------------------------ */
/** Convex hull of ground points [[x,z],…], counter-clockwise. */
export function hull(pts){const p=pts.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(p.length<3)return p;const cr=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]),lo=[],up=[];
 for(const q of p){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],q)<=0)lo.pop();lo.push(q)}for(const q of p.reverse()){while(up.length>1&&cr(up[up.length-2],up[up.length-1],q)<=0)up.pop();up.push(q)}lo.pop();up.pop();return lo.concat(up)}
/** Nearest point of a convex hull; inside → the point itself. Returns [x,z,distance outside]. */
export function nearest(H,x,z){let inside=H.length>2,bx=x,bz=z,bd=1e9;for(let i=0;i<H.length;i++){const a=H[i],b=H[(i+1)%H.length],ex=b[0]-a[0],ez=b[1]-a[1];if(ex*(z-a[1])-ez*(x-a[0])<0)inside=false;const t=clamp(((x-a[0])*ex+(z-a[1])*ez)/((ex*ex+ez*ez)||1),0,1),px=a[0]+ex*t,pz=a[1]+ez*t,d=Math.hypot(x-px,z-pz);if(d<bd){bd=d;bx=px;bz=pz}}return inside?[x,z,0]:[bx,bz,bd]}

/** Linear inverted pendulum: the centre of mass at height L accelerates away from the centre of pressure.
 *  The capture point com + v/ω is where the pressure must be to come to rest (Hof 2005, Pratt 2006). */
export class Balance{
 constructor(){this.v=new V();this.xi=[0,0];this.out=0}
 reset(){this.v.set(0,0,0);this.out=0}
 /** com: ground point [x,z]; home: where it wants to rest; feet: support hull; a: outside acceleration. Returns displacement. */
 step(dt,com,home,support,L,ax=0,az=0){const w=Math.sqrt(G/L),n=Math.max(1,Math.ceil(dt/.004)),h=dt/n;let x=com[0],z=com[1];
  for(let i=0;i<n;i++){const xi=x+this.v.x/w,zi=z+this.v.z/w; // ankles press beyond the capture point to push it home
   const[px,pz,o]=nearest(support,xi+.7*(xi-home[0])+ax/(w*w),zi+.7*(zi-home[1])+az/(w*w));this.v.x+=(w*w*(x-px)+ax)*h;this.v.z+=(w*w*(z-pz)+az)*h;x+=this.v.x*h;z+=this.v.z*h}
  this.xi[0]=x+this.v.x/w;this.xi[1]=z+this.v.z/w;this.out=nearest(support,...this.xi)[2];return[x-com[0],z-com[1]]}
}

/* ------------------------------------------------ soft tissue ------------------------------------------------ */
/** A tissue mass hung from the skeleton. f: natural frequency (Hz), zeta: damping ratio, lim: stretch (m) at which
 *  collagen has doubled the stiffness. The bind shape already carries its own upright weight, so only the change in
 *  gravity direction counts. Offsets are in the segment's frame (model axes). */
export class Tissue{
 constructor(){this.o=new V();this.v=new V();this.p=new V();this.pv=new V();this.n=0;this.a=new V()}
 step(dt,anchor,q,f,zeta,lim){if(dt<=0)return this.o;const v=_a.subVectors(anchor,this.p).divideScalar(dt),jump=this.n&&v.length()>12;
  if(!this.n||jump){this.p.copy(anchor);this.pv.set(0,0,0);this.n=1;if(jump){this.v.set(0,0,0)}return this.o}
  _b.subVectors(v,this.pv).divideScalar(dt).clampLength(0,80);this.a.lerp(_b,1-Math.exp(-dt/.012));this.p.copy(anchor);this.pv.copy(v);
  const qi=_q.copy(q).invert(),g=_c.set(0,-G,0).sub(this.a).applyQuaternion(qi);g.y+=G; // real minus upright, in the segment frame
  const w=2*Math.PI*f,c=2*zeta*w,n=Math.max(1,Math.ceil(dt/.003)),h=dt/n;
  for(let i=0;i<n;i++){const s=w*w*(1+this.o.lengthSq()/(lim*lim));this.v.addScaledVector(g,h).addScaledVector(this.o,-s*h).multiplyScalar(1/(1+c*h));this.o.addScaledVector(this.v,h)}return this.o}
}

/* ------------------------------------------------ hair ------------------------------------------------ */
/** Guide strands simulated in the world. rest: Float32Array of G*(K+1)*3 points in the head's bind space (model units). */
export class Strands{
 constructor(rest,count,K,o){this.rest=rest;this.n=count;this.K=K;this.o=o;const N=count*(K+1);this.x=new Float32Array(N*3);this.p=new Float32Array(N*3);this.len=new Float32Array(N);this.lim=[new Float32Array(N),new Float32Array(N)];this.disp=new Float32Array(N*4);this.ready=false}
 /** head/torso: matrices bind space -> world. ell: ellipsoids {c,r,k} in bind space, k=0 head, 1 torso. */
 step(dt,mats,ell,scale){const{n,K,x,p,rest,o}=this,N=n*(K+1),M=mats[0].elements,inv=mats.map(m=>m.clone().invert().elements);
  const T=(e,a,i,out)=>{const X=a[i],Y=a[i+1],Z=a[i+2];out[0]=e[0]*X+e[4]*Y+e[8]*Z+e[12];out[1]=e[1]*X+e[5]*Y+e[9]*Z+e[13];out[2]=e[2]*X+e[6]*Y+e[10]*Z+e[14]},t=[0,0,0],u=[0,0,0];
  T(M,rest,0,t);const jump=this.ready&&Math.hypot(t[0]-x[0],t[1]-x[1],t[2]-x[2])>.5;
  if(!this.ready||jump){for(let i=0;i<N;i++){T(M,rest,i*3,t);x.set(t,i*3);p.set(t,i*3)}
   for(let i=0;i<N;i++){if(i%(K+1))this.len[i]=Math.hypot(rest[i*3]-rest[i*3-3],rest[i*3+1]-rest[i*3-2],rest[i*3+2]-rest[i*3-1])*scale;ell.forEach((E,k)=>{{const q=Math.hypot((rest[i*3]-E.c.x)/E.r.x,(rest[i*3+1]-E.c.y)/E.r.y,(rest[i*3+2]-E.c.z)/E.r.z);this.lim[k][i]=k==0&&q<1.25?q*.99:Math.min(1.02,q)}})}this.ready=true;this.disp.fill(0);this.M0=mats[0].clone();return}
  const sub=Math.max(2,Math.ceil(dt/.0045)),h=dt/sub,M0=this.M0.elements,drag=Math.exp(-o.drag*h),rub=Math.exp(-(o.rub??6)*h),sx=1/scale;
  // drag: still air. rub: strands sliding over each other and the scalp, which damps motion relative to the root
  // the style is what hair settles to upright: part of the weight is already carried by its set
  const gx=-o.set*M[4]*sx*G,gy=-o.set*M[5]*sx*G,gz=-o.set*M[6]*sx*G;
  for(let s=1;s<=sub;s++){const f=s/sub,L=new Array(16);for(let k=0;k<16;k++)L[k]=M0[k]+(M[k]-M0[k])*f;
   for(let g=0;g<n;g++){const b=g*(K+1);
    for(let k=0;k<=K;k++){const i=(b+k)*3;T(L,rest,i,t);if(k<2){p[i]=x[i];p[i+1]=x[i+1];p[i+2]=x[i+2];x[i]=t[0];x[i+1]=t[1];x[i+2]=t[2];continue}
     const q=1-k/K,S=o.stiff*(1+5*q*q*q),a=S*h*h/(1+S*h*h);for(let d=0;d<3;d++){const vr=x[b*3+d]-p[b*3+d],vel=vr*drag+(x[i+d]-p[i+d]-vr)*drag*rub;p[i+d]=x[i+d];x[i+d]+=vel+((d==1?-G:0)-(d==0?gx:d==1?gy:gz))*h*h;x[i+d]+=(t[d]-x[i+d])*a}}
    for(let it=0;it<2;it++)for(let k=2;k<=K;k++){const i=(b+k)*3,j=i-3,dx=x[i]-x[j],dy=x[i+1]-x[j+1],dz=x[i+2]-x[j+2],l=Math.hypot(dx,dy,dz)||1e-6,wj=k==2?0:.5,e=(l-this.len[b+k])/l;const c=e*(1-wj),w=e*wj;x[i]-=dx*c;x[i+1]-=dy*c;x[i+2]-=dz*c;x[j]+=dx*w;x[j+1]+=dy*w;x[j+2]+=dz*w}
    for(let k=2;k<=K;k++){const i=(b+k)*3;for(let e=0;e<ell.length;e++){const E=ell[e],lm=this.lim[e][b+k];T(inv[E.k],x,i,u);const ux=(u[0]-E.c.x)/E.r.x,uy=(u[1]-E.c.y)/E.r.y,uz=(u[2]-E.c.z)/E.r.z,l=Math.hypot(ux,uy,uz);if(l>=lm||l<1e-5)continue;const m=lm/l;u[0]=E.c.x+ux*m*E.r.x;u[1]=E.c.y+uy*m*E.r.y;u[2]=E.c.z+uz*m*E.r.z;T(mats[E.k].elements,u,0,t);for(let d=0;d<3;d++){const mv=t[d]-x[i+d];x[i+d]=t[d];p[i+d]+=mv*.7+(x[i+d]-p[i+d]-mv*.7)*.12}}
     if(x[i+1]<.004){x[i+1]=.004;p[i]+=(x[i]-p[i])*.5;p[i+2]+=(x[i+2]-p[i+2])*.5}}
   }}
  this.M0.copy(mats[0]);const D=this.disp;for(let i=0;i<N;i++){T(inv[0],x,i*3,u);D[i*4]=u[0]-rest[i*3];D[i*4+1]=u[1]-rest[i*3+1];D[i*4+2]=u[2]-rest[i*3+2]}}
}

/* ------------------------------------------------ cloth ------------------------------------------------ */
/** Tube of fabric, `ring` nodes around and rows+1 down. gsm: g/m², bend: 0 (silk) … 1 (leather). */
export class Cloth{
 constructor(ring,rows){this.R=ring;this.rows=rows;const N=this.N=ring*(rows+1);this.x=new Float32Array(N*3);this.p=new Float32Array(N*3);this.im=new Float32Array(N);this.C=[];this.ready=false;this.caps=null}
 id(r,a){const R=this.R;return r*R+((a%R)+R)%R}
 build(rest,gsm,bend){const{R,rows,N}=this,d=(i,j)=>Math.hypot(rest[i*3]-rest[j*3],rest[i*3+1]-rest[j*3+1],rest[i*3+2]-rest[j*3+2]);this.C=[];const add=(i,j,c)=>this.C.push([i,j,d(i,j),c]);let A=0;
  for(let r=0;r<=rows;r++)for(let a=0;a<R;a++){const i=this.id(r,a);add(i,this.id(r,a+1),1e-6);if(r<rows){add(i,this.id(r+1,a),1e-8);add(i,this.id(r+1,a+1),4e-4);add(i,this.id(r+1,a-1),4e-4);A+=d(i,this.id(r,a+1))*d(i,this.id(r+1,a))}
    const stiff=.15/Math.pow(200,bend);add(i,this.id(r,a+2),stiff);if(r+2<=rows)add(i,this.id(r+2,a),stiff)}
  this.area=A/N;this.m=A*gsm/1000/N;this.mass=A*gsm/1000;for(let i=0;i<N;i++)this.im[i]=i<R?0:1/this.m;this.n=new Float32Array(N*3);this.restSet=true}
 /** goal: skinned positions (rows 0–3 are held at the hips); caps: [{a,b,r0,r1,q,side}] tapered capsules in the world.
  *  With q (the leg's turn from the bind pose) and side (+1 left, -1 right), fabric that has slipped to the wrong side of a leg is led back round it. */
 step(dt,goal,caps,mu=.35){const{R,rows,N,x,p,im,C}=this;let far=0;for(let k=0;k<3;k++)far=Math.max(far,Math.abs(goal[k]-x[k]));
  const wind=[0,0,0];if(this.ready&&far<.5)for(let k=0;k<3;k++)wind[k]=dt>0?.5*(goal[k]-this.g0[k])/dt:0; // air near the body is carried along with it
  if(!this.ready||far>.5){x.set(goal);p.set(goal);this.g0=goal.slice();this.caps=caps.map(c=>({a:c.a.clone(),b:c.b.clone()}));this.ready=true}
  const sub=Math.max(3,Math.ceil(dt/.0032)),h=dt/sub,ih2=1/(h*h),g0=this.g0,nr=this.n;
  for(let r=0;r<=rows;r++)for(let a=0;a<R;a++){const i=this.id(r,a)*3,l=this.id(r,a-1)*3,q=this.id(r,a+1)*3,u=this.id(Math.max(0,r-1),a)*3,d=this.id(Math.min(rows,r+1),a)*3;const ax=x[q]-x[l],ay=x[q+1]-x[l+1],az=x[q+2]-x[l+2],bx=x[d]-x[u],by=x[d+1]-x[u+1],bz=x[d+2]-x[u+2];let nx=ay*bz-az*by,ny=az*bx-ax*bz,nz=ax*by-ay*bx;const L=Math.hypot(nx,ny,nz)||1;nr[i]=nx/L;nr[i+1]=ny/L;nr[i+2]=nz/L}
  const drag=.5*1.2*1.3*this.area/this.m*h; // ½ρ·Cd·A/m, against the still air
  for(let s=1;s<=sub;s++){const f=s/sub,cc=caps.map((c,k)=>({a:_a.lerpVectors(this.caps[k].a,c.a,f).clone(),e:_b.lerpVectors(this.caps[k].b,c.b,f).clone(),r0:c.r0,r1:c.r1,q:c.q,side:c.side}));for(const c of cc){c.e.sub(c.a);c.L=c.e.lengthSq()||1e-6}
   for(let i=0;i<N;i++){const j=i*3;if(!im[i]){for(let d=0;d<3;d++){p[j+d]=x[j+d];x[j+d]=g0[j+d]+(goal[j+d]-g0[j+d])*f}continue}
    let vx=(x[j]-p[j])/h,vy=(x[j+1]-p[j+1])/h,vz=(x[j+2]-p[j+2])/h;const vn=(vx-wind[0])*nr[j]+(vy-wind[1])*nr[j+1]+(vz-wind[2])*nr[j+2],k=vn-vn/(1+drag*Math.abs(vn));vx-=nr[j]*k;vy-=nr[j+1]*k;vz-=nr[j+2]*k;const c=1-.6*h;p[j]=x[j];p[j+1]=x[j+1];p[j+2]=x[j+2];
    x[j]+=vx*c*h;x[j+1]+=(vy*c-G*h)*h;x[j+2]+=vz*c*h;const r=i/R|0;if(r<4){const w=1-Math.exp(-h*[0,900,260,60][r]);for(let d=0;d<3;d++)x[j+d]+=(g0[j+d]+(goal[j+d]-g0[j+d])*f-x[j+d])*w}}
   for(const[i,j,L,co]of C){const wi=im[i],wj=im[j],w=wi+wj;if(!w)continue;const a=i*3,b=j*3,dx=x[a]-x[b],dy=x[a+1]-x[b+1],dz=x[a+2]-x[b+2],l=Math.hypot(dx,dy,dz)||1e-6,k=(l-L)/l/(w+co*ih2);x[a]-=dx*k*wi;x[a+1]-=dy*k*wi;x[a+2]-=dz*k*wi;x[b]+=dx*k*wj;x[b+1]+=dy*k*wj;x[b+2]+=dz*k*wj}
   for(let i=R;i<N;i++){const j=i*3;for(const c of cc){const ex=x[j]-c.a.x,ey=x[j+1]-c.a.y,ez=x[j+2]-c.a.z,t=clamp((ex*c.e.x+ey*c.e.y+ez*c.e.z)/c.L,0,1),r=c.r0+(c.r1-c.r0)*t,dx=ex-c.e.x*t,dy=ey-c.e.y*t,dz=ez-c.e.z*t,l=Math.hypot(dx,dy,dz);
     if(c.q){const th=(i%R)/R*2*Math.PI,s=Math.sin(th);if(s*c.side>-.2&&t>0&&t<1&&l<.3){_d.set(s,0,Math.cos(th)).applyQuaternion(c.q);const w=dx*_d.x+dy*_d.y+dz*_d.z;if(w<0){const m=Math.min(.02,(r-w)*.3);x[j]+=_d.x*m;x[j+1]+=_d.y*m;x[j+2]+=_d.z*m;p[j]+=_d.x*m;p[j+1]+=_d.y*m;p[j+2]+=_d.z*m;continue}}}
     if(l>=r||l<1e-6)continue;const m=(r-l)/l;x[j]+=dx*m;x[j+1]+=dy*m;x[j+2]+=dz*m;
     // Coulomb: friction can cancel at most mu times the depth it was pushed out
     let tx=x[j]-p[j],ty=x[j+1]-p[j+1],tz=x[j+2]-p[j+2];const nn=(tx*dx+ty*dy+tz*dz)/(l*l);tx-=dx*nn;ty-=dy*nn;tz-=dz*nn;const T=Math.hypot(tx,ty,tz)||1e-9,k=Math.min(1,mu*(r-l)/T);p[j]+=tx*k;p[j+1]+=ty*k;p[j+2]+=tz*k}
    if(x[j+1]<.004){x[j+1]=.004;p[j]+=(x[j]-p[j])*.6;p[j+2]+=(x[j+2]-p[j+2])*.6}}}
  g0.set(goal);caps.forEach((c,k)=>{this.caps[k].a.copy(c.a);this.caps[k].b.copy(c.b)})}
}

/* ------------------------------------------------ locomotion and breathing ------------------------------------------------ */
/** Two-link leg: returns knee position for hip A, ankle C, lengths l1,l2 and the direction the knee points. Moves C into reach. */
export function legIK(A,C,l1,l2,pole,K=new V()){const d=_a.subVectors(C,A);let L=d.length();const mx=(l1+l2)*.9995,mn=Math.abs(l1-l2)*1.05+.01;if(L>mx||L<mn){const n=clamp(L,mn,mx);d.multiplyScalar(n/L);C.copy(A).add(d);L=n}d.divideScalar(L);
 const x=(l1*l1-l2*l2+L*L)/(2*L),y=Math.sqrt(Math.max(0,l1*l1-x*x));_b.copy(pole).addScaledVector(d,-pole.dot(d)).normalize();return K.copy(A).addScaledVector(d,x).addScaledVector(_b,y)}
/** Oxygen cost of level gait, ml/kg/min (ACSM): walking below 2 m/s, running above. */
export const vo2=v=>3.5+(v<2?6*v:12*v);
/** Breathing with a lag: effort raises both rate and depth, and it takes a minute or so to recover. */
export class Breath{constructor(){this.need=3.5;this.ph=0;this.out=0}
 step(dt,demand){this.need+=(demand-this.need)*(1-Math.exp(-dt/(demand>this.need?22:40)));const e=clamp((this.need-3.5)/42,0,1);this.rate=14+30*e;this.depth=1+2.2*Math.sqrt(e);this.ph=(this.ph+dt*this.rate/60)%1;
  // breathing in takes about 40% of a resting cycle, breathing out the rest
  const i=.4+.1*e,p=this.ph;this.out=(p<i?.5-.5*Math.cos(Math.PI*p/i):.5+.5*Math.cos(Math.PI*(p-i)/(1-i)))*this.depth;return this.out}}
