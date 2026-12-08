import pw from 'playwright-core';import http from 'node:http';import fs from 'node:fs';import os from 'node:os';
http.createServer((q,r)=>{r.setHeader('Content-Type','text/html');r.end(fs.readFileSync(new URL('own.html',import.meta.url)))}).listen(8311,'127.0.0.1');
const jar=process.argv[2];console.log('jar MB',fs.statSync(jar).size/1e6);
for(const[n,opt]of[['chromium',{channel:'chrome'}],['webkit',{}],['firefox',{}]]){try{const b=await pw[n].launch(opt);const c=await b.newContext();const p=await c.newPage();let posts=0;p.on('request',r=>{if(r.method()!=='GET')posts++});await p.goto('http://127.0.0.1:8311/');await p.setInputFiles('#f',jar);console.log(n,b.version(),JSON.stringify(await p.evaluate(()=>run())));await p.reload();console.log('  after reload',JSON.stringify(await p.evaluate(()=>again())),'requests that send data:',posts,'| folder picker:',await p.evaluate(()=>typeof showDirectoryPicker));await b.close()}catch(e){console.log(n,e.message.split('\n')[0])}}
process.exit()
