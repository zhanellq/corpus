// Build CORPUS human: MakeHuman hm08 base mesh + Mixamo-named skeleton + shape targets.
// usage: node buildhuman.mjs <mhRepoData> <mpfbDir> <ybot.glb> <outDir>
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';

globalThis.FileReader=class{readAsArrayBuffer(b){b.arrayBuffer().then(r=>{this.result=r;this.onloadend&&this.onloadend()})}readAsDataURL(b){b.arrayBuffer().then(r=>{this.result='data:'+(b.type||'application/octet-stream')+';base64,'+Buffer.from(r).toString('base64');this.onloadend&&this.onloadend()})}};

const [DATA,MPFB,YBOT,OUT]=process.argv.slice(2);
const V3=THREE.Vector3,Q=THREE.Quaternion;
const CM=10; // MakeHuman decimetres -> centimetres

/* ---------- base mesh ---------- */
function parseObj(p){const V=[],VT=[],F=[];let g=null;
 for(const l of fs.readFileSync(p,'utf8').split('\n')){
  if(l.startsWith('v ')){const a=l.split(/\s+/);V.push([+a[1],+a[2],+a[3]])}
  else if(l.startsWith('vt ')){const a=l.split(/\s+/);VT.push([+a[1],+a[2]])}
  else if(l.startsWith('g ')){g=l.split(/\s+/)[1]}
  else if(l.startsWith('f ')){const c=l.trim().split(/\s+/).slice(1).map(t=>{const s=t.split('/');return[+s[0]-1,s[1]?+s[1]-1:-1]});F.push({g,c})}}
 return{V,VT,F}}
const base=parseObj(path.join(DATA,'3dobjs/base.obj'));
const N=base.V.length;
const groupVerts={};for(const f of base.F){(groupVerts[f.g]??=new Set());for(const[v]of f.c)groupVerts[f.g].add(v)}
console.log('base verts',N,'faces',base.F.length);

/* ---------- rig ---------- */
const rig=JSON.parse(fs.readFileSync(path.join(MPFB,'rig.mixamo.json'),'utf8')).bones;
const vsetOf=e=>e.strategy==='CUBE'?[...groupVerts[e.cube_name]]:e.vertex_indices;
const JOINTS={}; // name -> orig vertex indices
const PARENT={};
for(const[k,b]of Object.entries(rig)){const n=k.replace('mixamorig:','');JOINTS[n]=vsetOf(b.head);PARENT[n]=b.parent?b.parent.replace('mixamorig:',''):null;JOINTS[n+'#tail']=vsetOf(b.tail)}
JOINTS.HeadTop_End=JOINTS['Head#tail'];PARENT.HeadTop_End='Head';
JOINTS.LeftEye=[...groupVerts['joint-l-eye']];PARENT.LeftEye='Head';
JOINTS.RightEye=[...groupVerts['joint-r-eye']];PARENT.RightEye='Head';
const BONES=Object.keys(PARENT);
// order parents before children
const order=[];const seen=new Set();const visit=n=>{if(seen.has(n))return;if(PARENT[n])visit(PARENT[n]);seen.add(n);order.push(n)};BONES.forEach(visit);

/* ---------- which orig vertices we keep ---------- */
const keep=new Set(groupVerts.body);
for(const k of Object.keys(JOINTS))for(const v of JOINTS[k])keep.add(v);
const lashGroups=Object.keys(groupVerts).filter(g=>/helper-[lr]-eyelashes/.test(g));
for(const g of lashGroups)for(const v of groupVerts[g])keep.add(v);
const mouthGroups=['helper-upper-teeth','helper-lower-teeth','helper-tongue'];for(const g of mouthGroups)for(const v of groupVerts[g])keep.add(v);
// eye proxy refs
function parseMhclo(p){const L=fs.readFileSync(p,'utf8').split('\n');const sc={};const refs=[];let inV=false;
 for(const l of L){const a=l.trim().split(/\s+/);if(!inV){if(/_scale$/.test(a[0]))sc[a[0][0]]=[+a[1],+a[2],+a[3]];if(a[0]==='verts'){inV=true}continue}
  if(a.length===9)refs.push(a.map(Number));else if(a.length===1&&a[0]!==''&&!isNaN(+a[0]))refs.push([+a[0],+a[0],+a[0],1,0,0,0,0,0]);else if(a[0]&&isNaN(+a[0]))break}
 return{sc,refs}}
const eyeC=parseMhclo(path.join(DATA,'eyes/high-poly/high-poly.mhclo'));
const eyeObj=parseObj(path.join(DATA,'eyes/high-poly/high-poly.obj'));
console.log('eye refs',eyeC.refs.length,'eye verts',eyeObj.V.length,'scales',eyeC.sc);
for(const r of eyeC.refs)for(let k=0;k<3;k++)keep.add(r[k]);
for(const ax of 'xyz')for(const v of eyeC.sc[ax].slice(0,2))keep.add(v);
const kept=[...keep].sort((a,b)=>a-b);const cIdx=new Int32Array(N).fill(-1);kept.forEach((v,i)=>cIdx[v]=i);
const NC=kept.length;console.log('kept verts',NC);

