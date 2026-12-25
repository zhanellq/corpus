/* Numerical checks of physics.js against known mechanics and anatomy, on the real body.
 * usage (from the repository root, after `npm i three@0.170.0`):  node tools/test-physics.mjs [-v] */
import * as THREE from 'three';
import fs from 'node:fs';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {Rig,SEG,PARENT,Balance,Tissue,Cloth,Strands,hull,nearest,legIK,Breath,vo2,G} from '../physics.js';
globalThis.self=globalThis;
const V=THREE.Vector3,Q=THREE.Quaternion,verbose=process.argv.includes('-v');let bad=0;
const check=(name,ok,info='')=>{if(!ok)bad++;console.log((ok?'ok   ':'FAIL ')+name+(info?'  ['+info+']':''))};
const root=new URL('..',import.meta.url),buf=Buffer.from(JSON.parse(fs.readFileSync(new URL('human.json',root))).glb,'base64');
const D=JSON.parse(fs.readFileSync(new URL('shapes.json',root)));
const gltf=await new Promise((r,j)=>new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),'',r,j));
const nm=b=>b.name.replace(/^mixamorig:?/,'');let body;gltf.scene.traverse(o=>{if(o.isSkinnedMesh&&o.name=='Body')body=o});
const bones=body.skeleton.bones,by=Object.fromEntries(bones.map(b=>[nm(b),b])),g=body.geometry,n=g.attributes.position.count,P=new Float32Array(n*3);
for(let i=0;i<n;i++)for(let k=0;k<3;k++)P[i*3+k]=g.attributes.position.getComponent(i,k);
const segOf=b=>{while(b&&b.isBone){const i=SEG.indexOf(nm(b));if(i>=0)return i;b=b.parent}return 0},bs=bones.map(segOf),seg=new Int32Array(n);
for(let i=0;i<n;i++){let w=-1;for(let k=0;k<4;k++){const x=g.attributes.skinWeight.getComponent(i,k);if(x>w){w=x;seg[i]=bs[g.attributes.skinIndex.getComponent(i,k)]}}}
const J={},bindQ={};bones.forEach((b,k)=>{const m=body.skeleton.boneInverses[k].clone().invert();J[nm(b)]=new V().setFromMatrixPosition(m);bindQ[nm(b)]=new Q().setFromRotationMatrix(m).normalize()});
const person={male:.5,age:25,muscle:.5},make=()=>new Rig(P,g.index.array,seg,J,person,.01);

/* body composition */
const t0=performance.now(),R=make(),c=R.comp;
if(verbose){console.log('build',(performance.now()-t0).toFixed(0)+' ms');SEG.forEach((s,i)=>console.log(s.padEnd(13),c.segments[i].mass.toFixed(2),'kg',(c.segments[i].mass/c.mass*100).toFixed(1)+'%','r',R.B[i].r0.toFixed(3),R.B[i].r1.toFixed(3),'pts',R.B[i].pts.length))}
let exact=0;{const I=g.index.array,a=new V(),b=new V(),d=new V();for(let t=0;t<I.length;t+=3){a.fromArray(P,I[t]*3);b.fromArray(P,I[t+1]*3);d.fromArray(P,I[t+2]*3);exact+=a.dot(b.cross(d))/6}}
check('volume integral matches the divergence theorem',Math.abs(c.volume*1000/exact-1)<.03,`${c.volume.toFixed(1)} L vs ${(exact/1000).toFixed(1)} L`);
check('mass and density are human',c.mass>50&&c.mass<85&&c.density>.95&&c.density<1.08,`${c.mass.toFixed(1)} kg, BMI ${c.bmi.toFixed(1)}, fat ${(c.fat*100).toFixed(0)}%, ${c.density.toFixed(3)} g/cm3`);
const frac=re=>SEG.reduce((s,x,i)=>s+(re.test(x)?c.segments[i].mass:0),0)/c.mass*100;
const FR=[['head and neck',/Head|Neck/,6,10],['trunk',/Hips|Spine/,40,54],['one thigh',/LeftUpLeg/,9,15],['one shank',/LeftLeg/,3.4,6],['one foot',/LeftFoot/,.9,2],['one upper arm with deltoid',/LeftArm/,1.8,4],['one forearm',/LeftForeArm/,1.1,2.2],['one hand',/LeftHand/,.4,.9]];
for(const[l,re,a,b]of FR){const f=frac(re);check('segment mass: '+l,f>=a&&f<=b,f.toFixed(1)+'% of body')}
const H=c.height,com=c.segments.reduce((s,x)=>s+x.com.y*x.mass,0)/c.mass/100;check('centre of mass at 53–59% of height',com/H>.53&&com/H<.59,(com/H*100).toFixed(1)+'%');

