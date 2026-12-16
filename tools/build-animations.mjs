// Build ybot.glb: the Mixamo animations used by CORPUS, merged into one GLB.
// usage: put the Mixamo FBX downloads in ./fbx (Idle.fbx with skin, the rest without skin), then
//   node tools/build-animations.mjs      -> writes ybot.glb (input for build-human.mjs)
// Walk/run clips have their forward travel removed so the figure stays in place.
import fs from 'fs';
import * as THREE from 'three';
import {FBXLoader} from 'three/examples/jsm/loaders/FBXLoader.js';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
globalThis.FileReader=class{readAsArrayBuffer(b){b.arrayBuffer().then(r=>{this.result=r;this.onloadend&&this.onloadend()})}readAsDataURL(b){b.arrayBuffer().then(r=>{this.result='data:'+(b.type||'application/octet-stream')+';base64,'+Buffer.from(r).toString('base64');this.onloadend&&this.onloadend()})}};
const load=f=>{const b=fs.readFileSync('fbx/'+f+'.fbx');return new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'')};
const base=load('Idle');
const names=[];base.traverse(o=>{if(o.isBone)names.push(o.name)});console.log('bones',new Set(names).size,[...new Set(names)].filter(n=>/Eye|Head|Toe/.test(n)));
base.traverse(o=>{if(o.isSkinnedMesh){const g=o.geometry;const before=g.attributes.position.count;
  for(const k of Object.keys(g.attributes))if(!['position','normal','uv','skinIndex','skinWeight'].includes(k))g.deleteAttribute(k);
  g.clearGroups();const m=mergeVertices(g,1e-3);o.geometry=m;if(Array.isArray(o.material))o.material=o.material[0];console.log(o.name,before,'->',m.attributes.position.count)}});
{const sk=[];base.traverse(o=>{if(o.isSkinnedMesh)sk.push(o)});const main=sk.reduce((a,b)=>a.skeleton.bones.length>=b.skeleton.bones.length?a:b);
 const byN=new Map(main.skeleton.bones.map((b,i)=>[b.name,i]));let maxd=0;const dup=new Set();
 for(const m of sk){if(m===main)continue;const old=m.skeleton;const nb=[],ni=[];
  old.bones.forEach((bn,i)=>{const k=byN.get(bn.name);nb.push(main.skeleton.bones[k]);ni.push(old.boneInverses[i].clone());
   const e1=old.boneInverses[i].elements,e2=main.skeleton.boneInverses[k].elements;for(let z=0;z<16;z++)maxd=Math.max(maxd,Math.abs(e1[z]-e2[z]));if(!main.skeleton.bones.includes(bn))dup.add(bn)});
  console.log('bindMatrix equal',m.bindMatrix.equals(main.bindMatrix),'max inverse diff',maxd);
  m.bind(new THREE.Skeleton(nb,ni),m.bindMatrix)}
 const roots=[...dup].filter(b=>!dup.has(b.parent));for(const r of roots)r.parent.remove(r);console.log('removed dup roots',roots.map(r=>r.name+' in '+r.parent));
 let c=0;base.traverse(o=>{if(o.isBone)c++});console.log('bones now',c)}
const MAP={Idle:'idle',Walking:'walk',Running:'run',Sad_Idle:'sad_pose',Sneak_Walk:'sneak_pose',Catwalk_Walk:'catwalk',Zombie_Walk:'zombie',Dancing:'dance',Looking_Around:'look',Batter_On_Deck:'batter'};
const clips=[];
for(const[f,n]of Object.entries(MAP)){const o=f=='Idle'?base:load(f);const c=o.animations.find(a=>a.tracks.length);c.name=n;
 for(const t of c.tracks)if(/Hips\.position$/.test(t.name)){const v=t.values,x0=v[0],z0=v[2];for(let i=0;i<v.length;i+=3){v[i]=x0;v[i+2]=z0}}
 c.optimize();clips.push(c);console.log(n,c.duration.toFixed(2),c.tracks.length)}
new GLTFExporter().parse(base,r=>{fs.writeFileSync('ybot.glb',Buffer.from(r));console.log('glb',fs.statSync('ybot.glb').size)},e=>console.error(e),{binary:true,animations:clips,onlyVisible:false});