/* ---------- targets ---------- */
const TDIR=path.join(DATA,'targets');
const tcache=new Map();
function readTarget(rel){if(tcache.has(rel))return tcache.get(rel);const p=path.join(TDIR,rel+'.target');if(!fs.existsSync(p)){tcache.set(rel,null);return null}
 const m=new Map();for(const l of fs.readFileSync(p,'utf8').split('\n')){if(!l||l[0]==='#')continue;const a=l.trim().split(/\s+/);if(a.length<4)continue;const v=+a[0];if(cIdx[v]<0)continue;m.set(cIdx[v],[+a[1]*CM,+a[2]*CM,+a[3]*CM])}
 tcache.set(rel,m);return m}
function combine(list){ // [[rel,weight]] -> map
 const m=new Map();for(const[rel,w]of list){const t=readTarget(rel);if(!t)throw new Error('missing '+rel);for(const[i,d]of t){const o=m.get(i)||[0,0,0];o[0]+=d[0]*w;o[1]+=d[1]*w;o[2]+=d[2]*w;m.set(i,o)}}return m}
const TARGETS=[];const tid=new Map();
function addTarget(key,map){if(tid.has(key))return tid.get(key);if(!map||!map.size){tid.set(key,-1);return -1}
 const ent=[...map].filter(([,d])=>Math.abs(d[0])+Math.abs(d[1])+Math.abs(d[2])>1e-4);
 let mx=0;for(const[,d]of ent)for(const x of d)mx=Math.max(mx,Math.abs(x));
 const idx=new Uint16Array(ent.length),q=new Int16Array(ent.length*3),s=mx/32767||1;
 let maxLen=0;ent.forEach(([i,d],k)=>{idx[k]=i;for(let j=0;j<3;j++)q[k*3+j]=Math.round(d[j]/s);maxLen=Math.max(maxLen,Math.hypot(...d))});
 const id=TARGETS.length;TARGETS.push({key,idx:Buffer.from(idx.buffer).toString('base64'),d:Buffer.from(q.buffer).toString('base64'),s,n:ent.length,max:+maxLen.toFixed(4)});tid.set(key,id);return id}
const tgt=(rel)=>addTarget(rel,readTarget(rel));

// macros
const G=['female','male'],A=['young','old'],MU=['minmuscle','averagemuscle','maxmuscle'],WE=['minweight','averageweight','maxweight'];
const MACRO={universal:[],ethnic:[],height:[],breast:[]};
for(const g of G)for(const a of A){
 for(const m of MU)for(const w of WE){const id=tgt(`macrodetails/universal-${g}-${a}-${m}-${w}`);if(id>=0)MACRO.universal.push({g,a,m,w,id})}
 const eid=addTarget(`ethnic-${g}-${a}`,combine(['african','asian','caucasian'].map(r=>[`macrodetails/${r}-${g}-${a}`,1/3])));if(eid>=0)MACRO.ethnic.push({g,a,id:eid});
 for(const h of['minheight','maxheight']){const id=tgt(`macrodetails/height/${g}-${a}-averagemuscle-averageweight-${h}`);if(id>=0)MACRO.height.push({g,a,h,id})}
 for(const c of['mincup','maxcup']){const id=tgt(`breast/${g}-${a}-averagemuscle-averageweight-${c}-averagefirmness`);if(id>=0)MACRO.breast.push({g,a,c,id})}}

