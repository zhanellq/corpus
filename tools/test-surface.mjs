// Checks the subdivision used for the visible skin and clothes. Run: node tools/test-surface.mjs
import {subdivide,smooth3,normalize3,skinning,regions} from '../surface.js';
let bad=0;const check=(n,ok,i='')=>{if(!ok)bad++;console.log((ok?'ok   ':'FAIL ')+n+(i?`  [${i}]`:''))};
const t=(1+Math.sqrt(5))/2,P=Float32Array.from([-1,t,0,1,t,0,-1,-t,0,1,-t,0,0,-1,t,0,1,t,0,-1,-t,0,1,-t,t,0,-1,t,0,1,-t,0,-1,-t,0,1]),I=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1],id=n=>Int32Array.from({length:n},(_,i)=>i);
const s=subdivide(I,id(12),12),o=smooth3(s,P,new Float32Array(s.N*3)),r=[];for(let i=0;i<s.N;i++)r.push(Math.hypot(o[i*3],o[i*3+1],o[i*3+2]));
check('a closed shape stays closed',s.N===42&&s.index.length===240&&!s.rim.length);
check('an icosahedron becomes rounder',Math.max(...r)/Math.min(...r)<1.02,(Math.max(...r)/Math.min(...r)).toFixed(4));
let e=0;for(let i=0;i<s.N;i++){let q=0;for(let k=s.start[i];k<s.start[i+1];k++)q+=s.w[k];e=Math.max(e,Math.abs(q-1))}check('weights add up to one',e<1e-6);
{const a=new Float32Array(s.N*3).fill(7);const b=smooth3(s,P,a.slice(),Int32Array.from([3,20]));check('a partial refresh touches only its own vertices',b[9]===o[9]&&b[60]===o[60]&&b[0]===7&&b[30]===7)}
{// a square whose middle edge is a texture seam: vertices 4,5 repeat 1,2
 const can=Int32Array.from([0,1,2,3,1,2]),Q=Float32Array.from([0,0,0,1,0,0,1,1,0,2,0,0,1,0,0,1,1,0]),q=subdivide([0,1,2,4,3,5],can,6),x=smooth3(q,Q,new Float32Array(q.N*3)),at=(i,j)=>{for(let k=0;k<q.pa.length;k++)if((q.pa[k]===i&&q.pb[k]===j)||(q.pa[k]===j&&q.pb[k]===i))return q.n+k},a=at(1,2),b=at(4,5);
 check('no crack opens along a texture seam',a!==b&&[0,1,2].every(k=>x[a*3+k]===x[b*3+k]&&x[3+k]===x[12+k]));check('only outer edges count as hems',q.rim.length===16,q.rim.length/4+' edges')}
{const si=new Uint16Array(48),sw=new Float32Array(48);for(let i=0;i<12;i++){si[i*4]=i;sw[i*4]=1}const k=skinning(s,si,sw);let w=0;for(let i=0;i<s.N;i++)w=Math.max(w,Math.abs(k.W[i*4]+k.W[i*4+1]+k.W[i*4+2]+k.W[i*4+3]-1));check('bone weights still add up to one',w<1e-6);
 const g=new Float32Array(48);for(let i=0;i<12;i++){g[i*4]=1;g[i*4+2]=i%3}const z=regions(s,g);check('soft-tissue regions are never averaged into another region',[...z.keys()].filter(i=>i%4>1).every(i=>Number.isInteger(z[i])))}
const n=normalize3(Float32Array.from([3,0,0,0,0,0]));check('normals are unit length, and zero stays finite',n[0]===1&&n.every(Number.isFinite));
console.log(bad?`\n${bad} failed`:'\nall passed');process.exit(bad?1:0);
