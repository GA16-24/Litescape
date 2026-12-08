// http://127.0.0.1:8310/<set>/<build>/ : the real viewer with a texture set swapped in. node serve.mjs <repo> <root>
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';
const [REPO,ROOT]=process.argv.slice(2);const WEB=REPO+'/src/client/resources/web/';
const V=ROOT+'/vanilla/assets/minecraft/textures/',G=ROOT+'/sets/gen/';
const SETS={vanilla:[V],gen:[G],flat:[ROOT+'/sets/flat/']};
export const missing={};
const find=(set,id)=>{for(const [k,d]of SETS[set].entries()){const f=path.normalize(d+id+'.png');if(f.startsWith(d)&&fs.existsSync(f)){if(k)(missing[set]??=new Set).add(id);return f}}(missing[set]??=new Set).add(id+' (none)');return null};
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
// an item icon no set has: a plain chip
const CHIP=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJ0lEQVR42mNgGAUMDAwM/////08ZZhg1YNSAUQOG2IBRA0YNGLYGAAB6ZyPdZ2m6mQAAAABJRU5ErkJggg==','base64');
http.createServer((q,r)=>{try{const u=new URL(q.url,'http://x');const [,set,build,...rest]=u.pathname.split('/');const p=rest.join('/');
 if(set==='missing'){r.end(JSON.stringify(Object.fromEntries(Object.entries(missing).map(([k,v])=>[k,[...v]]))));return}
 if(!SETS[set]){r.writeHead(404).end();return}
 const J=o=>{r.setHeader('Content-Type','application/json');r.end(JSON.stringify(o))};
 if(p==='api/state')return J({app:true,inWorld:false,servers:[],version:'0',files:[{id:'x',name:build}]});
 if(p==='api/view'){const v=JSON.parse(fs.readFileSync(`${ROOT}/builds/${build}.json`));v.type='file';v.id='x';
  v.tex=v.tex.map(t=>{const f=find(set,t.id.replace('minecraft:',''));if(!f)return t;const b=fs.readFileSync(f);const w=b.readUInt32BE(16),h=b.readUInt32BE(20);const e=/:entity/.test(t.id);return{...t,w,h:e?Math.round(w*t.h/t.w):Math.min(w,h)}});return J(v)}
 if(p.startsWith('tex/')){const f=find(set,p.slice(4).replace(/^minecraft\//,''));r.setHeader('Content-Type','image/png');r.end(f?fs.readFileSync(f):/tex\/minecraft\/(item|painting)/.test(p)?CHIP:(r.statusCode=404,''));return}
 if(p.startsWith('api/')){r.statusCode=404;return J({error:'no'})}
 const f=path.normalize(WEB+(p||'index.html'));if(!f.startsWith(WEB)||!fs.existsSync(f)){r.writeHead(404).end();return}
 let b=fs.readFileSync(f);if(p==='app.js')b=b.toString()+'\nglobalThis.__v={THREE,controls,get camera(){return camera},S,render(){needsRender=true}};';
 r.setHeader('Content-Type',TYPES[path.extname(f)]||'application/octet-stream');r.end(b)}catch(e){console.error(e);r.writeHead(500).end(String(e))}}).listen(8310,'127.0.0.1');