// modifier sliders. [id,label,group,section,targetBase,minSuffix,maxSuffix,lr]
const S=[];
const two=(id,label,grp,sec,t,lo,hi,lr,metric)=>S.push({id,label,grp,sec,t,lo,hi,lr,metric});
const one=(id,label,grp,sec,t,lr)=>S.push({id,label,grp,sec,t,one:1,lr});
// body
two('shoulders','Shoulder breadth','body','Torso','torso/torso-vshape','decr','incr',0,'shoulders');
two('torsolen','Torso length','body','Torso','torso/torso-scale-vert','decr','incr',0,'torso');
two('chestdepth','Chest depth','body','Torso','torso/torso-scale-depth','decr','incr');
two('pecs','Pectorals','body','Torso','torso/torso-muscle-pectoral','decr','incr');
two('belly','Belly','body','Torso','stomach/stomach-pregnant','decr','incr');
two('hips','Hip width','body','Torso','hip/hip-scale-horiz','decr','incr');
two('buttocks','Buttocks','body','Torso','buttocks/buttocks-volume','decr','incr');
two('necklen','Neck length','body','Neck','neck/neck-scale-vert','decr','incr',0,'neck');
two('neckw','Neck thickness','body','Neck','neck/neck-scale-horiz','decr','incr');
two('upperarm','Upper arm length','body','Arms and hands','armslegs/*-upperarm-scale-vert','decr','incr',1,'upperarm');
two('forearm','Forearm length','body','Arms and hands','armslegs/*-lowerarm-scale-vert','decr','incr',1,'forearm');
two('armmuscle','Arm muscle','body','Arms and hands','armslegs/*-upperarm-muscle','decr','incr',1);
two('hand','Hand size','body','Arms and hands','armslegs/*-hand-scale','decr','incr',1,'hand');
two('fingers','Finger length','body','Arms and hands','armslegs/*-hand-fingers-length','decr','incr',1);
two('thigh','Thigh length','body','Legs and feet','armslegs/upperlegs-height','decr','incr',0,'thigh');
two('shin','Shin length','body','Legs and feet','armslegs/lowerlegs-height','decr','incr',0,'shin');
two('thighfat','Thigh fullness','body','Legs and feet','armslegs/*-upperleg-fat','decr','incr',1);
two('calf','Calf muscle','body','Legs and feet','armslegs/*-lowerleg-muscle','decr','incr',1);
two('foot','Foot size','body','Legs and feet','armslegs/*-foot-scale','decr','incr',1,'foot');
// face
two('headw','Head width','face','Head','head/head-scale-horiz','decr','incr');
two('headh','Head height','face','Head','head/head-scale-vert','decr','incr');
two('headd','Head depth','face','Head','head/head-scale-depth','decr','incr');
two('facefat','Face fullness','face','Head','head/head-fat','decr','incr');
one('square','Square face','face','Head','head/head-square');
one('round','Round face','face','Head','head/head-round');
one('oval','Oval face','face','Head','head/head-oval');
two('foreh','Forehead height','face','Forehead and brows','forehead/forehead-scale-vert','decr','incr');
two('foreslope','Forehead slope','face','Forehead and brows','forehead/forehead-trans','backward','forward');
two('browh','Brow height','face','Forehead and brows','eyebrows/eyebrows-trans','down','up');
two('browridge','Brow ridge','face','Forehead and brows','eyebrows/eyebrows-trans','backward','forward');
two('browang','Brow angle','face','Forehead and brows','eyebrows/eyebrows-angle','down','up');
two('eyesize','Eye size','face','Eyes','eyes/*-eye-scale','decr','incr',1);
two('eyesp','Eye spacing','face','Eyes','eyes/*-eye-trans','in','out',1,'ipd');
two('eyeh','Eye height','face','Eyes','eyes/*-eye-trans','down','up',1);
two('eyetilt','Outer corner tilt','face','Eyes','eyes/*-eye-corner2','down','up',1);
two('eyefold','Inner eyelid fold','face','Eyes','eyes/*-eye-epicanthus','in','out',1);
two('eyebag','Under-eye bags','face','Eyes','eyes/*-eye-bag','decr','incr',1);
two('eyedepth','Eye depth','face','Eyes','eyes/*-eye-push1','in','out',1);
two('noselen','Nose length','face','Nose','nose/nose-scale-vert','decr','incr');
two('nosew','Nose width','face','Nose','nose/nose-scale-horiz','decr','incr');
two('noseproj','Nose projection','face','Nose','nose/nose-scale-depth','decr','incr');
two('hump','Bridge hump','face','Nose','nose/nose-hump','decr','incr');
two('nostril','Nostril width','face','Nose','nose/nose-nostrils-width','decr','incr');
two('tipw','Tip width','face','Nose','nose/nose-point-width','decr','incr');
two('tipang','Tip angle','face','Nose','nose/nose-point','down','up');
two('nosepos','Nose height','face','Nose','nose/nose-trans','down','up');
two('mouthw','Mouth width','face','Mouth','mouth/mouth-scale-horiz','decr','incr');
two('ulip','Upper lip fullness','face','Mouth','mouth/mouth-upperlip-volume','decr','incr');
two('llip','Lower lip fullness','face','Mouth','mouth/mouth-lowerlip-volume','decr','incr');
two('cupid','Cupid’s bow','face','Mouth','mouth/mouth-cupidsbow','decr','incr');
two('corners','Mouth corners','face','Mouth','mouth/mouth-angles','down','up');
two('mouthpos','Mouth height','face','Mouth','mouth/mouth-trans','down','up');
two('jaww','Jaw width','face','Jaw and chin','chin/chin-bones','decr','incr');
two('jawlen','Jaw length','face','Jaw and chin','chin/chin-jaw-drop','decr','incr');
two('chinproj','Chin projection','face','Jaw and chin','chin/chin-prominent','decr','incr');
two('chinw','Chin width','face','Jaw and chin','chin/chin-width','decr','incr');
two('chinh','Chin height','face','Jaw and chin','chin/chin-height','decr','incr');
two('underbite','Underbite','face','Jaw and chin','chin/chin-prognathism','decr','incr');
two('cleft','Chin cleft','face','Jaw and chin','chin/chin-cleft','decr','incr');
two('cheekb','Cheekbones','face','Cheeks','cheek/*-cheek-bones','decr','incr',1);
two('cheekv','Cheek fullness','face','Cheeks','cheek/*-cheek-volume','decr','incr',1);
two('cheekin','Cheek hollows','face','Cheeks','cheek/*-cheek-inner','decr','incr',1);
two('ears','Ear size','face','Ears','ears/*-ear-scale','decr','incr',1);
two('earflap','Ear protrusion','face','Ears','ears/*-ear-flap','decr','incr',1);
two('lobe','Earlobe','face','Ears','ears/*-ear-lobe','decr','incr',1);
two('eartip','Ear tip','face','Ears','ears/*-ear-shape','triangle','pointed',1);
const SLIDERS=[];
for(const s of S){const sides=s.lr?['l','r']:[null];const rel=(suf)=>sides.map(sd=>(sd?s.t.replace('*',sd):s.t)+'-'+suf);
 let lo=null,hi;
 if(s.one){hi=addTarget(s.t,readTarget(s.t))}
 else{lo=addTarget(rel(s.lo).join('+'),combine(rel(s.lo).map(r=>[r,1])));hi=addTarget(rel(s.hi).join('+'),combine(rel(s.hi).map(r=>[r,1])))}
 if((lo===null||lo<0)&&hi<0){console.log('skip slider',s.id);continue}
 SLIDERS.push({id:s.id,label:s.label,grp:s.grp,sec:s.sec,one:!!s.one,lo,hi,metric:s.metric||null})}