/* poses */
const holder=new THREE.Group();holder.add(gltf.scene);holder.scale.setScalar(.01);holder.updateMatrixWorld(true);
const pose=()=>{holder.updateMatrixWorld(true);return SEG.map(s=>({o:by[s].getWorldPosition(new V()),q:by[s].getWorldQuaternion(new Q()).multiply(bindQ[s].clone().invert())}))};
const mixer=new THREE.AnimationMixer(gltf.scene),setPose=(name,t)=>{mixer.stopAllAction();const a=mixer.clipAction(gltf.animations.find(x=>x.name==name));a.play();mixer.setTime(t)};
const load=(r,p)=>{r.target(p,true);r.begin(0)};
/* the recorded human movement must lie inside the joint limits */
{const worst={};let all=0,out=0;for(const a of gltf.animations)for(let t=0;t<a.duration;t+=Math.max(.1,a.duration/60)){setPose(a.name,t);load(R,pose());for(const j of R.J){const v=R.violation(j);all++;if(v>12)out++;if(!(worst[j.c.name]?.v>v))worst[j.c.name]={v,a:a.name,t:+t.toFixed(2)}}}
 const w=Object.entries(worst).sort((a,b)=>b[1].v-a[1].v);if(verbose)for(const[k,x]of w)console.log('  ',k,x.v.toFixed(1),x.a,x.t);check('recorded human motion fits the joint ranges (99.5% within 12°)',out/all<.005,`${(100-out/all*100).toFixed(2)}%, worst ${w[0][0]} ${w[0][1].v.toFixed(1)}° in ${w[0][1].a}`)}

/* free flight: gravity only, no floor */
setPose('dance',5);{const r=make(),p=pose();for(const x of p)x.o.y+=50;load(r,p);r.setTone(0);r.B.forEach((b,i)=>b.w.set(Math.sin(i),Math.cos(i*2),.5));r.slackPairs();r.step(1/60);
 const a=r.momentum(),x0=r.com();for(let i=0;i<60;i++)r.step(1/60);const b=r.momentum(),x1=r.com();
 check('free fall is g t²/2',Math.abs((x0.y-x1.y)-(-a.p.y/r.mass+G/2))<.03,`${(x0.y-x1.y).toFixed(3)} m`);
 check('linear momentum is conserved sideways',Math.hypot(b.p.x-a.p.x,b.p.z-a.p.z)<.05*r.mass);
 check('angular momentum is conserved',a.L.distanceTo(b.L)<.12*a.L.length()+.05,`${a.L.length().toFixed(2)} -> ${b.L.length().toFixed(2)} kg m²/s`);
 check('joints hold together in flight',r.gap()<.003,(r.gap()*1000).toFixed(2)+' mm')}
