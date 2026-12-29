// Empty-master selection regression using actual built Worker and disposable D1 only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {initial} from '../lib/operations';

const base=process.env.preview_endpoint!;
assert.ok(base,'preview_endpoint required');
const root=path.resolve('dist/server');
const files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex');
const hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
let server:ReturnType<typeof createServer>|undefined;
try {
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const state=initial();
 assert.equal(state.manufacturing?.moulds.length??0,0);
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(state)).run();
 const response=await mf.dispatchFetch(base+'/api/admin-auth',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'login',username:'sphomes_admin',password})});
 assert.equal(response.status,200);
 const cookie=response.headers.get('set-cookie')!.split(';')[0];
 const bundles=await build({entryPoints:['tests/dispatch-planning-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 server=createServer(async(req,res)=>{
  try {
   if(req.url?.startsWith('/api/')){
    const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));
    const body=Buffer.concat(chunks),headers=new Headers();
    for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);
    const r=await mf.dispatchFetch('http://'+req.headers.host+req.url,{method:req.method,headers,...(body.length?{body}:{})});
    const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});
    const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
    res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));
   } else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')) {res.writeHead(404);res.end();}
   else {res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}
  } catch {res.writeHead(500);res.end('Fixture proxy failed')}
 });
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));
 const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{
  const child=spawn('/usr/local/bin/python3',['tests/e2e_mapping_selection_iter30.py'],{stdio:'inherit',env:{...process.env,MAPPING_FIXTURE_URL:url.toString(),MAPPING_ADMIN_COOKIE:cookie}});
  child.on('exit',resolve);
 });
 assert.equal(code,0,'empty-master selection and setup action');
 console.log('PASS real Worker/D1 empty master selection and setup at 390 and 320');
} finally {server?.close();await mf.dispose()}