const EXPR=[];const UN=fs.readdirSync(path.join(TDIR,'expression/units/caucasian')).filter(f=>f.endsWith('.target')).map(f=>f.slice(0,-7)).sort();
for(const u of UN){const id=addTarget('expr-'+u,combine(['african','asian','caucasian'].map(r=>[`expression/units/${r}/${u}`,1/3])));if(id>=0)EXPR.push({u,id})}
console.log('expression units',EXPR.length);
console.log('targets',TARGETS.length,'sliders',SLIDERS.length,'macro',Object.fromEntries(Object.entries(MACRO).map(([k,v])=>[k,v.length])));

/* ---------- neutral shape (runtime formula duplicated in page) ---------- */
const baseC=new Float32Array(NC*3);kept.forEach((v,i)=>{baseC[i*3]=base.V[v][0]*CM;baseC[i*3+1]=base.V[v][1]*CM;baseC[i*3+2]=base.V[v][2]*CM});
const dec=t=>{const idx=new Uint16Array(Buffer.from(t.idx,'base64').buffer.slice(0));const b=Buffer.from(t.d,'base64');const q=new Int16Array(b.buffer,b.byteOffset,b.length/2);return{idx,q}};
const DEC=TARGETS.map(dec);
function macroWeights(m){const gv={female:1-m.sex,male:m.sex},old=Math.max(0,m.age*2-1),av={young:1-old,old};
 const mm={minmuscle:Math.max(0,1-m.muscle*2),maxmuscle:Math.max(0,m.muscle*2-1)};mm.averagemuscle=1-mm.minmuscle-mm.maxmuscle;
 const ww={minweight:Math.max(0,1-m.weight*2),maxweight:Math.max(0,m.weight*2-1)};ww.averageweight=1-ww.minweight-ww.maxweight;
 const hh={minheight:Math.max(0,1-m.height*2),maxheight:Math.max(0,m.height*2-1)},cc={mincup:Math.max(0,1-m.breast*2),maxcup:Math.max(0,m.breast*2-1)};
 const out=[];for(const t of MACRO.universal)out.push([t.id,gv[t.g]*av[t.a]*mm[t.m]*ww[t.w]]);for(const t of MACRO.ethnic)out.push([t.id,gv[t.g]*av[t.a]]);
 for(const t of MACRO.height)out.push([t.id,gv[t.g]*av[t.a]*hh[t.h]]);for(const t of MACRO.breast)out.push([t.id,gv[t.g]*av[t.a]*cc[t.c]]);return out}