/* collapse from standing */
for(const[clip,t]of[['idle',0],['dance',7],['run',.2]]){setPose(clip,t);const r=make(),p=pose();{load(r,p);const lo=Math.min(...r.B.flatMap(b=>b.pts.map(q=>q.r.clone().applyQuaternion(b.q).y+b.x.y)));for(const x of p)x.o.y-=lo} // stand on the floor
 load(r,p);r.setTone(0);const h0=r.com().y;let gap=0,vio=0,time=0,E=r.kinetic()+r.potential(),up=0,tm=0;
 for(let i=0;i<360;i++){const s=performance.now();r.step(1/60);tm+=performance.now()-s;const e=r.kinetic()+r.potential();if(verbose&&e-E>4)console.log('  +E',i,(e-E).toFixed(1),r.J.map(j=>[j.c.name,r.violation(j)]).filter(x=>x[1]>2).map(x=>x[0]+x[1].toFixed(0)).join());up=Math.max(up,e-E);E=e;gap=Math.max(gap,r.gap());if(!time&&r.get('Head').x.y<.35)time=i/60;for(const j of r.J){const v=r.violation(j);if(v>12&&verbose)console.log('   ',i,j.c.name,v.toFixed(0),'w',j.c.w.length().toFixed(0));vio=Math.max(vio,v)}}
 const low=Math.min(...r.B.flatMap(b=>b.pts.map(p=>p.r.clone().applyQuaternion(b.q).y+b.x.y)));
 if(verbose)console.log(clip,'h',r.com().y.toFixed(2),'KE',r.kinetic().toFixed(3),'gap',gap,'vio',vio,'time',time,'up',up,'low',low,'ms',tm/360);
 check(clip+': limp body falls and comes to rest',r.com().y<.28&&r.kinetic()<1.5&&time>.35&&time<1.6,`down in ${time.toFixed(2)} s, rests at ${(r.com().y*100).toFixed(0)} cm, ${r.kinetic().toFixed(2)} J`);
 check(clip+': no energy appears from nowhere',up<6,up.toFixed(1)+' J');check(clip+': joints hold and stay in range',gap<.012&&vio<9,`${(gap*1000).toFixed(1)} mm, ${vio.toFixed(1)}°`);check(clip+': floor holds',low>-.02,(low*100).toFixed(1)+' cm')}
/* muscles hold a posture against gravity on a fixed pelvis */
{
 setPose('zombie',1);const r=make(),p=pose();load(r,p);r.setKinematic(['Hips','UpLeg','Leg','Foot']);r.setTone(1);for(let i=0;i<120;i++){r.target(p);r.step(1/60)}let e=0,w='';for(const b of r.B){const a=b.q.angleTo(b.kq1)*180/Math.PI;if(a>e){e=a;w=b.name}}check('muscles hold a raised-arm posture',e<6,`${w} ${e.toFixed(1)}° off`);
 const s=make();load(s,p);s.setKinematic(['Hips','UpLeg','Leg','Foot']);s.setTone(1);const hand=s.get('LeftHand'),gr=s.grab(hand,hand.x.clone(),3000);gr.to.y-=.25;for(let i=0;i<60;i++){s.target(p);s.step(1/60)}check('a strong pull overpowers the arm',hand.x.y<hand.k1.y-.08&&gr.force>30,`${gr.force.toFixed(0)} N`)}
/* balance */
{const feet=hull([[-.15,-.08],[-.05,-.08],[.15,-.08],[.05,-.08],[-.15,.17],[.15,.17]]),run=v=>{const b=new Balance();b.v.set(0,0,v);let z=0,mx=0,out=0;for(let i=0;i<300;i++){z+=b.step(1/60,[0,z],[0,0],feet,.95)[1];mx=Math.max(mx,z);out=Math.max(out,b.out);if(z>1)break}return{z,mx,out}};
 const a=run(.3),b=run(.9);check('small push is absorbed by the ankles',Math.abs(a.z)<.01&&a.out==0,`sway ${(a.mx*100).toFixed(1)} cm`);check('large push takes the capture point outside the feet',b.out>.05);
 check('hull distance',nearest(feet,0,0)[2]==0&&Math.abs(nearest(feet,0,.27)[2]-.1)<1e-9)}
