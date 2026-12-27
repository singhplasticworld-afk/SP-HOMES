// Foreground real-D1 browser harness. Ephemeral server binds a dynamic local port; no public writes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 const login=await mf.dispatchFetch(base+'/api/admin-auth',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'login',username:'sphomes_admin',password})});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie')!.split(';')[0];
 const read=await mf.dispatchFetch(base+'/api/state',{headers:{Cookie:cookie}}),data=await read.json() as any;
 data.state.products=[{code:'TEST_COUNT',name:'TEST Count',category:'TEST',pack:10,dealerRate:10,colors:['Blue','Orange','Red'],colorApplicabilityConfirmed:true},{code:'TEST_OTHER',name:'TEST Other',category:'TEST',pack:10,dealerRate:10,colors:['Blue'],colorApplicabilityConfirmed:true}];
 data.state.stock=[{code:'TEST_COUNT',color:'Blue',rack:'A-01',pcs:10},{code:'TEST_COUNT',color:'Blue',rack:'A-02',pcs:5},{code:'TEST_COUNT',color:'Red',rack:'A-01',pcs:5}];
 data.state.loose=[{code:'TEST_COUNT',color:'Blue',pcs:999}];
 data.state.stockTakes=[{id:'TEST_LEGACY',date:'2024-02-29',createdAt:new Date().toISOString(),startedBy:'TEST',status:'Completed',rows:[]}];
 await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(data.state)).run();
 const bundle=await build({entryPoints:['tests/sku-stock-taking-browser-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const js=bundle.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundle.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--sp-muted:#666;--sp-canvas:#faf9f6;--sp-border:#ddd;--sp-white:#fff;--sp-ink:#222;--sp-gold:#caa92d;--sp-selected:#fffbec}*{box-sizing:border-box}body{margin:0;font-family:Arial}button{padding:10px 16px}button:disabled{opacity:.5}${css}</style><div id="root"></div><script>${js}</script>`;
 server=createServer(async(req,res)=>{try{
  if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks);if(req.method==='POST')await new Promise(r=>setTimeout(r,400));const r=await mf.dispatchFetch(base+req.url,{method:req.method,headers:{Origin:base,Cookie:req.headers.cookie||'',...(body.length?{'Content-Type':'application/json'}:{})},...(body.length?{body}:{})});res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/json'});res.end(Buffer.from(await r.arrayBuffer()));}
  else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));
 const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_sku_stock_taking_iter12.py'],{stdio:'inherit',env:{...process.env,SKU_FIXTURE_URL:url.toString(),SKU_FIXTURE_COOKIE:cookie}});child.on('exit',resolve)});
 assert.equal(code,0,'isolated browser checks failed');
}finally{server?.close();await mf.dispose()}