const DEFAULT={sex:.5,age:.5,muscle:.5,weight:.5,height:.5,breast:.5};
function shapeOf(m){const P=baseC.slice();for(const[id,w]of macroWeights(m)){if(!w)continue;const{idx,q}=DEC[id],s=TARGETS[id].s*w;for(let k=0;k<idx.length;k++){const i=idx[k]*3;P[i]+=q[k*3]*s;P[i+1]+=q[k*3+1]*s;P[i+2]+=q[k*3+2]*s}}
 let my=1e9;for(const v of groupVerts.body){const y=P[cIdx[v]*3+1];if(y<my)my=y}for(let i=1;i<P.length;i+=3)P[i]-=my;return P}
const P0=shapeOf(DEFAULT);
const jpos=(n,P)=>{const s=JOINTS[n];const p=new V3();for(const v of s){const i=cIdx[v]*3;p.x+=P[i];p.y+=P[i+1];p.z+=P[i+2]}return p.divideScalar(s.length)};

/* ---------- render mesh (body, split by uv) ---------- */
const rKey=new Map(),rOrig=[],rUV=[],rIdx=[];
const rv=(v,t)=>{const k=v+'/'+t;let i=rKey.get(k);if(i===undefined){i=rOrig.length;rKey.set(k,i);rOrig.push(v);const uv=t>=0?base.VT[t]:[0,0];rUV.push(uv[0],uv[1])}return i};
for(const f of base.F){if(f.g!=='body')continue;const c=f.c.map(([v,t])=>rv(v,t));rIdx.push(c[0],c[1],c[2],c[0],c[2],c[3])}
const NR=rOrig.length;console.log('render verts',NR);
function helperMesh(groups){const key=new Map(),orig=[],idx=[];const hv=v=>{let i=key.get(v);if(i===undefined){i=orig.length;key.set(v,i);orig.push(v)}return i};
 for(const f of base.F){if(!groups.includes(f.g))continue;const c=f.c.map(([v])=>hv(v));if(c.length===4)idx.push(c[0],c[1],c[2],c[0],c[2],c[3]);else idx.push(c[0],c[1],c[2])}return{orig,idx}}
const HM={Lashes:helperMesh(lashGroups),Teeth:helperMesh(['helper-upper-teeth','helper-lower-teeth']),Tongue:helperMesh(['helper-tongue'])};

/* ---------- skin weights ---------- */
const W=JSON.parse(fs.readFileSync(path.join(MPFB,'weights.mixamo.json'),'utf8')).weights;
const boneIndex=new Map(order.map((n,i)=>[n,i]));
const vw=new Map();for(const[k,l]of Object.entries(W)){const bi=boneIndex.get(k.replace('mixamorig:',''));if(bi===undefined)continue;for(const[v,w]of l){(vw.get(v)||vw.set(v,[]).get(v)).push([bi,w])}}
function skinFor(origList){const n=origList.length,si=new Uint16Array(n*4),sw=new Float32Array(n*4);
 origList.forEach((v,i)=>{let l=(vw.get(v)||[[boneIndex.get('Hips'),1]]).slice().sort((a,b)=>b[1]-a[1]).slice(0,4);const t=l.reduce((a,b)=>a+b[1],0)||1;l.forEach(([b,w],k)=>{si[i*4+k]=b;sw[i*4+k]=w/t})});return{si,sw}}

/* ---------- skeleton orientation from Y Bot ---------- */
const yb=await new Promise((res,rej)=>{const b=fs.readFileSync(YBOT);new GLTFLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'',res,rej)});
yb.scene.updateMatrixWorld(true);
const YB={};yb.scene.traverse(o=>{if(o.isBone){const n=o.name.replace(/^mixamorig:?/,'');YB[n]={p:o.getWorldPosition(new V3()),q:o.getWorldQuaternion(new Q())}}});
const ybHipsY=YB.Hips.p.y;console.log('ybot hips y',ybHipsY.toFixed(1),'mh hips y',jpos('Hips',P0).y.toFixed(1));
const CHILD={Hips:'Spine',Spine:'Spine1',Spine1:'Spine2',Spine2:'Neck',Neck:'Head',Head:'HeadTop_End'};
const childOf=n=>{if(CHILD[n])return CHILD[n];const s=(n.match(/^(Left|Right)/)||[''])[0],b=n.slice(s.length);let m;
 if(b==='Shoulder')return s+'Arm';if(b==='Arm')return s+'ForeArm';if(b==='ForeArm')return s+'Hand';if(b==='Hand')return s+'HandMiddle1';
 if(m=b.match(/^Hand(\w+?)(\d)$/))return s+'Hand'+m[1]+(+m[2]+1);if(b==='UpLeg')return s+'Leg';if(b==='Leg')return s+'Foot';if(b==='Foot')return s+'ToeBase';if(b==='ToeBase')return s+'Toe_End';return null};