/* soft tissue */
{const t=new Tissue(),q=new Q(),a=new V();for(let i=0;i<600;i++)t.step(1/60,a,q,4,.2,.03);check('tissue at rest upright does not move',t.o.length()<1e-6);q.setFromAxisAngle(new V(1,0,0),Math.PI/2);for(let i=0;i<900;i++)t.step(1/60,a,q,4,.2,.03);const w=t.o.clone().applyQuaternion(q);check('lying down, tissue settles by gravity',w.y<-.004&&w.y>-.05,`${(w.y*100).toFixed(1)} cm`)}
/* cloth and hair */
{const R2=32,rows=14,cl=new Cloth(R2,rows),rest=new Float32Array(R2*(rows+1)*3);for(let r=0;r<=rows;r++)for(let a=0;a<R2;a++){const th=a/R2*6.28318,i=(r*R2+a)*3,rr=.15+.012*r;rest[i]=Math.sin(th)*rr;rest[i+1]=1-.04*r;rest[i+2]=Math.cos(th)*rr}
 cl.build(rest,200,.3);const cap=[{a:new V(.09,.95,0),b:new V(.09,.5,0),r0:.055,r1:.05}],s=performance.now();for(let i=0;i<240;i++)cl.step(1/60,rest,cap);const ms=(performance.now()-s)/240;let st=0;for(const[i,j,L,co]of cl.C)if(co<1e-5){const d=Math.hypot(cl.x[i*3]-cl.x[j*3],cl.x[i*3+1]-cl.x[j*3+1],cl.x[i*3+2]-cl.x[j*3+2]);st=Math.max(st,d/L-1)}
 let mv=0;for(let i=0;i<cl.N*3;i++)mv=Math.max(mv,Math.abs(cl.x[i]-cl.p[i]));check('cloth hangs still without stretching',st<.06&&mv<2e-3&&cl.x.every(Number.isFinite),`stretch ${(st*100).toFixed(1)}%, ${cl.mass.toFixed(2)} kg, ${ms.toFixed(1)} ms/frame`)}
{const K=12,n=150,rest=new Float32Array(n*(K+1)*3);for(let g=0;g<n;g++)for(let k=0;k<=K;k++){const i=(g*(K+1)+k)*3;rest[i]=9+g*.01;rest[i+1]=160-k*2;rest[i+2]=0}const s=new Strands(rest,n,K,{stiff:6,drag:2,set:.2}),M=new THREE.Matrix4().makeScale(.01,.01,.01),ell=[{c:new V(0,165,0),r:new V(8,11,9),k:0}];const t=performance.now();
 const M2=new THREE.Matrix4().makeRotationZ(Math.PI/2).setPosition(0,1.2,0).multiply(M);for(let i=0;i<300;i++)s.step(1/60,[M2,M2],ell,.01);const i=K*3,dy=s.x[i+1]-s.x[0+1];check('long hair falls when the head tips sideways',dy<-.1&&s.x.every(Number.isFinite),`tip hangs ${(dy*100).toFixed(0)} cm below the root, ${((performance.now()-t)/300).toFixed(1)} ms/frame`)}
{const A=new V(0,1,0),C=new V(0,.2,.1),K=legIK(A,C,.42,.42,new V(0,0,1));check('leg IK keeps bone lengths',Math.abs(K.distanceTo(A)-.42)<1e-9&&Math.abs(K.distanceTo(C)-.42)<1e-9&&K.z>0)}
{const b=new Breath();for(let i=0;i<6000;i++)b.step(1/60,3.5);const r0=b.rate;for(let i=0;i<6000;i++)b.step(1/60,vo2(3.3));check('running breathes faster than standing',r0<16&&b.rate>32,`${r0.toFixed(0)} -> ${b.rate.toFixed(0)} per minute`)}
console.log(bad?`\n${bad} failed`:'\nall passed');process.exit(bad?1:0);
