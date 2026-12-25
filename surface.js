/* Smooth surfaces: one step of Loop subdivision, stored as a stencil so that a sculpted or morphing mesh can be
   refreshed cheaply. No page code here. */

/** idx: triangles, can[i]: first vertex that shares i's position (UV seams split vertices), n: vertex count.
 *  Vertices 0…n-1 keep their numbers; one vertex is added per edge. */
export function subdivide(idx,can,n){
 const E=new Map(),key=(a,b)=>a<b?a*n+b:b*n+a,nT=idx.length/3;
 const edges=[];for(let t=0;t<nT;t++)for(let e=0;e<3;e++){const a=can[idx[t*3+e]],b=can[idx[t*3+(e+1)%3]],o=can[idx[t*3+(e+2)%3]];if(a===b)continue;const k=key(a,b);let r=E.get(k);if(r===undefined){r=edges.length;E.set(k,r);edges.push({a,b,o:[o]})}else edges[r].o.push(o)}
 const nb=Array.from({length:n},()=>[]),bd=Array.from({length:n},()=>[]);
 for(const e of edges){nb[e.a].push(e.b);nb[e.b].push(e.a);if(e.o.length!==2){bd[e.a].push(e.b);bd[e.b].push(e.a)}}
 const start=[0],vi=[],w=[],put=(l)=>{for(const[i,x]of l){vi.push(i);w.push(x)}start.push(vi.length)};
 for(let i=0;i<n;i++){const c=can[i],N=nb[c],B=bd[c];
  if(B.length===2)put([[c,.75],[B[0],.125],[B[1],.125]]);
  else if(B.length||N.length<3)put([[c,1]]);
  else{const k=N.length,q=.375+.25*Math.cos(2*Math.PI/k),be=(.625-q*q)/k;put([[c,1-k*be],...N.map(j=>[j,be])])}}
 // edge points, kept separate on the two sides of a UV seam
 const ev=new Map(),pa=[],pb=[],T=new Uint32Array(nT*12);let m=n;
 const mid=(i,j)=>{const k=key(i,j);let r=ev.get(k);if(r!==undefined)return r;r=m++;ev.set(k,r);pa.push(i);pb.push(j);const a=can[i],b=can[j],e=edges[E.get(key(a,b))];
  if(!e)put([[a,.5],[b,.5]]);else if(e.o.length===2)put([[a,.375],[b,.375],[e.o[0],.125],[e.o[1],.125]]);else put([[a,.5],[b,.5]]);return r};
 for(let t=0;t<nT;t++){const a=idx[t*3],b=idx[t*3+1],c=idx[t*3+2],x=mid(a,b),y=mid(b,c),z=mid(c,a);T.set([a,x,z,x,b,y,z,y,c,x,y,z],t*12)}
 // open edges, for hems
 const rim=[];for(let t=0;t<nT;t++)for(let e=0;e<3;e++){const i=idx[t*3+e],j=idx[t*3+(e+1)%3],q=edges[E.get(key(can[i],can[j]))];if(q&&q.o.length===1){const x=ev.get(key(i,j));rim.push(i,x,x,j)}}
 return{n,N:m,index:T,start:Int32Array.from(start),vi:Int32Array.from(vi),w:Float32Array.from(w),pa:Int32Array.from(pa),pb:Int32Array.from(pb),rim}}