const WQ={};
for(const n of order){
 const yq=(YB[n]||YB[PARENT[n]]||{q:new Q()}).q.clone();
 const c=childOf(n);const tailSet=JOINTS[n+'#tail'];
 if(YB[n]&&c&&YB[c]&&tailSet){const dY=YB[c].p.clone().sub(YB[n].p).normalize();
  const tp=new V3();for(const v of tailSet){const i=cIdx[v]*3;tp.x+=P0[i];tp.y+=P0[i+1];tp.z+=P0[i+2]}tp.divideScalar(tailSet.length);
  const dM=tp.sub(jpos(n,P0)).normalize();let R=new Q().setFromUnitVectors(dY,dM);
  const side=(n.match(/^(Left|Right)/)||[''])[0];
  if(/Hand$/.test(n)&&YB[side+'HandIndex1']&&YB[side+'HandPinky1']){ // twist so knuckle line matches
   const kY=YB[side+'HandPinky1'].p.clone().sub(YB[side+'HandIndex1'].p).applyQuaternion(R),kM=jpos(side+'HandPinky1',P0).sub(jpos(side+'HandIndex1',P0));
   const ax=dM.clone();kY.addScaledVector(ax,-kY.dot(ax)).normalize();kM.addScaledVector(ax,-kM.dot(ax)).normalize();
   const ang=Math.atan2(new V3().crossVectors(kY,kM).dot(ax),kY.dot(kM));R=new Q().setFromAxisAngle(ax,ang).multiply(R)}
  WQ[n]=R.multiply(yq)}
 else WQ[n]=PARENT[n]&&WQ[PARENT[n]]?WQ[PARENT[n]].clone():yq}

/* ---------- build three scene ---------- */
const bones={};
for(const n of order){const b=new THREE.Bone();b.name='mixamorig'+n;bones[n]=b;
 const J=jpos(n,P0),p=PARENT[n];
 if(p){const iq=WQ[p].clone().invert();b.position.copy(J.clone().sub(jpos(p,P0)).applyQuaternion(iq));b.quaternion.copy(iq.multiply(WQ[n]));bones[p].add(b)}
 else{b.position.copy(J);b.quaternion.copy(WQ[n])}}
const boneList=order.map(n=>bones[n]);
const root=new THREE.Group();root.name='CORPUS_HUMAN';root.add(bones.Hips);root.updateMatrixWorld(true);
const skel=new THREE.Skeleton(boneList);
function skinned(name,pos,idx,orig,uv,skin){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));if(uv)g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 g.setIndex(idx);g.computeVertexNormals();g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(skin.si,4));g.setAttribute('skinWeight',new THREE.BufferAttribute(skin.sw,4));
 const m=new THREE.SkinnedMesh(g,new THREE.MeshStandardMaterial({name}));m.name=name;root.add(m);m.bind(skel,new THREE.Matrix4());return m}
const posFrom=orig=>{const a=new Float32Array(orig.length*3);orig.forEach((v,i)=>{const j=cIdx[v]*3;a[i*3]=P0[j];a[i*3+1]=P0[j+1];a[i*3+2]=P0[j+2]});return a};
skinned('Body',posFrom(rOrig),rIdx,rOrig,new Float32Array(rUV),skinFor(rOrig));
{const L=HM.Lashes,uv=new Float32Array(L.orig.length*2),grpOf=new Map();for(const g of lashGroups)for(const v of groupVerts[g])grpOf.set(v,g);
 const ctr=side=>{const s=groupVerts['helper-'+side+'-eye'];const c=[0,0,0];for(const v of s){const j=cIdx[v]*3;c[0]+=P0[j];c[1]+=P0[j+1];c[2]+=P0[j+2]}return c.map(x=>x/s.size)};
 const C={l:jpos('LeftEye',P0).toArray(),r:jpos('RightEye',P0).toArray()},info=L.orig.map(v=>{const g=grpOf.get(v),side=g.includes('-l-')?'l':'r',c=C[side],j=cIdx[v]*3,dx=(P0[j]-c[0])*(side=='l'?1:-1),dy=P0[j+1]-c[1],dz=P0[j+2]-c[2];return{g,phi:Math.atan2(dy,dx),d:Math.hypot(dx,dy,dz)}});
 const rng={};info.forEach(o=>{const r=rng[o.g]||(rng[o.g]={p0:1e9,p1:-1e9,d0:1e9,d1:-1e9});r.p0=Math.min(r.p0,o.phi);r.p1=Math.max(r.p1,o.phi);r.d0=Math.min(r.d0,o.d);r.d1=Math.max(r.d1,o.d)});
 info.forEach((o,i)=>{const r=rng[o.g];uv[i*2]=(o.phi-r.p0)/(r.p1-r.p0||1);uv[i*2+1]=(o.d-r.d0)/(r.d1-r.d0||1)});
 skinned('Lashes',posFrom(L.orig),L.idx,L.orig,uv,skinFor(L.orig))}
