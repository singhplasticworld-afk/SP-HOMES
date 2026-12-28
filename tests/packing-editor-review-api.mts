// Packing review: built Worker routes and actual operations UI in disposable D1, no API mocks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {initial} from '../lib/operations';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {build} from 'esbuild';
const base=process.env.preview_endpoint!;assert.ok(base);
const root=path.resolve('dist/server'),files=['index.js',...fs.readdirSync(root,{recursive:true,encoding:'utf8'}).filter(f=>f!=='index.js'&&/\.(m?js)$/.test(f))];
const salt=randomBytes(32).toString('hex'),password='TEST_'+randomBytes(12).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex');
const mf=new Miniflare({modules:files.map(f=>({type:'ESModule' as const,path:path.join(root,f)})),modulesRoot:root,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{ADMIN_INITIAL_PASSWORD_HASH:salt+':'+hash}});
const results:Record<string,boolean>={},failures:string[]=[];
let server:ReturnType<typeof createServer>|undefined;
const check=async(name:string,fn:()=>unknown|Promise<unknown>)=>{try{await fn();results[name]=true;console.log('PASS '+name)}catch(e){results[name]=false;failures.push(name+': '+String(e));console.log('FAIL '+name+': '+String(e))}};
try{
 const db=await mf.getD1Database('DB');
 for(const f of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())for(const sql of fs.readFileSync('drizzle/'+f,'utf8').split('--> statement-breakpoint'))if(sql.trim())await db.prepare(sql).run();
 const s=initial();s.products=[{code:'TEST_A',name:'TEST Inner Item',category:'TEST',pack:20,dealerRate:100,colors:['Blue','Orange','Mixed Color'],colorApplicabilityConfirmed:true,innerStandard:{pcsPerInner:10,innersPerBdl:2,mix:{Blue:5,Orange:5}}},{code:'TEST_B',name:'TEST Other Item',category:'TEST',pack:20,dealerRate:100,colors:['Blue'],colorApplicabilityConfirmed:true}];
 await db.prepare('INSERT INTO operations_state VALUES(1,42,?)').bind(JSON.stringify(initial())).run();
 const call=async(route:string,body?:any,cookie='',status=200)=>{const r=await mf.dispatchFetch(base+route,{headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{method:'POST',body:JSON.stringify(body)}:{})});const data=await r.json() as any;assert.equal(r.status,status,route+' '+JSON.stringify(data).slice(0,250));return {data,cookie:r.headers.get('set-cookie')?.split(';')[0]||''}};
 const admin=(await call('/api/admin-auth',{action:'login',username:'sphomes_admin',password})).cookie;
 const read=async()=>(await call('/api/state',undefined,admin)).data;
 const imported=await read();imported.state.products=s.products;await db.prepare('UPDATE operations_state SET payload=? WHERE id=1').bind(JSON.stringify(imported.state)).run();
 const send=async(a:any,status=200)=>call('/api/state',{...a,revision:(await read()).revision},admin,status);
 await check('unauthorized packing mutation leaves state unchanged',async()=>{const before=await read();await call('/api/state',{type:'materialLines',code:'TEST_A',lines:[],revision:before.revision},'',403);assert.deepEqual(await read(),before)});
 const bundles=await build({entryPoints:['tests/dispatch-planning-fixture.tsx'],bundle:true,write:false,outdir:'fixture',format:'iife',jsx:'automatic',minify:true});const js=bundles.outputFiles.find(f=>f.path.endsWith('.js'))!.text,css=bundles.outputFiles.find(f=>f.path.endsWith('.css'))!.text;
 server=createServer(async(req,res)=>{try{if(req.url?.startsWith('/api/')){const chunks:Buffer[]=[];for await(const c of req)chunks.push(Buffer.from(c));const body=Buffer.concat(chunks),origin='http://'+req.headers.host,headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v&&!['connection','content-length','transfer-encoding'].includes(k))headers.set(k,Array.isArray(v)?v.join(','):v);const r=await mf.dispatchFetch(origin+req.url,{method:req.method,headers,...(body.length?{body}:{})});const out:Record<string,string|string[]>={};r.headers.forEach((v,k)=>{if(k!=='set-cookie')out[k]=v});const cookies=r.headers.getSetCookie();if(cookies.length)out['set-cookie']=cookies;res.writeHead(r.status,out);res.end(Buffer.from(await r.arrayBuffer()));}else if(req.url?.startsWith('/products/')||req.url?.startsWith('/brand/')){res.writeHead(404);res.end();}else{res.writeHead(200,{'Content-Type':'text/html'});res.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><div id="root"></div><script>${js}</script>`)}}catch(e){res.writeHead(500);res.end(String(e))}});
 await new Promise<void>(resolve=>server!.listen(0,'127.0.0.1',resolve));const address=server.address();assert.ok(address&&typeof address==='object');const url=new URL(base);url.protocol='http:';url.hostname=address.address;url.port=String(address.port);url.pathname='/';
 await check('actual packing phone saves and reload via real Worker D1',async()=>{const code=await new Promise<number|null>(resolve=>{const child=spawn('/usr/local/bin/python3',['tests/e2e_packing_review_iter24.py'],{stdio:'inherit',env:{...process.env,PACKING_FIXTURE_URL:url.toString(),PACKING_ADMIN_COOKIE:admin}});child.on('exit',resolve)});assert.equal(code,0)});
 const unchanged=async(a:any,status=400)=>{const before=await read();await send(a,status);assert.deepEqual(await read(),before)};
 await check('invalid stage quantity duplicates unknown product reject atomically',async()=>{for(const lines of [[{materialCode:'TEST_SHEET',stage:'inner',qty:1}],[{materialCode:'UNKNOWN',stage:'master',qty:1}],[{materialCode:'TEST_SHEET',stage:'master',qty:0}],[{materialCode:'TEST_SHEET',stage:'master',qty:1.5}],[{materialCode:'TEST_SHEET',stage:'master',qty:1},{materialCode:'TEST_SHEET',stage:'master',qty:2}]])await unchanged({type:'materialLines',code:'TEST_A',lines});await unchanged({type:'materialLines',code:'UNKNOWN',lines:[]})});
 await check('stale revision rejected without material or product changes',async()=>{const before=await read();await call('/api/state',{type:'materialLines',code:'TEST_A',lines:[],revision:before.revision-1},admin,409);assert.deepEqual(await read(),before)});
 await check('assigned material type mutation rejected and existing lines preserved',async()=>{await send({type:'materialLines',code:'TEST_A',lines:[{materialCode:'TEST_SHEET',stage:'master',qty:2}]});const before=await read();await unchanged({type:'material',editing:true,material:{...before.state.materials.find((m:any)=>m.code==='TEST_SHEET'),type:'Plastic Liner'}});assert.deepEqual((await read()).state.products[0].materialLines,[{materialCode:'TEST_SHEET',stage:'master',qty:2}])});
 fs.writeFileSync('test_reports/packing_api_iter24.json',JSON.stringify({results,failures},null,2));assert.equal(failures.length,0,failures.join('\n'));
}finally{server?.close();await mf.dispose()}