/** Smoothed values of a 3-component vertex array. */
export function smooth3(s,src,out,only){const{start,vi,w}=s,N=only?only.length:s.N;for(let q_=0;q_<N;q_++){const i=only?only[q_]:q_;let x=0,y=0,z=0;for(let k=start[i],e=start[i+1];k<e;k++){const j=vi[k]*3,q=w[k];x+=src[j]*q;y+=src[j+1]*q;z+=src[j+2]*q}out[i*3]=x;out[i*3+1]=y;out[i*3+2]=z}return out}
export function normalize3(a,only){const n=only?only.length:a.length/3;for(let q=0;q<n;q++){const i=(only?only[q]:q)*3;const l=Math.hypot(a[i],a[i+1],a[i+2])||1;a[i]/=l;a[i+1]/=l;a[i+2]/=l}return a}
/** Old vertices keep their value, edge points take the average of their two ends. */
export function linear(s,src,size,out=new Float32Array(s.N*size)){out.set(src.subarray(0,s.n*size));for(let e=0;e<s.pa.length;e++){const a=s.pa[e]*size,b=s.pb[e]*size,o=(s.n+e)*size;for(let k=0;k<size;k++)out[o+k]=(src[a+k]+src[b+k])/2}return out}
/** Merge the (id, weight) pairs of two ends and keep the strongest `keep`. total: rescale to this sum, 0 = leave. */
function merge(ids,ws,a,b,k,keep,total){const m=new Map();for(const v of[a,b])for(let q=0;q<k;q++){const x=ws[v*k+q];if(x)m.set(ids[v*k+q],(m.get(ids[v*k+q])||0)+x/2)}const l=[...m].sort((p,q)=>q[1]-p[1]).slice(0,keep);if(total){const t=l.reduce((s,p)=>s+p[1],0)||1;for(const p of l)p[1]*=total/t}return l}
export function skinning(s,si,sw){const I=new Uint16Array(s.N*4),W=new Float32Array(s.N*4);I.set(si.subarray(0,s.n*4));W.set(sw.subarray(0,s.n*4));for(let e=0;e<s.pa.length;e++)merge(si,sw,s.pa[e],s.pb[e],4,4,1).forEach(([i,w],k)=>{I[(s.n+e)*4+k]=i;W[(s.n+e)*4+k]=w});return{I,W}}
/** Two (amount, region) pairs per vertex, stored as amount, amount, region, region. */
export function regions(s,a){const out=new Float32Array(s.N*4);out.set(a.subarray(0,s.n*4));const n=s.n,id=new Float32Array(n*2),am=new Float32Array(n*2);for(let i=0;i<n;i++){am[i*2]=a[i*4];am[i*2+1]=a[i*4+1];id[i*2]=a[i*4+2];id[i*2+1]=a[i*4+3]}
 for(let e=0;e<s.pa.length;e++){const o=(n+e)*4;merge(id,am,s.pa[e],s.pb[e],2,2,0).forEach(([i,w],k)=>{out[o+k]=w;out[o+2+k]=i})}return out}
/** How hollow (+) or raised (-) the surface is at each vertex, smoothed; about -1…1. */
export function hollows(P,N,aS,aL,canon,passes=2){let c=new Float32Array(P.length/3);for(const i of canon){const k0=aS[i],k1=aS[i+1];if(k1<=k0)continue;let d=0,L=0;for(let k=k0;k<k1;k++){const j=aL[k],x=P[j*3]-P[i*3],y=P[j*3+1]-P[i*3+1],z=P[j*3+2]-P[i*3+2];const l=Math.hypot(x,y,z)||1e-6;d+=(x*N[i*3]+y*N[i*3+1]+z*N[i*3+2])/l;L++}c[i]=d/L*3}
 for(let p=0;p<passes;p++){const t=c.slice();for(const i of canon){let v=0;const k0=aS[i],k1=aS[i+1];for(let k=k0;k<k1;k++)v+=t[aL[k]];if(k1>k0)c[i]=(t[i]+v/(k1-k0))/2}}
 for(const i of canon)c[i]=Math.max(-1,Math.min(1,c[i]));return c}
/** Swell amounts (x: breath, y: muscle, z: which muscle). */
export function bulges(s,a){const out=new Float32Array(s.N*3);out.set(a.subarray(0,s.n*3));for(let e=0;e<s.pa.length;e++){const p=s.pa[e]*3,q=s.pb[e]*3,o=(s.n+e)*3;out[o]=(a[p]+a[q])/2;const same=a[p+2]===a[q+2],b=a[p+1]>a[q+1]?p:q;out[o+1]=same?(a[p+1]+a[q+1])/2:a[b+1]/2;out[o+2]=a[b+2]}return out}