skinned('Teeth',posFrom(HM.Teeth.orig),HM.Teeth.idx,HM.Teeth.orig,null,skinFor(HM.Teeth.orig));
skinned('Tongue',posFrom(HM.Tongue.orig),HM.Tongue.idx,HM.Tongue.orig,null,skinFor(HM.Tongue.orig));
// eyes: split by uv
const eKey=new Map(),eOrig=[],eUV=[],eIdx=[];
const ev=(v,t)=>{const k=v+'/'+t;let i=eKey.get(k);if(i===undefined){i=eOrig.length;eKey.set(k,i);eOrig.push(v);const uv=t>=0?eyeObj.VT[t]:[0,0];eUV.push(uv[0],uv[1])}return i};
for(const f of eyeObj.F){const c=f.c.map(([v,t])=>ev(v,t));if(c.length===4)eIdx.push(c[0],c[1],c[2],c[0],c[2],c[3]);else eIdx.push(c[0],c[1],c[2])}
const eyeScale=P=>Object.fromEntries(['x','y','z'].map((ax,k)=>{const[a,b,d]=eyeC.sc[ax];return[ax,Math.abs(P[cIdx[a]*3+k]-P[cIdx[b]*3+k])/(d*CM)]}));
function fitEye(P){const sc=eyeScale(P);return eyeC.refs.map(r=>{const p=[0,0,0];for(let k=0;k<3;k++){const i=cIdx[r[k]]*3;for(let j=0;j<3;j++)p[j]+=P[i+j]*r[3+k]}
 p[0]+=r[6]*CM*sc.x;p[1]+=r[7]*CM*sc.y;p[2]+=r[8]*CM*sc.z;return p})}
const eyeFit=fitEye(P0);const ePos=new Float32Array(eOrig.length*3);eOrig.forEach((v,i)=>ePos.set(eyeFit[v],i*3));
const eSkin={si:new Uint16Array(eOrig.length*4),sw:new Float32Array(eOrig.length*4)};
eOrig.forEach((v,i)=>{eSkin.si[i*4]=boneIndex.get(eyeFit[v][0]>0?'LeftEye':'RightEye');eSkin.sw[i*4]=1});
skinned('Eyes',ePos,eIdx,eOrig,new Float32Array(eUV),eSkin);

/* ---------- animations ---------- */
const hipsY=jpos('Hips',P0).y;
const decim=t=>{const n=t.times.length;if(n<4)return;const s=t.getValueSize(),keep=[];for(let i=0;i<n;i+=2)keep.push(i);if(keep[keep.length-1]!==n-1)keep.push(n-1);
 const T=new Float32Array(keep.length),Vv=new Float32Array(keep.length*s);keep.forEach((k,j)=>{T[j]=t.times[k];for(let q=0;q<s;q++)Vv[j*s+q]=t.values[k*s+q]});t.times=T;t.values=Vv};
const clips=yb.animations.map(c=>{const cl=c.clone();for(const t of cl.tracks)decim(t);for(const t of cl.tracks)if(/Hips\.position$/.test(t.name)){const v=t.values;for(let i=1;i<v.length;i+=3)v[i]*=hipsY/ybHipsY}return cl});
console.log('clips',clips.map(c=>c.name).join(','));

/* ---------- joint rings (nearest body render verts) ---------- */
const rp=posFrom(rOrig);
function ring(p,k=16){const d=[];for(let i=0;i<NR;i++)d.push([(rp[i*3]-p.x)**2+(rp[i*3+1]-p.y)**2+(rp[i*3+2]-p.z)**2,i]);d.sort((a,b)=>a[0]-b[0]);return d.slice(0,k).map(x=>x[1])}
const JOUT=order.map(n=>({n,v:JOINTS[n].map(v=>cIdx[v]),ring:ring(jpos(n,P0)),q:WQ[n].toArray().map(x=>+x.toFixed(6))}));
// helper verts used by eyes/lashes -> nearest render vert for sculpt offsets
const nearR=p=>{let b=0,bd=1e18;for(let i=0;i<NR;i++){const d=(rp[i*3]-p[0])**2+(rp[i*3+1]-p[1])**2+(rp[i*3+2]-p[2])**2;if(d<bd){bd=d;b=i}}return b};
const eyeNear=eyeFit.map(nearR);
const b64=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
const HOUT={};for(const[k,m]of Object.entries(HM))HOUT[k]={orig:b64(Uint16Array.from(m.orig.map(v=>cIdx[v]))),near:b64(Uint16Array.from(m.orig.map(v=>{const j=cIdx[v]*3;return nearR([P0[j],P0[j+1],P0[j+2]])})))};
/* ---------- region masks for procedural skin and hair ---------- */
const tmag=rels=>{const m=new Float32Array(NC);for(const r of rels){const t=readTarget(r);if(!t)continue;for(const[i,d]of t)m[i]=Math.max(m[i],Math.hypot(d[0],d[1],d[2]))}let mx=0;for(const x of m)mx=Math.max(mx,x);for(let i=0;i<NC;i++)m[i]/=mx||1;return m};
const mBrow=tmag(['eyebrows/eyebrows-trans-up']),mLips=tmag(['mouth/mouth-upperlip-volume-incr','mouth/mouth-lowerlip-volume-incr']),
 mRed=tmag(['cheek/l-cheek-volume-incr','cheek/r-cheek-volume-incr','nose/nose-volume-incr','ears/l-ear-scale-incr','ears/r-ear-scale-incr']),mEar=tmag(['ears/l-ear-scale-incr','ears/r-ear-scale-incr']);
