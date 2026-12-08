import {chromium} from 'playwright-core';
import fs from 'node:fs';
const ROOT=process.env.ROOT;const only=process.argv[2]?.split(','),sets=(process.argv[3]||'vanilla,gen').split(',');
// [build, shot name, eye offset direction, distance factor of size, target as fraction of size]
const SH=[['cottage','cottage',[1,.6,1.3],.9,[.52,.36,.52]],['cottage','cottage-close',[.75,.38,1.2],.42,[.66,.22,.8]],['sorter','sorter',[1,.75,1.4],1.35,[.5,.42,.5]],['lighthouse','lighthouse',[1,.4,1.2],1.0,[.5,.45,.5]],['town','town',[-.45,.5,1.1],.72,[.5,.28,.5]],['town','town-street',[-.35,.28,1],.24,[.60,.33,.56]],['blocks','blocks',[0,.85,1],.62,[.5,.3,.5]]];
const b=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--ignore-gpu-blocklist']});
fs.mkdirSync(ROOT+'/shots',{recursive:true});
for(const set of sets)for(const[build,name,dir,k,t]of SH){if(only&&!only.includes(name))continue;if(!fs.existsSync(`${ROOT}/builds/${build}.json`))continue;
 const pg=await b.newPage({viewport:{width:1500,height:800},deviceScaleFactor:1.5});pg.on('pageerror',e=>console.log(set,name,'ERR',e.message));
 await pg.goto(`http://127.0.0.1:8310/${set}/${build}/#/file/x`);await pg.waitForFunction(()=>globalThis.__v?.S?.vis,null,{timeout:60000}).catch(()=>console.log('timeout',set,name));await pg.waitForTimeout(1200);
 await pg.addStyleTag({content:'#inspector{display:none!important} #stage *{visibility:hidden!important} #gl{visibility:visible!important}'});
 await pg.evaluate(()=>dispatchEvent(new Event('resize')));
 await pg.evaluate(([dir,k,t])=>{const{THREE,controls,camera,S,render}=__v;const s=S.data.size;const c=new THREE.Vector3(s[0]*t[0],s[1]*t[1],s[2]*t[2]);const R=Math.hypot(...s);controls.target.copy(c);camera.position.copy(c).addScaledVector(new THREE.Vector3(...dir).normalize(),R*k);controls.update();render();for(const n of['gridHelper','boxLines']);},[dir,k,t]);
 await pg.waitForTimeout(700);await pg.locator('#stage').screenshot({path:`${ROOT}/shots/${name}-${set}.png`});console.log(set,name);await pg.close()}
await b.close();
