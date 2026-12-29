// Disposable real Worker/D1 accounts verify real distributor filtering without public business mutations.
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
 for(const suffix of ['ALPHA','BETA'])await db.prepare('INSERT INTO distributors VALUES(?,?,?,?,?,?,?,?,?)').bind('TEST_DIST_'+suffix,'test_dist_'+suffix.toLowerCase(),'TEST Distributor '+suffix[0]+suffix.slice(1).toLowerCase(),'000','TEST City '+suffix[0]+suffix.slice(1).toLowerCase(),salt,hash,'active',Date.now()).run();
 const r=await mf.dispatchFetch(base+'/api/admin-auth',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},body:JSON.stringify({action:'login',username:'sphomes_admin',password})});assert.equal(r.status,200);
 const admin=r.headers.get('set-cookie')!.split(';')[0];
 const bundles=await build({entryPoints:['tests/select-mobile-fixture-iter34.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});
 const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`;
 server=createServer(async(req,res)=>{try{
  if(req.url?.startsWith('/api/')){
   const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks);
   const origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);
   const response=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});
   const out:Record<string,string|string[]>={};response.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=response.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;
   res.writeHead(response.status,out);res.end(Buffer.from(await response.arrayBuffer()));
  }else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){
   const file=path.resolve('public','.'+req.url);if(!file.startsWith(path.resolve('public')+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return}res.writeHead(200);res.end(fs.readFileSync(file));
  }else{res.writeHead(200,{'Content-Type':'text/html'});res.end(html)}
 }catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');
 const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_select_mobile_iter34.py'],{stdio:'inherit',env:{...process.env,SELECT_FIXTURE_URL:url.toString(),SELECT_ADMIN_COOKIE:admin}});child.on('exit',resolve)});
 assert.equal(code,0,'independent touch selection fixture failed');
 console.log('PASS real isolated Worker/D1 selection; accounts and fixture destroyed');
}finally{server?.close();await mf.dispose()}