const eyeY=jpos('LeftEye',P0).y,headJ=jpos('Head',P0),neckY=jpos('Neck',P0).y,zc=headJ.z+1.0;
const HL=[[0,eyeY+6.2],[35,eyeY+5.4],[60,eyeY+3.0],[85,eyeY+1.2],[110,eyeY+1.6],[140,headJ.y+2.0],[180,headJ.y+0.4]];
const hline=a=>{for(let k=1;k<HL.length;k++)if(a<=HL[k][0]){const[a0,h0]=HL[k-1],[a1,h1]=HL[k];return h0+(h1-h0)*(a-a0)/(a1-a0)}return HL[HL.length-1][1]};
const ss=(e0,e1,x)=>{const t=Math.min(1,Math.max(0,(x-e0)/(e1-e0)));return t*t*(3-2*t)};
const EL=jpos('LeftEye',P0),ER=jpos('RightEye',P0);
function browAt(x,y,z){let best=0;for(const[E,sg]of[[EL,1],[ER,-1]]){const xr=(x-E.x)*sg;if(xr<-2.2||xr>3.4||z<E.z-1.6)continue; // xr: medial negative, lateral positive (cm)
 const u=(xr+1.9)/5.1,yc=E.y+1.55+.55*Math.sin(Math.PI*Math.min(1,Math.max(0,u))*.85),half=.55*(1-u)+.22*u,dy=Math.abs(y-yc);
 const v=(1-ss(half*.55,half*1.15,dy))*ss(-2.2,-1.6,xr)*(1-ss(2.6,3.4,xr));if(v>best)best=v}return best}
const MASK=new Uint8Array(NR*4);
for(let i=0;i<NR;i++){const c=cIdx[rOrig[i]],x=rp[i*3],y=rp[i*3+1],z=rp[i*3+2];
 let hair=0;if(y>neckY){const a=Math.abs(Math.atan2(x,z-zc))*180/Math.PI,h=hline(a);hair=ss(h-0.7,h+0.7,y)*(1-ss(.08,.25,mEar[c]))}
 MASK[i*4]=Math.round(browAt(x,y,z)*255);MASK[i*4+1]=Math.round(mLips[c]*255);MASK[i*4+2]=Math.round(mRed[c]*255);MASK[i*4+3]=Math.round(hair*255)}

/* ---------- write ---------- */
const shapes={version:1,units:'cm',nc:NC,base:b64(baseC),targets:TARGETS,macro:MACRO,sliders:SLIDERS,defaults:DEFAULT,
 body:{orig:b64(Uint16Array.from(rOrig.map(v=>cIdx[v])))},helpers:HOUT,expr:EXPR,masks:b64(MASK),hairC:[0,zc,headJ.y,eyeY],
 eyes:{orig:b64(Uint16Array.from(eOrig)),refs:b64(Uint16Array.from(eyeC.refs.flatMap(r=>[cIdx[r[0]],cIdx[r[1]],cIdx[r[2]]]))),w:b64(Float32Array.from(eyeC.refs.flatMap(r=>[r[3],r[4],r[5]]))),
  off:b64(Float32Array.from(eyeC.refs.flatMap(r=>[r[6]*CM,r[7]*CM,r[8]*CM]))),sc:['x','y','z'].map(ax=>{const[a,b,d]=eyeC.sc[ax];return[cIdx[a],cIdx[b],d*CM]}),near:b64(Uint16Array.from(eyeNear))},
 groundVerts:null,joints:JOUT,ybHipsY,bodyVerts:b64(Uint16Array.from([...groupVerts.body].map(v=>cIdx[v])))};
fs.writeFileSync(path.join(OUT,'shapes.json'),JSON.stringify(shapes));
const glb=await new Promise((res,rej)=>new GLTFExporter().parse(root,res,rej,{binary:true,animations:clips,onlyVisible:false}));
fs.writeFileSync(path.join(OUT,'human.glb'),Buffer.from(glb));
console.log('shapes.json',fs.statSync(path.join(OUT,'shapes.json')).size,'human.glb',fs.statSync(path.join(OUT,'human.glb')).size);
